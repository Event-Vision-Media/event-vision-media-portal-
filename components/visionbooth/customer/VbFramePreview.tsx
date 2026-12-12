"use client";

import { useEffect, useRef, useState } from "react";
import { drawFrame, FRAME_H, FRAME_W, loadVbFonts, onArtReady, type VbFonts } from "@/components/visionbooth/frame";
import { samplePhoto } from "@/components/admin/visionbooth/VbDesignPicker";

/** Kleine Vorschau des eigenen Foto-Rahmens (Beispielfoto ohne echte Personen) – oben im Kundenbereich. */
export function VbFramePreview({ template, text, subtext, accent, logoUrl, className = "" }: { template: string; text: string; subtext?: string; accent: string; logoUrl?: string | null; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const photo = useRef<HTMLCanvasElement | null>(null);
  const [fonts, setFonts] = useState<VbFonts | undefined>();
  const [tick, setTick] = useState(0);
  const [logo, setLogo] = useState<HTMLImageElement | null>(null);

  useEffect(() => {
    photo.current = samplePhoto();
    loadVbFonts(ref.current?.parentElement ?? null).then(setFonts);
    return onArtReady(() => setTick((n) => n + 1));
  }, []);

  useEffect(() => {
    if (!logoUrl) return setLogo(null);
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => setLogo(img);
    img.src = logoUrl;
  }, [logoUrl]);

  useEffect(() => {
    const c = ref.current;
    if (!c || !photo.current) return;
    drawFrame(c.getContext("2d")!, photo.current, 1200, 1500, { template, text: text || "Anna & Max", subtext: subtext ?? "", accent: /^#[0-9a-f]{6}$/i.test(accent) ? accent : "#c4933f", logo, fonts });
  }, [template, text, subtext, accent, logo, fonts, tick]);

  return (
    <div className={className}>
      <canvas ref={ref} width={FRAME_W} height={FRAME_H} className="block w-full rounded-xl shadow-[0_24px_50px_-24px_rgba(0,0,0,0.9)]" aria-label="Vorschau eures Foto-Rahmens" />
    </div>
  );
}
