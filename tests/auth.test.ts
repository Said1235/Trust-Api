import { beforeEach, describe, expect, it } from "vitest";
import { listKeys, revokeKey } from "../lib/server/keys";
import { call, setup } from "./harness";

let t: ReturnType<typeof setup>;
beforeEach(async () => {
  t = setup();
});

describe("authentication", () => {
  it("rejects a missing, malformed or unknown key with the same shape", async () => {
    const missing = await call("readUsage");
    expect([missing.status, missing.body.code]).toEqual([401, "missing_api_key"]);
    const { raw } = await t.key();
    for (const key of ["nonsense", `${raw.slice(0, -1)}${raw.endsWith("A") ? "B" : "A"}`, raw.replace("ta_test", "ta_live")]) {
      const res = await call("readUsage", { key });
      expect([res.status, res.body.code]).toEqual([401, "invalid_api_key"]);
    }
  });

  it("accepts a valid key and records last use", async () => {
    const { raw, key } = await t.key();
    const res = await call("readUsage", { key: raw });
    expect(res.status).toBe(200);
    expect(res.body.key.id).toBe(key.id);
    expect((await listKeys(t.db))[0].lastUsedAt).not.toBeNull();
  });

  it("rejects revoked and expired keys", async () => {
    const revoked = await t.key();
    await revokeKey(t.db, revoked.key.id);
    expect((await call("readUsage", { key: revoked.raw })).body.code).toBe("revoked_api_key");
    const expired = await t.key(undefined, { expiresAt: new Date(t.clock.now - 1) });
    expect((await call("readUsage", { key: expired.raw })).body.code).toBe("expired_api_key");
  });

  it("enforces scopes", async () => {
    const { raw } = await t.key(["reviews:read"]);
    const res = await call("createReview", { key: raw, body: {} });
    expect([res.status, res.body.code]).toEqual([403, "insufficient_scope"]);
  });

  it("never stores the raw key or its secret part", async () => {
    const { raw } = await t.key();
    const stored = JSON.stringify(await t.db.all("SELECT * FROM api_keys"));
    expect(stored).not.toContain(raw.split("_").slice(3).join("_"));
  });
});

describe("rate limiting", () => {
  it("returns 429 with retry guidance per key and bucket, then recovers", async () => {
    const { raw } = await t.key(undefined, { rateRead: 2 });
    expect((await call("readUsage", { key: raw })).headers.get("ratelimit-remaining")).toBe("1");
    await call("readUsage", { key: raw });
    const blocked = await call("readUsage", { key: raw });
    expect([blocked.status, blocked.body.code]).toEqual([429, "rate_limit_exceeded"]);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
    t.clock.now += 60_000;
    expect((await call("readUsage", { key: raw })).status).toBe(200);
  });

  it("throttles key guessing without locking out a valid key", async () => {
    t = setup({ RATE_LIMIT_PUBLIC_PER_MINUTE: "3" });
    const { raw } = await t.key();
    const codes: number[] = [];
    for (let i = 0; i < 5; i++) codes.push((await call("readUsage", { key: "guess" })).status);
    expect(codes).toEqual([401, 401, 401, 429, 429]);
    expect((await call("readUsage", { key: raw })).status).toBe(200);
  });
});
