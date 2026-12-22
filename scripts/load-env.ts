/** Next loads .env files by itself; the CLI scripts need the same values. */
import { existsSync } from "node:fs";

export function loadDotEnv(): void {
  for (const file of [".env.local", ".env"]) if (existsSync(file)) process.loadEnvFile(file);
}
