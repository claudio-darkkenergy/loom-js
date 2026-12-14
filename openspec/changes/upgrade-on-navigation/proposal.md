# Proposal

## Why

An island page has no route table, so every link on it is a full document load. That is the main cost of choosing islands. It is why the docs app keeps `app` hydration even though islands now cut boot JS on `/` and `/benchmarks` by 8–10 KB gzip (about 20%) and script time by about 70%. Those numbers come from the Dec 10 re-measure, which counted every script each page loads.

The re-measure also showed that the build report understates the saving. It compares islands against the app entry alone. App pages also load their route's page chunk, so `/` really loads 42.4 KB in `app` mode, not the 34.7 KB the report shows.

## What Changes

- **Upgrade on navigation.** On an island page, the first in-app navigation loads the app instead of a new document:
    - the page pushes the target URL;
    - it imports the app entry;
    - the app's own `hydrate` renders the target route off-DOM and swaps it in once settled.

    The islands stay live until the swap. From then on the page is a normal SPA, and the app needs no code changes.

    Navigation to a document route (another island route or a `server` route) still loads a document, and so do modified clicks and other origins. If the import fails or the app doesn't mount within the bound, the page loads the target as a document.

- **Delegated links.** Plain anchors in static markup have no handlers. A single delegated click listener on the island page upgrades eligible same-origin links, alongside `route()` calls from inside islands.
- **Intent preload.** Hovering, focusing or touching an eligible link preloads the app entry (`modulepreload`) once. The app's code is fetched when navigation is likely, never at boot.
- **Core API.** `hydrateIslands` takes `upgrade?: { entry, documentRoutes? }`. Without it, island pages keep document navigation, so apps not built with `loom build` are unchanged.
- **Build:**
    - island shells expose the app entry's URL;
    - the islands entry passes it to `hydrateIslands`;
    - a new `render.hydrate.navigation: 'upgrade' | 'document'` option controls this, with `'upgrade'` as the default.
- **Report.** Each route's report line compares its boot JS with what an app-hydrated page of that route loads: the app entry plus the route's page chunk, not the entry alone.
- **Docs app:**
    - re-measure with upgrade and switch to `auto` hydration if islands still win (they didn't: it stays on `app`, see design D9);
    - check why the 24 docs routes, which stay `app`, gain 1.4 KB in an islands build;
    - fix the `loom.config.ts` comment;
    - update the hydration topic: Limitations, "When islands pay off" with corrected numbers, and how upgrade works.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `island-hydration`: "Island pages navigate by document" becomes upgrade-on-navigation when `upgrade` is passed, with document navigation as the fallback and the default without it.
- `island-delivery`: the hydrate config gains `navigation`. Island shells expose the app entry, and the islands entry passes upgrade. The report compares against the route's real app boot JS.
- `app-island-hydration`: the docs app's measured choice is re-made with upgrade, counting every script and the navigation cost. It stays on `app`, with the measurements recorded.

## Impact

- **Core:**
    - `hydrate-islands.ts` gets the upgrade option, the delegated link listener and intent preload;
    - `lib/document-mode.ts` gets an exit for upgrade;
    - `router.ts` routes `route()` calls through upgrade when the window is in document mode with upgrade configured;
    - an internal app-mounted signal from `hydrate` lets the upgrade know when the swap happened, so it can scroll and fall back on timeout.
- **Build:**
    - `config.ts` and `resolve-config.ts` get `render.hydrate.navigation`;
    - `islands-entry.ts` passes upgrade;
    - island shells get the app entry global, next to `__DOCUMENT_ROUTES__`;
    - `prerender.ts` and `islands-files.ts` compute the route's app boot JS from the same route-to-chunk mapping the html-split plugin uses for route CSS.
- **Docs app:** `apps/loom/loom.config.ts`.
- **Docs:** `docs/topics/11-hydration.md`, `docs/topics/15-build-tool.md`, `docs/content-map.md`.
- **Releases:** core minor and build minor changesets, plus a create changeset if the release-sync check needs one.
- **Dependencies:** none new.
