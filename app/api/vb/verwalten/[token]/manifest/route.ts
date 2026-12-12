import { NextResponse } from "next/server";
import { loadVbEventByToken } from "@/lib/visionbooth";

export const dynamic = "force-dynamic";

/** App-Steckbrief (Web-App-Manifest) für den Kundenbereich – Name des Events unter dem App-Symbol. */
export async function GET(_req: Request, props: { params: Promise<{ token: string }> }) {
  const params = await props.params;
  const event = await loadVbEventByToken(params.token);
  if (!event) return NextResponse.json({ error: "nicht gefunden" }, { status: 404 });
  const name = (event.frame_text || event.title).slice(0, 40);
  const start = `/vb/verwalten/${params.token}`;
  return NextResponse.json(
    {
      id: start,
      name: `${name} – Gastgeber`,
      short_name: "Gastgeber",
      description: "Euer Gastgeber-Bereich: gestalten, QR-Code, Galerie und Spiele.",
      start_url: start,
      scope: start,
      display: "standalone",
      orientation: "portrait",
      background_color: "#0a0a0c",
      theme_color: "#0a0a0c",
      icons: [
        { src: "/visionbooth/icon-host-192.png", sizes: "192x192", type: "image/png" },
        { src: "/visionbooth/icon-host-512.png", sizes: "512x512", type: "image/png" },
        { src: "/visionbooth/icon-host-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    { headers: { "content-type": "application/manifest+json", "cache-control": "no-store" } }
  );
}
