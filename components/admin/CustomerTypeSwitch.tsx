"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setCustomerType } from "@/app/actions/admin-inquiries";
import { formatEuro } from "@/lib/catalog";

type Preview = { error?: string; gross?: number | null; note?: string | null };

/** Anfragen: Kunde hat im Formular „Privat“ statt „Firma“ gewählt (oder umgekehrt) – hier umstellen. */
export function CustomerTypeSwitch({ bookingId, business, company, now, preview, openOffer }: {
  bookingId: string;
  business: boolean;
  company: string | null;
  /** Zu zahlender Preis jetzt */
  now: number | null;
  preview: Preview;
  /** Ein Angebot ist noch offen – es wird beim Umstellen ungültig */
  openOffer: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(company ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  function save() {
    setError(null);
    start(async () => {
      const r = await setCustomerType(bookingId, business ? "privat" : "business", name);
      if (r.error) return setError(r.error);
      setOpen(false);
      router.refresh();
    });
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-xs font-medium text-gold-700 underline underline-offset-2 hover:text-gold-800">
        {business ? "Auf Privat umstellen" : "Auf Firma umstellen"}
      </button>
    );
  }
  return (
    <div className="mt-1 w-full max-w-md space-y-3 rounded-xl border border-gold-200 bg-gold-50/50 p-3 text-sm text-anthracite-700">
      <p className="font-medium">{business ? "Auf Privatkunde umstellen?" : "Auf Firmenkunde umstellen?"}</p>
      {preview.error ? (
        <p>{preview.error}</p>
      ) : (
        <>
          {!business && (
            <input className="input-field text-sm" placeholder="Firmenname" aria-label="Firmenname" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
          )}
          {now != null && preview.gross != null && (
            <p>
              Preis für den Kunden: {now === preview.gross ? <strong>bleibt {formatEuro(now)}</strong> : <>{formatEuro(now)} → <strong>{formatEuro(preview.gross)}</strong></>}
            </p>
          )}
          {preview.note && <p>{preview.note}</p>}
          {openOffer && <p className="text-red-700">Das offene Angebot wird damit ungültig. Bitte danach ein neues senden.</p>}
        </>
      )}
      {error && <p className="text-red-700">{error}</p>}
      <div className="flex gap-2">
        {!preview.error && (
          <button type="button" disabled={pending || (!business && !name.trim())} onClick={save} className="rounded-lg bg-anthracite-800 px-4 py-2 font-medium text-white hover:bg-anthracite-700 disabled:opacity-50">
            {pending ? "Speichert…" : "Umstellen"}
          </button>
        )}
        <button type="button" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2 text-anthracite-500 hover:text-anthracite-800">Abbrechen</button>
      </div>
    </div>
  );
}
