## MODIFIED Requirements

### Requirement: The prerender phase runs in every command that produces output

When `prerender` is configured, `loom build` SHALL add `prerender.entry` to the client build as `static/js/prerender`. A production `loom build` SHALL load it from `outDir` after bundling and, for every route returned by `prerender.routes(bundle)` that is not selected `client`: render through the bundle's `prerenderRoute(url, window, request, { holes: true, islands: true })` against a fresh `linkedom` window, select the route's render mode from the output's dependencies outside its holes and its hydration mode from the output's islands, run `prerender.validate`, and, for routes selected `static`, inject markup and state into the route's shell through the core boot contract and write `<outDir>/<route>/index.html`, with include markers in place of its holes. `prerender.setup(bundle)` SHALL run once before enumeration, and `prerender.artifacts({ bundle, outDir, mode })` SHALL run once after every route is written. A development run SHALL pass `{ holes: false, islands: false }`.

#### Scenario: Routes enumerated by the app

- **WHEN** `prerender.routes` returns `['/', '/docs/a', '/docs/b']` and each selects static
- **THEN** `index.html`, `docs/a/index.html` and `docs/b/index.html` carry rendered markup and a populated state script, and no other route is rendered

#### Scenario: Request-rendered route not written

- **WHEN** `prerender.routes` returns `/account` and it selects server or reactive
- **THEN** `/account` is rendered once as the probe and validated, and no public `account/index.html` with rendered markup is written

#### Scenario: Validation failure fails the build

- **WHEN** `prerender.validate` throws for a route
- **THEN** `loom build` exits non-zero with that error and does not emit the route

#### Scenario: Missing render export

- **WHEN** the prerender entry does not export `prerenderRoute`
- **THEN** the build fails naming the missing export before any route is rendered

#### Scenario: Output without dependencies

- **WHEN** `prerenderRoute` returns `{ html, state }` with no `dependencies`
- **THEN** the route is treated as depending on nothing and selects static under auto

#### Scenario: Entry that ignores the islands option

- **WHEN** `prerenderRoute` doesn't pass `islands` to `renderPage`
- **THEN** the output has no islands and every route hydrates as the whole app, as it would without islands

#### Scenario: Entry that ignores the holes option

- **WHEN** `prerenderRoute` doesn't pass its fourth argument to `renderPage` and a component below the root reads a cookie
- **THEN** the output has no holes and the route selects server, as it would without holes

#### Scenario: Dev renders no routes by default

- **WHEN** `loom dev` runs with `prerender` configured and without `--prerender`
- **THEN** the prerender bundle is loaded for `setup` and `artifacts`, `routes` and `validate` never run, and shells keep empty boot slots

#### Scenario: Dev renders routes on request

- **WHEN** `loom dev --prerender` runs
- **THEN** the full phase runs on start and after every successful rebuild, and each enumerated route not selected `client` is served with rendered markup and a populated state script that the client hydrates, whatever its selected mode, with no include markers
