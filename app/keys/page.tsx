import type { Metadata } from "next";
import { Footer, Nav } from "../components/Chrome";
import { KeyMaker } from "../components/KeyMaker";

export const metadata: Metadata = { title: "Get an API key" };

export default function Keys() {
  return (
    <div className="site">
      <Nav />
      <main className="wrap keys">
        <h1>Get an API key</h1>
        <p className="lead">It lasts 30 days, needs no account and works from any server or script.</p>
        <KeyMaker />
      </main>
      <Footer />
    </div>
  );
}
