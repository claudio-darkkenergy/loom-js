import { renderPage } from '@loom-js/core/server';

import { App } from './app';

type ServerRenderable = Parameters<typeof renderPage>[0];

export const prerenderRoute = (
    url: string,
    window: object,
    request: Request,
    options?: { holes: boolean; islands: boolean }
) =>
    renderPage(App() as unknown as ServerRenderable, {
        ...options,
        request,
        url,
        window
    });
