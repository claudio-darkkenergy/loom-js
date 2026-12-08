import { component, route } from '@loom-js/core';
import { PinkButton } from '@loom-js/pink';

export interface RouteButtonProps {
    children: string;
    href: string;
    isBig?: boolean;
}

/**
 * A link-styled Pink button that navigates through the router. Its props are
 * plain JSON and it binds `route` itself, so it can hydrate as an island.
 */
export const RouteButton = component<RouteButtonProps>(
    (html, { children, href, isBig }) => html`
        <${PinkButton} href=${href} isBig=${isBig} onClick=${route}>${children}</>
    `
);
