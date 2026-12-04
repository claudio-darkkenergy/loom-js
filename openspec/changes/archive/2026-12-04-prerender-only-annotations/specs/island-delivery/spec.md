## MODIFIED Requirements

### Requirement: Components carry source keys

The build SHALL inject a source key (module path relative to the project root, `#`, export name) for every exported top-level `component()` or `defineElement()` binding into the prerender bundle of every production build, whether or not `devtools` is on. Client output SHALL carry no source-key annotations; the only source keys in client output SHALL be the islands entry's registry keys, one per island component. Core SHALL report the key as an island's `source`.

#### Scenario: Source key

- **WHEN** `src/components/ThemeToggle.ts` exports `ThemeToggle = component(…)`
- **THEN** an island at it reports `source: 'src/components/ThemeToggle.ts#ThemeToggle'`

#### Scenario: Client output carries no source keys

- **WHEN** an app with island routes is built in production mode
- **THEN** no client chunk carries a source-key annotation, the islands entry holds exactly the source keys of its island importers, and every other client chunk holds none
