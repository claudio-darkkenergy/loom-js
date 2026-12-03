// `loom serve`: runs an existing build as a reference CDN. Files first, then
// the server handler, then the root shell. Reactive responses are cached by
// path and purged when an authorized changes response reports one of their
// tags, so the render → tag → change → purge loop runs without a host.
import type { ResolvedConfig } from './config';
import type { ServerHandler } from './handler-runtime';
import { CHANGES_PREFIX } from './handler-runtime';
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

    const respondFromHandler = async (
        request: IncomingMessage,
        pathname: string,
        origin: string
    ) => {
        if (!handler) {
            return undefined;
        }

        const cached = request.method === 'GET' && cache.get(pathname);

        if (cached) {
            return {
                ...cached,
                headers: [...cached.headers, ['x-loom-cache', 'hit']] as [
                    string,
                    string
                ][]
            };
        }

        const handled = await handler.fetch(await toRequest(request, origin));

        if (handled.status === 404 && !pathname.startsWith(CHANGES_PREFIX)) {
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
            request.method === 'GET' &&
            handled.status === 200 &&
            /s-maxage=/.test(handled.headers.get('cache-control') ?? '')
        ) {
            cache.set(pathname, entry);
        }

        return entry;
    };

    const server = createServer((request, response) => {
        const origin = `http://${request.headers.host ?? 'localhost'}`;
        const pathname = new URL(request.url ?? '/', origin).pathname;

        void (async () => {
            const file =
                request.method === 'GET' || request.method === 'HEAD'
                    ? await fileFor(outDir, pathname)
                    : undefined;

            if (file) {
                send(response, {
                    body: await readFile(file),
                    headers: [
                        [
                            'content-type',
                            CONTENT_TYPES[path.extname(file)] ??
                                'application/octet-stream'
                        ]
                    ],
                    status: 200
                });

                return;
            }

            const handled = await respondFromHandler(request, pathname, origin);

            if (handled) {
                send(response, handled);

                return;
            }

            send(response, {
                body: await readFile(fallbackPath),
                headers: [['content-type', CONTENT_TYPES['.html']!]],
                status: 200
            });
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
