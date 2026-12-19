# island-delivery Delta

## MODIFIED Requirements

### Requirement: Hydration mode follows the probe

Each enumerated route that is rendered (static, reactive or server) SHALL be probed with `islands: true`. Under `auto`, the probe SHALL propose `islands` for a route whose root isn't interactive and `app` otherwise, and the build's hydration decision SHALL confirm or reject the proposal for routes that have islands. A route with no islands, no interactive root and no holes that `render.stitch: 'client'` leaves to the browser is script-free: it SHALL ship no JS, whatever the decision and in `loom prerender` re-runs, unless pinned to `app`. Under `auto`, a route with no islands and no interactive root that has such holes SHALL hydrate as `app`; pinned to `islands`, it SHALL fail the build, naming the route and its options. An explicit `islands` route whose root is interactive SHALL fail the build, naming the route, the root's signals and the component. Unenumerated paths and `client` routes SHALL hydrate as `app`.

#### Scenario: Docs page with two islands

- **WHEN** `/docs/a`'s probe finds islands at `SearchTrigger` and `ThemeToggle` and a static root, and the decision keeps islands
- **THEN** `/docs/a` hydrates as islands

#### Scenario: Islands rejected

- **WHEN** `/docs/a`'s probe finds islands and a static root, and the decision rejects islands
- **THEN** `/docs/a` hydrates as `app`

#### Scenario: Fully static page

- **WHEN** `/legal`'s probe finds no islands, no holes and a static root
- **THEN** `/legal`'s page has no module scripts, whether the decision keeps or rejects islands, and its report line says it loads no JS

#### Scenario: Explicit islands contradicted

- **WHEN** `render.hydrate.routes` sets `'/': 'islands'` and the root subscribes to an `activity()`
- **THEN** the build fails naming `/`, `activity` and the root component

#### Scenario: Re-rendering a static page

- **WHEN** `loom prerender` runs against a build with no islands entry in which `/legal` is script-free
- **THEN** `/legal`'s page still has no module scripts

#### Scenario: Static page with client-stitched holes

- **WHEN** `/list`'s probe finds no islands, a static root and 12 holes, and `render.stitch` is `'client'`
- **THEN** `/list` hydrates as `app` and its holes are filled in the browser

#### Scenario: Static page with host-stitched holes

- **WHEN** `/list` is the same and `render.stitch` is `'ssi'`
- **THEN** `/list`'s page has no module scripts

#### Scenario: Static page pinned to the app

- **WHEN** `render.hydrate.routes` sets `'/legal': 'app'`
- **THEN** `/legal`'s page scripts the app entry

### Requirement: The islands entry

When any probed route that hydrates as islands has islands, the build SHALL rebuild the client with one islands entry, as an entry of the same client build, whose registry holds a lazy importer per source key of an island the probes found, which imports `render.hydrate.setup` when set, primes the page state, and calls `hydrateIslands`; the routes SHALL then render again against that build. When no route has islands, the build SHALL produce no islands entry, and every route that hydrates as `app` SHALL get the shell a build without islands gives it. An island page with islands SHALL load only the chunks of its own islands' importers. The shell of a route with islands SHALL script the islands entry instead of the app entry. Every island-route shell SHALL link the same stylesheets an app-hydrated shell of that route links. No shell SHALL script-tag an island chunk.

#### Scenario: Island-route shell

- **WHEN** `/docs/a` hydrates as islands
- **THEN** its shell scripts the islands entry, links the app and route stylesheets, and references neither the app entry nor any island chunk

#### Scenario: No island routes

- **WHEN** every route's root is interactive
- **THEN** no islands entry is built and every shell is what it would be without islands

#### Scenario: Static components left out

- **WHEN** `TopicBody` is only ever outside islands and is reached only through the route page
- **THEN** no file the islands entry loads contains `TopicBody`'s code

### Requirement: Island pages can upgrade to the app

With `navigation: 'upgrade'`, the shell of every route with islands SHALL expose the app entry's URL to the page, and the islands entry SHALL pass it with the build's document routes as `hydrateIslands`' upgrade. With `navigation: 'document'`, the islands entry SHALL pass no upgrade and island shells SHALL carry no app entry URL. When no route has islands, no shell SHALL carry the URL. In both cases no island-route shell SHALL script-tag or preload the app entry at boot.

#### Scenario: Default build

- **WHEN** `/` hydrates as islands and `navigation` is unset
- **THEN** `/`'s shell exposes the app entry URL without loading it, and clicking a link to an app route upgrades the page

#### Scenario: Document navigation

- **WHEN** `navigation` is `'document'`
- **THEN** island shells carry no app entry URL, and links on island pages load documents

#### Scenario: Only script-free island routes

- **WHEN** the decision rejects islands and `/legal` is script-free
- **THEN** no shell carries the app entry URL, and every shell lists `/legal` in its document routes
