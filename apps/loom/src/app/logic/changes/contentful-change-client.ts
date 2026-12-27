// Contentful and content-proxy calls for the `contentful` change source.
import type {
    ContentfulChangeClient,
    EntrySnapshot,
    ManagedEntry
} from './contentful-changes';

export interface ContentfulChangeClientConfig {
    spaceId: string;
    /** The Delivery API token the pages render with. */
    deliveryToken: string;
    /** A Management API token, for an entry's fields and past publishes. */
    managementToken?: string;
    /** The services origin that serves `/api/contentful/purge`. */
    proxyOrigin?: string;
    /** `CONTENTFUL_PURGE_SECRET`, shared with the services project. */
    purgeSecret?: string;
}

const ENVIRONMENT = 'master';
const SNAPSHOT_PAGE = 100;

const deliveredVersionQuery = `query DeliveredVersion($id: String!) {
    entryCollection(limit: 1, preview: false, where: { sys: { id: $id } }) {
        items { sys { publishedVersion } }
    }
}`;

const failure = (what: string, response: Response) =>
    new Error(`[contentful] ${what} answered ${response.status}.`);

/**
 * Creates the client the `contentful` change source runs with in the
 * server handler.
 * @param config Contentful tokens and the content proxy's purge endpoint.
 */
export const createContentfulChangeClient = ({
    deliveryToken,
    managementToken,
    proxyOrigin,
    purgeSecret,
    spaceId
}: ContentfulChangeClientConfig): ContentfulChangeClient => {
    const management = async (path: string) => {
        if (!managementToken) {
            throw new Error(
                '[contentful] CTF_CMA_TOKEN is required to map a publish to the pages it changed.'
            );
        }

        return fetch(
            `https://api.contentful.com/spaces/${spaceId}/environments/${ENVIRONMENT}${path}`,
            { headers: { Authorization: `Bearer ${managementToken}` } }
        );
    };

    return {
        deliveredVersion: async (id) => {
            const response = await fetch(
                `https://graphql.contentful.com/content/v1/spaces/${spaceId}/environments/${ENVIRONMENT}`,
                {
                    body: JSON.stringify({
                        query: deliveredVersionQuery,
                        variables: { id }
                    }),
                    headers: {
                        Authorization: `Bearer ${deliveryToken}`,
                        'Content-Type': 'application/json'
                    },
                    method: 'POST'
                }
            );

            if (!response.ok) {
                throw failure('the Delivery API', response);
            }

            const { data } = (await response.json()) as {
                data?: {
                    entryCollection?: {
                        items: { sys: { publishedVersion?: number } }[];
                    };
                };
            };

            return data?.entryCollection?.items[0]?.sys.publishedVersion;
        },
        entry: async (id) => {
            const response = await management(`/entries/${id}`);

            if (response.status === 404) {
                return undefined;
            }

            if (!response.ok) {
                throw failure('the Management API', response);
            }

            const { fields, sys } = (await response.json()) as {
                fields: ManagedEntry['fields'];
                sys: { publishedAt?: string; publishedVersion?: number };
            };

            return {
                fields,
                publishedAt: sys.publishedAt,
                publishedVersion: sys.publishedVersion
            };
        },
        purgeProxy: async () => {
            if (!proxyOrigin || !purgeSecret) {
                throw new Error(
                    '[contentful] API_URL and CONTENTFUL_PURGE_SECRET are required to purge the content proxy.'
                );
            }

            const response = await fetch(
                `${proxyOrigin}/api/contentful/purge`,
                {
                    headers: { Authorization: `Bearer ${purgeSecret}` },
                    method: 'POST'
                }
            );

            if (!response.ok) {
                throw failure('the content proxy purge', response);
            }
        },
        snapshots: async (id) => {
            const snapshots: EntrySnapshot[] = [];
            let total = Infinity;

            while (snapshots.length < total) {
                const response = await management(
                    `/entries/${id}/snapshots?skip=${snapshots.length}&limit=${SNAPSHOT_PAGE}`
                );

                if (!response.ok) {
                    throw failure('the Management API snapshots', response);
                }

                const page = (await response.json()) as {
                    items: {
                        snapshot: { fields: EntrySnapshot['fields'] };
                        sys: { createdAt: string };
                    }[];
                    total: number;
                };

                total = page.items.length ? page.total : snapshots.length;
                snapshots.push(
                    ...page.items.map(({ snapshot, sys }) => ({
                        createdAt: sys.createdAt,
                        fields: snapshot.fields
                    }))
                );
            }

            return snapshots;
        }
    };
};
