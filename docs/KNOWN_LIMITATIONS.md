# Known limitations

The developer-facing list is [content/docs/limitations.md](../content/docs/limitations.md). Operator-facing additions:

- **Not verified against hosted Studio.** Fee estimation, fee deposits, gas price, finalization timing and real validator consensus are untested there. `glsim` charges no gas.
- `glsim` 0.30.0 reads the v0.3 calldata key; `tests/e2e/glsim-v04.py` adapts it for tests only.
- Not deployed to Vercel or tested against hosted Turso yet; a local libSQL server and a simulated Vercel build were used.
- Each API request makes several database round trips: put the Turso database in the same region as the functions.
- Operations are refreshed on read; an unread operation keeps its last state.
- Dependency licences and the project licence have not been decided.
