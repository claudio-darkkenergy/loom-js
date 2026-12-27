// The prerender phase: renders every route the app enumerates through the
// prerender bundle, injects markup + dehydrated state into the emitted
// shells, and runs the app's `artifacts` hook. The steps are the tool's;
// the app supplies the hooks.
import { injectPrerender } from '@loom-js/core/server';
import { parseHTML } from 'linkedom';

import type {
    HydrationMode,
    PrerenderBundle,
    PrerenderOptions,
    PrerenderOutput,
    RenderDependencies,
    ResolvedConfig
} from './config';
import { SPA_ENTRY_NAME } from './esbuild-options';
import {
    classOf,
    type HoleClass,
    MAX_QUIET_HOLES,
    stitchShell,
    trimState
} from './holes';
import {
    decideHydration,
    describeDecision,
    type HydrationDecision
} from './hydration-decision';
import {
    islandStateKeys,
    pruneAppScripts,
    selectHydration,
    toIslandShell,
    withDocumentRoutes,
    type HydrationSelection
} from './islands';
import {
    type IslandsFiles,
    readBuildFiles,
    readIslandsFiles
} from './islands-files';
import {
    createManifest,
    documentRoutesOf,
    MANIFEST_FILE,
    needsHandler,
    type RenderManifest,
    writeManifest
} from './manifest';
import {
    checkReactiveFiles,
    writeReactiveFiles
} from './reactive-files-output';
import { type ModeSelection, explicitModeOf, selectMode } from './render-modes';
import { applyRouteMeta } from './route-meta';
import { emitHandler, HANDLER_FILE } from './server-handler';
import { PRERENDER_ENTRY_NAME } from './template';
import {
    access,
    copyFile,
    mkdir,
    readdir,
    readFile,
    rm,
    writeFile
} from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/** The pristine root shell, kept beside `index.html` for SPA fallback serving. */
export const ROOT_SHELL_FILE = 'shell.html';

// Any origin works — only the pathname participates in route matching.
const ORIGIN = 'https://loom.local';

const freshWindow = () =>
    parseHTML('<!DOCTYPE html><html><head></head><body></body></html>')
        .window as object;

const exists = (filePath: string) =>
    access(filePath).then(
        () => true,
        () => false
    );

/** The configured route that is the longest path-prefix of `route`. */
export const shellRouteOf = (route: string, routes: string[]) => {
    const isPrefix = (candidate: string) =>
        candidate === '/' ||
        route === candidate ||
        route.startsWith(`${candidate}/`);
    const [best] = routes
        .filter(isPrefix)
        .sort((left, right) => right.length - left.length);

    if (!best) {
        throw new Error(
            `[prerender] no configured route is a prefix of "${route}" — add its section to \`routes\`.`
        );
    }

    return best;
};

/** The output path of a route's HTML under `outDir`. */
export const routeOutputPath = (outDir: string, route: string) =>
    path.join(outDir, route === '/' ? '' : route, 'index.html');

// The shell `emit` reads for a route — kept pristine so a re-run (`loom
// prerender`) never injects into already-injected markup. The root shell
// lives at `shell.html`; a section route that is itself prerendered gets a
// sibling `shell.html` too.
export const shellFileOf = (outDir: string, shellRoute: string) =>
    path.join(
        path.dirname(routeOutputPath(outDir, shellRoute)),
        ROOT_SHELL_FILE
    );

const injectFontPreloads = (shellHtml: string, fontFiles: string[]) => {
    if (!fontFiles.length) {
        return shellHtml;
    }

    const preloads = fontFiles
        .map(
            (file) =>
                `    <link as="font" crossorigin href="/${file}" rel="preload" type="font/woff2" />\n`
        )
        .join('');

    // Re-runs read shells that already carry the preloads.
    if (shellHtml.includes(preloads)) {
        return shellHtml;
    }

    // Ahead of the first stylesheet link when there is one, else at the
    // head's end — either way before the CSS that would discover the fonts.
    const anchor = shellHtml.includes('    <link ') ? '    <link ' : '</head>';

    return shellHtml.replace(anchor, () => preloads.concat(anchor));
};

