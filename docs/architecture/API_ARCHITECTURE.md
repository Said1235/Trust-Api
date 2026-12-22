# API architecture

```mermaid
flowchart LR
  Dev[Developer server<br/>holds private key] -->|Bearer API key| API
  subgraph API[Next.js server]
    R[route: auth, limits, errors] --> H[handlers] --> O[operations]
    O --> DB[(Turso / libSQL)]
    O --> C[Chain adapter<br/>genlayer-js + raw relay]
  end
  C -->|JSON-RPC| S[GenLayer Studio]
  S --> K[ReviewGuard contract]
  K --> V[Validators, each with its own model]
```

| Layer | Path |
|---|---|
| HTTP routes | `app/v1/**` |
| Auth, rate limit, body limit, Problem Details | `lib/server/http.ts` |
| Operations: prepare, verify, submit, refresh | `lib/server/operations.ts` |
| GenLayer (the only door, four methods) | `lib/genlayer/` |
| Contract parsing, validation, integrity | `lib/contract/` |
| Schema | `lib/server/migrations.ts` |
| Contract of the API | `openapi/openapi.yaml` |

## Decisions

- **One Next.js app** serves API, site and docs.
- **libSQL**: Turso in deployments, a local file in development. State is shared, so serverless instances agree on limits, idempotency and operations. Migrations run on first use.
- **No queue or worker.** An operation is refreshed when someone reads it (at most every 3 s). The chain is the source of truth.
- **No protocol encoding of our own.** The unsigned transaction is captured from genlayer-js's `writeContract` through a stand-in provider.
- **The id is stored before broadcasting.** On Studio the transaction id is `keccak256(signed bytes)` (confirmed in the genlayer-studio source).

## Data

`api_keys` (hash only), `operations` (hashes and transaction parameters, no review text), `idempotency`, `rate_windows`, `usage_daily`.
