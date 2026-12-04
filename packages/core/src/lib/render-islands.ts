// Islands: the subtrees of a server render that do something in the browser.
// After the render settles, each instance's interactivity signals are read
// from the context tree, boundaries are resolved (outermost interactive
// instance, or the `island` option) and lifted until their props serialize,
// and each island's DOM range is wrapped in comments carrying its source key
// and props. Server-only: nothing in the browser entry imports this module.
import {
    CHILD_PLACEHOLDER,
    CHILDREN_END_PREFIX,
    CHILDREN_START_PREFIX,
    ISLAND_END_PREFIX,
    ISLAND_START_PREFIX
} from '../boot-contract';
import { planOf } from '../html-parser';
import type { ComponentContextPartial, TemplateTagValue } from '../types';
import { isAttrBinding } from './attr-binding';
import {
    assignIds,
    childrenOf,
    indexContextTree,
    isComponent,
    wrapRange
} from './context-tree';
import { isContextFunction } from './context/helpers';
import { instanceOf } from './devtools/instances';
import { displayNameOf, sourceKeyOf } from './devtools/names';
import {
    islandOptionOf,
    type RecordedRead,
    summarizeReads
} from './render-dependencies';
import { isBrowserStatic } from './static-activities';

/** One island of a server render. */
export interface RenderIsland {
    /** The boundary instance's display name. */
    component: string;
    /** `<display name>-<index among islands of that name>`. */
    id: string;
    /** The props the island hydrates with, adopted children as placeholders. */
    props: Record<string, unknown>;
    /** The resource keys read inside the island. */
    resources: string[];
    /** `<module>#<export>`, the importer the islands entry looks up. */
    source: string;
    /** The signals of the instances inside it (`event:click`, `mounted`, …). */
    signals: string[];
}

/** A boundary that moved to its parent, and why. */
export interface IslandLift {
    component: string;
    into: string;
    reason: string;
}

/** Why the page hydrates whole: the root's component and its signals. */
export interface InteractiveRoot {
    component: string;
    signals: string[];
}

export interface ResolvedIslands {
    /** With an interactive root: why. The page hydrates whole. */
    interactiveRoot?: InteractiveRoot;
    islands: RenderIsland[];
    lifts: IslandLift[];
}

// The activities an instance subscribes to directly: its effect boundaries
// and attribute bindings, looked through array slots, not into children.
const subscribedActivities = (ctx: ComponentContextPartial) => {
    const found = new Set<object>();
    const addBinding = (value: unknown) =>
        isAttrBinding(value) && value.activity && found.add(value.activity);
    const visit = (current: ComponentContextPartial) => {
        current.activity && found.add(current.activity);
        current.slots?.forEach(({ value }) => {
            addBinding(value);
            value &&
                typeof value === 'object' &&
                !Array.isArray(value) &&
                Object.values(value).forEach(addBinding);
        });
        childrenOf(current).forEach(
            (child) => !isComponent(child) && visit(child)
        );
    };

    visit(ctx);

    return found;
};

/**
 * The interactivity signals of one instance.
 * @param ctx A settled component instance.
 * @param document The render's document.
 */
export const signalsOf = (ctx: ComponentContextPartial, document: Document) => {
    const signals = new Set<string>();

    planOf(ctx, document)?.entries.forEach(({ kind, name }, index) => {
        const value = ctx.slots?.[index]?.value;

        if (kind === 'event' && value != null) {
            signals.add(`event:${name}`);
        } else if (kind === 'on' && value && typeof value === 'object') {
            Object.entries(value).forEach(
                ([event, handler]) =>
                    handler != null && signals.add(`event:${event}`)
            );
        }
    });
    ctx.mounted?.length && signals.add('mounted');
    ctx.unmounted?.length && signals.add('unmounted');

    const owned = new Set<unknown>(ctx.owned?.values ?? []);

    for (const activityHandle of subscribedActivities(ctx)) {
        // Owned activities change only through this instance's own code.
        !owned.has(activityHandle) &&
            !isBrowserStatic(activityHandle) &&
            signals.add('activity');
    }

    return Array.from(signals);
};

