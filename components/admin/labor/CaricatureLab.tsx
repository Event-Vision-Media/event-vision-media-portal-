"use client";

import { useEffect, useRef, useState } from "react";
import { pollLabCaricature, startLabCaricature } from "@/app/actions/labor-karikatur";

/**
 * LABOR: Live-Karikatur. Foto → KI-Karikatur (fal) → Linien werden im Browser in Striche zerlegt
 * (Schwelle → Verdünnung → Pfade) und wie von Hand gezeichnet, danach fließt die Farbe hinein
 * und der Name erscheint als Signatur. Alles läuft auf dem Handy, nichts wird gespeichert.
 */

const STYLES = [
  { id: "charmant", label: "Charmante Karikatur" },
  { id: "skizze", label: "Porträt-Skizze" },
  { id: "comic", label: "Comic-Figur" },
];

const TW = 400; // Auflösung fürs Zerlegen in Striche (4:5)
const TH = 500;
const OW = 800; // Ausgabe-Auflösung des Gemäldes
const OH = 1000;
const PAPER = "#fbf7ef";
const INK = "#1d1517";

type Pt = [number, number];
type Stroke = Pt[];

// ---------- Linien → Striche ----------
function inkMask(img: HTMLImageElement, threshold: number): Uint8Array {
  const c = document.createElement("canvas");
  c.width = TW;
  c.height = TH;
  const x = c.getContext("2d", { willReadFrequently: true })!;
  x.fillStyle = "#fff";
  x.fillRect(0, 0, TW, TH);
  x.drawImage(img, 0, 0, TW, TH);
  const d = x.getImageData(0, 0, TW, TH).data;
  const m = new Uint8Array(TW * TH);
  for (let i = 0; i < TW * TH; i++) {
    const l = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    m[i] = l < threshold ? 1 : 0;
  }
  // Rand frei lassen
  for (let xx = 0; xx < TW; xx++) { m[xx] = 0; m[(TH - 1) * TW + xx] = 0; }
  for (let yy = 0; yy < TH; yy++) { m[yy * TW] = 0; m[yy * TW + TW - 1] = 0; }
  return m;
}

/** Zhang-Suen-Verdünnung: dicke Linien → 1 Pixel breite Mittellinien */
function thin(m: Uint8Array): Uint8Array {
  const w = TW, h = TH;
  const del: number[] = [];
  let changed = true, iter = 0;
  while (changed && iter < 40) {
    changed = false;
    iter++;
    for (let pass = 0; pass < 2; pass++) {
      del.length = 0;
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const i = y * w + x;
          if (!m[i]) continue;
          const p2 = m[i - w], p3 = m[i - w + 1], p4 = m[i + 1], p5 = m[i + w + 1], p6 = m[i + w], p7 = m[i + w - 1], p8 = m[i - 1], p9 = m[i - w - 1];
          const b = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
          if (b < 2 || b > 6) continue;
          const a = (+(!p2 && p3)) + (+(!p3 && p4)) + (+(!p4 && p5)) + (+(!p5 && p6)) + (+(!p6 && p7)) + (+(!p7 && p8)) + (+(!p8 && p9)) + (+(!p9 && p2));
          if (a !== 1) continue;
          if (pass === 0 ? p2 * p4 * p6 === 0 && p4 * p6 * p8 === 0 : p2 * p4 * p8 === 0 && p2 * p6 * p8 === 0) del.push(i);
        }
      }
      if (del.length) changed = true;
      for (const i of del) m[i] = 0;
    }
  }
  return m;
}

const NB = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]];

function trace(sk: Uint8Array): Stroke[] {
  const w = TW, h = TH;
  const seen = new Uint8Array(w * h);
  const deg = (x: number, y: number) => {
    let n = 0;
    for (const [dx, dy] of NB) if (sk[(y + dy) * w + x + dx]) n++;
    return n;
  };
  const walk = (sx: number, sy: number): Stroke => {
    const s: Stroke = [[sx, sy]];
    seen[sy * w + sx] = 1;
    let x = sx, y = sy;
    for (;;) {
      let nx = -1, ny = -1;
      for (const [dx, dy] of NB) {
        const j = (y + dy) * w + x + dx;
        if (sk[j] && !seen[j]) { nx = x + dx; ny = y + dy; break; }
      }
      if (nx < 0) break;
      seen[ny * w + nx] = 1;
      s.push([nx, ny]);
      x = nx; y = ny;
    }
    return s;
  };
  const out: Stroke[] = [];
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (!sk[i] || seen[i]) continue;
        if (pass === 0 && deg(x, y) !== 1) continue; // erst von Linien-Enden aus, dann geschlossene Formen
        const s = walk(x, y);
        if (s.length >= 5) out.push(s);
      }
    }
  }
  // Glätten: jeden 2. Punkt behalten
  return out.map((s) => s.filter((_, k) => k % 2 === 0 || k === s.length - 1));
}

