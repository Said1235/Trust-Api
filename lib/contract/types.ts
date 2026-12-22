export const REASON_CODES = [
  "INTERNAL_CONTRADICTION",
  "PROMOTIONAL_CONTENT",
  "SPAM_LIKE_CONTENT",
  "OFF_TOPIC_CONTENT",
] as const;
export type ReasonCode = (typeof REASON_CODES)[number];

export type Classification = "NO_CLEAR_SIGNAL" | "SUSPICIOUS_INDICATORS" | "INSUFFICIENT_CONTEXT";
export type AssessmentState = "ASSESSABLE" | "INSUFFICIENT";
export type RecordState = "SUBMITTED" | "EVALUATED";

export interface Finding {
  /** Kept as string: a future policy could add codes; unknown codes are shown as such, not hidden. */
  reasonCode: string;
  /** Unicode code-point offsets (Python indexing), NOT UTF-16 units. */
  startOffset: number;
  endOffset: number;
  quote: string;
}

export interface ReviewRecord {
  found: true;
  key: string;
  owner: string;
  nonce: string;
  subject: string;
  text: string;
  sourceSha256: string;
  policyVersion: string;
  state: RecordState;
  assessmentState: AssessmentState | "";
  classification: Classification | "";
  findings: Finding[];
  resultHash: string;
  notice: string;
}

export interface ReviewNotFound {
  found: false;
  key: string;
  notice: string;
}

export type ReviewReadResult = ReviewRecord | ReviewNotFound;

export interface Policy {
  policyVersion: string;
  reasonCodes: string[];
  classifications: string[];
  maxReviewChars: number;
  maxReviewBytes: number;
  maxSubjectChars: number;
  maxNonceChars: number;
  maxFindings: number;
  minQuoteChars: number;
  maxQuoteChars: number;
  notice: string;
}

/** Which chain snapshot a read came from. */
export type Snapshot = "final" | "nonfinal";
