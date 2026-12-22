# Limitations

- GenLayer Studio only. It is a development network whose state can be reset.
- Not verified against hosted Studio; end-to-end runs used the `glsim` simulator with a mocked model.
- Signing needs a raw-transaction signer. Browser wallets such as MetaMask are not supported yet.
- No search or listing of records: the contract looks up by owner and nonce only.
- The network gives no record id from a transaction. The API correlates by the owner and nonce it prepared, and reads the record back.
- No webhooks, SDK packages, account dashboard or billing.
- Server state (keys, operations, limits) lives in one Turso database.
- Classifications are indicators under a fixed policy. No accuracy has been measured.
- Registered text is public and cannot be deleted from the network.
