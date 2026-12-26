"use server";

import { ensureVbFromBooking } from "@/lib/vb-booking";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAdminAuthenticated } from "@/lib/require-admin";
import { logActivity } from "@/lib/activity-log";
import { createBookingFromInquiry, generateAccessCode, type InquiryInput } from "@/lib/inquiry-server";
import { isUniqueViolation } from "@/lib/supabase/errors";
import { declineMail, portalInviteMail, sendEmail } from "@/lib/email";
import { confirmBooking, toMailBooking } from "@/lib/booking-confirm";
import { supersedeOpenOffers } from "@/lib/offers";
import { switchCustomerType, type CustomerType } from "@/lib/customer-type";
import { DIRECT_CHANNELS } from "@/lib/direct-channels";
import { PACKAGES, PICKUP_OPTIONS, PRODUCT_LABELS, normalizeAccess, type DeviceKey, type PickupId } from "@/lib/catalog";

export interface InquiryActionResult {
  success?: boolean;
  error?: string;
  mailSent?: boolean;
}

/**
 * Bestätigt eine Website-Reservierung bzw. -Anfrage: prüft die Verfügbarkeit
 * erneut, setzt lifecycle = bestaetigt und verschickt die Auftragsbestätigung
 * mit Portal-Zugang.
 */
export async function confirmInquiry(bookingId: string, force = false): Promise<InquiryActionResult> {
  if (!(await isAdminAuthenticated())) return { error: "Nicht angemeldet." };
  const res = await confirmBooking(bookingId, { force, via: "admin" });
  if (res.success) await supersedeOpenOffers(bookingId);
  return { success: res.success, error: res.error, mailSent: res.mailSent };
}

/**
 * Offene Anfrage auf Firma bzw. Privat umstellen. Anrede, Zahlungsregeln und MwSt. richten sich danach.
 * Ein offenes Angebot wird ungültig – sonst stünde dort plötzlich ein anderer Preis.
 */
