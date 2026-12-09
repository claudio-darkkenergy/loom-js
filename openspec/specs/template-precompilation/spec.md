# template-precompilation Specification

## Purpose

Built apps receive their templates already scanned, collapsed and classified at build time, by the same code core runs in the browser, and ship without that code. Apps that don't use the build tool keep reading templates at runtime.

## Requirements

### Requirement: Built apps receive precompiled templates

When an app is built with the build tool, every template written as a component's `html` tagged template SHALL be precompiled at build time. This SHALL hold in development and production, and for templates in the app's own source and in its dependencies. A precompiled template SHALL be handed to core with its component-element syntax already compiled, its formatting whitespace already collapsed, and its table scope and attribute slots already scanned. Authors SHALL write components exactly as for a runtime template.

#### Scenario: App templates are precompiled

- **WHEN** a production build bundles a component whose template uses component elements, named slots and attribute slots
- **THEN** the client bundle carries that template in precompiled form, and the component renders and hydrates as before

#### Scenario: Dependency templates are precompiled

- **WHEN** an app imports components from a published library's built output
- **THEN** the library's templates are precompiled too

#### Scenario: Authoring is unchanged

- **WHEN** a component is written as `component((html, props) => html\`…\`)`
- **THEN** it builds without any annotation, import or change to its source

### Requirement: Built bundles ship without the template string stages

A bundle produced by the build tool from precompiled templates SHALL contain no component-element scanner, whitespace collapse, table-scope scan or attribute-slot scan. This SHALL hold for the client, prerender and server bundles. Parsing a template into the document and building its plan SHALL still happen at runtime, per document. Runtime configuration of events and of the slot token SHALL keep affecting precompiled templates.

#### Scenario: Client bundle omits the string stages

- **WHEN** an app is built for production
- **THEN** no client chunk contains the component-element scanner, the whitespace collapse or the table-scope scan

#### Scenario: Event configuration still applies

- **WHEN** a built app adds an event to the configured events and a precompiled template binds `$thatevent`
- **THEN** the binding is treated as an event listener, exactly as with a runtime template

#### Scenario: A custom token still applies

- **WHEN** a built app sets a custom slot token before its first render
- **THEN** its precompiled templates render correctly with that token

### Requirement: Precompiled and runtime templates are equivalent

For any template, the precompiled form SHALL produce the same rendered markup, the same root form, the same plan and the same component props and slot values as reading the same template at runtime. Hydrating a document rendered from runtime templates with precompiled templates, or the reverse, SHALL adopt the existing nodes as if both sides used the same form.

#### Scenario: Parity across the template grammar

- **WHEN** each template in the template test fixtures (component elements, spreads, named slots, tables, attribute slots, fragment roots, whitespace forms) renders once from its runtime form and once from its precompiled form
- **THEN** both produce identical markup, root forms and plans

### Requirement: Template errors surface at build time

A template whose component-element syntax is malformed SHALL fail the build with an error that names its file and line and the reason, rather than failing at first render.

#### Scenario: Unclosed component element

- **WHEN** a component's template opens `<${Card}>` and never closes it
- **THEN** the build fails, naming the file, the line and the unclosed element

### Requirement: Templates the build can't precompile are reported

A tagged template in a module that imports core, whose tag is a function parameter but which the build can't trace to a component's `html`, SHALL fail the build with an error naming its file and line. The same error SHALL name the configuration that keeps runtime templates. With runtime templates configured, the build SHALL keep the runtime string stages in its bundles and precompile only what it can trace. At runtime, a template that reaches core in runtime form when the string stages were left out SHALL fail with an error that names the problem, never render incorrectly.

#### Scenario: Template passed through a helper

- **WHEN** a component passes its `html` to a helper function that renders a tagged template with it
- **THEN** the build fails, naming the helper's template and the `templates: 'runtime'` option

#### Scenario: Runtime templates configured

- **WHEN** the same app sets `templates: 'runtime'`
- **THEN** the build succeeds, its bundles keep the string stages, and every template renders

### Requirement: Apps outside the build tool are unaffected

Apps that bundle core with another tool, or load it without a bundler, SHALL keep reading templates at runtime with no configuration and no change in behavior.

#### Scenario: Another bundler

- **WHEN** an app bundles core with a bundler other than the build tool
- **THEN** its templates render exactly as before, read at runtime
