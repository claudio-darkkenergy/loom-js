// Windows whose page has no client route table (an island page): `route()`
// offers each navigation to the window's navigator, if any, and otherwise
// loads a document.
import { getWindow } from './dom';

/** Takes a navigation to `href` and returns `true`, or returns `false` to leave it to a document load. */
export type DocumentNavigator = (href: string) => boolean;

const documentModeWindows = new WeakMap<object, DocumentNavigator | null>();

/** Puts the current window's router in document mode, with an optional navigator. */
export const enterDocumentMode = (navigate?: DocumentNavigator) => {
    documentModeWindows.set(getWindow(), navigate ?? null);
};

/** Returns `win`'s router to client navigation. */
export const exitDocumentMode = (win: object) => {
    documentModeWindows.delete(win);
};

/** Whether `win`'s router is in document mode. */
export const isDocumentMode = (win: object) => documentModeWindows.has(win);

/** The navigator `win`'s document mode was entered with, if any. */
export const documentNavigatorOf = (win: object) =>
    documentModeWindows.get(win) ?? undefined;

/** Whether `path` matches a document route pattern: exact, or a prefix ending in `/*` covering itself and below. */
export const matchesDocumentRoute = (path: string, patterns: string[] = []) =>
    patterns.some((pattern) => {
        if (!pattern.endsWith('/*')) {
            return pattern === path;
        }

        const prefix = pattern.slice(0, -2);

        return !prefix || path === prefix || path.startsWith(`${prefix}/`);
    });
