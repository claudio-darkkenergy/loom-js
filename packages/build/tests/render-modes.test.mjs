// Render-mode selection, cache tags, the server handler and `loom serve`,
// against the built `dist/` entry. The production builds drive the fixture
// under `tests/fixtures/render-app`: a static home, reactive docs topics,
// server pages reading a cookie and a header, and an explicit client route.
import { after, before, describe, it } from 'node:test';

import assert from 'node:assert/strict';
import { access, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const {
    build,
    changeTags,
    contentVersion,
    createHandler,
    keyTag,
    loadConfig,
    matchRule,
    namespaceTag,
    patternMatches,
    prerender,
    resolveConfig,
    responseTags,
    selectMode,
    unenumeratedModeOf,
    validateRenderOptions,
    serve
} = await import('../dist/index.mjs');

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtureRoot = path.join(here, 'fixtures/render-app');
const tempOutDir = () => mkdtemp(path.join(tmpdir(), 'loom-render-'));
const exists = (filePath) =>
    access(filePath).then(
        () => true,
        () => false
    );
const read = (outDir, file) => readFile(path.join(outDir, file), 'utf8');
const auto = validateRenderOptions();
const none = { resources: [], visit: [] };

const resolveRenderApp = async (outDir, overrides = {}) => {
    const { config, file } = await loadConfig(fixtureRoot);

    return resolveConfig(
        { ...config, ...overrides },
        { configFile: file, cwd: fixtureRoot, mode: 'production', outDir }
    );
};

// One production build of the fixture, shared by the read-only suites.
let builtOutDir;
const builtRenderApp = async () => {
    if (!builtOutDir) {
        builtOutDir = await tempOutDir();
        await build(await resolveRenderApp(builtOutDir));
    }

    return builtOutDir;
};

describe('render patterns', () => {
    it('matches exact paths and /* prefixes', () => {
        assert.ok(patternMatches('/account', '/account'));
        assert.ok(!patternMatches('/account', '/account/orders'));
        assert.ok(patternMatches('/account/*', '/account/orders'));
        assert.ok(patternMatches('/account/*', '/account'));
        assert.ok(!patternMatches('/account/*', '/accounts'));
        assert.ok(patternMatches('/*', '/anything'));
    });

    it('lets the longest pattern win', () => {
        const routes = {
            '/account/*': 'server',
            '/account/help': 'static'
        };

        assert.equal(matchRule('/account/help', routes)?.mode, 'static');
        assert.equal(matchRule('/account/orders', routes)?.mode, 'server');
    });

    it('rejects an unknown mode, naming the pattern', () => {
        assert.throws(
            () => validateRenderOptions({ routes: { '/docs/*': 'isr' } }),
            /\/docs\/\*.*"isr"/
        );
        assert.throws(() => validateRenderOptions({ mode: 'edge' }), /"edge"/);
    });

    it('defaults hydrate navigation to upgrade and rejects an unknown one, naming it', () => {
        assert.equal(auto.hydrate.navigation, 'upgrade');
        assert.equal(
            validateRenderOptions({ hydrate: { navigation: 'document' } })
                .hydrate.navigation,
            'document'
        );
        assert.throws(
            () =>
                validateRenderOptions({ hydrate: { navigation: 'prefetch' } }),
            /navigation.*"prefetch"/
        );
    });

    it('keeps the shell fallback for unenumerated paths without a server rule', () => {
        const routes = { '/docs/*': 'reactive', '/legal/*': 'static' };

        assert.equal(unenumeratedModeOf('/docs/new', routes), 'reactive');
        assert.equal(unenumeratedModeOf('/legal/terms', routes), 'client');
        assert.equal(unenumeratedModeOf('/unknown', routes), 'client');
    });
});

describe('render mode selection', () => {
    it('selects server for a visit read, naming the read and component', () => {
        const selection = selectMode(
            '/account',
            {
                resources: [],
                visit: [{ component: 'AccountMenu', name: 'cookie:session' }]
            },
            auto,
            true
        );

        assert.equal(selection.mode, 'server');
        assert.equal(selection.source, 'auto');
        assert.match(selection.reason, /cookie:session in AccountMenu/);
    });

    it('selects reactive for resource reads when a content source exists', () => {
        const selection = selectMode(
            '/docs/a',
            { resources: [{ key: 'page:a' }], visit: [] },
            auto,
            true
        );

        assert.equal(selection.mode, 'reactive');
        assert.match(selection.reason, /page:a/);
    });

    it('selects static without content sources, or without dependencies', () => {
        const deps = { resources: [{ key: 'page:a' }], visit: [] };

        assert.equal(selectMode('/docs/a', deps, auto, false).mode, 'static');
        assert.equal(selectMode('/', none, auto, true).mode, 'static');
    });

    it('fails an explicit static route whose probe read the visit', () => {
        const render = validateRenderOptions({
            routes: { '/account': 'static' }
        });

        assert.throws(
            () =>
                selectMode(
                    '/account',
                    {
                        resources: [],
                        visit: [
                            {
                                component: 'LocaleSwitch',
                                name: 'header:accept-language'
                            }
                        ]
                    },
                    render,
                    false
                ),
            /\/account.*header:accept-language in LocaleSwitch/
        );
    });

    it('accepts an explicit server route whatever its probe read', () => {
        const render = validateRenderOptions({ routes: { '/': 'server' } });
        const selection = selectMode('/', none, render, false);

        assert.deepEqual(
            { mode: selection.mode, source: selection.source },
            { mode: 'server', source: 'explicit' }
        );
    });
});

describe('cache tags', () => {
    it('derives the same header-safe tag for a key every time', () => {
        const tag = keyTag('page:ünïcode, with spaces');

        assert.equal(tag, keyTag('page:ünïcode, with spaces'));
        assert.match(tag, /^[a-z0-9-]+$/);
        assert.notEqual(keyTag('page:a'), keyTag('page:b'));
    });

    it('tags each key plus the build', () => {
        const tags = responseTags(['page:a', 'nav:docs', 'page:a'], 'b1');

        assert.equal(tags.length, 3);
        assert.ok(tags.includes(keyTag('page:a')));
        assert.ok(tags.includes(keyTag('nav:docs')));
    });

    it('collapses to namespaces above the tag limit', () => {
        const keys = Array.from(
            { length: 200 },
            (_, index) => `product:${index}`
        );
        const tags = responseTags(keys, 'b1');

        assert.equal(tags.length, 2);
        assert.ok(tags.includes(namespaceTag('product')));
        assert.deepEqual(changeTags(['product:7']), [
            keyTag('product:7'),
            namespaceTag('product')
        ]);
    });
});

describe('server handler', () => {
    const manifest = {
        build: 'b1',
        changeSources: ['cms', 'shop'],
        patterns: {
            '/docs/*': { mode: 'reactive', shell: '/', source: 'explicit' }
        },
        routes: {
            '/': {
                dependencies: none,
                mode: 'static',
                reason: '',
                shell: '/',
                source: 'auto'
            },
            '/account': {
                dependencies: {
                    resources: [],
                    visit: [{ name: 'cookie:session' }]
                },
                mode: 'server',
                reason: '',
                shell: '/',
                source: 'auto'
            },
            '/docs/a': {
                dependencies: {
                    resources: [{ key: 'page:a' }, { key: 'nav:docs' }],
                    visit: []
                },
                mode: 'reactive',
                reason: '',
                shell: '/',
                source: 'auto'
            },
            '/docs/b': {
                dependencies: {
                    resources: [{ key: 'page:b' }, { key: 'nav:docs' }],
                    visit: []
                },
                mode: 'reactive',
                reason: '',
                shell: '/',
                source: 'auto'
            }
        },
        version: 1
    };
    const shell =
        '<html><head><title>T</title></head><body><div id="loom-app" style="height: 100%"></div><script id="loom-state" type="application/json"></script></body></html>';
    const env = {
        LOOM_CHANGES_SECRET_CMS: 'cms-secret',
        LOOM_CHANGES_SECRET_SHOP: 'shop-secret'
    };
    const createStub = (overrides = {}) => {
        const calls = { setup: 0, shop: 0 };
        const handler = createHandler({
            bundle: {
                changeSources: {
                    cms: async (request) => (await request.json()).keys,
                    shop: async () => {
                        calls.shop++;

                        return ['nav:docs', 'product:7'];
                    }
                },
                prerenderRoute: async (url, _window, request) => ({
                    dependencies: {
                        resources: url.includes('/docs/')
                            ? [{ key: 'page:a' }, { key: 'nav:docs' }]
                            : [],
                        visit: []
                    },
                    // Reads the request directly, outside `visit()`.
                    html: `<p>${new URL(url).pathname} cookie=${request.headers.get('cookie') ?? 'none'} lang=${request.headers.get('accept-language') ?? 'none'}</p>`,
                    state: '{"__loom":1,"state":{}}'
                }),
                ...overrides.bundle
            },
            createWindow: () => ({}),
            env,
            manifest,
            setup: () => {
                calls.setup++;
            },
            shells: { '/': shell }
        });

        return { calls, handler };
    };
    const get = (handler, pathname, headers = {}) =>
        handler.fetch(new Request(`https://site.test${pathname}`, { headers }));
    const postChanges = (handler, source, token, body = {}) =>
        handler.fetch(
            new Request(`https://site.test/_loom/changes/${source}`, {
                body: JSON.stringify(body),
                headers: token ? { authorization: `Bearer ${token}` } : {},
                method: 'POST'
            })
        );

    it('renders server paths per request and never shares them', async () => {
        const { calls, handler } = createStub();
        const french = await get(handler, '/account', {
            'accept-language': 'fr'
        });
        const german = await get(handler, '/account', {
            'accept-language': 'de'
        });

        assert.equal(french.headers.get('cache-control'), 'private, no-store');
        assert.match(await french.text(), /lang=fr/);
        assert.match(await german.text(), /lang=de/);
        assert.equal(calls.setup, 1);
    });

    it('renders reactive paths anonymously, tagged by their own reads', async () => {
        const { handler } = createStub();
        const response = await get(handler, '/docs/a', {
            cookie: 'session=abc'
        });
        const html = await response.text();

        assert.equal(
            response.headers.get('cache-control'),
            'public, max-age=0, s-maxage=31536000'
        );
        assert.doesNotMatch(html, /abc/);
        assert.match(html, /cookie=none/);
        assert.match(html, /"__loom":1/);

        const tags = response.headers.get('cache-tag').split(',');

        assert.deepEqual(tags, responseTags(['page:a', 'nav:docs'], 'b1'));
    });

    describe('content versions', () => {
        const withState = (state) =>
            createStub({
                bundle: {
                    prerenderRoute: async () => ({
                        dependencies: {
                            resources: [{ key: 'page:a' }, { key: 'nav:docs' }],
                            visit: []
                        },
                        html: '<p>a</p>',
                        state: JSON.stringify({ __loom: 1, state })
                    })
                }
            }).handler;
        const versionOf = async (handler, pathname = '/docs/a') =>
            (await get(handler, pathname)).headers.get('loom-version');

        it('versions a reactive page by the values it read', async () => {
            const response = await get(
                withState({ 'nav:docs': ['a', 'b'], 'page:a': 'A' }),
                '/docs/a'
            );
            const version = response.headers.get('loom-version');

            assert.equal(
                version,
                contentVersion(
                    JSON.stringify({
                        __loom: 1,
                        state: { 'nav:docs': ['a', 'b'], 'page:a': 'A' }
                    }),
                    ['page:a', 'nav:docs']
                )
            );
            assert.match(version, /^v-[a-z0-9]+$/);
            assert.ok(
                (await response.text()).includes(
                    `<meta name="loom-version" content="${version}">`
                )
            );
        });

        it('gives equal values the same version, whatever their order', async () => {
            assert.equal(
                await versionOf(
                    withState({ 'nav:docs': ['a'], 'page:a': { x: 1, y: 2 } })
                ),
                await versionOf(
                    withState({ 'page:a': { y: 2, x: 1 }, 'nav:docs': ['a'] })
                )
            );
        });

        it('changes the version when a value it read changes', async () => {
            assert.notEqual(
                await versionOf(
                    withState({ 'nav:docs': ['a'], 'page:a': 'A' })
                ),
                await versionOf(withState({ 'nav:docs': ['a'], 'page:a': 'B' }))
            );
        });

        it('ignores values the page did not read, and the build id', () => {
            const state = (extra) =>
                JSON.stringify({
                    __loom: 1,
                    state: { 'page:a': 'A', ...extra }
                });

            assert.equal(
                contentVersion(state({}), ['page:a']),
                contentVersion(state({ 'user:me': 'x' }), ['page:a'])
            );
        });

        it('gives server and uncached reactive responses no version', async (context) => {
            context.mock.method(console, 'warn', () => {});

            const { handler } = createStub();
            const server = await get(handler, '/account');
            const visitReader = createStub({
                bundle: {
                    prerenderRoute: async () => ({
                        dependencies: {
                            resources: [],
                            visit: [{ name: 'cookie:session' }]
                        },
                        html: '<p>x</p>',
                        state: '{}'
                    })
                }
            }).handler;
            const uncached = await get(visitReader, '/docs/a');

            assert.equal(server.headers.get('loom-version'), null);
            assert.doesNotMatch(await server.text(), /loom-version/);
            assert.equal(uncached.headers.get('loom-version'), null);
        });
    });

    it('renders an unenumerated path under a reactive rule', async () => {
        const { handler } = createStub();
        const response = await get(handler, '/docs/new');

        assert.equal(response.status, 200);
        assert.match(response.headers.get('cache-tag'), /loom-/);
    });

    it('serves a reactive render that read the visit uncached, and logs it', async (context) => {
        const warn = context.mock.method(console, 'warn', () => {});
        const { handler } = createStub({
            bundle: {
                prerenderRoute: async () => ({
                    dependencies: {
                        resources: [],
                        visit: [
                            { component: 'AccountMenu', name: 'cookie:session' }
                        ]
                    },
                    html: '<p>x</p>',
                    state: '{}'
                })
            }
        });
        const response = await get(handler, '/docs/a');

        assert.equal(response.headers.get('cache-control'), 'no-store');
        assert.equal(response.headers.get('cache-tag'), null);
        assert.match(
            String(warn.mock.calls[0]?.arguments[0]),
            /\/docs\/a.*cookie:session in AccountMenu/
        );
    });

    it('returns 500 without caching when a render throws', async (context) => {
        context.mock.method(console, 'error', () => {});

        const { handler } = createStub({
            bundle: {
                prerenderRoute: async () => {
                    throw new Error('render failed');
                }
            }
        });
        const response = await get(handler, '/docs/a');

        assert.equal(response.status, 500);
        assert.equal(response.headers.get('cache-control'), 'no-store');
    });

    it('owns only server and reactive paths', async () => {
        const { handler } = createStub();

        assert.equal((await get(handler, '/')).status, 404);
        assert.equal((await get(handler, '/unknown')).status, 404);
    });

    it('answers an authorized change with keys, tags and routes', async () => {
        const { handler } = createStub();
        const response = await postChanges(handler, 'cms', 'cms-secret', {
            keys: ['page:a', 'nav:docs']
        });

        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), {
            keys: ['page:a', 'nav:docs'],
            routes: ['/docs/a', '/docs/b'],
            source: 'cms',
            tags: changeTags(['page:a', 'nav:docs'])
        });
    });

    it('runs setup once, after authorizing, before a change source', async () => {
        const order = [];
        const { calls, handler } = createStub({
            bundle: {
                changeSources: {
                    shop: async () => {
                        order.push(`source after ${calls.setup} setup`);

                        return ['product:7'];
                    }
                }
            }
        });

        await postChanges(handler, 'shop', 'cms-secret');
        assert.equal(calls.setup, 0);

        await postChanges(handler, 'shop', 'shop-secret');
        await postChanges(handler, 'shop', 'shop-secret');
        assert.deepEqual(order, [
            'source after 1 setup',
            'source after 1 setup'
        ]);
    });

    it('converges sources on shared keys', async () => {
        const { handler } = createStub();
        const { tags } = await (
            await postChanges(handler, 'shop', 'shop-secret')
        ).json();

        assert.ok(tags.includes(keyTag('nav:docs')));
    });

    it('rejects another source token before running app code', async () => {
        const { calls, handler } = createStub();
        const response = await postChanges(handler, 'shop', 'cms-secret');

        assert.equal(response.status, 401);
        assert.equal(calls.shop, 0);
        assert.equal((await postChanges(handler, 'shop')).status, 401);
    });

    it('hides unknown sources and sources without a secret', async () => {
        const { handler } = createStub();
        const unsetHandler = createHandler({
            bundle: {
                changeSources: { shop: async () => [] },
                prerenderRoute: async () => ({ html: 'x', state: '{}' })
            },
            createWindow: () => ({}),
            env: { LOOM_CHANGES_SECRET_CMS: 'cms-secret' },
            manifest,
            shells: { '/': shell }
        });

        assert.equal((await postChanges(handler, 'stripe', 'x')).status, 404);
        assert.equal(
            (await postChanges(unsetHandler, 'shop', 'anything')).status,
            404
        );
    });

    it('reports nothing when a source throws', async (context) => {
        context.mock.method(console, 'error', () => {});

        const { handler } = createStub({
            bundle: {
                changeSources: {
                    cms: async () => {
                        throw new Error('bad webhook');
                    }
                }
            }
        });
        const response = await postChanges(handler, 'cms', 'cms-secret');

        assert.equal(response.status, 500);
        assert.equal((await response.json()).keys, undefined);
    });
});

