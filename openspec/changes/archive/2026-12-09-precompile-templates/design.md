# Design

## Context

Today, `htmlParser` reads a template in two halves (`packages/core/src/html-parser.ts`):

- **String stages**, once per template, on the template text alone:
    - `compileComponentTags` (scanner, grammar, regions, emit);
    - `collapseWhitespace`;
    - `scanTableScope`;
    - `scanAttrSlots`.
- **DOM stages**, once per template and document:
    - join the statics with `config.TOKEN`;
    - parse;
    - `compilePlan`, which normalizes the fragment and classifies each `$name` against `config.events`.

Measured on a standalone islands bundle built from core's source (gzip -9):

| Bundle                                          | Core floor |
| ----------------------------------------------- | ---------- |
| islands entry + one trivial island              | 17.8 KB    |
| without component tags, collapse, table scope   | 14.7 KB    |
| …and without the attribute-slot scan            | 14.0 KB    |
| islands entry sharing a build with an app entry | 20.3 KB    |

Ruled out: splitting core into finer modules (rollup `preserveModules`). The shared-build closure stayed at 20.3 KB, because shared modules keep the union of what either entry uses.

The component-tag getters are all data-shaped: an interpolation read (`values[i]`), a constant, `true`, or a component getter built from a tag index, its props and its child or slot regions. Pink's dist is minified, with `component` imported under a short name and the `html` parameter shadowing it (`e((e,{…})=>e\`…\`)`).

## Goals / Non-Goals

**Goals:**

- Move the string stages to build time for every `loom build` bundle, using core's own code.
- Keep the DOM stages, `config.events` and the token setter at runtime.

**Non-Goals:**

- Precompiling the DOM stages: the parse and the plan. They depend on runtime config and on the document, and they cost little code.
- A Vite, webpack or Rollup plugin. Possible later, since the transform is plain code, but not proposed here.
- Changing the docs app's hydration mode. Re-measuring it is a follow-up.

## Decisions

### D1: Precompile only the string stages

The build runs the four string stages and emits their output. Core keeps parsing, `compilePlan`, event classification and token joining.

- **Why:** the string stages are the bulk of the reader's code and depend only on the template text. The DOM stages are the part that depends on runtime config (`config.events`, the token setter) and on the document realm.
- **Alternative:** precompile the plan too (node paths, slot kinds). That saves `compilePlan`, about 1.5 KB minified, but splitting tokens into text nodes can't be expressed in HTML, so a normalizer would remain anyway. It would also freeze event classification at build time.

### D2: The precompiled form is data

Each template becomes a module-level constant built by a small core helper from:

- the collapsed statics, left unjoined so the runtime token applies;
- the attribute slots;
- the table-scope result;
- the fragment-region flag;
- the component-tag plan as a descriptor tree: interpolation reads, constants, and component getters with their props and child or slot regions, which nest as precompiled templates.

A small runtime turns descriptors into getters, reusing `makeComponentGetter` and `makeChildrenComponent` from `emit.ts`. The descriptor tree can be serialized because the getters are data-shaped (see Context).

- **Alternative:** generate getter functions as code. That works too, but it puts generated code in every bundle and is harder to test for parity.

### D3: `htmlParser` takes either form

The rewritten call is `html(precompiledConstant, ...interpolations)`. `htmlParser` tells a precompiled object from a `TemplateStringsArray` and keys its cache on the object, which is stable for the module's life, just as call-site arrays are today.

Children and slot regions call `html` with nested precompiled objects. A runtime-form template reaching a build that dropped the string stages throws a named error (spec: "Templates the build can't precompile are reported").

### D4: A build constant gates the string stages

Core reads them only behind `typeof __LOOM_PRECOMPILED_TEMPLATES__ === 'undefined' || !__LOOM_PRECOMPILED_TEMPLATES__`. `loom build` defines the constant as `true`, so esbuild folds the check and drops the stages from every bundle. Other bundlers leave the identifier undefined, the check passes, and runtime reading works with no setup.

- **Spike result** (`notes.md`): esbuild drops the stages only when the guard sits in the expression that selects them, such as a module const `guard ? null : stage` or a ternary. An early `if (guard) throw` keeps them. A `globalThis` guard doesn't fold, so there's no fallback; core uses the const select.
- **Alternatives:**
    - A separate `@loom-js/core/precompiled` build. That would mean two cores, and the risk of loading two instances.
    - Aliasing internal modules. Not possible, because core ships as rollup chunks.

### D5: The transform runs per module, before bundling

An esbuild `onLoad` stage handles `.js`, `.mjs`, `.ts` and `.tsx` modules whose text imports `@loom-js/core` and contains a backtick, including `node_modules`.

- **One `onLoad`, in stages:** esbuild runs only the first `onLoad` that returns contents, and the devtools annotation already rewrites sources there. Both now run as stages of one source plugin (`source-plugin.ts`): devtools first, then templates, each on the previous output.