// Source names become URL segments and env var suffixes.
const SOURCE_NAME = /^[a-z0-9-]+$/;

const NO_DEPENDENCIES: RenderDependencies = { resources: [], visit: [] };

/** The content source names a bundle exports. */
export const changeSourceNamesOf = (bundle: PrerenderBundle) =>
    Object.keys(bundle.changeSources ?? {});

let bundleLoads = 0;

/** Imports the prerender bundle from `outDir` and checks its exports. */
export const loadBundle = async (outDir: string): Promise<PrerenderBundle> => {
    const bundlePath = path.join(outDir, `${PRERENDER_ENTRY_NAME}.js`);

    if (!(await exists(bundlePath))) {
        throw new Error(
            `[prerender] ${PRERENDER_ENTRY_NAME}.js is missing from ${outDir} — run \`loom build\` first.`
        );
    }

    // A fresh URL per load: a build that rebuilds for islands loads the new
    // bundle in the same process.
    const bundle = (await import(
        `${pathToFileURL(bundlePath).href}?load=${++bundleLoads}`
    )) as Partial<PrerenderBundle>;

    if (typeof bundle.prerenderRoute !== 'function') {
        throw new Error(
            '[prerender] the prerender entry must export `prerenderRoute(url, window, request)`.'
        );
    }

    const invalidSources = changeSourceNamesOf(
        bundle as PrerenderBundle
    ).filter((name) => !SOURCE_NAME.test(name));

    if (invalidSources.length) {
        throw new Error(
            `[prerender] changeSources ${invalidSources.map((name) => `"${name}"`).join(', ')} must match [a-z0-9-]+ (the name is a URL segment and an env var suffix).`
        );
    }

    return bundle as PrerenderBundle;
};

const checkOutput = (route: string, { html, state }: PrerenderOutput) => {
    if (!html.trim()) {
        throw new Error(
            `[prerender] ${route} rendered no markup — failing the build.`
        );
    }

    try {
        JSON.parse(state);
    } catch {
        throw new Error(
            `[prerender] ${route} produced a state payload that is not JSON — serialize it with \`serializeState\`.`
        );
    }
};

/** The prerender steps, in run order; a dev run names the one that failed. */
export type PrerenderStep =
    | 'config'
    | 'load'
    | 'setup'
    | 'routes'
    | 'render'
    | 'validate'
    | 'meta'
    | 'artifacts';

/** Called as each step starts. */
export type StepTracker = (step: PrerenderStep) => void;

const hooksOf = (config: ResolvedConfig): PrerenderOptions => {
    if (!config.prerender) {
        throw new Error('[prerender] the config has no `prerender` section.');
    }

    return config.prerender;
};

/** Runs `prerender.setup` against a freshly loaded bundle. */
export const runSetup = async (
    config: ResolvedConfig,
    bundle: PrerenderBundle
) => {
    await hooksOf(config).setup?.(bundle);
};

/** A hole of a rendered route, with its cache class. */
export interface RenderedHole {
    class: HoleClass;
    component: string;
    dependencies: RenderDependencies;
    id: string;
}

/** One rendered route: its selection, its shell and what it read. */
/** An island of a rendered route, as the manifest lists it. */
export interface RenderedIsland {
    component: string;
    id: string;
    signals: string[];
    source: string;
}

/** A rendered route's hydration: its mode and islands. */
export interface RenderedHydration extends HydrationSelection {
    /**
     * Gzip bytes the route loads at boot, and what an app page of the route
     * loads: the app entry plus the route's page chunk. `appPage` is `false`
     * when no page chunk matched, so `app` counts the entry alone. `upgrade`,
     * for an island route that upgrades, is the app JS it hasn't loaded.
     */
    bootJs?: { app: number; appPage: boolean; route: number; upgrade?: number };
    islands: RenderedIsland[];
    lifts: { component: string; into: string; reason: string }[];
    /** For an `app` route whose root is interactive: its signals. */
    rootSignals?: string[];
}

