// The prerender bundle: an extra entry point of the client build, so the
// prerendered markup gets the same minified css-module class names and the
// same core module instance as the shipped app. Only the build runner loads it.
import {
    documentToMarkdown,
    inlineToMarkdown,
    nodeToText
} from '@loom-js/contentful';
import { renderPage } from '@loom-js/core/server';

import type { SearchEntry } from '../../project/client/search-index.mjs';
import { App } from './app';
import { asCodeBlock } from './components/content/styled-rich-text/lib/code';
import { collectHeadingAnchors } from './components/content/styled-rich-text/lib/heading-anchors';
import { BENCH_RESULTS_RESOURCE_KEY } from './logic/activity/bench-results';
import {
    createContentfulChangeClient,
    type ContentfulChangeClientConfig
} from './logic/changes/contentful-change-client';
import { createContentfulChangeSource } from './logic/changes/contentful-changes';
import { flattenListing, listingSections } from './logic/listing';
import { getPageListing, getTopic } from './logic/providers/contentful';
import { setContentfulTransport } from './logic/providers/contentful/lib/contentful-request';
import {
    pageContentResourceKey,
    pageListingResourceKey
} from './logic/resource-keys';
import { DOCS_PAGE_SLUG } from './pages/constants';

// The build runner seeds the benchmark results into this bundle before
// rendering, and checks the key in the route's dehydrated state after.
export { seedBenchResults } from './logic/providers/bench-results';
export const benchResultsResourceKey = BENCH_RESULTS_RESOURCE_KEY;

export interface PrerenderTransportConfig {
    spaceId: string;
    token: string;
}

export interface DocsTopicSummary {
    slug: string;
    title: string;
}

export interface DocsSectionSummary {
    title: string;
    topics: DocsTopicSummary[];
}

export interface DocsTopicText {
    /** The topic's title. */
    title: string;
    /** The topic's lead paragraph, as markdown. */
    lead: string;
    /** The whole topic body, as markdown. */
    markdown: string;
}

/**
 * Points the Contentful providers directly at Contentful's GraphQL API.
 * The `/api` proxy only exists at runtime, so build-time renders call
 * Contentful itself, authorized with the Delivery token.
 */
export const configurePrerenderTransport = ({
    spaceId,
    token
}: PrerenderTransportConfig) =>
    setContentfulTransport({
        headers: { Authorization: `Bearer ${token}` },
        // The server handler outlives a publish; each render reads fresh.
        memoize: false,
        // POST: the GET transport can't carry auth headers.
        method: 'POST',
        url: `https://graphql.contentful.com/content/v1/spaces/${spaceId}/environments/master`
    });

/**
 * Lists the docs topics from the Contentful page listing — the same list
 * the side nav shows, flattened from its nav groups back into the
 * learning-path order. Throws when the listing is missing or empty, so a
 * bad build fails instead of shipping empty pages.
 */
export const listDocsTopics = async (): Promise<DocsTopicSummary[]> => {
    const { data, error } = await getPageListing(DOCS_PAGE_SLUG);
    const topics = flattenListing(data?.contentCollection?.items).flatMap(
        ({ slug, title }) =>
            typeof slug === 'string'
                ? [{ slug, title: typeof title === 'string' ? title : '' }]
                : []
    );

    if (error || !topics?.length) {
        throw new Error(
            `[prerender] docs page listing failed: ${error || 'no topics returned'}`
        );
    }

    return topics;
};

/**
 * Lists the docs topics as the side nav groups them. Ungrouped topics
 * arrive in a section with an empty title.
 */
export const listDocsSections = async (): Promise<DocsSectionSummary[]> => {
    const { data, error } = await getPageListing(DOCS_PAGE_SLUG);
    const sections = listingSections(data?.contentCollection?.items).map(
        ({ items, title }) => ({
            title: typeof title === 'string' ? title : '',
            topics: items.flatMap(({ slug, title: topicTitle }) =>
                typeof slug === 'string'
                    ? [
                          {
                              slug,
                              title:
                                  typeof topicTitle === 'string'
                                      ? topicTitle
                                      : ''
                          }
                      ]
                    : []
            )
        })
    );

    if (error || !sections.length) {
        throw new Error(
            `[prerender] docs page listing failed: ${error || 'no sections returned'}`
        );
    }

    return sections;
};

/**
 * Serializes one topic's body to markdown, from the same Contentful entry
 * its page renders. Links resolve against `origin`, since the text is read
 * away from the site.
 */
