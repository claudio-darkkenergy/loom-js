// Template precompilation in the build: the fixture app's client ships
// without core's runtime template reader, `templates: 'runtime'` keeps it,
// and templates the build can't precompile fail it with file and line.
import * as esbuild from 'esbuild';
import { after, before, describe, it } from 'node:test';

import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { build, loadConfig, resolveConfig, sourcePlugin, templatesStage } =
    await import('../dist/index.mjs');

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtureRoot = path.join(here, 'fixtures/app');
// Text only core's component-element scanner carries.
const SCANNER_TEXT = 'unclosed component element';

// Every emitted script: client chunks and the prerender bundle alike.
const emittedJs = async (outDir) => {
    const files = await readdir(outDir, { recursive: true });
    const texts = await Promise.all(
        files
            .filter((file) => file.endsWith('.js'))
            .map((file) => readFile(path.join(outDir, file), 'utf8'))
    );

    return texts.join('\n');
};

// The fixture's config with `templates` set; it may be the function form.
const withTemplates = (config, templates) => async (env) => ({
    ...(typeof config === 'function' ? await config(env) : config),
    templates
});

const buildFixture = async (templates) => {
    const outDir = await mkdtemp(path.join(here, '.templates-'));
    const { config, file } = await loadConfig(fixtureRoot);

    await build(
        await resolveConfig(withTemplates(config, templates), {
            configFile: file,
            cwd: fixtureRoot,
            mode: 'production',
            outDir
        })
    );

    return outDir;
};

describe('templates in the fixture app', () => {
    const outDirs = [];

    after(() =>
        Promise.all(
            outDirs.map((outDir) =>
                rm(outDir, { force: true, recursive: true })
            )
        )
    );

    it('ships precompiled templates without the runtime reader, prerender included', async () => {
        const outDir = await buildFixture(undefined);

        outDirs.push(outDir);

        const scripts = await emittedJs(outDir);
        const home = await readFile(path.join(outDir, 'index.html'), 'utf8');

        assert.ok(!scripts.includes(SCANNER_TEXT));
        assert.match(scripts, /statics:\[/);
        assert.match(home, /hello from loom/);
    });

    it("keeps the reader with templates: 'runtime'", async () => {
        const outDir = await buildFixture('runtime');

        outDirs.push(outDir);
        assert.ok((await emittedJs(outDir)).includes(SCANNER_TEXT));
    });

    it('rejects an unknown templates setting', async () => {
        const { config, file } = await loadConfig(fixtureRoot);

        await assert.rejects(
            async () =>
                resolveConfig(withTemplates(config, 'never'), {
                    configFile: file,
                    cwd: fixtureRoot,
                    mode: 'production'
                }),
            /unknown templates setting "never"/
        );
    });
});

describe('templates the build cannot precompile', () => {
    let directory;

    before(async () => {
        directory = await mkdtemp(path.join(fixtureRoot, '.templates-'));
    });

    after(() => rm(directory, { force: true, recursive: true }));

    const bundle = async (name, source, setting = 'precompile') => {
        const file = path.join(directory, name);

        await writeFile(file, source);

        return esbuild
            .build({
                absWorkingDir: fixtureRoot,
                bundle: true,
                entryPoints: [file],
                logLevel: 'silent',
                plugins: [sourcePlugin([templatesStage(setting)])],
                write: false
            })
            .then(
                () => [],
                (error) => error.errors
            );
    };

    it('fails a helper template with its file and TypeScript line', async () => {
        const errors = await bundle(
            'helper.ts',
            [
                "import { component } from '@loom-js/core';",
                '',
                'interface RowProps {',
                '    text: string;',
                '}',
                '',
                'const row = (html: any, { text }: RowProps) => html`<li>${text}</li>`;',
                '',
                "export const List = component((html) => html`<ul>${row(html, { text: 'a' })}</ul>`);"
            ].join('\n')
        );

        assert.equal(errors.length, 1);
        assert.match(errors[0].location.file, /helper\.ts$/);
        assert.equal(errors[0].location.line, 7);
        assert.match(errors[0].text, /templates: 'runtime'/);
    });

    it('fails malformed component syntax', async () => {
        const errors = await bundle(
            'malformed.ts',
            "import { component } from '@loom-js/core';\nexport const A = component((html, { Card }: any) => html`<${Card}>open`);"
        );

        assert.equal(errors.length, 1);
        assert.equal(errors[0].location.line, 2);
        assert.match(errors[0].text, /unclosed component element/);
    });

    it("lets a helper template through with templates: 'runtime'", async () => {
        const errors = await bundle(
            'runtime.ts',
            "import { component } from '@loom-js/core';\nconst row = (html: any) => html`<li></li>`;\nexport const A = component((html) => html`<ul>${row(html)}</ul>`);",
            'runtime'
        );

        assert.deepEqual(errors, []);
    });
});
