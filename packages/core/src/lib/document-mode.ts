// Windows whose page has no client route table (an island page): every
// navigation through `route()` is a document load.
import { getWindow } from './dom';

const documentModeWindows = new WeakSet<object>();

/** Puts the current window's router in document mode. */
export const enterDocumentMode = () => {
    documentModeWindows.add(getWindow());
};

/** Whether `win`'s router is in document mode. */
export const isDocumentMode = (win: object) => documentModeWindows.has(win);