export interface RenderedRoute extends ModeSelection {
    dependencies: RenderDependencies;
    /** Its holes; empty for a server route, which renders whole. */
    holes: RenderedHole[];
    hydrate: RenderedHydration;
    route: string;
    /** The configured route whose shell it renders into. */
    shell: string;
}

// What a route loads at boot in an islands build.
const bootJsOf = (
    files: IslandsFiles,
    shell: string,
    mode: HydrationMode,
    sources: string[],
    navigation: 'upgrade' | 'document'
): NonNullable<RenderedHydration['bootJs']> => {
    const pageFiles = files.appRouteOf(shell);
    const app = files.gzipSize(pageFiles ?? files.app);
    const figures = { app, appPage: !!pageFiles };

    if (mode === 'app') {
        return { ...figures, route: app };
    }

    // A route with no islands ships no script, so it never upgrades.
    if (!sources.length) {
        return { ...figures, route: 0 };
    }

    const boot = new Set([
        ...files.boot,
        ...sources.flatMap((source) => files.chunksOf(source))
    ]);

    return {
        ...figures,
        route: files.gzipSize(boot),
        ...(navigation === 'upgrade'
            ? {
                  upgrade: files.gzipSize(
                      files.app.filter((file) => !boot.has(file))
                  )
              }
            : {})
    };
};

// A route's hydration in this build. The decision and a missing islands entry
// only concern routes with islands; a route with nothing to hydrate needs no
// entry.
const hydrationOf = (
    route: string,
    output: PrerenderOutput,
    { mode, render }: ResolvedConfig,
    { decision, hasEntry }: { decision?: HydrationDecision; hasEntry: boolean }
): HydrationSelection => {
    if (render.hydrate.mode === 'app') {
        return {
            mode: 'app',
            reason: 'render.hydrate.mode',
            source: 'explicit'
        };
    }

    if (mode !== 'production') {
        return { mode: 'app', reason: 'development', source: 'auto' };
    }

    const selected = selectHydration(
        route,
        output,
        render.hydrate,
        render.stitch
    );

    if (selected.mode === 'app' || !output.islands?.length) {
        return selected;
    }

    if (decision?.mode === 'app' && selected.source === 'auto') {
        return {
            mode: 'app',
            reason: 'islands rejected, see the hydrate line',
            source: 'auto'
        };
    }

    return hasEntry
        ? selected
        : {
              mode: 'app',
              reason: 'the build has no islands entry; run `loom build`',
              source: 'auto'
          };
};

const describeHole = ({ class: holeClass, dependencies, id }: RenderedHole) =>
    `${id} ${holeClass}${dependencies.visit.length ? ` (${dependencies.visit.map(({ name }) => name).join(', ')})` : ''}`;

const holesNote = (holes: RenderedHole[]) => {
    if (!holes.length) {
        return '';
    }

    const listed = holes.slice(0, 3).map(describeHole).join(', ');
    const more = holes.length > 3 ? ` +${holes.length - 3} more` : '';
    const flag =
        holes.length > MAX_QUIET_HOLES
            ? ` — ${holes.length} holes render the page ${holes.length} times per view; set \`hole: true\` on a shared ancestor to merge them`
            : '';

    return ` holes: ${listed}${more}${flag}`;
};

const kilobytes = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;

const hydrateNote = ({
    bootJs,
    islands,
    mode,
    reason,
    source
}: RenderedHydration) => {
    const listed = islands.length
        ? ` (${islands
              .slice(0, 3)
              .map(({ id }) => id)
              .join(
                  ', '
              )}${islands.length > 3 ? ` +${islands.length - 3} more` : ''})`
        : '';
    const app = bootJs
        ? `${kilobytes(bootJs.app)}${bootJs.appPage ? '' : ', entry only: no page chunk found'}`
        : '';
    const isScriptFree = mode === 'islands' && !islands.length;
    const boot = isScriptFree
        ? `, no JS${bootJs ? ` (app ${app})` : ''}`
        : bootJs
          ? `, boot JS ${kilobytes(bootJs.route)} vs app ${app}`
          : '';

    return ` hydrate: ${mode}${listed} (${source === 'auto' ? reason : `explicit: ${reason}`})${boot}`;
};

