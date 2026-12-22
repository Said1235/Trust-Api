import { sha256 } from "viem";
import type { Finding, ReviewRecord } from "./types";

/** SHA-256 hex (no 0x) over the UTF-8 bytes of `text`, same as the contract's _sha256_hex. */
export function sha256Hex(text: string): string {
  return sha256(new TextEncoder().encode(text)).slice(2);
}

/** Python json.dumps(sort_keys=True, separators=(",",":"), ensure_ascii=True) for plain JSON values. */
export function canonicalJson(value: unknown): string {
  if (value === null) return "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") {
    if (!Number.isInteger(value)) throw new Error("canonicalJson: only integers are supported");
    return String(value);
  }
  if (typeof value === "string") return pyString(value);
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  if (typeof value === "object") {
    const o = value as Record<string, unknown>;
    return "{" + Object.keys(o).sort().map((k) => pyString(k) + ":" + canonicalJson(o[k])).join(",") + "}";
  }
  throw new Error("canonicalJson: unsupported value");
}

function pyString(s: string): string {
  let out = '"';
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c === 0x22) out += '\\"';
    else if (c === 0x5c) out += "\\\\";
    else if (c === 0x0a) out += "\\n";
    else if (c === 0x0d) out += "\\r";
    else if (c === 0x09) out += "\\t";
    else if (c === 0x08) out += "\\b";
    else if (c === 0x0c) out += "\\f";
    else if (c >= 0x20 && c <= 0x7e) out += s[i];
    else out += "\\u" + c.toString(16).padStart(4, "0"); // astral chars → two escaped surrogates, as Python does
  }
  return out + '"';
}

export function deriveClassification(assessmentState: string, findingCount: number) {
  if (assessmentState === "INSUFFICIENT") return "INSUFFICIENT_CONTEXT";
  return findingCount > 0 ? "SUSPICIOUS_INDICATORS" : "NO_CLEAR_SIGNAL";
}

/** Code-point index of the first occurrence of `quote` in `text`, or -1 (Python text.find). */
export function findFirstCodePointIndex(text: string, quote: string): number {
  const idx = text.indexOf(quote);
  if (idx < 0) return -1;
  let n = 0;
  for (const _ of text.slice(0, idx)) n++;
  return n;
}

export interface Segment {
  text: string;
  /** indices into the findings array that cover this segment (can overlap) */
  covers: number[];
  /** findings whose span ends exactly at the end of this segment (footnote anchors) */
  endsOf: number[];
}

export interface EvidenceLayout {
  segments: Segment[];
  /** indices of findings whose quote is NOT the exact text at its offsets, or are out of range */
  unverified: number[];
}

/** Splits `text` into segments by finding spans, using code-point offsets. Handles overlaps. */
export function buildEvidenceLayout(text: string, findings: Finding[]): EvidenceLayout {
  const cps = Array.from(text);
  const verified: number[] = [];
  const unverified: number[] = [];
  findings.forEach((f, i) => {
    const ok =
      Number.isSafeInteger(f.startOffset) &&
      Number.isSafeInteger(f.endOffset) &&
      f.startOffset >= 0 &&
      f.endOffset > f.startOffset &&
      f.endOffset <= cps.length &&
      cps.slice(f.startOffset, f.endOffset).join("") === f.quote;
    (ok ? verified : unverified).push(i);
  });

  const bounds = new Set<number>([0, cps.length]);
  for (const i of verified) {
    bounds.add(findings[i].startOffset);
    bounds.add(findings[i].endOffset);
  }
  const sorted = [...bounds].sort((a, b) => a - b);
  const segments: Segment[] = [];
  for (let k = 0; k < sorted.length - 1; k++) {
    const a = sorted[k];
    const b = sorted[k + 1];
    if (b <= a) continue;
    segments.push({
      text: cps.slice(a, b).join(""),
      covers: verified.filter((i) => findings[i].startOffset <= a && findings[i].endOffset >= b),
      endsOf: verified.filter((i) => findings[i].endOffset === b),
    });
  }
  return { segments, unverified };
}

export interface IntegrityReport {
  /** SHA-256 of the returned text equals the committed source_sha256 */
  sourceHash: boolean;
  /** null when the record is not evaluated (nothing to verify yet) */
  resultHash: boolean | null;
  classification: boolean | null;
  /** every finding is an exact, first-occurrence substring at its offsets */
  evidence: boolean | null;
  ok: boolean;
}

/** Re-verifies, in the browser, what the contract's get_review already re-verifies on-chain. */
export function verifyRecordIntegrity(r: ReviewRecord): IntegrityReport {
  const sourceHash = sha256Hex(r.text) === r.sourceSha256;
  if (r.state !== "EVALUATED") {
    return { sourceHash, resultHash: null, classification: null, evidence: null, ok: sourceHash };
  }
  let evidence = true;
  for (const f of r.findings) {
    const exact = Array.from(r.text).slice(f.startOffset, f.endOffset).join("") === f.quote;
    if (!exact || findFirstCodePointIndex(r.text, f.quote) !== f.startOffset) evidence = false;
  }
  let resultHash = false;
  try {
    const canon = {
      assessment_state: r.assessmentState,
      findings: r.findings.map((f) => ({
        reason_code: f.reasonCode,
        start_offset: f.startOffset,
        end_offset: f.endOffset,
        quote: f.quote,
      })),
      source_sha256: sha256Hex(r.text),
      policy_version: r.policyVersion,
    };
    resultHash = sha256Hex(canonicalJson(canon)) === r.resultHash;
  } catch {
    resultHash = false;
  }
  const classification = deriveClassification(r.assessmentState, r.findings.length) === r.classification;
  return { sourceHash, resultHash, classification, evidence, ok: sourceHash && resultHash && classification && evidence };
}
