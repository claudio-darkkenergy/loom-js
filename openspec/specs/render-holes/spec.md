# render-holes Specification

## Purpose

Defines how a loom server render finds the subtrees that vary per visit (holes), how an app overrides that inference, what the render reports about each hole and about the shell around them, and how the build reports holes.

## Requirements

### Requirement: Hole boundaries follow the visit reads

During a server render, a component instance SHALL be a hole boundary when it recorded a visit dependency itself, it is not the app's root instance, and no ancestor is a boundary. Descendants of a boundary, and their reads, SHALL belong to its hole. A visit read by the app's root instance SHALL leave the render unsplit.

#### Scenario: Outermost reader wins

- **WHEN** `AccountMenu` reads `visit().cookie('session')` and its child `Avatar` reads it too
- **THEN** the render has one hole, at `AccountMenu`, and `Avatar`'s read belongs to it

#### Scenario: Root read does not split

- **WHEN** the app's root component reads `visit().header('accept-language')`
- **THEN** the render has no holes and the read stays a page-level visit dependency

#### Scenario: Sibling readers

- **WHEN** `AccountMenu` and `CartBadge` each read a cookie and neither contains the other
- **THEN** the render has two holes

### Requirement: The hole component option overrides inference

`component(template, options)` SHALL accept `hole?: boolean`. `hole: true` SHALL make every instance a boundary whether or not it read the visit, so the holes below it merge into one. `hole: false` SHALL keep the instance from being a boundary, and its visit reads SHALL count as reads by its parent instance. An instance with no `hole` option SHALL follow inference.

#### Scenario: Forced boundary merges holes

- **WHEN** `Header` has `hole: true` and contains `AccountMenu` and `CartBadge`, which each read a cookie
- **THEN** the render has one hole, at `Header`

#### Scenario: Forced boundary without visit reads

- **WHEN** `LatestPosts` has `hole: true`, reads `resource('posts:latest', …)` and reads no visit input
- **THEN** it is a hole whose dependencies contain `posts:latest` and no visit dependency

#### Scenario: Opted-out reader

- **WHEN** `Avatar` has `hole: false`, reads a cookie, and its parent `Header` has no option and no reads of its own
- **THEN** `Header` is the hole

#### Scenario: Inner reader alone

- **WHEN** `Avatar` reads a cookie and its parent `AccountMenu` reads no visit input
- **THEN** the hole is at `Avatar`, not `AccountMenu`

### Requirement: renderPage reports holes

`renderPage` SHALL accept `holes?: boolean`. With `holes: true`, the resolved `html` SHALL delimit each hole's markup with boundary comments carrying the hole's id, and the output SHALL include `holes`: one entry per hole in document order, each with `id`, `component`, and the visit and resource dependencies recorded by the boundary instance and its descendants. A hole's id SHALL be its component's display name and its zero-based index among holes of that name in the page (`AccountMenu-0`). The output SHALL also include `shell`: the visit and resource dependencies recorded outside every hole. Without `holes: true`, `html` SHALL contain no boundary comments and the output SHALL have neither `holes` nor `shell`.

#### Scenario: Marked output

- **WHEN** a page with one hole at `AccountMenu` renders with `holes: true`
- **THEN** `html` wraps `AccountMenu`'s markup in boundary comments naming `AccountMenu-0`, and `holes` is `[{ id: 'AccountMenu-0', component: 'AccountMenu', visit: [cookie:session], resources: [...] }]`

#### Scenario: Unmarked by default

- **WHEN** the same page renders without the option
- **THEN** `html` matches today's output byte for byte

#### Scenario: Resource read inside and outside

- **WHEN** both `AccountMenu` and the page body read `resource('nav:docs', …)`
- **THEN** `nav:docs` is in the hole's resources, in `shell`'s resources and in the page's resource dependencies

#### Scenario: Read outside any component

- **WHEN** `AccountMenu` reads a cookie and a module-level activity, updated outside any component's render, reads `visit().searchParams`
- **THEN** the hole's visit dependencies contain the cookie read, and `shell`'s visit dependencies contain `search`

### Requirement: The report and manifest list holes

A production build SHALL append each route's holes to its report line (id, class, and visit dependencies), and the manifest entry for each route SHALL list its holes with `id`, `component`, `class` (`private` or `shared`) and dependencies. A route with more than eight holes SHALL be flagged in the report with the suggestion to set `hole: true` on a shared ancestor. Visit values SHALL never appear in either.

#### Scenario: Report line

- **WHEN** `/docs/a` selects reactive with `AccountMenu-0` reading `cookie:session`
- **THEN** its report line names `reactive`, `page:a`, and `AccountMenu-0 private (cookie:session)`

#### Scenario: Too many holes

- **WHEN** a route's probe finds twelve holes, one per item of a list
- **THEN** the build succeeds and the report flags that route with the `hole: true` suggestion