/** Reihenfolge wie ein Zeichner: lange Konturen zuerst, dann immer der nächstgelegene Strich */
function order(strokes: Stroke[]): Stroke[] {
  if (!strokes.length) return [];
  const rest = [...strokes].sort((a, b) => b.length - a.length);
  const big = rest.splice(0, Math.min(6, rest.length));
  const res: Stroke[] = [...big];
  let [px, py] = res[res.length - 1][res[res.length - 1].length - 1];
  while (rest.length) {
    let best = 0, bestD = Infinity, rev = false;
    for (let i = 0; i < rest.length; i++) {
      const s = rest[i], a = s[0], b = s[s.length - 1];
      const da = (a[0] - px) ** 2 + (a[1] - py) ** 2, db = (b[0] - px) ** 2 + (b[1] - py) ** 2;
      if (da < bestD) { bestD = da; best = i; rev = false; }
      if (db < bestD) { bestD = db; best = i; rev = true; }
    }
    const s = rest.splice(best, 1)[0];
    if (rev) s.reverse();
    res.push(s);
    [px, py] = s[s.length - 1];
  }
  return res;
}

/** Eingebaute Beispielzeichnung (Karikatur-Look), um die Animation ohne KI zu testen */
function makeDemo(): string {
  const c = document.createElement("canvas");
  c.width = OW; c.height = OH;
  const x = c.getContext("2d")!;
  x.fillStyle = "#fff"; x.fillRect(0, 0, OW, OH);
  const shape = (fill: string, path: () => void) => { x.beginPath(); path(); x.fillStyle = fill; x.fill(); x.lineWidth = 9; x.strokeStyle = "#111"; x.lineJoin = "round"; x.stroke(); };
  // Körper
  shape("#2f6fb3", () => { x.moveTo(250, 1000); x.quadraticCurveTo(260, 760, 400, 740); x.quadraticCurveTo(540, 760, 550, 1000); });
  shape("#f4d9c2", () => { x.moveTo(360, 700); x.lineTo(360, 770); x.quadraticCurveTo(400, 800, 440, 770); x.lineTo(440, 700); });
  // Ohren
  shape("#f2cfb4", () => x.ellipse(205, 450, 38, 60, -0.2, 0, Math.PI * 2));
  shape("#f2cfb4", () => x.ellipse(595, 450, 38, 60, 0.2, 0, Math.PI * 2));
  // Kopf (groß, Karikatur)
  shape("#f6dcc6", () => x.ellipse(400, 430, 200, 270, 0, 0, Math.PI * 2));
  // Haare
  shape("#6b4423", () => { x.moveTo(205, 380); x.bezierCurveTo(180, 160, 330, 110, 420, 150); x.bezierCurveTo(520, 110, 640, 200, 598, 390); x.bezierCurveTo(560, 270, 470, 250, 400, 280); x.bezierCurveTo(320, 250, 250, 290, 205, 380); });
  // Augen
  for (const ex of [325, 475]) {
    shape("#fff", () => x.ellipse(ex, 420, 46, 34, 0, 0, Math.PI * 2));
    shape("#3b7a57", () => x.arc(ex + 4, 424, 17, 0, Math.PI * 2));
    x.beginPath(); x.moveTo(ex - 50, 365); x.quadraticCurveTo(ex, 340, ex + 48, 362); x.lineWidth = 10; x.stroke();
  }
  // Nase
  x.beginPath(); x.moveTo(400, 445); x.quadraticCurveTo(370, 530, 395, 545); x.quadraticCurveTo(420, 552, 432, 536); x.lineWidth = 8; x.stroke();
  // Großes Lächeln
  shape("#c94b5b", () => { x.moveTo(300, 585); x.quadraticCurveTo(400, 700, 500, 585); x.quadraticCurveTo(400, 620, 300, 585); });
  shape("#fff", () => { x.moveTo(318, 592); x.quadraticCurveTo(400, 630, 482, 592); x.quadraticCurveTo(400, 640, 318, 592); });
  // Wangen
  x.fillStyle = "rgba(230,120,120,.35)"; x.beginPath(); x.arc(285, 530, 34, 0, Math.PI * 2); x.arc(515, 530, 34, 0, Math.PI * 2); x.fill();
  return c.toDataURL("image/png");
}

