import { taxMode } from "@/lib/tax";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireBooking } from "@/lib/booking-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { GuestHeader } from "@/components/GuestHeader";
import { Footer } from "@/components/Footer";
import { PhotoGameSettings } from "@/components/PhotoGameSettings";
import { usesSie } from "@/lib/address";
import { PHOTO_EXTRA_NAME } from "@/lib/photo-game";
import { bookedExtraNamesFor } from "@/lib/guestbook-game-server";
import { ensurePhotoGame, getPhotoGame, photoGameAccess, photoGameConfig } from "@/lib/photo-game-server";

export const dynamic = "force-dynamic";

export default async function PhotoGamePortalPage() {
  const booking = await requireBooking();
  const sie = usesSie(booking);
  const t = (du: string, s: string) => (sie ? s : du);
  const access = photoGameAccess(booking, await bookedExtraNamesFor(booking.id), await getPhotoGame(booking.id));
  if (!access.photo) redirect("/dashboard");
  const game = access.active ? await ensurePhotoGame(booking) : null;
  const { data: extra } = access.active
    ? { data: null }
    : await createAdminClient().from("extras").select("id, price").eq("name", PHOTO_EXTRA_NAME).eq("is_active", true).maybeSingle();

  return (
    <div className="min-h-screen">
      <GuestHeader bookingCode={booking.booking_code} net={taxMode(booking) === "zzgl"} />
      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <Link href="/dashboard" className="inline-flex items-center gap-1 text-sm font-medium text-anthracite-400 transition hover:text-anthracite-700">
          ← Zurück zum Dashboard
        </Link>
        <div className="mt-3 animate-fade-in-up">
          <h1 className="font-serif text-2xl font-semibold tracking-tight text-anthracite-800 sm:text-3xl">{t("Euer Foto-Spiel", "Ihr Foto-Spiel")}</h1>
          <p className="mt-1 mb-6 text-anthracite-500">
            {t(
              "Eure Gäste scannen neben der Fotobox einen QR-Code, drehen am Glücksrad und bekommen eine witzige Foto-Aufgabe – passend zu eurem Anlass. So entstehen die lustigsten Bilder des Abends.",
              "Ihre Gäste scannen neben der Fotobox einen QR-Code, drehen am Glücksrad und bekommen eine witzige Foto-Aufgabe – passend zu Ihrem Anlass. So entstehen die lustigsten Bilder des Abends."
            )}
          </p>
        </div>

        {game ? (
          <PhotoGameSettings
            sie={sie}
            occasion={game.occasion}
            names={game.names ?? ""}
            age={game.age ?? null}
            customTasks={photoGameConfig(game).customTasks}
            gameHref={`/f/${game.token}`}
            printHref="/dashboard/foto-spiel/aufsteller"
          />
        ) : extra ? (
          <div className="rounded-2xl border border-gold-200 bg-gold-50/60 p-4 sm:p-5">
            <p className="font-medium text-anthracite-800">{t("Noch nicht gebucht – jetzt dazubuchen:", "Noch nicht gebucht – jetzt dazubuchen:")}</p>
            <ul className="mt-2 space-y-1 text-sm text-anthracite-600">
              <li>✓ Glücksrad mit 30 Foto-Aufgaben je Anlass</li>
              <li>✓ {t("Mit euren Namen und auf Wunsch eigenen Aufgaben", "Mit Ihren Namen und auf Wunsch eigenen Aufgaben")}</li>
              <li>✓ Aufsteller mit QR-Code zum Ausdrucken – ohne App für die Gäste</li>
            </ul>
            <Link href={`/dashboard/event-highlights?extra=${extra.id}`} className="mt-4 inline-flex items-center justify-center rounded-xl bg-anthracite-800 px-5 py-3 text-sm font-medium text-white transition hover:bg-anthracite-700">
              Foto-Spiel dazubuchen · {Number(extra.price).toLocaleString("de-DE")} €
            </Link>
          </div>
        ) : (
          <p className="rounded-2xl border border-anthracite-100 bg-anthracite-50 px-4 py-4 text-sm text-anthracite-600">
            {t("Das Foto-Spiel ist für eure Buchung nicht gebucht. Sprecht uns gern an, wenn ihr es dazunehmen möchtet.", "Das Foto-Spiel ist für Ihre Buchung nicht gebucht. Sprechen Sie uns gern an, wenn Sie es dazunehmen möchten.")}
          </p>
        )}
      </main>
      <Footer />
    </div>
  );
}
