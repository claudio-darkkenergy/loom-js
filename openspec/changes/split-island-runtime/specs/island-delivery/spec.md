## ADDED Requirements

### Requirement: App routes load no island runtime

In a build with island routes, the scripts an app-hydrated route loads at boot SHALL NOT contain the island runtime. Island routes SHALL load it through the islands entry.

#### Scenario: App route in an islands build

- **WHEN** the islands fixture is built with at least one island route and one app route
- **THEN** no script the app route loads, directly or through static imports, contains the island runtime, and the island route's scripts do

#### Scenario: Calling the island boot directly

- **WHEN** an app boots island pages without `loom build`
- **THEN** it imports `hydrateIslands` from `@loom-js/core/islands`, and `@loom-js/core` no longer exports it
