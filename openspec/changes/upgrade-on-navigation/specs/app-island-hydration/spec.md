## REMOVED Requirements

### Requirement: The hydration mode is a measured choice

**Reason**: It fixed the docs app on `app` hydration. That choice rested on a report figure that left out the app pages' route chunks, and on document navigation from island pages. Upgrade on navigation and the corrected figure change both inputs.

**Migration**: Replaced by "The hydration mode follows recorded measurements" below.

## ADDED Requirements

### Requirement: The hydration mode follows recorded measurements

The docs app's hydration mode SHALL follow recorded measurements, with the reason next to the setting in `loom.config.ts`. Per measured route, the measurements SHALL cover boot JS counting every script the page loads, main-thread script time, and navigation from an island page. With upgrade on navigation, the docs app SHALL use `auto` mode when islands load less JS than `app` on the routes that hydrate as islands.

#### Scenario: Islands on static pages

- **WHEN** the production build runs and islands measured lighter on `/` and `/benchmarks`
- **THEN** `/` and `/benchmarks` report `hydrate: islands`, the docs topics report `app`, and links from `/` upgrade to the app without a document load
