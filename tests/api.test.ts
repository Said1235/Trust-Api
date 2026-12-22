import { readFileSync } from "node:fs";
import Ajv2020 from "ajv/dist/2020";
import addFormats from "ajv-formats";
import { beforeEach, describe, expect, it } from "vitest";
import { parse } from "yaml";
import fixture from "./fixtures/contract-direct.json";
import { call, owner, setup } from "./harness";

let t: ReturnType<typeof setup>;
let key: string;
beforeEach(async () => {
  t = setup({ RATE_LIMIT_WRITE_PER_MINUTE: "100" });
  key = (await t.key()).raw;
});

const valid = () => ({ owner: owner.address, subject: "Acme blender", text: "Works well, use it daily.", nonce: "a-1" });

const spec = parse(readFileSync("openapi/openapi.yaml", "utf8"));
const ajv = new Ajv2020({ strict: false });
addFormats(ajv);
ajv.addSchema(spec, "spec");
function matches(schema: string, body: unknown) {
  const check = ajv.getSchema(`spec#/components/schemas/${schema}`)!;
  expect(check(body), JSON.stringify(check.errors)).toBe(true);
}

describe("input validation", () => {
  it.each([
    ["missing fields", {}, ["owner", "subject", "text"]],
    ["wrong types", { owner: 1, subject: [], text: null }, ["owner", "subject", "text"]],
    ["bad address", { ...valid(), owner: "0x123" }, ["owner"]],
    ["bad nonce", { ...valid(), nonce: "has space" }, ["nonce"]],
    ["too many characters", { ...valid(), text: "a".repeat(2001) }, ["text"]],
    ["too many UTF-8 bytes", { ...valid(), text: "😀".repeat(1001) }, ["text"]],
    ["bidi control", { ...valid(), text: "fine\u202Etext" }, ["text"]],
    ["unknown field", { ...valid(), private_key: "0xabc" }, ["private_key"]],
  ])("rejects %s", async (_name, body, fields) => {
    const res = await call("createReview", { key, body });
    expect([res.status, res.body.code]).toEqual([422, "validation_failed"]);
    expect(res.body.errors.map((e: { field: string }) => e.field)).toEqual(expect.arrayContaining(fields));
    matches("Problem", res.body);
  });

  it("rejects non-JSON, broken JSON, arrays and oversized bodies", async () => {
    expect((await call("createReview", { key, raw: "x", headers: { "content-type": "text/plain" } })).status).toBe(415);
    expect((await call("createReview", { key, raw: "{" })).status).toBe(400);
    expect((await call("createReview", { key, raw: "[]" })).status).toBe(400);
    expect((await call("createReview", { key, raw: JSON.stringify({ text: "a".repeat(40_000) }) })).status).toBe(413);
  });

  it("validates review ids and query parameters", async () => {
    for (const reviewId of ["nope", "0x12:abc", `${owner.address}:a b`, `${owner.address}:'; DROP TABLE api_keys;--`]) {
      expect((await call("readReview", { key, params: { reviewId } })).status).toBe(422);
    }
    expect((await call("readReview", { key, params: { reviewId: `${owner.address}:a` }, query: "?finality=x" })).status).toBe(422);
    expect((await call("readOperations", { key, query: "?limit=500" })).status).toBe(422);
    expect((await call("readOperations", { key, query: "?cursor=%%%" })).status).toBe(400);
  });
});

