## MODIFIED Requirements

### Requirement: The hydrate config

The config SHALL accept `render.hydrate: { mode?, navigation?, routes?, setup? }`. `mode` SHALL be `'auto'` (default), `'app'` or `'islands'`. `navigation` SHALL be `'upgrade'` (default) or `'document'`. `routes` SHALL map path patterns to `'app'` or `'islands'`, with the same pattern rules as `render.routes`. `setup` SHALL name a module the islands entry imports before hydrating. An unknown mode or navigation SHALL fail the build naming it before any route renders.

#### Scenario: Pinned route

- **WHEN** `render.hydrate.routes` sets `'/docs/*': 'app'`
- **THEN** every `/docs/*` route hydrates the whole app whatever its probe found

#### Scenario: Unknown navigation

- **WHEN** `render.hydrate.navigation` is `'prefetch'`
- **THEN** the build fails naming `navigation` and `'prefetch'` before any route renders

### Requirement: The report and manifest describe client cost

Each route's report line SHALL give its hydration mode and its islands, and SHALL compare the JS it loads at boot (the islands entry and its islands' chunks, or the app entry and the route's page chunk) with what an app-hydrated page of that route loads: the app entry and the route's page chunk. The manifest SHALL record the hydration mode, whether it was explicit or automatic, the islands with source keys and signals, and the root's signals for `app` routes.

#### Scenario: Report line

- **WHEN** `/docs/a` hydrates as islands at `SearchTrigger` and `ThemeToggle`
- **THEN** its report line names `islands`, both islands, and its boot JS beside the app page's boot JS for `/docs/a`

#### Scenario: App page counts its route chunk

- **WHEN** `/` hydrates as `app` and its page component is a lazy route chunk
- **THEN** its report line's boot JS includes that chunk, not only the app entry

## ADDED Requirements

### Requirement: Island pages can upgrade to the app

With `navigation: 'upgrade'`, every island-route shell SHALL expose the app entry's URL to the page, and the islands entry SHALL pass it with the build's document routes as `hydrateIslands`' upgrade. With `navigation: 'document'`, the islands entry SHALL pass no upgrade and island shells SHALL carry no app entry URL. In both cases no shell SHALL script-tag or preload the app entry at boot.

#### Scenario: Default build

- **WHEN** `/` hydrates as islands and `navigation` is unset
- **THEN** `/`'s shell exposes the app entry URL without loading it, and clicking a link to an app route upgrades the page

#### Scenario: Document navigation

- **WHEN** `navigation` is `'document'`
- **THEN** island shells carry no app entry URL, and links on island pages load documents
