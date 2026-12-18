# island-delivery Specification

## Purpose

Defines how `loom build` chooses each route's hydration mode, how it maps island components to modules, the generated islands entry and the shells that load it, and how the report and manifest describe each route's client cost.

## Requirements

### Requirement: The hydrate config

The config SHALL accept `render.hydrate: { mode?, navigation?, routes?, setup?, upgradeBudgetKb? }`. `mode` SHALL be `'auto'` (default), `'app'` or `'islands'`. `navigation` SHALL be `'upgrade'` (default) or `'document'`. `routes` SHALL map path patterns to `'app'` or `'islands'`, with the same pattern rules as `render.routes`. `setup` SHALL name a module the islands entry imports before hydrating. `upgradeBudgetKb` SHALL be a number of gzip KB, 0 or more, defaulting to 20. An unknown mode or navigation, or an invalid budget, SHALL fail the build naming it before any route renders.

#### Scenario: Pinned route

- **WHEN** `render.hydrate.routes` sets `'/docs/*': 'app'`
- **THEN** every `/docs/*` route hydrates the whole app whatever its probe found

#### Scenario: Unknown navigation

- **WHEN** `render.hydrate.navigation` is `'prefetch'`
- **THEN** the build fails naming `navigation` and `'prefetch'` before any route renders

#### Scenario: Invalid upgrade budget

- **WHEN** `render.hydrate.upgradeBudgetKb` is `-5`
- **THEN** the build fails naming `upgradeBudgetKb` before any route renders

### Requirement: Hydration mode follows the probe

Each enumerated route that is rendered (static, reactive or server) SHALL be probed with `islands: true`. Under `auto`, the probe SHALL propose `islands` for a route whose root isn't interactive and `app` otherwise, and the build's hydration decision SHALL confirm or reject the proposed islands. A route with no islands and no interactive root SHALL ship no JS when its islands are kept. An explicit `islands` route whose root is interactive SHALL fail the build, naming the route, the root's signals and the component. Unenumerated paths and `client` routes SHALL hydrate as `app`.

#### Scenario: Docs page with two islands

- **WHEN** `/docs/a`'s probe finds islands at `SearchTrigger` and `ThemeToggle` and a static root, and the decision keeps islands
- **THEN** `/docs/a` hydrates as islands

#### Scenario: Islands rejected

- **WHEN** `/docs/a`'s probe finds islands and a static root, and the decision rejects islands
- **THEN** `/docs/a` hydrates as `app`

#### Scenario: Fully static page

- **WHEN** `/legal`'s probe finds no islands and a static root, and the decision keeps islands
- **THEN** `/legal`'s shell has no script tags

#### Scenario: Explicit islands contradicted

- **WHEN** `render.hydrate.routes` sets `'/': 'islands'` and the root subscribes to an `activity()`
- **THEN** the build fails naming `/`, `activity` and the root component

### Requirement: Components carry source keys

The build SHALL inject a source key (module path relative to the project root, `#`, export name) for every exported top-level `component()` or `defineElement()` binding into the prerender bundle of every production build, whether or not `devtools` is on. Client output SHALL carry no source-key annotations; the only source keys in client output SHALL be the islands entry's registry keys, one per island component. Core SHALL report the key as an island's `source`.

#### Scenario: Source key

- **WHEN** `src/components/ThemeToggle.ts` exports `ThemeToggle = component(…)`
- **THEN** an island at it reports `source: 'src/components/ThemeToggle.ts#ThemeToggle'`

#### Scenario: Client output carries no source keys

- **WHEN** an app with island routes is built in production mode
- **THEN** no client chunk carries a source-key annotation, the islands entry holds exactly the source keys of its island importers, and every other client chunk holds none

### Requirement: The islands entry

