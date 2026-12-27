// The `contentful` change source: maps a Contentful webhook to the resource
// keys it changed, once the Delivery API serves the change. Imports nothing,
// so its tests run it directly.

type LocalizedFields = Record<string, Record<string, unknown> | undefined>;

/** An entry as the Management API has it now. */
export interface ManagedEntry {
    fields: LocalizedFields;
    /** When it was last published; absent while unpublished. */
    publishedAt?: string;
    publishedVersion?: number;
}

/** An entry's fields as one publish left them. */
export interface EntrySnapshot {
    createdAt: string;
    fields: LocalizedFields;
}

/** What the change source asks of Contentful and the content proxy. */
export interface ContentfulChangeClient {
    /** The Delivery API's published version of an entry; none once unpublished. */
    deliveredVersion: (id: string) => Promise<number | undefined>;
    /** The entry from the Management API; none once deleted. */
    entry: (id: string) => Promise<ManagedEntry | undefined>;
    /** Clears the content proxy's cached Delivery API answers. */
    purgeProxy: () => Promise<void>;
    /** Every published snapshot of the entry, in any order. */
    snapshots: (id: string) => Promise<EntrySnapshot[]>;
}

export interface ContentfulChangeOptions {
    client: ContentfulChangeClient;
    /** The key of a page's listing, by page slug. */
    listingKey: (pageSlug: string) => string;
    /** The page whose listing shows every topic. */
    listingPage: string;
    log: (message: string) => void;
    now: () => number;
    sleep: (ms: number) => Promise<void>;
    /** The key of a topic's body, by topic slug. */
    topicKey: (topicSlug: string) => string;
    /** Content type ids; default `content` (topics) and `page` (listings). */
    contentTypes?: { page: string; topic: string };
    /** How long to wait for the Delivery API; default 20 seconds. */
    timeoutMs?: number;
    intervalMs?: number;
}

const TOPIC_HEADER = 'x-contentful-topic';
// Fields a listing shows for each topic.
const LISTED_FIELDS = ['slug', 'title'];
// A snapshot this close to the publish is the publish's own.
const SAME_PUBLISH_MS = 1000;

const firstValue = (field: Record<string, unknown> | undefined) => {
    const value = Object.values(field ?? {})[0];

    return typeof value === 'string' ? value : undefined;
};

const sameListedFields = (left: LocalizedFields, right: LocalizedFields) =>
    LISTED_FIELDS.every(
        (name) => JSON.stringify(left[name]) === JSON.stringify(right[name])
    );

// The newest snapshot from before this publish, if there was one.
const previousPublish = (snapshots: EntrySnapshot[], publishedAt?: string) => {
    const cutoff = Date.parse(publishedAt ?? '') - SAME_PUBLISH_MS;

    return snapshots
        .filter(({ createdAt }) => Date.parse(createdAt) < cutoff)
        .sort((left, right) =>
            right.createdAt.localeCompare(left.createdAt)
        )[0];
};

/**
 * Creates the change source for Contentful's entry publish and unpublish
 * webhooks. A topic publish changes its body, and the listing too when its
 * title or slug differs from its previous publish; a page publish changes
 * its listing. It waits until the Delivery API serves the change, then
 * clears the content proxy, so nothing re-renders from old content.
 * @param options The clients, key builders and timing.
 * @returns The source for `changeSources.contentful`.
 */
export const createContentfulChangeSource = ({
    client,
    contentTypes = { page: 'page', topic: 'content' },
    intervalMs = 1000,
    listingKey,
    listingPage,
    log,
    now,
    sleep,
    timeoutMs = 20_000,
    topicKey
}: ContentfulChangeOptions) => {
    const waitForDelivery = async (
        id: string,
        isServed: (version: number | undefined) => boolean
    ) => {
        const start = now();

        while (!isServed(await client.deliveredVersion(id))) {
            if (now() - start >= timeoutMs) {
                log(
                    `[contentful] entry ${id} was not served after ${timeoutMs / 1000}s; refreshing anyway.`
                );
                return;
            }

            await sleep(intervalMs);
        }
    };

    const topicKeys = async (id: string, entry: ManagedEntry) => {
        const slug = firstValue(entry.fields.slug) ?? '';
        const previous = previousPublish(
            await client.snapshots(id),
            entry.publishedAt
        );

        if (previous && sameListedFields(previous.fields, entry.fields)) {
            return [topicKey(slug)];
        }

        const previousSlug = firstValue(previous?.fields.slug);

        return [
            topicKey(slug),
            listingKey(listingPage),
            ...(previousSlug && previousSlug !== slug
                ? [topicKey(previousSlug)]
                : [])
        ];
    };

    return async (request: Request) => {
        const action = request.headers.get(TOPIC_HEADER)?.split('.').at(-1);
        const { sys } = (await request.json()) as {
            sys: { contentType?: { sys: { id: string } }; id: string };
        };
        const type = sys.contentType?.sys.id;

        if (
            (action !== 'publish' && action !== 'unpublish') ||
            (type !== contentTypes.topic && type !== contentTypes.page)
        ) {
            log(`[contentful] ignoring ${action} of a ${type} entry.`);
            return [];
        }

        const entry = await client.entry(sys.id);

        if (!entry) {
            log(`[contentful] entry ${sys.id} is gone; nothing to refresh.`);
            return [];
        }

        const isPublish = action === 'publish';

        await waitForDelivery(sys.id, (version) =>
            isPublish
                ? version !== undefined &&
                  version >= (entry.publishedVersion ?? 0)
                : version === undefined
        );

        const slug = firstValue(entry.fields.slug) ?? '';
        let keys: string[];

        if (type === contentTypes.page) {
            keys = [listingKey(slug)];
        } else {
            keys = isPublish
                ? await topicKeys(sys.id, entry)
                : [topicKey(slug), listingKey(listingPage)];
        }

        try {
            await client.purgeProxy();
        } catch (error) {
            log(
                `[contentful] purging the content proxy failed: ${error instanceof Error ? error.message : String(error)}`
            );
        }

        return keys;
    };
};
