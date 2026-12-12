"use client";

import { useEffect, useState, useTransition } from "react";
import { vbTrack } from "@/components/visionbooth/site/vbTrack";
import { useRouter } from "next/navigation";
import { bookVbAddon } from "@/app/actions/vb-addon";
import { OccasionIcon } from "@/components/visionbooth/site/OccasionIcon";

import { activeVbPromo, vbEuro as euro, vbPrice } from "@/lib/vb-promo";
const START_NOW =
  "Bitte sofort einrichten: Ich möchte, dass ihr meine VisionBooth direkt einrichtet – also schon vor Ablauf der 14-tägigen Widerrufsfrist. Mir ist klar, dass mein Widerrufsrecht erlischt, sobald alles vollständig erbracht ist, und dass ich bei einem früheren Widerruf anteilig zahle.";

const LATER_KEY = "vb-upsell-spaeter";

type Option = { id: string; title: string; price: number; list: number; points: string[]; tag?: string };

/**
 * Kundenportal: VisionBooth als Zusatz zur Buchung („Jeder Gast wird zur Fotobox“).
 * Keine Online-Zahlung – der Preis kommt zum Restbetrag bzw. als Nachzahlung.
 */
export function VbAddonCard({
  sie,
  firma,
  existing,
  dateLabel,
  tryUrl,
  slot = "bottom",
  promoted = false,
}: {
  sie: boolean;
  firma: boolean;
  existing: { manageUrl: string; free: boolean } | null;
  dateLabel: string;
  /** „Am eigenen Handy ausprobieren“ (Live-Demo mit eigenem Rahmen) */
  tryUrl: string;
  /** top = oben nach erledigten Aufgaben, bottom = gewohnter Platz */
  slot?: "top" | "bottom";
  /** Karte steht gerade oben (dann unten nur nach „Später“) */
  promoted?: boolean;
}) {
  const s = sie;
  const baseOptions: Option[] = firma
    ? [{ id: "addon-firma", title: s ? "VisionBooth für Ihr Event" : "VisionBooth für euer Event", price: 149, list: 299, points: [s ? "Ihr Logo im Foto-Rahmen" : "Euer Logo im Foto-Rahmen", s ? "200 KI-Bilder für Ihre Gäste" : "200 KI-Bilder für eure Gäste", "Foto-Missionen für Teams, Foto-Wand optional"] }]
    : [
        { id: "addon-privat-ki", title: "Mit KI-Bildern", price: 59, list: 129, tag: "Beliebt", points: ["Alles aus „Ohne KI“", s ? "100 KI-Verwandlungen für Ihre Gäste" : "100 KI-Verwandlungen für eure Gäste"] },
        { id: "addon-privat", title: "Ohne KI", price: 39, list: 79, points: [s ? "Fotos mit Ihrem Rahmen" : "Fotos mit eurem Rahmen", "Galerie & Spiele, Foto-Wand optional"] },
      ];
  // Aktion (z. B. Black Week): reduzierter Preis, durchgestrichen der normale Zusatz-Preis
  const promo = activeVbPromo();
  const options: Option[] = promo ? baseOptions.map((o) => ({ ...o, price: vbPrice(o.price), list: o.price })) : baseOptions;
  const [choice, setChoice] = useState(options[0].id);
  const [startNow, setStartNow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const t = (du: string, s: string) => (sie ? s : du);
  const picked = options.find((o) => o.id === choice)!;
  // „Später“: Karte rückt wieder nach unten (gemerkt im Browser)
  const [later, setLater] = useState<boolean | null>(null);
  useEffect(() => {
    try {
      setLater(localStorage.getItem(LATER_KEY) === "1");
    } catch {
      setLater(false);
    }
    // Die Karte unten erfährt so sofort von „Später“ oben
    const onLater = () => setLater(true);
    window.addEventListener(LATER_KEY, onLater);
    return () => window.removeEventListener(LATER_KEY, onLater);
  }, []);
  function postpone() {
    try {
      localStorage.setItem(LATER_KEY, "1");
    } catch {}
    setLater(true);
    window.dispatchEvent(new Event(LATER_KEY));
  }
  const visible = slot === "top" ? later === false : !promoted || later === true;
  useEffect(() => {
    if (!existing && visible) vbTrack("vb_upsell_gesehen");
  }, [existing, visible]);

  if (existing) {
    return (
      <section className="overflow-hidden rounded-3xl bg-[#0d0d10] p-6 text-white shadow-card sm:p-7">
        <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[#dcb56a]">VisionBooth</p>
        <h2 className="mt-1 font-serif text-2xl font-semibold">{t("Eure VisionBooth ist bereit", "Ihre VisionBooth ist bereit")}</h2>
        <p className="mt-2 text-sm leading-relaxed text-white/70">
          {t("Gestaltet Rahmen und Spiele in eurem Bereich – eure Gäste machen am", "Gestalten Sie Rahmen und Spiele in Ihrem Bereich – Ihre Gäste machen am")} {dateLabel} {t("dann mit dem eigenen Handy Fotos.", "dann mit dem eigenen Handy Fotos.")}
        </p>
        <a href={existing.manageUrl} target="_blank" className="mt-4 inline-flex items-center gap-2 rounded-full bg-gradient-to-b from-[#f0d595] to-[#c9a04e] px-5 py-2.5 text-sm font-bold text-[#1a1408]">
          <OccasionIcon id="image" className="h-4 w-4" /> {t("Zu eurem Bereich", "Zu Ihrem Bereich")}
        </a>
      </section>
    );
  }

  function book() {
    setError(null);
    if (!firma && !startNow) return setError(t("Bitte bestätige kurz den sofortigen Start (Häkchen unten).", "Bitte bestätigen Sie kurz den sofortigen Start (Häkchen unten)."));
    if (!confirm(`VisionBooth „${picked.title}“ für ${euro(picked.price)} dazubuchen? Der Betrag kommt zu ${t("deinem", "Ihrem")} Restbetrag bzw. als Nachzahlung.`)) return;
    start(async () => {
      const r = await bookVbAddon(choice, startNow);
      if (r.error) return setError(r.error);
      router.refresh();
    });
  }

  if (slot === "top" && later !== false) return null;
  if (slot === "bottom" && promoted && later !== true) return null;

  const main = options[0];
  const lite = options[1];

  return (
    <section id="visionbooth" className="relative scroll-mt-6 overflow-hidden rounded-3xl bg-[#0d0d10] p-6 text-white shadow-card sm:p-7">
      <div className="pointer-events-none absolute -right-20 -top-20 h-56 w-56 rounded-full bg-[#c9a04e]/25 blur-3xl" aria-hidden />
      <div className="relative">
        <div className="flex items-start justify-between gap-3">
          <p className="inline-flex items-center gap-2 rounded-full border border-[#dcb56a]/30 bg-[#dcb56a]/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#dcb56a]">
            {promo ? `${promo.label} −${promo.percent} % · nur bis ${promo.untilLabel}` : <>Neu · {t("Nur für Event-Vision-Kunden", "Exklusiv für Event-Vision-Kunden")}</>}
          </p>
          {slot === "top" && (
            <button type="button" onClick={postpone} className="flex-none text-xs font-medium text-white/50 underline underline-offset-2 hover:text-white/80">
              Später
            </button>
          )}
        </div>
        <h2 className="mt-3 font-serif text-2xl font-semibold leading-snug sm:text-[1.7rem]">
          {firma ? t("Jedes Handy wird zur KI-Fotobox", "Jedes Handy wird zur KI-Fotobox") : "Jedes Handy wird zur KI-Fotobox"}
        </h2>
        <p className="mt-1 text-sm text-white/65">{t("Zusätzlich zu eurer Buchung – für eure Gäste am", "Zusätzlich zu Ihrer Buchung – für Ihre Gäste am")} {dateLabel}.</p>

        <ul className="mt-4 space-y-1.5 text-[14px] text-white/80">
          {[
            t("Jeder Gast fotografiert mit dem eigenen Handy – mit eurem Rahmen", "Jeder Gast fotografiert mit dem eigenen Handy – mit Ihrem Rahmen"),
            firma ? t("200 KI-Verwandlungen, z. B. als Gemälde oder Comic", "200 KI-Verwandlungen, z. B. als Gemälde oder Comic") : "100 KI-Verwandlungen, z. B. als Gemälde oder Comic",
            "Alle Fotos in einer gemeinsamen Galerie",
          ].map((pt) => (
            <li key={pt} className="flex gap-2"><span className="text-[#dcb56a]">✓</span>{pt}</li>
          ))}
        </ul>

        <a
          href={tryUrl}
          target="_blank"
          onClick={() => vbTrack("vb_upsell_gesehen")}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl border border-[#dcb56a]/50 bg-[#dcb56a]/10 px-5 py-3.5 text-[15px] font-semibold text-[#f0d595] transition hover:bg-[#dcb56a]/20"
        >
          📸 {t("Jetzt am eigenen Handy ausprobieren", "Jetzt am eigenen Handy ausprobieren")}
        </a>
        <p className="mt-1.5 text-center text-[11.5px] text-white/45">{t("Mit eurem Rahmen und einer KI-Verwandlung – es wird nichts gespeichert.", "Mit Ihrem Rahmen und einer KI-Verwandlung – es wird nichts gespeichert.")}</p>

        <div className="mt-5 flex items-baseline gap-2">
          <span className="font-serif text-3xl font-semibold text-[#f0d595]">{euro(picked.price)}</span>
          <span className="text-sm text-white/45 line-through">{euro(picked.list)}</span>
          {choice !== main.id && <span className="text-xs text-white/55">· {picked.title}</span>}
        </div>
        {lite && (
          <button type="button" onClick={() => setChoice(choice === main.id ? lite.id : main.id)} className="mt-1 text-xs text-white/55 underline underline-offset-2 hover:text-white/80">
            {choice === main.id ? `Lieber ohne KI? ${euro(lite.price)}` : `Doch mit KI-Verwandlungen: ${euro(main.price)}`}
          </button>
        )}
        <p className="mt-3 text-xs leading-relaxed text-white/55">
          {t("Nur für Kunden mit Buchung · kein App-Download nötig · keine Online-Zahlung: Der Betrag kommt einfach zu deinem Restbetrag.", "Nur für Kunden mit Buchung · kein App-Download nötig · keine Online-Zahlung: Der Betrag kommt zu Ihrem Restbetrag.")}
        </p>

        {!firma && (
          <label className="mt-4 flex items-start gap-3 text-[12px] leading-snug text-white/60">
            <input type="checkbox" checked={startNow} onChange={(e) => setStartNow(e.target.checked)} className="mt-0.5 h-5 w-5 flex-none accent-[#c9a04e]" />
            <span>{START_NOW} Es gelten die <a href="https://visionbooth.de/vb/agb" target="_blank" className="underline underline-offset-2">AGB</a> und die <a href="https://visionbooth.de/vb/widerruf" target="_blank" className="underline underline-offset-2">Widerrufsbelehrung</a>.</span>
          </label>
        )}
        {error && <p className="mt-3 rounded-xl bg-red-500/15 px-4 py-2.5 text-sm text-red-200">{error}</p>}
        <button
          type="button"
          onClick={book}
          disabled={pending}
          className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-b from-[#f0d595] to-[#c9a04e] px-6 py-3.5 text-sm font-bold text-[#1a1408] shadow-[0_14px_30px_-12px_rgba(201,160,78,0.8)] disabled:opacity-60 sm:w-auto"
        >
          <OccasionIcon id="camera" className="h-[18px] w-[18px]" />
          {pending ? "Wird eingerichtet …" : `Für ${euro(picked.price)} dazubuchen`}
        </button>
      </div>
    </section>
  );
}