const reportLine = (
    route: string,
    { mode, reason, source }: ModeSelection,
    dependencies: RenderDependencies,
    holes: RenderedHole[],
    hydrate: RenderedHydration | undefined,
    written?: string
) => {
    const keys = Array.from(
        new Set(dependencies.resources.map(({ key }) => key))
    );
    const unpurgeable =
        mode === 'reactive' && !keys.length
            ? ' — reads no resources, so only a deploy refreshes it'
            : '';
    // An explicit reactive route still says what purges it.
    const explicitReads =
        mode === 'reactive' && keys.length ? `; reads ${keys.join(', ')}` : '';

    return `> ${route} → ${mode} (${source === 'auto' ? reason : `explicit: ${reason}${explicitReads}`})${unpurgeable}${holesNote(holes)}${hydrate ? hydrateNote(hydrate) : ''}${written ? ` -> ${written}` : ''}`;
};

/**
 * Preserves the pristine shells, renders every enumerated route that isn't
 * `client` into its section's shell, and selects its render mode. A
 * production run writes `index.html` only for `static` routes; a development
 * run writes every rendered route. Re-runnable.
 * @returns Each rendered route, in enumeration order.
 */
export interface RenderRoutesOptions {
    /**
     * Select islands even though the build has no islands entry yet — the
     * build rebuilds with one when any route selects them.
     */
    planIslands?: boolean;
    /**
     * The build's hydration decision. When it rejected islands, routes `auto`
     * would make islands hydrate as the app.
     */
    decision?: HydrationDecision;
    /** Where report lines go. Default `console.info`. */
    report?: (line: string) => void;
}

