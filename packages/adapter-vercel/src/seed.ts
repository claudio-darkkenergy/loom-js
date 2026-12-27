// Seeds a deployment's cache: each enumerated reactive route becomes a
// prerender path, backed by the one function, whose fallback is the build's
// own render. The first request is served at once, and a purge re-renders.
import type { AdapterContext } from '@loom-js/build';

import { writeJson } from './json-file';
import { FUNCTION_NAME } from './routes';
import { randomBytes } from 'node:crypto';
import { mkdir, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

// The response headers a fallback is served with until its first re-render.
const SEEDED_HEADERS: [from: string, to: string][] = [
    ['content-type', 'content-type'],
    ['loom-version', 'loom-version'],
    ['cache-tag', 'vercel-cache-tag']
];

// `functions/index` answers `/`.
const functionNameOf = (route: string) =>
    route === '/' ? 'index' : route.slice(1);

/**
 * Writes a prerender path for every enumerated reactive route whose
 * build-time render is cacheable.
 * @param context What the build hands an adapter.
 * @param functionsDir The output's `functions` directory.
 */
export const seedReactiveRoutes = async (
    { manifest, render }: AdapterContext,
    functionsDir: string
) => {
    const reactive = Object.entries(manifest?.routes ?? {})
        .filter(([, { mode }]) => mode === 'reactive')
        .map(([route]) => route);

    if (!render || !reactive.length) {
        return;
    }

    // Lets Vercel's own tools fetch a fresh render; unused by loom.
    const bypassToken = randomBytes(24).toString('hex');
    const target = path.join(functionsDir, `${FUNCTION_NAME}.func`);

    for (const route of reactive) {
        const response = await render(route);

        // A render served uncached stays with the function.
        if (response.status !== 200 || !response.headers.has('cache-tag')) {
            continue;
        }

        const base = path.join(functionsDir, functionNameOf(route));
        const fallback = `${path.basename(base)}.prerender-fallback.html`;

        await mkdir(path.dirname(base), { recursive: true });
        await symlink(
            path.relative(path.dirname(base), target),
            `${base}.func`
        );
        await writeFile(
            path.join(path.dirname(base), fallback),
            await response.text()
        );
        await writeJson(`${base}.prerender-config.json`, {
            bypassToken,
            expiration: false,
            fallback,
            initialHeaders: Object.fromEntries(
                SEEDED_HEADERS.filter(([from]) =>
                    response.headers.has(from)
                ).map(([from, to]) => [to, response.headers.get(from)!])
            )
        });
    }
};
