# Authentication and signing

Two independent things.

| | API key | Signature |
|---|---|---|
| Identifies | your application | the record owner |
| Held by | you; server keeps an HMAC | you only |
| Grants | access to this API | on-chain ownership |

## Signing model: client-signed relay

1. `POST` prepares an unsigned legacy transaction and stores the SHA-256 of its `data`, its `value` and a one-hour validity.
2. The developer signs locally.
3. `submit` recovers the signer and checks: signer is the owner, chain id, `to`, `value`, `data`. `nonce`, `gas` and `gasPrice` may change.
4. The operation is claimed atomically with the transaction id, then broadcast.

The API has no private key, accepts none, and pays no fees.

Rejected alternative: a server signer. It would make the server the owner of every record and require key custody.

**Limit:** needs a raw-transaction signer. Wallets that only expose `eth_sendTransaction` (MetaMask) do not work with this flow. Supporting them means letting the browser send and then registering the hash; that is not built.

Key management: see [authentication](../../content/docs/authentication.md).
