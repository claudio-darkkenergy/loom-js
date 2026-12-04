// `@loom-js/build` against the built `dist/` entry, driving the fixture app
// under `tests/fixtures/app` end to end: config loading, mode resolution,
// shell resolution, a production build with the prerender phase, a re-run,
// a development build, the dev server's prerender runs, the escape hatch,
// and the CLI. Run via `pnpm test-ci`.
import { after, before, describe, it } from 'node:test';

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import {
    access,
    mkdtemp,
    readdir,
    readFile,
    rm,
    writeFile
} from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const {
    build,
    componentBindingsOf,
    createBuildOptions,
    dev,
    injectActivityLabels,
    loadConfig,
    outputClosure,
    prerender,
    resolveConfig,
    resolveMode,
    shellRouteOf
} = await import('../dist/index.mjs');

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtureRoot = path.join(here, 'fixtures/app');
const fakeDevtools = path.join(here, 'fixtures/fake-devtools/index.mjs');
const binPath = path.join(here, '../bin/loom.mjs');
const run = promisify(execFile);

const exists = (filePath) =>
    access(filePath).then(
        () => true,
        () => false
    );
const read = (outDir, file) => readFile(path.join(outDir, file), 'utf8');
const tempOutDir = () => mkdtemp(path.join(tmpdir(), 'loom-build-'));

const resolveFixture = async (mode, outDir) => {
    const { config, file } = await loadConfig(fixtureRoot);

    return resolveConfig(config, {
        configFile: file,
        cwd: fixtureRoot,
        mode,
        outDir
    });
};

const freePort = () =>
    new Promise((resolve, reject) => {
        const server = createServer();

        server.on('error', reject);
        server.listen(0, () => {
            const { port } = server.address();

            server.close(() => resolve(port));
        });
    });

// Polls until `check` returns a truthy value; dev runs finish off-thread.
const waitFor = async (check, label, timeout = 30_000) => {
    const deadline = Date.now() + timeout;

    while (Date.now() < deadline) {
        const result = await check();

        if (result) {
            return result;
        }

        await new Promise((resolve) => setTimeout(resolve, 100));
    }

    throw new Error(`timed out waiting for ${label}`);
};

const startDev = async (options) => {
    const outDir = await tempOutDir();
    const resolved = await resolveFixture('development', outDir);
    const port = await freePort();
    const server = await dev(
        { ...resolved, server: { ...resolved.server, port } },
        options
    );
    const fetchText = async (pathname) => {
        const response = await fetch(`http://localhost:${port}${pathname}`);

        return response.text();
    };

    return { ...server, fetchText, outDir };
};

describe('config loading', () => {
    it('loads a TypeScript config with a bundled relative import', async () => {
        const { config, file } = await loadConfig(fixtureRoot);

        assert.equal(file, path.join(fixtureRoot, 'loom.config.ts'));
        assert.equal(typeof config, 'function');

        const resolved = await resolveConfig(config, {
            cwd: fixtureRoot,
            mode: 'production'
        });

        assert.equal(resolved.root, fixtureRoot);
        assert.equal(resolved.outDir, path.join(fixtureRoot, 'build'));
        assert.deepEqual(resolved.routes, ['/', '/docs']);
        assert.deepEqual(resolved.define, {
            __FIXTURE_NAME__: 'fixture (production)'
        });
        assert.equal(resolved.server.port, 1999);
        assert.equal(typeof resolved.prerender.routes, 'function');
        assert.equal(resolved.prerender.preloadFonts, true);
    });

    it('hands the function form its mode', async () => {
        const resolved = await resolveFixture('development');

        assert.equal(resolved.define.__FIXTURE_NAME__, 'fixture (development)');
    });

    it('fails without a config file', async () => {
        await assert.rejects(loadConfig(tmpdir()), /no loom\.config\.ts found/);
    });
});

describe('mode resolution', () => {
    it('is production unless asked otherwise', () => {
        assert.equal(resolveMode(undefined, {}), 'production');
        assert.equal(
            resolveMode(undefined, { NODE_ENV: 'development' }),
            'development'
        );
        assert.equal(
            resolveMode('production', { NODE_ENV: 'development' }),
            'production'
        );
        assert.equal(resolveMode('development', {}), 'development');
        assert.throws(() => resolveMode('staging', {}), /unknown mode/);
    });
});

