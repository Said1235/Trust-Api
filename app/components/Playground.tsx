"use client";
import { useEffect, useRef, useState } from "react";
import { byteCount, charCount, validateSubmission } from "@/lib/contract/validate";
import { Code } from "./Code";
import { CopyButton } from "./CopyButton";
import { LANGS, NODES, request, response, SAMPLE, STEPS, TRACK_STATES, type Lang } from "./flow";

type Phase = "idle" | "sending" | "done";

/** Walks through the real request sequence with example data. It never calls a write endpoint. */
export function Playground({ baseUrl }: { baseUrl: string }) {
  const [i, setI] = useState(0);
  const [lang, setLang] = useState<Lang>("cURL");
  const [input, setInput] = useState(SAMPLE);
  const [phase, setPhase] = useState<Phase>("idle");
  const [hop, setHop] = useState(0);
  const [track, setTrack] = useState(TRACK_STATES[0]);
  const timers = useRef<number[]>([]);

  const step = STEPS[i];
  const errors = validateSubmission({ subject: input.subject, text: input.text, nonce: "auto" });
  const ownerError = /^0x[0-9a-fA-F]{40}$/.test(input.owner) ? "" : "An address is 0x followed by 40 hex characters.";
  const invalid = !!(ownerError || errors.subject || errors.text);
  const code = request(step.id, lang, baseUrl, input);

  const stop = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };
  useEffect(() => stop, []);

  function choose(n: number) {
    stop();
    setI(n);
    setPhase("idle");
    setHop(0);
  }

  function send() {
    stop();
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const later = (ms: number, run: () => void) => timers.current.push(window.setTimeout(run, still ? 0 : ms));
    setPhase("sending");
    setHop(0);
    setTrack(TRACK_STATES[0]);
    for (let n = 1; n <= step.reach; n++) later(n * 450 - 400, () => setHop(n));
    const arrived = step.reach * 450 + 300;
    if (step.id === "track") {
      later(arrived, () => setPhase("done"));
      TRACK_STATES.forEach((state, n) => later(arrived + n * 1400, () => setTrack(state)));
    } else {
      later(arrived, () => {
        setPhase("done");
        setHop(0);
      });
    }
  }

  const voting = step.id === "track" && phase !== "idle" && track !== "accepted" && track !== "finalized";
  const voted = step.id === "track" && !voting && phase === "done";
  const edited = input.text !== SAMPLE.text || input.subject !== SAMPLE.subject || input.owner !== SAMPLE.owner;
  const body = JSON.stringify(response(step.id, baseUrl, track), null, 2);
  const left = (n: number) => `calc(${12.5 + n * 25}%)`;

  return (
    <>
      <div className="flow">
        <ol className="flow-steps" aria-label="Request sequence">
          {STEPS.map((s, n) => (
            <li key={s.id}>
              <button type="button" aria-pressed={n === i} onClick={() => choose(n)}>
                <b>{n + 1}</b>
                {s.title}
              </button>
            </li>
          ))}
        </ol>

        <div className="pipe" aria-hidden="true">
          <ol>
            {NODES.map((name, n) => (
              <li key={name} className={phase !== "idle" && n <= (phase === "done" ? step.reach : hop) ? "on" : ""}>
                {name}
                {n === 3 && (
                  <span className={`voters${voting ? " busy" : voted ? " done" : ""}`}>
                    <i />
                    <i />
                    <i />
                  </span>
                )}
              </li>
            ))}
            {phase === "sending" && <span className="packet" style={{ left: left(hop) }} />}
          </ol>
        </div>
        <p className="flow-note">{step.note}</p>

        <div className="flow-body">
          <div>
            <div className="pane-head">
              <div className="tabs dark" role="group" aria-label="Language">
                {LANGS.map((l) => (
                  <button key={l} type="button" aria-pressed={l === lang} onClick={() => setLang(l)}>
                    {l}
                  </button>
                ))}
              </div>
              <CopyButton text={code} />
            </div>
            <Code key={`${step.id}-${lang}`} text={code} label="Request" reveal />
          </div>
          <div aria-live="polite">
            <div className="pane-head">
              {phase === "done" ? (
                <span className={`status${voting ? " wait" : ""}`}>{step.id === "track" ? track : step.status}</span>
              ) : (
                <span>Simulated response</span>
              )}
              <button type="button" className="send" onClick={send} disabled={invalid || phase === "sending"}>
                {phase === "sending" ? "Sending…" : phase === "done" ? "Send again" : "Send example"}
              </button>
            </div>
            {phase === "done" ? (
              <Code key={`${step.id}-${track}`} text={body} label="Simulated response" reveal />
            ) : (
              <div className="response-empty">
                {phase === "sending" ? <span className="spinner" /> : null}
                <span>{phase === "sending" ? "Following the request" : "Press Send example to watch this request run."}</span>
              </div>
            )}
          </div>
        </div>

        {step.id === "read" && phase === "done" && (
          <div className="flow-result">
            <p className="review-text" translate="no">
              Blends well. <mark>Use code SAVE20 at www.example.com</mark> before Friday!
            </p>
            <p>
              {edited
                ? "This simulated result is for the example review. Nothing on this page analyzes your text."
                : "PROMOTIONAL_CONTENT, characters 13 to 47."}
            </p>
          </div>
        )}
      </div>
      <p className="caption">A simulation with example data. Nothing is sent and nothing is written on the network.</p>

      <details className="flow-edit">
        <summary>Edit the registration request</summary>
        <form onSubmit={(e) => e.preventDefault()}>
          <label className="field">
            Owner address
            <input value={input.owner} onChange={(e) => setInput({ ...input, owner: e.target.value })} aria-invalid={!!ownerError} spellCheck={false} />
            <small className={ownerError ? "bad" : ""}>{ownerError || "The wallet that will sign. It owns the record."}</small>
          </label>
          <label className="field">
            Subject
            <input value={input.subject} onChange={(e) => setInput({ ...input, subject: e.target.value })} aria-invalid={!!errors.subject} />
            <small className={errors.subject ? "bad" : ""}>{errors.subject ?? "What is being reviewed."}</small>
          </label>
          <label className="field wide">
            Review text
            <textarea value={input.text} onChange={(e) => setInput({ ...input, text: e.target.value })} aria-invalid={!!errors.text} />
            <small className={errors.text ? "bad" : ""}>
              {errors.text ?? `${charCount(input.text)} of 2000 characters, ${byteCount(input.text)} of 4000 bytes`}
            </small>
          </label>
        </form>
      </details>
    </>
  );
}
