# Test results

2026-12-22, Node 24.

| Check | Result |
|---|---|
| `npm run lint` | clean |
| `npm run typecheck` | clean |
| `npm test` | 66 passed, 5 files |
| `npm run openapi:lint` | valid |
| `npm run build` | success |
| `npm audit --omit=dev` | 0 vulnerabilities |
| `npm run e2e:glsim` (file database and a libSQL server) | JavaScript, TypeScript, Python and cURL: register, evaluate, read |
| Build with Vercel variables | success; the OpenAPI file and libSQL binary are in the function bundle |

Unit and API tests cover authentication, scopes, rate limits, validation, error format, OpenAPI parity and response schemas, log redaction, signature checks, object authorization, idempotency and concurrency, lifecycle mapping, restart recovery, configuration failures, contract hashing parity, internal links and the hero example.

## What these prove, and what not

Unit tests use a fake chain with record shapes from the real contract in `genlayer-test` direct mode. The end-to-end run uses the real SDK, RPC and contract on `glsim`, with a **mocked model** and no gas.

**Nothing was run against hosted GenLayer Studio, Turso or Vercel** from the build environment. Real consensus, fees and finalization are unverified.

## Bug found and fixed in final review

Two prepared transactions for the same record could both be broadcast. Submit now refuses the second (`409 operation_in_progress`), atomically. Covered by two tests.
