# Spec Delta

## MODIFIED Requirements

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
