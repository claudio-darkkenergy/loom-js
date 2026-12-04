import { component } from '@loom-js/core';

export const ThemeToggle = component<{ initial: string }>(
    (html, { initial }) => html`
        <button class="theme" $click=${() => {}}>${initial}</button>
    `
);
