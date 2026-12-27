// Tells an open page that the server now serves newer content for it. The
// page's version comes from its `loom-version` meta tag; each check reads the
// same header from a headers-only request the CDN answers from its cache.

/** The meta tag name and response header that carry a page's version. */
export const VERSION_NAME = 'loom-version';

/** How often a visible page checks, by default: one minute. */
export const DEFAULT_VERSION_INTERVAL = 60_000;

export interface WatchVersionOptions {
    /** Called once for each newer version served for the current URL. */
    onNewVersion: (version: string) => void;
    /** Milliseconds between checks while the page is visible. */
    interval?: number;
}

const currentUrl = () => `${location.pathname}${location.search}`;

const documentVersion = () =>
    document.querySelector<HTMLMetaElement>(`meta[name="${VERSION_NAME}"]`)
        ?.content || undefined;

const servedVersion = async () => {
    try {
        const response = await fetch(location.href, {
            cache: 'no-store',
            credentials: 'omit',
            method: 'HEAD'
        });

        return { version: response.headers.get(VERSION_NAME) ?? undefined };
    } catch {
        return undefined;
    }
};

/**
 * Checks the current page's served version while the page is visible, and
 * calls `onNewVersion` when it differs from the version on screen. It never
 * changes the page. After a client-side navigation, the first version served
 * for the new URL becomes its baseline. A URL served without a version isn't
 * checked again until the URL changes.
 * @param options The callback and the interval.
 * @returns Stops every check.
 */
export const watchVersion = ({
    interval = DEFAULT_VERSION_INTERVAL,
    onNewVersion
}: WatchVersionOptions) => {
    let url = currentUrl();
    let baseline = documentVersion();
    // Whether `baseline` is known for `url`, or still to be read.
    let hasBaseline = true;
    let reported: string | undefined;
    let checking = false;
    let stopped = false;

    const check = async () => {
        if (stopped || checking || document.visibilityState !== 'visible') {
            return;
        }

        if (currentUrl() !== url) {
            url = currentUrl();
            baseline = undefined;
            hasBaseline = false;
            reported = undefined;
        } else if (hasBaseline && !baseline) {
            return;
        }

        checking = true;

        const checkedUrl = url;
        const result = await servedVersion();

        checking = false;

        if (stopped || !result || checkedUrl !== url) {
            return;
        }

        if (!hasBaseline) {
            baseline = result.version;
            hasBaseline = true;
        } else if (
            result.version &&
            result.version !== baseline &&
            result.version !== reported
        ) {
            reported = result.version;
            onNewVersion(result.version);
        }
    };
    const onVisibilityChange = () => void check();
    const timer = setInterval(() => void check(), interval);

    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
        stopped = true;
        clearInterval(timer);
        document.removeEventListener('visibilitychange', onVisibilityChange);
    };
};