export const renderRoutes = async (
    config: ResolvedConfig,
    bundle: PrerenderBundle,
    onStep: StepTracker = () => {},
    {
        decision,
        planIslands = false,
        report = console.info
    }: RenderRoutesOptions = {}
): Promise<RenderedRoute[]> => {
    const hooks = hooksOf(config);
    const { outDir, routes: configuredRoutes } = config;
    const isProduction = config.mode === 'production';
    const hasChangeSources = changeSourceNamesOf(bundle).length > 0;

    onStep('routes');

    const enumerated = await hooks.routes(bundle);
    // Explicit client routes are never rendered: the shell fallback serves
    // them.
    const routes = enumerated.filter(
        (route) => explicitModeOf(route, config.render)?.mode !== 'client'
    );

    enumerated
        .filter((route) => !routes.includes(route))
        .forEach((route) =>
            report(`> ${route} → client (explicit: never rendered)`)
        );
    const shellRoutes = new Set(
        routes.map((route) => shellRouteOf(route, configuredRoutes))
    );

    onStep('render');

    // Root always gets `shell.html` (the SPA fallback contract); sections
    // only when one of their routes is rendered over their own index.
    shellRoutes.add('/');

    const fontFiles = hooks.preloadFonts
        ? (await readdir(outDir)).filter((file) => file.endsWith('.woff2'))
        : [];
    const shells = new Map<string, string>();
    const islandsFiles = isProduction
        ? await readIslandsFiles(outDir)
        : undefined;

    for (const shellRoute of shellRoutes) {
        const shellFile = shellFileOf(outDir, shellRoute);
        const indexFile = routeOutputPath(outDir, shellRoute);
        const isSectionRenderedInPlace =
            shellRoute !== '/' && routes.includes(shellRoute);

        // First run: the emitted index is still pristine. Re-run: the
        // preserved shell is.
        if (!(await exists(shellFile))) {
            if (shellRoute === '/' || isSectionRenderedInPlace) {
                await copyFile(indexFile, shellFile);
            }
        }

        const sourceFile = (await exists(shellFile)) ? shellFile : indexFile;
        const preloaded = injectFontPreloads(
            await readFile(sourceFile, 'utf8'),
            fontFiles
        );
        // A third entry creates chunks the app never imports; app shells
        // must not load them.
        const shellHtml = islandsFiles
            ? pruneAppScripts(
                  preloaded,
                  islandsFiles.appRouteOf(shellRoute) ?? islandsFiles.app
              )
            : preloaded;

        shells.set(shellRoute, shellHtml);

        // The fallback shells get the preloads too.
        if (sourceFile === shellFile) {
            await writeFile(shellFile, shellHtml);
        }

        if (!routes.includes(shellRoute)) {
            await writeFile(indexFile, shellHtml);
        }
    }

    const rendered: RenderedRoute[] = [];

    for (const route of routes) {
        const shellRoute = shellRouteOf(route, configuredRoutes);
        const shellHtml = shells.get(shellRoute);
        const url = `${ORIGIN}${route}`;

        onStep('render');

        // The probe: an anonymous request, so a per-visit read shows up as a
        // dependency rather than as one visitor's data. Dev renders whole.
        const output = await bundle.prerenderRoute(
            url,
            freshWindow(),
            new Request(url),
            { holes: isProduction, islands: isProduction }
        );
        const dependencies = output.dependencies ?? NO_DEPENDENCIES;

        checkOutput(route, output);

        const shellReads = output.shell ?? dependencies;
        const selection = selectMode(
            route,
            shellReads,
            config.render,
            hasChangeSources
        );
        // A server route renders whole, so it has no holes.
        const probeHoles =
            selection.mode === 'server' ? [] : (output.holes ?? []);
        const holes = probeHoles.map((hole) => ({
            class: classOf(hole),
            component: hole.component,
            dependencies: { resources: hole.resources, visit: hole.visit },
            id: hole.id
        }));

        const hydration = hydrationOf(
            route,
            { ...output, holes: probeHoles },
            config,
            { decision, hasEntry: !!islandsFiles || planIslands }
        );
        const routeIslands =
            hydration.mode === 'islands' ? (output.islands ?? []) : [];
        const hydrate: RenderedHydration = {
            ...hydration,
            bootJs:
                islandsFiles &&
                bootJsOf(
                    islandsFiles,
                    shellRoute,
                    hydration.mode,
                    routeIslands.map(({ source }) => source),
                    config.render.hydrate.navigation
                ),
            islands: routeIslands.map(({ component, id, signals, source }) => ({
                component,
                id,
                signals,
                source
            })),
            lifts: output.lifts ?? [],
            ...(hydration.mode === 'app' && output.interactiveRoot
                ? { rootSignals: output.interactiveRoot.signals }
                : {})
        };
        const isIslandRoute = hydration.mode === 'islands';
        const shellKeys = shellReads.resources.map(({ key }) => key);
        // Island pages dehydrate only what their islands read.
        const stateKeys = isIslandRoute
            ? islandStateKeys(routeIslands, shellKeys)
            : shellKeys;

        rendered.push({
            ...selection,
            dependencies,
            holes,
            hydrate,
            route,
            shell: shellRoute
        });
        onStep('validate');
        await hooks.validate?.(route, output, bundle);

        const outPath = routeOutputPath(outDir, route);

        // A request-rendered route must never be a public file: hosts serve
        // files before functions.
        if (isProduction && selection.mode !== 'static') {
            await rm(outPath, { force: true });
            report(
                reportLine(
                    route,
                    selection,
                    shellReads,
                    holes,
                    isProduction ? hydrate : undefined
                )
            );
            continue;
        }

        onStep('meta');

        const routeMeta = await hooks.meta?.(route, output, bundle);
        const metaShell = routeMeta
            ? applyRouteMeta(shellHtml as string, routeMeta)
            : (shellHtml as string);
        const routeShell = isIslandRoute
            ? toIslandShell(metaShell, routeIslands.length > 0)
            : metaShell;

        await mkdir(path.dirname(outPath), { recursive: true });
        await writeFile(
            outPath,
            injectPrerender(
                routeShell,
                probeHoles.length || isIslandRoute
                    ? {
                          appHtml: stitchShell(
                              output.html,
                              probeHoles,
                              config.render.stitch,
                              route
                          ),
                          // Hole-only keys stay out, so a failed stitch
                          // fetches them instead of priming anonymous data.
                          stateJson: trimState(output.state, stateKeys)
                      }
                    : { appHtml: output.html, stateJson: output.state }
            )
        );
        report(
            reportLine(
                route,
                selection,
                shellReads,
                holes,
                isProduction ? hydrate : undefined,
                path.relative(outDir, outPath)
            )
        );
    }

    return rendered;
};

