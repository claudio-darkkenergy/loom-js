// The `routes` of `config.json`, in `loom serve`'s order: public files, then
// the function for what renders on request, then the root shell.
import type { AdapterContext } from '@loom-js/build';

/** The function's name under `functions/`, and the path routes send to it. */
export const FUNCTION_NAME = '_loom';

/** One entry of the Build Output API's `routes`. */
export interface VercelRoute {
    continue?: true;
    dest?: string;
    handle?: 'filesystem';
    headers?: Record<string, string>;
    src?: string;
}

export interface RoutesInput extends Pick<
    AdapterContext,
    'fallbackShell' | 'files'
> {
    /** Whether the output has a function. */
    hasFunction: boolean;
    manifest?: {
        files?: Record<string, unknown>;
        patterns: Record<string, { mode: string }>;
        routes: Record<string, { mode: string }>;
    };
}

const IMMUTABLE = 'public, max-age=31536000, immutable';
// Vercel rejects a longer `src`; the slack covers the text around a group.
const MAX_GROUP_LENGTH = 4000;

const escapePath = (path: string) =>
    path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Joins escaped paths into as few `a|b|c` groups as the length limit allows,
// so a large site doesn't need a route per page.
const groupPaths = (paths: string[]) => {
    const groups: string[] = [];

    for (const path of paths.map(escapePath)) {
        const last = groups.at(-1);

        if (
            last !== undefined &&
            last.length + path.length < MAX_GROUP_LENGTH
        ) {
            groups[groups.length - 1] = `${last}|${path}`;
        } else {
            groups.push(path);
        }
    }

    return groups;
};

const rendersOnRequest = (mode: string) =>
    mode === 'server' || mode === 'reactive';

// `/docs/*` covers `/docs` and everything below it, as `render.routes` does.
const patternSource = (pattern: string) =>
    pattern.endsWith('/*')
        ? `^${escapePath(pattern.slice(0, -2))}(?:/.*)?$`
        : `^${escapePath(pattern)}/?$`;

/**
 * The routes for a build.
 * @param input The build's files, shell and manifest.
 */
export const vercelRoutes = ({
    fallbackShell,
    files,
    hasFunction,
    manifest
}: RoutesInput): VercelRoute[] => {
    const shell = `/${fallbackShell}`;
    const functionPath = `/${FUNCTION_NAME}`;
    const destinationOf = (mode: string) =>
        rendersOnRequest(mode) ? functionPath : shell;
    const {
        files: reactiveFiles = {},
        patterns = {},
        routes = {}
    } = manifest ?? {};
    // Static routes are files, so they never get this far. Reactive files
    // are rendered on request.
    const pathsGoingTo = (destination: string) => [
        ...Object.entries(routes)
            .filter(
                ([, { mode }]) =>
                    mode !== 'static' && destinationOf(mode) === destination
            )
            .map(([route]) => route),
        ...(destination === functionPath ? Object.keys(reactiveFiles) : [])
    ];
    const exactRoutes = (destination: string) =>
        groupPaths(pathsGoingTo(destination)).map((group) => ({
            dest: destination,
            src: `^(?:${group})/?$`
        }));

    return [
        ...groupPaths(
            files.filter(({ immutable }) => immutable).map(({ path }) => path)
        ).map((group) => ({
            continue: true as const,
            headers: { 'cache-control': IMMUTABLE },
            src: `^/(?:${group})$`
        })),
        { handle: 'filesystem' },
        ...(hasFunction
            ? [
                  {
                      dest: functionPath,
                      src: '^/_loom/(?:changes|fragment)/.*$'
                  },
                  ...exactRoutes(functionPath),
                  ...exactRoutes(shell),
                  ...Object.entries(patterns)
                      .sort(([left], [right]) => right.length - left.length)
                      .map(([pattern, { mode }]) => ({
                          dest: destinationOf(mode),
                          src: patternSource(pattern)
                      }))
              ]
            : []),
        { dest: shell, src: '^/.*$' }
    ];
};
