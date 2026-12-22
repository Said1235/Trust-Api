import { verifyRecordIntegrity } from "../contract/evidence";
import type { Policy } from "../contract/types";
import type { Finality } from "../genlayer/chain";
import { ApiError } from "./errors";
import { clientIp, route } from "./http";
import { createKey, SCOPES } from "./keys";
import { consume } from "./ratelimit";
import { idempotent } from "./idempotency";
import {
  checkRegisterInput,
  getOperation,
  listOperations,
  parseReviewId,
  prepareEvaluation,
  prepareRegistration,
  replayPrepared,
  submit,
} from "./operations";
import type { Services } from "./services";

const cache = new WeakMap<Services, { policy?: { at: number; value: Policy }; chain?: { at: number; ok: boolean } }>();
const cacheOf = (s: Services) => cache.get(s) ?? cache.set(s, {}).get(s)!;

async function readPolicyCached(services: Services): Promise<Policy> {
  const entry = cacheOf(services);
  if (!entry.policy || services.now() - entry.policy.at > 300_000) {
    entry.policy = { at: services.now(), value: await services.chain.getPolicy() };
  }
  return entry.policy.value;
}

export const index = route({ name: "GET /v1", auth: null, bucket: "public" }, async ({ services }) => ({
  body: {
    name: "Trust API",
    version: "v1",
    network: { name: "GenLayer Studio", chain_id: services.chain.chainId, environment: "development network" },
    contract_address: services.env.contractAddress,
    documentation_url: `${services.env.publicBaseUrl}/docs`,
    openapi_url: `${services.env.publicBaseUrl}/v1/openapi.yaml`,
  },
}));

export const health = route({ name: "GET /v1/health", auth: null, bucket: "public" }, async ({ services }) => {
  let database = "ok";
  try {
    await services.db.get("SELECT 1");
  } catch {
    database = "unavailable";
  }
  const entry = cacheOf(services);
  if (!entry.chain || services.now() - entry.chain.at > 30_000) {
    let ok = true;
    try {
      await services.chain.getPolicy();
    } catch {
      ok = false;
    }
    entry.chain = { at: services.now(), ok };
  }
  const genlayer = entry.chain.ok ? "ok" : "unavailable";
  return {
    status: database === "ok" ? 200 : 503,
    body: { status: database === "ok" && genlayer === "ok" ? "ok" : "degraded", checks: { database, genlayer } },
  };
});

export const policy = route({ name: "GET /v1/policy", auth: null, bucket: "public" }, async ({ services }) => {
  const p = await readPolicyCached(services);
  return {
    body: {
      policy_version: p.policyVersion,
      reason_codes: p.reasonCodes,
      classifications: p.classifications,
      limits: {
        max_review_chars: p.maxReviewChars,
        max_review_bytes: p.maxReviewBytes,
        max_subject_chars: p.maxSubjectChars,
        max_nonce_chars: p.maxNonceChars,
        max_findings: p.maxFindings,
        min_quote_chars: p.minQuoteChars,
        max_quote_chars: p.maxQuoteChars,
      },
      notice: p.notice,
    },
    headers: { "cache-control": "public, max-age=300" },
  };
});

export const createReview = route({ name: "POST /v1/reviews", auth: "reviews:write", bucket: "write" }, async (ctx) => {
  const { services, req } = ctx;
  const key = ctx.key!;
  const input = checkRegisterInput(await ctx.json());
  const result = await idempotent(
    services,
    key.id,
    req.headers.get("idempotency-key"),
    { route: "POST /v1/reviews", body: input },
    () => prepareRegistration(services, key, input),
    (id) => replayPrepared(services, key, id, "submit_review", input),
  );
  return {
    status: 201,
    body: result.body,
    headers: {
      location: `${services.env.publicBaseUrl}/v1/operations/${result.operationId}`,
      ...(result.replayed ? { "idempotent-replayed": "true" } : {}),
    },
  };
});

export const createEvaluation = route(
  { name: "POST /v1/reviews/{reviewId}/evaluations", auth: "reviews:write", bucket: "write" },
  async (ctx) => {
    const { services, req } = ctx;
    const key = ctx.key!;
    const { id: reviewId } = parseReviewId(ctx.params.reviewId);
    const result = await idempotent(
      services,
      key.id,
      req.headers.get("idempotency-key"),
      { route: "POST /v1/reviews/{reviewId}/evaluations", body: { review_id: reviewId } },
      () => prepareEvaluation(services, key, reviewId),
      (id) => replayPrepared(services, key, id, "evaluate_review"),
    );
    return {
      status: 201,
      body: result.body,
      headers: {
        location: `${services.env.publicBaseUrl}/v1/operations/${result.operationId}`,
        ...(result.replayed ? { "idempotent-replayed": "true" } : {}),
      },
    };
  },
);

