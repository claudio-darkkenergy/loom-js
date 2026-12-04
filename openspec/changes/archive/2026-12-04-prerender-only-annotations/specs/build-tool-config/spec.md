## MODIFIED Requirements

### Requirement: Name injection follows devtools availability

The build SHALL inject component display names and activity labels into client output exactly when devtools is available for the build's mode and `@loom-js/devtools` is installed. Client output SHALL never carry source-key annotations. The prerender bundle of a production build SHALL carry component display names and source keys, whether or not devtools is available, SHALL render css-module class names identical to the client output's, and SHALL leave the client output's files exactly as an unannotated build emits them.

#### Scenario: Production without lazy

- **WHEN** an app with the default `devtools` is built in production mode
- **THEN** no component names, activity labels or source-key annotations are injected into the client output

#### Scenario: Development with the package

- **WHEN** an app with `@loom-js/devtools` installed is built in development mode
- **THEN** both component names and activity labels are injected into the client output, and no source-key annotations are

#### Scenario: Prerender bundle is annotated

- **WHEN** an app with a prerender entry and the default `devtools` is built in production mode
- **THEN** the prerender bundle names its components and carries their source keys, while the client output carries neither

#### Scenario: Class names match across bundles

- **WHEN** a component styled with a css module is prerendered
- **THEN** every class name in its prerendered markup is defined in the client's stylesheets
