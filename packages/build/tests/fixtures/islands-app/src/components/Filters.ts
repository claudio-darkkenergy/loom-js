// Siblings sharing an activity: both lift into the layout that owns it.
import { activity, component } from '@loom-js/core';

type Query = ReturnType<typeof activity<string>>;

export const FilterBar = component<{ query: Query }>(
    (html, { query }) => html`
        <input $input=${() => query.update('x')} />
    `
);

export const ResultsList = component<{ query: Query }>(
    (html, { query }) => html`
        <ul>
            ${query.effect(({ value }) => value)}
        </ul>
    `
);

export const FilterLayout = component((html, { own }) => {
    const query = own(() => activity(''));

    return html`
        <section>${FilterBar({ query })}${ResultsList({ query })}</section>
    `;
});
