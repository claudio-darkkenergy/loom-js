// The islands entry: one generated module, built with the app, whose registry
// holds a lazy importer per island component. The probe finds the islands,
// and the build rebuilds with this entry only when it finds some, so a build
// without island routes is exactly a build without islands.
import type { Plugin } from 'esbuild';

import type { ResolvedConfig } from './config';
import { APP_ENTRY_GLOBAL, DOCUMENT_ROUTES_GLOBAL } from './islands';
import path from 'node:path';

export const ISLANDS_ENTRY_MODULE = 'loom-islands:entry';

/**
 * The islands entry's source: the optional setup import first, then the
 * registry, the state prime and `hydrateIslands`.
 * @param sources Source keys (`<module path>#<export>`) of the island components.
 * @param root The project root the module paths are relative to.
 * @param setup The setup module's absolute path, if any.
 * @param upgrade Whether island pages upgrade to the app entry the shell names.
 */
export const islandsEntrySource = (
    sources: string[],
    root: string,
    setup?: string,
    upgrade = false
) =>
    [
        ...(setup ? [`import ${JSON.stringify(setup)};`] : []),
        `import { APP_ROOT_ID, STATE_SCRIPT_ID, primeResources } from '@loom-js/core';`,
        `import { hydrateIslands } from '@loom-js/core/islands';`,
        `const registry = {`,
        ...sources.map((key) => {
            const separator = key.lastIndexOf('#');
            const file = path.resolve(root, key.slice(0, separator));
            const exportName = key.slice(separator + 1);

            return `    ${JSON.stringify(key)}: () => import(${JSON.stringify(file)}).then((module) => module[${JSON.stringify(exportName)}]),`;
        }),
        `};`,
        `const payload = document.getElementById(STATE_SCRIPT_ID)?.textContent?.trim();`,
        `payload && primeResources(JSON.parse(payload));`,
        ...(upgrade
            ? [
                  `const entry = window.${APP_ENTRY_GLOBAL};`,
                  `const upgrade = entry ? { documentRoutes: window.${DOCUMENT_ROUTES_GLOBAL}, entry } : undefined;`,
                  `hydrateIslands({ registry, root: document.getElementById(APP_ROOT_ID) ?? undefined, upgrade });`
              ]
            : [
                  `hydrateIslands({ registry, root: document.getElementById(APP_ROOT_ID) ?? undefined });`
              ])
    ].join('\n');

/** Serves the generated entry to esbuild as a virtual module. */
export const islandsEntryPlugin = (contents: string, root: string): Plugin => ({
    name: 'loom-islands-entry',
    setup(build) {
        build.onResolve({ filter: /^loom-islands:entry$/ }, () => ({
            namespace: 'loom-islands',
            path: 'entry'
        }));
        build.onLoad({ filter: /.*/, namespace: 'loom-islands' }, () => ({
            contents,
            loader: 'js',
            resolveDir: root
        }));
    }
});

/** Whether a build generates the islands entry. */
export const buildsIslands = (config: ResolvedConfig) =>
    config.mode === 'production' &&
    !!config.prerender &&
    config.render.hydrate.mode !== 'app';
