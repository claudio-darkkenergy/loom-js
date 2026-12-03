// The request a server render reads visit input from, per window. A window
// with an entry here is a server render (`null` when no request was passed);
// one without is the browser.
import { DomWindow } from './dom';

/** The parts of a fetch `Request` a render reads. */
export interface VisitRequest {
    headers: { get(name: string): string | null };
    url: string;
}

const visitRequests = new WeakMap<DomWindow, VisitRequest | null>();

/**
 * Registers the request `win`'s render reads, or `null` for none.
 * @param win The render's window.
 * @param request The request, or `null`.
 */
export const setVisitRequest = (
    win: DomWindow,
    request: VisitRequest | null
) => {
    visitRequests.set(win, request);
};

/**
 * Resolves `win`'s registered request: the request, `null` for a server
 * render without one, or `undefined` in the browser.
 * @param win The window.
 */
export const getVisitRequest = (win: DomWindow) => visitRequests.get(win);
