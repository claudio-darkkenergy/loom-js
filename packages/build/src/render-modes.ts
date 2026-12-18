// Render-mode selection: which of the four modes each path gets, from the
// `render` config and what the route's probe render read. Pure functions, no
// Node imports, so the server handler bundles the same matching.
import type {
    RenderDependencies,
    RenderMode,
    RenderOptions,
    ResolvedConfig,
    StitchMode,
    VisitDependency
} from './config';

export const STITCH_MODES: readonly StitchMode[] = ['client', 'ssi', 'esi'];

export const RENDER_MODES: readonly RenderMode[] = [
    'static',
    'reactive',
    'server',
    'client'
];

/** Whether a mode or rule was chosen by the build or set in the config. */
export type ModeSource = 'auto' | 'explicit';

/** One route's selection. */
export interface ModeSelection {
    mode: RenderMode;
    /** Why: the reads behind an automatic choice, or the matching rule. */
    reason: string;
    source: ModeSource;
}

const isRenderMode = (mode: unknown): mode is RenderMode =>
    RENDER_MODES.includes(mode as RenderMode);

/**
 * Fills the `render` defaults and rejects unknown modes, naming the pattern.
 * @param render The config's `render` section.
 * @returns The resolved section.
 */
export const validateRenderOptions = (
    render: RenderOptions = {}
): ResolvedConfig['render'] => {
    const {
        hydrate = {},
        mode = 'auto',
        routes = {},
        stitch = 'client'
    } = render;
    const hydrateMode = hydrate.mode ?? 'auto';

    if (!['auto', 'app', 'islands'].includes(hydrateMode)) {
        throw new Error(
            `[loom] unknown render.hydrate.mode ${JSON.stringify(hydrateMode)} — use "auto", "app" or "islands".`
        );
    }

    const navigation = hydrate.navigation ?? 'upgrade';

    if (navigation !== 'upgrade' && navigation !== 'document') {
        throw new Error(
            `[loom] unknown render.hydrate.navigation ${JSON.stringify(navigation)} — use "upgrade" or "document".`
        );
    }

    const upgradeBudgetKb = hydrate.upgradeBudgetKb ?? 20;

    if (
        typeof upgradeBudgetKb !== 'number' ||
        !Number.isFinite(upgradeBudgetKb) ||
        upgradeBudgetKb < 0
    ) {
        throw new Error(
            `[loom] render.hydrate.upgradeBudgetKb must be a number of KB, 0 or more; got ${JSON.stringify(upgradeBudgetKb)}.`
        );
    }

    for (const [pattern, routeMode] of Object.entries(hydrate.routes ?? {})) {
        if (routeMode !== 'app' && routeMode !== 'islands') {
            throw new Error(
                `[loom] render.hydrate.routes "${pattern}" has unknown mode ${JSON.stringify(routeMode)} — use "app" or "islands".`
            );
        }
    }

    if (!STITCH_MODES.includes(stitch)) {
        throw new Error(
            `[loom] unknown render.stitch ${JSON.stringify(stitch)} — use ${STITCH_MODES.map((name) => `"${name}"`).join(', ')}.`
        );
    }

    if (mode !== 'auto' && !isRenderMode(mode)) {
        throw new Error(
            `[loom] unknown render mode ${JSON.stringify(mode)} — use "auto", ${RENDER_MODES.map((name) => `"${name}"`).join(', ')}.`
        );
    }

    for (const [pattern, ruleMode] of Object.entries(routes)) {
        if (!pattern.startsWith('/')) {
            throw new Error(
                `[loom] render.routes pattern "${pattern}" must start with "/".`
            );
        }

        if (!isRenderMode(ruleMode)) {
            throw new Error(
                `[loom] render.routes "${pattern}" has unknown mode ${JSON.stringify(ruleMode)} — use ${RENDER_MODES.map((name) => `"${name}"`).join(', ')}.`
            );
        }
    }

    return {
        hydrate: {
            mode: hydrateMode,
            navigation,
            routes: hydrate.routes ?? {},
            setup: hydrate.setup,
            upgradeBudgetKb
        },
        mode,
        routes,
        stitch
    };
};

