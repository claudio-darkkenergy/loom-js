// The server handler's runtime: renders `server` and `reactive` paths per
// request, serves each hole's fragment, and serves each content source's
// changes endpoint. Bundled into
// `server/handler.js` with the prerender bundle, the shells and the manifest,
// so it imports nothing from Node and nothing at runtime.
import { injectPrerender } from '@loom-js/core/server';

import { changeTags, responseTags } from './cache-tags';
import type {
    PrerenderBundle,
    PrerenderOutput,
    ReactiveFile,
    RouteMeta
} from './config';
import {
    contentVersion,
    VERSION_HEADER,
    withVersionMeta
} from './content-version';
import {
    classOf,
    extractHole,
    FRAGMENT_PREFIX,
    fragmentBody,
    parseFragmentPath,
    stitchShell,
    trimState
} from './holes';
import { islandStateKeys, toIslandShell } from './islands';
import type { RenderManifest } from './manifest';
import { changedFilesOf } from './reactive-files';
import {
    describeVisitRead,
    matchRule,
    unenumeratedModeOf
} from './render-modes';
import { applyRouteMeta } from './route-meta';

export const CHANGES_PREFIX = '/_loom/changes/';

export interface HandlerOptions {
    bundle: PrerenderBundle;
    /** The environment secrets are read from, per request. Default `process.env`. */
    env?: Record<string, string | undefined>;
    manifest: RenderManifest;
    /** `prerender.meta` from the config, when it has one. */
    meta?: (
        route: string,
        output: PrerenderOutput,
        bundle: PrerenderBundle
    ) => RouteMeta | undefined | Promise<RouteMeta | undefined>;
    /** A fresh DOM window per render. */
    createWindow: () => object;
    /** `prerender.files` from the config, by path. */
    files?: Record<string, ReactiveFile>;
    /** `prerender.setup` from the config, run once before the first render. */
    setup?: (bundle: PrerenderBundle) => void | Promise<void>;
    /** Pristine shells by configured route. */
    shells: Record<string, string>;
}

/** A fetch-shaped handler. */
export interface ServerHandler {
    fetch(request: Request): Promise<Response>;
}

const NOT_FOUND = () =>
    new Response('Not found', {
        headers: { 'cache-control': 'no-store' },
        status: 404
    });

const SHARED_CACHE = 'public, max-age=0, s-maxage=31536000';

const keysOf = (resources: { key: string }[] = []) =>
    resources.map(({ key }) => key);

const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), {
        headers: {
            'cache-control': 'no-store',
            'content-type': 'application/json'
        },
        status
    });

/** The env var holding a source's secret: `contentful` → `LOOM_CHANGES_SECRET_CONTENTFUL`. */
export const secretNameOf = (source: string) =>
    `LOOM_CHANGES_SECRET_${source.toUpperCase().replaceAll('-', '_')}`;

// Compares without an early exit, so timing doesn't reveal a prefix match.
const sameSecret = (received: string, expected: string) => {
    let difference = received.length ^ expected.length;

    for (let index = 0; index < expected.length; index++) {
        difference |=
            (received.charCodeAt(index) || 0) ^ expected.charCodeAt(index);
    }

    return difference === 0;
};

const normalizePath = (pathname: string) =>
    pathname.length > 1 && pathname.endsWith('/')
        ? pathname.slice(0, -1)
        : pathname;

// The longest configured route that is a path-prefix of `path`.
const shellOf = (path: string, shells: Record<string, string>) =>
    Object.keys(shells)
        .filter(
            (shell) =>
                shell === '/' || path === shell || path.startsWith(`${shell}/`)
        )
        .sort((left, right) => right.length - left.length)[0] ?? '/';

const processEnv = () =>
    (
        globalThis as {
            process?: { env?: Record<string, string | undefined> };
        }
    ).process?.env ?? {};

/**
 * Creates the handler `server/handler.js` exports.
 * @param options The bundle, manifest, shells and config hooks.
 */
