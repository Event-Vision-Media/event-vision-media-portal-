"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAdminAuthenticated } from "@/lib/require-admin";
import { logActivity } from "@/lib/activity-log";
import { namesFromBooking, occasionFromBooking } from "@/lib/guestbook-game";
import { ageFromOccasion } from "@/lib/photo-game";

/** Ansprache (Du/Sie/automatisch) und Anrede (Frau/Herr/keine) einer Buchung festlegen. */
export async function setAddressing(bookingId: string, form: string, salutation: string, name?: string): Promise<{ success?: boolean; error?: string }> {
  if (!(await isAdminAuthenticated())) return { error: "Nicht angemeldet." };
  const address_form = form === "du" || form === "sie" ? form : null;
  const sal = salutation === "frau" || salutation === "herr" ? salutation : null;
  const patch: Record<string, string | null> = { address_form, salutation: sal };
  const cleanName = name?.replace(/\s+/g, " ").trim().slice(0, 120);
  if (name !== undefined) {
    if (!cleanName) return { error: "Bitte einen Namen eingeben." };
    patch.customer_name = cleanName;
  }
  const { error } = await createAdminClient().from("bookings").update(patch).eq("id", bookingId);
  if (error) return { error: "Konnte nicht gespeichert werden – ist die Datenbank-Erweiterung (0034_ansprache) eingespielt?" };
  await logActivity(
    bookingId,
    "ansprache_geaendert",
    `Ansprache: ${address_form === "du" ? "Du" : address_form === "sie" ? "Sie" : "automatisch"}${sal ? ` · Anrede ${sal === "frau" ? "Frau" : "Herr"}` : ""}${cleanName ? ` · Name: ${cleanName}` : ""}`
  );
  revalidatePath(`/admin/bookings/${bookingId}`);
  return { success: true };
}

/**
 * Anlass nachträglich ändern (z. B. „Hochzeit“ → „50. Geburtstag“). Gilt für Mails, Portal, Vertrag und Rechnungen,
 * die ab jetzt erstellt werden. Gästebuch-Spiel und Foto-Spiel ziehen mit – aber nur, solange der Kunde dort nichts selbst geändert hat.
 */
export async function setOccasion(bookingId: string, occasion: string): Promise<{ success?: boolean; error?: string; gameUpdated?: boolean; photoUpdated?: boolean }> {
  if (!(await isAdminAuthenticated())) return { error: "Nicht angemeldet." };
  const next = occasion.replace(/\s+/g, " ").trim().slice(0, 80);
  if (!next) return { error: "Bitte einen Anlass eingeben." };
  const supabase = createAdminClient();
  const { data: b } = await supabase.from("bookings").select("id, occasion, customer_type, company, couple_names, customer_name").eq("id", bookingId).maybeSingle();
  if (!b) return { error: "Buchung nicht gefunden." };
  if ((b.occasion ?? "") === next) return { success: true };
  const { error } = await supabase.from("bookings").update({ occasion: next }).eq("id", bookingId);
  if (error) return { error: "Konnte nicht gespeichert werden." };

  let gameUpdated = false;
  const { data: game } = await supabase.from("guestbook_games").select("occasion, names").eq("booking_id", bookingId).maybeSingle();
  if (game) {
    const before = occasionFromBooking(b);
    const after = occasionFromBooking({ ...b, occasion: next });
    if (before !== after && game.occasion === before) {
      const patch: Record<string, string | null> = { occasion: after };
      if ((game.names ?? "") === namesFromBooking(b, before)) patch.names = namesFromBooking(b, after) || null;
      gameUpdated = !(await supabase.from("guestbook_games").update(patch).eq("booking_id", bookingId)).error;
    }
  }

  // Foto-Spiel (Glücksrad für Fotobox/Spiegel): Anlass, Namen und Alter (runder Geburtstag) – nur Standardwerte
  let photoUpdated = false;
  const { data: photo } = await supabase.from("photo_games").select("occasion, names, age").eq("booking_id", bookingId).maybeSingle();
  if (photo) {
    const before = occasionFromBooking(b);
    const after = occasionFromBooking({ ...b, occasion: next });
    const patch: Record<string, string | number | null> = {};
    if (before !== after && photo.occasion === before) {
      patch.occasion = after;
      if ((photo.names ?? "") === namesFromBooking(b, before)) patch.names = namesFromBooking(b, after) || null;
    }
    const target = patch.occasion ?? photo.occasion;
    const oldAge = before === "geburtstag" ? ageFromOccasion(b.occasion) : null;
    const newAge = target === "geburtstag" && after === "geburtstag" ? ageFromOccasion(next) : null;
    if ((photo.age ?? null) === oldAge && newAge !== oldAge) patch.age = newAge;
    if (Object.keys(patch).length) photoUpdated = !(await supabase.from("photo_games").update(patch).eq("booking_id", bookingId)).error;
  }

  const adjusted = [gameUpdated && "Gästebuch-Spiel", photoUpdated && "Foto-Spiel"].filter(Boolean).join(" und ");
  await logActivity(bookingId, "anlass_geaendert", `Anlass: „${b.occasion ?? "–"}“ → „${next}“${adjusted ? ` (${adjusted} angepasst)` : ""}`);
  revalidatePath(`/admin/bookings/${bookingId}`);
  revalidatePath("/admin/anfragen");
  return { success: true, gameUpdated, photoUpdated };
}
