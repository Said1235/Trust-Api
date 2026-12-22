import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Specimen } from "../app/components/Specimen";
import { DOCS } from "../app/docs/pages";

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9_ -]/g, "").trim().replace(/ +/g, "-");
const headings = (slug: string) =>
  [...readFileSync(`content/docs/${slug}.md`, "utf8").matchAll(/^#{1,3} (.+)$/gm)].map((m) => slugify(m[1]));

function resolves(href: string) {
  const [path, anchor] = href.split("#");
  if (path === "/") return !anchor || readFileSync("app/page.tsx", "utf8").includes(`id="${anchor}"`);
  if (path === "/reference") return existsSync("app/reference/page.tsx");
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
