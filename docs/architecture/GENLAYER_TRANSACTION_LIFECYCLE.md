# Transaction lifecycle

```mermaid
stateDiagram-v2
  [*] --> awaiting_signature
  awaiting_signature --> expired: 1 h
  awaiting_signature --> submitting: valid signature
  submitting --> submitted
  submitting --> awaiting_signature: RPC rejected
  submitting --> submission_unknown: no answer
  submission_unknown --> submitted: found or resent
  submitted --> pending_decision
  pending_decision --> accepted
  pending_decision --> undetermined
  pending_decision --> canceled
  accepted --> finalized
  accepted --> execution_failed
```

Rules (`lib/genlayer/lifecycle.ts`):

- Success = `ACCEPTED` or `FINALIZED` **and** execution `FINISHED_WITH_RETURN`.
- `accepted` is provisional; only `finalized` is durable.
- An EVM receipt is never treated as success.
- When the node omits `txExecutionResult`, it is taken from `consensus_data.leader_receipt[0].execution_result`, as Studio does.
- `result_available` requires reading the record back: matching text hash for a registration, state `EVALUATED` for an evaluation.
- A failed refresh returns the last state with `stale: true`.
