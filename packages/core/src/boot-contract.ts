// The shell ↔ boot contract: one module names the slots a shell template
// emits, a prerender injector fills, and the client boot reads, so the three
// can't drift apart. The ids and slot markup ship with the browser entry (the
// boot reads them); `injectPrerender` ships with the server entry.

/**
 * The id of the shell-owned app root element. Namespaced because a bare
 * `#app` collides with app-targeted CSS rules.
 */
export const APP_ROOT_ID = 'loom-app';

/**
 * The id of the state script element — it carries a prerendered route's
 * dehydrated resource payload, and stays empty in dev/fallback shells.
 */
export const STATE_SCRIPT_ID = 'loom-state';

/**
 * The empty app-root slot exactly as a shell template emits it. The
 * prerender injector fills it by replacing this literal string.
 */
export const appRootSlot = `<div id="${APP_ROOT_ID}" style="height: 100%"></div>`;

/**
 * The empty state-script slot exactly as a shell template emits it. The
 * prerender injector fills it by replacing this literal string.
 */
export const stateScriptSlot = `<script id="${STATE_SCRIPT_ID}" type="application/json"></script>`;

export interface PrerenderPayload {
    /** The route's rendered markup, from `renderToString`. */
    appHtml: string;
    /** The route's dehydrated state, from `serializeState`. */
    stateJson: string;
}

/**
 * Fills a shell's boot slots with a prerendered route's markup and state.
 * Throws when a slot is missing, so a drifted shell fails the build instead
 * of shipping an empty page.
 */
export const injectPrerender = (
    shellHtml: string,
    { appHtml, stateJson }: PrerenderPayload
) => {
    if (
        !shellHtml.includes(appRootSlot) ||
        !shellHtml.includes(stateScriptSlot)
    ) {
        throw new Error(
            '[prerender] shell is missing a boot slot — the html template and boot contract have drifted.'
        );
    }

    // Function replacements, since the payloads may contain `$` sequences
    // that `String.replace` would otherwise interpret.
    return shellHtml
        .replace(
            appRootSlot,
            () =>
                `<div id="${APP_ROOT_ID}" style="height: 100%">${appHtml}</div>`
        )
        .replace(
            stateScriptSlot,
            () =>
                `<script id="${STATE_SCRIPT_ID}" type="application/json">${stateJson}</script>`
        );
};

// Holes: a server render marks each hole with a comment pair; the build turns
// each pair into an include marker whose content is the anonymous fallback;
// a fragment response ends with a hole-state script the client primes from.

/** Opens a hole's markup in `renderPage({ holes: true })` output: `<!--loom-hole:<id>-->`. */
export const HOLE_START_PREFIX = 'loom-hole:';

/** Closes a hole's markup: `<!--/loom-hole:<id>-->`. */
export const HOLE_END_PREFIX = '/loom-hole:';

/** Opens a client-stitched include: `<!--loom-include:<fragment url>-->`, then the fallback. */
export const INCLUDE_START_PREFIX = 'loom-include:';

/** Closes a client-stitched include: `<!--/loom-include-->`. */
export const INCLUDE_END = '/loom-include';

/** Marks a script carrying one hole's dehydrated state. */
export const HOLE_STATE_ATTRIBUTE = 'data-loom-hole-state';

/**
 * The hole-state script a fragment response ends with.
 * @param stateJson The hole's state, serialized with `serializeState`.
 */
export const holeStateScript = (stateJson: string) =>
    `<script type="application/json" ${HOLE_STATE_ATTRIBUTE}>${stateJson}</script>`;

// Islands: a server render marks each island with a comment pair whose opening
// comment carries the island's source key and serialized props; adopted
// `children` placements get their own pair inside it.

/** Opens an island: `<!--loom-island:<id> <source key> <props json>-->`. */
export const ISLAND_START_PREFIX = 'loom-island:';

/** Closes an island: `<!--/loom-island:<id>-->`. */
export const ISLAND_END_PREFIX = '/loom-island:';

/** Opens an adopted child: `<!--loom-children:<island id>:<index>-->`. */
export const CHILDREN_START_PREFIX = 'loom-children:';

/** Closes an adopted child: `<!--/loom-children:<island id>:<index>-->`. */
export const CHILDREN_END_PREFIX = '/loom-children:';

/** The key of a serialized prop placeholder for adopted child `n`: `{ "$loomChild": n }`. */
export const CHILD_PLACEHOLDER = '$loomChild';
