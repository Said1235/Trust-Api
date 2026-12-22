import { createHash, randomBytes } from "node:crypto";
import { getAddress, isAddress, keccak256, parseTransaction, recoverTransactionAddress, type TransactionSerialized } from "viem";
import { charCount, validateSubmission } from "../contract/validate";
import { sha256Hex } from "../contract/evidence";
import { RpcRejected, type FeePlan, type UnsignedTransaction, type WriteMethod } from "../genlayer/chain";
import { interpretTransaction, type OperationStatus } from "../genlayer/lifecycle";
import { ApiError } from "./errors";
import type { Row } from "./db";
import type { ApiKey } from "./keys";
import { log } from "./log";
import type { Services } from "./services";

const VALIDITY_SECONDS = 3600;
const REFRESH_INTERVAL_MS = 3000;
const IN_FLIGHT: OperationStatus[] = ["submitting", "submission_unknown", "submitted", "pending_decision", "accepted"];
const REVIEW_ID = /^(0x[0-9a-fA-F]{40}):([A-Za-z0-9_-]{1,64})$/;

const dataHash = (data: string) => createHash("sha256").update(data.toLowerCase()).digest("hex");

/** bigint-safe JSON for the fee object, which is handed back to the SDK unchanged on an idempotent replay. */
const encodeFees = (fees: FeePlan["fees"]) =>
  JSON.stringify(fees, (_k, v) => (typeof v === "bigint" ? { $bigint: v.toString() } : v));
const decodeFees = (json: string): FeePlan["fees"] =>
  JSON.parse(json, (_k, v) => (v && typeof v === "object" && typeof v.$bigint === "string" ? BigInt(v.$bigint) : v));

export function parseReviewId(reviewId: string): { owner: `0x${string}`; nonce: string; id: string } {
  const match = REVIEW_ID.exec(reviewId);
  if (!match || !isAddress(match[1], { strict: false })) {
    throw new ApiError("validation_failed", "A review id has the form <owner address>:<nonce>.", {
      errors: [{ field: "review_id", message: "Expected <0x address>:<nonce of 1-64 letters, digits, _ or ->." }],
    });
  }
  const owner = getAddress(match[1]);
  return { owner, nonce: match[2], id: `${owner}:${match[2]}` };
}

export function present(services: Services, row: Row, extra: { stale?: boolean } = {}) {
  const { env } = services;
  const status = String(row.status) as OperationStatus;
  const tx = row.transaction_id === null ? null : String(row.transaction_id);
  return {
    id: String(row.id),
    type: String(row.type),
    review_id: `${row.review_owner}:${row.review_nonce}`,
    status,
    final: Number(row.final) === 1,
    result_available: Number(row.result_available) === 1,
    transaction_id: tx,
    consensus_status: row.consensus_status === null ? null : String(row.consensus_status),
    execution_result: row.execution_result === null ? null : String(row.execution_result),
    error: row.error_code === null ? null : { code: String(row.error_code), message: String(row.error_message) },
    created_at: String(row.created_at),
    submitted_at: row.submitted_at === null ? null : String(row.submitted_at),
    updated_at: String(row.updated_at),
    expires_at: status === "awaiting_signature" ? new Date(Number(row.valid_until) * 1000).toISOString() : null,
    status_url: `${env.publicBaseUrl}/v1/operations/${row.id}`,
    explorer_url: tx ? `${env.explorerUrl}/tx/${tx}` : null,
    ...(extra.stale ? { stale: true } : {}),
  };
}

async function getRow(services: Services, id: string): Promise<Row> {
  return (await services.db.get("SELECT * FROM operations WHERE id = ?", id))!;
}

/** Object-level authorization: another key's operation is indistinguishable from a missing one. */
async function ownRow(services: Services, key: ApiKey, id: string): Promise<Row> {
  const row = await services.db.get("SELECT * FROM operations WHERE id = ? AND api_key_id = ?", id, key.id);
  if (!row) throw new ApiError("operation_not_found", "No operation with that id belongs to this API key.");
  return row;
}

