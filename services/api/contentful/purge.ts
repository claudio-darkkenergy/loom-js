import { dangerouslyDeleteByTag } from '@vercel/functions';

import { CONTENTFUL_DELIVERY_TAG } from '../../utils/contentful-cache-tag.js';
import { createPurgeHandler } from '../../utils/purge-handler.js';

// Deleted, not invalidated: a stale proxy answer would show old content on
// in-app navigation, where the update banner can't catch it.
export default {
    fetch: createPurgeHandler({
        purge: (tags) => dangerouslyDeleteByTag(tags),
        secret: () => process.env.CONTENTFUL_PURGE_SECRET || undefined,
        tags: [CONTENTFUL_DELIVERY_TAG]
    })
};
