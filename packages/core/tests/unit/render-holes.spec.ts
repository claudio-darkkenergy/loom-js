// Holes: the subtrees of a server render that vary per visit. Covers
// boundary inference (outermost reader, root excluded), the `hole` option,
// marked output and how reads split between holes and the shell. The
// browser stands in for the server runtime through an injected window.
import { expect } from '@esm-bundle/chai';

import { activity, component, resource, visit } from '../../src';
import { renderPage, renderToString } from '../../src/server';
import type { ContextFunction, TemplateTagValue } from '../../src/types';
import { createServerWindow } from '../support/server-window';

// A plain request: browsers drop a `cookie` header set on a `Request`.
const signedIn = () => ({
    headers: new Map([['cookie', 'session=abc']]) as unknown as {
        get(name: string): string | null;
    },
    url: 'http://site.test/docs/a'
});

const render = (app: ContextFunction, holes = true) =>
    renderPage(app, {
        holes,
        request: signedIn(),
        window: createServerWindow()
    });

const readsCookie = (name: string, options: { hole?: boolean } = {}) =>
    component(
        (html, { children }) => html`
            <span class="${name}">
                ${visit().cookie('session') ? 'in' : 'out'}${children}
            </span>
        `,
        { name, ...options }
    );

const page = (body: () => TemplateTagValue) =>
    component(
        (html) => html`
            <main>${body()}</main>
        `,
        { name: 'Page' }
    );

describe('hole boundaries', () => {
    it('should make the outermost reader the hole', async () => {
        const Avatar = readsCookie('Avatar');
        const AccountMenu = readsCookie('AccountMenu');
        const App = page(() => AccountMenu({ children: Avatar() }));
        const { holes } = await render(App());

        expect(holes!.map(({ id }) => id)).to.deep.equal(['AccountMenu-0']);
        expect(
            holes![0]!.visit.map(({ component: reader }) => reader)
        ).to.deep.equal(['AccountMenu', 'Avatar']);
    });

    it('should leave a render unsplit when the root reads the visit', async () => {
        const App = component(
            (html) => html`
                <main>${visit().header('accept-language') ?? 'en'}</main>
            `,
            { name: 'Root' }
        );
        const { holes, shell } = await render(App());

        expect(holes).to.deep.equal([]);
        expect(shell!.visit).to.deep.equal([
            { component: 'Root', name: 'header:accept-language' }
        ]);
    });

    it('should make sibling readers separate holes', async () => {
        const AccountMenu = readsCookie('AccountMenu');
        const CartBadge = readsCookie('CartBadge');
        const App = page(() => [AccountMenu(), CartBadge()]);
        const { holes } = await render(App());

        expect(holes!.map(({ id }) => id)).to.deep.equal([
            'AccountMenu-0',
            'CartBadge-0'
        ]);
    });

    it('should number holes of one component in document order', async () => {
        const Badge = readsCookie('Badge');
        const App = page(() => [Badge({ key: 'a' }), Badge({ key: 'b' })]);
        const { holes } = await render(App());

        expect(holes!.map(({ id }) => id)).to.deep.equal([
            'Badge-0',
            'Badge-1'
        ]);
    });

    it('should keep a reader the hole when its parent reads nothing', async () => {
        const Avatar = readsCookie('Avatar');
        const AccountMenu = component(
            (html) => html`
                <div class="menu">${Avatar()}</div>
            `,
            { name: 'AccountMenu' }
        );
        const { holes } = await render(page(() => AccountMenu())());

        expect(holes!.map(({ id }) => id)).to.deep.equal(['Avatar-0']);
    });
});

