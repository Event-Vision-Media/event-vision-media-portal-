"use server";

import { revalidatePath } from "next/cache";
import { randomUUID } from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAdminAuthenticated } from "@/lib/require-admin";
import { sendEmail, invoiceMail, type MailBooking } from "@/lib/email";
import { logActivity } from "@/lib/activity-log";
import { getPaymentSummary } from "@/lib/payments";
import { formatDateGerman } from "@/lib/format";
import { shortNoticeInvoiceDue } from "@/lib/contract";
import { INVOICE_BUCKET, INVOICE_MAX_BYTES, invoiceTitle, type InvoiceKind } from "@/lib/invoices";
import { createLexwareDraft, createLexwareInvoice, lexwareKeySet } from "@/lib/lexware";
import { bookingTaxMode, DEPOSIT_PAY_DAYS, depositInvoicePreview } from "@/lib/booking-invoice";
import type { AdminActionResult } from "@/app/actions/admin";
import type { Booking } from "@/lib/types";

const KINDS: InvoiceKind[] = ["anzahlung", "rest", "gesamt", "sonstige"];

function toMailBooking(b: Booking): MailBooking {
  return {
    booking_code: b.booking_code,
    // Ansprache aus der Buchung (Du/Sie, Frau/Herr) – sonst greift die Automatik „Firma = Sie“
    address_form: b.address_form ?? null,
    salutation: b.salutation ?? null,
    customer_type: b.customer_type,
    access_code: b.access_code ?? null,
    custom_login_code: b.custom_login_code,
    customer_name: b.customer_name,
    couple_names: b.couple_names,
    event_date: b.event_date,
    event_days: b.event_days ?? 1,
    location: b.location,
    occasion: b.occasion,
    total_price: b.total_price,
    inquiry_items: b.inquiry_items,
  };
}

function revalidate(bookingId: string) {
  revalidatePath(`/admin/bookings/${bookingId}`);
  revalidatePath("/admin/zahlungen");
  revalidatePath("/dashboard");
}

async function ensureBucket() {
  const supabase = createAdminClient();
  const { data } = await supabase.storage.getBucket(INVOICE_BUCKET);
  if (!data) await supabase.storage.createBucket(INVOICE_BUCKET, { public: false, fileSizeLimit: "10MB", allowedMimeTypes: ["application/pdf"] });
}

/** Rechnung (PDF aus Lexware) ablegen und auf Wunsch direkt per E-Mail an den Kunden schicken. */
export async function uploadInvoice(bookingId: string, _prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  if (!(await isAdminAuthenticated())) return { error: "Nicht angemeldet." };

  const kind = String(formData.get("kind") ?? "") as InvoiceKind;
  const number = String(formData.get("invoice_number") ?? "").trim() || null;
  const amountRaw = String(formData.get("amount") ?? "").trim().replace(",", ".");
  const amount = amountRaw ? Number(amountRaw) : null;
  const send = formData.get("send") === "on";
  const note = String(formData.get("note") ?? "").trim().slice(0, 1000) || null;
  const dueDate = String(formData.get("due_date") ?? "").trim() || null;
  const noReminders = formData.get("no_reminders") === "on";
  const file = formData.get("file") as File | null;

  if (!KINDS.includes(kind)) return { error: "Bitte die Art der Rechnung wählen." };
  if (amount != null && (!Number.isFinite(amount) || amount < 0)) return { error: "Bitte einen gültigen Betrag eingeben." };
  if (dueDate && (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || Number.isNaN(Date.parse(dueDate)))) return { error: "Bitte ein gültiges Zahlungsziel wählen." };
  if (!file || file.size === 0) return { error: "Bitte das Rechnungs-PDF auswählen." };
  if (file.size > INVOICE_MAX_BYTES) return { error: "Die Datei ist größer als 4 MB." };
  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.subarray(0, 5).toString() !== "%PDF-") return { error: "Bitte eine PDF-Datei hochladen." };

  const supabase = createAdminClient();
  const { data: booking } = await supabase.from("bookings").select("*").eq("id", bookingId).maybeSingle();
  if (!booking) return { error: "Buchung nicht gefunden." };

  const fileName = file.name.toLowerCase().endsWith(".pdf") ? file.name : `${file.name}.pdf`;
  const r = await storeInvoice(booking as Booking, { kind, number, amount, bytes, fileName, send, note, dueDate, noReminders });
  if (r.error) return { error: r.error };
  await logActivity(bookingId, "rechnung", `${r.title} hochgeladen${send && !r.mailNote ? " und per E-Mail verschickt" : ""}${r.mailNote}.`);
  revalidate(bookingId);
  return r.mailNote ? { error: `Gespeichert${r.mailNote}.` } : { success: true };
}

