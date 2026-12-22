# Idempotency

Send `Idempotency-Key` (8 to 128 characters) on `POST /v1/reviews` and on evaluations.

- Same key and same body: the original operation, with `Idempotent-Replayed: true`.
- Same key, different body: `422 idempotency_key_reused`.
- Still running: `409 request_in_progress`, retry after a few seconds.
- Keys are scoped to your API key and kept 24 hours by default.

## Duplicate protection without the header

- A second transaction of the same kind for the same record is refused with `409 operation_in_progress` while one is pending.
- A signed transaction is broadcast once. Submitting the same bytes again returns the operation.
- The transaction id is stored before sending, so a restart or a timeout does not lose it.

After a timeout, **retry the same request**. Never build a new one just because a response did not arrive.
