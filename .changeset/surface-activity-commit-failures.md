---
'@loom-js/core': patch
---

Activities no longer fail silently on two paths:

- Committing a module namespace or any `Object.create(null)` object no longer throws. Plain objects are now recognized by prototype (`Object.prototype` from any realm, or `null`) instead of `constructor.name`; null-prototype objects copy into null-prototype objects. Objects with an own `constructor` property are now copied like other plain objects instead of kept by reference. `lazyImport(key, () => import('./module'))` now resolves to the module's exports instead of staying `undefined`.
- An async transform run that rejects while still live is now reported with `console.error` (always on), naming the activity, the reason and the remedy. Settlement, supersession and the `ordered`/`serial` queues behave as before, and rejections from superseded or timed-out runs stay quiet. Apps that had failing transforms or lazy imports will start seeing these errors; each one is a real failure.
