"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createLexwareDepositInvoice } from "@/app/actions/admin-invoices";
import { formatCurrencyEUR } from "@/lib/format";

export interface DepositInvoicePreviewProps {
  amount: number;
  address: { name: string; supplement: string; street: string; zip: string; city: string };
  addressFrom: "vertrag" | "rechnungsanschrift" | "buchung";
  itemName: string;
  description: string;
  introduction: string;
  remark: string;
  blocked: string | null;
}

const FROM_TEXT = {
  vertrag: "Anschrift aus dem unterschriebenen Vertrag.",
  rechnungsanschrift: "Abweichende Rechnungsanschrift aus dem Vertrag – bitte kurz prüfen.",
  buchung: "Kein digitaler Vertrag – bitte die Anschrift ergänzen.",
};

/** Anzahlungsrechnung per Klick in Lexware erstellen (statt von Hand schreiben und hochladen). */
export function LexwareDepositInvoice({
  bookingId,
  preview,
  hasEmail,
  keySet,
}: {
  bookingId: string;
  preview: DepositInvoicePreviewProps;
  hasEmail: boolean;
  keySet: boolean;
}) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const a = preview.address;

  function run(mode: "entwurf" | "echt") {
    if (!form.current) return;
    if (
      mode === "echt" &&
      !confirm(
        `Anzahlungsrechnung über ${formatCurrencyEUR(preview.amount)} jetzt in Lexware erstellen?\n\nSie bekommt eine Rechnungsnummer und lässt sich danach nicht mehr löschen, nur stornieren.`
      )
    )
      return;
    const fd = new FormData(form.current);
    setMsg(null);
    start(async () => {
      const r = await createLexwareDepositInvoice(bookingId, mode, fd);
      if (r.error) setMsg({ ok: false, text: r.error });
      else
        setMsg({
          ok: true,
          text: mode === "entwurf" ? "✓ Probe-Entwurf angelegt – in Lexware unter Rechnungen → Entwürfe ansehen und danach dort löschen." : "✓ Rechnung erstellt – sie steht in der Liste unten.",
        });
      router.refresh();
    });
  }

  if (preview.blocked) {
    return (
      <div className="mt-4 rounded-xl border border-anthracite-100 bg-sand-50 p-3 text-sm text-anthracite-600">
        <p className="font-semibold text-anthracite-800">Anzahlungsrechnung über Lexware</p>
        <p className="mt-1 text-xs">{preview.blocked}</p>
      </div>
    );
  }

  return (
    <form ref={form} onSubmit={(e) => e.preventDefault()} className="mt-4 space-y-3 rounded-xl border border-gold-200 bg-gold-50/40 p-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm font-semibold text-anthracite-800">Anzahlungsrechnung über Lexware</p>
        <p className="font-serif text-lg font-semibold text-gold-700">{formatCurrencyEUR(preview.amount)}</p>
      </div>
      {!keySet && <p className="text-xs text-amber-700">Lexware ist noch nicht verbunden (LEXWARE_API_KEY fehlt in Vercel).</p>}

      <div className="grid gap-2 sm:grid-cols-2">
        <Field name="name" label="Rechnungsempfänger" value={a.name} />
        <Field name="supplement" label="Zusatz (optional)" value={a.supplement} placeholder="z. B. Ansprechpartner" />
        <Field name="street" label="Straße und Nr." value={a.street} />
        <div className="grid grid-cols-[6rem_1fr] gap-2">
          <Field name="zip" label="PLZ" value={a.zip} />
          <Field name="city" label="Ort" value={a.city} />
        </div>
      </div>
      <p className="text-xs text-anthracite-400">{FROM_TEXT[preview.addressFrom]}</p>

      <details className="rounded-lg bg-white px-3 py-2 text-xs text-anthracite-600">
        <summary className="cursor-pointer font-medium text-anthracite-700">Rechnungstext ansehen</summary>
        <div className="mt-2 space-y-2 whitespace-pre-line">
          <p>{preview.introduction}</p>
          <p>
            <strong>{preview.itemName}</strong> – {formatCurrencyEUR(preview.amount)}
            {"\n"}
            {preview.description}
          </p>
          <p>{preview.remark}</p>
        </div>
      </details>

      <label className="flex items-center gap-2 text-sm text-anthracite-700">
        <input type="checkbox" name="send" defaultChecked={hasEmail} disabled={!hasEmail} className="h-4 w-4 accent-gold-600" />
        {hasEmail ? "Direkt per E-Mail an den Kunden schicken (PDF im Anhang)" : "Keine E-Mail-Adresse hinterlegt – nur im Portal ablegen"}
      </label>

      {msg && <p className={`text-sm ${msg.ok ? "text-emerald-700" : "text-red-600"}`}>{msg.text}</p>}

      <div className="flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          disabled={pending || !keySet}
          onClick={() => run("entwurf")}
          className="rounded-lg border border-anthracite-200 bg-white px-4 py-2.5 text-sm font-medium text-anthracite-700 hover:bg-anthracite-50 disabled:opacity-50 sm:flex-none"
        >
          Probe-Entwurf
        </button>
        <button
          type="button"
          disabled={pending || !keySet}
          onClick={() => run("echt")}
          className="flex-1 rounded-lg bg-anthracite-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-anthracite-700 disabled:opacity-50"
        >
          {pending ? "Bitte warten …" : hasEmail ? "Rechnung erstellen & senden" : "Rechnung erstellen"}
        </button>
      </div>
      <p className="text-xs text-anthracite-400">Probe-Entwurf: ohne Rechnungsnummer, in Lexware wieder löschbar – zum Prüfen, wie die Rechnung aussieht.</p>
    </form>
  );
}

function Field({ name, label, value, placeholder }: { name: string; label: string; value: string; placeholder?: string }) {
  return (
    <label className="text-xs font-medium text-anthracite-600">
      {label}
      <input name={name} defaultValue={value} placeholder={placeholder} className="input-field mt-1 py-2 text-sm" />
    </label>
  );
}
