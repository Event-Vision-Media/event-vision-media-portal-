"use server";

import { WIFI_MAX_LENGTH } from "@/lib/wifi";
import { getPaymentSummary } from "@/lib/payments";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentBooking } from "@/lib/booking-session";
import { STAFF_MAX_EXTRA_HOURS, bundledExtraNames, daysUntil, staffFor, staffLabel } from "@/lib/catalog";
import { getAvailabilityForItem } from "@/lib/availability-server";
import { logActivity } from "@/lib/activity-log";

export interface ActionResult {
  success?: boolean;
  error?: string;
  feeAdded?: boolean;
}

export async function selectLayout(
  layoutId: string,
  isPremium: boolean
): Promise<ActionResult> {
  const booking = await getCurrentBooking();
  if (!booking) {
    return { error: "Deine Sitzung ist abgelaufen. Bitte melde dich erneut an." };
  }

  const isSwitch = Boolean(booking.selected_layout_id) && booking.selected_layout_id !== layoutId;

  const supabase = createAdminClient();
  const { error } = await supabase
    .from("bookings")
    .update({
      selected_layout_id: layoutId,
      is_premium_selected: isPremium,
      status:
        booking.status === "personalisierung_komplett"
          ? booking.status
          : "layout_ausgewaehlt",
      ...(isSwitch ? { layout_switch_count: booking.layout_switch_count + 1 } : {}),
    })
    .eq("id", booking.id);

  if (error) {
    return { error: "Die Auswahl konnte nicht gespeichert werden. Bitte versuche es erneut." };
  }

  await logActivity(
    booking.id,
    "layout_selected",
    isSwitch
      ? `${booking.couple_names} hat zu einem anderen Layout gewechselt (25 € Aufpreis).`
      : `${booking.couple_names} hat ein Layout ausgewählt.`
  );

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/layout");
  revalidatePath("/admin/dashboard");
  return { success: true, feeAdded: isSwitch };
}

export async function selectLayoutWithPersonalization(
  layoutId: string,
  isPremium: boolean,
  personalization: { name: string; date: string; wishes: string }
): Promise<ActionResult> {
  const booking = await getCurrentBooking();
  if (!booking) {
    return { error: "Deine Sitzung ist abgelaufen. Bitte melde dich erneut an." };
  }

  const name = personalization.name.trim();
  if (!name) {
    return { error: "Bitte gib den Namen bzw. die Namen fürs Layout an." };
  }

  const isSwitch = Boolean(booking.selected_layout_id) && booking.selected_layout_id !== layoutId;

  const supabase = createAdminClient();
  const { error } = await supabase
    .from("bookings")
    .update({
      selected_layout_id: layoutId,
      is_premium_selected: isPremium,
      personalization_name: name,
      personalization_date: personalization.date.trim() || null,
      extra_wishes: personalization.wishes.trim() || null,
      status: "personalisierung_komplett",
      ...(isSwitch ? { layout_switch_count: booking.layout_switch_count + 1 } : {}),
    })
    .eq("id", booking.id);

  if (error) {
    return { error: "Die Angaben konnten nicht gespeichert werden. Bitte versuche es erneut." };
  }

  await logActivity(
    booking.id,
    "layout_personalized",
    isSwitch
      ? `${booking.couple_names} hat zu einem anderen Layout gewechselt und personalisiert (25 € Aufpreis).`
      : `${booking.couple_names} hat ein Layout ausgewählt und personalisiert.`
  );

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/layout");
  revalidatePath("/dashboard/event-highlights");
  revalidatePath("/admin/dashboard");
  return { success: true, feeAdded: isSwitch };
}

export async function selectHomeScreen(homeScreenId: string): Promise<ActionResult> {
  const booking = await getCurrentBooking();
  if (!booking) {
    return { error: "Deine Sitzung ist abgelaufen. Bitte melde dich erneut an." };
  }

  const supabase = createAdminClient();
  const { data: homeScreen, error: homeScreenError } = await supabase
    .from("home_screens")
    .select("id, product_type")
    .eq("id", homeScreenId)
    .maybeSingle();

  if (homeScreenError || !homeScreen || homeScreen.product_type !== booking.product_type) {
    return { error: "Dieser Startbildschirm ist aktuell nicht verfügbar." };
  }

  const isSwitch =
    Boolean(booking.selected_home_screen_id) && booking.selected_home_screen_id !== homeScreenId;

  const { error } = await supabase
    .from("bookings")
    .update({
      selected_home_screen_id: homeScreenId,
      ...(isSwitch ? { home_screen_switch_count: booking.home_screen_switch_count + 1 } : {}),
    })
    .eq("id", booking.id);

  if (error) {
    return { error: "Die Auswahl konnte nicht gespeichert werden. Bitte versuche es erneut." };
  }

  await logActivity(
    booking.id,
    "home_screen_selected",
    isSwitch
      ? `${booking.couple_names} hat zu einem anderen Startbildschirm gewechselt (25 € Aufpreis).`
      : `${booking.couple_names} hat einen Startbildschirm ausgewählt.`
  );

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/startbildschirm");
  revalidatePath("/admin/dashboard");
  return { success: true, feeAdded: isSwitch };
}

