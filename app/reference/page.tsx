import { Nav } from "../components/Chrome";
import { Reference } from "./Reference";

export const metadata = { title: "API reference" };

export default function Page() {
  return (
    <>
      <Nav />
      <main className="reference">
        <Reference />
      </main>
    </>
  );
}
