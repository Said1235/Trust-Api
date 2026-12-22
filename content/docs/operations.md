# Operations

Writes take as long as consensus takes, so they are tracked as operations. `GET /v1/operations/{operationId}` refreshes from the network.

| Status | Meaning |
|---|---|
| `awaiting_signature` | prepared; expires after one hour |
| `submitting` | being sent |
| `submission_unknown` | no confirmation; poll, or resubmit the same bytes |
| `submitted` | the network has it |
| `pending_decision` | consensus in progress |
| `accepted` | decided and executed, **provisional** |
| `finalized` | durable |
| `execution_failed` | decided, but the contract rejected the call |
| `undetermined` | no consensus; nothing written |
| `canceled` | canceled on the network |
| `expired` | not signed in time |

Success needs two things: status `ACCEPTED` or `FINALIZED` **and** a successful execution result. An accepted transaction can still have failed.

`result_available` turns `true` once the API has read the expected record back. `stale: true` means the network could not be reached and you are seeing the last known state.

`GET /v1/operations` lists your key's operations. Other keys' operations return `404`.

## Contract error codes

On `execution_failed`, `error.code` is the contract's own code, such as `NONCE_USED`, `NOT_OWNER`, `ALREADY_EVALUATED` or `LLM_UNAVAILABLE`.
