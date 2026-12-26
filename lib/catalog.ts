// Preiskatalog für Website-Anfragen.
//
// Pakete, Extras und Preise stehen in lib/catalog-data.json – dieselbe Datei
// liest auch die Website (build.py) beim Bauen. Die Website zeigt nur
// einen Richtpreis an – verbindlich ist ausschließlich die Berechnung hier auf
// dem Server, damit Preise im Browser nicht manipuliert werden können.

import type { ProductType } from "@/lib/types";
// Einzige Quelle für Pakete, Extras und Preise (auch die Website liest diese Datei)
import catalogData from "@/lib/catalog-data.json";
import type { AccessInfo } from "@/lib/types";

export type DeviceKey = "spiegel" | "fotobox" | "360" | "audio" | "love";

export interface CatalogPackage {
  id: string;
  product: DeviceKey;
  name: string;
  price: number;
  /** Nur für Businesskunden wählbar (Firmenpakete Business und Premium). */
  businessOnly?: boolean;
  /** Stufe des Firmenpakets – Upgrades bleiben innerhalb derselben Stufe. */
  tier?: string;
  /** Wird nicht mehr angeboten, gilt aber für bestehende Buchungen weiter (früheres Firmen-Komplett). */
  retired?: boolean;
  /** Extras, die im Paketpreis bereits enthalten sind. */
  bundle?: string[];
}

export interface CatalogExtra {
  id: string;
  name: string;
  price: number;
  /** "ab"-Preis: Endpreis hängt vom Aufwand ab. */
  from?: boolean;
  /** Nur für Businesskunden wählbar. */
  businessOnly?: boolean;
  /** Nur für Privatkunden wählbar (Business erhält es über Corporate Branding). */
  privateOnly?: boolean;
  /** Produkte, zu denen das Extra passt. */
  for: DeviceKey[];
  /** Name des passenden Eintrags in public.extras (falls vorhanden). */
  dbExtraName?: string;
  /** Normalpreis bei Kundenpreis-Extras (z. B. VisionBooth) – wird durchgestrichen gezeigt. */
  listPrice?: number;
  /** Leistungen, die im Angebot unter dem Extra stehen. */
  features?: string[];
}

/** VisionBooth als Extra in Anfrage/Angebot (Privat bzw. Firma) – wird bei der Bestätigung automatisch angelegt. */
export const VB_EXTRA_IDS = ["visionbooth", "visionbooth-firma"] as const;

/** Steckt die VisionBooth in der Buchung – als Extra oder im Paket (Premium)? Dann mit Preis (im Paket: 0 €), sonst null. */
export function vbExtraIn(items: { packages?: { id: string }[]; extras?: { id: string; price: number }[] } | null | undefined): { id: string; price: number; inPackage?: boolean } | null {
  const isVb = (id: string) => (VB_EXTRA_IDS as readonly string[]).includes(id);
  const e = (items?.extras ?? []).find((x) => isVb(x.id));
  if (e) return { id: e.id, price: Number(e.price) || 0 };
  const bundled = Array.from(includedExtraIds(items)).find(isVb);
  return bundled ? { id: bundled, price: 0, inPackage: true } : null;
}

export const PRODUCT_LABELS: Record<DeviceKey, string> = {
  spiegel: "Fotospiegel",
  fotobox: "Fotobox",
  "360": "360° Video Booth",
  audio: "Audiogästebuch",
  love: "LOVE XXL",
};

/** Zuordnung zu bookings.product_type (bestehende Werte im Portal). */
export const PRODUCT_TYPE_BY_DEVICE: Record<DeviceKey, ProductType> = {
  spiegel: "Fotospiegel",
  fotobox: "Fotobox",
  "360": "360 Video Booth",
  audio: "Audiogästebuch",
  love: "LOVE Buchstaben",
};

export const DEVICE_BY_PRODUCT_TYPE: Record<string, DeviceKey> = {
  Fotospiegel: "spiegel",
  Fotobox: "fotobox",
  "360 Video Booth": "360",
  "Audiogästebuch": "audio",
  "LOVE Buchstaben": "love",
};

