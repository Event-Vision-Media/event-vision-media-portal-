// Umsatzsteuer – eine Stelle für Portal, Angebot, Vertrag und Mails.
//
// Maßgeblich ist der Tag der Leistung (Event), nicht Buchung oder Zahlung:
//  · Event bis 31.12.2026          → Kleinunternehmer (§ 19 UStG), keine MwSt.
//  · Event ab 2027, Privat         → Preise sind Endpreise inkl. 19 % MwSt.
//  · Event ab 2027, Firma (neu)    → Positionen netto, 19 % MwSt. kommen oben drauf
//  · Event ab 2027, alte Anfragen  → vereinbarter Preis bleibt Endpreis (MwSt. ist enthalten)
//
// „Neu“ erkennt man am Merker inquiry_items.tax (setzt createBookingFromInquiry). In der Datenbank
// bleibt total_price immer die Summe der Positionen – bei neuen Firmen-Buchungen also NETTO.
// Zum Anzeigen, Bezahlen und für die Anzahlung deshalb immer grossTotal()/toGross() benutzen.

export const VAT_FROM = "2027-01-01";
export const VAT_RATE = 19;
export const TAX_MARK = "ab2027";

export type TaxMode = "keine" | "enthalten" | "zzgl";

export interface TaxBooking {
  event_date: string;
  event_days?: number | null;
  customer_type?: "business" | "privat" | null;
  inquiry_items?: { tax?: string | null } | null;
}

/** Letzter Veranstaltungstag (YYYY-MM-DD) – mehrtägige Events zählen mit ihrem Ende. */
function lastDay(b: TaxBooking): string {
  const d = new Date(`${b.event_date.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + Math.max(1, b.event_days ?? 1) - 1);
  return d.toISOString().slice(0, 10);
}

export function taxMode(b: TaxBooking): TaxMode {
  if (!b.event_date || lastDay(b) < VAT_FROM) return "keine";
  return b.customer_type === "business" && b.inquiry_items?.tax === TAX_MARK ? "zzgl" : "enthalten";
}

const cents = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Zu zahlender Betrag aus der Summe der Positionen. */
export function toGross(mode: TaxMode, sum: number): number {
  return mode === "zzgl" ? cents(sum + cents((sum * VAT_RATE) / 100)) : sum;
}

/** Zu zahlender Gesamtpreis der Buchung (null = kein Preis hinterlegt). */
export function grossTotal(b: TaxBooking & { total_price: number | null }): number | null {
  return b.total_price == null ? null : toGross(taxMode(b), Number(b.total_price));
}

/** Netto und MwSt. als eigene Zeilen über dem Gesamtbetrag – nur bei neuen Firmen-Buchungen. */
export function vatRows(mode: TaxMode, sum: number | null): { name: string; amount: number }[] {
  if (mode !== "zzgl" || sum == null) return [];
  return [
    { name: "Summe netto", amount: sum },
    { name: `zzgl. ${VAT_RATE} % MwSt.`, amount: cents(toGross(mode, sum) - sum) },
  ];
}

export function taxNote(mode: TaxMode): string {
  if (mode === "keine") return "Alle Preise sind Endpreise. Gemäß § 19 UStG (Kleinunternehmerregelung) wird keine Umsatzsteuer berechnet.";
  if (mode === "enthalten") return `Alle Preise sind Endpreise inkl. ${VAT_RATE} % MwSt.`;
  return `Einzelpreise netto, Gesamtbetrag inkl. ${VAT_RATE} % MwSt.`;
}
