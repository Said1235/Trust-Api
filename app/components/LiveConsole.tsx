"use client";
import { useState } from "react";
import { Code } from "./Code";

const CALLS = [
  ["/v1", "Service and network"],
  ["/v1/policy", "Policy from the contract"],
  ["/v1/health", "Health"],
] as const;

type Result = { path: string; status: number | null; ms: number; body: string };

async function timedGet(path: string): Promise<Result> {
  const start = performance.now();
  const done = (status: number | null, body: string) => ({ path, status, ms: Math.round(performance.now() - start), body });
  try {
    const res = await fetch(path, { cache: "no-store", signal: AbortSignal.timeout(20_000) });
    const raw = await res.text();
    try {
      return done(res.status, JSON.stringify(JSON.parse(raw), null, 2));
    } catch {
      return done(res.status, raw.slice(0, 2000)); // for example a platform error page: show it as received
    }
  } catch {
    return done(null, "The server did not answer. Check that the deployment is running and try again.");
  }
}

/** Real requests to the public read endpoints of this deployment. No key involved. */
export function LiveConsole() {
  const [active, setActive] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result>();

  async function call(path: string) {
    setActive(path);
    setBusy(true);
    setResult(await timedGet(path));
    setBusy(false);
  }

  const ok = !!result?.status && result.status < 400;
  return (
    <div className="live">
      <div>
        <h3>Call this server for real</h3>
        <p className="caption">These three endpoints are public and only read.</p>
        <div className="actions">
          {CALLS.map(([path, label]) => (
            <button key={path} type="button" className="btn" aria-pressed={path === active} disabled={busy} onClick={() => call(path)}>
              <span>{label}</span>
              <code translate="no">GET {path}</code>
            </button>
          ))}
        </div>
      </div>
      <div className="codeblock" aria-live="polite">
        <div className="pane-head">
          {busy ? (
            <span className="status wait">waiting</span>
          ) : result ? (
            <span className={`status${ok ? "" : " fail"}`}>{result.status ?? "no answer"}</span>
          ) : (
            <span>Live response</span>
          )}
          {!busy && result && <span>{result.ms} ms</span>}
        </div>
        {busy ? (
          <div className="response-empty">
            <span className="spinner" />
          </div>
        ) : result ? (
          <Code key={`${result.path}-${result.ms}`} text={result.body} label="Live response" reveal />
        ) : (
          <div className="response-empty">Choose an endpoint to see its answer here.</div>
        )}
      </div>
    </div>
  );
}
