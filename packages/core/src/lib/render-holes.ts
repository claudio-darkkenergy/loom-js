// Holes: the subtrees of a server render that vary per visit. After the
// render settles, the context tree is walked once to resolve boundaries
// (the outermost instance that read the visit, or one forced by the `hole`
// option), and each boundary's DOM range is wrapped in comments.
// Server-only: nothing in the browser entry imports this module.
import { HOLE_END_PREFIX, HOLE_START_PREFIX } from '../boot-contract';
import type { ComponentContextPartial, TemplateRoot } from '../types';
import { displayNameOf } from './devtools/names';
import {
    holeOptionOf,
    type RecordedRead,
    type RenderDependencies,
    summarizeReads
} from './render-dependencies';

/** One hole of a server render. */
export interface RenderHole extends RenderDependencies {
    /** The boundary instance's display name. */
    component: string;
    /** `<display name>-<index among holes of that name>`, e.g. `AccountMenu-0`. */
    id: string;
}

export interface ResolvedHoles {
    holes: RenderHole[];
    /** What was read outside every hole. */
    shell: RenderDependencies;
}

const isComponent = (ctx: ComponentContextPartial) =>
    !!ctx.fingerPrint && !ctx.activity;

const rootNodesOf = (ctx: ComponentContextPartial): TemplateRoot[] =>
    Array.isArray(ctx.root) ? ctx.root : ctx.root ? [ctx.root] : [];

const childrenOf = (ctx: ComponentContextPartial) => [
    ...(ctx.children?.values() ?? []),
    ...(ctx.arrayChildren?.values() ?? []),
    ...(ctx.ctxScopes?.values() ?? [])
];

// Ids go into fragment URLs.
const idNameOf = (component: string) =>
    component.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') ||
    'Anonymous';

/**
 * Resolves the render's holes, wraps each in boundary comments, and splits
 * the reads between the holes and the shell. Call it after the render
 * settles and before serializing.
 * @param root The app's root instance.
 * @param reads The render's raw reads.
 * @param document The render's document, for the comments.
 * @param serialize Serializes the marked markup.
 * @returns The marked markup and the split reads.
 */
export const markHoles = (
    root: ComponentContextPartial,
    reads: RecordedRead[],
    document: Document,
    serialize: () => string
): ResolvedHoles & { html: string } => {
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

    const componentParentOf = (ctx: ComponentContextPartial) => {
        let parent = parentOf.get(ctx);

        while (parent && !isComponent(parent)) {
            parent = parentOf.get(parent);
        }

        return parent;
    };
    const inTree = (ctx: ComponentContextPartial | undefined) =>
        !!ctx && (ctx === root || parentOf.has(ctx));

    // `hole: false` moves an instance's reads to its nearest component
    // ancestor that can be a boundary.
    const visitReaders = new Set<ComponentContextPartial>();

    for (const [isResource, , reader] of reads) {
        let effective = isResource || !inTree(reader) ? undefined : reader;

        while (effective && holeOptionOf(effective) === false) {
            effective = componentParentOf(effective);
        }

        effective && visitReaders.add(effective);
    }

    const boundaries = new Set<ComponentContextPartial>();

    // A visit read by the root leaves the render unsplit.
    if (!visitReaders.has(root)) {
        const walk = [...childrenOf(root)].reverse();

        for (let ctx = walk.pop(); ctx; ctx = walk.pop()) {
            const option = isComponent(ctx) ? holeOptionOf(ctx) : undefined;
            const isBoundary =
                isComponent(ctx) &&
                rootNodesOf(ctx).length > 0 &&
                (option === true ||
                    (option !== false && visitReaders.has(ctx)));

            isBoundary
                ? boundaries.add(ctx)
                : walk.push(...childrenOf(ctx).reverse());
        }
    }

    const boundaryOf = (reader: ComponentContextPartial | undefined) => {
        for (let ctx = reader; ctx && inTree(ctx); ctx = parentOf.get(ctx)) {
            if (boundaries.has(ctx)) {
                return ctx;
            }
        }

        return undefined;
    };
    const holeReads = new Map<ComponentContextPartial, RecordedRead[]>();
    const shellReads: RecordedRead[] = [];

    for (const read of reads) {
        const boundary = boundaryOf(read[2]);

        boundary
            ? holeReads.set(boundary, [
                  ...(holeReads.get(boundary) ?? []),
                  read
              ])
            : shellReads.push(read);
    }

    // Temporary indexes; ids are assigned in document order below.
    const ordered = Array.from(boundaries);

    ordered.forEach((ctx, index) => {
        const nodes = rootNodesOf(ctx);
        const first = nodes[0]!;
        const last = nodes[nodes.length - 1]!;

        first.parentNode?.insertBefore(
            document.createComment(`${HOLE_START_PREFIX}#${index}`),
            first
        );
        last.parentNode?.insertBefore(
            document.createComment(`${HOLE_END_PREFIX}#${index}`),
            last.nextSibling
        );
    });

    const counts = new Map<string, number>();
    const holes: RenderHole[] = [];
    const idOfIndex = new Map<string, string>();
    const startMarker = new RegExp(`<!--${HOLE_START_PREFIX}#(\\d+)-->`, 'g');
    const marked = serialize();

    for (const [, index] of marked.matchAll(startMarker)) {
        const ctx = ordered[Number(index)]!;
        const component = displayNameOf(ctx);
        const name = idNameOf(component);
        const count = counts.get(name) ?? 0;
        const id = `${name}-${count}`;

        counts.set(name, count + 1);
        idOfIndex.set(index!, id);
        holes.push({
            component,
            id,
            ...summarizeReads(holeReads.get(ctx) ?? [])
        });
    }

    const html = marked.replace(
        new RegExp(
            `<!--(${HOLE_START_PREFIX}|${HOLE_END_PREFIX})#(\\d+)-->`,
            'g'
        ),
        (_comment, prefix: string, index: string) =>
            `<!--${prefix}${idOfIndex.get(index)}-->`
    );

    return { holes, html, shell: summarizeReads(shellReads) };
};
