/**
 * Operator CLI for API keys. There is no self-service sign-up: whoever runs the server issues keys.
 *   npm run keys -- create --name "my app" [--scopes reviews:read,reviews:write] [--expires-days 90]
 *                          [--rate-read 120] [--rate-write 20]
 *   npm run keys -- list
 *   npm run keys -- revoke <key id>
 */
import { parseArgs } from "node:util";
import { loadDotEnv } from "./load-env";
import { openDatabase } from "../lib/server/db";
import { loadEnv } from "../lib/server/env";
import { createKey, listKeys, revokeKey, SCOPES, type Scope } from "../lib/server/keys";

loadDotEnv();
const env = loadEnv();
const db = openDatabase(env.databaseUrl, env.databaseToken);
const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    name: { type: "string" },
    scopes: { type: "string" },
    "expires-days": { type: "string" },
    "rate-read": { type: "string" },
    "rate-write": { type: "string" },
  },
});

const fail = (message: string): never => {
  console.error(message);
  process.exit(1);
};
const positive = (v: string | undefined, name: string) => {
  if (v === undefined) return undefined;
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : fail(`--${name} must be a positive integer`);
};

const [command, argument] = positionals;
if (command === "create") {
  if (!values.name) fail("--name is required");
  const scopes = (values.scopes?.split(",") ?? [...SCOPES]) as Scope[];
  const bad = scopes.filter((s) => !SCOPES.includes(s));
  if (bad.length) fail(`Unknown scope: ${bad.join(", ")}. Valid: ${SCOPES.join(", ")}`);
  const days = positive(values["expires-days"], "expires-days");
  const { raw, key } = await createKey(db, env.pepper, {
    name: values.name!,
    environment: env.keyEnvironment,
    scopes,
    expiresAt: days ? new Date(Date.now() + days * 86_400_000) : undefined,
    rateRead: positive(values["rate-read"], "rate-read"),
    rateWrite: positive(values["rate-write"], "rate-write"),
  });
  console.log(`Key id: ${key.id}\nScopes: ${key.scopes.join(", ")}\n\n${raw}\n\nCopy it now: it is not stored and cannot be shown again.`);
} else if (command === "list") {
  console.table(
    (await listKeys(db)).map((k) => ({
      id: k.id,
      prefix: `ta_${k.environment}_${k.id}`,
      name: k.name,
      scopes: k.scopes.join(","),
      created: k.createdAt,
      last_used: k.lastUsedAt ?? "-",
      expires: k.expiresAt ?? "-",
      revoked: k.revokedAt ?? "-",
    })),
  );
} else if (command === "revoke") {
  if (!argument) fail("Usage: npm run keys -- revoke <key id>");
  if (!(await revokeKey(db, argument))) fail("No active key with that id.");
  console.log(`Revoked ${argument}.`);
} else {
  fail("Commands: create, list, revoke");
}
