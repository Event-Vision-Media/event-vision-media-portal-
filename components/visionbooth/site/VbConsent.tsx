"use client";

import { useEffect, useState } from "react";
import { VB_ADS, vbAdsActive } from "@/lib/vb-ads";

// Einwilligung für Google Ads (Conversion-Messung) auf den Verkaufsseiten von visionbooth.de.
// Ohne „OK“ wird das Google-Tag gar nicht geladen. Nicht in der Gäste-App verwenden.
const KEY = "vb-consent";
const OPEN_EVENT = "vb-consent-open";
const GRANTED_EVENT = "vb-consent-granted";

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

export const vbConsent = (): string | null => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

let loaded = false;
function loadTag() {
  if (loaded || !vbAdsActive()) return;
  loaded = true;
  window.dataLayer = window.dataLayer || [];
  // eslint-disable-next-line prefer-rest-params
  window.gtag = function () { window.dataLayer!.push(arguments); };
  window.gtag("consent", "default", { ad_storage: "granted", ad_user_data: "granted", ad_personalization: "denied", analytics_storage: "denied" });
  window.gtag("js", new Date());
  window.gtag("config", VB_ADS.id);
  const sc = document.createElement("script");
  sc.async = true;
  sc.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(VB_ADS.id)}`;
  document.head.appendChild(sc);
}

/** Kauf an Google Ads melden – nur mit Einwilligung, nur echte Zahlungen (> 0 €). */
export function vbTrackPurchase(valueEur: number, orderId: string) {
  if (!vbAdsActive() || vbConsent() !== "granted" || !(valueEur > 0)) return;
  loadTag();
  window.gtag?.("event", "conversion", { send_to: `${VB_ADS.id}/${VB_ADS.purchase}`, value: valueEur, currency: "EUR", transaction_id: orderId });
}

/** Link „Cookie-Einstellungen“ (z. B. im Footer) – öffnet den Hinweis erneut. */
export function VbConsentLink({ className }: { className?: string }) {
  if (!vbAdsActive()) return null;
  return (
    <button type="button" className={className} onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}>
      Cookie-Einstellungen
    </button>
  );
}

export function VbConsent() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!vbAdsActive()) return;
    const c = vbConsent();
    if (c === "granted") loadTag();
    else if (!c) setOpen(true);
    const reopen = () => setOpen(true);
    window.addEventListener(OPEN_EVENT, reopen);
    return () => window.removeEventListener(OPEN_EVENT, reopen);
  }, []);

  const decide = (v: "granted" | "denied") => {
    try {
      localStorage.setItem(KEY, v);
    } catch {
      /* egal */
    }
    setOpen(false);
    if (v === "granted") {
      loadTag();
      window.dispatchEvent(new Event(GRANTED_EVENT));
    }
    else if (loaded) location.reload(); // Widerruf: Google-Tag aus der laufenden Seite entfernen
  };

  if (!open) return null;
  return (
    <div role="dialog" aria-live="polite" aria-label="Cookie-Einstellungen" className="fixed inset-x-3 bottom-3 z-[60] mx-auto max-w-xl rounded-2xl border border-white/15 bg-[#141418]/95 p-4 text-[13.5px] leading-relaxed text-white/80 shadow-2xl backdrop-blur sm:bottom-5">
      <p>
        🍪 Hilfst du uns kurz? Mit deinem OK sieht Google, welche Anzeige dich zu uns gebracht hat. Personalisierte Werbung gibt es dadurch nicht.{" "}
        <a href="/vb/datenschutz#google-ads" className="underline underline-offset-2 hover:text-white">Mehr</a>
      </p>
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" onClick={() => decide("denied")} className="rounded-full border border-white/20 px-5 py-2 font-semibold text-white/80 hover:text-white">
          Nein
        </button>
        <button type="button" onClick={() => decide("granted")} className="vb-btn rounded-full px-6 py-2 font-bold">
          OK
        </button>
      </div>
    </div>
  );
}

/** Danke-Seite: Kauf melden (einmal pro Seitenaufruf; Google entfernt Doppelte über die Bestellnummer). */
export function VbPurchaseConversion({ value, orderId }: { value: number; orderId: string }) {
  useEffect(() => {
    let done = false;
    const send = () => {
      if (done || vbConsent() !== "granted") return;
      done = true;
      vbTrackPurchase(value, orderId);
    };
    send();
    // Zustimmung erst hier auf der Danke-Seite gegeben → dann melden
    window.addEventListener(GRANTED_EVENT, send);
    return () => window.removeEventListener(GRANTED_EVENT, send);
  }, [value, orderId]);
  return null;
}
