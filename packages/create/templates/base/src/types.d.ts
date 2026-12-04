// `true` in `loom dev` builds, `false` in production; set by @loom-js/build.
declare const __DEV__: boolean;

declare module '*.css';

interface Window {
    /** Set by @loom-js/build: the routes that load as documents. */
    __DOCUMENT_ROUTES__?: string[];
}