describe('production build with render modes', () => {
    it('writes public HTML only for static routes and records every selection', async () => {
        const outDir = await builtRenderApp();

        // Static home: rendered and written.
        assert.match(await read(outDir, 'index.html'), /<h1>\/<\/h1>.*home/s);

        // Reactive and server routes: probed, never public files.
        for (const file of [
            'docs/a/index.html',
            'docs/b/index.html',
            'locale/index.html',
            'editor/index.html'
        ]) {
            assert.ok(
                !(await exists(path.join(outDir, file))),
                `${file} absent`
            );
        }

        // A page whose only visit read is a hole stays static.
        assert.match(
            await read(outDir, 'account/index.html'),
            /<!--loom-include:\/_loom\/fragment\/private\/AccountMenu-0\/account-->/
        );

        const manifest = JSON.parse(await read(outDir, 'server/manifest.json'));
        const { routes, patterns } = manifest;

        assert.deepEqual(
            { mode: routes['/'].mode, source: routes['/'].source },
            { mode: 'static', source: 'auto' }
        );
        assert.equal(routes['/docs/a'].mode, 'reactive');
        assert.equal(routes['/docs/a'].source, 'explicit');
        assert.deepEqual(
            routes['/docs/a'].dependencies.resources
                .map(({ key }) => key)
                .sort(),
            ['nav:docs', 'page:a', 'posts:latest', 'user:me']
        );
        assert.deepEqual(
            {
                mode: routes['/account'].mode,
                source: routes['/account'].source
            },
            { mode: 'static', source: 'auto' }
        );
        assert.deepEqual(routes['/account'].dependencies.visit, [
            { component: 'AccountMenu', name: 'cookie:session' }
        ]);
        assert.equal(routes['/locale'].mode, 'server');
        assert.deepEqual(routes['/locale'].dependencies.visit, [
            { component: 'App', name: 'header:accept-language' }
        ]);
        assert.deepEqual(routes['/locale'].holes, []);
        assert.equal(routes['/editor'], undefined);
        assert.deepEqual(patterns['/docs/*'], {
            mode: 'reactive',
            shell: '/docs',
            source: 'explicit'
        });
        assert.deepEqual(manifest.changeSources, ['cms', 'shop']);
        assert.ok(await exists(path.join(outDir, 'server/handler.js')));
    });

    it('selects reactive automatically for resource reads with content sources', async () => {
        const outDir = await tempOutDir();

        await build(
            await resolveRenderApp(outDir, {
                render: { routes: { '/editor': 'client' } }
            })
        );

        const { routes } = JSON.parse(
            await read(outDir, 'server/manifest.json')
        );

        assert.deepEqual(
            { mode: routes['/docs/a'].mode, source: routes['/docs/a'].source },
            { mode: 'reactive', source: 'auto' }
        );
    });

    it('fails an explicit static route that reads the visit', async () => {
        const outDir = await tempOutDir();

        await assert.rejects(
            build(
                await resolveRenderApp(outDir, {
                    render: { routes: { '/locale': 'static' } }
                })
            ),
            /\/locale.*header:accept-language in App/
        );
    });

    it('fails on an invalid content source name before rendering', async () => {
        const outDir = await tempOutDir();
        let rendered = false;

        await mkdir(path.join(outDir, 'static/js'), { recursive: true });
        await writeFile(
            path.join(outDir, 'static/js/prerender.js'),
            'export const prerenderRoute = () => ({ html: "x", state: "{}" });\nexport const changeSources = { Shop_Data: () => [] };\n'
        );

        const config = await resolveConfig(
            {
                entry: './src/bootstrap.ts',
                prerender: {
                    entry: './src/prerender.entry.ts',
                    routes: () => {
                        rendered = true;

                        return ['/'];
                    }
                }
            },
            { cwd: fixtureRoot, mode: 'production', outDir }
        );

        await assert.rejects(prerender(config), /Shop_Data/);
        assert.equal(rendered, false);
    });
});

