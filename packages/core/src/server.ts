// Server render entry — `@loom-js/core/server`. Renders a loom app against an
// injected DOM implementation through the exact same code path the browser
// uses, and returns the serialized markup. loom never imports the DOM
// implementation itself; the caller supplies a window, which keeps this entry
// dependency-free and the browser bundle untouched.
export * from './boot-contract';
export * from './dehydrate';
export type {
    RenderDependencies,
    ResourceDependency,
    VisitDependency
} from './lib/render-dependencies';
export type { RenderHole } from './lib/render-holes';
export type {
    InteractiveRoot,
    IslandLift,
    RenderIsland
} from './lib/render-islands';
export type { VisitRequest } from './lib/visit-request';

import { dehydrate, serializeState } from './dehydrate';
import { _lifeCycles } from './lib/context/life-cycles';
import {
    DomWindow,
    enterWindow,
    getLocationOf,
    setLocationOverride,
    withWindow
} from './lib/dom';
import {
    describePending,
    formatDiagnostic
} from './lib/globals/diagnostic-format';
import { loomConsole } from './lib/globals/loom-console';
import { mount } from './lib/mount';
import {
    RenderDependencies,
    startRecording,
    stopRecording,
    summarizeReads
} from './lib/render-dependencies';
import { markHoles, type RenderHole } from './lib/render-holes';
import {
    type InteractiveRoot,
    type IslandLift,
    markIslands,
    type RenderIsland,
    type ResolvedIslands
} from './lib/render-islands';
import {
    boundedWait,
    getPendingCount,
    getPendingSubjects
} from './lib/settlement';
import { applyElementRegistrations } from './lib/templating/register-custom-element';
import { VisitRequest, setVisitRequest } from './lib/visit-request';
import { settled } from './settled';
import type { ComponentContextPartial, ContextFunction } from './types';

export interface RenderToStringOptions {
    /**
     * The DOM to render against — e.g. `parseHTML(...).window` from linkedom.
     * Must not be shared across concurrent renders. Gaps the implementation
     * leaves (`NodeFilter`, `location`, `history`) are filled in before
     * rendering.
     */
    window: object;
    /**
     * The request URL. Registered as the render's effective `location` so
     * route matching (`createRoutes`, `locationEffect`) sees the requested
     * path — installed onto the window too where the implementation permits
     * (some make `location` unforgeable, e.g. jsdom). When omitted, an
     * existing `location` is kept, or a localhost placeholder is installed.
     */
    url?: string;
    /**
     * Bounds the async render's settlement wait, in milliseconds (default
     * 4000) — symmetric with `hydrate`'s `maxWait`. On expiry the render
     * serializes what has landed and warns with the pending count; pass
     * `Infinity` to disable the bound. Ignored by `renderToStringSync`.
     */
    maxWait?: number;
    /**
     * The request the page is rendered for — a fetch `Request` or anything
     * with `url` and `headers.get`. `visit()` reads its headers and cookies;
     * without it every header and cookie read returns `undefined`. Its `url`
     * is the render's URL when `url` is omitted.
     */
    request?: VisitRequest;
}

export interface RenderPageOptions extends RenderToStringOptions {
    /**
     * Marks each hole (the outermost instance that read `visit()`, or one
     * with the `hole` option) with boundary comments and reports it. Off by
     * default: the markup is then exactly what `renderToString` produces.
     */
    holes?: boolean;
    /**
     * Marks each island (the outermost interactive instance, or one with
     * the `island` option, lifted until its props serialize) with boundary
     * comments carrying its source key and props, and reports it.
     */
    islands?: boolean;
}

