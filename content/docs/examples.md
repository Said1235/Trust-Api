# SDKs and examples

There is no official SDK package. Direct HTTP is the supported integration.

The repository's `examples/` folder holds programs that run the whole flow (register, evaluate, read):

| File | Needs |
|---|---|
| `quickstart.mjs` (JavaScript) | Node 22, `viem` |
| `quickstart.ts` (TypeScript) | Node 22, `viem`, `tsx` |
| `quickstart.py` (Python) | `requests`, `eth-account` |
| `quickstart.sh` (cURL) | `curl`, `jq`, `node`, `viem` |

```bash
TRUST_API_KEY=ta_test_... OWNER_PRIVATE_KEY=0x... node examples/quickstart.mjs
```

They were run against `glsim`, GenLayer's local simulator, with a mocked model. They have not been run against hosted Studio.