const isPlainJson = (value: unknown, depth = 0): boolean => {
    if (depth > 64) {
        return false;
    }

    if (
        value === null ||
        typeof value === 'string' ||
        typeof value === 'boolean'
    ) {
        return true;
    }

    if (typeof value === 'number') {
        return Number.isFinite(value);
    }

    if (Array.isArray(value)) {
        return value.every((item) => isPlainJson(item, depth + 1));
    }

    if (typeof value === 'object') {
        const prototype = Object.getPrototypeOf(value);

        return (
            (prototype === Object.prototype || prototype === null) &&
            Object.values(value).every((item) => isPlainJson(item, depth + 1))
        );
    }

    return false;
};

const RESERVED_PROPS = new Set(['children', 'key', 'ref']);

// Comments must not close early: `--` and `>` only occur inside JSON strings.
const escapeForComment = (json: string) =>
    json.replace(/--/g, '-\\u002d').replace(/>/g, '\\u003e');

/**
 * Resolves the render's islands and wraps each in boundary comments. Call
 * it after the render settles and before serializing, after any hole
 * comments are in place, so islands nest inside holes.
 * @param root The app's root instance.
 * @param reads The render's raw reads.
 * @param document The render's document, for the comments.
 * @param serialize Serializes the marked markup.
 */