// Every shell under `outDir` (the handler's output excluded).
const shellFiles = async (
    directory: string,
    root = directory
): Promise<string[]> => {
    const entries = await readdir(directory, { withFileTypes: true });
    const nested = await Promise.all(
        entries.map((entry) => {
            const entryPath = path.join(directory, entry.name);

            return entry.isDirectory()
                ? path.relative(root, entryPath) === 'server' ||
                  path.relative(root, entryPath) === 'static'
                    ? []
                    : shellFiles(entryPath, root)
                : entry.name.endsWith('.html')
                  ? [entryPath]
                  : [];
        })
    );

    return nested.flat();
};

/**
 * Writes the document routes into every shell, so SPA pages never claim
 * them, and the app entry an island page upgrades to, if any.
 */
export const injectDocumentRoutes = async (
    outDir: string,
    routes: string[],
    appEntry?: string
) => {
    for (const file of await shellFiles(outDir)) {
        await writeFile(
            file,
            withDocumentRoutes(await readFile(file, 'utf8'), routes, appEntry)
        );
    }
};

/** Runs `prerender.artifacts`, handing it the bundle's build mode. */
export const runArtifacts = async (
    config: ResolvedConfig,
    bundle: PrerenderBundle
) => {
    await hooksOf(config).artifacts?.({
        bundle,
        mode: config.mode,
        outDir: config.outDir
    });
};

/** The source keys of every island the rendered routes hydrate. */
export const islandSourcesOf = (rendered: RenderedRoute[]) =>
    Array.from(
        new Set(
            rendered.flatMap(({ hydrate }) =>
                hydrate.islands.map(({ source }) => source)
            )
        )
    ).sort();

export interface PrerenderRunOptions {
    /**
     * Rebuilds the client with an islands entry for these source keys, or
     * with none when the list is empty. The routes then render again.
     */
    rebuild?: (sources: string[]) => Promise<void>;
}

// Gzip bytes each route's app page loads in an app-only build, from its
// shell: an unpruned shell can script chunks the app never imports.
const appPageBytes = async (outDir: string, rendered: RenderedRoute[]) => {
    const files = await readBuildFiles(outDir);
    const bytes = new Map<string, number>();

    for (const { route, shell } of rendered) {
        const shellFile = shellFileOf(outDir, shell);
        const html = await readFile(
            (await exists(shellFile))
                ? shellFile
                : routeOutputPath(outDir, shell),
            'utf8'
        );

        bytes.set(route, files.gzipSize(await files.pageOf(html)));
    }

    return bytes;
};

// The decision an earlier `loom build` recorded, for a prerender re-run.
const recordedDecision = async (outDir: string) => {
    try {
        const manifest = JSON.parse(
            await readFile(path.join(outDir, MANIFEST_FILE), 'utf8')
        ) as RenderManifest;

        return manifest.hydrate;
    } catch {
        return undefined;
    }
};

/**
 * Runs the prerender phase against an existing `outDir`: loads the bundle,
 * runs `setup`, renders every enumerated route, decides `auto` hydration
 * when it rebuilt with islands, then runs `artifacts`. Re-runnable.
 */
