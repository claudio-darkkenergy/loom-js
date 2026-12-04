// Render dependencies under a real server DOM: route `searchParams` reads are
// recorded, and a request's headers reach `visit()` through `renderPage`.
// Node lane, against the built `dist/` entries.
import { parseHTML } from 'linkedom';
import { describe, it } from 'node:test';

import assert from 'node:assert/strict';

const { component, visit, watchRoute } = await import('../../dist/index.mjs');
const { sourceComponent } = await import('../../dist/devtools.mjs');
const { renderPage } = await import('../../dist/server.mjs');

const createWindow = () =>
    parseHTML('<!doctype html><html><head></head><body></body></html>').window;

describe('render dependencies (node)', () => {
    it('records a route value searchParams read as search', async () => {
        const TabReader = component(
            (html) => {
                watchRoute(({ value: routeValue }) => {
                    routeValue.searchParams.get('tab');
                });

                return html`
                    <p>tabs</p>
                `;
            },
            { name: 'TabReader' }
        );
        const { dependencies } = await renderPage(TabReader(), {
            url: 'https://example.com/docs?tab=api',
            window: createWindow()
        });

        assert.deepEqual(dependencies.visit, [
            { component: 'TabReader', name: 'search' }
        ]);
    });

    it('renders request headers through visit()', async () => {
        const Locale = component(
            (html) => html`
                <p>${visit().header('accept-language')}</p>
            `
        );
        const { html } = await renderPage(Locale(), {
            request: new Request('https://example.com/', {
                headers: { 'accept-language': 'de' }
            }),
            window: createWindow()
        });

        assert.match(html, /de/);
    });

    it('marks holes in linkedom output', async () => {
        const AccountMenu = component(
            (html) => html`
                <span>${visit().cookie('session') ? 'in' : 'out'}</span>
            `,
            { name: 'AccountMenu' }
        );
        const Page = component(
            (html) => html`
                <main>
                    <h1>Docs</h1>
                    ${AccountMenu()}
                </main>
            `,
            { name: 'Page' }
        );
        const { holes, html, shell } = await renderPage(Page(), {
            holes: true,
            request: new Request('https://example.com/docs/a', {
                headers: { cookie: 'session=abc' }
            }),
            window: createWindow()
        });

        assert.match(
            html,
            /<!--loom-hole:AccountMenu-0--><span>in<\/span><!--\/loom-hole:AccountMenu-0-->/
        );
        assert.deepEqual(
            holes.map(({ id }) => id),
            ['AccountMenu-0']
        );
        assert.deepEqual(shell.visit, []);
    });

    it('marks islands in linkedom output', async () => {
        const Toggle = component(
            (html, { initial }) => html`
                <button $click=${() => {}}>${initial}</button>
            `,
            { name: 'Toggle' }
        );
        const Page = component(
            (html) => html`
                <main>
                    <h1>Docs</h1>
                    ${Toggle({ initial: 'a-->b' })}
                </main>
            `,
            { name: 'Page' }
        );

        sourceComponent(Toggle, 'src/toggle.ts#Toggle');

        const { html, islands } = await renderPage(Page(), {
            islands: true,
            window: createWindow()
        });

        assert.match(
            html,
            /<!--loom-island:Toggle-0 src\/toggle\.ts#Toggle \{"initial":"a-\\u002d\\u003eb"\}--><button>a--&gt;b<\/button><!--\/loom-island:Toggle-0-->/
        );
        assert.deepEqual(islands[0].props, { initial: 'a-->b' });
    });
});
