# Rate limits

Fixed one-minute windows. These are operating defaults a server owner can change, not plan promises.

| Bucket | Default per minute | Applies to |
|---|---|---|
| write | 10 per key | `POST` endpoints |
| read | 60 per key | authenticated `GET` endpoints |
| public | 30 per client address | public endpoints and failed authentication |

Responses carry `RateLimit-Limit`, `RateLimit-Remaining` and `RateLimit-Reset` (seconds). A `429` adds `Retry-After`. A key can have its own limits.

GenLayer Studio has its own limits too. Those show up as `503 upstream_unavailable`.
