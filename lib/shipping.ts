// Versand (Audiogästebuch per Paket): Versanddienste, Link zur Sendungsverfolgung, Rücksende-Frist.
import { handoverFor, type DeviceKey } from "@/lib/catalog";

export const CARRIERS = {
  dhl: { label: "DHL", url: (n: string) => `https://www.dhl.de/de/privatkunden/pakete-empfangen/verfolgen.html?piececode=${encodeURIComponent(n)}` },
  hermes: { label: "Hermes", url: (n: string) => `https://www.myhermes.de/empfangen/sendungsverfolgung/sendungsinformation#${encodeURIComponent(n)}` },
  dpd: { label: "DPD", url: (n: string) => `https://tracking.dpd.de/status/de_DE/parcel/${encodeURIComponent(n)}` },
  gls: { label: "GLS", url: (n: string) => `https://gls-group.com/DE/de/paketverfolgung?match=${encodeURIComponent(n)}` },
} as const;
export type CarrierId = keyof typeof CARRIERS;

export function trackingUrl(carrier: string | null | undefined, tracking: string | null | undefined): string | null {
  const c = CARRIERS[(carrier ?? "") as CarrierId];
  return c && tracking ? c.url(tracking.replace(/\s+/g, "")) : null;
}

/** Wird mindestens ein Gerät dieser Buchung verschickt? */
export function hasShipping(items: { packages?: { id: string; product: string }[]; extras?: { id: string }[] } | null | undefined): boolean {
  const ex = new Set((items?.extras ?? []).map((e) => e.id));
  return (items?.packages ?? []).some((p) => handoverFor(p.product as DeviceKey, p.id, ex) === "versand");
}

const plus = (iso: string, d: number) => {
  const x = new Date(iso + "T12:00:00Z");
  x.setUTCDate(x.getUTCDate() + d);
  return x.toISOString().slice(0, 10);
};

/** Letzter Eventtag (mehrtägige Events) */
export function eventEnd(b: { event_date: string; event_days?: number | null }): string {
  return plus(b.event_date, Math.max(1, b.event_days ?? 1) - 1);
}

const weekend = (iso: string) => [0, 6].includes(new Date(iso + "T12:00:00Z").getUTCDay());

/** Rücksendung spätestens am ersten Werktag nach dem Event (Mo–Fr; Feiertage nicht berücksichtigt) */
export function returnDue(b: { event_date: string; event_days?: number | null }): string {
  let d = plus(eventEnd(b), 1);
  while (weekend(d)) d = plus(d, 1);
  return d;
}

/** Ankunft beim Kunden spätestens am letzten Werktag vor dem Event (so steht es im Vertrag, § Versand). */
export function arrivalBy(b: { event_date: string }): string {
  let d = plus(b.event_date, -1);
  while (weekend(d)) d = plus(d, -1);
  return d;
}

/** Für dich: spätestens an diesem Werktag abschicken (2 Werktage Puffer vor der Ankunft). */
export function shipBy(b: { event_date: string }): string {
  let d = arrivalBy(b);
  for (let n = 0; n < 2; ) {
    d = plus(d, -1);
    if (!weekend(d)) n++;
  }
  return d;
}

/** "Fr, 25.06.2027" */
export function shipDayText(iso: string): string {
  const d = new Date(iso + "T12:00:00Z");
  const wd = d.toLocaleDateString("de-DE", { weekday: "short", timeZone: "Europe/Berlin" });
  const date = d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Berlin" });
  return `${wd}, ${date}`;
}

/** Texte für Vertrag (§ 1) bei reinem Versand – statt Abhol-/Rückgabetermin bei uns. */
export function shippingWindows(b: { event_date: string; event_days?: number | null }): { handover: string; ret: string } {
  return {
    handover: `Ankunft per Paket spätestens ${shipDayText(arrivalBy(b))}`,
    ret: `Rücksendung spätestens ${shipDayText(returnDue(b))} (mit beiliegendem Rücksendeetikett)`,
  };
}
