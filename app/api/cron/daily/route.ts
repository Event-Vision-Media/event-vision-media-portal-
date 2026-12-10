import { NextResponse, type NextRequest } from "next/server";
import { runJourneyMails } from "@/lib/journey-mails";
import { cleanupVbPhotos } from "@/lib/visionbooth";
import { runVbReminders } from "@/lib/visionbooth-reminders";
import { checkVbOrders } from "@/lib/visionbooth-shop";
import { runOfferJobs } from "@/lib/offers";
import { cleanupExpiredGalleries } from "@/lib/event-gallery-server";

export const dynamic = "force-dynamic";

/**
 * Täglicher Automatik-Lauf (Vercel Cron, siehe vercel.json):
 * Erinnerungen vor dem Event + Galerie/Bewertungs-Mails danach,
 * außerdem: VisionBooth-Fotos nach Ablauf der Löschfrist entfernen und Erinnerungen
 * an Gastgeber (vor dem Event, Tag danach, vor der Löschung) schicken.
 * Angebote: Erinnerung nach 3 Tagen, Ablauf nach der Gültigkeit.
 *
 * Vercel schickt automatisch "Authorization: Bearer $CRON_SECRET".
 * Lokal zum Testen: /api/cron/daily?dry=1 (listet nur, verschickt nichts).
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const isDev = process.env.NODE_ENV === "development";
  const authorized = secret ? req.headers.get("authorization") === `Bearer ${secret}` : isDev;
  if (!authorized) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  const dryRun = req.nextUrl.searchParams.get("dry") === "1";
  const result = await runJourneyMails(dryRun);
  const visionbooth = await cleanupVbPhotos(dryRun).catch((e) => {
    console.error("VisionBooth-Löschung fehlgeschlagen:", e);
    return [];
  });
  const visionboothMails = await runVbReminders(dryRun).catch((e) => {
    console.error("VisionBooth-Erinnerungen fehlgeschlagen:", e);
    return [];
  });
  // Bezahlte VisionBooth-Bestellungen mit Problem → Sammel-Warnung an dich
  const visionboothOrders = await checkVbOrders(dryRun).catch((e) => {
    console.error("VisionBooth-Bestellcheck fehlgeschlagen:", e);
    return { problems: [], mailed: false };
  });
  const offers = await runOfferJobs(dryRun);
  // Online-Galerien nach Ablauf (+1 Tag) samt Videos löschen
  const galleries = await cleanupExpiredGalleries(dryRun).catch((e) => {
    console.error("Galerie-Löschung fehlgeschlagen:", e);
    return [];
  });
  return NextResponse.json({ ok: true, dryRun, ...result, ...offers, visionbooth, visionboothMails, visionboothOrders, galleries });
}
