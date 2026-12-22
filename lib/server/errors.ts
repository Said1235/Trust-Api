/** RFC 9457 problem details. `code` is the stable machine-readable identifier. */
export const ERRORS = {
  missing_api_key: [401, "API key required"],
  invalid_api_key: [401, "Invalid API key"],
  revoked_api_key: [401, "API key revoked"],
  expired_api_key: [401, "API key expired"],
  insufficient_scope: [403, "Insufficient scope"],
  invalid_request: [400, "Invalid request"],
  validation_failed: [422, "Validation failed"],
  unsupported_media_type: [415, "Unsupported media type"],
  payload_too_large: [413, "Request body too large"],
  not_found: [404, "Not found"],
  review_not_found: [404, "Review not found"],
  operation_not_found: [404, "Operation not found"],
  nonce_already_used: [409, "Nonce already used"],
  already_evaluated: [409, "Review already evaluated"],
  operation_in_progress: [409, "An operation is already in progress"],
  request_in_progress: [409, "Request still being processed"],
  operation_not_submittable: [409, "Operation cannot be submitted"],
  operation_expired: [409, "Prepared transaction expired"],
  idempotency_key_reused: [422, "Idempotency key reused with a different request"],
  signature_mismatch: [422, "Signed transaction does not match the prepared operation"],
  transaction_rejected: [422, "The network rejected the transaction"],
  rate_limit_exceeded: [429, "Rate limit exceeded"],
  upstream_unavailable: [503, "GenLayer network unavailable"],
  internal_error: [500, "Internal error"],
} as const satisfies Record<string, readonly [number, string]>;

export type ErrorCode = keyof typeof ERRORS;

export class ApiError extends Error {
  readonly status: number;
  constructor(
    readonly code: ErrorCode,
    readonly detail: string,
    readonly extra: { errors?: { field: string; message: string }[]; headers?: Record<string, string>; operationId?: string } = {},
  ) {
    super(detail);
    this.status = ERRORS[code][0];
  }

  toProblem(requestId: string, baseUrl: string) {
    return {
      type: `${baseUrl}/docs/errors#${this.code}`,
      title: ERRORS[this.code][1],
      status: this.status,
      code: this.code,
      detail: this.detail,
      request_id: requestId,
      ...(this.extra.errors ? { errors: this.extra.errors } : {}),
      ...(this.extra.operationId ? { operation_id: this.extra.operationId } : {}),
    };
  }
}
