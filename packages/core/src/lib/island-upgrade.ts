// The island page upgrade: the first in-app navigation pushes the target and
// imports the app entry, whose `hydrate` renders the target and swaps it in.
// Until then the islands stay live; afterwards the app's router navigates.
import { nextAppMount } from './app-mounted';
import {
    enterDocumentMode,
    exitDocumentMode,
    matchesDocumentRoute
} from './document-mode';
import { getLocationOf, getWindow } from './dom';
import { captureScroll, scrollToFragment, scrollToTop } from './scroll';
import { boundedWait } from './settlement';

export interface IslandUpgradeOptions {
    /** The app entry's URL. */
    entry: string;
    /** Paths that always load as documents, with `createRoutes`' pattern rules. */
    documentRoutes?: string[];
    /** Bounds the import plus the app's mount, in ms; past it the target loads as a document. */
    maxWait?: number;
}

const INTENT_EVENTS = ['focusin', 'pointerover', 'touchstart'] as const;

const normalizedPath = (pathname: string) =>
    pathname.length > 1 && pathname.endsWith('/')
        ? pathname.slice(0, -1)
        : pathname;

/**
 * Puts the window in document mode with the upgrade as its navigator, and
 * listens on `root` for plain link clicks and link intent.
 */
export const installIslandUpgrade = (
    root: Element,
    { documentRoutes, entry, maxWait = 4000 }: IslandUpgradeOptions
) => {
    const win = getWindow();
    let pending = false;

    // Same origin, another document, and not a document route.
    const isEligible = (href: string) => {
        const current = new URL(getLocationOf(win).href);
        const target = new URL(href, current);

        return (
            target.origin === current.origin &&
            (target.pathname !== current.pathname ||
                target.search !== current.search) &&
            !matchesDocumentRoute(
                normalizedPath(target.pathname),
                documentRoutes
            )
        );
    };

    const eligibleLinkOf = (event: Event) => {
        const anchor = (event.target as Element | null)?.closest?.('a[href]');

        return anchor instanceof win.HTMLAnchorElement &&
            (!anchor.target || anchor.target === '_self') &&
            !anchor.hasAttribute('download') &&
            isEligible(anchor.href)
            ? anchor
            : undefined;
    };

    const onClick = (event: Event) => {
        const { altKey, button, ctrlKey, metaKey, shiftKey } =
            event as MouseEvent;
        const modified =
            button !== 0 || altKey || ctrlKey || metaKey || shiftKey;
        const anchor =
            !event.defaultPrevented && !modified && eligibleLinkOf(event);

        anchor && upgrade(anchor.href) && event.preventDefault();
    };

    const onIntent = (event: Event) => {
        if (!eligibleLinkOf(event)) {
            return;
        }

        const preload = win.document.createElement('link');

        preload.rel = 'modulepreload';
        preload.href = entry;
        win.document.head.append(preload);
        INTENT_EVENTS.forEach((type) =>
            root.removeEventListener(type, onIntent)
        );
    };

    const upgrade = (href: string) => {
        if (pending || !isEligible(href)) {
            return false;
        }

        pending = true;

        const target = new URL(href, getLocationOf(win).href);
        const loadDocument = () => getLocationOf(win).replace(target.href);
        const mounted = nextAppMount(win);

        captureScroll(win);
        win.history.pushState({}, '', target.href);
        boundedWait(
            import(entry).then(() => mounted),
            maxWait
        ).then((expired) => {
            if (expired) {
                loadDocument();

                return;
            }

            exitDocumentMode(win);
            root.removeEventListener('click', onClick);
            INTENT_EVENTS.forEach((type) =>
                root.removeEventListener(type, onIntent)
            );
            target.hash
                ? scrollToFragment(win, target.hash.slice(1))
                : scrollToTop(win);
        }, loadDocument);

        return true;
    };

    enterDocumentMode(upgrade);
    root.addEventListener('click', onClick);
    INTENT_EVENTS.forEach((type) =>
        root.addEventListener(type, onIntent, { passive: true })
    );
};
