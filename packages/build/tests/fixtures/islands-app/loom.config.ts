import { defineConfig } from '@loom-js/build';

// Islands end to end: static content, lifted boundaries, a static page, an
// interactive root and a setup module. Islands are pinned; the hydration
// decision's tests override `render` to unpin them.
export default defineConfig({
    entry: './src/bootstrap.ts',
    prerender: {
        entry: './src/prerender.entry.ts',
        routes: () => ['/', '/docs/a', '/search', '/legal', '/app']
    },
    render: {
        hydrate: {
            routes: {
                '/': 'islands',
                '/docs/*': 'islands',
                '/legal': 'islands',
                '/search': 'islands'
            },
            setup: './src/setup.ts'
        }
    },
    routes: ['/', '/docs'],
    styles: ['./src/base.css']
});
