// The function's wrapper around the build's handler, with an injected purge:
// Vercel's own only works inside a Vercel function.
import { describe, it } from 'node:test';

import assert from 'node:assert/strict';

const { createVercelHandler } = await import('../dist/runtime.mjs');

const CHANGES = 'https://site.test/_loom/changes/cms';

const wrap = (response, purge = async () => {}) => {
    const purged = [];
    const { fetch } = createVercelHandler({
        handler: { fetch: async () => response },
        purge: async (tags) => {
            purged.push(tags);
            await purge(tags);
        }
    });

    return { fetch, purged };
};
const change = (status, body) =>
    new Response(JSON.stringify(body), {
        headers: { 'cache-control': 'no-store' },
        status
    });

describe('vercel wrapper', () => {
    it("renames the tag header to Vercel's and keeps the rest", async () => {
        const { fetch, purged } = wrap(
            new Response('<p>a</p>', {
                headers: {
                    'cache-control': 'public, max-age=0, s-maxage=31536000',
                    'cache-tag': 'loom-a,loom-b'
                }
            })
        );
        const response = await fetch(new Request('https://site.test/docs/a'));

        assert.equal(response.headers.get('vercel-cache-tag'), 'loom-a,loom-b');
        assert.equal(response.headers.get('cache-tag'), null);
        assert.equal(
            response.headers.get('cache-control'),
            'public, max-age=0, s-maxage=31536000'
        );
        assert.equal(await response.text(), '<p>a</p>');
        assert.deepEqual(purged, []);
    });

    it('leaves an untagged response alone', async () => {
        const original = new Response('x', {
            headers: { 'cache-control': 'private, no-store' }
        });

        assert.equal(
            await wrap(original).fetch(new Request('https://site.test/me')),
            original
        );
    });

    it('purges every tag of a change in one call, then answers with its JSON', async () => {
        const body = { keys: ['a'], tags: ['loom-a', 'loom-ns'] };
        const { fetch, purged } = wrap(change(200, body));
        const response = await fetch(new Request(CHANGES, { method: 'POST' }));

        assert.deepEqual(purged, [['loom-a', 'loom-ns']]);
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), body);
    });

    it('does not call Vercel for a change with no tags', async () => {
        const { fetch, purged } = wrap(change(200, { tags: [] }));

        assert.equal((await fetch(new Request(CHANGES))).status, 200);
        assert.deepEqual(purged, []);
    });

    it('purges nothing for a rejected, unknown or failed change', async () => {
        for (const status of [401, 404, 405, 500]) {
            const { fetch, purged } = wrap(
                change(status, { tags: ['loom-a'] })
            );

            assert.equal((await fetch(new Request(CHANGES))).status, status);
            assert.deepEqual(purged, []);
        }
    });

    it('answers 502 when the purge fails, logging it without the secret', async (context) => {
        const log = context.mock.method(console, 'error', () => {});
        const { fetch } = wrap(change(200, { tags: ['loom-a'] }), async () => {
            throw new Error('429 rate limited');
        });
        const response = await fetch(
            new Request(CHANGES, {
                headers: { authorization: 'Bearer top-secret' },
                method: 'POST'
            })
        );
        const logged = log.mock.calls
            .flatMap(({ arguments: values }) => values.map(String))
            .join(' ');

        assert.equal(response.status, 502);
        assert.equal(response.headers.get('cache-control'), 'no-store');
        assert.match(logged, /cms.*429 rate limited/);
        assert.doesNotMatch(logged, /top-secret/);
        assert.doesNotMatch(await response.text(), /top-secret/);
    });
});
