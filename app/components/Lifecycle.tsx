"use client";
import { useState } from "react";

const STATES = [
  ["awaiting_signature", "The transaction is prepared. Nothing has reached the network. You have one hour to sign it."],
  ["submitted", "The network received your signed bytes. No decision yet."],
  ["pending_decision", "Validators are proposing and voting. An evaluation runs their models here."],
  ["accepted", "A majority agreed and execution succeeded. Still provisional: an appeal can change it."],
  ["finalized", "Durable. Read the record with the default finality."],
  ["execution_failed", "A decision was reached but the contract rejected the call. The error code says why."],
  ["undetermined", "Validators did not agree. Nothing was written."],
] as const;

export function Lifecycle() {
  const [i, setI] = useState(0);
  return (
    <>
      <div className="track" role="group" aria-label="Operation states">
        {STATES.map(([name], n) => (
          <button key={name} type="button" aria-pressed={n === i} onClick={() => setI(n)}>
            {name}
          </button>
        ))}
      </div>
      <p className="track-note" aria-live="polite">{STATES[i][1]}</p>
    </>
  );
}
