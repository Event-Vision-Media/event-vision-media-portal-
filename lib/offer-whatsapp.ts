import "server-only";
import { greetingLine, usesSie } from "@/lib/address";
import { todayBerlin } from "@/lib/calendar";
import { offerUrl, type Offer } from "@/lib/offers";

const ddmm = (iso: string) => iso.slice(0, 10).split("-").reverse().slice(0, 2).join(".") + ".";
const ddmmyyyy = (iso: string) => iso.slice(0, 10).split("-").reverse().join(".");
const berlinDay = (ts: string) => new Date(ts).toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });

/**
 * Kurze WhatsApp zum verschickten Angebot – falls die Mail im Spam landet.
 * Am Versandtag: „gerade geschickt“, danach: freundliches Nachhaken. Mit direktem Angebots-Link.
 */
export function offerWhatsAppText(b: any, offer: Offer, opts: { changed?: boolean } = {}): string {
  const sie = usesSie(b);
  const greeting = greetingLine(b);
  const event = b.event_date ? ddmmyyyy(b.event_date) : null;
  const today = berlinDay(offer.created_at) === todayBerlin();
  const kind = opts.changed ? (sie ? "Ihr angepasstes Angebot" : "dein angepasstes Angebot") : sie ? "Ihr Angebot" : "dein Angebot";
  const forEvent = event ? ` für den ${event}` : "";
  const link = offerUrl(offer.token);
  const until = ddmm(offer.valid_until);
  if (sie) {
    return [
      `${greeting}, hier ist Dustin von Event Vision Media 😊`,
      today
        ? `Ich habe Ihnen soeben ${kind}${forEvent} per E-Mail geschickt. Falls es nicht im Posteingang ist, schauen Sie bitte kurz im Spam-Ordner nach.`
        : `Ich habe Ihnen am ${ddmm(berlinDay(offer.created_at))} ${kind}${forEvent} per E-Mail geschickt und wollte kurz nachfragen, ob es gut angekommen ist – manchmal landet es im Spam-Ordner.`,
      `Sie finden es auch direkt hier und können es mit einem Klick annehmen (gültig bis ${until}):\n${link}`,
      `Bei Fragen schreiben Sie mir gern einfach hier.\n\nHerzliche Grüße\nDustin`,
    ].join("\n\n");
  }
  return [
    `${greeting} 😊 hier ist Dustin von Event Vision Media.`,
    today
      ? `Ich habe dir gerade ${kind}${forEvent} per E-Mail geschickt. Falls es nicht im Posteingang ist, schau bitte kurz im Spam-Ordner nach.`
      : `Ich habe dir am ${ddmm(berlinDay(offer.created_at))} ${kind}${forEvent} per E-Mail geschickt und wollte kurz nachfragen, ob es gut angekommen ist – manchmal landet es im Spam-Ordner.`,
    `Du findest es auch direkt hier und kannst es mit einem Klick annehmen (gültig bis ${until}):\n${link}`,
    `Bei Fragen schreib mir einfach hier!\n\nLiebe Grüße\nDustin`,
  ].join("\n\n");
}

/** Telefonnummer → wa.me-Format (0176… → 49176…). Leer, wenn keine brauchbare Nummer. */
export function waNumber(phone: string | null | undefined): string {
  const n = (phone ?? "").replace(/[^\d+]/g, "").replace(/^00/, "+").replace(/^\+/, "").replace(/^0/, "49");
  return n.length >= 8 ? n : "";
}
