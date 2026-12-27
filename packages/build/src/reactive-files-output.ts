// The build's side of reactive files: a production build checks each path
// and runs each function once without writing it; a development run writes
// them, so `loom dev` serves the same paths.
import type {
    PrerenderBundle,
    ReactiveFileOutput,
    ResolvedConfig
} from './config';
import type { RenderedRoute } from './prerender';
import type { ManifestFile } from './reactive-files';
import { matchRule } from './render-modes';
import { access, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const exists = (filePath: string) =>
    access(filePath).then(
        () => true,
        () => false
    );

const filesOf = (config: ResolvedConfig) =>
    Object.entries(config.prerender?.files ?? {});

const run = async (
    filePath: string,
    render: (
        bundle: PrerenderBundle
    ) => ReactiveFileOutput | Promise<ReactiveFileOutput>,
    bundle: PrerenderBundle
) => {
    try {
        return await render(bundle);
    } catch (error) {
        throw new Error(
            `[prerender] reactive file ${filePath} failed: ${error instanceof Error ? error.message : String(error)}`
        );
    }
};

const assertFree = async (
    filePath: string,
    config: ResolvedConfig,
    rendered: RenderedRoute[]
) => {
    const rule = matchRule(filePath, config.render.routes);

    if (rendered.some(({ route }) => route === filePath)) {
        throw new Error(
            `[prerender] reactive file "${filePath}" is also a route.`
        );
    }

    if (rule) {
        throw new Error(
            `[prerender] reactive file "${filePath}" is covered by the render rule ${rule.pattern}.`
        );
    }

    if (await exists(path.join(config.outDir, filePath))) {
        throw new Error(
            `[prerender] reactive file "${filePath}" is a path the build writes a file to; a host serves files first.`
        );
    }
};

/**
 * Checks and runs every reactive file once for a production build, and
 * returns them as the manifest records them.
 * @param config The resolved config.
 * @param bundle The loaded prerender bundle, after `setup`.
 * @param rendered The routes the build rendered.
 */
export const checkReactiveFiles = async (
    config: ResolvedConfig,
    bundle: PrerenderBundle,
    rendered: RenderedRoute[]
) => {
    const manifestFiles: Record<string, ManifestFile> = {};

    for (const [filePath, render] of filesOf(config)) {
        await assertFree(filePath, config, rendered);

        const { keys, type } = await run(filePath, render, bundle);

        manifestFiles[filePath] = { keys, type };
        console.info(`> ${filePath} → reactive file (${keys.join(', ')})`);
    }

    return manifestFiles;
};

/**
 * Writes every reactive file into a development build.
 * @param config The resolved config.
 * @param bundle The loaded prerender bundle, after `setup`.
 */
export const writeReactiveFiles = async (
    config: ResolvedConfig,
    bundle: PrerenderBundle
) => {
    for (const [filePath, render] of filesOf(config)) {
        const { body } = await run(filePath, render, bundle);
        const target = path.join(config.outDir, filePath);

        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, body);
    }
};
