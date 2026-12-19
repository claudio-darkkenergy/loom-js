// The `auto` hydration decision: whether a build keeps the islands its probe
// found, from gzip sizes measured in the app-only build and the islands
// build. Pure, so the rules are tested without building.
import type { HydrationMode } from './config';

/** One rendered route's figures, in gzip bytes. */
export interface DecisionRoute {
    route: string;
    mode: HydrationMode;
    source: 'auto' | 'explicit';
    /** Whether the route has islands; an island route without ships no JS. */
    hasIslands: boolean;
    /** What the route loads at boot in the islands build. */
    boot: number;
    /** What the route's app page loaded in the app-only build. */
    baseline: number;
    /**
     * For an island route with islands: the app JS its first upgrade fetches,
     * the app entry's closure minus the files it loaded at boot.
     */
    upgrade?: number;
}

export type HydrationCheckName = 'island-routes' | 'app-routes' | 'upgrade';

export interface HydrationCheck {
    name: HydrationCheckName;
    passed: boolean;
    /** The route closest to failing, or the one that failed most. */
    route?: string;
    figures?: Record<string, number>;
}

export interface HydrationDecision {
    mode: HydrationMode;
    source: 'auto';
    checks: HydrationCheck[];
}

// The route with the largest `excess`, as a check result; passed when that
// excess is within the limit.
const worstOf = (
    name: HydrationCheckName,
    routes: DecisionRoute[],
    excess: (route: DecisionRoute) => number,
    figuresOf: (route: DecisionRoute) => Record<string, number>,
    fails: (excess: number) => boolean
): HydrationCheck => {
    const worst = routes.reduce<DecisionRoute | undefined>(
        (current, route) =>
            !current || excess(route) > excess(current) ? route : current,
        undefined
    );

    return worst
        ? {
              name,
              passed: !fails(excess(worst)),
              route: worst.route,
              figures: figuresOf(worst)
          }
        : { name, passed: true };
};

export interface DecisionOptions {
    navigation: 'upgrade' | 'document';
    /** The most app JS, in gzip KB, a first upgrade may fetch. */
    upgradeBudgetKb: number;
}

/**
 * Decides whether a build keeps the islands `auto` chose: islands load less
 * JS than their app pages, app routes get no heavier, and with
 * `navigation: 'upgrade'` the app JS a first upgrade fetches fits the budget.
 * @returns `undefined` when `auto` chose no route with islands.
 */
export const decideHydration = (
    routes: DecisionRoute[],
    { navigation, upgradeBudgetKb }: DecisionOptions
): HydrationDecision | undefined => {
    const autoIslands = routes.filter(
        ({ hasIslands, mode, source }) =>
            hasIslands && mode === 'islands' && source === 'auto'
    );

    if (!autoIslands.length) {
        return undefined;
    }

    const checks = [
        worstOf(
            'island-routes',
            autoIslands,
            ({ baseline, boot }) => boot - baseline,
            ({ baseline, boot }) => ({ app: baseline, islands: boot }),
            (excess) => excess >= 0
        ),
        worstOf(
            'app-routes',
            routes.filter(({ mode }) => mode === 'app'),
            ({ baseline, boot }) => boot - baseline,
            ({ baseline, boot }) => ({ after: boot, before: baseline }),
            (excess) => excess > 0
        ),
        navigation === 'upgrade'
            ? worstOf(
                  'upgrade',
                  autoIslands.filter(({ upgrade }) => upgrade !== undefined),
                  ({ upgrade }) => upgrade!,
                  ({ upgrade }) => ({
                      budget: upgradeBudgetKb * 1024,
                      upgrade: upgrade!
                  }),
                  (upgrade) => upgrade > upgradeBudgetKb * 1024
              )
            : { name: 'upgrade' as const, passed: true }
    ];

    return {
        checks,
        mode: checks.every(({ passed }) => passed) ? 'islands' : 'app',
        source: 'auto'
    };
};

const kilobytes = (bytes = 0) => `${(bytes / 1024).toFixed(1)} KB`;

const describeCheck = ({
    figures = {},
    name,
    passed,
    route
}: HydrationCheck) => {
    if (!route) {
        return name === 'app-routes'
            ? 'no app routes'
            : name === 'upgrade'
              ? 'no island page upgrades'
              : 'no island routes';
    }

    switch (name) {
        case 'island-routes':
            return passed
                ? `island routes load less JS (closest: ${route} ${kilobytes(figures.islands)} vs ${kilobytes(figures.app)})`
                : `${route} loads ${kilobytes(figures.islands)} as islands vs ${kilobytes(figures.app)} as an app page`;
        case 'app-routes':
            return passed
                ? `app routes no heavier (closest: ${route} ${kilobytes(figures.before)} → ${kilobytes(figures.after)})`
                : `app routes load more JS in an islands build: ${route} ${kilobytes(figures.before)} → ${kilobytes(figures.after)}`;
        case 'upgrade':
            return `${route}'s first upgrade fetches ${kilobytes(figures.upgrade)} of app JS, ${passed ? 'within' : 'over'} the ${kilobytes(figures.budget)} budget`;
    }
};

/** The report line for a build's decision. */
export const describeDecision = ({ checks, mode }: HydrationDecision) => {
    const failed = checks.filter(({ passed }) => !passed);
    const listed = (failed.length ? failed : checks).map(describeCheck);

    return `> hydrate: ${mode} (auto: ${listed.join('; ')}${failed.length ? `; ${failed.length} of ${checks.length} checks failed` : ''})`;
};
