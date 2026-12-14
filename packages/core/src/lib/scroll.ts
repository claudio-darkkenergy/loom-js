// The router's scroll handling, shared with the island page upgrade, which
// scrolls like a router navigation.
import type { DomWindow } from './dom';

// The router's slot inside `history.state` for the entry's captured scroll
// offset. Namespaced so consumer state objects pass through untouched.
const SCROLL_STATE_KEY = '__loomScrollY';

// Reads the entry's captured offset — only positive captures are stored, so
// any read >0 is a real position.
export const savedScrollOf = (win: DomWindow): number | undefined => {
    const state = win.history?.state as
        Record<string, unknown> | null | undefined;
    const saved = state?.[SCROLL_STATE_KEY];

    return typeof saved === 'number' && saved > 0 ? saved : undefined;
};

/**
 * Captures the current offset onto the current history entry. Top (0) is
 * never stored — it is the no-state default, and storing it would turn
 * scroll-free traversals into no-op-but-observable restore scrolls — and a
 * previously captured offset is cleared once the entry rests at the top
 * again, so a stale depth can never restore.
 */
export const captureScroll = (win: DomWindow) => {
    if (typeof win.history?.replaceState !== 'function') {
        return;
    }

    const scrollY = typeof win.scrollY === 'number' ? win.scrollY : 0;
    const state = (win.history.state ?? {}) as Record<string, unknown>;

    if (scrollY > 0) {
        win.history.replaceState({ ...state, [SCROLL_STATE_KEY]: scrollY }, '');
    } else if (SCROLL_STATE_KEY in state) {
        const { [SCROLL_STATE_KEY]: _stale, ...rest } = state;

        win.history.replaceState(rest, '');
    }
};

// Scrolls to the anchor a URL fragment names, the jump `route()`'s
// `preventDefault` suppresses. A missing target is a no-op, and DOMs without
// CSSOM view APIs (server renders) stay inert.
export const scrollToFragment = (win: DomWindow, fragment: string) => {
    if (!fragment) {
        // A bare `#` — native behavior scrolls to the top.
        typeof win.scrollTo === 'function' && win.scrollTo(0, 0);
        return;
    }

    const target = win.document.getElementById(decodeURIComponent(fragment));

    typeof target?.scrollIntoView === 'function' && target.scrollIntoView();
};

// The instant top scroll of a fragmentless route change, like a fresh
// document load whatever the page's `scroll-behavior` (which still animates
// anchor jumps). DOMs without CSSOM view APIs stay inert.
export const scrollToTop = (win: DomWindow) => {
    typeof win.scrollTo === 'function' &&
        win.scrollTo({ behavior: 'instant', left: 0, top: 0 });
};
