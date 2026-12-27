import { before, beforeEach, describe, it, mock } from 'node:test';

import { importBundled } from './support/import-bundled.mjs';
import assert from 'node:assert/strict';

const SECRET = 'purge-secret';

describe('purge handler', () => {
    let createPurgeHandler;
    let purge;

    before(async () => {
        ({ createPurgeHandler } = await importBundled(
            'utils/purge-handler.ts'
        ));
    });

    beforeEach(() => {
        purge = mock.fn(async () => {});
    });

    const answer = ({ headers = {}, method = 'POST' } = {}, secret = SECRET) =>
        createPurgeHandler({
            purge,
            secret: () => secret,
            tags: ['catalog', 'prices']
        })(new Request('https://services.test/purge', { headers, method }));
    const authorized = { headers: { authorization: `Bearer ${SECRET}` } };

    it('purges its tags for an authorized POST', async () => {
        const response = await answer(authorized);

        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), {
            purged: ['catalog', 'prices']
        });
        assert.equal(response.headers.get('cache-control'), 'no-store');
        assert.deepEqual(
            purge.mock.calls.map(({ arguments: [tags] }) => tags),
            [['catalog', 'prices']]
        );
    });

    it('refuses a missing or wrong secret before purging', async () => {
        const missing = await answer({});
        const wrong = await answer({
            headers: { authorization: 'Bearer nope' }
        });

        assert.equal(missing.status, 401);
        assert.equal(wrong.status, 401);
        assert.equal(purge.mock.callCount(), 0);
    });

    it('answers only POST', async () => {
        const response = await answer({ ...authorized, method: 'GET' });

        assert.equal(response.status, 405);
        assert.equal(response.headers.get('allow'), 'POST');
        assert.equal(purge.mock.callCount(), 0);
    });

    it('is hidden while no secret is set', async () => {
        const response = await answer(authorized, '');

        assert.equal(response.status, 404);
        assert.equal(purge.mock.callCount(), 0);
    });

    it('reports a refused purge as a 502', async (context) => {
        context.mock.method(console, 'error', () => {});
        purge = mock.fn(async () => {
            throw new Error('purge refused');
        });

        const response = await answer(authorized);

        assert.equal(response.status, 502);
        assert.equal(response.headers.get('cache-control'), 'no-store');
    });
});
