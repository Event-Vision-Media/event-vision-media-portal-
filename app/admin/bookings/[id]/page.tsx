import { taxMode } from "@/lib/tax";
import { bookingDevices } from "@/lib/audience";
import { BACKDROP_EXTRA_NAME } from "@/lib/backdrop-server";
import { premiumLayoutIncluded } from "@/lib/catalog";
import Link from "next/link";
import { MediaReadyCard } from "@/components/admin/MediaReadyCard";
import { LayoutProofsNotifyCard } from "@/components/admin/LayoutProofsNotifyCard";
import { pendingProofs } from "@/lib/layout-proofs-pending";
import { mediaStatus } from "@/lib/media-ready";
import { createAdminClient } from "@/lib/supabase/admin";
import { AdminHeader } from "@/components/admin/AdminHeader";
import { BookingRowActions } from "@/components/admin/BookingRowActions";
import { CustomLoginCodeCell } from "@/components/admin/CustomLoginCodeCell";
import { AccessCodeCell } from "@/components/admin/AccessCodeCell";
import { PremiumIncludedToggle } from "@/components/admin/PremiumIncludedToggle";
import { EventUploadedToggle } from "@/components/admin/EventUploadedToggle";
import { EventCompletedToggle } from "@/components/admin/EventCompletedToggle";
import { SelectedLayoutSummary } from "@/components/admin/SelectedLayoutSummary";
import { SelectedHomeScreenSummary } from "@/components/admin/SelectedHomeScreenSummary";
import { LayoutProofGroup } from "@/components/admin/LayoutProofGroup";
import { NewLayoutProofForm } from "@/components/admin/NewLayoutProofForm";
import { PersonalizationDetailsCard } from "@/components/admin/PersonalizationDetailsCard";
import { PersonalizedScreenProofPanel } from "@/components/admin/PersonalizedScreenProofPanel";
import { NewPersonalizedScreenProofForm } from "@/components/admin/NewPersonalizedScreenProofForm";
import { DeliveryPickupForm } from "@/components/admin/DeliveryPickupForm";
import { OnlineGalleryCell } from "@/components/admin/OnlineGalleryCell";
import { VideoGalleryAdmin } from "@/components/admin/VideoGalleryAdmin";
import { galleryItems, galleryPublicUrl, galleryState, getGalleryForBooking } from "@/lib/event-gallery-server";
import { AdminNotesEditor } from "@/components/admin/AdminNotesEditor";
import { AudioGuestbookAdminSection } from "@/components/admin/AudioGuestbookAdminSection";
import { GuestbookGameAdminCard } from "@/components/admin/GuestbookGameAdminCard";
import { PhotoGameAdminCard } from "@/components/admin/PhotoGameAdminCard";
import { ShippingCard } from "@/components/admin/ShippingCard";
import { hasShipping, returnDue } from "@/lib/shipping";
import { photoGameTitle } from "@/lib/photo-game";
import { getPhotoGame, photoGameAccess, photoGameConfig } from "@/lib/photo-game-server";
import { bookedExtraNamesFor, gameAccess, gameConfig, getGame } from "@/lib/guestbook-game-server";
import { gameTitle } from "@/lib/guestbook-game";
import { Card } from "@/components/ui/Card";
import { VbBookingCard } from "@/components/admin/visionbooth/VbBookingCard";
import { ContractAdminCard } from "@/components/admin/ContractAdminCard";
import { getLatestContract } from "@/lib/contract-server";
import { agreedDeposit, contractRequired, fullPaymentTerms } from "@/lib/contract";
import { getPaymentSummary } from "@/lib/payments";
import { depositInvoicePreview } from "@/lib/booking-invoice";
import { lexwareKeySet } from "@/lib/lexware";
import { PaymentAdminCard } from "@/components/admin/PaymentAdminCard";
import { listInvoices } from "@/lib/invoices";
import { LayoutDraftCard } from "@/components/admin/LayoutDraftCard";
import { LogisticsForm } from "@/components/admin/LogisticsForm";
import { StaffHoursForm } from "@/components/admin/StaffHoursForm";
import { PriceAdjustForm } from "@/components/admin/PriceAdjustForm";
import { ExtrasEditForm } from "@/components/admin/ExtrasEditForm";
import { EXTRAS, includedExtraIds, staffFor, hasBrandingBooked } from "@/lib/catalog";
import { isBusiness } from "@/lib/address";
import { CustomerReachCard } from "@/components/admin/CustomerReachCard";
import { PersonalMailCard } from "@/components/admin/PersonalMailCard";
import { MailHistoryCard } from "@/components/admin/MailHistoryCard";
import { MailPlanCard } from "@/components/admin/MailPlanCard";
import { AddressingCard } from "@/components/admin/AddressingCard";
import { PaymentTermsCard } from "@/components/admin/PaymentTermsCard";
import { ReleaseBookingCard } from "@/components/admin/ReleaseBookingCard";
import { buildPersonalMail } from "@/lib/personal-mail";
import { personalMailFacts, personalMailHistory } from "@/lib/personal-mail-server";
import { BookingEmailCell } from "@/components/admin/BookingEmailCell";
import { bookingHandover, HANDOVER_LABELS } from "@/lib/catalog";
import type { StaffRequest } from "@/lib/staff-upsell";
import { BookingInfoPanel } from "@/components/admin/BookingInfoPanel";
import { loadBookingInfos } from "@/lib/admin-booking-info";
import { Badge } from "@/components/ui/Badge";
import { ReviewRequestButtons } from "@/components/admin/ReviewRequestButtons";
import { ReviewReceivedButton } from "@/components/admin/ReviewReceivedButton";
import { REVIEW_RECEIVED_EVENT } from "@/lib/review-received";
import { reviewLink } from "@/lib/review-link";
import { greetingLine, usesSie } from "@/lib/address";
import { formatCurrencyEUR, formatDateGerman, formatDateTimeGerman } from "@/lib/format";
import { bookingHasAudioGuestbook } from "@/lib/audio-guestbook";
import {
  SELECTION_SWITCH_FEE,
  type AudioGuestbookGreeting,
  type AudioGuestbookRecording,
  type Booking,
  type BookingStatus,
  type LayoutProof,
  type PersonalizedScreenProof,
  type PersonalizedScreenRequest,
} from "@/lib/types";

