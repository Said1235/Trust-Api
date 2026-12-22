import type { Env } from "./env";

/** One JSON line per event. Callers pass identifiers only: never keys, bodies or review text. */
export function log(env: Env, level: "info" | "error", event: string, fields: Record<string, unknown> = {}): void {
  if (env.logLevel === "silent" || (env.logLevel === "error" && level === "info")) return;
  const line = JSON.stringify({ ts: new Date().toISOString(), level, event, ...fields });
  if (level === "error") console.error(line);
  else console.log(line);
}
