import type { TemplateTransformPlan } from '../../../types';
import { toGetter } from '../value-getters';
import { scanComponentTags } from './scan-tags';

export { scanComponentTags } from './scan-tags';

/** `scanComponentTags` with each value source turned into its getter. */
export const compileComponentTags = (
    chunks: ArrayLike<string>
): TemplateTransformPlan | null => {
    const scanned = scanComponentTags(chunks);

    return (
        scanned && {
            chunks: scanned.chunks,
            getters: scanned.values.map(toGetter)
        }
    );
};
