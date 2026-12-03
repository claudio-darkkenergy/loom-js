// Render dependencies under a real server DOM: route `searchParams` reads are
// recorded, and a request's headers reach `visit()` through `renderPage`.
// Node lane, against the built `dist/` entries.
import { parseHTML } from 'linkedom';
import { describe, it } from 'node:test';

import assert from 'node:assert/strict';

const { component, visit, watchRoute } = await import('../../dist/index.mjs');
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
});