/** Hauptgeräte, die im Portal auch als "Exclusive Extra" existieren (Name in public.extras). */
export const EXTRA_NAME_BY_DEVICE: Partial<Record<DeviceKey, string>> = {
  audio: "Audiogästebuch",
  love: "XXL-LOVE Leuchtbuchstaben",
};

export const PACKAGES: CatalogPackage[] = catalogData.packages.map((p) => ({
  id: p.id,
  product: p.product as DeviceKey,
  name: p.name,
  price: p.price,
  businessOnly: "businessOnly" in p ? Boolean(p.businessOnly) : undefined,
  bundle: "bundle" in p ? (p.bundle as string[]) : undefined,
  tier: "tier" in p ? String(p.tier) : undefined,
  retired: "retired" in p ? Boolean(p.retired) : undefined,
}));

/** Preis, nach dem Folgetage berechnet werden: bei den Firmenpaketen Business/Premium das Grundpaket, sonst der Paketpreis. */
function dayPrice(id: string, price: number): number {
  return PACKAGES.find((p) => p.id === id)?.tier ? PACKAGES.find((p) => p.id === basePackageId(id))?.price ?? price : price;
}

/** Grundpaket ohne Firmenleistungen, z. B. „Fotobox Premium“ → fotobox-komplett. */
export function basePackageId(id: string): string {
  const p = catalogData.packages.find((x) => x.id === id);
  return p && "businessOnly" in p && p.businessOnly && "includes" in p && p.includes ? basePackageId(p.includes) : id;
}

/** IDs der Extras, die in den gebuchten Paketen enthalten sind (z. B. Betreuung im Firmen-Komplett). */
export function includedExtraIds(items: { packages?: { id: string }[] } | null | undefined): Set<string> {
  return new Set((items?.packages ?? []).flatMap((p) => PACKAGES.find((x) => x.id === p.id)?.bundle ?? []));
}

/** Corporate Branding gebucht (als Extra oder im Paket enthalten)? */
export function hasBrandingBooked(items: { packages?: { id: string }[]; extras?: { id: string }[] } | null | undefined): boolean {
  return (items?.extras ?? []).some((e) => e.id === "branding") || includedExtraIds(items).has("branding");
}

/** Premium-Layout ohne Aufpreis: eigens gebucht/freigeschaltet oder Teil von Corporate Branding. */
export function premiumLayoutIncluded(b: {
  premium_layout_included?: boolean | null;
  inquiry_items?: { packages?: { id: string }[]; extras?: { id: string }[] } | null;
}): boolean {
  return Boolean(b.premium_layout_included) || hasBrandingBooked(b.inquiry_items);
}

/**
 * Namen (public.extras) der im Paket enthaltenen Extras. Sie werden bei der
 * Buchung mit 0 € in booking_extras eingetragen – so wählt der Kunde z. B.
 * das Hintergrund-Motiv im Portal, ohne dass etwas extra berechnet wird.
 */
export function bundledExtraNames(items: { packages?: { id: string }[] } | null | undefined): string[] {
  return Array.from(includedExtraIds(items))
    .map((id) => EXTRAS.find((e) => e.id === id)?.dbExtraName)
    .filter((n): n is string => Boolean(n));
}

/** Extra-Namen, die eine Buchung bereits als Website-Paket enthält. */
export function extraNamesCoveredByPackages(items: { packages?: { product: string }[] } | null | undefined): string[] {
  return (items?.packages ?? [])
    .map((p) => EXTRA_NAME_BY_DEVICE[p.product as DeviceKey])
    .filter((n): n is string => Boolean(n));
}

/** Leistungsumfang eines Pakets – "Alles aus dem …-Paket" wird aufgelöst (für den Mietvertrag). */
export function packageFeatures(id: string): string[] {
  const p = catalogData.packages.find((x) => x.id === id);
  if (!p) return [];
  const own = p.features.filter((f) => !/^Alles aus dem /.test(f));
  const inherited = "includes" in p && p.includes ? packageFeatures(p.includes) : [];
  return [...inherited, ...own.filter((f) => !inherited.includes(f))];
}

