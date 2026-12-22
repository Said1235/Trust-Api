# Register a review

`POST /v1/reviews`, scope `reviews:write`.

| Field | Required | Rules |
|---|---|---|
| `owner` | yes | address that will sign |
| `subject` | yes | 3 to 120 characters |
| `text` | yes | 1 to 2000 characters and at most 4000 UTF-8 bytes |
| `nonce` | no | 1 to 64 of `A-Z a-z 0-9 _ -`, generated if omitted, unique per owner forever |

Control, bidirectional and invisible characters are rejected. Lengths count Unicode code points. Unknown fields are rejected.

The record id is `owner:nonce`. That pair is also how you look up a dossier: there is no search or listing across records.

Registration is deterministic. **It does not run any model.** Ask for that with an [evaluation](/docs/evaluation).

## Response

`201` with `operation`, `source_sha256`, `unsigned_transaction`, `fee` and `next_step`. Nothing is on the network until you [sign and submit](/docs/signing).

## Errors

`validation_failed` (422), `nonce_already_used` (409), `operation_in_progress` (409), `upstream_unavailable` (503).

The API does not store the review text. The network does, publicly and permanently.
