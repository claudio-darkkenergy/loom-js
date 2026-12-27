import {
    el,
    simple,
    type Component,
    type ComponentInputProps,
    type TemplateTagValue
} from '@loom-js/core';

import { PinkButton } from '../../elements/pink-button';
import { cn } from '../../utils/cn';

/**
 * Pink's alert types: `inline` sits within a form or body of text,
 * `standalone` stands on its own with a shadow, `action` puts its buttons
 * beside the message, `sticky` notifies about a change in system status.
 */
export type PinkAlertType = 'action' | 'inline' | 'standalone' | 'sticky';

/** The alert's color; omitted is pink's neutral default. */
export type PinkAlertState = 'danger' | 'info' | 'success' | 'warning';

export type PinkAlertProps = ComponentInputProps<{
    /** Renders in the buttons region; omitted, no region renders. */
    buttons?: TemplateTagValue;
    /** The dismiss button's accessible name. Default `'Close alert'`. */
    dismissLabel?: string;
    /** The icon's class. Default `'icon-info'`. */
    icon?: string;
    /** Renders a dismiss button, which calls this when clicked. */
    onDismiss?: () => void;
    state?: PinkAlertState;
    title?: TemplateTagValue;
    /** The title's element, e.g. `el('h2')`. Default pink's: `h4` sticky, `h6` otherwise. */
    titleIs?: Component;
    /** Default `'inline'`. */
    type?: PinkAlertType;
}>;

type AlertParts = {
    dismiss?: TemplateTagValue;
    icon: TemplateTagValue;
    message?: TemplateTagValue;
    title?: TemplateTagValue;
};

const STICKY = 'sticky';

const parts = ({
    children,
    dismissLabel = 'Close alert',
    icon = 'icon-info',
    onDismiss,
    title,
    titleIs,
    type
}: Omit<PinkAlertProps, 'buttons'>): AlertParts => {
    const prefix = type === STICKY ? 'alert-sticky' : 'alert';

    return {
        dismiss: onDismiss
            ? PinkButton({
                  attrs: { 'aria-label': dismissLabel },
                  icon: 'icon-x',
                  isOnlyIcon: true,
                  isText: true,
                  onClick: onDismiss
              })
            : undefined,
        icon: el('span')({ attrs: { 'aria-hidden': true }, className: icon }),
        message:
            children === undefined
                ? undefined
                : el('p')({
                      children,
                      className: type === STICKY ? undefined : 'alert-message'
                  }),
        title:
            title === undefined
                ? undefined
                : (titleIs ?? el(type === STICKY ? 'h4' : 'h6'))({
                      children: title,
                      className: `${prefix}-title`
                  })
    };
};

const region = (className: string, children?: TemplateTagValue) =>
    children === undefined ? undefined : el('div')({ children, className });

/**
 * Pink Design's alert in its four types and five states. `children` is the
 * message; `title`, `buttons` and the dismiss button are optional.
 *
 * ```ts
 * html`
 *     <${PinkAlert}
 *         onDismiss=${close}
 *         state="success"
 *         title="Project created"
 *         type="standalone"
 *     >
 *         Invite your team to start building.
 *     </>
 * `;
 * ```
 */
export const PinkAlert = simple<PinkAlertProps>(
    ({
        buttons,
        children,
        className,
        dismissLabel,
        icon: iconClass,
        onDismiss,
        state,
        title: titleContent,
        titleIs,
        type = 'inline',
        ...rootProps
    }) => {
        const { dismiss, icon, message, title } = parts({
            children,
            dismissLabel,
            icon: iconClass,
            onDismiss,
            title: titleContent,
            titleIs,
            type
        });
        const stateClass = state && `is-${state}`;

        if (type === STICKY) {
            return el('section')({
                ...rootProps,
                children: [
                    dismiss,
                    region('alert-sticky-image', icon),
                    region('alert-sticky-content', [title, message]),
                    region('alert-sticky-buttons u-flex', buttons)
                ],
                className: cn(className, 'alert-sticky', stateClass)
            });
        }

        const isAction = type === 'action';
        const buttonsRegion = region(
            cn('alert-buttons u-flex', {
                'u-cross-child-center u-gap-16': isAction
            }),
            buttons
        );

        return el('section')({
            ...rootProps,
            children: el('div')({
                children: [
                    dismiss,
                    icon,
                    region('alert-content', [
                        title,
                        message,
                        isAction ? undefined : buttonsRegion
                    ]),
                    isAction ? buttonsRegion : undefined
                ],
                className: 'alert-grid'
            }),
            className: cn(className, 'alert', stateClass, {
                'is-action': isAction,
                'is-standalone': type === 'standalone'
            })
        });
    }
);
