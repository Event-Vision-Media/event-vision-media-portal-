// WLAN vor Ort: Fotospiegel/Fotobox (alle Pakete) und 360° Premium brauchen Internet für den
// Sofort-Download per QR-Code. Entweder trägt der Kunde das WLAN der Location ein – oder bucht unseren Router.
import { bundledExtraNames, EXTRAS } from "@/lib/catalog";
import type { Booking } from "@/lib/types";

export const WIFI_EXTRA_NAME = "Mobiler WLAN-Router";
export const WIFI_PRICE = EXTRAS.find((e) => e.id === "wlan")?.price ?? 20;
export const WIFI_MAX_LENGTH = 200;

type Items = Booking["inquiry_items"];

/** Braucht diese Buchung Internet für den QR-Download? */
export function wifiNeeded(items: Items, productType?: string | null): boolean {
  const pk = items?.packages ?? [];
  if (pk.length) return pk.some((p) => p.product === "spiegel" || p.product === "fotobox" || p.id === "360-premium");
  return productType === "Fotospiegel" || productType === "Fotobox";
}

/** Router gebucht oder im Paket enthalten (Firmen-Komplett)? bookedExtraNames = Namen aus booking_extras. */
export function routerIncluded(items: Items, bookedExtraNames: string[] = []): boolean {
  return (
    (items?.extras ?? []).some((e) => e.id === "wlan") ||
    bundledExtraNames(items).includes(WIFI_EXTRA_NAME) ||
    bookedExtraNames.includes(WIFI_EXTRA_NAME)
  );
}

export type WifiState = { needed: false } | { needed: true; router: boolean; info: string | null };

export function wifiState(b: Pick<Booking, "inquiry_items" | "product_type"> & { wifi_info?: string | null }, bookedExtraNames: string[] = []): WifiState {
  if (!wifiNeeded(b.inquiry_items, b.product_type)) return { needed: false };
  return { needed: true, router: routerIncluded(b.inquiry_items, bookedExtraNames), info: b.wifi_info?.trim() || null };
}

/** Offen = weder Router noch WLAN-Daten */
export const wifiOpen = (s: WifiState) => s.needed && !s.router && !s.info;
