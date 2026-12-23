# host-adapters Specification

## Purpose

How a build hands its finished output to a host adapter, and what the adapter is given.

## Requirements

### Requirement: The config accepts a host adapter

`defineConfig` SHALL accept an optional `adapter` with a `name`, the `render.stitch` modes its host can serve, and an `adapt(context)` function. `@loom-js/build` SHALL name no host in its code. Without `adapter`, a build's output SHALL be the same as before the field existed.

#### Scenario: No adapter

- **WHEN** a config has no `adapter`
- **THEN** the build writes nothing outside `outDir`

### Requirement: Adapters run after a production build

The adapter SHALL run once, after every other phase, in a production `loom build` and in `loom prerender`. It SHALL NOT run in a development build, `loom dev` or `loom serve`. An adapter that throws SHALL fail the command, naming the adapter.

#### Scenario: Rebuild for islands

- **WHEN** a build bundles its client more than once to settle the hydration decision
- **THEN** the adapter runs once, against the final output

#### Scenario: App without prerendering

- **WHEN** a config has an `adapter` and no `prerender`
- **THEN** the adapter runs with no manifest and no handler, and the fallback shell is `index.html`

### Requirement: Adapters receive only publishable files

The context SHALL list the public files under `outDir`, each marked immutable when its name carries a content hash. The list SHALL exclude everything under `server/` and the prerender entry.

#### Scenario: Server output stays private

- **WHEN** a build with a server route runs an adapter
- **THEN** `server/handler.js` and `server/manifest.json` are not among the public files, and the handler's path is given separately

### Requirement: An unsupported stitch mode fails early

When `render.stitch` is not one of the adapter's modes, the build SHALL fail before bundling, naming the adapter, the mode and the supported modes.

#### Scenario: ESI on a host without it

- **WHEN** `render.stitch` is `'esi'` and the adapter supports only `'client'`
- **THEN** the build fails naming `esi`, the adapter and `client`, and `outDir` is untouched

### Requirement: An adapter adds nothing heavy to the handler

Importing an adapter in `loom.config.*` SHALL NOT bring a bundler or the host's SDK into `server/handler.js`.

#### Scenario: Handler contents

- **WHEN** an app with the Vercel adapter and a reactive route is built
- **THEN** `server/handler.js` contains no code from `esbuild` or `@vercel/functions`
