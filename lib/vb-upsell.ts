import "server-only";
import { createHmac, timingSafeEqual } from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { VB_DEMO_SLUG, vbBaseUrl, vbManageUrl } from "@/lib/visionbooth";
import { daysUntil } from "@/lib/catalog";
import type { Booking } from "@/lib/types";

/**
 * Schalter „VisionBooth als Zusatz anbieten“ (Kundenportal, Erinnerungsmail).
 * Seit 22.11.2026 an. Zum Abschalten in Vercel VB_UPSELL=0 setzen (dann Redeploy).
 */
export function vbUpsellLive(): boolean {
  return process.env.VB_UPSELL !== "0";
}

export interface VbAddonState {
  /** schon angelegt (gebucht oder von dir geschenkt) */
  existing: { manageUrl: string; plan: string; free: boolean; price: number | null } | null;
  /** Angebot zeigen? */
  offer: boolean;
}

/** Hat die Buchung schon eine VisionBooth – und darf der Zusatz angeboten werden? */
export async function vbAddonState(b: Booking): Promise<VbAddonState> {
  const { data } = await createAdminClient().from("vb_events").select("*").eq("booking_id", b.id).maybeSingle();
  if (data) return { existing: { manageUrl: vbManageUrl(data.manage_token), plan: data.plan, free: data.package === "addon-gratis", price: data.addon_price != null ? Number(data.addon_price) : null }, offer: false };
  return { existing: null, offer: vbUpsellLive() && b.lifecycle === "bestaetigt" && daysUntil(b.event_date) >= 2 };
}

/* ---- „Am eigenen Handy ausprobieren“ (Kundenportal) ----
 * Öffnet die Live-Demo mit Rahmen und Namen der Buchung. Die Signatur verhindert,
 * dass jemand über fremde Buchungs-IDs Namen anzeigen lässt. */
function trySig(bookingId: string): string {
  const secret = process.env.REVIEW_LINK_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "dev";
  return createHmac("sha256", secret).update(`vb-test:${bookingId}`).digest("base64url").slice(0, 16);
}

export function vbTryUrl(bookingId: string): string {
  return `${vbBaseUrl()}/vb/${VB_DEMO_SLUG}?kunde=${bookingId}.${trySig(bookingId)}`;
}

/** Buchungs-ID aus dem Ausprobier-Link – null, wenn die Signatur nicht passt. */
export function vbTryBookingId(token: string | undefined): string | null {
  const [id, sig] = (token ?? "").split(".");
  if (!id || !sig || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const expected = trySig(id);
  if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  return id;
}
