---
'@loom-js/build': minor
---

`render.hydrate.mode: 'auto'` now keeps islands only when they pay off. The build compares the islands build with an app-only build: island routes must load less JS, app routes no more, and the first upgrade at most `render.hydrate.upgradeBudgetKb` (new, default 20) of app JS. Otherwise every route `auto` chose islands for hydrates as `app`. The report and `server/manifest.json` give the decision and its figures. To keep islands regardless, set `mode: 'islands'` or pin routes with `hydrate.routes`.
