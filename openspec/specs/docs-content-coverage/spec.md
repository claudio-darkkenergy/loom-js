# docs-content-coverage Specification

## Purpose

Defines the coverage contract between `@loom-js/core` and the docs app: every consumer-facing concept and export has a docs topic recorded in the content map (topic outline plus source and test pointers), topic content matches the API as the source implements it, and a change to pointed-to source either updates the affected topics or records an explicit docs follow-up — drift is never silent.

Established by the `align-loom-docs-with-core-readme` change (2026-08-28); re-anchored from the README to source by `readme-slim-down` (2026-09-28).

## Requirements

### Requirement: Topic content is accurate to the current API

Docs topic content SHALL describe the API as the source implements it — signatures, prop names, defaults, and behavioral caveats match the files the content map points the topic at. Code samples in topics SHALL be syntactically valid and consistent with that API.

#### Scenario: signature parity

- **WHEN** a topic documents an exported API (e.g. `init`, `activity`, `createRoutes`, `lazyImport`)
- **THEN** the names, parameters, and defaults it shows exist in the current `@loom-js/core` type surface

#### Scenario: topic samples are valid

- **WHEN** a topic's code sample is extracted into a scratch TypeScript file with the package's types available
- **THEN** it parses and type-checks without errors (module-resolution shims aside)

### Requirement: Docs cover every consumer-facing core concept

Every consumer-facing concept of `@loom-js/core` SHALL have a docs topic recorded in the content map, which lists per topic its outline and its source pointers into `packages/core/src/**` and the tests that pin the behavior. Every export of `src/index.ts` and `src/server.ts` SHALL be assigned to a topic in the map or listed there as a deliberate exclusion with its reason. The README is not a link in this chain.

#### Scenario: a concept has a docs home

- **WHEN** a consumer-facing core concept is checked against the content map
- **THEN** the map names the topic slug, the outline position, and the source files that carry it

#### Scenario: an export has a docs home

- **WHEN** an export of `@loom-js/core` or `@loom-js/core/server` is checked against the map's export coverage
- **THEN** it is assigned to a topic or listed as excluded with a reason

#### Scenario: example placement

- **WHEN** an example illustrates a concept
- **THEN** the example lives in that concept's topic, not in a separate examples page

### Requirement: Core changes propagate to docs

When a change alters consumer-visible behavior in a file the content map points a topic at, that change SHALL either update every topic listing the file (topic source, content map entry, published entry) or record a docs follow-up task — source↔docs drift is never silent.

#### Scenario: a pointed-to file changes behavior

- **WHEN** a change modifies consumer-visible behavior in a source file listed under one or more topics in the content map
- **THEN** the change's tasks include the update for each of those topics, or an explicit follow-up entry for it

#### Scenario: a new export lands

- **WHEN** a change adds an export to `src/index.ts` or `src/server.ts`
- **THEN** the change assigns it to a topic in the map's export coverage or records its exclusion with a reason

### Requirement: Islands docs show the change, the trade-off and the limits

The hydration topic SHALL show how an app goes from whole-page hydration to islands: a before/after code sample and the build report's before/after lines, taken from the docs app's own change. It SHALL show when islands pay off, using the docs app's measured boot JS and main-thread time and the reason it kept `app`. It SHALL list the limitations of islands in one section: build-time discovery, document navigation, plain-JSON props and lifting, source keys only for exported top-level components, production-only selection, the core runtime every island page loads, and state trimmed to what islands read.

#### Scenario: Reader finds the walkthrough

- **WHEN** a reader opens the hydration topic's islands section
- **THEN** it shows a component before and after its signals move, with the report line for each

#### Scenario: Reader learns when islands are worth it

- **WHEN** a reader wonders whether to switch their app to islands
- **THEN** the topic gives the docs app's measured numbers and what decided its choice

#### Scenario: Reader finds the limits

- **WHEN** a reader looks for what islands can't do
- **THEN** one Limitations section lists each limit with what to do about it
