import { getAddress, isAddress } from "viem";

export interface Env {
  environment: "development" | "production";
  keyEnvironment: "test" | "live";
  pepper: string;
  databaseUrl: string;
  databaseToken: string | undefined;
  rpcUrl: string;
  contractAddress: `0x${string}`;
  explorerUrl: string;
  publicBaseUrl: string;
  allowedOrigins: string[];
  trustProxy: boolean;
  rate: { read: number; write: number; public: number };
  idempotencyTtlSeconds: number;
  logLevel: "info" | "error" | "silent";
  selfServeKeys: boolean;
}

export const STUDIO_CHAIN_ID = 61999;
export const DEFAULT_CONTRACT = "0x4D0B31a274A3B2Aa24D6C9618372dE2d8Be84C09";
export const DEFAULT_RPC = "https://studio.genlayer.com/api";
export const DEFAULT_EXPLORER = "https://explorer-studio.genlayer.com";

export class ConfigError extends Error {}

function httpUrl(name: string, raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ConfigError(`${name} is not a valid URL.`);
  }
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !(local && url.protocol === "http:")) {
    throw new ConfigError(`${name} must use https (http is allowed for localhost only).`);
  }
  return raw.replace(/\/+$/, "");
}

function positive(name: string, raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw === "") return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) throw new ConfigError(`${name} must be a positive integer.`);
  return n;
}

type Source = Record<string, string | undefined>;

/** PUBLIC_BASE_URL wins; on Vercel it is derived from the system variables. */
export function publicBaseUrl(source: Source = process.env): string {
  const vercelHost = source.VERCEL_ENV === "production" ? source.VERCEL_PROJECT_PRODUCTION_URL : source.VERCEL_URL;
  const raw = source.PUBLIC_BASE_URL || (vercelHost ? `https://${vercelHost}` : "http://localhost:3000");
  return httpUrl("PUBLIC_BASE_URL", raw);
}

export function loadEnv(source: Source = process.env): Env {
  const onVercel = !!source.VERCEL;
  const remoteDatabase = !!source.TURSO_DATABASE_URL && !source.TURSO_DATABASE_URL.startsWith("file:");
  // A shared (remote) database means a real deployment, so the key CLI and the server agree on ta_live_.
  const environment = source.TRUST_API_ENV || (onVercel || remoteDatabase ? "production" : "development");
  if (environment !== "development" && environment !== "production") {
    throw new ConfigError("TRUST_API_ENV must be 'development' or 'production'.");
  }
  const pepper = source.API_KEY_PEPPER ?? "";
  if (pepper.length < 32) {
    throw new ConfigError("API_KEY_PEPPER is required (32+ random characters). Generate one with: openssl rand -hex 32");
  }
  const databaseUrl =
    source.TURSO_DATABASE_URL || (environment === "development" && !onVercel ? "file:./data/trust-api.db" : "");
  if (!databaseUrl) throw new ConfigError("TURSO_DATABASE_URL is required in production.");
  if (onVercel && databaseUrl.startsWith("file:")) {
    throw new ConfigError("A file database does not persist on Vercel. Use a Turso database.");
  }
  if (remoteDatabase && !source.TURSO_AUTH_TOKEN) throw new ConfigError("TURSO_AUTH_TOKEN is required.");

  const chain = source.GENLAYER_CHAIN_ID;
  if (chain && Number(chain) !== STUDIO_CHAIN_ID) {
    throw new ConfigError(`GENLAYER_CHAIN_ID=${chain}: this build supports GenLayer Studio (${STUDIO_CHAIN_ID}) only.`);
  }
  const address = source.CONTRACT_ADDRESS || DEFAULT_CONTRACT;
  if (!isAddress(address, { strict: false })) throw new ConfigError("CONTRACT_ADDRESS is not a valid address.");

  const logLevel = source.LOG_LEVEL ?? "info";
  if (logLevel !== "info" && logLevel !== "error" && logLevel !== "silent") {
    throw new ConfigError("LOG_LEVEL must be info, error or silent.");
  }

  return {
    environment,
    keyEnvironment: environment === "production" ? "live" : "test",
    pepper,
    databaseUrl,
    databaseToken: source.TURSO_AUTH_TOKEN || undefined,
    rpcUrl: httpUrl("GENLAYER_RPC_URL", source.GENLAYER_RPC_URL || DEFAULT_RPC),
    contractAddress: getAddress(address),
    explorerUrl: httpUrl("GENLAYER_EXPLORER_URL", source.GENLAYER_EXPLORER_URL || DEFAULT_EXPLORER),
    publicBaseUrl: publicBaseUrl(source),
    allowedOrigins: (source.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean),
    // Vercel overwrites X-Forwarded-For with the client address, so it can be trusted there.
    trustProxy: onVercel || source.TRUST_PROXY === "true",
    rate: {
      read: positive("RATE_LIMIT_READ_PER_MINUTE", source.RATE_LIMIT_READ_PER_MINUTE, 60),
      write: positive("RATE_LIMIT_WRITE_PER_MINUTE", source.RATE_LIMIT_WRITE_PER_MINUTE, 10),
      public: positive("RATE_LIMIT_PUBLIC_PER_MINUTE", source.RATE_LIMIT_PUBLIC_PER_MINUTE, 30),
    },
    idempotencyTtlSeconds: positive("IDEMPOTENCY_TTL_SECONDS", source.IDEMPOTENCY_TTL_SECONDS, 86_400),
    logLevel,
    selfServeKeys: source.SELF_SERVE_KEYS !== "false",
  };
}
