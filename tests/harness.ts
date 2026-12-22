/**
 * Deterministic test harness. The fake chain replaces the network ONLY: record shapes come from the real
 * contract run in genlayer-test direct mode (fixtures/contract-direct.json). It proves nothing about consensus.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { keccak256, toHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { parseReviewResult } from "../lib/contract/parse";
import { parsePolicy } from "../lib/contract/parse";
import {
  RpcRejected,
  RpcUnavailable,
  type Chain,
  type ChainTransaction,
  type UnsignedTransaction,
} from "../lib/genlayer/chain";
import { openDatabase } from "../lib/server/db";
import { loadEnv } from "../lib/server/env";
import * as handlers from "../lib/server/handlers";
import { createKey, type Scope } from "../lib/server/keys";
import { setServices, type Services } from "../lib/server/services";
import fixture from "./fixtures/contract-direct.json";

export const CONSENSUS = "0x1111111111111111111111111111111111111111" as const;
export const owner = privateKeyToAccount(`0x${"11".repeat(32)}`);
export const stranger = privateKeyToAccount(`0x${"22".repeat(32)}`);
export const PEPPER = "test-pepper-test-pepper-test-pepper!";

export class FakeChain implements Chain {
  chainId = 61999;
  consensusAddress = CONSENSUS;
  records = new Map<string, Record<string, unknown>>();
  transactions = new Map<string, ChainTransaction>();
  broadcasts: string[] = [];
  broadcastMode: "ok" | "reject" | "lost" | "delivered-but-errored" = "ok";
  down = false;

  private guard() {
    if (this.down) throw new RpcUnavailable("down");
  }
  async getPolicy() {
    this.guard();
    return parsePolicy(fixture.policy);
  }
  async getReview(ownerAddress: `0x${string}`, nonce: string) {
    this.guard();
    const record = this.records.get(`${ownerAddress}:${nonce}`);
    return parseReviewResult(record ?? { ...fixture.missing, key: `${ownerAddress}:${nonce}` });
  }
  async estimateFees() {
    this.guard();
    return { method: "simulation" as const, charging: true, fees: { feeValue: 1000n, distribution: { rounds: 1n } } };
  }
  async buildTransaction(method: string, args: string[], sender: string, _fees: unknown, validUntil: bigint) {
    this.guard();
    const tx: UnsignedTransaction = {
      chainId: this.chainId,
      to: CONSENSUS,
      data: toHex(JSON.stringify([method, args, sender, validUntil.toString()])),
      value: 1000n,
      nonce: 0,
      gas: 500_000n,
      gasPrice: 0n,
    };
    return tx;
  }
  async broadcast(signed: `0x${string}`) {
    this.broadcasts.push(signed);
    const hash = keccak256(signed);
    if (this.broadcastMode === "reject") throw new RpcRejected("nonce too low", -32000);
    if (this.broadcastMode === "lost") throw new RpcUnavailable("socket hang up");
    this.transactions.set(hash, { statusName: "PENDING" });
    if (this.broadcastMode === "delivered-but-errored") throw new RpcUnavailable("socket hang up");
    return hash;
  }
  async getTransaction(hash: string) {
    this.guard();
    return this.transactions.get(hash) ?? null;
  }
}

// libSQL transactions need a real file; one per setup, removed when the test process ends.
const scratch = mkdtempSync(join(tmpdir(), "trust-api-test-"));
process.on("exit", () => rmSync(scratch, { recursive: true, force: true }));
let databases = 0;

export function setup(overrides: Record<string, string> = {}) {
  const env = loadEnv({ API_KEY_PEPPER: PEPPER, LOG_LEVEL: "silent", RATE_LIMIT_PUBLIC_PER_MINUTE: "1000", ...overrides });
  const chain = new FakeChain();
  const db = openDatabase(`file:${join(scratch, `${databases++}.db`)}`);
  const clock = { now: Date.parse("2026-12-22T12:00:00Z") };
  const services: Services = { env, db, chain, now: () => clock.now };
  setServices(services);
  const key = (scopes?: Scope[], extra: { rateRead?: number; rateWrite?: number; expiresAt?: Date } = {}) =>
    createKey(db, env.pepper, { name: "t", environment: "test", scopes, ...extra });
  return { env, chain, db, services, clock, key };
}

type Handler = (req: Request, segment?: { params?: Promise<Record<string, string>> }) => Promise<Response>;

export async function call(
  handler: keyof typeof handlers,
  options: {
    key?: string;
    body?: unknown;
    raw?: string;
    params?: Record<string, string>;
    query?: string;
    headers?: Record<string, string>;
  } = {},
) {
  const headers: Record<string, string> = { ...options.headers };
  if (options.key) headers.authorization = `Bearer ${options.key}`;
  const payload = options.raw ?? (options.body === undefined ? undefined : JSON.stringify(options.body));
  if (payload !== undefined) headers["content-type"] ??= "application/json";
  const req = new Request(`http://localhost:3000/x${options.query ?? ""}`, {
    method: payload === undefined ? "GET" : "POST",
    headers,
    body: payload,
  });
  const res = await (handlers[handler] as Handler)(req, { params: Promise.resolve(options.params ?? {}) });
  const text = await res.text();
  const body = res.headers.get("content-type")?.includes("json") ? JSON.parse(text) : text;
  return { status: res.status, body, headers: res.headers };
}

export const sign = (
  tx: { to: string; data: string; value: string; nonce: number; gas: string; gas_price: string; chain_id: number },
  account = owner,
) =>
  account.signTransaction({
    type: "legacy",
    to: tx.to as `0x${string}`,
    data: tx.data as `0x${string}`,
    value: BigInt(tx.value),
    nonce: tx.nonce,
    gas: BigInt(tx.gas),
    gasPrice: BigInt(tx.gas_price),
    chainId: tx.chain_id,
  });
