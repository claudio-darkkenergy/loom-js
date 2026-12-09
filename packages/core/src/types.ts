import type { AttrBinding } from './lib/attr-binding';
import type { InspectableActivity } from './lib/devtools/activity-ref';
import type { ActivityRecord, InspectRecord } from './lib/devtools/console-api';
import type {
    DevtoolsBackend,
    DevtoolsEnableOptions,
    DevtoolsPlacement
} from './lib/devtools/switch';
import type { DehydratedState } from './lib/resource-cache';
import type { Slot } from './lib/templating/types';

/**
 * The parsed form of `serializeState`'s output: a versioned envelope
 * carrying the dehydrated state. `primeResources` primes only payloads
 * carrying a version it recognizes — provenance and forward compatibility
 * in one field.
 */
export interface SerializedStateEnvelope {
    /** The dehydrated-state format version `serializeState` wrote. */
    __loom: number;
    /** Settled resource values keyed by resource key (see `dehydrate`). */
    state: DehydratedState;
}

export interface AppGlobalConfig {
    debug?: boolean;
    debugScope?: ConfigDebugAllowable & object;
    events?: string[];
    token?: string;
}

export interface AppInitProps {
    app: ContextFunction;
    globalConfig?: AppGlobalConfig;
    onAppMounted?: (mountedApp: Element) => void;
    placement?: Placement;
    root?: Element | null;
}

// Where the app node lands relative to the root's existing children.
export type Placement = 'replace' | 'append' | 'prepend';

// `hydrate`'s contract — `init` minus `placement` (the swap is always a full
// replace), plus the settle gates.
export interface AppHydrateProps extends Omit<AppInitProps, 'placement'> {
    /**
     * Upper bound (ms) on how long the swap waits for settlement — on expiry
     * the swap runs with whatever has rendered. `Infinity` disables the
     * bound. Defaults to 4000.
     */
    maxWait?: number;
    /**
     * Optional caller-owned gate for async work the framework cannot track
     * (raw `fetch`es, font loading) — the swap awaits it alongside the
     * settled signal, still bounded by `maxWait`.
     */
    ready?: Promise<unknown>;
    /**
     * Opt-in replay of settle-window interactions: events of these types
     * landing on the inert served markup are recorded — native actions
     * cancelled, anchor navigation excepted — and re-dispatched in order
     * (untrusted) to the corresponding client nodes after the swap. `true`
     * enables the default set, `['click', 'submit']`; an array names the
     * types explicitly. Defaults to off.
     */
    replayEvents?: boolean | string[];
}

// String- and symbol-keyed record — `reactive.ts` tracks symbol-keyed deps,
// which the string-only `PlainObject` cannot carry.
export interface Es6Object<T = unknown> {
    [key: string | symbol]: T;
}

export interface LoomGlobal {
    // The activities driving every mounted app. Devtools installs `activities`,
    // `inspect` and `tree` while it runs.
    activities?: () => ActivityRecord[];
    // The devtools switch — `enable` loads the registered implementation.
    devtools: {
        disable: () => Promise<void>;
        enable: (
            options?: DevtoolsEnableOptions
        ) => Promise<DevtoolsBackend | undefined>;
        open: (placement?: DevtoolsPlacement) => Promise<void>;
    };
    // The component instance that rendered a node (pair with `$0`).
    inspect?: (node: Node) => InspectRecord | undefined;
    // Runtime access to the debug-narration switch, mirroring the module
    // export — narration is opt-in, so the switch must be reachable from a
    // devtools console in any build.
    setDebug: (
        isOn?: boolean | (ConfigDebugAllowable & object),
        types?: ConfigDebugAllowable & object
    ) => Required<ConfigDebugAllowable>;
    // Every mounted app's component tree.
    tree?: () => InspectRecord[];
}

// String-keyed record for props/templating paths — see `Es6Object` for the
// symbol-keyed variant.
export interface PlainObject<T = unknown> {
    [key: string]: T;
}

/* Template */

type ValidAttrValue = string | boolean | number | undefined | null;
type StyleProp = ValidAttrValue | Record<string, ValidAttrValue> | StyleProp[];