const AUDIO_GREETINGS_BUCKET = "audio-guestbook-greetings";
const AUDIO_RECORDINGS_BUCKET = "audio-guestbook-recordings";
const AUDIO_PLAY_URL_TTL_SECONDS = 3600;

export const dynamic = "force-dynamic";

const STATUS_LABELS: Record<BookingStatus, string> = {
  offen: "Offen",
  layout_ausgewaehlt: "Layout ausgewählt",
  personalisierung_komplett: "Komplett",
};

export default async function AdminBookingDetailPage(props: {
  params: Promise<{ id: string }>;
}) {
  const params = await props.params;
  const supabase = createAdminClient();

  const [
    { data: bookingData },
    { data: bookingExtrasData },
    { data: layoutProofsData },
    { data: requestData },
    { data: screenProofsData },
    { data: audioGreetingData },
    { data: audioRecordingsData },
  ] = await Promise.all([
    supabase
      .from("bookings")
      .select("*, layouts(name, preview_image_url, extra_price), home_screens(name, preview_image_url)")
      .eq("id", params.id)
      .maybeSingle(),
    supabase
      .from("booking_extras")
      .select("price, added_by_admin, extras(name, category), extra_variants(name)")
      .eq("booking_id", params.id),
    supabase
      .from("layout_proofs")
      .select("*")
      .eq("booking_id", params.id)
      .order("version", { ascending: false }),
    supabase
      .from("personalized_screen_requests")
      .select("*")
      .eq("booking_id", params.id)
      .maybeSingle(),
    supabase
      .from("personalized_screen_proofs")
      .select("*")
      .eq("booking_id", params.id)
      .order("version", { ascending: false }),
    supabase.from("audio_guestbook_greetings").select("*").eq("booking_id", params.id).maybeSingle(),
    supabase
      .from("audio_guestbook_recordings")
      .select("*")
      .eq("booking_id", params.id)
      .order("uploaded_at", { ascending: true }),
  ]);

  const booking = bookingData as (Booking & { layouts: any; home_screens: any }) | null;
  const contract = booking ? await getLatestContract(booking.id) : null;
  const [payment, invoices] = booking ? await Promise.all([getPaymentSummary(booking), listInvoices(booking.id)]) : [null, []];
  // Vorschlag Anzahlungsrechnung über Lexware – nur solange die Anzahlung offen ist und noch keine Rechnung existiert
  const depositInvoice =
    booking && payment && !invoices.some((i) => i.kind === "anzahlung" || i.kind === "gesamt") ? await depositInvoicePreview(booking, payment) : null;
  const info = booking ? (await loadBookingInfos([booking]))[0] : null;
  const videoGallery = booking ? await getGalleryForBooking(booking.id) : null;
  const videoGalleryItems = videoGallery && !videoGallery.deleted_at ? await galleryItems(videoGallery.id) : [];
  const proofsPending = booking ? await pendingProofs(booking.id) : null;
  const reviewReceivedAt: string | null = booking
    ? ((await supabase.from("activity_log").select("created_at").eq("booking_id", booking.id).eq("event_type", REVIEW_RECEIVED_EVENT).order("created_at", { ascending: false }).limit(1)).data?.[0]?.created_at ?? null)
    : null;
  const media = booking ? await mediaStatus(booking) : { photos: false, videos: false, audios: 0, galleryReady: false, photoBooked: false, videoBooked: false, audioBooked: false, informedAt: null };
  // 360°-Betreuung im Portal angefragt und noch nicht eingetragen
  const staffReq = (booking?.inquiry_items as { staffRequest?: StaffRequest | null } | null)?.staffRequest ?? null;
  const staffRequestOpen = booking && staffReq && !staffFor(booking.inquiry_items) ? staffReq : null;

  if (!booking) {
    return (
      <div className="min-h-screen bg-sand-50">
        <AdminHeader />
        <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
          <Link href="/admin/dashboard" className="text-sm text-anthracite-400 hover:text-anthracite-700">
            ← Zurück zur Übersicht
          </Link>
          <p className="mt-6 text-sm text-anthracite-400">Buchung nicht gefunden.</p>
        </main>
      </div>
    );
  }

  const extraItems = (bookingExtrasData ?? []).map((be: any) => ({
    label: be.extra_variants?.name ? `${be.extras?.name} – ${be.extra_variants.name}` : be.extras?.name ?? "Extra",
    // Hintergrund ohne Motiv: im Admin deutlich markieren
    isBackdrop: be.extras?.name === BACKDROP_EXTRA_NAME,
    motifMissing: be.extras?.name === BACKDROP_EXTRA_NAME && !be.extra_variants?.name,
    price: be.price,
    addedByAdmin: be.added_by_admin,
    isPersonalizedScreen: be.extras?.category === "Startbildschirm",
  }));
  const newExtrasTotal = extraItems
    .filter((e) => !e.addedByAdmin)
    .reduce((sum, e) => sum + e.price, 0);
  const vorabExtrasTotal = extraItems
    .filter((e) => e.addedByAdmin)
    .reduce((sum, e) => sum + e.price, 0);

  const proofs = (layoutProofsData ?? []) as LayoutProof[];
  const groupedByName = new Map<string, LayoutProof[]>();
  proofs.forEach((proof) => {
    const list = groupedByName.get(proof.layout_name) ?? [];
    list.push(proof);
    groupedByName.set(proof.layout_name, list);
  });
  const layoutNames = Array.from(groupedByName.keys());
  const latestLayoutProofs = layoutNames.map((name) => groupedByName.get(name)![0]);
  const layoutApprovalDone =
    latestLayoutProofs.length > 0 && latestLayoutProofs.every((p) => p.status === "freigegeben");
  const layoutApprovedCount = latestLayoutProofs.filter((p) => p.status === "freigegeben").length;

  const request = (requestData as PersonalizedScreenRequest | null) ?? null;
  // Wie im Kundenportal: Firmen mit "Corporate Branding" haben den Logo-Startbildschirm inklusive
  const isPersonalizedBooked =
    extraItems.some((e) => e.isPersonalizedScreen) ||
    (isBusiness(booking) && hasBrandingBooked(booking.inquiry_items)) ||
    Boolean(request);
  const screenProofs = (screenProofsData ?? []) as PersonalizedScreenProof[];
  const latestScreenProof = screenProofs[0] ?? null;
  const screenProofApproved = latestScreenProof?.status === "freigegeben";

  const homeScreenDone =
    Boolean(booking.selected_home_screen_id) || (isPersonalizedBooked && screenProofApproved);
  const layoutDone = Boolean(booking.selected_layout_id);
  const extrasDone = Boolean(booking.extras_confirmed_at);

  const backdropBooked = extraItems.some((e) => e.isBackdrop);
  const backdropMotifMissing = extraItems.some((e) => e.motifMissing);
  const steps = [
    { label: "Startbildschirm", done: homeScreenDone },
    { label: "Layout ausgewählt", done: layoutDone },
    { label: "Layout-Freigabe", done: layoutApprovalDone },
    ...(backdropBooked ? [{ label: "Hintergrund-Motiv", done: !backdropMotifMissing }] : []),
    { label: "Event Highlights", done: extrasDone },
  ];
  const doneCount = steps.filter((s) => s.done).length;

  const premiumFee =
    booking.is_premium_selected && !premiumLayoutIncluded(booking)
      ? booking.layouts?.extra_price ?? 0
      : 0;
  const layoutSwitchFee = booking.layout_switch_count * SELECTION_SWITCH_FEE;
  const homeScreenSwitchFee = booking.home_screen_switch_count * SELECTION_SWITCH_FEE;
  const totalToInvoice = premiumFee + layoutSwitchFee + homeScreenSwitchFee + newExtrasTotal;

  const hasAudioGuestbook = bookingHasAudioGuestbook(
    booking.product_type,
    extraItems.map((e) => e.label),
    booking.inquiry_items
  );

  const audioGreeting = audioGreetingData as AudioGuestbookGreeting | null;
  const guestbookGame = hasAudioGuestbook ? await getGame(booking.id) : null;
  const guestbookGameAccess = hasAudioGuestbook ? gameAccess(booking, await bookedExtraNamesFor(booking.id), guestbookGame) : null;
  const audioRecordings = (audioRecordingsData ?? []) as AudioGuestbookRecording[];
  // Foto-Spiel (Glücksrad) – nur bei Fotobox/Fotospiegel
  const photoDevices = bookingDevices(booking);
  const hasPhotoBooth = photoDevices.has("fotobox") || photoDevices.has("spiegel");
  const photoGame = hasPhotoBooth ? await getPhotoGame(booking.id).catch(() => null) : null;
  const photoGameAcc = hasPhotoBooth ? photoGameAccess(booking, await bookedExtraNamesFor(booking.id), photoGame) : null;

  let audioGreetingPlayUrl: string | null = null;
  const audioRecordingPlayUrlByPath = new Map<string, string>();

  if (hasAudioGuestbook) {
    if (audioGreeting) {
      const { data } = await supabase.storage
        .from(AUDIO_GREETINGS_BUCKET)
        .createSignedUrl(audioGreeting.storage_path, AUDIO_PLAY_URL_TTL_SECONDS);
      audioGreetingPlayUrl = data?.signedUrl ?? null;
    }
    if (audioRecordings.length > 0) {
      const { data } = await supabase.storage
        .from(AUDIO_RECORDINGS_BUCKET)
        .createSignedUrls(
          audioRecordings.map((r) => r.storage_path),
          AUDIO_PLAY_URL_TTL_SECONDS
        );
      (data ?? []).forEach((entry) => {
        if (entry.signedUrl && !entry.error) {
          audioRecordingPlayUrlByPath.set(entry.path ?? "", entry.signedUrl);
        }
      });
    }
  }

  return (
    <div className="min-h-screen bg-sand-50">
      <AdminHeader />

      <main className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
        <div className="flex items-center justify-between">
          <Link href="/admin/dashboard" className="text-sm text-anthracite-400 hover:text-anthracite-700">
            ← Zurück zur Übersicht
          </Link>
          <div className="flex items-center gap-3">
            <Link href={`/admin/bookings/${booking.id}/auftragsblatt`} className="rounded-full border border-anthracite-200 bg-white px-3 py-1.5 text-sm font-medium text-anthracite-700 hover:border-anthracite-400">
              📄 Auftragsblatt
            </Link>
            <BookingRowActions bookingId={booking.id} />
          </div>
        </div>

        <Card>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-anthracite-400">
                {booking.booking_code}
              </p>
              <h1 className="mt-1 font-serif text-2xl font-semibold text-anthracite-800">
                {booking.couple_names}
              </h1>
              <p className="mt-1 text-sm text-anthracite-500">
                {formatDateGerman(booking.event_date)} · {booking.product_type}
              </p>
            </div>
            <div className="flex flex-col items-end gap-2">
              <Badge tone={booking.status === "personalisierung_komplett" ? "success" : "neutral"}>
                {STATUS_LABELS[booking.status as BookingStatus]}
              </Badge>
              <Badge tone={doneCount === steps.length ? "success" : "neutral"}>
                {doneCount}/{steps.length} Schritte
              </Badge>
            </div>
          </div>

          <div className="mt-5 flex flex-col gap-1.5 border-t border-anthracite-100 pt-4 text-sm text-anthracite-600">
            {steps.map((step) => (
              <span key={step.label}>
                {step.done ? "✓" : "○"} {step.label}
              </span>
            ))}
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 border-t border-anthracite-100 pt-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-anthracite-400">
                E-Mail-Adresse des Kunden
              </p>
              <BookingEmailCell bookingId={booking.id} email={booking.email ?? null} />
            </div>
            <div>
              <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-anthracite-400">
                Login-Passwort
              </p>
              <CustomLoginCodeCell bookingId={booking.id} code={booking.custom_login_code} />
            </div>
            <div>
              <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-anthracite-400">
                Zugangscode (sicher)
              </p>
              <AccessCodeCell
                bookingId={booking.id}
                code={booking.access_code ?? null}
                customerName={booking.customer_name || booking.couple_names}
                phone={booking.phone ?? null}
              />
            </div>
            <div>
              <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-anthracite-400">
                Premium-Layout
              </p>
              <PremiumIncludedToggle
                bookingId={booking.id}
                included={booking.premium_layout_included}
              />
            </div>
            <div>
              <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-anthracite-400">
                Veranstaltung im System angelegt
              </p>
              <EventUploadedToggle bookingId={booking.id} uploaded={booking.event_uploaded} />
            </div>
            <div>
              <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-anthracite-400">
                Veranstaltung abgeschlossen
              </p>
              <EventCompletedToggle
                bookingId={booking.id}
                completed={booking.event_completed}
                label={booking.event_completed ? "Abgeschlossen" : "Noch offen"}
              />
            </div>
          </div>
        </Card>

        {info && (
          <Card>
            <h2 className="mb-4 font-serif text-lg font-semibold text-anthracite-800">Kunde &amp; Einsatz</h2>
            <BookingInfoPanel info={info} showTitle={false} />
            <div className="mt-4 border-t border-anthracite-100 pt-3 text-sm">
              <Link href={`/admin/lieferung?booking=${booking.id}`} className="font-medium text-gold-700 hover:text-gold-800">
                Liefer- &amp; Abholzeiten bearbeiten →
              </Link>
            </div>
            {booking.inquiry_items?.packages && (() => {
              const products = new Set(booking.inquiry_items.packages.map((p) => p.product));
              const included = includedExtraIds(booking.inquiry_items);
              const business = booking.customer_type === "business";
              const options = EXTRAS.filter(
                (e) => e.id !== "betreuung-stunde" && !included.has(e.id) && e.for.some((k) => products.has(k)) && (!e.businessOnly || business) && (!e.privateOnly || !business)
              ).map((e) => ({ id: e.id, name: e.name, price: e.price, from: Boolean(e.from) }));
              return options.length ? (
                <div className="mt-4 border-t border-anthracite-100 pt-3">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-anthracite-400">Extras ändern</p>
                  <ExtrasEditForm
                    bookingId={booking.id}
                    options={options}
                    selected={(booking.inquiry_items.extras ?? []).map((e) => e.id).filter((id) => options.some((o) => o.id === id))}
                    locked={Boolean(contract)}
                  />
                </div>
              ) : null;
            })()}
            {booking.inquiry_items?.packages && (
              <div className="mt-4 border-t border-anthracite-100 pt-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-anthracite-400">Anfahrt &amp; Abholung korrigieren</p>
                <LogisticsForm
                  bookingId={booking.id}
                  km={booking.inquiry_items?.travel?.km ?? null}
                  pickup={booking.inquiry_items?.pickup ?? null}
                  locked={Boolean(contract)}
                />
              </div>
            )}
            {booking.inquiry_items?.packages && (
              <div className="mt-4 border-t border-anthracite-100 pt-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-anthracite-400">Sonderpreis / Nachlass</p>
                <PriceAdjustForm
                  bookingId={booking.id}
                  net={taxMode(booking) === "zzgl"}
                  total={booking.total_price != null ? Number(booking.total_price) : null}
                  adjustment={booking.inquiry_items?.offer?.adjustment ?? null}
                  locked={Boolean(contract)}
                />
              </div>
            )}
            {staffFor(booking.inquiry_items) && (
              <div className="mt-4 border-t border-anthracite-100 pt-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-anthracite-400">Betreuung durch Personal</p>
                <StaffHoursForm bookingId={booking.id} staff={staffFor(booking.inquiry_items)!} locked={Boolean(contract)} />
              </div>
            )}
          </Card>
        )}

        {staffRequestOpen && (
          <Card className="border-gold-300 bg-gold-50">
            <p className="font-serif text-lg font-semibold text-anthracite-800">🎥 Betreuung angefragt</p>
            <p className="mt-1 text-sm text-anthracite-600">
              Der Kunde wünscht Betreuung für die 360° Video Booth: {staffRequestOpen.hours} Std.
              {staffRequestOpen.start ? ` ab ${staffRequestOpen.start} Uhr` : ", Uhrzeit noch offen"} (angefragt am {formatDateTimeGerman(staffRequestOpen.at)}).
            </p>
            <p className="mt-2 text-xs text-anthracite-500">
              Wenn Personal frei ist: kurz zusagen und unter „Extras ändern“ die Betreuung hinzufügen{staffRequestOpen.hours > 5 ? " und die Stunden bestätigen" : ""}. Danach verschwindet dieser Hinweis.
            </p>
          </Card>
        )}

        {booking.lifecycle === "bestaetigt" && (
          <CustomerReachCard bookingId={booking.id} confirmedAt={booking.confirmed_at} invitePending={Boolean(booking.portal_invite_pending)} email={booking.email} />
        )}

        {(booking.lifecycle === "bestaetigt" || booking.lifecycle === "reserviert") && (
          <PersonalMailCard
            bookingId={booking.id}
            email={booking.email}
            facts={await personalMailFacts(booking)}
            history={await personalMailHistory(booking.id)}
          />
        )}

        <AddressingCard
          bookingId={booking.id}
          customerType={booking.customer_type ?? null}
          name={booking.customer_name || booking.couple_names || ""}
          addressForm={booking.address_form ?? null}
          salutation={booking.salutation ?? null}
          occasion={booking.occasion ?? null}
        />

        <MailPlanCard booking={booking} />
        {booking.email && <MailHistoryCard bookingId={booking.id} email={booking.email} />}

        {booking.lifecycle === "bestaetigt" && !contract && !booking.contract_on_file && !booking.deposit_paid_at && !booking.rest_paid_at && (
          <ReleaseBookingCard
            bookingId={booking.id}
            email={booking.email}
            eventDateLabel={formatDateGerman(booking.event_date)}
            template={buildPersonalMail("freigeben", await personalMailFacts(booking))}
          />
        )}

        <ContractAdminCard bookingId={booking.id} contract={contract} required={contractRequired(booking)} onFile={Boolean(booking.contract_on_file)} digital={booking.source === "website"} devices={Array.from(bookingDevices(booking))} />

        {payment && (
          <PaymentTermsCard
            bookingId={booking.id}
            current={agreedDeposit(booking) != null ? "deposit" : booking.inquiry_items?.payment?.cash ? "cash" : booking.inquiry_items?.payment?.full ? `${fullPaymentTerms(booking)!.after ? "after" : "full"}${fullPaymentTerms(booking)!.dueDays}` : "standard"}
            cashPossible={booking.customer_type !== "business" && !payment.shippingOnly}
            pickupOnly={payment.pickupOnly}
            locked={contract ? "Der Mietvertrag ist schon unterschrieben – die Zahlungsbedingungen stehen darin fest." : booking.rest_paid_at ? "Der Restbetrag ist schon abgehakt." : null}
            depositAmount={agreedDeposit(booking)}
            depositPaid={Boolean(booking.deposit_paid_at)}
            shortNotice={payment.shortNotice}
          />
        )}

        {payment && <PaymentAdminCard bookingId={booking.id} p={payment} invoices={invoices} hasEmail={Boolean(booking.email)} email={booking.email ?? null} depositInvoice={depositInvoice} lexwareKeySet={lexwareKeySet()} />}

        <VbBookingCard booking={booking} />

        {(booking as any).layout_draft && (
          <Card>
            <h2 className="mb-3 font-serif text-lg font-semibold text-anthracite-800">Layout-Wunsch von der Website</h2>
            <LayoutDraftCard draft={(booking as any).layout_draft} />
          </Card>
        )}

        <Card>
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="font-serif text-lg font-semibold text-anthracite-800">Abrechnung</h2>
            <span className="flex-none font-serif text-xl font-semibold text-gold-700">
              {formatCurrencyEUR(totalToInvoice)}
              {taxMode(booking) === "zzgl" && totalToInvoice > 0 && <span className="ml-1 text-xs font-normal text-anthracite-500">netto</span>}
            </span>
          </div>
          {totalToInvoice === 0 && vorabExtrasTotal === 0 ? (
            <p className="text-sm text-anthracite-400">Aktuell nichts zusätzlich zu berechnen.</p>
          ) : (
            <div className="space-y-1.5 text-sm text-anthracite-600">
              {premiumFee > 0 && (
                <div className="flex items-center justify-between">
                  <span>Premium-Layout Aufpreis</span>
                  <span className="font-medium text-anthracite-800">
                    {formatCurrencyEUR(premiumFee)}
                  </span>
                </div>
              )}
              {layoutSwitchFee > 0 && (
                <div className="flex items-center justify-between">
                  <span>Layout-Wechsel ({booking.layout_switch_count}×)</span>
                  <span className="font-medium text-anthracite-800">
                    {formatCurrencyEUR(layoutSwitchFee)}
                  </span>
                </div>
              )}
              {homeScreenSwitchFee > 0 && (
                <div className="flex items-center justify-between">
                  <span>Startbildschirm-Wechsel ({booking.home_screen_switch_count}×)</span>
                  <span className="font-medium text-anthracite-800">
                    {formatCurrencyEUR(homeScreenSwitchFee)}
                  </span>
                </div>
              )}
              {newExtrasTotal > 0 && (
                <div className="flex items-center justify-between">
                  <span>Exclusive Extras</span>
                  <span className="font-medium text-anthracite-800">
                    {formatCurrencyEUR(newExtrasTotal)}
                  </span>
                </div>
              )}
            </div>
          )}
          {vorabExtrasTotal > 0 && (
            <p className="mt-3 border-t border-anthracite-100 pt-3 text-xs text-anthracite-400">
              Bereits abgerechnet (vorab, nicht in der Summe enthalten):{" "}
              {formatCurrencyEUR(vorabExtrasTotal)}
            </p>
          )}
        </Card>

        <section>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h2 className="font-serif text-lg font-semibold text-anthracite-800">Layout</h2>
            {booking.layout_switch_count > 0 && (
              <Badge tone="gold">
                {booking.layout_switch_count}× gewechselt ·{" "}
                {formatCurrencyEUR(booking.layout_switch_count * SELECTION_SWITCH_FEE)} Aufpreis
              </Badge>
            )}
          </div>
          <div className="space-y-4">
            <SelectedLayoutSummary
              layout={booking.layouts}
              isPremiumSelected={booking.is_premium_selected}
              premiumIncluded={premiumLayoutIncluded(booking)}
              personalizationName={booking.personalization_name}
              personalizationDate={booking.personalization_date}
              extraWishes={booking.extra_wishes}
            />
            {layoutNames.length > 0 && (
              <div className="rounded-2xl border border-anthracite-100 bg-white p-4 shadow-soft">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="font-medium text-anthracite-800">Layout-Freigabe</h3>
                  <Badge tone={layoutApprovalDone ? "success" : "neutral"}>
                    {layoutApprovedCount}/{latestLayoutProofs.length} freigegeben
                  </Badge>
                </div>
                <div className="space-y-4">
                  {layoutNames.map((name) => (
                    <LayoutProofGroup key={name} layoutName={name} versions={groupedByName.get(name)!} />
                  ))}
                </div>
              </div>
            )}
            <Card>
              <h3 className="mb-3 font-medium text-anthracite-800">Neuen Layout-Entwurf hochladen</h3>
              <NewLayoutProofForm bookingId={booking.id} existingLayoutNames={layoutNames} />
            </Card>
            {proofsPending && (layoutNames.length > 0 || screenProofs.length > 0) && (
              <LayoutProofsNotifyCard
                bookingId={booking.id}
                email={booking.email}
                layouts={proofsPending.layouts}
                screen={proofsPending.screen}
                revised={proofsPending.revised}
                informedAt={proofsPending.informedAt}
              />
            )}
          </div>
        </section>

        <section>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h2 className="font-serif text-lg font-semibold text-anthracite-800">Startbildschirm</h2>
            {booking.home_screen_switch_count > 0 && (
              <Badge tone="gold">
                {booking.home_screen_switch_count}× gewechselt ·{" "}
                {formatCurrencyEUR(booking.home_screen_switch_count * SELECTION_SWITCH_FEE)} Aufpreis
              </Badge>
            )}
          </div>
          <div className="space-y-4">
            <SelectedHomeScreenSummary
              homeScreen={booking.home_screens}
              productType={booking.product_type}
              isPersonalizedBooked={isPersonalizedBooked}
            />
            {isPersonalizedBooked && (
              <>
                <PersonalizationDetailsCard request={request} />
                <PersonalizedScreenProofPanel versions={screenProofs} />
                <Card>
                  <h3 className="mb-3 font-medium text-anthracite-800">
                    Neuen Startbildschirm-Entwurf hochladen
                  </h3>
                  <NewPersonalizedScreenProofForm bookingId={booking.id} />
                </Card>
              </>
            )}
            {hasPhotoBooth && (
              <PhotoGameAdminCard
                bookingId={booking.id}
                source={photoGameAcc?.extraBooked ? "extra" : photoGameAcc?.adminEnabled ? "admin" : null}
                adminEnabled={Boolean(photoGame?.admin_enabled)}
                title={photoGame ? photoGameTitle(photoGameConfig(photoGame)) : null}
                gameHref={photoGame ? `/f/${photoGame.token}` : null}
                spins={photoGame?.spins ?? 0}
                customTasks={photoGame ? photoGameConfig(photoGame).customTasks.length : 0}
              />
            )}
          </div>
        </section>

        <section>
          <h2 className="mb-3 font-serif text-lg font-semibold text-anthracite-800">
            Zusatzbuchungen
          </h2>
          <Card>
            {extraItems.length === 0 ? (
              <p className="text-sm text-anthracite-400">Keine Zusatzbuchungen.</p>
            ) : (
              <div className="space-y-2 text-sm">
                {extraItems.map((item, i) => (
                  <div key={i} className="flex items-center justify-between border-b border-anthracite-50 pb-2 last:border-0 last:pb-0">
                    <span className="text-anthracite-700">
                      {item.label}
                      {item.motifMissing && (
                        <span className="ml-1.5 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">Motiv noch offen</span>
                      )}
                      {item.addedByAdmin && (
                        <span className="ml-1.5 text-xs text-anthracite-400">(vorab)</span>
                      )}
                    </span>
                    <span className="font-medium text-anthracite-800">
                      {formatCurrencyEUR(item.price)}
                    </span>
                  </div>
                ))}
                <div className="flex items-center justify-between border-t border-anthracite-100 pt-2 font-medium text-anthracite-800">
                  <span>Neu zu berechnen</span>
                  <span>{formatCurrencyEUR(newExtrasTotal)}</span>
                </div>
                {vorabExtrasTotal > 0 && (
                  <div className="flex items-center justify-between text-anthracite-400">
                    <span>Bereits abgerechnet</span>
                    <span>{formatCurrencyEUR(vorabExtrasTotal)}</span>
                  </div>
                )}
                <div className="pt-1">
                  {booking.extras_confirmed_at ? (
                    <Badge tone="success">
                      Gebucht am {formatDateTimeGerman(booking.extras_confirmed_at)} Uhr
                    </Badge>
                  ) : (
                    <Badge tone="neutral">Noch nicht gebucht</Badge>
                  )}
                </div>
              </div>
            )}
          </Card>
        </section>

        {hasAudioGuestbook && (
          <section>
            <h2 className="mb-3 font-serif text-lg font-semibold text-anthracite-800">
              Audiogästebuch
            </h2>
            <AudioGuestbookAdminSection
              bookingId={booking.id}
              eventDate={booking.event_date}
              bookedAt={booking.confirmed_at ?? booking.created_at}
              greeting={
                audioGreeting
                  ? {
                      fileName: audioGreeting.file_name,
                      fileSize: audioGreeting.file_size,
                      uploadedAt: audioGreeting.uploaded_at,
                      playUrl: audioGreetingPlayUrl,
                    }
                  : null
              }
              recordings={audioRecordings.map((r) => ({
                id: r.id,
                fileName: r.file_name,
                fileSize: r.file_size,
                uploadedAt: r.uploaded_at,
                playUrl: audioRecordingPlayUrlByPath.get(r.storage_path) ?? null,
              }))}
            />
            <GuestbookGameAdminCard
              bookingId={booking.id}
              source={guestbookGameAccess?.included ? "paket" : guestbookGameAccess?.extraBooked ? "extra" : guestbookGameAccess?.adminEnabled ? "admin" : null}
              adminEnabled={Boolean(guestbookGame?.admin_enabled)}
              title={guestbookGame ? gameTitle(gameConfig(guestbookGame)) : null}
              gameHref={guestbookGame ? `/gb/${guestbookGame.token}` : null}
              spins={guestbookGame?.spins ?? 0}
              customTasks={guestbookGame ? gameConfig(guestbookGame).customTasks.length : 0}
            />
          </section>
        )}

        <section>
          <h2 className="mb-3 font-serif text-lg font-semibold text-anthracite-800">
            {HANDOVER_LABELS[bookingHandover(booking.inquiry_items)].title}
          </h2>
          <Card>
            <DeliveryPickupForm booking={booking} />
          </Card>
          {hasShipping(booking.inquiry_items) && (
            <div className="mt-4">
              <ShippingCard
                bookingId={booking.id}
                email={booking.email ?? null}
                carrier={booking.shipping_carrier ?? null}
                tracking={booking.shipping_tracking ?? null}
                shippedAt={booking.shipped_at ?? null}
                returnedAt={booking.returned_at ?? null}
                returnBy={returnDue(booking)}
                informedAt={(await createAdminClient().from("activity_log").select("created_at").eq("booking_id", booking.id).eq("event_type", "versand_info").order("created_at", { ascending: false }).limit(1)).data?.[0]?.created_at ?? null}
              />
            </div>
          )}
        </section>

        {(media.photoBooked || media.videoBooked || media.audioBooked) && booking.lifecycle === "bestaetigt" && (
          <MediaReadyCard
            bookingId={booking.id}
            email={booking.email ?? null}
            photoBooked={media.photoBooked}
            videoBooked={media.videoBooked}
            audioBooked={media.audioBooked}
            galleryReady={media.galleryReady}
            audios={media.audios}
            informedAt={media.informedAt}
          />
        )}

        {(media.videoBooked || videoGallery) && (
          <section id="video-galerie" className="scroll-mt-6">
            <h2 className="mb-3 font-serif text-lg font-semibold text-anthracite-800">🎬 360°-Video-Galerie</h2>
            <Card>
              <VideoGalleryAdmin
                bookingId={booking.id}
                state={videoGallery ? galleryState(videoGallery) : "keine"}
                title={videoGallery?.title ?? null}
                publicUrl={videoGallery ? galleryPublicUrl(videoGallery.token) : null}
                expiresAt={videoGallery?.expires_at ?? null}
                views={videoGallery?.views ?? 0}
                items={videoGalleryItems}
                linkIsBookingGallery={Boolean(videoGallery && booking.online_gallery_url === galleryPublicUrl(videoGallery.token))}
              />
            </Card>
          </section>
        )}

        <section id="online-galerie" className="scroll-mt-6">
          <h2 className="mb-3 font-serif text-lg font-semibold text-anthracite-800">
            Online-Galerie &amp; Bewertung
          </h2>
          <Card className="space-y-4">
            <div>
              <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-anthracite-400">
                Online-Galerie
              </p>
              <OnlineGalleryCell
                bookingId={booking.id}
                url={booking.online_gallery_url}
                clickedAt={booking.online_gallery_clicked_at}
              />
            </div>
            <div className="border-t border-anthracite-100 pt-4">
              <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-anthracite-400">
                Google-Bewertung
              </p>
              {reviewReceivedAt ? (
                <div className="space-y-0.5 text-xs">
                  <Badge tone="success">Bewertung erhalten ✓</Badge>
                  <p className="text-anthracite-400">markiert am {formatDateTimeGerman(reviewReceivedAt)} Uhr – keine weitere Bewertungsbitte</p>
                </div>
              ) : booking.google_review_clicked_at ? (
                <div className="space-y-0.5 text-xs">
                  <Badge tone="success">Geklickt</Badge>
                  <p className="text-anthracite-400">
                    am {formatDateTimeGerman(booking.google_review_clicked_at)} Uhr
                  </p>
                </div>
              ) : (
                <Badge tone="neutral">Noch nicht geklickt</Badge>
              )}
              {!booking.google_review_clicked_at && !reviewReceivedAt && reviewLink(booking.id) && (
                <>
                  <p className="mt-2 text-xs text-anthracite-500">
                    {booking.email
                      ? "Per Mail: Danke-Mail 7 Tage nach dem Event, einmalige Erinnerung 7 Tage später (nur ohne Klick)."
                      : "Keine E-Mail hinterlegt – hier per WhatsApp um eine Bewertung bitten:"}
                  </p>
                  <ReviewRequestButtons phone={booking.phone} greeting={greetingLine(booking)} sie={usesSie(booking)} link={reviewLink(booking.id)!} />
                </>
              )}
              {(!booking.google_review_clicked_at || reviewReceivedAt) && <ReviewReceivedButton bookingId={booking.id} received={Boolean(reviewReceivedAt)} />}
            </div>
          </Card>
        </section>

        <section>
          <h2 className="mb-3 font-serif text-lg font-semibold text-anthracite-800">
            Interne Notizen
          </h2>
          <Card>
            <AdminNotesEditor bookingId={booking.id} notes={booking.addon_notes} />
          </Card>
        </section>
      </main>
    </div>
  );
}
