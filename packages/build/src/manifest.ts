// `server/manifest.json`: every enumerated route and `render.routes` pattern
// with its mode, how it was chosen and what it read. Adapters and the server
// handler read it; visit values never reach it, only names.
import type {
    RenderDependencies,
    RenderMode,
    ResolvedConfig,
    StitchMode
} from './config';
import type { HydrationDecision } from './hydration-decision';
import type {
    RenderedHole,
    RenderedHydration,
    RenderedRoute
} from './prerender';
import type { ManifestFile } from './reactive-files';
import type { ModeSource } from './render-modes';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const MANIFEST_FILE = 'server/manifest.json';

export interface ManifestRoute {
    dependencies: RenderDependencies;
    /** The route's holes, each with its cache class. */
    holes: RenderedHole[];
    /** How the route boots: `app` or `islands`, why, and its islands. */
    hydrate: RenderedHydration;
    mode: RenderMode;
    reason: string;
    /** The configured route whose shell the route renders into. */
    shell: string;
    source: ModeSource;
}

export interface ManifestPattern {
    mode: RenderMode;
    /** The shell a path matching the pattern renders into. */
    shell: string;
    source: 'explicit';
}

export interface RenderManifest {
    /** A per-build id; the handler derives the build tag from it. */
    build: string;
    /** The content source names the bundle exports. */
    changeSources: string[];
    /** Reactive files by path: what they depend on and their type. */
    files?: Record<string, ManifestFile>;
    /** The `auto` hydration decision, when the build made one. */
    hydrate?: HydrationDecision;
    /** The syntax shells' include markers are written in. */
    stitch: StitchMode;
    patterns: Record<string, ManifestPattern>;
    routes: Record<string, ManifestRoute>;
    version: 1;
}

/**
 * Builds the manifest from a production render.
 * @param rendered The routes `renderRoutes` rendered.
 * @param config The resolved config.
 * @param changeSources The bundle's content source names.
 * @param shellOf Resolves the shell route of a path.
 * @param decision The build's `auto` hydration decision, if any.
 * @param files The build's reactive files.
 */
export const createManifest = (
    rendered: RenderedRoute[],
    config: ResolvedConfig,
    changeSources: string[],
    shellOf: (route: string) => string,
    decision?: HydrationDecision,
    files: Record<string, ManifestFile> = {}
): RenderManifest => ({
    build: randomUUID().slice(0, 8),
    changeSources,
    ...(Object.keys(files).length ? { files } : {}),
    ...(decision ? { hydrate: decision } : {}),
    stitch: config.render.stitch,
    patterns: Object.fromEntries(
        Object.entries(config.render.routes).map(([pattern, mode]) => {
            const prefix = pattern.endsWith('/*')
                ? pattern.slice(0, -2) || '/'
                : pattern;

            return [
                pattern,
                { mode, shell: shellOf(prefix), source: 'explicit' }
            ];
        })
    ),
    routes: Object.fromEntries(
        rendered.map(
            ({
                dependencies,
                holes,
                hydrate,
                mode,
                reason,
                route,
                shell,
                source
            }) => [
                route,
                { dependencies, holes, hydrate, mode, reason, shell, source }
            ]
        )
    ),
    version: 1
});

/**
 * Whether any route or pattern renders on request, any route has a hole, or
 * the build has a reactive file.
 */
export const needsHandler = ({ files, patterns, routes }: RenderManifest) =>
    [...Object.values(routes), ...Object.values(patterns)].some(
        ({ mode }) => mode === 'server' || mode === 'reactive'
    ) ||
    Object.values(routes).some(({ holes }) => holes.length > 0) ||
    Object.keys(files ?? {}).length > 0;

/** Writes the manifest under `outDir`. */
export const writeManifest = async (
    outDir: string,
    manifest: RenderManifest
) => {
    const manifestPath = path.join(outDir, MANIFEST_FILE);

    await mkdir(path.dirname(manifestPath), { recursive: true });
    await writeFile(manifestPath, `${JSON.stringify(manifest, null, 4)}\n`);
};

/**
 * The routes the router must load as documents: every island route, and
 * every server route and server pattern.
 */
export const documentRoutesOf = ({ patterns, routes }: RenderManifest) => [
    ...Object.entries(routes)
        .filter(
            ([, { hydrate, mode }]) =>
                mode === 'server' || hydrate.mode === 'islands'
        )
        .map(([route]) => route),
    ...Object.entries(patterns)
        .filter(([, { mode }]) => mode === 'server')
        .map(([pattern]) => pattern)
];
