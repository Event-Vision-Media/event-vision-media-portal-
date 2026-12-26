import { taxMode } from "@/lib/tax";
import Link from "next/link";
import { bookingDevices, extraFitsBooking, sortExtrasForAudience } from "@/lib/audience";
import { requireBooking } from "@/lib/booking-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { GuestHeader } from "@/components/GuestHeader";
import { Footer } from "@/components/Footer";
import { ExtrasSection } from "@/components/ExtrasSection";
import { getAvailabilityBoard } from "@/lib/availability-server";
import type { BookingExtra, Extra, ExtraVariant } from "@/lib/types";
import { bundledExtraNames, extraNamesCoveredByPackages } from "@/lib/catalog";
import { GAME_EXTRA_NAME } from "@/lib/guestbook-game";
import { getGame } from "@/lib/guestbook-game-server";
import { getPhotoGame } from "@/lib/photo-game-server";
import { PHOTO_EXTRA_NAME } from "@/lib/photo-game";
import { usesSie } from "@/lib/address";

export const dynamic = "force-dynamic";

export default async function EventHighlightsPage(props: { searchParams: Promise<{ extra?: string }> }) {
  const searchParams = await props.searchParams;
  const booking = await requireBooking();

  const supabase = createAdminClient();
  const [{ data: extras }, { data: variants }, { data: selections }, availabilityBoard] = await Promise.all([
    supabase
      .from("extras")
      .select("*")
      .eq("is_active", true)
      .neq("category", "Startbildschirm")
      .order("sort_order", { ascending: true }),
    supabase.from("extra_variants").select("*").order("sort_order", { ascending: true }),
    supabase.from("booking_extras").select("*").eq("booking_id", booking.id),
    getAvailabilityBoard(booking.event_date, booking.id),
  ]);

  const coveredByPackages = new Set(extraNamesCoveredByPackages(booking.inquiry_items));
  // Gästebuch-Spiel nur anbieten, wenn es nicht schon im Paket steckt (Komfort/Premium) oder freigeschaltet ist.
  // Andere Bundle-Extras bleiben sichtbar – z. B. der Hintergrund, dessen Motiv hier gewählt wird.
  if (bundledExtraNames(booking.inquiry_items).includes(GAME_EXTRA_NAME) || (await getGame(booking.id))?.admin_enabled) coveredByPackages.add(GAME_EXTRA_NAME);
  if ((await getPhotoGame(booking.id).catch(() => null))?.admin_enabled) coveredByPackages.add(PHOTO_EXTRA_NAME);
  const sie = usesSie(booking);
  // Reihenfolge je Kundentyp; nur Extras, die zum gebuchten Gerät passen
  const devices = bookingDevices(booking);
  // Bereits gebuchte Extras immer zeigen (z. B. Hintergrund, dessen Motiv noch gewählt werden muss)
  const bookedIds = new Set(((selections ?? []) as BookingExtra[]).map((s) => s.extra_id));
  const allExtras = sortExtrasForAudience(
    ((extras ?? []) as Extra[]).filter((e) => !coveredByPackages.has(e.name) && (bookedIds.has(e.id) || extraFitsBooking(e, devices))),
    sie
  );
  const allVariants = (variants ?? []) as ExtraVariant[];
  const variantsByExtra: Record<string, ExtraVariant[]> = {};
  allVariants.forEach((variant) => {
    (variantsByExtra[variant.extra_id] ??= []).push(variant);
  });

  return (
    <div className="min-h-screen">
      <GuestHeader bookingCode={booking.booking_code} net={taxMode(booking) === "zzgl"} />

      <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1 text-sm font-medium text-anthracite-400 transition hover:text-anthracite-700"
        >
          ← Zurück zum Dashboard
        </Link>

        <div className="mt-3 mb-6 animate-fade-in-up">
          <h1 className="font-serif text-2xl font-semibold tracking-tight text-anthracite-800 sm:text-3xl">
            Event Highlights
          </h1>
          <p className="mt-1 text-anthracite-500">
            {sie
              ? "Ergänzen Sie Ihre Veranstaltung um Extras, die für mehr Aufmerksamkeit, Interaktion und einen reibungslosen Ablauf sorgen."
              : "Macht euer Event noch persönlicher: Wählt besondere Extras, die für unvergessliche Erinnerungen und das gewisse Etwas sorgen."}
          </p>
        </div>

        <ExtrasSection
          extras={allExtras}
          variantsByExtra={variantsByExtra}
          initialSelections={(selections ?? []) as BookingExtra[]}
          initialConfirmedAt={booking.extras_confirmed_at}
          availabilityByExtraId={availabilityBoard.byExtraId}
          availabilityByVariantId={availabilityBoard.byVariantId}
          autoOpenExtraId={searchParams.extra}
          sie={sie}
        />
      </main>

      <Footer />
    </div>
  );
}
