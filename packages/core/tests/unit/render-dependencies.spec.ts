// Render dependencies: what `visit()` reads on server and browser, what a
// server render records (visit reads and resource keys, per component, never
// values), and `renderPage`'s one-call output. The browser stands in for the
// server runtime through an injected window, as in the dehydration specs.
import { expect } from '@esm-bundle/chai';

import {
    activity,
    component,
    primeResources,
    resource,
    visit
} from '../../src';
import { withWindow } from '../../src/lib/dom';
import type { DomWindow } from '../../src/lib/dom';
import {
    dehydrate,
    renderPage,
    renderToString,
    serializeState
} from '../../src/server';
import { createServerWindow } from '../support/server-window';

// A plain request: browsers drop a `cookie` header set on a `Request`.
const request = (
    headers: Record<string, string>,
    url = 'http://site.test/'
) => ({
    headers: {
        get: (name: string) => headers[name.toLowerCase()] ?? null
    },
    url
});

describe('visit', () => {
    it('should read the render request on the server', async () => {
        const Greeting = component(
            (html) => html`
                <p>${visit().header('accept-language') ?? 'none'}</p>
            `
        );
        const markup = await renderToString(Greeting(), {
            request: request({ 'accept-language': 'fr' }),
            window: createServerWindow()
        });

        expect(markup).to.contain('fr');
    });

    it('should return undefined headers in the browser without throwing', () => {
        expect(visit().header('accept-language')).to.equal(undefined);
        expect(visit().path).to.equal(location.pathname);
    });

    it('should read path from the url and nothing else without a request', async () => {
        const reads: unknown[] = [];
        const Page = component((html) => {
            const current = visit();

            reads.push(
                current.path,
                current.header('x-test'),
                current.cookie('id')
            );

            return html`
                <p>page</p>
            `;
        });

        await renderToString(Page(), {
            url: 'http://site.test/docs/a',
            window: createServerWindow()
        });

        expect(reads).to.deep.equal(['/docs/a', undefined, undefined]);
    });
});

