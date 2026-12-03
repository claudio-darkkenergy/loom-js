# fragment-delivery Specification

## Purpose

Defines how a route with holes is delivered: the shared shell and its include markers, the fragment URLs the handler serves for each hole, the cache class of each fragment, the stitch modes that turn markers into content, and how the client and `loom serve` stitch.

## Requirements

### Requirement: Shells never carry visitor data

A shell (the shared render of a route with holes, written at build or rendered by the handler) SHALL be rendered without the visitor's headers or cookies, from the URL alone. Each hole in it SHALL be replaced by an include marker that names the hole's fragment URL and wraps that hole's anonymous markup as fallback. A reactive shell's `Cache-Tag` SHALL cover the resource keys read outside its holes and the build tag. A shell's state script SHALL carry only the resources read outside its holes.

#### Scenario: First visitor is signed in

- **WHEN** the first request for reactive `/docs/a` after a deploy carries a session cookie
- **THEN** the cached shell contains the anonymous fallback inside `AccountMenu-0`'s marker, and nothing derived from that cookie

#### Scenario: Shell tags exclude hole-only keys

- **WHEN** `user:me` is read only inside `AccountMenu-0` and `page:a` only outside it
- **THEN** the shell's `Cache-Tag` covers `page:a` and not `user:me`, and its state script carries `page:a` and not `user:me`

### Requirement: Fragment URLs

Each hole SHALL be served at `/_loom/fragment/<class>/<hole-id><page-path>`, with the page's query string kept as the fragment's query. `class` SHALL be `private` when the shell's render recorded a header or cookie dependency inside the hole, and `shared` otherwise. The handler SHALL render the page for that path, extract the hole's markup, and respond with it followed by a hole-state script carrying the dehydrated resources read inside the hole. A hole id the render does not produce SHALL return 404.

#### Scenario: Private fragment

- **WHEN** a signed-in browser requests `/_loom/fragment/private/AccountMenu-0/docs/a`
- **THEN** the response is that visitor's `AccountMenu` markup and hole state, with `Cache-Control: private, no-store`

#### Scenario: Unknown hole

- **WHEN** a request names `AccountMenu-3` and the page renders one `AccountMenu`
- **THEN** the response is 404 with `Cache-Control: no-store`

### Requirement: Fragment cache classes

A `private` fragment SHALL be rendered with the request's headers and cookies and SHALL carry `Cache-Control: private, no-store`. A `shared` fragment SHALL be rendered without the request's headers or cookies and SHALL carry `Cache-Control: public, max-age=0, s-maxage=31536000` with a `Cache-Tag` of the resource keys read inside the hole and the build tag. A `shared` fragment whose render now records a header or cookie dependency inside the hole SHALL be served with `Cache-Control: no-store`.

#### Scenario: Shared fragment purged on its own

- **WHEN** `LatestPosts` (`hole: true`) appears on every docs page and a changes request reports the tag of `posts:latest`
- **THEN** the purge covers the `LatestPosts-0` fragment URLs and no docs shell

#### Scenario: Forged class is harmless

- **WHEN** a request asks for `/_loom/fragment/shared/AccountMenu-0/docs/a` with a session cookie
- **THEN** the fragment is rendered anonymously, the response contains nothing derived from the cookie, and it is served `no-store`

### Requirement: Stitch modes

The config SHALL accept `render.stitch`: `'client'` (default), `'ssi'` or `'esi'`, and reject any other value before any route renders. `client` SHALL keep loom's include markers. `ssi` SHALL write each marker as an nginx SSI include of the fragment URL whose stub is the fallback. `esi` SHALL write each marker as an ESI include of the fragment URL with `onerror="continue"`, followed by the fallback inside `esi:remove`. Every mode SHALL write the same fragment URLs.

#### Scenario: ESI output

- **WHEN** `render.stitch` is `'esi'` and `/docs/a` has one private hole
- **THEN** the shell contains `<esi:include src="/_loom/fragment/private/AccountMenu-0/docs/a" onerror="continue"/>` and the fallback inside `<esi:remove>`

#### Scenario: Invalid stitch mode

- **WHEN** `render.stitch` is `'edge'`
- **THEN** the build fails naming the value before any route renders

### Requirement: hydrate stitches and primes holes

Before its detached render, `hydrate` SHALL fetch every unresolved include marker under the app root with same-origin credentials, replace the marker's fallback with the fragment markup, and prime the resource cache from every hole-state script under the root, whichever stitch mode delivered it. Fetches SHALL share `hydrate`'s `maxWait`. A failed or timed-out fetch SHALL keep the fallback, and the client render SHALL produce that subtree itself. A root with no markers or hole-state scripts SHALL hydrate exactly as today.

#### Scenario: Client stitch

- **WHEN** a static shell with `AccountMenu-0`'s marker hydrates for a signed-in browser
- **THEN** the fragment's markup replaces the fallback before the swap and `AccountMenu`'s client render reads `user:me` from the primed cache without fetching it

#### Scenario: Fragment failure

- **WHEN** the fragment request returns 500
- **THEN** the fallback stays visible, hydration completes, and the client render fetches what `AccountMenu` needs

#### Scenario: ESI-stitched page

- **WHEN** a page whose holes the CDN stitched through ESI hydrates
- **THEN** `hydrate` fetches nothing and primes each hole-state script it finds

### Requirement: loom serve stitches like the configured host

`loom serve` SHALL process the shell markup the build wrote: SSI includes in `ssi` mode and ESI includes in `esi` mode are replaced with the fragment response before the page is sent, and `client` markers are sent as written. It SHALL cache `shared` fragments by URL with their tags, purge them like reactive pages, and never cache `private` fragments.

#### Scenario: ESI loop locally

- **WHEN** a build with `render.stitch: 'esi'` runs under `loom serve` and a signed-in request asks for `/docs/a`
- **THEN** the page arrives with that visitor's `AccountMenu` inline, while the shell is served from the serve cache