/** onlyIfStatus: skip the write if a concurrent request already moved the operation on. */
async function update(
  services: Services,
  id: string,
  fields: Record<string, string | number | null>,
  onlyIfStatus?: OperationStatus,
): Promise<Row> {
  const all: Record<string, string | number | null> = { ...fields, updated_at: new Date(services.now()).toISOString() };
  const names = Object.keys(all); // column names come from this module only, never from a request
  await services.db.run(
    `UPDATE operations SET ${names.map((n) => `${n} = ?`).join(", ")} WHERE id = ?${onlyIfStatus ? " AND status = ?" : ""}`,
    ...names.map((n) => all[n]),
    id,
    ...(onlyIfStatus ? [onlyIfStatus] : []),
  );
  return getRow(services, id);
}

/** Re-reads the chain for one operation. The chain is the source of truth; nothing is inferred from time. */
export async function refresh(services: Services, row: Row): Promise<{ row: Row; stale: boolean }> {
  const status = String(row.status) as OperationStatus;
  const id = String(row.id);
  const now = services.now();

  if (status === "awaiting_signature") {
    if (Math.floor(now / 1000) > Number(row.valid_until)) {
      return { row: await update(services, id, { status: "expired" }, status), stale: false };
    }
    return { row, stale: false };
  }
  const settled =
    status === "expired" ||
    status === "canceled" ||
    (Number(row.final) === 1 && (status !== "finalized" || Number(row.result_available) === 1));
  if (settled || row.transaction_id === null || now - Number(row.checked_at) < REFRESH_INTERVAL_MS) return { row, stale: false };

  try {
    const tx = await services.chain.getTransaction(String(row.transaction_id));
    if (!tx) {
      // Not (yet) known to the network. A "submitting" row this old lost its request: report it as unknown.
      const lost = status === "submitting" && now - Date.parse(String(row.submitted_at)) > 60_000;
      const patch = { checked_at: now, ...(lost ? { status: "submission_unknown" } : {}) };
      return { row: await update(services, id, patch, status), stale: false };
    }
    const life = interpretTransaction(tx);
    let available = Number(row.result_available) === 1;
    let error = life.error;
    if (!available && (life.status === "accepted" || life.status === "finalized")) {
      const review = await services.chain.getReview(
        String(row.review_owner) as `0x${string}`,
        String(row.review_nonce),
        life.final ? "final" : "latest",
      );
      available =
        review.found &&
        (row.type === "register_review" ? sha256Hex(review.text) === row.text_sha256 : review.state === "EVALUATED");
      if (!available && life.final) {
        error = { code: "RESULT_NOT_VISIBLE", message: "Finalized, but the expected record is not readable yet." };
      }
    }
    const next = await update(services, id, {
      status: life.status,
      final: life.final ? 1 : 0,
      consensus_status: life.consensusStatus,
      execution_result: life.executionResult,
      result_available: available ? 1 : 0,
      error_code: error?.code ?? null,
      error_message: error?.message ?? null,
      checked_at: now,
    });
    if (next.status !== status) {
      log(services.env, "info", "operation.status", { operation_id: id, transaction_id: row.transaction_id, status: next.status });
    }
    return { row: next, stale: false };
  } catch (error) {
    log(services.env, "error", "operation.refresh_failed", { operation_id: id, error: (error as Error).message.slice(0, 200) });
    return { row, stale: true };
  }
}

const inFlightError = (key: ApiKey, row?: Row) =>
  new ApiError(
    "operation_in_progress",
    "A transaction of this kind for this review is still being processed. Track it instead of sending another.",
    row && row.api_key_id === key.id ? { operationId: String(row.id) } : {},
  );

async function assertNothingInFlight(
  services: Services,
  key: ApiKey,
  type: string,
  owner: string,
  nonce: string,
  exceptId = "",
) {
  const rows = await services.db.all(
    `SELECT * FROM operations WHERE review_owner = ? AND review_nonce = ? AND type = ? AND id <> ?
     AND status IN (${IN_FLIGHT.map(() => "?").join(",")}) AND final = 0`,
    owner,
    nonce,
    type,
    exceptId,
    ...IN_FLIGHT,
  );
  for (const candidate of rows) {
    const { row } = await refresh(services, candidate);
    if (IN_FLIGHT.includes(String(row.status) as OperationStatus) && Number(row.final) === 0) {
      throw inFlightError(key, row);
    }
  }
}

