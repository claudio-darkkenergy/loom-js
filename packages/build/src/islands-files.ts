// What a page loads, read from the built output: the app entry's closure and
// page chunks, the islands entry's registry (source key → chunk) when there
// is one, and gzip sizes for the report and the hydration decision.
import { routeScopeOf } from '@loom-js/esbuild-plugin-html-split';

import { ISLANDS_ENTRY_NAME } from './islands';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

const STATIC_IMPORT = /(?:from|import)\s*"(\.{1,2}\/[^"]+\.js)"/g;
const MODULE_SCRIPT_SRC =
    /<script\b(?=[^>]*type="module")[^>]*\bsrc="\/([^"]+\.js)"/g;
const DYNAMIC_IMPORT = /import\(\s*"(\.{1,2}\/[^"]+\.js)"\s*\)/g;
// `"<key>": () => import("./chunk.js")…`, possibly inside the helper call
// esbuild's `keepNames` wraps functions in.
const REGISTRY_ENTRY =
    /"([^"]+#[^"]+)"\s*:\s*(?:[\w$]+\(\s*)?(?:async\s*)?\(\)\s*=>\s*import\(\s*"(\.{1,2}\/[^"]+\.js)"\s*\)/g;

const exists = (filePath: string) =>
    access(filePath).then(
        () => true,
        () => false
    );

export interface BuildFiles {
    /** Gzip bytes of a set of output files (paths from `outDir`). */
    gzipSize(files: Iterable<string>): number;
    /** The app entry and its static closure. */
    app: string[];
    /**
     * What an app page of a route section loads: `app` plus the section's
     * page chunks and their closures, or `undefined` when no chunk matches.
     */
    appRouteOf(shellRoute: string): string[] | undefined;
    /** What a page whose HTML is `html` loads: its module scripts' closures. */
    pageOf(html: string): Promise<string[]>;
}

export interface IslandsFiles extends BuildFiles {
    /** The islands entry and its static closure. */
    boot: string[];
    /** Each source key's chunk and its static closure, minus `boot`. */
    chunksOf(source: string): string[];
}

// Reads output files once each, and their static-import closures.
const createReader = (outDir: string) => {
    const sources = new Map<string, string>();
    const read = async (file: string) => {
        if (!sources.has(file)) {
            sources.set(
                file,
                await readFile(path.join(outDir, file), 'utf8').catch(() => '')
            );
        }

        return sources.get(file)!;
    };
    // An import specifier from `file`, as a path from `outDir`.
    const resolveFrom = (file: string, specifier: string) =>
        path.posix.normalize(
            path.posix.join(path.posix.dirname(file), specifier)
        );
    const closure = async (file: string, seen = new Set<string>()) => {
        if (seen.has(file)) {
            return seen;
        }

        seen.add(file);

        for (const [, specifier] of (await read(file)).matchAll(
            STATIC_IMPORT
        )) {
            await closure(resolveFrom(file, specifier!), seen);
        }

        return seen;
    };
    const gzipSize = (files: Iterable<string>) =>
        Array.from(new Set(files)).reduce(
            (total, file) => total + gzipSync(sources.get(file) ?? '').length,
            0
        );

    return { closure, gzipSize, read, resolveFrom };
};

const readAppFiles = async (
    reader: ReturnType<typeof createReader>
): Promise<BuildFiles> => {
    const { closure, gzipSize, read, resolveFrom } = reader;
    const app = await closure('static/js/spa.js');
    // Each page chunk the app imports lazily, with its static closure. Page
    // chunks are named after their route scope (html-split's convention).
    const pageChunks = new Map<string, Set<string>>();

    for (const file of app) {
        for (const [, specifier] of (await read(file)).matchAll(
            DYNAMIC_IMPORT
        )) {
            const chunk = resolveFrom(file, specifier!);

            pageChunks.set(chunk, await closure(chunk));
        }
    }

    const appRouteOf = (shellRoute: string) => {
        const prefix = `${routeScopeOf(shellRoute).slice(1)}-`;
        const files = new Set(app);
        let matched = false;

        pageChunks.forEach((chunkFiles, chunk) => {
            if (path.posix.basename(chunk).startsWith(prefix)) {
                matched = true;
                chunkFiles.forEach((file) => files.add(file));
            }
        });

        return matched ? Array.from(files) : undefined;
    };

    const pageOf = async (html: string) => {
        const files = new Set<string>();

        for (const [, file] of html.matchAll(MODULE_SCRIPT_SRC)) {
            await closure(file!, files);
        }

        return Array.from(files);
    };

    return { app: Array.from(app), appRouteOf, gzipSize, pageOf };
};

/**
 * Reads the built app entry and its page chunks, with or without an islands
 * entry. Paths are posix, from `outDir`.
 * @param outDir The build directory.
 */
export const readBuildFiles = (outDir: string) =>
    readAppFiles(createReader(outDir));

/**
 * Reads the built islands entry, or `undefined` when the build has none.
 * Paths are posix, from `outDir`.
 * @param outDir The build directory.
 */
export const readIslandsFiles = async (
    outDir: string
): Promise<IslandsFiles | undefined> => {
    const entryFile = `${ISLANDS_ENTRY_NAME}.js`;

    if (!(await exists(path.join(outDir, entryFile)))) {
        return undefined;
    }

    const reader = createReader(outDir);
    const { closure, read, resolveFrom } = reader;
    const boot = await closure(entryFile);
    const registry = new Map<string, string[]>();

    for (const [, source, specifier] of (await read(entryFile)).matchAll(
        REGISTRY_ENTRY
    )) {
        registry.set(
            source!,
            Array.from(
                await closure(resolveFrom(entryFile, specifier!))
            ).filter((file) => !boot.has(file))
        );
    }

    return {
        ...(await readAppFiles(reader)),
        boot: Array.from(boot),
        chunksOf: (source) => registry.get(source) ?? []
    };
};
