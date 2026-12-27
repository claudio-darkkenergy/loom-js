// The resource keys docs pages read. Kept free of imports, so the build
// config, the change source and their tests can share them.

/** The key of a page's listing: the side nav's groups, slugs and titles. */
export const pageListingResourceKey = (pageSlug: string) =>
    `page-listing:${pageSlug}`;

/** The key of one topic's body, as listed on a page. */
export const pageContentResourceKey = (pageSlug: string, topicSlug: string) =>
    `page-content:${pageSlug}:${topicSlug}`;
