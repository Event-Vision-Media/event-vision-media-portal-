import { NetProvider } from "@/components/NetPrice";
import { getCurrentBooking } from "@/lib/booking-session";
import { taxMode } from "@/lib/tax";

/** Gilt für alle Seiten im Kundenportal: Firmen ab 2027 sehen beim Dazubuchen „zzgl. MwSt.“. */
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const booking = await getCurrentBooking();
  return <NetProvider net={Boolean(booking && taxMode(booking) === "zzgl")}>{children}</NetProvider>;
}
