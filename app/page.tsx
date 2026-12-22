import Link from "next/link";
import { publicBaseUrl } from "@/lib/server/env";
import { Footer, Nav } from "./components/Chrome";
import { Lifecycle } from "./components/Lifecycle";
import { LiveConsole } from "./components/LiveConsole";
import { Playground } from "./components/Playground";
import { Specimen } from "./components/Specimen";

export const dynamic = "force-dynamic";

export default function Home() {
  const baseUrl = publicBaseUrl();
  return (
    <>
      <Nav />
      <main className="site">
        <section className="hero">
          <div className="wrap">
            <h1>Every flag comes with the exact words.</h1>
            <p className="lead">
              Trust API brings evidence-based review analysis into your product. An AI evaluation inside a GenLayer
              Intelligent Contract marks what it found and quotes it, character for character.
            </p>
            <div className="actions">
              <Link className="btn primary" href="/docs/authentication#get-a-key">Get an API key</Link>
              <Link className="btn" href="/docs/quickstart">Read the docs</Link>
            </div>
            <Specimen />
          </div>
        </section>

        <section id="how">
          <div className="wrap split">
            <div>
              <h2>Two transactions, then a read</h2>
              <p className="lead">
                Registering stores the text. Evaluating runs the AI. They are separate, and your wallet signs both.
              </p>
            </div>
            <ol className="steps">
              <li><div><h3>Register the review</h3><p><code>POST /v1/reviews</code> returns a transaction to sign. No model is involved.</p></div></li>
              <li><div><h3>Sign and submit</h3><p>Sign locally, then <code>POST /v1/operations/{"{id}"}/submit</code>. Your key never leaves your machine.</p></div></li>
              <li><div><h3>Request the evaluation</h3><p><code>POST /v1/reviews/{"{reviewId}"}/evaluations</code>, then sign and submit the same way.</p></div></li>
              <li><div><h3>Track the operation</h3><p>Poll <code>GET /v1/operations/{"{id}"}</code>. Consensus takes time, so no request waits for it.</p></div></li>
              <li><div><h3>Read the findings</h3><p><code>GET /v1/reviews/{"{reviewId}"}</code> returns quotes, offsets, fingerprints and integrity checks.</p></div></li>
            </ol>
          </div>
          <div className="wrap">
            <Lifecycle />
          </div>
        </section>

        <section id="try">
          <div className="wrap">
            <div className="section-head">
              <h2>Run the flow, step by step</h2>
              <p className="lead">The same five requests your code will make.</p>
            </div>
            <Playground baseUrl={baseUrl} />
            <LiveConsole />
          </div>
        </section>

        <section id="features">
          <div className="wrap split">
            <h2>What you get back</h2>
            <dl className="rows">
              <div><dt>AI evaluation under consensus</dt><dd>The leader validator proposes findings and the others run their own models. They must agree on the complete result.</dd></div>
              <div><dt>Literal evidence</dt><dd>Each finding quotes a substring of the review, with start and end positions. No paraphrases.</dd></div>
              <div><dt>A public, fixed policy</dt><dd>Four indicators: internal contradiction, promotional, spam-like and off-topic content. <code>GET /v1/policy</code> reads it from the contract.</dd></div>
              <div><dt>Fingerprints you can check</dt><dd>SHA-256 of the text and of the result, recomputed by the API on every read.</dd></div>
              <div><dt>Safe retries</dt><dd>Idempotency keys, one broadcast per signed transaction, and tracking that survives restarts.</dd></div>
              <div><dt>Hashed API keys and limits</dt><dd>Scoped, revocable keys with per-minute limits and daily usage counts.</dd></div>
            </dl>
          </div>
        </section>

        <section>
          <div className="wrap split">
            <div>
              <h2>Where it fits</h2>
              <p className="lead">Ways you could use it. These are use cases, not customers or partners.</p>
            </div>
            <dl className="rows">
              <div><dt>Online stores</dt><dd>Show a moderator which words in a product review look like an advert.</dd></div>
              <div><dt>Marketplaces</dt><dd>Keep a public, verifiable record of why a seller&apos;s review was queued for a second look.</dd></div>
              <div><dt>Moderation queues</dt><dd>Sort by indicator and let a person decide with the quote in front of them.</dd></div>
              <div><dt>Reputation and feedback tools</dt><dd>Separate off-topic text from comments about the thing being reviewed.</dd></div>
            </dl>
          </div>
        </section>

        <section className="limits">
          <div className="wrap split">
            <div>
              <h2>What a result does not say</h2>
              <p className="lead">Indicators are a reason to look, not a verdict.</p>
            </div>
            <dl className="rows">
              <div><dt>Not fake or authentic</dt><dd>It cannot show who wrote a review, whether a purchase happened or whether accounts are related.</dd></div>
              <div><dt>Not private</dt><dd>A registered review is public and permanent on the network. Do not send personal data.</dd></div>
              <div><dt>Not production infrastructure</dt><dd>GenLayer Studio is a development network and its state can be reset.</dd></div>
              <div><dt>No accuracy figure</dt><dd>Nobody has measured one for this policy, so we do not quote one.</dd></div>
            </dl>
          </div>
        </section>

        <section className="final">
          <div className="wrap">
            <h2>Start building with Trust API.</h2>
            <div className="actions">
              <Link className="btn primary" href="/docs/authentication#get-a-key">Get an API key</Link>
              <Link className="btn" href="/docs">Documentation</Link>
              <Link className="btn" href="/reference">API reference</Link>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
