# Proposal

## Why

Handing an activity a module namespace object makes it fail without a word. In the docs search, `lazyImport('docs-search', () => import('./DocsSearch'))` stayed `undefined` forever, with no error and no unhandled rejection, until the importer was changed to resolve `.DocsSearch`. It cost an hour to find. Two separate defects combine here, and each one hurts any consumer, not only lazy imports:

- The value store decides whether to clone a value by reading `value.constructor.name` (`packages/core/src/lib/activity/value-store.ts:26`). A module namespace has a `null` prototype, so `constructor` is `undefined` and the read throws a `TypeError`. The same happens for any `Object.create(null)` dictionary.
- A transform run's rejection is consumed with no report (`packages/core/src/lib/activity/transform-dispatch.ts:157`, `result.then(onResultSettled, onResultSettled)`). The commit's `TypeError` above, a failed chunk load, a `fetch` that throws: every async transform failure disappears, and the activity keeps its old value.

## What Changes

- The value store classifies plain objects by prototype instead of by `constructor.name`. Objects whose prototype is `null` or a realm's `Object.prototype` are plain and get the shallow copy; everything else is stored by reference. Classification never throws, so a module namespace or a null-prototype dictionary commits like any other object.
- A transform run that rejects while it is still the live run reports an always-on `loomConsole.error` naming the activity, the error and the remedy (catch inside the transform and commit an error state). The rejection still settles the run, so supersession, the ordered and serial queues and `settled()` behave as today. A retired run's rejection (superseded or timed out) stays quiet, since an aborted `fetch` is the expected outcome of supersession.
- No `lazyImport` API change. Resolving the export inside the importer (`(await import('./chart')).Chart`) stays the documented idiom; a namespace now also works, and a failing importer is reported instead of hanging on `undefined`.

## Capabilities

### New Capabilities

- `activity-value-isolation`: how an activity stores and hands out values — which values count as plain and are shallow-copied, which are kept by reference, and that storing any value never throws.

### Modified Capabilities

- `activity-transform-concurrency`: adds the requirement that a live run's rejection is reported on the console while still settling the run.

## Impact

- `packages/core/src/lib/activity/value-store.ts` (plain-object test), `packages/core/src/lib/activity/transform-dispatch.ts` (rejection report), possibly `packages/core/src/lib/helpers.ts` for a shared `isPlainObject`.
- Tests: `packages/core/tests/unit/activity.spec.ts`, `activity-transform-concurrency.spec.ts`, `lazy-import.spec.ts`.
- Docs: `docs/topics/07-activities.md` (what is copied, what a rejected run does), `docs/topics/09-lazy-imports.md` (a failed import is reported); pushed and published to Contentful.
- A patch changeset for `@loom-js/core`. No consumer code changes; apps that already resolve the export keep working.
