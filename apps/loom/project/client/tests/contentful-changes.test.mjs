import { describe, it, mock } from 'node:test';

import { createContentfulChangeSource } from '../../../src/app/logic/changes/contentful-changes.ts';
import assert from 'node:assert/strict';

const PUBLISHED_AT = '2026-12-27T10:00:00.000Z';
const localized = (value) => ({ 'en-US': value });
const topicFields = (title, slug = 'activities') => ({
    slug: localized(slug),
    title: localized(title)
});
const webhook = (action, contentType, id = 'entry-1') =>
    new Request('https://docs.test/_loom/changes/contentful', {
        body: JSON.stringify({
            sys: {
                contentType: { sys: { id: contentType } },
                id,
                type: action === 'publish' ? 'Entry' : 'DeletedEntry'
            }
        }),
        headers: {
            'x-contentful-topic': `ContentManagement.Entry.${action}`
        },
        method: 'POST'
    });

// A client whose Delivery API already serves the change, unless told not to.
const createClient = ({
    delivered = [7],
    entry = {
        fields: topicFields('Activities'),
        publishedAt: PUBLISHED_AT,
        publishedVersion: 7
    },
    snapshots = [
        {
            createdAt: '2026-12-01T00:00:00.000Z',
            fields: topicFields('Activities')
        },
        { createdAt: PUBLISHED_AT, fields: topicFields('Activities') }
    ]
} = {}) => {
    const events = [];
    const answers = [...delivered];

    return {
        client: {
            deliveredVersion: async () => {
                events.push('delivery');

                return answers.length > 1 ? answers.shift() : answers[0];
            },
            entry: async () => entry,
            purgeProxy: async () => {
                events.push('purge');
            },
            snapshots: async () => snapshots
        },
        events
    };
};

const createSource = (client, overrides = {}) => {
    const logs = [];
    let clock = 0;

    return {
        logs,
        source: createContentfulChangeSource({
            client,
            listingKey: (pageSlug) => `page-listing:${pageSlug}`,
            listingPage: 'docs',
            log: (message) => logs.push(message),
            now: () => clock,
            sleep: async (ms) => {
                clock += ms;
            },
            topicKey: (topicSlug) => `page-content:docs:${topicSlug}`,
            ...overrides
        })
    };
};

describe('the contentful change source', () => {
    it('maps a body-only topic publish to its own page', async () => {
        const { client } = createClient();
        const { source } = createSource(client);

        assert.deepEqual(await source(webhook('publish', 'content')), [
            'page-content:docs:activities'
        ]);
    });

    it('adds the listing when the title changed since the last publish', async () => {
        const { client } = createClient({
            snapshots: [
                { createdAt: PUBLISHED_AT, fields: topicFields('Activity') },
                {
                    createdAt: '2026-12-01T00:00:00.000Z',
                    fields: topicFields('Activities (old)')
                }
            ],
            entry: {
                fields: topicFields('Activity'),
                publishedAt: PUBLISHED_AT,
                publishedVersion: 7
            }
        });
        const { source } = createSource(client);

        assert.deepEqual(await source(webhook('publish', 'content')), [
            'page-content:docs:activities',
            'page-listing:docs'
        ]);
    });

    it('compares with the previous publish even before its own snapshot exists', async () => {
        const { client } = createClient({
            snapshots: [
                {
                    createdAt: '2026-12-01T00:00:00.000Z',
                    fields: topicFields('Activities')
                }
            ]
        });
        const { source } = createSource(client);

        assert.deepEqual(await source(webhook('publish', 'content')), [
            'page-content:docs:activities'
        ]);
    });

    it('refreshes the old and new pages and the listing on a slug change', async () => {
        const { client } = createClient({
            entry: {
                fields: topicFields('Activities', 'signals'),
                publishedAt: PUBLISHED_AT,
                publishedVersion: 7
            }
        });
        const { source } = createSource(client);

        assert.deepEqual(await source(webhook('publish', 'content')), [
            'page-content:docs:signals',
            'page-listing:docs',
            'page-content:docs:activities'
        ]);
    });

    it('adds the listing on a first publish', async () => {
        const { client } = createClient({ snapshots: [] });
        const { source } = createSource(client);

        assert.deepEqual(await source(webhook('publish', 'content')), [
            'page-content:docs:activities',
            'page-listing:docs'
        ]);
    });

    it('maps a page publish to its listing', async () => {
        const { client } = createClient({
            entry: {
                fields: { slug: localized('docs'), title: localized('Docs') },
                publishedAt: PUBLISHED_AT,
                publishedVersion: 3
            },
            delivered: [3]
        });
        const { source } = createSource(client);

        assert.deepEqual(await source(webhook('publish', 'page')), [
            'page-listing:docs'
        ]);
    });

    it('maps a topic unpublish to its page and the listing', async () => {
        const { client } = createClient({ delivered: [undefined] });
        const { source } = createSource(client);

        assert.deepEqual(await source(webhook('unpublish', 'content')), [
            'page-content:docs:activities',
            'page-listing:docs'
        ]);
    });

    it('ignores other content types and events', async () => {
        const { client, events } = createClient();
        const { logs, source } = createSource(client);

        assert.deepEqual(await source(webhook('publish', 'site')), []);
        assert.deepEqual(await source(webhook('delete', 'content')), []);
        assert.deepEqual(events, []);
        assert.equal(logs.length, 2);
    });

    it('waits for the Delivery API to serve the publish, then purges the proxy', async () => {
        const { client, events } = createClient({ delivered: [6, 6, 7] });
        const { source } = createSource(client);

        await source(webhook('publish', 'content'));

        assert.deepEqual(events, ['delivery', 'delivery', 'delivery', 'purge']);
    });

    it('waits for an unpublish until the Delivery API serves nothing', async () => {
        const { client, events } = createClient({
            delivered: [7, undefined]
        });
        const { source } = createSource(client);

        await source(webhook('unpublish', 'content'));

        assert.deepEqual(events, ['delivery', 'delivery', 'purge']);
    });

    it('gives up waiting at 20 seconds, logs, and still reports the keys', async () => {
        const { client, events } = createClient({ delivered: [6] });
        const { logs, source } = createSource(client);

        assert.deepEqual(await source(webhook('publish', 'content')), [
            'page-content:docs:activities'
        ]);
        assert.equal(events.filter((event) => event === 'delivery').length, 21);
        assert.equal(events.at(-1), 'purge');
        assert.match(logs.join('\n'), /entry-1.*20s/);
    });

    it('still reports the keys when the proxy purge fails', async () => {
        const { client } = createClient();
        const { logs, source } = createSource({
            ...client,
            purgeProxy: mock.fn(async () => {
                throw new Error('purge refused');
            })
        });

        assert.deepEqual(await source(webhook('publish', 'content')), [
            'page-content:docs:activities'
        ]);
        assert.match(logs.join('\n'), /purge refused/);
    });

    it('reports nothing for an entry the Management API no longer has', async () => {
        const { client, events } = createClient({ entry: null });
        const { logs, source } = createSource(client);

        assert.deepEqual(await source(webhook('publish', 'content')), []);
        assert.deepEqual(events, []);
        assert.match(logs.join('\n'), /entry-1/);
    });
});
