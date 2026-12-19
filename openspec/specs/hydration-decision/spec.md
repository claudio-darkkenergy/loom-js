# hydration-decision Specification

## Purpose

How `render.hydrate.mode: 'auto'` decides whether a production build keeps the islands its probe found or hydrates the whole app, from measurements of the build's own output.

## Requirements

### Requirement: Auto keeps islands only when they pay off

Under `auto`, when the probe finds islands on any route `auto` chose them for, the build SHALL keep them only if three checks hold, and SHALL otherwise hydrate every such route as `app`. Script-free routes SHALL NOT take part: they count toward no check, a rejection leaves them script-free, and a build whose only `auto` island routes are script-free SHALL make no decision. The checks SHALL compare the app-only client build made before the islands rebuild with the islands build, in gzip bytes of the module scripts each route's page loads, with their static imports:

1. Every route with islands that `auto` chose loads less JS at boot than its app page did in the app-only build.
2. Every route that hydrates as `app` loads no more JS in the islands build than in the app-only build.
3. With `navigation: 'upgrade'`, for every route with islands that `auto` chose, the app JS its first upgrade fetches (the app entry's closure minus the files the route loaded at boot) is no more than `render.hydrate.upgradeBudgetKb` (default 20 KB). With `navigation: 'document'` this check SHALL pass.

The checks SHALL be computed from the output, with no browser, so the same sources give the same decision.

#### Scenario: Islands pay off

- **WHEN** a build's island routes load less JS than their app pages, and its app routes load the same JS in both builds
- **THEN** the island routes hydrate as islands

#### Scenario: App routes get heavier

- **WHEN** `/docs/a` hydrates as `app` and loads 55.9 KB in the islands build against 54.9 KB in the app-only build
- **THEN** every route with islands hydrates as `app`, and the build names check 2, `/docs/a` and both sizes

#### Scenario: Upgrade over budget

- **WHEN** `navigation` is `'upgrade'`, `upgradeBudgetKb` is unset, and `/`'s first upgrade fetches 26 KB of app JS
- **THEN** every route with islands hydrates as `app`, and the build names check 3, `/`, 26 KB and the 20 KB budget

#### Scenario: Upgrade within a set budget

- **WHEN** `upgradeBudgetKb` is 30 and `/`'s first upgrade fetches 26 KB of app JS
- **THEN** check 3 passes

#### Scenario: Document navigation

- **WHEN** `navigation` is `'document'`
- **THEN** check 3 passes

#### Scenario: Only script-free routes to decide

- **WHEN** `hydrate.routes` pins `'/docs/*': 'islands'`, and the only other island route is `/legal`, which is script-free
- **THEN** the build makes no decision, bundles the islands build once, and `/legal` ships no JS

### Requirement: Explicit choices skip the decision

Routes pinned to islands by `mode: 'islands'` or `hydrate.routes` SHALL hydrate as islands whatever the checks find, and the checks SHALL cover only routes `auto` chose. When the decision rejects islands and pinned island routes remain, the fallback build SHALL keep an islands entry for their components only.

#### Scenario: Pinned island route survives a rejection

- **WHEN** `hydrate.routes` pins `'/': 'islands'`, and `auto` chose islands for `/about` but check 2 fails
- **THEN** `/` hydrates as islands, `/about` as `app`, and the islands entry holds only `/`'s island components

### Requirement: A rejected decision rebuilds without the rejected islands

When the decision rejects islands, the build SHALL rebuild the client without the rejected islands and render the routes again, so the output holds no islands entry code for rejected routes and no rejected route's shell scripts it.

#### Scenario: Output after a rejection

- **WHEN** the decision rejects islands and no route is pinned
- **THEN** the output has no islands entry, script-free routes' pages have no module scripts, and every other page scripts the app entry

### Requirement: The decision is reported and recorded

The build SHALL report one hydration decision line after the route lines, naming the mode, and either each failed check with its worst route and figures or the figures that passed. `server/manifest.json` SHALL record `hydrate: { mode, source, checks }`, one entry per check with whether it passed, its route and its figures. A route `auto` would have made an island and the decision made `app` SHALL say so on its report line. `loom prerender` against an existing build SHALL report the recorded decision.

#### Scenario: Rejected build report

- **WHEN** check 2 fails on `/docs/a`
- **THEN** the report has a line naming `app`, check 2, `/docs/a` and both sizes, and `/`'s route line says islands were rejected

#### Scenario: Re-running prerender

- **WHEN** `loom prerender` runs against a build whose decision rejected islands
- **THEN** its report gives the recorded decision, not that the build has no islands entry