/**
 * Whether `pattern` matches `path`: an exact path, or a prefix ending in `/*`
 * that matches the prefix itself and every path below it.
 */
export const patternMatches = (pattern: string, path: string) => {
    if (!pattern.endsWith('/*')) {
        return pattern === path;
    }

    const prefix = pattern.slice(0, -2);

    return !prefix || path === prefix || path.startsWith(`${prefix}/`);
};

/**
 * The longest `render.routes` pattern matching `path`.
 * @returns The pattern and its mode, or `undefined` when none matches.
 */
export const matchRule = <Mode extends string>(
    path: string,
    routes: Record<string, Mode>
): { mode: Mode; pattern: string } | undefined => {
    let best: { mode: Mode; pattern: string } | undefined;

    for (const [pattern, mode] of Object.entries(routes)) {
        if (
            patternMatches(pattern, path) &&
            (!best || pattern.length > best.pattern.length)
        ) {
            best = { mode, pattern };
        }
    }

    return best;
};

/**
 * The mode set for an enumerated route before its probe: a matching rule,
 * else a non-auto `render.mode`, else `undefined` (auto).
 */
export const explicitModeOf = (
    route: string,
    render: ResolvedConfig['render']
): { mode: RenderMode; reason: string } | undefined => {
    const rule = matchRule(route, render.routes);

    if (rule) {
        return { mode: rule.mode, reason: `rule ${rule.pattern}` };
    }

    return render.mode === 'auto'
        ? undefined
        : { mode: render.mode, reason: 'render.mode' };
};

/** `cookie:session in AccountMenu`, or the bare name when no component read it. */
export const describeVisitRead = ({ component, name }: VisitDependency) =>
    component ? `${name} in ${component}` : name;

const listKeys = (keys: string[]) =>
    keys.length > 3
        ? `${keys.slice(0, 3).join(', ')} +${keys.length - 3} more`
        : keys.join(', ');

/**
 * Selects an enumerated route's mode from its probe's dependencies outside
 * its holes. An explicit `static` or `reactive` that the probe contradicts
 * (a visit read outside every hole) fails, naming the route, each read and
 * its component.
 * @param route The route path.
 * @param dependencies What the probe read outside its holes (all of it, for
 *      a render without holes).
 * @param render The resolved `render` config.
 * @param hasChangeSources Whether the bundle exports a content source.
 */
export const selectMode = (
    route: string,
    dependencies: RenderDependencies,
    render: ResolvedConfig['render'],
    hasChangeSources: boolean
): ModeSelection => {
    const explicit = explicitModeOf(route, render);
    const visitReads = dependencies.visit.map(describeVisitRead);

    if (explicit) {
        if (
            (explicit.mode === 'static' || explicit.mode === 'reactive') &&
            visitReads.length
        ) {
            throw new Error(
                `[loom] ${route} is set to ${explicit.mode} (${explicit.reason}), but its render reads the visit: ${visitReads.join(', ')}. A ${explicit.mode} page is shared between visitors — make it server, or move the read out of the page.`
            );
        }

        return { ...explicit, source: 'explicit' };
    }

    if (visitReads.length) {
        return {
            mode: 'server',
            reason: `reads ${visitReads.join(', ')}`,
            source: 'auto'
        };
    }

    const keys = Array.from(
        new Set(dependencies.resources.map(({ key }) => key))
    );

    if (keys.length && hasChangeSources) {
        return {
            mode: 'reactive',
            reason: `reads ${listKeys(keys)}`,
            source: 'auto'
        };
    }

    return {
        mode: 'static',
        reason: keys.length
            ? 'no change sources'
            : 'reads no visit input or resources',
        source: 'auto'
    };
};

/**
 * The mode of a path no route enumerates: its longest matching rule when that
 * rule is `server` or `reactive`, else `client` (the shell fallback).
 */
export const unenumeratedModeOf = (
    path: string,
    routes: Record<string, RenderMode>
): RenderMode => {
    const rule = matchRule(path, routes);

    return rule && (rule.mode === 'server' || rule.mode === 'reactive')
        ? rule.mode
        : 'client';
};
