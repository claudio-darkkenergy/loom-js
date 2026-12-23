import { before, describe, it, mock } from 'node:test';

import {
    accessDenied,
    conditionalConflict,
    createFakeS3Client,
    preconditionFailed
} from './support/fake-s3-client.mjs';
import { importBundled } from './support/import-bundled.mjs';
import assert from 'node:assert/strict';

const key = 'logs/2026-12-20.jsonl';

describe('S3 log store', () => {
    let createS3LogStore;

    before(async () => {
        ({ createS3LogStore } = await importBundled('utils/s3-log-store.ts'));
    });

    const createStore = (client, pause = async () => {}) =>
        createS3LogStore({
            bucket: 'events',
            createClient: () => client,
            pause
        });

    const putsOf = ({ calls }) =>
        calls
            .filter(({ command }) => command.startsWith('PutObject'))
            .map(({ input }) => input);

    it('creates the client on the first append and keeps it', async () => {
        const createClient = mock.fn(() => createFakeS3Client());
        const store = createS3LogStore({ bucket: 'events', createClient });

        assert.equal(createClient.mock.callCount(), 0);

        await store.append(key, 'first');
        await store.append('logs/2026-12-21.jsonl', 'second');

        assert.equal(createClient.mock.callCount(), 1);
    });

    it("creates the day's file, only if it is still missing", async () => {
        const client = createFakeS3Client();

        await createStore(client).append(key, 'first');

        assert.equal(client.read(key), 'first');
        assert.deepEqual(putsOf(client), [
            {
                Body: 'first',
                Bucket: 'events',
                ContentType: 'application/x-ndjson',
                IfNoneMatch: '*',
                Key: key
            }
        ]);
    });

    it('appends to the file, only if it is unchanged', async () => {
        const client = createFakeS3Client({ files: { [key]: 'one\ntwo' } });

        await createStore(client).append(key, 'three');

        assert.equal(client.read(key), 'one\ntwo\nthree');
        assert.deepEqual(putsOf(client), [
            {
                Body: 'one\ntwo\nthree',
                Bucket: 'events',
                ContentType: 'application/x-ndjson',
                IfMatch: '"v1"',
                Key: key
            }
        ]);
    });

    for (const [status, createRejection] of [
        [412, preconditionFailed],
        [409, conditionalConflict]
    ]) {
        it(`reads again and retries after a ${status}`, async () => {
            const client = createFakeS3Client({
                failPuts: [createRejection()],
                files: { [key]: 'one' }
            });
            const pause = mock.fn(async () => {});

            await createStore(client, pause).append(key, 'two');

            assert.equal(client.read(key), 'one\ntwo');
            assert.equal(client.calls.length, 4);
            assert.equal(pause.mock.callCount(), 1);
        });
    }

    for (const [moment, files, expected] of [
        ['with an existing file', { [key]: 'one' }, ['one', 'two', 'three']],
        ['on the first write of the day', {}, ['two', 'three']]
    ]) {
        it(`keeps both of two simultaneous entries ${moment}`, async () => {
            const client = createFakeS3Client({ files });
            const store = createStore(client);

            await Promise.all([
                store.append(key, 'two'),
                store.append(key, 'three')
            ]);

            assert.deepEqual(
                client.read(key).split('\n').sort(),
                [...expected].sort()
            );
            // Three writes for two entries: the race did happen.
            assert.equal(putsOf(client).length, 3);
        });
    }

    it('gives up after five rejected attempts', async () => {
        const client = createFakeS3Client({
            failPuts: Array.from({ length: 6 }, preconditionFailed),
            files: { [key]: 'one' }
        });

        await assert.rejects(createStore(client).append(key, 'two'), {
            name: 'PreconditionFailed'
        });
        assert.equal(putsOf(client).length, 5);
        assert.equal(client.read(key), 'one');
    });

    it('does not retry other write failures', async () => {
        const client = createFakeS3Client({ failPuts: [accessDenied()] });

        await assert.rejects(createStore(client).append(key, 'one'), {
            name: 'AccessDenied'
        });
        assert.equal(putsOf(client).length, 1);
    });

    it('rejects without writing when the file cannot be read', async () => {
        const client = createFakeS3Client();

        client.send = mock.fn(async () => {
            throw accessDenied();
        });

        await assert.rejects(createStore(client).append(key, 'one'), {
            name: 'AccessDenied'
        });
        assert.equal(client.send.mock.callCount(), 1);
    });
});
