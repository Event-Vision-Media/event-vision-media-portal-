import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/** Name des Extras in public.extras, dessen Motiv der Kunde im Portal wählt. */
export const BACKDROP_EXTRA_NAME = "Hintergrund";

export interface BackdropState {
  /** Hintergrund ist gebucht (Anfrage, Paket oder nachgebucht). */
  booked: boolean;
  /** Gewähltes Motiv – null, solange der Kunde noch keins ausgesucht hat. */
  motif: string | null;
  /** Für den Direktlink /dashboard/event-highlights?extra=… */
  extraId: string | null;
}

/** Ist ein Hintergrund gebucht – und hat der Kunde schon ein Motiv gewählt? */
export async function backdropState(bookingId: string): Promise<BackdropState> {
  const { data } = await createAdminClient()
    .from("booking_extras")
    .select("extra_id, extras!inner(name), extra_variants(name)")
    .eq("booking_id", bookingId)
    .eq("extras.name", BACKDROP_EXTRA_NAME);
  const rows = (data ?? []) as unknown as { extra_id: string; extra_variants: { name: string } | null }[];
  if (!rows.length) return { booked: false, motif: null, extraId: null };
  const chosen = rows.find((r) => r.extra_variants?.name);
  return { booked: true, motif: chosen?.extra_variants?.name ?? null, extraId: rows[0].extra_id };
}

/** Hintergrund gebucht, aber noch kein Motiv gewählt. */
export function backdropMissing(s: BackdropState): boolean {
  return s.booked && !s.motif;
}
