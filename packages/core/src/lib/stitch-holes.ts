// Client stitching for pages with holes: fetch each include marker's
// fragment, swap it in for the fallback, then prime the resource cache from
// every hole-state script, so the client render of a hole reads what its
// server render read.
import {
    HOLE_STATE_ATTRIBUTE,
    INCLUDE_END,
    INCLUDE_START_PREFIX
} from '../boot-contract';
import { primeResources } from '../resource';
import type { SerializedStateEnvelope } from '../types';
import { getDocument } from './dom';
import { boundedWait } from './settlement';

interface Include {
    end: Comment;
    start: Comment;
    url: string;
}

const HOLE_STATE_SELECTOR = `script[${HOLE_STATE_ATTRIBUTE}]`;

// Include markers under `root`, each start paired with the next end.
const findIncludes = (root: Element): Include[] => {
    const walker = getDocument().createTreeWalker(root, 0x80);
    const includes: Include[] = [];
    let open: Comment | undefined;

    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = (node as Comment).data;

        if (text.startsWith(INCLUDE_START_PREFIX)) {
            open = node as Comment;
        } else if (text === INCLUDE_END && open) {
            includes.push({
                end: node as Comment,
                start: open,
                url: open.data.slice(INCLUDE_START_PREFIX.length)
            });
            open = undefined;
        }
    }

    return includes;
};

/** Whether `root` carries include markers or hole-state scripts. */
export const hasHoles = (root: Element) =>
    !!root.querySelector(HOLE_STATE_SELECTOR) || findIncludes(root).length > 0;

const replaceRange = ({ end, start }: Include, markup: string) => {
    const template = getDocument().createElement('template');
    const range = getDocument().createRange();

    template.innerHTML = markup;
    range.setStartBefore(start);
    range.setEndAfter(end);
    range.deleteContents();
    range.insertNode(template.content);
};

/**
 * Stitches every include under `root` and primes every hole-state script.
 * A fragment that fails or misses `maxWait` keeps its fallback.
 * @param root The app root.
 * @param maxWait The bound on all fetches together, in milliseconds.
 */
export const stitchHoles = async (root: Element, maxWait: number) => {
    let open = true;
    const fetches = findIncludes(root).map(async (include) => {
        const response = await fetch(include.url, {
            credentials: 'same-origin'
        });

        if (!response.ok) {
            return;
        }

        const markup = await response.text();

        // A response after the bound must not touch the page.
        open && replaceRange(include, markup);
    });

    await boundedWait(Promise.allSettled(fetches), maxWait);
    open = false;

    root.querySelectorAll(HOLE_STATE_SELECTOR).forEach((script) => {
        try {
            primeResources(
                JSON.parse(script.textContent ?? '') as SerializedStateEnvelope
            );
        } catch {
            // A malformed hole state primes nothing; the hole fetches.
        }
    });
};