describe('render dependencies', () => {
    it('should record a visit read with its component and never its value', async () => {
        const AccountMenu = component(
            (html) => html`
                <nav>${visit().cookie('session') ? 'signed in' : 'guest'}</nav>
            `,
            { name: 'AccountMenu' }
        );
        const { dependencies, html, state } = await renderPage(AccountMenu(), {
            request: request({ cookie: 'session=secret-token' }),
            window: createServerWindow()
        });

        expect(dependencies.visit).to.deep.equal([
            { component: 'AccountMenu', name: 'cookie:session' }
        ]);
        expect(JSON.stringify(dependencies)).not.to.contain('secret-token');
        expect(html).to.contain('signed in');
        expect(html).not.to.contain('secret-token');
        expect(state).not.to.contain('secret-token');
    });

    it('should lowercase names and deduplicate repeated reads', async () => {
        const Page = component((html) => {
            visit().header('Accept-Language');
            visit().header('accept-language');
            visit().searchParams;

            return html`
                <p>page</p>
            `;
        });
        const { dependencies } = await renderPage(Page(), {
            window: createServerWindow()
        });

        expect(dependencies.visit.map(({ name }) => name)).to.deep.equal([
            'header:accept-language',
            'search'
        ]);
    });

    it('should not record path reads', async () => {
        const Page = component(
            (html) => html`
                <p>${visit().path}</p>
            `
        );
        const { dependencies } = await renderPage(Page(), {
            url: 'http://site.test/about',
            window: createServerWindow()
        });

        expect(dependencies.visit).to.deep.equal([]);
    });

    it('should record a primed resource key', async () => {
        const serverWindow = createServerWindow();
        const results = activity<string | undefined>(
            undefined,
            async ({ update }) => {
                update(
                    await resource('deps:bench:results', async () => 'fetched')
                );
            }
        );
        const Bench = component(
            (html, { onCreated }) => {
                onCreated(() => results.update(undefined));

                return html`
                    <p>${results.effect(({ value }) => value ?? '')}</p>
                `;
            },
            { name: 'Bench' }
        );

        withWindow(serverWindow as unknown as DomWindow, () =>
            primeResources({
                __loom: 1,
                state: { 'deps:bench:results': 'primed' }
            })
        );

        const { dependencies, html } = await renderPage(Bench(), {
            window: serverWindow
        });

        expect(html).to.contain('primed');
        expect(dependencies.resources).to.deep.equal([
            { component: 'Bench', key: 'deps:bench:results' }
        ]);
    });

    it('should attribute a read inside an activity transform to the dispatching component', async () => {
        const TopicBody = component(
            (html, { onCreated, own }) => {
                const page = own(() =>
                    activity<string | undefined>(
                        undefined,
                        async ({ update }) => {
                            const locale = visit().header('accept-language');

                            update(
                                await resource(
                                    `deps:page:${locale ?? 'en'}`,
                                    async () => 'body'
                                )
                            );
                        }
                    )
                );

                onCreated(() => page.update(undefined));

                return html`
                    <article>
                        ${page.effect(({ value }) => value ?? '')}
                    </article>
                `;
            },
            { name: 'TopicBody' }
        );
        const { dependencies } = await renderPage(TopicBody(), {
            window: createServerWindow()
        });

        expect(dependencies.visit).to.deep.equal([
            { component: 'TopicBody', name: 'header:accept-language' }
        ]);
        expect(dependencies.resources).to.deep.equal([
            { component: 'TopicBody', key: 'deps:page:en' }
        ]);
    });

    it('should keep two renders apart', async () => {
        const Reader = component<{ readKey: boolean }>((html, { readKey }) => {
            readKey && resource('deps:isolation:page-a', async () => 'a');

            return html`
                <p>page</p>
            `;
        });
        const [withKey, withoutKey] = await Promise.all([
            renderPage(Reader({ readKey: true }), {
                window: createServerWindow()
            }),
            renderPage(Reader({ readKey: false }), {
                window: createServerWindow()
            })
        ]);

        expect(
            withKey.dependencies.resources.map(({ key }) => key)
        ).to.deep.equal(['deps:isolation:page-a']);
        expect(withoutKey.dependencies.resources).to.deep.equal([]);
    });

    it('should record nothing in the browser', async () => {
        const Page = component(
            (html) => html`
                <p>page</p>
            `
        );
        const pending = renderPage(Page(), { window: createServerWindow() });

        // Reads against the real window while a server render is open.
        visit().header('x-browser');
        resource('deps:browser:key', async () => 'value');

        const { dependencies } = await pending;

        expect(dependencies).to.deep.equal({ resources: [], visit: [] });
    });
});

describe('renderPage', () => {
    it('should match renderToString followed by serializeState(dehydrate(window))', async () => {
        const createApp = () => {
            const page = activity<string | undefined>(
                undefined,
                async ({ update }) => {
                    update(
                        await resource(
                            'deps:equivalence:page',
                            async () => 'content'
                        )
                    );
                }
            );

            return component((html, { onCreated }) => {
                onCreated(() => page.update(undefined));

                return html`
                    <main>
                        ${page.effect(({ value }) => value ?? 'loading')}
                    </main>
                `;
            });
        };
        const separateWindow = createServerWindow();
        const separateHtml = await renderToString(createApp()(), {
            window: separateWindow
        });
        const separateState = serializeState(dehydrate(separateWindow));
        const page = await renderPage(createApp()(), {
            window: createServerWindow()
        });

        expect(page.html).to.equal(separateHtml);
        expect(page.state).to.equal(separateState);
    });

    it('should return empty dependency lists for a page that reads nothing', async () => {
        const Page = component(
            (html) => html`
                <p>static</p>
            `
        );
        const { dependencies } = await renderPage(Page(), {
            window: createServerWindow()
        });

        expect(dependencies).to.deep.equal({ resources: [], visit: [] });
    });
});
