// The public config surface. Every field here is bundler-neutral; `esbuild`
// is the one named escape hatch, applied after every tool default.
import type { HtmlTemplateArgs } from '@loom-js/esbuild-plugin-html-split';
import type { BuildOptions } from 'esbuild';

import type { Adapter } from './adapter';

export type Mode = 'development' | 'production';

export interface ConfigEnv {
    mode: Mode;
}

/** A value for `define` — serialized with `JSON.stringify` into the bundle. */
export type DefineValue = string | number | boolean | null;

export interface CopyAsset {
    /** A glob, relative to `root`. */
    from: string;
    /** A directory relative to `outDir`. */
    to: string;
}

export interface HtmlOptions {
    /** The `<title>` per shell, keyed by the shell's route scope. */
    title?: (scope: string) => string;
    /** Extra markup inserted at the top of `<head>`, before the stylesheets. */
    head?: (args: HtmlTemplateArgs) => string;
    /** Class names on `<body>` — e.g. a theme class the prerendered markup needs before boot. */
    bodyClass?: string;
    /** Replaces the default shell template entirely. */
    template?: (args: HtmlTemplateArgs) => string;
}

export interface ServerOptions {
    /** Dev server port. Default `3000`. */
    port?: number;
    /** Dev server host. Default: every interface. */
    host?: string;
}

/**
 * How a path is served. `static`: rendered at build, served as a file until
 * the next deploy. `reactive`: rendered on request without the visitor's
 * headers or cookies, cached at the CDN and purged when a resource it read
 * changes. `server`: rendered on every request, never shared. `client`: the
 * empty shell, rendered in the browser.
 */
export type RenderMode = 'static' | 'reactive' | 'server' | 'client';

export interface RenderOptions {
    /**
     * The mode for every enumerated route without a matching rule. `'auto'`
     * (default) picks one from what the route's probe render read.
     */
    mode?: 'auto' | RenderMode;
    /**
     * Modes by path pattern: an exact path, or a prefix ending in `/*`. The
     * longest matching pattern wins. A `server` or `reactive` pattern also
     * covers paths `prerender.routes` doesn't return.
     */
    routes?: Record<string, RenderMode>;
    /**
     * How a shell's include markers become hole content: `'client'`
     * (default; `hydrate` fetches them), `'ssi'` (nginx) or `'esi'` (Varnish,
     * Fastly, Akamai). Every mode uses the same fragment URLs.
     */
    stitch?: StitchMode;
    /** How each route's page boots in the browser. */
    hydrate?: HydrateOptions;
}

/** `app`: the whole app hydrates. `islands`: only interactive subtrees do. */
export type HydrationMode = 'app' | 'islands';

export interface HydrateOptions {
    /**
     * `'auto'` (default): islands when a route's root isn't interactive and
     * the build measures that they pay off, the whole app otherwise. `'app'`
     * turns islands off; `'islands'` requires them, unmeasured.
     */
    mode?: 'auto' | HydrationMode;
    /**
     * How island pages navigate within the app: `'upgrade'` (default) loads
     * the app on the first in-app navigation; `'document'` loads documents.
     */
    navigation?: 'upgrade' | 'document';
    /** Modes by path pattern, with `render.routes`' pattern rules. */
    routes?: Record<string, HydrationMode>;
    /**
     * Under `auto` with `'upgrade'` navigation: the most app JS, in gzip KB,
     * an island page's first upgrade may fetch. Default 20, about what loads
     * on slow 4G between hovering a link and clicking it.
     */
    upgradeBudgetKb?: number;
    /** A module the islands entry imports first, for app boot side effects. */
    setup?: string;
}

/** The syntax a shell's include markers are written in. */
export type StitchMode = 'client' | 'ssi' | 'esi';

/** A visit read a render recorded: `header:<name>`, `cookie:<name>` or `search`. */
export interface VisitDependency {
    component?: string;
    name: string;
}

/** A resource key a render recorded. */
export interface ResourceDependency {
    component?: string;
    key: string;
}

/** What a route's render read, as `renderPage` returns it. */
export interface RenderDependencies {
    resources: ResourceDependency[];
    visit: VisitDependency[];
}

/** One hole of a route's render, as `renderPage({ holes: true })` returns it. */
export interface RenderHole extends RenderDependencies {
    component: string;
    id: string;
}

/** What the build asks of a render, forwarded to `renderPage`. */
export interface PrerenderRouteOptions {
    /** Mark and report holes. */
    holes: boolean;
    /** Mark and report islands. */
    islands: boolean;
}

