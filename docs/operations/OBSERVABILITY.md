# Observability

JSON lines on stdout/stderr (on Vercel: the project's function logs). `LOG_LEVEL` = `info`, `error` or `silent`.

| Event | Fields |
|---|---|
| `request` | request_id, route template, method, status, duration_ms, key_id |
| `request.failed` | request_id, route, error name, message (truncated) |
| `operation.prepared` / `.submitted` / `.status` | operation_id, transaction_id, type or status, key_id |
| `operation.rejected` / `.submission_unknown` / `.refresh_failed` | operation_id, code or error |

Every response has `x-request-id`. `GET /v1/health` reports `database` and `genlayer` (cached 30 s). `GET /v1/usage` and the `usage_daily` table count requests and errors per key and route.

Watch for: `genlayer: unavailable`, `submission_unknown`, rising `request.failed`.

Not included: metrics endpoint, tracing, alerting.
