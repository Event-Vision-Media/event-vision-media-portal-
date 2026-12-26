import { Card } from "@/components/ui/Card";
import { PaymentControls } from "@/components/admin/PaymentControls";
import { FullPaymentButton } from "@/components/admin/FullPaymentButton";
import { InvoiceAdminSection } from "@/components/admin/InvoiceAdminSection";
import { LexwareDepositInvoice, type DepositInvoicePreviewProps } from "@/components/admin/LexwareDepositInvoice";
import { invoiceTitle, type BookingInvoice } from "@/lib/invoices";
import { formatCurrencyEUR, formatDateGerman } from "@/lib/format";
import type { PaymentSummary } from "@/lib/payments";
import { NO_DEPOSIT_UP_TO } from "@/lib/contract";

/** Zahlungen in den Buchungsdetails (Admin). Rechnungen werden in Lexware Office erstellt. */
export function PaymentAdminCard({
  bookingId,
  p,
  invoices,
  hasEmail,
  email = null,
  depositInvoice = null,
  lexwareKeySet = false,
}: {
  bookingId: string;
  p: PaymentSummary;
  invoices: BookingInvoice[];
  hasEmail: boolean;
  email?: string | null;
  /** Vorschlag Anzahlungsrechnung (nur solange Anzahlung offen und noch keine Rechnung da ist) */
  depositInvoice?: DepositInvoicePreviewProps | null;
  lexwareKeySet?: boolean;
}) {
  const from = p.isFromPrice ? "ab " : "";
  // Vorschlag fürs Upload-Formular: zuerst die Anzahlung, danach der Rest (bzw. alles ohne Anzahlung)
  const hasKind = (k: string) => invoices.some((i) => i.kind === k);
  const defaultKind = p.deposit === 0 ? "gesamt" : p.deposit && !hasKind("anzahlung") ? "anzahlung" : "rest";
  // Nur sichtbar, wenn Lexware verbunden ist (Public API gibt es erst ab Lexware-Tarif XL)
  const showLexware = lexwareKeySet && Boolean(depositInvoice) && !hasKind("anzahlung") && !hasKind("gesamt");
  const defaultAmount = defaultKind === "anzahlung" ? p.deposit : p.rest;
  return (
    <Card>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="font-serif text-lg font-semibold text-anthracite-800">Zahlungen</h2>
        {p.total != null && <span className="font-serif text-xl font-semibold text-gold-700">{from}{formatCurrencyEUR(p.total)}{p.tax !== "keine" && <span className="ml-1 text-xs font-normal text-anthracite-500">inkl. MwSt.</span>}</span>}
      </div>
      {p.total == null ? (
        <p className="mb-4 text-sm text-anthracite-500">Für diese Buchung ist kein Preis hinterlegt – Beträge laut deiner Rechnung.</p>
      ) : (
        <dl className="mb-4 space-y-1 text-sm">
          {p.deposit === 0 ? (
            <div className="flex justify-between"><dt className="text-anthracite-500">Anzahlung</dt><dd className="font-medium text-anthracite-500">{p.shortNotice ? "keine (kurzfristige Buchung)" : p.afterEvent != null ? "keine (Rechnung nach der Veranstaltung)" : p.agreed ? "keine (so vereinbart)" : `keine (bis ${NO_DEPOSIT_UP_TO} €)`}</dd></div>
          ) : (
            <div className="flex justify-between"><dt className="text-anthracite-500">Anzahlung</dt><dd className="font-medium">{formatCurrencyEUR(p.deposit!)}</dd></div>
          )}
          <div className="flex justify-between">
            <dt className="text-anthracite-500">
              {p.followUp ? "Nachzahlung (später zugebucht)" : p.deposit === 0 ? "Gesamtbetrag" : "Restbetrag"}{" "}
              {p.afterEvent != null && !p.followUp ? `· Rechnung nach dem Event, zahlbar in ${p.afterEvent} Tagen` : p.method === "bar" ? `· bar bei ${p.pickupOnly ? "Abholung" : "Lieferung"}` : p.method === "ueberweisung" ? `· Überweisung bis ${formatDateGerman(p.restDueDate)}` : ""}
            </dt>
            <dd className="font-medium">{from}{formatCurrencyEUR(p.rest!)}</dd>
          </div>
        </dl>
      )}
      <PaymentControls bookingId={bookingId} depositPaid={p.depositPaid} restPaid={p.restPaid} method={p.method} noDeposit={p.deposit === 0} followUp={p.followUp} depositAmount={p.deposit} restAmount={p.followUp ? p.rest : p.deposit === 0 ? p.total : p.rest} canMail={hasEmail} depositPaidAt={p.depositPaidAt} restPaidAt={p.restPaidAt} />
      {p.followUp && p.paidTotal != null && (
        <p className="mt-2 text-xs text-amber-700">
          Bereits bezahlt: {formatCurrencyEUR(p.paidTotal)} – danach zugebucht: {p.addedLines.length ? p.addedLines.map((l) => `${l.name} (${l.price})`).join(", ") : "siehe Positionen"}.{" "}
          {p.method === null ? "Der Kunde wählt im Portal: Überweisung oder bar." : p.method === "bar" ? "Der Kunde zahlt bar – steht im Wochenplan." : "Der Kunde überweist."}
        </p>
      )}
      <FullPaymentButton bookingId={bookingId} allPaid={p.depositPaid && p.restPaid} email={email} />
      <p className="mt-3 text-xs text-anthracite-400">
        {showLexware
          ? "Die Anzahlungsrechnung kannst du direkt hier über Lexware erstellen. Andere Rechnungen schreibst du wie gewohnt in Lexware Office und lädst das PDF unten hoch"
          : "Rechnungen erstellst du wie gewohnt in Lexware Office (Verwendungszweck: Buchungsnummer) und lädst das PDF hier hoch"}{" "}
        – der Kunde bekommt sie per E-Mail und findet sie im Portal. Eingänge hakst du oben ab; offene Anzahlungen werden nach 7 Tagen automatisch freundlich erinnert.
      </p>
      {showLexware && depositInvoice && <LexwareDepositInvoice bookingId={bookingId} preview={depositInvoice} hasEmail={hasEmail} keySet={lexwareKeySet} />}
      <InvoiceAdminSection
        bookingId={bookingId}
        invoices={invoices.map((i) => ({ id: i.id, title: invoiceTitle(i), amount: i.amount, emailed_at: i.emailed_at, created_at: i.created_at }))}
        defaultKind={defaultKind}
        defaultAmount={defaultAmount}
        hasEmail={hasEmail}
      />
    </Card>
  );
}
