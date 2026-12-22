import Link from "next/link";
import { Mark } from "./Mark";

const LINKS = [
  ["/#how", "Product"],
  ["/#features", "Features"],
  ["/docs", "Documentation"],
  ["/reference", "API reference"],
  ["/docs/authentication#get-a-key", "Get an API key"],
] as const;

export function Nav() {
  const items = LINKS.map(([href, label]) => (
    <li key={href}>
      <Link href={href}>{label}</Link>
    </li>
  ));
  return (
    <nav className="nav" aria-label="Main">
      <div className="wrap">
        <Link className="logo" href="/">
          <Mark />
          Trust API
        </Link>
        <ul>{items}</ul>
        <details className="menu">
          <summary>Menu</summary>
          <ul>{items}</ul>
        </details>
      </div>
    </nav>
  );
}

export function Footer() {
  return (
    <footer className="site">
      <div className="wrap">
        <p>Trust API runs on GenLayer Studio, a development network.</p>
        <ul>
          <li><Link href="/#how">Product</Link></li>
          <li><Link href="/docs">Documentation</Link></li>
          <li><Link href="/reference">API reference</Link></li>
          <li><Link href="/docs/limitations">Limitations</Link></li>
          <li><a href="https://github.com/Said1235/Trust-Api/tree/main/contracts">Contract source</a></li>
        </ul>
      </div>
    </footer>
  );
}
