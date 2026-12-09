import type { ValueSource } from '../types';
import { scan } from './scanner';

// Compiles component-element syntax (`<${Component} …/>`, named slots) out
// of a template's chunks. `null` means no component tags: the caller keeps
// the original chunks.

/** The derived chunks and one value source per derived slot, or `null`. */
export const scanComponentTags = (
    chunks: ArrayLike<string>
): { chunks: string[]; values: ValueSource[] } | null => {
    const last = chunks.length - 1;
    let hasSignal = false;

    // Fast bail-out (Decision 4): only a chunk ending in `<` or `</`
    // immediately before an interpolation can open component syntax.
    for (let chunkIndex = 0; chunkIndex < last; chunkIndex++) {
        const chunk = chunks[chunkIndex] as string;

        if (chunk.endsWith('<') || chunk.endsWith('</')) {
            hasSignal = true;
            break;
        }
    }

    if (!hasSignal) {
        return null;
    }

    const root = scan(chunks, last);

    return { chunks: root.statics, values: root.values };
};
