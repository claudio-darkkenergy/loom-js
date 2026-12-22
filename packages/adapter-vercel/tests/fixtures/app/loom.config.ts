import { defineConfig, type LoomConfig } from '@loom-js/build';

import base from '../../../../build/tests/fixtures/render-app/loom.config';
import { vercel } from '@loom-js/adapter-vercel';

// The build tool's render-app fixture, with a client route inside a reactive
// pattern, deployed through the adapter.
const source = '../../../../build/tests/fixtures/render-app/src';
const { prerender, routes } = base as LoomConfig;

export default defineConfig({
    adapter: vercel(),
    entry: `${source}/bootstrap.ts`,
    prerender: { ...prerender!, entry: `${source}/prerender.entry.ts` },
    render: {
        routes: {
            '/docs/*': 'reactive',
            '/docs/editor': 'client',
            '/editor': 'client'
        }
    },
    routes
});