describe('emitted handler', () => {
    let handler;

    before(async () => {
        const outDir = await builtRenderApp();

        handler = (
            await import(
                pathToFileURL(path.join(outDir, 'server/handler.js')).href
            )
        ).default;
    });

    it('renders a server page from the request', async () => {
        const response = await handler.fetch(
            new Request('https://site.test/locale', {
                headers: { 'accept-language': 'fr' }
            })
        );
        const html = await response.text();

        assert.equal(response.status, 200);
        assert.match(html, /locale: fr/);
        assert.match(
            html,
            /<script id="loom-state" type="application\/json">\{/
        );
    });

    it('renders a reactive page into its shell, tagged', async () => {
        const response = await handler.fetch(
            new Request('https://site.test/docs/a')
        );
        const html = await response.text();

        assert.match(html, /topic a \/ docs nav/);
        assert.ok(response.headers.get('cache-tag').includes(keyTag('page:a')));
    });

    it('returns 404 for a static path', async () => {
        assert.equal(
            (await handler.fetch(new Request('https://site.test/'))).status,
            404
        );
    });
});

describe('loom serve', () => {
    let server;
    let base;

    before(async () => {
        process.env.LOOM_CHANGES_SECRET_CMS = 'serve-secret';

        const outDir = await builtRenderApp();

        server = await serve(await resolveRenderApp(outDir), { port: 0 });
        base = `http://localhost:${server.port}`;
    });

    after(async () => {
        delete process.env.LOOM_CHANGES_SECRET_CMS;
        await server?.stop();
    });

    const get = (pathname, headers = {}) =>
        fetch(`${base}${pathname}`, { headers });

    it('serves files, request-rendered paths and the root shell', async () => {
        const home = await get('/');
        const locale = await get('/locale', { 'accept-language': 'fr' });
        const unknown = await get('/unknown');

        assert.match(await home.text(), /<h1>\/<\/h1>/);
        assert.match(await locale.text(), /locale: fr/);
        assert.equal(locale.headers.get('cache-control'), 'private, no-store');
        assert.match(await unknown.text(), /<div id="loom-app"[^>]*><\/div>/);
        assert.ok(!server.cachedPaths().includes('/locale'));
    });

    it('answers HEAD from the cached GET, and caches a HEAD miss for the GET', async () => {
        const head = (pathname) =>
            fetch(`${base}${pathname}`, { method: 'HEAD' });
        const first = await head('/docs/c');
        const second = await head('/docs/c');
        const page = await get('/docs/c');

        assert.equal(first.headers.get('x-loom-cache'), null);
        assert.equal(second.headers.get('x-loom-cache'), 'hit');
        assert.equal(page.headers.get('x-loom-cache'), 'hit');
        assert.equal(
            second.headers.get('loom-version'),
            page.headers.get('loom-version')
        );
        assert.match(await page.text(), /<h1>\/docs\/c<\/h1>/);
    });

    it('re-renders only the pages a change touches', async () => {
        const firstA = await (await get('/docs/a')).text();

        await get('/docs/b');

        const cachedA = await get('/docs/a');

        assert.equal(cachedA.headers.get('x-loom-cache'), 'hit');
        assert.equal(await cachedA.text(), firstA);
        assert.match(cachedA.headers.get('loom-version'), /^v-/);

        const change = await fetch(`${base}/_loom/changes/cms`, {
            body: JSON.stringify({ keys: ['page:a'] }),
            headers: { authorization: 'Bearer serve-secret' },
            method: 'POST'
        });

        assert.equal(change.status, 200);

        const freshA = await get('/docs/a');
        const cachedB = await get('/docs/b');

        assert.equal(freshA.headers.get('x-loom-cache'), null);
        assert.notEqual(await freshA.text(), firstA);
        assert.equal(cachedB.headers.get('x-loom-cache'), 'hit');
    });

    it('fails without a build', async () => {
        await assert.rejects(
            serve(await resolveRenderApp(await tempOutDir()), { port: 0 }),
            /loom build/
        );
    });
});
