## ADDED Requirements

### Requirement: Routes load only the core code their mode reaches

In a build with island routes, an app-hydrated route SHALL load no island runtime code, and its boot JS SHALL match the same route in an app-mode build of the same app. An island route's core code SHALL be limited to what the islands entry and its islands reach.

#### Scenario: App route in an islands build

- **WHEN** the islands fixture is built with at least one island route and one app route
- **THEN** no script the app route loads contains the island runtime

#### Scenario: Docs topics in auto mode

- **WHEN** the docs app is built in `auto` mode and in `app` mode
- **THEN** a docs topic's boot JS is the same in both builds
