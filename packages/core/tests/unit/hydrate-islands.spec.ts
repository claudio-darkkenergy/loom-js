// hydrateIslands: each island is imported, rendered off-DOM and swapped into
// its served range on its own; markup outside islands is never touched. The
// served markup comes from a real `renderPage({ islands: true })`.
import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';

import { activity, component, createRoutes, route } from '../../src';
import { sourceComponent } from '../../src/devtools';
import { hydrateIslands } from '../../src/islands';
import { setLocationOverride, type DomWindow } from '../../src/lib/dom';
import { renderPage } from '../../src/server';
import type { Component, ContextFunction } from '../../src/types';
import { createServerWindow } from '../support/server-window';

let sourceCount = 0;
const sourced = <Props extends object>(
    made: Component<Props>,
    name: string
) => {
    sourceComponent(made, `src/${name}.ts#${name}${sourceCount++}`);

    return made;
};

const toggle = (name: string, onClick: () => void = () => {}) =>
    sourced(
        component<{ label: string }>(
            (html, { label }) => html`
                <button class="${name}" $click=${onClick}>${label}</button>
            `,
            { name }
        ),
        name
    );

// Renders `app` as the server would and serves it in a fresh root.
const serve = async (app: ContextFunction) => {
    const { html, islands } = await renderPage(app, {
        islands: true,
        window: createServerWindow()
    });
    const root = document.createElement('div');

    root.innerHTML = html;
    document.body.append(root);

    return { islands: islands!, root };
};

const registryOf = (...components: [{ source: string }, unknown][]) =>
    Object.fromEntries(
        components.map(([island, made]) => [island.source, async () => made])
    );

