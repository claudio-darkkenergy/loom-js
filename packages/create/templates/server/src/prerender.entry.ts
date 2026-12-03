// The server module: built next to the client so markup and state match the
// shipped app. `loom build` calls `prerenderRoute` once per route.

import { renderPage } from '@loom-js/core/server';

import { App } from './app';

export { routes } from './routes';

// The server entry's types duplicate core's, so the same runtime value needs
// a cast at this one boundary.
type ServerRenderable = Parameters<typeof renderPage>[0];

/**
 * Renders one route: its markup, the state the client primes from, and what
 * it read, which `loom build` uses to choose the route's render mode.
 * `options` asks for holes: subtrees that vary per visit, served apart.
 */
export const prerenderRoute = (
    url: string,
    window: object,
    request: Request,
    options?: { holes: boolean }
) =>
    renderPage(App() as unknown as ServerRenderable, {
        ...options,
        request,
        url,
        window
    });