/**
 * Was ein höheres Paket zusätzlich bietet – für Upgrade-Angebote im
 * Kundenportal (nur die Unterschiede zum nächstkleineren Paket).
 */
export const PACKAGE_UPGRADE_PERKS: Record<string, string[]> = {
  "spiegel-gold": ["Prunkvoller goldener Barock-Rahmen", "Der elegante Klassiker – unser Bestseller"],
  "spiegel-gold-business": ["Prunkvoller goldener Barock-Rahmen", "Der elegante Klassiker – unser Bestseller"],
  "spiegel-gold-premium": ["Prunkvoller goldener Barock-Rahmen", "Der elegante Klassiker – unser Bestseller"],
  "360-komfort": ["Lieferung, Auf- & Abbau durch uns", "Kurze Einweisung vor Ort"],
  "360-premium": ["Professionelles iPad mit Booth-Software", "Automatische Slow Motion & Effekte", "Sofort-Download per QR-Code"],
  "audio-komfort": ["Leuchtschild „Audio Guest Book“", "Gästebuch-Spiel: Wählscheibe mit witzigen Aufgaben per QR-Code"],
  "audio-premium": ["Stehtisch mit Husse für stilvolle Präsentation", "Alles aus dem Komfort-Paket"],
  "love-fullservice": ["Lieferung, Aufbau & Abholung durch uns", "Kein Transport und kein Aufbau nötig"],
};

export interface UpgradeOffer {
  from: CatalogPackage;
  to: CatalogPackage;
  diff: number;
  perks: string[];
}

/** Nächsthöheres Paket je gebuchtem Paket (gleiches Produkt, höherer Preis). */
export function upgradeOffers(bookedPackageIds: string[]): UpgradeOffer[] {
  return bookedPackageIds
    .map((id) => PACKAGES.find((p) => p.id === id))
    .filter((p): p is CatalogPackage => Boolean(p))
    .map((from) => {
      const to = PACKAGES.filter((p) => p.product === from.product && p.price > from.price && !p.retired && !from.retired && Boolean(p.businessOnly) === Boolean(from.businessOnly) && p.tier === from.tier)
        .sort((x, y) => x.price - y.price)[0];
      return to ? { from, to, diff: to.price - from.price, perks: PACKAGE_UPGRADE_PERKS[to.id] ?? [] } : null;
    })
    .filter((o): o is UpgradeOffer => Boolean(o));
}

export const EXTRAS: CatalogExtra[] = catalogData.extras.map((e) => ({
  id: e.id,
  name: e.name,
  price: e.price,
  from: e.from || undefined,
  businessOnly: "businessOnly" in e ? Boolean(e.businessOnly) : undefined,
  privateOnly: "privateOnly" in e ? Boolean(e.privateOnly) : undefined,
  for: e.for as DeviceKey[],
  dbExtraName: "dbExtraName" in e ? e.dbExtraName : undefined,
  listPrice: "listPrice" in e ? Number(e.listPrice) : undefined,
  features: "features" in e ? (e.features as string[]) : undefined,
}));

/** Normalpreis zum Durchstreichen, wenn ein Extra zum Kundenpreis gebucht ist (z. B. VisionBooth 59 € statt 129 €). */
export function extraWasPrice(e: { id?: string; price: number }): number | null {
  const list = EXTRAS.find((x) => x.id === e.id)?.listPrice;
  return list && e.price > 0 && list > e.price ? list : null;
}

/** Leistungen eines Extras fürs Angebot (z. B. welche VisionBooth-Variante). */
export function extraFeatures(id: string | undefined): string[] {
  return EXTRAS.find((x) => x.id === id)?.features ?? [];
}

/** Jeder weitere Veranstaltungstag ist so viel günstiger (nur Pakete, nur Business). */
export const FOLLOWUP_DISCOUNT: number = catalogData.followupDiscount;

/**
 * Mindestvorlauf in Tagen für eine automatische Reservierung. Kurzfristigere
 * Anfragen landen als "anfrage" beim Admin, da Layout & Planung Zeit brauchen.
 */
export const MIN_LEAD_DAYS = 7;

