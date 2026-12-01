"use server";

import { revalidatePath } from "next/cache";
import { getCurrentBooking } from "@/lib/booking-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAdminAuthenticated } from "@/lib/require-admin";
import { logActivity } from "@/lib/activity-log";
import { bookedExtraNamesFor } from "@/lib/guestbook-game-server";
import { PHOTO_MAX_NAMES_LENGTH, PHOTO_OCCASIONS, cleanPhotoTasks, type PhotoOccasion } from "@/lib/photo-game";
import { ensurePhotoGame, photoGameAccess } from "@/lib/photo-game-server";
import type { Booking } from "@/lib/types";

export interface PhotoGameActionResult {
  error?: string;
  success?: boolean;
}

/** Kunde passt im Portal Anlass, Namen, Alter und eigene Aufgaben an. */
export async function savePhotoGame(_prev: PhotoGameActionResult, formData: FormData): Promise<PhotoGameActionResult> {
  const booking = await getCurrentBooking();
  if (!booking) return { error: "Bitte melde dich erneut an." };
  const game = await ensurePhotoGame(booking);
  if (!game) return { error: "Das Spiel konnte nicht geladen werden. Bitte versuch es gleich noch einmal." };
  if (!photoGameAccess(booking, await bookedExtraNamesFor(booking.id), game).active) return { error: "Das Foto-Spiel ist für diese Buchung nicht freigeschaltet." };

  const occasion = String(formData.get("occasion") ?? "") as PhotoOccasion;
  if (!PHOTO_OCCASIONS.includes(occasion)) return { error: "Bitte einen Anlass wählen." };
  const names = String(formData.get("names") ?? "").replace(/\s+/g, " ").trim().slice(0, PHOTO_MAX_NAMES_LENGTH) || null;
  const ageNum = Number(String(formData.get("age") ?? "").replace(/\D/g, ""));
  const age = occasion === "geburtstag" && ageNum >= 1 && ageNum <= 120 ? ageNum : null;
  const customTasks = cleanPhotoTasks(formData.get("custom_tasks"));

  const { error } = await createAdminClient()
    .from("photo_games")
    .update({ occasion, names, age, custom_tasks: customTasks, updated_at: new Date().toISOString() })
    .eq("booking_id", booking.id);
  if (error) return { error: "Konnte nicht gespeichert werden. Bitte versuch es noch einmal." };
  revalidatePath("/dashboard/foto-spiel");
  return { success: true };
}

/** Admin: Foto-Spiel ohne Aufpreis freischalten oder wieder sperren. */
export async function setPhotoGameEnabled(bookingId: string, enabled: boolean): Promise<PhotoGameActionResult> {
  if (!(await isAdminAuthenticated())) return { error: "Nicht angemeldet." };
  const supabase = createAdminClient();
  const { data: booking } = await supabase.from("bookings").select("*").eq("id", bookingId).maybeSingle();
  if (!booking) return { error: "Buchung nicht gefunden." };
  const game = await ensurePhotoGame(booking as Booking);
  if (!game) return { error: "Konnte nicht gespeichert werden – ist die Datenbank-Erweiterung 0040 eingespielt?" };
  const { error } = await supabase.from("photo_games").update({ admin_enabled: enabled, updated_at: new Date().toISOString() }).eq("booking_id", bookingId);
  if (error) return { error: "Konnte nicht gespeichert werden." };
  await logActivity(bookingId, "foto_spiel", enabled ? "Foto-Spiel ohne Aufpreis freigeschaltet." : "Freischaltung des Foto-Spiels zurückgenommen.");
  revalidatePath(`/admin/bookings/${bookingId}`);
  return { success: true };
}
