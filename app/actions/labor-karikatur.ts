"use server";

import { isAdminAuthenticated } from "@/lib/require-admin";
import { pollFal } from "@/lib/visionbooth-ai";

// LABOR (nur Admin): Test „Live-Karikatur“ – eigene Prompts, unabhängig von den VisionBooth-Stilen.
// Nichts wird gespeichert; fal behält Foto und Ergebnis nicht (Store-IO aus, CDN-Löschung nach 1 Stunde).

const NB2 = "fal-ai/nano-banana-2/edit";

const KEEP =
  "The caricature must stay instantly recognizable as the same person(s): same face shape, eyes, eyebrows, nose, mouth, smile, hairstyle and hair color, beard, glasses, skin tone, age and clothing colors. Keep the same number of people. Remove any phone or object held in a hand. ";

const LINES =
  "Keep the upper left and upper right corners of the image empty (plain white paper). " +
  "Drawing technique: confident, clean, continuous black ink outlines of even thickness (like a felt-tip pen), every shape closed with a clear contour, " +
  "no hatching, no cross-hatching, no pencil shading, no gradients in the lines. Plain white paper background, nothing else in the background. " +
  "Do not add any text, letters, names, signatures, logos or watermarks.";

const LAB_STYLES = {
  airbrush: {
    label: "Airbrush-Karikatur",
    prompt:
      "Turn this photo into a professional live-event caricature in airbrush and marker style, as drawn by a caricature artist at a wedding: " +
      "bust portrait (head, shoulders and upper body), noticeably enlarged head on a slimmer body, friendly and flattering exaggeration of the most characteristic features " +
      "(smile, hair, eyes), never mean. " + KEEP +
      "Style: bold, clean, confident black ink outlines around every shape (face, hair, eyes, nose, mouth, ears, clothes), vibrant colors with soft airbrush shading and small white highlights. " +
      "Behind the person a loose, colorful paint splash (one warm color) with a few drips. The person is centered and fills about three quarters of the image height; " +
      "everything else is plain white paper. Keep the upper left and upper right corners completely empty (plain white) – leave room there. " +
      "Do not add any text, letters, speech bubbles, names, signatures, logos or watermarks.",
  },
  charmant: {
    label: "Charmante Karikatur",
    prompt:
      "Turn this photo into a charming hand-drawn caricature by a professional live event caricature artist: noticeably enlarged head on a small cartoon body, " +
      "friendly and flattering exaggeration of the most characteristic features (big smile, hair, eyes), never mean or unflattering. " +
      KEEP + "Colors: simple flat watercolor fills inside the lines, warm and cheerful. " + LINES,
  },
  skizze: {
    label: "Porträt-Skizze",
    prompt:
      "Turn this photo into an elegant hand-drawn portrait sketch by a street artist in Montmartre: realistic proportions with only a very light, flattering exaggeration, " +
      "head and shoulders. " + KEEP + "Colors: light, loose watercolor wash in soft tones. " + LINES,
  },
  comic: {
    label: "Comic-Figur",
    prompt:
      "Turn this photo into a fun comic character drawing: big expressive head, small body in a happy dynamic pose, playful and flattering. " +
      KEEP + "Colors: bright flat comic colors inside the lines. " + LINES,
  },
} as const;

type LabStyle = keyof typeof LAB_STYLES;

export async function startLabCaricature(style: string, imageDataUri: string): Promise<{ statusUrl?: string; responseUrl?: string; error?: string }> {
  if (!(await isAdminAuthenticated())) return { error: "Nicht angemeldet." };
  const s = LAB_STYLES[style as LabStyle];
  if (!s) return { error: "Unbekannter Stil." };
  if (!/^data:image\/(jpeg|png|webp);base64,/.test(imageDataUri) || imageDataUri.length > 6_000_000) return { error: "Bild fehlt oder ist zu groß." };
  const key = process.env.FAL_KEY;
  if (!key) return { error: "FAL_KEY fehlt." };
  const res = await fetch(`https://queue.fal.run/${NB2}`, {
    method: "POST",
    headers: {
      Authorization: `Key ${key}`,
      "Content-Type": "application/json",
      "X-Fal-Store-IO": "0",
      "X-Fal-Object-Lifecycle-Preference": JSON.stringify({ expiration_duration_seconds: 3600 }),
    },
    body: JSON.stringify({ prompt: s.prompt, image_urls: [imageDataUri], num_images: 1, output_format: "jpeg", aspect_ratio: "4:5", resolution: "1K" }),
    cache: "no-store",
  });
  if (!res.ok) return { error: `KI-Dienst: ${res.status} ${(await res.text()).slice(0, 160)}` };
  const data = (await res.json()) as { status_url: string; response_url: string };
  return { statusUrl: data.status_url, responseUrl: data.response_url };
}

/** Status abfragen; fertig → Bild als Data-URL (über unseren Server, damit der Browser es auf dem Canvas auswerten darf). */
export async function pollLabCaricature(statusUrl: string, responseUrl: string): Promise<{ done?: boolean; image?: string; error?: string }> {
  if (!(await isAdminAuthenticated())) return { error: "Nicht angemeldet." };
  if (!/^https:\/\/queue\.fal\.run\//.test(statusUrl) || !/^https:\/\/queue\.fal\.run\//.test(responseUrl)) return { error: "Ungültiger Auftrag." };
  const r = await pollFal(statusUrl, responseUrl);
  if ("error" in r) return { error: r.error };
  if (!r.done) return { done: false };
  const img = await fetch(r.url, { cache: "no-store" });
  if (!img.ok) return { error: `Bild nicht abrufbar (${img.status})` };
  const buf = Buffer.from(await img.arrayBuffer());
  return { done: true, image: `data:${img.headers.get("content-type") || "image/jpeg"};base64,${buf.toString("base64")}` };
}
