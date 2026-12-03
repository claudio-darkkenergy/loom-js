## MODIFIED Requirements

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
