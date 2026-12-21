# Design

## Context

- `VercelRequest.body` depends on the content type: an object for `application/json`, a string for `text/plain`, `undefined` for types Vercel doesn't parse. Reading it throws for invalid JSON.
- The only caller in the repo is `track()` in `lib/monitor`, used by the sandbox's event page. It runs on another origin than the API, so browsers send a preflight first.
- `services` has no tests. Its sources use `.js` import specifiers for `.ts` files, which Node's type stripping doesn't resolve.
- `@vercel/node` type-checks `services/api/*.ts` at deploy time with stricter resolution than local `tsc`.

## Goals / Non-Goals

**Goals:** the endpoint works for its own client, no event is lost to a simultaneous write, every branch is tested without AWS, and both audit entries close.

**Non-Goals:**

- Authentication or rate limiting. The endpoint is public today and stays so.
- The other services, and `track()` itself.

## Decisions

### D1. Small units under `services/utils`

```
api/log.ts ──► createLogHandler({ keyPrefix, now, store })
                   │
                   ├─ log-entry.ts      readLogData(body), buildLogEntry(data, date), buildLogKey(prefix, date)
                   └─ log-store.ts      interface LogStore { append(key, entry): Promise<void> }
                                           └─ s3-log-store.ts   createS3LogStore(config)
```

`createLogHandler` lives in `utils/log-handler.ts`. `api/log.ts` only reads the environment and wires the pieces. The S3 client is created on the first append, not at import. `append` owns the read-then-write, so the handler knows nothing about S3's missing-key error.

- Alternative: the audit report's suggestion, a defaulted third parameter on the exported handler. It works, but the default still creates the client at import.

### D2. Parse only what isn't parsed

`readLogData` returns an object body as it is and parses a string body. `readLogData` also parses the bytes of an `application/octet-stream` body, which the old handler accepted. Empty, `undefined` and invalid bodies are a 400. So is an empty object, because Vercel delivers an empty `application/json` body as `{}`. The handler reads `req.body` inside its `try`, because the read itself can throw.

### D3. CORS

Every response carries `Access-Control-Allow-Origin: *`, as today. `OPTIONS` returns 204 with `Access-Control-Allow-Methods: POST, OPTIONS` and `Access-Control-Allow-Headers: content-type`, and touches no storage.

### D4. Tests bundle the handler with esbuild

`node --test` suites bundle the modules in memory with esbuild, as the build tool's tests already do. The store is a fake for handler tests. The S3 store is tested with a fake client, which checks the bucket, key, appended body and missing-file case.

### D5. Conditional writes, retried

S3 can't edit an object in place, so appending still uploads the whole day's file. What changes is that the upload is conditional:

```
get file ──► etag ──► put with IfMatch: etag ──► 200 ── done
   │ missing                 │ 412 or 409
   ▼                         ▼
put with IfNoneMatch: *   read again, append again, retry
```

`append` reads the object and its ETag, appends the line, and puts it with `IfMatch` set to that ETag, or `IfNoneMatch: '*'` when the file doesn't exist yet. S3 answers `412 Precondition Failed` when another write got there first, and `409 ConditionalRequestConflict` when two race on the same key; both mean read again and retry. It tries up to five times with a short random delay, then rejects, which the handler answers with 500. `@aws-sdk/client-s3` 3.1131 has both options.

- Alternative: one object per event. Nothing is rewritten and nothing races, but the bucket layout changes and reading a day means listing a folder.

## Risks / Trade-offs

- [The endpoint starts accepting writes it used to reject] → It already stores any `text/plain` JSON from anyone, so this adds no new access.
- [The day's file grows, so each event uploads more as the day goes on] → The sandbox's test button is the only sender today. If volume grows, one object per event is the next step.
- [A type that passes locally fails Vercel's deploy-time check] → Run `tsc --preserveSymlinks` in `services/` before shipping, as `CLAUDE.md` describes.

## Migration Plan

No data changes. Rollback is reverting the commit.
