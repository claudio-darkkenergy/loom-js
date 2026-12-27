// Holes: selection past holes, static shells with include markers, the
// fragment endpoint, stitch modes and `loom serve` stitching, against the
// built `dist/` entry and the `tests/fixtures/render-app` fixture.
import { after, before, describe, it } from 'node:test';
import puppeteer from 'puppeteer';

import assert from 'node:assert/strict';
import { access, mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const {
    build,
    changeTags,
    classOf,
    keyTag,
    loadConfig,
    parseFragmentPath,
    resolveConfig,
    serve,
    stitchShell,
    trimState,
    validateRenderOptions
} = await import('../dist/index.mjs');

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtureRoot = path.join(here, 'fixtures/render-app');
const tempOutDir = () => mkdtemp(path.join(tmpdir(), 'loom-holes-'));
const exists = (filePath) =>
    access(filePath).then(
        () => true,
        () => false
    );
const read = (outDir, file) => readFile(path.join(outDir, file), 'utf8');
const signedIn = { cookie: 'session=abc' };

const resolveRenderApp = async (outDir, overrides = {}) => {
    const { config, file } = await loadConfig(fixtureRoot);

    return resolveConfig(
        { ...config, ...overrides },
        { configFile: file, cwd: fixtureRoot, mode: 'production', outDir }
    );
};

// Builds once per stitch mode, capturing the report.
const builds = new Map();
const buildRenderApp = (stitch = 'client') => {
    if (!builds.has(stitch)) {
        builds.set(
            stitch,
            (async () => {
                const outDir = await tempOutDir();
                const { config } = await loadConfig(fixtureRoot);
                const report = [];
                const info = console.info;

                console.info = (line) => report.push(String(line));

                try {
                    await build(
                        await resolveRenderApp(outDir, {
                            render: { ...config.render, stitch }
                        })
                    );
                } finally {
                    console.info = info;
                }

                return { outDir, report };
            })()
        );
    }

    return builds.get(stitch);
};

const importHandler = async (outDir) =>
    (await import(pathToFileURL(path.join(outDir, 'server/handler.js')).href))
        .default;

describe('hole helpers', () => {
    const marked =
        '<main><!--loom-hole:AccountMenu-0--><nav>guest</nav><!--/loom-hole:AccountMenu-0--></main>';
    const holes = [
        {
            component: 'AccountMenu',
            id: 'AccountMenu-0',
            resources: [],
            visit: [{ component: 'AccountMenu', name: 'cookie:session' }]
        }
    ];

    it('classes holes by header and cookie reads', () => {
        assert.equal(classOf(holes[0]), 'private');
        assert.equal(classOf({ visit: [{ name: 'search' }] }), 'shared');
        assert.equal(classOf({ visit: [] }), 'shared');
    });

    it('writes each stitch syntax with the same fragment URL', () => {
        assert.equal(
            stitchShell(marked, holes, 'client', '/docs/a'),
            '<main><!--loom-include:/_loom/fragment/private/AccountMenu-0/docs/a--><nav>guest</nav><!--/loom-include--></main>'
        );
        assert.equal(
            stitchShell(marked, holes, 'esi', '/docs/a'),
            '<main><esi:include src="/_loom/fragment/private/AccountMenu-0/docs/a" onerror="continue"/><esi:remove><nav>guest</nav></esi:remove></main>'
        );
        assert.equal(
            stitchShell(marked, holes, 'ssi', '/docs/a', '?tab=api'),
            '<main><!--# block name="AccountMenu-0" --><nav>guest</nav><!--# endblock --><!--# include virtual="/_loom/fragment/private/AccountMenu-0/docs/a?tab=api" stub="AccountMenu-0" --></main>'
        );
    });

    it('parses fragment paths', () => {
        assert.deepEqual(
            parseFragmentPath('/_loom/fragment/shared/LatestPosts-0/docs/a'),
            { holeClass: 'shared', id: 'LatestPosts-0', pagePath: '/docs/a' }
        );
        assert.deepEqual(
            parseFragmentPath('/_loom/fragment/private/AccountMenu-0'),
            { holeClass: 'private', id: 'AccountMenu-0', pagePath: '/' }
        );
        assert.equal(
            parseFragmentPath('/_loom/fragment/public/X-0/'),
            undefined
        );
    });

    it('trims state to the given keys, still script-safe', () => {
        const trimmed = trimState(
            JSON.stringify({
                __loom: 1,
                state: { a: '</script>', b: 2 }
            }).replace(/</g, '\\u003c'),
            ['a']
        );

        assert.doesNotMatch(trimmed, /</);
        assert.deepEqual(JSON.parse(trimmed), {
            __loom: 1,
            state: { a: '</script>' }
        });
    });

    it('rejects an unknown stitch mode', () => {
        assert.throws(
            () => validateRenderOptions({ stitch: 'edge' }),
            /render\.stitch "edge"/
        );
    });
});

describe('production build with holes', () => {
    it('selects past holes and lists them in the report and manifest', async () => {
        const { outDir, report } = await buildRenderApp();
        const { routes } = JSON.parse(
            await read(outDir, 'server/manifest.json')
        );
        const docsA = routes['/docs/a'];

        assert.equal(docsA.mode, 'reactive');
        assert.deepEqual(
            docsA.holes.map(({ class: holeClass, id }) => [id, holeClass]),
            [
                ['AccountMenu-0', 'private'],
                ['LatestPosts-0', 'shared']
            ]
        );
        assert.deepEqual(
            docsA.holes[1].dependencies.resources.map(({ key }) => key),
            ['posts:latest']
        );
        assert.equal(routes['/account'].mode, 'static');

        const docsLine = report.find((line) => line.startsWith('> /docs/a →'));

        assert.match(docsLine, /reactive/);
        assert.match(docsLine, /page:a/);
        assert.match(docsLine, /AccountMenu-0 private \(cookie:session\)/);
    });

    it('flags a route with more than eight holes', async () => {
        const { outDir, report } = await buildRenderApp();
        const { routes } = JSON.parse(
            await read(outDir, 'server/manifest.json')
        );
        const listLine = report.find((line) => line.startsWith('> /list →'));

        assert.equal(routes['/list'].holes.length, 12);
        assert.match(listLine, /12 holes/);
        assert.match(listLine, /hole: true/);
    });

    it('writes a static shell with markers, fallbacks and trimmed state', async () => {
        const { outDir } = await buildRenderApp();
        const account = await read(outDir, 'account/index.html');

        assert.match(
            account,
            /<!--loom-include:\/_loom\/fragment\/private\/AccountMenu-0\/account--><nav>guest<\/nav><!--\/loom-include-->/
        );

        const state =
            /<script id="loom-state" type="application\/json">(.*?)<\/script>/s.exec(
                account
            )[1];

        assert.doesNotMatch(state, /user:me/);
    });

    it('writes ESI includes in esi mode', async () => {
        const { outDir } = await buildRenderApp('esi');

        assert.match(
            await read(outDir, 'account/index.html'),
            /<esi:include src="\/_loom\/fragment\/private\/AccountMenu-0\/account" onerror="continue"\/><esi:remove><nav>guest<\/nav><\/esi:remove>/
        );
    });

    it('ships the app where the browser stitches holes, and no script where the host does', async () => {
        const modesOf = async (outDir) =>
            JSON.parse(await read(outDir, 'server/manifest.json')).routes;
        const client = await buildRenderApp();
        const esi = await buildRenderApp('esi');
        const clientRoutes = await modesOf(client.outDir);

        assert.equal(clientRoutes['/list'].hydrate.mode, 'app');
        assert.equal(
            clientRoutes['/list'].hydrate.reason,
            '12 hole(s) stitched in the browser'
        );
        assert.match(await read(client.outDir, 'list/index.html'), /spa\.js/);
        assert.equal(
            (await modesOf(esi.outDir))['/list'].hydrate.mode,
            'islands'
        );
        assert.doesNotMatch(
            await read(esi.outDir, 'list/index.html'),
            /type="module"/
        );
        // A server route renders whole, so its page has nothing to stitch.
        assert.equal(clientRoutes['/locale'].hydrate.mode, 'islands');
    });

    it('accepts an explicit static route whose visit reads are all in holes', async () => {
        const outDir = await tempOutDir();

        await build(
            await resolveRenderApp(outDir, {
                render: {
                    routes: { '/account': 'static', '/editor': 'client' }
                }
            })
        );

        assert.match(await read(outDir, 'account/index.html'), /loom-include/);
    });

    it('renders an explicit server route whole', async () => {
        const outDir = await tempOutDir();

        await build(
            await resolveRenderApp(outDir, {
                render: {
                    routes: { '/account': 'server', '/editor': 'client' }
                }
            })
        );

        const { routes } = JSON.parse(
            await read(outDir, 'server/manifest.json')
        );
        const handler = await importHandler(outDir);
        const html = await (
            await handler.fetch(
                new Request('https://site.test/account', { headers: signedIn })
            )
        ).text();

        assert.deepEqual(routes['/account'].holes, []);
        assert.match(html, /signed in as abc/);
        assert.doesNotMatch(html, /loom-include|loom-hole/);
    });

    it('emits the handler for an all-static build with a hole', async () => {
        const outDir = await tempOutDir();
        const { config } = await loadConfig(fixtureRoot);

        await build(
            await resolveRenderApp(outDir, {
                prerender: {
                    ...config.prerender,
                    routes: () => ['/', '/account']
                },
                render: {}
            })
        );

        const { routes } = JSON.parse(
            await read(outDir, 'server/manifest.json')
        );

        assert.deepEqual(
            Object.values(routes).map(({ mode }) => mode),
            ['static', 'static']
        );
        assert.ok(await exists(path.join(outDir, 'server/handler.js')));
    });
});

describe('fragment endpoint', () => {
    let handler;

    before(async () => {
        handler = await importHandler((await buildRenderApp()).outDir);
    });

    const get = (pathname, headers = {}) =>
        handler.fetch(new Request(`https://site.test${pathname}`, { headers }));

    it('renders a reactive shell anonymously, tagged by reads outside holes', async () => {
        const response = await get('/docs/a', signedIn);
        const html = await response.text();
        const tags = response.headers.get('cache-tag').split(',');

        assert.doesNotMatch(html, /signed in as/);
        assert.match(
            html,
            /<!--loom-include:\/_loom\/fragment\/private\/AccountMenu-0\/docs\/a--><nav>guest<\/nav>/
        );
        assert.ok(tags.includes(keyTag('page:a')));
        assert.ok(!tags.includes(keyTag('user:me')));
        assert.ok(!tags.includes(keyTag('posts:latest')));
    });

    it('serves a private fragment for the visitor, never shared', async () => {
        const response = await get(
            '/_loom/fragment/private/AccountMenu-0/docs/a',
            signedIn
        );
        const body = await response.text();

        assert.equal(
            response.headers.get('cache-control'),
            'private, no-store'
        );
        assert.match(body, /^<nav>signed in as abc<\/nav>/);
        assert.equal(response.headers.get('loom-version'), null);
        assert.match(
            body,
            /<script type="application\/json" data-loom-hole-state>.*"user:me":"signed in as abc".*<\/script>$/
        );
        assert.doesNotMatch(body, /page:a/);
    });

    it('serves a shared fragment cached on its own keys', async () => {
        const response = await get(
            '/_loom/fragment/shared/LatestPosts-0/docs/a'
        );

        assert.equal(
            response.headers.get('cache-control'),
            'public, max-age=0, s-maxage=31536000'
        );
        assert.ok(
            response.headers
                .get('cache-tag')
                .split(',')
                .includes(keyTag('posts:latest'))
        );
        assert.match(await response.text(), /<aside>latest posts<\/aside>/);
        assert.match(response.headers.get('loom-version'), /^v-/);
    });

    it('renders a forged shared request anonymously and uncached', async () => {
        const response = await get(
            '/_loom/fragment/shared/AccountMenu-0/docs/a',
            signedIn
        );
        const body = await response.text();

        assert.equal(response.headers.get('cache-control'), 'no-store');
        assert.match(body, /<nav>guest<\/nav>/);
        assert.doesNotMatch(body, /abc/);
    });

    it('returns 404 for a hole the page does not render', async () => {
        const response = await get(
            '/_loom/fragment/private/AccountMenu-3/docs/a'
        );

        assert.equal(response.status, 404);
        assert.equal(response.headers.get('cache-control'), 'no-store');
    });

    it('serves fragments of a static route', async () => {
        const response = await get(
            '/_loom/fragment/private/AccountMenu-0/account',
            signedIn
        );

        assert.match(await response.text(), /signed in as abc/);
    });

    it('serves no fragments for a server route', async () => {
        assert.equal(
            (await get('/_loom/fragment/private/App-0/locale')).status,
            404
        );
    });
});

describe('loom serve with holes', () => {
    let server;
    let base;

    before(async () => {
        process.env.LOOM_CHANGES_SECRET_CMS = 'holes-secret';

        const { outDir } = await buildRenderApp('esi');

        server = await serve(await resolveRenderApp(outDir), { port: 0 });
        base = `http://localhost:${server.port}`;
    });

    after(async () => {
        delete process.env.LOOM_CHANGES_SECRET_CMS;
        await server?.stop();
    });

    const get = (pathname, headers = {}) =>
        fetch(`${base}${pathname}`, { headers });

    it('stitches ESI includes per visitor over a cached shell', async () => {
        const first = await (await get('/docs/a', signedIn)).text();
        const second = await get('/docs/a', { cookie: 'session=bee' });
        const secondHtml = await second.text();

        assert.match(first, /<nav>signed in as abc<\/nav>/);
        assert.doesNotMatch(first, /esi:/);
        assert.match(secondHtml, /<nav>signed in as bee<\/nav>/);
        assert.equal(second.headers.get('x-loom-cache'), 'hit');
        assert.ok(
            !server
                .cachedPaths()
                .some((key) => key.includes('/fragment/private/'))
        );
    });

    it('purges a shared fragment and leaves shells cached', async () => {
        await get('/docs/a');
        await get('/docs/b');

        const shared = (page) => `/_loom/fragment/shared/LatestPosts-0${page}`;

        assert.ok(server.cachedPaths().includes(shared('/docs/a')));

        const change = await fetch(`${base}/_loom/changes/cms`, {
            body: JSON.stringify({ keys: ['posts:latest'] }),
            headers: { authorization: 'Bearer holes-secret' },
            method: 'POST'
        });

        assert.deepEqual(
            (await change.json()).tags,
            changeTags(['posts:latest'])
        );

        const cached = server.cachedPaths();

        assert.ok(!cached.includes(shared('/docs/a')));
        assert.ok(!cached.includes(shared('/docs/b')));
        assert.ok(cached.includes('/docs/a'));
        assert.ok(cached.includes('/docs/b'));
    });
});

describe('client-stitched holes in a browser', () => {
    let browser;
    let server;

    before(async () => {
        const { outDir } = await buildRenderApp();

        server = await serve(await resolveRenderApp(outDir), { port: 0 });
        browser = await puppeteer.launch();
    });

    after(async () => {
        await browser?.close();
        await server?.stop();
    });

    it('fills the holes of a page with nothing interactive', async () => {
        const page = await browser.newPage();

        await page.setExtraHTTPHeaders(signedIn);
        await page.goto(`http://localhost:${server.port}/account`);
        await page.waitForFunction(
            () =>
                document
                    .querySelector('nav')
                    ?.textContent.includes('signed in as abc'),
            { timeout: 5000 }
        );
        await page.close();
    });
});
