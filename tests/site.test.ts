import { existsSync, readdirSync, readFileSync } from "node:fs";
import Ajv2020 from "ajv/dist/2020";
import addFormats from "ajv-formats";
import { parse } from "yaml";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LANGS, request, response, SAMPLE, STEPS, TRACK_STATES } from "../app/components/flow";
import { Specimen } from "../app/components/Specimen";
import { DOCS } from "../app/docs/pages";

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9_ -]/g, "").trim().replace(/ +/g, "-");
const headings = (slug: string) =>
  [...readFileSync(`content/docs/${slug}.md`, "utf8").matchAll(/^#{1,3} (.+)$/gm)].map((m) => slugify(m[1]));

function resolves(href: string) {
  const [path, anchor] = href.split("#");
  if (path === "/") return !anchor || readFileSync("app/page.tsx", "utf8").includes(`id="${anchor}"`);
  if (path === "/reference" || path === "/keys") return existsSync(`app${path}/page.tsx`);
  const slug = path === "/docs" ? "introduction" : /^\/docs\/([a-z-]+)$/.exec(path)?.[1];
  if (!slug || !DOCS.some(([s]) => s === slug)) return false;
  return !anchor || headings(slug).includes(anchor);
}

describe("site", () => {
  it("has no dead internal links", () => {
    const files = [
      ...readdirSync("content/docs").map((f) => `content/docs/${f}`),
      "app/page.tsx",
      "app/components/Chrome.tsx",
    ];
    const links = files.flatMap((f) =>
      [...readFileSync(f, "utf8").matchAll(/\]\((\/[^)\s]*)\)|href="(\/[^"]*)"|\["(\/[^"]*)",/g)].map((m) => m[1] ?? m[2] ?? m[3]),
    );
    expect(links.length).toBeGreaterThan(15);
    expect(links.filter((l) => !resolves(l))).toEqual([]);
  });

  it("highlights exactly the quoted evidence and labels the example as illustrative", () => {
    const html = renderToStaticMarkup(createElement(Specimen));
    expect(html).toContain("<mark>Use code SAVE20 at www.example.com</mark>");
    expect(html).toContain("characters 13 to 47");
    expect(html).toContain("Illustrative example");
  });
});

describe("request simulation", () => {
  const spec = parse(readFileSync("openapi/openapi.yaml", "utf8"));
  const ajv = new Ajv2020({ strict: false });
  addFormats(ajv);
  ajv.addSchema(spec, "spec");
  const schemas = { register: "Prepared", submit: "Operation", evaluate: "Prepared", track: "Operation", read: "Review" };

  it("shows responses shaped like the real API", () => {
    for (const { id } of STEPS) {
      for (const state of TRACK_STATES) {
        const check = ajv.getSchema(`spec#/components/schemas/${schemas[id]}`)!;
        const body = response(id, "https://example.com", state);
        // The unsigned transaction uses elided placeholders for its address and calldata.
        if ("unsigned_transaction" in body) Object.assign(body.unsigned_transaction as object, { to: SAMPLE.owner, data: "0x00" });
        expect(check(body), `${id} ${state}: ${JSON.stringify(check.errors)}`).toBe(true);
      }
    }
  });

  it("only documents paths that exist in the API definition", () => {
    for (const { method, path } of STEPS) {
      const found = Object.entries(spec.paths as Record<string, object>).some(
        ([template, item]) => new RegExp(`^${template.replace(/\{\w+\}/g, "[^/]+")}$`).test(path) && method.toLowerCase() in item,
      );
      expect(found, `${method} ${path}`).toBe(true);
    }
  });

  it("builds a snippet per step and language without any key value", () => {
    for (const { id } of STEPS) {
      for (const lang of LANGS) {
        const text = request(id, lang, "https://example.com", SAMPLE);
        expect(text).toContain("https://example.com/v1/");
        expect(text).toContain("TRUST_API_KEY");
        expect(text).not.toMatch(/ta_(test|live)_/);
      }
    }
  });
});
