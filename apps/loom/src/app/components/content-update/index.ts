import { component, el } from '@loom-js/core';
import { PinkAlert, PinkButton } from '@loom-js/pink';

import { contentUpdate } from '@/app/logic/activity/content-update';
import { dismissUpdate } from '@/app/logic/content-update-notice';

const dismiss = () =>
    contentUpdate.update(dismissUpdate(contentUpdate.value()));

const UpdateAlert = () =>
    PinkAlert({
        buttons: PinkButton({
            children: 'Reload',
            className: 'is-small',
            isText: true,
            onClick: () => location.reload()
        }),
        children: 'Reload to see the latest version.',
        dismissLabel: 'Dismiss',
        onDismiss: dismiss,
        state: 'info',
        title: 'This page has been updated.',
        titleIs: el('h2'),
        type: 'sticky'
    });

/**
 * Tells the visitor that the page they're reading has a newer version, with
 * a reload button. It never changes the page. The live region is always in
 * the page, so screen readers announce the alert when it appears.
 */
export const ContentUpdateNotice = component(
    (html) => html`
        <div
            aria-live="polite"
            role="status"
            style="position: fixed; inset-block-end: 1rem; inset-inline-end: 1rem; z-index: 10"
        >
            ${contentUpdate.effect(({ value }) =>
                value.version ? UpdateAlert() : undefined
            )}
        </div>
    `
);
