// Lazily imported from the `/docs` route page, with its own CSS module.
import { component } from '@loom-js/core';

import styles from './panel.module.css';

export const Panel = component(
    (html) => html`
        <section class=${styles.panel}>panel</section>
    `
);
