// VisionBooth-Pakete und Anlässe: daraus wird ein Event bei Buchung automatisch passend eingerichtet.
// Paket = Umfang (KI-Kontingent, Laufzeit, Business-Funktionen), Anlass = Design und Missionen.
// Der Kunde kann Design und Missionen danach im Kundenbereich anpassen.

import { VAT_FROM, VAT_RATE, toGross } from "@/lib/tax";

export type VbPlanId = "party" | "hochzeit" | "business" | "messe" | "addon-privat" | "addon-privat-ki" | "addon-firma";
export type VbOccasionId = "hochzeit" | "geburtstag" | "kindergeburtstag" | "babyparty" | "party" | "firma" | "weihnachtsfeier" | "messe" | "sonstiges";

/**
 * Umsatzsteuer: Es zählt der Eventtag. Bis 31.12.2026 Kleinunternehmer (§ 19 UStG), ab 2027 19 % MwSt.:
 * Privat-Pakete bleiben Endpreise, Business/Messe sind netto – die MwSt. kommt beim Bezahlen dazu.
 */
const vbVat = (eventDate: string | null | undefined) => (eventDate || new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" })) >= VAT_FROM;

/** Zu zahlender Betrag für ein Paket (price = ggf. schon mit Aktionsrabatt). */
export const vbPayable = (plan: { firma: boolean }, price: number, eventDate: string | null | undefined): number =>
  toGross(plan.firma && vbVat(eventDate) ? "zzgl" : "enthalten", price);

/** Steuerhinweis, wenn das Eventdatum feststeht (Übersicht, Bestätigung). */
export const vbTaxNote = (plan: { firma: boolean }, eventDate: string | null | undefined): string =>
  !vbVat(eventDate) ? "Gemäß § 19 UStG wird keine Umsatzsteuer berechnet." : `inkl. ${VAT_RATE} % MwSt.`;

/** Steuerhinweis unter den Paketen, bevor das Eventdatum bekannt ist. */
export const vbTaxHint = (firma: boolean): string => {
  const text = firma ? `Preise für Unternehmen zzgl. ${VAT_RATE} % MwSt.` : `Alle Preise inkl. ${VAT_RATE} % MwSt.`;
  return vbVat(null) ? text : `${text} Für Events bis 31.12.2026 wird gemäß § 19 UStG keine Umsatzsteuer berechnet.`;
};

/** Steuerart für die Lexware-Rechnung (Rechnungen aus 2026 sind noch ohne MwSt.). */
export const vbInvoiceTax = (): "kleinunternehmer" | "regel" => (vbVat(null) ? "regel" : "kleinunternehmer");

/** Spiele, die bei der Buchung gewählt und später im Kundenbereich geändert werden können. */
export interface VbGames {
  missions: boolean;
  reveal: boolean;
  leads: boolean;
  /** Foto-Glücksrad (ältere Buchungen ohne Feld = aus) */
  wheel?: boolean;
  /** Gästebuch-Grüße zum Foto */
  guestbook?: boolean;
}

export interface VbPlan {
  id: VbPlanId;
  label: string;
  /** Preisvorschlag in Euro (Anzeige; maßgeblich ist die Buchung) */
  price: number;
  /** Spalte vb_events.package (Abrechnungsart) */
  kind: "privat" | "business" | "addon";
  firma: boolean;
  aiLimit: number;
  aiPerGuest: number;
  /** Gäste-Link aktiv ab Event-Tag für so viele Tage */
  days: number;
  retentionDays: number;
  summary: string;
}

export const VB_PLANS: VbPlan[] = [
  { id: "party", label: "Classic", price: 79, kind: "privat", firma: false, aiLimit: 0, aiPerGuest: 0, days: 7, retentionDays: 90, summary: "Rahmen, Fotostreifen, Galerie, Spiele, Foto-Wand (optional)" },
  { id: "hochzeit", label: "Premium mit KI", price: 129, kind: "privat", firma: false, aiLimit: 150, aiPerGuest: 3, days: 14, retentionDays: 180, summary: "wie Classic + 150 KI-Bilder, 6 Monate Galerie" },
  { id: "business", label: "Business", price: 299, kind: "business", firma: true, aiLimit: 300, aiPerGuest: 3, days: 7, retentionDays: 90, summary: "Firmen-Design mit Logo, 300 KI-Bilder, Missionen für Teams" },
  { id: "messe", label: "Messe", price: 699, kind: "business", firma: true, aiLimit: 1000, aiPerGuest: 2, days: 5, retentionDays: 60, summary: "mehrtägig, 1.000 KI-Bilder, Marken-Rahmen" },
  { id: "addon-privat", label: "VisionBooth-Zusatz (ohne KI)", price: 39, kind: "addon", firma: false, aiLimit: 0, aiPerGuest: 0, days: 14, retentionDays: 90, summary: "zu eurer Buchung: Rahmen, Galerie, Spiele, Foto-Wand (optional)" },
  { id: "addon-privat-ki", label: "VisionBooth-Zusatz mit KI", price: 59, kind: "addon", firma: false, aiLimit: 100, aiPerGuest: 3, days: 14, retentionDays: 90, summary: "zu eurer Buchung: alles plus 100 KI-Bilder" },
  { id: "addon-firma", label: "VisionBooth-Zusatz (Firma)", price: 149, kind: "addon", firma: true, aiLimit: 200, aiPerGuest: 3, days: 7, retentionDays: 90, summary: "zusätzlich zur Fotobox/Spiegel, 200 KI-Bilder, Logo" },
];

export interface VbOccasion {
  id: VbOccasionId;
  label: string;
  template: string;
  /** Missions-Vorlage aus challenges.ts (leer = keine Missionen) */
  challenges: string | null;
  aiStyles: string[];
  /** Gender-Reveal-Tippspiel vorausgewählt */
  reveal?: boolean;
  /** KI-Verwandlung aus (Kinderfotos nicht an KI-Dienste – Datenschutz) */
  noAi?: boolean;
}

export const VB_OCCASIONS: VbOccasion[] = [
  { id: "hochzeit", label: "Hochzeit", template: "elegant-gold", challenges: "hochzeit", aiStyles: ["glamour", "vintage", "animation", "superheld"] },
  { id: "kindergeburtstag", label: "Kindergeburtstag", template: "dino-dschungel", challenges: "kinder", aiStyles: [], noAi: true },
  { id: "babyparty", label: "Babyparty / Gender Reveal", template: "minimal-weiss", challenges: "babyparty", aiStyles: ["glamour", "animation", "vintage", "superheld"], reveal: true },
  { id: "geburtstag", label: "Geburtstag", template: "gold-ballons", challenges: "geburtstag", aiStyles: ["superheld", "comic", "animation", "glamour"] },
  { id: "party", label: "Party / Abiball", template: "neon-geburtstag", challenges: "party", aiStyles: ["neon", "comic", "superheld", "animation"] },
  { id: "firma", label: "Firmenfeier", template: "corporate", challenges: "firma", aiStyles: ["business", "superheld", "comic", "glamour"] },
  { id: "weihnachtsfeier", label: "Weihnachtsfeier", template: "winterzauber", challenges: "firma", aiStyles: ["weihnachten", "superheld", "comic", "business"] },
  { id: "messe", label: "Messe / Promotion", template: "corporate", challenges: null, aiStyles: ["business", "superheld", "comic", "neon"] },
  { id: "sonstiges", label: "Sonstiges", template: "polaroid", challenges: "party", aiStyles: ["glamour", "superheld", "comic", "animation"] },
];

export const getPlan = (id: string | null | undefined) => VB_PLANS.find((p) => p.id === id) ?? VB_PLANS[0];
export const getOccasion = (id: string | null | undefined) => VB_OCCASIONS.find((o) => o.id === id) ?? VB_OCCASIONS[VB_OCCASIONS.length - 1];

/** Vorauswahl der Spiele je Paket und Anlass. */
export function defaultGames(plan: VbPlanId, occasion: VbOccasionId): VbGames {
  const o = getOccasion(occasion);
  return { missions: Boolean(o.challenges), reveal: Boolean(o.reveal), leads: plan === "business" || plan === "messe", wheel: occasion !== "messe", guestbook: ["hochzeit", "geburtstag"].includes(occasion) };
}

/**
 * Welche Spiele zum Anlass passen (Kundenbereich zeigt diese oben, den Rest eingeklappt).
 * Ohne Anlass (ältere Events) passt alles.
 */
export function relevantGames(occasion: string | null | undefined, plan: string | null | undefined): VbGames {
  if (!occasion || !VB_OCCASIONS.some((o) => o.id === occasion)) return { missions: true, reveal: true, leads: true, wheel: true, guestbook: true };
  const firmaAnlass = occasion === "firma" || occasion === "weihnachtsfeier" || occasion === "messe";
  return {
    missions: occasion !== "messe",
    reveal: occasion === "babyparty",
    leads: firmaAnlass || (Boolean(plan) && getPlan(plan).firma),
    wheel: occasion !== "messe",
    guestbook: !["kindergeburtstag", "messe"].includes(occasion),
  };
}

/** Freitext-Anlass aus Buchung/Anfrage („Hochzeit am See“, „Firmenjubiläum“ …) einem Anlass zuordnen. */
export function guessOccasion(text: string | null | undefined, firma = false): VbOccasionId {
  const t = (text ?? "").toLowerCase();
  if (/hochzeit|trauung|polterabend|verlobung/.test(t)) return "hochzeit";
  if (/gender|baby|reveal/.test(t)) return "babyparty";
  if (/kinder|kids|kita|\b[1-9]\.?\s*geburtstag/.test(t)) return "kindergeburtstag";
  if (/weihnacht|xmas|advent|jahresabschluss/.test(t)) return "weihnachtsfeier";
  if (/messe|promo|ausstellung|kongress|roadshow/.test(t)) return "messe";
  if (/geburtstag|jubiläum.*jahre|\b\d{2}\.?\s*(geb|bday)|birthday|ü\d0/.test(t)) return "geburtstag";
  if (/firm|betrieb|sommerfest|team|mitarbeiter|jubiläum|gala|kunden/.test(t)) return "firma";
  if (/party|abi|feier|fest|club/.test(t)) return firma ? "firma" : "party";
  return firma ? "firma" : "sonstiges";
}

/** Passendes Paket, wenn VisionBooth als Zusatz zu einer Fotobox-Buchung angelegt wird. */
export const addonPlanFor = (firma: boolean): VbPlanId => (firma ? "addon-firma" : "addon-privat-ki");

/** Regulärer Online-Preis, gegen den der Zusatz-Preis verglichen wird („statt …“). */
export const addonListPrice = (plan: VbPlanId): number => (plan === "addon-privat" ? 79 : plan === "addon-privat-ki" ? 129 : plan === "addon-firma" ? 299 : 0);

/** vb_events.package: Zusatz wird über die Buchung berechnet („addon“), ist geschenkt („addon-gratis“) oder steckt als Extra im Buchungspreis („addon-buchung“). */
export const ADDON_CHARGED = "addon";
export const ADDON_FREE = "addon-gratis";
/** Als Extra in der Anfrage/im Angebot gebucht – der Preis steckt schon in den Buchungspositionen. */
export const ADDON_IN_BOOKING = "addon-buchung";
