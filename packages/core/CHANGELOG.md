# @loom-js/core

## 0.29.0

### Minor Changes

- 436fa6e: New entry `@loom-js/core/freshness` with `watchVersion({ onNewVersion, interval })`. While the page is visible it compares the page's `loom-version` meta tag with the `Loom-Version` header of a cookie-free `HEAD` for the same URL, and reports each newer version once without changing the page. After a client-side navigation it takes the new URL's first version as the baseline; pages and URLs without a version are never checked.

## 0.28.0

### Minor Changes

- 1543a3c: `hydrateIslands` moves to its own entry, `@loom-js/core/islands`, and `@loom-js/core` no longer exports it. Bundlers count every module a package's main entry re-exports as reached by each page that imports it, so app-hydrated pages in an islands build were loading the island runtime. Apps that call `hydrateIslands` themselves change the import.

## 0.27.0

### Minor Changes

- 2603777: `hydrateIslands` takes `upgrade: { entry, documentRoutes?, maxWait? }`. The first plain link click or `route()` call from an island page pushes the target URL and imports the app entry, whose `hydrate` renders the target and swaps it in, so the page becomes the app without a document load. Hovering or focusing a link preloads the entry. Document routes, modified clicks and downloads keep their browser behavior, and a failed import or a mount past `maxWait` loads the target as a document.

## 0.26.0

### Minor Changes

- 2635c63: Templates can be precompiled. The new `@loom-js/core/precompile` entry runs core's template string stages (component elements, whitespace collapse, table scope, attribute slots) at build time, and `rewriteTemplates` rewrites a parsed module's component templates to pass the result; components accept it in place of the call-site chunks. Core's own elements (`Picture`, `Svg`, `RouteLink`) ship precompiled. When a build defines `__LOOM_PRECOMPILED_TEMPLATES__` as `true`, core drops those stages from the bundle. Apps built without it read templates at runtime as before.

## 0.25.0

### Minor Changes

- 069273f: Add islands. `renderPage(app, { islands: true })` marks each island, the outermost instance with an event binding, a mount handler or a subscription to an activity it doesn't own, with boundary comments carrying its source key and serialized props. Boundaries move to the parent until their props serialize, and markup `children` are adopted, not re-rendered. It returns `islands`, `lifts`, and `interactiveRoot` when the page must hydrate whole. `component(template, { island })` forces or prevents a boundary. New `hydrateIslands({ registry })` stitches holes, then imports, renders and swaps each island on its own, leaving markup outside islands untouched. `createRoutes({ documentRoutes })` names patterns `route()` never claims, and island pages navigate by document. `@loom-js/core/devtools` gains `sourceComponent` for the build tool's source keys.

## 0.24.0

### Minor Changes

- dbbb8e6: Add holes. `renderPage(app, { holes: true })` marks each hole (the outermost component instance that read `visit()`) with boundary comments and returns `holes`, each with its id and the reads made inside it, and `shell`, the reads made outside every hole. `component(template, { hole })` forces or prevents a boundary. `hydrate` fetches each include marker's fragment, swaps it in for the fallback and primes its state before rendering; a page without holes boots as before.

## 0.23.0

### Minor Changes

- e3471fd: Add `visit()` and `renderPage`. `visit()` reads the current visit (`path`, `searchParams`, `header(name)`, `cookie(name)`): the render's `request` on the server, `location` and `document.cookie` in the browser. `@loom-js/core/server` gains `renderPage(app, { window, url, request, maxWait })`, which resolves `{ html, state, dependencies }`. The dependencies list every visit read (except `path`), route `searchParams` read and `resource` key, each with the component that read it, never the values. `renderToString` and `renderToStringSync` also accept `request`.

## 0.22.3

### Patch Changes

- e7ddb1c: Activities no longer fail silently on two paths:
  
  - Committing a module namespace or any `Object.create(null)` object no longer throws. Plain objects are now recognized by prototype (`Object.prototype` from any realm, or `null`) instead of `constructor.name`; null-prototype objects copy into null-prototype objects. Objects with an own `constructor` property are now copied like other plain objects instead of kept by reference. `lazyImport(key, () => import('./module'))` now resolves to the module's exports instead of staying `undefined`.
  - An async transform run that rejects while still live is now reported with `console.error` (always on), naming the activity, the reason and the remedy. Settlement, supersession and the `ordered`/`serial` queues behave as before, and rejections from superseded or timed-out runs stay quiet. Apps that had failing transforms or lazy imports will start seeing these errors; each one is a real failure.

## 0.22.2

### Patch Changes

- e106a6f: A fragment-rooted component now keeps its top-level nodes current after it renders. Before, a top-level effect swap, a top-level list growing or shrinking, or a nested fragment changing left `node()`, `onRendered` and later re-renders holding the first render's nodes. That could misplace content or throw `insertBefore` errors. A keyed list that grows inside a parent's re-render no longer throws either.

## 0.22.1

### Patch Changes

- 0f0a2bf: SVG attributes bound in a template (`x=${x}`, `d=${d}`, `viewBox=${box}`) no longer log browser parse errors. Attribute slots now parse as valueless marker attributes, and every dynamic attribute is stripped from the cached template, so no attribute is ever parsed or cloned holding the slot placeholder.

## 0.22.0

### Minor Changes

- cbc2e1a: `DevtoolsPlacement` is now `'dock' | 'float'`: devtools floats over the page instead of opening a separate window, and `'popup'` is gone. `loom.devtools.open()` without a placement opens the HUD where it was last, and an open HUD reopens on the next load of the tab until the devtools implementation reports it closed through the new `DevtoolsHost` that `activate(host)` receives. `@loom-js/core/devtools` adds `instanceOf(value, owner)`, the live instance a component value held in `owner`'s props rendered into, which devtools uses to link a `children` or slot prop to what it rendered.
- cbc2e1a: `@loom-js/core/devtools` adds `nameActivity(activity, name)`, which labels an activity that has no label yet (an explicit `label` always wins), and `describeActivity` reports whether the activity's name is a label (`labeled`). The loom build tool uses `nameActivity` to label activities from their bindings. Core now labels the activities it creates itself, so devtools and diagnostics name them: `⟨router.location⟩`, `⟨router.route⟩`, `⟨router.page⟩` and `⟨lazyImport(key)⟩`.

## 0.21.0

### Minor Changes

