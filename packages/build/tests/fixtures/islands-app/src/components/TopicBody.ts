// Static content: renders data through an owned activity, so it ships no JS.
import { activity, component, resource } from '@loom-js/core';

export const TopicBody = component((html, { onCreated, own }) => {
    const topic = own(() =>
        activity('', async ({ update }) => {
            update(await resource('page:a', async () => 'TOPIC_BODY_MARKER'));
        })
    );

    onCreated(() => topic.update(''));

    return html`
        <article>${topic.effect(({ value }) => value)}</article>
    `;
});
