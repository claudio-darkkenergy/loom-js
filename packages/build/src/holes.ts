// Holes on the build side: fragment URLs, cache classes, the stitch syntax a
// shell's include markers are written in, and state trimming. Pure, so the
// server handler bundles the same rules.
import {
    HOLE_END_PREFIX,
    HOLE_START_PREFIX,
    INCLUDE_END,
    INCLUDE_START_PREFIX,
    holeStateScript
} from '@loom-js/core/server';

import type { RenderHole, StitchMode } from './config';

export const FRAGMENT_PREFIX = '/_loom/fragment/';

/** `private` when a hole read a header or cookie, `shared` otherwise. */
export type HoleClass = 'private' | 'shared';

/** More holes than this on one route are flagged in the report. */
export const MAX_QUIET_HOLES = 8;

/** A hole's cache class, from the visit reads made inside it. */
export const classOf = ({ visit }: Pick<RenderHole, 'visit'>): HoleClass =>
    visit.some(({ name }) => /^(header|cookie):/.test(name))
        ? 'private'
        : 'shared';

/**
 * A hole's fragment URL: `/_loom/fragment/<class>/<id><page path>`, keeping
 * the page's query string.
 */
export const fragmentUrl = (
    holeClass: HoleClass,
    id: string,
    pagePath: string,
    search = ''
) => `${FRAGMENT_PREFIX}${holeClass}/${id}${encodeURI(pagePath)}${search}`;

/** Parses a fragment URL's path, or `undefined` when it isn't one. */
export const parseFragmentPath = (pathname: string) => {
    const match =
        /^\/_loom\/fragment\/(private|shared)\/([A-Za-z0-9_-]+)(\/.*)?$/.exec(
            pathname
        );

    return match
        ? {
              holeClass: match[1] as HoleClass,
              id: match[2]!,
              pagePath: match[3] || '/'
          }
        : undefined;
};

const escapeRegExp = (text: string) =>
    text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

const holePattern = (id: string) =>
    new RegExp(
        `<!--${escapeRegExp(HOLE_START_PREFIX)}${escapeRegExp(id)}-->([\\s\\S]*?)<!--${escapeRegExp(HOLE_END_PREFIX)}${escapeRegExp(id)}-->`
    );

/** A hole's markup, from `renderPage({ holes: true })` output. */
export const extractHole = (html: string, id: string) =>
    holePattern(id).exec(html)?.[1];

/** One include marker in the given stitch syntax. */
export const includeMarker = (
    mode: StitchMode,
    url: string,
    id: string,
    fallback: string
) => {
    switch (mode) {
        case 'ssi':
            return `<!--# block name="${id}" -->${fallback}<!--# endblock --><!--# include virtual="${url}" stub="${id}" -->`;
        case 'esi':
            return `<esi:include src="${url}" onerror="continue"/><esi:remove>${fallback}</esi:remove>`;
        default:
            return `<!--${INCLUDE_START_PREFIX}${url}-->${fallback}<!--${INCLUDE_END}-->`;
    }
};

/**
 * Replaces each hole's boundary comments with an include marker that wraps
 * the hole's anonymous markup as fallback.
 * @param html Marked markup from `renderPage({ holes: true })`.
 * @param holes The render's holes.
 * @param mode The stitch syntax.
 * @param pagePath The page's path.
 * @param search The page's query string, kept on fragment URLs.
 */
export const stitchShell = (
    html: string,
    holes: RenderHole[],
    mode: StitchMode,
    pagePath: string,
    search = ''
) =>
    holes.reduce(
        (shell, hole) =>
            shell.replace(holePattern(hole.id), (_match, fallback: string) =>
                includeMarker(
                    mode,
                    fragmentUrl(classOf(hole), hole.id, pagePath, search),
                    hole.id,
                    fallback
                )
            ),
        html
    );

// The escaping `serializeState` applies, so trimmed state stays script-safe.
const escapeState = (json: string) =>
    json
        .replace(/</g, '\\u003c')
        .replace(/\u2028/g, '\\u2028')
        .replace(/\u2029/g, '\\u2029');

/**
 * Keeps only `keys` in a serialized state envelope. A payload that isn't an
 * envelope is returned unchanged.
 */
export const trimState = (stateJson: string, keys: Iterable<string>) => {
    let envelope: { __loom?: unknown; state?: Record<string, unknown> };

    try {
        envelope = JSON.parse(stateJson) as typeof envelope;
    } catch {
        return stateJson;
    }

    if (!envelope.state || typeof envelope.state !== 'object') {
        return stateJson;
    }

    const kept = new Set(keys);

    return escapeState(
        JSON.stringify({
            ...envelope,
            state: Object.fromEntries(
                Object.entries(envelope.state).filter(([key]) => kept.has(key))
            )
        })
    );
};

/** A fragment response body: the hole's markup, then its state script. */
export const fragmentBody = (markup: string, stateJson: string) =>
    `${markup}${holeStateScript(stateJson)}`;