/** PDF ablegen, Eintrag anlegen, Erinnerungen anpassen und auf Wunsch per E-Mail schicken. */
async function storeInvoice(
  b: Booking,
  o: { kind: InvoiceKind; number: string | null; amount: number | null; bytes: Buffer; fileName: string; send: boolean; note: string | null; dueDate: string | null; noReminders: boolean }
): Promise<{ error?: string; title: string; mailNote: string }> {
  const supabase = createAdminClient();
  const bookingId = b.id;
  const { kind, number, amount, bytes, fileName, send, note, dueDate, noReminders } = o;
  const title = invoiceTitle({ kind, invoice_number: number });

  await ensureBucket();
  const path = `${bookingId}/${randomUUID()}.pdf`;
  const { error: upErr } = await supabase.storage.from(INVOICE_BUCKET).upload(path, bytes, { contentType: "application/pdf" });
  if (upErr) return { error: "Upload fehlgeschlagen. Bitte erneut versuchen.", title, mailNote: "" };

  const { data: row, error: insErr } = await supabase
    .from("booking_invoices")
    .insert({ booking_id: bookingId, kind, invoice_number: number, amount, file_path: path, file_name: fileName })
    .select("id")
    .single();
  if (insErr || !row) {
    await supabase.storage.from(INVOICE_BUCKET).remove([path]);
    return { error: "Die Rechnung konnte nicht gespeichert werden.", title, mailNote: "" };
  }

  // Erinnerungen abstellen (die Spalten markieren „erledigt“, die Journey überspringt die Buchung dann):
  // Gesamtrechnung → keine separate Anzahlungs-Erinnerung; Sonderfall per Haken → auch keine Rest-Erinnerung.
  const now = new Date().toISOString();
  if (kind === "gesamt" || noReminders) {
    await supabase.from("bookings").update({ deposit_reminder_sent_at: now }).eq("id", bookingId).is("deposit_reminder_sent_at", null);
  }
  if (noReminders) {
    await supabase.from("bookings").update({ rest_reminder_sent_at: now }).eq("id", bookingId).is("rest_reminder_sent_at", null);
  }

  let mailNote = "";
  if (send) {
    if (!b.email) {
      mailNote = " – keine E-Mail-Adresse hinterlegt, nur im Portal abgelegt";
    } else {
      const p = await getPaymentSummary(b);
      const paid = kind === "anzahlung" ? p.depositPaid && p.deposit !== 0 : p.restPaid;
      const pay =
        paid ? "bezahlt"
        : kind !== "anzahlung" && p.method === "bar" ? (p.pickupOnly ? "bar_abholung" : "bar_lieferung")
        : "ueberweisung";
      const dueText =
        dueDate && !paid ? `bis zum ${formatDateGerman(dueDate)}`
        : kind === "anzahlung" ? "innerhalb von 7 Tagen"
        : (kind === "rest" || kind === "gesamt") && p.afterEvent != null ? `innerhalb von ${p.afterEvent} Tagen`
        : kind === "rest" || kind === "gesamt" ? `bis zum ${formatDateGerman(p.shortNotice ? shortNoticeInvoiceDue(b.event_date) : p.restDueDate)}`
        : null;
      const mail = invoiceMail(toMailBooking(b), { title, amount, pay, dueText, bank: p.bank, note });
      const res = await sendEmail({ to: b.email, ...mail, attachments: [{ filename: fileName, content: bytes.toString("base64") }] });
      if (res.sent) await supabase.from("booking_invoices").update({ emailed_at: new Date().toISOString() }).eq("id", row.id);
      else mailNote = " – E-Mail konnte nicht verschickt werden, liegt aber im Portal";
    }
  }
  return { title, mailNote };
}

/**
 * Anzahlungsrechnung über Lexware: „entwurf“ = Probe ohne Rechnungsnummer (in Lexware löschbar),
 * „echt“ = festgeschrieben (nicht mehr löschbar), PDF ablegen und auf Wunsch per E-Mail schicken.
 */
