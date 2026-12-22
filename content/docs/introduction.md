# Introduction

Trust API is a REST API over **ReviewGuard**, an Intelligent Contract on GenLayer Studio. You register a review, ask the contract to evaluate it with AI, and read back findings that quote the exact words involved.

## What it does

- Registers a review under its owner's address and a nonce.
- Runs the contract's model-based evaluation against a fixed, four-indicator policy.
- Returns findings, a classification and SHA-256 fingerprints, and re-checks their integrity.
- Tracks each transaction from preparation to finalization.

## Base URL and network

All endpoints live under `/v1` on the server you run, for example `http://localhost:3000/v1`.

| | |
|---|---|
| Network | GenLayer Studio (development) |
| Chain ID | 61999 |
| RPC | `https://studio.genlayer.com/api` |
| Contract | `0x4D0B31a274A3B2Aa24D6C9618372dE2d8Be84C09` (GenVM v0.4) |

`GET /v1` reports the values a given server is actually using.

## Read this before you integrate

> You sign every write with your own key. The API never receives it.

- Registered text is public and permanent on the network.
- A classification is a textual indicator, not proof that a review is fake or genuine.
- Studio is not production infrastructure.

Next: [Quickstart](/docs/quickstart).
