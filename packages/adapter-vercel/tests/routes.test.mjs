// The routes in `config.json`: which paths reach the function, and in what
// order, for a manifest.
import { describe, it } from 'node:test';

import assert from 'node:assert/strict';

const { vercelRoutes } = await import('../dist/index.mjs');

const routesFor = ({
    files = [],
    hasFunction = true,
    patterns,
    reactiveFiles,
    routes
}) =>
    vercelRoutes({
        fallbackShell: 'shell.html',
        files,
        hasFunction,
        manifest: {
            files: reactiveFiles,
            patterns: Object.fromEntries(
                Object.entries(patterns ?? {}).map(([pattern, mode]) => [
                    pattern,
                    { mode }
                ])
            ),
            routes: Object.fromEntries(
                Object.entries(routes ?? {}).map(([route, mode]) => [
                    route,
                    { mode }
                ])
            )
        }
    });

// Where a path no file answers goes.
const destinationOf = (routes, pathname) =>
    routes
        .slice(routes.findIndex(({ handle }) => handle === 'filesystem') + 1)
        .find(({ src }) => new RegExp(src).test(pathname))?.dest;

describe('vercel routes', () => {
    it('sends server and reactive paths to the function, the rest to the shell', () => {
        const routes = routesFor({
            patterns: { '/docs/*': 'reactive', '/editor': 'client' },
            routes: {
                '/': 'static',
                '/account': 'server',
                '/docs/a': 'reactive'
            }
        });

        for (const pathname of [
            '/account',
            '/account/',
            '/docs',
            '/docs/a',
            '/docs/new/deep',
            '/_loom/changes/cms',
            '/_loom/fragment/private/Menu-0/docs/a'
        ]) {
            assert.equal(destinationOf(routes, pathname), '/_loom', pathname);
        }

        for (const pathname of [
            '/editor',
            '/unknown',
            '/docsy',
            '/account/orders'
        ]) {
            assert.equal(
                destinationOf(routes, pathname),
                '/shell.html',
                pathname
            );
        }
    });

    it('sends reactive files to the function', () => {
        const routes = routesFor({
            reactiveFiles: {
                '/llms.txt': { keys: ['docs:listing'], type: 'text/plain' },
                '/static/search/index.json': {
                    keys: ['docs:listing'],
                    type: 'application/json'
                }
            }
        });

        assert.equal(destinationOf(routes, '/llms.txt'), '/_loom');
        assert.equal(
            destinationOf(routes, '/static/search/index.json'),
            '/_loom'
        );
        assert.equal(destinationOf(routes, '/llms.txt.bak'), '/shell.html');
    });

    it('tries the longest pattern first, so narrower client and static rules win', () => {
        const routes = routesFor({
            patterns: {
                '/*': 'server',
                '/docs/*': 'reactive',
                '/docs/editor': 'client',
                '/docs/legal/*': 'static'
            }
        });

        assert.equal(destinationOf(routes, '/anything'), '/_loom');
        assert.equal(destinationOf(routes, '/docs/a'), '/_loom');
        assert.equal(destinationOf(routes, '/docs/editor'), '/shell.html');
        assert.equal(destinationOf(routes, '/docs/legal/x'), '/shell.html');
    });

    it('prefers an enumerated route over a pattern', () => {
        const routes = routesFor({
            patterns: { '/shop/*': 'client' },
            routes: { '/shop/cart': 'server' }
        });

        assert.equal(destinationOf(routes, '/shop/cart'), '/_loom');
        assert.equal(destinationOf(routes, '/shop/other'), '/shell.html');
    });

    it('escapes path characters that mean something in a pattern', () => {
        const routes = routesFor({
            patterns: { '/a+b/*': 'reactive' },
            routes: { '/v1.0/(beta)': 'server' }
        });

        assert.equal(destinationOf(routes, '/v1.0/(beta)'), '/_loom');
        assert.equal(destinationOf(routes, '/v1x0/beta'), '/shell.html');
        assert.equal(destinationOf(routes, '/a+b/c'), '/_loom');
        assert.equal(destinationOf(routes, '/aab/c'), '/shell.html');
    });

    it('routes a build without a function to files and the shell only', () => {
        assert.deepEqual(
            routesFor({ hasFunction: false, routes: { '/': 'static' } }),
            [{ handle: 'filesystem' }, { dest: '/shell.html', src: '^/.*$' }]
        );
    });

    it('caches exactly the immutable files forever, before serving files', () => {
        const [cached, filesystem] = routesFor({
            files: [
                { immutable: true, path: 'chunk-ABCD1234.js' },
                { immutable: false, path: 'index.html' }
            ]
        });

        assert.deepEqual(cached, {
            continue: true,
            headers: { 'cache-control': 'public, max-age=31536000, immutable' },
            src: '^/(?:chunk-ABCD1234\\.js)$'
        });
        assert.deepEqual(filesystem, { handle: 'filesystem' });
    });

    it('keeps every pattern within the length Vercel accepts', () => {
        const files = Array.from({ length: 1000 }, (_, index) => ({
            immutable: true,
            path: `chunk-${String(index).padStart(8, 'A')}.js`
        }));
        const routes = routesFor({ files });
        const cached = routes.filter(({ headers }) => headers);

        assert.ok(routes.every(({ src = '' }) => src.length <= 4096));
        assert.ok(
            files.every(({ path }) =>
                cached.some(({ src }) => new RegExp(src).test(`/${path}`))
            )
        );
    });
});