async function resetExtrasConfirmation(bookingId: string) {
  const supabase = createAdminClient();
  await supabase
    .from("bookings")
    .update({ extras_confirmed_at: null })
    .eq("id", bookingId)
    .not("extras_confirmed_at", "is", null);
}

async function isExtraLockedByAdmin(bookingId: string, extraId: string): Promise<boolean> {
  const supabase = createAdminClient();
  const { data } = await supabase
    .from("booking_extras")
    .select("added_by_admin")
    .eq("booking_id", bookingId)
    .eq("extra_id", extraId)
    .maybeSingle();
  return Boolean(data?.added_by_admin);
}

export async function selectSimpleExtra(extraId: string): Promise<ActionResult> {
  const booking = await getCurrentBooking();
  if (!booking) {
    return { error: "Deine Sitzung ist abgelaufen. Bitte melde dich erneut an." };
  }

  if (await isExtraLockedByAdmin(booking.id, extraId)) {
    return { error: "Diese Option wurde bereits für euch gebucht und kann nicht geändert werden." };
  }

  const supabase = createAdminClient();
  const { data: extra, error: extraError } = await supabase
    .from("extras")
    .select("id, price, has_variants, is_active, category")
    .eq("id", extraId)
    .maybeSingle();

  if (extraError || !extra || !extra.is_active || extra.has_variants) {
    return { error: "Dieses Extra ist aktuell nicht verfügbar." };
  }

  const availability = await getAvailabilityForItem(booking.event_date, extraId, null, booking.id);
  if (availability.status === "ausgebucht") {
    return { error: "Für dieses Datum leider ausgebucht." };
  }

  const { error } = await supabase.from("booking_extras").upsert(
    {
      booking_id: booking.id,
      extra_id: extraId,
      variant_id: null,
      price: extra.price,
    },
    { onConflict: "booking_id,extra_id" }
  );

  if (error) {
    return { error: "Konnte nicht gespeichert werden. Bitte versuche es erneut." };
  }

  // Personalisierter Startbildschirm ersetzt die Auswahl aus der
  // Standard-Galerie, statt zusätzlich dazu zu bestehen.
  if (extra.category === "Startbildschirm" && booking.selected_home_screen_id) {
    await supabase
      .from("bookings")
      .update({ selected_home_screen_id: null })
      .eq("id", booking.id);
    revalidatePath("/dashboard/startbildschirm");
  }

  await resetExtrasConfirmation(booking.id);
  revalidatePath("/dashboard/event-highlights");
  revalidatePath("/admin/dashboard");
  return { success: true };
}

export async function selectExtraVariant(
  extraId: string,
  variantId: string
): Promise<ActionResult> {
  const booking = await getCurrentBooking();
  if (!booking) {
    return { error: "Deine Sitzung ist abgelaufen. Bitte melde dich erneut an." };
  }

  const supabase = createAdminClient();
  const [{ data: existing }, { data: extraRow }] = await Promise.all([
    supabase
      .from("booking_extras")
      .select("added_by_admin, variant_id")
      .eq("booking_id", booking.id)
      .eq("extra_id", extraId)
      .maybeSingle(),
    supabase.from("extras").select("name").eq("id", extraId).maybeSingle(),
  ]);
  // Im Firmen-Komplett enthalten (z. B. Hintergrund): Motiv frei wählbar, ohne Aufpreis
  const inPackage = Boolean(extraRow?.name && bundledExtraNames(booking.inquiry_items).includes(extraRow.name));

  // Ein admin-seitig vorab gebuchtes Extra ohne festgelegte Variante
  // ("Bereits gebucht - Kunde wählt Variante später") bleibt für die
  // Variantenwahl offen; nur eine bereits festgelegte Variante ist gesperrt.
  if (existing?.added_by_admin && existing.variant_id) {
    return { error: "Diese Option wurde bereits für euch gebucht und kann nicht geändert werden." };
  }

  const { data: variant, error: variantError } = await supabase
    .from("extra_variants")
    .select("id, price, is_available, extra_id")
    .eq("id", variantId)
    .maybeSingle();

  if (variantError || !variant || !variant.is_available || variant.extra_id !== extraId) {
    return { error: "Diese Variante ist aktuell nicht verfügbar." };
  }

  const availability = await getAvailabilityForItem(
    booking.event_date,
    extraId,
    variantId,
    booking.id
  );
  if (availability.status === "ausgebucht") {
    return { error: "Für dieses Datum leider ausgebucht." };
  }

  const { error } = await supabase.from("booking_extras").upsert(
    {
      booking_id: booking.id,
      extra_id: extraId,
      variant_id: variantId,
      price: inPackage ? 0 : variant.price,
      added_by_admin: existing?.added_by_admin ?? false,
    },
    { onConflict: "booking_id,extra_id" }
  );

  if (error) {
    return { error: "Konnte nicht gespeichert werden. Bitte versuche es erneut." };
  }

  await resetExtrasConfirmation(booking.id);
  revalidatePath("/dashboard/event-highlights");
  revalidatePath("/admin/dashboard");
  return { success: true };
}

