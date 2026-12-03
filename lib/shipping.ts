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

/** Rücksendung spätestens am ersten Werktag nach dem Event (Mo–Fr; Feiertage nicht berücksichtigt) */
export function returnDue(b: { event_date: string; event_days?: number | null }): string {
  let d = plus(eventEnd(b), 1);
  while ([0, 6].includes(new Date(d + "T12:00:00Z").getUTCDay())) d = plus(d, 1);
  return d;
}