describe('shell resolution', () => {
    it('picks the longest configured route prefix', () => {
        const routes = ['/', '/docs', '/docs/api'];

        assert.equal(shellRouteOf('/', routes), '/');
        assert.equal(shellRouteOf('/docs', routes), '/docs');
        assert.equal(shellRouteOf('/docs/alpha', routes), '/docs');
        assert.equal(shellRouteOf('/docs/api/activity', routes), '/docs/api');
        assert.equal(shellRouteOf('/blog/post', routes), '/');
        assert.equal(shellRouteOf('/docsy', routes), '/');
        assert.throws(
            () => shellRouteOf('/x', ['/docs']),
            /no configured route/
        );
    });
});

describe('build options', () => {
    it('applies the esbuild escape hatch last', async () => {
        const resolved = await resolveFixture('production');
        const options = createBuildOptions({
            ...resolved,
            esbuild: (base) => ({ ...base, keepNames: false })
        });

        assert.equal(options.keepNames, false);
        assert.equal(options.minify, true);
        assert.equal(options.define.__DEV__, 'false');
        assert.equal(options.define.__FIXTURE_NAME__, '"fixture (production)"');
        assert.ok('static/js/spa' in options.entryPoints);
        assert.ok('static/styles/base' in options.entryPoints);
        assert.ok('static/js/prerender' in options.entryPoints);
    });
});

describe('production build', () => {
    it('bundles, emits shells, copies assets and prerenders', async () => {
        const outDir = await tempOutDir();
        const resolved = await resolveFixture('production', outDir);

        await build(resolved);

        for (const file of [
            'static/js/spa.js',
            'static/styles/base.css',
            'static/robots.txt',
            'shell.html',
            'index.html',
            'docs/index.html',
            'docs/alpha/index.html',
            'docs/beta/index.html',
            'artifacts.txt'
        ]) {
            assert.ok(await exists(path.join(outDir, file)), `${file} exists`);
        }

        const shell = await read(outDir, 'shell.html');
        const home = await read(outDir, 'index.html');
        const docsShell = await read(outDir, 'docs/index.html');
        const alpha = await read(outDir, 'docs/alpha/index.html');

        // Pristine shells keep empty slots; rendered routes fill them.
        assert.match(shell, /<div id="loom-app" style="height: 100%"><\/div>/);
        assert.match(
            shell,
            /<script id="loom-state" type="application\/json"><\/script>/
        );
        assert.match(
            docsShell,
            /<div id="loom-app" style="height: 100%"><\/div>/
        );
        assert.match(home, /<h1>\/<\/h1>/);
        assert.match(home, /hello from loom/);
        assert.match(home, /"fixture:greeting"/);
        assert.match(alpha, /<h1>\/docs\/alpha<\/h1>/);

        // Route meta: alpha sets both fields, beta keeps the shell's head.
        const beta = await read(outDir, 'docs/beta/index.html');

        assert.match(alpha, /<title>Alpha &quot;one&quot; \| Fixture<\/title>/);
        assert.match(
            alpha,
            /<meta content="Alpha &quot;one&quot; \| Fixture" property="og:title" \/>/
        );
        assert.match(
            alpha,
            /<meta content="About &lt;alpha&gt; &amp; its \$&amp; kin" name="description" \/>/
        );
        assert.match(
            alpha,
            /<meta content="About &lt;alpha&gt; &amp; its \$&amp; kin" property='og:description' \/>/
        );
        assert.match(beta, /<title>Docs \| Fixture<\/title>/);
        assert.match(beta, /content="Fixture" property="og:title"/);
        assert.doesNotMatch(beta, /name="description"/);

        // Template layering: title per scope, head markup, body class.
        assert.match(shell, /<title>Fixture<\/title>/);
        assert.match(docsShell, /<title>Docs \| Fixture<\/title>/);
        assert.match(shell, /dns-prefetch/);
        assert.match(shell, /<body class="theme-fixture">/);

        // Shells reference the client, never the prerender bundle.
        assert.match(shell, /src="\/static\/js\/spa\.js"/);
        assert.match(shell, /href="\/static\/styles\/base\.css"/);
        assert.doesNotMatch(shell, /prerender/);
        assert.match(shell, /window\.__ROUTE_ASSETS__/);

        const spa = await read(outDir, 'static/js/spa.js');

        assert.match(spa, /fixture \(production\)/);
        assert.ok(!(await exists(path.join(outDir, 'static/js/spa.js.map'))));

        // Artifacts run after the routes, told the mode.
        assert.match(
            await read(outDir, 'artifacts.txt'),
            /^production stamp one/
        );

        // All static: the manifest is written, no server handler is.
        const manifest = JSON.parse(await read(outDir, 'server/manifest.json'));

        assert.deepEqual(
            Object.values(manifest.routes).map(({ mode, source }) => [
                mode,
                source
            ]),
            [
                ['static', 'auto'],
                ['static', 'auto'],
                ['static', 'auto']
            ]
        );
        assert.ok(!(await exists(path.join(outDir, 'server/handler.js'))));

        // Re-running the phase alone reproduces the same output.
        await rm(path.join(outDir, 'artifacts.txt'));
        await prerender(resolved);

        assert.equal(await read(outDir, 'index.html'), home);
        assert.equal(await read(outDir, 'docs/alpha/index.html'), alpha);
        assert.equal(await read(outDir, 'shell.html'), shell);
        assert.ok(await exists(path.join(outDir, 'artifacts.txt')));
    });
});

