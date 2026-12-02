# Design

## Context

```
lazyImport importer ──► transform run ──► runUpdate(namespace)
                                            └─► commit ─► shouldUpdate ─► resolveCurrentValue
                                                                            └─ namespace.constructor.name  ✗ TypeError
                          ◄── run promise rejects ◄───────────────────────────┘
result.then(onResultSettled, onResultSettled)   ← rejection consumed, nothing logged
```

Reproduced against HEAD's core sources, bundled for Node:

- `activity(undefined).update(namespace)` throws `Cannot read properties of undefined (reading 'name')` to the caller.
- `lazyImport('ns', () => import('./module'))` leaves the value `undefined`, with no `console.error` call and no `unhandledRejection`.
- `lazyImport` with a rejecting importer and an async transform that throws after an `await` both stay silent (0 `console.error` calls).

`resolveCurrentValue` in `lib/activity/value-store.ts` is the single clone point: commits, change detection and `value()` all go through it. `transform-dispatch.ts` is the single place a run's promise is observed.

## Goals / Non-Goals

**Goals:**

- No value makes an activity throw on store or read.
- Every failure of a live async transform is visible on the console with debug off.
- Settlement, supersession and queue semantics stay exactly as specified in `activity-transform-concurrency`.

**Non-Goals:**

- Cloning `Map`, `Set` or other built-ins (the existing `@TODO` in `value-store.ts` stays out of scope).
- An error state on the activity itself (`error()` accessor or an error value). Committing an error state from the transform stays the consumer's pattern.
- Changing `lazyImport`'s signature or adding an export picker.
- The initial-value `Object.freeze` in `activity.ts`, which already catches its own failure.

## Decisions

### D1 — Classify plain objects by prototype

`isPlainObject(value)`: `value` is a non-null object, not an array, and its prototype is `null` or an object whose own prototype is `null` (that is, some realm's `Object.prototype`). Plain objects with an `Object.prototype` prototype copy with `Object.assign({}, value)` as today; null-prototype objects copy with `Object.assign(Object.create(null), value)`, so a dictionary keeps its shape. A module namespace is a null-prototype object, so it copies into a plain null-prototype object holding the same exports. The non-enumerable `Symbol.toStringTag` is lost, which nothing relies on.

The helper lives in `lib/helpers.ts` beside `isObject`.

_Alternative:_ keep the `constructor.name` test and guard it with optional chaining. Rejected: it still misclassifies objects with an own `constructor` property and class instances named `Object`, and depends on a name string rather than the prototype chain.

_Alternative:_ store module namespaces by reference (they are immutable). Rejected: one more special case for no gain, since a copy of an immutable object is harmless.

### D2 — Report a live run's rejection, then settle as before

`runTransform` passes a rejection handler that, when the run is not retired, calls `loomConsole.error(...formatDiagnostic({ scope: 'activity', subject, event: 'transform run rejected', detail: <reason message>, remedy: 'catch inside the transform and commit an error state' }), reason)` and then settles. Passing the reason object as the last argument keeps its stack expandable in DevTools. Resolution keeps using `onResultSettled` unchanged.

The error is always on, per `diagnostic-logging` ("warnings and errors always surface"), with no `canDebug` guard.

_Alternative:_ re-throw so the rejection becomes an `unhandledRejection`. Rejected: settlement still has to run, so the handler must catch first anyway, and a re-throw would surface the error far from the activity with no subject. It would also fire in server renders as a process-level event.

_Alternative:_ report retired runs too. Rejected: supersession aborts the run's `signal` on purpose, so an `AbortError` from a wired `fetch` is the expected result and would be noise on every fast typist.

### D3 — No `lazyImport` change

After D1 a namespace resolves and commits. After D2 a failing importer is reported. The documented idiom (resolve the export in the importer) keeps its value: it gives the activity the component's own type instead of the namespace's. The docs topic gains a sentence on what a failed import does, not a new API.

## Risks / Trade-offs

- [Apps that currently fail silently start logging errors] → that is the point; each one is a real failure. The changeset says so.
- [Null-prototype dictionaries now copy where they used to throw] → strictly better; no working app could depend on the throw.
- [Objects with an own `constructor` property used to pass through uncopied and now copy] → they are plain objects, so the copy matches the documented contract. Mention in the changeset.
- [`formatDiagnostic` on the rejection path costs a string build] → only on failure, never on the success path.

## Migration Plan

Patch release of `@loom-js/core`. No consumer changes. Rollback is a revert.

## Overlap with `loom-devtools`

`openspec/changes/loom-devtools` has uncommitted edits in `packages/core/src/activity.ts` (activity back-references and the devtools hook) and docs edits in `docs/topics/13-diagnostics.md`. This change touches neither file: it edits `lib/activity/value-store.ts`, `lib/activity/transform-dispatch.ts`, `lib/helpers.ts`, and the `activities` and `lazy-imports` topics. If devtools lands first, its activity-creation hook is unaffected; if this lands first, devtools rebases cleanly. Apply this change only after `loom-devtools` is committed, so the two diffs never mix in one review.
