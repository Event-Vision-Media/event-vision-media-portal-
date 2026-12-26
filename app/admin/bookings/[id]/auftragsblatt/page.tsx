import Link from "next/link";
import type { ReactNode } from "react";
import { AdminHeader } from "@/components/admin/AdminHeader";
import { PrintButton } from "@/components/PrintButton";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildContractFor, getLatestContract } from "@/lib/contract-server";
import { getPaymentSummary } from "@/lib/payments";
import { bookingHandover, EXTRAS, HANDOVER_LABELS, includedExtraIds, PRODUCT_LABELS, staffFor, staffLabel } from "@/lib/catalog";
import { formatCurrencyEUR, formatDateGerman, formatDateTimeGerman } from "@/lib/format";
import { accessSummary, type Booking } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Leistungen ohne etwas zum Einpacken – nicht in die Packliste */
const NOT_PACKED_IDS = new Set(["premium-layout", "startbildschirm", "branding", "spiel", "visionbooth", "visionbooth-firma", "schutzpaket", "betreuung", "betreuung-stunde"]);
const NOT_PACKED_NAMES = new Set(
  EXTRAS.filter((e) => NOT_PACKED_IDS.has(e.id)).flatMap((e) => [e.name, e.dbExtraName].filter(Boolean).map((n) => String(n).toLowerCase())),
);

/**
 * Auftragsblatt: eine Seite zum Ausdrucken/Abheften und für den Eventtag –
 * was gebucht ist, Preis, Zahlung, Ablauf, Kundenauswahl, Packliste, Notizen.
 */