describe('development build', () => {
    it('keeps sourcemaps and dev defines, runs artifacts, renders no route', async () => {
        const outDir = await tempOutDir();
        const resolved = await resolveFixture('development', outDir);

        await build(resolved);

        const home = await read(outDir, 'index.html');
        const spa = await read(outDir, 'static/js/spa.js');

        assert.match(home, /<div id="loom-app" style="height: 100%"><\/div>/);
        assert.match(spa, /fixture \(development\)/);
        assert.ok(await exists(path.join(outDir, 'static/js/spa.js.map')));
        assert.equal(
            await read(outDir, 'artifacts.txt'),
            'development stamp one (run 1)'
        );
        assert.ok(!(await exists(path.join(outDir, 'shell.html'))));
        assert.ok(!(await exists(path.join(outDir, 'docs/alpha'))));
    });
});

describe('lazy chunk delivery', () => {
    // `Widget` is imported lazily by the app; `Panel` by the `/docs` route
    // page. Each applies a class from a CSS module nothing else imports.
    const lazyChunks = [
        { className: 'widget', name: 'Widget' },
        { className: 'panel', name: 'Panel' }
    ];

    const findOutput = async (outDir, pattern) =>
        (await readdir(outDir)).find((file) => pattern.test(file));

    const readShells = async (outDir) => {
        const files = (await readdir(outDir, { recursive: true })).filter(
            (file) => file.endsWith('.html')
        );

        return Promise.all(
            files.map(async (file) => ({
                file,
                html: await read(outDir, file)
            }))
        );
    };

    for (const mode of ['development', 'production']) {
        it(`ships lazy CSS in the entry stylesheet and never tags lazy chunks (${mode})`, async () => {
            const outDir = await tempOutDir();

            await build(await resolveFixture(mode, outDir));

            const entryCss = await read(outDir, 'static/js/spa.css');
            const shells = await readShells(outDir);

            assert.ok(shells.length >= 2, 'shells were emitted');

            for (const { className, name } of lazyChunks) {
                const chunk = await findOutput(
                    outDir,
                    new RegExp(`^${name}-\\w+\\.js$`)
                );

                assert.ok(chunk, `${name} chunk exists`);

                // The class the lazy JS applies is a selector in the
                // stylesheet every shell links, whatever minification did.
                const source = await read(outDir, chunk);
                const appliedClass = source.match(
                    new RegExp(`${className}:\\s*"([^"]+)"`)
                )?.[1];

                assert.ok(appliedClass, `${name} applies a CSS-module class`);
                assert.match(
                    entryCss,
                    new RegExp(`\\.${appliedClass}\\s*\\{`),
                    `${name}'s rules are in the entry stylesheet`
                );

                for (const { file, html } of shells) {
                    assert.match(html, /href="\/static\/js\/spa\.css"/);
                    assert.doesNotMatch(
                        html,
                        new RegExp(`/${name}-\\w+\\.(js|css)`),
                        `${file} never references ${name}'s chunk or stylesheet`
                    );

                    const manifest = JSON.parse(
                        html.match(
                            /window\.__ROUTE_ASSETS__ = (.*?)<\/script>/
                        )?.[1] ?? '{}'
                    );

                    assert.ok(
                        !Object.values(manifest)
                            .flat()
                            .some((asset) => asset.includes(`/${name}-`)),
                        `${file}'s manifest never lists ${name}'s stylesheet`
                    );
                }
            }
        });
    }
});

