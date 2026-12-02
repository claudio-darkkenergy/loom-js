// Loaded only through `import()`; its CSS module is imported by nothing else.
import { component } from '@loom-js/core';

import styles from './widget.module.css';

export const Widget = component(
    (html) => html`
        <aside class=${styles.widget}>widget</aside>
    `
);
