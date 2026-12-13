import type { Viewport } from "next";
import { RatgeberIndexView, ratgeberMetadata } from "@/components/visionbooth/site/RatgeberView";

export const metadata = ratgeberMetadata();
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0a0a0c" };

export default function Page() {
  return <RatgeberIndexView />;
}
