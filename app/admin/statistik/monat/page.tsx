import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { AdminHeader } from "@/components/admin/AdminHeader";
import { Card } from "@/components/ui/Card";
import { PrintButton } from "@/components/PrintButton";
import { ChannelSelect } from "@/components/admin/ChannelSelect";
import { formatCurrencyEUR } from "@/lib/format";
import { getAdSpend } from "@/lib/ads";
import { buildMonthlyReport, monthLabel, monthOf, shiftMonth, type ReportBooking } from "@/lib/monthly-report";

export const dynamic = "force-dynamic";

const eur0 = (n: number) => n.toLocaleString("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

function delta(now: number, before: number): { text: string; up: boolean } | null {
  if (!before) return null;
  const d = Math.round(((now - before) / before) * 100);
  return { text: `${d >= 0 ? "+" : "−"}${Math.abs(d)} % zum Vormonat`, up: d >= 0 };
}

export default async function MonthlyReportPage(props: { searchParams: Promise<{ m?: string }> }) {
  const { m } = await props.searchParams;
  const current = monthOf(new Date().toISOString());
  const month = m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m) && m <= current ? m : current;

  const rows = (await fetchAll((from, to) =>
    createAdminClient()
      .from("bookings")
      .select("id, booking_code, customer_name, company, created_at, confirmed_at, event_date, lifecycle, total_price, product_type, inquiry_items, source")
      .order("created_at")
      .order("id")
      .range(from, to)
  )) as ReportBooking[];
  const r = buildMonthlyReport(rows, await getAdSpend(), month);

  const running = month === current;
  const d = delta(r.booked.revenue, r.prev.revenue);
  const roas = r.spend ? r.ads.revenue / r.spend : null;
  const maxCh = Math.max(1, ...r.channels.map((c) => c.revenue));
  const maxPr = Math.max(1, ...r.products.map((p) => p.revenue));
  const maxHist = Math.max(1, ...r.history.map((h) => h.revenue));

  return (
    <div className="min-h-screen bg-sand-50 print:bg-white">
      <div className="print:hidden"><AdminHeader /></div>
      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 print:py-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-anthracite-400">Monatsbericht · Event Vision Media</p>
            <div className="mt-1 flex items-center gap-2">
              <Link href={`/admin/statistik/monat?m=${shiftMonth(month, -1)}`} className="rounded-full border border-anthracite-200 bg-white px-2.5 py-0.5 text-anthracite-600 hover:border-gold-300 print:hidden" aria-label="Vormonat">‹</Link>
              <h1 className="font-serif text-2xl font-semibold text-anthracite-800">{monthLabel(month)}</h1>
              {!running && (
                <Link href={`/admin/statistik/monat?m=${shiftMonth(month, 1)}`} className="rounded-full border border-anthracite-200 bg-white px-2.5 py-0.5 text-anthracite-600 hover:border-gold-300 print:hidden" aria-label="Nächster Monat">›</Link>
              )}
              {running && <span className="rounded-full bg-gold-50 px-2.5 py-0.5 text-xs text-gold-800">läuft noch</span>}
            </div>
          </div>
          <div className="flex items-center gap-2 print:hidden">
            <Link href="/admin/statistik" className="text-sm text-anthracite-500 hover:text-anthracite-800">Zur ausführlichen Statistik</Link>
            <PrintButton label="Als PDF speichern" />
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile label="Neu gebucht" value={eur0(r.booked.revenue)} hint={`${r.booked.bookings} ${r.booked.bookings === 1 ? "Buchung" : "Buchungen"}`} sub={d?.text} up={d?.up} />
          <Tile label="In Werbung investiert" value={r.spend != null ? eur0(r.spend) : "–"} hint={r.spend != null ? "Google Ads" : "noch nicht eingetragen"} warn={r.spend == null && r.ads.bookings > 0} />
          <Tile
            label="Durch Google-Anzeigen gebucht"
            value={eur0(r.ads.revenue)}
            hint={`${r.ads.bookings} ${r.ads.bookings === 1 ? "Buchung" : "Buchungen"}`}
            sub={roas != null ? `${roas.toLocaleString("de-DE", { maximumFractionDigits: 1 })} € pro 1 € Werbung` : undefined}
            up={roas != null ? roas >= 3 : undefined}
          />
          <Tile label="Events in diesem Monat" value={String(r.events.bookings)} hint={`${eur0(r.events.revenue)} Auftragswert`} />
        </div>

        {r.summary.length > 0 && (
          <Card className="mt-5">
            <p className="text-sm font-semibold text-anthracite-800">Kurzfazit</p>
            <ul className="mt-1.5 space-y-1 text-sm text-anthracite-600">
              {r.summary.map((s) => <li key={s}>• {s}</li>)}
            </ul>
          </Card>
        )}

        <Card className="mt-5">
          <h2 className="font-serif text-lg font-semibold text-anthracite-800">Lohnt sich die Werbung?</h2>
          <p className="mt-0.5 text-xs text-anthracite-400">Gezählt wird, wer über eine bezahlte Google-Anzeige auf die Website kam und dort angefragt hat.</p>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Mini label="Anfragen über Anzeigen" value={String(r.ads.inquiries)} hint={r.ads.inquiries ? `davon ${r.ads.inquiriesBooked} gebucht` : undefined} />
            <Mini label="Kosten pro Anfrage" value={r.spend && r.ads.inquiries ? formatCurrencyEUR(r.spend / r.ads.inquiries) : "–"} />
            <Mini label="Kosten pro Buchung" value={r.spend && r.ads.bookings ? formatCurrencyEUR(r.spend / r.ads.bookings) : "–"} />
            <Mini label="Umsatz pro 1 € Werbung" value={roas != null ? `${roas.toLocaleString("de-DE", { maximumFractionDigits: 1 })} €` : "–"} hint="ab 5 € sehr gut" />
          </div>
          {r.spend == null && (
            <p className="mt-3 text-sm text-amber-700 print:hidden">
              Werbekosten für {monthLabel(month)} fehlen noch – in Google Ads unter Kampagnen → Kosten ablesen und{" "}
              <Link href="/admin/statistik#werbung" className="underline">hier eintragen</Link>.
            </p>
          )}
          <p className="mt-3 text-xs text-anthracite-400">
            Wer über die Anzeige kommt und dann per WhatsApp oder Telefon bucht, zählt als „WhatsApp“ bzw. „Telefon“ – die Werbung bringt also eher etwas mehr, als hier steht.
          </p>
        </Card>

        <div className="mt-5 grid gap-5 md:grid-cols-2">
          <Card>
            <h2 className="font-serif text-lg font-semibold text-anthracite-800">Woher kam der Umsatz?</h2>
            {r.channels.length ? (
              <ul className="mt-3 space-y-2.5">
                {r.channels.map((c) => <Bar key={c.label} label={c.label} right={`${eur0(c.revenue)} · ${c.bookings}×`} share={c.revenue / maxCh} tone={c.label === "Google-Anzeige" ? "gold" : "gray"} />)}
              </ul>
            ) : <p className="mt-3 text-sm text-anthracite-400">Noch keine Buchungen.</p>}
          </Card>
          <Card>
            <h2 className="font-serif text-lg font-semibold text-anthracite-800">Welche Produkte?</h2>
            {r.products.length ? (
              <ul className="mt-3 space-y-2.5">
                {r.products.map((p) => <Bar key={p.label} label={p.label} right={`${eur0(p.revenue)} · ${p.count}×`} share={p.revenue / maxPr} tone="gray" />)}
                {Math.abs(r.extrasRevenue) >= 1 && (
                  <li className="flex justify-between border-t border-anthracite-100 pt-2 text-sm">
                    <span className="text-anthracite-500">Extras, Anfahrt &amp; Rabatte</span>
                    <span className="text-anthracite-700">{r.extrasRevenue > 0 ? "+" : "−"}{eur0(Math.abs(r.extrasRevenue))}</span>
                  </li>
                )}
              </ul>
            ) : <p className="mt-3 text-sm text-anthracite-400">Noch keine Buchungen.</p>}
          </Card>
        </div>

        <Card className="mt-5">
          <h2 className="font-serif text-lg font-semibold text-anthracite-800">Neu gebucht – die letzten 12 Monate</h2>
          <div className="mt-4 flex h-36 items-end gap-1.5">
            {r.history.map((h) => (
              <Link key={h.month} href={`/admin/statistik/monat?m=${h.month}`} className="group flex flex-1 flex-col items-center gap-1" title={`${monthLabel(h.month)}: ${eur0(h.revenue)}`}>
                <div className={`w-full rounded-t ${h.month === month ? "bg-gold-500" : "bg-anthracite-200 group-hover:bg-anthracite-300"}`} style={{ height: `${Math.max(2, (h.revenue / maxHist) * 112)}px` }} />
                <span className="text-[10px] text-anthracite-400">{new Date(h.month + "-15T12:00:00Z").toLocaleDateString("de-DE", { month: "short", timeZone: "UTC" })}</span>
              </Link>
            ))}
          </div>
        </Card>

        {r.review.length > 0 && (
          <Card className="mt-5 print:hidden">
            <h2 className="font-serif text-lg font-semibold text-anthracite-800">Herkunft prüfen</h2>
            <p className="mt-0.5 text-xs text-anthracite-400">
              Selbst angelegte Buchungen mit „Sonstiges“ oder ohne Angabe. Schon vorher gebucht und nur ins Portal eingepflegt? Dann „Nachgetragen“ wählen – sie zählen dann nicht als neu gebucht.
            </p>
            <ul className="mt-3 divide-y divide-anthracite-50">
              {r.review.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span className="min-w-0">
                    <Link href={`/admin/bookings/${b.id}`} className="font-medium text-anthracite-800 hover:text-gold-700">{b.code}</Link>
                    <span className="text-anthracite-500"> · {b.name} · {eur0(b.revenue)}</span>
                  </span>
                  <ChannelSelect bookingId={b.id} channel={b.channel} />
                </li>
              ))}
            </ul>
          </Card>
        )}

        <p className="mt-5 text-xs text-anthracite-400">
          „Neu gebucht“ = Buchungen, die in diesem Monat zugesagt wurden (Auftragswert, auch wenn das Event später ist). VisionBooth ist hier nicht enthalten.
          {r.legacy.bookings > 0 && ` Nicht mitgezählt: ${r.legacy.bookings} nachgetragene ${r.legacy.bookings === 1 ? "Buchung" : "Buchungen"} (${eur0(r.legacy.revenue)}), die schon vorher gebucht waren.`}
        </p>
      </main>
    </div>
  );
}