/** What `renderPage` resolves. */
export interface RenderPageResult {
    /** What the render read: visit input and resource keys, per component. */
    dependencies: RenderDependencies;
    /**
     * With `holes: true`: each hole in document order, with the reads made
     * inside it.
     */
    holes?: RenderHole[];
    /** With `holes: true`: the reads made outside every hole. */
    shell?: RenderDependencies;
    /** With `islands: true`: each island in document order. Empty with an interactive root. */
    islands?: RenderIsland[];
    /** With `islands: true` and an interactive root: its component and signals. */
    interactiveRoot?: InteractiveRoot;
    /** With `islands: true`: boundaries that moved to a parent, and why. */
    lifts?: IslandLift[];
    /** The rendered markup, as `renderToString` returns it. */
    html: string;
    /** The dehydrated state, as `serializeState(dehydrate(window))` returns it. */
    state: string;
}

const DEFAULT_URL = 'http://localhost/';

// The `whatToShow` bit-field constants `document.createTreeWalker` consumers
// use — some implementations accept the numeric values without exposing the
// constants on their window.
const NODE_FILTER_CONSTANTS = {
    FILTER_ACCEPT: 1,
    FILTER_REJECT: 2,
    FILTER_SKIP: 3,
    SHOW_ALL: 0xffffffff,
    SHOW_ATTRIBUTE: 0x2,
    SHOW_CDATA_SECTION: 0x8,
    SHOW_COMMENT: 0x80,
    SHOW_DOCUMENT: 0x100,
    SHOW_DOCUMENT_FRAGMENT: 0x400,
    SHOW_DOCUMENT_TYPE: 0x200,
    SHOW_ELEMENT: 0x1,
    SHOW_PROCESSING_INSTRUCTION: 0x40,
    SHOW_TEXT: 0x4
};

// A `Location` stand-in with plain own-enumerable fields. A raw `URL` will not
// do: its fields are prototype getters, so the `Object.assign({}, location)`
// snapshots the router takes would come back empty.
const createLocationLike = (url: string) => {
    const parsed = new URL(url);

    return {
        hash: parsed.hash,
        host: parsed.host,
        hostname: parsed.hostname,
        href: parsed.href,
        origin: parsed.origin,
        pathname: parsed.pathname,
        port: parsed.port,
        protocol: parsed.protocol,
        search: parsed.search,
        assign(nextHref: string) {
            Object.assign(this, createLocationLike(nextHref));
        },
        reload() {},
        replace(nextHref: string) {
            Object.assign(this, createLocationLike(nextHref));
        },
        toString() {
            return this.href;
        }
    };
};

// `pushState`/`replaceState` are all the router calls; both just move the
// location-like. Navigation history itself is meaningless within one render.
const createHistoryShim = (win: DomWindow) => {
    // Navigation moves the render's effective location — the seam-registered
    // override when the window's own `location` could not be replaced.
    const navigate = (url?: string | URL | null) => {
        const location = getLocationOf(win);

        url != null &&
            Object.assign(
                location,
                createLocationLike(String(new URL(url, location.href)))
            );
    };

    return {
        back() {},
        forward() {},
        go() {},
        length: 1,
        pushState: (_state: unknown, _unused: string, url?: string | null) =>
            navigate(url),
        replaceState: (_state: unknown, _unused: string, url?: string | null) =>
            navigate(url),
        scrollRestoration: 'auto',
        state: null
    };
};

// Fills the gaps an injected window can leave relative to what loom resolves
// through the provider seam.
const normalizeWindow = (
    win: DomWindow,
    {
        request,
        url = request?.url
    }: Pick<RenderToStringOptions, 'request' | 'url'>
) => {
    const looseWin = win as unknown as Record<string, unknown>;

    setVisitRequest(win, request ?? null);

    if (url || !looseWin.location) {
        const locationLike = createLocationLike(url || DEFAULT_URL);

        if (!looseWin.location) {
            // The window ships no `location` of its own — install directly so
            // app code reading `window.location` sees the request URL too.
            looseWin.location = locationLike;
        }

        // Loom's own reads resolve through the seam either way — assigning
        // over an existing `location` is never attempted, since jsdom's is
        // unforgeable and its assignment setter is a navigation attempt.
        setLocationOverride(win, locationLike as unknown as Location);
    }

    if (!looseWin.NodeFilter) {
        looseWin.NodeFilter = NODE_FILTER_CONSTANTS;
    }

    if (!looseWin.history) {
        looseWin.history = createHistoryShim(win);
    }
};

