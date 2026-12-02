# lazy-chunk-delivery Specification

## Purpose

Defines how a build delivers modules that are loaded lazily and are not route pages. Their CSS goes in the entry stylesheet every shell links, with the same rules in dev and production builds. Their JavaScript loads only when the importer asks for it.

## Requirements

### Requirement: CSS of a non-route lazy chunk rides the entry stylesheet

When a module reached only through a dynamic `import()` imports a stylesheet, and the module is not a route page chunk, the build SHALL deliver that stylesheet's rules in the entry stylesheet that every shell links. The rules SHALL be present at first paint without any runtime stylesheet loading, in development and production builds alike.

#### Scenario: Development build

- **WHEN** an app with a lazily imported module, whose CSS module no other module imports, is built in development mode
- **THEN** the entry stylesheet linked by every shell contains that CSS module's rules

#### Scenario: Production build with minified identifiers

- **WHEN** the same app is built in production mode
- **THEN** the entry stylesheet linked by every shell contains a selector for the exact class name the lazy chunk's JavaScript applies

#### Scenario: Lazy module under a route page

- **WHEN** a route page chunk lazily imports a module that imports its own CSS module, and the app is built in either mode
- **THEN** the entry stylesheet contains that CSS module's rules

### Requirement: The per-chunk duplicate stylesheet is never linked

A stylesheet the bundler writes beside a non-route lazy chunk duplicates rules already in the entry stylesheet. No shell SHALL link it, and the route-assets manifest SHALL NOT list it.

#### Scenario: Shells and manifest skip the duplicate

- **WHEN** the build writes a stylesheet beside a non-route lazy chunk
- **THEN** no emitted shell references that file and no route's manifest entry contains it

### Requirement: A non-route lazy chunk is never script-tagged

A chunk reached only through a dynamic `import()` that is not a route page chunk SHALL load only when its importer calls `import()`. No shell SHALL reference it in a `script` tag in any build mode. This SHALL hold whatever the build's internal passes do to the chunk's filename.

#### Scenario: Two-pass production build

- **WHEN** an app whose lazy chunk uses CSS-module class names is built in production mode, and the second pass renames those classes so the chunk's filename changes
- **THEN** no shell contains a `script` tag for the lazy chunk, and the chunk is still emitted and reachable through its importer's `import()`

#### Scenario: Development build

- **WHEN** the same app is built in development mode
- **THEN** no shell contains a `script` tag for the lazy chunk
