// Client stitching: `hydrate` fetches each include marker's fragment, swaps
// it in for the fallback, and primes hole-state scripts before rendering.
import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';

import { activity, component, hydrate, resource } from '../../src';

const envelope = (state: Record<string, unknown>) =>
    JSON.stringify({ __loom: 1, state });

const holeState = (state: Record<string, unknown>) =>
    `<script type="application/json" data-loom-hole-state>${envelope(state)}</script>`;

// Each spec uses its own key: the resource cache lives for the window.
const createApp = (
    key: string,
    fetcher: () => Promise<string>,
    onRender: () => void = () => {}
) => {
    const user = activity<string>('', async ({ update }) => {
        update(await resource(key, fetcher));
    });
    const AccountMenu = component(
        (html, { onCreated }) => {
            onCreated(() => user.update(''));

            return html`
                <span class="menu">${user.effect(({ value }) => value)}</span>
            `;
        },
        { name: 'AccountMenu' }
    );

    return component((html) => {
        onRender();

        return html`
            <main>
                <h1>Docs</h1>
                ${AccountMenu()}
            </main>
        `;
    });
};

const servedRoot = (inner: string) => {
    const root = document.createElement('div');

    root.innerHTML = `<main><h1>Docs</h1>${inner}</main>`;
    document.body.append(root);

    return root;
};

const include = (url: string, fallback: string) =>
    `<!--loom-include:${url}-->${fallback}<!--/loom-include-->`;

describe('hydrate with holes', () => {
    afterEach(() => sinon.restore());

    it('should stitch a fragment and prime its state before rendering', async () => {
        const url = '/_loom/fragment/private/AccountMenu-0/docs/a';
        const fetchStub = sinon
            .stub(window, 'fetch')
            .resolves(
                new Response(
                    `<span class="menu">ada</span>${holeState({ 'holes:user:stitch': 'ada' })}`
                )
            );
        const fetcher = sinon.fake.resolves('fetched');
        const root = servedRoot(
            include(url, '<span class="menu">guest</span>')
        );
        let servedAtRender = '';
        const App = createApp('holes:user:stitch', fetcher, () => {
            servedAtRender = root.textContent ?? '';
        });

        await hydrate({ app: App(), root });

        expect(
            fetchStub.calledOnceWith(
                url,
                sinon.match({ credentials: 'same-origin' })
            )
        ).to.equal(true);
        expect(servedAtRender).to.contain('ada');
        expect(servedAtRender).not.to.contain('guest');
        expect(fetcher.callCount).to.equal(0);
        expect(root.querySelector('.menu')?.textContent).to.equal('ada');
        root.remove();
    });

    it('should keep the fallback and fetch on the client when a fragment fails', async () => {
        sinon
            .stub(window, 'fetch')
            .resolves(new Response('boom', { status: 500 }));

        const fetcher = sinon.fake.resolves('client');
        const root = servedRoot(
            include(
                '/_loom/fragment/private/AccountMenu-0/docs/a',
                '<span class="menu">guest</span>'
            )
        );
        let servedAtRender = '';

        await hydrate({
            app: createApp('holes:user:failure', fetcher, () => {
                servedAtRender = root.textContent ?? '';
            })(),
            root
        });

        expect(servedAtRender).to.contain('guest');
        expect(fetcher.callCount).to.equal(1);
        expect(root.querySelector('.menu')?.textContent).to.equal('client');
        root.remove();
    });

    it('should only prime a page the CDN already stitched', async () => {
        const fetchStub = sinon.stub(window, 'fetch');
        const fetcher = sinon.fake.resolves('fetched');
        const root = servedRoot(
            `<span class="menu">ada</span>${holeState({ 'holes:user:esi': 'ada' })}`
        );

        await hydrate({ app: createApp('holes:user:esi', fetcher)(), root });

        expect(fetchStub.callCount).to.equal(0);
        expect(fetcher.callCount).to.equal(0);
        expect(root.querySelector('.menu')?.textContent).to.equal('ada');
        root.remove();
    });

    it('should render synchronously and fetch nothing without holes', async () => {
        const fetchStub = sinon.stub(window, 'fetch');
        const root = servedRoot('<p>served</p>');
        let rendered = false;
        const App = component((html) => {
            rendered = true;

            return html`
                <p>client</p>
            `;
        });
        const booting = hydrate({ app: App(), root });

        expect(rendered).to.equal(true);
        await booting;
        expect(fetchStub.callCount).to.equal(0);
        root.remove();
    });
});
