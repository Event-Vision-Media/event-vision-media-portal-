"use client";

import { useEffect, useRef, useState } from "react";
import { drawPen, makeDemo, smooth, type Pt } from "@/components/admin/labor/CaricatureLab";

/**
 * LABOR: Startbildschirm fürs „Gemälde“ (Fernseher hochkant im Goldrahmen), solange niemand gezeichnet wird.
 * Branding, Stift skizziert kleine Motive, QR-Code, zuletzt gezeichnete Bilder, Warteschlange.
 */

// Kleine Skizzen (Koordinaten 0–100), die der Stift im Wechsel zeichnet
const circle = (cx: number, cy: number, r: number, a0 = 0, a1 = Math.PI * 2, n = 40): Pt[] =>
  Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r] as Pt; });
const DOODLES: Pt[][][] = [
  // Gesicht mit Locken
  [
    circle(50, 54, 30),
    [[24, 40], [28, 26], [38, 22], [44, 28], [50, 20], [58, 27], [66, 21], [74, 30], [76, 42]],
    circle(40, 50, 3.5, 0, Math.PI * 2, 16),
    circle(60, 50, 3.5, 0, Math.PI * 2, 16),
    [[49, 54], [46, 62], [51, 63]],
    circle(50, 62, 13, 0.35, Math.PI - 0.35, 24),
  ],
  // Herz
  [Array.from({ length: 61 }, (_, i) => { const t = (i / 60) * Math.PI * 2; return [50 + 2.2 * 16 * Math.sin(t) ** 3, 48 - 2.2 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))] as Pt; })],
  // Kamera
  [
    [[20, 36], [80, 36], [80, 74], [20, 74], [20, 36]],
    [[34, 36], [38, 28], [54, 28], [58, 36]],
    circle(50, 55, 13),
    circle(50, 55, 6, 0, Math.PI * 2, 20),
    [[68, 42], [74, 42]],
  ],
  // Stern
  [Array.from({ length: 11 }, (_, i) => { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 15 : 36; return [50 + Math.cos(a) * r, 52 + Math.sin(a) * r] as Pt; })],
];

const NAMES_DEFAULT = "Sabine, Tom, Lisa";