// The index admits `StyleProp` so a literal with a `style` key type-checks —
// the `$attrs` updater already handles style strings/objects/arrays at
// runtime (`mergeAndSetStyleValues`).
type PossibleAttrs = {
    [key: string]:
        | AttrBinding
        | ValidAttrValue
        | Record<string, ValidAttrValue>
        | StyleProp;
};

export type AttrsTemplateTagValue = PossibleAttrs & {
    id?: string;
    className?: string;
    style?: StyleProp;
};

export type OnTemplateTagValue = Record<
    string,
    EventListenerOrEventListenerObject
>;

type SpecialTemplateTagValue = AttrsTemplateTagValue | OnTemplateTagValue;

export interface TaggedTemplate {
    // The runtime binds the parser to a component context
    // (`htmlParser.bind(ctx)`); `void` admits already-bound and standalone
    // callables.
    (
        this: ComponentContext | void,
        chunks: TemplateStringsArray,
        ...interpolations: TemplateTagValue[]
    ): ComponentContext;
}

export type TemplateFunction<Props extends object = {}> = (
    html: TaggedTemplate,
    props: ComponentOutputProps<Props>
) => ComponentContext;

export type TemplateRoot = Comment | Element | Text;

export type TemplateRootArray = TemplateRoot[];

// Method-shorthand for parameter bivariance: admits component callables
// with required, optional, or no props.
type ComponentCallable = {
    bivarianceHack(props?: any): ContextFunction | ContextFunction[];
}['bivarianceHack'];

export type TemplateTagValueBase =
    | boolean
    // Any component-shaped callable, so components interpolate in tag
    // position (`<${PinkButton} …/>`) without a cast.
    | ComponentCallable
    | ContextFunction
    | EventListenerOrEventListenerObject
    | EventListener
    | SyntheticRouteEventListener
    | Node
    | null
    | number
    // `ref=${createRef()}` on a component element — the transform passes
    // props verbatim, so the interpolation type must admit a `RefContext`.
    | RefContext
    | SpecialTemplateTagValue
    | string
    | TemplateRoot
    | TemplateRootArray
    | undefined
    | void;

export type TemplateTagValue =
    | AttrBinding
    | TemplateTagValueBase
    // Recursive, so object-valued props carry arbitrary nesting — the runtime
    // has always passed these through by reference.
    | { [key: string]: TemplateTagValue }
    | TemplateTagValue[];

export type TemplateTagValueFunction = <T>(props?: T) => TemplateTagValue;

/* Template component-element transform */
// Maps the raw call-site interpolations to the per-render value of one
// derived slot (an untouched pass-through or a compiled component element).
export type TemplateTransformGetter = (
    interpolations: TemplateTagValue[]
) => TemplateTagValue;

// The cached per-call-site output of the component-tag transform: static
// derived chunks plus one getter per derived slot. The chunks array identity
// is stable for the life of the process (Decision 1), so it can serve as a
// cache key exactly like a `TemplateStringsArray`.
export interface TemplateTransformPlan {
    chunks: string[];
    getters: TemplateTransformGetter[];
}

/* Component */
export type AnyComponent<Props extends object = {}> =
    Component<Props> | SimpleComponent<Props>;
// The component callable (external values to internal props).
// `{} extends Props` is true exactly when `Props` has no required members —
// props stay optional for those components, and become mandatory the moment
// `Props` declares a required member.
export type Component<Props extends object = {}> = {} extends Props
    ? (props?: ComponentInputProps<Props>) => ContextFunction
    : (props: ComponentInputProps<Props>) => ContextFunction;

export type ComponentInputProps<Props extends object = {}> = {
    [P in keyof Props]: Props[P];
} & ReservedProps;

export type ComponentBaseProps = LifeCycleHookProps & UtilityProps;

export type ComponentOutputProps<Props extends object = {}> =
    ComponentBaseProps & Omit<ComponentInputProps<Props>, 'ref'>;

