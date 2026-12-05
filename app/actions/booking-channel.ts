"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAdminAuthenticated } from "@/lib/require-admin";
import { logActivity } from "@/lib/activity-log";
import { DIRECT_CHANNELS, directChannelLabel, isDirectBooking } from "@/lib/direct-channels";

/** Herkunft einer selbst angelegten Buchung nachträglich ändern (z. B. „Nachgetragen“ für Altbuchungen). */
export async function setBookingChannel(bookingId: string, channel: string): Promise<{ success?: boolean; error?: string }> {
  if (!(await isAdminAuthenticated())) return { error: "Nicht angemeldet." };
  if (!DIRECT_CHANNELS.some((c) => c.id === channel)) return { error: "Unbekannte Herkunft." };
  const supabase = createAdminClient();
  const { data: b } = await supabase.from("bookings").select("inquiry_items").eq("id", bookingId).maybeSingle();
  if (!b) return { error: "Buchung nicht gefunden." };
  const src = b.inquiry_items?.source;
  if (!isDirectBooking(src)) return { error: "Nur bei selbst angelegten Buchungen möglich – Website-Anfragen erkennen ihre Herkunft automatisch." };
  if (src.channel === channel) return { success: true };
  const { error } = await supabase
    .from("bookings")
    .update({ inquiry_items: { ...b.inquiry_items, source: { ...src, channel } } })
    .eq("id", bookingId);
  if (error) return { error: "Konnte nicht gespeichert werden." };
  await logActivity(bookingId, "herkunft_geaendert", `Herkunft: ${directChannelLabel(src.channel)} → ${directChannelLabel(channel)}`);
  revalidatePath("/admin/statistik/monat");
  revalidatePath("/admin/statistik");
  return { success: true };
}
