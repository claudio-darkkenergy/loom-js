# app-island-hydration Specification

## Purpose

How the docs app (`apps/loom`) is set up for islands: a root that isn't interactive, document titles that follow navigation from the app boot, and a hydration mode left to the build.

## Requirements

### Requirement: The app root is not interactive

The docs app's root instance SHALL carry no interactivity signals: no event bindings, no mount or unmount handlers, and no subscriptions to shared activities in its own template. Interactive parts of the shell SHALL be exported top-level components whose props are plain JSON.

#### Scenario: Auto mode reports islands for static pages

- **WHEN** the docs app is built with `render.hydrate.mode` left at `auto`
- **THEN** `/` and `/benchmarks` report `islands` with named islands, not `app (root PageLayout: …)`

### Requirement: Document titles follow SPA navigation from the app boot

The app boot SHALL keep `document.title` on the current route's title once the app mounts. Island pages, which never run the app boot, SHALL keep the title the document was served with.

#### Scenario: Navigating to benchmarks

- **WHEN** a reader navigates client-side from a docs topic to `/benchmarks`
- **THEN** the document title becomes the benchmarks title

### Requirement: The build decides the hydration mode

The docs app SHALL leave `render.hydrate.mode` at `auto` and let the build's hydration decision choose between islands and app hydration. The production build's report SHALL state the decision and the checks behind it, and `loom.config.ts` SHALL carry no hand-measured reason.

#### Scenario: Every route reports the decision

- **WHEN** the production build runs
- **THEN** the report's hydration decision line gives the mode with its failed checks or passing figures, and every route's report line agrees with it

#### Scenario: The reason is in the build output

- **WHEN** a reader wants to know why the docs app hydrates as it does
- **THEN** the build report and `server/manifest.json` name the checks and figures
