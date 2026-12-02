# Tasks

## 1. Value isolation

- [x] 1.1 Check `SOLID-AUDIT-REPORT.md` for open violations in `lib/activity/value-store.ts`, `lib/activity/transform-dispatch.ts` and `lib/helpers.ts`; resolve any 🔴 Critical first
- [x] 1.2 Write failing specs in `packages/core/tests/unit/activity.spec.ts`: module namespace commit (via a dynamic `import()` of a test fixture), `Object.create(null)` copy keeps a `null` prototype, own `constructor` property copies, class instance kept by reference, iframe-realm plain object copies; run `pnpm -F @loom-js/core test-ci` and see them fail
- [x] 1.3 Add `isPlainObject` to `lib/helpers.ts` and use it in `resolveCurrentValue` (null-prototype copy into `Object.create(null)`); the 1.2 specs pass
- [x] 1.4 Add a `lazy-import.spec.ts` case: an importer resolving a namespace yields the module's exports; passes

## 2. Rejection reporting

- [x] 2.1 Write failing specs in `activity-transform-concurrency.spec.ts` with a `console.error` stub: rejecting `lazyImport` importer reports once naming the activity; async throw after `await` reports once and `settled()` resolves; superseded run rejecting with `AbortError` reports nothing; serial run rejection reports and the next dispatch starts; sync throw still propagates from `update()`
- [x] 2.2 Add the rejection handler in `transform-dispatch.ts` (always-on `loomConsole.error` through `formatDiagnostic`, reason object appended, skipped for retired runs, then settle); 2.1 specs and the existing concurrency specs pass
- [x] 2.3 `pnpm -F @loom-js/core type-check`, `type-check-tests` and `test-ci` green; `tests/server` settle-policy suite still passes

## 3. Docs and release

- [x] 3.1 Update `docs/topics/07-activities.md`: which values are copied (plain by prototype, null-prototype included) and that a live run's rejection is reported on the console with the remedy
- [x] 3.2 Update `docs/topics/09-lazy-imports.md`: a failed import is reported and the value stays `undefined`; a namespace resolves too, but resolving the export keeps the component's type
- [ ] 3.3 Push and publish both topics through `docs/contentful-sync/` (push.py + publish_entry); confirm the published versions
- [x] 3.4 Add a patch changeset for `@loom-js/core` naming both fixes and the new console errors
- [ ] 3.5 `pnpm format:check`; pause for IDE diff review before commit
