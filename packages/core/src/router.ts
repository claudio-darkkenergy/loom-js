import { activity } from './activity';
import { isDocumentMode } from './lib/document-mode';
// Location reads resolve through `getLocation`/`getLocationOf`, never
// `win.location` directly — the server's `url` option registers a seam
// override when the window's own `location` cannot be replaced (jsdom's is
// spec-unforgeable).
import {
    DomWindow,
    getLocation,
    getLocationOf,
    getWindow,
    hasWindow
} from './lib/dom';
import { whenHydrationIdle } from './lib/hydrating-roots';
import { recordRead } from './lib/render-dependencies';
import { loadRouteAssets } from './lib/route-assets';
import { boundedWait } from './lib/settlement';
import { markBrowserStatic } from './lib/static-activities';
import { settled } from './settled';
import type {
    ActivityEffectAction,
    ActivityTransform,
    ContextFunction,
    OnRouteOptions,
    ReservedProps,
    RouteValue,
    SyntheticRouteEvent,
    Unsubscriber,
    ValueProp
} from './types';

export type RoutesConfig = Record<string, () => Promise<any>>;

// Stylesheet URLs to have loaded before a route renders, keyed like
// `RoutesConfig` — opaque to core, produced by the app's build.
export type RouteAssets = Record<string, string[]>;

// The scroll a navigation owes: the fragment's anchor scroll or a restored
// history offset (both consumed once content settles — their target must
// exist), or the instant top scroll of a fragmentless route change.
type PendingScroll = { fragment: string } | { restore: number } | { top: true };

// The router's slot inside `history.state` for the entry's captured scroll
// offset. Namespaced so consumer state objects pass through untouched.
const SCROLL_STATE_KEY = '__loomScrollY';

