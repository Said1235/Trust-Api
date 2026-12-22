import { NextResponse, type NextRequest } from "next/server";

/** CORS for /v1. Closed by default: only origins listed in ALLOWED_ORIGINS get CORS headers. */
export function proxy(req: NextRequest) {
  const allowed = (process.env.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const origin = req.headers.get("origin");
  const ok = origin !== null && allowed.includes(origin);
  const cors: Record<string, string> = ok
    ? {
        "access-control-allow-origin": origin,
        "access-control-expose-headers": "x-request-id, location, retry-after, ratelimit-limit, ratelimit-remaining, ratelimit-reset, idempotent-replayed",
        vary: "Origin",
      }
    : {};
  if (req.method === "OPTIONS") {
    return new NextResponse(null, {
      status: 204,
      headers: ok
        ? {
            ...cors,
            "access-control-allow-methods": "GET, POST",
            "access-control-allow-headers": "authorization, content-type, idempotency-key",
            "access-control-max-age": "600",
          }
        : {},
    });
  }
  const res = NextResponse.next();
  for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
  return res;
}

export const config = { matcher: ["/v1", "/v1/:path*"] };
