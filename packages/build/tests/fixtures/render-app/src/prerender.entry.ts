import { renderPage } from '@loom-js/core/server';

import { App } from './app';

// The server entry's d.ts duplicates core's shared types, so the same
// runtime `ContextFunction` fails to type-check across the two bundles.
type ServerRenderable = Parameters<typeof renderPage>[0];

let setupRuns = 0;

export const markSetup = () => {
    setupRuns++;
};

export const setupCount = () => setupRuns;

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

// Two sources that converge on `nav:docs`.
export const changeSources = {
    cms: async (request: Request) =>
        ((await request.json()) as { keys: string[] }).keys,
    shop: async () => ['nav:docs', 'product:7']
};
