// The template rewriter on module sources: which templates it finds, what it
// reports, and that rewritten modules keep their lines and still render.
import { parseHTML } from 'linkedom';
import { after, before, describe, it } from 'node:test';
import { parseAst } from 'rollup/parseAst';

import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { rewriteTemplates } = await import('../../dist/precompile.mjs');

const rewrite = (source) =>
    rewriteTemplates(source, parseAst(source), {
        isCoreModule: (specifier) => specifier === '@loom-js/core'
    });
const lineCount = (text) => text.split('\n').length;

describe('rewriteTemplates', () => {
    it('rewrites a component template and keeps every line', () => {
        const source = [
            "import { component } from '@loom-js/core';",
            'export const Card = component((html, { title }) => html`',
            '    <section>',
            '        <h3>${title}</h3>',
            '    </section>',
            '`);'
        ].join('\n');
        const { code, problems } = rewrite(source);

        assert.deepEqual(problems, []);
        assert.equal(lineCount(code), lineCount(source));
        assert.match(code, /html\(__loomTemplate0, \n*title/);
        assert.ok(!code.includes('html`'));
    });

    it('follows renamed imports, namespaces and defineElement', () => {
        const { code } = rewrite(`
            import { component as make, defineElement } from '@loom-js/core';
            import * as loom from '@loom-js/core';
            const A = make((h) => h\`<a></a>\`);
            const B = defineElement('x-b', (t) => t\`<b></b>\`);
            const C = loom.component((html) => html\`<i></i>\`);
        `);

        assert.match(code, /h\(__loomTemplate\d\)/);
        assert.match(code, /t\(__loomTemplate\d\)/);
        assert.match(code, /html\(__loomTemplate\d\)/);
    });

    it('handles minified code where the parameter shadows the import', () => {
        const { code } = rewrite(
            'import{component as e}from"@loom-js/core";const o=e((e,{a:s})=>e`<p>${s}</p>`);'
        );

        assert.match(code, /e\(__loomTemplate0, s\)/);
    });

    it('rewrites nested templates inside interpolations', () => {
        const { code } = rewrite(`
            import { component } from '@loom-js/core';
            const List = component((html, { items }) => html\`<ul>\${items.map((item) => html\`<li>\${item}</li>\`)}</ul>\`);
        `);

        assert.match(code, /__loomTemplate1/);
        assert.ok(!code.includes('html`'));
    });

    it('leaves a shadowed html alone', () => {
        const { code, problems } = rewrite(`
            import { component } from '@loom-js/core';
            const html = (chunks) => chunks.join('');
            const A = component((html) => {
                const inner = () => { const html = String.raw; return html\`x\`; };
                return html\`<p></p>\`;
            });
        `);

        assert.deepEqual(problems, []);
        assert.match(code, /return html\(__loomTemplate0\)/);
        assert.ok(code.includes('return html`x`'));
    });

    it('reports a template rendered through a helper', () => {
        const { problems } = rewrite(
            [
                "import { component } from '@loom-js/core';",
                'const row = (html, text) => html`<li>${text}</li>`;',
                'const A = component((html) => html`<ul>${row(html, 1)}</ul>`);'
            ].join('\n')
        );

        assert.equal(problems.length, 1);
        assert.equal(problems[0].kind, 'untraced');
        assert.equal(problems[0].line, 2);
        assert.match(problems[0].text, /templates: 'runtime'/);
    });

    it('reports malformed component syntax with its line', () => {
        const { problems } = rewrite(
            [
                "import { component } from '@loom-js/core';",
                '',
                'const A = component((html, { Card }) => html`<${Card}>open`);'
            ].join('\n')
        );

        assert.equal(problems[0].kind, 'syntax');
        assert.equal(problems[0].line, 3);
        assert.match(problems[0].text, /unclosed component element/);
    });

    it('ignores modules without core templates', () => {
        assert.equal(rewrite('const a = String.raw`x`;').code, undefined);
        assert.equal(
            rewrite(
                "import { component } from 'elsewhere';\ncomponent((html) => html`<p></p>`);"
            ).code,
            undefined
        );
    });

    it('puts the constants after the directive prologue', () => {
        const { code } = rewrite(
            "'use strict';\nimport { component } from '@loom-js/core';\ncomponent((html) => html`<p></p>`);"
        );

        assert.ok(code.startsWith("'use strict';;const __loomTemplate0="));
    });
});

describe('rewritten modules render', () => {
    let directory;

    before(async () => {
        directory = await mkdtemp(
            path.join(fileURLToPath(new URL('.', import.meta.url)), '.rewrite-')
        );
    });

    after(() => rm(directory, { force: true, recursive: true }));

    it('renders the same markup as the runtime form', async () => {
        const source = [
            "import { component } from '@loom-js/core';",
            "import { renderToStringSync } from '@loom-js/core/server';",
            'const Card = component((html, { children, title }) => html`',
            '    <section><h3>${title}</h3>${children}</section>',
            '`);',
            'const App = component((html, { name }) => html`',
            '    <main>',
            '        <${Card} title="Hi">Hello ${name}</>',
            '    </main>',
            '`);',
            'export const render = (window) => renderToStringSync(App({ name: "loom" }), { window });'
        ].join('\n');
        const write = async (name, text) => {
            const file = path.join(directory, name);

            await writeFile(file, text);
            return import(pathToFileURL(file).href);
        };
        const window = () =>
            parseHTML('<!doctype html><html><body></body></html>').window;
        const runtime = await write('runtime.mjs', source);
        const rewritten = await write('rewritten.mjs', rewrite(source).code);

        assert.equal(rewritten.render(window()), runtime.render(window()));
        assert.equal(
            rewritten.render(window()),
            '<main><section><h3>Hi</h3>Hello loom</section></main>'
        );
    });
});
