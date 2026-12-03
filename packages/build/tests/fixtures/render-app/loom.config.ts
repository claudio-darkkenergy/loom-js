import { defineConfig } from '@loom-js/build';

// Render-mode selection end to end: a static home, reactive docs topics
// (resource reads plus content sources), server pages that read a cookie and
// a header, an explicit client route, and a reactive rule for docs topics
// published after the build.
export default defineConfig({
    entry: './src/bootstrap.ts',
    prerender: {
        entry: './src/prerender.entry.ts',
        routes: () => [
            '/',
            '/docs/a',
            '/docs/b',
            '/account',
            '/locale',
            '/editor'
        ],
        setup: (bundle) => (bundle.markSetup as () => void)()
    },
    render: {
        routes: { '/docs/*': 'reactive', '/editor': 'client' }
    },
    routes: ['/', '/docs', '/account']
});
