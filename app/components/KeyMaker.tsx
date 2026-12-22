"use client";

import { useState, type FormEvent } from "react";

type State = { key?: string; base?: string; error?: string; busy?: boolean; copied?: boolean };

/** The key lives only in this component's memory: it is gone when the page is closed. */
export function KeyMaker() {
  const [state, setState] = useState<State>({});

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name") ?? "");
    setState({ busy: true });
    try {
      const res = await fetch("/v1/keys", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      setState(res.ok ? { key: data.key, base: window.location.origin } : { error: data.detail });
    } catch {
      setState({ error: "The server did not answer. Try again." });
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(state.key!);
      setState((s) => ({ ...s, copied: true }));
    } catch {
      setState((s) => ({ ...s, error: "Select the key and copy it by hand." }));
    }
  }

  return (
    <>
      {!state.key && (
        <form className="key-form" onSubmit={create}>
          <label>
            Name for your app (optional)
            <input name="name" maxLength={60} placeholder="my app" />
          </label>
          <button type="submit" className="btn primary" disabled={state.busy}>
            {state.busy ? "Creating…" : "Create API key"}
          </button>
        </form>
      )}
      <div aria-live="polite">
        {state.error && <p className="key-error">{state.error}</p>}
        {state.key && (
          <>
            <h2>Your key</h2>
            <p>Copy it now. It is shown only once.</p>
            <div className="codeblock">
              <pre translate="no">{state.key}</pre>
            </div>
            <button type="button" className="btn" onClick={copy}>{state.copied ? "Copied" : "Copy key"}</button>
            <h2>Test it end to end</h2>
            <p>
              With Node 24, this registers a sample review, has the contract evaluate it and prints the findings. It takes
              about two minutes. A throwaway wallet signs on your computer.
            </p>
            <div className="codeblock">
              <pre translate="no">{`git clone https://github.com/Said1235/Trust-Api.git
cd Trust-Api
npm install
node examples/quickstart.mjs ${state.base} ${state.key}`}</pre>
            </div>
          </>
        )}
      </div>
    </>
  );
}
