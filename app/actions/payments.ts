"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAdminAuthenticated } from "@/lib/require-admin";
import { logActivity } from "@/lib/activity-log";
import { depositReceivedMail, paymentCompleteMail, sendEmail } from "@/lib/email";
import { toMailBooking } from "@/lib/booking-confirm";
import { getPaymentSummary } from "@/lib/payments";
import type { Booking } from "@/lib/types";

export interface PaymentActionResult {
  success?: boolean;
  error?: string;
}

const todayBerlin = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
const dateDE = (d: string) => d.split("-").reverse().join(".");

/**
 * Eingangsdatum (YYYY-MM-DD) → Zeitstempel. Heute bzw. leer = jetzt, sonst mittags an dem Tag.
 * Nicht in der Zukunft und höchstens ein Jahr zurück.
 */
function paidAtFrom(paidOn?: string | null): { at: string; day: string } | { error: string } {
  const today = todayBerlin();
  if (!paidOn || paidOn === today) return { at: new Date().toISOString(), day: today };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn) || Number.isNaN(Date.parse(paidOn))) return { error: "Ungültiges Datum." };
  if (paidOn > today) return { error: "Das Eingangsdatum kann nicht in der Zukunft liegen." };
  const yearAgo = new Date(Date.now() - 366 * 86_400_000).toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
  if (paidOn < yearAgo) return { error: "Das Eingangsdatum liegt mehr als ein Jahr zurück." };
  return { at: new Date(`${paidOn}T12:00:00+01:00`).toISOString(), day: paidOn };
}

/**
 * Admin hakt Anzahlung bzw. Restbetrag als erhalten ab (oder nimmt den Haken zurück).
 * Mit sendMail bekommt der Kunde eine Bestätigung: bei der Anzahlung inkl. was noch offen ist
 * (Überweisung bis …, bar bei Abholung/Lieferung, Rechnung nach dem Event), sonst „vollständig erhalten“.
 */
export async function setPaymentReceived(
  bookingId: string,
  kind: "deposit" | "rest",
  received: boolean,
  sendMail = false,
  paidOn?: string | null
): Promise<PaymentActionResult & { mailSent?: boolean }> {
  if (!(await isAdminAuthenticated())) return { error: "Nicht angemeldet." };
  const paid = paidAtFrom(paidOn);
  if ("error" in paid) return { error: paid.error };
  const supabase = createAdminClient();
  const { data: b } = await supabase.from("bookings").select("*").eq("id", bookingId).maybeSingle();
  if (!b) return { error: "Buchung nicht gefunden." };
  const p = await getPaymentSummary(b as Booking);
  const update: Record<string, unknown> =
    kind === "deposit"
      ? { deposit_paid_at: received ? paid.at : null }
      : received
        ? // Rest bzw. Nachzahlung erhalten: aktuellen Gesamtbetrag als bezahlt merken
          { rest_paid_at: b.rest_paid_at ?? paid.at, rest_paid_amount: p.total, rest_paid_lines: p.lines }
        : { rest_paid_at: null, rest_paid_amount: null, rest_paid_lines: null };
  const { error } = await supabase.from("bookings").update(update).eq("id", bookingId);
  if (error) return { error: "Konnte nicht gespeichert werden." };
  await logActivity(
    bookingId,
    received ? "zahlung_erhalten" : "zahlung_zurueckgesetzt",
    `${kind === "deposit" ? "Anzahlung" : p.followUp ? `Nachzahlung (${p.rest} €)` : "Restbetrag"} ${received ? `als erhalten markiert (Eingang ${dateDE(paid.day)})` : "wieder auf offen gesetzt"}`
  );
  revalidatePath(`/admin/bookings/${bookingId}`);
  revalidatePath("/admin/zahlungen");

  if (!received || !sendMail) return { success: true };
  if (!b.email) return { error: "Gespeichert – aber für diese Buchung ist keine E-Mail-Adresse hinterlegt, deshalb ging keine Bestätigung raus." };
  // Stand nach dem Abhaken: was ist jetzt noch offen?
  const { data: fresh } = await supabase.from("bookings").select("*").eq("id", bookingId).maybeSingle();
  const now = await getPaymentSummary((fresh ?? b) as Booking);
  const mb = toMailBooking((fresh ?? b) as Booking);
  const restOpen = !now.restPaid && (now.rest ?? 0) > 0;
  const mail =
    kind === "deposit" && restOpen
      ? depositReceivedMail(mb, { deposit: now.deposit ?? 0, rest: now.rest ?? 0, method: now.method, restDueDate: now.restDueDate, afterEventDays: now.afterEvent, pickupOnly: now.pickupOnly })
      : paymentCompleteMail(mb, now.total);
  const r = await sendEmail({ to: b.email, ...mail, bookingId });
  if (!r.sent) return { error: "Gespeichert – aber die Bestätigung konnte nicht verschickt werden. Bitte später erneut versuchen." };
  await logActivity(bookingId, kind === "deposit" && restOpen ? "mail_anzahlung_erhalten" : "mail_zahlung_komplett", `📧 Mail an ${b.customer_name || b.couple_names} (${b.email}): „${mail.subject}“ – Zahlungseingang bestätigt.`);
  return { success: true, mailSent: true };
}

