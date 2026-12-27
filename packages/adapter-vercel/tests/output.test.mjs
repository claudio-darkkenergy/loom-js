// The adapter end to end: `.vercel/output` from a real build of the fixture
// app, compared request by request with `loom serve` over the same build.
import { after, before, describe, it } from 'node:test';

import { createOutputRouter } from './support/output-router.mjs';
import {
    CHANGE_SECRET,
    describeRequest,
    requests,
    summarize
} from './support/requests.mjs';
import assert from 'node:assert/strict';
import {
    access,
    mkdir,
    mkdtemp,
    readdir,
    readFile,
    readlink,
    writeFile
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { build, loadConfig, resolveConfig, serve } =
    await import('@loom-js/build');

const fixtureRoot = path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    'fixtures/app'
);
const tempDir = () => mkdtemp(path.join(tmpdir(), 'loom-vercel-'));
const exists = (filePath) =>
    access(filePath).then(
        () => true,
        () => false
    );

// Resolves the fixture with its adapter writing under `projectDir`, so tests
// never touch the fixture's own `.vercel`.
const resolveFixture = async (projectDir, overrides = {}) => {
    const { config, file } = await loadConfig(fixtureRoot);
    const { adapter } = config;

    return resolveConfig(
        {
            ...config,
            adapter: {
                ...adapter,
                adapt: (context) =>
                    adapter.adapt({ ...context, root: projectDir })
            },
            ...overrides
        },
        {
            configFile: file,
            cwd: fixtureRoot,
            mode: 'production',
            outDir: path.join(projectDir, 'build')
        }
    );
};

