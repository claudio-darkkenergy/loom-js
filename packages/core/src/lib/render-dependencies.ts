// What a server render depends on: the visit input it reads (`visit()`, route
// search params) and the resource keys it loads, each named with the
// component that read it. Recorders are per window (settlement precedent), and
// only server render entries start one, so a browser read costs one check.
import type { ComponentContextPartial } from '../types';
import { displayNameOf } from './devtools/names';
import { DomWindow, getWindow, hasWindow } from './dom';

/** A recorded visit read: `header:<name>`, `cookie:<name>` or `search`. */
export interface VisitDependency {
    /** The display name of the reading component, when one was rendering. */
    component?: string;
    name: string;
}

/** A recorded `resource` call. */
export interface ResourceDependency {
    /** The display name of the reading component, when one was rendering. */
    component?: string;
    key: string;
}

/** Everything one server render recorded, deduplicated. */
export interface RenderDependencies {
    resources: ResourceDependency[];
    visit: VisitDependency[];
}

/** One raw read: whether it was a resource key, the name or key, the reader. */
export type RecordedRead = [
    isResource: boolean,
    name: string,
    reader: ComponentContextPartial | undefined
];

const recorders = new WeakMap<DomWindow, RecordedRead[]>();
// `hole` and `island` options by template function, set only when a
// component passes one.
const holeOptions = new WeakMap<object, boolean>();
const islandOptions = new WeakMap<object, boolean>();
let activeRecorders = 0;
let currentReader: ComponentContextPartial | undefined;

/**
 * Makes `ctx` the component that reads are attributed to.
 * @param ctx The component context about to render, or `undefined`.
 * @returns The previous reader, to hand back to `restoreReader`.
 */
export const enterReader = (ctx: ComponentContextPartial | undefined) => {
    const previous = currentReader;

    currentReader = ctx;

    return previous;
};

/**
 * Restores the reader `enterReader` replaced.
 * @param previous The value `enterReader` returned.
 */
export const restoreReader = (
    previous: ComponentContextPartial | undefined
) => {
    currentReader = previous;
};

/** The component reads are currently attributed to. */
export const getReader = () => currentReader;

/**
 * Records a read against the current window's render, if one is recording.
 * @param isResource `true` for a resource key, `false` for a visit read.
 * @param name The resource key, or `header:<name>`, `cookie:<name>`,
 *      `search`.
 */
export const recordRead = (isResource: boolean, name: string) => {
    activeRecorders &&
        hasWindow() &&
        recorders.get(getWindow())?.push([isResource, name, currentReader]);
};

/**
 * Records a component's `hole` option against its template function.
 * @param templateFunction The component's template function.
 * @param hole The option's value.
 */
export const recordHoleOption = (templateFunction: object, hole: boolean) => {
    holeOptions.set(templateFunction, hole);
};

/**
 * The `hole` option of an instance's component, or `undefined` when unset.
 * @param ctx The component context.
 */
export const holeOptionOf = (ctx: ComponentContextPartial) =>
    ctx.fingerPrint ? holeOptions.get(ctx.fingerPrint) : undefined;

/**
 * Records a component's `island` option against its template function.
 * @param templateFunction The component's template function.
 * @param island The option's value.
 */
export const recordIslandOption = (
    templateFunction: object,
    island: boolean
) => {
    islandOptions.set(templateFunction, island);
};

/**
 * The `island` option of an instance's component, or `undefined` when unset.
 * @param ctx The component context.
 */
export const islandOptionOf = (ctx: ComponentContextPartial) =>
    ctx.fingerPrint ? islandOptions.get(ctx.fingerPrint) : undefined;

/**
 * Starts recording for `win`'s render, replacing any earlier recording.
 * @param win The render's window.
 */
export const startRecording = (win: DomWindow) => {
    recorders.has(win) || activeRecorders++;
    recorders.set(win, []);
};

/**
 * Stops recording for `win` and returns the raw reads, in read order.
 * @param win The render's window.
 */
export const stopRecording = (win: DomWindow): RecordedRead[] => {
    const reads = recorders.get(win) ?? [];

    recorders.delete(win) && activeRecorders--;

    return reads;
};

/**
 * Summarizes raw reads, deduplicated by name or key and component, in
 * first-read order.
 * @param reads Raw reads from `stopRecording`.
 * @returns The dependencies.
 */
export const summarizeReads = (reads: RecordedRead[]): RenderDependencies => {
    const seen = new Set<string>();
    const dependencies: RenderDependencies = { resources: [], visit: [] };

    for (const [isResource, rawName, reader] of reads) {
        const name = isResource ? rawName : rawName.toLowerCase();
        const component = reader && displayNameOf(reader);
        const dedupeKey = `${isResource}\u0000${name}\u0000${component ?? ''}`;

        if (seen.has(dedupeKey)) {
            continue;
        }

        seen.add(dedupeKey);

        const attribution = component ? { component } : {};

        isResource
            ? dependencies.resources.push({ ...attribution, key: name })
            : dependencies.visit.push({ ...attribution, name });
    }

    return dependencies;
};
