// Runs a `.vercel/output` directory in process, with only the routing rules
// the adapter emits: header routes that continue, the filesystem, rewrites.
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const TYPES = {
    '.css': 'text/css',
    '.html': 'text/html',
    '.js': 'text/javascript'
};

/** A fetch function answering as a deployment of `outputDir` would. */
export const createOutputRouter = async (outputDir) => {
    const { routes } = JSON.parse(
        await readFile(path.join(outputDir, 'config.json'), 'utf8')
    );
    const fileAt = async (pathname) => {
        const base = path.join(outputDir, 'static', pathname);

        for (const file of [base, path.join(base, 'index.html')]) {
            if ((await stat(file).catch(() => undefined))?.isFile()) {
                return file;
            }
        }

        return undefined;
    };
    const functionAt = async (pathname) => {
        const file = path.join(
            outputDir,
            `functions${pathname}.func/index.mjs`
        );

        return (await stat(file).catch(() => undefined))
            ? (await import(pathToFileURL(file).href)).default
            : undefined;
    };

    return async (request) => {
        const { pathname } = new URL(request.url);
        const headers = {};
        const answer = async (target) => {
            const file = await fileAt(target);

            if (file) {
                return new Response(await readFile(file), {
                    headers: {
                        'content-type':
                            TYPES[path.extname(file)] ??
                            'application/octet-stream',
                        ...headers
                    }
                });
            }

            return (await functionAt(target))?.fetch(request);
        };

        for (const route of routes) {
            if (route.handle === 'filesystem') {
                const response = await answer(pathname);

                if (response) {
                    return response;
                }
            } else if (new RegExp(route.src).test(pathname)) {
                Object.assign(headers, route.headers);

                if (!route.continue) {
                    return answer(route.dest);
                }
            }
        }

        throw new Error(`no route for ${pathname}`);
    };
};
