import { defineConfig } from '@loom-js/build';

// Islands end to end: a docs page with islands around static content, a
// page whose boundaries lift (a shared activity, a callback), a fully
// static page, a page whose root is interactive, and a setup module.
export default defineConfig({
    entry: './src/bootstrap.ts',
    prerender: {
        entry: './src/prerender.entry.ts',
        routes: () => ['/', '/docs/a', '/search', '/legal', '/app']
    },
    render: { hydrate: { setup: './src/setup.ts' } },
    routes: ['/', '/docs'],
    styles: ['./src/base.css']
});
