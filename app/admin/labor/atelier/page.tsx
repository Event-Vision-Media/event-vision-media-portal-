import QRCode from "qrcode";
import { notFound } from "next/navigation";
import { isAdminAuthenticated } from "@/lib/require-admin";
import { vbFontVars } from "@/components/visionbooth/fonts";
import { AtelierScreen } from "@/components/admin/labor/AtelierScreen";

export const dynamic = "force-dynamic";
export const metadata = { title: "Labor: Atelier-Startbildschirm", robots: { index: false, follow: false } };

/** LABOR – nur für den Admin: Startbildschirm fürs „Gemälde“ (Beispiel-QR führt zu visionbooth.de). */
export default async function AtelierLabPage() {
  if (!(await isAdminAuthenticated())) notFound();
  const qrSvg = await QRCode.toString("https://visionbooth.de", { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#2a1d21", light: "#ffffff" } });
  return (
    <div className={vbFontVars} style={{ minHeight: "100dvh", background: "#1d1418" }}>
      <AtelierScreen qrSvg={qrSvg} />
    </div>
  );
}