/** Tage zwischen heute und dem Eventdatum (YYYY-MM-DD), Zeitzone Europe/Berlin. */
export function daysUntil(eventDate: string): number {
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
  return Math.round((Date.parse(eventDate + "T00:00:00Z") - Date.parse(today + "T00:00:00Z")) / 86_400_000);
}

/**
 * Beschreibt den Mehrtages-Aufschlag einer Auswahl, z. B.
 * { label: "+ 2 Folgetage (je −20 %)", amount: 718 } – oder null bei 1 Tag.
 */
export function followupLine(items: { packages?: { id?: string; price: number }[]; days?: number; packagesTotal?: number } | null | undefined) {
  const days = items?.days ?? 1;
  if (!items || days <= 1) return null;
  const base = (items.packages ?? []).reduce((sum, p) => sum + p.price, 0);
  const amount = (items.packagesTotal ?? base) - base;
  const n = days - 1;
  // Firmenpakete: Logo, Hintergrund & Co. sind einmal bezahlt, Folgetage kosten nur die Gerätemiete
  const deviceOnly = (items.packages ?? []).some((p) => PACKAGES.find((x) => x.id === p.id)?.tier);
  return { label: `+ ${n} Folgetag${n > 1 ? "e" : ""} (${deviceOnly ? "nur Gerätemiete, " : ""}je −${Math.round(FOLLOWUP_DISCOUNT * 100)} %)`, amount };
}
export const MAX_EVENT_DAYS = 6;

export type Handover = "lieferung" | "abholung" | "versand";

/**
 * LOVE XXL zur Selbstabholung: Abholung am Vortag, Rückgabe am Tag danach.
 * Die Buchstaben sind in dieser Zeit belegt (Verfügbarkeit); die Termine im Mietvertrag
 * lassen sich deshalb nur in diesem Rahmen wählen (lib/slots.ts).
 */
export const LOVE_PICKUP_PACKAGE = "love-abholung";
/** Zusätzlich belegte Tage vor/nach dem Event je Gerät (bisher nur LOVE zur Selbstabholung). */
export function deviceBuffer(device: DeviceKey, packageIds: string[]): { before: number; after: number } {
  return device === "love" && packageIds.includes(LOVE_PICKUP_PACKAGE) ? { before: 1, after: 1 } : { before: 0, after: 0 };
}

/** Wie kommt das Gerät zum Mieter? */
export function handoverFor(device: DeviceKey, packageId: string | undefined, extraIds: Set<string>): Handover {
  if (device === "audio") {
    if (extraIds.has("audio-lieferung")) return "lieferung";
    if (extraIds.has("audio-versand")) return "versand";
    return "abholung";
  }
  if (packageId === "360-self" || packageId === "love-abholung") return "abholung";
  return "lieferung";
}

/** Übergabe einer ganzen Buchung für Beschriftungen: sobald wir ein Gerät liefern „lieferung“, sonst Selbstabholung bzw. Versand. */
export function bookingHandover(items: { packages?: { id: string; product: string }[]; extras?: { id: string }[] } | null | undefined): Handover {
  const pk = items?.packages ?? [];
  if (!pk.length) return "lieferung"; // ältere/manuelle Buchungen ohne Paketangaben
  const ex = new Set((items?.extras ?? []).map((e) => e.id));
  const kinds = pk.map((p) => handoverFor(p.product as DeviceKey, p.id, ex));
  if (kinds.includes("lieferung")) return "lieferung";
  return kinds.includes("abholung") ? "abholung" : "versand";
}

/** Beschriftung des Bereichs „Lieferung & Abholung“ passend zur Übergabe. */
export const HANDOVER_LABELS: Record<Handover, { title: string; first: string; second: string }> = {
  lieferung: { title: "Lieferung & Abholung", first: "Lieferung", second: "Abholung" },
  abholung: { title: "Abholung & Rückgabe", first: "Abholung bei uns", second: "Rückgabe" },
  versand: { title: "Versand & Rücksendung", first: "Versand", second: "Rücksendung" },
};

