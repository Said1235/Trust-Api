import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Db } from "./db";
import { ApiError } from "./errors";

export const SCOPES = ["reviews:read", "reviews:write"] as const;
export type Scope = (typeof SCOPES)[number];

export interface ApiKey {
  id: string;
  name: string;
  environment: "test" | "live";
  scopes: Scope[];
  rateRead: number | null;
  rateWrite: number | null;
  createdAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  lastUsedAt: string | null;
}

/** ta_<test|live>_<12 hex id>_<43 base64url secret> */
const KEY_PATTERN = /^ta_(test|live)_([0-9a-f]{12})_[A-Za-z0-9_-]{43}$/;

const digest = (pepper: string, raw: string) => createHmac("sha256", pepper).update(raw).digest();

function toKey(r: Record<string, unknown>): ApiKey {
  return {
    id: String(r.id),
    name: String(r.name),
    environment: r.environment as "test" | "live",
    scopes: JSON.parse(String(r.scopes)) as Scope[],
    rateRead: r.rate_read === null ? null : Number(r.rate_read),
    rateWrite: r.rate_write === null ? null : Number(r.rate_write),
    createdAt: String(r.created_at),
    expiresAt: r.expires_at === null ? null : String(r.expires_at),
    revokedAt: r.revoked_at === null ? null : String(r.revoked_at),
    lastUsedAt: r.last_used_at === null ? null : String(r.last_used_at),
  };
}

/** Returns the raw key exactly once; only its HMAC is stored. */
export async function createKey(
  db: Db,
  pepper: string,
  input: { name: string; environment: "test" | "live"; scopes?: Scope[]; expiresAt?: Date; rateRead?: number; rateWrite?: number },
): Promise<{ raw: string; key: ApiKey }> {
  const id = randomBytes(6).toString("hex");
  const raw = `ta_${input.environment}_${id}_${randomBytes(32).toString("base64url")}`;
  await db.run(
    `INSERT INTO api_keys (id, name, environment, secret_hash, scopes, rate_read, rate_write, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    input.name,
    input.environment,
    digest(pepper, raw).toString("hex"),
    JSON.stringify(input.scopes ?? SCOPES),
    input.rateRead ?? null,
    input.rateWrite ?? null,
    new Date().toISOString(),
    input.expiresAt?.toISOString() ?? null,
  );
  return { raw, key: toKey((await db.get("SELECT * FROM api_keys WHERE id = ?", id))!) };
}

export async function listKeys(db: Db): Promise<ApiKey[]> {
  return (await db.all("SELECT * FROM api_keys ORDER BY created_at")).map(toKey);
}

export async function revokeKey(db: Db, id: string): Promise<boolean> {
  const res = await db.run("UPDATE api_keys SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL", new Date().toISOString(), id);
  return res.changes === 1;
}

export async function authenticate(
  db: Db,
  pepper: string,
  environment: "test" | "live",
  authorization: string | null,
  now = new Date(),
): Promise<ApiKey> {
  if (!authorization) throw new ApiError("missing_api_key", "Send your key as 'Authorization: Bearer <key>'.");
  const invalid = () => new ApiError("invalid_api_key", "The API key is not valid for this server.");
  const raw = /^Bearer ([^\s]+)$/.exec(authorization)?.[1];
  const match = raw ? KEY_PATTERN.exec(raw) : null;
  if (!raw || !match || match[1] !== environment) throw invalid();

  const row = await db.get("SELECT * FROM api_keys WHERE id = ?", match[2]);
  // Compare against a dummy digest when the id is unknown so both paths do the same work.
  const stored = row ? Buffer.from(String(row.secret_hash), "hex") : Buffer.alloc(32);
  const equal = timingSafeEqual(stored, digest(pepper, raw));
  if (!row || !equal) throw invalid();

  const key = toKey(row);
  if (key.revokedAt) throw new ApiError("revoked_api_key", "This API key has been revoked.");
  if (key.expiresAt && new Date(key.expiresAt) <= now) throw new ApiError("expired_api_key", "This API key has expired.");
  await db.run("UPDATE api_keys SET last_used_at = ? WHERE id = ?", now.toISOString(), key.id);
  return key;
}
