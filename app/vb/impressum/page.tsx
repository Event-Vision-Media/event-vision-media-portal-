import type { Metadata } from "next";
import { LegalPage } from "@/components/visionbooth/site/LegalPage";
import { vbImpressum, VB_LEGAL_VERSION } from "@/lib/vb-legal";

export const metadata: Metadata = { title: "Impressum – VisionBooth" };

// Der Umsatzsteuer-Hinweis (Kleinunternehmer) entfällt zum 01.01.2027 von selbst
export const revalidate = 3600;

export default function VisionBoothImprintPage() {
  return <LegalPage title="Impressum" sections={vbImpressum()} version={VB_LEGAL_VERSION} />;
}
