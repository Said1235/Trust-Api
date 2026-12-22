import type { Policy, ReviewReadResult } from "../contract/types";

export type Finality = "final" | "latest";
export type WriteMethod = "submit_review" | "evaluate_review";

export interface FeePlan {
  /** passed back to the SDK unchanged; contains bigints */
  fees: { distribution: unknown; feeValue: bigint; messageAllocations?: unknown[] };
  /** "simulation": priced by simulating this call; "default": network defaults because simulation failed */
  method: "simulation" | "default";
  charging: boolean;
}

export interface UnsignedTransaction {
  chainId: number;
  to: `0x${string}`;
  data: `0x${string}`;
  value: bigint;
  nonce: number;
  gas: bigint;
  gasPrice: bigint;
}

export interface ChainTransaction {
  status?: string | number;
  statusName?: string;
  txExecutionResult?: number | string;
  txExecutionResultName?: string;
  resultName?: string;
  result?: unknown;
  data?: unknown;
  consensus_data?: { leader_receipt?: unknown };
}

/** The only door to GenLayer. Exactly the four contract methods that exist are reachable through it. */
export interface Chain {
  readonly chainId: number;
  readonly consensusAddress: `0x${string}`;
  getPolicy(): Promise<Policy>;
  getReview(owner: `0x${string}`, nonce: string, finality: Finality): Promise<ReviewReadResult>;
  estimateFees(method: WriteMethod, args: string[], sender: `0x${string}`): Promise<FeePlan>;
  buildTransaction(
    method: WriteMethod,
    args: string[],
    sender: `0x${string}`,
    fees: FeePlan["fees"],
    validUntil: bigint,
  ): Promise<UnsignedTransaction>;
  /** Sends an already-signed transaction. Throws RpcRejected (definitive) or RpcUnavailable (unknown outcome). */
  broadcast(signed: `0x${string}`): Promise<string>;
  /** null when the network does not know the hash. */
  getTransaction(hash: string): Promise<ChainTransaction | null>;
}

export class RpcRejected extends Error {
  constructor(
    message: string,
    readonly code?: number,
  ) {
    super(message);
  }
}
export class RpcUnavailable extends Error {}
