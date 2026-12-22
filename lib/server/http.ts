import { randomUUID } from "node:crypto";
import { RpcUnavailable } from "../genlayer/chain";
import { ParseError } from "../contract/parse";
import { ApiError } from "./errors";
import { authenticate, type ApiKey, type Scope } from "./keys";
import { log } from "./log";
import { consume } from "./ratelimit";
import { getServices, type Services } from "./services";

export const MAX_BODY_BYTES = 32 * 1024;

export interface Context {
  req: Request;
  url: URL;
  params: Record<string, string>;
  services: Services;
  requestId: string;
  key: ApiKey | null;
  json: () => Promise<Record<string, unknown>>;
}

export interface Reply {
  status?: number;
  body: unknown;
  headers?: Record<string, string>;
}

interface Options {
  /** route template, used for logs and usage counters (never the raw path) */
  name: string;
  /** null = public; "any" = any valid key */
  auth: Scope | "any" | null;
  bucket: "read" | "write" | "public";
}

export function clientIp(services: Services, req: Request): string {
  if (!services.env.trustProxy) return "direct";
  return req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "direct";
}

async function readJson(req: Request): Promise<Record<string, unknown>> {
  if (!/^application\/json\b/i.test(req.headers.get("content-type") ?? "")) {
    throw new ApiError("unsupported_media_type", "Send Content-Type: application/json.");
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = req.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new ApiError("payload_too_large", `The body limit is ${MAX_BODY_BYTES} bytes.`);
    }
    chunks.push(value);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    throw new ApiError("invalid_request", "The body is not valid UTF-8 JSON.");
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new ApiError("invalid_request", "The body must be a JSON object.");
  }
  return parsed as Record<string, unknown>;
}

function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (error instanceof RpcUnavailable || error instanceof ParseError) {
    return new ApiError("upstream_unavailable", "GenLayer could not serve this request. Try again shortly.", {
      headers: { "Retry-After": "10" },
    });
  }
  // Errors thrown by the SDK for reads are network or contract availability problems.
  const name = (error as Error)?.name ?? "";
  if (/Rpc|Http|ContractFunction|Timeout|CallExecution|Request/i.test(name)) {
    return new ApiError("upstream_unavailable", "GenLayer could not serve this request. Try again shortly.", {
      headers: { "Retry-After": "10" },
    });
  }
  return new ApiError("internal_error", "Something failed on our side. Quote the request id when reporting it.");
}

export function route(options: Options, handler: (ctx: Context) => Promise<Reply>) {
  return async (req: Request, segment?: { params?: Promise<Record<string, string | string[]>> }): Promise<Response> => {
    const started = Date.now();
    const requestId = `req_${randomUUID().replaceAll("-", "")}`;
    let services: Services | undefined;
    let key: ApiKey | null = null;
    let limitHeaders: Record<string, string> = {};
    let reply: Response;

    const send = (status: number, body: unknown, headers: Record<string, string>, type = "application/json") =>
      new Response(typeof body === "string" ? body : JSON.stringify(body), {
        status,
        headers: {
          "content-type": `${type}; charset=utf-8`,
          "x-request-id": requestId,
          "x-content-type-options": "nosniff",
          "cache-control": "no-store",
          ...limitHeaders,
          ...headers,
        },
      });

    try {
      services = getServices();
      const { env, db } = services;
      if (options.auth === null) {
        limitHeaders = await consume(db, `ip:${clientIp(services, req)}`, env.rate.public, services.now());
      } else {
        try {
          key = await authenticate(db, env.pepper, env.keyEnvironment, req.headers.get("authorization"), new Date(services.now()));
        } catch (error) {
          // Only failed attempts are throttled here, so guessing never locks out a valid key.
          await consume(db, `authfail:${clientIp(services, req)}`, env.rate.public, services.now());
          throw error;
        }
        const bucket = options.bucket === "write" ? "write" : "read";
        const limit = (bucket === "write" ? key.rateWrite : key.rateRead) ?? env.rate[bucket];
        limitHeaders = await consume(db, `key:${key.id}:${bucket}`, limit, services.now());
        if (options.auth !== "any" && !key.scopes.includes(options.auth)) {
          throw new ApiError("insufficient_scope", `This endpoint needs the '${options.auth}' scope.`);
        }
      }
      const raw = (await segment?.params) ?? {};
      const params: Record<string, string> = {};
      for (const [k, v] of Object.entries(raw)) {
        try {
          params[k] = decodeURIComponent(Array.isArray(v) ? v.join("/") : v);
        } catch {
          throw new ApiError("invalid_request", "The path is not valid URL encoding.");
        }
      }
      const out = await handler({
        req,
        url: new URL(req.url),
        params,
        services,
        requestId,
        key,
        json: () => readJson(req),
      });
      reply = send(out.status ?? 200, out.body, out.headers ?? {});
    } catch (error) {
      const api = toApiError(error);
      if (api.status >= 500 && services) {
        log(services.env, "error", "request.failed", {
          request_id: requestId,
          route: options.name,
          error: (error as Error)?.name,
          message: (error as Error)?.message?.slice(0, 300),
        });
      } else if (api.status >= 500) {
        console.error(JSON.stringify({ level: "error", event: "config", message: (error as Error).message }));
      }
      const baseUrl = services?.env.publicBaseUrl ?? "";
      reply = send(api.status, api.toProblem(requestId, baseUrl), api.extra.headers ?? {}, "application/problem+json");
    }

    if (services) {
      if (key) {
        try {
          await services.db.run(
            `INSERT INTO usage_daily (api_key_id, day, route, requests, errors) VALUES (?, ?, ?, 1, ?)
             ON CONFLICT (api_key_id, day, route) DO UPDATE SET requests = requests + 1, errors = errors + excluded.errors`,
            key.id,
            new Date(services.now()).toISOString().slice(0, 10),
            options.name,
            reply.status >= 400 ? 1 : 0,
          );
        } catch (error) {
          // Accounting must never turn a served request into a failure.
          log(services.env, "error", "usage.failed", { request_id: requestId, error: (error as Error).name });
        }
      }
      log(services.env, "info", "request", {
        request_id: requestId,
        route: options.name,
        method: req.method,
        status: reply.status,
        duration_ms: Date.now() - started,
        key_id: key?.id ?? null,
      });
    }
    return reply;
  };
}
