import type { Metadata, Viewport } from "next";
import { createAdminClient } from "@/lib/supabase/admin";
import { PhotoWheel } from "@/components/PhotoWheel";
import { vbFontVars } from "@/components/visionbooth/fonts";
import { photoGameCategories, photoGameTitle } from "@/lib/photo-game";
import { bookedExtraNamesFor } from "@/lib/guestbook-game-server";
import { photoGameAccess, photoGameConfig, type PhotoGameRow } from "@/lib/photo-game-server";
import type { Booking } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Foto-Spiel – dreh am Glücksrad", robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: "#22122b", width: "device-width", initialScale: 1, viewportFit: "cover" };

const PAGE_BG = "radial-gradient(120% 70% at 50% 38%, #4a2257 0%, #22122b 62%) fixed, #22122b";

/** Öffentliche Spielseite für die Gäste (QR-Code neben Fotobox/Fotospiegel) – ohne Anmeldung, ohne Gästedaten. */
export default async function PhotoGamePage(props: { params: Promise<{ token: string }> }) {
  const { token } = await props.params;
  const supabase = createAdminClient();
  const { data: game } = /^[A-Za-z0-9_-]{8,40}$/.test(token) ? await supabase.from("photo_games").select("*").eq("token", token).maybeSingle() : { data: null };
  const { data: booking } = game
    ? await supabase.from("bookings").select("id, product_type, inquiry_items").eq("id", (game as PhotoGameRow).booking_id).maybeSingle()
    : { data: null };
  const active = game && booking ? photoGameAccess(booking as Booking, await bookedExtraNamesFor(booking.id), game as PhotoGameRow).active : false;
  const config = game ? photoGameConfig(game as PhotoGameRow) : null;

  return (
    <div className={vbFontVars} style={{ minHeight: "100dvh", background: PAGE_BG, paddingLeft: "max(16px, env(safe-area-inset-left))", paddingRight: "max(16px, env(safe-area-inset-right))" }}>
      <main style={{ maxWidth: 520, margin: "0 auto", paddingTop: "max(18px, env(safe-area-inset-top))", paddingBottom: "max(28px, env(safe-area-inset-bottom))" }}>
        {active && config ? (
          <PhotoWheel title={photoGameTitle(config)} categories={photoGameCategories(config)} spinUrl={`/api/f/${encodeURIComponent(token)}/spin`} />
        ) : (
          <div style={{ color: "#fbf5ea", fontFamily: "var(--vb-font-ui), system-ui, sans-serif", textAlign: "center", paddingTop: "18vh" }}>
            <p style={{ fontWeight: 800, fontSize: 28, margin: 0 }}>Foto-Spiel</p>
            <p style={{ color: "#c9b5cf", marginTop: 12, lineHeight: 1.5 }}>
              Dieses Foto-Spiel ist gerade nicht aktiv.
              <br />
              Einfach vor die Fotobox stellen und lächeln!
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
