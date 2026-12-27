import { afterEach, before, describe, it, mock } from 'node:test';

import { importBundled } from './support/import-bundled.mjs';
import assert from 'node:assert/strict';

// The stub reports to a global, since the bundle is a module of its own.
const stubs = {
    '@vercel/functions':
        'export const dangerouslyDeleteByTag = (tags) => globalThis.deletedTags.push(tags);'
};

describe('/api/contentful/purge', () => {
    let handler;

    before(async () => {
        ({ default: handler } = await importBundled('api/contentful/purge.ts', {
            stubs
        }));
    });

    afterEach(() => {
        delete process.env.CONTENTFUL_PURGE_SECRET;
        mock.restoreAll();
    });

    it('deletes the content proxy tag with the Contentful purge secret', async () => {
        globalThis.deletedTags = [];
        process.env.CONTENTFUL_PURGE_SECRET = 'purge-secret';

        const response = await handler.fetch(
            new Request('https://services.test/api/contentful/purge', {
                headers: { authorization: 'Bearer purge-secret' },
                method: 'POST'
            })
        );

        assert.equal(response.status, 200);
        assert.deepEqual(globalThis.deletedTags, [['contentful-delivery']]);
    });
});