// This is internal context for a component & its template,
// which essentially provides caching capabilities w/ associated meta-data.
export interface ComponentContext<Props extends object = {}>
    extends LifeCycleHandlerProps, Pick<ReservedProps, 'key' | 'ref'> {
    // Internal — on an activity effect boundary, the activity it renders.
    activity?: InspectableActivity;
    // Internal — the contexts of array-valued slots, by slot or item key.
    arrayChildren?: Map<number | string, ComponentContextPartial>;
    // Created on first use, like `refs`, `registering` and `teardowns`.
    children?: Map<number | string, ComponentContextPartial>;
    // The template input last rendered: call-site chunks or precompiled data.
    chunks: object;
    // `TemplateFunction<any>` is a deliberate variance escape: the scope map
    // and fingerprint store *every* component's template function regardless
    // of its `Props`, so a `Props`-invariant key type would reject them all.
    ctxScopes: Map<TemplateFunction<any>, ComponentContextPartial>;
    fingerPrint: TemplateFunction<any>;
    fragment: boolean;
    // Internal — a fragment instance's top level: each static node, or the
    // index of the text slot that fills that position.
    layout?: (TemplateRoot | number)[];
    lifeCycleState: LifeCycleState;
    node: ContextNodeGetter;
    // Instance-memoized values behind the `own` utility prop — created in
    // call order on the instance's first render, replayed on re-renders,
    // released with the context on unmount.
    owned: OwnedValueStore;
    parent: ComponentContextPartial;
    props: ComponentInputProps<Props>;
    // Internal — the events the render in progress has registered. A setter
    // appends to a non-empty list only for these, so each list locks once
    // the render that filled it ends.
    registering?: Set<LifeCycleEvent>;
    render: TaggedTemplate;
    refs?: Set<RefContext>;
    root: TemplateRoot | TemplateRootArray;
    // Internal — one slot per dynamic path, in path order: its live node,
    // the value last applied and the kind's state.
    slots: Slot[];
    // Internal — cleanup callbacks run when this context's subtree is
    // genuinely detached (unmount teardown); cleared after running.
    teardowns?: Set<Unsubscriber>;
}

export type ComponentContextPartial = Partial<ComponentContext>;

// The per-context storage behind the `own` utility prop. A completed first
// render seals the store, fixing the call order later renders must replay.
export interface OwnedValueStore {
    sealed: boolean;
    values: unknown[];
}
// Every component will get these.
export type UtilityProps = {
    createRef(): RefContext;
    ctxRefs(): IterableIterator<RefContext>;
    node: ContextNodeGetter;
    own<T>(create: () => T): T;
};
// The component definition (internal props from external values)
// It takes a `TemplateFunction`.
export type ComponentFactory = <Props extends object = {}>(
    templateFunction: TemplateFunction<Props>,
    options?: ComponentOptions
) => Component<Props>;

// Options for `component`. The display name is diagnostic only — it never
// affects rendering, reconciliation or identity.
export type ComponentOptions = {
    /**
     * Server renders only. `true` makes every instance a hole (a subtree
     * served at its own fragment URL), merging the holes below it; `false`
     * never makes it one, so its visit reads count as its parent's. Left
     * out, an instance is a hole when it's the outermost one to read
     * `visit()`.
     */
    hole?: boolean;
    /**
     * Server renders only. `true` makes every instance an island (a subtree
     * hydrated on its own on an island page); `false` never makes it one,
     * so its interactivity counts as its parent's. Left out, an instance is
     * an island when it's the outermost interactive one.
     */
    island?: boolean;
    name?: string;
};

// Options for `defineElement`. Encapsulation is opt-in: with no `shadow`, a
// registered element renders into the light DOM, where app CSS applies.
export type DefineElementOptions = {
    shadow?: ShadowRootInit | false;
    // Pushed onto the shadow root's `adoptedStyleSheets`. Ignored without
    // `shadow` — light-DOM content is styled by the document already.
    styles?: CSSStyleSheet[];
};

export type ReservedProps = {
    attrs?: AttrsTemplateTagValue;
    children?: TemplateTagValue | TemplateTagValue[];
    className?: string;
    id?: string;
    key?: number | string;
    on?: OnTemplateTagValue;
    onClick?: SyntheticRouteEventListener | EventListenerOrEventListenerObject;
    ref?: RefContext;
    routeProps?: RouteValue;
    // Named content regions (design Decision 3 of `add-named-slots`): each
    // key is a region name, addressed in the template as `${slots?.name}`.
    // Element syntax always supplies `ContextFunction`s; the functional form
    // may pass anything interpolatable.
    slots?: PlainObject<TemplateTagValue>;
    style?: StyleProp;
};