export async function removeExtra(extraId: string): Promise<ActionResult> {
  const booking = await getCurrentBooking();
  if (!booking) {
    return { error: "Deine Sitzung ist abgelaufen. Bitte melde dich erneut an." };
  }

  if (await isExtraLockedByAdmin(booking.id, extraId)) {
    return { error: "Diese Option wurde bereits für euch gebucht und kann nicht entfernt werden." };
  }

  const supabase = createAdminClient();
  const { error } = await supabase
    .from("booking_extras")
    .delete()
    .eq("booking_id", booking.id)
    .eq("extra_id", extraId);

  if (error) {
    return { error: "Konnte nicht entfernt werden. Bitte versuche es erneut." };
  }

  await resetExtrasConfirmation(booking.id);
  revalidatePath("/dashboard/event-highlights");
  revalidatePath("/admin/dashboard");
  return { success: true };
}

export async function confirmExtras(): Promise<ActionResult> {
  const booking = await getCurrentBooking();
  if (!booking) {
    return { error: "Deine Sitzung ist abgelaufen. Bitte melde dich erneut an." };
  }

  const supabase = createAdminClient();
  const { count } = await supabase
    .from("booking_extras")
    .select("id", { count: "exact", head: true })
    .eq("booking_id", booking.id);

  if (!count) {
    return { error: "Bitte wähle zuerst mindestens ein Extra aus." };
  }

  const { error } = await supabase
    .from("bookings")
    .update({ extras_confirmed_at: new Date().toISOString() })
    .eq("id", booking.id);

  if (error) {
    return { error: "Konnte nicht bestätigt werden. Bitte versuche es erneut." };
  }

  await logActivity(
    booking.id,
    "extras_confirmed",
    `${booking.couple_names} hat die Event Highlights verbindlich bestätigt.`
  );

  revalidatePath("/dashboard/event-highlights");
  revalidatePath("/admin/dashboard");
  return { success: true };
}

export async function confirmNoExtras(): Promise<ActionResult> {
  const booking = await getCurrentBooking();
  if (!booking) {
    return { error: "Deine Sitzung ist abgelaufen. Bitte melde dich erneut an." };
  }

  const supabase = createAdminClient();
  const { count } = await supabase
    .from("booking_extras")
    .select("id", { count: "exact", head: true })
    .eq("booking_id", booking.id);

  if (count) {
    return {
      error: "Du hast bereits Extras ausgewählt. Entferne sie zuerst, um 'Keine Extras' zu bestätigen.",
    };
  }

  const { error: updateError } = await supabase
    .from("bookings")
    .update({ extras_confirmed_at: new Date().toISOString() })
    .eq("id", booking.id);

  if (updateError) {
    return { error: "Konnte nicht bestätigt werden. Bitte versuche es erneut." };
  }

  await logActivity(
    booking.id,
    "extras_confirmed_none",
    `${booking.couple_names} hat bestätigt: keine Event Highlights gewünscht.`
  );

  revalidatePath("/dashboard/event-highlights");
  revalidatePath("/admin/dashboard");
  return { success: true };
}

