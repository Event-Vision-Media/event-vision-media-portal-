import "server-only";
import { getLatestContract } from "@/lib/contract-server";
import { usesSie } from "@/lib/address";
import { formatCurrencyEUR } from "@/lib/format";
import type { PaymentSummary } from "@/lib/payments";
import type { Booking } from "@/lib/types";

// Anzahlungsrechnung zu einer Buchung – Vorschlag für Lexware (Admin prüft und klickt).
// Adresse aus dem unterschriebenen Vertrag (bei Firmen ggf. abweichende Rechnungsanschrift),
// im Admin vor dem Erstellen änderbar.

/** Zahlungsziel der Anzahlung laut Vertrag */
export const DEPOSIT_PAY_DAYS = 7;

/**
 * Steuer auf der Rechnung. Bis Ende 2026 Kleinunternehmer (§ 19 UStG). Ab 2027 gesperrt, bis die
 * Umsatzsteuer-Umstellung (inkl. Anzahlungen 2026/Events 2027) mit dem Steuerberater geklärt ist.
 */
export function bookingTaxMode(now = new Date()): "kleinunternehmer" | null {
  const today = now.toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
  return today < "2027-01-01" ? "kleinunternehmer" : null;
}

export interface InvoiceAddress {
  name: string;
  supplement: string;
  street: string;
  zip: string;
  city: string;
}

export interface DepositInvoicePreview {
  amount: number;
  address: InvoiceAddress;
  /** Herkunft der Adresse – für den Hinweis im Admin */
  addressFrom: "vertrag" | "rechnungsanschrift" | "buchung";
  itemName: string;
  description: string;
  introduction: string;
  remark: string;
  /** Grund, warum (noch) keine Rechnung erstellt werden kann */
  blocked: string | null;
}

/** „45127 Essen“ → PLZ + Ort */
function splitZipCity(s: string | null | undefined): { zip: string; city: string } {
  const t = (s ?? "").trim();
  const m = /^(?:D-?\s*)?(\d{5})\s+(.+)$/i.exec(t);
  return m ? { zip: m[1], city: m[2].trim() } : { zip: "", city: t };
}

/** Freitext-Rechnungsanschrift (Firmen) grob in Felder zerlegen: …, Straße, PLZ Ort */
function parseBillingAddress(text: string, fallbackName: string): InvoiceAddress | null {
  const parts = text
    .split(/\n|,/)
    .map((x) => x.trim())
    .filter(Boolean);
  const zi = parts.findIndex((x) => /^(?:D-?\s*)?\d{5}\s+\S/.test(x));
  if (zi < 1) return null;
  const { zip, city } = splitZipCity(parts[zi]);
  const street = parts[zi - 1];
  const head = parts.slice(0, zi - 1);
  return { name: head[0] || fallbackName, supplement: head.slice(1).join(", "), street, zip, city };
}

const dateShort = (d: string) =>
  new Date(`${d}T12:00:00`).toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" });

export async function depositInvoicePreview(booking: Booking, p: PaymentSummary): Promise<DepositInvoicePreview | null> {
  if (!p.deposit || p.deposit <= 0 || p.depositPaid || p.total == null) return null;
  const contract = await getLatestContract(booking.id);
  const sie = usesSie(booking);

  const fallbackName = (booking.customer_name || booking.couple_names || "").trim();
  let addressFrom: DepositInvoicePreview["addressFrom"] = "buchung";
  let address: InvoiceAddress = { name: fallbackName, supplement: "", street: "", zip: "", city: "" };
  const billing = contract?.snapshot?.billing ?? null;
  if (contract) {
    const company = (contract.renter_company ?? "").trim();
    address = {
      name: company || contract.renter_name,
      supplement: company ? contract.renter_name : "",
      street: contract.renter_street ?? "",
      ...splitZipCity(contract.renter_zip_city),
    };
    addressFrom = "vertrag";
    if (billing?.address) {
      const parsed = parseBillingAddress(billing.address, address.name);
      if (parsed) {
        address = parsed;
        addressFrom = "rechnungsanschrift";
      }
    }
  }

  const date = dateShort(booking.event_date);
  const what = [booking.occasion, booking.location].map((x) => (x ?? "").trim()).filter(Boolean).join(", ");
  const lines = p.lines.filter((l) => l.name).map((l) => `• ${l.name}${l.price ? ` – ${l.price}` : ""}`);
  const description = [
    `Anzahlung für die Veranstaltung am ${date}${what ? ` (${what})` : ""}:`,
    ...lines,
    `Gesamtpreis ${formatCurrencyEUR(p.total)} · davon Anzahlung ${formatCurrencyEUR(p.deposit)}. Der Restbetrag von ${formatCurrencyEUR(p.total - p.deposit)} wird gesondert in Rechnung gestellt.`,
  ].join("\n");

  const introduction = sie
    ? "Vielen Dank für Ihre Buchung! Wie im Mietvertrag vereinbart, stellen wir Ihnen hiermit die Anzahlung in Rechnung."
    : "Vielen Dank für deine Buchung! Wie im Mietvertrag vereinbart, bekommst du hiermit die Rechnung über die Anzahlung.";
  const refs = [billing?.poNumber ? `Bestellnummer: ${billing.poNumber}` : "", billing?.costCenter ? `Kostenstelle: ${billing.costCenter}` : ""].filter(Boolean);
  const taxMode = bookingTaxMode();
  const remark = [
    sie
      ? `Bitte überweisen Sie den Betrag innerhalb von ${DEPOSIT_PAY_DAYS} Tagen unter Angabe der Buchungsnummer ${booking.booking_code}. Mit Eingang der Anzahlung ist Ihr Termin verbindlich reserviert.`
      : `Bitte überweise den Betrag innerhalb von ${DEPOSIT_PAY_DAYS} Tagen mit der Buchungsnummer ${booking.booking_code} als Verwendungszweck. Mit Eingang der Anzahlung ist dein Termin verbindlich reserviert.`,
    ...refs,
    taxMode === "kleinunternehmer" ? "Gemäß § 19 UStG wird keine Umsatzsteuer berechnet." : "",
  ]
    .filter(Boolean)
    .join("\n");

  return {
    amount: p.deposit,
    address,
    addressFrom,
    itemName: `Anzahlung – Buchung ${booking.booking_code}`,
    description,
    introduction,
    remark,
    blocked: taxMode ? null : "Ab 2027 erst nach der Umsatzsteuer-Umstellung – bis dahin bitte in Lexware von Hand schreiben.",
  };
}
