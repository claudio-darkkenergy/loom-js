// Islands on the build side: source keys, hydration-mode selection, the
// generated islands entry, island-route shells, trimmed state, document
// routes, and the report and manifest, against the built `dist/` entry and
// the `tests/fixtures/islands-app` fixture.
import { after, before, describe, it } from 'node:test';
import puppeteer from 'puppeteer';

import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const {
    build,
    exportedComponentsOf,
    injectComponentNames,
    loadConfig,
    outputClosure,
    pruneAppScripts,
    readIslandsFiles,
    resolveConfig,
    selectHydration,
    serve,
    toIslandShell,
    validateRenderOptions
} = await import('../dist/index.mjs');

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtureRoot = path.join(here, 'fixtures/islands-app');
const tempOutDir = () => mkdtemp(path.join(tmpdir(), 'loom-islands-'));
const read = (outDir, file) => readFile(path.join(outDir, file), 'utf8');

const resolveIslandsApp = async (outDir, overrides = {}) => {
    const { config, file } = await loadConfig(fixtureRoot);

    return resolveConfig(
        { ...config, ...overrides },
        { configFile: file, cwd: fixtureRoot, mode: 'production', outDir }
    );
};

const captureBuild = async (overrides = {}) => {
    const outDir = await tempOutDir();
    const report = [];
    const info = console.info;

    console.info = (line) => report.push(String(line));

    try {
        await build(await resolveIslandsApp(outDir, overrides));
    } finally {
        console.info = info;
    }

    return { outDir, report };
};

let built;
const builtIslandsApp = () => (built ??= captureBuild());

const stateOf = (html) =>
    JSON.parse(
        /<script id="loom-state" type="application\/json">(.*?)<\/script>/s.exec(
            html
        )[1]
    ).state;

