// Emits `server/handler.js`: one ES module bundling the handler runtime, the
// prerender bundle, the config's `setup` / `meta` hooks, the pristine shells,
// the manifest and linkedom, so it needs no `node_modules` at runtime.
import { type BuildOptions, build as esbuildBuild, type Plugin } from 'esbuild';

import type { ResolvedConfig } from './config';
import type { RenderManifest } from './manifest';
import { shellFileOf, routeOutputPath } from './prerender';
import { PRERENDER_ENTRY_NAME } from './template';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const HANDLER_FILE = 'server/handler.js';

const exists = (filePath: string) =>
    access(filePath).then(
        () => true,
        () => false
    );

// The runtime ships beside this module in `dist/`.
const distDir = () => path.dirname(fileURLToPath(import.meta.url));

// The config imports `defineConfig` from this package; the handler needs
// only the identity, not the build tool.
const stubBuildTool: Plugin = {
    name: 'loom-stub-build-tool',
    setup(build) {
        build.onResolve({ filter: /^@loom-js\/build$/ }, () => ({
            namespace: 'loom-stub',
            path: 'build'
        }));
        build.onLoad({ filter: /.*/, namespace: 'loom-stub' }, () => ({
            contents: 'export const defineConfig = (config) => config;',
            loader: 'js'
        }));
    }
};

/** esbuild options for one self-contained ES module that runs on Node. */
export const NODE_MODULE_OPTIONS = {
    // Some bundled CommonJS calls `require` for Node builtins.
    banner: {
        js: `import { createRequire as __loomCreateRequire } from 'node:module'; const require = __loomCreateRequire(import.meta.url);`
    },
    bundle: true,
    format: 'esm',
    logLevel: 'silent',
    minify: true,
    platform: 'node',
    target: 'node20'
} satisfies BuildOptions;

/** The pristine shell of every configured route, as the handler serves them. */
export const readShells = async (config: ResolvedConfig) => {
    const shells: Record<string, string> = {};

    for (const route of config.routes) {
        const shellFile = shellFileOf(config.outDir, route);
        const source = (await exists(shellFile))
            ? shellFile
            : routeOutputPath(config.outDir, route);

        (await exists(source)) &&
            (shells[route] = await readFile(source, 'utf8'));
    }

    return shells;
};

/**
 * Bundles the handler for a production build whose manifest has a `server`
 * or `reactive` route or pattern.
 * @param config The resolved config.
 * @param manifest The build's manifest.
 */
export const emitHandler = async (
    config: ResolvedConfig,
    manifest: RenderManifest
) => {
    const shells = await readShells(config);
    const bundlePath = path.join(config.outDir, `${PRERENDER_ENTRY_NAME}.js`);
    const configFile = config.configSource?.file;

    configFile ||
        console.warn(
            '[loom] the handler runs without `prerender.setup` and `meta`: resolveConfig had no `configFile`.'
        );

    const contents = [
        `import { parseHTML } from 'linkedom';`,
        `import { createHandler } from './handler-runtime.mjs';`,
        `import * as bundle from ${JSON.stringify(bundlePath)};`,
        configFile
            ? `import configExport from ${JSON.stringify(configFile)};`
            : 'const configExport = {};',
        `const config = typeof configExport === 'function' ? await configExport({ mode: 'production' }) : configExport;`,
        `const handler = createHandler({`,
        `    bundle,`,
        `    createWindow: () => parseHTML('<!DOCTYPE html><html><head></head><body></body></html>').window,`,
        `    files: config.prerender?.files,`,
        `    manifest: ${JSON.stringify(manifest)},`,
        `    meta: config.prerender?.meta,`,
        `    setup: config.prerender?.setup,`,
        `    shells: ${JSON.stringify(shells)}`,
        `});`,
        `export default handler;`
    ].join('\n');

    await esbuildBuild({
        ...NODE_MODULE_OPTIONS,
        outfile: path.join(config.outDir, HANDLER_FILE),
        plugins: [stubBuildTool],
        stdin: {
            contents,
            loader: 'js',
            resolveDir: distDir(),
            sourcefile: 'loom-handler-entry.js'
        }
    });

    console.info(`> server handler -> ${HANDLER_FILE}`);
};