/** Liefern wir mindestens ein Gerät selbst aus? (dann: Abholzeit & Fahrtkosten) */
export function hasDelivery(packages: { id: string; product: DeviceKey }[], extraIds: string[]): boolean {
  const ex = new Set(extraIds);
  return packages.some((p) => handoverFor(p.product, p.id, ex) === "lieferung");
}

export type PickupOption = { id: PickupId; label: string; short: string; price: number };
export type PickupId = "folgetag" | "abend" | "nacht" | "spaetnacht";
export const PICKUP_OPTIONS = catalogData.pickup.options as PickupOption[];

/** Fahrtkosten: bis includedKm inklusive, danach Staffel; darüber individuelles Angebot. */
export const TRAVEL = catalogData.travel as { origin: string; includedKm: number; tiers: { upToKm: number; price: number }[] };
export const TRAVEL_MAX_KM = TRAVEL.tiers[TRAVEL.tiers.length - 1].upToKm;

export interface TravelInfo {
  /** Einfache Strecke mit dem Auto ab Firmensitz (gerundet), null = nicht ermittelt. */
  km: number | null;
  /** Aufpreis in € (0 = inklusive); null = individuelles Angebot bzw. unbekannt. */
  price: number | null;
  status: "ok" | "unknown" | "over";
  /** Vom Admin manuell gesetzt. */
  manual?: boolean;
}

export function travelFor(km: number | null): TravelInfo {
  if (km == null || !Number.isFinite(km)) return { km: null, price: null, status: "unknown" };
  const rounded = Math.round(km);
  if (rounded <= TRAVEL.includedKm) return { km: rounded, price: 0, status: "ok" };
  const tier = TRAVEL.tiers.find((t) => rounded <= t.upToKm);
  return tier ? { km: rounded, price: tier.price, status: "ok" } : { km: rounded, price: null, status: "over" };
}

type Line = { id: string; name: string; price: number; from: boolean };
const LOGISTICS_IDS = ["nachtabholung", "anfahrt"];

/** Positionen für Nachtabholung und Fahrtkosten. */
export function logisticsLines(pickupId?: string | null, travel?: TravelInfo | null): Line[] {
  const out: Line[] = [];
  const pickup = PICKUP_OPTIONS.find((o) => o.id === pickupId);
  if (pickup && pickup.price > 0) out.push({ id: "nachtabholung", name: pickup.label, price: pickup.price, from: false });
  if (travel?.status === "ok" && travel.price) out.push({ id: "anfahrt", name: `Anfahrt (ca. ${travel.km} km ab Essen)`, price: travel.price, from: false });
  if (travel?.status === "over") out.push({ id: "anfahrt", name: `Anfahrt (ca. ${travel.km} km) – nach Absprache`, price: 0, from: true });
  return out;
}

/** Abholung/Fahrtkosten einer bestehenden Anfrage ändern (Admin) und Summen neu berechnen. */
export function withLogistics<T extends { extras?: Line[] | { id: string; name: string; price: number; from?: boolean }[]; packagesTotal?: number; total?: number; isFromPrice?: boolean; pickup?: string | null; travel?: TravelInfo | null }>(
  items: T,
  pickupId: string | null,
  travel: TravelInfo | null
): T {
  const extras = [...(items.extras ?? []).filter((e) => !LOGISTICS_IDS.includes(e.id)).map((e) => ({ ...e, from: Boolean(e.from) })), ...logisticsLines(pickupId, travel)];
  const total = (items.packagesTotal ?? 0) + extras.reduce((s, e) => s + e.price, 0);
  return { ...items, extras, total, isFromPrice: extras.some((e) => e.from), pickup: pickupId, travel };
}

/** Kurztexte für Admin-Ansichten. */
export function pickupSummary(id?: string | null): { text: string; night: boolean } | null {
  const o = PICKUP_OPTIONS.find((x) => x.id === id);
  return o ? { text: o.price ? `${o.label} (+${o.price} €)` : o.label, night: o.price > 0 } : null;
}
export function travelSummary(t?: TravelInfo | null): { text: string; warn: boolean } | null {
  if (!t) return null;
  const m = t.manual ? " · manuell" : "";
  if (t.status === "unknown") return { text: "Entfernung unbekannt – bitte prüfen", warn: true };
  if (t.status === "over") return { text: `ca. ${t.km} km – individuelles Angebot nötig${m}`, warn: true };
  return { text: `ca. ${t.km} km · ${t.price ? `+${t.price} €` : "inklusive"}${m}`, warn: false };
}

