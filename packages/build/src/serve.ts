// `loom serve`: runs an existing build as a reference CDN. Files first, then
// the server handler, then the root shell. Reactive pages and shared
// fragments are cached by URL and purged when an authorized changes response
// reports one of their tags; SSI and ESI includes are stitched like nginx or
// a CDN would, so every loop runs without a host.
import type { ResolvedConfig, StitchMode } from './config';
import type { ServerHandler } from './handler-runtime';
import { CHANGES_PREFIX } from './handler-runtime';
import { FRAGMENT_PREFIX } from './holes';
import { MANIFEST_FILE, type RenderManifest } from './manifest';
import { ROOT_SHELL_FILE } from './prerender';
import { HANDLER_FILE } from './server-handler';
import { access, readFile, stat } from 'node:fs/promises';
import {
    createServer,
    type IncomingMessage,
    type ServerResponse
} from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const CONTENT_TYPES: Record<string, string> = {
    '.css': 'text/css; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.ico': 'image/x-icon',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json',
    '.mjs': 'text/javascript; charset=utf-8',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.txt': 'text/plain; charset=utf-8',
    '.webp': 'image/webp',
    '.woff2': 'font/woff2',
    '.xml': 'application/xml'
};

interface CachedResponse {
    body: Buffer;
    headers: [string, string][];
    status: number;
    tags: string[];
}

export interface ServeHandle {
    port: number;
    /** Paths whose reactive response is cached right now. */
    cachedPaths: () => string[];
    stop: () => Promise<void>;
}

// The include syntax each stitch mode writes; `client` markers pass through.
const INCLUDE_PATTERNS: Partial<Record<StitchMode, RegExp>> = {
    esi: /<esi:include src="(?<url>[^"]+)" onerror="continue"\/><esi:remove>(?<fallback>[\s\S]*?)<\/esi:remove>/g,
    ssi: /<!--# block name="(?<id>[^"]+)" -->(?<fallback>[\s\S]*?)<!--# endblock --><!--# include virtual="(?<url>[^"]+)" stub="\k<id>" -->/g
};

// The stitch mode the build wrote shells in.
const stitchModeOf = async (outDir: string): Promise<StitchMode> => {
    try {
        const manifest = JSON.parse(
            await readFile(path.join(outDir, MANIFEST_FILE), 'utf8')
        ) as Partial<RenderManifest>;

        return manifest.stitch ?? 'client';
    } catch {
        return 'client';
    }
};

const exists = (filePath: string) =>
    access(filePath).then(
        () => true,
        () => false
    );

// A file under `outDir` for the path: the file itself, or a directory's
// `index.html`. Never one outside `outDir`, and never the server output.
const fileFor = async (outDir: string, pathname: string) => {
    const relative = decodeURIComponent(pathname).replace(/^\/+/, '');

    if (relative.startsWith('server/')) {
        return undefined;
    }

    const candidate = path.resolve(outDir, relative);

    if (!candidate.startsWith(outDir)) {
        return undefined;
    }

    const stats = await stat(candidate).catch(() => undefined);

    if (stats?.isFile()) {
        return candidate;
    }

    const index = path.join(candidate, 'index.html');

    return stats?.isDirectory() && (await exists(index)) ? index : undefined;
};

const readBody = (request: IncomingMessage) =>
    new Promise<Buffer>((resolve, reject) => {
        const chunks: Buffer[] = [];

        request.on('data', (chunk: Buffer) => chunks.push(chunk));
        request.on('end', () => resolve(Buffer.concat(chunks)));
        request.on('error', reject);
    });

const toRequest = async (request: IncomingMessage, origin: string) => {
    const headers = new Headers();

    Object.entries(request.headers).forEach(
        ([name, value]) =>
            value !== undefined &&
            headers.set(name, Array.isArray(value) ? value.join(', ') : value)
    );

    const hasBody = request.method !== 'GET' && request.method !== 'HEAD';

    return new Request(new URL(request.url ?? '/', origin), {
        body: hasBody ? new Uint8Array(await readBody(request)) : undefined,
        headers,
        method: request.method
    });
};

const send = (
    response: ServerResponse,
    { body, headers, status }: Omit<CachedResponse, 'tags'>
) => {
    response.writeHead(status, Object.fromEntries(headers));
    response.end(body);
};

/**
 * Serves `config.outDir` on `server.port` (pass `port: 0` for any free port).
 * @param config The resolved config.
 * @returns The bound port, the cache's paths and a stop function.
 */
