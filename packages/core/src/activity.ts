import { createTransformDispatcher } from './lib/activity/transform-dispatch';
import { createValueStore } from './lib/activity/value-store';
import { ATTR_BINDING, AttrBinding } from './lib/attr-binding';
import { appendChildContext, isActivityContextFunction } from './lib/context';
import { recordActivity } from './lib/devtools/activity-ref';
import { devtoolsHook, now } from './lib/devtools/hook';
import { createDiagnosticSubject } from './lib/globals/diagnostic-format';
import { isObject } from './lib/helpers';
import { reactiveEffect } from './lib/reactive';
import {
    enterReader,
    getReader,
    restoreReader
} from './lib/render-dependencies';
import { carryNodeChange } from './lib/templating/node-tracking';
import { textUpdater } from './lib/templating/text-updater';
import type {
    ActivityEffectAction,
    ActivityOptions,
    ActivityTransform,
    ComponentContextPartial,
    ReadonlyInput,
    TemplateRoot,
    TemplateRootArray,
    TemplateTagValue,
    ValueProp
} from './types';

export const activity = <V, I = V>(
    initialValue: V,
    transformOrOptions?: ActivityTransform<V, I> | ActivityOptions<V, I>,
    options: ActivityOptions<V, I> = {}
) => {
    // Holds the latest scoped action per `ctx` so that any update will be called in the correct scope.
    const scopedActions = new Map<
        ComponentContextPartial,
        ActivityEffectAction<V>
    >();
    const transformIsSet = typeof transformOrOptions === 'function';
    const transform = transformIsSet
        ? transformOrOptions
        : isObject(transformOrOptions)
          ? transformOrOptions?.transform
          : undefined;
    const {
        concurrency = 'latest',
        deep = false,
        force = false,
        label,
        timeout
    } = transformIsSet ? options : transformOrOptions || {};
    // The value cell — storage, clone isolation, change detection.
    const { commit, dispatchWithForce, forceNow, value, valueProp } =
        createValueStore(initialValue, { deep, force });
    // The run machinery — supersession, ordering, timeout, settlement. The
    // subject names this activity in diagnostics: its opt-in `label`, or a
    // stable generated tag assigned on first diagnostic use.
    const subject = createDiagnosticSubject('activity', label);
    const dispatchTransformRun = createTransformDispatcher<V>({
        commit,
        concurrency,
        subject,
        timeout
    });

    try {
        isObject(initialValue) && Object.freeze(initialValue);
    } catch (_e) {
        // The initial value will not pass through Object-freeze since it can't be frozen.
        // No harm, no foul - there's a good reason.
    }

    const activityHandle = {
        /**
         * Creates an attribute binding for template attr slots — the bound
         * attribute applies `select` of the current value immediately and
         * stays in sync with every update, without re-rendering the host
         * component. Cleanup is automatic: the templating layer disposes the
         * binding when a re-render replaces the slot's value and on unmount
         * teardown. Prefer this over an `effect` boundary when only an
         * attribute depends on the activity.
         * @param select Projects the activity value to the attribute value;
         *      defaults to identity.
         * @returns An `AttrBinding` to interpolate as an attribute value.
         */
        bind(
            select: (bindValue: V) => TemplateTagValue = (bindValue) =>
                bindValue as unknown as TemplateTagValue
        ): AttrBinding<V> {
            return {
                [ATTR_BINDING]: true,
                activity: activityHandle,
                select,
                watch: (action) =>
                    reactiveEffect(
                        () => action({ value: valueProp.value }),
                        valueProp
                    )
            };
        },
        effect(action: ActivityEffectAction<V>) {
            // The kind marker keeps detection working when a minifier
            // renames the function (see `contextFunctionKind`).
            return Object.assign(
                function activityContextFunction(
                    ctx: ComponentContextPartial = {}
                ) {
                    // The component rendering this effect.
                    const owner = getReader();
                    // An update re-renders on its own and carries the change
                    // up; a render from the parent is placed by the parent.
                    const renderEffect = (isUpdate: boolean) => {
                        const hook = devtoolsHook;
                        const startedAt = hook ? now() : 0;
                        const scopedAction = scopedActions.get(ctx);
                        // An update re-renders outside the owner's render;
                        // its reads still belong to the owner.
                        const previousReader = enterReader(owner);
                        let templateTagValue;

                        try {
                            templateTagValue =
                                scopedAction &&
                                scopedAction({ value: valueProp.value });
                        } finally {
                            restoreReader(previousReader);
                        }
                        const previousRoot = ctx.root;

                        ctx.root = textUpdater(
                            ctx.root as TemplateRoot | TemplateRootArray,
                            templateTagValue,
                            isActivityContextFunction(templateTagValue)
                                ? appendChildContext(ctx, templateTagValue, 0)
                                : ctx
                        );
                        isUpdate &&
                            previousRoot &&
                            carryNodeChange(ctx, previousRoot, ctx.root);
                        hook && hook.rendered(ctx, now() - startedAt);
                    };

                    // Ensure the `ctx` has a `ctxScopes` map.
                    ctx.ctxScopes = ctx.ctxScopes || new Map();
                    ctx.activity = activityHandle;

                    // Handle when `effect` is 1st called.
                    if (!ctx.root || !scopedActions.has(ctx)) {
                        // Set the current action scope.
                        scopedActions.set(ctx, action);
                        let isSubscribed = false;
                        // Set up the reactive effect for the activity.
                        const disposeRenderEffect = reactiveEffect(
                            () => renderEffect(isSubscribed),
                            valueProp
                        );

                        isSubscribed = true;

                        // Register the unmount cleanup — dispose the render
                        // effect and release this context from the activity's
                        // scoped actions so it stops pinning the context (and
                        // its DOM) once the subtree is genuinely detached.
                        ctx.teardowns = ctx.teardowns || new Set();
                        ctx.teardowns.add(() => {
                            disposeRenderEffect();
                            scopedActions.delete(ctx);
                        });
                    }
                    // Handle when `effect` is recalled.
                    else {
                        // Update the current action scope.
                        scopedActions.set(ctx, action);
                        // & call the effect, directly, so we don't duplicate the effect reactivity.
                        renderEffect(false);
                    }

                    return ctx;
                },
                { contextFunctionKind: 'activity' as const }
            );
        },
        initialValue,
        // An ordinary dispatch that bypasses the transform — it supersedes,
        // queues, or buffers like any other run, so an in-flight transform
        // can't stomp a reset (and vice versa).
        reset: () =>
            typeof transform === 'function'
                ? dispatchTransformRun((runUpdate) => runUpdate(initialValue))
                : commit(initialValue),
        update(valueInput: I, forceUpdate = forceNow()) {
            const reader = getReader();

            dispatchWithForce(forceUpdate, () =>
                typeof transform === 'function'
                    ? // Dispatched as a run — supersession, ordering, timeout
                      // and the `settled()` signal all hang off the run.
                      dispatchTransformRun((runUpdate, signal) => {
                          // A transform's synchronous reads belong to the
                          // component that dispatched the update.
                          const previousReader = enterReader(reader);

                          try {
                              return transform({
                                  input: valueInput as ReadonlyInput<I>,
                                  signal,
                                  update: runUpdate,
                                  value: value()
                              });
                          } finally {
                              restoreReader(previousReader);
                          }
                      })
                    : commit(valueInput as unknown as V)
            );
        },
        // Returns a shallow copy of the current value.
        value,
        /**
         * Registers a caller-managed watcher — the action runs immediately
         * with the current value, then on every update, until the returned
         * unsubscriber is invoked. Unlike `effect`, whose subscription is
         * managed through its component context, `watch` cleanup is the
         * caller's responsibility (e.g. pair it with `onUnmounted`).
         * @param action A handler receiving the current `ValueProp`.
         * @returns An `Unsubscriber` that permanently stops the watcher.
         */
        watch(action: (valueProp: ValueProp<V>) => any) {
            return reactiveEffect(
                () => action({ value: valueProp.value }),
                valueProp
            );
        }
    };

    recordActivity(activityHandle, subject);
    devtoolsHook && devtoolsHook.activityCreated(activityHandle);

    return activityHandle;
};