// `ComponentContext` related types
export type ContextFunction = {
    (ctx?: ComponentContextPartial, dryRun?: boolean): ComponentContextPartial;
    // Set at creation ('component' by `component()`, 'activity' by an
    // activity's `effect`) so detection survives minifiers that rename
    // functions; the name checks alone are not minification-safe.
    contextFunctionKind?: 'activity' | 'component';
    // The `key` prop the component was called with, so an array reconciler
    // can key the item without invoking it. Activity context functions have
    // no key.
    key?: number | string;
};
// Returns the parent of `TemplateRoot` or `TemplateRootArray`.
export type ContextNodeGetter = () => TemplateRoot | TemplateRootArray;

// A pass-through component. Props optionality mirrors `Component`: optional
// only while `Props` has no required members.
export type SimpleComponent<Props extends object = {}> = {} extends Props
    ? (
          props?: ComponentInputProps<Props>
      ) => ContextFunction | ContextFunction[]
    : (
          props: ComponentInputProps<Props>
      ) => ContextFunction | ContextFunction[];

/* Life-cycles */
// Handler returns are discarded by the runtime — `void` accepts any callback.
export type LifeCycleHandler = (
    root?: TemplateRoot | TemplateRootArray
) => void;

export type LifeCycleEvent =
    'beforeRender' | 'created' | 'mounted' | 'rendered' | 'unmounted';

// A component's own handlers per event, in registration order. A list
// exists from its first registration, locks once the render that filled it
// ends, and is dropped by a teardown.
export type LifeCycleHandlerProps = Partial<
    Record<LifeCycleEvent, LifeCycleHandler[]>
>;

// Life-cycle hooks are passed to each component as default props.
export interface LifeCycleHookProps {
    onBeforeRender: LifeCycleHook;
    onCreated: LifeCycleHook;
    onMounted: LifeCycleHook;
    onRendered: LifeCycleHook;
    onUnmounted: LifeCycleHook;
}

export type LifeCycleHook = (handler: LifeCycleHandler) => void;

export type LifeCycleState = {
    value: LifeCycleEvent | null;
};

export interface ReactiveComponent<T = unknown, P = TemplateTagValue> {
    (transform?: (props?: T) => P): ContextFunction;
}

// A ref holds one handler per event; it fires after the component's own.
export interface RefContext
    extends
        Partial<Record<LifeCycleEvent, LifeCycleHandler>>,
        LifeCycleHookProps {
    node?: ContextNodeGetter;
}

/* Event */
export type SyntheticRouteEvent<T extends EventTarget = Element> = Event & {
    altKey: boolean;
    ctrlKey: boolean;
    currentTarget: T;
    metaKey: boolean;
    shiftKey: boolean;
    target: T;
};
export type SyntheticRouteEventListener = <
    T extends EventTarget = HTMLAnchorElement
>(
    event: SyntheticRouteEvent<T> | null,
    options?: OnRouteOptions
) => void;

/* Activity */
export type ActivityEffect<V> = (
    action: ActivityEffectAction<V>
) => ContextFunction;

export type ActivityEffectAction<V> = (
    valueProp: ValueProp<V>
) => TemplateTagValue;

/**
 * Dispatch semantics for an async transform when `update()` calls overlap:
 * - `'latest'` (default) — a newer dispatch supersedes in-flight runs; a
 *   superseded run's signal aborts and its late commits are dropped.
 * - `'ordered'` — dispatches run in parallel, but commits apply strictly in
 *   dispatch order; nothing is dropped.
 * - `'serial'` — a dispatch's transform doesn't start until the prior run
 *   settles, so each run's `value` sees its predecessor's committed result.
 */
export type ActivityConcurrency = 'latest' | 'ordered' | 'serial';

export interface ActivityOptions<V = unknown, I = V> {
    concurrency?: ActivityConcurrency;
    deep?: boolean;
    force?: boolean;
    /**
     * Names this activity in diagnostics — narration lines, dropped-commit
     * and timeout notices, and the pending enumeration of bounded settlement
     * warnings all show `⟨label⟩`. Purely diagnostic: never affects
     * behavior. Unlabeled activities fall back to a stable generated tag.
     */
    label?: string;
    /**
     * Upper bound (ms) on a transform run — on expiry the run is retired
     * exactly as supersession retires one (signal aborted, later commits
     * dropped, any queue released) and it counts as settled for the
     * settlement signal. Unset means unbounded, as before.
     */
    timeout?: number;
    transform?: ActivityTransform<V, I>;
}