describe('source keys', () => {
    it('covers every export shape and skips unexported bindings', () => {
        const source = [
            'export const Direct = component((html) => html``);',
            'export const Typed: Component<{}> = component((html) => html``);',
            'const Listed = component((html) => html``);',
            'const Renamed = defineElement("x-r", (html) => html``);',
            'const Hidden = component((html) => html``);',
            'export { Listed, Renamed as Element };'
        ].join('\n');

        assert.deepEqual(exportedComponentsOf(source), [
            ['Direct', 'Direct'],
            ['Typed', 'Typed'],
            ['Listed', 'Listed'],
            ['Renamed', 'Element']
        ]);

        const injected = injectComponentNames(source, 'src/ui.ts');

        assert.match(
            injected,
            /__loomSourceComponent\(Renamed, "src\/ui\.ts#Element"\)/
        );
        assert.doesNotMatch(injected, /__loomSourceComponent\(Hidden/);
        assert.match(injected, /__loomNameComponent\(Hidden, "Hidden"\)/);
    });
});

describe('hydration selection', () => {
    const auto = validateRenderOptions().hydrate;
    const islands = [{ id: 'SearchTrigger-0', resources: [], source: 's#S' }];

    it('hydrates as islands when the root is static', () => {
        assert.equal(
            selectHydration('/docs/a', { islands }, auto).mode,
            'islands'
        );
    });

    it('hydrates as the app when the root is interactive', () => {
        const selection = selectHydration(
            '/',
            {
                interactiveRoot: { component: 'App', signals: ['activity'] },
                islands: []
            },
            auto
        );

        assert.equal(selection.mode, 'app');
        assert.match(selection.reason, /App: activity/);
    });

    it('fails an explicit islands route whose root is interactive', () => {
        const hydrate = validateRenderOptions({
            hydrate: { routes: { '/': 'islands' } }
        }).hydrate;

        assert.throws(
            () =>
                selectHydration(
                    '/',
                    {
                        interactiveRoot: {
                            component: 'App',
                            signals: ['activity']
                        },
                        islands: []
                    },
                    hydrate
                ),
            /\/ .*App.*activity/
        );
    });

    it('honors a pinned app route and rejects an unknown mode', () => {
        const hydrate = validateRenderOptions({
            hydrate: { routes: { '/docs/*': 'app' } }
        }).hydrate;

        assert.equal(
            selectHydration('/docs/a', { islands }, hydrate).mode,
            'app'
        );
        assert.throws(
            () => validateRenderOptions({ hydrate: { mode: 'partial' } }),
            /render\.hydrate\.mode "partial"/
        );
    });

    it('writes an island shell without the app scripts', () => {
        const shell =
            '<head>\n    <link href="/a.css" rel="stylesheet" />\n    <script defer src="/static/js/spa.js" type="module"></script>\n</head>';

        assert.equal(
            toIslandShell(shell, true),
            '<head>\n    <link href="/a.css" rel="stylesheet" />\n    <script defer src="/static/js/islands.js" type="module"></script>\n</head>'
        );
        assert.equal(
            toIslandShell(shell, false),
            '<head>\n    <link href="/a.css" rel="stylesheet" />\n</head>'
        );
    });
});

describe('app boot files per route', () => {
    it("adds the route's page chunk to the app entry's closure", async () => {
        const outDir = await tempOutDir();
        const files = {
            'static/js/islands.js': 'import"../../chunk-core.js";',
            'static/js/spa.js':
                'import"../../chunk-core.js";const pages={"/":()=>import("../../pages-H1.js"),"/docs":()=>import("../../docs-H2.js")};',
            'chunk-core.js': 'export const core = 1;',
            'pages-H1.js': 'import"./chunk-home.js";export default 1;',
            'chunk-home.js': 'export const home = 1;',
            'docs-H2.js': 'export default 2;'
        };

        await mkdir(path.join(outDir, 'static/js'), { recursive: true });

        for (const [file, contents] of Object.entries(files)) {
            await writeFile(path.join(outDir, file), contents);
        }

        const islandsFiles = await readIslandsFiles(outDir);

        assert.deepEqual(islandsFiles.appRouteOf('/').sort(), [
            'chunk-core.js',
            'chunk-home.js',
            'pages-H1.js',
            'static/js/spa.js'
        ]);
        assert.deepEqual(islandsFiles.appRouteOf('/docs').sort(), [
            'chunk-core.js',
            'docs-H2.js',
            'static/js/spa.js'
        ]);
        assert.equal(islandsFiles.appRouteOf('/legal'), undefined);
        // An app shell keeps its section's page chunk tags.
        assert.equal(
            pruneAppScripts(
                [
                    '<script defer src="/static/js/spa.js" type="module"></script>',
                    '<script defer src="/pages-H1.js" type="module"></script>',
                    '<script defer src="/docs-H2.js" type="module"></script>',
                    '<script defer src="/static/js/islands.js" type="module"></script>'
                ].join('\n'),
                islandsFiles.appRouteOf('/')
            ),
            '<script defer src="/static/js/spa.js" type="module"></script>\n<script defer src="/pages-H1.js" type="module"></script>\n'
        );
        assert.ok(
            islandsFiles.gzipSize(islandsFiles.appRouteOf('/')) >
                islandsFiles.gzipSize(islandsFiles.app)
        );
    });
});

describe('production build with islands', () => {
    it('selects each route’s hydration mode and records it', async () => {
        const { outDir } = await builtIslandsApp();
        const { routes } = JSON.parse(
            await read(outDir, 'server/manifest.json')
        );
        const docs = routes['/docs/a'].hydrate;

        assert.equal(docs.mode, 'islands');
        assert.deepEqual(
            docs.islands.map(({ id, source }) => [id, source]),
            [
                [
                    'SearchTrigger-0',
                    'src/components/SearchTrigger.ts#SearchTrigger'
                ],
                ['ThemeToggle-0', 'src/components/ThemeToggle.ts#ThemeToggle'],
                ['Disclosure-0', 'src/components/Disclosure.ts#Disclosure']
            ]
        );
        assert.deepEqual(docs.islands[0].signals, ['event:click']);
        assert.deepEqual(
            routes['/search'].hydrate.lifts.map(({ component, into }) => [
                component,
                into
            ]),
            [
                ['FilterBar', 'FilterLayout'],
                ['ResultsList', 'FilterLayout'],
                ['Picker', 'Chooser']
            ]
        );
        assert.equal(routes['/app'].hydrate.mode, 'app');
        assert.deepEqual(routes['/app'].hydrate.rootSignals, ['activity']);
    });

    it('scripts the islands entry on island routes and nothing on static ones', async () => {
        const { outDir } = await builtIslandsApp();
        const docs = await read(outDir, 'docs/a/index.html');
        const legal = await read(outDir, 'legal/index.html');
        const app = await read(outDir, 'app/index.html');

        assert.match(
            docs,
            /<script defer src="\/static\/js\/islands\.js" type="module">/
        );
        // Only the islands entry: no app entry, no island chunk tags.
        assert.deepEqual(
            Array.from(
                docs.matchAll(/<script[^>]* src="([^"]+)"/g),
                ([, src]) => src
            ),
            ['/static/js/islands.js']
        );
        assert.match(docs, /href="\/static\/styles\/base\.css"/);
        assert.doesNotMatch(legal, /type="module"/);
        assert.match(app, /src="\/static\/js\/spa\.js"/);
        assert.doesNotMatch(app, /islands\.js/);
    });

    it('keeps the island runtime out of app routes', async () => {
        const { outDir } = await builtIslandsApp();
        // Each shell's scripts plus their static imports, as file contents.
        const bootScriptsOf = async (route) => {
            const html = await read(outDir, `${route}/index.html`);
            const queue = Array.from(
                html.matchAll(/<script[^>]* src="\/([^"]+)"/g),
                ([, src]) => src
            );
            const seen = new Map();

            while (queue.length) {
                const file = queue.shift();

                if (!seen.has(file)) {
                    const source = await read(outDir, file);

                    seen.set(file, source);
                    queue.push(
                        ...Array.from(
                            source.matchAll(/from\s*"\.\/([^"]+\.js)"/g),
                            ([, spec]) =>
                                path.posix.join(path.posix.dirname(file), spec)
                        )
                    );
                }
            }

            return [...seen.values()].join('\n');
        };

        // The island boot's warning scope survives minification.
        assert.match(await bootScriptsOf('docs/a'), /hydrateIslands/);
        assert.doesNotMatch(await bootScriptsOf('app'), /hydrateIslands/);
    });

    it('dehydrates only what islands read', async () => {
        const { outDir } = await builtIslandsApp();

        assert.equal(
            stateOf(await read(outDir, 'docs/a/index.html'))['page:a'],
            undefined
        );
    });

    it('lists island routes as document routes in every shell', async () => {
        const { outDir } = await builtIslandsApp();
        const routes = JSON.parse(
            /window\.__DOCUMENT_ROUTES__ = (.*?)<\/script>/.exec(
                await read(outDir, 'shell.html')
            )[1]
        );

        assert.deepEqual(routes.sort(), ['/', '/docs/a', '/legal', '/search']);
        assert.match(
            await read(outDir, 'app/index.html'),
            /__DOCUMENT_ROUTES__/
        );
    });

    it('exposes the app entry to island pages without loading it', async () => {
        const { outDir } = await builtIslandsApp();
        const docs = await read(outDir, 'docs/a/index.html');
        const entry = await read(outDir, 'static/js/islands.js');

        assert.match(
            docs,
            /<script>window\.__APP_ENTRY__ = "\/static\/js\/spa\.js"<\/script>/
        );
        assert.doesNotMatch(docs, /<(?:script|link)[^>]*spa\.js/);
        assert.match(entry, /__APP_ENTRY__/);
        assert.match(entry, /upgrade:/);
    });

    it('leaves island pages on document navigation with navigation document', async () => {
        const { outDir } = await captureBuild({
            render: {
                hydrate: { navigation: 'document', setup: './src/setup.ts' }
            }
        });

        assert.doesNotMatch(
            await read(outDir, 'docs/a/index.html'),
            /__APP_ENTRY__/
        );
        // The entry builds the upgrade option only from this global.
        assert.doesNotMatch(
            await read(outDir, 'static/js/islands.js'),
            /__APP_ENTRY__/
        );
    });

    it('generates an entry that runs setup first and never loads static components', async () => {
        const { outDir } = await builtIslandsApp();
        const entry = await read(outDir, 'static/js/islands.js');
        const files = await readIslandsFiles(outDir);
        const loadedOnDocs = [
            ...files.boot,
            ...[
                'src/components/SearchTrigger.ts#SearchTrigger',
                'src/components/ThemeToggle.ts#ThemeToggle',
                'src/components/Disclosure.ts#Disclosure'
            ].flatMap((source) => files.chunksOf(source))
        ];

        assert.ok(
            entry.indexOf('__ISLANDS_SETUP__') <
                entry.indexOf('src/components/ThemeToggle.ts#ThemeToggle')
        );
        // Only components the probes found as islands get an importer.
        assert.doesNotMatch(entry, /TopicBody|src\/app\.ts#App/);
        assert.ok(
            files.chunksOf('src/components/ThemeToggle.ts#ThemeToggle').length >
                0
        );

        for (const file of loadedOnDocs) {
            assert.doesNotMatch(
                await read(outDir, file),
                /TOPIC_BODY_MARKER/,
                file
            );
        }
    });

    it('keeps source-key annotations out of client output', async () => {
        const { outDir } = await builtIslandsApp();
        const files = await readIslandsFiles(outDir);
        // The registry's keys: one per probed island, on any route.
        const registryKeys = [
            'src/components/Disclosure.ts#Disclosure',
            'src/components/Filters.ts#FilterLayout',
            'src/components/Picker.ts#Chooser',
            'src/components/SearchTrigger.ts#SearchTrigger',
            'src/components/ThemeToggle.ts#ThemeToggle'
        ];
        const client = [
            ...new Set([
                ...files.app,
                ...files.boot,
                ...registryKeys.flatMap((key) => files.chunksOf(key))
            ])
        ];
        const keysIn = (source) =>
            Array.from(
                new Set(
                    Array.from(
                        source.matchAll(/"(src\/[^"]+#\w+)"/g),
                        ([, key]) => key
                    )
                )
            ).sort();

        for (const file of client) {
            const source = await read(outDir, file);

            assert.deepEqual(
                keysIn(source),
                file === 'static/js/islands.js' ? registryKeys : [],
                file
            );
        }

        const prerender = await Promise.all(
            (await outputClosure(outDir, 'static/js/prerender.js')).map(
                (file) => read(outDir, file)
            )
        );

        assert.ok(
            keysIn(prerender.join('\n')).includes(
                'src/components/TopicBody.ts#TopicBody'
            )
        );
    });

    it('renders css-module classes the client stylesheets define', async () => {
        const { outDir } = await builtIslandsApp();
        const docs = await read(outDir, 'docs/a/index.html');
        const applied = /<article class="([^"]+)"/.exec(docs)?.[1];
        const stylesheets = await Promise.all(
            Array.from(
                docs.matchAll(/<link[^>]* href="\/([^"]+\.css)"/g),
                ([, href]) => read(outDir, href)
            )
        );

        assert.ok(applied, 'TopicBody applies its css-module class');
        assert.ok(
            stylesheets.some((css) => css.includes(`.${applied}{`)),
            `.${applied} is defined in a stylesheet the page links`
        );
    });

    it('reports hydration, islands and boot JS per route', async () => {
        const { report } = await builtIslandsApp();
        const docsLine = report.find((line) => line.startsWith('> /docs/a →'));
        const legalLine = report.find((line) => line.startsWith('> /legal →'));

        assert.match(
            docsLine,
            /hydrate: islands \(SearchTrigger-0, ThemeToggle-0, Disclosure-0\).*boot JS [\d.]+ KB vs app [\d.]+ KB/
        );
        assert.match(legalLine, /no JS/);
    });

    it('fails an explicit islands route whose root is interactive', async () => {
        await assert.rejects(
            captureBuild({
                render: { hydrate: { routes: { '/app': 'islands' } } }
            }),
            /\/app .*App.*activity/
        );
    });

    it('builds no islands entry with hydrate mode app', async () => {
        const { outDir } = await captureBuild({
            render: { hydrate: { mode: 'app' } }
        });
        const { routes } = JSON.parse(
            await read(outDir, 'server/manifest.json')
        );

        assert.equal(await readIslandsFiles(outDir), undefined);
        assert.match(await read(outDir, 'docs/a/index.html'), /spa\.js/);
        assert.equal(routes['/docs/a'].hydrate.mode, 'app');
    });

    it('renders reactive island routes through the handler', async () => {
        const { outDir } = await captureBuild({
            render: { routes: { '/docs/*': 'reactive' } }
        });
        const handler = (
            await import(
                pathToFileURL(path.join(outDir, 'server/handler.js')).href
            )
        ).default;
        const html = await (
            await handler.fetch(new Request('https://site.test/docs/a'))
        ).text();

        assert.match(html, /<!--loom-island:ThemeToggle-0 /);
        assert.deepEqual(
            Array.from(
                html.matchAll(/<script[^>]* src="([^"]+)"/g),
                ([, src]) => src
            ),
            ['/static/js/islands.js']
        );
        assert.match(html, /__DOCUMENT_ROUTES__ = \[[^\]]*"\/docs\/a"/);
        assert.equal(stateOf(html)['page:a'], undefined);
    });

    it('never builds an islands entry when no route selects islands', async () => {
        const { outDir, report } = await captureBuild({
            prerender: {
                entry: './src/prerender.entry.ts',
                routes: () => ['/app']
            }
        });

        assert.equal(await readIslandsFiles(outDir), undefined);
        assert.ok(!report.some((line) => line.includes('rebuilding')));
        assert.match(await read(outDir, 'app/index.html'), /spa\.js/);
    });
});

