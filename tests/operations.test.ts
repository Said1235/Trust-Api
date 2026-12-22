import { keccak256 } from "viem";
import { beforeEach, describe, expect, it } from "vitest";
import { sha256Hex } from "../lib/contract/evidence";
import { interpretTransaction } from "../lib/genlayer/lifecycle";
import fixture from "./fixtures/contract-direct.json";
import { call, owner, setup, sign, stranger } from "./harness";

let t: ReturnType<typeof setup>;
let key: string;
beforeEach(async () => {
  t = setup({ RATE_LIMIT_WRITE_PER_MINUTE: "100", RATE_LIMIT_READ_PER_MINUTE: "100" });
  key = (await t.key()).raw;
});

const body = () => ({ owner: owner.address, subject: "Acme blender", text: "Works well, use it daily.", nonce: "a-1" });
const idem = (v: string) => ({ "idempotency-key": v });
const prepare = async () => (await call("createReview", { key, body: body() })).body;
const submit = (id: string, signed: string, as = key) =>
  call("submitOperation", { key: as, params: { operationId: id }, body: { signed_transaction: signed } });
const track = async (id: string, as = key) => {
  t.clock.now += 5000;
  return call("readOperation", { key: as, params: { operationId: id } });
};
const count = async () => Number((await t.db.get("SELECT COUNT(*) n FROM operations"))!.n);

describe("lifecycle", () => {
  it("prepare, sign, submit, accepted (provisional), finalized", async () => {
    const prepared = await prepare();
    expect(prepared.operation.status).toBe("awaiting_signature");
    expect(prepared.source_sha256).toBe(sha256Hex(body().text));
    const signed = await sign(prepared.unsigned_transaction);
    const sent = await submit(prepared.operation.id, signed);
    expect([sent.status, sent.body.status, sent.body.transaction_id]).toEqual([202, "submitted", keccak256(signed)]);

    const hash = sent.body.transaction_id;
    expect((await track(sent.body.id)).body.status).toBe("pending_decision");

    t.chain.transactions.set(hash, { statusName: "ACCEPTED", txExecutionResultName: "FINISHED_WITH_RETURN" });
    t.chain.records.set(`${owner.address}:a-1`, { ...fixture.submitted, owner: owner.address, nonce: "a-1", text: body().text });
    const accepted = (await track(sent.body.id)).body;
    expect([accepted.status, accepted.final, accepted.result_available]).toEqual(["accepted", false, true]);

    t.chain.transactions.set(hash, { statusName: "FINALIZED", txExecutionResultName: "FINISHED_WITH_RETURN" });
    const done = (await track(sent.body.id)).body;
    expect([done.status, done.final]).toEqual(["finalized", true]);
  });

  it("reports a failed execution even though the transaction was accepted", async () => {
    const prepared = await prepare();
    const sent = await submit(prepared.operation.id, await sign(prepared.unsigned_transaction));
    t.chain.transactions.set(sent.body.transaction_id, {
      statusName: "FINALIZED",
      txExecutionResultName: "FINISHED_WITH_ERROR",
      consensus_data: { leader_receipt: [{ error: "[EXPECTED] NONCE_USED" }] },
    });
    const res = (await track(sent.body.id)).body;
    expect([res.status, res.error.code]).toEqual(["execution_failed", "NONCE_USED"]);
  });

  it.each([
    [{ statusName: "UNDETERMINED" }, "undetermined"],
    [{ statusName: "CANCELED" }, "canceled"],
    [{ statusName: "ACCEPTED" }, "pending_decision"],
    [{ statusName: "ACCEPTED", txExecutionResultName: "NOT_VOTED" }, "pending_decision"],
    [{ statusName: "LEADER_TIMEOUT" }, "pending_decision"],
    [{ status: 7, txExecutionResult: 1 }, "finalized"],
    [{ statusName: "FINALIZED", consensus_data: { leader_receipt: [{ execution_result: "SUCCESS" }] } }, "finalized"],
    [{ statusName: "FINALIZED", consensus_data: { leader_receipt: [{ execution_result: "ERROR" }] } }, "execution_failed"],
  ])("maps %o to %s", (tx, status) => {
    expect(interpretTransaction(tx).status).toBe(status);
  });

  it("expires an unsigned operation and refuses to submit it", async () => {
    const prepared = await prepare();
    const signed = await sign(prepared.unsigned_transaction);
    t.clock.now += 3_601_000;
    const res = await submit(prepared.operation.id, signed);
    expect([res.status, res.body.code]).toEqual([409, "operation_expired"]);
  });

  it("serves last known state when the network is down", async () => {
    const prepared = await prepare();
    const sent = await submit(prepared.operation.id, await sign(prepared.unsigned_transaction));
    t.chain.down = true;
    const res = (await track(sent.body.id)).body;
    expect([res.status, res.stale]).toEqual(["submitted", true]);
  });

  it("requires the record to exist and be unevaluated before preparing an evaluation", async () => {
    const reviewId = `${owner.address}:a-1`;
    const none = await call("createEvaluation", { key, params: { reviewId }, body: {} });
    expect(none.body.code).toBe("review_not_found");
    t.chain.records.set(reviewId, { ...fixture.submitted, owner: owner.address, nonce: "a-1" });
    const ok = await call("createEvaluation", { key, params: { reviewId }, body: {} });
    expect([ok.status, ok.body.operation.type]).toEqual([201, "evaluate_review"]);
    t.chain.records.set(reviewId, { ...fixture.evaluated, owner: owner.address, nonce: "a-1" });
    const again = await call("createEvaluation", { key, params: { reviewId }, body: {} });
    expect([again.status, again.body.code]).toEqual([409, "already_evaluated"]);
  });

  it("refuses a nonce already on chain", async () => {
    t.chain.records.set(`${owner.address}:a-1`, { ...fixture.submitted, owner: owner.address, nonce: "a-1" });
    expect((await call("createReview", { key, body: body() })).body.code).toBe("nonce_already_used");
  });
});