/** Admin ändert die Zahlungsart für den Restbetrag (z. B. nach Absprache am Telefon). */
export async function setRestPaymentMethod(bookingId: string, method: "ueberweisung" | "bar" | null): Promise<PaymentActionResult> {
  if (!(await isAdminAuthenticated())) return { error: "Nicht angemeldet." };
  if (method !== null && method !== "ueberweisung" && method !== "bar") return { error: "Ungültige Zahlungsart." };
  const supabase = createAdminClient();
  const { data: b } = await supabase.from("bookings").select("*").eq("id", bookingId).maybeSingle();
  if (!b) return { error: "Buchung nicht gefunden." };
  const p = await getPaymentSummary(b as Booking);
  const { error } = await supabase.from("bookings").update(p.followUp ? { extra_payment_method: method } : { rest_payment_method: method }).eq("id", bookingId);
  if (error) return { error: "Konnte nicht gespeichert werden." };
  revalidatePath(`/admin/bookings/${bookingId}`);
  revalidatePath("/admin/zahlungen");
  return { success: true };
}

/**
 * Gesamtbetrag auf einmal erhalten (z. B. Kunde überweist alles vorab): Anzahlung und Rest abhaken,
 * optional Bestätigung per E-Mail. Mit onlyMail: nur die Bestätigung (erneut) schicken.
 */
export async function markFullyPaid(bookingId: string, sendMail: boolean, onlyMail = false, paidOn?: string | null): Promise<PaymentActionResult & { mailSent?: boolean }> {
  if (!(await isAdminAuthenticated())) return { error: "Nicht angemeldet." };
  const paid = paidAtFrom(paidOn);
  if ("error" in paid) return { error: paid.error };
  const supabase = createAdminClient();
  const { data: b } = await supabase.from("bookings").select("*").eq("id", bookingId).maybeSingle();
  if (!b) return { error: "Buchung nicht gefunden." };

  if (!onlyMail) {
    const now = paid.at;
    const { error } = await supabase
      .from("bookings")
      .update({ deposit_paid_at: b.deposit_paid_at ?? now, rest_paid_at: b.rest_paid_at ?? now, rest_payment_method: b.rest_payment_method ?? "ueberweisung", ...(await getPaymentSummary(b as Booking).then((s) => ({ rest_paid_amount: s.total, rest_paid_lines: s.lines }))) })
      .eq("id", bookingId);
    if (error) return { error: "Konnte nicht gespeichert werden." };
    await logActivity(bookingId, "zahlung_erhalten", `Gesamtbetrag als vollständig erhalten markiert (Eingang ${dateDE(paid.day)})`);
  }

  let mailSent = false;
  if (sendMail) {
    if (!b.email) return { error: "Für diese Buchung ist keine E-Mail-Adresse hinterlegt." };
    const p = await getPaymentSummary(b as Booking);
    const mail = paymentCompleteMail(toMailBooking(b), p.total);
    const r = await sendEmail({ to: b.email, ...mail });
    mailSent = r.sent;
    if (!r.sent) return { error: "Gespeichert, aber die Mail konnte nicht verschickt werden – bitte später erneut versuchen." };
    await logActivity(bookingId, "mail_zahlung_komplett", `📧 Mail an ${b.customer_name || b.couple_names} (${b.email}): „${mail.subject}“ – Zahlung vollständig erhalten.`);
  }
  revalidatePath(`/admin/bookings/${bookingId}`);
  revalidatePath("/admin/zahlungen");
  return { success: true, mailSent };
}

/** Eingangsdatum einer schon abgehakten Zahlung nachträglich korrigieren (ohne Mail). */
export async function setPaymentDate(bookingId: string, kind: "deposit" | "rest", paidOn: string): Promise<PaymentActionResult> {
  if (!(await isAdminAuthenticated())) return { error: "Nicht angemeldet." };
  const paid = paidAtFrom(paidOn);
  if ("error" in paid) return { error: paid.error };
  const supabase = createAdminClient();
  const col = kind === "deposit" ? "deposit_paid_at" : "rest_paid_at";
  const { data: b } = await supabase.from("bookings").select(col).eq("id", bookingId).maybeSingle();
  if (!b) return { error: "Buchung nicht gefunden." };
  if (!(b as Record<string, string | null>)[col]) return { error: "Diese Zahlung ist noch nicht abgehakt." };
  const { error } = await supabase.from("bookings").update({ [col]: paid.at }).eq("id", bookingId);
  if (error) return { error: "Konnte nicht gespeichert werden." };
  await logActivity(bookingId, "zahlung_datum", `${kind === "deposit" ? "Anzahlung" : "Rest-/Gesamtbetrag"}: Eingangsdatum auf ${dateDE(paid.day)} gesetzt`);
  revalidatePath(`/admin/bookings/${bookingId}`);
  revalidatePath("/admin/zahlungen");
  return { success: true };
}