export default async function AuftragsblattPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const supabase = createAdminClient();
  const { data } = await supabase.from("bookings").select("*, layouts(name), home_screens(name)").eq("id", id).maybeSingle();
  const booking = data as (Booking & { layouts: { name: string } | null; home_screens: { name: string } | null }) | null;
  if (!booking) {
    return (
      <div className="min-h-screen bg-sand-50">
        <AdminHeader />
        <main className="mx-auto max-w-3xl px-4 py-8 text-sm text-anthracite-400">Buchung nicht gefunden.</main>
      </div>
    );
  }

  const contract = await getLatestContract(id);
  const [doc, payment, { data: extrasData }, { data: screenReq }, { data: offers }] = await Promise.all([
    buildContractFor(booking, contract),
    getPaymentSummary(booking),
    supabase.from("booking_extras").select("extras(name), extra_variants(name)").eq("booking_id", id),
    supabase.from("personalized_screen_requests").select("personalization_name, personalization_date, wish_text").eq("booking_id", id).maybeSingle(),
    supabase.from("booking_offers").select("version, customer_note").eq("booking_id", id).not("customer_note", "is", null).order("version", { ascending: false }).limit(1),
  ]);

  const items = booking.inquiry_items;
  const isBiz = booking.customer_type === "business" || Boolean(booking.company);
  const eur = (n: number | null | undefined) => (n == null ? "–" : formatCurrencyEUR(Number(n)));
  const dateDE = (d: string | null | undefined) => (d ? formatDateGerman(d.slice(0, 10)) : null);

  // ---- Ablauf ----
  const handover = HANDOVER_LABELS[bookingHandover(items)];
  const location =
    [contract?.location_name, contract?.location_street, contract?.location_zip_city].filter(Boolean).join(", ") || booking.location || null;
  const firstWindow =
    contract?.handover_window ||
    [dateDE(booking.delivery_date), booking.delivery_time_window || booking.delivery_time].filter(Boolean).join(", ") ||
    null;
  const secondWindow =
    contract?.return_window ||
    [dateDE(booking.pickup_date), booking.pickup_time_window || booking.pickup_time].filter(Boolean).join(", ") ||
    null;
  const onsite = [contract?.onsite_contact_name || booking.delivery_contact_name, contract?.onsite_contact_phone || booking.delivery_contact_phone]
    .filter(Boolean)
    .join(" · ");
  const access = accessSummary(items?.access);
  const staff = staffFor(items);

  // ---- Kundenauswahl ----
  const extras = (extrasData ?? []).map((be: any) => ({
    name: String(be.extras?.name ?? "Extra"),
    variant: be.extra_variants?.name ? String(be.extra_variants.name) : null,
  }));
  const choices = extras.filter((e) => e.variant).map((e) => `${e.name}: ${e.variant}`);
  const personalName = screenReq?.personalization_name || booking.personalization_name;
  const personalDateRaw = screenReq?.personalization_date || booking.personalization_date;
  const personalDate = personalDateRaw && /^\d{4}-\d{2}-\d{2}/.test(personalDateRaw) ? dateDE(personalDateRaw) : personalDateRaw;

  // ---- Packliste: Geräte + alle gebuchten Extras (ohne Doppelte) ----
  const pack: string[] = [];
  const add = (s: string, base = s) => {
    if (NOT_PACKED_NAMES.has(base.toLowerCase())) return;
    if (s && !pack.some((p) => p.toLowerCase() === s.toLowerCase())) pack.push(s);
  };
  doc.devices.forEach((d) => add(PRODUCT_LABELS[d]));
  extras.forEach((e) => add(e.variant ? `${e.name} (${e.variant})` : e.name, e.name));
  // Im Firmenpaket enthalten (Hintergrund, WLAN-Router) – auch wenn das Paket erst im Angebot getauscht wurde
  includedExtraIds(items).forEach((x) => {
    const e = EXTRAS.find((c) => c.id === x);
    if (e && !NOT_PACKED_IDS.has(e.id) && !extras.some((y) => y.name === e.dbExtraName)) add(e.dbExtraName ?? e.name);
  });
  (items?.extras ?? []).forEach((e) => {
    if (NOT_PACKED_IDS.has(e.id)) return;
    if (!extras.some((x) => x.name.toLowerCase() === e.name.toLowerCase())) add(e.name);
  });

  // ---- Zahlung ----
  const restLabel = payment.followUp ? "Nachzahlung" : payment.deposit ? "Restbetrag" : "Gesamtbetrag";
  const restHow =
    payment.afterEvent != null
      ? `Rechnung nach der Veranstaltung, zahlbar in ${payment.afterEvent} Tagen`
      : payment.method === "bar"
        ? `bar bei ${payment.pickupOnly ? "Abholung" : "Lieferung"}`
        : payment.method === "ueberweisung"
          ? `per Überweisung bis ${dateDE(payment.restDueDate)}`
          : "Zahlungsart noch offen";
  const cashDue = !payment.restPaid && payment.method === "bar" && payment.afterEvent == null && (payment.rest ?? 0) > 0;
  const billing = contract?.billing;
  const offerNote = (offers ?? [])[0]?.customer_note as string | undefined;

  const notes: { k: string; v: string }[] = [
    booking.addon_notes ? { k: "Deine Notizen", v: booking.addon_notes } : null,
    offerNote ? { k: "Wunsch zum Angebot", v: offerNote } : null,
    booking.extra_wishes ? { k: "Wünsche zum Layout", v: booking.extra_wishes } : null,
    screenReq?.wish_text ? { k: "Wunsch Startbildschirm", v: screenReq.wish_text } : null,
    booking.inquiry_message ? { k: "Nachricht aus der Anfrage", v: booking.inquiry_message } : null,
  ].filter(Boolean) as { k: string; v: string }[];

  return (
    <div className="min-h-screen bg-sand-50 print:min-h-0 print:bg-white">
      <AdminHeader />
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-8 sm:px-6">
        <div className="print-hidden flex items-center justify-between">
          <Link href={`/admin/bookings/${id}`} className="text-sm text-anthracite-400 hover:text-anthracite-700">
            ← Zurück zur Buchung
          </Link>
          <PrintButton />
        </div>

        <article className="print-plain rounded-2xl border border-anthracite-100 bg-white p-6 text-[13px] leading-snug text-anthracite-800 print:text-[11px]">
          {/* Kopf */}
          <header className="flex items-start justify-between gap-4 border-b-2 border-anthracite-800 pb-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-widest text-anthracite-400">Auftragsblatt · {booking.booking_code}</p>
              <h1 className="mt-1 font-serif text-2xl font-semibold print:text-xl">{booking.company || booking.couple_names || booking.customer_name}</h1>
              <p className="mt-0.5 text-anthracite-600">
                {[booking.occasion, booking.guest_count ? `${booking.guest_count} Gäste` : null, items?.duration].filter(Boolean).join(" · ")}
              </p>
            </div>
            <div className="text-right">
              <p className="text-lg font-semibold print:text-base">{formatDateGerman(booking.event_date)}</p>
              {booking.event_days > 1 && <p className="text-anthracite-500">{booking.event_days} Tage</p>}
              <p className="mt-0.5 text-anthracite-500">{isBiz ? "Firmenkunde" : "Privatkunde"}</p>
            </div>
          </header>

          <div className="mt-4 grid gap-x-6 gap-y-4 sm:grid-cols-2 print:grid-cols-2">
            {/* Gebucht & Preis */}
            <Section title="Gebucht & Preis">
              <table className="w-full">
                <tbody>
                  {doc.lines.map((l, i) => (
                    <tr key={i} className="align-top">
                      <td className="py-0.5 pr-2">{l.name}</td>
                      <td className="whitespace-nowrap py-0.5 text-right tabular-nums">{l.price}</td>
                    </tr>
                  ))}
                  {doc.vatLines?.map((v) => (
                    <tr key={v.name} className="text-anthracite-500">
                      <td className="py-0.5 pr-2">{v.name}</td>
                      <td className="whitespace-nowrap py-0.5 text-right tabular-nums">{v.price}</td>
                    </tr>
                  ))}
                  <tr className="border-t border-anthracite-300 font-semibold">
                    <td className="pt-1">Gesamt</td>
                    <td className="pt-1 text-right tabular-nums">{payment.total != null ? eur(payment.total) : doc.total}</td>
                  </tr>
                </tbody>
              </table>
              <p className="mt-1 text-[11px] text-anthracite-500">{doc.taxNote} (laut Vertrag)</p>
            </Section>

            {/* Zahlung */}
            <Section title="Zahlung">
              {payment.total == null ? (
                <p className="text-anthracite-500">Kein Preis hinterlegt.</p>
              ) : (
                <dl className="space-y-0.5">
                  {(payment.deposit ?? 0) > 0 && (
                    <Row k={`Anzahlung ${eur(payment.deposit)}`} v={payment.depositPaid ? `✓ bezahlt${payment.depositPaidAt ? ` am ${dateDE(payment.depositPaidAt)}` : ""}` : "☐ offen"} />
                  )}
                  <Row
                    k={`${restLabel} ${eur(payment.rest)}`}
                    v={payment.restPaid ? `✓ bezahlt${payment.restPaidAt ? ` am ${dateDE(payment.restPaidAt)}` : ""}` : `☐ offen – ${restHow}`}
                  />
                </dl>
              )}
              {cashDue && (
                <p className="mt-2 rounded-lg border-2 border-anthracite-800 px-3 py-1.5 text-center text-[15px] font-bold">
                  BAR KASSIEREN: {eur(payment.rest)}
                </p>
              )}
              {billing && (billing.address || billing.email || billing.poNumber || billing.costCenter) && (
                <p className="mt-2 text-[12px] text-anthracite-600">
                  Rechnung: {[billing.address, billing.email, billing.poNumber ? `Bestellnr. ${billing.poNumber}` : null, billing.costCenter ? `Kostenstelle ${billing.costCenter}` : null].filter(Boolean).join(" · ")}
                </p>
              )}
              <p className="mt-2 text-[12px] text-anthracite-600">
                {contract
                  ? `Vertrag unterschrieben von ${contract.signer_name} am ${formatDateTimeGerman(contract.signed_at)}`
                  : booking.contract_on_file
                    ? "Vertrag liegt auf Papier vor"
                    : "☐ Vertrag noch nicht unterschrieben"}
              </p>
            </Section>

            {/* Ablauf */}
            <Section title="Ablauf">
              <dl className="space-y-0.5">
                <Row k="Location" v={location} />
                <Row k={handover.first} v={firstWindow} />
                <Row k={handover.second} v={secondWindow} />
                <Row k="Vor Ort" v={onsite || null} />
                {staff && <Row k="Betreuung" v={staffLabel(staff)} />}
                {access && <Row k="Zugang" v={`${access.warn ? "⚠️ " : ""}${access.text}`} />}
                {booking.access_notes && <Row k="Hinweise" v={booking.access_notes} />}
                <Row k="WLAN" v={booking.wifi_info || null} />
              </dl>
            </Section>

            {/* Kunde */}
            <Section title="Kunde">
              <dl className="space-y-0.5">
                <Row k="Name" v={[booking.customer_name, booking.company].filter(Boolean).join(" · ") || null} />
                <Row k="Telefon" v={booking.phone} />
                <Row k="E-Mail" v={booking.email} />
                {contract && <Row k="Adresse" v={[contract.renter_street, contract.renter_zip_city].filter(Boolean).join(", ") || null} />}
              </dl>
            </Section>

            {/* Kundenauswahl */}
            <Section title="Auswahl des Kunden">
              <dl className="space-y-0.5">
                <Row k="Layout" v={booking.layouts?.name ? `${booking.layouts.name}${booking.is_premium_selected ? " (Premium)" : ""}` : "☐ noch nicht gewählt"} />
                <Row k="Startbildschirm" v={booking.home_screens?.name ?? (screenReq ? "personalisiert" : "☐ noch nicht gewählt")} />
                {(personalName || personalDate) && <Row k="Text im Layout" v={[personalName, personalDate].filter(Boolean).join(" · ")} />}
                {choices.map((c) => (
                  <Row key={c} k="Auswahl" v={c} />
                ))}
              </dl>
            </Section>

            {/* Packliste */}
            <Section title="Packliste">
              <ul>
                {pack.map((p) => (
                  <li key={p} className="py-0.5">☐ {p}</li>
                ))}
              </ul>
            </Section>
          </div>

          {notes.length > 0 && (
            <div className="mt-4">
              <Section title="Notizen & Wünsche">
                <dl className="space-y-1.5">
                  {notes.map((n) => (
                    <div key={n.k}>
                      <dt className="text-[11px] font-semibold text-anthracite-500">{n.k}</dt>
                      <dd className="whitespace-pre-line">{n.v}</dd>
                    </div>
                  ))}
                </dl>
              </Section>
            </div>
          )}

          <p className="mt-5 border-t border-anthracite-100 pt-2 text-[10px] text-anthracite-400">
            Stand: {formatDateTimeGerman(new Date().toISOString())} · Event Vision Media
          </p>
        </article>
      </main>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="break-inside-avoid">
      <h2 className="mb-1.5 border-b border-anthracite-200 pb-0.5 text-[11px] font-bold uppercase tracking-widest text-anthracite-500">{title}</h2>
      {children}
    </section>
  );
}

function Row({ k, v }: { k: string; v: string | null | undefined }) {
  return (
    <div className="flex gap-2">
      <dt className="w-28 shrink-0 text-anthracite-500">{k}</dt>
      <dd className="min-w-0 flex-1">{v || "–"}</dd>
    </div>
  );
}
