// Visit-scoped reads: the request a page is rendered for. One accessor on
// server and browser, so the reader and the dependency recorder share a seam.
import { getLocation, getWindow } from './lib/dom';
import { recordRead } from './lib/render-dependencies';
import { getVisitRequest } from './lib/visit-request';

/** What `visit()` returns. */
export interface Visit {
    /**
     * A cookie's value: the request's `cookie` header on a server render,
     * `document.cookie` in the browser.
     */
    cookie(name: string): string | undefined;
    /**
     * A request header. Always `undefined` in the browser, which has no
     * request headers.
     */
    header(name: string): string | undefined;
    /** The visited path. Not a render dependency: the route is the path. */
    readonly path: string;
    /** The visited query string. */
    readonly searchParams: URLSearchParams;
}

const parseCookie = (cookieText: string, name: string) => {
    for (const pair of cookieText.split(';')) {
        const separator = pair.indexOf('=');
        const pairName = (
            separator < 0 ? pair : pair.slice(0, separator)
        ).trim();

        if (pairName === name) {
            const rawValue =
                separator < 0 ? '' : pair.slice(separator + 1).trim();

            try {
                return decodeURIComponent(rawValue);
            } catch {
                return rawValue;
            }
        }
    }

    return undefined;
};

/**
 * Reads the current visit: path, query string, headers and cookies. During a
 * server render given a `request`, it reads that request; in the browser it
 * reads `location` and `document.cookie`. Server renders record every read
 * except `path` as a dependency of the page (never the value), which is how
 * `loom build` tells a per-visit page from a shareable one.
 *
 * ```ts
 * const locale = visit().header('accept-language') ?? 'en';
 * ```
 *
 * Values read here stay on the server unless app code renders them or puts
 * them in a `resource`.
 *
 * @returns The visit view.
 */
export const visit = (): Visit => {
    const win = getWindow();
    const request = getVisitRequest(win);
    const isServer = request !== undefined;

    return {
        cookie(name) {
            recordRead(false, `cookie:${name}`);

            const cookieText = isServer
                ? request?.headers.get('cookie')
                : win.document.cookie;

            return cookieText ? parseCookie(cookieText, name) : undefined;
        },
        header(name) {
            recordRead(false, `header:${name}`);

            return request?.headers.get(name) ?? undefined;
        },
        get path() {
            return getLocation().pathname;
        },
        get searchParams() {
            recordRead(false, 'search');

            return new URLSearchParams(getLocation().search);
        }
    };
};
