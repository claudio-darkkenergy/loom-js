---
slug: hydration
title: Client Hydration
---
Pre-rendered markup needs a client takeover the reader never sees. This topic covers `hydrate`'s settle-and-swap boot — how it differs from `init`, what gates the swap, and the semantics around it — and islands, which hydrate only the parts of a page that do something in the browser.

## Settle-and-swap

`renderToString` → `hydrate` is the pre-rendering story: the server (or build step) serializes the page (see [Server Rendering](/docs/server-rendering)), & `hydrate` boots the client on top of it **without ever showing a flash**. Where `init` (see [Bootstrapping](/docs/bootstrapping)) mounts the app shell immediately — replacing the root's children by default — then churns again as lazy routes & data land, `hydrate` leaves the pre-rendered DOM untouched while the app renders detached, & performs a **single atomic swap** once the app has _settled_ — lazy route content & async activity work included. Because server & client run the same render path, the swapped-in DOM matches the served markup & the takeover is invisible.

## hydrate

`hydrate(props): Promise<void>` - `init`'s contract minus `placement` (the swap is always a full replace); resolves after the swap & `onAppMounted`.

- `app`, `root`, `globalConfig`, `onAppMounted` - As in `init`.
- `ready?: Promise<unknown>` - Optional caller-owned gate: the swap awaits it alongside settlement. Use it for async work the framework cannot track (see the tracking boundary below).
- `maxWait?: number` - Upper bound in ms (default `4000`) on how long the swap waits. On expiry the swap runs with whatever has rendered & a framework console warning names the still-pending count. `Infinity` disables the bound.
- `replayEvents?: boolean | string[]` - Opt-in event replay for the settle window: `true` enables the default set (`click` & `submit`); an array names event types explicitly. Recorded interactions re-dispatch after the swap — see Pre-swap inertness below. Off by default.

**Inclusion** `import { hydrate } from '@loom-js/core';`

**Quick Example**

```ts
import { hydrate } from '@loom-js/core';

import { App } from '@app/app';

// The root already carries the server-rendered markup.
hydrate({
    app: App(),
    root: document.querySelector('#page-content')
});
```

The example leans on the app having *settled* — and you can import that signal directly.

## settled

`settled(): Promise<void>` - The signal `hydrate` gates on, importable directly: resolves once no framework-mediated async work is pending for the current DOM window, confirmed by one macrotask of continued quiet (so chained lazy work is awaited to quiescence). Useful as a test await point or anywhere "the app is done booting" matters. What counts as tracked — and what doesn't — is [The settlement signal](/docs/activities#the-settlement-signal)'s subject, under Activities.

In a test, that makes the await itself the synchronization - because the transform's promise is tracked, there's no polling loop and no arbitrary sleep:

```ts
import { expect } from '@esm-bundle/chai';

import { activity, component, init, settled } from '@loom-js/core';

const greeting = activity('', async ({ input: name, update }) => {
    update(await fetchGreeting(name));
});

const Page = component(
    (html) => html`
        <main>${greeting.effect(({ value }) => value)}</main>
    `
);

it('renders the fetched greeting', async () => {
    init({ app: Page(), root: document.body });
    greeting.update('loom');

    // The transform's fetch is still in flight here…
    await settled();

    // …and here the DOM is final.
    expect(document.querySelector('main')?.textContent).to.contain(
        'Hello, loom'
    );
});
```

## The swap

The mechanism behind the invisibility is worth naming precisely. While the served markup sits untouched in the root, `hydrate` renders the app into a *detached* tree — real, live DOM nodes that just aren't attached to the document yet; effects & activity updates land in that tree as they resolve. When the gate opens (settlement, plus `ready` if you passed one), `hydrate` replaces the root's children with the detached tree in a single synchronous DOM call. That's the swap. Three things follow from it:

- **The served markup is discarded, not adopted.** The app you end up interacting with is entirely client-rendered; the server's markup never receives listeners or lifecycle — it exists to be seen (& indexed) before the takeover, nothing more.
- **The swap is the client tree's attachment to the document.** Which is why `onMounted` fires at that moment, & `onAppMounted` right after. With `replayEvents` on, interactions recorded pre-swap re-dispatch between the two — after the `onMounted` sweep, so handlers observe a mounted tree, & before `onAppMounted`, so the app-mounted callback sees post-replay state.
- **The invisibility isn't diffing or patching.** Server & client run the same render path against the same data, so the two trees match — replacing one with the other changes nothing on screen.

