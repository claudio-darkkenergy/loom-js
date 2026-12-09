# Proposal

## Why

Every page ships core's template reader and runs it in the browser, even though a loom template's markup is fixed text known at build time. On island pages that reader is part of the floor every page pays: a standalone islands bundle with one trivial island loads 17.8 KB gzip of core. The docs app measured no byte saving from islands for this reason (archived `docs-app-islands`).

Most of the reader works on the template text alone, with no DOM: the component-tag scanner (`<${Component}>…</>`), the whitespace collapse, the table-scope scan and the attribute-slot scan. Removing those modules from the islands bundle measured 3.1–3.8 KB gzip off the 17.8 KB, about 20%. `loom build` can run that same code once per template at build time, so built apps don't ship it.

## What Changes

- **`loom build` precompiles templates.** A build transform finds each component's `html` tagged templates, runs core's string stages on them, and replaces each one with a call that passes the prebuilt result. This covers app source and dependencies such as Pink's dist.
- **Built bundles drop the string stages.** Core gates the runtime reader behind a build-time constant that `loom build` sets, so esbuild removes it from every client, prerender and server bundle.
- **The DOM stages stay at runtime.** Parsing and `compilePlan` still run in the browser, per document. `config.events` and the token setter keep working.
- **Authoring doesn't change.** Components are written exactly as today. Apps that don't use `loom build` keep reading templates in the browser, unchanged.
- **One implementation.** The build imports the string stages from core through a new `@loom-js/core/precompile` entry, so prebuilt and runtime results come from the same code. A parity test holds them equal.
- **Template syntax errors fail the build** with file and line, instead of at first render.
- **Unhandled templates fail the build.** A tagged template that looks like a loom template but that the transform can't trace to a component's `html` is a build error. `templates: 'runtime'` in `loom.config.ts` keeps the runtime reader for apps that need it.

## Capabilities

### New Capabilities

- `template-precompilation`: built apps receive templates already scanned, collapsed and classified by core's own string stages, and ship without those stages. Covers the transform, the gated runtime reader, parity with the runtime path, build errors and the `templates` config key.

### Modified Capabilities

None. The runtime template behavior specified in `template-instance-plan`, `template-component-syntax`, `template-whitespace-collapsing` and `table-template-parsing` is unchanged. Precompiled templates must produce the same results.

## Impact

- `packages/core`:
    - A precompiled-template path in `html-parser.ts`, and a small runtime that inflates prebuilt component-tag data into getters (`compile-component-tags/emit.ts`).
    - The string stages gated behind the build constant.
    - A new `./precompile` package entry.
    - Parity tests.
- `packages/build`:
    - The transform plugin, the define, and the `templates` config key.
    - Tests on the fixture apps.
    - A new dependency on `acorn` for parsing JavaScript. TypeScript 7 has no JavaScript compiler API.
- Docs: the `build-tool` topic (precompilation, `templates`) and the `hydration` topic's core-floor limitation, with the new numbers.
- Changesets: core minor, build minor (both pre-1.0).
- Every app built with `loom build` gets this: the docs app, sandbox, examples, and `create` scaffolds.
- Follow-up, not proposed here: re-measure docs-app islands with the lighter floor and decide whether `mode: 'app'` should change.
