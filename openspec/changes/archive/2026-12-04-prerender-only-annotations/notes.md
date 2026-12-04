# Notes

## Docs app, before and after (production `loom build`, isolated out dirs)

|                                                      | before (main)           | after                   |
| ---------------------------------------------------- | ----------------------- | ----------------------- |
| Client JS files (entries and everything they import) | 24                      | 24                      |
| Client JS, gzip -9                                   | 70,177 B                | 68,817 B (−1,360 B)     |
| Source keys in client JS                             | 31                      | 0                       |
| Script tags per shell                                | 13                      | 13                      |
| Prerender closure                                    | 22 files, 179,858 B raw | 22 files, 179,858 B raw |
| Shell HTML, hashes normalized                        |                         | identical (all 29)      |

The second esbuild build takes about 90 ms (client build about 85 ms; the whole `loom build` with prerender is about 10 s).

The component-islands note put the client growth at 1.9 KB, "mostly" annotations. Measured here, annotations were 1.36 KB of it. The rest is core's additions (document routes, settle scopes, replay, `mountBetween`).

## Deviation: the first design failed

The first design gave the prerender entry namespaced copies of app modules inside the one build. On the docs app, client files went 24 → 30, because modules used by one lazy page became shared with that page's prerender copy and split out. html-split also lost the `/docs` route stylesheet (`pages--route.css`). Copying packages as well still gave 28 files. The design was replaced by the second build (D1), with your approval.

## Spec correction during apply

The islands entry's registry is keyed by source key (the served island comments carry it), so client output can't be free of source keys on island pages. The specs now say no source-key annotations in client output, and the only keys are the registry's, one per island component.