describe('the hole option', () => {
    it('should merge the holes below a forced boundary', async () => {
        const AccountMenu = readsCookie('AccountMenu');
        const CartBadge = readsCookie('CartBadge');
        const Header = component(
            (html) => html`
                <header>${AccountMenu()}${CartBadge()}</header>
            `,
            { hole: true, name: 'Header' }
        );
        const { holes } = await render(page(() => Header())());

        expect(holes!.map(({ id }) => id)).to.deep.equal(['Header-0']);
    });

    it('should make a forced boundary without visit reads a hole', async () => {
        const LatestPosts = component(
            (html, { onCreated, own }) => {
                const posts = own(() =>
                    activity<string>('', async ({ update }) => {
                        update(
                            await resource(
                                'holes:posts:latest',
                                async () => 'posts'
                            )
                        );
                    })
                );

                onCreated(() => posts.update(''));

                return html`
                    <aside>${posts.effect(({ value }) => value)}</aside>
                `;
            },
            { hole: true, name: 'LatestPosts' }
        );
        const { holes } = await render(page(() => LatestPosts())());

        expect(holes).to.deep.equal([
            {
                component: 'LatestPosts',
                id: 'LatestPosts-0',
                resources: [
                    { component: 'LatestPosts', key: 'holes:posts:latest' }
                ],
                visit: []
            }
        ]);
    });

    it('should move an opted-out reader to its parent', async () => {
        const Avatar = readsCookie('Avatar', { hole: false });
        const Header = component(
            (html) => html`
                <header>${Avatar()}</header>
            `,
            { name: 'Header' }
        );
        const { holes } = await render(page(() => Header())());

        expect(holes!.map(({ id }) => id)).to.deep.equal(['Header-0']);
    });
});

describe('renderPage holes output', () => {
    it('should wrap each hole in boundary comments naming its id', async () => {
        const AccountMenu = readsCookie('AccountMenu');
        const { holes, html } = await render(page(() => AccountMenu())());

        expect(html).to.match(
            /<!--loom-hole:AccountMenu-0--><span class="AccountMenu">in<\/span><!--\/loom-hole:AccountMenu-0-->/
        );
        expect(holes).to.deep.equal([
            {
                component: 'AccountMenu',
                id: 'AccountMenu-0',
                resources: [],
                visit: [{ component: 'AccountMenu', name: 'cookie:session' }]
            }
        ]);
    });

    it('should match renderToString byte for byte without the option', async () => {
        const AccountMenu = readsCookie('AccountMenu');
        const App = page(() => AccountMenu());
        const unmarked = await render(App(), false);
        const plain = await renderToString(App(), {
            request: signedIn(),
            window: createServerWindow()
        });

        expect(unmarked.html).to.equal(plain);
        expect(unmarked.holes).to.equal(undefined);
        expect(unmarked.shell).to.equal(undefined);
    });

    it('should list a key read inside and outside a hole in both', async () => {
        const AccountMenu = component(
            (html) => {
                resource('holes:nav:docs', async () => 'nav');

                return html`
                    <span>${visit().cookie('session')}</span>
                `;
            },
            { name: 'AccountMenu' }
        );
        const App = component(
            (html) => {
                resource('holes:nav:docs', async () => 'nav');

                return html`
                    <main>${AccountMenu()}</main>
                `;
            },
            { name: 'Page' }
        );
        const { dependencies, holes, shell } = await render(App());
        const keysOf = (list: { key: string }[]) => list.map(({ key }) => key);

        expect(keysOf(holes![0]!.resources)).to.deep.equal(['holes:nav:docs']);
        expect(keysOf(shell!.resources)).to.deep.equal(['holes:nav:docs']);
        expect(keysOf(dependencies.resources)).to.deep.equal([
            'holes:nav:docs',
            'holes:nav:docs'
        ]);
    });

    it('should keep a read outside any component in the shell', async () => {
        const tab = activity<string | null>(null, ({ update }) => {
            update(visit().searchParams.get('tab'));
        });
        const AccountMenu = readsCookie('AccountMenu');
        const App = component(
            (html, { onCreated }) => {
                onCreated(() => queueMicrotask(() => tab.update(null)));

                return html`
                    <main>${AccountMenu()}</main>
                `;
            },
            { name: 'Page' }
        );
        const { holes, shell } = await render(App());

        expect(holes![0]!.visit.map(({ name }) => name)).to.deep.equal([
            'cookie:session'
        ]);
        expect(shell!.visit).to.deep.equal([{ name: 'search' }]);
    });
});
