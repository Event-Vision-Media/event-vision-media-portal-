// Monatsbericht (Admin → Statistik → Monatsbericht): Was hat der Monat gebracht, was wurde in Werbung investiert?
// Reine Berechnung – die Seite lädt die Buchungen und Werbekosten und ruft buildMonthlyReport auf.
import { isPaidGoogle } from "@/lib/ads";
import { LEGACY_CHANNEL, directChannelLabel, isDirectBooking } from "@/lib/direct-channels";
import { PRODUCT_LABELS, type DeviceKey } from "@/lib/catalog";
import type { Booking } from "@/lib/types";

export type ReportBooking = Pick<Booking, "id" | "booking_code" | "customer_name" | "company" | "created_at" | "confirmed_at" | "event_date" | "lifecycle" | "total_price" | "product_type" | "inquiry_items" | "source">;

export interface MonthTotals {
  /** Neu gebucht: Zusage in diesem Monat */
  bookings: number;
  revenue: number;
}

export interface MonthlyReport {
  month: string;
  booked: MonthTotals;
  prev: MonthTotals;
  events: MonthTotals;
  spend: number | null;
  prevSpend: number | null;
  ads: {
    inquiries: number;
    /** davon (bis heute) gebucht */
    inquiriesBooked: number;
    /** Zusage in diesem Monat, Anfrage kam über eine Google-Anzeige */
    bookings: number;
    revenue: number;
    prevRevenue: number;
  };
  channels: { label: string; bookings: number; revenue: number }[];
  products: { label: string; count: number; revenue: number }[];
  /** Umsatz der Buchungen, der nicht auf Paketpreise entfällt (Extras, Anfahrt, Rabatte …) */
  extrasRevenue: number;
  /** Umsatz „neu gebucht“ der letzten 12 Monate (älteste zuerst) */
  history: { month: string; revenue: number }[];
  summary: string[];
  /** Nachgetragene Buchungen (schon vorher gebucht) – nicht in „neu gebucht“ */
  legacy: MonthTotals;
  /** Selbst angelegte Buchungen mit unklarer Herkunft (Sonstiges/ohne Angabe/nachgetragen) – zum Prüfen */
  review: { id: string; code: string; name: string; channel: string; revenue: number }[];
}

/** "2026-11" im deutschen Kalender (Europe/Berlin) */
export const monthOf = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" }).slice(0, 7);
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 15));
  return d.toISOString().slice(0, 7);
}
export const monthLabel = (month: string) => new Date(month + "-15T12:00:00Z").toLocaleDateString("de-DE", { month: "long", year: "numeric", timeZone: "UTC" });

/** Zeitpunkt der Zusage (ältere Buchungen ohne confirmed_at: Anlagedatum) */
const bookedAt = (b: ReportBooking) => b.confirmed_at ?? b.created_at;
const eur = (b: ReportBooking) => Number(b.total_price ?? 0);
const isLegacy = (b: ReportBooking) => isDirectBooking(b.inquiry_items?.source) && b.inquiry_items?.source?.channel === LEGACY_CHANNEL;
/** Zählt als neue Buchung (bestätigt, nicht nur nachgetragen) */
const isBooked = (b: ReportBooking) => b.lifecycle === "bestaetigt" && !isLegacy(b);

/** Woher kam die Buchung? */
export function channelOf(b: ReportBooking): string {
  const src = b.inquiry_items?.source;
  if (isDirectBooking(src)) return directChannelLabel(src?.channel);
  if (b.source !== "website") return "Vor dem Portal (ohne Angabe)";
  if (isPaidGoogle(src)) return "Google-Anzeige";
  const ref = `${src?.source ?? ""} ${src?.ref ?? ""}`.toLowerCase();
  if (/google|bing|ecosia|duckduckgo|yahoo/.test(ref)) return "Google & Co. (kostenlos)";
  if (/instagram|facebook|fb\.|tiktok|pinterest/.test(ref)) return "Instagram / Facebook";
  if (ref.trim()) return "Andere Website / Link";
  return "Website (direkt aufgerufen)";
}

function productLabel(product: string | null | undefined): string {
  return PRODUCT_LABELS[product as DeviceKey] ?? product ?? "Sonstiges";
}

