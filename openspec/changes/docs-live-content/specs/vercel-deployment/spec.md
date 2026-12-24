## ADDED Requirements

### Requirement: A deployment starts with a seeded cache

A deployment SHALL serve each enumerated reactive route from the build's prerendered render on its first request, without waiting for a render, and SHALL purge and re-render it on a content change as any other cached reactive response.

#### Scenario: First visit after a deploy

- **WHEN** an enumerated reactive route is requested for the first time on a new deployment
- **THEN** the build's rendered page is served without the function rendering it

#### Scenario: Seeded page purged

- **WHEN** a change reports a key the seeded page read
- **THEN** a later request gets a page rendered after the change
