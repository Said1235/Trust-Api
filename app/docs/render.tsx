import { readFileSync } from "node:fs";
import { join } from "node:path";
import Link from "next/link";
import { Marked } from "marked";
import { notFound } from "next/navigation";
import { Footer, Nav } from "../components/Chrome";
import { DOCS } from "./pages";

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9_ -]/g, "").trim().replace(/ +/g, "-");

const marked = new Marked({
  renderer: {
    heading({ tokens, depth, text }) {
      return `<h${depth} id="${slugify(text)}">${this.parser.parseInline(tokens)}</h${depth}>`;
    },
  },
});

export const titleOf = (slug: string) => DOCS.find(([s]) => s === slug)?.[1];

/** The markdown is our own, from content/docs. No user input ever reaches this HTML. */
export function DocPage({ slug }: { slug: string }) {
  if (!titleOf(slug)) notFound();
  const html = marked.parse(readFileSync(join(process.cwd(), "content", "docs", `${slug}.md`), "utf8")) as string;
  const links = DOCS.map(([s, title]) => (
    <li key={s}>
      <Link href={`/docs/${s}`} aria-current={s === slug ? "page" : undefined}>{title}</Link>
    </li>
  ));
  return (
    <>
      <Nav />
      <div className="wrap docs site">
        <aside>
          <ul>{links}</ul>
          <details>
            <summary>All documentation pages</summary>
            <ul>{links}</ul>
          </details>
        </aside>
        <main className="prose" dangerouslySetInnerHTML={{ __html: html }} />
      </div>
      <Footer />
    </>
  );
}
