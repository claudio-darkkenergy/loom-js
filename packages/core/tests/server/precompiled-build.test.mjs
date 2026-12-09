// A bundle of core's dist with the precompiled-templates constant set: the
// string stages are gone, precompiled templates render, and a runtime
// template fails with a named error instead of rendering wrong.
import * as esbuild from 'esbuild';
import { parseHTML } from 'linkedom';
import { after, before, describe, it } from 'node:test';

import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dist = fileURLToPath(new URL('../../dist/', import.meta.url));
const { precompileTemplate } = await import('../../dist/precompile.mjs');
// Text only the component-element scanner carries.
const SCANNER_TEXT = 'unclosed component element';

const bundle = (define) =>
    esbuild.build({
        bundle: true,
        define,
        format: 'esm',
        minify: true,
        platform: 'node',
        stdin: {
            contents: `export { component } from ${JSON.stringify(path.join(dist, 'index.mjs'))};
export { renderToStringSync } from ${JSON.stringify(path.join(dist, 'server.mjs'))};`,
            resolveDir: dist
        },
        write: false
    });

const createWindow = () =>
    parseHTML('<!doctype html><html><head></head><body></body></html>').window;

describe('core bundled with precompiled templates', () => {
    let directory;
    let precompiledCore;

    before(async () => {
        const { outputFiles } = await bundle({
            __LOOM_PRECOMPILED_TEMPLATES__: 'true'
        });
        const file = path.join(
            (directory = await mkdtemp(
                path.join(tmpdir(), 'loom-precompiled-')
            )),
            'core.mjs'
        );

        await writeFile(file, outputFiles[0].text);
        precompiledCore = {
            module: await import(pathToFileURL(file).href),
            text: outputFiles[0].text
        };
    });

    after(() => rm(directory, { force: true, recursive: true }));

    it('drops the string stages', async () => {
        const { outputFiles } = await bundle({});

        assert.ok(outputFiles[0].text.includes(SCANNER_TEXT));
        assert.ok(!precompiledCore.text.includes(SCANNER_TEXT));
        assert.ok(precompiledCore.text.length < outputFiles[0].text.length);
    });

    it('renders precompiled templates', () => {
        const { component, renderToStringSync } = precompiledCore.module;
        const template = precompileTemplate([
            '\n    <p class="a">\n        <',
            ' text=',
            ' />\n    </p>\n'
        ]);
        // Every template here is precompiled by hand, as the build would.
        const labelTemplate = precompileTemplate(['<b>', '</b>']);
        const PrecompiledLabel = component((html, { text }) =>
            html(labelTemplate, text)
        );
        const App = component((html) => html(template, PrecompiledLabel, 'hi'));

        assert.equal(
            renderToStringSync(App(), { window: createWindow() }),
            '<p class="a"><b>hi</b></p>'
        );
    });

    it('fails a runtime template with a named error', () => {
        const { component, renderToStringSync } = precompiledCore.module;
        const App = component(
            (html) => html`
                <p>runtime</p>
            `
        );

        assert.throws(
            () => renderToStringSync(App(), { window: createWindow() }),
            /not precompiled.*templates: 'runtime'/s
        );
    });
});