function Tile({ label, value, hint, sub, up, warn }: { label: string; value: string; hint?: string; sub?: string; up?: boolean; warn?: boolean }) {
  return (
    <div className={`h-full rounded-2xl border bg-white p-4 shadow-sm ${warn ? "border-amber-300" : "border-anthracite-100"}`}>
      <p className="text-xs text-anthracite-500">{label}</p>
      <p className="mt-1 font-serif text-2xl font-semibold text-anthracite-800">{value}</p>
      {hint && <p className="text-xs text-anthracite-400">{hint}</p>}
      {sub && <p className={`mt-0.5 text-xs font-medium ${up === undefined ? "text-anthracite-500" : up ? "text-emerald-700" : "text-red-600"}`}>{sub}</p>}
    </div>
  );
}

function Mini({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl bg-sand-50 p-3">
      <p className="text-[11px] text-anthracite-500">{label}</p>
      <p className="mt-0.5 text-lg font-semibold text-anthracite-800">{value}</p>
      {hint && <p className="text-[11px] text-anthracite-400">{hint}</p>}
    </div>
  );
}

function Bar({ label, right, share, tone }: { label: string; right: string; share: number; tone: "gold" | "gray" }) {
  return (
    <li className="text-sm">
      <div className="flex justify-between gap-3">
        <span className="truncate text-anthracite-700">{label}</span>
        <span className="flex-none text-anthracite-500">{right}</span>
      </div>
      <div className="mt-1 h-1.5 rounded-full bg-sand-100">
        <div className={`h-1.5 rounded-full ${tone === "gold" ? "bg-gold-500" : "bg-anthracite-400"}`} style={{ width: `${Math.min(100, Math.max(0, share) * 100)}%` }} />
      </div>
    </li>
  );
}