/** WLAN der Location (Netzwerkname & Passwort) für den QR-Download. */
export async function updateWifiInfo(info: string): Promise<ActionResult> {
  const booking = await getCurrentBooking();
  if (!booking) {
    return { error: "Deine Sitzung ist abgelaufen. Bitte melde dich erneut an." };
  }
  const trimmed = info.replace(/\s+\n/g, "\n").trim().slice(0, WIFI_MAX_LENGTH);
  const { error } = await createAdminClient().from("bookings").update({ wifi_info: trimmed || null }).eq("id", booking.id);
  if (error) {
    return { error: "Konnte nicht gespeichert werden. Bitte versuche es erneut." };
  }
  await logActivity(booking.id, "wlan_eingetragen", trimmed ? "WLAN der Location im Kundenportal hinterlegt." : "WLAN-Angaben im Kundenportal entfernt.");
  revalidatePath("/dashboard");
  revalidatePath(`/admin/bookings/${booking.id}`);
  return { success: true };
}

export async function updateAccessNotes(notes: string): Promise<ActionResult> {
  const booking = await getCurrentBooking();
  if (!booking) {
    return { error: "Deine Sitzung ist abgelaufen. Bitte melde dich erneut an." };
  }

  const trimmed = notes.trim();
  const supabase = createAdminClient();
  const { error } = await supabase
    .from("bookings")
    .update({
      access_notes: trimmed || null,
      access_notes_updated_at: new Date().toISOString(),
    })
    .eq("id", booking.id);

  if (error) {
    return { error: "Konnte nicht gespeichert werden. Bitte versuche es erneut." };
  }

  await logActivity(
    booking.id,
    "access_notes_updated",
    `${booking.couple_names} hat Zugangshinweise zur Lieferung hinterlegt.`
  );

  revalidatePath("/dashboard");
  revalidatePath("/admin/lieferung");
  revalidatePath("/admin/dashboard");
  return { success: true };
}

/**
 * Kunde legt fest, wann unser Personal vor Ort sein soll, und kann weitere
 * Betreuungsstunden anfragen (die bestätigt der Admin – erst dann ändert sich der Preis).
 */
export async function saveStaffTime(start: string, requestedExtra: number): Promise<ActionResult> {
  const booking = await getCurrentBooking();
  if (!booking) return { error: "Deine Sitzung ist abgelaufen. Bitte melde dich erneut an." };
  const current = staffFor(booking.inquiry_items);
  if (!current) return { error: "Für diese Buchung ist keine Betreuung gebucht." };
  if (daysUntil(booking.event_date) < 2) return { error: "Kurz vor dem Event bitte telefonisch Bescheid geben." };
  if (!/^([01]\d|2[0-3]):(00|30)$/.test(start)) return { error: "Bitte eine gültige Uhrzeit wählen." };
  const extra = Math.round(Number(requestedExtra));
  if (!Number.isFinite(extra) || extra < 0 || extra > STAFF_MAX_EXTRA_HOURS) return { error: "Bitte eine gültige Stundenzahl wählen." };

  const staff = { ...(booking.inquiry_items?.staff ?? {}), start, requestedExtra: extra };
  const supabase = createAdminClient();
  const { error } = await supabase
    .from("bookings")
    .update({ inquiry_items: { ...booking.inquiry_items, staff } })
    .eq("id", booking.id);
  if (error) return { error: "Konnte nicht gespeichert werden. Bitte versuche es erneut." };

  const label = staffLabel({ ...current, start });
  await logActivity(booking.id, "kunde_betreuung", `Betreuungszeit: ${label}${extra ? ` · ${extra} weitere Std. angefragt – bitte bestätigen` : ""}`);
  revalidatePath("/dashboard");
  return { success: true };
}

/** Kunde wählt, wie er eine Nachzahlung (später zugebuchte Leistung) begleicht. */
export async function chooseExtraPaymentMethod(method: "ueberweisung" | "bar"): Promise<ActionResult> {
  const booking = await getCurrentBooking();
  if (!booking) return { error: "Deine Sitzung ist abgelaufen. Bitte melde dich erneut an." };
  if (method !== "ueberweisung" && method !== "bar") return { error: "Ungültige Auswahl." };
  const p = await getPaymentSummary(booking);
  if (!p.followUp) return { error: "Es ist keine Nachzahlung offen." };
  if (method === "bar" && p.shippingOnly) return { error: "Beim Versand ist nur eine Überweisung möglich." };
  const { error } = await createAdminClient().from("bookings").update({ extra_payment_method: method }).eq("id", booking.id);
  if (error) return { error: "Konnte nicht gespeichert werden." };
  await logActivity(
    booking.id,
    "nachzahlung_zahlungsart",
    `Nachzahlung ${p.rest} €: Kunde zahlt ${method === "bar" ? `bar bei ${p.pickupOnly ? "Abholung" : "Lieferung"}` : "per Überweisung"}`
  );
  revalidatePath("/dashboard");
  return { success: true };
}
