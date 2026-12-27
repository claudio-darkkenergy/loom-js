import { defineConfig, type LoomConfig } from '@loom-js/build';

import baseExport from './loom.config';

const base = baseExport as LoomConfig;

// The render fixture with two reactive files: a feed that depends on topic
// a, and a listing that depends on the docs nav.
export default defineConfig({
    ...base,
    prerender: {
        ...base.prerender!,
        files: {
            '/feed.txt': () => ({
                body: `feed for a, built ${process.env.LOOM_TEST_FEED_STAMP ?? 'once'}`,
                keys: ['page:a'],
                type: 'text/plain; charset=utf-8'
            }),
            '/static/listing.json': async () => ({
                body: JSON.stringify({ topics: ['a', 'b'] }),
                keys: ['nav:docs'],
                type: 'application/json'
            })
        }
    }
});
