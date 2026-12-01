import QRCode from "qrcode";
import { PrintButton } from "@/components/admin/visionbooth/PrintButton";
import { PosterScale } from "@/components/visionbooth/PosterScale";
import { vbFontVars } from "@/components/visionbooth/fonts";

const UI = "var(--vb-font-ui), system-ui, sans-serif";
const HAND = "var(--vb-font-hand), cursive";
const VELVET = "#22122b";
const GOLD = "#f2c25b";
const CREAM = "#fbf5ea";
const SEGMENTS = ["#e8566f", "#f2c25b", "#2fb5a5", "#8f63d6", "#f08a4b", "#4b9fe0"];

/** Kleines Glücksrad als Deko (SVG) */
function MiniWheel() {
  const r = 46, c = 50;
  const arc = (i: number) => {
    const a0 = ((i * 60 - 90) * Math.PI) / 180, a1 = (((i + 1) * 60 - 90) * Math.PI) / 180;
    return `M${c},${c} L${c + r * Math.cos(a0)},${c + r * Math.sin(a0)} A${r},${r} 0 0 1 ${c + r * Math.cos(a1)},${c + r * Math.sin(a1)} Z`;
  };
  return (
    <svg viewBox="0 0 100 100" className="h-[30mm] w-[30mm]" aria-hidden>
      <circle cx={c} cy={c} r={49.5} fill={GOLD} />
      {SEGMENTS.map((col, i) => <path key={i} d={arc(i)} fill={col} />)}
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i * 30 * Math.PI) / 180;
        return <circle key={i} cx={c + 48 * Math.cos(a)} cy={c + 48 * Math.sin(a)} r={1.6} fill="#fff4c9" />;
      })}
      <circle cx={c} cy={c} r={11} fill="#141016" stroke={GOLD} strokeWidth={2.5} />
      <circle cx={c} cy={c} r={5.5} fill="#2b3a6b" />
      <path d="M44,0 L56,0 L50,11 Z" fill="#fff7dc" />
    </svg>
  );
}

/** Druckvorlage A5 hoch: Aufsteller neben Fotobox/Fotospiegel mit QR-Code zum Foto-Spiel. */
export async function PhotoGameCard({ title, url, backHref, backLabel }: { title: string; url: string; backHref: string; backLabel: string }) {
  const qrSvg = await QRCode.toString(url, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#1b1218", light: "#ffffff" } });
  const step = (n: number, text: string) => (
    <li className="flex items-center gap-[3mm] text-left">
      <span className="flex h-[8mm] w-[8mm] flex-none items-center justify-center rounded-full text-[12pt] font-extrabold" style={{ background: GOLD, color: VELVET }}>{n}</span>
      <span>{text}</span>
    </li>
  );

  return (
    <div className={`${vbFontVars} min-h-screen bg-anthracite-100 py-6 sm:py-8 print:bg-white print:py-0`}>
      <style dangerouslySetInnerHTML={{ __html: "@page { size: A5 portrait; margin: 0 } @media print { html, body { background: #fff } }" }} />
      <div className="mx-auto mb-5 max-w-[148mm] px-3 print:hidden">
        <a href={backHref} className="text-sm font-medium text-anthracite-500 hover:text-anthracite-800">← {backLabel}</a>
        <div className="mt-3 rounded-3xl bg-white p-5 shadow-card">
          <p className="text-[11px] font-semibold uppercase tracking-[0.25em] text-anthracite-400">Format A5 · Foto-Spiel</p>
          <h1 className="mt-1 font-serif text-2xl font-semibold text-anthracite-800">Aufsteller für die Fotobox</h1>
          <ul className="mt-3 space-y-1.5 text-sm text-anthracite-600">
            <li>✓ Im Druckdialog „Ränder: keine“ und „Hintergrundgrafiken“ einschalten</li>
            <li>✓ Oder als PDF sichern und im Copyshop drucken lassen</li>
            <li>✓ Tipp: Auf festes Papier drucken und in einen A5-Bilderrahmen neben die Fotobox stellen</li>
          </ul>
          <div className="mt-4 [&>button]:w-full sm:[&>button]:w-auto">
            <PrintButton />
          </div>
        </div>
        <p className="mt-4 text-center text-xs text-anthracite-400">Vorschau – am Handy verkleinert, gedruckt exakt A5</p>
      </div>
      <PosterScale>
        <section
          className="mx-auto flex h-[210mm] w-[148mm] flex-col items-center justify-between px-[13mm] py-[12mm] text-center shadow-card print:shadow-none"
          style={{ WebkitPrintColorAdjust: "exact", printColorAdjust: "exact", background: `radial-gradient(120% 70% at 50% 35%, #4a2257 0%, ${VELVET} 65%)`, border: `2.5mm solid ${GOLD}`, boxSizing: "border-box", color: CREAM, fontFamily: UI }}
        >
          <div>
            <p className="text-[9pt] font-bold uppercase tracking-[0.35em]" style={{ color: GOLD }}>Foto-Spiel</p>
            <p className="mt-[3mm] text-[22pt] font-extrabold leading-tight">{title}</p>
          </div>

          <div className="flex flex-col items-center">
            <MiniWheel />
            <p className="mt-[3mm] text-[24pt] leading-none" style={{ fontFamily: HAND, color: GOLD }}>Dreh am Glücksrad!</p>
            <ol className="mx-auto mt-[4mm] grid max-w-[100mm] gap-[2.2mm] text-[11pt] font-semibold">
              {step(1, "QR-Code mit der Handykamera scannen")}
              {step(2, "Am Glücksrad drehen")}
              {step(3, "Foto-Aufgabe umsetzen – und abdrücken!")}
            </ol>
          </div>

          <div>
            <div className="mx-auto w-[42mm] rounded-[3mm] bg-white p-[3mm]" dangerouslySetInnerHTML={{ __html: qrSvg }} />
            <p className="mt-[3.5mm] text-[7pt] uppercase tracking-[0.25em]" style={{ color: "#c9b5cf" }}>Event Vision Media</p>
          </div>
        </section>
      </PosterScale>
    </div>
  );
}