describe('dev server', () => {
    const stampFile = path.join(fixtureRoot, 'src/stamp.ts');
    let server;
    let stampSource;

    before(async () => {
        stampSource = await readFile(stampFile, 'utf8');
        server = await startDev();
    });

    after(async () => {
        await server.stop();
        await writeFile(stampFile, stampSource);
    });

    it('serves the artifacts and regenerates them after a rebuild', async () => {
        await waitFor(
            async () =>
                (await server.fetchText('/artifacts.txt')) ===
                'development stamp one (run 1)',
            'the first run'
        );

        // Routes are never rendered without `prerender: true`.
        assert.ok(!(await exists(path.join(server.outDir, 'shell.html'))));
        assert.match(
            await server.fetchText('/docs/alpha'),
            /<div id="loom-app" style="height: 100%"><\/div>/
        );

        await writeFile(
            stampFile,
            stampSource.replace("'stamp one'", "'stamp two'")
        );

        // `run 1` again: the shared chunk's module state is fresh per run.
        await waitFor(
            async () =>
                (await server.fetchText('/artifacts.txt')) ===
                'development stamp two (run 1)',
            'the rebuilt run'
        );
    });

    it('keeps the counter in a chunk both entries share', async () => {
        const chunks = (await readdir(server.outDir)).filter((file) =>
            file.endsWith('.js')
        );
        const prerenderJs = await read(server.outDir, 'static/js/prerender.js');
        const sources = await Promise.all(
            chunks.map((file) => read(server.outDir, file))
        );

        assert.doesNotMatch(prerenderJs, /(var|let) count = 0/);
        assert.ok(sources.some((source) => /(var|let) count = 0/.test(source)));
    });

    it('warns on a failing hook and keeps serving', async (context) => {
        const warn = context.mock.method(console, 'warn', () => {});

        process.env.LOOM_FIXTURE_ARTIFACTS_THROW = '1';

        try {
            server.refresh();
            await waitFor(
                () =>
                    warn.mock.calls.some(({ arguments: [message] }) =>
                        /^\[loom dev\] artifacts failed: fixture artifacts failure/.test(
                            message
                        )
                    ),
                'the warning'
            );
        } finally {
            delete process.env.LOOM_FIXTURE_ARTIFACTS_THROW;
        }

        assert.match(await server.fetchText('/'), /id="loom-app"/);
        assert.match(
            await server.fetchText('/artifacts.txt'),
            /^development stamp two/
        );
    });
});

describe('dev server with prerender', () => {
    let server;

    before(async () => {
        server = await startDev({ prerender: true });
    });

    after(() => server.stop());

    it('serves rendered routes and the pristine shell for unknown paths', async () => {
        const alpha = await waitFor(async () => {
            const html = await server.fetchText('/docs/alpha');

            return html.includes('<h1>/docs/alpha</h1>') && html;
        }, 'the rendered route');

        assert.match(alpha, /"fixture:greeting"/);
        assert.match(alpha, /src="\/static\/js\/spa\.js"/);

        const unknown = await server.fetchText('/nowhere');

        assert.match(
            unknown,
            /<div id="loom-app" style="height: 100%"><\/div>/
        );
        assert.match(
            unknown,
            /<script id="loom-state" type="application\/json"><\/script>/
        );
    });
});

describe('cli', () => {
    it('builds from the config in cwd with --outDir', async () => {
        const outDir = await tempOutDir();
        const { stdout } = await run(
            process.execPath,
            [binPath, 'build', '--outDir', outDir],
            {
                cwd: fixtureRoot
            }
        );

        assert.match(stdout, /prerender complete: 3 route\(s\)/);
        assert.ok((await readdir(outDir)).includes('shell.html'));
    });

    it('rejects --prerender outside dev', async () => {
        await assert.rejects(
            run(process.execPath, [binPath, 'build', '--prerender'], {
                cwd: fixtureRoot
            }),
            /--prerender only applies to `loom dev`/
        );
    });

    it('rejects an unknown command', async () => {
        await assert.rejects(
            run(process.execPath, [binPath, 'bogus'], { cwd: fixtureRoot }),
            /unknown command "bogus"/
        );
    });
});

