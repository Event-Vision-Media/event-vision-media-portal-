import type { Metadata, Viewport } from "next";
import { VbLogo } from "@/components/visionbooth/VbLogo";
import { VB_DEMO_SLUG, loadVbEvent, toGuestEvent, vbClosedReason, vbProbeKey } from "@/lib/visionbooth";
import { vbTryBookingId } from "@/lib/vb-upsell";
import { createAdminClient } from "@/lib/supabase/admin";
import { getOccasion, getPlan, guessOccasion } from "@/components/visionbooth/packages";
import { getTemplate } from "@/components/visionbooth/templates";
import { activeVbPromo, vbEuro, vbPrice } from "@/lib/vb-promo";
import { logActivity } from "@/lib/activity-log";
import { GuestBooth } from "@/components/visionbooth/GuestBooth";

export const dynamic = "force-dynamic";

export async function generateMetadata(props: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await props.params;
  return {
    title: "VisionBooth – Fotobox im Browser",
    robots: { index: false, follow: false },
    // „Als App speichern“: eigenes Manifest je Event, iPhone-Symbol und Vollbild
    manifest: `/api/vb/${slug.toLowerCase()}/manifest`,
    appleWebApp: { capable: true, title: "Fotobox", statusBarStyle: "black-translucent" },
    icons: { apple: "/visionbooth/apple-touch-icon.png" },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#0d0d0f",
  viewportFit: "cover",
};

export default async function VisionBoothGuestPage(props: { params: Promise<{ slug: string }>; searchParams: Promise<{ probe?: string; kunde?: string }> }) {
  const params = await props.params;
  const sp = await props.searchParams;
  const event = await loadVbEvent(params.slug.toLowerCase());
  // Probefoto für den Gastgeber (Link aus dem Kundenbereich): schon vor dem Event, ohne Speichern und ohne KI
  const probe = Boolean(event && sp.probe && sp.probe === vbProbeKey(event.manage_token) && event.status !== "entwurf" && !event.photos_deleted_at);
  const closed = event ? (probe ? null : vbClosedReason(event)) : "Diese Fotobox gibt es nicht. Bitte prüfe den QR-Code.";

  if (!event || closed) {
    return (
      <main className="flex min-h-[100dvh] flex-col items-center justify-center bg-[#0d0d0f] px-6 text-center text-white">
        <VbLogo variant="logo" height={110} />
        <p className="mt-4 max-w-xs text-sm text-white/70">{closed}</p>
        {event && event.gallery_enabled && !event.photos_deleted_at && closed?.includes("beendet") && (
          <a href={`/vb/${event.slug}/galerie`} className="mt-6 rounded-full px-7 py-3.5 text-[15px] font-bold text-[#0d0d0f]" style={{ background: "linear-gradient(180deg,#e9c987,#c99a4a)" }}>
            📸 Alle Fotos in der Galerie ansehen
          </a>
        )}
      </main>
    );
  }

  const guest = await toGuestEvent(event);

  // Kundenportal „Am eigenen Handy ausprobieren“: Live-Demo mit Rahmen und Namen der Buchung,
  // ohne Galerie und ohne Spiele – unten ein Knopf zurück zum Angebot
  const tryId = event.slug === VB_DEMO_SLUG ? vbTryBookingId(sp.kunde) : null;
  if (tryId) {
    const { data: b } = await createAdminClient()
      .from("bookings")
      .select("id, occasion, company, couple_names, customer_name, customer_type")
      .eq("id", tryId)
      .maybeSingle();
    if (b) {
      const firma = b.customer_type === "business" || Boolean(b.company);
      const tpl = getTemplate(getOccasion(guessOccasion(b.occasion, firma)).template);
      const list = firma ? 299 : 129;
      const promo = activeVbPromo();
      const price = promo ? vbPrice(firma ? 149 : 59) : firma ? 149 : 59;
      const portal = (process.env.PORTAL_URL || "").replace(/\/$/, "");
      // Für dich im Admin-Verlauf (höchstens ein Eintrag je 6 Stunden)
      const since = new Date(Date.now() - 6 * 3600_000).toISOString();
      const { count } = await createAdminClient().from("activity_log").select("id", { count: "exact", head: true }).eq("booking_id", b.id).eq("event_type", "vb_ausprobiert").gte("created_at", since);
      if (!count) await logActivity(b.id, "vb_ausprobiert", "📸 Kunde hat die VisionBooth (KI-Fotobox) am eigenen Handy ausprobiert");
      return (
        <GuestBooth
          event={{
            ...guest,
            frameText: b.company || b.couple_names || b.customer_name || guest.frameText,
            subtext: b.occasion || "",
            template: tpl.id,
            accent: tpl.accent,
            logoUrl: null,
            galleryEnabled: false,
            challenges: [],
            leads: null,
            reveal: null,
            wheel: null,
            guestbook: false,
            tryout: { backUrl: `${portal}/dashboard?vb=buchen#visionbooth`, price: vbEuro(price), list: vbEuro(promo ? (firma ? 149 : 59) : list) },
          }}
        />
      );
    }
  }

  if (probe) return <GuestBooth event={{ ...guest, aiStyles: [], galleryEnabled: false, leads: null, challenges: [], reveal: null, probe: true }} />;
  // Öffentliche Live-Demo: Buchen-Knopf, damit Begeisterte nicht in einer Sackgasse landen
  const demoBook = event.slug === VB_DEMO_SLUG ? { href: "/vb/buchen", price: vbEuro(vbPrice(getPlan("party").price)) } : undefined;
  return <GuestBooth event={demoBook ? { ...guest, demoBook } : guest} />;
}
