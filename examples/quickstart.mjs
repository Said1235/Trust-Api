/**
 * Trust API quickstart: register a review, evaluate it, read the findings.
 *
 *   npm install viem
 *   TRUST_API_KEY=ta_test_... OWNER_PRIVATE_KEY=0x... node quickstart.mjs
 *
 * OWNER_PRIVATE_KEY stays on your machine: it signs locally and is never sent anywhere.
 * Use a throwaway key funded with Studio test GEN. The review text becomes public and permanent.
 */
import { randomUUID } from "node:crypto";
import { privateKeyToAccount } from "viem/accounts";

const API = process.env.TRUST_API_URL ?? "http://localhost:3000";
const account = privateKeyToAccount(process.env.OWNER_PRIVATE_KEY);

async function api(path, { method = "GET", body, headers = {} } = {}) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${API}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${process.env.TRUST_API_KEY}`,
        ...(body ? { "content-type": "application/json" } : {}),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json();
    if (res.ok) return data;
    // 429 and 503 are temporary. Retrying with the same Idempotency-Key is safe.
    if ((res.status === 429 || res.status === 503) && attempt < 5) {
      await new Promise((r) => setTimeout(r, Number(res.headers.get("retry-after") ?? 5) * 1000));
      continue;
    }
    throw new Error(`${res.status} ${data.code}: ${data.detail} (request ${data.request_id})`);
  }
}

async function signSubmitAndWait(prepared) {
  const tx = prepared.unsigned_transaction;
  const signed = await account.signTransaction({
    type: "legacy",
    chainId: tx.chain_id,
    to: tx.to,
    data: tx.data,
    value: BigInt(tx.value),
    nonce: tx.nonce,
    gas: BigInt(tx.gas),
    gasPrice: BigInt(tx.gas_price),
  });
  let op = await api(`/v1/operations/${prepared.operation.id}/submit`, {
    method: "POST",
    body: { signed_transaction: signed },
  });
  console.log(`  submitted: ${op.transaction_id}`);

  const failed = ["execution_failed", "undetermined", "canceled", "expired"];
  while (!(op.status === "finalized" && op.result_available)) {
    if (failed.includes(op.status)) throw new Error(`${op.status}: ${op.error?.message ?? ""}`);
    await new Promise((r) => setTimeout(r, 5000));
    op = await api(`/v1/operations/${op.id}`);
    console.log(`  ${op.status}`);
  }
}

console.log("1. Register");
const registration = await api("/v1/reviews", {
  method: "POST",
  headers: { "idempotency-key": randomUUID() },
  body: {
    owner: account.address,
    subject: "Acme blender",
    text: "Blends well. Use code SAVE20 at www.example.com before Friday!",
  },
});
const reviewId = registration.operation.review_id;
await signSubmitAndWait(registration);

console.log("2. Evaluate (AI evaluation on GenLayer)");
const evaluation = await api(`/v1/reviews/${reviewId}/evaluations`, {
  method: "POST",
  headers: { "idempotency-key": randomUUID() },
});
await signSubmitAndWait(evaluation);

console.log("3. Result");
const review = await api(`/v1/reviews/${reviewId}`);
console.log(JSON.stringify(review, null, 2));
