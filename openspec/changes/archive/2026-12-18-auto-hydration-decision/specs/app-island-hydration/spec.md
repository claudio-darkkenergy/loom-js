# Spec Delta

## REMOVED Requirements

### Requirement: The hydration mode is a measured choice

**Reason**: The build's hydration decision applies the same three conditions to every build, so the docs app no longer pins `app` from hand measurements.

**Migration**: The docs app leaves `render.hydrate.mode` at `auto`; see "The build decides the hydration mode".

## ADDED Requirements

### Requirement: The build decides the hydration mode

The docs app SHALL leave `render.hydrate.mode` at `auto` and let the build's hydration decision choose between islands and app hydration. The production build's report SHALL state the decision and the checks behind it, and `loom.config.ts` SHALL carry no hand-measured reason.

#### Scenario: Every route reports the decision

- **WHEN** the production build runs
- **THEN** the report's hydration decision line gives the mode with its failed checks or passing figures, and every route's report line agrees with it

#### Scenario: The reason is in the build output

- **WHEN** a reader wants to know why the docs app hydrates as it does
- **THEN** the build report and `server/manifest.json` name the checks and figures
