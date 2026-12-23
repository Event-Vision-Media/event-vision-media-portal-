"use server";

import { isAdminAuthenticated } from "@/lib/require-admin";
import { cleanOfferInput, createOffer, previewOfferMail, quoteOfferTotal, resendOffer } from "@/lib/offers";

type OfferFormInput = {
  message: string;
  lines: { label: string; amount: string | number }[];
  days: number;
  swapPackages?: { from: string; to: string }[];
  addPackages?: string[];
  addExtras?: string[];
  combo?: boolean;
};

/** Admin: Angebot an eine offene Website-Anfrage schicken (Antwort + Positionen + Gültigkeit). */
export async function sendOffer(
  bookingId: string,
  input: OfferFormInput
): Promise<{ error?: string; mailSent?: boolean; url?: string }> {
  if (!(await isAdminAuthenticated())) return { error: "Nicht angemeldet." };
  return createOffer(bookingId, cleanOfferInput(input));
}

/** Admin: Gesamtpreis live berechnen (Geräte/Extras dazu, Kombi-Vorteil, Positionen). */
export async function quoteOffer(bookingId: string, input: OfferFormInput): Promise<{ error?: string; total?: number; isFromPrice?: boolean }> {
  if (!(await isAdminAuthenticated())) return { error: "Nicht angemeldet." };
  return quoteOfferTotal(bookingId, cleanOfferInput(input));
}

/** Admin: Vorschau der Angebots-Mail (nichts wird gespeichert oder gesendet). */
export async function previewOffer(
  bookingId: string,
  input: OfferFormInput
): Promise<{ error?: string; subject?: string; html?: string; to?: string }> {
  if (!(await isAdminAuthenticated())) return { error: "Nicht angemeldet." };
  return previewOfferMail(bookingId, cleanOfferInput(input));
}

/** Admin: offenes Angebot unverändert noch einmal an die (ggf. korrigierte) E-Mail-Adresse schicken. */
export async function resendOfferAction(bookingId: string): Promise<{ error?: string; mailSent?: boolean; to?: string }> {
  if (!(await isAdminAuthenticated())) return { error: "Nicht angemeldet." };
  return resendOffer(bookingId);
}
