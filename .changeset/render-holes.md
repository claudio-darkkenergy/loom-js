---
'@loom-js/core': minor
---

Add holes. `renderPage(app, { holes: true })` marks each hole (the outermost component instance that read `visit()`) with boundary comments and returns `holes`, each with its id and the reads made inside it, and `shell`, the reads made outside every hole. `component(template, { hole })` forces or prevents a boundary. `hydrate` fetches each include marker's fragment, swaps it in for the fallback and primes its state before rendering; a page without holes boots as before.
