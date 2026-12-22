// Assembles the esbuild options from a resolved config: the tool's fixed
// layout (`static/js/spa`, `static/styles/*`, `static/js/prerender`) and
// mode-driven defaults, then the config's `esbuild` escape hatch last.
// Every path is absolute and `absWorkingDir` is the project root, so the
// build never depends on the process's working directory.
import { htmlSplit } from '@loom-js/esbuild-plugin-html-split';
import type { BuildOptions } from 'esbuild';
import { copy } from 'esbuild-plugin-copy';

import type { CopyAsset, ResolvedConfig } from './config';
import { devtoolsStage } from './devtools-plugin';
import { ISLANDS_ENTRY_NAME } from './islands';
import { ISLANDS_ENTRY_MODULE, islandsEntryPlugin } from './islands-entry';
import { sourcePlugin } from './source-plugin';
import { PRERENDER_ENTRY_NAME, createTemplate } from './template';
import { templatesStage } from './templates-stage';
import path from 'node:path';

export const SPA_ENTRY_NAME = 'static/js/spa';
export const STYLES_DIR = 'static/styles';
export const PUBLIC_DIR_TARGET = './static';

const styleEntryName = (stylePath: string) =>
    `${STYLES_DIR}/${path.basename(stylePath, path.extname(stylePath))}`;

/** Every configured copy, `publicDir` included, with `from` absolute. */
export const copyAssetsOf = ({
    copy: copies,
    publicDir,
    root
}: ResolvedConfig): CopyAsset[] =>
    [
        ...(publicDir
            ? [{ from: path.join(publicDir, '**/*'), to: PUBLIC_DIR_TARGET }]
            : []),
        ...copies
    ].map(({ from, to }) => ({
        // The copy plugin globs `from` against the process cwd.
        from: path.resolve(root, from),
        to
    }));

/**
 * The esbuild options for a build.
 * @param config The resolved config.
 * @param islandsEntry The generated islands entry's source, when the build has one.
 * @param options `sourceKeys`: the prerender build, which annotates every
 *      module with names and source keys.
 */
export const createBuildOptions = (
    config: ResolvedConfig,
    islandsEntry?: string,
    { sourceKeys = false }: { sourceKeys?: boolean } = {}
): BuildOptions => {
    const isProd = config.mode === 'production';
    const entryPoints: Record<string, string> = {
        [SPA_ENTRY_NAME]: path.resolve(config.root, config.entry)
    };

    for (const stylePath of config.styles) {
        entryPoints[styleEntryName(stylePath)] = path.resolve(
            config.root,
            stylePath
        );
    }

    if (config.prerender) {
        // Build-time-only bundle; the template keeps it out of shells.
        // Sharing the client build keeps css-module class names and the
        // core module instance identical with the shipped app.
        entryPoints[PRERENDER_ENTRY_NAME] = path.resolve(
            config.root,
            config.prerender.entry
        );
    }

    if (islandsEntry !== undefined) {
        // Island-route shells script it; the template keeps it out of
        // every other shell.
        entryPoints[ISLANDS_ENTRY_NAME] = ISLANDS_ENTRY_MODULE;
    }

    const templates = config.templates ?? 'precompile';
    // Core reads templates at runtime only without this; precompiled builds
    // drop the reader.
    const define: Record<string, string> = {
        __DEV__: String(!isProd),
        __LOOM_PRECOMPILED_TEMPLATES__: String(templates === 'precompile')
    };

    for (const [name, value] of Object.entries(config.define)) {
        define[name] = JSON.stringify(value);
    }

    const assets = copyAssetsOf(config);
    const options: BuildOptions = {
        absWorkingDir: config.root,
        bundle: true,
        define,
        entryPoints,
        format: 'esm',
        keepNames: true,
        loader: {
            '.eot': 'file',
            '.ttf': 'file',
            '.woff': 'file',
            '.woff2': 'file',
            '.svg': 'file'
        },
        logLevel: isProd ? 'warning' : 'info',
        minify: isProd,
        outdir: config.outDir,
        plugins: [
            htmlSplit({
                // With the entry points named, the plugin classifies dynamic
                // route chunks as common resources instead of extra entries.
                entryPoints: [SPA_ENTRY_NAME],
                isProd,
                routes: config.routes,
                spa: SPA_ENTRY_NAME,
                template: createTemplate({
                    html: config.html,
                    mode: config.mode,
                    routes: config.routes
                }),
                // Full minify needs one mangle pool across js and css —
                // costs a second build pass, so prod only.
                twoPassCss: isProd
            }),
            ...(assets.length ? [copy({ assets, resolveFrom: 'out' })] : []),
            ...(islandsEntry !== undefined
                ? [islandsEntryPlugin(islandsEntry, config.root)]
                : []),
            sourcePlugin([
                devtoolsStage({
                    active:
                        config.devtools === 'lazy' ||
                        (config.devtools === 'dev' && !isProd),
                    entry: entryPoints[SPA_ENTRY_NAME]!,
                    explicit: config.devtoolsExplicit,
                    sourceKeys,
                    root: config.root,
                    setting: config.devtools
                }),
                templatesStage(templates)
            ])
        ],
        sourcemap: !isProd,
        splitting: true
    };

    return config.esbuild
        ? config.esbuild(options, { mode: config.mode })
        : options;
};