describe("signature checks", () => {
  it("rejects another signer, altered data, altered value and garbage", async () => {
    const prepared = await prepare();
    const tx = prepared.unsigned_transaction;
    for (const signed of [
      await sign(tx, stranger),
      await sign({ ...tx, data: "0xdeadbeef" }),
      await sign({ ...tx, value: "0" }),
      await sign({ ...tx, to: stranger.address }),
      await sign({ ...tx, chain_id: 1 }),
      "0x1234",
    ]) {
      const res = await submit(prepared.operation.id, signed);
      expect([res.status, res.body.code]).toEqual([422, "signature_mismatch"]);
    }
    expect(t.chain.broadcasts).toHaveLength(0);
  });

  it("lets the signer refresh the account nonce", async () => {
    const prepared = await prepare();
    const res = await submit(prepared.operation.id, await sign({ ...prepared.unsigned_transaction, nonce: 7 }));
    expect(res.status).toBe(202);
  });
});

describe("object authorization", () => {
  it("hides another key's operation from reads, listing and submit", async () => {
    const prepared = await prepare();
    const other = (await t.key()).raw;
    const read = await track(prepared.operation.id, other);
    expect([read.status, read.body.code]).toEqual([404, "operation_not_found"]);
    expect((await call("readOperations", { key: other })).body.data).toEqual([]);
    const res = await submit(prepared.operation.id, await sign(prepared.unsigned_transaction), other);
    expect(res.status).toBe(404);
    expect(t.chain.broadcasts).toHaveLength(0);
  });

  it("paginates the caller's operations", async () => {
    for (const nonce of ["p1", "p2", "p3"]) {
      t.clock.now += 1000;
      await call("createReview", { key, body: { ...body(), nonce } });
    }
    const first = (await call("readOperations", { key, query: "?limit=2" })).body;
    const second = (await call("readOperations", { key, query: `?limit=2&cursor=${first.next_cursor}` })).body;
    expect([first.data.length, second.data.length, second.next_cursor]).toEqual([2, 1, null]);
  });
});

