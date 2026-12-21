# api-reference Delta

## ADDED Requirements

### Requirement: The reference has an index and a page per import path

The site SHALL serve `/docs/api`, listing every documented export with its first sentence, and `/docs/api/<entry>` for each import path: `core`, `core-server`, `core-islands` and `core-precompile`. Each SHALL be prerendered, carry its own title and description, and be reachable by in-app navigation.

#### Scenario: Deep link

- **WHEN** a reader opens `/docs/api/core#activity`
- **THEN** the prerendered page contains `activity`'s entry under a heading with that id

#### Scenario: In-app navigation

- **WHEN** a reader goes from `/docs/routing` to `/docs/api/core` in the app
- **THEN** the page renders without a document load, from the same data the prerendered page used

#### Scenario: Unknown import path

- **WHEN** a reader opens `/docs/api/nope`
- **THEN** the page says it wasn't found and links to `/docs/api`

### Requirement: Content is generated from the published declarations

The reference SHALL be built from the packages' built type declarations and their doc comments. No part of it SHALL be authored in Contentful or committed as generated output.

#### Scenario: A signature changes

- **WHEN** an exported function gains a parameter and the site is rebuilt
- **THEN** its entry shows the new signature with no docs edit

### Requirement: An entry is complete

Each entry SHALL show the import statement, the signature as declared, and the description. It SHALL show parameters, return value and examples where the comment has them, and a link to the topic that teaches it where the comment names one. Names in signatures that have an entry SHALL link to it.

#### Scenario: Function entry

- **WHEN** a reader looks at `resource`
- **THEN** its entry shows how to import it, its signature, what `key` and `fetcher` are, what it returns, and a link to the dehydrated state topic

#### Scenario: Unexported type

- **WHEN** a public type refers to a type core doesn't export
- **THEN** that type is listed under "Supporting types", marked as not importable

### Requirement: Undocumented exports fail the build

Every export not tagged `@internal` SHALL have a description, and every parameter of an exported function a `@param`. The docs build and a test SHALL fail on any that don't, naming all of them. A topic link to a topic that doesn't exist SHALL also fail.

#### Scenario: New export without a comment

- **WHEN** two exports are added to `src/index.ts` with no comments
- **THEN** the check fails and names both

#### Scenario: Internal export

- **WHEN** an export is tagged `@internal`
- **THEN** it appears nowhere in the reference, and the check passes without a description

### Requirement: Search and llms.txt cover the reference

The docs search index SHALL have an entry per documented export, in the "API" group, that opens it on its page. `/llms.txt` SHALL list the reference pages in an "API" section after the topics.

#### Scenario: Search by name

- **WHEN** a reader searches for `watchRoute`
- **THEN** a result opens `/docs/api/core` at that entry

### Requirement: Topic pages stay as light as before

Adding the reference SHALL NOT add scripts or state to topic pages, beyond the nav's own entries.

#### Scenario: Topic page scripts

- **WHEN** a topic page's module scripts are compared before and after
- **THEN** it doesn't load the API page's code or data
