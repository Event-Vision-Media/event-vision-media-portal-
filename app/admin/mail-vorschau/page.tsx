import Link from "next/link";
import { AdminHeader } from "@/components/admin/AdminHeader";
import { rebookingMail, waitingInquiriesMail, adminNotificationMail, cashReminderMail, confirmationMail, portalInviteMail, contractReminderMail, depositReminderMail, paymentCompleteMail, restTransferReminderMail, declineMail, followupMail, mediaReadyMail, inquiryReceivedMail, reminderMail, reservationMail, type MailBooking, pickupReminderMail, greetingReminderMail, greetingAdminMail, gameReminderMail, depositReceivedMail, photoGameReminderMail, shippedMail, returnReminderMail, finalReminderMail, openStepsAdminMail } from "@/lib/email";
import { priceSelection } from "@/lib/catalog";
import { depositFor } from "@/lib/contract";
import { weeklyPlanMail, vbAfterMail, vbBeforeMail, vbDeletionMail, vbInvoiceMail, vbManageMail, vbAdminOrderMail, offerMail, offerExpiredMail, offerAdminMail } from "@/lib/email";
import { applyOffer } from "@/lib/catalog";
import { SAMPLE_WEEKLY_PLAN } from "@/lib/weekly-plan-sample";

export const dynamic = "force-dynamic";

/**
 * Vorschau aller automatischen E-Mails mit Beispieldaten – zum Prüfen von
 * Texten und Design, ohne eine echte E-Mail zu verschicken.
 */
