import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { createClient, type Client, type InValue } from "@libsql/client";
import { MIGRATIONS } from "./migrations";

export type Row = Record<string, unknown>;

/** The few operations the server needs. Every statement is atomic on its own. */
export interface Db {
  get(sql: string, ...args: InValue[]): Promise<Row | undefined>;
  all(sql: string, ...args: InValue[]): Promise<Row[]>;
  run(sql: string, ...args: InValue[]): Promise<{ changes: number }>;
  close(): void;
}

async function migrate(client: Client) {
  await client.execute("CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)");
  const applied = async (name: string) =>
    (await client.execute({ sql: "SELECT 1 FROM schema_migrations WHERE name = ?", args: [name] })).rows.length > 0;
  for (const { name, statements } of MIGRATIONS) {
    if (await applied(name)) continue;
    try {
      // One transaction: the schema and its record are written together or not at all.
      await client.batch(
        [...statements, { sql: "INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)", args: [name, new Date().toISOString()] }],
        "write",
      );
    } catch (error) {
      if (!(await applied(name))) throw error; // otherwise another instance applied it first
    }
  }
}

/** url: libsql://... (Turso) or file:path (local development). Migrations run before the first statement. */
export function openDatabase(url: string, authToken?: string): Db {
  if (url.startsWith("file:")) mkdirSync(dirname(url.slice("file:".length)), { recursive: true });
  const client = createClient({ url, authToken, intMode: "number" });
  let ready: Promise<void> | undefined;
  const execute = async (sql: string, args: InValue[]) => {
    ready ??= migrate(client).catch((error) => {
      ready = undefined; // try again on the next request
      throw error;
    });
    await ready;
    return client.execute({ sql, args });
  };
  return {
    async get(sql, ...args) {
      return (await execute(sql, args)).rows[0] as Row | undefined;
    },
    async all(sql, ...args) {
      return (await execute(sql, args)).rows as unknown as Row[];
    },
    async run(sql, ...args) {
      return { changes: (await execute(sql, args)).rowsAffected };
    },
    close: () => client.close(),
  };
}