/**
 * The synchronous render primitive: renders a loom app to an HTML string
 * against an injected DOM — the same render path the browser runs, so server
 * and client markup cannot drift.
 *
 * What has rendered when the app's synchronous work completes is what
 * serializes. Content behind async importers (`createRoutes` route pages,
 * `lazyImport`) cannot settle inside a synchronous pass, so route-table apps
 * serialize their shell/fallback here — render those through
 * `renderToString`. Mount life-cycles (`onMounted`/`onUnmounted`) never fire
 * on a server — they belong to a live, observed browser document.
 *
 * ```ts
 * import { parseHTML } from 'linkedom';
 * import { renderToStringSync } from '@loom-js/core/server';
 *
 * const { window } = parseHTML('<html><body></body></html>');
 * const html = renderToStringSync(Fragment(props), { window });
 * ```
 *
 * @param app The app's `ContextFunction` (a called `Component`).
 * @param options See `RenderToStringOptions`.
 * @returns The rendered markup — the injected document body's `innerHTML`.
 */
export const renderToStringSync = (
    app: ContextFunction,
    { request, url, window: win }: RenderToStringOptions
): string => {
    const domWindow = win as DomWindow;

    normalizeWindow(domWindow, { request, url });

    return withWindow(domWindow, () => {
        try {
            // Registrations made at app-module load had no window to land in,
            // and every injected window has its own registry.
            applyElementRegistrations(domWindow);

            const appCtx = app();
            const { body } = domWindow.document;

            mount(body, appCtx);

            return body.innerHTML;
        } finally {
            _lifeCycles.release(domWindow.document);
        }
    });
};

// Serializes concurrent async renders: settled work must resolve the injected
// window across `await` boundaries, so exactly one async render scope may be
// open at a time. `renderToStringSync` calls interleave safely — `withWindow`
// restores the open async scope on exit.
let asyncRenderQueue: Promise<void> = Promise.resolve();

const renderSettled = async (
    app: ContextFunction,
    { maxWait = 4000, request, url, window: win }: RenderToStringOptions,
    serializeSettled?: (
        domWindow: DomWindow,
        root: ComponentContextPartial,
        serialize: () => string
    ) => string
): Promise<string> => {
    const domWindow = win as DomWindow;

    normalizeWindow(domWindow, { request, url });

    const exitWindow = enterWindow(domWindow);

    try {
        applyElementRegistrations(domWindow);

        const appCtx = app();
        const { body } = domWindow.document;

        mount(body, appCtx);

        // Gate on the settlement signal — the same per-window pending-work
        // counter `hydrate` consumes — captured while this render's window
        // scope is open, so the wait binds to the injected window.
        const expired = await boundedWait(settled(), maxWait);

        // A wedged settle must not hang the render — serialize what has
        // landed, but say so.
        expired &&
            loomConsole.warn(
                ...formatDiagnostic({
                    detail: `serializing with ${describePending(
                        getPendingCount(),
                        getPendingSubjects()
                    )}`,
                    event: `settlement did not complete within ${maxWait}ms`,
                    remedy: 'pass `maxWait: Infinity` to disable the bound',
                    scope: 'renderToString'
                })
            );

        const serialize = () => body.innerHTML;

        return serializeSettled
            ? serializeSettled(domWindow, appCtx, serialize)
            : serialize();
    } finally {
        exitWindow();
        _lifeCycles.release(domWindow.document);
    }
};

// Runs `render` in the async queue, keeping the queue alive whether or not it
// succeeds.
const enqueueRender = <T>(render: () => Promise<T>): Promise<T> => {
    const chained = asyncRenderQueue.then(render);

    asyncRenderQueue = chained.then(
        () => undefined,
        () => undefined
    );

    return chained;
};