describe("reads", () => {
  it("serves service info, health and the policy, matching the schemas", async () => {
    const info = await call("index");
    matches("Service", info.body);
    const health = await call("health");
    expect(health.body).toEqual({ status: "ok", checks: { database: "ok", genlayer: "ok" } });
    const policy = await call("policy");
    matches("Policy", policy.body);
    expect(policy.body.reason_codes).toHaveLength(4);
  });

  it("returns findings with integrity recomputed over the real contract output", async () => {
    const evaluated = { ...fixture.evaluated, owner: owner.address, key: `${owner.address}:fx-1` };
    t.chain.records.set(`${owner.address}:fx-1`, evaluated);
    const res = await call("readReview", { key, params: { reviewId: `${owner.address.toLowerCase()}:fx-1` } });
    expect(res.status).toBe(200);
    matches("Review", res.body);
    expect(res.body.classification).toBe("SUSPICIOUS_INDICATORS");
    expect(res.body.integrity).toEqual({
      source_hash_matches: true,
      result_hash_matches: true,
      evidence_matches: true,
      classification_matches: true,
    });
  });

  it("flags a tampered record", async () => {
    t.chain.records.set(`${owner.address}:fx-1`, { ...fixture.evaluated, owner: owner.address, text: "changed" });
    const res = await call("readReview", { key, params: { reviewId: `${owner.address}:fx-1` } });
    expect(res.body.integrity.source_hash_matches).toBe(false);
  });

  it("maps a missing record to 404 and a network outage to 503 without internals", async () => {
    const missing = await call("readReview", { key, params: { reviewId: `${owner.address}:none` } });
    expect([missing.status, missing.body.code]).toEqual([404, "review_not_found"]);
    t.chain.down = true;
    const down = await call("readReview", { key, params: { reviewId: `${owner.address}:none` } });
    expect([down.status, down.body.code]).toEqual([503, "upstream_unavailable"]);
    expect(JSON.stringify(down.body)).not.toMatch(/stack|down"/);
    expect((await call("health")).body.status).toBeDefined();
  });

  it("hides unexpected exceptions", async () => {
    t.chain.getPolicy = async () => {
      throw new TypeError("secret internal detail at /srv/app.js:1");
    };
    const res = await call("policy");
    expect([res.status, res.body.code]).toEqual([500, "internal_error"]);
    expect(JSON.stringify(res.body)).not.toContain("secret");
  });
});

describe("OpenAPI matches the routes on disk", () => {
  it("documents exactly the implemented method + path pairs", async () => {
    const { globSync } = await import("node:fs");
    const implemented = globSync("app/v1/**/route.ts")
      .filter((f) => !f.includes("[..."))
      .flatMap((file) => {
        const path = "/" + file.replace(/^app\//, "").replace(/\/?route\.ts$/, "").replace(/\[(\w+)\]/g, "{$1}");
        return [...readFileSync(file, "utf8").matchAll(/as (GET|POST|PUT|PATCH|DELETE)\b/g)].map((m) => `${m[1]} ${path}`);
      });
    const documented = Object.entries(spec.paths as Record<string, object>).flatMap(([path, item]) =>
      Object.keys(item).map((method) => `${method.toUpperCase()} ${path}`),
    );
    expect(implemented.sort()).toEqual(documented.sort());
  });
});

describe("request logging", () => {
  it("never writes keys or review text", async () => {
    const lines: string[] = [];
    const original = console.log;
    t.env.logLevel = "info";
    console.log = (line: string) => void lines.push(line);
    try {
      await call("createReview", { key, body: { ...valid(), text: "UNIQUE-REVIEW-MARKER text" } });
    } finally {
      console.log = original;
    }
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.join("\n")).not.toContain("UNIQUE-REVIEW-MARKER");
    expect(lines.join("\n")).not.toContain(key);
    expect(JSON.stringify(await t.db.all("SELECT * FROM operations"))).not.toContain("UNIQUE-REVIEW-MARKER");
  });
});

describe("documentation stays in step with the code", () => {
  it("has an anchor for every error code", async () => {
    const { ERRORS } = await import("../lib/server/errors");
    const page = readFileSync("content/docs/errors.md", "utf8");
    for (const code of Object.keys(ERRORS)) expect(page).toContain(`### ${code}\n`);
  });

  it("has a page for every navigation entry", async () => {
    const { DOCS } = await import("../app/docs/pages");
    for (const [slug] of DOCS) expect(readFileSync(`content/docs/${slug}.md`, "utf8")).toMatch(/^# /);
  });
});

describe("self-service API keys", () => {
  const make = (body: unknown = { name: "steward" }) => call("createApiKey", { body });

  it("issues a working key once and stores no plaintext", async () => {
    const res = await make();
    expect(res.status).toBe(201);
    expect(res.body.scopes).toEqual(["reviews:read", "reviews:write"]);
    matches("CreatedKey", res.body);
    expect((await call("readUsage", { key: res.body.key })).status).toBe(200);
    expect(JSON.stringify(await t.db.all("SELECT * FROM api_keys"))).not.toContain(res.body.key);
  });

  it("caps keys per address per day and can be turned off", async () => {
    for (let i = 0; i < 5; i++) expect((await make()).status).toBe(201);
    expect((await make()).body.code).toBe("rate_limit_exceeded");
    t.env.selfServeKeys = false;
    expect((await make()).status).toBe(404);
    t.env.selfServeKeys = true;
  });

  it("rejects a name that is not short text", async () => {
    expect((await make({ name: "x".repeat(61) })).status).toBe(422);
  });
});
