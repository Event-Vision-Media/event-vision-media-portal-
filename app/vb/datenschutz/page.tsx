import type { Metadata } from "next";
import { LegalPage } from "@/components/visionbooth/site/LegalPage";
import { VB_DATENSCHUTZ, VB_DATENSCHUTZ_VERSION } from "@/lib/vb-legal";
import { VbConsent } from "@/components/visionbooth/site/VbConsent";

export const metadata: Metadata = { title: "Datenschutz – VisionBooth" };

// ENTWURF – vor dem öffentlichen Verkauf anwaltlich prüfen lassen (Text in lib/vb-legal.ts).
export default function VisionBoothPrivacyPolicyPage() {
  return (
    <>
      <LegalPage title="Datenschutzerklärung" intro="für Website, Buchung und Kundenbereich von VisionBooth" sections={VB_DATENSCHUTZ} version={VB_DATENSCHUTZ_VERSION} />
      <VbConsent />
    </>
  );
}
