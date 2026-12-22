# Signing transactions

The contract makes the transaction sender the owner of a record, and only the owner can evaluate it. So the API does not sign for you.

1. A `POST` returns `unsigned_transaction` (a legacy EVM transaction).
2. You sign it with the owner's key, on your side.
3. `POST /v1/operations/{operationId}/submit` with `{"signed_transaction": "0x..."}`.

```js
const signed = await account.signTransaction({
  type: "legacy", chainId: tx.chain_id, to: tx.to, data: tx.data,
  value: BigInt(tx.value), nonce: tx.nonce, gas: BigInt(tx.gas), gasPrice: BigInt(tx.gas_price),
});
```

## What the server verifies

The signer must be the record owner, and `to`, `data`, `value` and `chain_id` must be exactly what was prepared. You may change `nonce`, `gas` and `gas_price`.

## Fees

`value` is a fee deposit in Studio test GEN, estimated when the operation is prepared. The account needs that balance.

## Nonces

If you send several transactions from one account, wait for each submission to return before signing the next, and update `nonce`.

## Which signers work

You need a signer that can produce a **raw signed transaction**: a local key, a KMS or HSM. Browser wallets that only offer `eth_sendTransaction`, such as MetaMask, are not supported yet.

The prepared transaction expires after one hour.
