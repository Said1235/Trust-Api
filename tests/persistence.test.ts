import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { sha256Hex, verifyRecordIntegrity } from "../lib/contract/evidence";
import type { ReviewRecord } from "../lib/contract/types";
import { openDatabase } from "../lib/server/db";
import { ConfigError, loadEnv } from "../lib/server/env";
import { setServices } from "../lib/server/services";
import pycanon from "./fixtures/pycanon.json";
import { call, owner, PEPPER, setup, sign } from "./harness";

describe("restart recovery", () => {
  it("keeps keys, operations and transaction ids across a restart", async () => {
    const dir = mkdtempSync(join(tmpdir(), "trust-api-"));
    try {
      const t = setup();
      const url = `file:${join(dir, "a.db")}`;
      const db = openDatabase(url);
      setServices({ ...t.services, db });
      const { createKey } = await import("../lib/server/keys");
      const { raw } = await createKey(db, t.env.pepper, { name: "p", environment: "test" });
      const prepared = (await call("createReview", { key: raw, body: { owner: owner.address, subject: "Abc", text: "Some text" } })).body;
      const sent = (
        await call("submitOperation", {
          key: raw,
          params: { operationId: prepared.operation.id },
          body: { signed_transaction: await sign(prepared.unsigned_transaction) },
        })
      ).body;
      db.close();

      const reopened = openDatabase(url);
      setServices({ ...t.services, db: reopened });
      t.clock.now += 5000;
      const after = (await call("readOperation", { key: raw, params: { operationId: sent.id } })).body;
      expect([after.transaction_id, after.status]).toEqual([sent.transaction_id, "pending_decision"]);
      expect(t.chain.broadcasts).toHaveLength(1);
      reopened.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("configuration", () => {
  it("fails closed on missing or unsafe settings", () => {
    expect(() => loadEnv({})).toThrow(ConfigError);
    expect(() => loadEnv({ API_KEY_PEPPER: PEPPER, TRUST_API_ENV: "production" })).toThrow(/TURSO_DATABASE_URL/);
    expect(() => loadEnv({ API_KEY_PEPPER: PEPPER, GENLAYER_CHAIN_ID: "4221" })).toThrow(/Studio/);
    expect(() => loadEnv({ API_KEY_PEPPER: PEPPER, GENLAYER_RPC_URL: "http://evil.example" })).toThrow(/https/);
  });

  it("is ready for Vercel: production keys, a persistent database, its own URL", () => {
    const vercel = {
      API_KEY_PEPPER: PEPPER,
      VERCEL: "1",
      VERCEL_ENV: "production",
      VERCEL_PROJECT_PRODUCTION_URL: "trust.example.com",
      VERCEL_URL: "trust-abc.vercel.app",
    };
    expect(() => loadEnv(vercel)).toThrow(/TURSO_DATABASE_URL/);
    expect(() => loadEnv({ ...vercel, TURSO_DATABASE_URL: "file:/tmp/x.db" })).toThrow(/does not persist/);
    expect(() => loadEnv({ ...vercel, TURSO_DATABASE_URL: "libsql://db.turso.io" })).toThrow(/TURSO_AUTH_TOKEN/);
    const env = loadEnv({ ...vercel, TURSO_DATABASE_URL: "libsql://db.turso.io", TURSO_AUTH_TOKEN: "t" });
    expect([env.environment, env.keyEnvironment, env.trustProxy, env.publicBaseUrl]).toEqual([
      "production",
      "live",
      true,
      "https://trust.example.com",
    ]);
  });

  it("applies the schema once when two instances start together", async () => {
    const dir = mkdtempSync(join(tmpdir(), "trust-api-"));
    try {
      const url = `file:${join(dir, "b.db")}`;
      const instances = [openDatabase(url), openDatabase(url)];
      await Promise.all(instances.map((db) => db.get("SELECT COUNT(*) FROM api_keys")));
      expect((await instances[0].all("SELECT name FROM schema_migrations")).map((r) => r.name)).toEqual(["001_init"]);
      instances.forEach((db) => db.close());
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("integrity checks agree with the contract's Python hashing", () => {
  it.each(pycanon)("$name", (c) => {
    const canonical = JSON.parse(c.canonical_json);
    const report = verifyRecordIntegrity({
      state: "EVALUATED",
      text: c.text,
      sourceSha256: c.source_sha256,
      assessmentState: canonical.assessment_state,
      classification: canonical.assessment_state === "INSUFFICIENT" ? "INSUFFICIENT_CONTEXT" : c.findings.length ? "SUSPICIOUS_INDICATORS" : "NO_CLEAR_SIGNAL",
      policyVersion: canonical.policy_version,
      resultHash: sha256Hex(c.canonical_json),
      findings: c.findings.map((f) => ({
        reasonCode: f.reason_code,
        startOffset: f.start_offset,
        endOffset: f.end_offset,
        quote: f.quote,
      })),
    } as unknown as ReviewRecord);
    expect(report).toEqual({ sourceHash: true, resultHash: true, classification: true, evidence: true, ok: true });
  });
});