// ---------- Komponente ----------
export function CaricatureLab() {
  const [style, setStyle] = useState("charmant");
  const [name, setName] = useState("Dustin");
  const [skipAi, setSkipAi] = useState(false);
  const [phase, setPhase] = useState<"idle" | "ki" | "zerlegen" | "zeichnen" | "fertig">("idle");
  const [msg, setMsg] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(25);
  const [threshold, setThreshold] = useState(80);
  const [frame, setFrame] = useState(true);
  const [stats, setStats] = useState<string | null>(null);
  const [kiSec, setKiSec] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const rafRef = useRef(0);

  // Papier-Struktur einmal erzeugen
  const paperRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const c = document.createElement("canvas");
    c.width = OW; c.height = OH;
    const x = c.getContext("2d")!;
    x.fillStyle = PAPER; x.fillRect(0, 0, OW, OH);
    const d = x.getImageData(0, 0, OW, OH);
    for (let i = 0; i < d.data.length; i += 4) {
      const n = (Math.random() - 0.5) * 10;
      d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n;
    }
    x.putImageData(d, 0, 0);
    paperRef.current = c;
    drawIdle();
    return () => cancelAnimationFrame(rafRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function drawIdle() {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx || !paperRef.current) return;
    ctx.drawImage(paperRef.current, 0, 0);
    ctx.fillStyle = "#b9ab98";
    ctx.font = `600 44px ${handFont()}`;
    ctx.textAlign = "center";
    ctx.fillText("Hier entsteht gleich", OW / 2, OH / 2 - 20);
    ctx.fillText("dein Porträt …", OW / 2, OH / 2 + 40);
  }

  function handFont() {
    const fam = canvasRef.current ? getComputedStyle(canvasRef.current).getPropertyValue("--vb-font-hand").trim() : "";
    return `${fam ? fam + ", " : ""}"Comic Sans MS", cursive`;
  }

  async function fileToDataUrl(f: File): Promise<string> {
    const url = URL.createObjectURL(f);
    try {
      const img = await new Promise<HTMLImageElement>((ok, bad) => {
        const i = new Image();
        i.onload = () => ok(i);
        i.onerror = bad;
        i.src = url;
      });
      const max = 1024, sc = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL("image/jpeg", 0.88);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setMsg(null);
    setStats(null);
    cancelAnimationFrame(rafRef.current);
    try {
      const data = await fileToDataUrl(f);
      let result = data;
      if (!skipAi) {
        setPhase("ki");
        const t0 = Date.now();
        const tick = setInterval(() => setKiSec(Math.round((Date.now() - t0) / 1000)), 500);
        try {
          const job = await startLabCaricature(style, data);
          if (job.error || !job.statusUrl || !job.responseUrl) throw new Error(job.error ?? "Start fehlgeschlagen");
          for (;;) {
            await new Promise((r) => setTimeout(r, 1800));
            const p = await pollLabCaricature(job.statusUrl, job.responseUrl);
            if (p.error) throw new Error(p.error);
            if (p.done && p.image) { result = p.image; break; }
            if (Date.now() - t0 > 120_000) throw new Error("Die KI braucht zu lange – bitte noch einmal versuchen.");
          }
        } finally {
          clearInterval(tick);
        }
        setStats(`KI: ${Math.round((Date.now() - t0) / 1000)} s`);
      }
      const img = await new Promise<HTMLImageElement>((ok, bad) => {
        const i = new Image();
        i.onload = () => ok(i);
        i.onerror = bad;
        i.src = result;
      });
      imgRef.current = img;
      play();
    } catch (err) {
      setPhase("idle");
      setMsg(err instanceof Error ? err.message : "Unbekannter Fehler");
    }
  }

  async function playDemo() {
    setMsg(null);
    setStats("Beispielzeichnung (ohne KI)");
    const img = await new Promise<HTMLImageElement>((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = makeDemo(); });
    imgRef.current = img;
    play();
  }

  function play() {
    const img = imgRef.current, canvas = canvasRef.current, paper = paperRef.current;
    if (!img || !canvas || !paper) return;
    cancelAnimationFrame(rafRef.current);
    setPhase("zerlegen");
    // kurz Luft holen, damit „Zerlege …“ sichtbar wird
    setTimeout(() => {
      const t0 = performance.now();
      const strokes = order(trace(thin(inkMask(img, threshold))));
      const tTrace = Math.round(performance.now() - t0);
      const sx = OW / TW, sy = OH / TH;
      // Länge je Strich (+ kleine „Stift absetzen“-Pause)
      const lens = strokes.map((s) => {
        let L = 0;
        for (let k = 1; k < s.length; k++) L += Math.hypot(s[k][0] - s[k - 1][0], s[k][1] - s[k - 1][1]);
        return L + 6;
      });
      const total = lens.reduce((a, b) => a + b, 0) || 1;
      setStats((prev) => `${prev ? prev + " · " : ""}${strokes.length} Striche · Zerlegen ${tTrace} ms`);
      setPhase("zeichnen");

      const ctx = canvas.getContext("2d")!;
      const lines = document.createElement("canvas");
      lines.width = OW; lines.height = OH;
      const lx = lines.getContext("2d")!;
      lx.lineCap = "round"; lx.lineJoin = "round"; lx.strokeStyle = INK; lx.lineWidth = 3.2;
      const color = document.createElement("canvas");
      color.width = OW; color.height = OH;
      color.getContext("2d")!.drawImage(img, 0, 0, OW, OH);
      const mask = document.createElement("canvas");
      mask.width = OW; mask.height = OH;
      const mx = mask.getContext("2d")!;
      const tmp = document.createElement("canvas");
      tmp.width = OW; tmp.height = OH;
      const tx = tmp.getContext("2d")!;

      const drawMs = seconds * 1000, colorMs = 3800, signMs = 1600;
      let si = 0, pi = 1, done = 0; // Stand des Zeichnens
      let tip: Pt | null = null;
      const blobs: { x: number; y: number; r: number; t: number }[] = [];
      for (let k = 0; k < 70; k++) blobs.push({ x: Math.random() * OW, y: OH * 0.08 + Math.random() * OH * 0.84, r: 90 + Math.random() * 160, t: Math.random() * 0.75 });
      const start = performance.now();

      const frameFn = (now: number) => {
        const t = now - start;
        // 1) Linien bis zum aktuellen Fortschritt ziehen
        const target = Math.min(1, t / drawMs) * total;
        lx.beginPath();
        while (si < strokes.length && done < target) {
          const s = strokes[si];
          if (pi === 1) lx.moveTo(s[0][0] * sx, s[0][1] * sy);
          else lx.moveTo(s[pi - 1][0] * sx, s[pi - 1][1] * sy);
          while (pi < s.length && done < target) {
            lx.lineTo(s[pi][0] * sx, s[pi][1] * sy);
            done += Math.hypot(s[pi][0] - s[pi - 1][0], s[pi][1] - s[pi - 1][1]);
            tip = [s[pi][0] * sx, s[pi][1] * sy];
            pi++;
          }
          if (pi >= s.length) { done += 6; si++; pi = 1; }
        }
        lx.stroke();

        // 2) Bild zusammensetzen: Papier → Farbe (maskiert) → Linien
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = 1;
        ctx.drawImage(paper, 0, 0);
        const ct = (t - drawMs) / colorMs;
        if (ct > 0) {
          mx.globalCompositeOperation = "source-over";
          for (const b of blobs) {
            const k = Math.max(0, Math.min(1, (ct - b.t) / 0.35));
            if (k <= 0) continue;
            const g = mx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r * k);
            g.addColorStop(0, "rgba(0,0,0,0.16)");
            g.addColorStop(1, "rgba(0,0,0,0)");
            mx.fillStyle = g;
            mx.beginPath(); mx.arc(b.x, b.y, b.r * k, 0, Math.PI * 2); mx.fill();
          }
          if (ct >= 1) { mx.fillStyle = "#000"; mx.globalAlpha = Math.min(1, (ct - 1) * 3); mx.fillRect(0, 0, OW, OH); mx.globalAlpha = 1; }
          tx.globalCompositeOperation = "source-over";
          tx.clearRect(0, 0, OW, OH);
          tx.drawImage(color, 0, 0);
          tx.globalCompositeOperation = "destination-in";
          tx.drawImage(mask, 0, 0);
          ctx.globalCompositeOperation = "multiply";
          ctx.drawImage(tmp, 0, 0);
        }
        ctx.globalCompositeOperation = "multiply";
        ctx.drawImage(lines, 0, 0);
        ctx.globalCompositeOperation = "source-over";

        // 3) Stift an der Spitze, solange gezeichnet wird
        if (t < drawMs && tip) {
          const [px, py] = tip;
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(-0.6);
          ctx.fillStyle = "rgba(0,0,0,.18)";
          ctx.fillRect(4, -2, 120, 16);
          ctx.fillStyle = "#e3b04b"; ctx.fillRect(18, -8, 96, 16);
          ctx.fillStyle = "#2b2b2b"; ctx.fillRect(110, -8, 14, 16);
          ctx.fillStyle = "#f1d7ae"; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(18, -8); ctx.lineTo(18, 8); ctx.closePath(); ctx.fill();
          ctx.fillStyle = INK; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(6, -3); ctx.lineTo(6, 3); ctx.closePath(); ctx.fill();
          ctx.restore();
        }

        // 4) Signatur
        const st = (t - drawMs - colorMs) / signMs;
        if (st > 0 && name.trim()) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(OW * 0.45, OH * 0.86, OW * 0.55 * Math.min(1, st), OH * 0.14);
          ctx.clip();
          ctx.translate(OW * 0.93, OH * 0.95);
          ctx.rotate(-0.06);
          ctx.fillStyle = "#3a2a2e";
          ctx.font = `600 54px ${handFont()}`;
          ctx.textAlign = "right";
          ctx.fillText(`${name.trim()} · ${new Date().getFullYear()}`, 0, 0);
          ctx.restore();
        }

        if (t < drawMs + colorMs + signMs + 200) rafRef.current = requestAnimationFrame(frameFn);
        else setPhase("fertig");
      };
      rafRef.current = requestAnimationFrame(frameFn);
    }, 60);
  }

  const busy = phase === "ki" || phase === "zerlegen" || phase === "zeichnen";

  return (
    <div style={{ maxWidth: 560, margin: "0 auto", padding: "max(16px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) 40px max(16px, env(safe-area-inset-left))", color: "#f3ebe0", fontFamily: "var(--vb-font-ui), system-ui, sans-serif" }}>
      <p style={{ margin: 0, fontSize: 11, letterSpacing: ".2em", textTransform: "uppercase", color: "#d9b26a", fontWeight: 700 }}>Labor · nur für dich sichtbar</p>
      <h1 style={{ margin: "6px 0 14px", fontSize: 26, fontWeight: 800 }}>Live-Karikatur</h1>

      <div
        style={
          frame
            ? { padding: 18, borderRadius: 6, background: "linear-gradient(135deg,#f6dc8f,#b8862b 30%,#fbe7a6 50%,#9c6d1f 70%,#e8c46a)", boxShadow: "0 24px 50px rgba(0,0,0,.6), inset 0 0 0 3px rgba(90,60,10,.5), inset 0 0 0 9px rgba(255,236,170,.35)" }
            : {}
        }
      >
        <div style={frame ? { boxShadow: "inset 0 0 0 2px rgba(70,45,5,.6)", padding: 3, background: "#5b3d12" } : {}}>
          <canvas ref={canvasRef} width={OW} height={OH} style={{ width: "100%", height: "auto", display: "block", background: PAPER, aspectRatio: "4 / 5" }} />
        </div>
      </div>

      <p style={{ minHeight: 22, margin: "12px 0 0", fontSize: 14, color: "#cbb9a8", textAlign: "center" }}>
        {phase === "ki" && `Die KI zeichnet vor … ${kiSec} s`}
        {phase === "zerlegen" && "Linien werden in Striche zerlegt …"}
        {phase === "zeichnen" && "Wird gezeichnet …"}
        {phase === "fertig" && "Fertig!"}
        {phase === "idle" && "Foto machen oder auswählen – dann geht's los."}
      </p>
      {stats && <p style={{ margin: "4px 0 0", fontSize: 12, color: "#8f7f73", textAlign: "center" }}>{stats}</p>}
      {msg && <p style={{ margin: "8px 0 0", fontSize: 14, color: "#ff9b8f", textAlign: "center" }}>{msg}</p>}

      <div style={{ display: "grid", gap: 12, marginTop: 16 }}>
        <label style={{ display: "block" }}>
          <span style={lbl}>Stil</span>
          <select value={style} onChange={(e) => setStyle(e.target.value)} disabled={busy || skipAi} style={field}>
            {STYLES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </label>
        <label style={{ display: "block" }}>
          <span style={lbl}>Name für die Signatur</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={30} style={field} />
        </label>
        <label style={{ ...btnMain, opacity: busy ? 0.5 : 1, pointerEvents: busy ? "none" : "auto" }}>
          {skipAi ? "Fertige Zeichnung auswählen" : "📸 Selfie machen / Foto wählen"}
          <input type="file" accept="image/*" capture="user" onChange={onFile} style={{ display: "none" }} />
        </label>
        <button type="button" onClick={playDemo} disabled={busy} style={{ ...btnGhost, opacity: busy ? 0.5 : 1 }}>
          ✏️ Demo ansehen (ohne Foto, kostenlos)
        </button>
        {(phase === "fertig" || phase === "zeichnen") && imgRef.current && (
          <button type="button" onClick={play} disabled={phase === "zeichnen"} style={{ ...btnGhost, opacity: phase === "zeichnen" ? 0.5 : 1 }}>
            ↻ Nochmal zeichnen (ohne neue KI)
          </button>
        )}

        <details style={{ border: "1px solid #3d2f34", borderRadius: 12, padding: "10px 12px" }}>
          <summary style={{ cursor: "pointer", fontSize: 14, color: "#d9b26a", fontWeight: 700 }}>Feineinstellungen</summary>
          <div style={{ display: "grid", gap: 12, marginTop: 12 }}>
            <label style={{ display: "block" }}>
              <span style={lbl}>Zeichendauer: {seconds} s</span>
              <input type="range" min={8} max={45} value={seconds} onChange={(e) => setSeconds(Number(e.target.value))} style={{ width: "100%" }} />
            </label>
            <label style={{ display: "block" }}>
              <span style={lbl}>Linien-Empfindlichkeit: {threshold} (höher = mehr dunkle Flächen werden zu Strichen)</span>
              <input type="range" min={40} max={140} value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} style={{ width: "100%" }} />
            </label>
            <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14 }}>
              <input type="checkbox" checked={frame} onChange={(e) => setFrame(e.target.checked)} /> Goldrahmen anzeigen
            </label>
            <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 14 }}>
              <input type="checkbox" checked={skipAi} onChange={(e) => setSkipAi(e.target.checked)} style={{ marginTop: 3 }} />
              <span>Ohne KI testen – ich wähle eine fertige Zeichnung aus (kostet nichts)</span>
            </label>
            <button type="button" onClick={() => canvasRef.current?.requestFullscreen?.().catch(() => {})} style={btnGhost}>⛶ Vollbild (z. B. am Fernseher)</button>
          </div>
        </details>
        <p style={{ fontSize: 12, color: "#8f7f73", lineHeight: 1.5, margin: 0 }}>
          Jede KI-Zeichnung kostet ca. 8 Cent. Fotos und Ergebnisse werden nicht gespeichert. „Nochmal zeichnen“ nutzt dasselbe Bild und kostet nichts.
        </p>
      </div>
    </div>
  );
}

const lbl: React.CSSProperties = { display: "block", fontSize: 12, color: "#cbb9a8", marginBottom: 5, fontWeight: 600 };
const field: React.CSSProperties = { width: "100%", boxSizing: "border-box", padding: "11px 12px", borderRadius: 10, border: "1px solid #4a3a40", background: "#2a1f23", color: "#f3ebe0", fontSize: 16 };
const btnMain: React.CSSProperties = { display: "block", textAlign: "center", cursor: "pointer", padding: "15px 18px", borderRadius: 999, fontWeight: 800, fontSize: 17, color: "#2a1b10", background: "linear-gradient(180deg,#ffe39a,#f2c25b 55%,#b8862b)", boxShadow: "0 5px 0 #7a5418" };
const btnGhost: React.CSSProperties = { padding: "12px 16px", borderRadius: 999, border: "1px solid #5a4a50", background: "transparent", color: "#f3ebe0", fontWeight: 700, fontSize: 15, cursor: "pointer" };
