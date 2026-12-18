import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { AdminHeader } from "@/components/admin/AdminHeader";
import { Card } from "@/components/ui/Card";
import { formatCurrencyEUR } from "@/lib/format";
import type { Booking } from "@/lib/types";
import { getAdSpend, isPaidGoogle } from "@/lib/ads";
import { PRODUCT_LABELS, type DeviceKey } from "@/lib/catalog";
import { FUNNEL_DETAIL_STEPS, FUNNEL_EXTRAS, FUNNEL_LABELS, FUNNEL_STEPS } from "@/lib/funnel";
import { VB_FUNNEL_LABELS, VB_FUNNEL_MAIN, VB_SOURCES, VB_SOURCE_LABELS } from "@/lib/vb-funnel";
import { AdSpendForm } from "@/components/admin/AdSpendForm";
import { DIRECT_CHANNELS, directChannelLabel, isDirectBooking } from "@/lib/direct-channels";

export const dynamic = "force-dynamic";

const RANGES = {
  "30": { label: "30 Tage", days: 30 },
  "90": { label: "3 Monate", days: 90 },
  "365": { label: "12 Monate", days: 365 },
  alle: { label: "Gesamt", days: 3650 },
} as const;
type RangeKey = keyof typeof RANGES;

/** Logistik-Positionen sind keine Upsells – separat auswerten. */
const LOGISTICS = new Set(["anfahrt", "nachtabholung", "trageservice"]);

const PAGE_LABELS: Record<string, string> = {
  "index.html": "Startseite",
  "preise.html": "Preise",
  "fotospiegel-mieten.html": "Fotospiegel",
  "fotobox-mieten.html": "Fotobox",
  "360-grad-fotobox-mieten.html": "360° Video Booth",
  "audiogaestebuch-mieten.html": "Audiogästebuch",
  "love-buchstaben-mieten.html": "LOVE-Buchstaben",
  "hochzeit-feiern.html": "Hochzeit & Feiern",
  "firmenevents.html": "Firmenevents",
  "layout-designer.html": "Layout-Designer",
  "weihnachtsfeier.html": "Weihnachtsfeier (Landingpage)",
};

function pageLabel(p: string): string {
  if (PAGE_LABELS[p]) return PAGE_LABELS[p];
  const city = p.match(/^fotobox-mieten-([a-z]+)\.html$/)?.[1];
  if (city) return `Städteseite ${city.charAt(0).toUpperCase()}${city.slice(1).replace("ue", "ü")}`;
  return p;
}

function count<T>(items: T[], key: (t: T) => string | null | undefined) {
  const m = new Map<string, number>();
  for (const i of items) {
    const k = key(i);
    if (k) m.set(k, (m.get(k) ?? 0) + 1);
  }
  return Array.from(m.entries()).sort((a, b) => b[1] - a[1]);
}

const cityOf = (loc: string | null) => loc?.match(/\b\d{5}\s+([^,]+)/)?.[1]?.trim() ?? null;
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "–");
const pct1 = (a: number, b: number) => (b ? `${((a / b) * 100).toLocaleString("de-DE", { maximumFractionDigits: 1 })} %` : "–");

/** Auswertung der Website-Anfragen: Abschlussquote, Umsatz, Upsells, Herkunft. */
const FUNNEL_QUICK = { "7": "7 Tage", "14": "14 Tage", "30": "30 Tage" } as const;
const isDay = (v: string | undefined): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
/** Tagesanfang in deutscher Zeit (Winter/Sommer) als ISO-Zeitpunkt. */
function berlinDayStart(day: string): string {
  const noon = new Date(`${day}T12:00:00Z`);
  const offsetH = Number(noon.toLocaleString("en-US", { timeZone: "Europe/Berlin", hour: "2-digit", hour12: false })) - 12;
  return new Date(Date.parse(`${day}T00:00:00Z`) - offsetH * 3_600_000).toISOString();
}
const dayDE = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });

export default async function AdminStatsPage(props: { searchParams: Promise<{ zeitraum?: string; t?: string; tv?: string; tb?: string }> }) {
  const searchParams = await props.searchParams;
  const range: RangeKey = (searchParams.zeitraum as RangeKey) in RANGES ? (searchParams.zeitraum as RangeKey) : "90";
  const since = new Date(Date.now() - RANGES[range].days * 86_400_000).toISOString();
  // seitenweise – Supabase liefert pro Abfrage höchstens 1.000 Zeilen
  const data = await fetchAll((from, to) =>
    createAdminClient()
      .from("bookings")
      .select("id, created_at, event_date, lifecycle, customer_type, occasion, location, total_price, inquiry_items")
      .eq("source", "website")
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to)
  );
  const rows = data as Pick<Booking, "id" | "created_at" | "event_date" | "lifecycle" | "customer_type" | "occasion" | "location" | "total_price" | "inquiry_items">[];
  // Im Admin selbst angelegte Buchungen (WhatsApp, Telefon …) zählen nicht als Website-Anfragen
  const all = rows.filter((b) => !isDirectBooking(b.inquiry_items?.source));
  const direct = rows.filter((b) => isDirectBooking(b.inquiry_items?.source));
  const directByChannel = new Map<string, { n: number; ok: number; eur: number }>();
  for (const b of direct) {
    const k = directChannelLabel(b.inquiry_items?.source?.channel);
    const c = directByChannel.get(k) ?? { n: 0, ok: 0, eur: 0 };
    c.n++;
    if (b.lifecycle === "bestaetigt") {
      c.ok++;
      c.eur += Number(b.total_price ?? 0);
    }
    directByChannel.set(k, c);
  }
  const channelOrder = [...DIRECT_CHANNELS.map((c) => c.label as string), "ohne Angabe"];

  const confirmed = all.filter((b) => b.lifecycle === "bestaetigt");
  const open = all.filter((b) => b.lifecycle === "anfrage" || b.lifecycle === "reserviert");
  const lost = all.filter((b) => b.lifecycle === "abgelehnt" || b.lifecycle === "storniert");
  const decided = confirmed.length + lost.length;
  const revenue = confirmed.reduce((s, b) => s + Number(b.total_price ?? 0), 0);
  const avg = confirmed.length ? revenue / confirmed.length : 0;
  const leadDays = all.map((b) => (Date.parse(b.event_date) - Date.parse(b.created_at)) / 86_400_000).filter((d) => d >= 0);
  const avgLead = leadDays.length ? Math.round(leadDays.reduce((a, b) => a + b, 0) / leadDays.length) : null;

  // Monate
  const months = new Map<string, { n: number; ok: number; eur: number }>();
  for (const b of all) {
    const k = b.created_at.slice(0, 7);
    const m = months.get(k) ?? { n: 0, ok: 0, eur: 0 };
    m.n++;
    if (b.lifecycle === "bestaetigt") {
      m.ok++;
      m.eur += Number(b.total_price ?? 0);
    }
    months.set(k, m);
  }

  const packages = count(all.flatMap((b) => b.inquiry_items?.packages ?? []), (p) => p.name);
  const extras = count(all.flatMap((b) => (b.inquiry_items?.extras ?? []).filter((e) => !LOGISTICS.has(e.id))), (e) => e.name);
  const logistics = count(all.flatMap((b) => (b.inquiry_items?.extras ?? []).filter((e) => LOGISTICS.has(e.id))), (e) =>
    e.id === "anfahrt" ? "Anfahrt über 30 km" : e.id === "nachtabholung" ? "Nachtabholung" : "Trageservice"
  );
  const pages = count(all, (b) => (b.inquiry_items?.source?.page ? pageLabel(b.inquiry_items.source.page) : null));
  const refs = count(all, (b) => {
    const s = b.inquiry_items?.source;
    return s?.source ? `${s.source}${s.medium ? ` / ${s.medium}` : ""}` : s?.ref ?? (s?.page ? "direkt auf der Website" : null);
  });
  const occasions = count(all, (b) => b.occasion);
  const cities = count(all, (b) => cityOf(b.location));
  const withSource = all.filter((b) => b.inquiry_items?.source).length;

  // ---- Werbung: Google Ads & Kampagnen ----
  const spendByMonth = await getAdSpend();
  const sinceMonth = since.slice(0, 7);
  const spend = Object.entries(spendByMonth).filter(([m]) => m >= sinceMonth).reduce((sum, [, v]) => sum + v, 0);
  const ads = all.filter((b) => isPaidGoogle(b.inquiry_items?.source));
  const adsOk = ads.filter((b) => b.lifecycle === "bestaetigt");
  const adsRevenue = adsOk.reduce((sum, b) => sum + Number(b.total_price ?? 0), 0);
  const campaigns = new Map<string, { n: number; ok: number; eur: number }>();
  for (const b of all) {
    const src = b.inquiry_items?.source;
    if (!src?.source && !src?.gclid) continue;
    const key = [src.source ?? "google", src.medium ?? (src.gclid ? "cpc" : ""), src.campaign ?? "–"].filter(Boolean).join(" / ");
    const c = campaigns.get(key) ?? { n: 0, ok: 0, eur: 0 };
    c.n++;
    if (b.lifecycle === "bestaetigt") {
      c.ok++;
      c.eur += Number(b.total_price ?? 0);
    }
    campaigns.set(key, c);
  }
  const terms = count(ads, (b) => b.inquiry_items?.source?.term ?? null);
  // Welches Produkt bringt die Werbung? Eine Anfrage mit zwei Geräten zählt bei beiden; Umsatz = Paketpreis.
  const adProducts = new Map<DeviceKey, { n: number; ok: number; eur: number }>();
  for (const b of ads) {
    for (const pkg of b.inquiry_items?.packages ?? []) {
      const key = pkg.product as DeviceKey;
      if (!PRODUCT_LABELS[key]) continue;
      const c = adProducts.get(key) ?? { n: 0, ok: 0, eur: 0 };
      c.n++;
      if (b.lifecycle === "bestaetigt") {
        c.ok++;
        c.eur += Number(pkg.price ?? 0);
      }
      adProducts.set(key, c);
    }
  }

  // ---- Besucher-Trichter (anonym gezählt auf der Website) – eigener Zeitraum möglich ----
  const quick = searchParams.t && searchParams.t in FUNNEL_QUICK ? (searchParams.t as keyof typeof FUNNEL_QUICK) : null;
  const fromDay = isDay(searchParams.tv) ? searchParams.tv : null;
  const toDay = isDay(searchParams.tb) ? searchParams.tb : null;
  const custom = Boolean(fromDay || toDay);
  const funnelSince = fromDay ? berlinDayStart(fromDay) : quick ? new Date(Date.now() - Number(quick) * 86_400_000).toISOString() : custom ? new Date(0).toISOString() : since;
  const funnelUntil = toDay ? new Date(Date.parse(berlinDayStart(toDay)) + 86_400_000).toISOString() : null;
  const funnelLabel = custom
    ? `${fromDay ? dayDE(fromDay) : "Start"} – ${toDay ? dayDE(toDay) : "heute"}`
    : quick ? `letzte ${FUNNEL_QUICK[quick]}` : RANGES[range].label;
  // seitenweise – vorher wurden ab 1.000 Ereignissen stillschweigend nur die ersten 1.000 gezählt
  const funnelRows = await fetchAll((from, to) => {
    let q = createAdminClient().from("funnel_events").select("id, step, channel, page").gte("created_at", funnelSince);
    if (funnelUntil) q = q.lt("created_at", funnelUntil);
    return q.order("id").range(from, to);
  });
  // Termin-Check-Ergebnis je Gerät und Herkunftsseite des Formulars (Spalte „detail“, erfasst ab 25.11.2026)
  let detailRows: { step: string; channel: string; detail: string | null }[] = [];
  let detailMissing = false;
  try {
    detailRows = await fetchAll((from, to) => {
      let q = createAdminClient().from("funnel_events").select("id, step, channel, detail").in("step", [...FUNNEL_DETAIL_STEPS, "formular"]).not("detail", "is", null).gte("created_at", funnelSince);
      if (funnelUntil) q = q.lt("created_at", funnelUntil);
      return q.order("id").range(from, to);
    });
  } catch {
    detailMissing = true; // SQL 0039 noch nicht ausgeführt
  }
  const normPage = (p: string | null | undefined) => (p ?? "").replace(/^\//, "").replace(/[?#].*$/, "") || "index.html";
  const DEVICE_ORDER = ["spiegel", "fotobox", "360", "audio", "love"] as const;
  const termin = new Map<string, { frei: number; kurz: number; belegt: number; formBelegt: number }>(DEVICE_ORDER.map((d) => [d, { frei: 0, kurz: 0, belegt: 0, formBelegt: 0 }]));
  for (const r of detailRows) {
    for (const dev of (r.detail ?? "").split("+")) {
      const t = termin.get(dev);
      if (!t) continue;
      if (r.step === "termin_frei") t.frei++;
      else if (r.step === "termin_kurz") t.kurz++;
      else if (r.step === "termin_belegt") t.belegt++;
      else if (r.step === "formular_belegt") t.formBelegt++;
    }
  }
  const terminTotal = [...termin.values()].reduce((s, t) => s + t.frei + t.kurz + t.belegt + t.formBelegt, 0);
  // Landeseite → Formular → Anfrage
  const landing = new Map<string, { ads: number; sonst: number; form: number; formAds: number; inq: number }>();
  const land = (p: string) => landing.get(p) ?? landing.set(p, { ads: 0, sonst: 0, form: 0, formAds: 0, inq: 0 }).get(p)!;
  for (const r of funnelRows) if (r.step === "einstieg") land(normPage(r.page))[r.channel === "ads" ? "ads" : "sonst"]++;
  for (const r of detailRows) if (r.step === "formular") {
    const l = land(normPage(r.detail));
    l.form++;
    if (r.channel === "ads") l.formAds++;
  }
  const funnelFrom = Date.parse(funnelSince), funnelTo = funnelUntil ? Date.parse(funnelUntil) : Infinity;
  for (const b of all) {
    const t = Date.parse(b.created_at);
    if (t >= funnelFrom && t < funnelTo && b.inquiry_items?.source?.page) land(normPage(b.inquiry_items.source.page)).inq++;
  }
  const landingRows = [...landing.entries()].filter(([p, l]) => p !== "anfrage.html" || l.form || l.inq).sort((a, b) => b[1].ads + b[1].sonst - (a[1].ads + a[1].sonst)).slice(0, 15);
  const funnelHref = (extra: Record<string, string>) => `/admin/statistik?${new URLSearchParams({ zeitraum: range, ...extra }).toString()}#trichter`;
  const funnel = new Map<string, { ads: number; sonst: number }>(FUNNEL_STEPS.map((k) => [k, { ads: 0, sonst: 0 }]));
  for (const r of funnelRows ?? []) {
    const f = funnel.get(r.step);
    if (f) f[r.channel === "ads" ? "ads" : "sonst"]++;
  }
  const mainSteps = FUNNEL_STEPS.filter((k) => !(FUNNEL_EXTRAS as readonly string[]).includes(k));

  // ---- VisionBooth: Besucher von visionbooth.de, Buchungen, Upsell im Kundenportal (gleicher Zeitraum) ----
  const sb = createAdminClient();
  let vbAddonQuery = sb.from("vb_events").select("id", { count: "exact", head: true }).not("booking_id", "is", null).eq("package", "addon").gte("created_at", funnelSince);
  if (funnelUntil) vbAddonQuery = vbAddonQuery.lt("created_at", funnelUntil);
  const [vbRows, vbOrders, { count: vbAddons }] = await Promise.all([
    fetchAll((from, to) => {
      let q = sb.from("funnel_events").select("id, step, campaign").like("step", "vb_%").gte("created_at", funnelSince);
      if (funnelUntil) q = q.lt("created_at", funnelUntil);
      return q.order("id").range(from, to);
    }),
    fetchAll((from, to) => {
      let q = sb.from("vb_orders").select("id, paid_cents, plan").not("paid_at", "is", null).gte("paid_at", funnelSince);
      if (funnelUntil) q = q.lt("paid_at", funnelUntil);
      return q.order("id").range(from, to);
    }),
    vbAddonQuery,
  ]);
  const vbCount = (st: string) => (vbRows ?? []).filter((r) => r.step === st).length;
  const vbSources = VB_SOURCES.map((q) => ({ q, n: (vbRows ?? []).filter((r) => r.step === "vb_besuch" && (q === "ads" ? String(r.campaign ?? "").startsWith("ads") : r.campaign === q)).length }));
  const vbPaid = (vbOrders ?? []).filter((o) => (o.paid_cents ?? 0) > 0);

  return (
    <div className="min-h-screen bg-sand-50">
      <AdminHeader />
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-serif text-2xl font-semibold text-anthracite-800">Statistik</h1>
          <Link href="/admin/statistik/monat" className="rounded-full border border-gold-300 bg-gold-50 px-4 py-1.5 text-sm font-medium text-anthracite-800 hover:bg-gold-100">📊 Monatsbericht</Link>
        </div>
        <p className="mt-1 text-sm text-anthracite-500">
          Anfragen über die Website – was daraus wird und was Kunden wählen. Besucherzahlen und Google-Suchbegriffe siehst du in Vercel Analytics bzw. der Search Console.
        </p>

        <div className="mt-5 flex flex-wrap gap-2 text-sm">
          {(Object.keys(RANGES) as RangeKey[]).map((k) => (
            <Link
              key={k}
              href={`/admin/statistik?zeitraum=${k}`}
              className={`rounded-full border px-4 py-1.5 transition ${k === range ? "border-anthracite-800 bg-anthracite-800 text-white" : "border-anthracite-200 bg-white text-anthracite-600 hover:border-gold-300"}`}
            >
              {RANGES[k].label}
            </Link>
          ))}
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Kpi label="Anfragen" value={String(all.length)} />
          <Kpi label="Bestätigt" value={String(confirmed.length)} />
          <Kpi label="Abschlussquote" value={pct(confirmed.length, decided)} hint={`${decided} entschieden · ${open.length} offen`} />
          <Kpi label="Umsatz (bestätigt)" value={formatCurrencyEUR(revenue)} hint="laut Anfrage" />
          <Kpi label="Ø Auftragswert" value={confirmed.length ? formatCurrencyEUR(avg) : "–"} />
          <Kpi label="Ø Vorlauf" value={avgLead != null ? `${avgLead} Tage` : "–"} hint="Anfrage bis Event" />
        </div>

        {direct.length > 0 && (
          <Card className="mt-6">
            <h2 className="font-serif text-lg font-semibold text-anthracite-800">Direkt angelegt (WhatsApp, Telefon, Empfehlung …)</h2>
            <p className="mt-1 text-xs text-anthracite-400">Buchungen, die du selbst im Admin angelegt hast – oben bei den Website-Zahlen nicht mitgezählt.</p>
            <table className="mt-4 w-full text-sm">
              <thead className="text-left text-xs text-anthracite-400">
                <tr><th className="pb-2 font-medium">Woher</th><th className="pb-2 text-right font-medium">Angelegt</th><th className="pb-2 text-right font-medium">Bestätigt</th><th className="pb-2 text-right font-medium">Umsatz</th></tr>
              </thead>
              <tbody className="divide-y divide-anthracite-50">
                {Array.from(directByChannel.entries())
                  .sort((a, b) => channelOrder.indexOf(a[0]) - channelOrder.indexOf(b[0]))
                  .map(([k, c]) => (
                    <tr key={k}>
                      <td className="py-1.5 text-anthracite-700">{k}</td>
                      <td className="py-1.5 text-right">{c.n}</td>
                      <td className="py-1.5 text-right">{c.ok}</td>
                      <td className="py-1.5 text-right">{formatCurrencyEUR(c.eur)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </Card>
        )}

        <Card className="mt-6 scroll-mt-6" id="werbung">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-serif text-lg font-semibold text-anthracite-800">Werbung &amp; Kampagnen</h2>
            <a href="/api/admin/ads-conversions" className="text-xs font-medium text-gold-700 hover:text-gold-800">Bestätigte Buchungen für Google Ads herunterladen (CSV) →</a>
          </div>
          <p className="mt-1 text-xs text-anthracite-400">
            Zählt Anfragen über Google-Anzeigen (Klick-Kennung bzw. utm_source=google &amp; utm_medium=cpc). Werbekosten trägst du unten pro Monat ein – aus Google Ads → Kampagnen → Kosten.
          </p>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Kpi label="Werbekosten" value={spend ? formatCurrencyEUR(spend) : "–"} hint="im Zeitraum" />
            <Kpi label="Anfragen (Ads)" value={String(ads.length)} hint={spend && ads.length ? `${formatCurrencyEUR(spend / ads.length)} pro Anfrage` : undefined} />
            <Kpi label="Buchungen (Ads)" value={String(adsOk.length)} hint={pct(adsOk.length, ads.length) + " Abschluss"} />
            <Kpi label="Umsatz (Ads)" value={formatCurrencyEUR(adsRevenue)} />
            <Kpi label="Kosten pro Buchung" value={spend && adsOk.length ? formatCurrencyEUR(spend / adsOk.length) : "–"} />
            <Kpi label="Umsatz pro 1 € Werbung" value={spend ? `${(adsRevenue / spend).toLocaleString("de-DE", { maximumFractionDigits: 1 })} €` : "–"} hint="über 5 € ist sehr gut" />
          </div>
          {campaigns.size > 0 && (
            <table className="mt-5 w-full text-sm">
              <thead className="text-left text-xs text-anthracite-400">
                <tr><th className="pb-2 font-medium">Quelle / Medium / Kampagne</th><th className="pb-2 text-right font-medium">Anfragen</th><th className="pb-2 text-right font-medium">Buchungen</th><th className="pb-2 text-right font-medium">Umsatz</th></tr>
              </thead>
              <tbody className="divide-y divide-anthracite-50">
                {Array.from(campaigns.entries()).sort((a, b) => b[1].n - a[1].n).map(([k, c]) => (
                  <tr key={k}>
                    <td className="py-1.5 text-anthracite-700">{k}</td>
                    <td className="py-1.5 text-right">{c.n}</td>
                    <td className="py-1.5 text-right">{c.ok} <span className="text-xs text-anthracite-400">({pct(c.ok, c.n)})</span></td>
                    <td className="py-1.5 text-right">{formatCurrencyEUR(c.eur)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {adProducts.size > 0 && (
            <table className="mt-5 w-full text-sm">
              <thead className="text-left text-xs text-anthracite-400">
                <tr><th className="pb-2 font-medium">Produkt (über Anzeigen)</th><th className="pb-2 text-right font-medium">Anfragen</th><th className="pb-2 text-right font-medium">Buchungen</th><th className="pb-2 text-right font-medium">Umsatz (Paket)</th></tr>
              </thead>
              <tbody className="divide-y divide-anthracite-50">
                {Array.from(adProducts.entries()).sort((a, b) => b[1].n - a[1].n).map(([k, c]) => (
                  <tr key={k}>
                    <td className="py-1.5 text-anthracite-700">{PRODUCT_LABELS[k]}</td>
                    <td className="py-1.5 text-right">{c.n}</td>
                    <td className="py-1.5 text-right">{c.ok} <span className="text-xs text-anthracite-400">({pct(c.ok, c.n)})</span></td>
                    <td className="py-1.5 text-right">{formatCurrencyEUR(c.eur)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {terms.length > 0 && (
            <p className="mt-3 text-xs text-anthracite-500">Suchbegriffe mit Anfrage: {terms.slice(0, 10).map(([t, n]) => `${t} (${n})`).join(" · ")}</p>
          )}
          <div className="mt-5 border-t border-anthracite-100 pt-4">
            <AdSpendForm spend={spendByMonth} />
          </div>
        </Card>

        <Card className="mt-6 scroll-mt-6" id="trichter">
          <h2 className="font-serif text-lg font-semibold text-anthracite-800">Besucher-Trichter: Wie weit kommen Besucher?</h2>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            <Link
              href={funnelHref({})}
              className={`rounded-full border px-3 py-1 transition ${!quick && !custom ? "border-anthracite-800 bg-anthracite-800 text-white" : "border-anthracite-200 bg-white text-anthracite-600 hover:border-gold-300"}`}
            >
              Wie oben ({RANGES[range].label})
            </Link>
            {(Object.keys(FUNNEL_QUICK) as (keyof typeof FUNNEL_QUICK)[]).map((k) => (
              <Link
                key={k}
                href={funnelHref({ t: k })}
                className={`rounded-full border px-3 py-1 transition ${quick === k && !custom ? "border-anthracite-800 bg-anthracite-800 text-white" : "border-anthracite-200 bg-white text-anthracite-600 hover:border-gold-300"}`}
              >
                {FUNNEL_QUICK[k]}
              </Link>
            ))}
            <form action="/admin/statistik#trichter" className="flex flex-wrap items-center gap-1.5">
              <input type="hidden" name="zeitraum" value={range} />
              <label className="text-anthracite-500">
                von <input type="date" name="tv" defaultValue={fromDay ?? ""} className="rounded-lg border border-anthracite-200 px-2 py-1 text-xs" />
              </label>
              <label className="text-anthracite-500">
                bis <input type="date" name="tb" defaultValue={toDay ?? ""} className="rounded-lg border border-anthracite-200 px-2 py-1 text-xs" />
              </label>
              <button type="submit" className={`rounded-full border px-3 py-1 transition ${custom ? "border-anthracite-800 bg-anthracite-800 text-white" : "border-anthracite-200 bg-white text-anthracite-600 hover:border-gold-300"}`}>
                Anzeigen
              </button>
            </form>
          </div>
          <p className="mt-2 text-xs font-medium text-anthracite-600">Zeitraum: {funnelLabel}</p>
          <p className="mt-1 text-xs text-anthracite-400">
            Anonym gezählt auf der Website (ohne Cookies) – jeder Schritt einmal pro Seitenaufruf. „Google Ads“ = über eine Anzeige gekommen.
            Die Prozentzahl zeigt, wie viele vom vorherigen Schritt weitergemacht haben; wo sie stark fällt, springen Besucher ab.
          </p>
          {(funnelRows ?? []).length === 0 ? (
            <p className="mt-4 text-sm text-anthracite-400">Noch keine Daten in diesem Zeitraum – die Zählung läuft seit dem 25.10.2026.</p>
          ) : (
            <table className="mt-4 w-full text-sm">
              <thead className="text-left text-xs text-anthracite-400">
                <tr><th className="pb-2 font-medium">Schritt</th><th className="pb-2 text-right font-medium">Google Ads</th><th className="pb-2 text-right font-medium">Übrige Besucher</th></tr>
              </thead>
              <tbody className="divide-y divide-anthracite-50">
                {mainSteps.map((k, idx) => {
                  const c = funnel.get(k)!;
                  // „Termin prüfen“ ist optional – Prozente der Formularschritte beziehen sich auf den Schritt davor ohne ihn
                  const prevKey = idx === 0 ? null : mainSteps[idx - 1] === "termin_check" ? mainSteps[idx - 2] : mainSteps[idx - 1];
                  const prev = prevKey ? funnel.get(prevKey)! : null;
                  const cell = (n: number, p: number | null) => (
                    <td className="py-1.5 text-right">
                      {n}
                      {p ? <span className={`ml-1 text-xs ${n / p < 0.4 ? "font-semibold text-red-600" : "text-anthracite-400"}`}>({pct(n, p)})</span> : null}
                    </td>
                  );
                  return (
                    <tr key={k}>
                      <td className="py-1.5 text-anthracite-700">{FUNNEL_LABELS[k]}</td>
                      {cell(c.ads, prev ? prev.ads : null)}
                      {cell(c.sonst, prev ? prev.sonst : null)}
                    </tr>
                  );
                })}
                <tr className="border-t-2 border-anthracite-100 font-medium text-anthracite-800">
                  <td className="py-2">Anfragen pro Besucher</td>
                  <td className="py-2 text-right">{pct1(funnel.get("abgeschickt")!.ads, funnel.get("einstieg")!.ads)}</td>
                  <td className="py-2 text-right">{pct1(funnel.get("abgeschickt")!.sonst, funnel.get("einstieg")!.sonst)}</td>
                </tr>
                {FUNNEL_EXTRAS.map((k) => (
                  <tr key={k} className="text-anthracite-500">
                    <td className="py-1.5">{FUNNEL_LABELS[k]}</td>
                    <td className="py-1.5 text-right">{funnel.get(k)!.ads}</td>
                    <td className="py-1.5 text-right">{funnel.get(k)!.sonst}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <Card className="mt-6 scroll-mt-6" id="termine">
          <h2 className="font-serif text-lg font-semibold text-anthracite-800">Termin-Check &amp; Herkunft der Anfragen</h2>
          <p className="mt-1 text-xs text-anthracite-500">
            Gleicher Zeitraum wie der Trichter ({funnelLabel}). Anonym gezählt, erfasst ab 25.11.2026 – je Besucher und Seitenaufruf einmal.
          </p>
          {detailMissing ? (
            <p className="mt-4 text-sm text-amber-700">Noch nicht aktiv – bitte SQL 0039 (funnel_events.detail) in Supabase ausführen.</p>
          ) : (
            <div className="mt-4 grid gap-6 lg:grid-cols-2">
              <div>
                <h3 className="text-sm font-semibold text-anthracite-800">„Termin prüfen“: Ergebnis je Gerät</h3>
                <p className="mt-0.5 text-xs text-anthracite-400">„Belegt“ = Besucher hat einen schon gebuchten Termin gesehen – mögliche verlorene Kunden.</p>
                {terminTotal === 0 ? (
                  <p className="mt-3 text-sm text-anthracite-400">Noch keine Daten in diesem Zeitraum.</p>
                ) : (
                  <table className="mt-3 w-full text-sm">
                    <thead className="text-left text-xs text-anthracite-400">
                      <tr><th className="pb-2 font-medium">Gerät</th><th className="pb-2 text-right font-medium">frei</th><th className="pb-2 text-right font-medium">kurzfristig</th><th className="pb-2 text-right font-medium">belegt</th><th className="pb-2 text-right font-medium" title="Im Anfrageformular (Schritt 4) war der Wunschtermin schon belegt">im Formular belegt</th></tr>
                    </thead>
                    <tbody className="divide-y divide-anthracite-50">
                      {DEVICE_ORDER.map((d) => {
                        const t = termin.get(d)!;
                        const checked = t.frei + t.kurz + t.belegt;
                        if (!checked && !t.formBelegt) return null;
                        return (
                          <tr key={d}>
                            <td className="py-1.5 text-anthracite-700">{PRODUCT_LABELS[d as DeviceKey] ?? d}</td>
                            <td className="py-1.5 text-right">{t.frei}</td>
                            <td className="py-1.5 text-right">{t.kurz}</td>
                            <td className={`py-1.5 text-right ${t.belegt ? "font-semibold text-red-600" : ""}`}>
                              {t.belegt}
                              {checked ? <span className="ml-1 text-xs font-normal text-anthracite-400">({pct(t.belegt, checked)})</span> : null}
                            </td>
                            <td className="py-1.5 text-right">{t.formBelegt}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
              <div>
                <h3 className="text-sm font-semibold text-anthracite-800">Landeseite → Formular → Anfrage</h3>
                <p className="mt-0.5 text-xs text-anthracite-400">Besucher, die auf dieser Seite angekommen sind, wie oft von dort das Formular geöffnet wurde und wie viele Anfragen über diese Seite kamen.</p>
                {landingRows.length === 0 ? (
                  <p className="mt-3 text-sm text-anthracite-400">Noch keine Daten in diesem Zeitraum.</p>
                ) : (
                  <table className="mt-3 w-full text-sm">
                    <thead className="text-left text-xs text-anthracite-400">
                      <tr><th className="pb-2 font-medium">Seite</th><th className="pb-2 text-right font-medium">Besucher</th><th className="pb-2 text-right font-medium">davon Ads</th><th className="pb-2 text-right font-medium">Formular</th><th className="pb-2 text-right font-medium">Anfragen</th></tr>
                    </thead>
                    <tbody className="divide-y divide-anthracite-50">
                      {landingRows.map(([p, l]) => (
                        <tr key={p}>
                          <td className="py-1.5 text-anthracite-700">{pageLabel(p)}</td>
                          <td className="py-1.5 text-right">{l.ads + l.sonst}</td>
                          <td className="py-1.5 text-right text-anthracite-500">{l.ads}</td>
                          <td className="py-1.5 text-right">
                            {l.form}
                            {l.ads + l.sonst ? <span className="ml-1 text-xs text-anthracite-400">({pct(l.form, l.ads + l.sonst)})</span> : null}
                          </td>
                          <td className="py-1.5 text-right font-medium">{l.inq}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <p className="mt-2 text-xs text-anthracite-400">„Formular“ zählt erst ab 25.11.2026; Besucher, die erst eine zweite Seite ansehen, werden bei der Seite gezählt, von der sie ins Formular gehen.</p>
              </div>
            </div>
          )}
        </Card>

        <Card className="mt-6 scroll-mt-6" id="visionbooth">
          <h2 className="font-serif text-lg font-semibold text-anthracite-800">VisionBooth: Besucher, Buchungen &amp; Upsell</h2>
          <p className="mt-1 text-xs text-anthracite-500">
            Gleicher Zeitraum wie oben ({funnelLabel}). Anonym gezählt auf visionbooth.de und im Kundenportal – ohne Cookies, ohne Kennung. Erfasst ab 22.11.2026.
          </p>
          <div className="mt-4 grid gap-6 lg:grid-cols-2">
            <div>
              <p className="text-sm font-medium text-anthracite-700">Wie weit kommen Besucher?</p>
              <table className="mt-2 w-full text-sm">
                <tbody className="divide-y divide-anthracite-50">
                  {VB_FUNNEL_MAIN.map((k, i) => {
                    const n = vbCount(k);
                    const prev = i ? vbCount(VB_FUNNEL_MAIN[i - 1]) : null;
                    return (
                      <tr key={k}>
                        <td className="py-1.5 text-anthracite-700">{VB_FUNNEL_LABELS[k]}</td>
                        <td className="py-1.5 text-right tabular-nums font-medium text-anthracite-800">{n}</td>
                        <td className="w-16 py-1.5 text-right tabular-nums text-xs text-anthracite-400">{prev !== null ? pct1(n, prev) : ""}</td>
                      </tr>
                    );
                  })}
                  <tr className="border-t-2 border-anthracite-100 font-medium text-anthracite-800">
                    <td className="py-2">Online gebucht (bezahlt)</td>
                    <td className="py-2 text-right tabular-nums">{vbPaid.length}</td>
                    <td className="py-2 text-right text-xs text-anthracite-400">{vbPaid.length ? `${(vbPaid.reduce((s, o) => s + (o.paid_cents ?? 0), 0) / 100).toLocaleString("de-DE")} €` : ""}</td>
                  </tr>
                  <tr className="text-anthracite-500">
                    <td className="py-1.5">{VB_FUNNEL_LABELS.vb_demo}</td>
                    <td className="py-1.5 text-right tabular-nums">{vbCount("vb_demo")}</td>
                    <td />
                  </tr>
                  <tr className="text-anthracite-500">
                    <td className="py-1.5">{VB_FUNNEL_LABELS.vb_demo_buchen}</td>
                    <td className="py-1.5 text-right tabular-nums">{vbCount("vb_demo_buchen")}</td>
                    <td />
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="space-y-5">
              <div>
                <p className="text-sm font-medium text-anthracite-700">Woher kommen die Besucher?</p>
                <ul className="mt-2 space-y-1.5 text-sm">
                  {vbSources.map(({ q, n }) => (
                    <li key={q} className="flex justify-between gap-3">
                      <span className="text-anthracite-600">{VB_SOURCE_LABELS[q]}</span>
                      <span className="tabular-nums font-medium text-anthracite-800">{n}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="text-sm font-medium text-anthracite-700">Upsell im Kundenportal</p>
                <ul className="mt-2 space-y-1.5 text-sm">
                  <li className="flex justify-between gap-3"><span className="text-anthracite-600">Karte „Jeder Gast wird zur Fotobox“ gesehen</span><span className="tabular-nums font-medium text-anthracite-800">{vbCount("vb_upsell_gesehen")}</span></li>
                  <li className="flex justify-between gap-3"><span className="text-anthracite-600">Dazugebucht</span><span className="tabular-nums font-medium text-anthracite-800">{vbAddons ?? 0}</span></li>
                </ul>
                <p className="mt-1 text-[11px] text-anthracite-400">„Gesehen“ zählt jedes Öffnen des Kundenbereichs mit Angebot, auch wiederholt.</p>
              </div>
            </div>
          </div>
        </Card>

        {all.length === 0 ? (
          <Card className="mt-6"><p className="text-center text-sm text-anthracite-400">In diesem Zeitraum gibt es noch keine Website-Anfragen.</p></Card>
        ) : (
          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            <Card>
              <h2 className="mb-3 font-serif text-lg font-semibold text-anthracite-800">Verlauf nach Monat</h2>
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-anthracite-400">
                  <tr><th className="pb-2 font-medium">Monat</th><th className="pb-2 text-right font-medium">Anfragen</th><th className="pb-2 text-right font-medium">Bestätigt</th><th className="pb-2 text-right font-medium">Umsatz</th></tr>
                </thead>
                <tbody className="divide-y divide-anthracite-50">
                  {Array.from(months.entries()).map(([k, m]) => (
                    <tr key={k}>
                      <td className="py-1.5 text-anthracite-700">{new Date(k + "-15").toLocaleDateString("de-DE", { month: "long", year: "numeric" })}</td>
                      <td className="py-1.5 text-right">{m.n}</td>
                      <td className="py-1.5 text-right">{m.ok} <span className="text-xs text-anthracite-400">({pct(m.ok, m.n)})</span></td>
                      <td className="py-1.5 text-right">{formatCurrencyEUR(m.eur)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>

            <Bars title="Woher kommen die Anfragen?" rows={refs} total={withSource} empty="Wird ab jetzt bei neuen Anfragen erfasst." />
            <Bars title="Über welche Seite wurde angefragt?" rows={pages} total={withSource} empty="Wird ab jetzt bei neuen Anfragen erfasst." />
            <Bars title="Gewählte Pakete" rows={packages} total={all.length} />
            <Bars title="Extras (Upsells)" rows={extras} total={all.length} hint="Anteil der Anfragen mit diesem Extra" />
            <Bars title="Logistik-Aufpreise" rows={logistics} total={all.length} empty="Noch keine Anfahrt über 30 km, Nachtabholung oder Trageservice." />
            <Bars title="Anlässe" rows={occasions} total={all.length} />
            <Bars title="Orte der Veranstaltungen" rows={cities.slice(0, 10)} total={all.length} />
            <Bars
              title="Privat / Business"
              rows={count(all, (b) => (b.customer_type === "business" ? "Business" : "Privat"))}
              total={all.length}
            />
          </div>
        )}
      </main>
    </div>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="h-full rounded-2xl border border-anthracite-100 bg-white p-4 shadow-sm">
      <p className="text-xs text-anthracite-500">{label}</p>
      <p className="mt-1 font-serif text-xl font-semibold text-anthracite-800">{value}</p>
      {hint && <p className="mt-0.5 text-[11px] text-anthracite-400">{hint}</p>}
    </div>
  );
}

function Bars({ title, rows, total, hint, empty }: { title: string; rows: [string, number][]; total: number; hint?: string; empty?: string }) {
  return (
    <Card>
      <h2 className="font-serif text-lg font-semibold text-anthracite-800">{title}</h2>
      {hint && <p className="text-xs text-anthracite-400">{hint}</p>}
      {rows.length === 0 ? (
        <p className="mt-3 text-sm text-anthracite-400">{empty ?? "Keine Daten."}</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {rows.slice(0, 10).map(([name, n]) => (
            <li key={name} className="text-sm">
              <div className="flex justify-between gap-3">
                <span className="truncate text-anthracite-700">{name}</span>
                <span className="flex-none text-anthracite-500">{n} · {total ? Math.round((n / total) * 100) : 0} %</span>
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-sand-100">
                <div className="h-1.5 rounded-full bg-gold-500" style={{ width: `${total ? Math.min(100, (n / total) * 100) : 0}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