- d4cb8bd: Devtools support. `component(fn, { name })` sets a component's display name (the loom build tool injects names automatically; an explicit `name` wins). The `loom` console global gains `loom.devtools.enable() / disable() / open('dock' | 'popup')`, which loads the registered devtools implementation on demand. A new `@loom-js/core/devtools` entry exposes the introspection surface (`registerDevtools`, the console-API records, the app-root tree walk, element-to-component lookup, activity discovery and the render hook) that `@loom-js/devtools` drives. With devtools off, render paths add only a null check.

## 0.20.2

### Patch Changes

- 8655203: The package's `llms-full.txt` carries only core's topics: a docs topic that names another workspace in its front matter (`package: @loom-js/pink`) is left out, and extra front-matter keys no longer fail the build.

## 0.20.1

### Patch Changes

- 8d15657: An array rendered into a text slot that has sibling nodes no longer leaves the placeholder token (`⚡`) behind.

## 0.20.0

### Minor Changes

- 6bd03e4: Keyed lists reconcile with a key index and minimal moves: a swap moves two nodes, a removal moves none, an append inserts only the new items, and a key that leaves releases its child context. A component context function carries its `key` as a property, so the reconciler reads keys without rendering. A mounted component re-invoked with unchanged props (shallow-equal, `children` by reference) keeps its rendering — a parent's re-render alone no longer re-runs a child's template; its own activities still drive their effects. Attribute bindings skip the DOM write when the projected value is unchanged. Fix: context functions are detected by their kind marker everywhere, so a minified build without `keepNames` reuses keyed items like any other build.

### Patch Changes

- ee31880: Rendering a component instance is cheaper: dynamic paths update through a plain per-instance updater list diffed on re-render instead of one reactive effect per slot, life-cycle events dispatch directly instead of through a reactive proxy per instance, the mount/unmount scan uses one native element collection per mutated node, and per-instance collections are created on first use. Same behavior; 1 000 bench rows render in about 35 % less time and hold about half the heap.
- 9aa8cc8: A template's dynamic wiring is compiled once per template and document and shared by every instance: the parsed fragment is normalized up front (slot tokens split into their own text nodes, special attributes stripped), and each instance keeps one slot per dynamic path — its node, last value and the little state its kind needs — applied through shared per-kind update functions instead of a closure per path. Life-cycle setters are created per render and no longer stored on the context, handler lists exist from the first registration, a text slot writes a primitive into the text node it owns, and a reconciled list that replaces every item does so with one `replaceChildren` while consecutive new items insert in one operation. A keyed pass allocates nothing per unchanged item (props compared in place, the key index kept between passes, no LIS when order is preserved), the mount/unmount scan walks elements instead of creating a collection per node, and resetting a context never deletes a property. Same behavior; 1 000 bench rows hold about half the heap and create, replace and clear in 25–35 % less time.

## 0.19.0

### Minor Changes

- c0e32de: The shell boot contract is a core export. `APP_ROOT_ID`, `STATE_SCRIPT_ID`, `appRootSlot` and `stateScriptSlot` (browser entry) name the app-root and state-script elements a shell emits and the client boot reads; `injectPrerender` (server entry) fills both slots with a prerendered route's markup and `serializeState` output, and throws when a slot is missing. Shell templates, prerender injectors and the client boot agree on the slots without sharing app code — `@loom-js/build` uses them for its default shell and prerender phase.

## 0.18.0

### Minor Changes