export function buildMonthlyReport(all: ReportBooking[], spendByMonth: Record<string, number>, month: string): MonthlyReport {
  const prevMonth = shiftMonth(month, -1);
  const booked = all.filter((b) => isBooked(b) && monthOf(bookedAt(b)) === month);
  const bookedPrev = all.filter((b) => isBooked(b) && monthOf(bookedAt(b)) === prevMonth);
  // Events: alles, was in diesem Monat stattfindet – auch Nachgetragenes
  const events = all.filter((b) => b.lifecycle === "bestaetigt" && b.event_date.slice(0, 7) === month);
  const legacy = all.filter((b) => b.lifecycle === "bestaetigt" && isLegacy(b) && monthOf(bookedAt(b)) === month);
  const review = all
    .filter((b) => b.lifecycle === "bestaetigt" && isDirectBooking(b.inquiry_items?.source) && monthOf(bookedAt(b)) === month)
    .filter((b) => ["sonstiges", LEGACY_CHANNEL, "", undefined].includes(b.inquiry_items?.source?.channel ?? ""))
    .map((b) => ({ id: b.id, code: b.booking_code, name: b.company || b.customer_name || "", channel: b.inquiry_items?.source?.channel ?? "", revenue: eur(b) }));
  const sum = (list: ReportBooking[]) => list.reduce((s, b) => s + eur(b), 0);

  // Google-Anzeigen
  const adInquiries = all.filter((b) => b.source === "website" && !isDirectBooking(b.inquiry_items?.source) && isPaidGoogle(b.inquiry_items?.source) && monthOf(b.created_at) === month);
  const adBooked = booked.filter((b) => channelOf(b) === "Google-Anzeige");
  const adBookedPrev = bookedPrev.filter((b) => channelOf(b) === "Google-Anzeige");

  // Herkunft
  const ch = new Map<string, { bookings: number; revenue: number }>();
  for (const b of booked) {
    const k = channelOf(b);
    const c = ch.get(k) ?? { bookings: 0, revenue: 0 };
    c.bookings++;
    c.revenue += eur(b);
    ch.set(k, c);
  }

  // Produkte: Paketpreise; der Rest (Extras, Anfahrt, Rabatte) separat
  const pr = new Map<string, { count: number; revenue: number }>();
  let extras = 0;
  for (const b of booked) {
    const pkgs = b.inquiry_items?.packages ?? [];
    if (!pkgs.length) {
      const k = b.product_type || "Sonstiges";
      const p = pr.get(k) ?? { count: 0, revenue: 0 };
      p.count++;
      p.revenue += eur(b);
      pr.set(k, p);
      continue;
    }
    let pkgSum = 0;
    for (const pkg of pkgs) {
      const k = productLabel(pkg.product);
      const p = pr.get(k) ?? { count: 0, revenue: 0 };
      p.count++;
      p.revenue += Number(pkg.price ?? 0);
      pkgSum += Number(pkg.price ?? 0);
      pr.set(k, p);
    }
    extras += eur(b) - pkgSum;
  }

  const history = Array.from({ length: 12 }, (_, i) => shiftMonth(month, i - 11)).map((m) => ({
    month: m,
    revenue: sum(all.filter((b) => isBooked(b) && monthOf(bookedAt(b)) === m)),
  }));

  const report: MonthlyReport = {
    month,
    booked: { bookings: booked.length, revenue: sum(booked) },
    prev: { bookings: bookedPrev.length, revenue: sum(bookedPrev) },
    events: { bookings: events.length, revenue: sum(events) },
    spend: spendByMonth[month] ?? null,
    prevSpend: spendByMonth[prevMonth] ?? null,
    ads: {
      inquiries: adInquiries.length,
      inquiriesBooked: adInquiries.filter(isBooked).length,
      bookings: adBooked.length,
      revenue: sum(adBooked),
      prevRevenue: sum(adBookedPrev),
    },
    channels: Array.from(ch.entries()).map(([label, c]) => ({ label, ...c })).sort((a, b) => b.revenue - a.revenue),
    products: Array.from(pr.entries()).map(([label, p]) => ({ label, ...p })).sort((a, b) => b.revenue - a.revenue),
    extrasRevenue: Math.round(extras * 100) / 100,
    history,
    summary: [],
    legacy: { bookings: legacy.length, revenue: sum(legacy) },
    review,
  };
  report.summary = summarize(report);
  return report;
}

const fmt = (n: number) => n.toLocaleString("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

/** Kurzfazit in ein paar Sätzen */
function summarize(r: MonthlyReport): string[] {
  const out: string[] = [];
  if (!r.booked.bookings) return ["In diesem Monat wurde noch nichts neu gebucht."];
  if (r.prev.revenue > 0) {
    const d = Math.round(((r.booked.revenue - r.prev.revenue) / r.prev.revenue) * 100);
    out.push(d >= 0 ? `${d} % mehr neu gebucht als im Vormonat.` : `${Math.abs(d)} % weniger neu gebucht als im Vormonat.`);
  }
  const earlier = r.history.slice(0, -1).filter((h) => h.revenue > 0);
  if (earlier.length >= 2 && earlier.every((h) => h.revenue < r.booked.revenue)) out.push("Bester Monat der letzten 12 Monate.");
  if (r.spend && r.spend > 0) {
    const roas = r.ads.revenue / r.spend;
    const per = roas.toLocaleString("de-DE", { maximumFractionDigits: 1 });
    out.push(
      roas >= 5
        ? `Google-Anzeigen lohnen sich deutlich: ${per} € Umsatz pro 1 € Werbung.`
        : roas >= 3
          ? `Google-Anzeigen rechnen sich: ${per} € Umsatz pro 1 € Werbung – da geht noch mehr.`
          : r.ads.bookings
            ? `Google-Anzeigen: nur ${per} € Umsatz pro 1 € Werbung – Kampagne prüfen.`
            : `Für ${fmt(r.spend)} Werbung kam in diesem Monat noch keine Buchung über eine Anzeige zustande.`
    );
  } else if (r.ads.bookings) {
    out.push(`Werbekosten für ${monthLabel(r.month)} sind noch nicht eingetragen – dann siehst du, ob sich die Anzeigen lohnen.`);
  }
  const top = r.products[0];
  if (top) out.push(`Stärkstes Produkt: ${top.label} (${fmt(top.revenue)}).`);
  return out;
}
