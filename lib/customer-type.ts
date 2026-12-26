// Offene Anfrage von Privat auf Firma umstellen (oder zurück) – Rechnung für Vorschau und Speichern.
import { EXTRAS, PACKAGES } from "@/lib/catalog";
import { grossTotal } from "@/lib/tax";

export type CustomerType = "privat" | "business";

const VB_SWAP: Record<CustomerType, [from: string, to: string]> = {
  business: ["visionbooth", "visionbooth-firma"],
  privat: ["visionbooth-firma", "visionbooth"],
};

/**
 * Positionen und Preis nach dem Wechsel. Alle vereinbarten Preise bleiben stehen, nur die VisionBooth
 * hat für Firmen einen eigenen Preis. Leistungen, die es nur für die andere Kundenart gibt, verhindern den Wechsel.
 */
export function switchCustomerType(b: any, to: CustomerType): { error: string } | { items: any; total: number | null; gross: number | null; note: string | null } {
  const items = b.inquiry_items ?? {};
  const [from, next] = VB_SWAP[to];
  const target = EXTRAS.find((e) => e.id === next);
  let diff = 0;
  let note: string | null = null;
  const extras = (items.extras ?? []).map((e: any) => {
    if (e.id !== from || !target) return e;
    // Als Geschenk (0 €) vereinbart: bleibt kostenlos
    const price = Number(e.price) > 0 ? target.price : 0;
    diff += price - Number(e.price);
    if (price !== Number(e.price)) note = `VisionBooth kostet dann ${price} € statt ${e.price} €.`;
    return { ...e, id: target.id, name: Number(e.price) > 0 ? target.name : e.name, price };
  });
  const blocked = [
    ...(items.packages ?? []).filter((p: any) => to === "privat" && PACKAGES.find((x) => x.id === p.id)?.businessOnly).map((p: any) => p.name),
    ...extras.filter((e: any) => { const c = EXTRAS.find((x) => x.id === e.id); return c && (to === "privat" ? c.businessOnly : c.privateOnly); }).map((e: any) => e.name),
  ];
  if (blocked.length) return { error: `${blocked.join(", ")} gibt es nur für ${to === "privat" ? "Firmen" : "Privatkunden"} – bitte erst in den Buchungsdetails ändern.` };
  if (to === "privat" && Number(b.event_days ?? 1) > 1) return { error: "Mehrere Tage gibt es nur für Firmen." };

  const total = b.total_price == null ? null : Number(b.total_price) + diff;
  const nextItems = { ...items, extras, ...(items.total != null ? { total: Number(items.total) + diff } : {}) };
  return { note, items: nextItems, total, gross: grossTotal({ ...b, customer_type: to, inquiry_items: nextItems, total_price: total }) };
}
