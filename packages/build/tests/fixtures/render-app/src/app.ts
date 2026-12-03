// Pages that read different things, so each selects a different mode and
// a different set of holes.
import {
    activity,
    component,
    locationEffect,
    resource,
    visit
} from '@loom-js/core';

import { nextRender } from './renders';

// A private hole: reads a cookie, and loads the visitor through a resource
// so the client render can prime it.
const AccountMenu = component(
    (html, { onCreated, own }) => {
        const session = visit().cookie('session');
        const user = own(() =>
            activity<string>('', async ({ update }) => {
                update(
                    await resource('user:me', async () =>
                        session ? `signed in as ${session}` : 'guest'
                    )
                );
            })
        );

        onCreated(() => user.update(''));

        return html`
            <nav>${user.effect(({ value }) => value || 'loading')}</nav>
        `;
    },
    { name: 'AccountMenu' }
);

// A shared hole: forced, reads no visit input, cached on its own key.
const LatestPosts = component(
    (html, { onCreated, own }) => {
        const posts = own(() =>
            activity<string>('', async ({ update }) => {
                update(
                    await resource('posts:latest', async () => 'latest posts')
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

const TopicBody = component<{ slug: string }>(
    (html, { onCreated, own, slug }) => {
        const topic = own(() =>
            activity<string | undefined>(undefined, async ({ update }) => {
                const [body, nav] = await Promise.all([
                    resource(`page:${slug}`, async () => `topic ${slug}`),
                    resource('nav:docs', async () => 'docs nav')
                ]);

                update(`${body} / ${nav}`);
            })
        );

        onCreated(() => topic.update(undefined));

        return html`
            <article>
                ${topic.effect(({ value }) => value ?? 'loading')}
            </article>
        `;
    },
    { name: 'TopicBody' }
);

const Badge = component<{ index: number }>(
    (html, { index }) => html`
        <li>${index} ${visit().cookie('session') ? 'in' : 'out'}</li>
    `,
    { name: 'Badge' }
);

const pageFor = (pathname: string) => {
    if (pathname === '/account') {
        return AccountMenu();
    }

    if (pathname === '/list') {
        return Array.from({ length: 12 }, (_, index) =>
            Badge({ index, key: index })
        );
    }

    if (pathname.startsWith('/docs/')) {
        return [
            AccountMenu(),
            TopicBody({ slug: pathname.slice('/docs/'.length) }),
            LatestPosts()
        ];
    }

    return 'home';
};

// The root reads a header on `/locale`, which keeps that page whole.
export const App = component(
    (html) => html`
        <main>
            <h1>${locationEffect(({ value }) => value.pathname)}</h1>
            <span class="render">${nextRender()}</span>
            ${locationEffect(({ value }) =>
                value.pathname === '/locale'
                    ? `locale: ${visit().header('accept-language') ?? 'none'}`
                    : pageFor(value.pathname)
            )}
        </main>
    `,
    { name: 'App' }
);