function presentTransaction(tx: UnsignedTransaction) {
  return {
    type: "legacy" as const,
    chain_id: tx.chainId,
    to: tx.to,
    data: tx.data,
    value: tx.value.toString(),
    nonce: tx.nonce,
    gas: tx.gas.toString(),
    gas_price: tx.gasPrice.toString(),
  };
}

function prepared(services: Services, row: Row, tx: UnsignedTransaction | null) {
  const fees = decodeFees(String(row.fees_json));
  return {
    operation: present(services, row),
    ...(row.text_sha256 ? { source_sha256: String(row.text_sha256) } : {}),
    unsigned_transaction: tx ? presentTransaction(tx) : null,
    fee: { deposit_wei: fees.feeValue.toString(), estimate_method: String(row.fee_method) },
    next_step: tx
      ? `Sign unsigned_transaction with the owner's key on your side, then POST it to ${services.env.publicBaseUrl}/v1/operations/${row.id}/submit.`
      : `This operation was already submitted or expired. Check ${services.env.publicBaseUrl}/v1/operations/${row.id}.`,
  };
}

async function prepare(
  services: Services,
  key: ApiKey,
  input: { type: "register_review" | "evaluate_review"; method: WriteMethod; args: string[]; owner: `0x${string}`; nonce: string; textSha: string | null },
) {
  const plan = await services.chain.estimateFees(input.method, input.args, input.owner);
  const validUntil = Math.floor(services.now() / 1000) + VALIDITY_SECONDS;
  const tx = await services.chain.buildTransaction(input.method, input.args, input.owner, plan.fees, BigInt(validUntil));
  const id = `op_${randomBytes(12).toString("hex")}`;
  const now = new Date(services.now()).toISOString();
  await services.db.run(
    `INSERT INTO operations (id, api_key_id, type, review_owner, review_nonce, status, data_hash, tx_value, tx_nonce,
       gas, gas_price, valid_until, fees_json, fee_method, text_sha256, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'awaiting_signature', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, key.id, input.type, input.owner, input.nonce, dataHash(tx.data), tx.value.toString(), tx.nonce,
    tx.gas.toString(), tx.gasPrice.toString(), validUntil, encodeFees(plan.fees), plan.method, input.textSha, now, now,
  );
  log(services.env, "info", "operation.prepared", { operation_id: id, type: input.type, key_id: key.id });
  return { operationId: id, body: prepared(services, await getRow(services, id), tx) };
}

export interface RegisterInput {
  owner: string;
  subject: string;
  text: string;
  nonce?: string;
}

export function checkRegisterInput(body: Record<string, unknown>): RegisterInput {
  const errors: { field: string; message: string }[] = [];
  for (const field of Object.keys(body)) {
    if (!["owner", "subject", "text", "nonce"].includes(field)) errors.push({ field, message: "Unknown field." });
  }
  for (const field of ["owner", "subject", "text"]) {
    if (typeof body[field] !== "string") errors.push({ field, message: "Required, as a string." });
  }
  if (body.nonce !== undefined && typeof body.nonce !== "string") errors.push({ field: "nonce", message: "Must be a string." });
  if (!errors.length) {
    const input = body as unknown as RegisterInput;
    if (!isAddress(input.owner, { strict: false })) errors.push({ field: "owner", message: "Not a valid address." });
    // Same rules and limits as the contract's _validate_submission; the contract remains the authority.
    const found = validateSubmission({ subject: input.subject, text: input.text, nonce: input.nonce ?? "auto" });
    for (const [field, message] of Object.entries(found)) errors.push({ field, message });
  }
  if (errors.length) throw new ApiError("validation_failed", "The request body is not valid.", { errors });
  return body as unknown as RegisterInput;
}

export async function prepareRegistration(services: Services, key: ApiKey, input: RegisterInput) {
  const owner = getAddress(input.owner);
  const nonce = input.nonce ?? `ta-${services.now().toString(36)}-${randomBytes(4).toString("hex")}`;
  if (charCount(nonce) > 64) throw new ApiError("internal_error", "Could not generate a nonce.");
  await assertNothingInFlight(services, key, "register_review", owner, nonce);
  const existing = await services.chain.getReview(owner, nonce, "latest");
  if (existing.found) throw new ApiError("nonce_already_used", "A record already exists for this owner and nonce.");
  return prepare(services, key, {
    type: "register_review",
    method: "submit_review",
    args: [input.subject, nonce, input.text],
    owner,
    nonce,
    textSha: sha256Hex(input.text),
  });
}

export async function prepareEvaluation(services: Services, key: ApiKey, reviewId: string) {
  const { owner, nonce } = parseReviewId(reviewId);
  await assertNothingInFlight(services, key, "evaluate_review", owner, nonce);
  const review = await services.chain.getReview(owner, nonce, "latest");
  if (!review.found) throw new ApiError("review_not_found", "No record exists for that owner and nonce. Register it first.");
  if (review.state === "EVALUATED") throw new ApiError("already_evaluated", "An evaluated record is immutable.");
  return prepare(services, key, {
    type: "evaluate_review",
    method: "evaluate_review",
    args: [owner, nonce],
    owner,
    nonce,
    textSha: null,
  });
}

/** Idempotent replay: rebuilds the same bytes from the same request, so review text is never stored. */
export async function replayPrepared(services: Services, key: ApiKey, operationId: string, method: WriteMethod, input?: RegisterInput) {
  const { row } = await refresh(services, await ownRow(services, key, operationId));
  if (row.status !== "awaiting_signature") return prepared(services, row, null);
  const owner = String(row.review_owner) as `0x${string}`;
  const nonce = String(row.review_nonce);
  const args = method === "submit_review" ? [input!.subject, nonce, input!.text] : [owner, nonce];
  const rebuilt = await services.chain.buildTransaction(
    method, args, owner, decodeFees(String(row.fees_json)), BigInt(Number(row.valid_until)),
  );
  if (dataHash(rebuilt.data) !== row.data_hash) {
    throw new ApiError("operation_not_submittable", "The prepared transaction can no longer be rebuilt. Use a new Idempotency-Key.");
  }
  return prepared(services, row, {
    ...rebuilt,
    value: BigInt(String(row.tx_value)),
    nonce: Number(row.tx_nonce),
    gas: BigInt(String(row.gas)),
    gasPrice: BigInt(String(row.gas_price)),
  });
}

/** Accepts only a signature over exactly the call this server prepared, by the record owner. */
async function verifySigned(services: Services, row: Row, signed: `0x${string}`) {
  const mismatch = (message: string) => new ApiError("signature_mismatch", message);
  let tx: ReturnType<typeof parseTransaction>;
  let signer: string;
  try {
    tx = parseTransaction(signed);
    signer = await recoverTransactionAddress({ serializedTransaction: signed as TransactionSerialized });
  } catch {
    throw mismatch("signed_transaction is not a signed EVM transaction.");
  }
  if (signer.toLowerCase() !== String(row.review_owner).toLowerCase()) throw mismatch("It must be signed by the review owner.");
  if (tx.chainId !== services.chain.chainId) throw mismatch(`chain_id must be ${services.chain.chainId}.`);
  if (tx.to?.toLowerCase() !== services.chain.consensusAddress.toLowerCase()) throw mismatch("The 'to' address was changed.");
  if ((tx.value ?? 0n) !== BigInt(String(row.tx_value))) throw mismatch("The value was changed.");
  if (!tx.data || dataHash(tx.data) !== row.data_hash) throw mismatch("The data field was changed.");
}

export async function submit(services: Services, key: ApiKey, operationId: string, signed: string) {
  if (!/^0x[0-9a-fA-F]{2,}$/.test(signed) || signed.length % 2 !== 0) {
    throw new ApiError("validation_failed", "signed_transaction must be 0x-prefixed hex.", {
      errors: [{ field: "signed_transaction", message: "Expected hex bytes." }],
    });
  }
  let { row } = await refresh(services, await ownRow(services, key, operationId));
  const hex = signed as `0x${string}`;
  // On GenLayer Studio the transaction id IS keccak256 of the signed bytes, so it is known before sending.
  const hash = keccak256(hex);

  const sameTx = row.transaction_id === hash;
  if (row.status === "expired") throw new ApiError("operation_expired", "Prepare the operation again.");
  if (sameTx && row.status !== "submission_unknown") return present(services, row);
  if (row.status !== "awaiting_signature" && !(sameTx && row.status === "submission_unknown")) {
    throw new ApiError("operation_not_submittable", "This operation already has a different transaction.");
  }
  await verifySigned(services, row, hex);
  const record = [String(row.review_owner), String(row.review_nonce), String(row.type)] as const;
  await assertNothingInFlight(services, key, record[2], record[0], record[1], operationId);

  // Claim the operation and persist the id BEFORE sending: concurrent calls and restarts cannot send it twice.
  const nowIso = new Date(services.now()).toISOString();
  const claim = await services.db.run(
    `UPDATE operations SET status = 'submitting', transaction_id = ?, submitted_at = ?, updated_at = ?
     WHERE id = ? AND status = ? AND NOT EXISTS (SELECT 1 FROM operations WHERE transaction_id = ? AND id <> ?)
     AND NOT EXISTS (SELECT 1 FROM operations WHERE review_owner = ? AND review_nonce = ? AND type = ? AND id <> ?
                     AND final = 0 AND status IN (${IN_FLIGHT.map(() => "?").join(",")}))`,
    hash, nowIso, nowIso, operationId, String(row.status), hash, operationId, ...record, operationId, ...IN_FLIGHT,
  );
  if (claim.changes !== 1) {
    const current = await getRow(services, operationId);
    if (current.status === "awaiting_signature") throw inFlightError(key);
    return present(services, current);
  }

  const context = { operation_id: operationId, transaction_id: hash, key_id: key.id };
  try {
    await services.chain.broadcast(hex);
    row = await update(services, operationId, { status: "submitted", error_code: null, error_message: null });
    log(services.env, "info", "operation.submitted", context);
  } catch (error) {
    let known = false;
    try {
      known = (await services.chain.getTransaction(hash)) !== null;
    } catch {
      /* unknown outcome, handled below */
    }
    if (known) {
      row = await update(services, operationId, { status: "submitted" });
    } else if (error instanceof RpcRejected) {
      await update(services, operationId, { status: "awaiting_signature", transaction_id: null, submitted_at: null });
      log(services.env, "error", "operation.rejected", { ...context, rpc_code: error.code ?? null });
      if (error.code === -32005 || error.code === -32006) {
        throw new ApiError("upstream_unavailable", "GenLayer is rate limiting submissions. Retry the same request later.", {
          headers: { "Retry-After": "60" },
        });
      }
      const reason = /nonce/i.test(error.message)
        ? "The account nonce is wrong. Fetch the current nonce, sign again and resubmit."
        : /fee/i.test(error.message)
          ? "The fee deposit was not accepted. Prepare a new operation."
          : "Prepare a new operation and try again.";
      throw new ApiError("transaction_rejected", reason);
    } else {
      row = await update(services, operationId, {
        status: "submission_unknown",
        error_code: "SUBMISSION_UNKNOWN",
        error_message: "The network did not confirm receipt. Poll this operation; resubmitting the same signed bytes is safe.",
      });
      log(services.env, "error", "operation.submission_unknown", context);
    }
  }
  return present(services, row);
}

export async function getOperation(services: Services, key: ApiKey, operationId: string) {
  const { row, stale } = await refresh(services, await ownRow(services, key, operationId));
  return present(services, row, { stale });
}

export async function listOperations(services: Services, key: ApiKey, limit: number, cursor: string | null) {
  let after: [string, string] | null = null;
  if (cursor) {
    const [at, id] = Buffer.from(cursor, "base64url").toString("utf8").split("|");
    if (!at || !id) throw new ApiError("invalid_request", "The cursor is not valid.");
    after = [at, id];
  }
  const rows = await services.db.all(
    `SELECT * FROM operations WHERE api_key_id = ? ${after ? "AND (created_at, id) < (?, ?)" : ""}
     ORDER BY created_at DESC, id DESC LIMIT ?`,
    key.id,
    ...(after ?? []),
    limit + 1,
  );
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    data: page.map((r) => present(services, r)),
    next_cursor: rows.length > limit && last ? Buffer.from(`${last.created_at}|${last.id}`).toString("base64url") : null,
  };
}
