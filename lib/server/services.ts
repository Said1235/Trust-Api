import type { Chain } from "../genlayer/chain";
import { createStudioChain } from "../genlayer/studio";
import { openDatabase, type Db } from "./db";
import { loadEnv, type Env } from "./env";

export interface Services {
  env: Env;
  db: Db;
  chain: Chain;
  now: () => number;
}

const holder = globalThis as unknown as { __trustApi?: Services };

export function getServices(): Services {
  if (!holder.__trustApi) {
    const env = loadEnv();
    holder.__trustApi = {
      env,
      db: openDatabase(env.databaseUrl, env.databaseToken),
      chain: createStudioChain({ rpcUrl: env.rpcUrl, contractAddress: env.contractAddress }),
      now: Date.now,
    };
  }
  return holder.__trustApi;
}

/** Tests only. */
export function setServices(services: Services | undefined): void {
  holder.__trustApi = services;
}
