"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveShipping, setReturned } from "@/app/actions/shipping";
import { CARRIERS, trackingUrl } from "@/lib/shipping";

const when = (iso: string) => new Date(iso).toLocaleString("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Admin: Versand – Sendungsnummer eintragen (+ Mail „ist unterwegs“), Rücksendung abhaken. */
export function ShippingCard({
  bookingId,
  email,
  carrier,
  tracking,
  shippedAt,
  returnedAt,
  returnBy,
  informedAt,
}: {
  bookingId: string;
  email: string | null;
  carrier: string | null;
  tracking: string | null;
  shippedAt: string | null;
  returnedAt: string | null;
  returnBy: string;
  informedAt: string | null;
}) {
  const [c, setC] = useState(carrier ?? "dhl");
  const [nr, setNr] = useState(tracking ?? "");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const link = trackingUrl(carrier, tracking);

  function save(notify: boolean) {
    setMsg(null);
    start(async () => {
      const r = await saveShipping(bookingId, c, nr, notify);
      setMsg(r.error ? { ok: false, text: r.error } : { ok: true, text: r.mailSent ? `Gespeichert · Mail an ${email} verschickt ✓` : "Gespeichert ✓" });
      router.refresh();
    });
  }
  function toggleReturned() {
    start(async () => {
      const r = await setReturned(bookingId, !returnedAt);
      if (r.error) setMsg({ ok: false, text: r.error });
      router.refresh();
    });
  }

  return (
    <div className="space-y-3 rounded-2xl border border-anthracite-100 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-medium text-anthracite-800">Versand</p>
          <p className="text-sm text-anthracite-500">
            {shippedAt ? <>Versendet am {when(shippedAt)}{tracking ? <> · {CARRIERS[(carrier ?? "") as keyof typeof CARRIERS]?.label ?? carrier} {tracking}</> : null}</> : "Noch nicht versendet"}
            {informedAt ? <> · Kunde informiert {when(informedAt)}</> : null}
          </p>
        </div>
        {link && <a href={link} target="_blank" rel="noopener" className="rounded-lg border border-anthracite-200 px-3 py-1.5 text-sm hover:bg-sand-50">Sendung verfolgen ↗</a>}
      </div>

      <div className="grid gap-2 sm:grid-cols-[8rem_1fr]">
        <select value={c} onChange={(e) => setC(e.target.value)} className="input-field text-sm" aria-label="Versanddienst">
          {Object.entries(CARRIERS).map(([id, x]) => <option key={id} value={id}>{x.label}</option>)}
        </select>
        <input value={nr} onChange={(e) => setNr(e.target.value)} placeholder="Sendungsnummer" className="input-field text-sm" inputMode="text" autoCapitalize="characters" />
      </div>
      <div className="flex flex-wrap gap-2">
        {email && (
          <button type="button" disabled={pending || !nr.trim()} onClick={() => save(true)} className="rounded-full bg-anthracite-900 px-4 py-2 text-sm font-medium text-white hover:bg-anthracite-700 disabled:opacity-50">
            {informedAt ? "Speichern & erneut informieren" : "Speichern & Kunden informieren"}
          </button>
        )}
        <button type="button" disabled={pending || !nr.trim()} onClick={() => save(false)} className="rounded-full border border-anthracite-200 px-4 py-2 text-sm text-anthracite-700 hover:bg-sand-50 disabled:opacity-50">
          Nur speichern
        </button>
      </div>

      <label className="flex cursor-pointer items-center gap-2 border-t border-anthracite-100 pt-3 text-sm text-anthracite-700">
        <input type="checkbox" checked={Boolean(returnedAt)} onChange={toggleReturned} disabled={pending} className="h-4 w-4 accent-gold-600" />
        Rücksendung erhalten{returnedAt ? ` (${when(returnedAt)})` : ` · fällig spätestens ${returnBy.split("-").reverse().join(".")}`}
      </label>
      {msg && <p className={`text-sm ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>{msg.text}</p>}
      <p className="text-xs text-anthracite-400">Am Morgen nach der Feier geht automatisch eine freundliche Rücksende-Erinnerung raus – nur solange „Rücksendung erhalten“ nicht abgehakt ist.</p>
    </div>
  );
}
