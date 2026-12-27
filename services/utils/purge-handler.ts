import { createHash, timingSafeEqual } from 'node:crypto';

export interface PurgeHandlerConfig {
    /** Removes every cached response carrying one of the tags. */
    purge: (tags: string[]) => Promise<void>;
    /** The shared secret; read per request, so an unset one hides the route. */
    secret: () => string | undefined;
    /** The cache tags this endpoint purges. */
    tags: string[];
}

// Hashing first gives both sides one length, as `timingSafeEqual` needs.
const digest = (value: string) => createHash('sha256').update(value).digest();

const isAuthorized = (header: string | null, secret: string) =>
    header !== null &&
    timingSafeEqual(digest(header), digest(`Bearer ${secret}`));

const json = (status: number, body: unknown, headers = {}) =>
    Response.json(body, {
        headers: { 'Cache-Control': 'no-store', ...headers },
        status
    });

/**
 * Creates a purge endpoint: an authorized `POST` purges `tags` from the
 * CDN cache. A request without the secret is refused before anything runs.
 */
export const createPurgeHandler =
    ({ purge, secret, tags }: PurgeHandlerConfig) =>
    async (request: Request): Promise<Response> => {
        const expected = secret();

        if (!expected) {
            return json(404, { error: 'Not found' });
        }

        if (request.method !== 'POST') {
            return json(
                405,
                { error: 'Method not allowed' },
                { Allow: 'POST' }
            );
        }

        if (!isAuthorized(request.headers.get('authorization'), expected)) {
            return json(401, { error: 'Unauthorized' });
        }

        try {
            await purge(tags);
        } catch (error) {
            console.error(`[purge] purging ${tags.join(', ')} failed:`, error);

            return json(502, { error: 'Purge failed' });
        }

        return json(200, { purged: tags });
    };
