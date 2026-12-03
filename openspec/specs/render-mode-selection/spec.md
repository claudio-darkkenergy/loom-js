# render-mode-selection Specification

## Purpose

Defines how `loom build` chooses each route's render mode (static, reactive, server or client) from what the route's render depends on, how an app overrides that choice, and how the build reports it.

## Requirements

### Requirement: Four render modes

Every path a build serves SHALL have exactly one render mode. `static`: rendered at build time and served as a file until the next deploy. `reactive`: rendered on request, shared through the CDN, and invalidated when a resource it read changes. `server`: rendered on every request and never shared. `client`: served the empty shell and rendered in the browser.

#### Scenario: Each mode's output

- **WHEN** a build selects `/a` static, `/b` reactive, `/c` server and `/d` client
- **THEN** only `a/index.html` is written with rendered markup among the public files, and the manifest lists all four with their modes

### Requirement: The render config

The config SHALL accept `render: { mode?, routes? }`. `mode` SHALL be `'auto'` (default) or one of the four modes, applied to every enumerated route without a matching rule. `routes` SHALL map path patterns to a mode. A pattern is an exact path or a prefix ending in `/*`, and the longest matching pattern wins.

#### Scenario: Longest pattern wins

- **WHEN** `render.routes` has `'/account/*': 'server'` and `'/account/help': 'static'`
- **THEN** `/account/help` is static and `/account/orders` is server

#### Scenario: Invalid rule

- **WHEN** a rule names a mode that is not one of the four
- **THEN** the build fails naming the pattern before any route is rendered

### Requirement: Automatic selection follows the probe render

Under `auto`, the build SHALL render each enumerated route once without request headers or cookies (the probe) and select from the reads outside its holes: `server` when the probe recorded a visit dependency outside every hole; otherwise `reactive` when it recorded a resource dependency outside every hole and the prerender bundle exports at least one content source in `changeSources`; otherwise `static`. Reads inside holes SHALL NOT decide the route's mode. Auto SHALL never select `client` for an enumerated route.

#### Scenario: Visit read selects server

- **WHEN** `/account` renders `visit().cookie('session')` in its root component and has no rule
- **THEN** `/account` is server and its reason names `cookie:session` and the component that read it

#### Scenario: Resource read with a change source selects reactive

- **WHEN** `/docs/a` calls `resource('page:a', …)`, reads no visit input, and the bundle exports `changeSources` with one source
- **THEN** `/docs/a` is reactive and its reason names `page:a`

#### Scenario: No change source selects static

- **WHEN** the same route renders and the bundle exports no `changeSources`
- **THEN** `/docs/a` is static, as it would be without this feature

#### Scenario: Personalized docs page stays cacheable

- **WHEN** `/docs/a` reads `page:a` in its body, `AccountMenu` reads `cookie:session`, and the bundle exports a change source
- **THEN** `/docs/a` is reactive with one private hole, `AccountMenu-0`

#### Scenario: Probe failure fails the build

- **WHEN** a probe render throws
- **THEN** the build fails with that error, as a prerender render failure does today

### Requirement: Explicit modes are checked against the probe

An explicit `static` or `reactive` mode on a route whose probe recorded a visit dependency outside every hole SHALL fail the build, naming the route, each such visit dependency and the component that read it. Visit reads inside holes SHALL NOT fail it. An explicit `server` SHALL be accepted regardless of the probe, and its route SHALL render whole, with no include markers. An explicit `client` route SHALL NOT be rendered.

#### Scenario: Static contradicts a visit read

- **WHEN** `render.routes` sets `'/account': 'static'` and its root component reads `header:accept-language`
- **THEN** the build fails naming `/account`, `header:accept-language` and the component

#### Scenario: Explicit static with a hole

- **WHEN** `render.routes` sets `'/': 'static'` and `/` reads a cookie only inside `AccountMenu`
- **THEN** the build succeeds and writes `/` as a static shell with one hole

#### Scenario: Explicit server renders whole

- **WHEN** `render.routes` sets `'/account': 'server'` and its probe found a hole
- **THEN** `/account` renders per request without include markers

#### Scenario: Client is never rendered

- **WHEN** `render.routes` sets `'/editor': 'client'` and `prerender.routes` returns `/editor`
- **THEN** `/editor` is not rendered and is served the pristine shell

### Requirement: Paths no route enumerates

A path `prerender.routes` does not return SHALL take the mode of its longest matching `render.routes` rule when that mode is `server` or `reactive`, and SHALL otherwise be `client`, served by today's shell fallback.

#### Scenario: Reactive rule covers new content

- **WHEN** `render.routes` has `'/docs/*': 'reactive'` and a topic published after the build is requested at `/docs/new`
- **THEN** the handler renders it on request and the response is tagged like any reactive route

#### Scenario: No rule keeps the fallback

- **WHEN** `/unknown` matches no rule and is not enumerated
- **THEN** it is served the pristine root shell exactly as today

### Requirement: The build reports every selection

A production build SHALL print one line per enumerated route and per rule pattern giving its mode and reason, and SHALL write `server/manifest.json` under `outDir` listing each route and pattern with its mode, whether it was explicit or automatic, and its visit and resource dependencies. Visit values SHALL never appear in the report or manifest.

#### Scenario: Manifest content

- **WHEN** a build selects `/` static automatically and `/account` server because of `cookie:session` in `AccountMenu`
- **THEN** the manifest lists `/` as `{ mode: 'static', source: 'auto' }` with its dependencies and `/account` as `{ mode: 'server', source: 'auto' }` with `{ name: 'cookie:session', component: 'AccountMenu' }` among its visit dependencies

#### Scenario: All-static build

- **WHEN** every route selects static and no rule is server or reactive
- **THEN** the manifest is still written and no server handler is emitted
