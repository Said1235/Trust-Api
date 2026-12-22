/** Reads a Trust API "prepared" response on stdin, prints the signed transaction. Used by quickstart.sh. */
import { privateKeyToAccount } from "viem/accounts";

let input = "";
for await (const chunk of process.stdin) input += chunk;
const tx = JSON.parse(input).unsigned_transaction;
const account = privateKeyToAccount(process.env.OWNER_PRIVATE_KEY);
console.log(
  await account.signTransaction({
    type: "legacy", chainId: tx.chain_id, to: tx.to, data: tx.data,
    value: BigInt(tx.value), nonce: tx.nonce, gas: BigInt(tx.gas), gasPrice: BigInt(tx.gas_price),
  }),
);
