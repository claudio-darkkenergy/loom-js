// What the emitted function runs: the build's handler, with its cache tags
// under Vercel's header name and content changes purged from Vercel's CDN.
import { purgeTags } from './purge';

export interface FetchHandler {
    fetch(request: Request): Promise<Response>;
}

export interface VercelHandlerOptions {
    /** The default export of the build's `server/handler.js`. */
    handler: FetchHandler;
    /** Purges a change's tags. Default: Vercel's CDN. */
    purge?: (tags: string[]) => Promise<void>;
}

const CHANGES_PREFIX = '/_loom/changes/';

const withVercelTags = (response: Response) => {
    const tags = response.headers.get('cache-tag');

    if (tags === null) {
        return response;
    }

    const headers = new Headers(response.headers);

    headers.delete('cache-tag');
    headers.set('vercel-cache-tag', tags);

    return new Response(response.body, { headers, status: response.status });
};

/**
 * Wraps the build's handler for Vercel.
 * @param options The handler, and the purge to use.
 */
export const createVercelHandler = ({
    handler,
    purge = purgeTags
}: VercelHandlerOptions): FetchHandler => ({
    async fetch(request) {
        const response = await handler.fetch(request);
        const { pathname } = new URL(request.url);

        // The handler checked the secret: only an accepted change is a 200.
        if (!pathname.startsWith(CHANGES_PREFIX) || response.status !== 200) {
            return withVercelTags(response);
        }

        const { tags } = (await response.clone().json()) as { tags: string[] };

        try {
            tags.length && (await purge(tags));

            return response;
        } catch (error) {
            const source = pathname.slice(CHANGES_PREFIX.length);

            console.error(
                `[loom] purging after a ${source} change failed:`,
                error
            );

            return Response.json(
                { error: `purging after a ${source} change failed` },
                { headers: { 'cache-control': 'no-store' }, status: 502 }
            );
        }
    }
});
