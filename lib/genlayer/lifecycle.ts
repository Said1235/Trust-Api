/**
 * Maps a GenLayer transaction to a public operation status.
 * Official rule: success only if status is ACCEPTED or FINALIZED AND the execution result is
 * FINISHED_WITH_RETURN. ACCEPTED is provisional; FINALIZED is durable.
 */
import { executionResultNumberToName, transactionsStatusNumberToName } from "genlayer-js/types";
import { CONTRACT_ERRORS, extractContractError } from "../contract/errors";
import type { ChainTransaction } from "./chain";

export type OperationStatus =
  | "awaiting_signature"
  | "submitting"
  | "submission_unknown"
  | "submitted"
  | "pending_decision"
  | "accepted"
  | "finalized"
  | "execution_failed"
  | "undetermined"
  | "canceled"
  | "expired";

export interface Lifecycle {
  status: OperationStatus;
  final: boolean;
  consensusStatus: string | null;
  executionResult: string | null;
  error: { code: string; message: string } | null;
}

const PENDING = new Set([
  "UNINITIALIZED", "PENDING", "ACTIVATED", "PROPOSING", "COMMITTING", "REVEALING", "LEADER_REVEALING",
  "APPEAL_REVEALING", "APPEAL_COMMITTING", "LEADER_TIMEOUT", "VALIDATORS_TIMEOUT",
]);

export function interpretTransaction(tx: ChainTransaction): Lifecycle {
  const statusName =
    tx.statusName ??
    (typeof tx.status === "string" ? tx.status : (transactionsStatusNumberToName as Record<string, string>)[String(tx.status)]);
  const receipts = tx.consensus_data?.leader_receipt;
  const list = (Array.isArray(receipts) ? receipts : receipts ? [receipts] : []) as Record<string, unknown>[];
  // Studio derives txExecutionResult from the leader receipt; do the same when a node omits the field.
  const fromReceipt = { SUCCESS: "FINISHED_WITH_RETURN", ERROR: "FINISHED_WITH_ERROR" }[
    String(list[0]?.execution_result ?? "").toUpperCase()
  ];
  const executionResult =
    tx.txExecutionResultName ??
    (tx.txExecutionResult === undefined
      ? fromReceipt
      : (executionResultNumberToName as Record<string, string>)[String(tx.txExecutionResult)]);
  const base = {
    consensusStatus: statusName ?? null,
    executionResult: executionResult ?? null,
    final: statusName === "FINALIZED",
    error: null,
  };

  if (!statusName || PENDING.has(statusName)) return { ...base, status: "pending_decision" };
  if (statusName === "CANCELED") return { ...base, status: "canceled" };
  if (statusName === "UNDETERMINED") {
    return {
      ...base,
      status: "undetermined",
      error: { code: "NO_CONSENSUS", message: "Validators did not reach consensus. No state was written." },
    };
  }
  if (statusName !== "ACCEPTED" && statusName !== "FINALIZED") return { ...base, status: "pending_decision" };

  if (executionResult === "FINISHED_WITH_RETURN") return { ...base, status: base.final ? "finalized" : "accepted" };
  // Decided, but the execution result is not visible yet: do not guess either way.
  if (!executionResult || executionResult === "NOT_VOTED") return { ...base, status: "pending_decision", final: false };

  const found = extractContractError(...list.flatMap((r) => [r, r.result, r.error, r.genvm_result, (r.genvm_result as { stderr?: unknown })?.stderr]), tx.result);
  return {
    ...base,
    status: "execution_failed",
    error: found
      ? {
          code: found.code,
          message:
            found.source === "LLM_ERROR"
              ? "The leader validator did not produce a valid evaluation. Nothing was saved."
              : (CONTRACT_ERRORS[found.code] ?? "The contract did not accept the operation."),
        }
      : { code: "EXECUTION_ERROR", message: "The contract execution finished with an error." },
  };
}
