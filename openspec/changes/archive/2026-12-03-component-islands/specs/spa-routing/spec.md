# Spec Delta

## ADDED Requirements

### Requirement: Document routes are never claimed

`createRoutes` SHALL accept `documentRoutes?: string[]`: path patterns (an exact path or a prefix ending in `/*`) whose pages need a document load. `route()` SHALL NOT claim an activation whose target path matches one. A link activation SHALL fall through to the browser, and a non-anchor activation SHALL navigate with a full document load. `popstate` handling SHALL be unchanged.

#### Scenario: Link to an island route

- **WHEN** `documentRoutes` contains `'/docs/*'` and a plain click on a link to `/docs/a` reaches `route(event)`
- **THEN** the default is not prevented, no history entry is pushed, and the browser loads `/docs/a`

#### Scenario: Unlisted route

- **WHEN** the target path matches no document route
- **THEN** navigation proceeds via `pushState` as today

### Requirement: Document mode

When the window's router is in document mode (set by `hydrateIslands`), `route()` SHALL navigate every claimable activation with a full document load, and SHALL push no history entry itself.

#### Scenario: route on an island page

- **WHEN** an island page calls `route(event, { href: '/' })` from a plain click
- **THEN** the browser loads `/` as a document
