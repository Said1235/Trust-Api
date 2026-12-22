import type { Db } from "./db";
import { ApiError } from "./errors";

const WINDOW = 60;

/** Fixed one-minute window, counted atomically in the database (survives restarts). */
export async function consume(db: Db, subject: string, limit: number, nowMs = Date.now()): Promise<Record<string, string>> {
  const nowS = Math.floor(nowMs / 1000);
  const start = nowS - (nowS % WINDOW);
  const row = (await db.get(
    `INSERT INTO rate_windows (subject, window_start, count) VALUES (?, ?, 1)
     ON CONFLICT (subject, window_start) DO UPDATE SET count = count + 1 RETURNING count`,
    subject,
    start,
  ))!;
  const count = Number(row.count);
  if (count === 1) await db.run("DELETE FROM rate_windows WHERE window_start < ?", start - WINDOW);
  const reset = start + WINDOW - nowS;
  const headers = {
    "RateLimit-Limit": String(limit),
    "RateLimit-Remaining": String(Math.max(0, limit - count)),
    "RateLimit-Reset": String(reset),
  };
  if (count > limit) {
    throw new ApiError("rate_limit_exceeded", `Limit of ${limit} requests per minute reached. Retry in ${reset}s.`, {
      headers: { ...headers, "Retry-After": String(reset) },
    });
  }
  return headers;
}
