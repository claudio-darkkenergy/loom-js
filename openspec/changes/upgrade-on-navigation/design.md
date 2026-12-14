# Design

## Context

See proposal.md, Why. Current state:

- **Island page boot.** `hydrateIslands` puts the window's router in document mode (`lib/document-mode.ts`). `route()` then falls through to the browser for links and uses `location.assign` otherwise. Plain anchors in static markup have no handlers at all.
- **App boot.** `hydrate` doesn't care what markup the root holds. It renders the app off-DOM, waits for `settled()` (bounded by `maxWait`), and swaps the root's children in one mutation. So the app can take over an island page with the same code it uses to take over a prerendered page.
- **Build output.** The islands entry and the app entry are entries of the same client build, so they share one core chunk and one core instance. Island shells script only the islands entry. Every shell carries `window.__DOCUMENT_ROUTES__`.
- **Island state.** An island page's state script holds only island data ("Island routes dehydrate only island data"). The app can't hydrate the current island route without fetching that page's data again.
- **Report.** The report's app figure is the app entry closure (`islandsFiles.app`). The html-split plugin already maps each route to its page importer to collect route CSS (`route-css.ts`).

## Goals / Non-Goals

**Goals:**

- One upgrade path that works with any app entry that boots through `hydrate`. No app code changes, and none in the create templates.
- Islands stay interactive until the swap, and a failed upgrade is never worse than today's document load.
- Report numbers that reflect what pages really load.

**Non-Goals:**

- Upgrading `init`-booted apps. Islands only exist in prerender builds, and those boot through `hydrate`.
- A loading indicator during the upgrade. The page stays on its current content with the new URL, bounded by `maxWait`. Apps can watch the URL if they want a cue.
- Downgrading from the app back to islands. An upgraded page stays an SPA.
- Speculation rules or other document prefetching.

## Decisions

### D1: Target first, not current-then-route

On an eligible navigation, the upgrade does three things:

1. captures the island entry's scroll into `history.state` (the router's format);
2. pushes the target URL;
3. imports the app entry.

The app's `hydrate` renders the target route, which it reads from `location`, and swaps it in.

Alternative: import first, let the app hydrate the current island route, then call `route()`. That would reuse the router's push semantics directly. But the island page's state script lacks that route's data (see Context), so the app would fetch the current page's data only to replace it a moment later. Target-first renders once, fetching only data the visitor is about to see.

### D2: Core owns the upgrade; `hydrateIslands` takes `upgrade`

The option is `hydrateIslands({ upgrade: { entry, documentRoutes, maxWait? } })`:

- `entry` is the app entry's URL;
- `documentRoutes` uses the same pattern rules as `createRoutes`;
- `maxWait` falls back to `hydrateIslands`' own `maxWait`.

Without `upgrade`, today's document mode is unchanged. That keeps apps built without `loom build` working as they do now, and keeps upgrade behavior in core, where the router, scroll capture and settle gate live.

The upgrade then wires itself in:

- document mode takes the upgrade as its navigator, so `route()` on that window offers each non-link navigation to the upgrade before assigning `location`;
- a pending flag makes any further navigation a document load;
- it exits document mode once the app has mounted.

Alternative: put the upgrade in the generated islands entry. That would duplicate router logic outside core and leave `route()` calls from islands unhandled.

### D3: The app entry URL comes from the shell, not the bundle

Island shells get `window.__APP_ENTRY__`, next to `__DOCUMENT_ROUTES__`. Its value is the same URL an app shell scripts. The islands entry passes `upgrade: window.__APP_ENTRY__ && { entry: window.__APP_ENTRY__, documentRoutes: window.__DOCUMENT_ROUTES__ }`.

Alternative: a literal `import()` of the app entry module inside the islands entry, letting esbuild resolve the hashed file. But then the URL never reaches the page, so intent preload (D6) can't use it. It also risks esbuild splitting the entry into a shared chunk plus a stub. A global keeps the entry an ordinary entry and its URL visible.

### D4: Swap detection through an internal app-mounted signal

`hydrate` notifies per-window waiters after its swap, and on the empty-root path (`lib/app-mounted.ts`). This is not public API. The upgrade subscribes to the next mount before it imports the entry, awaits the import plus that mount, bounded by `maxWait`, and then:

- scrolls to the fragment or the top (D5);
- clears the pending flag.

If the import rejects or the bound expires, it calls `location.replace(target)`. The pushed entry is the target, so `replace` leaves one history entry for it.