describe('hydrateIslands', () => {
    afterEach(() => sinon.restore());

    it('should hydrate islands in place and leave static markup alone', async () => {
        const clicks: string[] = [];
        const ThemeToggle = toggle('ThemeToggle', () => clicks.push('theme'));
        const Search = toggle('Search', () => clicks.push('search'));
        const Page = sourced(
            component(
                (html) => html`
                    <main>
                        <h1>Docs</h1>
                        ${Search({ label: 'search' })}
                        <p class="body">static</p>
                        ${ThemeToggle({ label: 'dark' })}
                    </main>
                `,
                { name: 'Page' }
            ),
            'Page'
        );
        const { islands, root } = await serve(Page());
        const heading = root.querySelector('h1');
        const body = root.querySelector('.body');

        await hydrateIslands({
            registry: registryOf(
                [islands[0]!, Search],
                [islands[1]!, ThemeToggle]
            ),
            root
        });

        expect(root.querySelector('h1')).to.equal(heading);
        expect(root.querySelector('.body')).to.equal(body);
        (root.querySelector('.Search') as HTMLElement).click();
        (root.querySelector('.ThemeToggle') as HTMLElement).click();
        expect(clicks).to.deep.equal(['search', 'theme']);
        root.remove();
    });

    it('should swap each island when it settles, without waiting on the others', async () => {
        let release!: (value: string) => void;
        const slow = new Promise<string>((resolve) => (release = resolve));
        const Fast = toggle('Fast');
        const Slow = sourced(
            component(
                (html, { onCreated, own }) => {
                    const label = own(() =>
                        activity('served', async ({ update }) =>
                            update(await slow)
                        )
                    );

                    onCreated(() => label.update(''));

                    return html`
                        <button class="Slow" $click=${() => {}}>
                            ${label.effect(({ value }) => value)}
                        </button>
                    `;
                },
                { name: 'Slow' }
            ),
            'Slow'
        );
        const Page = sourced(
            component(
                (html) => html`
                    <main>${Slow()}${Fast({ label: 'fast' })}</main>
                `,
                { name: 'Page' }
            ),
            'Page'
        );

        release('served');

        const { islands, root } = await serve(Page());
        const servedSlow = root.querySelector('.Slow');
        const servedFast = root.querySelector('.Fast');
        let releaseClient!: (value: string) => void;
        const clientSlow = new Promise<string>(
            (resolve) => (releaseClient = resolve)
        );
        const ClientSlow = sourced(
            component(
                (html, { onCreated, own }) => {
                    const label = own(() =>
                        activity('…', async ({ update }) =>
                            update(await clientSlow)
                        )
                    );

                    onCreated(() => label.update(''));

                    return html`
                        <button class="Slow" $click=${() => {}}>
                            ${label.effect(({ value }) => value)}
                        </button>
                    `;
                },
                { name: 'Slow' }
            ),
            'ClientSlow'
        );
        const booting = hydrateIslands({
            registry: registryOf(
                [islands[0]!, ClientSlow],
                [islands[1]!, Fast]
            ),
            root
        });

        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(root.querySelector('.Fast')).not.to.equal(servedFast);
        expect(root.querySelector('.Slow')).to.equal(servedSlow);

        releaseClient('client');
        await booting;
        expect(root.querySelector('.Slow')?.textContent).to.equal('client');
        root.remove();
    });

    it('should keep an island served when its importer is missing or fails', async () => {
        const warn = sinon.stub(console, 'warn');
        const Broken = toggle('Broken');
        const Missing = toggle('Missing');
        const Fine = toggle('Fine');
        const Page = sourced(
            component(
                (html) => html`
                    <main>
                        ${Broken({ label: 'b' })}${Missing({ label: 'm' })}${Fine({ label: 'f' })}
                    </main>
                `,
                { name: 'Page' }
            ),
            'Page'
        );
        const { islands, root } = await serve(Page());
        const servedBroken = root.querySelector('.Broken');
        const servedMissing = root.querySelector('.Missing');
        const servedFine = root.querySelector('.Fine');

        await hydrateIslands({
            registry: {
                [islands[0]!.source]: () =>
                    Promise.reject(new Error('offline')),
                [islands[2]!.source]: async () => Fine
            },
            root
        });

        expect(root.querySelector('.Broken')).to.equal(servedBroken);
        expect(root.querySelector('.Missing')).to.equal(servedMissing);
        expect(root.querySelector('.Fine')).not.to.equal(servedFine);
        expect(warn.args.flat().join(' '))
            .to.contain('Broken-0')
            .and.contain('Missing-0');
        root.remove();
    });

    it('should adopt served children instead of rendering them again', async () => {
        const Paragraph = sourced(
            component<{ text: string }>(
                (html, { text }) => html`
                    <p>${text}</p>
                `,
                { name: 'Paragraph' }
            ),
            'Paragraph'
        );
        const Disclosure = sourced(
            component(
                (html, { children }) => html`
                    <details>
                        <summary $click=${() => {}}>more</summary>
                        ${children}
                    </details>
                `,
                { name: 'Disclosure' }
            ),
            'Disclosure'
        );
        const Page = sourced(
            component(
                (html) => html`
                    <main>
                        ${Disclosure({ children: [Paragraph({ text: 'one' }), Paragraph({ text: 'two' })] })}
                    </main>
                `,
                { name: 'Page' }
            ),
            'Page'
        );
        const { islands, root } = await serve(Page());
        const served = Array.from(root.querySelectorAll('p'));
        const servedDetails = root.querySelector('details');

        await hydrateIslands({
            registry: registryOf([islands[0]!, Disclosure]),
            root
        });

        expect(root.querySelector('details')).not.to.equal(servedDetails);
        expect(Array.from(root.querySelectorAll('details p'))).to.deep.equal(
            served
        );
        root.remove();
    });

    it('should stitch holes before hydrating the islands inside them', async () => {
        const AccountMenu = toggle('AccountMenu');
        const { islands, root: fragmentRoot } = await serve(
            sourced(
                component(
                    (html) => html`
                        <main>${AccountMenu({ label: 'ada' })}</main>
                    `,
                    { name: 'Page' }
                ),
                'Page'
            )()
        );
        const fragment = fragmentRoot.querySelector('main')!.innerHTML;

        fragmentRoot.remove();
        sinon.stub(window, 'fetch').resolves(new Response(fragment));

        const root = document.createElement('div');

        root.innerHTML =
            '<main><!--loom-include:/_loom/fragment/private/AccountMenu-0/--><button class="AccountMenu">guest</button><!--/loom-include--></main>';
        document.body.append(root);

        await hydrateIslands({
            registry: registryOf([islands[0]!, AccountMenu]),
            root
        });

        expect(root.querySelector('.AccountMenu')?.textContent).to.equal('ada');
        root.remove();
    });

    it('should navigate by document from an island page', async () => {
        const assign = sinon.spy();
        const Page = sourced(
            component(
                (html) => html`
                    <main>${toggle('Nav')({ label: 'go' })}</main>
                `,
                { name: 'Page' }
            ),
            'Page'
        );
        const { root } = await serve(Page());

        await hydrateIslands({ registry: {}, root });
        setLocationOverride(
            window as DomWindow,
            {
                ...window.location,
                assign,
                href: window.location.href,
                origin: window.location.origin
            } as Location
        );

        try {
            route(null, { href: '/docs/b' });
            expect(assign.calledOnceWith('/docs/b')).to.equal(true);
        } finally {
            setLocationOverride(window as DomWindow, window.location);
            root.remove();
        }
    });

    it('should replay an early click on the island it targeted', async () => {
        const clicks: string[] = [];
        const ThemeToggle = toggle('ThemeToggle', () => clicks.push('client'));
        const Page = sourced(
            component(
                (html) => html`
                    <main>
                        <p class="outside">static</p>
                        ${ThemeToggle({ label: 'dark' })}
                    </main>
                `,
                { name: 'Page' }
            ),
            'Page'
        );
        const { islands, root } = await serve(Page());
        let releaseImport!: () => void;
        const imported = new Promise<void>(
            (resolve) => (releaseImport = resolve)
        );
        const booting = hydrateIslands({
            registry: {
                [islands[0]!.source]: async () => {
                    await imported;

                    return ThemeToggle;
                }
            },
            replayEvents: ['click'],
            root
        });

        await Promise.resolve();
        (root.querySelector('.ThemeToggle') as HTMLElement).click();
        (root.querySelector('.outside') as HTMLElement).click();
        releaseImport();
        await booting;

        expect(clicks).to.deep.equal(['client']);
        root.remove();
    });
});

describe('document routes', () => {
    it('should let a link to a document route fall through to the browser', () => {
        createRoutes({ documentRoutes: ['/docs/*'] });

        const anchor = document.createElement('a');

        anchor.href = '/docs/a';

        const event = new MouseEvent('click', { cancelable: true });
        const pushState = sinon.spy(window.history, 'pushState');

        Object.defineProperty(event, 'currentTarget', { value: anchor });
        route(event as unknown as Parameters<typeof route>[0]);

        expect(event.defaultPrevented).to.equal(false);
        expect(pushState.callCount).to.equal(0);
        pushState.restore();
        createRoutes({});
    });
});
