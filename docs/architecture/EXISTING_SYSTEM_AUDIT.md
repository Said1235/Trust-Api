# Existing system audit

Source: `github.com/Said1235/TrustGuard`, commit `15dd019`.

## What was there

| Part | Finding |
|---|---|
| `contracts/ReviewGuard.py` | GenVM v0.4 Intelligent Contract. SHA-256 `007862c043a24a018a064897dfa3f50c653fbdb14bdf8be5e2a04bbd0eecd59a` |
| `frontend/` | Next.js 16 app calling the contract from the browser with genlayer-js 2.0.0 and an EIP-1193 wallet |
| Backend, database, API keys | none |
| Deployment (from repository config) | GenLayer Studio, chain 61999, `0x4D0B31a274A3B2Aa24D6C9618372dE2d8Be84C09` (not re-verified on chain: the RPC was unreachable during this work) |

## Contract surface

| Method | Kind | Who | Model |
|---|---|---|---|
| `submit_review(subject, nonce, text)` | write | anyone; sender becomes owner | no |
| `evaluate_review(owner, nonce)` | write | owner only | yes |
| `get_review(owner, nonce)` | view | anyone | no |
| `get_policy()` | view | anyone | no |

There is no listing, no search, no delete and no fee logic in the contract.

## What it means for an API

1. Ownership is `sender_address`, so a server-held key would own every record. Writes must be signed by the developer.
2. Lookup is by `owner:nonce`; that pair is the public record id.
3. Writes return no value to the caller, so results are obtained by reading the record back.
4. Reading a stored record re-verifies it inside the contract.

## Reused and removed

Reused: the contract (byte for byte), response parsing, input validation, integrity checks and contract error codes. Removed from this project: the wallet frontend and its documents (they remain in the original repository).
