import { before, beforeEach, describe, it, mock } from 'node:test';

import { createFakeS3Client } from './support/fake-s3-client.mjs';
import { createRequest, createResponse } from './support/http.mjs';
import { importBundled } from './support/import-bundled.mjs';
import assert from 'node:assert/strict';

// The stubs report to a global, since the bundle is a module of its own.
const stubs = {
    '@aws-sdk/client-s3': `
        export class GetObjectCommand { constructor(input) { this.input = input; } }
        export class PutObjectCommand { constructor(input) { this.input = input; } }
        export class S3Client {
            constructor(config) { return globalThis.createStubS3Client(config); }
        }
    `,
    '@vercel/functions/oidc':
        'export const awsCredentialsProvider = (options) => options;'
};

describe('/api/log', () => {
    let client;
    let handler;

    before(async () => {
        for (const name of Object.keys(process.env)) {
            if (name.startsWith('AWS_')) {
                delete process.env[name];
            }
        }

        globalThis.createStubS3Client = mock.fn(() => client);
        ({ default: handler } = await importBundled('api/log.ts', { stubs }));
    });

    beforeEach(() => {
        client = createFakeS3Client();
    });

    it('creates no client on import, and stores an event', async () => {
        assert.equal(globalThis.createStubS3Client.mock.callCount(), 0);

        const response = createResponse();

        await handler(createRequest({ body: { label: 'click' } }), response);

        assert.equal(response.statusCode, 200);
        assert.equal(globalThis.createStubS3Client.mock.callCount(), 1);
        assert.equal(client.calls[0].input.Bucket, 'loom-js-docs-event-logs');
        assert.match(
            client.calls[0].input.Key,
            /^app-event-logs\/\d{4}-\d{2}-\d{2}\.jsonl$/
        );
    });
});