export function AtelierScreen({ qrSvg }: { qrSvg: string }) {
  const [title, setTitle] = useState("Hochzeit Anna & Tom");
  const [queue, setQueue] = useState(NAMES_DEFAULT);
  const [logo, setLogo] = useState<string | null>(null);
  const [frame, setFrame] = useState(true);
  const [turn, setTurn] = useState<string | null>(null);
  const [thumbs, setThumbs] = useState<string[]>([]);
  const [slide, setSlide] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const screenRef = useRef<HTMLDivElement>(null);

  // „Zuletzt gezeichnet“ – Beispielbilder
  useEffect(() => {
    setThumbs([
      makeDemo(),
      makeDemo({ hair: "#2b2b2b", shirt: "#b8325a", skin: "#e8c2a0", eyes: "#4a3424" }),
      makeDemo({ hair: "#d9a441", shirt: "#2f8f6b", eyes: "#3f6fb3" }),
      makeDemo({ hair: "#8a3b1e", shirt: "#6b4fb3", skin: "#f1d1b5" }),
    ]);
    const iv = setInterval(() => setSlide((n) => n + 1), 3800);
    return () => clearInterval(iv);
  }, []);

  // Stift skizziert im Wechsel kleine Motive
  useEffect(() => {
    const c = canvasRef.current!;
    const ctx = c.getContext("2d")!;
    const S = 600, box = 360, off = (S - box) / 2;
    const map = ([x, y]: Pt): Pt => [off + (x / 100) * box, off + (y / 100) * box];
    const prepared = DOODLES.map((d) => d.map((s) => smooth(s.map(map), 1)).map((s) => {
      const cum = [0];
      for (let k = 1; k < s.length; k++) cum.push(cum[k - 1] + Math.hypot(s[k][0] - s[k - 1][0], s[k][1] - s[k - 1][1]));
      return { s, cum, len: cum[cum.length - 1] || 1 };
    }));
    const ease = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
    let raf = 0, di = 0, t0 = performance.now();
    const draw = (now: number) => {
      const d = prepared[di % prepared.length];
      const total = d.reduce((a, s) => a + s.len, 0);
      const drawMs = 2600 + total * 2.2, holdMs = 1400, fadeMs = 600;
      const t = now - t0;
      ctx.clearRect(0, 0, S, S);
      ctx.save();
      ctx.globalAlpha = t > drawMs + holdMs ? Math.max(0, 1 - (t - drawMs - holdMs) / fadeMs) : 1;
      ctx.strokeStyle = "#1d1517"; ctx.lineCap = "round"; ctx.lineJoin = "round";
      let target = ease(Math.min(1, t / drawMs)) * total, pen: Pt | null = null;
      for (const st of d) {
        if (target <= 0) break;
        const upto = Math.min(st.len, target);
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(st.s[0][0], st.s[0][1]);
        for (let k = 1; k < st.s.length && st.cum[k] <= upto; k++) { ctx.lineTo(st.s[k][0], st.s[k][1]); pen = st.s[k]; }
        ctx.stroke();
        target -= st.len;
      }
      ctx.restore();
      if (t < drawMs && pen) {
        ctx.save(); ctx.translate(pen[0], pen[1]); ctx.scale(0.62, 0.62); drawPen(ctx, 0, 0, 0, -0.62 + Math.sin(now / 380) * 0.05); ctx.restore();
      }
      if (t > drawMs + holdMs + fadeMs) { di++; t0 = now; }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  // „Jemand ist dran“ – nach ein paar Sekunden zurück
  useEffect(() => {
    if (!turn) return;
    const tm = setTimeout(() => setTurn(null), 6500);
    return () => clearTimeout(tm);
  }, [turn]);

  const names = queue.split(",").map((n) => n.trim()).filter(Boolean);
  const shown = thumbs.length ? [0, 1, 2].map((k) => thumbs[(slide + k) % thumbs.length]) : [];

  return (
    <div style={{ padding: "max(16px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) 40px max(16px, env(safe-area-inset-left))", color: "#f3ebe0", fontFamily: "var(--vb-font-ui), system-ui, sans-serif" }}>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <p style={{ margin: 0, fontSize: 11, letterSpacing: ".2em", textTransform: "uppercase", color: "#d9b26a", fontWeight: 700, textAlign: "center" }}>Labor · Startbildschirm fürs Gemälde · <a href="/admin/labor/karikatur" style={{ color: "#d9b26a" }}>zur Live-Karikatur</a></p>

      <div className={frame ? "at-frame" : ""} style={{ width: "min(100%, calc((100dvh - 60px) * 9 / 16))", margin: "12px auto 0" }}>
        <div ref={screenRef} className="at-screen">
          <div className="at-top">
            {logo ? <img src={logo} alt="" className="at-logo" /> : null}
            <div className="at-brand"><span />Event Vision Media<span /></div>
            <div className="at-sub">Live-Atelier</div>
          </div>

          <div className="at-title">{title}</div>
          <h1 className="at-head">Lass dich live zeichnen!</h1>

          <div className="at-sketch">
            <canvas ref={canvasRef} width={600} height={600} />
          </div>

          {shown.length > 0 && (
            <div className="at-gallery">
              <p className="at-label">Zuletzt gezeichnet</p>
              <div className="at-pols">
                {shown.map((src, i) => (
                  <div key={`${slide}-${i}`} className="at-pol" style={{ transform: `rotate(${[-5, 2, 6][i]}deg)` }}>
                    <img src={src} alt="" />
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="at-bottom">
            <div className="at-qr" dangerouslySetInnerHTML={{ __html: qrSvg }} />
            <ol className="at-steps">
              <li><b>1</b>QR-Code scannen</li>
              <li><b>2</b>Selfie machen</li>
              <li><b>3</b>Hier zuschauen!</li>
            </ol>
          </div>
          {names.length > 0 && <div className="at-queue">Als Nächstes: {names.join(" · ")}</div>}

          {turn && (
            <div className="at-turn">
              <p className="at-turn-sm">Gleich wird gezeichnet:</p>
              <p className="at-turn-name">{turn}</p>
              <div className="at-dots"><i /><i /><i /></div>
            </div>
          )}
        </div>
      </div>

      <div style={{ maxWidth: 520, margin: "18px auto 0", display: "grid", gap: 12 }}>
        <label style={{ display: "block" }}>
          <span style={lbl}>Überschrift (Anlass)</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={40} style={field} />
        </label>
        <label style={{ display: "block" }}>
          <span style={lbl}>Warteschlange (Namen, mit Komma getrennt)</span>
          <input value={queue} onChange={(e) => setQueue(e.target.value)} maxLength={80} style={field} />
        </label>
        <label style={{ display: "block" }}>
          <span style={lbl}>Firmenlogo (optional, z. B. für Firmenfeiern)</span>
          <input
            type="file"
            accept="image/*"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return setLogo(null);
              const r = new FileReader();
              r.onload = () => setLogo(String(r.result));
              r.readAsDataURL(f);
            }}
            style={{ ...field, padding: 8 }}
          />
        </label>
        <button type="button" onClick={() => setTurn(names[0] || "Sabine")} style={btnMain}>Vorschau: „Gleich wird gezeichnet …“</button>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button type="button" onClick={() => screenRef.current?.requestFullscreen?.().catch(() => {})} style={btnGhost}>⛶ Vollbild (Fernseher)</button>
          <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14 }}>
            <input type="checkbox" checked={frame} onChange={(e) => setFrame(e.target.checked)} /> Goldrahmen-Vorschau
          </label>
        </div>
        <p style={{ fontSize: 12, color: "#8f7f73", lineHeight: 1.5, margin: 0 }}>
          Prototyp: Bilder, Namen und QR-Code sind Beispiele. Später kommen sie live aus dem Event (VisionBooth).
        </p>
      </div>
    </div>
  );
}

const CSS = `
.at-frame{padding:clamp(10px,3.2%,22px);border-radius:6px;background:linear-gradient(135deg,#f6dc8f,#b8862b 30%,#fbe7a6 50%,#9c6d1f 70%,#e8c46a);
  box-shadow:0 24px 50px rgba(0,0,0,.6),inset 0 0 0 3px rgba(90,60,10,.5),inset 0 0 0 9px rgba(255,236,170,.35)}
.at-screen{container-type:inline-size;position:relative;aspect-ratio:9/16;width:100%;overflow:hidden;color:#2a1d21;
  background:radial-gradient(120% 60% at 50% 0%,#fffaf0 0%,#f6eedf 55%,#efe3cf 100%);
  display:flex;flex-direction:column;align-items:center;padding:5cqw 6cqw 4cqw;box-sizing:border-box;gap:1.6cqw}
.at-screen:fullscreen{width:auto;height:100vh;margin:0 auto}
.at-screen>*{flex-shrink:0}
.at-top{display:flex;flex-direction:column;align-items:center;gap:1cqw}
.at-logo{max-height:9cqw;max-width:50cqw;object-fit:contain;margin-bottom:1cqw}
.at-brand{display:flex;align-items:center;gap:2.4cqw;font:700 2.7cqw/1 var(--vb-font-ui),sans-serif;letter-spacing:.32em;text-transform:uppercase;color:#8a6424}
.at-brand span{width:8cqw;height:1px;background:#b8862b;opacity:.7}
.at-sub{font:600 5cqw/1 var(--vb-font-hand),cursive;color:#b8862b}
.at-title{margin-top:2cqw;font:italic 500 4.6cqw/1.1 var(--vb-font-display),Georgia,serif;color:#5a4048;text-align:center}
.at-head{margin:0;font:700 9cqw/1.02 var(--vb-font-display),Georgia,serif;text-align:center;text-wrap:balance;letter-spacing:-.01em}
.at-sketch{width:54cqw;aspect-ratio:1;background:#fffdf8;box-shadow:0 2cqw 5cqw rgba(60,35,20,.18),0 0 0 .3cqw rgba(160,120,60,.25);transform:rotate(-2.5deg);margin-top:1cqw}
.at-sketch canvas{width:100%;height:100%;display:block}
.at-gallery{display:flex;flex-direction:column;align-items:center;gap:1.4cqw;margin-top:auto}
.at-label{margin:0;font:700 2.4cqw/1 var(--vb-font-ui),sans-serif;letter-spacing:.25em;text-transform:uppercase;color:#9a7f6a}
.at-pols{display:flex;gap:3cqw}
.at-pol{width:16.5cqw;background:#fff;padding:1.2cqw 1.2cqw 3.4cqw;box-shadow:0 1.4cqw 3cqw rgba(60,35,20,.2);animation:atfade .8s ease both}
.at-pol img{width:100%;aspect-ratio:4/5;object-fit:cover;display:block}
@keyframes atfade{from{opacity:0;transform:translateY(2cqw)}to{opacity:1}}
.at-bottom{margin-top:auto;display:flex;align-items:center;gap:5cqw;background:#fff;border-radius:3cqw;padding:3cqw 4cqw;box-shadow:0 1.5cqw 4cqw rgba(60,35,20,.14)}
.at-qr{width:23cqw;flex:none}
.at-qr svg{width:100%;height:auto;display:block}
.at-steps{list-style:none;margin:0;padding:0;display:grid;gap:1.6cqw;font:700 3.6cqw/1.15 var(--vb-font-ui),sans-serif;color:#2a1d21}
.at-steps li{display:flex;align-items:center;gap:2cqw}
.at-steps b{display:inline-flex;align-items:center;justify-content:center;width:6cqw;height:6cqw;border-radius:50%;background:#b8862b;color:#fff;font-size:3.2cqw;flex:none}
.at-queue{font:600 4.2cqw/1.2 var(--vb-font-hand),cursive;color:#6b4f57;text-align:center}
.at-turn{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2cqw;
  background:radial-gradient(120% 70% at 50% 40%,#fffaf0,#efe3cf);animation:atfade .5s ease both}
.at-turn-sm{margin:0;font:700 3.2cqw/1 var(--vb-font-ui),sans-serif;letter-spacing:.28em;text-transform:uppercase;color:#8a6424}
.at-turn-name{margin:0;font:600 20cqw/1 var(--vb-font-hand),cursive;color:#2a1d21}
.at-dots{display:flex;gap:2cqw;margin-top:2cqw}
.at-dots i{width:2.4cqw;height:2.4cqw;border-radius:50%;background:#b8862b;animation:atdot 1.2s infinite ease-in-out}
.at-dots i:nth-child(2){animation-delay:.2s}.at-dots i:nth-child(3){animation-delay:.4s}
@keyframes atdot{0%,100%{opacity:.25;transform:translateY(0)}50%{opacity:1;transform:translateY(-1.4cqw)}}
@media (prefers-reduced-motion:reduce){.at-pol,.at-turn{animation:none}.at-dots i{animation:none;opacity:.7}}
`;

const lbl: React.CSSProperties = { display: "block", fontSize: 12, color: "#cbb9a8", marginBottom: 5, fontWeight: 600 };
const field: React.CSSProperties = { width: "100%", boxSizing: "border-box", padding: "11px 12px", borderRadius: 10, border: "1px solid #4a3a40", background: "#2a1f23", color: "#f3ebe0", fontSize: 16 };
const btnMain: React.CSSProperties = { display: "block", textAlign: "center", cursor: "pointer", padding: "15px 18px", borderRadius: 999, fontWeight: 800, fontSize: 16, color: "#2a1b10", border: 0, background: "linear-gradient(180deg,#ffe39a,#f2c25b 55%,#b8862b)", boxShadow: "0 5px 0 #7a5418" };
const btnGhost: React.CSSProperties = { padding: "12px 16px", borderRadius: 999, border: "1px solid #5a4a50", background: "transparent", color: "#f3ebe0", fontWeight: 700, fontSize: 15, cursor: "pointer" };
