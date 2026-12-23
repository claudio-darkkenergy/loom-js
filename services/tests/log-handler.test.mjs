import { afterEach, before, beforeEach, describe, it, mock } from 'node:test';

import {
    createRequest,
    createResponse,
    createUnreadableRequest
} from './support/http.mjs';
import { importBundled } from './support/import-bundled.mjs';
import assert from 'node:assert/strict';

const event = { data: 'test', label: 'test-label', level: 'log' };
const now = () => new Date('2026-12-20T10:00:00.000Z');

describe('log handler', () => {
    let append;
    let createLogHandler;
    let logged;

    before(async () => {
        ({ createLogHandler } = await importBundled('utils/log-handler.ts'));
    });

    beforeEach(() => {
        append = mock.fn(async () => {});
        logged = [];

        for (const method of ['error', 'info', 'log', 'warn']) {
            mock.method(console, method, (...args) => logged.push(...args));
        }
    });

    afterEach(() => mock.restoreAll());

    const send = async (request) => {
        const response = createResponse();

        await createLogHandler({ keyPrefix: 'logs', now, store: { append } })(
            request,
            response
        );

        assert.equal(response.ended, true);
        assert.equal(response.headers['access-control-allow-origin'], '*');

        return response;
    };

    for (const [delivery, body] of [
        ['parsed', event],
        ['as a string', JSON.stringify(event)]
    ]) {
        it(`stores a JSON event delivered ${delivery}`, async () => {
            const response = await send(createRequest({ body }));

            assert.equal(response.statusCode, 200);
            assert.deepEqual(response.body, {
                message: 'Log sent to S3 successfully'
            });
            assert.equal(append.mock.callCount(), 1);

            const [key, entry] = append.mock.calls[0].arguments;

            assert.equal(key, 'logs/2026-12-20.jsonl');
            assert.deepEqual(JSON.parse(entry), {
                timestamp: '2026-12-20T10:00:00.000Z',
                data: event
            });
        });
    }

    it('answers a preflight without touching storage', async () => {
        const response = await send(createRequest({ method: 'OPTIONS' }));

        assert.equal(response.statusCode, 204);
        assert.equal(
            response.headers['access-control-allow-methods'],
            'POST, OPTIONS'
        );
        assert.equal(
            response.headers['access-control-allow-headers'],
            'content-type'
        );
        assert.equal(append.mock.callCount(), 0);
    });

    it('refuses other methods', async () => {
        for (const method of ['GET', 'PUT', 'DELETE']) {
            const response = await send(createRequest({ body: event, method }));

            assert.equal(response.statusCode, 405);
            assert.equal(response.headers.allow, 'POST, OPTIONS');
        }

        assert.equal(append.mock.callCount(), 0);
    });

    for (const [problem, createBadRequest] of [
        ['missing', () => createRequest()],
        ['not JSON', () => createRequest({ body: '{"label":' })],
        ['invalid JSON that Vercel refuses to parse', createUnreadableRequest]
    ]) {
        it(`answers 400 when the body is ${problem}`, async () => {
            const response = await send(createBadRequest());

            assert.equal(response.statusCode, 400);
            assert.equal(append.mock.callCount(), 0);
        });
    }

    it('answers 500 and logs the error when the store rejects', async () => {
        const failure = new Error('storage down');

        append = mock.fn(async () => {
            throw failure;
        });

        const response = await send(createRequest({ body: event }));

        assert.equal(response.statusCode, 500);
        assert.deepEqual(response.body, { error: 'Error sending log to S3' });
        assert.ok(logged.includes(failure));
    });

    it('keeps request headers out of the logs', async () => {
        const headers = {
            cookie: 'session=secret',
            'x-forwarded-for': '203.0.113.7'
        };

        await send(createRequest({ body: event, headers }));
        await send(createRequest({ body: '{', headers }));
        await send(createRequest({ headers, method: 'OPTIONS' }));

        const output = JSON.stringify(logged);

        assert.equal(output.includes('secret'), false);
        assert.equal(output.includes('203.0.113.7'), false);
    });
});
