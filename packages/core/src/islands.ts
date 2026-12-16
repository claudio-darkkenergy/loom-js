// Island boot entry — `@loom-js/core/islands`. Kept out of the main entry so
// an app-hydrated page in an islands build never loads the island runtime.
export * from './hydrate-islands';
