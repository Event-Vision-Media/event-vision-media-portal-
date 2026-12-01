import { notFound } from "next/navigation";
import { isAdminAuthenticated } from "@/lib/require-admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { PhotoGameCard } from "@/components/PhotoGameCard";
import { photoGameTitle } from "@/lib/photo-game";
import { ensurePhotoGame, photoGameConfig, photoGameUrl } from "@/lib/photo-game-server";
import type { Booking } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Admin: Aufsteller fürs Foto-Spiel selbst drucken (z. B. wenn der Kunde keinen Drucker hat). */
export default async function AdminPhotoGameCardPage(props: { params: Promise<{ id: string }> }) {
  if (!(await isAdminAuthenticated())) notFound();
  const { id } = await props.params;
  const { data: booking } = await createAdminClient().from("bookings").select("*").eq("id", id).maybeSingle();
  if (!booking) notFound();
  const game = await ensurePhotoGame(booking as Booking);
  if (!game) notFound();
  return <PhotoGameCard title={photoGameTitle(photoGameConfig(game))} url={photoGameUrl(game.token)} backHref={`/admin/bookings/${id}`} backLabel="Zurück zur Buchung" />;
}