- **Why before bundling:** imports still name core's exports, so `component` can be found by its import binding.
- **Why not after bundling:** in a split bundle, `component` arrives as a mangled import from a shared chunk.

Steps:

1. **TypeScript:** first `esbuild.transform` to JS, with an inline source map.
2. **Parse with `acorn`.** TypeScript 7 has no JavaScript API, and esbuild exposes no AST.
3. **Find templates** (`rewriteTemplates` in `@loom-js/core/precompile`, see D9): collect the local bindings of `component` and `defineElement` imported from `@loom-js/core`, renames included. For each call, take the first parameter of its render function (the first argument for `component`, the second for `defineElement`). Match tagged templates whose tag resolves to that parameter, respecting shadowing.
4. **Precompile:** run `precompileTemplate(cookedQuasis)`, the same string stages the runtime uses. Hoist the result into a module constant, placed after any directive prologue so a component rendered while the module evaluates finds it.
5. **Edit in place:** overwrite only the static spans of each template. ``html`…${`` becomes `html(__loomTemplate3, `, each `}…${` becomes `, `, and the closing `` }…` `` becomes `)`. Each replacement is padded with the newlines it replaced.
    - Interpolation expressions keep their exact text and lines, so the map from step 1, attached inline, stays line-accurate without composing maps.
    - Columns shift only on lines that held template text.
    - Errors in TypeScript report the original line, read back through that map.

### D9: Core owns the rewriter and precompiles its own templates

Core renders five templates of its own (`Picture`, `Svg`'s helpers, `RouteLink`). In core's dist, `component` is a minified alias imported from a hashed chunk, so the app build can't find them. Core's package build precompiles them instead, and core's dist ships them precompiled for every consumer.

- **The rewriter lives in `@loom-js/core/precompile`** as `rewriteTemplates(source, program, { isCoreModule })`. The caller passes the parsed ESTree program: `@loom-js/build` parses with acorn, and core's rollup plugin (`scripts/precompile-core-templates.ts`) uses rollup's built-in parser. Core keeps no runtime dependencies, and both builds run one implementation.
- **The entry stays runtime-free:** the fragment-region flag and the tag scan are their own modules, so loading `precompile` never loads `component` or the parser cycle behind it.
- **Cost:** about 2 KB gzip in the `precompile` entry, which only builds load. App bundles that use those elements carry about 235 B more raw data than the template strings did.
- **Alternatives:**
    - Find `component` in core's dist: needs unminified internal names, which ties the build tool to core's packaging.
    - Treat any `(e, …) => e\`…\`` callback in core as a template: breaks with the first unrelated callback of that shape.
    - A generated, committed constants file: drift-prone, with generated code in the repo.

### D6: Unmatched candidates fail the build

A tagged template whose tag is a function parameter, in a module that imports core, but that isn't matched by D5 fails the build with file and line. The error names `templates: 'runtime'`.

- **Why fail:** with the string stages gone, such a template would throw at runtime. Failing the build moves that error to where the author is.
- **With `templates: 'runtime'`:** the build still precompiles what it matches and sets the constant to `false`, keeping the stages.
- **What isn't flagged:** imported tags and member-expression tags such as `String.raw`.

### D7: One configuration across modes and bundles

The transform and the define apply in `loom dev` and production, and to the client, prerender and server bundles. The second production build already shares options (`prerender-build.ts`), so it inherits them.

- **Why dev too:** dev surfaces the same errors as prod, and dev and prod render through the same path.
- **Rebuild cost:** the plugin caches results by path and content hash.

### D8: Parity is tested in core

A core spec renders every template fixture from its runtime form and from `precompileTemplate`'s output, and asserts identical markup, root form, plan and derived values. A hydration case renders runtime and hydrates precompiled, and the reverse.

Build tests cover:

- the fixture apps (the scanner is absent from client chunks; dependency templates are precompiled);
- the build errors (a malformed tag, an unmatched helper template);
- `templates: 'runtime'`.

## Risks / Trade-offs

- **[The guard doesn't fold]** esbuild might keep the string stages despite the define → the spike found the shape that folds, and a build test asserts the scanner is absent from client chunks, so a regression fails CI.
- **[Templates the transform can't trace]** For example, `html` passed to helpers → D6 makes these build errors with an escape option. The docs app, Pink and the examples are checked as part of the work.
- **[Columns shift in dev stack traces]** on template lines → lines stay exact. Accepted.
- **[Two input forms in `htmlParser`]** → both run the same string-stage code, and the D8 parity spec holds them equal.
- **[Bundle data]** Precompiled constants add descriptor data per template, while whitespace collapse shrinks the statics → the docs app's boot JS is measured before and after, and recorded.
- **[`acorn` adds a build dependency]** → it's node-side only and never reaches a bundle. Core stays free of runtime dependencies (D9).

## Migration Plan

None for authors. Apps built with `loom build` get precompiled templates on upgrade. An app that hits a D6 error either restructures that template into a component or sets `templates: 'runtime'`. To roll back, set `templates: 'runtime'`, or revert the build package.
