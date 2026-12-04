// The settled context tree of a server render, walked once: parent links,
// outermost-boundary resolution, DOM ranges and comment wrapping. Holes and
// islands both resolve their boundaries through it. Server-only.
import type { ComponentContextPartial, TemplateRoot } from '../types';

/** Whether a context is a component instance (not an effect or array slot). */
export const isComponent = (ctx: ComponentContextPartial) =>
    !!ctx.fingerPrint && !ctx.activity;

/** The top-level DOM nodes a context rendered. */
export const rootNodesOf = (ctx: ComponentContextPartial): TemplateRoot[] =>
    Array.isArray(ctx.root) ? ctx.root : ctx.root ? [ctx.root] : [];

/** The contexts directly under a context. */
export const childrenOf = (ctx: ComponentContextPartial) => [
    ...(ctx.children?.values() ?? []),
    ...(ctx.arrayChildren?.values() ?? []),
    ...(ctx.ctxScopes?.values() ?? [])
];

/** A display name made safe for ids in URLs and comments. */
export const idNameOf = (component: string) =>
    component.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') ||
    'Anonymous';

/**
 * Indexes the tree under `root`.
 * @param root The app's root instance.
 */
export const indexContextTree = (root: ComponentContextPartial) => {
    const parentOf = new Map<
        ComponentContextPartial,
        ComponentContextPartial
    >();
    const pending = [root];

    for (let ctx = pending.pop(); ctx; ctx = pending.pop()) {
        for (const child of childrenOf(ctx)) {
            if (!parentOf.has(child) && child !== root) {
                parentOf.set(child, ctx);
                pending.push(child);
            }
        }
    }

    const inTree = (ctx: ComponentContextPartial | undefined) =>
        !!ctx && (ctx === root || parentOf.has(ctx));

    return {
        /** The nearest component instance above `ctx`. */
        componentParentOf(ctx: ComponentContextPartial) {
            let parent = parentOf.get(ctx);

            while (parent && !isComponent(parent)) {
                parent = parentOf.get(parent);
            }

            return parent;
        },
        /** The boundary in `boundaries` containing `ctx`, if any. */
        containingBoundary(
            ctx: ComponentContextPartial | undefined,
            boundaries: Set<ComponentContextPartial>
        ) {
            for (
                let current = ctx;
                current && inTree(current);
                current = parentOf.get(current)
            ) {
                if (boundaries.has(current)) {
                    return current;
                }
            }

            return undefined;
        },
        inTree,
        /**
         * The outermost component instances below the root (in document
         * order) for which `isBoundary` holds, skipping instances that
         * rendered nothing. Nothing under a boundary is visited.
         */
        outermost(isBoundary: (ctx: ComponentContextPartial) => boolean) {
            const boundaries: ComponentContextPartial[] = [];
            const walk = [...childrenOf(root)].reverse();

            for (let ctx = walk.pop(); ctx; ctx = walk.pop()) {
                isComponent(ctx) && rootNodesOf(ctx).length && isBoundary(ctx)
                    ? boundaries.push(ctx)
                    : walk.push(...childrenOf(ctx).reverse());
            }

            return boundaries;
        },
        parentOf
    };
};

/**
 * Wraps a context's DOM range in a start and an end comment.
 * @param ctx The context.
 * @param document The render's document.
 * @param start The start comment's text.
 * @param end The end comment's text.
 */
export const wrapRange = (
    ctx: ComponentContextPartial,
    document: Document,
    start: string,
    end: string
) => {
    const nodes = rootNodesOf(ctx);
    const first = nodes[0];
    const last = nodes[nodes.length - 1];

    first?.parentNode?.insertBefore(document.createComment(start), first);
    last?.parentNode?.insertBefore(
        document.createComment(end),
        last.nextSibling
    );
};

/**
 * Assigns `<name>-<index>` ids in the order temporary `#<n>` markers appear
 * in serialized markup.
 * @param markup Markup carrying `<!--<prefix>#<n>-->` start markers.
 * @param prefix The start marker prefix.
 * @param nameOf Display name of the boundary behind marker `n`.
 * @returns Each marker index's id, in document order.
 */
export const assignIds = (
    markup: string,
    prefix: string,
    nameOf: (index: number) => string
) => {
    const counts = new Map<string, number>();
    const ids = new Map<number, string>();
    const pattern = new RegExp(
        `<!--${prefix.replace(/[/]/g, '\\/')}#(\\d+)(?=[ -])`,
        'g'
    );

    for (const [, index] of markup.matchAll(pattern)) {
        const name = idNameOf(nameOf(Number(index)));
        const count = counts.get(name) ?? 0;

        counts.set(name, count + 1);
        ids.set(Number(index), `${name}-${count}`);
    }

    return ids;
};