/** Trageservice (2. Person), wenn der Aufstellort nicht ebenerdig erreichbar ist. */
export const CARRY_SERVICE = catalogData.carryService as { name: string; stufen: number; treppe: number; for: DeviceKey[] };

/** Nur gültige Angaben übernehmen; ohne Fotospiegel/Fotobox gibt es keine Zugangsabfrage. */
export function normalizeAccess(raw: unknown, products: DeviceKey[]): AccessInfo | null {
  if (!products.some((p) => CARRY_SERVICE.for.includes(p)) || !raw || typeof raw !== "object") return null;
  const r = raw as { level?: unknown; help?: unknown };
  const level = r.level === "ebenerdig" || r.level === "stufen" || r.level === "treppe" ? r.level : null;
  if (!level) return null;
  const help = level === "ebenerdig" ? null : r.help === "service" ? "service" : "helfer";
  return { level, help };
}

export interface PricedSelection {
  packages: { id: string; product: DeviceKey; name: string; price: number }[];
  extras: { id: string; name: string; price: number; from: boolean }[];
  days: number;
  packagesTotal: number;
  total: number;
  isFromPrice: boolean;
}

/**
 * Berechnet Pakete, Extras und Gesamtpreis aus den IDs der Anfrage.
 * Unbekannte oder unpassende IDs werden ignoriert.
 */
export function priceSelection(
  packageIds: string[],
  extraIds: string[],
  days: number,
  isBusiness: boolean,
  access?: AccessInfo | null,
  logistics?: { pickup?: PickupId | null; travel?: TravelInfo | null }
): PricedSelection {
  const seenProducts = new Set<DeviceKey>();
  const packages = packageIds
    .map((id) => PACKAGES.find((p) => p.id === id))
    .filter((p): p is CatalogPackage => {
      if (!p || seenProducts.has(p.product) || (p.businessOnly && !isBusiness)) return false;
      seenProducts.add(p.product);
      return true;
    })
    .map((p) => ({ id: p.id, product: p.product, name: p.name, price: p.price }));

  // Im Paket enthaltene Extras nicht zusätzlich berechnen
  const included = includedExtraIds({ packages });
  const extras = Array.from(new Set(extraIds))
    .map((id) => EXTRAS.find((e) => e.id === id))
    .filter((e): e is CatalogExtra =>
      Boolean(e) && !included.has(e!.id) && e!.for.some((k) => seenProducts.has(k)) && (!e!.businessOnly || isBusiness) && (!e!.privateOnly || !isBusiness)
    )
    .map((e) => ({ id: e.id, name: e.name, price: e.price, from: Boolean(e.from) }));
  if (access?.help === "service" && access.level !== "ebenerdig" && CARRY_SERVICE.for.some((k) => seenProducts.has(k))) {
    extras.push({ id: "trageservice", name: CARRY_SERVICE.name, price: CARRY_SERVICE[access.level], from: false });
  }
  if (hasDelivery(packages, extraIds)) extras.push(...logisticsLines(logistics?.pickup, logistics?.travel));

  const safeDays = isBusiness ? Math.min(Math.max(1, Math.round(days) || 1), MAX_EVENT_DAYS) : 1;
  const base = packages.reduce((sum, p) => sum + p.price, 0);
  // Folgetage: bei Firmenpaketen zählt nur das Gerät (Grundpaket) – der Aufpreis für Logo & Co. fällt einmal an
  const dayBase = packages.reduce((sum, p) => sum + dayPrice(p.id, p.price), 0);
  const packagesTotal = Math.round(base + dayBase * (safeDays - 1) * (1 - FOLLOWUP_DISCOUNT));
  const total = packagesTotal + extras.reduce((sum, e) => sum + e.price, 0);

  return { packages, extras, days: safeDays, packagesTotal, total, isFromPrice: extras.some((e) => e.from) };
}

