# app-island-hydration Specification

## Purpose

TBD - created by archiving change docs-app-islands. Update Purpose after archive.

## Requirements

### Requirement: The app root is not interactive

The docs app's root instance SHALL carry no interactivity signals: no event bindings, no mount or unmount handlers, and no subscriptions to shared activities in its own template. Interactive parts of the shell SHALL be exported top-level components whose props are plain JSON.

#### Scenario: Auto mode reports islands for static pages

- **WHEN** the docs app is built with `render.hydrate.mode` left at `auto`
- **THEN** `/` and `/benchmarks` report `islands` with named islands, not `app (root PageLayout: …)`

### Requirement: The hydration mode is a measured choice

The docs app SHALL set its hydration mode explicitly in `loom.config.ts`, with the reason next to it. The measurements behind that choice SHALL be recorded: boot JS for app and islands, and main-thread script time.

#### Scenario: Every route reports an explicit mode

- **WHEN** the production build runs
- **THEN** every route's report line says `hydrate: app (explicit)`, and no islands entry is built

### Requirement: Document titles follow SPA navigation from the app boot

The app boot SHALL keep `document.title` on the current route's title once the app mounts. Island pages, which never run the app boot, SHALL keep the title the document was served with.

#### Scenario: Navigating to benchmarks

- **WHEN** a reader navigates client-side from a docs topic to `/benchmarks`
- **THEN** the document title becomes the benchmarks title
