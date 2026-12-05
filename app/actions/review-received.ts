"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAdminAuthenticated } from "@/lib/require-admin";
import { logActivity } from "@/lib/activity-log";
import { REVIEW_RECEIVED_EVENT } from "@/lib/review-received";

/**
 * „Hat schon bewertet“ setzen bzw. zurücknehmen. Danach: Danke-Mail ohne Bewertungsbitte (mit Dank für die
 * Bewertung), keine Erinnerung, kein WhatsApp-Knopf.
 */
export async function setReviewReceived(bookingId: string, received: boolean): Promise<{ success?: boolean; error?: string }> {
  if (!(await isAdminAuthenticated())) return { error: "Nicht angemeldet." };
  const supabase = createAdminClient();
  if (received) {
    await logActivity(bookingId, REVIEW_RECEIVED_EVENT, "Google-Bewertung erhalten (im Admin markiert) – keine weitere Bewertungsbitte.");
  } else {
    const { error } = await supabase.from("activity_log").delete().eq("booking_id", bookingId).eq("event_type", REVIEW_RECEIVED_EVENT);
    if (error) return { error: "Konnte nicht zurückgesetzt werden." };
  }
  revalidatePath(`/admin/bookings/${bookingId}`);
  return { success: true };
}