// Reads the entry's captured offset — only positive captures are stored, so
// any read >0 is a real position.
const savedScrollOf = (win: DomWindow): number | undefined => {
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
const captureScroll = (win: DomWindow) => {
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

// Bound on the settlement wait before a deferred scroll fires anyway —
// mirrors `hydrate`'s default `maxWait` so an unsettled page can't hold the
// scroll hostage.
const SCROLL_SETTLE_MAX_WAIT = 4000;

const defaultFallback = () => Promise.resolve(undefined);

// The app-global route table. `createRoutes` captures into it without touching
// the DOM, so module-scope registration is legal in any runtime; every
// per-window router reads it at transform time, so a router constructed after
// the capture (the server case) matches immediately. A repeat `createRoutes`
// call replaces the table — last call wins.
const routeTable: {
    assets?: RouteAssets;
    documentRoutes?: string[];
    fallback: () => Promise<ContextFunction | undefined>;
    guard?: (routeValue: RouteValue) => boolean;
    routesConfig?: RoutesConfig;
} = { fallback: defaultFallback };

// Builds the route value. It is a class instance rather than a plain object
// because the activity store copies plain objects, and a copy would run the
// `searchParams` getter and keep its result.
// An exact path, or a prefix ending in `/*` covering itself and below.
const matchesDocumentRoute = (path: string, patterns: string[] = []) =>
    patterns.some((pattern) => {
        if (!pattern.endsWith('/*')) {
            return pattern === path;
        }

        const prefix = pattern.slice(0, -2);

        return !prefix || path === prefix || path.startsWith(`${prefix}/`);
    });

class RouteSnapshot implements RouteValue {
    matchedRoute?: string;
    params: RouteValue['params'];
    pathname?: string | undefined;
    raw: Location;

    constructor({
        matchedRoute,
        params,
        pathname,
        raw
    }: Omit<RouteValue, 'searchParams'>) {
        this.matchedRoute = matchedRoute;
        this.params = params;
        this.pathname = pathname;
        this.raw = raw;
    }

    get searchParams() {
        recordRead(false, 'search');

        return new URLSearchParams(this.raw.search);
    }
}

class Router {
    private locationActivity: ReturnType<typeof activity<Location>>;
    private matchedRoute?: string;
    private ownerWindow: DomWindow;
    private pageImportActivity?: ReturnType<
        typeof activity<
            ContextFunction | undefined,
            () => Promise<ContextFunction | undefined>
        >
    >;
    private params = {} as { [key: string]: string };
    private pathImporter?: () => Promise<any>;
    private pathname?: string;
    // The scroll owed once routed content renders — set by route-changing
    // navigations & the initial location, consumed (or overwritten by the
    // next navigation) exactly once.
    private pendingScroll?: PendingScroll;
    private routeActivity: ReturnType<typeof activity<RouteValue, Location>>;

    // Construction is DOM-lazy by design: instances only come from
    // `getRouter()`, which resolves the provider window — so the initial
    // location read and the history listener happen on first routing use
    // inside a DOM scope, never at module load.
    constructor(win: DomWindow) {
        this.ownerWindow = win;
        // The router owns restoration — the browser's own attempt fires
        // before client-rendered content exists and clamps short.
        try {
            if (win.history && 'scrollRestoration' in win.history) {
                win.history.scrollRestoration = 'manual';
            }
        } catch (_e) {
            // Provider DOMs without a session history stay inert.
        }
        // The boot owes the fragment's anchor if the URL carries one, else
        // the entry's captured offset (reload / traversal back into the
        // app), else nothing — the boot position is the top.
        const bootSaved = savedScrollOf(win);

        this.pendingScroll = getLocationOf(win).hash
            ? { fragment: getLocationOf(win).hash.slice(1) }
            : bootSaved !== undefined
              ? { restore: bootSaved }
              : undefined;
        // Chrome ignores history writes during pagehide, so offsets are
        // captured at scroll rest: a debounced scroll listener always, and
        // scrollend where it exists for a faster capture at gesture end.
        let scrollRest: ReturnType<typeof setTimeout> | undefined;

        win.addEventListener?.(
            'scroll',
            () => {
                clearTimeout(scrollRest);
                scrollRest = setTimeout(() => captureScroll(win), 250);
            },
            { passive: true }
        );
        'onscrollend' in (win as object) &&
            win.addEventListener?.('scrollend', () => captureScroll(win));
        // Router activities change only by navigation, which is a document
        // load on an island page, so subscribing isn't interactivity.
        this.locationActivity = markBrowserStatic(
            activity<Location>(getLocationOf(win), {
                // The raw location layer keeps the legacy activity's
                // semantics: it fires on every update, even a same-location
                // one.
                force: true,
                label: 'router.location'
            })
        );
        this.routeActivity = markBrowserStatic(
            activity<RouteValue, Location>(
                this.getRouteValue(getLocationOf(win)),
                {
                    label: 'router.route',
                    transform: ({ input: location, update }) =>
                        this.transform(location, update)
                }
            )
        );

        // The pipeline: raw location → match transform → route value. The
        // watch fires immediately, so a router constructed after the route
        // table was captured (module-scope `createRoutes`, server renders)
        // matches its current location right away.
        this.locationActivity.watch(({ value: location }) =>
            this.routeActivity.update(location)
        );

        // On traversal the arrived entry's scroll is the router's to owe:
        // its fragment, else its captured offset, else nothing.
        win.addEventListener('popstate', () => {
            const saved = savedScrollOf(win);

            this.pendingScroll = getLocationOf(win).hash
                ? { fragment: getLocationOf(win).hash.slice(1) }
                : saved !== undefined
                  ? { restore: saved }
                  : undefined;
            this.locationActivity.update(getLocationOf(win));
        });
    }

    locationEffect(locationEffectCallback: ActivityEffectAction<Location>) {
        const { effect } = this.locationActivity;

        return effect(locationEffectCallback);
    }

    // Sets up the activity effect to load a page based on the current route.
    pageRouteEffect(props: ReservedProps): ContextFunction | undefined {
        const { effect, update } = this.getPageImportActivity();
        let currentPath: string | undefined = undefined;

        this.watchRoute(({ value: routeValue }) => {
            // Skip update for same path.
            if (currentPath === this.matchedRoute) {
                // The page content is already delivered (a param-only
                // navigation within the same matched route), so a pending
                // scroll consumes now rather than on a page import.
                this.consumePendingScroll();
                return;
            }

            // Update the current path.
            currentPath = this.matchedRoute;

            const assetUrls = routeTable.assets?.[this.matchedRoute ?? ''];
            const importer = async () => {
                // Assets load concurrently with the chunk; the route
                // renders only after both settle.
                const [pageModule] = await Promise.all([
                    (this.pathImporter as () => Promise<any>)(),
                    loadRouteAssets(this.ownerWindow, assetUrls)
                ]);
                const { default: ComponentFn } = pageModule;

                return ComponentFn({
                    ...props,
                    routeProps: routeValue
                });
            };

            update(importer);
        });

        return effect(
            ({ value: contextFn }) => contextFn as ContextFunction | undefined
        );
    }

    redirect(href: string) {
        this.route(null, { href, replace: true });
    }

    // Re-runs the match transform against the current location — used when
    // the route table is replaced after this router was constructed.
    refreshRoute() {
        this.routeActivity.update(getLocation());
    }

    route<T extends EventTarget = HTMLAnchorElement>(
        event: SyntheticRouteEvent<T> | null,
        options?: OnRouteOptions
    ) {
        if (
            event?.ctrlKey ||
            event?.metaKey ||
            event?.shiftKey ||
            event?.altKey ||
            event?.defaultPrevented
        ) {
            // Maintains native behavior for modified activations — new tab
            // (ctrl/cmd), new window (shift), download (alt) — and leaves
            // events another handler already consumed.
            return;
        }

        const win = getWindow();
        const action = (options?.replace && 'replaceState') || 'pushState';
        const href =
            options?.href || (event?.currentTarget as HTMLAnchorElement).href;
        const locationSnapshot = Object.assign({}, getLocationOf(win));
        const target = new URL(href, locationSnapshot.href);
        const targetPath =
            target.pathname.length > 1 && target.pathname.endsWith('/')
                ? target.pathname.slice(0, -1)
                : target.pathname;

        // Pages the router doesn't own load as documents: a link falls
        // through to the browser, anything else navigates by assignment.
        if (
            isDocumentMode(win) ||
            (target.origin === locationSnapshot.origin &&
                matchesDocumentRoute(targetPath, routeTable.documentRoutes))
        ) {
            const currentTarget = event?.currentTarget as Element | undefined;
            const isLink =
                !options?.href &&
                !!currentTarget &&
                currentTarget.tagName === 'A' &&
                currentTarget.hasAttribute('href');

            if (!isLink) {
                event?.preventDefault();
                getLocationOf(win).assign(href);
            }

            return;
        }

        // The href's fragment: `''` for a bare trailing `#` (scroll-to-top),
        // `undefined` when the href carries no fragment at all. Read from the
        // href rather than `location.hash`, which can't represent a bare `#`.
        const hashIndex = href.indexOf('#');
        const fragment = hashIndex > -1 ? href.slice(hashIndex + 1) : undefined;

        event?.preventDefault();

        // Leaving this entry: capture its offset so a later traversal back
        // restores it (push only — a replaced entry is gone).
        action === 'pushState' && captureScroll(win);

        // Update the browser url. The location activity heads the pipeline,
        // so both location and route subscribers observe the navigation.
        win.history[action]({}, 'route', href);

        // `scroll: false` means "this navigation does not move the viewport":
        // no fragment scroll of any kind, and no fragmentless top scroll.
        const scroll = options?.scroll !== false;

        if (didRouteChange(locationSnapshot)) {
            // Defer this navigation's scroll — the fragment's anchor, or the
            // top for a fragmentless route change — until the routed content
            // renders. A stale unconsumed scroll is dropped either way.
            this.pendingScroll = !scroll
                ? undefined
                : fragment !== undefined
                  ? { fragment }
                  : { top: true };
            this.locationActivity.update(getLocationOf(win));
        } else if (fragment !== undefined && scroll) {
            // Hash-only navigation: the activity pipeline stays quiet — the
            // router owes only the native anchor jump its `preventDefault`
            // suppressed.
            scrollToFragment(win, fragment);
        }
    }

    routeEffect(routeEffectCallback: ActivityEffectAction<RouteValue>) {
        const { effect } = this.routeActivity;
        // Return the resolved route.
        return effect(routeEffectCallback);
    }

    watchLocation(
        action: (valueProp: ValueProp<Location>) => any
    ): Unsubscriber {
        const { watch } = this.locationActivity;

        return watch(action);
    }

    watchRoute(action: (valueProp: ValueProp<RouteValue>) => any) {
        const { watch } = this.routeActivity;
        return watch(action);
    }

    // The lazy page-content activity — one per router, i.e. per window, so
    // server renders can't leak page content across each other. Mirrors
    // `lazyImport` minus its module-global cache: created on first use,
    // seeded with the captured fallback importer.
    private getPageImportActivity() {
        if (!this.pageImportActivity) {
            const loadPage: ActivityTransform<
                ContextFunction | undefined,
                () => Promise<ContextFunction | undefined>
            > = async ({ input: importer, update }) => {
                const contextFn = await importer();

                // Guard post-scope settles: on a server, this router's render
                // scope may have closed (a synchronous render of a route-table
                // app serializes the shell — documented) or moved on to
                // another window before the importer landed. Rendering the
                // settled page requires this router's own window to be the
                // resolvable one; otherwise drop the update. In a browser the
                // resolved window never changes, so this always passes.
                if (hasWindow() && getWindow() === this.ownerWindow) {
                    update(contextFn);
                    // Routed content delivered — a pending scroll (cross-page
                    // navigation, initial load) consumes against it. The
                    // seeded default fallback resolves no content, so it
                    // can't consume a scroll the real page still owes.
                    contextFn && this.consumePendingScroll();
                }
            };

            this.pageImportActivity = markBrowserStatic(
                activity(undefined, loadPage, { label: 'router.page' })
            );
            this.pageImportActivity.update(routeTable.fallback);
        }

        return this.pageImportActivity;
    }

    /**
     * Performs the pending scroll, once — cleared before the attempt, single
     * attempt, silent no-op when a fragment's target is absent. Fragment and
     * restore scrolls wait on the settlement signal (bounded, like
     * `hydrate`) so their target content exists by scroll time; a top scroll
     * has no target, so it fires immediately.
     */
    private consumePendingScroll() {
        const pending = this.pendingScroll;

        if (!pending) {
            return;
        }

        this.pendingScroll = undefined;

        const win = this.ownerWindow;

        if ('top' in pending) {
            scrollToTop(win);
            return;
        }

        // Hydration idle guarantees the scroll targets the post-swap
        // layout instead of racing the swap for it.
        boundedWait(settled(), SCROLL_SETTLE_MAX_WAIT).then(() =>
            whenHydrationIdle(() =>
                'fragment' in pending
                    ? scrollToFragment(win, pending.fragment)
                    : typeof win.scrollTo === 'function' &&
                      win.scrollTo({
                          behavior: 'instant',
                          left: 0,
                          top: pending.restore
                      })
            )
        );
    }

    // Returns the route value for the current location.
    private getRouteValue(location: Location) {
        return new RouteSnapshot({
            raw: location,
            matchedRoute: this.matchedRoute,
            params: this.params,
            pathname: this.pathname
        });
    }

    // The activity transform logic - updates the route value & activity when a route is matched
    // to the current location.
    private transform(
        location: Location,
        update: (valueInput: RouteValue) => void
    ) {
        const { routesConfig } = routeTable;

        if (!routesConfig) {
            return;
        }

        const { pathname } = sanitizeLocation(location);
        const { matchedRoute, pathImporter, segmentValues } = matchRoute(
            routesConfig,
            pathname
        );

        // Skip the activity update if a route was invalid or not matched to the configured routes.
        if (!matchedRoute || !this.validateRoute(pathname, pathImporter)) {
            return;
        }

        // A route was matched & is valid — build the candidate route value &
        // let a registered guard veto the emission before any instance state
        // commits.
        const params = extractParams(matchedRoute, segmentValues);
        const routeValue = new RouteSnapshot({
            raw: location,
            matchedRoute,
            params,
            pathname
        });

        if (routeTable.guard && !routeTable.guard(routeValue)) {
            // Suppressed — route subscribers stay silent & page content keeps
            // its current delivery. The raw location layer already fired
            // upstream, & the URL keeps the navigation.
            return;
        }

        this.matchedRoute = matchedRoute;
        this.pathImporter = pathImporter;
        this.pathname = pathname;
        this.params = params;

        update(routeValue);
    }

    // Verifies that an importer for the exists & handles the result appropriately.
    // Warns or throws when the route is considered invalid, returning the validation result when possible.
    private validateRoute(pathname: string, pathImporter?: () => Promise<any>) {
        // Handle missing importer.
        if (!pathImporter) {
            const defaultImporter = routeTable.routesConfig?.['/'];

            if (defaultImporter) {
                console.warn(
                    `No path found for ${pathname}. Falling back to '/'.`
                );

                this.redirect('/');
                return false;
            }

            throw new Error(`No path found for ${pathname}`);
        }

        return true;
    }
}

// Matches to the path segment while omitting slashes, i.e "/segment-1/" = "segment-1".
const pathSegmentRx = '(?:\\/(\\w+[\\w|-]*))';

// Matches the pathname against the configured route paths — each dynamic
// param segment is replaced with the path segment regex.
const matchRoute = (routesConfig: RoutesConfig, pathname: string) => {
    let segmentValues: string[] = [];
    const [matchedRoute, pathImporter] =
        Object.entries(routesConfig).find(([routePath]) => {
            const routePathRx = routePath.replace(
                // paramRx
                /\/:\w+\/?/,
                `${pathSegmentRx}?`
            );
            const matchValue = pathname.match(new RegExp(`^${routePathRx}$`));

            if (matchValue) {
                segmentValues = matchValue.slice(1);
                return true;
            }

            return false;
        }) || [];

    return { matchedRoute, pathImporter, segmentValues };
};

// Parses the dynamic parameter values out of the matched route path.
const extractParams = (routePath: string, segmentValues: string[]) => {
    const params: { [key: string]: string } = {};
    const matchKey = routePath.match(/\/:(\w+)\/?/);

    if (matchKey) {
        matchKey.slice(1).forEach((param, paramIndex) => {
            params[param] = segmentValues[paramIndex] || '';
        });
    }

    return params;
};

// Scrolls to the anchor target named by a URL fragment — the native anchor
// jump that `route()`'s `preventDefault` suppresses. A missing target is a
// silent no-op, and the runtime guards keep provider DOMs without CSSOM view
// APIs (server renders) inert.
const scrollToFragment = (win: DomWindow, fragment: string) => {
    if (!fragment) {
        // A bare `#` — native behavior scrolls to the top.
        typeof win.scrollTo === 'function' && win.scrollTo(0, 0);
        return;
    }

    const target = win.document.getElementById(decodeURIComponent(fragment));

    typeof target?.scrollIntoView === 'function' && target.scrollIntoView();
};

// The instant top scroll of a fragmentless route change — explicit non-smooth
// behavior so page-to-page motion mimics a fresh document load regardless of
// the page's `scroll-behavior` CSS (which keeps animating anchor jumps only).
// The runtime guard keeps provider DOMs without CSSOM view APIs inert.
const scrollToTop = (win: DomWindow) => {
    typeof win.scrollTo === 'function' &&
        win.scrollTo({ behavior: 'instant', left: 0, top: 0 });
};

/**
 * Returns `true` if `Window.Location` has changed in consideration to `origin`, `pathname`, & `search`.
 * @param locationSnapshot A snapshot of `Window.Location` before any browser history updates were made.
 * @returns `true` if only the `Window.Location` has changed.
 */
const didRouteChange = ({ origin, pathname, search }: Location) =>
    origin !== getLocation().origin ||
    pathname !== getLocation().pathname ||
    search !== getLocation().search;

// One router per provider window: in a browser there is one window forever, so
// one router — the singleton emerges rather than being enforced. On a server
// each injected window resolves its own instance — per-render isolation —
// garbage-collected together with its window.
const routerRegistry = new WeakMap<DomWindow, Router>();

const getRouter = () => {
    const win = getWindow();
    let routerInstance = routerRegistry.get(win);

    if (!routerInstance) {
        routerInstance = new Router(win);
        routerRegistry.set(win, routerInstance);
    }

    return routerInstance;
};

/**
 * Registers the app's routes & returns the routes component to compose into
 * the layout tree. The component lazy-loads each page from its importer based
 * on the current route/`Location`.
 *
 * Registration is DOM-free: calling this at module scope is safe in any
 * runtime (including off-browser); the history wiring defers to the first
 * routing use inside a DOM scope. Calling it again replaces the route table —
 * last call wins.
 * @param options
 *      `config` - A mapping of route paths to importers of the content to be rendered.
 *      `fallback` - A fallback function to be called when no route matches.
 *      `guard` - A predicate over every valid match's candidate `RouteValue`;
 *      returning `false` suppresses the route emission (the raw location
 *      layer still fires & the URL keeps the navigation).
 * @returns A component `ContextFunction`.
 */
export const createRoutes = ({
    assets,
    config = {},
    documentRoutes,
    fallback = defaultFallback,
    guard
}: {
    // Stylesheet URLs loaded before each route renders — keyed like
    // `config`; omit entirely (or per route) for today's behavior.
    assets?: RouteAssets;
    config?: RoutesConfig;
    // Path patterns (exact, or a prefix ending in `/*`) whose pages load as
    // documents — the build lists island and server routes.
    documentRoutes?: string[];
    fallback?: () => Promise<ContextFunction | undefined>;
    guard?: (routeValue: RouteValue) => boolean;
}) => {
    routeTable.assets = assets;
    routeTable.documentRoutes = documentRoutes;
    routeTable.fallback = fallback;
    routeTable.guard = guard;
    routeTable.routesConfig = config;

    // A router already constructed for the current window observes the
    // replaced table immediately; a not-yet-constructed router matches at
    // construction time.
    if (hasWindow()) {
        routerRegistry.get(getWindow())?.refreshRoute();
    }

    return (props: ReservedProps) => getRouter().pageRouteEffect(props);
};

/**
 * Hooks an effect to raw `Location` changes — layer 1 of the routing
 * pipeline. Zero-config: no route table is required, and the effect re-runs
 * on every navigation.
 * @param locationEffectCallback An `ActivityEffectAction<Location>`.
 * @returns A `ContextFunction` rendering the callback's result.
 */
export const locationEffect = (arg: Parameters<Router['locationEffect']>[0]) =>
    getRouter().locationEffect(arg);

/**
 * Hooks into the framework's routing system.
 * @param routeEffectCallback An `ActivityHandler`.
 * @returns A new `Node`.
 */
export const routeEffect = (arg: Parameters<Router['routeEffect']>[0]) =>
    getRouter().routeEffect(arg);
export const redirect = (arg: Parameters<Router['redirect']>[0]) =>
    getRouter().redirect(arg);

/**
 * Use this to artificially update the browser `History` causing a navigation to occur.
 * @param event A `MouseEvent` object.
 * @param options Options should be passed when the event-target is not an `HTMLAnchorElement`.
 *      Options properties accepted:
 *          `href` - The href url to use - this overrides the href attribute of an `HTMLAnchorElement`.
 *          `replace` - If set to `true`, "replaceState" will be used instead of "pushState" as the `History` action.
 *          `scroll` - If set to `false`, the navigation performs no scroll of
 *          any kind (fragment scrolls & the fragmentless top scroll alike).
 */
export const route = (...arg: Parameters<Router['route']>) =>
    getRouter().route(...arg);

/**
 * Accepts a handler which is called any time the raw `Location` updates —
 * layer 1 of the routing pipeline, requiring no route table.
 * @param handler A handler to be called whenever the location updates.
 * @returns An unsubscriber method to perform handler cleanup.
 */
export const watchLocation = (arg: Parameters<Router['watchLocation']>[0]) =>
    getRouter().watchLocation(arg);

/**
 * Accepts a handler which is called any time the route is updated
 * & before any route effects run.
 * @param handler A handler to be called whenever the route udpates.
 * @returns An unsubscriber method to perform handler cleanup.
 */
export const watchRoute = (arg: Parameters<Router['watchRoute']>[0]) =>
    getRouter().watchRoute(arg);

/**
 * Sanitizes the `Window.Location` object as follows:
 *      `pathname` returns "/" or `/${path}` where the trailing slash is trimmed.
 * @param location The current state of `Window.Location`.
 * @returns A sanitized `Location` object shallow copy.
 */
const sanitizeLocation = ({ pathname, ...loc }: Location) => ({
    ...loc,
    pathname:
        pathname.length > 1 && pathname[pathname.length - 1] === '/'
            ? pathname.slice(0, pathname.length - 1)
            : pathname
});
