// Static content: renders data through an owned activity, so it ships no JS.
import { activity, component, resource } from '@loom-js/core';

import styles from './topic-body.module.css';

export const TopicBody = component((html, { onCreated, own }) => {
    const topic = own(() =>
        activity('', async ({ update }) => {
            update(await resource('page:a', async () => 'TOPIC_BODY_MARKER'));
        })
    );

    onCreated(() => topic.update(''));

    return html`
        <article class=${styles.body}>
            ${topic.effect(({ value }) => value)}
            <a class="to-app" href="/app">app</a>
        </article>
    `;
});
