"use client";

import { useState, useTransition } from "react";
import { setPaymentDate, setPaymentReceived, setRestPaymentMethod } from "@/app/actions/payments";

const todayBerlin = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
const dayOf = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
const dateDE = (iso: string) => dayOf(iso).split("-").reverse().join(".");

/** Haken "erhalten" für Anzahlung/Rest und Auswahl der Zahlungsart (Admin). */
export function PaymentControls({
  bookingId,
  depositPaid,
  restPaid,
  method,
  compact = false,
  noDeposit = false,
  followUp = false,
  customer = null,
  depositAmount = null,
  restAmount = null,
  canMail = true,
  depositPaidAt = null,
  restPaidAt = null,
}: {
  bookingId: string;
  depositPaid: boolean;
  restPaid: boolean;
  method: "ueberweisung" | "bar" | null;
  compact?: boolean;
  /** Gesamtpreis bis NO_DEPOSIT_UP_TO (250 €): keine Anzahlung, nur ein Haken für den Gesamtbetrag. */
  noDeposit?: boolean;
  /** Später zugebuchte Leistung offen: Haken und Zahlungsart gelten für die Nachzahlung. */
  followUp?: boolean;
  /** Für die Rückfrage: Name und Beträge */
  customer?: string | null;
  depositAmount?: number | null;
  restAmount?: number | null;
  /** E-Mail-Adresse vorhanden → Bestätigung an den Kunden anbieten */
  canMail?: boolean;
  /** Eingangsdaten (ISO) – werden angezeigt und lassen sich korrigieren */
  depositPaidAt?: string | null;
  restPaidAt?: string | null;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ text: string; kind: "deposit" | "rest"; back: boolean } | null>(null);
  /** Rückfrage beim Abhaken: mit oder ohne Bestätigung an den Kunden */
  const [ask, setAsk] = useState<{ kind: "deposit" | "rest"; label: string } | null>(null);
  /** Eingangsdatum beim Abhaken (Standard: heute) */
  const [paidOn, setPaidOn] = useState(todayBerlin());
  /** Eingangsdatum nachträglich ändern */
  const [editDate, setEditDate] = useState<{ kind: "deposit" | "rest"; value: string } | null>(null);
  const run = (fn: () => Promise<{ error?: string }>) =>
    start(async () => {
      const res = await fn();
      setError(res.error ?? null);
    });
  const eur = (n: number | null) => (n == null ? "" : ` ${n.toLocaleString("de-DE", { style: "currency", currency: "EUR" })}`);
  /** Abhaken fragt inline „mit oder ohne Bestätigung an den Kunden“, Zurücksetzen per kurzer Rückfrage; danach „Rückgängig“. */
  function save(kind: "deposit" | "rest", label: string, v: boolean, mail: boolean) {
    setAsk(null);
    start(async () => {
      const res = await setPaymentReceived(bookingId, kind, v, mail, v ? paidOn : null);
      setError(res.error ?? null);
      if (!res.error) {
        const day = paidOn === todayBerlin() ? "" : ` (Eingang ${paidOn.split("-").reverse().join(".")})`;
        setUndo({ text: v ? `${label} gespeichert${day}${res.mailSent ? " · Bestätigung verschickt" : ""}` : "Wieder auf offen gesetzt", kind, back: !v });
        setTimeout(() => setUndo(null), 10000);
      }
    });
  }
  function toggle(kind: "deposit" | "rest", label: string, v: boolean) {
    if (v) {
      setPaidOn(todayBerlin());
      return setAsk({ kind, label });
    }
    if (!confirm(`${label}${customer ? ` von ${customer}` : ""} wieder auf „offen“ setzen?`)) return;
    save(kind, label, false, false);
  }

  return (
    <div className={compact ? "flex flex-wrap items-center gap-2" : "space-y-3"}>
      {!noDeposit && <Toggle
        label="Anzahlung erhalten"
        checked={depositPaid}
        disabled={pending}
        onChange={(v) => toggle("deposit", "Anzahlung", v)}
      />}
      <Toggle
        label={followUp ? (method === "bar" ? "Nachzahlung bar erhalten" : "Nachzahlung erhalten") : noDeposit ? (method === "bar" ? "Bar erhalten" : "Bezahlt") : method === "bar" ? "Rest bar erhalten" : "Rest erhalten"}
        checked={restPaid}
        disabled={pending}
        onChange={(v) => toggle("rest", followUp ? "Nachzahlung" : noDeposit ? "Gesamtbetrag" : "Restbetrag", v)}
      />
      {!compact && (
        <label className="flex items-center gap-2 text-sm text-anthracite-600">
          {followUp ? "Nachzahlung:" : "Restzahlung:"}
          <select
            className="rounded-lg border border-anthracite-200 bg-white px-2 py-1 text-sm"
            value={method ?? ""}
            disabled={pending}
            onChange={(e) => run(() => setRestPaymentMethod(bookingId, (e.target.value || null) as "ueberweisung" | "bar" | null))}
          >
            <option value="">noch offen</option>
            <option value="ueberweisung">Überweisung (bis 14 Tage vorher)</option>
            <option value="bar">Bar bei Übergabe (Lieferung/Abholung)</option>
          </select>
        </label>
      )}
      {!compact && (depositPaidAt || restPaidAt) && (
        <div className="space-y-1 text-xs text-anthracite-500">
          {([
            ["deposit", depositPaidAt, noDeposit ? null : "Anzahlung"],
            ["rest", restPaidAt, followUp ? null : noDeposit ? "Gesamtbetrag" : "Restbetrag"],
          ] as const).map(([kind, at, label]) =>
            at && label ? (
              <div key={kind} className="flex flex-wrap items-center gap-2">
                <span>
                  {label} eingegangen am <strong className="font-medium text-anthracite-700">{dateDE(at)}</strong>
                </span>
                {editDate?.kind === kind ? (
                  <>
                    <input
                      type="date"
                      value={editDate.value}
                      max={todayBerlin()}
                      onChange={(e) => setEditDate({ kind, value: e.target.value })}
                      className="rounded-lg border border-anthracite-200 bg-white px-2 py-0.5 text-xs"
                    />
                    <button
                      type="button"
                      disabled={pending || !editDate.value}
                      onClick={() => {
                        const v = editDate.value;
                        setEditDate(null);
                        run(() => setPaymentDate(bookingId, kind, v));
                      }}
                      className="rounded-lg bg-anthracite-800 px-2 py-0.5 text-white disabled:opacity-60"
                    >
                      Speichern
                    </button>
                    <button type="button" onClick={() => setEditDate(null)} className="text-anthracite-400 hover:text-anthracite-700">
                      Abbrechen
                    </button>
                  </>
                ) : (
                  <button type="button" onClick={() => setEditDate({ kind, value: dayOf(at) })} className="text-gold-700 underline underline-offset-2 hover:text-gold-800">
                    Datum ändern
                  </button>
                )}
              </div>
            ) : null
          )}
        </div>
      )}
      {ask && (
        <div className="w-full rounded-xl border border-gold-200 bg-gold-50/60 p-3 text-sm">
          <p className="font-medium text-anthracite-800">
            {ask.label}
            {eur(ask.kind === "deposit" ? depositAmount : restAmount)}
            {customer ? ` von ${customer}` : ""} als erhalten markieren?
          </p>
          <label className="mt-2 flex items-center gap-2 text-anthracite-600">
            Eingegangen am
            <input
              type="date"
              value={paidOn}
              max={todayBerlin()}
              onChange={(e) => setPaidOn(e.target.value || todayBerlin())}
              className="rounded-lg border border-anthracite-200 bg-white px-2 py-1 text-sm"
            />
          </label>
          <div className="mt-2 flex flex-wrap gap-2">
            {canMail && (
              <button type="button" disabled={pending} onClick={() => save(ask.kind, ask.label, true, true)} className="rounded-lg bg-anthracite-800 px-3 py-1.5 text-white hover:bg-anthracite-700 disabled:opacity-60">
                Abhaken &amp; Bestätigung an Kunden senden
              </button>
            )}
            <button type="button" disabled={pending} onClick={() => save(ask.kind, ask.label, true, false)} className="rounded-lg border border-anthracite-200 bg-white px-3 py-1.5 text-anthracite-700 hover:bg-sand-50 disabled:opacity-60">
              Nur abhaken (ohne Mail)
            </button>
            <button type="button" onClick={() => setAsk(null)} className="px-2 py-1.5 text-anthracite-500 hover:text-anthracite-800">
              Abbrechen
            </button>
          </div>
        </div>
      )}
      {undo && (
        <span className="inline-flex items-center gap-2 rounded-full bg-anthracite-900 px-3 py-1.5 text-xs text-white">
          {undo.text}
          <button
            type="button"
            className="font-semibold text-gold-300 underline underline-offset-2"
            onClick={() => {
              const u = undo;
              setUndo(null);
              run(() => setPaymentReceived(bookingId, u.kind, u.back));
            }}
          >
            Rückgängig
          </button>
        </span>
      )}
      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  );
}

function Toggle({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition disabled:opacity-60 ${
        checked ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-anthracite-200 bg-white text-anthracite-600 hover:border-gold-300"
      }`}
    >
      <span className={`flex h-4 w-4 items-center justify-center rounded border text-[10px] ${checked ? "border-emerald-500 bg-emerald-500 text-white" : "border-anthracite-300"}`}>
        {checked ? "✓" : ""}
      </span>
      {label}
    </button>
  );
}
