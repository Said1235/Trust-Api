import { DOCS } from "../pages";
import { DocPage, titleOf } from "../render";

export const dynamicParams = false;
export const generateStaticParams = () => DOCS.map(([slug]) => ({ slug }));

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  return { title: titleOf((await params).slug) };
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  return <DocPage slug={(await params).slug} />;
}
