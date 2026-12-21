# Design

## Context

- `packages/core/dist/*.d.ts` is one flat file per import path, with doc comments kept. Parsing them with TypeScript 6 finds a declaration for every exported name. `@loom-js/loom#build` already builds core first.
- Doc comment coverage, measured on 0.28.0:

| Import path    | Values | Without a comment | Types | Without a comment |
| -------------- | ------ | ----------------- | ----- | ----------------- |
| `.`            | 34     | 10                | 47    | 45                |
| `./server`     | 21     | 0                 | 13    | 3                 |
| `./islands`    | 1      | 0                 | 3     | 2                 |
| `./precompile` | 2      | 0                 | 8     | 5                 |

- `/benchmarks` is the pattern for data that isn't in Contentful: the build seeds it for prerendering, writes it as a static JSON file, and the client fetches that file on in-app navigation.
- The router takes the first matching pattern in the table's order and supports one parameter per pattern, which may be empty.

Places in `apps/loom` that assume every docs page is a Contentful topic:

| Where                                     | What breaks                                                                                               |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `pages/docs/layout.ts`, `TopicPagination` | Links use the bare slug (`href: 'routing'`), so from `/docs/api/core` they resolve to `/docs/api/routing` |
| `app.ts` route table                      | `/docs/:topic` matches `/docs/api` first unless the API route is listed before it                         |
| `loom.config.ts` `meta` and `validate`    | Any route under `/docs/` is looked up as a topic, and the build fails                                     |
| `usePageContent`                          | It does nothing without a topic slug, so an API page would have no nav data                               |
| `vercel.json`                             | The immutable cache rule lists chunk names; a new page chunk isn't on it                                  |

## Goals / Non-Goals

**Goals:** every public export of core findable by name, always matching the version the site shows, with no second copy to maintain.

**Non-Goals:** other packages, versioned references, regrouping the existing nav groups, live examples.

## Decisions

### D1. Parse the built declarations, with our own small extractor

```
core/dist/*.d.ts ─► extract ─► API model ─┬─► prerendered pages
   (signatures         │                  ├─► static/api/<entry>.json (in-app navigation)
    + comments)        └─► checks         ├─► search index entries
                                          └─► llms.txt section
```

The declarations are exactly what consumers import. The extractor reads the export list, finds each declaration, prints its text without the comment, and reads the comment's description and `@param`, `@returns`, `@example`, `@see`, `@internal` tags. It only needs a parser, not type resolution. It lives in `apps/loom/project/api/`, because the docs app is its only user, and takes a list of packages and import paths so adding one later is one entry.

The parser is `typescript` 6 installed under the alias `typescript-6`, so the workspace's own TypeScript stays 7. Only `project/api/` imports it, through one helper. It goes away when TypeScript 7 ships an API.

- Alternative: TypeDoc. It supports TypeScript 6 and resolves types, but it brings its own model and needs adapting to our pages, for a job one file of parsing covers.
- Alternative: write the reference in Contentful. That is the drift this change removes.

### D2. One page per import path

Each export is an h2 on its import path's page, so `/docs/api/core#activity` is a stable link, and the existing on-page contents, search entries and heading anchors work as they are. Functions, components and constants come first, then types, each alphabetical. `/docs/api` is the index: every name with its first sentence.

- Alternative: a page per export. Over 100 short pages, with more clicks to compare two functions.

### D3. Comments are the source, and the build enforces them

Every export that isn't `@internal` needs a description, and every parameter of a function a `@param`. The check runs in a test and in the docs build, and names all missing ones at once. Comments may use paragraphs, inline code, links and flat lists.

`@see` with a docs URL becomes the page's "Guide" link. It sits in the source so editors show it too. A check confirms its topic exists.

`@internal` goes on what `docs/content-map.md` already excludes (`canDebug`, `debugIsOn`, `config`, `setToken`, `isAttrBinding`, `AttrBinding`) and on the hole and island marker helpers that only the build tool imports. The map's exclusion list then points at the tag instead of repeating names. The declarations still contain these exports.

### D4. Unexported types a signature mentions

`ComponentOutputProps`, for example, refers to `ComponentBaseProps`, which core doesn't export. Such types go in a last section, "Supporting types", marked as not importable. Names in signatures link to their entry when there is one.

### D5. The API page shares the docs layout

A new page module at `/docs/api/:entry`, listed before `/docs/:topic`, renders inside `DocsLayout`. An empty entry is the index, and an unknown one shows a not-found message with a link to the index. The layout's data load gains a listing-only form for the nav. Nav and pagination links become absolute (`/docs/<slug>`), which is right for every page.

The "API" nav group is added by the app after the Contentful groups. Its pages are part of previous/next order. The build fails if a Contentful topic ever takes the slug `api`.

## Risks / Trade-offs

- [The core page is long: 29 functions and components plus 46 types] → Contents are nested and search lands on the exact entry. If it reads badly, splitting types onto their own page keeps the function anchors.
- [The page adds JS to docs topics] → It is its own lazy chunk. A task compares topic pages' scripts before and after.
- [Writing about 60 comments is most of the work] → They're reviewed as documentation, and land before the pages that show them.
- [Comments ship in core's `.d.ts`] → Types only. No runtime bytes; a task confirms the bundles are identical.

## Migration Plan

Additive routes. The site deploys from `main`, and no Contentful change is needed for the pages. Topic edits that link to the reference are published after the pages are live, so no link is dead.