/** One island of a route's render, as `renderPage({ islands: true })` returns it. */
export interface RenderIsland {
    component: string;
    id: string;
    props: Record<string, unknown>;
    resources: string[];
    signals: string[];
    source: string;
}

/**
 * Resolves the resource keys one content event changed, from that source's
 * own request (a CMS webhook, for example). Runs in the server handler.
 */
export type ChangeSource = (request: Request) => string[] | Promise<string[]>;

/**
 * The prerender bundle's exports, as loaded from `outDir`. Only
 * `prerenderRoute` is required; the rest is whatever the entry exports, for
 * the hooks to use.
 */
export interface PrerenderBundle {
    /**
     * Renders one route. `request` is the request the page is rendered for:
     * anonymous (URL only) at build time and for reactive paths. Spread
     * `options` into `renderPage` so the build can split holes out.
     */
    prerenderRoute: (
        url: string,
        window: object,
        request: Request,
        options: PrerenderRouteOptions
    ) => Promise<PrerenderOutput> | PrerenderOutput;
    /** Named content sources, each served at `/_loom/changes/<name>`. */
    changeSources?: Record<string, ChangeSource>;
    [exportName: string]: unknown;
}

export interface PrerenderOutput {
    /** The route's rendered markup, from `renderPage`. */
    html: string;
    /** The route's dehydrated state, from `renderPage`. */
    state: string;
    /**
     * What the render read, from `renderPage`. Left out, the route is
     * treated as depending on nothing.
     */
    dependencies?: RenderDependencies;
    /** The render's holes, when the entry forwarded `holes: true`. */
    holes?: RenderHole[];
    /** What was read outside every hole, when the entry forwarded `holes: true`. */
    shell?: RenderDependencies;
    /** The render's islands, when the entry forwarded `islands: true`. */
    islands?: RenderIsland[];
    /** Why the page must hydrate whole, when the entry forwarded `islands: true`. */
    interactiveRoot?: { component: string; signals: string[] };
    /** Island boundaries that moved to a parent, and why. */
    lifts?: { component: string; into: string; reason: string }[];
}

/** A prerendered route's own head metadata; fields left out keep the shell's. */
export interface RouteMeta {
    /** Sets `<title>` and `og:title`. */
    title?: string;
    /** Sets `<meta name="description">` and `og:description`. */
    description?: string;
}

export interface PrerenderContext {
    /** The absolute build directory. */
    outDir: string;
    bundle: PrerenderBundle;
    /** The mode the bundle was built in. */
    mode: Mode;
}

/** What a reactive file's function returns. */
export interface ReactiveFileOutput {
    body: string | Uint8Array<ArrayBuffer>;
    /** The resource keys the body depends on; a change to one purges it. */
    keys: string[];
    /** The `content-type` it is served with. */
    type: string;
}

/** Renders a reactive file from the prerender bundle. */
export type ReactiveFile<Bundle extends PrerenderBundle = PrerenderBundle> = (
    bundle: Bundle
) => ReactiveFileOutput | Promise<ReactiveFileOutput>;

export interface PrerenderOptions<
    Bundle extends PrerenderBundle = PrerenderBundle
> {
    /**
     * The module built as `static/js/prerender` alongside the client — same
     * build, so css-module names and the core instance match the shipped
     * app. Must export `prerenderRoute(url, window, request)`.
     */
    entry: string;
    /**
     * Runs once per bundle load, before anything else — e.g. point data
     * providers at their build-time transport. Runs in every command:
     * `loom build` (either mode), `loom prerender` and each `loom dev` run.
     */
    setup?: (bundle: Bundle) => void | Promise<void>;
    /**
     * The routes to prerender. Each resolves to the shell of its longest
     * configured route prefix. Runs in a production `loom build`, `loom
     * prerender` and `loom dev --prerender`; never in a development build
     * or plain `loom dev`.
     */
    routes: (bundle: Bundle) => string[] | Promise<string[]>;
    /** Throw to fail the build for a route whose output is not what the app expects. Runs with `routes`. */
    validate?: (
        route: string,
        output: PrerenderOutput,
        bundle: Bundle
    ) => void | Promise<void>;
    /** The route's own title and description, written into its shell's head. Runs with `routes`. */
    meta?: (
        route: string,
        output: PrerenderOutput,
        bundle: Bundle
    ) => RouteMeta | undefined | Promise<RouteMeta | undefined>;
    /**
     * Writes the files an app generates from the bundle (a search index, a
     * feed). Runs after `setup` in every command — after the routes are
     * written when they are rendered — so `loom dev` serves the same files
     * at the same paths as the build. Branch on `mode` to skip work in dev.
     */
    artifacts?: (
        context: PrerenderContext & { bundle: Bundle }
    ) => void | Promise<void>;
    /**
     * Files the server handler renders on request, by exact path, cached
     * at the CDN and purged when a change reports one of their keys. A
     * production build runs each once and writes none; `loom dev` writes
     * them on every run.
     */
    files?: Record<string, ReactiveFile<Bundle>>;
    /**
     * Preload every `.woff2` the build emitted from the shells' `<head>`.
     * Fonts are otherwise only discoverable through CSS `url()`s, which
     * puts their download after first paint. Default `false`.
     */
    preloadFonts?: boolean;
}

