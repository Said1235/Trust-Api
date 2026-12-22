/**
 * Typed client for the same flow as quickstart.mjs.
 *   npm install viem tsx
 *   TRUST_API_KEY=ta_test_... OWNER_PRIVATE_KEY=0x... npx tsx quickstart.ts
 */
import { randomUUID } from "node:crypto";
import { privateKeyToAccount } from "viem/accounts";

interface Operation {
  id: string;
  review_id: string;
  status:
    | "awaiting_signature" | "submitting" | "submission_unknown" | "submitted" | "pending_decision"
    | "accepted" | "finalized" | "execution_failed" | "undetermined" | "canceled" | "expired";
  result_available: boolean;
  transaction_id: string | null;
  error: { code: string; message: string } | null;
}
interface Prepared {
  operation: Operation;
  unsigned_transaction: {
    chain_id: number; to: `0x${string}`; data: `0x${string}`; value: string;
    nonce: number; gas: string; gas_price: string;
  } | null;
}
interface Review {
  classification: "NO_CLEAR_SIGNAL" | "SUSPICIOUS_INDICATORS" | "INSUFFICIENT_CONTEXT" | null;
  findings: { reason_code: string; start_offset: number; end_offset: number; quote: string }[];
}

const API = process.env.TRUST_API_URL ?? "http://localhost:3000";
const account = privateKeyToAccount(process.env.OWNER_PRIVATE_KEY as `0x${string}`);

async function api<T>(path: string, init: { method?: "POST"; body?: unknown; headers?: Record<string, string> } = {}): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${API}${path}`, {
      method: init.method ?? "GET",
      headers: {
        authorization: `Bearer ${process.env.TRUST_API_KEY}`,
        ...(init.body ? { "content-type": "application/json" } : {}),
        ...init.headers,
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
    const data = await res.json();
    if (res.ok) return data as T;
    if ((res.status === 429 || res.status === 503) && attempt < 5) {
      await new Promise((r) => setTimeout(r, Number(res.headers.get("retry-after") ?? 5) * 1000));
      continue;
    }
    throw new Error(`${res.status} ${data.code}: ${data.detail}`);
  }
}

async function complete(prepared: Prepared): Promise<void> {
  const tx = prepared.unsigned_transaction;
  if (!tx) throw new Error("Already submitted.");
  const signed = await account.signTransaction({
    type: "legacy", chainId: tx.chain_id, to: tx.to, data: tx.data,
    value: BigInt(tx.value), nonce: tx.nonce, gas: BigInt(tx.gas), gasPrice: BigInt(tx.gas_price),
  });
  let op = await api<Operation>(`/v1/operations/${prepared.operation.id}/submit`, {
    method: "POST",
    body: { signed_transaction: signed },
  });
  while (!(op.status === "finalized" && op.result_available)) {
    if (["execution_failed", "undetermined", "canceled", "expired"].includes(op.status)) {
      throw new Error(`${op.status}: ${op.error?.message ?? ""}`);
    }
    await new Promise((r) => setTimeout(r, 5000));
    op = await api<Operation>(`/v1/operations/${op.id}`);
    console.log(op.status);
  }
}

const registration = await api<Prepared>("/v1/reviews", {
  method: "POST",
  headers: { "idempotency-key": randomUUID() },
  body: { owner: account.address, subject: "Acme blender", text: "Blends well. Use code SAVE20 at www.example.com before Friday!" },
});
await complete(registration);
const id = registration.operation.review_id;
await complete(await api<Prepared>(`/v1/reviews/${id}/evaluations`, { method: "POST", headers: { "idempotency-key": randomUUID() } }));
const review = await api<Review>(`/v1/reviews/${id}`);
console.log(review.classification, review.findings);
