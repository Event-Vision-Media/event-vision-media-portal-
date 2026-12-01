import { redirect } from "next/navigation";
import { requireBooking } from "@/lib/booking-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { logActivity } from "@/lib/activity-log";
import { PhotoGameCard } from "@/components/PhotoGameCard";
import { photoGameTitle } from "@/lib/photo-game";
import { bookedExtraNamesFor } from "@/lib/guestbook-game-server";
import { ensurePhotoGame, photoGameAccess, photoGameConfig, photoGameUrl } from "@/lib/photo-game-server";

export const dynamic = "force-dynamic";

export default async function PhotoGameCardPage() {
  const booking = await requireBooking();
  const game = await ensurePhotoGame(booking);
  if (!game || !photoGameAccess(booking, await bookedExtraNamesFor(booking.id), game).active) redirect("/dashboard/foto-spiel");
  // Einmal vermerken: Kunde hat die Druckvorlage geöffnet (dann entfällt die Erinnerungs-Mail)
  const { count } = await createAdminClient().from("activity_log").select("id", { count: "exact", head: true }).eq("booking_id", booking.id).eq("event_type", "foto_aufsteller_geoeffnet");
  if (!count) await logActivity(booking.id, "foto_aufsteller_geoeffnet", "Kunde hat den QR-Aufsteller fürs Foto-Spiel geöffnet.");
  return <PhotoGameCard title={photoGameTitle(photoGameConfig(game))} url={photoGameUrl(game.token)} backHref="/dashboard/foto-spiel" backLabel="Zurück zum Foto-Spiel" />;
}
