import { afterEach, before, describe, it, mock } from 'node:test';

import { importBundled } from './support/import-bundled.mjs';
import assert from 'node:assert/strict';

const encode = (payload) =>
    Buffer.from(JSON.stringify(payload)).toString('base64url');

describe('/api/contentful/graphql', () => {
    let handler;

    before(async () => {
        ({ default: handler } = await importBundled(
            'api/contentful/graphql.ts'
        ));
    });

    afterEach(() => mock.restoreAll());

    const get = (variables) => {
        mock.method(globalThis, 'fetch', async () =>
            Response.json({ data: { topic: 'a' } })
        );

        return handler(
            new Request(
                `https://services.test/api/contentful/graphql?q=${encode({ query: '{ topic }', variables })}`
            )
        );
    };

    it('tags delivery responses for purging', async () => {
        const response = await get({});

        assert.equal(
            response.headers.get('vercel-cache-tag'),
            'contentful-delivery'
        );
        assert.match(response.headers.get('cache-control'), /s-maxage=/);
    });

    it('leaves preview responses untagged and uncached', async () => {
        const response = await get({ isPreview: true });

        assert.equal(response.headers.get('vercel-cache-tag'), null);
        assert.equal(response.headers.get('cache-control'), 'no-store');
    });
});