describe('island page upgrade in a browser', () => {
    let browser;
    let origin;
    let server;

    before(async () => {
        const { outDir } = await builtIslandsApp();

        server = await serve(await resolveIslandsApp(outDir), { port: 0 });
        origin = `http://localhost:${server.port}`;
        browser = await puppeteer.launch();
    });

    after(async () => {
        await browser?.close();
        await server?.stop();
    });

    it('upgrades a link click to the app, and renders the island route on back', async () => {
        const page = await browser.newPage();
        const errors = [];
        let documentLoads = 0;

        page.on('pageerror', (error) => errors.push(error.message));
        page.on('request', (request) => {
            request.isNavigationRequest() &&
                request.frame() === page.mainFrame() &&
                documentLoads++;
        });
        await page.goto(`${origin}/docs/a`, { waitUntil: 'networkidle0' });
        await page.evaluate(() => (window.marker = 'island page'));
        await page.click('.to-app');
        await page.waitForFunction(() =>
            document.querySelector('main')?.textContent.includes('count 0')
        );

        assert.equal(await page.evaluate(() => location.pathname), '/app');
        assert.equal(await page.evaluate(() => window.marker), 'island page');

        await page.goBack();
        await page.waitForFunction(() =>
            document
                .querySelector('main')
                ?.textContent.includes('TOPIC_BODY_MARKER')
        );

        assert.equal(await page.evaluate(() => window.marker), 'island page');
        assert.equal(documentLoads, 1);
        assert.deepEqual(errors, []);
        await page.close();
    });
});
