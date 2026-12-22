"use client";
import { useState } from "react";
import { byteCount, charCount, validateSubmission } from "@/lib/contract/validate";
import { CopyButton } from "./CopyButton";

const LANGS = ["cURL", "JavaScript", "Python"] as const;

function snippet(lang: (typeof LANGS)[number], base: string, body: Record<string, string>) {
  const json = JSON.stringify(body, null, 2);
  if (lang === "cURL") {
    return `curl -X POST ${base}/v1/reviews \\
  -H "Authorization: Bearer $TRUST_API_KEY" \\
  -H "Content-Type: application/json" \\
  -H "Idempotency-Key: $(uuidgen)" \\
  -d '${json.replace(/'/g, "'\\''")}'`;
  }
  if (lang === "JavaScript") {
    return `const res = await fetch("${base}/v1/reviews", {
  method: "POST",
  headers: {
    Authorization: \`Bearer \${process.env.TRUST_API_KEY}\`,
    "Content-Type": "application/json",
    "Idempotency-Key": crypto.randomUUID(),
  },
  body: JSON.stringify(${json.replace(/\n/g, "\n  ")}),
});
const { operation, unsigned_transaction } = await res.json();`;
  }
  return `import os, uuid, requests

res = requests.post(
    "${base}/v1/reviews",
    headers={
        "Authorization": f"Bearer {os.environ['TRUST_API_KEY']}",
        "Idempotency-Key": str(uuid.uuid4()),
    },
    json=${json.replace(/\n/g, "\n    ")},
)
prepared = res.json()`;
}

export function Playground({ baseUrl }: { baseUrl: string }) {
  const [lang, setLang] = useState<(typeof LANGS)[number]>("cURL");
  const [owner, setOwner] = useState("0x1111111111111111111111111111111111111111");
  const [subject, setSubject] = useState("Acme blender");
  const [text, setText] = useState("Blends well. Use code SAVE20 at www.example.com before Friday!");
  const [live, setLive] = useState<string>("");

  const errors = validateSubmission({ subject, text, nonce: "auto" });
  const ownerError = /^0x[0-9a-fA-F]{40}$/.test(owner) ? "" : "An address is 0x followed by 40 hex characters.";
  const code = snippet(lang, baseUrl, { owner, subject, text });

  async function read(path: string) {
    setLive(`GET ${path}\n\nLoading…`);
    try {
      const res = await fetch(path, { cache: "no-store" });
      setLive(`GET ${path}\nHTTP ${res.status}\n\n${JSON.stringify(await res.json(), null, 2)}`);
    } catch {
      setLive(`GET ${path}\n\nThe server did not answer. Check that it is running and try again.`);
    }
  }

  return (
    <>
      <div className="builder">
        <form onSubmit={(e) => e.preventDefault()}>
          <label className="field">
            Owner address
            <input value={owner} onChange={(e) => setOwner(e.target.value)} aria-invalid={!!ownerError} spellCheck={false} />
            <small className={ownerError ? "bad" : ""}>{ownerError || "The wallet that will sign. It owns the record."}</small>
          </label>
          <label className="field">
            Subject
            <input value={subject} onChange={(e) => setSubject(e.target.value)} aria-invalid={!!errors.subject} />
            {errors.subject && <small className="bad">{errors.subject}</small>}
          </label>
          <label className="field">
            Review text
            <textarea value={text} onChange={(e) => setText(e.target.value)} aria-invalid={!!errors.text} />
            <small className={errors.text ? "bad" : ""}>
              {errors.text ?? `${charCount(text)} of 2000 characters, ${byteCount(text)} of 4000 bytes`}
            </small>
          </label>
          <p className="caption">
            This builds a request and checks it against the contract&apos;s limits. Nothing is sent: a public page never
            submits a transaction.
          </p>
        </form>
        <div className="codeblock">
          <header>
            <div className="tabs" role="group" aria-label="Language">
              {LANGS.map((l) => (
                <button key={l} type="button" aria-pressed={l === lang} onClick={() => setLang(l)}>
                  {l}
                </button>
              ))}
            </div>
            <CopyButton text={code} />
          </header>
          <pre tabIndex={0}>{code}</pre>
        </div>
      </div>
      <div className="actions">
        <button type="button" className="btn" onClick={() => read("/v1/policy")}>Read the live policy</button>
        <button type="button" className="btn" onClick={() => read("/v1/health")}>Check service health</button>
      </div>
      {live && (
        <div className="codeblock" style={{ marginTop: 16 }} aria-live="polite">
          <pre tabIndex={0}>{live}</pre>
        </div>
      )}
    </>
  );
}