export const readReview = route({ name: "GET /v1/reviews/{reviewId}", auth: "reviews:read", bucket: "read" }, async (ctx) => {
  const { owner, nonce, id } = parseReviewId(ctx.params.reviewId);
  const finality = (ctx.url.searchParams.get("finality") ?? "final") as Finality;
  if (finality !== "final" && finality !== "latest") {
    throw new ApiError("validation_failed", "finality must be 'final' or 'latest'.", {
      errors: [{ field: "finality", message: "Expected final or latest." }],
    });
  }
  const r = await ctx.services.chain.getReview(owner, nonce, finality);
  if (!r.found) {
    throw new ApiError(
      "review_not_found",
      finality === "final"
        ? "No finalized record. A recent write may not be final yet: try ?finality=latest (provisional)."
        : "No record exists for that owner and nonce.",
    );
  }
  const integrity = verifyRecordIntegrity(r);
  return {
    body: {
      id,
      owner: r.owner,
      nonce: r.nonce,
      subject: r.subject,
      text: r.text,
      state: r.state,
      policy_version: r.policyVersion,
      assessment_state: r.assessmentState || null,
      classification: r.classification || null,
      findings: r.findings.map((f) => ({
        reason_code: f.reasonCode,
        start_offset: f.startOffset,
        end_offset: f.endOffset,
        quote: f.quote,
      })),
      source_sha256: r.sourceSha256,
      result_hash: r.resultHash || null,
      integrity: {
        source_hash_matches: integrity.sourceHash,
        result_hash_matches: integrity.resultHash,
        evidence_matches: integrity.evidence,
        classification_matches: integrity.classification,
      },
      finality,
      provisional: finality === "latest",
      notice: r.notice,
    },
  };
});

export const readOperations = route({ name: "GET /v1/operations", auth: "reviews:read", bucket: "read" }, async (ctx) => {
  const limit = Number(ctx.url.searchParams.get("limit") ?? "20");
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new ApiError("validation_failed", "limit must be an integer from 1 to 100.", {
      errors: [{ field: "limit", message: "1 to 100." }],
    });
  }
  return { body: await listOperations(ctx.services, ctx.key!, limit, ctx.url.searchParams.get("cursor")) };
});

export const readOperation = route(
  { name: "GET /v1/operations/{operationId}", auth: "reviews:read", bucket: "read" },
  async (ctx) => ({ body: await getOperation(ctx.services, ctx.key!, ctx.params.operationId) }),
);

export const submitOperation = route(
  { name: "POST /v1/operations/{operationId}/submit", auth: "reviews:write", bucket: "write" },
  async (ctx) => {
    const body = await ctx.json();
    const extra = Object.keys(body).filter((k) => k !== "signed_transaction");
    if (extra.length || typeof body.signed_transaction !== "string") {
      throw new ApiError("validation_failed", "Send exactly one string field: signed_transaction.", {
        errors: [...extra.map((field) => ({ field, message: "Unknown field." })), { field: "signed_transaction", message: "Required." }],
      });
    }
    return { status: 202, body: await submit(ctx.services, ctx.key!, ctx.params.operationId, body.signed_transaction) };
  },
);

export const readUsage = route({ name: "GET /v1/usage", auth: "any", bucket: "read" }, async ({ services, key }) => {
  const k = key!;
  const since = new Date(services.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const rows = await services.db.all(
    "SELECT day, route, requests, errors FROM usage_daily WHERE api_key_id = ? AND day >= ? ORDER BY day DESC, route",
    k.id,
    since,
  );
  return {
    body: {
      key: {
        id: k.id,
        name: k.name,
        environment: k.environment,
        scopes: k.scopes,
        created_at: k.createdAt,
        expires_at: k.expiresAt,
        last_used_at: k.lastUsedAt,
      },
      limits: { read_per_minute: k.rateRead ?? services.env.rate.read, write_per_minute: k.rateWrite ?? services.env.rate.write },
      usage: rows.map((r) => ({ day: String(r.day), route: String(r.route), requests: Number(r.requests), errors: Number(r.errors) })),
    },
  };
});

const SELF_SERVE = { days: 30, perAddressPerDay: 5, totalPerDay: 200, readPerMinute: 30, writePerMinute: 10 };

/** Public sign-up for this development network. SELF_SERVE_KEYS=false turns it off. */
export const createApiKey = route({ name: "POST /v1/keys", auth: null, bucket: "public" }, async ({ req, services, json }) => {
  const { env, db } = services;
  if (!env.selfServeKeys) throw new ApiError("not_found", "Self-service keys are turned off on this server.");
  const body = await json();
  const name = typeof body.name === "string" ? body.name.trim() : body.name === undefined ? "" : null;
  if (name === null || name.length > 60) {
    throw new ApiError("validation_failed", "Check the request body.", {
      errors: [{ field: "name", message: "Text of at most 60 characters." }],
    });
  }
  await consume(db, `signup:${clientIp(services, req)}`, SELF_SERVE.perAddressPerDay, services.now(), 86_400);
  await consume(db, "signup:all", SELF_SERVE.totalPerDay, services.now(), 86_400);
  const { raw, key } = await createKey(db, env.pepper, {
    name: `self-serve: ${name || "unnamed"}`,
    environment: env.keyEnvironment,
    scopes: [...SCOPES],
    expiresAt: new Date(services.now() + SELF_SERVE.days * 86_400_000),
    rateRead: SELF_SERVE.readPerMinute,
    rateWrite: SELF_SERVE.writePerMinute,
  });
  return {
    status: 201,
    body: {
      key: raw,
      id: key.id,
      scopes: key.scopes,
      expires_at: key.expiresAt,
      limits: { read_per_minute: SELF_SERVE.readPerMinute, write_per_minute: SELF_SERVE.writePerMinute },
      notice: "Shown once. Store it now; the server keeps only a hash.",
    },
  };
});

export const unknownRoute = route({ name: "unknown", auth: null, bucket: "public" }, async () => {
  throw new ApiError("not_found", "No such endpoint. See /docs and /v1/openapi.yaml.");
});
