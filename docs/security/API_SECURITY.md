# API security

| OWASP API risk | Control |
|---|---|
| Object level authorization | operations are filtered by API key; others get 404. Contract records are public by design |
| Authentication | 256-bit secrets, HMAC-SHA256 with a server pepper, constant-time compare, uniform errors, expiry, revocation, failed attempts throttled per address |
| Property level authorization | unknown body fields rejected; responses are explicit allow-lists |
| Resource consumption | 32 KB body, contract text limits, per-key and public rate limits, RPC timeouts, page size 100 |
| Function level authorization | `reviews:read` / `reviews:write`; no admin endpoints (keys via CLI only) |
| Sensitive business flows | one pending transaction per record and kind; idempotency; one broadcast per signature |
| SSRF | no user-supplied URL is fetched; the RPC URL is server configuration |
| Misconfiguration | startup fails on bad config; CORS closed by default; CSP and security headers; no stack traces |
| Inventory | one version, one OpenAPI file, parity tested |
| Unsafe consumption | contract responses parsed strictly and checked against the requested record |

Never stored or logged: private keys, raw API keys, review text, request bodies.

## Deployment duties

- Vercel terminates TLS and sets `X-Forwarded-For` itself. Elsewhere, set `TRUST_PROXY=true` only behind a proxy that sets it.
- Keep `API_KEY_PEPPER` and `TURSO_AUTH_TOKEN` secret, and back up the database.

## Known gaps

CSP allows inline scripts (required by Next hydration). Any valid key can read any record it can name. No external penetration test.
