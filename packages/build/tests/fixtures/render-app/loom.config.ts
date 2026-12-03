import { defineConfig } from '@loom-js/build';

// Render modes and holes end to end: a static home, reactive docs topics
// with a private and a shared hole, a static page whose only visit read is a
// hole, a twelve-hole list, a server page whose root reads a header, an
// explicit client route, and a reactive rule for topics published later.
export default defineConfig({
    entry: './src/bootstrap.ts',
    prerender: {
        entry: './src/prerender.entry.ts',
        routes: () => [
            '/',
            '/docs/a',
            '/docs/b',
            '/account',
            '/list',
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
