// What an island page loads, read from the built output: the islands entry's
// registry (source key → chunk) and each file's static-import closure, with
// gzip sizes for the report.
import { routeScopeOf } from '@loom-js/esbuild-plugin-html-split';

import { ISLANDS_ENTRY_NAME } from './islands';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

const STATIC_IMPORT = /(?:from|import)\s*"(\.{1,2}\/[^"]+\.js)"/g;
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

export interface IslandsFiles {
    /** Gzip bytes of a set of output files (paths from `outDir`). */
    gzipSize(files: Iterable<string>): number;
    /** The islands entry and its static closure. */
    boot: string[];
    /** Each source key's chunk and its static closure, minus `boot`. */
    chunksOf(source: string): string[];
    /** The app entry and its static closure. */
    app: string[];
    /**
     * What an app page of a route section loads: `app` plus the section's
     * page chunks and their closures, or `undefined` when no chunk matches.
     */
    appRouteOf(shellRoute: string): string[] | undefined;
}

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
    const boot = await closure(entryFile);
    const app = await closure('static/js/spa.js');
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

    return {
        app: Array.from(app),
        appRouteOf,
        boot: Array.from(boot),
        chunksOf: (source) => registry.get(source) ?? [],
        gzipSize: (files) =>
            Array.from(new Set(files)).reduce(
                (total, file) =>
                    total + gzipSync(sources.get(file) ?? '').length,
                0
            )
    };
};