- 5344ec9: Life-cycle handlers stack. Every `onCreated` / `onBeforeRender` / `onRendered` / `onMounted` / `onUnmounted` call during a component's render appends to that event's handler list, and the event runs the list in registration order — a component and the hooks it calls can each register for the same event; previously only the first registration took and the rest were silently dropped. The list locks once the render that filled it ends, exactly as the single handler did (re-render calls stay no-ops; a remount's render registers afresh). Handlers given through a `ref` run after the component's own — a child whose parent registered a ref handler for an event used to lose its own handler for that event; both now fire, child first.

## 0.17.1

### Patch Changes

- 4342d4b: The package ships `llms-full.txt`: the full documentation for the installed version as one markdown file, for AI agents working from `node_modules`. The README links to the same file on the docs site.
- d461875: A component that unmounts and mounts again now runs the life-cycle handlers registered by its new render. Before, the handlers from its first render kept firing, so an `onCreated` that updated a locally created activity updated the old one and the remounted template never changed.

## 0.17.0

### Minor Changes

- 9382edd: Templates now collapse formatting whitespace. A static whitespace run that contains a newline becomes one space between content on separate lines, and is removed at the start or end of an element's children and of the template. Whitespace without a newline, interpolated values, whitespace inside tags, and the contents of `pre`, `textarea`, `script`, and `style` are unchanged.
  
  The DOM shape changes: templates produce fewer text nodes, so `childNodes` counts and `innerHTML` snapshots differ (re-record snapshot tests), and a fragment-rooted component's node list no longer starts or ends with a whitespace text node. Rendering under normal CSS looks the same. Elements styled `white-space: pre-wrap` no longer show template indentation; use `pre` or an interpolated string for content whose line breaks matter.
- 64805bd: `RouteValue` has a `searchParams` getter that returns the location's query as a `URLSearchParams`. It is available in `routeEffect`, `watchRoute`, the route `guard`, and a page's `routeProps`: `routeValue.searchParams.get('tab')`. Nothing is built until it is read, and each read returns a new instance, so changing one does not affect other readers or the URL.
  
  The route value is now a class instance, not a plain object. Reading and destructuring its fields work as before; copying it with spread or `Object.assign` leaves `searchParams` out.
  
  **Breaking:** `sanitizeLocation` is no longer exported.

## 0.16.1

### Patch Changes

- bb99ba4: Documents a behavior change to `reset()` on transformed activities that shipped with the transform concurrency release: `reset()` no longer sends the initial value through the transform. It restores the initial value directly, under the same change comparison as any commit, and dispatches like any other run — under the default concurrency it retires an in-flight transform run, under `'ordered'` and `'serial'` it lands in turn. Untransformed activities are unaffected. If you relied on `reset()` re-running the transform, call `update(<initial input>)` instead.

## 0.16.0

### Minor Changes

- db7f7bb: **Breaking:** the `Aria` type is no longer exported. Core never consumed it; ARIA attributes are passed through the `attrs` reserved prop (`attrs=${{ 'aria-label': 'Close' }}`).

## 0.15.0

### Minor Changes

- c9ac896: **BREAKING** — the `<>` fragment token is removed. A template's root form is now read from its parsed top level: exactly one element (whitespace-only text ignored) is a single root; anything else — several elements, text, a comment, or an interpolated value — is a fragment.
  
  - A template that wrapped one element in `<>` is now single-rooted: `node()` and life-cycle handlers receive the element, not a one-item array.
  - A lone top-level interpolation (`` html`${Child()}` ``) now renders its value; it used to render nothing.
  - Fixes `&lt;&gt;` leaking into server output for whitespace-led fragment templates under linkedom.
  
  Types: component callables with required props are accepted in the tag position (`<${Card} heading="…" />`) for `component`, `simple`, and plain functions; `AttrsTemplateTagValue` entries accept `bind()` values.
- 5a7945d: **Breaking:** `importLazy` is renamed to `lazyContent` — `lazyImport` lazily imports any value, `lazyContent` lazily imports renderable content. The signature is unchanged. `importLazy` is no longer exported.

### Patch Changes

- 0aa8747: README: named homes for concepts that lived between headings — Element bindings (`$event`/`$attrs`/`$on`/`$props`), Functional components (plain functions + `simple`), Fragments (consolidated), The settlement signal, Transform time, `routeProps`; the fragment `Pair` example now filters whitespace text nodes before counting.

## 0.14.2

### Patch Changes

- 5c6c503: `ContextFunction` detection no longer depends on the function's runtime name — `component()` marks the function explicitly, so templates render correctly under minifiers that rename functions (e.g. Vite production builds without `keepNames`). The name check remains as a fallback for values from older core copies.

## 0.14.1

### Patch Changes

- a744bd2: `TemplateTagValue` now admits a `RefContext`, so `ref=${createRef()}` on a component element type-checks — the transform always passed it through at runtime; only the interpolation type rejected it. Surfaced by `document-component-refs`'s extract-and-compile pass over the new README Refs example.

## 0.14.0

### Minor Changes

- 43a5141: Component instance state: the render function's props gain the `own` utility — `const isOpen = own(() => activity(false))` invokes the factory on the instance's first render and returns the cached value on every re-render, so locally created state survives parent-triggered re-renders. Values replay by call order (the rule `createRef` already follows — call unconditionally, in the same order, every render; a mismatched call count gets a debug-lane warning), live exactly as long as the component instance (released on unmount, isolated per instance and per server window), and disposal of stored resources stays the author's via `onUnmounted`.

## 0.13.0

### Minor Changes

- 6c7c17e: Diagnostics style contract: every loom console line now composes one scannable anatomy — the `[loom]` badge, the scope/lane tag, the subject, the event, and the detail — `%c`-styled in browsers that support it, the same segments as plain text in server consoles. Styling composes arguments for the bound native console methods, so call-site attribution is unchanged.
  
  - `ActivityOptions.label?: string` names an activity in diagnostics (`⟨search⟩`) — narration lines, dropped-commit and timeout notices, and the pending enumeration all use it. Purely diagnostic, never behavioral; unlabeled activities fall back to a stable generated tag (`activity#3`).
  - Every always-on warning now ends with a one-clause remedy or docs-concept pointer, not just the symptom.
  - Bounded settlement warnings (`hydrate` / `renderToString` `maxWait` expiries) enumerate the labeled subjects still pending alongside the count — `3 pending — ⟨page-content⟩, ⟨search⟩, activity#7` — capped at 5 with the overflow counted.
  - Message text changes only — no API or behavior changes beyond the new `label` option.

## 0.12.0

### Minor Changes

- 9de512d: Dehydrated state ships in a versioned envelope, and priming now requires it:
  
  - `serializeState` wraps its output as `{ __loom: 1, state }` — same script-safe escaping, still plain `JSON.parse`-able; `primeResources(JSON.parse(...))` pipelines need no shape change.
  - **Behavior change:** `primeResources` primes nothing from a payload without the envelope (or with a version it doesn't read) — one console warning names the problem and the boot proceeds unprimed, so every key just fetches. This only affects callers hand-feeding bare objects, which is the misuse being guarded: hand-rolling `JSON.stringify` into inline HTML is the documented XSS footgun. The envelope is misuse detection, not a trust layer — `serializeState`'s escaping remains the XSS defense.
  - New exported type: `SerializedStateEnvelope` (the parsed form of `serializeState`'s output, now `primeResources`'s parameter type).
- 28ce5ee: `hydrate` gains opt-in event replay: `replayEvents?: boolean | string[]` (`true` = `['click', 'submit']`; an array names event types explicitly; off by default).
  
  - While enabled, hydration attaches one capturing listener per replayed type on the root for the settle window. Recorded interactions have their native action cancelled — except clicks with an enclosing `href`-bearing anchor, which pass through (and are never replayed) so native navigation keeps degrading gracefully.
  - After the swap and the `onMounted` sweep — before `onAppMounted` — recorded events re-dispatch in FIFO order to the structurally corresponding client nodes, as real constructed events with `isTrusted: false`. A target path that no longer resolves (e.g. after a `maxWait`-expired swap) drops that event with a console warning instead of mis-targeting.
  - Listeners and the queue are released at the swap (and on `hydrate`'s failure path); the queue is capped at 50 with drop-oldest warnings. Off by default means zero behavior change, and `init`-only bundles still tree-shake all of it out.
- 6c33262: Server rendering works under spec-strict DOM implementations — the supply-a-window contract is now continuously verified against linkedom, jsdom, and Happy DOM:
  
  - Attribute names read from `Attr.name` (the spec accessor), fixing the empty-name `setAttribute` that Happy DOM rejected with `InvalidCharacterError`.
  - Slot wiring checks node kinds via realm-free `nodeType`, so imported nodes that keep a foreign class realm still wire their updates.
  - Templates now parse per document (the compile plan stays shared), which lifts the one-DOM-implementation-per-process rule entirely — any number of windows, of one implementation or several, can render in one process — and stops the template cache from pinning the first render's document.
  - The `url` render option registers the request location through the provider seam, so route matching works even where `window.location` is unforgeable (jsdom). App code reading `window.location` directly under jsdom still sees jsdom's own — pass `url` to `new JSDOM(html, { url })` if that matters.

### Patch Changes

- 4951281: Fix a stray literal `null` text node serialized ahead of every compiled component-element region (children and named slots) under `renderToString`/`renderToStringSync`. The rootless-template cleanup assigned `textContent = null` when the fragment marker was the whole first static; browsers treat that as `''`, linkedom stringifies it. Compiled regions now serialize byte-identical to the browser's rendering of the same template — region content in place, no artifact nodes, absent regions rendering nothing — and the server suite pins that parity.

## 0.11.0

### Minor Changes

- e8f9708: `createRoutes` accepts an optional `assets` map — stylesheet URLs keyed by route pattern, loaded concurrently with the route's chunk import and settled before the route renders. Already-linked URLs count as loaded, failures log on the debug lane and never block navigation, and server renders skip asset loading. Omitting `assets` changes nothing.

## 0.10.1

### Patch Changes

- 46f783b: Boot scrolling has one owner again: the router's boot-owed scroll (URL fragment or captured offset) now waits for any in-flight hydration to complete, so it always targets the post-swap layout — previously that ordering held only by scheduling accident. `hydrate`'s own interim fragment realign is removed with it; it existed to paper over the race and could fight app-level scroll behavior.

## 0.10.0

### Minor Changes

- 3675b08: Async transform dispatches are now deterministic — **behavior change**: overlapping `update()` calls used to race, committing whichever run's inner `update` landed last in real time (stale data could overwrite newer). The default is now latest-dispatch-wins: a newer `update()` retires an in-flight run — its new `AbortSignal` (`signal` on the transform context) aborts and its late commits are dropped — extending the sync path's last-call-wins guarantee to async. Code that relied on the old interleaving was relying on nondeterminism; the deliberate replacements are the new `concurrency` option's opt-in modes: `'ordered'` (parallel runs, commits applied strictly in dispatch order) and `'serial'` (each run starts after its predecessor settles and sees its committed `value`). Also new: a per-run `timeout` option that retires hung runs (signal aborted, queue released, settlement unpinned), and the transform's `input` is now typed `Readonly<I>`.

### Patch Changes

- cdcc0ed: `hydrate` now realigns a boot URL fragment after the atomic swap. Previously the fragment scroll targeted the pre-swap server DOM (the router's boot-owed scroll, or the browser's native jump) and the swap's reflow stranded the position — on reloads, `scrollRestoration: 'manual'` means the browser performs no fragment scroll at all, so a prerendered page could land misaligned or unscrolled.
- cdcc0ed: `hydrate` on an empty root (no pre-rendered children) now mounts immediately and renders progressively, as `init` would. The settle-gated swap exists to keep served markup visible until takeover — on an empty root it only held a blank screen for the whole settle wait where the app's loading state should have painted (dev servers and SPA-fallback shells hit this).

## 0.9.1

### Patch Changes

- 946c525: Scroll-restoration offsets now capture when scrolling comes to rest (`scrollend`, with a debounced scroll fallback) instead of at `pagehide`, which Chrome silently ignores for history writes — reload restoration works now, and a captured offset clears once the entry rests back at the top so a stale depth can never restore.

## 0.9.0

### Minor Changes

- a4c3cb0: Debug narration is now switchable at runtime and `setDebug` is fixed. The `loom` global now exposes `setDebug` and no longer exposes the console proxy (it was consumer-unusable — the access-time gate made cached references stale, and nothing needs the handle now that `setDebug` is reachable) (`loom.setDebug({ updates: true })` from a devtools console). `setDebug` itself no longer `Object.assign`s onto a primitive `false` (which produced a truthy Boolean-wrapper debug state that could never be switched off) and no longer mutates the shared scope defaults: `setDebug(false)` turns everything off, `setDebug(true)` enables the full scope set, an explicit scope record becomes the active set exactly (unlisted scopes off), and a scopes-first call implies enabling. `setDebug` always returns the whole resulting scope record — every scope explicitly on or off — for enables, scope changes, and `setDebug(false)` alike.
- a4c3cb0: The router now owns scroll restoration (`history.scrollRestoration = 'manual'`): each entry's scroll offset is captured into its history state at exit (router navigations and pagehide), and replays after the settlement signal resolves on reload and back/forward traversal — so restoration is computed against fully-rendered content instead of the browser clamping against a still-loading document. A URL fragment outranks a saved offset; entries with no saved offset stay at the top. `route(event, { scroll: false })` and all other scroll semantics are unchanged.

### Patch Changes

- a4c3cb0: Fragmentless navigations now scroll to the top immediately when the navigation commits, instead of waiting on the settlement signal. Deferring the top scroll left the viewport parked mid-page over stale or loading content until the new route's data landed; only fragment scrolls still wait for settled content, since their target has to exist. `route(event, { scroll: false })` continues to suppress both.

## 0.8.0

### Minor Changes

- 4dbd615: Export `isAttrBinding` — the runtime guard for `activity.bind()` values — so consumers (design systems, props transformers) can pass a binding through to an attribute slot instead of stringifying it.
- 4a43f75: The router now owns the full navigation-scroll contract, with an opt-out. `route(event, options)` accepts `scroll?: boolean` (default `true`): `{ scroll: false }` keeps the viewport still — no same-page fragment scroll, no deferred cross-page fragment scroll, no bare-`#` top scroll — while history, the quiet pipeline & the activation policy behave exactly as before. Fragmentless route-changing navigations now scroll to the top after the new page renders (instantly, bypassing `scroll-behavior` CSS; `popstate` traversal stays with the browser's own scroll restoration), and the deferred fragment scroll now fires once the settlement signal resolves (bounded) instead of a post-render microtask — so anchors produced by tracked async work (lazy route chunks, data fetched through activity transforms) exist when the single attempt fires.

### Patch Changes

- 4a43f75: Fix `RouteLink` rendering its template's newline as a trailing space inside the anchor, which showed as a gap between the link text and any following punctuation.
- 32c3a87: Table-aware template parsing — templates rooted at a table-part tag (`tr`, `td`, `th`, `thead`, `tbody`, `tfoot`, `caption`, `colgroup`, `col`) keep their authored root instead of being stripped by body-context parsing, and interpolations directly inside `table`/sections/`tr`/`colgroup` render in place instead of being foster-parented out of the table. Heals `el('tr')`/`el('td')`-style components, dynamic row lists, and Contentful rich-text tables; browser and server (linkedom) renders now agree on table markup. Table-free templates parse exactly as before.

## 0.7.0

### Minor Changes

- 9e78b34: Add dehydrated state — the server-to-client data handoff for pre-rendered pages, so a primed hydration never refetches. `resource(key, fetcher)` is a per-window keyed async memo apps route data loads through (concurrent callers share the in-flight fetch; rejections are never cached, so a later call retries). After a server render, `dehydrate(window)` (server entry) captures that window's settled resource values as a plain JSON-serializable object — pending or unserializable entries degrade to a client-side cache miss — and `serializeState(state)` (server entry) makes it safe to inline in an HTML script element (`<`, U+2028, U+2029 escaped). On the client, `primeResources(state)` seeds the resource cache before boot — ahead of `hydrate` and `init` alike — so primed keys resolve without ever invoking their fetcher and hydration settles from local data instead of the network. `renderToString` → `dehydrate` → embed → `primeResources` → `hydrate` is the full story; non-adopting apps pay no bytes.
- b0d0d35: Server rendering: new `@loom-js/core/server` entry with `renderToStringSync(app, { window, url })` — renders a loom app to an HTML string outside the browser (SSR at request time, SSG/prerender at build time) through the exact same render path the client runs, against a caller-supplied DOM (e.g. a linkedom `parseHTML` window). loom takes no new dependency; the browser bundle is untouched. (The async `renderToString`, the go-to entry for route-table apps, ships in this same release — see the unified-routing changeset.)

    **How it works**: rendering now resolves `window`/`document` (and every `instanceof`-checked DOM constructor) through a render-scoped provider (`src/lib/dom.ts`) that defaults to the real `window` in browsers — no client behavior change, benchmark-verified no measurable cost. `renderToStringSync` swaps the provider for the synchronous duration of a render, making concurrent server renders isolated by construction. The injected window is normalized for linkedom's gaps (`NodeFilter` constants, a plain-object `location` built from `url`, a `history` shim).

    **Server semantics**: `onCreated`/`onBeforeRender`/`onRendered` fire as usual; `onMounted`/`onUnmounted` never fire server-side. `defineElement` registrations are applied to each injected window automatically. Per-render lifecycle registrations are released after serialization, so long-running SSR processes don't accumulate.

    **Also fixed along the way**: importing `@loom-js/core` without a browser no longer crashes (router/routing/config touched `window` at module load — they now initialize lazily), and cached template fragments are re-cloned via `importNode` so custom elements upgrade correctly in whichever document is rendering.

- 542dd65: Core API follow-ups from the README scrub:

    - **BREAKING**: `init`'s `append?: boolean | null` prop is replaced by `placement?: 'replace' | 'append' | 'prepend'` (default `'replace'`). Migrate mechanically: `append: true` → `placement: 'append'`, `append: false` → `placement: 'prepend'`, `append: null`/omitted → omit.
    - `createRoutes`' previously-declared-but-dead `guard` option now works: `guard?: (routeValue: RouteValue) => boolean` runs on every valid route match with the candidate `RouteValue`; returning `false` suppresses the route emission (route effects & watchers stay silent, page content stays put) while the raw location layer still fires and the URL keeps the navigation — auth flows call `redirect()` inside the guard.
    - `lazyImport` now returns the typed `LazyImportActivity<ImportType>` (exported) on both cache paths, so `effect`/`watch`/`value()` carry `ImportType | undefined` without narrowing; `importLazy` is typed as `LazyImportActivity<ContextFunction | undefined>`.

- d032619: Type-surface cleanup (breaking, types-only — no runtime behavior changes).

    **Removed exports** (migration in parentheses): `ComponentArgs` (→ `ComponentOutputProps`), `ComponentProps` (→ `ComponentOutputProps`), `ComponentOptionalProps` (→ `ReservedProps`), `RenderFunction` (→ `TemplateFunction`), `RenderProps` (→ `ComponentOutputProps`), plus the dead `ComponentBaseArgs` (→ `ComponentBaseProps`), `GlobalConfig`, `GlobalWindow`, and `NodeFilter` (the DOM global was always used at runtime).

    **Required props are now enforced**: `Component<Props>` and `SimpleComponent<Props>` require the props argument when `Props` has at least one required member; propless calls still type-check when all props are optional.

    **New `simple()` factory**: the pass-through counterpart to `component()`. Wrap pass-through implementations in `simple<Props>(render)` — the render function always receives a props object (`{}` is supplied at runtime on propless calls), so it can destructure without a `= {}` default, while callers keep the conditional `SimpleComponent<Props>` signature. Bare functions annotated `SimpleComponent<Props>` with all-optional `Props` must otherwise tolerate `undefined` props themselves; migrating them to `simple()` is the intended pattern.

    **Tightened signatures**: `LifeCycleHandler`, `SyntheticRouteEventListener`, and `AppInitProps.onAppMounted` now return `void` instead of `any` (callbacks returning values still type-check); `ReactiveComponent` defaults to `<unknown, TemplateTagValue>`; `GetProps` falls back to `never`; `TaggedTemplate` declares its bound context as a proper `this` parameter. The `Props` generic now threads through `component()` end-to-end, so template functions see fully-typed props without casts.

- 2f3f84c: Docs-readiness: hash/anchor navigation & zero-value attributes.

    **Hash / anchor navigation** — `route()` now restores the native anchor jump its `preventDefault` suppresses. Same-page `#fragment` navigations scroll the matching `id` into view immediately (a bare `#` scrolls to the top) without waking the location/route activities; fragment-carrying navigations that change the route — including the initial page load, whose native scroll fires before lazily-imported content exists — scroll after the routed content renders. The deferred scroll is a single attempt (a missing target no-ops; the next navigation drops an unconsumed fragment), and `scrollIntoView()` leaves smoothness to the page's `scroll-behavior` CSS. Off-browser (server renders), the scroll paths are inert.

    **Zero-value attributes** — the falsy-removal rule for interpolated attribute values now exempts the number `0` in every attribute-setting path (attr slots, `$attrs` entries, `$`-prefixed passthroughs), matching the text path's existing zero-preservation. `tabindex=${0}` / `min=${0}` render `"0"`, and `value=${0}` sets the value property. Behavior change: `value={0}`-style bindings previously removed the attribute — `false`/`null`/`undefined`/`''` remain the removal idiom.

- b547065: Style bindings now apply by replacement: an object or array `style=` value (attr slot or `$attrs` entry) fully determines the element's inline style on each application, and a value resolving to zero properties removes the `style` attribute entirely — the template placeholder token can no longer leak into the DOM through an empty-resolving style value. Behavior change: a re-render whose new style value drops a property now removes that property from the element (previously it stayed applied), aligning object/array values with the string value's existing replace semantics. Entries within a single array value still merge in order.
- 9def3e9: Improve the framework console (`loomConsole` / `loom.console`) on three fronts. **Warnings and errors always surface**: `warn`/`error` bypass the debug gate entirely — attr-misuse warnings and the `hydrate`/`renderToString` `maxWait` expiry warnings now reach the console in development and production alike, with no `setDebug` opt-in (apps that relied on debug-off silence will newly see genuine warnings — intended). **Call-site attribution is fixed**: method access returns a native console method bound to the console (or a shared no-op when the gate is closed) instead of a wrapper closure, so DevTools attributes each message to the framework call site that logged it, not to `loom-console.ts`; the gate is read at property-access time, so don't cache method references. **Debug narration is tamed**: the per-value "should update" log folds into a collapsed `loom (Updating…)` group per update cycle, and the double-gating `console` scope is gone — each debug call site is gated once, by its own scope. `ConfigDebugAllowable` shrinks to `activity`, `creation`, `mutations`, `updates` (the `console`, `warn`, and `error` keys are removed — a type-level break for `setDebug`/`debugScope` callers passing them; runtime tolerates unknown keys).
- 64c8ea2: Add client hydration for pre-rendered pages: `hydrate({ app, root, globalConfig, onAppMounted, ready, maxWait })` boots on top of server-rendered markup with a single atomic swap once the app has settled — lazy route content and async activity work included — so the takeover is invisible (no shell/fallback flashes). The new `settled()` export is the underlying quiescence signal: it resolves when no framework-mediated async work (thenables returned by activity transforms) is pending for the current window, confirmed by one macrotask of quiet. `renderToString` → `hydrate` is now the complete pre-rendering story; `init`-only apps pay no bytes for it.
- 9cc3552: Unified routing: the two parallel routing systems (deprecated `routing.ts` pub/sub and the route-matching router) are now one layered pipeline per window — a raw location activity (always fires) whose match transform feeds the route activity — with a single history listener per router instance.

    **New API — layer 1 goes public**: `locationEffect(cb)` (effect over the raw `Location`, zero-config — no route table needed) and `watchLocation(handler)` (the watcher form, returns an unsubscriber). Named symmetric with layer 2's `routeEffect`/`watchRoute`.

    **Removed (breaking, pre-1.0)**: the legacy `routing.ts` module is gone without a deprecation window. Migrate `router(cb)` → `locationEffect(cb)`, `onRoute(e, opts)` → `route(e, opts)` (which additionally leaves modified clicks and already-consumed events to the browser), and `onRouteUpdate(handler)` → `watchLocation(handler)`.

    **SSR fixes**: `createRoutes` is now DOM-free at call time — calling it at module scope (the normal app shape) no longer crashes off-browser imports; it captures the route table into an app-global store (a repeat call replaces the table — last call wins) and history wiring defers to first use inside a DOM scope. Router instances are keyed by the provider window (`WeakMap`): the browser keeps exactly one router for the page's lifetime, while each server render's injected window resolves its own isolated instance, garbage-collected with the window.

    **New server entry export**: `renderToString(app, { window, url })` — the async, go-to server render. It renders through the same path as the synchronous primitive, drains settled route/lazy-import work (`createRoutes` route pages, `lazyImport`) until the markup is quiet, and resolves with the page content serialized; concurrent calls are safely serialized internally. The synchronous primitive is exported as `renderToStringSync` (Node's `readFile`/`readFileSync` naming convention: the unmarked name belongs to the recommended path) — it serializes only what settled synchronously, which for a route-table app is the shell/fallback.

- 4d3625c: `renderToString` now gates on the settlement signal (`settled()`) instead of the markup-quiet polling drain, so framework-tracked async work — async activity transforms, route/page imports, `lazyImport` — serializes fully however many macrotasks it spans, with unbounded chain depth. The wait is bounded by a new `maxWait` option on `RenderToStringOptions` (default `4000`ms, `Infinity` to disable — symmetric with `hydrate`'s `maxWait`): on expiry the render serializes what has landed and warns with the pending count via the debug-gated framework console. Async work outside an activity transform is invisible to the signal, as documented for `hydrate`.

### Patch Changes

- 406c309: Fix the array-reconciliation limitation: a fragment-rooted value (a named-slot region or a rootless `<>` fragment-template component) passed as an item of a children array now renders its nodes instead of stringifying to `"[object Text],[object HTMLDivElement]"`. Each such item reconciles as one group — reorders move all of its nodes together with node identity preserved for keyed items, truncation removes the whole group, kind changes (fragment ⇄ element ⇄ text) fully replace the previous rendering, and an item that resolves to zero nodes keeps an empty text anchor so a later update fills back in at the right position. Interpolating a region directly and passing it as a children-array item are now equivalent; no API change.
- b8f994b: Refactor special-attribute dispatch in `get-attr-update.ts` from a `switch(true)` to a factory map (`specialAttrUpdaterFactories`) with event/default fallbacks — behavior unchanged; new special attribute types now extend the map without touching dispatch logic.
- 00a0855: README scrub: document the full `activity` signature (transforms as the async-data path, `deep`/`force` options, complete return shape), all five life-cycle hooks with timing, the complete `init` props, and previously missing coverage for `simple`, `lazyImport`, and the boot config surface (`globalConfig`, `appendEvents`). Replace the retired `PrerenderSsgWebpackPlugin` example with the `renderToString` SSG idiom, and fix every broken code example — all examples now type-check against the package.

## 0.6.0

### Minor Changes

- b61b1d6: Core gains its kit-agnostic element components — the element-level survivors of the upcoming `@loom-js/tags` retirement, all tree-shakeable named exports:

    - **`RouteLink`** — an anchor wired to the SPA router: same-origin activations route via `route()` with no caller-supplied handler; `target="_blank"` and cross-origin hrefs fall through to the browser default.
    - **`Svg`** — sprite composition (`path` + `svgId` → `<use href="path#id">`, `fill="currentColor"`, `size`/`height`/`width`).
    - **`Picture`** — responsive image with the chooser built in: a `sources` array renders `<picture>` + `<source>`s + `<img>`; no sources renders the bare `<img>`. `SourceProps` exported as a type.
    - **`el(tagName)`** — a plain HTML tag as a memoized component value, for `is=` polymorphism, third-party render callbacks, and props transformers (`is=${el('footer')}`, `el('h2')({ children })`). Void tags render childless.

    Also fixes tree-shaking for these additions: top-level `component()` definitions now carry `/* @__PURE__ */` annotations, preserved through the build (`removeComments` dropped from the package tsconfig; terser configured with `preserve_annotations`), so bundlers drop unused element components entirely.

- cc42b73: `el(tagName)` widens its flat prop surface to match what the retired `@loom-js/tags` wrappers exposed, so converted delegators pass one shape to any root: `id` and `style` now map to their attributes alongside `className` (previously they only worked via `attrs`), and `onClick` binds the click listener (previously clicks required `on: { click }`). `PossibleAttrs` also admits `StyleProp` values on the type level — the runtime already handled style arrays in `$attrs`.
- cc11703: Custom element registration is now explicit, via a new `defineElement()` export.

    **Behavior change:** `component()` no longer registers a custom element. It previously called `registerCustomElement({ name: templateFunction.name, ... })`, deriving the element name from the render function's `.name`. That path was unreachable in practice — `registerCustomElement` bails on a falsy name, and the idiomatic form used everywhere (`component((html, props) => …)`) passes an anonymous arrow whose `.name` is `''`. Only the undocumented `component(function Named(…) {})` form ever defined an element. Nothing in this repo, `@loom-js/pink`, or `apps/loom` relied on it.

    **New API:** `defineElement(name, templateFunction, options?)` is `component()` plus registration, returning the same callable `Component` so it still composes inside loom templates. Use one or the other for a given component, never both.

    ```ts
    export const Card = component(
        (html, props) => html`
            …
        `
    ); // no element
    export const PinkButton = defineElement(
        'pink-button',
        (html, props) => html`
            …
        `
    ); // + <pink-button>
    ```

    - **Encapsulation is opt-in.** A registered element renders into the **light DOM** by default, where application and design-system CSS applies normally — inverting the previous `shadowInit = { mode: 'open' }` default, which would have rendered a themed component completely unstyled. Pass `options.shadow` to encapsulate, and `options.styles` to adopt stylesheets onto the shadow root. `mode` should stay `'open'`; `'closed'` adds no style encapsulation and only makes `element.shadowRoot` unreachable.
    - **Invalid and duplicate element names now throw** with a message naming the element, instead of silently returning. Names are used verbatim — the old `toKebabCase` derivation is gone.
    - **`register-custom-element` is no longer reachable from every consumer.** It is dropped from the `lib/templating` barrel and imported by path from `define-element`, and `@loom-js/core` is now marked `"sideEffects": false`. Verified: an `apps/loom` build, which never calls `defineElement`, no longer emits `customElements.define`, `attachShadow`, or the element class.
    - **Clearer warning** when a `$`-prefixed prop is set on a tag that is not a registered custom element (previously reported as "must be an object literal").
    - **First real coverage** for the feature — 16 cases covering explicit definition, `$`-attribute→camelCase prop mapping, uncoerced object/function props from a template, children pass-through, `<>…</>` fragment roots, both light-DOM and shadow paths, and the two error cases. It is also now documented in `packages/core/README.md`, which previously said nothing about custom elements.

    Registration of plain-function (`SimpleComponent`) components is intentionally out of scope — `defineElement` accepts a `TemplateFunction` only.

- 531d0de: Automatic unmount teardown: when a component's DOM is genuinely detached, its `activity.effect` subscriptions are disposed and released from the activity's scoped actions (cascading through child contexts), so detached trees stop re-rendering and are no longer pinned in memory; torn-down contexts re-subscribe cleanly on remount. Behavior fix included: a component _moved_ within the DOM (e.g. an array reorder) no longer fires a spurious `onUnmounted` or silently loses its lifecycle registration — `onUnmounted` now fires only for genuine removals.
- d563e70: Components can now receive multiple labelled content regions — named slots. A top-level child of a component element carrying a `slot="name"` label is grouped into that region and delivered as `props.slots.name`, with the unlabelled remainder staying ordinary `children`:

    ```ts
    const Card = component(
        (html, { children, slots }) => html`
            <article>
                <header>${slots?.header}</header>
                <div>${children}</div>
            </article>
        `
    );

    html`
        <${Card}>
            <h2 slot="header">Title</h2>
            <p>Body</p>
        </>
    `;
    ```

    The functional form is the same call the element syntax compiles to: `Card({ slots: { header: … }, children: … })`. Distribution is loom's in the light DOM only — `slot` attributes nested deeper than the region's top level (e.g. children of a shadow-rooted custom element) keep their native meaning and pass through untouched. Malformed labels (`slot=${name}`, valueless, unquoted, or empty) throw at transform time.

    Also fixes a latent fragment bug this feature surfaced: an array-valued interpolation at the top level of a fragment template (e.g. a named region forwarded into another component element's children) silently dropped its nodes — insertion now anchors on `parentNode`, which a `DocumentFragment` provides, instead of `parentElement`, which it does not.

- 2b57903: Reactive attribute bindings: `activity.bind(select?)` produces an `AttrBinding` usable as any template attribute value (standard attrs and `$attrs` entries) — the attribute applies the projected current value immediately and stays in sync with every activity update without re-rendering the component. Bindings are swap-safe across re-renders (at most one live subscription per attr slot) and are disposed automatically on unmount teardown. Also fixes a latent `$attrs` bug: a falsy entry value now removes the entry's own attribute instead of the literal `attrs` name.
- cff15a9: Component elements now accept spread props — `...${object}` in the attribute region spreads an interpolated object's entries into the props, exactly like the functional form always could:

    ```ts
    const PinkGridHeader = component<PinkGridHeaderProps>(
        (html, { attrs, className, id, on, slots, style }) => html`
            <${Header}
                ...${{ attrs, id, on, style }}
                className=${classNames(className, 'grid-header')}
            >
                ${slots?.col1}
            </>
        `
    );
    ```

    Spreads and named props apply with object-literal semantics: authored order, last-wins duplicates — `<${Header} ...${headerProps} className=${x}>` behaves exactly like `Header({ ...headerProps, className: x })`. Nullish and primitive spread values are a render-time no-op, matching `{ ...null }` in JS. A `slot` key inside a spread object arrives as an ordinary prop, never as a slot label (labels resolve at transform time), and markup-derived `children`/`slots` still win over spread-supplied ones. `...` anywhere other than immediately before an interpolation throws at transform time.

- 37833ac: Reactive subscriptions are now disposable: `reactiveEffect` returns an `Unsubscriber` that permanently stops the effect and removes it from every dependency set (idempotent, safe to call mid-trigger), `activity(...).watch` returns that unsubscriber, and `watchRoute` finally honors its documented unsubscriber contract. `activity.effect` render subscriptions are unchanged (context-managed); automatic unmount-driven teardown is a planned follow-up.
- 78975d7: Components now compose in templates using element syntax with attribute-style props:

    ```ts
    html`
        <${PinkButton}
            isOnlyIcon
            icon="icon-menu"
            onClick=${() => toggleSideNav(null)}
        />
    `;
    ```

    This is sugar over the existing `${Component({ … })}` composition form — the transform rewrites component tags before the native parser runs, once per template call site, with no new runtime semantics. Props come as boolean shorthand (`flag`), quoted static strings (`icon="icon-menu"`), and interpolated JS values passed by reference (`onClick=${fn}`); prop names are taken verbatim. Children go between the opening tag and the single closing form `</>`, reaching the component as its `children` prop in its own context. `key=${…}` participates in keyed reconciliation as usual. Malformed component syntax throws on first render, naming the offending construct, instead of silently mis-rendering. Templates without component tags pass through the pipeline byte-identical.

    Also fixes a latent bug for rootless (`<>`) templates: a top-level dynamic slot left `ctx.root` referencing detached placeholder nodes, because the root node-list was captured before path wiring replaced them.

### Patch Changes

- a32352e: Fix array-valued `activity()` reconciliation so effects no longer re-render (and DOM nodes no longer repaint) when an array update carries the same content.

    - `resolveCurrentValue` now shallow-clones array values, so `value()` and the stored current value are reference-isolated and can't be mutated to defeat change detection.
    - `shouldUpdate` gains an array branch gated on `deep`: with `{ deep: true }`, a same-content array update (new reference, equal elements in order) is treated as unchanged and does not re-run subscribed effects. `force` / `update(value, true)` still overrides.
    - Array reconciliation now honors a falsy context `key` (`0`/`''`) instead of collapsing it to the index (`?? i`), enabling value-keyed reuse for consumers that pass a stable `key` (e.g. `.map((item) => Component({ key: item }))`). Reordering such a list reuses each item's existing DOM node instead of repainting by position.
    - Removed leftover debug `console.log`s from `activity`, `component`, and the array text updater.

    Note: the numeric-key limitation originally noted here (numeric keys colliding with the index-based fallback keyspace during the outer interpolation's re-reconciliation) is resolved in the same release — see the accompanying `array-double-reconciliation` changeset. Both string and numeric keys now reuse their DOM node across a reorder.

- 15a96de: Fix keyed array reconciliation for numeric keys by making child-context cleanup non-destructive during the outer interpolation's re-reconciliation pass.

    An array driven by `activity.effect(...)` is reconciled twice into the same `parentCtx.children` map: first by the effect's own render (with the item **context functions**, keyed by each item's `key`), then again by the surrounding `${...}` interpolation (with the **already-resolved DOM nodes**, which carry no key and therefore fall back to the index keyspace). The second pass took `appendChildContext`'s non-`ContextFunction` branch and ran `children.delete(key)`, wiping the child context of any keyed item whose `key` equalled an index — so numeric keys (`1`, `2`, …) lost their context and their nodes were recreated on the next reorder.

    - `appendChildContext` now skips the cleanup delete when the reconciled value is a DOM `Node`. Legitimate component→text/primitive cleanup is preserved.
    - The public `key` prop is widened from `string` to `number | string`, matching the `children` map's existing `Map<number | string, …>` keyspace.

    This resolves the numeric-key limitation documented in the previous array-reconciliation release; numeric and string keys now both reuse their DOM node across a reorder.

- fc33c15: Remove leftover debug `console.log` calls from custom element registration.

    `registerCustomElement` logged the resolved props on every custom element
    instantiation, and logged the mounted context again after mount — noise that
    reached consumer consoles in the published build. Both are gone.

    Also corrects the prop type passed to the component function during custom
    element instantiation (`ComponentInputProps` rather than the resolved
    `ComponentProps`). Type-level only; the value passed at runtime is unchanged.

- c427e40: Fix array-valued slot reconciliation: `appendChildContext` now returns a persistent child context for array values (kept under a derived `` `${key}[]` `` keyspace so it can never collide with a component context at the same slot key). Re-reconciling an array slot now reuses each item's live context, DOM node, and activity subscription instead of rebuilding from a throwaway context — fixing duplicated subtrees and accumulating `activity.effect` subscriptions when an effect re-renders a component with array `children` (e.g. the docs TOC toggle duplicating the whole docs container).
- a2ca4d2: `route()` now leaves every modified or already-consumed link activation to the browser. Previously only ctrl/cmd-clicks were excepted; shift-clicks (new window) and alt-clicks (download) were hijacked into an in-place SPA navigation, and events another handler had already `preventDefault()`ed were re-claimed. The guard now covers `ctrlKey`, `metaKey`, `shiftKey`, `altKey`, and `defaultPrevented`. Middle-clicks were never affected (they fire `auxclick`, not `click`).

    Internal: the `Router` class's route matching and param extraction moved into pure module-level helpers (`matchRoute`, `extractParams`) with no public API change, resolving the file's standing SRP audit entry.

## 0.5.2

### Patch Changes

- 8d36e85: @loom-js/loom:

    - Set custom style of italic node in rich text component & some minor cleanup.
    - Fixed the width of the side nav skeleton loader.
    - Update aside & side navigation behavior - will be scrollable when nav is taller than the screen & sticky when scrolling main content.
    - Add Github logo SVG to the layout header.
      @loom-js/core:
    - Update attribute update logic for style attribute - will now call `style.setProperty` when the property value is zero.
      @loom-js/pink:
    - `PinkSideNav` now uses `Nav` instead of `Div` as its default dynamic root node - updated for better semantics.
    - Add `display: contents` to `PinkTopNav` to more easily style their contents for flex alignment.
      @loom-js/tags:
    - Cleanup (remove) expected prop `title` from `Link` - can be passed w/ prop`attrs`.

    Add new environment variable for setting the Contentful GraphQL query variable for fetching preview vs. published content & connect them to the appropriate environments.

## 0.5.1

### Patch Changes

- 97df6b7: New utils, app enhancements, core fixes, and pink improvements.

## 0.5.0

### Minor Changes

- 41f2d14: Significant updates to core routing including refactoring exports into a class-based singleton & adding `createRoutes` which sets up app routing for pages using lazy loading, supporting code splitting.

    Pink Storybook stories completed for existing & newly added pink components while fixing a bunch of type errors and successful deployed builds.

    Added a new block component, footer, to tags' blocks.

## 0.4.1

### Patch Changes

- 1203343: Array value render optimization using `key`.

## 0.4.0

### Minor Changes

- d4c1db8: Storybook added for @loom-js/pink & other minor updates

## 0.3.28

### Patch Changes

- 6937dc7: Resolve distribution files for inclusion

## 0.3.27

### Patch Changes

- f6da399: CI & Package fixes.

## 0.3.26

### Patch Changes

- 8f1c5a0: Get all packages and apps to play well together in a monorepo setting using turbo repo for task orchistration.
