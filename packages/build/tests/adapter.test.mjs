// Host adapters against the built `dist/` entry: when an adapter runs, what
// it receives, and how a build it can't serve fails.
import { describe, it } from 'node:test';

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import {
    access,
    mkdir,
    mkdtemp,
    readFile,
    rm,
    writeFile
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const { build, dev, loadConfig, prerender, resolveConfig, serve } =
    await import('../dist/index.mjs');

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtureOf = (name) => path.join(here, 'fixtures', name);
const binPath = path.join(here, '../bin/loom.mjs');
const run = promisify(execFile);
const tempDir = () => mkdtemp(path.join(tmpdir(), 'loom-adapter-'));
const exists = (filePath) =>
    access(filePath).then(
        () => true,
        () => false
    );

// An adapter that records every context it is given.
const recorder = (overrides = {}) => {
    const contexts = [];

    return {
        adapter: {
            adapt: async (context) => {
                contexts.push(context);
            },
            name: 'recorder',
            stitch: ['client'],
            ...overrides
        },
        contexts
    };
};

const resolveApp = async (name, overrides, mode = 'production', outDir) => {
    const root = fixtureOf(name);
    const { config, file } = await loadConfig(root);
    const base = typeof config === 'function' ? await config({ mode }) : config;

    return resolveConfig(
        { ...base, ...overrides },
        {
            configFile: file,
            cwd: root,
            mode,
            outDir: outDir ?? (await tempDir())
        }
    );
};

describe('when an adapter runs', () => {
    it('runs once against the final output of a build that rebuilt for islands', async () => {
        const seen = [];
        const { adapter, contexts } = recorder();
        const config = await resolveApp('islands-app', {
            adapter: {
                ...adapter,
                adapt: async (context) => {
                    await adapter.adapt(context);
                    seen.push(
                        await readFile(
                            path.join(context.outDir, 'server/manifest.json'),
                            'utf8'
                        )
                    );
                }
            }
        });

        await build(config);

        assert.equal(contexts.length, 1);
        assert.deepEqual(contexts[0].manifest, JSON.parse(seen[0]));
        assert.equal(
            seen[0],
            await readFile(
                path.join(config.outDir, 'server/manifest.json'),
                'utf8'
            )
        );

        for (const { path: file } of contexts[0].files) {
            assert.ok(await exists(path.join(config.outDir, file)), file);
        }
    });

    it('runs without a manifest or handler for an app without prerender', async () => {
        const { adapter, contexts } = recorder();

        await build(await resolveApp('app', { adapter, prerender: undefined }));

        assert.equal(contexts.length, 1);
        assert.equal(contexts[0].manifest, undefined);
        assert.equal(contexts[0].handlerFile, undefined);
        assert.equal(contexts[0].fallbackShell, 'index.html');
    });

    it('never runs in development builds, dev or serve', async () => {
        const { adapter, contexts } = recorder();
        const development = await resolveApp('app', { adapter }, 'development');

        await build(development);

        const devServer = await dev({
            ...development,
            server: { port: 0 }
        });

        await devServer.stop();

        const production = await resolveApp('app', { adapter });

        await build({ ...production, adapter: undefined });

        const server = await serve(production, { port: 0 });

        await server.stop();
        await prerender(production);
        assert.equal(contexts.length, 0);
    });

    it('runs in the build and prerender commands, and fails them by name', async () => {
        const outDir = await tempDir();
        const log = path.join(await tempDir(), 'log');
        const loom = (command, env = {}) =>
            run(
                process.execPath,
                [
                    binPath,
                    command,
                    '--config',
                    'adapter.config.ts',
                    '--outDir',
                    outDir
                ],
                {
                    cwd: fixtureOf('app'),
                    env: {
                        ...process.env,
                        LOOM_TEST_ADAPTER_LOG: log,
                        NODE_ENV: '',
                        ...env
                    }
                }
            );

        await loom('build');
        assert.equal(await readFile(log, 'utf8'), 'shell.html\n');

        await loom('prerender');
        assert.equal(await readFile(log, 'utf8'), 'shell.html\nshell.html\n');

        await assert.rejects(
            loom('prerender', { LOOM_TEST_ADAPTER_THROW: '1' }),
            ({ code, stderr }) =>
                code !== 0 && /adapter "logger".*disk full/s.test(stderr)
        );
    });
});

describe('what an adapter receives', () => {
    it('lists only public files, and the handler separately', async () => {
        const { adapter, contexts } = recorder();
        const config = await resolveApp('render-app', { adapter });

        await build(config);

        const [{ fallbackShell, files, handlerFile, outDir, root }] = contexts;
        const names = files.map(({ path: file }) => file);

        assert.equal(outDir, config.outDir);
        assert.equal(root, config.root);
        assert.equal(fallbackShell, 'shell.html');
        assert.equal(handlerFile, path.join(outDir, 'server/handler.js'));
        assert.ok(names.includes('index.html'));
        assert.ok(names.includes('static/js/spa.js'));
        assert.ok(await exists(path.join(outDir, 'static/js/prerender.js')));
        assert.deepEqual(
            names.filter((name) =>
                /^server\/|^static\/js\/prerender\./.test(name)
            ),
            []
        );
    });

    it('marks files with a content hash immutable, never copied ones', async () => {
        const assets = await tempDir();

        // Eight capitals after a dash read like a content hash.
        await mkdir(path.join(assets, 'img'));
        await writeFile(path.join(assets, 'img/HERO-PORTRAIT.png'), 'x');

        const { adapter, contexts } = recorder();

        await build(
            await resolveApp('render-app', {
                adapter,
                copy: [{ from: path.join(assets, '**/*'), to: './copied' }],
                publicDir: assets
            })
        );

        const immutable = (file) =>
            contexts[0].files.find(({ path: name }) => name === file)
                ?.immutable;

        assert.equal(immutable('static/img/HERO-PORTRAIT.png'), false);
        assert.equal(immutable('copied/img/HERO-PORTRAIT.png'), false);
        assert.equal(immutable('index.html'), false);
        assert.equal(immutable('static/js/spa.js'), false);

        const chunks = contexts[0].files.filter(({ path: name }) =>
            /^chunk-[A-Z0-9]{8}\.js$/.test(name)
        );

        assert.ok(chunks.length > 0);
        assert.ok(chunks.every((chunk) => chunk.immutable));
    });

    it('bundles a module for Node, dependencies included', async () => {
        const dir = await tempDir();
        const outFile = path.join(dir, 'out/index.mjs');

        await writeFile(
            path.join(dir, 'dep.cjs'),
            `
            const { sep } = require('node:path');
            exports.sep = sep;
        `
        );

        const { adapter } = recorder({
            adapt: ({ bundle }) =>
                bundle({
                    contents: `import { sep } from './dep.cjs'; export default sep;`,
                    outFile,
                    resolveDir: dir
                })
        });

        await build(await resolveApp('app', { adapter, prerender: undefined }));
        await rm(path.join(dir, 'dep.cjs'));

        assert.equal(
            (await import(pathToFileURL(outFile).href)).default,
            path.sep
        );
    });
});

describe('a build an adapter rejects', () => {
    it('fails an unsupported stitch mode before touching outDir', async () => {
        const { adapter, contexts } = recorder();
        const config = await resolveApp('render-app', {
            adapter,
            render: { stitch: 'esi' }
        });
        const marker = path.join(config.outDir, 'marker');

        await writeFile(marker, '');
        await assert.rejects(
            build(config),
            /adapter "recorder".*"esi".*"client"/s
        );
        assert.ok(await exists(marker));
        assert.equal(contexts.length, 0);
    });

    it('fails a config whose adapter was passed uncalled', async () => {
        await assert.rejects(
            resolveApp('app', { adapter: () => ({}) }),
            /`adapter`.*call it/
        );
    });
});