describe('a build with request-rendered routes', () => {
    let config;
    let output;
    let router;
    let server;

    before(async () => {
        process.env.LOOM_CHANGES_SECRET_CMS = CHANGE_SECRET;

        const projectDir = await tempDir();

        config = await resolveFixture(projectDir);
        output = path.join(projectDir, '.vercel/output');
        await build(config);
        router = await createOutputRouter(output);
        server = await serve(config, { port: 0 });
    });

    after(async () => {
        delete process.env.LOOM_CHANGES_SECRET_CMS;
        await server?.stop();
    });

    it('answers every request as loom serve does', async () => {
        for (const request of requests) {
            const { path: requestPath, ...init } = request;
            const expected = await fetch(
                `http://localhost:${server.port}${requestPath}`,
                init
            );
            const actual = await router(
                new Request(`https://site.test${requestPath}`, init)
            );
            const label = describeRequest(request);

            // Only the handler sets caching headers in `loom serve`.
            if (expected.headers.has('cache-control')) {
                assert.equal(
                    actual.headers.get('cache-control'),
                    expected.headers.get('cache-control'),
                    label
                );
                assert.equal(
                    actual.headers.get('vercel-cache-tag'),
                    expected.headers.get('cache-tag'),
                    label
                );
                assert.equal(actual.headers.get('cache-tag'), null, label);
            }

            assert.deepEqual(
                await summarize(actual),
                await summarize(expected),
                label
            );
        }
    });

    it('seeds each enumerated reactive route with its build-time render', async () => {
        const { routes } = JSON.parse(
            await readFile(
                path.join(config.outDir, 'server/manifest.json'),
                'utf8'
            )
        );
        const reactive = Object.entries(routes)
            .filter(([, { mode }]) => mode === 'reactive')
            .map(([route]) => route);

        assert.ok(reactive.includes('/docs/a'));

        for (const route of reactive) {
            const base = path.join(output, `functions${route}`);
            const expected = await fetch(
                `http://localhost:${server.port}${route}`
            );
            const prerenderConfig = JSON.parse(
                await readFile(`${base}.prerender-config.json`, 'utf8')
            );
            const fallback = await readFile(
                `${base}.prerender-fallback.html`,
                'utf8'
            );

            assert.equal(
                path.resolve(
                    path.dirname(base),
                    await readlink(`${base}.func`)
                ),
                path.join(output, 'functions/_loom.func'),
                route
            );
            assert.equal(prerenderConfig.expiration, false, route);
            assert.equal(
                prerenderConfig.fallback,
                `${path.basename(route)}.prerender-fallback.html`,
                route
            );
            assert.ok(prerenderConfig.bypassToken.length >= 32, route);
            assert.deepEqual(
                prerenderConfig.initialHeaders,
                {
                    'content-type': expected.headers.get('content-type'),
                    'loom-version': expected.headers.get('loom-version'),
                    'vercel-cache-tag': expected.headers.get('cache-tag')
                },
                route
            );
            assert.deepEqual(
                await summarize(
                    new Response(fallback, {
                        headers: {
                            'content-type':
                                prerenderConfig.initialHeaders['content-type']
                        }
                    })
                ),
                await summarize(expected),
                route
            );
        }
    });

    it('leaves paths only a pattern covers to the function', async () => {
        assert.equal(
            await exists(path.join(output, 'functions/docs/new.func')),
            false
        );
        assert.equal(
            await exists(
                path.join(output, 'functions/docs/new.prerender-config.json')
            ),
            false
        );
    });

    it('gives each path the source its mode calls for', async () => {
        const bodyOf = async (pathname) =>
            (await router(new Request(`https://site.test${pathname}`))).text();
        const shell = await readFile(
            path.join(output, 'static/shell.html'),
            'utf8'
        );

        assert.equal(await bodyOf('/docs/editor'), shell);
        assert.equal(await bodyOf('/editor'), shell);
        assert.equal(await bodyOf('/unknown'), shell);
        assert.match(await bodyOf('/docs/new'), /topic new/);
        assert.match(await bodyOf('/locale?tab=billing'), /locale: none/);
    });

    it('caches content-hashed files forever and no others', async () => {
        const files = await readdir(path.join(output, 'static'), {
            recursive: true
        });
        const cached = [];

        for (const file of files.filter((name) => path.extname(name))) {
            const response = await router(
                new Request(`https://site.test/${file}`)
            );

            response.headers.get('cache-control') ===
                'public, max-age=31536000, immutable' && cached.push(file);
        }

        assert.ok(cached.length > 0);
        assert.ok(cached.every((file) => /-[A-Z0-9]{8}\.\w+$/.test(file)));
        assert.ok(!cached.includes('index.html'));
    });

    it('publishes no server output or prerender bundle', async () => {
        assert.ok(!(await exists(path.join(output, 'static/server'))));
        assert.ok(
            !(await exists(path.join(output, 'static/static/js/prerender.js')))
        );
        assert.ok(await exists(path.join(output, 'static/static/js/spa.js')));
    });

    it("keeps the bundler and Vercel's SDK out of the build's handler", async () => {
        const handler = await readFile(
            path.join(config.outDir, 'server/handler.js'),
            'utf8'
        );
        const wrapper = await readFile(
            path.join(output, 'functions/_loom.func/index.mjs'),
            'utf8'
        );
        // A name only the SDK defines; the wrapper proves the check works.
        const sdkMarker = 'dangerouslyDeleteBySrcImage';

        assert.ok(wrapper.includes(sdkMarker));
        assert.ok(!handler.includes(sdkMarker));
        assert.ok(!/@vercel\/functions|esbuild/.test(handler));
        // The adapter came with the config, so its own code is in there.
        assert.ok(handler.includes('.vercel/output'));
    });

    it('replaces an earlier output and keeps the rest of .vercel', async () => {
        const projectDir = await tempDir();
        const link = path.join(projectDir, '.vercel/project.json');
        const stale = path.join(projectDir, '.vercel/output/static/stale.js');

        await mkdir(path.dirname(stale), { recursive: true });
        await writeFile(link, '{"projectId":"p"}');
        await writeFile(stale, '');
        await build(await resolveFixture(projectDir));

        assert.equal(await readFile(link, 'utf8'), '{"projectId":"p"}');
        assert.ok(!(await exists(stale)));
        assert.ok(
            await exists(
                path.join(projectDir, '.vercel/output/static/index.html')
            )
        );
    });
});

describe('builds without request-rendered routes', () => {
    it('deploys a static app as files only', async () => {
        const projectDir = await tempDir();

        await build(
            await resolveFixture(projectDir, {
                prerender: undefined,
                render: {}
            })
        );

        const output = path.join(projectDir, '.vercel/output');
        const { routes, version } = JSON.parse(
            await readFile(path.join(output, 'config.json'), 'utf8')
        );

        assert.equal(version, 3);
        assert.ok(!(await exists(path.join(output, 'functions'))));
        assert.deepEqual(routes.at(-1), { dest: '/index.html', src: '^/.*$' });
    });

    it('rejects a stitch mode Vercel does not process', async () => {
        await assert.rejects(
            build(
                await resolveFixture(await tempDir(), {
                    render: { stitch: 'ssi' }
                })
            ),
            /adapter "vercel".*"ssi".*"client"/s
        );
    });
});
