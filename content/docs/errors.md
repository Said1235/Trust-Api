# Errors

Errors use `application/problem+json` (RFC 9457):

```json
{
  "type": "http://localhost:3000/docs/errors#validation_failed",
  "title": "Validation failed",
  "status": 422,
  "code": "validation_failed",
  "detail": "The request body is not valid.",
  "request_id": "req_...",
  "errors": [{ "field": "owner", "message": "Not a valid address." }]
}
```

Match on `code`. Retry `429`, `503` and `request_in_progress` after `Retry-After`. Do not retry other `4xx` unchanged.

### missing_api_key
401. No `Authorization` header.

### invalid_api_key
401. Malformed, unknown, or from another environment.

### revoked_api_key
401. The key was revoked.

### expired_api_key
401. The key passed its expiry date.

### insufficient_scope
403. The key lacks the required scope.

### invalid_request
400. Unreadable JSON, path, cursor or header.

### validation_failed
422. A field broke a rule; see `errors`.

### unsupported_media_type
415. Send `application/json`.

### payload_too_large
413. The body limit is 32 KB.

### not_found
404. No such endpoint.

### review_not_found
404. No record for that owner and nonce, or not finalized yet.

### operation_not_found
404. No such operation for your key.

### nonce_already_used
409. Choose another nonce.

### already_evaluated
409. Evaluated records are immutable.

### operation_in_progress
409. A transaction for this record is still pending.

### request_in_progress
409. The first request with this `Idempotency-Key` is still running.

### operation_not_submittable
409. It already has a different transaction, or can no longer be rebuilt.

### operation_expired
409. Prepare it again.

### idempotency_key_reused
422. Same key, different request.

### signature_mismatch
422. Wrong signer, or a protected field changed.

### transaction_rejected
422. The network refused it, for example a wrong account nonce.

### rate_limit_exceeded
429. Wait for `Retry-After`.

### upstream_unavailable
503. GenLayer could not be reached.

### internal_error
500. Report the `request_id`.
