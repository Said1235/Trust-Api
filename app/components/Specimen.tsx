"use client";
import { useState } from "react";

/** Illustrative examples. Offsets are computed here the same way the contract reports them (code points). */
const EXAMPLES = [
  {
    label: "Promotional",
    text: "Blends well. Use code SAVE20 at www.example.com before Friday!",
    findings: [["PROMOTIONAL_CONTENT", "Use code SAVE20 at www.example.com"]],
    classification: "SUSPICIOUS_INDICATORS",
  },
  {
    label: "Contradiction and off topic",
    text: "I never opened the box. After a month of daily use it is superb. Also, vote for our club on Saturday.",
    findings: [
      ["INTERNAL_CONTRADICTION", "I never opened the box. After a month of daily use"],
      ["OFF_TOPIC_CONTENT", "vote for our club on Saturday"],
    ],
    classification: "SUSPICIOUS_INDICATORS",
  },
  {
    label: "Nothing flagged",
    text: "The lid is stiff at first, but it crushes ice without trouble and rinses clean in a minute.",
    findings: [],
    classification: "NO_CLEAR_SIGNAL",
  },
];

export function Specimen() {
  const [i, setI] = useState(0);
  const ex = EXAMPLES[i];
  const spans = ex.findings.map(([reason_code, quote]) => {
    const start_offset = Array.from(ex.text.slice(0, ex.text.indexOf(quote))).length;
    return { reason_code, start_offset, end_offset: start_offset + Array.from(quote).length, quote };
  });

  const parts: React.ReactNode[] = [];
  const chars = Array.from(ex.text);
  let at = 0;
  for (const s of spans) {
    parts.push(chars.slice(at, s.start_offset).join(""));
    parts.push(<mark key={s.reason_code}>{chars.slice(s.start_offset, s.end_offset).join("")}</mark>);
    at = s.end_offset;
  }
  parts.push(chars.slice(at).join(""));

  return (
    <>
      <div className="specimen">
        <div className="sheet">
          <div className="tabs" role="group" aria-label="Example review">
            {EXAMPLES.map((e, n) => (
              <button key={e.label} type="button" aria-pressed={n === i} onClick={() => setI(n)}>
                {e.label}
              </button>
            ))}
          </div>
          <p className="review-text" translate="no" key={i}>{parts}</p>
          <div className="margin-note" aria-live="polite">
            {spans.length === 0 ? (
              <p>No indicator found. That is not a certificate that the review is genuine.</p>
            ) : (
              spans.map((s) => (
                <p key={s.reason_code}>
                  <strong>{s.reason_code}</strong>, characters {s.start_offset} to {s.end_offset}
                </p>
              ))
            )}
          </div>
        </div>
        <pre tabIndex={0} aria-label="Example response">
          {`GET /v1/reviews/{reviewId}\n\n` +
            JSON.stringify(
              { state: "EVALUATED", classification: ex.classification, findings: spans, finality: "final" },
              null,
              2,
            )}
        </pre>
      </div>
      <p className="caption">Illustrative example. Live results come from the model each validator runs, and can differ.</p>
    </>
  );
}
