// Islands on the build side: hydration-mode selection, island-route shells,
// document routes and trimmed state. Pure, so the server handler bundles the
// same rules.
import type {
    HydrationMode,
    PrerenderOutput,
    ResolvedConfig,
    StitchMode
} from './config';
import { matchRule } from './render-modes';

/** The islands entry's output name. */
export const ISLANDS_ENTRY_NAME = 'static/js/islands';

/** The islands entry's public path. */
export const ISLANDS_ENTRY_PATH = `/${ISLANDS_ENTRY_NAME}.js`;

/** The shell global listing the routes the router loads as documents. */
export const DOCUMENT_ROUTES_GLOBAL = '__DOCUMENT_ROUTES__';

/** The shell global naming the app entry an island page upgrades to. */
export const APP_ENTRY_GLOBAL = '__APP_ENTRY__';

/** One route's hydration selection. */
export interface HydrationSelection {
    mode: HydrationMode;
    reason: string;
    source: 'auto' | 'explicit';
}

/**
 * Selects a rendered route's hydration mode from its probe. `islands` with
 * none to hydrate ships no script, so holes the browser stitches need `app`.
 * An explicit `islands` route that can't hydrate that way fails, naming the
 * route and why.
 * @param output The probe, with the holes the page is written with.
 * @param stitch How the page's holes are filled.
 */
export const selectHydration = (
    route: string,
    output: Pick<PrerenderOutput, 'interactiveRoot' | 'islands'> & {
        holes?: { id: string }[];
    },
    hydrate: ResolvedConfig['render']['hydrate'],
    stitch: StitchMode = 'client'
): HydrationSelection => {
    const rule = matchRule(route, hydrate.routes);
    const explicit =
        rule?.mode ?? (hydrate.mode === 'auto' ? undefined : hydrate.mode);
    const reasonOfExplicit = rule
        ? `rule ${rule.pattern}`
        : 'render.hydrate.mode';

    if (explicit === 'app') {
        return { mode: 'app', reason: reasonOfExplicit, source: 'explicit' };
    }

    if (!output.islands) {
        if (explicit) {
            throw new Error(
                `[loom] ${route} is set to hydrate as islands (${reasonOfExplicit}), but \`prerenderRoute\` doesn't pass its options to \`renderPage\`.`
            );
        }

        return {
            mode: 'app',
            reason: '`prerenderRoute` does not forward `islands`',
            source: 'auto'
        };
    }

    if (output.interactiveRoot) {
        const { component, signals } = output.interactiveRoot;

        if (explicit) {
            throw new Error(
                `[loom] ${route} is set to hydrate as islands (${reasonOfExplicit}), but its root component ${component} is interactive: ${signals.join(', ')}. Move that behavior into a child component, or hydrate the route as the app.`
            );
        }

        return {
            mode: 'app',
            reason: `root ${component}: ${signals.join(', ')}`,
            source: 'auto'
        };
    }

    const holeCount = output.holes?.length ?? 0;

    if (holeCount && !output.islands.length && stitch === 'client') {
        if (explicit) {
            throw new Error(
                `[loom] ${route} is set to hydrate as islands (${reasonOfExplicit}), but it has no islands, so nothing would stitch its ${holeCount} hole(s) in the browser. Set the route to 'app' in \`render.hydrate.routes\`, set \`render.stitch\` to 'ssi' or 'esi', or give the page an island.`
            );
        }

        return {
            mode: 'app',
            reason: `${holeCount} hole(s) stitched in the browser`,
            source: 'auto'
        };
    }

    return {
        mode: 'islands',
        reason: explicit
            ? reasonOfExplicit
            : output.islands.length
              ? `${output.islands.length} island(s), static root`
              : 'nothing interactive',
        source: explicit ? 'explicit' : 'auto'
    };
};

const MODULE_SCRIPT =
    /^[ \t]*<script defer src="[^"]+" type="module"><\/script>\r?\n?/gm;

/**
 * An island route's shell: the app's module scripts removed, and the islands
 * entry scripted when the page has islands. Stylesheets stay.
 */
export const toIslandShell = (shellHtml: string, hasIslands: boolean) => {
    const stripped = shellHtml.replace(MODULE_SCRIPT, '');

    return hasIslands
        ? stripped.replace(
              '</head>',
              () =>
                  `    <script defer src="${ISLANDS_ENTRY_PATH}" type="module"></script>\n</head>`
          )
        : stripped;
};

const globalScript = (name: string) =>
    new RegExp(`^[ \\t]*<script>window\\.${name} = .*?</script>\\r?\\n?`, 'm');

const globalTag = (name: string, value: unknown) =>
    `    <script>window.${name} = ${JSON.stringify(value).replace(/</g, '\\u003c')}</script>\n`;

/**
 * Writes (or rewrites) a shell's document-routes global, and the app entry
 * global when island pages upgrade to the app.
 */
export const withDocumentRoutes = (
    shellHtml: string,
    routes: string[],
    appEntry?: string
) =>
    shellHtml
        .replace(globalScript(DOCUMENT_ROUTES_GLOBAL), '')
        .replace(globalScript(APP_ENTRY_GLOBAL), '')
        .replace(
            '</head>',
            () =>
                globalTag(DOCUMENT_ROUTES_GLOBAL, routes) +
                (appEntry ? globalTag(APP_ENTRY_GLOBAL, appEntry) : '') +
                '</head>'
        );

/**
 * The resources an island route's state carries: those read inside its
 * islands that the shell itself delivers (reads outside holes; a hole's
 * fragment carries its own).
 */
export const islandStateKeys = (
    islands: { resources: string[] }[],
    shellKeys: Iterable<string>
) => {
    const delivered = new Set(shellKeys);

    return Array.from(
        new Set(islands.flatMap(({ resources }) => resources))
    ).filter((key) => delivered.has(key));
};

const SCRIPT_SRC =
    /^[ \t]*<script defer src="\/([^"]+)" type="module"><\/script>\r?\n?/gm;

/**
 * Drops module scripts an app shell lists but the app entry never imports:
 * chunks shared only by the islands and prerender entries.
 * @param shellHtml The shell.
 * @param appFiles The app entry's static closure, as paths from `outDir`.
 */
export const pruneAppScripts = (shellHtml: string, appFiles: string[]) => {
    const kept = new Set(appFiles);

    return shellHtml.replace(SCRIPT_SRC, (tag, file: string) =>
        kept.has(file) ? tag : ''
    );
};