describe("idempotency and duplicate prevention", () => {
  it("replays the same operation and identical unsigned transaction", async () => {
    const a = await call("createReview", { key, body: body(), headers: idem("retry-0001") });
    t.clock.now += 10_000;
    const b = await call("createReview", { key, body: body(), headers: idem("retry-0001") });
    expect(b.headers.get("idempotent-replayed")).toBe("true");
    expect(b.body.operation.id).toBe(a.body.operation.id);
    expect(b.body.unsigned_transaction).toEqual(a.body.unsigned_transaction);
    expect(await count()).toBe(1);
  });

  it("rejects the same key with a different payload, scoped per API key", async () => {
    await call("createReview", { key, body: body(), headers: idem("retry-0001") });
    const changed = await call("createReview", { key, body: { ...body(), nonce: "a-2" }, headers: idem("retry-0001") });
    expect([changed.status, changed.body.code]).toEqual([422, "idempotency_key_reused"]);
    const other = await call("createReview", { key: (await t.key()).raw, body: { ...body(), nonce: "a-2" }, headers: idem("retry-0001") });
    expect(other.status).toBe(201);
  });

  it("creates one operation for concurrent requests", async () => {
    const results = await Promise.all(
      [1, 2, 3].map(() => call("createReview", { key, body: body(), headers: idem("parallel-1") })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    expect(await count()).toBe(1);
  });

  it("frees the key when the first attempt failed", async () => {
    t.chain.down = true;
    expect((await call("createReview", { key, body: body(), headers: idem("retry-0001") })).status).toBe(503);
    t.chain.down = false;
    expect((await call("createReview", { key, body: body(), headers: idem("retry-0001") })).status).toBe(201);
  });

  it("broadcasts once when the same signed bytes arrive twice, even concurrently", async () => {
    const prepared = await prepare();
    const signed = await sign(prepared.unsigned_transaction);
    await Promise.all([submit(prepared.operation.id, signed), submit(prepared.operation.id, signed)]);
    await submit(prepared.operation.id, signed);
    expect(t.chain.broadcasts).toHaveLength(1);
    const other = await submit(prepared.operation.id, await sign({ ...prepared.unsigned_transaction, nonce: 9 }));
    expect(other.body.code).toBe("operation_not_submittable");
  });

  it("blocks a second operation for a review while one is in flight", async () => {
    const prepared = await prepare();
    await submit(prepared.operation.id, await sign(prepared.unsigned_transaction));
    const res = await call("createReview", { key, body: body() });
    expect([res.status, res.body.code, res.body.operation_id]).toEqual([409, "operation_in_progress", prepared.operation.id]);
  });

  it("refuses to submit a second prepared transaction while the first is in flight", async () => {
    const first = await prepare();
    const second = await prepare();
    await submit(first.operation.id, await sign(first.unsigned_transaction));
    const res = await submit(second.operation.id, await sign({ ...second.unsigned_transaction, nonce: 1 }));
    expect([res.status, res.body.code]).toEqual([409, "operation_in_progress"]);
    expect(t.chain.broadcasts).toHaveLength(1);
  });

  it("broadcasts only one of two prepared transactions submitted at the same time", async () => {
    const first = await prepare();
    const second = await prepare();
    const signed = [await sign(first.unsigned_transaction), await sign({ ...second.unsigned_transaction, nonce: 1 })];
    const results = await Promise.all([submit(first.operation.id, signed[0]), submit(second.operation.id, signed[1])]);
    expect(results.map((r) => r.status).sort()).toEqual([202, 409]);
    expect(t.chain.broadcasts).toHaveLength(1);
  });

  it("keeps the transaction id after an unknown outcome and allows a safe resend", async () => {
    const prepared = await prepare();
    const signed = await sign(prepared.unsigned_transaction);
    t.chain.broadcastMode = "lost";
    const lost = await submit(prepared.operation.id, signed);
    expect([lost.body.status, lost.body.transaction_id]).toEqual(["submission_unknown", keccak256(signed)]);
    t.chain.broadcastMode = "ok";
    expect((await submit(prepared.operation.id, signed)).body.status).toBe("submitted");
  });

  it("recognises a submission that arrived although the response was lost", async () => {
    const prepared = await prepare();
    t.chain.broadcastMode = "delivered-but-errored";
    const res = await submit(prepared.operation.id, await sign(prepared.unsigned_transaction));
    expect(res.body.status).toBe("submitted");
  });

  it("returns to awaiting_signature after a definitive rejection", async () => {
    const prepared = await prepare();
    t.chain.broadcastMode = "reject";
    const res = await submit(prepared.operation.id, await sign(prepared.unsigned_transaction));
    expect([res.status, res.body.code]).toEqual([422, "transaction_rejected"]);
    const state = (await track(prepared.operation.id)).body;
    expect([state.status, state.transaction_id]).toEqual(["awaiting_signature", null]);
  });
});