## Islands

`hydrate` takes over the whole page: it renders every component and swaps the root. On a page where only a search button and a theme toggle do anything, that's work for every heading and paragraph, thrown away at the swap. Islands hydrate only the interactive parts. Everything else stays exactly as served and ships no JS.

`loom build` finds the islands itself (see [Build Tool](/docs/build-tool#hydration-modes)). It renders each page with `renderPage({ islands: true })`, which looks at what each component instance does in the browser:

- an event binding in its template (`$click`, `$on`),
- an `onMounted` or `onUnmounted` handler,
- a subscription (an effect or `bind`) to an activity something else can update, such as a module-scope `activity()` a timer or another component updates.

These don't count: `onCreated` and `onRendered` (they run on the server too), route and location values and `lazyImport` (on an island page they only change with a document load), `resource` reads, and activities the instance creates with `own()`. Only its own code can update an owned activity: an event handler or `onMounted` (already signals), or `onCreated` and the render (which run once at load). So a component that renders data through `own(() => activity(…))` stays static.

The outermost interactive instance becomes an island, and everything inside it belongs to it. If the app's root instance is interactive, the page hydrates whole with `hydrate`, as before.

An island hydrates from props the server serializes into the page, so they have to be plain JSON. When a prop can't cross into the browser, the island moves up to its parent, and the build reports the move:

- a function prop, such as a callback the parent passes;
- an activity, such as one the parent shares between two children (they end up in one island, which is where shared state belongs);
- `children` that contain an interactive instance;
- a component the build can't import on its own (it isn't an exported top-level binding).

`children` that are plain markup stay with the island and aren't rendered again: the served nodes move into the hydrated island as they are.

Two component options override the inference:

- `component(template, { island: true })` makes every instance an island, whether or not it has signals. Use it for a component that does its browser work some other way, such as drawing into a canvas from `onRendered`.
- `component(template, { island: false })` never makes the instance an island. Its signals count as its parent's.

### From app to islands

This site's docs app started with every page reporting:

```text
/ → static (reads no visit input or resources) hydrate: app (root PageLayout: mounted, unmounted)
```

Its root layout did browser work of its own: a keyboard shortcut and a title watcher (both `onMounted`) and a header effect on a shared activity. So the root was interactive, and every page hydrated whole.

```ts
// Before: the root has signals, so every page hydrates whole.
const PageLayout = component((html, { children, ...hooks }) => {
    useSearchShortcut(hooks); // onMounted + onUnmounted
    useDocumentTitle(hooks); // onMounted + onUnmounted

    return html`
        <div id="layout">
            <${PinkGridHeader}>
                <div slot="col1">
                    ${layoutState.effect(({ value }) => HeaderBrand(value))}
                </div>
                <${SearchTrigger} slot="col3" />
            </>
            ${DocsSearchHost()}
            <main>${children}</main>
        </div>
    `;
});
```

Each signal moved to the component it belongs to. The header became its own exported component with no props. The search host took the shortcut, since it owns the dialog the shortcut opens. Title syncing moved into the app boot, because only an app-hydrated page navigates client-side.

```ts
// After: the root has no signals; the header and search host carry their own.
export const SiteHeader = component(
    (html) => html`
        <${PinkGridHeader}>
            <div slot="col1">
                ${layoutState.effect(({ value }) => HeaderBrand(value))}
            </div>
            <${SearchTrigger} slot="col3" />
        </>
    `
);

const PageLayout = component(
    (html, { children }) => html`
        <div id="layout">
            ${SiteHeader()} ${DocsSearchHost()}
            <main>${children}</main>
        </div>
    `
);

// bootstrap.ts: only the app boot syncs titles.
hydrate({ app: App(), onAppMounted: syncDocumentTitle, root });
```

That alone still hydrated every page whole, now for a different reason:

```text
/ → static (reads no visit input or resources) hydrate: app (root PageLayout: lift from PinkGridHeader: prop `slots` is not plain JSON)
```

The search trigger sat in one of the grid header's slots, and slot values aren't JSON, so the boundary lifted. Making `SiteHeader` the boundary fixed that: its own props are empty. Two more lifts needed fixing.

A call-to-action passed the router's click handler down as a prop. A component that binds it itself has plain-JSON props:

```ts
export const RouteButton = component<{ children: string; href: string }>(
    (html, { children, href }) => html`
        <${PinkButton} href=${href} onClick=${route}>${children}</>
    `
);
```

The benchmark results rendered from a module-scope activity, which makes the view interactive. Owning the activity makes it static:

```ts
export const BenchResultsView = component((html, { onCreated, own }) => {
    const results = own(createBenchResults);

    onCreated(() => results.update(null));

    return html`${results.effect(({ value }) => ResultsTables(value))}`;
});
```

With those changes, the build found islands:

```text
/ → static (reads no visit input or resources) hydrate: islands (SiteHeader-0, DocsSearchHost-0, RouteButton-0) (3 island(s), static root), boot JS 34.9 KB vs app 41.9 KB
```

### When islands pay off

Islands pay off when a page is large and mostly static, and its interactive parts are small next to the whole app: a few widgets on a long article, a marketing page with a signup form. They save little when every island needs most of the runtime anyway, or when the page's cost is layout and paint rather than script.

You don't have to work this out by hand. When `loom build` finds islands, it compares the islands build with an app-only build and keeps the islands only if they pay off: island pages load less JS, app pages load no more than before, and the first navigation doesn't have to fetch too much of the app. [The islands decision](/docs/build-tool#the-islands-decision) covers each check.

This site is an example of islands being turned down. They cut the home page's boot JS from 41.9 KB to 34.9 KB, but the docs topics, which hydrate as `app` either way, get heavier. They share finer chunks with the islands, and the extra imports between them add up. So the build hydrates every page as `app` (each has something interactive) and says why:

```text
> hydrate: app (auto: app routes load more JS in an islands build: /docs/getting-started 44.7 KB → 45.7 KB; 1 of 3 checks failed)
```

If you want the islands anyway, pin them with `render.hydrate.routes`.

### Limitations

- **Islands are found at build time.** Only what the probe render sees gets an importer. An island that first appears on a request-rendered page keeps its served markup and logs a warning. Render it in a probed route, or give it `island: true`, so the build knows it.
- **The first navigation from an island page loads the app.** A plain same-origin link click, or a `route()` call, pushes the target URL and imports the app entry, which renders the target and swaps it in. The app's code loads after the click (hovering or focusing a link preloads it), so this first navigation can be slower than a document load of a prerendered page. If the app doesn't mount within `maxWait`, the target loads as a document.
- **Document routes still load documents.** A link to another island route, or to a `server` route, is an ordinary page load, from an island page or an app page. Set `render.hydrate.navigation: 'document'` to make every navigation from an island page a document load.
- **Pages with nothing interactive run none of your code.** They ship no JS, so anything your app entry starts, such as analytics, doesn't run there. Pin the route to `app` with `render.hydrate.routes` if you need it.
- **Props must be plain JSON.** A function, an activity, a named-slot value or interactive `children` lifts the boundary to the parent. When lifting reaches the root, the page hydrates whole. Bind handlers inside the island, and keep shared state in a module the islands import rather than in props.
- **Only exported top-level components can be islands.** The build imports an island by its module and export name. `el()` wrappers, `simple()` components and components declared inside functions can't be, so their interactive content lifts.
- **An instance that renders nothing is never an island.** It has no range to swap. Give it an element if it needs to hydrate, as the search host above does.
- **Selection only runs in production.** Development builds hydrate as `app`, so test islands against a production build (`loom build`, then `loom serve`).
- **Every island page loads core's runtime.** On small pages, islands boot JS can match the app entry, as above. `loom build` keeps that runtime small by [precompiling templates](/docs/build-tool#templates): a page with one island loads 14.3 KB gzip of core, down from 17.5 KB.
- **State is trimmed to what islands read.** Resources only the static markup read aren't sent, so code outside the islands can't count on them in the browser.
- **Props are serialized next to their markup.** Large props, such as a code sample's text, appear twice in the page.

### hydrateIslands

`hydrateIslands({ registry, root, globalConfig, maxWait, replayEvents, upgrade })` - The boot for island pages, imported from `@loom-js/core/islands`. The build generates the entry that calls it, so apps rarely call it themselves. It has its own entry so that app-hydrated pages, which import `@loom-js/core`, never load it.

- `registry` - Importers by source key (`src/components/ThemeToggle.ts#ThemeToggle`), each resolving the component.
- `root`, `globalConfig`, `maxWait` - As for `hydrate`. `maxWait` bounds each island's settle wait and the hole fetches.
- `replayEvents` - As for `hydrate`, per island: an early click replays on the island it targeted once that island swaps. Interactions outside every island are dropped.
- `upgrade` - `{ entry, documentRoutes?, maxWait? }`. Navigations from the page upgrade to the app: `entry` is the app entry's URL, `documentRoutes` the paths that always load as documents (the same pattern rules as `createRoutes`), and `maxWait` bounds the import plus the app's mount (4s by default). `loom build` passes it for you.

It stitches [holes](/docs/server-rendering#holes) first, so an island inside a hole hydrates from the visitor's fragment. Then, for each island, it imports the component, calls it with the served props, renders it off-DOM and swaps it into its range when it settles. Islands swap independently: one waiting on a lazy import doesn't hold the others. An island whose importer is missing or fails keeps its served markup, with a console warning naming it.

Without `upgrade`, an island page has no route table, so links and `route()` navigate with a full document load. With it, the first plain link click or `route()` call to a path that isn't a document route captures the scroll position, pushes the target URL and imports `entry`. The app's `hydrate` renders the target off-DOM and swaps it in; from then on the app's router handles navigation, and back returns to the island page's URL client-side with its scroll offset. Modified clicks, `target` links and downloads keep their browser behavior. If the import fails or the app doesn't mount within `maxWait`, the target loads as a document.

## Watching for new content

`watchVersion({ onNewVersion, interval })` - Tells an open page that the server now serves newer content for it, imported from `@loom-js/core/freshness`. It compares the page's `<meta name="loom-version">` with the `Loom-Version` header of a `HEAD` request for the same URL, which a CDN answers from its cache. The build writes both for [reactive pages](/docs/build-tool#content-versions). It returns a function that stops it.

```ts
import { watchVersion } from '@loom-js/core/freshness';

watchVersion({
    onNewVersion: (version) => showReloadBanner(version)
});
```

- It checks every `interval` milliseconds (60 seconds by default) while the page is visible, and again when it becomes visible. A hidden page makes no requests.
- It calls `onNewVersion` once for each newer version, and never changes the page. Offer a reload rather than swapping content under the reader.
- After a client-side navigation, the first version served for the new URL is its baseline. A page without a version, and a URL served without one, are never checked, so it does nothing on static pages.
- Requests send no cookies and skip the browser cache. A failed request is ignored until the next check.

## Semantics worth knowing

- **The tracking boundary:** settlement counts only work that passes through an activity transform — the full rule lives under [The settlement signal](/docs/activities#the-settlement-signal). Anything outside it (a raw `fetch` inside a `watch` callback, a `setTimeout`) is invisible to the swap's gate — hand it to `hydrate` via `ready`.
- **Pre-swap inertness:** event listeners attach only to the app, rendering detached — the served DOM never gets any. Anchors still work regardless, because they're real `<a href>` elements: clicking one before the swap triggers an ordinary browser navigation (a full page load) to the target, so a user who clicks early still gets where they were going — just without client-side routing. Anything that needs a framework handler — a `$click` button, an intercepted form — does nothing until the swap; that gap lasts until settlement or at most `maxWait` (4s by default). **`replayEvents` closes that gap:** opt in & interactions of the chosen types (default `click` & `submit`) landing during the window are recorded — their native action cancelled — & re-dispatched in order to the structurally corresponding client nodes after the swap, so an early click or submit is honored instead of lost. Anchor clicks are exempt: native navigation stays untouched even with replay on. A recorded event whose target no longer resolves in the hydrated tree (e.g. after a `maxWait`-expired swap) is dropped with a console warning rather than mis-delivered. One caveat: replays are real constructed events dispatched with `isTrusted: false` — analytics or dedupe logic that keys on trusted events should expect them.
- **Lifecycle timing matches real attachment:** `onCreated` & `onRendered` fire during the detached render exactly as under `init`; `onMounted` fires at the swap — the client tree's attachment (see The swap above); `onAppMounted` follows it.
- **An empty root mounts immediately** (e.g. a dev server without pre-rendered markup): with nothing to preserve there's no reason to gate — the app renders progressively exactly as under `init`, so loading states paint while async work is pending.
- **Non-hydrating apps pay nothing:** `hydrate` tree-shakes out of an `init`-only bundle entirely.
- **Skip the refetch:** by default the hydrating client re-runs the fetches the server already ran. Funnel them through the resource cache & they don't have to — see [Dehydrated State](/docs/dehydrated-state).
