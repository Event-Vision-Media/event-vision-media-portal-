import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { provisionVbEvent } from "@/lib/visionbooth-provision";
import { logActivity } from "@/lib/activity-log";
import { vbExtraIn } from "@/lib/catalog";
import { ADDON_IN_BOOKING, addonListPrice, addonPlanFor, getPlan, guessOccasion } from "@/components/visionbooth/packages";

/**
 * VisionBooth, die als Extra in Anfrage/Angebot steckt, nach der Bestätigung automatisch anlegen.
 * Der Preis ist schon Teil der Buchungspositionen – das Event wird deshalb als „addon-buchung“
 * markiert und im Vertrag nicht ein zweites Mal berechnet. Mehrfach aufrufbar (legt nur einmal an).
 */
export async function ensureVbFromBooking(bookingId: string, opts: { quiet?: boolean } = {}): Promise<"angelegt" | "vorhanden" | "nicht-gebucht" | "fehler"> {
  const supabase = createAdminClient();
  const { data: b } = await supabase.from("bookings").select("*").eq("id", bookingId).maybeSingle();
  if (!b || b.lifecycle !== "bestaetigt") return "nicht-gebucht";
  const extra = vbExtraIn(b.inquiry_items);
  if (!extra) return "nicht-gebucht";
  const { data: existing } = await supabase.from("vb_events").select("id").eq("booking_id", b.id).maybeSingle();
  if (existing) return "vorhanden";

  const firma = b.customer_type === "business" || Boolean(b.company);
  const plan = getPlan(addonPlanFor(firma));
  const res = await provisionVbEvent({
    plan: plan.id,
    occasion: guessOccasion(b.occasion, firma),
    title: [b.occasion, b.company || b.couple_names || b.customer_name].filter(Boolean).join(" · ") || "VisionBooth",
    frameText: b.company || b.couple_names || b.customer_name,
    eventDate: b.event_date,
    eventDays: b.event_days ?? 1,
    contactName: b.customer_name || b.couple_names,
    contactEmail: b.email,
    company: b.company,
    bookingId: b.id,
    // Kein Extra-Mail: die VisionBooth erscheint im Kundenportal zum Einrichten
    sendMail: false,
  });
  if ("error" in res) {
    // Doppelt angelegt (zwei Wege gleichzeitig) ist kein Fehler
    const { data: again } = await supabase.from("vb_events").select("id").eq("booking_id", b.id).maybeSingle();
    if (again) return "vorhanden";
    if (!opts.quiet) await logActivity(b.id, "vb_zusatz", "⚠️ VisionBooth ist gebucht, konnte aber nicht automatisch angelegt werden – bitte in der Buchung bei „VisionBooth“ anlegen.");
    return "fehler";
  }
  const { error } = await supabase.from("vb_events").update({ package: ADDON_IN_BOOKING, addon_price: extra.price }).eq("id", res.id);
  if (error) {
    // Ohne Markierung stünde die VisionBooth doppelt im Vertrag – dann lieber wieder entfernen
    console.error("VisionBooth aus Buchung: Paket-Markierung fehlgeschlagen", res.id, error.message);
    await supabase.from("vb_events").delete().eq("id", res.id);
    if (!opts.quiet) await logActivity(b.id, "vb_zusatz", "⚠️ VisionBooth ist gebucht, konnte aber nicht automatisch angelegt werden – bitte in der Buchung bei „VisionBooth“ anlegen.");
    return "fehler";
  }
  await logActivity(
    b.id,
    "vb_zusatz",
    `📱 VisionBooth automatisch angelegt (${plan.label}, ${extra.inPackage ? "im Paket enthalten" : `${extra.price} € statt ${addonListPrice(plan.id)} € – steckt im Buchungspreis`}). Kunde richtet sie im Kundenportal ein.`
  );
  return "angelegt";
}
