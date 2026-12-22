import { createHash } from "node:crypto";
import { canonicalJson } from "../contract/evidence";
import { ApiError } from "./errors";
import type { Services } from "./services";

const KEY = /^[A-Za-z0-9._:-]{8,128}$/;
const ABANDONED_AFTER_MS = 2 * 60_000;

/**
 * Runs `create` once per (API key, Idempotency-Key). The reservation is written before any await,
 * so two concurrent requests cannot both create an operation.
 */
export async function idempotent<T extends { operationId: string; body: unknown }>(
  services: Services,
  apiKeyId: string,
  header: string | null,
  request: { route: string; body: unknown },
  create: () => Promise<T>,
  replay: (operationId: string) => Promise<unknown>,
): Promise<{ body: unknown; operationId: string; replayed: boolean }> {
  if (header === null) {
    const made = await create();
    return { body: made.body, operationId: made.operationId, replayed: false };
  }
  if (!KEY.test(header)) {
    throw new ApiError("invalid_request", "Idempotency-Key must be 8-128 characters of letters, digits and . _ : -");
  }
  const { db } = services;
  const now = services.now();
  const fingerprint = createHash("sha256")
    .update(`${request.route}\n${canonicalJson(request.body)}`)
    .digest("hex");

  await db.run(
    "DELETE FROM idempotency WHERE expires_at < ? OR (operation_id IS NULL AND created_at < ?)",
    now,
    now - ABANDONED_AFTER_MS,
  );
  const inserted = await db.run(
    `INSERT OR IGNORE INTO idempotency (api_key_id, idem_key, fingerprint, created_at, expires_at) VALUES (?, ?, ?, ?, ?)`,
    apiKeyId,
    header,
    fingerprint,
    now,
    now + services.env.idempotencyTtlSeconds * 1000,
  );

  if (inserted.changes === 0) {
    const row = await db.get("SELECT * FROM idempotency WHERE api_key_id = ? AND idem_key = ?", apiKeyId, header);
    if (row && row.fingerprint !== fingerprint) {
      throw new ApiError("idempotency_key_reused", "This Idempotency-Key was used with a different request.");
    }
    if (!row || row.operation_id === null) {
      throw new ApiError("request_in_progress", "The first request with this key is still running.", {
        headers: { "Retry-After": "5" },
      });
    }
    const operationId = String(row.operation_id);
    return { body: await replay(operationId), operationId, replayed: true };
  }

  try {
    const made = await create();
    await db.run(
      "UPDATE idempotency SET operation_id = ? WHERE api_key_id = ? AND idem_key = ?",
      made.operationId,
      apiKeyId,
      header,
    );
    return { body: made.body, operationId: made.operationId, replayed: false };
  } catch (error) {
    await db.run("DELETE FROM idempotency WHERE api_key_id = ? AND idem_key = ?", apiKeyId, header);
    throw error;
  }
}
