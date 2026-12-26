import { taxMode } from "@/lib/tax";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireBooking } from "@/lib/booking-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { bookingHasAudioGuestbook } from "@/lib/audio-guestbook";
import { GuestHeader } from "@/components/GuestHeader";
import { Footer } from "@/components/Footer";
import { AudioGreetingUploader } from "@/components/AudioGreetingUploader";
import { AudioRecordingsList } from "@/components/AudioRecordingsList";
import { GALLERY_UNLOCK_DAYS, type AudioGuestbookGreeting, type AudioGuestbookRecording } from "@/lib/types";
import { usesSie } from "@/lib/address";
import { GuestbookGameSettings } from "@/components/GuestbookGameSettings";
import { GAME_EXTRA_NAME } from "@/lib/guestbook-game";
import { ensureGame, gameAccess, gameConfig, getGame } from "@/lib/guestbook-game-server";

export const dynamic = "force-dynamic";

const GREETINGS_BUCKET = "audio-guestbook-greetings";
const RECORDINGS_BUCKET = "audio-guestbook-recordings";
const PLAY_URL_TTL_SECONDS = 3600;

function formatDateLocal(date: Date) {
  return date.toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric" });
}

export default async function AudioGuestbookPage() {
  const booking = await requireBooking();
  const sie = usesSie(booking);
  const supabase = createAdminClient();

  const { data: bookedExtras } = await supabase
    .from("booking_extras")
    .select("extras(name)")
    .eq("booking_id", booking.id);
  const bookedExtraNames = (bookedExtras ?? []).map((be: any) => be.extras?.name).filter(Boolean);

  if (!bookingHasAudioGuestbook(booking.product_type, bookedExtraNames, booking.inquiry_items)) {
    redirect("/dashboard");
  }

  const [{ data: greetingData }, { data: recordingsData }] = await Promise.all([
    supabase
      .from("audio_guestbook_greetings")
      .select("*")
      .eq("booking_id", booking.id)
      .maybeSingle(),
    supabase
      .from("audio_guestbook_recordings")
      .select("*")
      .eq("booking_id", booking.id)
      .order("uploaded_at", { ascending: true }),
  ]);

  const greeting = greetingData as AudioGuestbookGreeting | null;

  // Gästebuch-Spiel: inklusive (Komfort/Premium), als Extra gebucht oder vom Admin freigeschaltet – sonst Hinweis zum Dazubuchen
  const gameAcc = gameAccess(booking, bookedExtraNames, await getGame(booking.id));
  const game = gameAcc.active ? await ensureGame(booking) : null;
  const { data: gameExtra } = gameAcc.active
    ? { data: null }
    : await supabase.from("extras").select("id, price").eq("name", GAME_EXTRA_NAME).eq("is_active", true).maybeSingle();
  const recordings = (recordingsData ?? []) as AudioGuestbookRecording[];

  let greetingPlayUrl: string | null = null;
  if (greeting) {
    const { data } = await supabase.storage
      .from(GREETINGS_BUCKET)
      .createSignedUrl(greeting.storage_path, PLAY_URL_TTL_SECONDS);
    greetingPlayUrl = data?.signedUrl ?? null;
  }

  const playUrlByPath = new Map<string, string>();
  if (recordings.length > 0) {
    const { data } = await supabase.storage
      .from(RECORDINGS_BUCKET)
      .createSignedUrls(
        recordings.map((r) => r.storage_path),
        PLAY_URL_TTL_SECONDS
      );
    (data ?? []).forEach((entry) => {
      if (entry.signedUrl && !entry.error) {
        playUrlByPath.set(entry.path ?? "", entry.signedUrl);
      }
    });
  }

  const recordingsUnlockDate = new Date(booking.event_date + "T00:00:00");
  recordingsUnlockDate.setDate(recordingsUnlockDate.getDate() + GALLERY_UNLOCK_DAYS);
  const recordingsUnlockReached = new Date() >= recordingsUnlockDate;

  return (
    <div className="min-h-screen">
      <GuestHeader bookingCode={booking.booking_code} net={taxMode(booking) === "zzgl"} />

      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1 text-sm font-medium text-anthracite-400 transition hover:text-anthracite-700"
        >
          ← Zurück zum Dashboard
        </Link>

        <div className="mt-3 animate-fade-in-up">
          <h1 className="font-serif text-2xl font-semibold tracking-tight text-anthracite-800 sm:text-3xl">
            {sie ? "Ihr Audiogästebuch" : "Euer Audiogästebuch"}
          </h1>
          <p className="mt-1 mb-6 text-anthracite-500">
            {sie
              ? "Laden Sie hier Ihre persönliche Begrüßungsnachricht hoch. Diese Nachricht hören Ihre Gäste, bevor sie ihre eigene Nachricht aufnehmen."
              : "Ladet hier eure persönliche Begrüßungsnachricht hoch. Diese Nachricht hören eure Gäste, bevor sie ihre eigene Nachricht aufnehmen."}
          </p>
        </div>

        <section className="mb-10 space-y-4 animate-fade-in-up">
          <h2 className="font-serif text-lg font-semibold text-anthracite-800">
            Deine Begrüßungsnachricht
          </h2>
          <AudioGreetingUploader
            eventDate={booking.event_date}
            bookedAt={booking.confirmed_at ?? booking.created_at}
            sie={sie}
            existingGreeting={
              greeting
                ? {
                    fileName: greeting.file_name,
                    fileSize: greeting.file_size,
                    uploadedAt: greeting.uploaded_at,
                  }
                : null
            }
            playUrl={greetingPlayUrl}
            downloadHref={`/api/audio-guestbook/file?kind=greeting&bookingId=${booking.id}`}
          />
        </section>

        {(game || gameExtra) && (
          <section className="mb-10 space-y-4 animate-fade-in-up">
            <div>
              <h2 className="font-serif text-lg font-semibold text-anthracite-800">
                {sie ? "Ihr Gästebuch-Spiel" : "Euer Gästebuch-Spiel"}
              </h2>
              <p className="mt-1 text-sm text-anthracite-500">
                {sie
                  ? "Ihre Gäste scannen am Telefon einen QR-Code, drehen an einer Wählscheibe und bekommen eine witzige Aufgabe, was sie aufs Band sprechen können – passend zu Ihrem Anlass."
                  : "Eure Gäste scannen am Telefon einen QR-Code, drehen an einer Wählscheibe und bekommen eine witzige Aufgabe, was sie aufs Band sprechen können – passend zu eurem Anlass."}
              </p>
            </div>
            {game ? (
              <GuestbookGameSettings
                sie={sie}
                occasion={game.occasion}
                names={game.names ?? ""}
                customTasks={gameConfig(game).customTasks}
                gameHref={`/gb/${game.token}`}
                printHref="/dashboard/audiogaestebuch/spielkarte"
              />
            ) : (
              <div className="rounded-2xl border border-gold-200 bg-gold-50/60 p-4 sm:p-5">
                <p className="font-medium text-anthracite-800">
                  {sie ? "Für Ihr Paket noch nicht enthalten – jetzt dazubuchen:" : "In eurem Paket noch nicht enthalten – jetzt dazubuchen:"}
                </p>
                <ul className="mt-2 space-y-1 text-sm text-anthracite-600">
                  <li>✓ Wählscheibe mit 30 Aufgaben je Anlass</li>
                  <li>✓ {sie ? "Mit Ihren Namen und auf Wunsch eigenen Aufgaben" : "Mit euren Namen und auf Wunsch eigenen Aufgaben"}</li>
                  <li>✓ Aufsteller mit QR-Code zum Ausdrucken – ohne App für die Gäste</li>
                </ul>
                <Link
                  href={`/dashboard/event-highlights?extra=${gameExtra!.id}`}
                  className="mt-4 inline-flex items-center justify-center rounded-xl bg-anthracite-800 px-5 py-3 text-sm font-medium text-white transition hover:bg-anthracite-700"
                >
                  Gästebuch-Spiel dazubuchen · {Number(gameExtra!.price).toLocaleString("de-DE")} €
                </Link>
              </div>
            )}
          </section>
        )}

        <section className="space-y-4 animate-fade-in-up">
          <div>
            <h2 className="font-serif text-lg font-semibold text-anthracite-800">
              {sie ? "Ihre Nachrichten" : "Eure Nachrichten"}
            </h2>
            <p className="mt-1 text-sm text-anthracite-500">
              {sie
                ? "Hier können Sie die persönlichen Nachrichten Ihrer Gäste anhören und herunterladen."
                : "Hier könnt ihr die persönlichen Nachrichten eurer Gäste anhören und herunterladen."}
            </p>
          </div>

          {recordings.length > 0 ? (
            <AudioRecordingsList
              bookingId={booking.id}
              sie={sie}
              recordings={recordings.map((r) => ({
                id: r.id,
                fileName: r.file_name,
                fileSize: r.file_size,
                playUrl: playUrlByPath.get(r.storage_path) ?? null,
              }))}
            />
          ) : (
            <div className="rounded-2xl border border-anthracite-100 bg-anthracite-50 px-4 py-4 text-sm text-anthracite-600">
              {recordingsUnlockReached ? (
                <p>
                  {sie ? "Ihre" : "Eure"} Aufnahmen werden gerade vorbereitet und sind in Kürze hier verfügbar. Wir
                  melden uns, sobald es so weit ist.
                </p>
              ) : (
                <p>
                  {sie ? "Ihre" : "Eure"} Nachrichten sind ab dem{" "}
                  <span className="font-medium text-anthracite-800">
                    {formatDateLocal(recordingsUnlockDate)}
                  </span>{" "}
                  hier verfügbar — wir brauchen nach {sie ? "Ihrer Veranstaltung" : "eurem Event"} noch etwas Zeit, um alle
                  Aufnahmen aufzubereiten.
                </p>
              )}
            </div>
          )}
        </section>
      </main>

      <Footer />
    </div>
  );
}