describe('devtools', () => {
    // Resolves `@loom-js/devtools` to the stand-in, as an installed package.
    const withFakeDevtools = (resolved) => ({
        ...resolved,
        esbuild: (options) => ({
            ...options,
            alias: { '@loom-js/devtools': fakeDevtools }
        })
    });
    // Every emitted script — shared chunks land at the out-dir root.
    const builtJs = async (outDir) => {
        const files = await readdir(outDir, { recursive: true });

        return Promise.all(
            files
                .filter((file) => file.endsWith('.js'))
                .map(async (file) => ({
                    file: path.basename(file),
                    source: await read(outDir, file)
                }))
        );
    };
    const anyJsMatches = async (outDir, pattern) =>
        (await builtJs(outDir)).some(({ source }) => pattern.test(source));
    // What the browser can load: every entry but the prerender bundle, and
    // the static and dynamic imports they reach.
    const clientJs = async (outDir) => {
        const entries = (await readdir(path.join(outDir, 'static/js')))
            .filter((file) => file.endsWith('.js') && file !== 'prerender.js')
            .map((file) => path.join(outDir, 'static/js', file));
        const seen = new Map();

        for (let file = entries.pop(); file; file = entries.pop()) {
            if (seen.has(file)) {
                continue;
            }

            const source = await readFile(file, 'utf8');

            seen.set(file, source);

            for (const [, specifier] of source.matchAll(
                /(?:from|import)\s*\(?\s*["'](\.[^"']+\.js)["']/g
            )) {
                entries.push(path.resolve(path.dirname(file), specifier));
            }
        }

        return Array.from(seen, ([file, source]) => ({
            file: path.relative(outDir, file),
            source
        }));
    };
    const clientMatches = async (outDir, pattern) =>
        (await clientJs(outDir)).some(({ source }) => pattern.test(source));
    const SOURCE_KEY = /"src\/[^"]+#\w+"/;

    it('finds top-level component bindings only', () => {
        const source = [
            'export const Card = component<CardProps>((html) => html``);',
            'const TocList: Component<TocListProps> = component<TocListProps>(',
            "export const PinkButton = defineElement('pink-button', fn);",
            'let Plain = component(fn, { name: "Explicit" });',
            'function wrap() {',
            '    const Nested = component(fn);',
            '}',
            'const notAComponent = componentize(fn);',
            'const Aliased = c(fn);'
        ].join('\n');

        assert.deepEqual(componentBindingsOf(source), [
            'Card',
            'TocList',
            'PinkButton',
            'Plain'
        ]);
    });

    it('labels activities bound at any depth, own() included', () => {
        const source = [
            'export const count = activity(0);',
            'const greeting: Activity<Greeting> = activity<Greeting>(',
            '    undefined',
            ');',
            'const Card = component((html, { own }) => {',
            '    const open = own(() => activity(false));',
            '    let draft = props.own( () => activity("") );',
            '    effect(activity(1));',
            '    const notOne = activityLike(0);',
            '    return html``;',
            '});'
        ].join('\n');
        const labeled = injectActivityLabels(source);

        assert.match(
            labeled,
            /export const count = __loomLabelActivity\("count", activity\)\(0\);/
        );
        assert.match(
            labeled,
            /= __loomLabelActivity\("greeting", activity\)<Greeting>\(/
        );
        assert.match(
            labeled,
            /const open = own\(\(\) => __loomLabelActivity\("open", activity\)\(false\)\);/
        );
        assert.match(
            labeled,
            /props\.own\( \(\) => __loomLabelActivity\("draft", activity\)\(""\) \)/
        );
        assert.match(labeled, /effect\(activity\(1\)\);/);
        assert.match(labeled, /activityLike\(0\)/);
        assert.match(
            labeled,
            /import \{ nameActivity as __loomNameActivity \}/
        );
        assert.equal(injectActivityLabels('const x = 1;'), undefined);
    });

    it('rejects an unknown setting', async () => {
        await assert.rejects(
            resolveConfig(
                { devtools: 'always', entry: './x.ts' },
                {
                    mode: 'production'
                }
            ),
            /unknown devtools setting "always"/
        );
    });

    it('defaults to names and a loader in development', async () => {
        const outDir = await tempOutDir();
        const resolved = withFakeDevtools(
            await resolveFixture('development', outDir)
        );

        assert.equal(resolved.devtools, 'dev');
        await build(resolved);

        assert.ok(
            await clientMatches(outDir, /\(App, "App"\)/),
            'names injected'
        );
        assert.ok(
            await clientMatches(outDir, /"greeting"/),
            'activity labels injected'
        );
        assert.ok(
            !(await clientMatches(outDir, SOURCE_KEY)),
            'no source keys in client output'
        );
        assert.ok(
            await anyJsMatches(outDir, /FAKE_DEVTOOLS_MARKER/),
            'loader registered'
        );
    });

    it('annotates nothing in development when the package is missing', async () => {
        const outDir = await tempOutDir();
        const resolved = await resolveFixture('development', outDir);

        await build(resolved);

        assert.ok(
            !(await anyJsMatches(outDir, /\(App, "App"\)/)),
            'no names injected'
        );
        assert.ok(
            !(await anyJsMatches(outDir, /loom-devtools:register/)),
            'no loader registered'
        );
    });

    it('annotates only the prerender bundle in a default production build', async () => {
        const outDir = await tempOutDir();

        await build(
            withFakeDevtools(await resolveFixture('production', outDir))
        );

        const built = await builtJs(outDir);
        const client = await clientJs(outDir);
        const prerender = (
            await Promise.all(
                (await outputClosure(outDir, 'static/js/prerender.js')).map(
                    (file) => read(outDir, file)
                )
            )
        ).join('\n');

        for (const { file, source } of built) {
            assert.doesNotMatch(source, /FAKE_DEVTOOLS_MARKER/, file);
            assert.doesNotMatch(source, /"greeting"/, file);
        }

        assert.ok(client.some(({ file }) => file === 'static/js/spa.js'));

        for (const { file, source } of client) {
            assert.doesNotMatch(source, /"App"\)/, file);
            assert.doesNotMatch(source, SOURCE_KEY, file);
        }

        assert.match(prerender, /"App"\)/);
        assert.ok(prerender.includes('"src/app.ts#App"'));
    });

    it('registers a lazy loader in production with devtools: lazy', async () => {
        const outDir = await tempOutDir();
        const resolved = withFakeDevtools({
            ...(await resolveFixture('production', outDir)),
            devtools: 'lazy',
            devtoolsExplicit: true
        });

        await build(resolved);

        const outputs = await builtJs(outDir);
        const spa = outputs.find(({ file }) => file === 'spa.js');
        const devtoolsChunks = outputs.filter(({ source }) =>
            source.includes('FAKE_DEVTOOLS_MARKER')
        );
        const shell = await read(outDir, 'shell.html');

        assert.doesNotMatch(spa.source, /FAKE_DEVTOOLS_MARKER/);
        assert.equal(devtoolsChunks.length, 1, 'one lazy devtools chunk');
        assert.ok(
            !shell.includes(devtoolsChunks[0].file),
            'the shell never loads the devtools chunk'
        );
        assert.ok(await clientMatches(outDir, /"App"\)/), 'names injected');
        assert.ok(
            !(await clientMatches(outDir, SOURCE_KEY)),
            'no source keys in client output'
        );
    });

    it('registers the loader on an entry named without its extension', async () => {
        const outDir = await tempOutDir();

        await build(
            withFakeDevtools({
                ...(await resolveFixture('development', outDir)),
                entry: './src/bootstrap'
            })
        );

        assert.ok(await anyJsMatches(outDir, /FAKE_DEVTOOLS_MARKER/));
    });

    it('fails an explicit setting when the package is missing', async () => {
        const outDir = await tempOutDir();

        await assert.rejects(
            build({
                ...(await resolveFixture('production', outDir)),
                devtools: 'lazy',
                devtoolsExplicit: true
            }),
            /needs @loom-js\/devtools/
        );
    });

    it('annotates nothing with devtools: false', async () => {
        const outDir = await tempOutDir();

        await build(
            withFakeDevtools({
                ...(await resolveFixture('development', outDir)),
                devtools: false,
                devtoolsExplicit: true
            })
        );

        assert.ok(!(await anyJsMatches(outDir, /FAKE_DEVTOOLS_MARKER/)));
        assert.ok(!(await anyJsMatches(outDir, /"greeting"/)));
        assert.ok(!(await anyJsMatches(outDir, /\(App, "App"\)/)));
    });
});
