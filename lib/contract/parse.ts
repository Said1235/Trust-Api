import type { Finding, Policy, ReviewReadResult } from "./types";

export class ParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ParseError";
  }
}

/** genlayer-js returns plain objects by default (jsonSafeReturn); this also tolerates Map for robustness. */
function plain(v: unknown): unknown {
  if (v instanceof Map) {
    const o: Record<string, unknown> = {};
    for (const [k, val] of v.entries()) o[String(k)] = plain(val);
    return o;
  }
  if (Array.isArray(v)) return v.map(plain);
  return v;
}

function obj(v: unknown, what: string): Record<string, unknown> {
  if (typeof v !== "object" || v === null || Array.isArray(v)) throw new ParseError(`${what}: expected an object`);
  return v as Record<string, unknown>;
}
function str(o: Record<string, unknown>, k: string, what: string): string {
  const v = o[k];
  if (typeof v !== "string") throw new ParseError(`${what}.${k}: expected text`);
  return v;
}
function int(o: Record<string, unknown>, k: string, what: string): number {
  const v = o[k];
  if (typeof v !== "number" || !Number.isSafeInteger(v)) throw new ParseError(`${what}.${k}: expected a safe integer`);
  return v;
}

const RECORD_STATES = ["SUBMITTED", "EVALUATED"];
const ASSESSMENT = ["", "ASSESSABLE", "INSUFFICIENT"];
const CLASSIFICATIONS = ["", "NO_CLEAR_SIGNAL", "SUSPICIOUS_INDICATORS", "INSUFFICIENT_CONTEXT"];

export function parseReviewResult(raw: unknown): ReviewReadResult {
  const o = obj(plain(raw), "get_review");
  const notice = str(o, "notice", "get_review");
  const key = str(o, "key", "get_review");
  if (typeof o.found !== "boolean") throw new ParseError("get_review.found: expected a boolean");
  if (!o.found) return { found: false, key, notice };

  const state = str(o, "state", "get_review");
  const assessmentState = str(o, "assessment_state", "get_review");
  const classification = str(o, "classification", "get_review");
  if (!RECORD_STATES.includes(state)) throw new ParseError(`get_review.state unknown: ${state}`);
  if (!ASSESSMENT.includes(assessmentState)) throw new ParseError(`get_review.unknown assessment_state: ${assessmentState}`);
  if (!CLASSIFICATIONS.includes(classification)) throw new ParseError(`get_review.unknown classification: ${classification}`);
  if (!Array.isArray(o.findings)) throw new ParseError("get_review.findings: expected a list");

  const findings: Finding[] = o.findings.map((f, i) => {
    const fo = obj(f, `findings[${i}]`);
    return {
      reasonCode: str(fo, "reason_code", `findings[${i}]`),
      startOffset: int(fo, "start_offset", `findings[${i}]`),
      endOffset: int(fo, "end_offset", `findings[${i}]`),
      quote: str(fo, "quote", `findings[${i}]`),
    };
  });

  return {
    found: true,
    key,
    owner: str(o, "owner", "get_review"),
    nonce: str(o, "nonce", "get_review"),
    subject: str(o, "subject", "get_review"),
    text: str(o, "text", "get_review"),
    sourceSha256: str(o, "source_sha256", "get_review"),
    policyVersion: str(o, "policy_version", "get_review"),
    state: state as "SUBMITTED" | "EVALUATED",
    assessmentState: assessmentState as "" | "ASSESSABLE" | "INSUFFICIENT",
    classification: classification as "" | "NO_CLEAR_SIGNAL" | "SUSPICIOUS_INDICATORS" | "INSUFFICIENT_CONTEXT",
    findings,
    resultHash: str(o, "result_hash", "get_review"),
    notice,
  };
}

export function parsePolicy(raw: unknown): Policy {
  const o = obj(plain(raw), "get_policy");
  const list = (k: string): string[] => {
    const v = o[k];
    if (!Array.isArray(v) || v.some((x) => typeof x !== "string")) throw new ParseError(`get_policy.${k}: expected a list of strings`);
    return v as string[];
  };
  return {
    policyVersion: str(o, "policy_version", "get_policy"),
    reasonCodes: list("reason_codes"),
    classifications: list("classifications"),
    maxReviewChars: int(o, "max_review_chars", "get_policy"),
    maxReviewBytes: int(o, "max_review_bytes", "get_policy"),
    maxSubjectChars: int(o, "max_subject_chars", "get_policy"),
    maxNonceChars: int(o, "max_nonce_chars", "get_policy"),
    maxFindings: int(o, "max_findings", "get_policy"),
    minQuoteChars: int(o, "min_quote_chars", "get_policy"),
    maxQuoteChars: int(o, "max_quote_chars", "get_policy"),
    notice: str(o, "notice", "get_policy"),
  };
}