export async function createLexwareDepositInvoice(bookingId: string, mode: "entwurf" | "echt", formData: FormData): Promise<AdminActionResult> {
  if (!(await isAdminAuthenticated())) return { error: "Nicht angemeldet." };
  if (!lexwareKeySet()) return { error: "Lexware ist nicht verbunden (LEXWARE_API_KEY fehlt in Vercel)." };

  const supabase = createAdminClient();
  const { data: booking } = await supabase.from("bookings").select("*").eq("id", bookingId).maybeSingle();
  if (!booking) return { error: "Buchung nicht gefunden." };
  const b = booking as Booking;
  const p = await getPaymentSummary(b);
  const preview = await depositInvoicePreview(b, p);
  if (!preview) return { error: "Für diese Buchung ist keine Anzahlung offen." };
  if (preview.blocked) return { error: preview.blocked };
  const taxMode = bookingTaxMode();
  if (!taxMode) return { error: "Steuer-Einstellung fehlt." };

  // Nicht doppelt: gibt es schon eine Anzahlungs- oder Gesamtrechnung?
  if (mode === "echt") {
    const { data: existing } = await supabase.from("booking_invoices").select("id").eq("booking_id", bookingId).in("kind", ["anzahlung", "gesamt"]).limit(1);
    if (existing?.length) return { error: "Für diese Buchung gibt es schon eine Anzahlungs- bzw. Gesamtrechnung." };
  }

  const f = (k: string, max = 120) => String(formData.get(k) ?? "").trim().slice(0, max);
  const address = { name: f("name"), supplement: f("supplement"), street: f("street"), zip: f("zip", 10), city: f("city", 80) };
  if (!address.name) return { error: "Bitte den Rechnungsempfänger eintragen." };
  // Über 250 € (keine Kleinbetragsrechnung) braucht die Rechnung die vollständige Anschrift
  if (preview.amount > 250 && (!address.street || !address.zip || !address.city)) return { error: "Bitte die vollständige Anschrift eintragen (Straße, PLZ, Ort)." };
  const send = formData.get("send") === "on";

  const input = {
    name: address.name,
    supplement: address.supplement || null,
    street: address.street || null,
    zip: address.zip || null,
    city: address.city || null,
    countryCode: "DE",
    serviceDate: b.event_date,
    item: { name: preview.itemName, description: preview.description, grossAmount: preview.amount },
    taxMode,
    unitName: "Pauschale",
    paymentTermDays: DEPOSIT_PAY_DAYS,
    introduction: preview.introduction,
    remark: preview.remark,
  };

  if (mode === "entwurf") {
    try {
      await createLexwareDraft(input);
    } catch (e) {
      return { error: `Lexware: ${e instanceof Error ? e.message : String(e)}` };
    }
    await logActivity(bookingId, "rechnung", "Probe-Entwurf der Anzahlungsrechnung in Lexware angelegt (ohne Nummer, dort unter Entwürfe prüfen und löschen).");
    return { success: true };
  }

  let inv: Awaited<ReturnType<typeof createLexwareInvoice>>;
  try {
    inv = await createLexwareInvoice(input);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await logActivity(bookingId, "rechnung", `⚠️ Anzahlungsrechnung über Lexware fehlgeschlagen: ${msg.slice(0, 200)}`);
    return { error: `Lexware: ${msg} – bitte in Lexware nachsehen, ob die Rechnung trotzdem angelegt wurde, bevor du es erneut versuchst.` };
  }
  const r = await storeInvoice(b, { kind: "anzahlung", number: inv.number || null, amount: preview.amount, bytes: inv.pdf, fileName: inv.fileName, send, note: null, dueDate: null, noReminders: false });
  if (r.error) {
    await logActivity(bookingId, "rechnung", `⚠️ Anzahlungsrechnung ${inv.number} in Lexware erstellt, aber nicht abgelegt: ${r.error}`);
    revalidate(bookingId);
    return { error: `Rechnung ${inv.number} ist in Lexware erstellt, konnte hier aber nicht abgelegt werden – bitte das PDF aus Lexware unten hochladen.` };
  }
  await logActivity(bookingId, "rechnung", `${r.title} über Lexware erstellt${send && !r.mailNote ? " und per E-Mail verschickt" : ""}${r.mailNote}.`);
  revalidate(bookingId);
  return r.mailNote ? { error: `Erstellt${r.mailNote}.` } : { success: true };
}

/** Falsch hochgeladene Rechnung wieder entfernen (Datei + Eintrag). */
export async function deleteInvoice(invoiceId: string): Promise<AdminActionResult> {
  if (!(await isAdminAuthenticated())) return { error: "Nicht angemeldet." };
  const supabase = createAdminClient();
  const { data } = await supabase.from("booking_invoices").select("booking_id, file_path").eq("id", invoiceId).maybeSingle();
  if (!data) return { error: "Rechnung nicht gefunden." };
  await supabase.storage.from(INVOICE_BUCKET).remove([data.file_path]);
  await supabase.from("booking_invoices").delete().eq("id", invoiceId);
  revalidate(data.booking_id);
  return { success: true };
}
