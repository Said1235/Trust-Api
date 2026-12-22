import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Built once at build time: the reference must load even if the database or keys are not configured. */
export const dynamic = "force-static";

function spec() {
  return new Response(readFileSync(join(process.cwd(), "openapi", "openapi.yaml"), "utf8"), {
    headers: { "content-type": "application/yaml; charset=utf-8", "cache-control": "public, max-age=300" },
  });
}

export { spec as GET };
