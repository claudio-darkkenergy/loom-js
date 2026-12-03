// `server/manifest.json`: every enumerated route and `render.routes` pattern
// with its mode, how it was chosen and what it read. Adapters and the server
// handler read it; visit values never reach it, only names.
import type { RenderDependencies, RenderMode, ResolvedConfig } from './config';
import type { RenderedRoute } from './prerender';
import type { ModeSource } from './render-modes';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const MANIFEST_FILE = 'server/manifest.json';

export interface ManifestRoute {
    dependencies: RenderDependencies;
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
 */
export const createManifest = (
    rendered: RenderedRoute[],
    config: ResolvedConfig,
    changeSources: string[],
    shellOf: (route: string) => string
): RenderManifest => ({
    build: randomUUID().slice(0, 8),
    changeSources,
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
        rendered.map(({ dependencies, mode, reason, route, shell, source }) => [
            route,
            { dependencies, mode, reason, shell, source }
        ])
    ),
    version: 1
});

/** Whether any route or pattern renders on request. */
export const needsHandler = ({ patterns, routes }: RenderManifest) =>
    [...Object.values(routes), ...Object.values(patterns)].some(
        ({ mode }) => mode === 'server' || mode === 'reactive'
    );

/** Writes the manifest under `outDir`. */
export const writeManifest = async (
    outDir: string,
    manifest: RenderManifest
) => {
    const manifestPath = path.join(outDir, MANIFEST_FILE);

    await mkdir(path.dirname(manifestPath), { recursive: true });
    await writeFile(manifestPath, `${JSON.stringify(manifest, null, 4)}\n`);
};
