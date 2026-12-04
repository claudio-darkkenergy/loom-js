import { component } from '@loom-js/core';

export const Paragraph = component<{ text: string }>(
    (html, { text }) => html`
        <p>${text}</p>
    `
);

export const Disclosure = component(
    (html, { children }) => html`
        <details>
            <summary $click=${() => {}}>More</summary>
            ${children}
        </details>
    `
);