/** Betreuung durch Personal: im Paket bzw. im Extra „Betreuung vor Ort“ enthaltene Stunden. */
export const STAFF_INCLUDED_HOURS = 5;
export const STAFF_MAX_EXTRA_HOURS = 6;

export interface StaffInfo {
  /** Gewünschter Beginn "HH:MM" (legt der Kunde im Portal fest). */
  start: string | null;
  /** Vereinbarte Stunden insgesamt. */
  hours: number;
  /** Vom Kunden gewünschte, noch nicht bestätigte Zusatzstunden. */
  requestedExtra: number;
}

type StaffItems = { extras?: { id: string }[]; packages?: { id: string }[]; staff?: { start?: string | null; hours?: number; requestedExtra?: number } | null };

/** Betreuung der Buchung – null, wenn keine Betreuung gebucht ist. */
export function staffFor(items: StaffItems | null | undefined): StaffInfo | null {
  const booked = (items?.extras ?? []).some((e) => e.id === "betreuung") || includedExtraIds(items).has("betreuung");
  if (!booked) return null;
  const s = items?.staff;
  return {
    start: s?.start && /^\d{2}:\d{2}$/.test(s.start) ? s.start : null,
    hours: s?.hours && s.hours >= STAFF_INCLUDED_HOURS ? s.hours : STAFF_INCLUDED_HOURS,
    requestedExtra: Math.max(0, Math.min(STAFF_MAX_EXTRA_HOURS, s?.requestedExtra ?? 0)),
  };
}

