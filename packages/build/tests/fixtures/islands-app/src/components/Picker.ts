// A callback prop: the picker lifts into the chooser that passes it.
import { component } from '@loom-js/core';

export const Picker = component<{ onSelect: () => void }>(
    (html, { onSelect }) => html`
        <button class="pick" $click=${onSelect}>Pick</button>
    `
);

export const Chooser = component(
    (html) => html`
        <div>${Picker({ onSelect: () => {} })}</div>
    `
);
