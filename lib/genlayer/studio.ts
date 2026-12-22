import { createClient } from "genlayer-js";
import { studionet } from "genlayer-js/chains";
import { TransactionHashVariant } from "genlayer-js/types";
import { parsePolicy, parseReviewResult } from "../contract/parse";
import {
  RpcRejected,
  RpcUnavailable,
  type Chain,
  type ChainTransaction,
  type FeePlan,
  type Finality,
  type UnsignedTransaction,
  type WriteMethod,
} from "./chain";

const VARIANT: Record<Finality, TransactionHashVariant> = {
  final: TransactionHashVariant.LATEST_FINAL,
  latest: TransactionHashVariant.LATEST_NONFINAL,
};

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new RpcUnavailable(`GenLayer RPC did not answer within ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** GenLayer Studio through genlayer-js 2.0.0. The server never holds a key: it only reads and relays signed bytes. */
export function createStudioChain(options: { rpcUrl: string; contractAddress: `0x${string}` }): Chain {
  const { rpcUrl, contractAddress: address } = options;
  const reader = createClient({ chain: studionet, endpoint: rpcUrl });
  const consensusAddress = studionet.consensusMainContract!.address as `0x${string}`;

  return {
    chainId: studionet.id,
    consensusAddress,

    async getPolicy() {
      const raw = await withTimeout(
        reader.readContract({ address, functionName: "get_policy", args: [], transactionHashVariant: VARIANT.final }),
        15_000,
      );
      return parsePolicy(raw);
    },

    async getReview(owner, nonce, finality) {
      const raw = await withTimeout(
        reader.readContract({
          address,
          functionName: "get_review",
          args: [owner, nonce],
          transactionHashVariant: VARIANT[finality],
        }),
        15_000,
      );
      const parsed = parseReviewResult(raw);
      if (parsed.found && (parsed.owner.toLowerCase() !== owner.toLowerCase() || parsed.nonce !== nonce)) {
        throw new RpcUnavailable("The contract returned a different record than the one requested.");
      }
      return parsed;
    },

    async estimateFees(method: WriteMethod, args: string[], sender): Promise<FeePlan> {
      let estimate;
      let how: FeePlan["method"] = "simulation";
      try {
        estimate = await withTimeout(
          reader.estimateTransactionFeesForWrite({
            address,
            functionName: method,
            args,
            value: 0n,
            account: { address: sender } as never,
          }),
          60_000,
        );
      } catch {
        how = "default";
        estimate = await withTimeout(reader.estimateTransactionFees(), 15_000);
      }
      return {
        method: how,
        charging: estimate.policy?.enabled ?? true,
        fees: {
          distribution: estimate.distribution,
          feeValue: estimate.feeValue,
          ...(estimate.messageAllocations ? { messageAllocations: estimate.messageAllocations } : {}),
        },
      };
    },

    /**
     * Lets the SDK encode the write exactly as it would for a browser wallet, and captures the
     * eth_sendTransaction request instead of sending it. No protocol encoding is reimplemented here.
     */
    async buildTransaction(method, args, sender, fees, validUntil): Promise<UnsignedTransaction> {
      let captured: Record<string, string> | undefined;
      const stop = new Error("captured");
      const client = createClient({
        chain: studionet,
        endpoint: rpcUrl,
        account: sender,
        provider: {
          request: async ({ method: rpcMethod, params }: { method: string; params?: unknown[] }) => {
            if (rpcMethod === "eth_sendTransaction") captured = params?.[0] as Record<string, string>;
            throw stop;
          },
        } as never,
      });
      try {
        await withTimeout(
          client.writeContract({ address, functionName: method, args, value: 0n, fees: fees as never, validUntil }),
          30_000,
        );
      } catch (error) {
        if (!captured) throw new RpcUnavailable(`Could not prepare the transaction: ${(error as Error).message}`);
      }
      if (!captured?.data || !captured.gasPrice) throw new RpcUnavailable("Could not prepare the transaction.");
      return {
        chainId: studionet.id,
        to: captured.to as `0x${string}`,
        data: captured.data as `0x${string}`,
        value: BigInt(captured.value),
        nonce: Number(BigInt(captured.nonce)),
        gas: BigInt(captured.gas),
        gasPrice: BigInt(captured.gasPrice),
      };
    },

    async broadcast(signed) {
      let body: { result?: string; error?: { code?: number; message?: string } };
      try {
        const res = await fetch(rpcUrl, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_sendRawTransaction", params: [signed] }),
          signal: AbortSignal.timeout(30_000),
        });
        if (res.status === 429) throw new RpcRejected("Rate limited by the GenLayer RPC.", -32005);
        body = (await res.json()) as typeof body;
      } catch (error) {
        if (error instanceof RpcRejected) throw error;
        throw new RpcUnavailable("The GenLayer RPC did not confirm the submission.");
      }
      if (body.error) throw new RpcRejected(body.error.message ?? "rejected", body.error.code);
      if (!body.result) throw new RpcUnavailable("The GenLayer RPC returned no transaction hash.");
      return body.result;
    },

    async getTransaction(hash): Promise<ChainTransaction | null> {
      try {
        const tx = await withTimeout(reader.getTransaction({ hash: hash as never }), 15_000);
        return (tx as ChainTransaction) ?? null;
      } catch (error) {
        const text = `${(error as Error).message} ${(error as { details?: string }).details ?? ""}`;
        if (/not found|could not be found/i.test(text) && !/method/i.test(text)) return null;
        throw new RpcUnavailable("Could not read the transaction from GenLayer.");
      }
    },
  };
}
