import { component, lazyImport } from '@loom-js/core';

import { docsSearchToggle } from '@/app/logic/activity/toggles';
import { useSearchShortcut } from '@/app/logic/hooks';

// Starts loading on the first open only; cached for the window after. The
// importer resolves the component itself, as the lazy-import idiom goes.
const docsSearch = () =>
    lazyImport(
        'docs-search',
        async () => (await import('./DocsSearch')).DocsSearch
    );

/**
 * Mounts the docs search palette on first open and keeps it mounted after,
 * so later opens are instant and every close runs through the dialog's own
 * `close()`, and owns the Cmd/Ctrl+K shortcut. Until the first open its box
 * is empty — the prerender never opens it, so the palette, ranker and index
 * stay out of every route's bundle. The box gives island pages a range to
 * hydrate.
 */
export const DocsSearchHost = component((html, hooks) => {
    let hasOpened = false;

    useSearchShortcut(hooks);

    return html`
        <div>
            ${docsSearchToggle.effect(({ value: isOpen }) => {
                hasOpened ||= isOpen;

                if (!hasOpened) {
                    return;
                }

                return docsSearch().effect(({ value: DocsSearch }) =>
                    DocsSearch?.({ isOpen })
                );
            })}
        </div>
    `;
});
