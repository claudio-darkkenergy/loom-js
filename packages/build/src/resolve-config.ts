import type {
    ConfigEnv,
    LoomConfig,
    LoomConfigExport,
    Mode,
    PrerenderOptions,
    ReactiveFile,
    ResolveOptions,
    ResolvedConfig
} from './config';
import { validateReactiveFiles } from './reactive-files';
import { validateRenderOptions } from './render-modes';
import path from 'node:path';

export const DEFAULT_OUT_DIR = 'build';
export const DEFAULT_PORT = 3000;

/**
 * Production unless asked otherwise: an explicit `--mode` wins, then
 * `NODE_ENV=development` — CI build environments often set neither.
 */
export const resolveMode = (
    explicit?: string,
    env: NodeJS.ProcessEnv = process.env
): Mode => {
    if (explicit === 'development' || explicit === 'production') {
        return explicit;
    }

    if (explicit) {
        throw new Error(
            `[loom] unknown mode "${explicit}" — use "development" or "production".`
        );
    }

    return env.NODE_ENV === 'development' ? 'development' : 'production';
};

/** Unwraps the function form, then fills every default. */
export const resolveConfig = async (
    configExport: LoomConfigExport,
    { configFile, cwd = process.cwd(), mode, outDir }: ResolveOptions
): Promise<ResolvedConfig> => {
    const env: ConfigEnv = { mode };
    const config: LoomConfig =
        typeof configExport === 'function'
            ? await configExport(env)
            : configExport;

    if (!config.entry) {
        throw new Error('[loom] config needs an `entry` module.');
    }

    const root = path.resolve(cwd, config.root ?? '.');

    if (![undefined, 'dev', 'lazy', false].includes(config.devtools)) {
        throw new Error(
            `[loom] unknown devtools setting ${JSON.stringify(config.devtools)} — use "dev", "lazy" or false.`
        );
    }

    if (![undefined, 'precompile', 'runtime'].includes(config.templates)) {
        throw new Error(
            `[loom] unknown templates setting ${JSON.stringify(config.templates)} — use "precompile" or "runtime".`
        );
    }

    if (
        config.adapter !== undefined &&
        (typeof config.adapter?.adapt !== 'function' ||
            !Array.isArray(config.adapter.stitch))
    ) {
        throw new Error(
            "[loom] `adapter` is not an adapter object. If it is an adapter package's function, call it."
        );
    }

    validateReactiveFiles(
        config.prerender?.files as Record<string, ReactiveFile> | undefined
    );

    const render = validateRenderOptions(config.render);

    return {
        adapter: config.adapter,
        configSource: configFile ? { cwd, file: configFile } : undefined,
        copy: config.copy ?? [],
        define: config.define ?? {},
        devtools: config.devtools ?? 'dev',
        devtoolsExplicit: config.devtools !== undefined,
        entry: config.entry,
        esbuild: config.esbuild,
        html: config.html ?? {},
        templates: config.templates ?? 'precompile',
        mode,
        outDir: path.resolve(root, outDir ?? config.outDir ?? DEFAULT_OUT_DIR),
        prerender: config.prerender as PrerenderOptions | undefined,
        publicDir: config.publicDir,
        render,
        root,
        routes: config.routes?.length ? config.routes : ['/'],
        server: { port: DEFAULT_PORT, ...config.server },
        styles: config.styles ?? []
    };
};
