// Holes: the subtrees of a server render that vary per visit. After the
// render settles, the context tree is walked once to resolve boundaries
// (the outermost instance that read the visit, or one forced by the `hole`
// option), and each boundary's DOM range is wrapped in comments.
// Server-only: nothing in the browser entry imports this module.
import { HOLE_END_PREFIX, HOLE_START_PREFIX } from '../boot-contract';
import type { ComponentContextPartial } from '../types';
import { assignIds, indexContextTree, wrapRange } from './context-tree';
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
    const tree = indexContextTree(root);

    // `hole: false` moves an instance's reads to its nearest component
    // ancestor that can be a boundary.
    const visitReaders = new Set<ComponentContextPartial>();

    for (const [isResource, , reader] of reads) {
        let effective = isResource || !tree.inTree(reader) ? undefined : reader;

        while (effective && holeOptionOf(effective) === false) {
            effective = tree.componentParentOf(effective);
        }

        effective && visitReaders.add(effective);
    }

    // A visit read by the root leaves the render unsplit.
    const ordered = visitReaders.has(root)
        ? []
        : tree.outermost((ctx) => {
              const option = holeOptionOf(ctx);

              return (
                  option === true || (option !== false && visitReaders.has(ctx))
              );
          });
    const boundaries = new Set(ordered);
    const holeReads = new Map<ComponentContextPartial, RecordedRead[]>();
    const shellReads: RecordedRead[] = [];

    for (const read of reads) {
        const boundary = tree.containingBoundary(read[2], boundaries);

        boundary
            ? holeReads.set(boundary, [
                  ...(holeReads.get(boundary) ?? []),
                  read
              ])
            : shellReads.push(read);
    }

    // Temporary indexes; ids are assigned in document order below.
    ordered.forEach((ctx, index) =>
        wrapRange(
            ctx,
            document,
            `${HOLE_START_PREFIX}#${index}`,
            `${HOLE_END_PREFIX}#${index}`
        )
    );

    const marked = serialize();
    const ids = assignIds(marked, HOLE_START_PREFIX, (index) =>
        displayNameOf(ordered[index]!)
    );
    const holes: RenderHole[] = Array.from(ids, ([index, id]) => ({
        component: displayNameOf(ordered[index]!),
        id,
        ...summarizeReads(holeReads.get(ordered[index]!) ?? [])
    }));
    const html = marked.replace(
        new RegExp(
            `<!--(${HOLE_START_PREFIX}|${HOLE_END_PREFIX.replace('/', '\\/')})#(\\d+)-->`,
            'g'
        ),
        (_comment, prefix: string, index: string) =>
            `<!--${prefix}${ids.get(Number(index))}-->`
    );

    return { holes, html, shell: summarizeReads(shellReads) };
};