When any probed route hydrates as islands, the build SHALL rebuild the client with one islands entry, as an entry of the same client build, whose registry holds a lazy importer per source key of an island the probes found, which imports `render.hydrate.setup` when set, primes the page state, and calls `hydrateIslands`; the routes SHALL then render again against that build. When no route hydrates as islands, the build SHALL produce no islands entry and its output SHALL match a build without islands. An island page SHALL load only the chunks of its own islands' importers. Island-route shells SHALL script the islands entry instead of the app entry and SHALL link the same stylesheets an app-hydrated shell of that route links. No shell SHALL script-tag an island chunk.

#### Scenario: Island-route shell

- **WHEN** `/docs/a` hydrates as islands
- **THEN** its shell scripts the islands entry, links the app and route stylesheets, and references neither the app entry nor any island chunk

#### Scenario: No island routes

- **WHEN** every route's root is interactive
- **THEN** no islands entry is built and every shell is what it would be without islands

#### Scenario: Static components left out

- **WHEN** `TopicBody` is only ever outside islands and is reached only through the route page
- **THEN** no file the islands entry loads contains `TopicBody`'s code

### Requirement: Island routes dehydrate only island data

An island-route page's state script SHALL contain only the resources read inside its islands and holes.

#### Scenario: Trimmed state

- **WHEN** `/docs/a` reads `page:a` only in `TopicBody` and `search:index` only in `SearchTrigger`
- **THEN** its state script contains `search:index` and not `page:a`

### Requirement: Shells list document routes

Every shell SHALL expose the build's document routes (every island route, and every `server` route and rule pattern) to the page in the same way it exposes route assets.

#### Scenario: Document routes in the shell

- **WHEN** `/docs/*` hydrates as islands and `/account` is server
- **THEN** every shell carries both in its document routes

### Requirement: The report and manifest describe client cost

Each route's report line SHALL give its hydration mode and its islands, and SHALL compare the JS it loads at boot (the islands entry and its islands' chunks, or the app entry and the route's page chunk) with what an app-hydrated page of that route loads: the app entry and the route's page chunk. The manifest SHALL record the hydration mode, whether it was explicit or automatic, the islands with source keys and signals, the root's signals for `app` routes, and the build's hydration decision.

#### Scenario: Report line

- **WHEN** `/docs/a` hydrates as islands at `SearchTrigger` and `ThemeToggle`
- **THEN** its report line names `islands`, both islands, and its boot JS beside the app page's boot JS for `/docs/a`

#### Scenario: App page counts its route chunk

- **WHEN** `/` hydrates as `app` and its page component is a lazy route chunk
- **THEN** its report line's boot JS includes that chunk, not only the app entry

#### Scenario: Manifest records the decision

- **WHEN** a build's decision rejects islands
- **THEN** `server/manifest.json` has `hydrate.mode` `app`, `hydrate.source` `auto`, and the failed check with its route and figures

### Requirement: Island pages can upgrade to the app

With `navigation: 'upgrade'`, every island-route shell SHALL expose the app entry's URL to the page, and the islands entry SHALL pass it with the build's document routes as `hydrateIslands`' upgrade. With `navigation: 'document'`, the islands entry SHALL pass no upgrade and island shells SHALL carry no app entry URL. In both cases no shell SHALL script-tag or preload the app entry at boot.

#### Scenario: Default build

- **WHEN** `/` hydrates as islands and `navigation` is unset
- **THEN** `/`'s shell exposes the app entry URL without loading it, and clicking a link to an app route upgrades the page

#### Scenario: Document navigation

- **WHEN** `navigation` is `'document'`
- **THEN** island shells carry no app entry URL, and links on island pages load documents

### Requirement: App routes load no island runtime

In a build with island routes, the scripts an app-hydrated route loads at boot SHALL NOT contain the island runtime. Island routes SHALL load it through the islands entry.

#### Scenario: App route in an islands build

- **WHEN** the islands fixture is built with at least one island route and one app route
- **THEN** no script the app route loads, directly or through static imports, contains the island runtime, and the island route's scripts do

#### Scenario: Calling the island boot directly

- **WHEN** an app boots island pages without `loom build`
- **THEN** it imports `hydrateIslands` from `@loom-js/core/islands`, and `@loom-js/core` no longer exports it
