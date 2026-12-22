# Authentication

Send your key as a bearer token:

```
Authorization: Bearer ta_test_3f9a1c0b7d2e_...
```

## Get a key

[Create a key on this site](/keys), or from your code:

```bash
curl -X POST $TRUST_API_URL/v1/keys -H "Content-Type: application/json" -d '{"name":"my app"}'
```

These keys last 30 days, have both scopes, and each address can create 5 per day. Whoever runs the server can turn this off with `SELF_SERVE_KEYS=false`, and can issue keys with other limits from the command line:

```bash
npm run keys -- create --name "my app"
npm run keys -- create --name "read only" --scopes reviews:read --expires-days 30
npm run keys -- list
npm run keys -- revoke 3f9a1c0b7d2e
```

Run these with the same `API_KEY_PEPPER` and database settings as the server (see `.env.example`).

The key is printed once. The server stores an HMAC-SHA256 of it, never the key.

## Format and environments

`ta_<environment>_<key id>_<secret>`. A local development server issues and accepts only `ta_test_` keys; a deployment with a shared database uses `ta_live_` (override with `TRUST_API_ENV`). Both use GenLayer Studio: the difference is which keys a server accepts.

## Scopes

| Scope | Allows |
|---|---|
| `reviews:read` | read records and your operations |
| `reviews:write` | prepare and submit transactions |

`GET /v1/usage` works with any valid key and shows its limits and last 30 days of usage.

## Keep it safe

- Use it from your server only, never from browser code or a mobile app.
- Keep it in a secret manager or environment variable.
- Revoke it if it may have leaked. Revocation is immediate.

An API key identifies your application to this API. It is **not** a blockchain signature: see [Signing transactions](/docs/signing).
