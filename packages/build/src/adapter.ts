// Host adapters: the contract a host's package implements, and the step that
// runs one over a finished production build.
import { build as esbuildBuild } from 'esbuild';

import type { CopyAsset, ResolvedConfig, StitchMode } from './config';
import { copyAssetsOf } from './esbuild-options';
import type { ServerHandler } from './handler-runtime';
import { MANIFEST_FILE, type RenderManifest } from './manifest';
import { ROOT_SHELL_FILE } from './prerender';
import { HANDLER_FILE, NODE_MODULE_OPTIONS } from './server-handler';
import { PRERENDER_ENTRY_NAME } from './template';
import { access, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/** Turns a finished production build into one host's own output. */
export interface Adapter {
    /** Names the adapter in errors. */
    name: string;
    /** The `render.stitch` modes the host can serve. */
    stitch: readonly StitchMode[];
    /** Runs once, after everything else in the build. Throw to fail it. */
    adapt: (context: AdapterContext) => void | Promise<void>;
}

/** One file the host serves as is. */
export interface PublicFile {
    /** The path from `outDir`, with `/` separators. */
    path: string;
    /** Whether the name carries a content hash, so it can be cached forever. */
    immutable: boolean;
}

export interface AdapterContext {
    /** The absolute project root. */
    root: string;
    /** The absolute build directory. */
    outDir: string;
    /** Every public file. Server output and the prerender bundle are left out. */
    files: readonly PublicFile[];
    /** The build's routes and modes. Absent for an app without `prerender`. */
    manifest?: RenderManifest;
    /** The absolute path of `server/handler.js`, when a path renders on request. */
    handlerFile?: string;
    /**
     * Renders a path through the build's server handler, without visitor
     * headers, as a deployment's first request for it would. Present with
     * `handlerFile`.
     */
    render?: (path: string) => Promise<Response>;
    /** The shell unknown paths get, relative to `outDir`. */
    fallbackShell: string;
    /** Bundles one ES module for Node, dependencies included. */
    bundle: (options: {
        contents: string;
        outFile: string;
        /** Where `contents`' imports resolve from. */
        resolveDir: string;
    }) => Promise<void>;
}

const SERVER_DIR = 'server/';
// esbuild's base32 hash, or the html-split plugin's hex one.
const HASHED_NAME = /-[A-Z0-9]{8}\.[a-z0-9]+$/;

const exists = (filePath: string) =>
    access(filePath).then(
        () => true,
        () => false
    );

const isPrivate = (file: string) =>
    file.startsWith(SERVER_DIR) || file.startsWith(`${PRERENDER_ENTRY_NAME}.`);

// The directory a copy's glob starts from; a plain file's own directory.
const globBaseOf = (from: string) => {
    const segments = from.split(path.sep);
    const globIndex = segments.findIndex((segment) =>
        /[*?[\]{}!]/.test(segment)
    );

    return globIndex < 0
        ? path.dirname(from)
        : segments.slice(0, globIndex).join(path.sep) || path.sep;
};

// Whether a configured copy put the file there: such a file keeps its own
// name, so a part that looks like a hash isn't one.
const isCopied = async (outDir: string, file: string, assets: CopyAsset[]) => {
    for (const { from, to } of assets) {
        const relative = path.relative(
            path.resolve(outDir, to),
            path.join(outDir, file)
        );

        if (
            !relative.startsWith('..') &&
            (await exists(path.join(globBaseOf(from), relative)))
        ) {
            return true;
        }
    }

    return false;
};

const publicFilesOf = async (config: ResolvedConfig): Promise<PublicFile[]> => {
    const { outDir } = config;
    const assets = copyAssetsOf(config);
    const entries = await readdir(outDir, {
        recursive: true,
        withFileTypes: true
    });
    const files = entries
        .filter((entry) => entry.isFile())
        .map((entry) =>
            path
                .relative(outDir, path.join(entry.parentPath, entry.name))
                .replaceAll(path.sep, '/')
        )
        .filter((file) => !isPrivate(file))
        .sort();

    return Promise.all(
        files.map(async (file) => ({
            immutable:
                HASHED_NAME.test(file) &&
                !(await isCopied(outDir, file, assets)),
            path: file
        }))
    );
};

const bundle: AdapterContext['bundle'] = async ({
    contents,
    outFile,
    resolveDir
}) => {
    await esbuildBuild({
        ...NODE_MODULE_OPTIONS,
        outfile: outFile,
        stdin: { contents, loader: 'js', resolveDir }
    });
};

// Imports the handler on the first render only, so adapters that never
// render don't load it.
const renderWith = (handlerFile: string) => {
    let handler: Promise<ServerHandler> | undefined;

    return async (route: string) => {
        handler ??= import(pathToFileURL(handlerFile).href).then(
            (module: { default: ServerHandler }) => module.default
        );

        return (await handler).fetch(
            new Request(new URL(route, 'https://loom.invalid'))
        );
    };
};

const contextOf = async (config: ResolvedConfig): Promise<AdapterContext> => {
    const { outDir, root } = config;
    const handlerFile = path.join(outDir, HANDLER_FILE);
    const hasHandler = await exists(handlerFile);

    return {
        bundle,
        fallbackShell: (await exists(path.join(outDir, ROOT_SHELL_FILE)))
            ? ROOT_SHELL_FILE
            : 'index.html',
        files: await publicFilesOf(config),
        handlerFile: hasHandler ? handlerFile : undefined,
        manifest: config.prerender
            ? (JSON.parse(
                  await readFile(path.join(outDir, MANIFEST_FILE), 'utf8')
              ) as RenderManifest)
            : undefined,
        outDir,
        ...(hasHandler ? { render: renderWith(handlerFile) } : {}),
        root
    };
};

const assertStitch = ({ name, stitch }: Adapter, mode: StitchMode) => {
    if (!stitch.includes(mode)) {
        throw new Error(
            `[loom] adapter "${name}" can't serve render.stitch "${mode}" — use ${stitch.map((supported) => `"${supported}"`).join(' or ')}.`
        );
    }
};

/**
 * Wraps a command that produces a build: in production, checks the config's
 * adapter can serve it first, and runs the adapter once after it.
 * @param produce Writes the finished build to `config.outDir`.
 */
export const withAdapter =
    (produce: (config: ResolvedConfig) => Promise<void>) =>
    async (config: ResolvedConfig) => {
        const adapter =
            config.mode === 'production' ? config.adapter : undefined;

        adapter && assertStitch(adapter, config.render.stitch);
        await produce(config);

        if (!adapter) {
            return;
        }

        try {
            await adapter.adapt(await contextOf(config));
        } catch (error) {
            throw new Error(
                `[loom] adapter "${adapter.name}" failed: ${error instanceof Error ? error.message : String(error)}`,
                { cause: error }
            );
        }

        console.info(`> adapter: ${adapter.name}`);
    };
