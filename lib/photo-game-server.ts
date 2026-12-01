import "server-only";
import { randomBytes } from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { bookingDevices } from "@/lib/audience";
import { namesFromBooking, occasionFromBooking } from "@/lib/guestbook-game";
import { PHOTO_EXTRA_ID, PHOTO_EXTRA_NAME, ageFromOccasion, cleanPhotoTasks, type PhotoGameConfig, type PhotoOccasion } from "@/lib/photo-game";
import type { Booking } from "@/lib/types";

export interface PhotoGameRow {
  booking_id: string;
  token: string;
  occasion: PhotoOccasion;
  names: string | null;
  age: number | null;
  custom_tasks: string[];
  admin_enabled: boolean;
  spins: number;
}

export interface PhotoGameAccess {
  /** Fotobox oder Fotospiegel gebucht */
  photo: boolean;
  /** Als Extra gebucht (Website-Anfrage oder im Portal) */
  extraBooked: boolean;
  /** Vom Admin freigeschaltet */
  adminEnabled: boolean;
  active: boolean;
}

export function photoGameAccess(b: Pick<Booking, "product_type" | "inquiry_items">, bookedExtraNames: string[], game: Pick<PhotoGameRow, "admin_enabled"> | null): PhotoGameAccess {
  const devices = bookingDevices(b as Booking);
  const photo = devices.has("fotobox") || devices.has("spiegel");
  const extraBooked = bookedExtraNames.includes(PHOTO_EXTRA_NAME) || Boolean(b.inquiry_items?.extras?.some((e) => e.id === PHOTO_EXTRA_ID));
  const adminEnabled = Boolean(game?.admin_enabled);
  return { photo, extraBooked, adminEnabled, active: photo && (extraBooked || adminEnabled) };
}

export async function getPhotoGame(bookingId: string): Promise<PhotoGameRow | null> {
  const { data } = await createAdminClient().from("photo_games").select("*").eq("booking_id", bookingId).maybeSingle();
  return (data as PhotoGameRow | null) ?? null;
}

/** Datensatz holen oder mit Vorschlägen aus der Buchung anlegen (fester Token = fester QR-Code). */
export async function ensurePhotoGame(b: Booking): Promise<PhotoGameRow | null> {
  const existing = await getPhotoGame(b.id);
  if (existing) return existing;
  const occasion = occasionFromBooking(b);
  const row = {
    booking_id: b.id,
    token: randomBytes(9).toString("base64url"),
    occasion,
    names: namesFromBooking(b, occasion) || null,
    age: occasion === "geburtstag" ? ageFromOccasion(b.occasion) : null,
    custom_tasks: [],
  };
  const { data, error } = await createAdminClient().from("photo_games").insert(row).select("*").single();
  if (error) return getPhotoGame(b.id); // parallel angelegt
  return data as PhotoGameRow;
}

export function photoGameConfig(g: Pick<PhotoGameRow, "occasion" | "names" | "age" | "custom_tasks">): PhotoGameConfig {
  return { occasion: g.occasion, names: g.names ?? "", age: g.age ?? null, customTasks: cleanPhotoTasks(g.custom_tasks) };
}

export function photoGameUrl(token: string): string {
  const base = (process.env.PORTAL_URL || "https://portal.fotobox-essen.com").replace(/\/$/, "");
  return `${base}/f/${token}`;
}