/** "19:00–24:00 Uhr (5 Std.)" bzw. "5 Std., Uhrzeit noch offen". */
export function staffLabel(st: StaffInfo): string {
  if (!st.start) return `${st.hours} Std., Uhrzeit noch offen`;
  const [h, m] = st.start.split(":").map(Number);
  const end = `${String((h + st.hours) % 24).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  return `${st.start}–${end} Uhr (${st.hours} Std.)`;
}

/**
 * Admin bestätigt die Betreuungsdauer: Zusatzstunden werden als eigene
 * Position (je „Weitere Betreuungsstunde“) berechnet, Gesamtpreis neu.
 */
export function withStaffHours<T extends { extras?: { id: string; name: string; price: number; from?: boolean }[]; packagesTotal?: number; total?: number; isFromPrice?: boolean; staff?: StaffItems["staff"] }>(
  items: T,
  hours: number
): T {
  const extraHours = Math.max(0, hours - STAFF_INCLUDED_HOURS);
  const unit = EXTRAS.find((e) => e.id === "betreuung-stunde")?.price ?? 59;
  const extras = (items.extras ?? []).filter((e) => e.id !== "betreuung-stunde").map((e) => ({ ...e, from: Boolean(e.from) }));
  if (extraHours > 0) {
    extras.push({ id: "betreuung-stunde", name: `${extraHours} weitere Betreuungsstunde${extraHours > 1 ? "n" : ""} (je ${unit} €)`, price: extraHours * unit, from: false });
  }
  const total = (items.packagesTotal ?? 0) + extras.reduce((s, e) => s + e.price, 0);
  return { ...items, extras, total, isFromPrice: extras.some((e) => e.from), staff: { ...(items.staff ?? {}), hours, requestedExtra: 0 } };
}

type OfferLine = { id: string; name: string; price: number; from?: boolean; listPrice?: number };

export const OFFER_FREE_SUFFIX = " (laut Angebot inklusive)";
/** Kombi-Vorteil: Lieferung des Audiogästebuchs gratis, wenn Fotospiegel/Fotobox dabei ist */
export const OFFER_COMBO_SUFFIX = " (Kombi-Vorteil)";
export const COMBO_EXTRA_ID = "audio-lieferung";

/** Kombi-Vorteil möglich? Fotospiegel oder Fotobox + Audiogästebuch mit Lieferung. */
export function comboEligible(products: string[], extraIds: string[]): boolean {
  return (products.includes("spiegel") || products.includes("fotobox")) && products.includes("audio") && extraIds.includes(COMBO_EXTRA_ID);
}

/**
 * Laut Angebot geschenktes Extra? Dann Name ohne Zusatz und der eigentliche Preis
 * (für die Anzeige „~~69 €~~ inklusive“). Ältere Buchungen ohne listPrice: Katalogpreis.
 */
export function freeExtraInfo(e: { id: string; name: string; price: number; listPrice?: number }): { name: string; listPrice: number } | null {
  if (Number(e.price) !== 0) return null;
  const listPrice = e.listPrice ?? EXTRAS.find((x) => x.id === e.id)?.price ?? 0;
  if (listPrice <= 0) return null;
  if (e.name.endsWith(OFFER_COMBO_SUFFIX)) return { name: `${e.name.slice(0, -OFFER_COMBO_SUFFIX.length)} · Kombi-Vorteil`, listPrice };
  if (e.name.endsWith(OFFER_FREE_SUFFIX)) return { name: e.name.slice(0, -OFFER_FREE_SUFFIX.length), listPrice };
  return null;
}

/**
 * Wendet Abweichungen laut Angebot an (Extras inklusive, Anfahrt inklusive,
 * Preisanpassung) und berechnet den Gesamtpreis neu. Idempotent – darf nach
 * jeder Neuberechnung (Upgrade, Logistik) erneut aufgerufen werden.
 */
export function applyOffer<T extends { extras?: OfferLine[]; packagesTotal?: number; total?: number; isFromPrice?: boolean }>(
  items: T,
  offer: { number?: string | null; freeExtraIds?: string[]; comboExtraIds?: string[]; travelIncluded?: boolean; adjustment?: { label: string; amount: number } | null; lines?: { label: string; amount: number }[] } | null | undefined
): T {
  if (!offer) return items;
  const free = new Set(offer.freeExtraIds ?? []);
  const combo = new Set(offer.comboExtraIds ?? []);
  const suffix = OFFER_FREE_SUFFIX;
  const extras = (items.extras ?? [])
    .filter((e) => e.id !== "angebot" && !e.id.startsWith("angebot-") && !(offer.travelIncluded && e.id === "anfahrt"))
    // Kombi-Vorteil wieder entfernt? Dann normaler Preis
    .map((e) => (!combo.has(e.id) && e.name.endsWith(OFFER_COMBO_SUFFIX) && e.price === 0 && e.listPrice ? { ...e, price: e.listPrice, name: e.name.slice(0, -OFFER_COMBO_SUFFIX.length) } : e))
    .map((e) =>
      combo.has(e.id)
        ? { ...e, price: 0, from: false, listPrice: e.listPrice ?? (e.price > 0 ? e.price : undefined), name: e.name.endsWith(OFFER_COMBO_SUFFIX) ? e.name : e.name + OFFER_COMBO_SUFFIX }
        : free.has(e.id)
        ? { ...e, price: 0, from: false, listPrice: e.listPrice ?? (e.price > 0 ? e.price : undefined), name: e.name.endsWith(suffix) ? e.name : e.name + suffix }
        : { ...e, from: Boolean(e.from) }
    );
  if (offer.adjustment && offer.adjustment.amount) {
    extras.push({ id: "angebot", name: offer.adjustment.label || `Anpassung laut Angebot${offer.number ? ` ${offer.number}` : ""}`, price: offer.adjustment.amount, from: false });
  }
  // Positionen aus einem Angebot über das Portal (z. B. „2 Zusatzstunden“, „Lieferung Köln“)
  (offer.lines ?? []).forEach((l, i) => {
    if (l.label && l.amount) extras.push({ id: `angebot-${i + 1}`, name: l.label, price: l.amount, from: false });
  });
  const total = (items.packagesTotal ?? 0) + extras.reduce((s, e) => s + e.price, 0);
  return { ...items, extras, total: Math.max(0, total), isFromPrice: extras.some((e) => e.from) };
}

export function formatEuro(value: number): string {
  const cents = Math.round(value * 100) % 100 !== 0;
  return `${value.toLocaleString("de-DE", { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: 2 })} €`;
}
