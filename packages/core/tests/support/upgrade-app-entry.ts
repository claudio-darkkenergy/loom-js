// An app entry for the island upgrade specs: it hydrates the root marked
// `data-upgrade-root` and renders the current path, with a deep anchor and
// a route stylesheet.
import { component, createRoutes, hydrate } from '../../src';
import type { ContextFunction } from '../../src/types';

const Page = component(
    (html) => html`
        <main class="upgraded">
            <p class="path">${location.pathname}</p>
            <p id="deep" style="margin-top: 3000px">deep</p>
        </main>
    `
);
const page = async () => ({ default: Page });
const Routes = createRoutes({
    assets: {
        '/:page': [new URL('./upgrade-route.css', import.meta.url).href]
    },
    config: { '/': page, '/:page': page }
});
const App = component(
    (html) => html`
        <div class="app">${Routes({}) as ContextFunction}</div>
    `
);

hydrate({
    app: App(),
    root: document.querySelector('[data-upgrade-root]')
});
