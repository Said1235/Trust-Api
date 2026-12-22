# Trust API

REST API over the **ReviewGuard** Intelligent Contract on GenLayer Studio: register a review, have validators evaluate it with AI, and read findings that quote the exact words. You sign writes with your own key; the server never sees it.

The contract is unchanged (`contracts/ReviewGuard.py`).

## Deploy on Vercel

1. **Import** the repository in Vercel. Framework: Next.js. Root Directory: the repository root (leave empty).
2. **Database:** in the project, add the [Turso integration](https://vercel.com/marketplace/tursocloud) and connect a database. It sets `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`.
3. **Secret:** add `API_KEY_PEPPER` under Settings → Environment Variables. Generate it with `openssl rand -hex 32` and keep a copy.
4. **Redeploy.** Tables are created on the first request. `/v1/health` should answer `"status":"ok"`.
5. **Create your API key** from your computer (Node 24):

   ```bash
   npm ci
   cp .env.example .env    # paste API_KEY_PEPPER, TURSO_DATABASE_URL and TURSO_AUTH_TOKEN
   npm run keys -- create --name "my app"
   ```

## Run locally

```bash
npm ci
cp .env.example .env    # only API_KEY_PEPPER is needed
npm run dev             # http://localhost:3000
```

| URL | |
|---|---|
| `/` | landing page |
| `/docs` | documentation |
| `/reference` | interactive API reference |
| `/v1` | API |

## Try the whole flow

With a throwaway Studio key that holds test GEN:

```bash
TRUST_API_URL=https://your-app.vercel.app TRUST_API_KEY=ta_live_... OWNER_PRIVATE_KEY=0x... node examples/quickstart.mjs
```

## Layout

```
app/          pages and /v1 routes
lib/          server, GenLayer adapter, contract parsing
content/docs/ documentation shown at /docs
openapi/      API definition
contracts/    the Intelligent Contract (unchanged)
examples/     JavaScript, TypeScript, Python, cURL
tests/        tests; tests/e2e runs against the glsim simulator
docs/         engineering notes
scripts/      API key CLI
```

`npm run check` runs lint, types, tests, OpenAPI lint and build.

## Status

Verified with the `glsim` simulator and a mocked model. **Not yet verified against hosted GenLayer Studio.** See [known limitations](docs/KNOWN_LIMITATIONS.md).
