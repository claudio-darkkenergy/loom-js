// The one module that touches Vercel's SDK.
import { invalidateByTag } from '@vercel/functions';

/**
 * Marks every cached response carrying one of the tags as stale, in the
 * current environment: the next view gets the old page while a new one
 * renders. Outside a Vercel function it does nothing.
 */
export const purgeTags = async (tags: string[]) => {
    await invalidateByTag(tags);
};
