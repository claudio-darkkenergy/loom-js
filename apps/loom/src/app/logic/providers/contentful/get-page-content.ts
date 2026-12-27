import { createQuery } from '@loom-js/utils';
import { ContentfulCollection } from 'contentful';

import { contentfulRequest } from './lib/contentful-request';
import {
    baseContentFields,
    basePageFields,
    contentFields,
    shortPageFields
} from './lib/fragments';
import { pageListingBySlug, previewArg, topicBySlug } from './lib/queries';
import { PageSummary, TopicProps } from './lib/types';

const pageSlugArg = '$pageSlug: String!';
const topicSlugArg = '$topicSlug: String!';

// A GraphQL error with nothing usable is a failed load: throwing turns it
// into an uncached error result instead of a 200 the views would mistake
// for "still loading".
const firstItem = <Item>(
    items: Item[] | undefined,
    errors: { message?: string }[] | undefined
) => {
    const [item] = items ?? [];

    if (!item && errors?.length) {
        throw new Error(errors[0]?.message || 'The content request failed.');
    }

    return item;
};

/** Loads a page's listing: the topics its side nav shows, by group. */
export const getPageListing = async (pageSlug: string) =>
    await contentfulRequest<
        PageSummary,
        { pageCollection: ContentfulCollection<PageSummary> }
    >({
        adapter: ({ data, errors }) =>
            firstItem(data?.pageCollection.items, errors),
        query: createQuery({
            args: [previewArg, pageSlugArg],
            fragments: [baseContentFields, basePageFields, shortPageFields],
            queries: [pageListingBySlug],
            queryLabel: 'PageListingBySlug'
        }),
        variables: { isPreview: __CTF_IS_PREVIEW__, pageSlug }
    });

/** Loads one topic's body. */
export const getTopic = async (topicSlug: string) =>
    await contentfulRequest<
        TopicProps,
        { contentCollection: ContentfulCollection<TopicProps> }
    >({
        adapter: ({ data, errors }) =>
            firstItem(data?.contentCollection.items, errors),
        query: createQuery({
            args: [previewArg, topicSlugArg],
            fragments: [baseContentFields, contentFields],
            queries: [topicBySlug],
            queryLabel: 'TopicBySlug'
        }),
        variables: { isPreview: __CTF_IS_PREVIEW__, topicSlug }
    });
