// The production prerender bundle: a second build with the client's exact
// options and entries (so css-module names match), every module annotated;
// only the prerender entry's closure is kept, over the client build's copy.
import { build as esbuildBuild } from 'esbuild';

import type { ResolvedConfig } from './config';
import { createBuildOptions } from './esbuild-options';
import { PRERENDER_ENTRY_NAME } from './template';
import { copyFile, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

// Static and dynamic imports of emitted chunks, by relative specifier.
const CHUNK_IMPORT = /(?:from|import)\s*\(?\s*["'](\.{1,2}\/[^"']+\.js)["']/g;

/**
 * The files a built entry loads: itself and every chunk it imports,
 * statically or dynamically, as paths from `outDir` (posix).
 * @param outDir The build directory.
 * @param entryFile The entry's path from `outDir`.
 */
export const outputClosure = async (outDir: string, entryFile: string) => {
    const seen = new Set<string>();
    const pending = [entryFile];

    for (let file = pending.pop(); file; file = pending.pop()) {
        if (seen.has(file)) {
            continue;
        }

        seen.add(file);

        const source = await readFile(path.join(outDir, file), 'utf8');

        for (const [, specifier] of source.matchAll(CHUNK_IMPORT)) {
            pending.push(
                path.posix.normalize(
                    path.posix.join(path.posix.dirname(file), specifier!)
                )
            );
        }
    }

    return Array.from(seen);
};

/**
 * Builds the annotated prerender bundle into a scratch directory and copies
 * its closure into `config.outDir`, replacing the client build's prerender
 * entry. Run it after every production client build, with the same
 * `islandsEntry`.
 * @param config The resolved config (production, with `prerender`).
 * @param islandsEntry The islands entry's source, when the client has one.
 */
export const bundlePrerender = async (
    config: ResolvedConfig,
    islandsEntry?: string
) => {
    const scratch = await mkdtemp(path.join(tmpdir(), 'loom-prerender-'));

    try {
        await esbuildBuild(
            createBuildOptions({ ...config, outDir: scratch }, islandsEntry, {
                sourceKeys: true
            })
        );

        for (const file of await outputClosure(
            scratch,
            `${PRERENDER_ENTRY_NAME}.js`
        )) {
            const target = path.join(config.outDir, file);

            await mkdir(path.dirname(target), { recursive: true });
            await copyFile(path.join(scratch, file), target);
        }
    } finally {
        await rm(scratch, { force: true, recursive: true });
    }
};
