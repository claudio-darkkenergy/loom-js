# Fix and restructure the log service

## Why

`services/api/log.ts` holds the audit report's only open critical violation: it creates its S3 client at import time, so it can't be tested without AWS. Running it against a stub showed that it also doesn't work for its own client:

| Request                                                       | Result today                           |
| ------------------------------------------------------------- | -------------------------------------- |
| `@loom-js/monitor`'s `track()`: JSON body, `application/json` | 500, nothing written                   |
| CORS preflight (`OPTIONS`), also checked in production        | 500, so a browser never sends the POST |
| A JSON string sent as `text/plain`                            | 200, written                           |

Vercel parses an `application/json` body before the handler sees it, and the handler then calls `JSON.parse` on the resulting object. It also logs every request's headers, including IP addresses and cookies.

## What Changes

- `track()` works from a browser: JSON bodies are stored, and preflight requests are answered.
- Wrong methods get 405 and unreadable bodies get 400, instead of 500.
- Two events arriving together no longer lose one: S3 rejects a write when the day's file changed since it was read, and the service reads it again and retries.
- Request headers are no longer logged.
- Storage moves behind a `LogStore` interface with an S3 implementation, and the handler splits into small functions, which closes the critical and the moderate audit entries.
- `services` gets its first test suite, and it runs in CI.
- Unchanged: the URL, the success response, the entry shape, the daily S3 file and its name, and the environment variables.

## Capabilities

### New Capabilities

- `event-log-service`: what `/api/log` accepts, what it stores, and how it answers.

### Modified Capabilities

None.

## Impact

- `services/api/log.ts`, new files under `services/utils/`, new `services/tests/`.
- `services/package.json`: `test-ci`, and `esbuild` as a dev dependency. `.github/workflows/core-tests.yml`: one step.
- `SOLID-AUDIT-REPORT.md`, `.claude/skills/skill-config.md` (it lists `LogStore` as "prescribed, not yet created"), `CLAUDE.md`'s test list.
- No package release. The services project deploys from `main`.
