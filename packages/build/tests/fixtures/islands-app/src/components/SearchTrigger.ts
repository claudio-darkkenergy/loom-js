import { component } from '@loom-js/core';

export const SearchTrigger = component(
    (html) => html`
        <button class="search" $click=${() => {}}>Search</button>
    `
);
