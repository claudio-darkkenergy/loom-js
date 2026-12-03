// The prerender phase: renders every route the app enumerates through the
// prerender bundle, injects markup + dehydrated state into the emitted
// shells, and runs the app's `artifacts` hook. The steps are the tool's;
// the app supplies the hooks.
import { injectPrerender } from '@loom-js/core/server';
import { parseHTML } from 'linkedom';

import type {
    PrerenderBundle,
    PrerenderOptions,
    PrerenderOutput,
    RenderDependencies,
    ResolvedConfig
} from './config';
import {
    classOf,
    type HoleClass,
    MAX_QUIET_HOLES,
    stitchShell,
    trimState
} from './holes';
import { createManifest, needsHandler, writeManifest } from './manifest';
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

/** Imports the prerender bundle from `outDir` and checks its exports. */
export const loadBundle = async (outDir: string): Promise<PrerenderBundle> => {
    const bundlePath = path.join(outDir, `${PRERENDER_ENTRY_NAME}.js`);

    if (!(await exists(bundlePath))) {
        throw new Error(
            `[prerender] ${PRERENDER_ENTRY_NAME}.js is missing from ${outDir} — run \`loom build\` first.`
        );
    }

    const bundle = (await import(
        pathToFileURL(bundlePath).href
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
export interface RenderedRoute extends ModeSelection {
    dependencies: RenderDependencies;
    /** Its holes; empty for a server route, which renders whole. */
    holes: RenderedHole[];
    route: string;
    /** The configured route whose shell it renders into. */
    shell: string;
}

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

const reportLine = (
    route: string,
    { mode, reason, source }: ModeSelection,
    dependencies: RenderDependencies,
    holes: RenderedHole[],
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

    return `> ${route} → ${mode} (${source === 'auto' ? reason : `explicit: ${reason}${explicitReads}`})${unpurgeable}${holesNote(holes)}${written ? ` -> ${written}` : ''}`;
};

/**
 * Preserves the pristine shells, renders every enumerated route that isn't
 * `client` into its section's shell, and selects its render mode. A
 * production run writes `index.html` only for `static` routes; a development
 * run writes every rendered route. Re-runnable.
 * @returns Each rendered route, in enumeration order.
 */
export const renderRoutes = async (
    config: ResolvedConfig,
    bundle: PrerenderBundle,
    onStep: StepTracker = () => {}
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
            console.info(`> ${route} → client (explicit: never rendered)`)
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
        const shellHtml = injectFontPreloads(
            await readFile(sourceFile, 'utf8'),
            fontFiles
        );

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
            { holes: isProduction }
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

        rendered.push({
            ...selection,
            dependencies,
            holes,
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
            console.info(reportLine(route, selection, shellReads, holes));
            continue;
        }

        onStep('meta');

        const routeMeta = await hooks.meta?.(route, output, bundle);
        const routeShell = routeMeta
            ? applyRouteMeta(shellHtml as string, routeMeta)
            : (shellHtml as string);

        await mkdir(path.dirname(outPath), { recursive: true });
        await writeFile(
            outPath,
            injectPrerender(
                routeShell,
                probeHoles.length
                    ? {
                          appHtml: stitchShell(
                              output.html,
                              probeHoles,
                              config.render.stitch,
                              route
                          ),
                          // Hole-only keys stay out, so a failed stitch
                          // fetches them instead of priming anonymous data.
                          stateJson: trimState(
                              output.state,
                              shellReads.resources.map(({ key }) => key)
                          )
                      }
                    : { appHtml: output.html, stateJson: output.state }
            )
        );
        console.info(
            reportLine(
                route,
                selection,
                shellReads,
                holes,
                path.relative(outDir, outPath)
            )
        );
    }

    return rendered;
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

/**
 * Runs the prerender phase against an existing `outDir`: loads the bundle,
 * runs `setup`, renders every enumerated route, then runs `artifacts`.
 * Re-runnable.
 */
export const prerender = async (config: ResolvedConfig) => {
    hooksOf(config);

    const bundle = await loadBundle(config.outDir);

    await runSetup(config, bundle);

    const rendered = await renderRoutes(config, bundle);

    config.mode === 'production' &&
        (await writeServerOutput(config, bundle, rendered));
    await runArtifacts(config, bundle);
    console.info(`> prerender complete: ${rendered.length} route(s).`);
};

/**
 * Writes `server/manifest.json` and, when a route or pattern renders on
 * request, `server/handler.js`.
 */
export const writeServerOutput = async (
    config: ResolvedConfig,
    bundle: PrerenderBundle,
    rendered: RenderedRoute[]
) => {
    const manifest = createManifest(
        rendered,
        config,
        changeSourceNamesOf(bundle),
        (route) => shellRouteOf(route, config.routes)
    );

    Object.entries(manifest.patterns).forEach(([pattern, { mode }]) =>
        console.info(`> ${pattern} → ${mode} (rule)`)
    );
    await writeManifest(config.outDir, manifest);

    // A re-run must not leave a handler from an earlier selection behind.
    await rm(path.join(config.outDir, HANDLER_FILE), { force: true });

    needsHandler(manifest) && (await emitHandler(config, manifest));
};

export type { PrerenderOptions };