export const markIslands = (
    root: ComponentContextPartial,
    reads: RecordedRead[],
    document: Document,
    serialize: () => string
): ResolvedIslands & { html: string } => {
    const tree = indexContextTree(root);
    const ownSignals = new Map<ComponentContextPartial, string[]>();
    const pending = [root];

    for (let ctx = pending.pop(); ctx; ctx = pending.pop()) {
        if (isComponent(ctx)) {
            const signals = signalsOf(ctx, document);

            signals.length && ownSignals.set(ctx, signals);
        }

        pending.push(...childrenOf(ctx));
    }

    // `island: false` hands an instance's signals to its parent.
    const signaled = new Map<ComponentContextPartial, string[]>();

    for (const [ctx, signals] of ownSignals) {
        let target: ComponentContextPartial | undefined = ctx;

        while (target && target !== root && islandOptionOf(target) === false) {
            target = tree.componentParentOf(target);
        }

        target &&
            signaled.set(target, [...(signaled.get(target) ?? []), ...signals]);
    }

    const subtreeSignals = (ctx: ComponentContextPartial) => {
        const found = new Set<string>();
        const walk = [ctx];

        for (let current = walk.pop(); current; current = walk.pop()) {
            ownSignals.get(current)?.forEach((signal) => found.add(signal));
            walk.push(...childrenOf(current));
        }

        return Array.from(found);
    };
    const lifts: IslandLift[] = [];
    const liftedTo = new Set<ComponentContextPartial>();
    const adoptedOf = new Map<
        ComponentContextPartial,
        ComponentContextPartial[]
    >();
    const propsOf = new Map<ComponentContextPartial, Record<string, unknown>>();

    // Why `ctx`'s props can't cross into the browser, or `undefined`.
    const liftReason = (ctx: ComponentContextPartial) => {
        if (!sourceKeyOf(ctx)) {
            return 'no source key (not an exported top-level component)';
        }

        const props: Record<string, unknown> = {};

        for (const [name, value] of Object.entries(ctx.props ?? {})) {
            if (RESERVED_PROPS.has(name) || value === undefined) {
                continue;
            }

            if (!isPlainJson(value)) {
                return `prop \`${name}\` is ${typeof value === 'function' ? 'a function' : 'not plain JSON'}`;
            }

            props[name] = value;
        }

        const rawChildren = ctx.props?.children as
            TemplateTagValue | TemplateTagValue[] | undefined;
        const children = Array.isArray(rawChildren)
            ? rawChildren
            : rawChildren === undefined
              ? []
              : [rawChildren];
        const adopted: ComponentContextPartial[] = [];
        const serialized: unknown[] = [];

        for (const child of children) {
            if (
                child == null ||
                typeof child === 'string' ||
                typeof child === 'number'
            ) {
                serialized.push(child);
                continue;
            }

            const instance = isContextFunction(child)
                ? instanceOf(child, ctx)
                : undefined;

            if (!instance) {
                return '`children` holds a value that is not markup';
            }

            if (subtreeSignals(instance).length) {
                return '`children` holds an interactive instance';
            }

            serialized.push({ [CHILD_PLACEHOLDER]: adopted.length });
            adopted.push(instance);
        }

        if (rawChildren !== undefined) {
            props.children = Array.isArray(rawChildren)
                ? serialized
                : serialized[0];
        }

        adoptedOf.set(ctx, adopted);
        propsOf.set(ctx, props);

        return undefined;
    };

    let boundaries: ComponentContextPartial[] = [];
    let interactiveRoot: InteractiveRoot | undefined = signaled.has(root)
        ? { component: displayNameOf(root), signals: signaled.get(root)! }
        : undefined;

    while (!interactiveRoot) {
        boundaries = tree.outermost((ctx) => {
            const option = islandOptionOf(ctx);

            return (
                option !== false &&
                (option === true || liftedTo.has(ctx) || signaled.has(ctx))
            );
        });

        const failed = boundaries
            .map((ctx) => ({ ctx, reason: liftReason(ctx) }))
            .filter(({ reason }) => reason);

        if (!failed.length) {
            break;
        }

        for (const { ctx, reason } of failed) {
            let into = tree.componentParentOf(ctx);

            while (into && into !== root && islandOptionOf(into) === false) {
                into = tree.componentParentOf(into);
            }

            lifts.push({
                component: displayNameOf(ctx),
                into: into ? displayNameOf(into) : 'the app root',
                reason: reason!
            });

            if (!into || into === root) {
                interactiveRoot = {
                    component: displayNameOf(root),
                    signals: [`lift from ${displayNameOf(ctx)}: ${reason}`]
                };
                break;
            }

            liftedTo.add(into);
        }
    }

    if (interactiveRoot) {
        return { html: serialize(), interactiveRoot, islands: [], lifts };
    }

    const boundarySet = new Set(boundaries);
    const islandReads = new Map<ComponentContextPartial, RecordedRead[]>();

    for (const read of reads) {
        const boundary = tree.containingBoundary(read[2], boundarySet);

        boundary &&
            islandReads.set(boundary, [
                ...(islandReads.get(boundary) ?? []),
                read
            ]);
    }

    boundaries.forEach((ctx, index) => {
        const props = escapeForComment(JSON.stringify(propsOf.get(ctx) ?? {}));
        const source = encodeURI(sourceKeyOf(ctx)!);

        adoptedOf
            .get(ctx)
            ?.forEach((child, childIndex) =>
                wrapRange(
                    child,
                    document,
                    `${CHILDREN_START_PREFIX}#${index}:${childIndex}`,
                    `${CHILDREN_END_PREFIX}#${index}:${childIndex}`
                )
            );
        wrapRange(
            ctx,
            document,
            `${ISLAND_START_PREFIX}#${index} ${source} ${props}`,
            `${ISLAND_END_PREFIX}#${index}`
        );
    });

    const marked = serialize();
    const ids = assignIds(marked, ISLAND_START_PREFIX, (index) =>
        displayNameOf(boundaries[index]!)
    );
    const prefixes = [
        ISLAND_START_PREFIX,
        ISLAND_END_PREFIX,
        CHILDREN_START_PREFIX,
        CHILDREN_END_PREFIX
    ].map((prefix) => prefix.replace('/', '\\/'));
    const html = marked.replace(
        new RegExp(`<!--(${prefixes.join('|')})#(\\d+)`, 'g'),
        (_comment, prefix: string, index: string) =>
            `<!--${prefix}${ids.get(Number(index))}`
    );
    const islands: RenderIsland[] = Array.from(ids, ([index, id]) => {
        const ctx = boundaries[index]!;

        return {
            component: displayNameOf(ctx),
            id,
            props: propsOf.get(ctx) ?? {},
            resources: Array.from(
                new Set(
                    summarizeReads(islandReads.get(ctx) ?? []).resources.map(
                        ({ key }) => key
                    )
                )
            ),
            signals: subtreeSignals(ctx),
            source: sourceKeyOf(ctx)!
        };
    });

    return { html, islands, lifts };
};