export const serve = async (
    config: ResolvedConfig,
    { port = config.server.port }: { port?: number } = {}
): Promise<ServeHandle> => {
    const { outDir } = config;
    const shellPath = path.join(outDir, ROOT_SHELL_FILE);
    const indexPath = path.join(outDir, 'index.html');

    if (!(await exists(shellPath)) && !(await exists(indexPath))) {
        throw new Error(
            `[loom serve] ${outDir} has no build — run \`loom build\` first.`
        );
    }

    const fallbackPath = (await exists(shellPath)) ? shellPath : indexPath;
    const handlerPath = path.join(outDir, HANDLER_FILE);
    const handler = (await exists(handlerPath))
        ? (
              (await import(pathToFileURL(handlerPath).href)) as {
                  default: ServerHandler;
              }
          ).default
        : undefined;
    const cache = new Map<string, CachedResponse>();

    const purge = (tags: string[]) => {
        const purged = new Set(tags);

        for (const [cachedPath, entry] of cache) {
            entry.tags.some((tag) => purged.has(tag)) &&
                cache.delete(cachedPath);
        }
    };

    const stitch = await stitchModeOf(outDir);

    // Every handler response goes through here, keyed by path and query.
    const respondFromHandler = async (
        request: Request,
        cacheKey: string
    ): Promise<CachedResponse | undefined> => {
        if (!handler) {
            return undefined;
        }

        const { pathname } = new URL(request.url);
        const isRead = request.method === 'GET' || request.method === 'HEAD';
        const cached = isRead && cache.get(cacheKey);

        if (cached) {
            return {
                ...cached,
                headers: [...cached.headers, ['x-loom-cache', 'hit']]
            };
        }

        // A HEAD miss renders as a GET and fills the cache, as a CDN's does;
        // Node sends no body for a HEAD.
        const handled = await handler.fetch(
            request.method === 'HEAD'
                ? new Request(request, { method: 'GET' })
                : request
        );
        const isLoomPath =
            pathname.startsWith(CHANGES_PREFIX) ||
            pathname.startsWith(FRAGMENT_PREFIX);

        if (handled.status === 404 && !isLoomPath) {
            return undefined;
        }

        const body = Buffer.from(await handled.arrayBuffer());
        const headers = Array.from(handled.headers.entries());
        const tags = (handled.headers.get('cache-tag') ?? '')
            .split(',')
            .filter(Boolean);
        const entry = { body, headers, status: handled.status, tags };

        if (pathname.startsWith(CHANGES_PREFIX) && handled.status === 200) {
            purge((JSON.parse(body.toString()) as { tags: string[] }).tags);
        } else if (
            isRead &&
            handled.status === 200 &&
            /s-maxage=/.test(handled.headers.get('cache-control') ?? '')
        ) {
            cache.set(cacheKey, entry);
        }

        return entry;
    };

    // Replaces SSI or ESI includes with their fragments, fetched with the
    // page request's headers, as nginx or a CDN would.
    const stitchIncludes = async (html: string, pageRequest: Request) => {
        const pattern = INCLUDE_PATTERNS[stitch];

        if (!pattern) {
            return html;
        }

        const matches = Array.from(html.matchAll(pattern));
        const contents = await Promise.all(
            matches.map(async (match) => {
                const { fallback, url } = match.groups!;
                const fragmentUrl = new URL(url!, pageRequest.url);
                const fragment = await respondFromHandler(
                    new Request(fragmentUrl, { headers: pageRequest.headers }),
                    `${fragmentUrl.pathname}${fragmentUrl.search}`
                );

                return fragment?.status === 200
                    ? fragment.body.toString()
                    : fallback!;
            })
        );
        let index = 0;

        return html.replace(pattern, () => contents[index++]!);
    };

    const sendHtml = async (
        response: ServerResponse,
        entry: Omit<CachedResponse, 'tags'>,
        pageRequest: Request
    ) =>
        send(response, {
            ...entry,
            body: Buffer.from(
                await stitchIncludes(entry.body.toString(), pageRequest)
            )
        });

    const server = createServer((request, response) => {
        const origin = `http://${request.headers.host ?? 'localhost'}`;
        const { pathname, search } = new URL(request.url ?? '/', origin);

        void (async () => {
            const fetchRequest = await toRequest(request, origin);
            const file =
                request.method === 'GET' || request.method === 'HEAD'
                    ? await fileFor(outDir, pathname)
                    : undefined;

            if (file) {
                const entry = {
                    body: await readFile(file),
                    headers: [
                        [
                            'content-type',
                            CONTENT_TYPES[path.extname(file)] ??
                                'application/octet-stream'
                        ] as [string, string]
                    ],
                    status: 200
                };

                await (file.endsWith('.html')
                    ? sendHtml(response, entry, fetchRequest)
                    : send(response, entry));

                return;
            }

            const handled = await respondFromHandler(
                fetchRequest,
                `${pathname}${search}`
            );

            if (handled) {
                const isHtml = /text\/html/.test(
                    handled.headers.find(
                        ([name]) => name === 'content-type'
                    )?.[1] ?? ''
                );

                await (isHtml && !pathname.startsWith(FRAGMENT_PREFIX)
                    ? sendHtml(response, handled, fetchRequest)
                    : send(response, handled));

                return;
            }

            await sendHtml(
                response,
                {
                    body: await readFile(fallbackPath),
                    headers: [['content-type', CONTENT_TYPES['.html']!]],
                    status: 200
                },
                fetchRequest
            );
        })().catch((error: unknown) => {
            console.error('[loom serve]', error);
            response.writeHead(500).end('Internal Server Error');
        });
    });

    await new Promise<void>((resolve) =>
        server.listen(port, config.server.host, resolve)
    );

    const address = server.address();
    const boundPort =
        typeof address === 'object' && address ? address.port : port;

    console.info(`loom serve ~ http://localhost:${boundPort} ~`);

    return {
        cachedPaths: () => Array.from(cache.keys()),
        port: boundPort,
        stop: () =>
            new Promise<void>((resolve, reject) =>
                server.close((error) => (error ? reject(error) : resolve()))
            )
    };
};
