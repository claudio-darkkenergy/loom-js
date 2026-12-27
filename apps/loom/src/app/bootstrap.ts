import {
    APP_ROOT_ID,
    hydrate,
    primeResources,
    STATE_SCRIPT_ID,
    type SerializedStateEnvelope,
    watchRoute
} from '@loom-js/core';
import { watchVersion } from '@loom-js/core/freshness';
import '@loom-js/pink/icons.css';
import '@loom-js/pink/pink.css';

import { App } from './app';
import { contentUpdate } from './logic/activity/content-update';
import { announceUpdate, leavePage } from './logic/content-update-notice';
import { syncDocumentTitle } from './logic/document-title';

if (__DEV__) {
    // esbuild's live-reload hook. The define makes this dead code in prod,
    // so the minifier drops it entirely.
    new EventSource('/esbuild').addEventListener('change', () =>
        location.reload()
    );
}

if (!__DEV__) {
    // MyFonts license count beacon, fired async so it never sits in the
    // critical path, and only on production traffic.
    fetch('https://hello.myfonts.net/count/40024c', { mode: 'no-cors' }).catch(
        () => undefined
    );
}

// Reads the embedded state payload on a prerendered page. Dev and fallback
// shells serve the slot empty; a malformed payload boots unprimed.
const readEmbeddedState = (): SerializedStateEnvelope | undefined => {
    const payload = document
        .getElementById(STATE_SCRIPT_ID)
        ?.textContent?.trim();

    if (!payload) {
        return undefined;
    }

    try {
        return JSON.parse(payload) as SerializedStateEnvelope;
    } catch (_parseError) {
        console.warn(
            '[loom app] embedded state did not parse — booting unprimed.'
        );

        return undefined;
    }
};

/**
 * The one boot path for every environment: prime the resource cache from
 * the embedded state when present, then `hydrate` onto the shell-owned
 * root. Prerendered pages take over flash-free with no first-render
 * network; dev and fallback shells mount their empty root right away.
 */
const boot = () => {
    const embeddedState = readEmbeddedState();

    embeddedState && primeResources(embeddedState);

    hydrate({
        app: App(),
        // Debug narration stays opt-in — a docs topic swap with `updates`
        // narration on costs seconds of main-thread time with DevTools
        // open. Enable ad hoc from the console via `loom` / `setDebug`.
        globalConfig: {
            debug: false
        },
        onAppMounted: syncDocumentTitle,
        // The shell owns the root; the `body` fallback only covers a stale
        // cached shell from before the slot existed.
        root: document.getElementById(APP_ROOT_ID) ?? undefined
    });
};

// Offers a reload when the CDN serves a newer version of the page. Pages
// built without a version (static ones) are never checked.
const watchContentVersion = () => {
    watchVersion({
        onNewVersion: (version) =>
            contentUpdate.update(
                announceUpdate(contentUpdate.value(), {
                    path: location.pathname,
                    version
                })
            )
    });
    watchRoute(() =>
        contentUpdate.update(
            leavePage(contentUpdate.value(), location.pathname)
        )
    );
};

boot();
watchContentVersion();