export const prerender = async (
    config: ResolvedConfig,
    { rebuild }: PrerenderRunOptions = {}
) => {
    hooksOf(config);

    let bundle = await loadBundle(config.outDir);

    await runSetup(config, bundle);

    // Held back until it's clear no rebuild follows.
    const firstReport: string[] = [];
    // A re-run can't measure the app-only build, so it keeps the decision the
    // build recorded.
    let decision =
        !rebuild &&
        config.mode === 'production' &&
        config.render.hydrate.mode === 'auto'
            ? await recordedDecision(config.outDir)
            : undefined;
    let rendered = await renderRoutes(config, bundle, undefined, {
        decision,
        planIslands: !!rebuild,
        report: (line) => firstReport.push(line)
    });
    const sources = islandSourcesOf(rendered);

    if (rebuild && sources.length && !(await readIslandsFiles(config.outDir))) {
        const baseline = await appPageBytes(config.outDir, rendered);

        console.info(
            `> islands: rebuilding with an islands entry for ${sources.length} component(s)`
        );
        await rebuild(sources);

        // The probe and the new bundle settle it, before any route renders.
        const files = await readIslandsFiles(config.outDir);
        const { navigation } = config.render.hydrate;

        decision =
            files &&
            decideHydration(
                rendered.map(({ hydrate, route, shell }) => {
                    const { route: boot, upgrade } = bootJsOf(
                        files,
                        shell,
                        hydrate.mode,
                        hydrate.islands.map(({ source }) => source),
                        navigation
                    );

                    return {
                        baseline: baseline.get(route)!,
                        boot,
                        hasIslands: hydrate.islands.length > 0,
                        mode: hydrate.mode,
                        route,
                        source: hydrate.source,
                        upgrade
                    };
                }),
                config.render.hydrate
            );

        if (decision?.mode === 'app') {
            const pinned = islandSourcesOf(
                rendered.filter(({ hydrate }) => hydrate.source === 'explicit')
            );

            console.info(
                `> islands: rejected by the hydration decision; rebuilding ${pinned.length ? `with an islands entry for ${pinned.length} pinned component(s)` : 'without islands'}`
            );
            await rebuild(pinned);
        }

        bundle = await loadBundle(config.outDir);
        await runSetup(config, bundle);
        rendered = await renderRoutes(config, bundle, undefined, { decision });
    } else {
        firstReport.forEach((line) => console.info(line));
    }

    decision && console.info(describeDecision(decision));
    config.mode === 'production' &&
        (await writeServerOutput(config, bundle, rendered, decision));
    await runArtifacts(config, bundle);
    config.mode === 'production' || (await writeReactiveFiles(config, bundle));
    console.info(`> prerender complete: ${rendered.length} route(s).`);
};

/**
 * Writes `server/manifest.json` and, when a route or pattern renders on
 * request, `server/handler.js`.
 */
export const writeServerOutput = async (
    config: ResolvedConfig,
    bundle: PrerenderBundle,
    rendered: RenderedRoute[],
    decision?: HydrationDecision
) => {
    const manifest = createManifest(
        rendered,
        config,
        changeSourceNamesOf(bundle),
        (route) => shellRouteOf(route, config.routes),
        decision,
        await checkReactiveFiles(config, bundle, rendered)
    );

    Object.entries(manifest.patterns).forEach(([pattern, { mode }]) =>
        console.info(`> ${pattern} → ${mode} (rule)`)
    );
    await writeManifest(config.outDir, manifest);
    await injectDocumentRoutes(
        config.outDir,
        documentRoutesOf(manifest),
        config.render.hydrate.navigation === 'upgrade' &&
            Object.values(manifest.routes).some(
                ({ hydrate }) => hydrate.islands.length > 0
            )
            ? `/${SPA_ENTRY_NAME}.js`
            : undefined
    );

    // A re-run must not leave a handler from an earlier selection behind.
    await rm(path.join(config.outDir, HANDLER_FILE), { force: true });

    needsHandler(manifest) && (await emitHandler(config, manifest));
};

export type { PrerenderOptions };