export default async function AdminMailPreviewPage(props: { searchParams: Promise<{ typ?: string }> }) {
  const searchParams = await props.searchParams;
  const business = searchParams.typ === "business";
  const priced = business
    ? priceSelection(["spiegel-gold"], ["branding", "betreuung"], 2, true)
    : priceSelection(["spiegel-gold", "audio-komfort"], ["hintergrund", "usb"], 1, false);

  const sample: MailBooking = {
    booking_code: "FB-2027-0042",
    customer_type: business ? "business" : "privat",
    access_code: "EV-7K4P-9QX2",
    custom_login_code: null,
    customer_name: business ? "Max Muster" : "Anna Beispiel",
    couple_names: business ? "Muster GmbH" : "Anna & Julian",
    event_date: "2027-06-12",
    event_days: priced.days,
    location: business ? "Messe Essen, Halle 3" : "Schloss Hugenpoet, Essen",
    occasion: business ? "Messe / Ausstellung" : "Hochzeit",
    total_price: priced.total,
    inquiry_items: priced,
  };

  const offerLines = [{ label: "2 Zusatzstunden Betreuung", amount: 120 }, { label: "Nachlass Wochentag", amount: -30 }];
  const offerItems = applyOffer(priced, { lines: offerLines });
  const offerSample: MailBooking = { ...sample, inquiry_items: offerItems, total_price: offerItems.total ?? null };
  const offerInfo = {
    message: business
      ? "vielen Dank für Ihre Rückfrage! Eine längere Betreuung ist möglich – die zwei Zusatzstunden habe ich Ihnen unten mit eingerechnet."
      : "Gern! Zwei Stunden länger sind kein Problem – die habe ich dir unten mit eingerechnet. Weil eure Feier an einem Freitag ist, gibt es außerdem 30 € Nachlass.",
    validUntil: "2026-11-11",
    url: "https://portal.fotobox-essen.com/angebot/beispiel",
    version: 1,
    reserved: true,
  };

  const mails = [
    { title: "1 · Termin vorgemerkt (sofort nach der Anfrage, ohne Zugang)", mail: reservationMail(sample) },
    { title: "2 · Eingangsbestätigung (Termin belegt oder kurzfristig – du prüfst persönlich)", mail: inquiryReceivedMail(sample, "belegt") },
    { title: "2a · Angebot (Standard nach jeder Anfrage – Knopf „Angebot senden“)", mail: offerMail(offerSample, offerInfo) },
    { title: "2b · Erinnerung Angebot (3 Tage ohne Antwort)", mail: offerMail(offerSample, offerInfo, { reminder: true }) },
    { title: "2c · Angebot abgelaufen (Termin wieder frei)", mail: offerExpiredMail(offerSample) },
    { title: "2d · An dich: Änderungswunsch zum Angebot", mail: offerAdminMail({ ...offerSample, email: "anna@beispiel.de", phone: "0171 2345678" }, "aenderung", "Können wir statt 2 Zusatzstunden nur eine nehmen?") },
    { title: "2e · An dich: Angebot angenommen – automatisch bestätigt", mail: offerAdminMail({ ...offerSample, email: "anna@beispiel.de", phone: "0171 2345678" }, "bestaetigt", null) },
    { title: "4a · Erinnerung Mietvertrag (3 Tage nach deiner Bestätigung, falls noch nicht unterschrieben)", mail: contractReminderMail(sample) },
    { title: "3 · Auftragsbestätigung mit Portal-Zugang (nach Klick auf „Bestätigen“)", mail: confirmationMail(sample) },
    { title: "3b · Portal-Zugang für Bestandsbuchung (Knopf „Portal-Zugang senden“, Vertrag liegt vor)", mail: portalInviteMail(sample, { contractOnFile: true }) },
    { title: "4b · Erinnerung Anzahlung (7 Tage nach Vertragsunterschrift, falls nicht abgehakt)", mail: depositReminderMail(sample, depositFor(sample.total_price ?? 0), { holder: "Dustin Nowitzki", iban: "DE00 0000 0000 0000 0000 00", bic: null }) },
    { title: "4c · Zahlung vollständig erhalten (Knopf „Gesamtbetrag erhalten“ bzw. „Zahlungsbestätigung senden“)", mail: paymentCompleteMail(sample, sample.total_price ?? null) },
    { title: "4c · Erinnerung Restzahlung per Überweisung (ca. 17 Tage vor dem Event, fällig 14 Tage vorher)", mail: restTransferReminderMail(sample, (sample.total_price ?? 0) - depositFor(sample.total_price ?? 0), "2027-05-29", { holder: "Dustin Nowitzki", iban: "DE00 0000 0000 0000 0000 00", bic: null }) },
    { title: "4d · Hinweis Barzahlung bei Lieferung (1–2 Tage vorher)", mail: cashReminderMail(sample, (sample.total_price ?? 0) - depositFor(sample.total_price ?? 0)) },
    {
      title: "4e · Erinnerung Selbstabholung (Tag vor der Abholung, inkl. Barbetrag)",
      mail: pickupReminderMail(sample, { devices: "Audiogästebuch", handover: "Fr., 11.12.2026, 17:00–19:00 Uhr", ret: "So., 13.12.2026, 10:00–12:00 Uhr", cash: 70 }),
    },
    {
      title: "4e · Erinnerung Selbstabholung Fotobox (mit WLAN-Hinweis)",
      mail: pickupReminderMail(sample, { devices: "Fotobox", handover: "Fr., 11.12.2026, 17:00–19:00 Uhr", ret: "So., 13.12.2026, 10:00–12:00 Uhr", cash: null, wifi: { needed: true, router: false, info: null } }),
    },
    { title: "4f · Erinnerung Begrüßungsansage Audiogästebuch (0–3 Tage vor der Frist, falls noch nicht hochgeladen)", mail: greetingReminderMail(sample, "2027-06-05", false) },
    { title: "4g · Begrüßungsansage fehlt – Frist überschritten (2 Tage nach der Frist)", mail: greetingReminderMail(sample, "2027-06-05", true) },
    { title: "4h · An dich: Begrüßungsansage fehlt trotz Frist", mail: greetingAdminMail(sample, "2027-06-05") },
    { title: "4j · Anzahlung erhalten – Bestätigung (beim Abhaken im Admin, Rest per Überweisung)", mail: depositReceivedMail(sample, { deposit: 100, rest: 429, method: "ueberweisung", restDueDate: "2027-05-29", afterEventDays: null, pickupOnly: false }) },
    { title: "4k · Anzahlung erhalten – Rest bar bei Abholung", mail: depositReceivedMail(sample, { deposit: 100, rest: 429, method: "bar", restDueDate: "2027-05-29", afterEventDays: null, pickupOnly: true }) },
    { title: "4i · Gästebuch-Spiel: QR-Aufsteller drucken (2–7 Tage vorher, falls noch nicht geöffnet)", mail: gameReminderMail(sample, "Hochzeit von Anna & Max") },
    { title: "4j · Foto-Spiel: QR-Aufsteller drucken (2–7 Tage vorher, falls noch nicht geöffnet)", mail: photoGameReminderMail(sample, "Hochzeit von Anna & Max") },
    { title: "4k · Versand: „Ist unterwegs“ (Knopf in der Buchung, nach Eintragen der Sendungsnummer)", mail: shippedMail(sample, { device: "Audiogästebuch", carrier: "DHL", tracking: "00340434161234567890", url: "https://www.dhl.de/de/privatkunden/pakete-empfangen/verfolgen.html?piececode=00340434161234567890", returnBy: "2027-06-14" }) },
    { title: "4l · Versand: Erinnerung Rücksendung (Morgen nach dem Event, solange nicht zurück)", mail: returnReminderMail(sample, { device: "Audiogästebuch", returnBy: "2027-06-14", today: true }) },
    { title: "5 · Absage (optional beim Ablehnen)", mail: declineMail(sample, "An dem Tag sind leider bereits alle Spiegel vergeben.") },
    {
      title: "6 · Erinnerung 4 Wochen vor dem Event (automatisch)",
      mail: reminderMail(
        sample,
        business
          ? ["Startbildschirm auswählen", "Foto-Layout auswählen", "Hinweise zu Anfahrt & Zugang der Location hinterlegen"]
          : ["Deinen Startbildschirm auswählen", "Deine Begrüßungsansage fürs Audiogästebuch aufnehmen"],
        [{ name: "XXL-LOVE Leuchtbuchstaben", priceLabel: "149,00 €" }, { name: "Aufblasbare Fotokabine", priceLabel: "69,00 €" }]
      ),
    },
    {
      title: "6a · Erinnerung 4 Wochen vorher: WLAN fehlt noch → Hinweis + Router-Angebot (Fotospiegel/Fotobox, 360° Premium)",
      mail: reminderMail(
        sample,
        business ? ["Foto-Layout auswählen", "WLAN der Location eintragen (oder mobilen WLAN-Router dazubuchen)"] : ["Dein Foto-Layout auswählen", "WLAN deiner Location eintragen (oder mobilen WLAN-Router dazubuchen)"],
        [{ name: "XXL-LOVE Leuchtbuchstaben", priceLabel: "149,00 €" }],
        null,
        { needed: true, router: false, info: null }
      ),
    },
    {
      title: "6a · Erinnerung 4 Wochen vorher: Router schon gebucht",
      mail: reminderMail(sample, [], [], null, { needed: true, router: true, info: null }),
    },
    {
      title: "6b · Erinnerung mit VisionBooth-Empfehlung (wenn Zusatz eingeschaltet)",
      mail: reminderMail(sample, [], [{ name: "XXL-LOVE Leuchtbuchstaben", priceLabel: "149,00 €" }], business ? { price: 149, list: 299, tryUrl: "https://visionbooth.de/vb/demo" } : { price: 59, list: 129, tryUrl: "https://visionbooth.de/vb/demo" }),
    },
    {
      title: "6c · Letzte Erinnerung 10 Tage vorher (nur wenn noch etwas fehlt)",
      mail: finalReminderMail(sample, business ? ["Startbildschirm auswählen", "Foto-Layout auswählen"] : ["Deinen Startbildschirm auswählen", "Dein Foto-Layout auswählen"], "2027-06-05"),
    },
    {
      title: "6d · An dich: 5 Tage vorher fehlt noch etwas",
      mail: openStepsAdminMail([{ id: "beispiel", booking_code: sample.booking_code, name: sample.customer_name || sample.couple_names || "", event_date: sample.event_date, steps: ["Startbildschirm auswählen", "Foto-Layout auswählen"] }]),
    },
    { title: "7 · Nach dem Event: Fotos + Bewertung (automatisch)", mail: followupMail(sample, "https://g.page/r/beispiel/review", { photos: true, audios: 0 }) },
    { title: "7b · Nach dem Event: nur Audiogästebuch (automatisch)", mail: followupMail(sample, "https://g.page/r/beispiel/review", { photos: false, audios: 23 }) },
    { title: "7c · Nach dem Event: schon informiert → nur Danke + Bewertung (automatisch)", mail: followupMail(sample, "https://g.page/r/beispiel/review", { photos: true, audios: 23 }, true) },
    { title: "7d · Nach dem Event: hat schon bewertet → Danke statt Bewertungsbitte (automatisch)", mail: followupMail(sample, "https://g.page/r/beispiel/review", { photos: true, audios: 0 }, false, true) },
    { title: "7d · Knopf „Kunde informieren“: Fotos & Audios sind da", mail: mediaReadyMail(sample, { photos: true, audios: 23 }) },
    { title: "7e · Knopf „Kunde informieren“: nur Audios", mail: mediaReadyMail(sample, { photos: false, audios: 23 }) },
    { title: "7f · Knopf „Kunde informieren“: 360° Video Booth", mail: mediaReadyMail(sample, { photos: false, videos: true, audios: 0 }) },
    { title: "7g · Knopf „Kunde informieren“: Fotospiegel + 360° + Audio", mail: mediaReadyMail(sample, { photos: true, videos: true, audios: 23 }) },
    {
      title: "8 · Benachrichtigung an dich (neue Anfrage)",
      mail: adminNotificationMail({
        ...sample,
        email: "kunde@example.com",
        phone: "0176 12345678",
        company: business ? "Muster GmbH" : null,
        lifecycle: "reserviert",
        inquiry_message: "Wir freuen uns schon sehr! Gibt es auch Requisiten zum Thema Gold?",
      }),
    },
    { title: "VB 1 · VisionBooth: Kunden-Link (nach Einrichtung im Admin)", mail: vbManageMail({ name: "Anna Beispiel", title: "Anna & Max", date: "2027-06-12", url: "https://visionbooth.de/vb/verwalten/beispiel" }) },
    { title: "VB 1b · VisionBooth: Online-Buchung – Kunden-Link + Vertragsbestätigung mit Widerrufsbelehrung", mail: vbManageMail({ name: "Anna Beispiel", title: "Anna & Max", date: "2027-06-12", url: "https://visionbooth.de/vb/verwalten/beispiel", order: { plan: "Hochzeit", price: 129, orderNo: "A1B2C3D4" } }) },
    { title: "VB 2 · VisionBooth: Rechnung (nach Online-Zahlung, PDF im Anhang)", mail: vbInvoiceMail({ name: "Anna Beispiel", title: "Anna & Max", number: "RE1042", amount: 129 }) },
    { title: "VB 3 · VisionBooth: Erinnerung vor dem Event (1–7 Tage vorher)", mail: vbBeforeMail({ name: "Anna Beispiel", title: "Anna & Max", date: "2027-06-12", days: 5, manageUrl: "https://visionbooth.de/vb/verwalten/beispiel", posterUrl: "https://visionbooth.de/vb/verwalten/beispiel/aufsteller", guestUrl: "https://visionbooth.de/vb/beispiel" }) },
    { title: "VB 4 · VisionBooth: Tag danach – Galerie (nur wenn Fotos)", mail: vbAfterMail({ name: "Anna Beispiel", title: "Anna & Max", photos: 412, galleryUrl: "https://visionbooth.de/vb/beispiel/galerie", manageUrl: "https://visionbooth.de/vb/verwalten/beispiel", deleteDate: "2027-12-12", highlights: { aiPhotos: 87, guests: 23, winner: { name: "Lisa", points: 140 }, topPhoto: { url: "https://visionbooth.de/visionbooth/stile/original.webp", likes: 31 } } }) },
    { title: "VB 6 · An dich: neue VisionBooth-Buchung (sofort nach Zahlung)", mail: vbAdminOrderMail({ title: "Anna & Max", occasion: "Hochzeit", plan: "Premium mit KI", eventDate: "2027-06-12", name: "Anna Beispiel", email: "anna@beispiel.test", company: null, paidEur: 129, listEur: 129, adminUrl: "https://portal.fotobox-essen.com/admin/visionbooth/bestellungen", manageUrl: "https://visionbooth.de/vb/verwalten/beispiel", invoice: true }) },
    { title: "VB 6b · An dich: Gratis-Code eingelöst", mail: vbAdminOrderMail({ title: "Geburtstag · Test", occasion: "Geburtstag", plan: "Premium mit KI", eventDate: "2026-11-29", name: "Lena Beispiel", email: "lena@beispiel.test", company: null, paidEur: 0, listEur: 129, adminUrl: "https://portal.fotobox-essen.com/admin/visionbooth/bestellungen", manageUrl: null }) },
    { title: "VB 5 · VisionBooth: Vor der Löschung (1–7 Tage vorher, nur wenn Fotos)", mail: vbDeletionMail({ name: "Anna Beispiel", title: "Anna & Max", photos: 412, days: 7, deleteDate: "2027-12-12", galleryUrl: "https://visionbooth.de/vb/beispiel/galerie" }) },
  ];

  mails.push({
    title: "9 · An dich: Anfragen warten seit über 24 Stunden (täglich, falls nötig)",
    mail: waitingInquiriesMail([
      { booking_code: sample.booking_code, customer_name: sample.customer_name, couple_names: sample.couple_names, event_date: sample.event_date, lifecycle: "reserviert" },
    ]),
  });
  mails.push({ title: "9b · An dich: Wochenplan (jeden Sonntagabend)", mail: weeklyPlanMail(SAMPLE_WEEKLY_PLAN) });
  if (business) {
    mails.push({
      title: "7b · Nur Firmen: „Nächstes Jahr wieder?“ (ca. 3 Monate vor dem Jahrestag)",
      mail: rebookingMail(sample, "2028-06-10", "https://fotobox-essen.com/anfrage.html?typ=business&datum=2028-06-10"),
    });
  }
  mails.sort((a, b) => a.title.localeCompare(b.title, "de", { numeric: true }));

  return (
    <div className="min-h-screen bg-sand-50">
      <AdminHeader />
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <h1 className="font-serif text-2xl font-semibold text-anthracite-800">E-Mail-Vorschau</h1>
        <p className="mt-1 mb-5 text-sm text-anthracite-500">
          So sehen die automatischen E-Mails aus (Beispieldaten, es wird nichts verschickt).
        </p>
        <div className="mb-6 flex gap-2 text-sm">
          {[
            { href: "/admin/mail-vorschau", label: "Privatkunde", active: !business },
            { href: "/admin/mail-vorschau?typ=business", label: "Businesskunde (Messe, 2 Tage)", active: business },
          ].map((t) => (
            <Link
              key={t.href}
              href={t.href}
              className={`rounded-full border px-4 py-1.5 ${t.active ? "border-anthracite-800 bg-anthracite-800 text-white" : "border-anthracite-200 bg-white text-anthracite-600"}`}
            >
              {t.label}
            </Link>
          ))}
        </div>
        <div className="grid gap-8 lg:grid-cols-2">
          {mails.map(({ title, mail }) => (
            <section key={title}>
              <h2 className="mb-1 text-sm font-semibold text-anthracite-700">{title}</h2>
              <p className="mb-2 text-xs text-anthracite-400">Betreff: {mail.subject}</p>
              <iframe
                title={title}
                srcDoc={mail.html}
                className="h-[640px] w-full rounded-2xl border border-anthracite-100 bg-white shadow-soft"
              />
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}
