// Reactive files: non-HTML files the server handler renders on request.
// Path rules and the change lookup. Pure, so the server handler bundles it.
import type { ReactiveFile } from './config';

/** Paths under this prefix belong to the handler's own endpoints. */
const RESERVED_PREFIX = '/_loom/';

/** A reactive file as the manifest records it. */
export interface ManifestFile {
    keys: string[];
    type: string;
}

const pathProblemOf = (filePath: string, render: unknown) => {
    switch (true) {
        case !filePath.startsWith('/'):
            return 'must start with /';
        case filePath.includes('*'):
            return 'must be an exact path, not a pattern';
        case filePath.length > 1 && filePath.endsWith('/'):
            return 'must not end with a trailing slash';
        case filePath.startsWith(RESERVED_PREFIX):
            return `is reserved: ${RESERVED_PREFIX} paths are the handler's own`;
        case typeof render !== 'function':
            return 'must map to a function';
        default:
            return undefined;
    }
};

/**
 * Throws on the first `prerender.files` entry whose path or value is
 * invalid.
 * @param files The config's reactive files.
 */
export const validateReactiveFiles = (
    files: Record<string, ReactiveFile> | undefined
) => {
    Object.entries(files ?? {}).forEach(([filePath, render]) => {
        const problem = pathProblemOf(filePath, render);

        if (problem) {
            throw new Error(`[loom] prerender.files "${filePath}" ${problem}.`);
        }
    });
};

/**
 * The reactive files that declared one of the changed keys.
 * @param files The manifest's reactive files.
 * @param changed The keys a change reported.
 */
export const changedFilesOf = (
    files: Record<string, ManifestFile> | undefined,
    changed: Set<string>
) =>
    Object.entries(files ?? {})
        .filter(([, { keys }]) => keys.some((key) => changed.has(key)))
        .map(([filePath]) => filePath);
