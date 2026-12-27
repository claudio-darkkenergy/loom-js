// Content versions for reactive responses: a hash of the resource values a
// render read, so equal content has an equal version in every render and
// build. Pure, so the server handler bundles it.
import { hash } from './hash';

/** The response header that carries a reactive response's version. */
export const VERSION_HEADER = 'loom-version';

// JSON with object keys sorted, so key order never changes a version.
const canonical = (value: unknown): string => {
    if (Array.isArray(value)) {
        return `[${value.map(canonical).join(',')}]`;
    }

    if (value && typeof value === 'object') {
        return `{${Object.keys(value)
            .sort()
            .map(
                (key) =>
                    `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`
            )
            .join(',')}}`;
    }

    return JSON.stringify(value ?? null);
};

/**
 * The version of a render's content: a hash of the values its state holds
 * for the keys it read. Keys outside `keys` and the envelope's other fields
 * don't count.
 * @param stateJson The render's dehydrated state envelope.
 * @param keys The resource keys the response covers.
 */
export const contentVersion = (stateJson: string, keys: Iterable<string>) => {
    let state: Record<string, unknown> = {};

    try {
        state =
            (JSON.parse(stateJson) as { state?: Record<string, unknown> })
                .state ?? {};
    } catch {
        return `v-${hash(stateJson)}`;
    }

    const entries = Array.from(new Set(keys))
        .sort()
        .map((key) => [key, state[key] ?? null]);

    return `v-${hash(canonical(entries))}`;
};

/**
 * Writes the version into a page's head, where the client reads it before
 * hydrating.
 * @param html The rendered page.
 * @param version Its content version.
 */
export const withVersionMeta = (html: string, version: string) =>
    html.replace(
        '</head>',
        `<meta name="${VERSION_HEADER}" content="${version}"></head>`
    );
