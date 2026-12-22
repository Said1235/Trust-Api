/** Data for the on-page simulation. Response shapes follow openapi/openapi.yaml (checked by tests). */
export const LANGS = ["cURL", "JavaScript", "Python"] as const;
export type Lang = (typeof LANGS)[number];

export const SAMPLE = {
  owner: "0x1111111111111111111111111111111111111111",
  subject: "Acme blender",
  text: "Blends well. Use code SAVE20 at www.example.com before Friday!",
};
export type Input = typeof SAMPLE;

const OP = "op_4f1c9a2b7d3e8a10c5b2";
const EVAL_OP = "op_9b7e2c14a6f05d3381aa";
const NONCE = "review-48213";
const REVIEW = `${SAMPLE.owner}:${NONCE}`;
const TX = `0x${"7a".repeat(32)}`;
const HASH = "9f2c".repeat(16);

export const NODES = ["Your server", "Trust API", "GenLayer", "Validators"];

export const STEPS = [
  {
    id: "register",
    title: "Register",
    method: "POST",
    path: "/v1/reviews",
    reach: 1,
    status: "201 Created",
    note: "Prepares a transaction. Nothing is on the network yet, and no model runs.",
  },
  {
    id: "submit",
    title: "Sign and submit",
    method: "POST",
    path: `/v1/operations/${OP}/submit`,
    reach: 2,
    status: "202 Accepted",
    note: "You sign on your machine. The API checks the signature and relays it. Your key is never sent.",
  },
  {
    id: "evaluate",
    title: "Evaluate",
    method: "POST",
    path: `/v1/reviews/${REVIEW}/evaluations`,
    reach: 1,
    status: "201 Created",
    note: "A second transaction. Sign and submit it the same way to start the AI evaluation.",
  },
  {
    id: "track",
    title: "Track",
    method: "GET",
    path: `/v1/operations/${EVAL_OP}`,
    reach: 3,
    status: "200 OK",
    note: "Validators evaluate and vote. Poll until the operation is finalized.",
  },
  {
    id: "read",
    title: "Read findings",
    method: "GET",
    path: `/v1/reviews/${REVIEW}`,
    reach: 2,
    status: "200 OK",
    note: "The findings quote the review character for character.",
  },
] as const;
export type StepId = (typeof STEPS)[number]["id"];

export function operation(status: string, type: "register_review" | "evaluate_review", base: string) {
  const id = type === "register_review" ? OP : EVAL_OP;
  const sent = status !== "awaiting_signature";
  const decided = status === "accepted" || status === "finalized";
  return {
    id,
    type,
    review_id: REVIEW,
    status,
    final: status === "finalized",
    result_available: status === "finalized",
    transaction_id: sent ? TX : null,
    consensus_status: decided ? status.toUpperCase() : sent ? "PENDING" : null,
    execution_result: decided ? "FINISHED_WITH_RETURN" : null,
    error: null,
    created_at: "2026-12-22T10:00:00.000Z",
    submitted_at: sent ? "2026-12-22T10:00:12.000Z" : null,
    updated_at: "2026-12-22T10:00:14.000Z",
    expires_at: sent ? null : "2026-12-22T11:00:00.000Z",
    status_url: `${base}/v1/operations/${id}`,
    explorer_url: sent ? `https://explorer-studio.genlayer.com/tx/${TX}` : null,
  };
}

function prepared(type: "register_review" | "evaluate_review", base: string) {
  const op = operation("awaiting_signature", type, base);
  return {
    operation: op,
    unsigned_transaction: {
      type: "legacy",
      chain_id: 61999,
      to: "0x…",
      data: "0x…",
      value: "0",
      nonce: type === "register_review" ? 0 : 1,
      gas: "200000",
      gas_price: "0",
    },
    fee: { deposit_wei: "0", estimate_method: "simulation" },
    next_step: `Sign unsigned_transaction with the owner's key on your side, then POST it to ${op.status_url}/submit.`,
  };
}

export const TRACK_STATES = ["submitted", "pending_decision", "accepted", "finalized"];

export function response(step: StepId, base: string, trackState = "finalized"): Record<string, unknown> {
  if (step === "register") return prepared("register_review", base);
  if (step === "evaluate") return prepared("evaluate_review", base);
  if (step === "submit") return operation("submitted", "register_review", base);
  if (step === "track") return operation(trackState, "evaluate_review", base);
  const quote = "Use code SAVE20 at www.example.com";
  const start = SAMPLE.text.indexOf(quote);
  return {
    id: REVIEW,
    owner: SAMPLE.owner,
    nonce: NONCE,
    subject: SAMPLE.subject,
    text: SAMPLE.text,
    state: "EVALUATED",
    policy_version: "RG-POLICY-1",
    assessment_state: "ASSESSABLE",
    classification: "SUSPICIOUS_INDICATORS",
    findings: [{ reason_code: "PROMOTIONAL_CONTENT", start_offset: start, end_offset: start + quote.length, quote }],
    source_sha256: HASH,
    result_hash: HASH,
    integrity: { source_hash_matches: true, result_hash_matches: true, evidence_matches: true, classification_matches: true },
    finality: "final",
    provisional: false,
    notice: "Indicators are not proof that a review is fake or genuine.",
  };
}

const quoteShell = (s: string) => s.replace(/'/g, "'\\''");
const indent = (json: string, pad: string) => json.replace(/\n/g, `\n${pad}`);

export function request(step: StepId, lang: Lang, base: string, input: Input): string {
  const s = STEPS.find((x) => x.id === step)!;
  const url = `${base}${s.path}`;
  const body = step === "register" ? JSON.stringify(input, null, 2) : step === "submit" ? '{ "signed_transaction": signed }' : "";

  if (lang === "cURL") {
    const lines = [`curl ${s.method === "POST" ? "-X POST " : ""}"${url}"`, `  -H "Authorization: Bearer $TRUST_API_KEY"`];
    if (step === "register") {
      lines.push(`  -H "Content-Type: application/json"`, `  -H "Idempotency-Key: $(uuidgen)"`, `  -d '${quoteShell(body)}'`);
    }
    if (step === "submit") lines.push(`  -H "Content-Type: application/json"`, `  -d "{\\"signed_transaction\\":\\"$SIGNED\\"}"`);
    return lines.join(" \\\n");
  }
  if (lang === "JavaScript") {
    const sign =
      step === "submit"
        ? `// Sign locally with viem. The key stays here.\nconst signed = await account.signTransaction(toViem(unsigned_transaction));\n\n`
        : "";
    const options = [`  headers: { Authorization: \`Bearer \${process.env.TRUST_API_KEY}\`${body ? ', "Content-Type": "application/json"' : ""} },`];
    if (s.method === "POST") options.unshift(`  method: "POST",`);
    if (body) options.push(`  body: JSON.stringify(${indent(body, "  ")}),`);
    return `${sign}const res = await fetch("${url}", {\n${options.join("\n")}\n});\nconst data = await res.json();`;
  }
  const sign =
    step === "submit"
      ? `# Sign locally with eth-account. The key stays here.\nsigned = Account.sign_transaction(to_eth(tx), KEY).raw_transaction\n\n`
      : "";
  const json =
    step === "register"
      ? `\n    json=${indent(body, "    ")},`
      : step === "submit"
        ? `\n    json={"signed_transaction": "0x" + signed.hex()},`
        : "";
  return `${sign}res = requests.${s.method.toLowerCase()}(\n    "${url}",\n    headers={"Authorization": f"Bearer {os.environ['TRUST_API_KEY']}"},${json}\n)\ndata = res.json()`;
}