// `Readonly<T>` is a mapped type — applied to a function it keeps properties
// but drops the call signature — so function-shaped inputs (importers) pass
// through untouched.
export type ReadonlyInput<I> = I extends (...args: never[]) => unknown
    ? I
    : Readonly<I>;

export type ActivityTransform<V = unknown, I = V> = (ctx: {
    // Read-only by contract — handed through by reference, never copied or
    // frozen at runtime.
    input: ReadonlyInput<I>;
    // Aborts when the run is retired (superseded under `'latest'`, or timed
    // out) — wire it into cancellable work (`fetch(url, { signal })`).
    signal: AbortSignal;
    update: (valueInput: V) => void;
    value: V;
}) => void | Promise<void>;

export type RouteValue = {
    raw: Location;
    matchedRoute?: string;
    params: {
        [key: string]: string;
    };
    pathname?: string | undefined;
    // The location's query, parsed on access — a fresh instance per read, so
    // mutating one never affects another reader or the URL.
    readonly searchParams: URLSearchParams;
};

// Permanently stops a reactive subscription (`reactiveEffect`, `watch`,
// `watchRoute`). Idempotent — later invocations are no-ops.
export type Unsubscriber = () => void;

export type ValueProp<V = unknown> = {
    value: V;
};

/* Routing */
export interface OnRouteOptions {
    href?: string;
    replace?: boolean;
    /**
     * Whether the navigation may move the viewport (default `true`). Set to
     * `false` to suppress every scroll the navigation would perform — the
     * same-page fragment scroll, the deferred cross-page fragment scroll, the
     * bare-`#` top scroll, and the fragmentless route-change top scroll —
     * while leaving everything else about the navigation unchanged.
     */
    scroll?: boolean;
}

/* Config */
export type ConfigDebug = false | ConfigDebugAllowable;

export interface ConfigDebugAllowable {
    activity?: boolean;
    creation?: boolean;
    mutations?: boolean;
    updates?: boolean;
}

export type ConfigEvent =
    | 'abort'
    | 'animationcancel'
    | 'animationend'
    | 'animationiteration'
    | 'auxclick'
    | 'blur'
    | 'cancel'
    | 'canplay'
    | 'canplaythrough'
    | 'change'
    | 'click'
    | 'close'
    | 'contextmenu'
    | 'cuechange'
    | 'dblclick'
    | 'drag'
    | 'dragend'
    | 'dragenter'
    | 'dragexit'
    | 'dragleave'
    | 'dragover'
    | 'dragstart'
    | 'durationchange'
    | 'ended'
    | 'error'
    | 'focus'
    | 'formdata'
    | 'gotpointercapture'
    | 'input'
    | 'invalid'
    | 'keydown'
    | 'keypress'
    | 'keyup'
    | 'load'
    | 'loadeddata'
    | 'loadedmetadata'
    | 'loadend'
    | 'loadstart'
    | 'lostpointercapture'
    | 'mousedown'
    | 'mouseenter'
    | 'mouseleave'
    | 'mousemove'
    | 'mouseout'
    | 'mouseover'
    | 'mouseup'
    | 'pause'
    | 'play'
    | 'playing'
    | 'pointercancel'
    | 'pointerdown'
    | 'pointerenter'
    | 'pointerleave'
    | 'pointermove'
    | 'pointerout'
    | 'pointerover'
    | 'pointerup'
    | 'reset'
    | 'resize'
    | 'scroll'
    | 'select'
    | 'selectionchange'
    | 'selectstart'
    | 'submit'
    | 'touchcancel'
    | 'touchstart'
    | 'transitioncancel'
    | 'transitionend'
    | 'transitionrun'
    | 'transitionstart'
    | 'wheel';

export interface Config {
    events: ConfigEvent[] & string[];
    TOKEN: string;
    tokenRe: RegExp;
    tokenReGlobal: RegExp;
}

/* Utilities */
// The false branch is unreachable given the constraint — `never` surfaces
// misuse instead of silently widening to `any`.
export type GetProps<T extends (props: any) => any> = T extends (
    props: infer P
) => any
    ? P
    : never;