export const docsTopicText = async (
    topicSlug: string,
    origin: string
): Promise<DocsTopicText> => {
    const { data, error } = await getTopic(topicSlug);
    const richTextDocument = data?.description?.json;

    if (error || !richTextDocument) {
        throw new Error(
            `[prerender] docs topic "${topicSlug}" failed to load: ${error || 'no body returned'}`
        );
    }

    const options = {
        codeBlock: asCodeBlock,
        resolveUrl: (uri: string) =>
            uri.startsWith('/') ? origin.concat(uri) : uri
    };
    const [leadNode] = richTextDocument.content;

    return {
        title: typeof data.title === 'string' ? data.title : '',
        lead:
            leadNode?.nodeType === 'paragraph' && !asCodeBlock(leadNode)
                ? inlineToMarkdown(leadNode, options)
                : '',
        markdown: documentToMarkdown(richTextDocument, options)
    };
};

/**
 * Splits one topic into search entries: the lead (everything before the
 * first h2/h3) and one entry per h2/h3 section, each with its prose and
 * the anchor id the rendered page gives that heading — the same pass the
 * page and TOC use, so a result always lands on an existing heading.
 */
export const docsTopicSearchEntries = async (
    topicSlug: string,
    group: string
): Promise<SearchEntry[]> => {
    const { data, error } = await getTopic(topicSlug);
    const richTextDocument = data?.description?.json;
    const topicTitle = data?.title;
    const title = typeof topicTitle === 'string' ? topicTitle : '';

    if (error || !richTextDocument) {
        throw new Error(
            `[prerender] docs topic "${topicSlug}" failed to load: ${error || 'no body returned'}`
        );
    }

    const anchors = collectHeadingAnchors(richTextDocument);
    const sectionEntry = (
        anchor: string,
        heading: string,
        level: SearchEntry['level']
    ): SearchEntry => ({
        anchor,
        group,
        heading,
        level,
        slug: topicSlug,
        text: '',
        title
    });
    let current = sectionEntry('', '', 0);
    const entries = [current];

    for (const node of richTextDocument.content) {
        const anchorId = anchors.idOf(node);
        const anchor = anchors.entries.find(({ id }) => id === anchorId);

        if (anchor) {
            current = sectionEntry(anchor.id, anchor.text, anchor.level);
            entries.push(current);
            continue;
        }

        const text = nodeToText(node, { codeBlock: asCodeBlock });

        current.text = [current.text, text].filter(Boolean).join(' ');
    }

    return entries;
};

// The server entry's d.ts duplicates core's shared types, so the same
// runtime `ContextFunction` fails to type-check across the two bundles —
// cast at this one boundary until the type rollup is unified.
type ServerRenderable = Parameters<typeof renderPage>[0];

/**
 * Builds the resource-cache key for a docs topic — the key the prerender
 * runner expects to find in each route's dehydrated state.
 */
export const docsContentResourceKey = (topicSlug: string) =>
    pageContentResourceKey(DOCS_PAGE_SLUG, topicSlug);

/** The resource key of the docs listing, which every docs page's nav reads. */
export const docsListingResourceKey = pageListingResourceKey(DOCS_PAGE_SLUG);

let contentfulSource: ((request: Request) => Promise<string[]>) | undefined;

/**
 * Configures the `contentful` change source with the server's Contentful
 * tokens and the content proxy's purge endpoint. Called from `setup`.
 */
export const configureContentfulChanges = (
    config: ContentfulChangeClientConfig
) => {
    contentfulSource = createContentfulChangeSource({
        client: createContentfulChangeClient(config),
        listingKey: pageListingResourceKey,
        listingPage: DOCS_PAGE_SLUG,
        log: (message) => console.warn(message),
        now: () => Date.now(),
        sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
        topicKey: docsContentResourceKey
    });
};

/** Contentful's publish webhooks, at `/_loom/changes/contentful`. */
export const changeSources = {
    contentful: (request: Request) => {
        if (!contentfulSource) {
            throw new Error(
                '[contentful] the change source runs after `setup` configures it.'
            );
        }

        return contentfulSource(request);
    }
};

/**
 * Renders one route: its markup, dehydrated state and what it read. The
 * build picks each route's render mode from the dependencies, and passes
 * `options` so per-visit subtrees can be split out as holes.
 */
export const prerenderRoute = (
    url: string,
    window: object,
    request: Request,
    options?: { holes: boolean }
) =>
    renderPage(App() as unknown as ServerRenderable, {
        ...options,
        // Build-time Contentful calls get extra slack; the runner's output
        // validation catches a route that still couldn't settle.
        maxWait: 15000,
        request,
        url,
        window
    });
