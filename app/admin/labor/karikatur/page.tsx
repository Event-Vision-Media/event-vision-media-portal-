import { notFound } from "next/navigation";
import { isAdminAuthenticated } from "@/lib/require-admin";
import { vbFontVars } from "@/components/visionbooth/fonts";
import { CaricatureLab } from "@/components/admin/labor/CaricatureLab";

export const dynamic = "force-dynamic";
export const metadata = { title: "Labor: Live-Karikatur", robots: { index: false, follow: false } };

/** LABOR – nur für den Admin, nirgends verlinkt. Test der Live-Karikatur, bevor sie in VisionBooth kommt. */
export default async function CaricatureLabPage() {
  if (!(await isAdminAuthenticated())) notFound();
  return (
    <div className={vbFontVars} style={{ minHeight: "100dvh", background: "#1d1418" }}>
      <CaricatureLab />
    </div>
  );
}