/**
 * The go-to server render: renders a loom app to an HTML string — SSR at
 * request time, SSG/prerender at build time — through the exact render path
 * the browser runs, against an injected DOM. The render waits on the
 * settlement signal (`settled()`) before serializing: content that arrives
 * through framework-tracked async work — async activity transforms,
 * `createRoutes` route pages, `lazyImport` — lands first, however many
 * macrotasks it spans, so the matched page content — not the shell/fallback —
 * is what serializes. The wait is bounded by the `maxWait` option (default
 * 4000ms; `Infinity` disables it); on expiry the render serializes what has
 * landed and warns with the pending count. Async work that never passes
 * through an activity transform (a raw `fetch` in a `watch` callback, a
 * `setTimeout`) is invisible to the signal — as documented for `hydrate`.
 *
 * ```ts
 * import { parseHTML } from 'linkedom';
 * import { renderToString } from '@loom-js/core/server';
 *
 * const { window } = parseHTML('<html><body></body></html>');
 * const html = await renderToString(App(props), { window, url: request.url });
 * ```
 *
 * Concurrent calls are serialized internally: the injected window must stay
 * resolvable across `await` boundaries, so one async render is in flight at a
 * time. For synchronous route-less rendering (fragments, email/OG markup,
 * snapshot tests) use `renderToStringSync`; nesting a synchronous render
 * inside an async one remains safe.
 *
 * @param app The app's `ContextFunction` (a called `Component`).
 * @param options See `RenderToStringOptions`.
 * @returns The rendered markup — the injected document body's `innerHTML`.
 */
export const renderToString = (
    app: ContextFunction,
    options: RenderToStringOptions
): Promise<string> => enqueueRender(() => renderSettled(app, options));

/**
 * Renders a page in one call: the markup `renderToString` produces, the
 * dehydrated state `serializeState(dehydrate(window))` produces, and what the
 * render depended on. Dependencies are the `visit()` reads (except `path`),
 * route `searchParams` reads and `resource` keys, each with the display name
 * of the component that read it. Values are never recorded.
 *
 * ```ts
 * const { html, state, dependencies } = await renderPage(App(), {
 *     window,
 *     url: request.url,
 *     request
 * });
 * ```
 *
 * @param app The app's `ContextFunction` (a called `Component`).
 * @param options See `RenderToStringOptions`.
 * @returns The markup, the serialized state and the dependencies.
 */
export const renderPage = (
    app: ContextFunction,
    {
        holes: withHoles = false,
        islands: withIslands = false,
        ...options
    }: RenderPageOptions
): Promise<RenderPageResult> =>
    enqueueRender(async () => {
        const domWindow = options.window as DomWindow;
        let result: Omit<RenderPageResult, 'state'> | undefined;

        startRecording(domWindow);

        try {
            await renderSettled(
                app,
                options,
                (settledWindow, root, serialize) => {
                    const reads = stopRecording(settledWindow);
                    const { document } = settledWindow;
                    let islandResult: ResolvedIslands | undefined;
                    // Island comments go in after hole comments, so an
                    // island nests inside its hole's fragment.
                    const serializeWithIslands = () => {
                        if (!withIslands) {
                            return serialize();
                        }

                        const { html, ...resolved } = markIslands(
                            root,
                            reads,
                            document,
                            serialize
                        );

                        islandResult = resolved;

                        return html;
                    };
                    const marked = withHoles
                        ? markHoles(root, reads, document, serializeWithIslands)
                        : { html: serializeWithIslands() };

                    result = {
                        dependencies: summarizeReads(reads),
                        ...marked,
                        ...islandResult
                    };

                    return result.html;
                }
            );

            return { ...result!, state: serializeState(dehydrate(domWindow)) };
        } finally {
            result ?? stopRecording(domWindow);
        }
    });