export const createHandler = ({
    bundle,
    createWindow,
    env,
    files,
    manifest,
    meta,
    setup,
    shells
}: HandlerOptions): ServerHandler => {
    let ready: Promise<void> | undefined;
    const patternModes = Object.fromEntries(
        Object.entries(manifest.patterns).map(([pattern, { mode }]) => [
            pattern,
            mode
        ])
    );

    const setupOnce = () => {
        ready ??= Promise.resolve(setup?.(bundle)).catch((error) => {
            // A failed setup retries on the next request.
            ready = undefined;
            throw error;
        });

        return ready;
    };

    const modeOf = (path: string) =>
        manifest.routes[path]?.mode ?? unenumeratedModeOf(path, patternModes);

    const shellRouteOf = (path: string) => {
        const known = manifest.routes[path]?.shell;

        if (known) {
            return known;
        }

        const rule = matchRule(path, patternModes);

        return rule
            ? (manifest.patterns[rule.pattern]?.shell ?? shellOf(path, shells))
            : shellOf(path, shells);
    };

    const renderPath = async (request: Request, path: string) => {
        const mode = modeOf(path);
        const url = new URL(request.url);
        const isServer = mode === 'server';
        const isIslands = manifest.routes[path]?.hydrate?.mode === 'islands';

        try {
            await setupOnce();

            // A server path renders whole, with the visitor's request. A
            // reactive shell is shared, so it never sees the visitor's
            // headers, and its holes become include markers.
            const output = await bundle.prerenderRoute(
                url.href,
                createWindow(),
                isServer ? request : new Request(url.href),
                { holes: !isServer, islands: isIslands }
            );
            const holes = output.holes ?? [];
            const reads = output.shell ?? output.dependencies;
            const sectionShell =
                shells[shellRouteOf(path)] ?? shells['/'] ?? '';
            const islands = isIslands ? (output.islands ?? []) : [];
            const shell = isIslands
                ? toIslandShell(sectionShell, islands.length > 0)
                : sectionShell;
            const shellKeys = keysOf(reads?.resources);
            // Island pages dehydrate only what their islands read.
            const stateKeys = isIslands
                ? islandStateKeys(islands, shellKeys)
                : shellKeys;
            const routeMeta = await meta?.(path, output, bundle);
            const html = injectPrerender(
                routeMeta ? applyRouteMeta(shell, routeMeta) : shell,
                holes.length || isIslands
                    ? {
                          appHtml: stitchShell(
                              output.html,
                              holes,
                              manifest.stitch,
                              path,
                              url.search
                          ),
                          stateJson: trimState(output.state, stateKeys)
                      }
                    : { appHtml: output.html, stateJson: output.state }
            );
            const headers: Record<string, string> = {
                'content-type': 'text/html; charset=utf-8'
            };
            const visitReads = reads?.visit ?? [];
            let body = html;

            if (isServer) {
                headers['cache-control'] = 'private, no-store';
            } else if (visitReads.length) {
                // A path the probe never covered read the visit outside a
                // hole: render it correctly, never share it, and say so.
                headers['cache-control'] = 'no-store';
                console.warn(
                    `[loom] reactive ${path} read the visit (${visitReads.map(describeVisitRead).join(', ')}) — served uncached; make it server.`
                );
            } else {
                headers['cache-control'] = SHARED_CACHE;
                headers['cache-tag'] = responseTags(
                    shellKeys,
                    manifest.build
                ).join(',');
                headers[VERSION_HEADER] = contentVersion(
                    output.state,
                    shellKeys
                );
                body = withVersionMeta(html, headers[VERSION_HEADER]);
            }

            return new Response(body, { headers, status: 200 });
        } catch (error) {
            console.error(`[loom] rendering ${path} failed:`, error);

            return new Response('Internal Server Error', {
                headers: { 'cache-control': 'no-store' },
                status: 500
            });
        }
    };

    const renderFragment = async (request: Request, pathname: string) => {
        const fragment = parseFragmentPath(pathname);
        const pageMode = fragment && modeOf(fragment.pagePath);

        // Only pages that can have holes have fragments.
        if (!fragment || (pageMode !== 'static' && pageMode !== 'reactive')) {
            return NOT_FOUND();
        }

        const { holeClass, id, pagePath } = fragment;
        const pageUrl = new URL(pagePath, request.url);

        pageUrl.search = new URL(request.url).search;

        try {
            await setupOnce();

            // The class in the URL is only trusted in the safe direction: a
            // shared fragment never sees the visitor's headers.
            const output = await bundle.prerenderRoute(
                pageUrl.href,
                createWindow(),
                holeClass === 'private' ? request : new Request(pageUrl.href),
                {
                    holes: true,
                    islands:
                        manifest.routes[pagePath]?.hydrate?.mode === 'islands'
                }
            );
            const hole = output.holes?.find((candidate) => candidate.id === id);
            const markup = hole && extractHole(output.html, id);

            if (!hole || markup === undefined) {
                return NOT_FOUND();
            }

            const headers: Record<string, string> = {
                'content-type': 'text/html; charset=utf-8'
            };

            if (holeClass === 'private') {
                headers['cache-control'] = 'private, no-store';
            } else if (classOf(hole) === 'private') {
                // A shared request for a hole that reads headers or cookies.
                headers['cache-control'] = 'no-store';
            } else {
                headers['cache-control'] = SHARED_CACHE;
                headers['cache-tag'] = responseTags(
                    keysOf(hole.resources),
                    manifest.build
                ).join(',');
                headers[VERSION_HEADER] = contentVersion(
                    output.state,
                    keysOf(hole.resources)
                );
            }

            return new Response(
                fragmentBody(
                    markup,
                    trimState(output.state, keysOf(hole.resources))
                ),
                { headers, status: 200 }
            );
        } catch (error) {
            console.error(
                `[loom] rendering fragment ${pathname} failed:`,
                error
            );

            return new Response('Internal Server Error', {
                headers: { 'cache-control': 'no-store' },
                status: 500
            });
        }
    };

    const renderFile = async (path: string, render: ReactiveFile) => {
        try {
            await setupOnce();

            const { body, keys, type } = await render(bundle);

            return new Response(body, {
                headers: {
                    'cache-control': SHARED_CACHE,
                    'cache-tag': responseTags(keys, manifest.build).join(','),
                    'content-type': type
                },
                status: 200
            });
        } catch (error) {
            console.error(`[loom] rendering ${path} failed:`, error);

            return new Response('Internal Server Error', {
                headers: { 'cache-control': 'no-store' },
                status: 500
            });
        }
    };

    const handleChanges = async (request: Request, source: string) => {
        const changeSource = bundle.changeSources?.[source];
        // Read per request, so a rotated secret applies without a restart.
        const secret = (env ?? processEnv())[secretNameOf(source)];

        if (!changeSource || !secret) {
            return NOT_FOUND();
        }

        if (request.method !== 'POST') {
            return json(405, { error: 'POST only' });
        }

        const authorization = request.headers.get('authorization') ?? '';

        if (!sameSecret(authorization, `Bearer ${secret}`)) {
            return json(401, { error: 'unauthorized' });
        }

        try {
            // A source reads content through what `setup` configures.
            await setupOnce();

            const keys = Array.from(new Set(await changeSource(request)));
            const changed = new Set(keys);
            const routes = [
                ...Object.entries(manifest.routes)
                    .filter(([, { dependencies }]) =>
                        dependencies.resources.some(({ key }) =>
                            changed.has(key)
                        )
                    )
                    .map(([route]) => route),
                ...changedFilesOf(manifest.files, changed)
            ];

            return json(200, { keys, routes, source, tags: changeTags(keys) });
        } catch (error) {
            console.error(`[loom] change source ${source} failed:`, error);

            return json(500, { error: `change source ${source} failed` });
        }
    };

    return {
        async fetch(request) {
            const path = normalizePath(new URL(request.url).pathname);

            if (path.startsWith(CHANGES_PREFIX)) {
                return handleChanges(
                    request,
                    path.slice(CHANGES_PREFIX.length)
                );
            }

            if (path.startsWith(FRAGMENT_PREFIX)) {
                return renderFragment(request, path);
            }

            const renderFileOf = manifest.files?.[path] && files?.[path];

            if (renderFileOf) {
                return renderFile(path, renderFileOf);
            }

            const mode = modeOf(path);

            return mode === 'server' || mode === 'reactive'
                ? renderPath(request, path)
                : NOT_FOUND();
        }
    };
};
