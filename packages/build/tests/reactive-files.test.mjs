// Reactive files: non-HTML files the server handler renders on request,
// cached and purged by the keys they declare. Run against the built package:
// `pnpm build-package` first.
import { after, before, describe, it } from 'node:test';

import assert from 'node:assert/strict';
import { access, mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const {
    build,
    changeTags,
    createHandler,
    loadConfig,
    resolveConfig,
    responseTags,
    serve
} = await import('../dist/index.mjs');
const { runDevPrerender } = await import('../dist/dev-worker.mjs');

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtureRoot = path.join(here, 'fixtures/render-app');
const filesConfig = path.join(fixtureRoot, 'files.config.ts');
const tempOutDir = () => mkdtemp(path.join(tmpdir(), 'loom-files-'));
const exists = (filePath) =>
    access(filePath).then(
        () => true,
        () => false
    );
const feed = {
    body: 'feed',
    keys: ['page:a'],
    type: 'text/plain; charset=utf-8'
};

const resolveFilesApp = async (outDir, files, mode = 'production') => {
    const { config, file } = await loadConfig(fixtureRoot, filesConfig);

    return resolveConfig(
        files
            ? { ...config, prerender: { ...config.prerender, files } }
            : config,
        { configFile: file, cwd: fixtureRoot, mode, outDir }
    );
};

describe('reactive file config', () => {
    const resolveWith = async (files) =>
        resolveFilesApp(await tempOutDir(), files);

    for (const [name, files, pattern] of [
        [
            'a relative path',
            { 'feed.txt': () => feed },
            /"feed\.txt".*start with \//
        ],
        ['a trailing slash', { '/feed/': () => feed }, /"\/feed\/".*trailing/],
        ['a pattern', { '/feeds/*': () => feed }, /"\/feeds\/\*".*exact path/],
        [
            'a loom path',
            { '/_loom/feed': () => feed },
            /"\/_loom\/feed".*reserved/
        ],
        [
            'a value that is not a function',
            { '/feed.txt': feed },
            /"\/feed\.txt".*function/
        ]
    ]) {
        it(`rejects ${name}`, async () => {
            await assert.rejects(resolveWith(files), pattern);
        });
    }
});

describe('reactive files in the handler', () => {
    const manifest = {
        build: 'b1',
        changeSources: ['cms'],
        files: {
            '/feed.txt': {
                keys: ['page:a'],
                type: 'text/plain; charset=utf-8'
            },
            '/broken.json': { keys: ['nav:docs'], type: 'application/json' }
        },
        patterns: {},
        routes: {},
        version: 1
    };
    const handler = createHandler({
        bundle: {
            changeSources: {
                cms: async (request) => (await request.json()).keys
            },
            prerenderRoute: async () => ({ html: '', state: '{}' })
        },
        createWindow: () => ({}),
        env: { LOOM_CHANGES_SECRET_CMS: 'cms-secret' },
        files: {
            '/broken.json': () => {
                throw new Error('listing unavailable');
            },
            '/feed.txt': async () => feed
        },
        manifest,
        shells: {}
    });
    const get = (pathname) =>
        handler.fetch(new Request(`https://site.test${pathname}`));

    it('serves a file with its type, reactive caching and its tags', async () => {
        const response = await get('/feed.txt');

        assert.equal(response.status, 200);
        assert.equal(await response.text(), 'feed');
        assert.equal(
            response.headers.get('content-type'),
            'text/plain; charset=utf-8'
        );
        assert.equal(
            response.headers.get('cache-control'),
            'public, max-age=0, s-maxage=31536000'
        );
        assert.deepEqual(
            response.headers.get('cache-tag').split(','),
            responseTags(['page:a'], 'b1')
        );
    });

    it('answers a throwing file with an uncached 500', async (context) => {
        const logged = context.mock.method(console, 'error', () => {});
        const response = await get('/broken.json');

        assert.equal(response.status, 500);
        assert.equal(response.headers.get('cache-control'), 'no-store');
        assert.match(
            String(logged.mock.calls[0]?.arguments[0]),
            /\/broken\.json/
        );
    });

    it('lists the files a change touches in its routes', async () => {
        const response = await handler.fetch(
            new Request('https://site.test/_loom/changes/cms', {
                body: JSON.stringify({ keys: ['page:a'] }),
                headers: { authorization: 'Bearer cms-secret' },
                method: 'POST'
            })
        );

        assert.deepEqual(await response.json(), {
            keys: ['page:a'],
            routes: ['/feed.txt'],
            source: 'cms',
            tags: changeTags(['page:a'])
        });
    });
});

describe('production build with reactive files', () => {
    let outDir;

    before(async () => {
        outDir = await tempOutDir();
        await build(await resolveFilesApp(outDir));
    });

    it('records each file in the manifest and writes none', async () => {
        const { files } = JSON.parse(
            await readFile(path.join(outDir, 'server/manifest.json'), 'utf8')
        );

        assert.deepEqual(files, {
            '/feed.txt': {
                keys: ['page:a'],
                type: 'text/plain; charset=utf-8'
            },
            '/static/listing.json': {
                keys: ['nav:docs'],
                type: 'application/json'
            }
        });
        assert.equal(await exists(path.join(outDir, 'feed.txt')), false);
        assert.equal(
            await exists(path.join(outDir, 'static/listing.json')),
            false
        );
    });

    it('serves the files from the emitted handler', async () => {
        const { default: handler } = await import(
            pathToFileURL(path.join(outDir, 'server/handler.js')).href
        );
        const response = await handler.fetch(
            new Request('https://site.test/static/listing.json')
        );

        assert.equal(response.headers.get('content-type'), 'application/json');
        assert.deepEqual(await response.json(), { topics: ['a', 'b'] });
    });

    for (const [name, files, pattern] of [
        [
            'a throwing file, naming it',
            {
                '/feed.txt': () => {
                    throw new Error('no feed');
                }
            },
            /\/feed\.txt.*no feed/
        ],
        [
            'a path that is a route',
            { '/docs/a': () => feed },
            /"\/docs\/a".*route/
        ],
        [
            'a path the build writes a file to',
            { '/shell.html': () => feed },
            /"\/shell\.html".*file/
        ],
        [
            'a path a render rule covers',
            { '/docs/feed.txt': () => feed },
            /"\/docs\/feed\.txt".*\/docs\/\*/
        ]
    ]) {
        it(`fails the build for ${name}`, async () => {
            await assert.rejects(
                build(await resolveFilesApp(await tempOutDir(), files)),
                pattern
            );
        });
    }
});

describe('reactive files in loom serve', () => {
    let server;
    let base;

    before(async () => {
        process.env.LOOM_CHANGES_SECRET_CMS = 'files-secret';

        const outDir = await tempOutDir();

        await build(await resolveFilesApp(outDir));
        server = await serve(await resolveFilesApp(outDir), { port: 0 });
        base = `http://localhost:${server.port}`;
    });

    after(async () => {
        delete process.env.LOOM_CHANGES_SECRET_CMS;
        await server?.stop();
    });

    it('caches a file until a change reports one of its keys', async () => {
        await fetch(`${base}/feed.txt`);

        assert.equal(
            (await fetch(`${base}/feed.txt`)).headers.get('x-loom-cache'),
            'hit'
        );

        const change = await fetch(`${base}/_loom/changes/cms`, {
            body: JSON.stringify({ keys: ['page:a'] }),
            headers: { authorization: 'Bearer files-secret' },
            method: 'POST'
        });

        assert.ok((await change.json()).routes.includes('/feed.txt'));
        assert.equal(
            (await fetch(`${base}/feed.txt`)).headers.get('x-loom-cache'),
            null
        );
        assert.equal(
            (await fetch(`${base}/static/listing.json`)).headers.get(
                'content-type'
            ),
            'application/json'
        );
    });
});

describe('reactive files in loom dev', () => {
    it('writes each file into the dev build on every run', async () => {
        const outDir = await tempOutDir();

        await build(await resolveFilesApp(outDir, undefined, 'development'));

        const result = await runDevPrerender({
            configSource: { cwd: fixtureRoot, file: filesConfig },
            outDir,
            renderRoutes: false
        });

        assert.deepEqual(result, { ok: true, routeCount: 0 });
        assert.equal(
            await readFile(path.join(outDir, 'feed.txt'), 'utf8'),
            'feed for a, built once'
        );
        assert.equal(
            await readFile(path.join(outDir, 'static/listing.json'), 'utf8'),
            '{"topics":["a","b"]}'
        );
    });
});