Both entries share the core chunk (Context), so the islands runtime and the app see the same deferred. A spike task confirms the shared chunk in a real islands build before anything builds on it.

### D5: Scroll and history match SPA navigation

- **Before the push:** the upgrade captures the island page's offset with the router's `captureScroll`. A later back navigation restores it, because the app's router reads the same `history.state` slot.
- **After the swap:** it scrolls to the target's fragment, or to the top, using the router's own fragment helper.
- **Back to the island URL:** the app's router renders that route client-side. Document routes only affect forward `route()` calls, so going back doesn't trigger a document load.

### D6: Delegated links and intent preload

`hydrateIslands` with `upgrade` adds one click listener on the app root. It runs in the bubble phase, so island handlers run first and can `preventDefault`. The root holds every link the build renders, and the app swaps into the same root.

A click upgrades only when all of these hold:

- it's an unmodified primary click on an `<a href>` with no `target` and no `download`;
- the event isn't already default-prevented;
- the link is same-origin;
- its path isn't a document route.

`route()` from an island already returns early for links in document mode, so those clicks reach the listener too. Calls to `route()` that aren't link clicks go through D2's hook.

Intent preload uses `pointerover`, `focusin` and `touchstart` on eligible links in the root. The first one adds a single `<link rel="modulepreload" href=entry>`.

### D7: `_lifeCycles.observe` once per root

Both `hydrateIslands` and `hydrate` call `_lifeCycles.observe(appRoot)`. After an upgrade, the same root would have two observers walking every mutation. Dispatch already skips a state the instance holds, so handlers wouldn't run twice, but each mutation would be walked twice for the page's lifetime. `observe` becomes idempotent per root; the mounted sweep still runs on each call.

When the app's swap removes the island ranges, the islands' unmount handlers run through the existing observer, the same way an app route change unmounts components.

### D8: Report app figure includes the route's page chunk

The html-split route-to-importer mapping that collects route CSS is exposed to the build as the route's page chunk closure. The report's app figure for a route becomes the app entry closure plus that route's chunk closure, minus overlap. An islands route still reports its islands entry and its islands' chunks.

A route whose page importer can't be resolved keeps the entry-only figure, and its report line says so.

### D9: Docs app decision by measurement

Measure with the Dec 10 method: headless Chrome, 4× CPU, median of 5, every script the page loads. Measure:

- `/`, `/benchmarks` and two docs topics, in `app` mode and in `auto` mode with upgrade;
- one upgrade navigation from `/` to a topic (time to swap) against a document load of the same topic.

Before deciding, find the cause of the 1.4 KB the docs routes gain in an islands build, and fix it if the build causes it. Then:

- if islands win on boot JS and the upgrade navigation is no slower than a document load, switch to `auto` and record the numbers;
- otherwise keep `app` and record why.

**Outcome (Dec 11):** keep `app`. Islands cut boot JS on `/` and `/benchmarks`, but docs topics load 2.1 KB more, because the island runtime sits in the core chunk every page shares. The first click from `/` to a topic took 1251 ms against 1030 ms in `app`, and a document load shows the topic at about 209 ms. Numbers in `notes.md`. Separating the island runtime from the shared core chunk is a follow-up change.

## Risks / Trade-offs

- **[Risk] The app's settle waits on a slow data fetch, and the click feels dead for up to `maxWait`.** → Mitigation: the upgrade falls back to a document load at the bound. Intent preload removes the entry's fetch time. The docs measurement times this path before switching.
- **[Risk] The app entry's top-level code runs twice:** the islands setup module already ran. The app entry primes state and imports the app's own modules. → Mitigation: the islands entry imports only `render.hydrate.setup` and islands. A task checks that the docs app and a create scaffold boot cleanly through upgrade, and that the prime of an island-only state script does no harm (keys are distinct per resource).
- **[Risk] The app's router constructed after the push reads a URL it treats as initial, so it skips route asset preload for that route.** → Mitigation: a task confirms the initial route's stylesheets load before its render, and fixes the router if they don't.
- **[Trade-off] The upgraded page keeps island-era markup until the swap, so visitors briefly see the old page under the new URL.** This is the same as `hydrate`'s settle window on any prerendered page, and the bound caps it.
- **[Trade-off] `window.__APP_ENTRY__` is one more build-to-page global.** It follows the pattern `__DOCUMENT_ROUTES__` and `__ROUTE_ASSETS__` already set.

## Migration Plan

`navigation` defaults to `'upgrade'`, so existing builds with island routes start upgrading after this release. Apps that want the old behavior set `render.hydrate.navigation: 'document'`.
