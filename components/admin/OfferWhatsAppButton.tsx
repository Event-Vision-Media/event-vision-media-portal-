"use client";

import { useState } from "react";

/** Nach dem Angebot: WhatsApp mit fertigem Text öffnen (nur noch auf Senden tippen) oder Text kopieren. */
export function OfferWhatsAppButton({ number, text }: { number: string; text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-2">
      <span className="text-xs text-emerald-800">Falls die Mail im Spam landet:</span>
      <a
        href={`https://wa.me/${number}?text=${encodeURIComponent(text)}`}
        target="_blank"
        rel="noopener"
        className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
      >
        📱 Per WhatsApp Bescheid geben
      </a>
      <button
        type="button"
        onClick={() => navigator.clipboard?.writeText(text).then(() => setCopied(true))}
        className="rounded-lg border border-emerald-200 bg-white px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-50"
      >
        {copied ? "Text kopiert ✓" : "Text kopieren"}
      </button>
    </div>
  );
}
