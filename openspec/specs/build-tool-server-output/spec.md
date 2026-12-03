# build-tool-server-output Specification

## Purpose

Defines the server output `loom build` emits for paths rendered on request: a platform-neutral fetch handler, the paths it owns, the cache headers each mode sets, and `loom serve` as a local reference CDN.

## Requirements

### Requirement: A fetch handler is emitted when a path renders on request

When any route or rule selects `server` or `reactive`, or any route has a hole, a production build SHALL emit `server/handler.js` under `outDir`, an ES module whose default export has `fetch(request): Promise<Response>`. It SHALL render through the same prerender bundle the build used, into the path's section shell, and SHALL run `prerender.setup` once before its first render. A server path SHALL pass the request to `prerenderRoute` and render whole. A reactive path SHALL pass an anonymous request: the request URL with no headers or cookies. A reactive render that records a visit dependency outside its holes SHALL be served with `Cache-Control: no-store` and the read logged.

#### Scenario: Per-request render

- **WHEN** `/account` is server and the handler receives two requests with different `accept-language` headers that the page renders
- **THEN** each response's HTML contains its own request's value and a populated state script

#### Scenario: Reactive renders are anonymous

- **WHEN** the first request for reactive `/docs/a` after a deploy carries a session cookie, and `prerenderRoute` reads the request's `cookie` header directly
- **THEN** the cached response contains nothing derived from that cookie

#### Scenario: Visit read on a reactive path

- **WHEN** a reactive path's render records `cookie:session` outside every hole, for example on a path no probe covered
- **THEN** the response is served with `Cache-Control: no-store` and the read is logged with the path and component

#### Scenario: Static shells with holes

- **WHEN** every route selects static and `/` has one hole
- **THEN** `index.html` is written as a shell with an include marker and `server/handler.js` is emitted

#### Scenario: No handler for an all-static build

- **WHEN** every route selects static or client and no route has a hole
- **THEN** `server/handler.js` is not emitted

### Requirement: The handler owns only server and reactive paths

The handler SHALL respond only to paths whose mode is `server` or `reactive`, to `/_loom/changes/<source>` and to `/_loom/fragment/*`, and SHALL return 404 for every other path, so hosts serve static files and the shell fallback themselves. Reactive routes SHALL NOT be written as public `index.html` files, so a host never serves a file in their place.

#### Scenario: Static path not owned

- **WHEN** the handler receives a request for a static route
- **THEN** it returns 404 without rendering

#### Scenario: Fragment of a static route

- **WHEN** `/` is static with hole `AccountMenu-0` and the handler receives `/_loom/fragment/private/AccountMenu-0/`
- **THEN** it renders the fragment for `/`

### Requirement: Cache headers follow the mode

Server responses SHALL carry `Cache-Control: private, no-store`. Reactive responses SHALL carry `Cache-Control: public, max-age=0, s-maxage=31536000` and their `Cache-Tag`. A render that throws SHALL return 500 with `Cache-Control: no-store` and log the error.

#### Scenario: Reactive header

- **WHEN** the handler renders a reactive route
- **THEN** browsers revalidate every view while the CDN keeps the response until a tag it carries is purged

#### Scenario: Render failure is not cached

- **WHEN** a reactive route's render throws
- **THEN** the response is 500 with `Cache-Control: no-store`

### Requirement: loom serve runs a build as a reference CDN

`loom serve` SHALL serve an existing `outDir` on `server.port`: files first, then the handler, then the root shell fallback. It SHALL cache reactive responses in memory by path, purge entries whose tags intersect an authorized `/_loom/changes/<source>` response, and never cache server responses. It SHALL fail naming `loom build` when `outDir` has no build.

#### Scenario: Change re-renders only dependents

- **WHEN** `/docs/a` and `/docs/b` are reactive and cached by `loom serve`, and a changes request reports the tag of `page:a`
- **THEN** the next `/docs/a` request re-renders and `/docs/b` is still served from cache

#### Scenario: Mixed modes served

- **WHEN** a build has static `/`, server `/account` and no `/unknown` route
- **THEN** `/` returns the prerendered file, `/account` renders per request, and `/unknown` returns the root shell