export async function setCustomerType(bookingId: string, to: CustomerType, companyName: string): Promise<InquiryActionResult> {
  if (!(await isAdminAuthenticated())) return { error: "Nicht angemeldet." };
  if (to !== "privat" && to !== "business") return { error: "Ungültige Auswahl." };
  const supabase = createAdminClient();
  const { data: b } = await supabase.from("bookings").select("*").eq("id", bookingId).maybeSingle();
  if (!b) return { error: "Buchung nicht gefunden." };
  if (!["anfrage", "reserviert"].includes(b.lifecycle)) return { error: "Das geht nur bei offenen Anfragen." };
  if (b.customer_type === to) return { success: true };
  const company = String(companyName ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (to === "business" && !company) return { error: "Bitte den Firmennamen angeben." };
  const res = switchCustomerType(b, to);
  if ("error" in res) return { error: res.error };

  const { data: saved, error } = await supabase
    .from("bookings")
    .update({
      customer_type: to,
      company: to === "business" ? company : null,
      couple_names: to === "business" ? company : b.customer_name || b.couple_names,
      inquiry_items: res.items,
      total_price: res.total,
    })
    .eq("id", bookingId)
    .in("lifecycle", ["anfrage", "reserviert"])
    .select("id");
  if (error || !saved?.length) return { error: "Konnte nicht gespeichert werden." };
  await supersedeOpenOffers(bookingId);
  await logActivity(bookingId, "kundenart", to === "business" ? `Auf Firma umgestellt: ${company}` : `Auf Privat umgestellt${b.company ? ` (vorher Firma ${b.company})` : ""}`);
  revalidatePath("/admin/anfragen");
  revalidatePath(`/admin/bookings/${bookingId}`);
  return { success: true };
}

/** Lehnt eine Anfrage ab (optional mit freundlicher Absage-Mail). */
export async function declineInquiry(
  bookingId: string,
  sendMail: boolean,
  reason: string
): Promise<InquiryActionResult> {
  if (!(await isAdminAuthenticated())) return { error: "Nicht angemeldet." };
  const supabase = createAdminClient();

  const { data: b } = await supabase.from("bookings").select("*").eq("id", bookingId).maybeSingle();
  if (!b) return { error: "Buchung nicht gefunden." };
  if (!["anfrage", "reserviert"].includes(b.lifecycle)) return { error: "Diese Anfrage wurde bereits bearbeitet." };

  const { error } = await supabase
    .from("bookings")
    .update({ lifecycle: "abgelehnt", declined_at: new Date().toISOString() })
    .eq("id", bookingId);
  if (error) return { error: "Konnte nicht gespeichert werden." };
  await supersedeOpenOffers(bookingId);

  let mailSent = false;
  if (sendMail && b.email) {
    const m = declineMail(toMailBooking(b), reason.trim().slice(0, 500) || null);
    mailSent = (await sendEmail({ to: b.email, ...m })).sent;
  }
  await logActivity(bookingId, "anfrage_abgelehnt", `Anfrage abgelehnt${mailSent ? ` – 📧 Absage an ${b.email}${reason.trim() ? ` (Hinweis: ${reason.trim().slice(0, 120)})` : ""}` : ""}`);

  revalidatePath("/admin/anfragen");
  return { success: true, mailSent };
}

/**
 * Erzeugt einen neuen Zugangscode für eine Buchung (z. B. wenn ein Code
 * weitergegeben wurde). Der alte Code funktioniert danach nicht mehr.
 */
export async function regenerateAccessCode(bookingId: string): Promise<InquiryActionResult & { code?: string }> {
  if (!(await isAdminAuthenticated())) return { error: "Nicht angemeldet." };
  const supabase = createAdminClient();
  for (let attempt = 0; attempt < 3; attempt++) {
    const code = generateAccessCode();
    const { error } = await supabase.from("bookings").update({ access_code: code }).eq("id", bookingId);
    if (!error) {
      await logActivity(bookingId, "zugangscode_neu", "Neuer Zugangscode erzeugt");
      revalidatePath(`/admin/bookings/${bookingId}`);
      return { success: true, code };
    }
    if (!isUniqueViolation(error)) break;
  }
  return { error: "Zugangscode konnte nicht erzeugt werden." };
}

export interface AdminPackageBookingInput {
  customerType: "business" | "privat";
  company: string;
  name: string;
  email: string;
  phone: string;
  occasion: string;
  eventDate: string;
  days: number;
  location: string;
  guestCount: string;
  packageIds: string[];
  extraIds: string[];
  pickup: string;
  access: { level: string; help: string | null } | null;
  note: string;
  /** Woher kommt die Buchung (WhatsApp, Telefon, Empfehlung …) – für die Statistik. */
  channel: string;
  /** Bestandsbuchung: Mietvertrag liegt schon vor (Papier/PDF) – kein digitaler Vertrag. */
  contractOnFile?: boolean;
  /** Sofort bestätigen, aber noch keine Mail – Portal-Zugang später per Knopf senden. */
  confirmSilently?: boolean;
  /** Barzahlung vor Ort abgesprochen (nur Privat): „Bar“ ist im Mietvertrag vorausgewählt. */
  cashAgreed?: boolean;
  /** Abweichungen laut schriftlichem Angebot (optional). */
  offer?: { number: string; freeExtraIds: string[]; travelIncluded: boolean; adjustmentLabel: string; adjustmentAmount: string } | null;
}

/**
 * Admin legt eine Buchung mit Paket an (z. B. nach Telefonat) – sie läuft
 * danach genau wie eine Website-Anfrage: Preis, Mietvertrag, Kundenportal.
 * Mails gehen erst mit „Bestätigen“ unter Anfragen raus.
 */
export async function createAdminPackageBooking(raw: AdminPackageBookingInput): Promise<{ error?: string; bookingId?: string; lifecycle?: string; busy?: string[] }> {
  if (!(await isAdminAuthenticated())) return { error: "Nicht angemeldet." };
  const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const customerType = raw.customerType === "business" ? "business" : "privat";
  const eventDate = str(raw.eventDate, 10);
  const packageIds = (Array.isArray(raw.packageIds) ? raw.packageIds : []).map((x) => str(x, 40)).slice(0, 6);
  const products = packageIds.map((id) => PACKAGES.find((p) => p.id === id)?.product).filter((p): p is DeviceKey => Boolean(p));
  const guests = Number(raw.guestCount);
  const input: InquiryInput = {
    customerType,
    occasion: str(raw.occasion, 80),
    packageIds,
    extraIds: (Array.isArray(raw.extraIds) ? raw.extraIds : []).map((x) => str(x, 40)).slice(0, 12),
    days: Number(raw.days) || 1,
    eventDate,
    location: str(raw.location, 200),
    guestCount: Number.isFinite(guests) && guests > 0 ? Math.min(Math.round(guests), 100000) : null,
    duration: null,
    company: customerType === "business" ? str(raw.company, 120) || null : null,
    name: str(raw.name, 120),
    email: str(raw.email, 200).toLowerCase(),
    phone: str(raw.phone, 40) || null,
    message: str(raw.note, 3000) || null,
    access: normalizeAccess(raw.access, products),
    pickup: PICKUP_OPTIONS.some((o) => o.id === raw.pickup) ? (raw.pickup as PickupId) : null,
    source: { source: "Admin", medium: "direkt angelegt", channel: DIRECT_CHANNELS.some((c) => c.id === raw.channel) ? raw.channel : "sonstiges" },
    layoutDraft: null,
    offer: (() => {
      const o = raw.offer;
      if (!o) return null;
      const amount = Math.round(Number(String(o.adjustmentAmount ?? "").replace(",", ".")) * 100) / 100;
      const terms = {
        number: str(o.number, 40) || null,
        freeExtraIds: (Array.isArray(o.freeExtraIds) ? o.freeExtraIds : []).map((x) => str(x, 40)).slice(0, 12),
        travelIncluded: Boolean(o.travelIncluded),
        adjustment: Number.isFinite(amount) && amount !== 0 && Math.abs(amount) <= 5000 ? { label: str(o.adjustmentLabel, 120), amount } : null,
      };
      return terms.number || terms.freeExtraIds.length || terms.travelIncluded || terms.adjustment ? terms : null;
    })(),
  };

  if (!DIRECT_CHANNELS.some((c) => c.id === raw.channel)) return { error: "Bitte angeben, woher die Buchung kommt." };
  if (!input.name) return { error: "Bitte den Namen angeben." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(input.email)) return { error: "Bitte eine gültige E-Mail-Adresse angeben." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) return { error: "Bitte das Datum angeben." };
  if (!input.location) return { error: "Bitte die Adresse der Location angeben." };
  if (!products.length) return { error: "Bitte mindestens ein Paket wählen." };
  if (customerType === "business" && !input.company) return { error: "Bitte den Firmennamen angeben." };

  try {
    const r = await createBookingFromInquiry(input, { viaAdmin: true });
    let lifecycle: string = r.lifecycle;
    const cashAgreed = Boolean(raw.cashAgreed) && customerType === "privat";
    if (raw.contractOnFile || raw.confirmSilently || cashAgreed) {
      const patch: Record<string, unknown> = {};
      if (raw.contractOnFile) patch.contract_on_file = true;
      if (cashAgreed) patch.rest_payment_method = "bar";
      if (raw.confirmSilently) {
        patch.lifecycle = "bestaetigt";
        patch.confirmed_at = new Date().toISOString();
        patch.portal_invite_pending = true;
        lifecycle = "bestaetigt";
      }
      await createAdminClient().from("bookings").update(patch).eq("id", r.bookingId);
      if (raw.confirmSilently) await ensureVbFromBooking(r.bookingId).catch((e) => console.error("VisionBooth nach Bestätigung:", e));
      await logActivity(
        r.bookingId,
        raw.contractOnFile || raw.confirmSilently ? "bestandsbuchung" : "zahlart_vereinbart",
        [
          raw.confirmSilently && "Ohne Mail bestätigt – Portal-Zugang noch nicht verschickt",
          raw.contractOnFile && "Mietvertrag liegt bereits vor",
          cashAgreed && "Barzahlung vor Ort vereinbart",
        ].filter(Boolean).join(" · ")
      );
    }
    revalidatePath("/admin/anfragen");
    revalidatePath("/admin/dashboard");
    return { bookingId: r.bookingId, lifecycle, busy: r.busy.map((d) => PRODUCT_LABELS[d]) };
  } catch (err: any) {
    if (err?.message === "no_packages") return { error: "Das gewählte Paket passt nicht zum Kundentyp." };
    console.error("[admin-buchung]", err);
    return { error: "Buchung konnte nicht angelegt werden." };
  }
}

/** Bestandsbuchung: Vermerk „Mietvertrag liegt bereits vor“ setzen oder entfernen. */
export async function setContractOnFile(bookingId: string, onFile: boolean): Promise<InquiryActionResult> {
  if (!(await isAdminAuthenticated())) return { error: "Nicht angemeldet." };
  const { error } = await createAdminClient().from("bookings").update({ contract_on_file: onFile }).eq("id", bookingId);
  if (error) return { error: "Konnte nicht gespeichert werden." };
  await logActivity(bookingId, "vertrag_vermerk", onFile ? "Vermerk gesetzt: Mietvertrag liegt bereits vor" : "Vermerk entfernt: Mietvertrag wird digital im Portal unterschrieben");
  revalidatePath(`/admin/bookings/${bookingId}`);
  return { success: true };
}

/** Portal-Zugang an den Kunden schicken (Bestandsbuchung) – danach laufen die automatischen Mails normal. */
export async function sendPortalInvite(bookingId: string): Promise<InquiryActionResult> {
  if (!(await isAdminAuthenticated())) return { error: "Nicht angemeldet." };
  const supabase = createAdminClient();
  const { data: b } = await supabase.from("bookings").select("*").eq("id", bookingId).maybeSingle();
  if (!b) return { error: "Buchung nicht gefunden." };
  if (!b.email) return { error: "Für diese Buchung ist keine E-Mail-Adresse hinterlegt." };
  if (b.lifecycle !== "bestaetigt") return { error: "Bitte die Buchung zuerst bestätigen." };

  const mail = portalInviteMail(toMailBooking(b), { contractOnFile: Boolean(b.contract_on_file) });
  const r = await sendEmail({ to: b.email, ...mail });
  if (!r.sent) return { error: "Die Mail konnte nicht verschickt werden. Bitte später erneut versuchen." };

  await supabase.from("bookings").update({ portal_invite_pending: false }).eq("id", bookingId);
  await logActivity(
    bookingId,
    "portal_zugang_gesendet",
    `📧 Mail an ${b.customer_name || b.couple_names} (${b.email}): „${mail.subject}“ – Grund: Portal-Zugang für Bestandsbuchung von dir verschickt.`
  );
  if (r.id) await logActivity(bookingId, "mail_portal_zugang", r.id);
  revalidatePath(`/admin/bookings/${bookingId}`);
  return { success: true, mailSent: true };
}