export interface LoomConfig<Bundle extends PrerenderBundle = PrerenderBundle> {
    /** The project root. Default: the config file's directory. */
    root?: string;
    /** The build directory, relative to `root`. Default `build`. */
    outDir?: string;
    /** The browser entry module. Emitted as `static/js/spa`. */
    entry: string;
    /** Standalone stylesheets. Each is emitted as `static/styles/<basename>`. */
    styles?: string[];
    /** The routes that get a shell. Default `['/']`. */
    routes?: string[];
    /** Compile-time constants. Values are JSON-encoded; `__DEV__` is set by the tool. */
    define?: Record<string, DefineValue>;
    /** A directory copied verbatim to `<outDir>/static`. */
    publicDir?: string;
    /** Extra copies. */
    copy?: CopyAsset[];
    html?: HtmlOptions;
    server?: ServerOptions;
    prerender?: PrerenderOptions<Bundle>;
    /** How each route is served. Default: chosen per route from its probe render. */
    render?: RenderOptions;
    /**
     * When devtools is available: `'dev'` (default) in development builds,
     * `'lazy'` in production builds too, `false` never. Devtools code loads
     * only when switched on (`loom.devtools.enable()`).
     */
    devtools?: DevtoolsSetting;
    /**
     * `'precompile'` (default): the build reads every component template once
     * and bundles ship without core's runtime template reader. `'runtime'`:
     * bundles keep the reader, for templates the build can't trace to a
     * component's `html`.
     */
    templates?: TemplatesSetting;
    /**
     * Turns the finished build into a host's own output, after a production
     * `loom build` or `loom prerender`. From the host's adapter package.
     */
    adapter?: Adapter;
    /** The escape hatch: edit the final esbuild options. Applied last. */
    esbuild?: (options: BuildOptions, env: ConfigEnv) => BuildOptions;
}

export type DevtoolsSetting = 'dev' | 'lazy' | false;

export type TemplatesSetting = 'precompile' | 'runtime';

export type LoomConfigExport<Bundle extends PrerenderBundle = PrerenderBundle> =
    | LoomConfig<Bundle>
    | ((env: ConfigEnv) => LoomConfig<Bundle> | Promise<LoomConfig<Bundle>>);

/** Types the config and keeps the function form's `env` inferred. */
export const defineConfig = <Bundle extends PrerenderBundle = PrerenderBundle>(
    config: LoomConfigExport<Bundle>
) => config;

/** The config with every default filled in and `root`/`outDir` absolute. */
export interface ResolvedConfig extends Required<
    Pick<LoomConfig, 'root' | 'outDir' | 'entry' | 'styles' | 'routes'>
> {
    mode: Mode;
    define: Record<string, DefineValue>;
    publicDir?: string;
    copy: CopyAsset[];
    html: HtmlOptions;
    server: Required<Pick<ServerOptions, 'port'>> & ServerOptions;
    prerender?: PrerenderOptions;
    render: Required<Omit<RenderOptions, 'hydrate'>> & {
        hydrate: Required<Omit<HydrateOptions, 'setup'>> &
            Pick<HydrateOptions, 'setup'>;
    };
    adapter?: Adapter;
    esbuild?: LoomConfig['esbuild'];
    devtools: DevtoolsSetting;
    // Whether the config set `devtools` itself.
    devtoolsExplicit: boolean;
    templates: TemplatesSetting;
    /** The config file and cwd it was resolved from; `loom dev` reloads it per run. */
    configSource?: ConfigSource;
}

export interface ConfigSource {
    /** The config file's absolute path. */
    file: string;
    cwd: string;
}

export interface ResolveOptions {
    mode: Mode;
    /** Where relative `root` resolves from. Default `process.cwd()`. */
    cwd?: string;
    /** Overrides `config.outDir` (the `--outDir` flag / `LOOM_BUILD_DIR`). */
    outDir?: string;
    /** The file the config was loaded from. `loom dev` needs it to run the prerender hooks. */
    configFile?: string;
}
