// Cache tags for reactive responses: one per resource key, header-safe and
// the same in every build, so a content source and a page agree on a key's
// tag without sharing state. Pure, so the server handler bundles it.

/** Hosts cap tags per response; 64 fits the strictest common limit. */
export const MAX_TAGS = 64;

// cyrb53: a fast 53-bit string hash, stable across runtimes.
const hash = (text: string) => {
    let first = 0xdeadbeef;
    let second = 0x41c6ce57;

    for (let index = 0; index < text.length; index++) {
        const code = text.charCodeAt(index);

        first = Math.imul(first ^ code, 2654435761);
        second = Math.imul(second ^ code, 1597334677);
    }

    first =
        Math.imul(first ^ (first >>> 16), 2246822507) ^
        Math.imul(second ^ (second >>> 13), 3266489909);
    second =
        Math.imul(second ^ (second >>> 16), 2246822507) ^
        Math.imul(first ^ (first >>> 13), 3266489909);

    return (4294967296 * (2097151 & second) + (first >>> 0)).toString(36);
};

/** A resource key's tag. */
export const keyTag = (key: string) => `loom-${hash(key)}`;

/** The namespace of a key: the part before its first `:`. */
export const namespaceOf = (key: string) => {
    const separator = key.indexOf(':');

    return separator < 0 ? key : key.slice(0, separator);
};

/** A key namespace's tag. */
export const namespaceTag = (namespace: string) => `loom-ns-${hash(namespace)}`;

/** The tag every response of one build carries. */
export const buildTag = (build: string) => `loom-build-${hash(build)}`;

/**
 * The tags a reactive response carries: one per key plus the build tag, or
 * one per key namespace plus the build tag when that would exceed `MAX_TAGS`.
 * @param keys The resource keys the render read.
 * @param build The manifest's build id.
 */
export const responseTags = (keys: string[], build: string) => {
    const uniqueKeys = Array.from(new Set(keys));
    const tags =
        uniqueKeys.length + 1 > MAX_TAGS
            ? Array.from(new Set(uniqueKeys.map(namespaceOf))).map(namespaceTag)
            : uniqueKeys.map(keyTag);

    return [...tags, buildTag(build)];
};

/**
 * The tags a change to `keys` purges: each key's tag and its namespace tag,
 * so responses that collapsed to namespaces are purged too.
 */
export const changeTags = (keys: string[]) =>
    Array.from(
        new Set(
            keys.flatMap((key) => [keyTag(key), namespaceTag(namespaceOf(key))])
        )
    );
