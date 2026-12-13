import type { Viewport } from "next";
import { notFound } from "next/navigation";
import { RatgeberView, ratgeberMetadata } from "@/components/visionbooth/site/RatgeberView";
import { RATGEBER, RATGEBER_ORDER } from "@/components/visionbooth/site/ratgeber";

export const dynamicParams = false;
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0a0a0c" };

export function generateStaticParams() {
  return RATGEBER_ORDER.map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const a = RATGEBER[slug];
  return a ? ratgeberMetadata(a) : {};
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const a = RATGEBER[slug];
  if (!a) notFound();
  return <RatgeberView article={a} />;
}
