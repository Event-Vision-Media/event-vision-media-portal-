"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAdminAuthenticated } from "@/lib/require-admin";
import { logActivity } from "@/lib/activity-log";
import { sendEmail, shippedMail } from "@/lib/email";
import { toMailBooking } from "@/lib/booking-confirm";
import { CARRIERS, hasShipping, returnDue, trackingUrl, type CarrierId } from "@/lib/shipping";

export interface ShippingResult {
  error?: string;
  success?: boolean;
  mailSent?: boolean;
}

/** Admin: Sendungsnummer speichern und (optional) dem Kunden „Ist unterwegs“ schicken. */
export async function saveShipping(bookingId: string, carrier: string, tracking: string, notify: boolean): Promise<ShippingResult> {
  if (!(await isAdminAuthenticated())) return { error: "Nicht angemeldet." };
  if (!(carrier in CARRIERS)) return { error: "Bitte den Versanddienst wählen." };
  const nr = tracking.replace(/\s+/g, "").toUpperCase();
  if (!/^[A-Z0-9-]{6,40}$/.test(nr)) return { error: "Die Sendungsnummer sieht nicht richtig aus (nur Buchstaben und Ziffern)." };
  const supabase = createAdminClient();
  const { data: b } = await supabase.from("bookings").select("*").eq("id", bookingId).maybeSingle();
  if (!b) return { error: "Buchung nicht gefunden." };
  const { error } = await supabase
    .from("bookings")
    .update({ shipping_carrier: carrier, shipping_tracking: nr, shipped_at: b.shipped_at ?? new Date().toISOString() })
    .eq("id", bookingId);
  if (error) return { error: "Konnte nicht gespeichert werden – ist die Datenbank-Erweiterung 0041 eingespielt?" };
  const label = CARRIERS[carrier as CarrierId].label;
  await logActivity(bookingId, "versand_nummer", `Versendet mit ${label}, Sendungsnummer ${nr}`);

  let mailSent = false;
  if (notify) {
    if (!b.email) return { error: "Gespeichert – aber es ist keine E-Mail-Adresse hinterlegt." };
    const mail = shippedMail(toMailBooking(b), {
      device: hasShipping(b.inquiry_items) ? "Audiogästebuch" : "Paket",
      carrier: label,
      tracking: nr,
      url: trackingUrl(carrier, nr),
      returnBy: returnDue(b),
    });
    const r = await sendEmail({ to: b.email, ...mail, bookingId });
    if (!r.sent) return { error: "Gespeichert – aber die Mail konnte nicht verschickt werden. Bitte später erneut versuchen." };
    mailSent = true;
    await logActivity(bookingId, "versand_info", `📧 Mail an ${b.customer_name || b.couple_names} (${b.email}): „${mail.subject}“ – Sendungsnummer ${nr}.`);
  }
  revalidatePath(`/admin/bookings/${bookingId}`);
  return { success: true, mailSent };
}

/** Admin: Rücksendung erhalten (oder zurücknehmen). */
export async function setReturned(bookingId: string, returned: boolean): Promise<ShippingResult> {
  if (!(await isAdminAuthenticated())) return { error: "Nicht angemeldet." };
  const { error } = await createAdminClient().from("bookings").update({ returned_at: returned ? new Date().toISOString() : null }).eq("id", bookingId);
  if (error) return { error: "Konnte nicht gespeichert werden – ist die Datenbank-Erweiterung 0041 eingespielt?" };
  await logActivity(bookingId, "versand_zurueck", returned ? "Rücksendung erhalten" : "Rücksendung wieder auf offen gesetzt");
  revalidatePath(`/admin/bookings/${bookingId}`);
  return { success: true };
}
