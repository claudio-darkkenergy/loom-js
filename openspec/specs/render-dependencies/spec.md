# render-dependencies Specification

## Purpose

Defines what a loom server render depends on, meaning the visit it reads and the resources it loads, how core records those dependencies per render and per component, and the one-call server render that returns markup, state and dependencies together.

## Requirements

### Requirement: Visit reads go through one accessor

`@loom-js/core` SHALL export `visit()`, returning a view with `path`, `searchParams`, `header(name)` and `cookie(name)`. During a server render given a `request`, the view SHALL read that request. In the browser, `path` and `searchParams` SHALL reflect the current location, `cookie(name)` SHALL read `document.cookie`, and `header(name)` SHALL return `undefined`.

#### Scenario: Server render reads the request

- **WHEN** a component renders `visit().header('accept-language')` under `renderToString` with a request carrying `accept-language: fr`
- **THEN** the serialized markup contains `fr`

#### Scenario: Browser has no request headers

- **WHEN** the same component renders under `init` in a browser
- **THEN** `header('accept-language')` returns `undefined` and the render does not throw

#### Scenario: Server render without a request

- **WHEN** `renderToString` runs with no `request` option
- **THEN** `visit().path` reflects the render's `url` option and every `header` and `cookie` read returns `undefined`

### Requirement: Visit reads are recorded per render

During a server render, every `visit().header`, `visit().cookie` and `visit().searchParams` read, and every `searchParams` read from a route value, SHALL be recorded against that render's window as a visit dependency (`header:<name>`, `cookie:<name>`, `search`) with the display name of the component that made it. Names SHALL be lowercased. `visit().path` reads SHALL NOT be recorded. Values SHALL never be recorded.

#### Scenario: Read named, value omitted

- **WHEN** `AccountMenu` reads `visit().cookie('session')` during a server render
- **THEN** the render's visit dependencies contain `{ name: 'cookie:session', component: 'AccountMenu' }` and no cookie value

#### Scenario: Path is not a dependency

- **WHEN** a page reads only `visit().path`
- **THEN** its visit dependencies are empty

#### Scenario: Route search params

- **WHEN** a route page reads `searchParams` from its route value during a server render
- **THEN** the render's visit dependencies contain `search`

### Requirement: Resource reads are recorded per render

During a server render, every `resource(key, fetcher)` call SHALL be recorded against that render's window as a resource dependency `{ key, component }`, whether the key was fetched, shared in flight, cached or primed.

#### Scenario: Primed key still recorded

- **WHEN** a page calls `resource('bench:results', …)` and the key was seeded before the render
- **THEN** the render's resource dependencies contain `bench:results`

#### Scenario: Renders do not share dependencies

- **WHEN** two server renders run against separate windows and only one calls `resource('page:a', …)`
- **THEN** only that render's dependencies contain `page:a`

### Requirement: Browser renders record nothing

In the browser, no dependency SHALL be recorded and the cost on the render path SHALL be no more than one check per read.

#### Scenario: Client read

- **WHEN** an app reads `visit()` or calls `resource` in the browser
- **THEN** nothing is recorded

### Requirement: renderPage returns markup, state and dependencies

`@loom-js/core/server` SHALL export `renderPage(app, { window, url, request, maxWait })`, resolving `{ html, state, dependencies: { visit, resources } }`: `html` as `renderToString` produces it, `state` as `serializeState(dehydrate(window))` produces it, and both dependency lists deduplicated by name or key and component.

#### Scenario: Equivalent to the separate calls

- **WHEN** the same app renders through `renderPage` and through `renderToString` followed by `serializeState(dehydrate(window))`
- **THEN** `html` and `state` are identical between the two

#### Scenario: Page with no dependencies

- **WHEN** a page reads no visit input and calls no `resource`
- **THEN** both dependency lists are empty

### Requirement: Visit values stay server-side

The framework SHALL NOT write any request header or cookie value into dehydrated state or serialized markup on its own. A value derived from the visit reaches the client only when app code puts it there, for example through `resource`.

#### Scenario: Cookie read is not dehydrated

- **WHEN** a render reads `visit().cookie('session')` and renders nothing derived from it
- **THEN** neither `html` nor `state` contains the cookie value
