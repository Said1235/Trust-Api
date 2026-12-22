/**
 * Client-side mirror of the contract's input validation (ReviewGuard.py, _validate_submission).
 * It is a convenience pre-check ONLY: the contract remains the authority, and a transaction can still
 * revert with [EXPECTED] <CODE>. Lengths are Unicode code points (Python len), not UTF-16 units.
 */
export interface Limits {
  maxReviewChars: number;
  maxReviewBytes: number;
  minSubjectChars: number;
  maxSubjectChars: number;
  maxNonceChars: number;
}

export const DEFAULT_LIMITS: Limits = {
  maxReviewChars: 2000,
  maxReviewBytes: 4000,
  minSubjectChars: 3,
  maxSubjectChars: 120,
  maxNonceChars: 64,
};

const NONCE_RE = /^[A-Za-z0-9_-]+$/;
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
const INVISIBLE = new Set([0x2028, 0x2029, 0x200b, 0x200e, 0x200f, 0x061c, 0x180e, 0x2060, 0x2061, 0x2062, 0x2063, 0x2064, 0xfeff]);

export function charCount(s: string): number {
  let n = 0;
  for (const _ of s) n++;
  return n;
}

export function byteCount(s: string): number {
  return new TextEncoder().encode(s).length;
}

export function hasForbiddenChars(value: string, allowWhitespaceControls: boolean): boolean {
  for (const ch of value) {
    const o = ch.codePointAt(0)!;
    if (o < 32) {
      if (allowWhitespaceControls && (ch === "\n" || ch === "\r" || ch === "\t")) continue;
      return true;
    }
    if (o === 127 || (o >= 0x80 && o <= 0x9f)) return true;
    if ((o >= 0x202a && o <= 0x202e) || (o >= 0x2066 && o <= 0x2069)) return true;
    if (INVISIBLE.has(o) || (o >= 0xe0000 && o <= 0xe007f)) return true;
    if ((o >= 0xfdd0 && o <= 0xfdef) || (o & 0xfffe) === 0xfffe) return true;
  }
  return false;
}

export interface SubmissionInput {
  subject: string;
  nonce: string;
  text: string;
}
export type FieldErrors = Partial<Record<keyof SubmissionInput, string>>;

export function validateSubmission(input: SubmissionInput, limits: Limits = DEFAULT_LIMITS): FieldErrors {
  const errors: FieldErrors = {};
  const { subject, nonce, text } = input;

  if (nonce.length === 0) errors.nonce = "Enter a nonce.";
  else if (charCount(nonce) > limits.maxNonceChars) errors.nonce = `At most ${limits.maxNonceChars} characters.`;
  else if (!NONCE_RE.test(nonce)) errors.nonce = "Only letters, digits, hyphen and underscore.";

  const sl = charCount(subject);
  if (sl < limits.minSubjectChars || sl > limits.maxSubjectChars) {
    errors.subject = `Between ${limits.minSubjectChars} and ${limits.maxSubjectChars} characters.`;
  } else if (subject.trim() === "") errors.subject = "The subject cannot be blank.";
  else if (LONE_SURROGATE.test(subject) || hasForbiddenChars(subject, false)) {
    errors.subject = "Contains disallowed control or invisible characters.";
  }

  const tl = charCount(text);
  if (tl > limits.maxReviewChars) errors.text = `At most ${limits.maxReviewChars} characters (yours has ${tl}).`;
  else if (text.trim() === "") errors.text = "Enter the review text.";
  else if (LONE_SURROGATE.test(text)) errors.text = "The text contains an invalid encoding.";
  else if (byteCount(text) > limits.maxReviewBytes) errors.text = `At most ${limits.maxReviewBytes} UTF-8 bytes (yours has ${byteCount(text)}).`;
  else if (hasForbiddenChars(text, true)) errors.text = "Contains disallowed control, bidirectional or invisible characters.";

  return errors;
}

export function suggestNonce(): string {
  const bytes = new Uint8Array(4);
  globalThis.crypto.getRandomValues(bytes);
  const rand = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `rg-${Date.now().toString(36)}-${rand}`;
}
