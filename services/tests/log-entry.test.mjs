import { before, describe, it } from 'node:test';

import { importBundled } from './support/import-bundled.mjs';
import assert from 'node:assert/strict';

const lateEvening = new Date('2026-12-20T23:59:59.999Z');

describe('log entry', () => {
    let buildLogEntry;
    let buildLogKey;
    let readLogData;

    before(async () => {
        ({ buildLogEntry, buildLogKey, readLogData } =
            await importBundled('utils/log-entry.ts'));
    });

    it('returns a parsed body as it is', () => {
        const body = { label: 'click' };

        assert.equal(readLogData(body), body);
    });

    it('parses a string body and a binary body', () => {
        const json = '{"label":"click"}';

        assert.deepEqual(readLogData(json), { label: 'click' });
        assert.deepEqual(readLogData(Buffer.from(json)), { label: 'click' });
    });

    it('rejects a missing body', () => {
        // Vercel hands over an empty JSON body as `{}`.
        for (const body of [undefined, null, '', {}]) {
            assert.throws(() => readLogData(body));
        }
    });

    it('rejects a string that is not JSON', () => {
        assert.throws(() => readLogData('{"label":'));
    });

    it('builds a single-line entry', () => {
        const entry = buildLogEntry({ data: 'a\nb' }, lateEvening);

        assert.equal(entry.includes('\n'), false);
        assert.deepEqual(JSON.parse(entry), {
            timestamp: '2026-12-20T23:59:59.999Z',
            data: { data: 'a\nb' }
        });
    });

    it('names the file after the UTC day', () => {
        assert.equal(buildLogKey('logs', lateEvening), 'logs/2026-12-20.jsonl');
    });
});
