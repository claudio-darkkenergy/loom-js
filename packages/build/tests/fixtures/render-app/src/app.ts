// Pages that read different things, so each selects a different mode.
import {
    activity,
    component,
    locationEffect,
    resource,
    visit
} from '@loom-js/core';

import { nextRender } from './renders';

const AccountMenu = component(
    (html) => html`
        <nav>${visit().cookie('session') ? 'signed in' : 'guest'}</nav>
    `,
    { name: 'AccountMenu' }
);

const LocaleSwitch = component(
    (html) => html`
        <p>locale: ${visit().header('accept-language') ?? 'none'}</p>
    `,
    { name: 'LocaleSwitch' }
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

const pageFor = (pathname: string) => {
    if (pathname === '/account') {
        return AccountMenu();
    }

    if (pathname === '/locale') {
        return LocaleSwitch();
    }

    if (pathname.startsWith('/docs/')) {
        return TopicBody({ slug: pathname.slice('/docs/'.length) });
    }

    return 'home';
};

export const App = component(
    (html) => html`
        <main>
            <h1>${locationEffect(({ value }) => value.pathname)}</h1>
            <span class="render">${nextRender()}</span>
            ${locationEffect(({ value }) => pageFor(value.pathname))}
        </main>
    `
);
