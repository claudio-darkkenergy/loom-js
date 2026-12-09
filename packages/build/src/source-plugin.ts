// One `onLoad` for every source rewrite the build makes. esbuild runs only
// the first `onLoad` that returns contents, so rewrites run as stages here,
// in order, each on the previous stage's output.
import type { Loader, PartialMessage, Plugin, PluginBuild } from 'esbuild';

import { readFile } from 'node:fs/promises';
import path from 'node:path';

const SOURCE_FILTER = /\.[cm]?[jt]sx?$/;

export interface SourceInput {
    contents: string;
    loader: Loader;
}

export type StageResult = SourceInput | { errors: PartialMessage[] };

export interface SourceStage {
    name: string;
    // Registers the stage's own hooks (`onStart`, virtual modules).
    setup?: (build: PluginBuild) => void;
    // Returns the rewritten source, errors, or `undefined` for no change.
    transform: (
        input: SourceInput,
        filePath: string
    ) => Promise<StageResult | undefined> | StageResult | undefined;
}

/** The loader esbuild would pick for a source file. */
export const loaderOf = (filePath: string): Loader => {
    const extension = path.extname(filePath).slice(1);

    return extension === 'mts' || extension === 'cts'
        ? 'ts'
        : extension === 'mjs' || extension === 'cjs'
          ? 'js'
          : (extension as Loader);
};

/**
 * The esbuild plugin that runs the build's source stages.
 * @param stages The stages, in the order they rewrite.
 */
export const sourcePlugin = (stages: SourceStage[]): Plugin => ({
    name: 'loom-sources',
    setup(build) {
        stages.forEach((stage) => stage.setup?.(build));

        build.onLoad({ filter: SOURCE_FILTER }, async ({ path: filePath }) => {
            if (filePath.endsWith('.d.ts')) {
                return undefined;
            }

            const source = await readFile(filePath, 'utf8');
            let current: SourceInput = {
                contents: source,
                loader: loaderOf(filePath)
            };

            for (const stage of stages) {
                const result = await stage.transform(current, filePath);

                if (result && 'errors' in result) {
                    return { errors: result.errors };
                }

                current = result ?? current;
            }

            return current.contents === source ? undefined : current;
        });
    }
});
