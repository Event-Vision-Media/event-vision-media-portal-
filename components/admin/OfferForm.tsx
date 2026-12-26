"use client";

import { toGross } from "@/lib/tax";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { previewOffer, quoteOffer, sendOffer } from "@/app/actions/admin-offers";
import { Button } from "@/components/ui/Button";
import { COMBO_EXTRA_ID, EXTRAS, PACKAGES, PRODUCT_LABELS, comboEligible, includedExtraIds } from "@/lib/catalog";

/** Aktuelle Auswahl der Anfrage (für „Gerät/Extra dazu“ und den Kombi-Vorteil) */
export type OfferCurrent = { packages: { id: string; product: string }[]; extraIds: string[]; business: boolean; combo: boolean };

const eur = (n: number) => n.toLocaleString("de-DE", { style: "currency", currency: "EUR" });
const toNum = (s: string) => Number(s.replace(",", "."));
type Row = { label: string; amount: string };

/**
 * Angebot an eine Anfrage: Antwort auf die Rückfrage, zusätzliche Positionen (+/−) und Gültigkeit.
 * Nimmt der Kunde an, wird die Buchung automatisch bestätigt.
 */
export function OfferForm({
  bookingId,
  baseTotal,
  net = false,
  isFromPrice,
  lines,
  question,
  eventDate = null,
  current,
  onDone,
}: {
  bookingId: string;
  /** Gesamtpreis ohne Angebots-Positionen */
  baseTotal: number;
  /** Firma ab 2027: alle Beträge im Formular sind netto */
  net?: boolean;
  isFromPrice: boolean;
  lines: { label: string; amount: number }[];
  question: string | null;
  /** Für kurzfristige Events kürzere Gültigkeit vorschlagen */
  eventDate?: string | null;
  current?: OfferCurrent;
  onDone: () => void;
}) {
  /** Getauschte Varianten: bisherige Paket-ID → neue Paket-ID */
  const [swaps, setSwaps] = useState<Record<string, string>>({});
  const [addPackages, setAddPackages] = useState<string[]>([]);
  const [addExtras, setAddExtras] = useState<string[]>([]);
  const [combo, setCombo] = useState(Boolean(current?.combo));
  const [pickPkg, setPickPkg] = useState("");
  const [pickEx, setPickEx] = useState("");
  const [quote, setQuote] = useState<{ total?: number; isFromPrice?: boolean; error?: string } | null>(null);
  const [message, setMessage] = useState("");
  const [rows, setRows] = useState<Row[]>(lines.length ? lines.map((l) => ({ label: l.label, amount: String(l.amount).replace(".", ",") })) : [{ label: "", amount: "" }]);
  // Kurzfristig (Event in weniger als 10 Tagen): 3 Tage Gültigkeit vorschlagen
  const daysToEvent = eventDate ? Math.round((Date.parse(eventDate) - Date.now()) / 86_400_000) : 99;
  const [days, setDays] = useState(daysToEvent < 10 ? 3 : 7);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [preview, setPreview] = useState<{ subject: string; html: string; to?: string } | null>(null);
  const [loadingPreview, startPreview] = useTransition();
  const router = useRouter();

  const valid = rows.filter((r) => r.label.trim() && Number.isFinite(toNum(r.amount)) && toNum(r.amount) !== 0);
  const set = (i: number, k: keyof Row, v: string) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));

  // Was steht nach den Änderungen in der Anfrage?
  const addedPk = addPackages.map((id) => PACKAGES.find((p) => p.id === id)!).filter(Boolean);
  const products = [...(current?.packages ?? []).map((p) => p.product), ...addedPk.map((p) => p.product)];
  const allExtraIds = [...(current?.extraIds ?? []), ...addExtras];
  const bookedPk = (current?.packages ?? []).map((p) => ({ ...p, id: swaps[p.id] ?? p.id }));
  const bundled = includedExtraIds({ packages: [...bookedPk, ...addedPk] });
  // Andere Varianten desselben Geräts, z. B. Magic Mirror Gold → Modern
  const swapRows = (current?.packages ?? []).flatMap((p) => {
    const now = PACKAGES.find((x) => x.id === p.id);
    const options = PACKAGES.filter((x) => x.product === p.product && (x.id === p.id || (!x.retired && (!x.businessOnly || current!.business))));
    return now && options.length > 1 ? [{ now, options }] : [];
  });
  const swapPackages = Object.entries(swaps).map(([from, to]) => ({ from, to }));
  const swapDiff = swapPackages.reduce((s, x) => s + (PACKAGES.find((p) => p.id === x.to)?.price ?? 0) - (PACKAGES.find((p) => p.id === x.from)?.price ?? 0), 0);
  // Firmenpaket getauscht: enthaltene Leistungen fallen weg – im Formular darauf hinweisen
  const lostExtras = Array.from(includedExtraIds({ packages: current?.packages ?? [] }))
    .filter((id) => !bundled.has(id) && !allExtraIds.includes(id))
    .map((id) => EXTRAS.find((e) => e.id === id)?.name ?? id);
  const pkgChoices = current
    ? PACKAGES.filter((p) => !products.includes(p.product) && !p.retired && (!p.businessOnly || current.business))
    : [];
  const extraChoices = current
    ? EXTRAS.filter(
        (e) =>
          !allExtraIds.includes(e.id) &&
          !bundled.has(e.id) &&
          e.id !== "betreuung-stunde" &&
          e.for.some((k) => products.includes(k)) &&
          (!e.businessOnly || current.business) &&
          (!e.privateOnly || !current.business)
      )
    : [];
  const canCombo = comboEligible(products, allExtraIds);
  const comboOn = combo && canCombo;
  const comboPrice = EXTRAS.find((e) => e.id === COMBO_EXTRA_ID)?.price ?? 49;
  const audioNoDelivery = products.includes("audio") && (products.includes("spiegel") || products.includes("fotobox")) && !allExtraIds.includes(COMBO_EXTRA_ID);
  const payload = { message, lines: valid, days, swapPackages, addPackages, addExtras, combo: comboOn };

  // Schätzung sofort, genauer Preis vom Server (Fahrt/Abholung, Pakete, Kombi)
  const estimate = Math.max(
    0,
    baseTotal +
      swapDiff +
      valid.reduce((s, r) => s + toNum(r.amount), 0) +
      addedPk.reduce((s, p) => s + p.price, 0) +
      addExtras.reduce((s, id) => s + (EXTRAS.find((e) => e.id === id)?.price ?? 0), 0) -
      (comboOn && !current?.combo ? comboPrice : 0)
  );
  const changed = swapPackages.length > 0 || addPackages.length > 0 || addExtras.length > 0 || comboOn !== Boolean(current?.combo);
  const linesKey = JSON.stringify(valid);
  useEffect(() => {
    if (!changed) {
      setQuote(null);
      return;
    }
    let alive = true;
    const t = setTimeout(async () => {
      const r = await quoteOffer(bookingId, { message: "", lines: valid, days, swapPackages, addPackages, addExtras, combo: comboOn });
      if (alive) setQuote(r);
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookingId, JSON.stringify(swaps), addPackages.join(), addExtras.join(), comboOn, linesKey, changed]);
  const total = changed && quote?.total != null ? quote.total : estimate;
  const fromPrice = changed && quote?.isFromPrice != null ? quote.isFromPrice : isFromPrice;

  function submit() {
    setError(null);
    start(async () => {
      const r = await sendOffer(bookingId, payload);
      if (r.error) return setError(r.error);
      onDone();
      router.refresh();
    });
  }

  function showPreview() {
    setError(null);
    startPreview(async () => {
      const r = await previewOffer(bookingId, payload);
      if (r.error || !r.html) return setError(r.error ?? "Vorschau konnte nicht erstellt werden.");
      setPreview({ subject: r.subject ?? "", html: r.html, to: r.to });
    });
  }

  return (
    <div className="space-y-4 rounded-xl border border-gold-200 bg-gold-50/50 p-4">
      {preview && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label="Vorschau der Angebots-Mail" onClick={() => setPreview(null)}>
          <div className="flex h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:h-[88vh] sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="border-b border-anthracite-100 px-5 py-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-gold-700">Vorschau – noch nicht gesendet</p>
              <p className="mt-1 text-sm text-anthracite-500">
                An: <span className="text-anthracite-800">{preview.to ?? "–"}</span>
              </p>
              <p className="text-sm text-anthracite-500">
                Betreff: <span className="font-medium text-anthracite-800">{preview.subject}</span>
              </p>
            </div>
            <iframe title="Angebots-Mail" srcDoc={preview.html} sandbox="" className="w-full flex-1 bg-white" />
            <div className="flex flex-wrap gap-2 border-t border-anthracite-100 px-5 py-4">
              <Button
                type="button"
                disabled={pending}
                onClick={() => {
                  setPreview(null);
                  submit();
                }}
              >
                ✉️ So senden
              </Button>
              <Button type="button" variant="ghost" onClick={() => setPreview(null)}>
                Zurück zum Bearbeiten
              </Button>
            </div>
          </div>
        </div>
      )}
      {question && (
        <div className="rounded-lg bg-white p-3 text-sm text-anthracite-600">
          <p className="mb-1 text-xs font-semibold text-anthracite-400">💬 Frage / Notiz des Kunden</p>
          <p className="whitespace-pre-wrap">{question}</p>
        </div>
      )}

      <div>
        <label htmlFor={`offer-msg-${bookingId}`} className="mb-1 block text-sm font-medium text-anthracite-700">
          Persönliche Nachricht <span className="font-normal text-anthracite-400">(optional – ohne Text steht ein Standardsatz in der Mail)</span>
        </label>
        <textarea
          id={`offer-msg-${bookingId}`}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          rows={4}
          maxLength={3000}
          className="input-field text-sm"
          placeholder="z. B. Gern! Eine Verlängerung um 2 Stunden ist möglich – die habe ich dir unten mit eingerechnet. Die Lieferung nach Köln ist ebenfalls kein Problem."
        />
      </div>

      {swapRows.length > 0 && (
        <div className="space-y-2 rounded-lg bg-white p-3">
          <p className="text-sm font-medium text-anthracite-700">
            Variante ändern <span className="font-normal text-anthracite-400">(optional – ersetzt das gebuchte Paket, Preis wird neu berechnet)</span>
          </p>
          {swapRows.map(({ now, options }) => (
            <label key={now.id} className="block text-sm">
              <span className="mb-1 block text-xs text-anthracite-500">{PRODUCT_LABELS[now.product]}</span>
              <select
                value={swaps[now.id] ?? now.id}
                onChange={(e) => {
                  const next = { ...swaps };
                  if (e.target.value === now.id) delete next[now.id];
                  else next[now.id] = e.target.value;
                  setSwaps(next);
                }}
                className="input-field w-full text-sm"
              >
                {options.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} – {eur(p.price)}{p.id === now.id ? " (gebucht)" : ""}
                  </option>
                ))}
              </select>
              {swaps[now.id] && (
                <span className="mt-1 block rounded-lg bg-emerald-50 px-3 py-1.5 text-emerald-900">
                  {now.name} → <strong>{PACKAGES.find((p) => p.id === swaps[now.id])?.name}</strong>
                </span>
              )}
            </label>
          ))}
          {lostExtras.length > 0 && <p className="rounded-lg bg-gold-50 px-3 py-2 text-xs text-gold-800">Dann nicht mehr enthalten: {lostExtras.join(", ")}. Bei Bedarf unten einzeln dazubuchen.</p>}
        </div>
      )}

      {current && (
        <div className="space-y-3 rounded-lg bg-white p-3">
          <p className="text-sm font-medium text-anthracite-700">
            Gerät oder Extra dazu <span className="font-normal text-anthracite-400">(optional – wird richtig mitgebucht, inkl. Portal-Funktionen)</span>
          </p>
          {(addedPk.length > 0 || addExtras.length > 0) && (
            <ul className="space-y-1 text-sm">
              {addedPk.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 rounded-lg bg-emerald-50 px-3 py-1.5 text-emerald-900">
                  <span>+ {p.name}</span>
                  <span className="flex items-center gap-2">
                    {eur(p.price)}
                    <button type="button" onClick={() => setAddPackages(addPackages.filter((x) => x !== p.id))} className="text-emerald-700 hover:text-emerald-900" aria-label={`${p.name} entfernen`}>✕</button>
                  </span>
                </li>
              ))}
              {addExtras.map((id) => {
                const e = EXTRAS.find((x) => x.id === id)!;
                const free = comboOn && id === COMBO_EXTRA_ID;
                return (
                  <li key={id} className="flex items-center justify-between gap-2 rounded-lg bg-emerald-50 px-3 py-1.5 text-emerald-900">
                    <span>+ {e.name}</span>
                    <span className="flex items-center gap-2">
                      {free ? <><s className="text-emerald-700/60">{eur(e.price)}</s> 0 €</> : `${e.from ? "ab " : ""}${eur(e.price)}`}
                      <button type="button" onClick={() => setAddExtras(addExtras.filter((x) => x !== id))} className="text-emerald-700 hover:text-emerald-900" aria-label={`${e.name} entfernen`}>✕</button>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            {pkgChoices.length > 0 && (
              <div className="flex gap-2">
                <select value={pickPkg} onChange={(e) => setPickPkg(e.target.value)} className="input-field flex-1 text-sm" aria-label="Gerät auswählen">
                  <option value="">Gerät wählen …</option>
                  {Array.from(new Set(pkgChoices.map((p) => p.product))).map((prod) => (
                    <optgroup key={prod} label={PRODUCT_LABELS[prod as keyof typeof PRODUCT_LABELS] ?? prod}>
                      {pkgChoices.filter((p) => p.product === prod).map((p) => (
                        <option key={p.id} value={p.id}>{p.name} – {eur(p.price)}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                <Button type="button" variant="secondary" disabled={!pickPkg} onClick={() => { setAddPackages([...addPackages, pickPkg]); setPickPkg(""); }}>+</Button>
              </div>
            )}
            {extraChoices.length > 0 && (
              <div className="flex gap-2">
                <select value={pickEx} onChange={(e) => setPickEx(e.target.value)} className="input-field flex-1 text-sm" aria-label="Extra auswählen">
                  <option value="">Extra wählen …</option>
                  {extraChoices.map((e) => (
                    <option key={e.id} value={e.id}>{e.name} – {e.from ? "ab " : ""}{eur(e.price)}</option>
                  ))}
                </select>
                <Button type="button" variant="secondary" disabled={!pickEx} onClick={() => { setAddExtras([...addExtras, pickEx]); setPickEx(""); }}>+</Button>
              </div>
            )}
          </div>
          {audioNoDelivery && (
            <button
              type="button"
              onClick={() => { setAddExtras([...addExtras, COMBO_EXTRA_ID]); setCombo(true); }}
              className="text-left text-xs font-medium text-gold-700 hover:text-gold-800"
            >
              + Lieferung & Abholung Audiogästebuch dazu und als Kombi-Vorteil gratis
            </button>
          )}
          {canCombo && (
            <label className="flex items-start gap-2 rounded-lg border border-gold-200 bg-gold-50 px-3 py-2 text-sm text-anthracite-700">
              <input type="checkbox" className="mt-1" checked={combo} onChange={(e) => setCombo(e.target.checked)} />
              <span>
                <span className="font-semibold text-anthracite-800">🎁 Kombi-Vorteil: Lieferung Audiogästebuch gratis</span>
                <span className="block text-xs text-anthracite-500">Steht im Angebot, Vertrag und auf der Rechnung als „· Kombi-Vorteil“ mit 0 € (statt {eur(comboPrice)}).</span>
              </span>
            </label>
          )}
          {quote?.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{quote.error}</p>}
        </div>
      )}

      <div>
        <p className="mb-1 text-sm font-medium text-anthracite-700">
          Zusätzliche Positionen <span className="font-normal text-anthracite-400">(optional, Minus = Nachlass)</span>
        </p>
        <div className="space-y-2">
          {rows.map((r, i) => (
            <div key={i} className="flex gap-2">
              <input value={r.label} onChange={(e) => set(i, "label", e.target.value)} maxLength={80} placeholder="z. B. 2 Zusatzstunden" className="input-field flex-1 text-sm" aria-label="Bezeichnung" />
              <input value={r.amount} onChange={(e) => set(i, "amount", e.target.value)} inputMode="decimal" placeholder="€" className="input-field w-24 text-sm" aria-label="Betrag in Euro" />
              {rows.length > 1 && (
                <button type="button" onClick={() => setRows(rows.filter((_, j) => j !== i))} className="px-2 text-anthracite-400 hover:text-anthracite-700" aria-label="Position entfernen">
                  ✕
                </button>
              )}
            </div>
          ))}
        </div>
        {rows.length < 5 && (
          <button type="button" onClick={() => setRows([...rows, { label: "", amount: "" }])} className="mt-2 text-xs font-medium text-gold-700 hover:text-gold-800">
            + weitere Position
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-anthracite-700">Gültig</span>
          <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="input-field w-36 text-sm">
            <option value={3}>3 Tage</option>
            <option value={7}>7 Tage</option>
            <option value={14}>14 Tage</option>
          </select>
        </label>
        <div className="text-right">
          <p className="text-xs text-anthracite-400">{net ? "Neuer Preis netto" : "Neuer Gesamtpreis"}</p>
          <p className="font-serif text-2xl font-semibold text-anthracite-800">
            {fromPrice ? "ab " : ""}
            {eur(total)}
          </p>
          {net && <p className="text-xs text-anthracite-500">+ 19 % MwSt. = {eur(toGross("zzgl", total))}</p>}
        </div>
      </div>

      <p className="text-xs text-anthracite-500">
        Der Kunde bekommt eine Mail mit Link zum Angebot. Nimmt er an, wird die Buchung <strong>automatisch bestätigt</strong> (Auftragsbestätigung mit Portal-Zugang). Nach 3 Tagen ohne Antwort kommt eine Erinnerung, nach Ablauf wird der Termin frei.
      </p>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={pending || Boolean(quote?.error)} onClick={submit}>
          {pending ? "Wird gesendet…" : "✉️ Angebot senden"}
        </Button>
        <Button type="button" variant="secondary" disabled={pending || loadingPreview} onClick={showPreview}>
          {loadingPreview ? "Lädt…" : "👁 Vorschau"}
        </Button>
        <Button type="button" variant="ghost" disabled={pending} onClick={onDone}>
          Abbrechen
        </Button>
      </div>
    </div>
  );
}
