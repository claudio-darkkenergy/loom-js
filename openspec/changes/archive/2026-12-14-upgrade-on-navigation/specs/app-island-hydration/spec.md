## MODIFIED Requirements

### Requirement: The hydration mode is a measured choice

The docs app SHALL set its hydration mode explicitly in `loom.config.ts`, with the reason next to it. The measurements behind that choice SHALL be recorded per measured route: boot JS counting every script the page loads, main-thread script time, and navigation from an island page against a document load of the target. The docs app SHALL switch to `auto` only when islands load less JS on the island routes without adding JS to the app routes, and an upgrade navigation is no slower than a document load.

#### Scenario: Every route reports an explicit mode

- **WHEN** the production build runs
- **THEN** every route's report line says `hydrate: app (explicit: …)`, and no islands entry is built

#### Scenario: The reason is recorded

- **WHEN** a reader opens `loom.config.ts`
- **THEN** the comment next to `render.hydrate` names what kept `app`: docs topics load more JS in an islands build, and the first navigation from `/` is slower than a document load
