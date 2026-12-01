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

/** Chaikin-Glättung: Ecken abrunden, damit Linien wie mit der Hand gezogen wirken */
function smooth(s: Pt[], it: number): Pt[] {
  let p = s;
  for (let k = 0; k < it; k++) {
    if (p.length < 3) break;
    const q: Pt[] = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const [x0, y0] = p[i], [x1, y1] = p[i + 1];
      q.push([0.75 * x0 + 0.25 * x1, 0.75 * y0 + 0.25 * y1], [0.25 * x0 + 0.75 * x1, 0.25 * y0 + 0.75 * y1]);
    }
    q.push(p[p.length - 1]);
    p = q;
  }
  return p;
}

/** Edler Fineliner: Spitze am Punkt (x, y), Schaft nach rechts oben. lift 0 = auf dem Papier, 1 = angehoben */
function drawPen(ctx: CanvasRenderingContext2D, x: number, y: number, lift: number, tilt: number) {
  ctx.save();
  ctx.translate(x - lift * 5, y - lift * 12);
  ctx.rotate(tilt);
  const k = 1 + lift * 0.05;
  ctx.scale(k, k);
  const lin = (y0: number, y1: number, stops: [number, string][]) => {
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    for (const [o, c] of stops) g.addColorStop(o, c);
    return g;
  };
  // Schatten des ganzen Stifts aufs Papier (größer und weicher, wenn angehoben)
  ctx.save();
  ctx.shadowColor = `rgba(45,25,20,${0.32 - lift * 0.12})`;
  ctx.shadowBlur = 10 + lift * 16;
  ctx.shadowOffsetX = 8 + lift * 26;
  ctx.shadowOffsetY = 14 + lift * 40;
  ctx.fillStyle = "#000";
  ctx.beginPath(); ctx.moveTo(10, -3); ctx.lineTo(36, -9); ctx.lineTo(330, -11); ctx.arcTo(342, -11, 342, 0, 11); ctx.arcTo(342, 11, 330, 11, 11); ctx.lineTo(36, 9); ctx.lineTo(10, 3); ctx.closePath();
  ctx.fill();
  ctx.restore();
  // Mine
  ctx.fillStyle = "#121012";
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(11, -2.4); ctx.lineTo(11, 2.4); ctx.closePath(); ctx.fill();
  // Metallkonus
  ctx.fillStyle = lin(-9, 9, [[0, "#5d5d62"], [0.35, "#f2f2f4"], [0.6, "#a9a9ae"], [1, "#4a4a4f"]]);
  ctx.beginPath(); ctx.moveTo(10, -2.8); ctx.lineTo(36, -9); ctx.lineTo(36, 9); ctx.lineTo(10, 2.8); ctx.closePath(); ctx.fill();
  // Griffzone mit Rillen
  ctx.fillStyle = lin(-10, 10, [[0, "#050505"], [0.3, "#3b3b3e"], [0.55, "#151516"], [1, "#030303"]]);
  ctx.fillRect(36, -10, 66, 20);
  ctx.strokeStyle = "rgba(255,255,255,0.07)"; ctx.lineWidth = 1.4;
  for (let rx = 42; rx < 100; rx += 6) { ctx.beginPath(); ctx.moveTo(rx, -9); ctx.lineTo(rx, 9); ctx.stroke(); }
  // Goldring
  ctx.fillStyle = lin(-11, 11, [[0, "#7a5418"], [0.3, "#ffe7a3"], [0.55, "#c8922f"], [1, "#6b4612"]]);
  ctx.fillRect(102, -11, 9, 22);
  // Schaft: Bordeaux-Lack
  ctx.fillStyle = lin(-11, 11, [[0, "#22060d"], [0.25, "#9a2f47"], [0.45, "#5e1426"], [1, "#1a0409"]]);
  ctx.beginPath(); ctx.moveTo(111, -11); ctx.lineTo(330, -11); ctx.arcTo(342, -11, 342, 0, 11); ctx.arcTo(342, 11, 330, 11, 11); ctx.lineTo(111, 11); ctx.closePath(); ctx.fill();
  // Glanzlicht
  ctx.fillStyle = "rgba(255,255,255,0.38)";
  ctx.fillRect(116, -6.5, 214, 2.2);
  // Clip
  ctx.fillStyle = lin(-16, -10, [[0, "#ffe7a3"], [1, "#9c6d1f"]]);
  ctx.fillRect(250, -15, 82, 4.5);
  ctx.beginPath(); ctx.arc(252, -12.8, 3, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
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
  const [sound, setSound] = useState(true);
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
    return () => { cancelAnimationFrame(rafRef.current); stopScratch(); };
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
    unlockAudio();
    setMsg(null);
    setStats("Beispielzeichnung (ohne KI)");
    const img = await new Promise<HTMLImageElement>((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = makeDemo(); });
    imgRef.current = img;
    play();
  }

  // ---- Zeichengeräusch (gefiltertes Rauschen, Lautstärke folgt der Stiftgeschwindigkeit) ----
  const audioCtxRef = useRef<AudioContext | null>(null);
  const scratchRef = useRef<{ src: AudioBufferSourceNode; gain: GainNode } | null>(null);
  function unlockAudio() {
    try {
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      audioCtxRef.current = audioCtxRef.current || new AC();
      if (audioCtxRef.current.state === "suspended") audioCtxRef.current.resume();
    } catch {
      audioCtxRef.current = null;
    }
  }
  function startScratch() {
    const a = audioCtxRef.current;
    if (!a || !sound) return;
    try {
      const len = a.sampleRate * 2, buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) { last = 0.6 * last + 0.4 * (Math.random() * 2 - 1); d[i] = last * (0.7 + 0.3 * Math.random()); }
      const src = a.createBufferSource(); src.buffer = buf; src.loop = true;
      const bp = a.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 3200; bp.Q.value = 0.8;
      const gain = a.createGain(); gain.gain.value = 0;
      src.connect(bp).connect(gain).connect(a.destination); src.start();
      scratchRef.current = { src, gain };
    } catch {
      scratchRef.current = null;
    }
  }
  function setScratch(v: number) {
    const s = scratchRef.current, a = audioCtxRef.current;
    if (s && a) s.gain.gain.setTargetAtTime(v, a.currentTime, 0.04);
  }
  function stopScratch() {
    try { scratchRef.current?.src.stop(); } catch {}
    scratchRef.current = null;
  }

  function play() {
    const img = imgRef.current, canvas = canvasRef.current, paper = paperRef.current;
    if (!img || !canvas || !paper) return;
    cancelAnimationFrame(rafRef.current);
    stopScratch();
    setPhase("zerlegen");
    setTimeout(() => {
      const t0 = performance.now();
      const sx = OW / TW, sy = OH / TH;
      // Striche in Ausgabe-Koordinaten, geglättet: aus Pixel-Treppen werden weiche Kurven
      const strokes = order(trace(thin(inkMask(img, threshold)))).map((s) => smooth(s.map(([x, y]) => [x * sx, y * sy] as Pt), 2));
      const tTrace = Math.round(performance.now() - t0);
      setStats((prev) => `${prev ? prev.split(" · ")[0] + " · " : ""}${strokes.length} Striche · Zerlegen ${tTrace} ms`);

      // Zeitplan: je Strich erst „hinfahren“ (Stift in der Luft), dann zeichnen – lange Linien zügig, Details langsamer
      type Seg = { s: Pt[]; cum: number[]; len: number; from: Pt; t0: number; tMove: number; tDraw: number; w: number; k: number };
      let cursor: Pt = [OW * 1.05, OH * 0.9];
      let acc = 0;
      const segs: Seg[] = strokes.map((s) => {
        const cum = [0];
        for (let k = 1; k < s.length; k++) cum.push(cum[k - 1] + Math.hypot(s[k][0] - s[k - 1][0], s[k][1] - s[k - 1][1]));
        const len = cum[cum.length - 1] || 1;
        const dist = Math.hypot(s[0][0] - cursor[0], s[0][1] - cursor[1]);
        const tMove = 70 + Math.min(380, dist * 0.7);
        const speed = 0.45 + 0.9 * Math.min(1, len / 600);
        const seg: Seg = { s, cum, len, from: cursor, t0: acc, tMove, tDraw: 50 + len / speed, w: 2.3 + Math.min(1.7, len / 380), k: 1 };
        acc += tMove + seg.tDraw;
        cursor = s[s.length - 1];
        return seg;
      });
      const drawMs = seconds * 1000;
      const f = drawMs / (acc || 1);
      for (const g of segs) { g.t0 *= f; g.tMove *= f; g.tDraw *= f; }
      const exitMs = 700, colorMs = 4200, signMs = 1900;
      const tColor = drawMs + exitMs * 0.4;
      const tSign = tColor + colorMs;
      const tEnd = tSign + signMs + 300;

      setPhase("zeichnen");
      startScratch();

      const ctx = canvas.getContext("2d")!;
      const mk = () => { const c = document.createElement("canvas"); c.width = OW; c.height = OH; return c; };
      const lines = mk(), lx = lines.getContext("2d")!;
      lx.lineCap = "round"; lx.lineJoin = "round"; lx.strokeStyle = INK;
      const color = mk();
      color.getContext("2d")!.drawImage(img, 0, 0, OW, OH);
      const mask = mk(), mx = mask.getContext("2d")!;
      const tmp = mk(), tx = tmp.getContext("2d")!;

      // Pinselbahnen für die Farbe: von oben nach unten, jede Bahn von links nach rechts
      const bands = Array.from({ length: 13 }, (_, i) => ({
        y: OH * (0.03 + i * 0.077), amp: 10 + Math.random() * 16, ph: Math.random() * 6, start: i * 0.05, dur: 0.42, last: -60,
      }));
      const pressure = (u: number) => 0.32 + 0.68 * Math.pow(Math.sin(Math.PI * Math.max(0, Math.min(1, u))), 0.55);
      const ease = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
      const pointAt = (g: Seg, L: number): Pt => {
        let k = 1;
        while (k < g.cum.length - 1 && g.cum[k] < L) k++;
        const a = g.s[k - 1], b = g.s[k], span = g.cum[k] - g.cum[k - 1] || 1, u = Math.max(0, Math.min(1, (L - g.cum[k - 1]) / span));
        return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
      };

      let segIdx = 0;
      let lastPen: Pt = cursor;
      const start = performance.now();

      const frameFn = (now: number) => {
        const t = now - start;

        // 1) Linien: alle Striche bis „jetzt“ weiterziehen (mit Druck: dünn – kräftig – dünn)
        let pen: Pt = [OW * 1.05, OH * 0.9], lift = 1;
        while (segIdx < segs.length) {
          const g = segs[segIdx];
          if (t < g.t0) break;
          const tIn = t - g.t0;
          if (tIn < g.tMove) {
            const u = ease(tIn / g.tMove);
            pen = [g.from[0] + (g.s[0][0] - g.from[0]) * u, g.from[1] + (g.s[0][1] - g.from[1]) * u];
            lift = Math.sin(Math.PI * Math.min(1, tIn / g.tMove));
            break;
          }
          const target = ease((tIn - g.tMove) / g.tDraw) * g.len;
          while (g.k < g.s.length && g.cum[g.k] <= target) {
            const a = g.s[g.k - 1], b = g.s[g.k];
            lx.lineWidth = g.w * pressure(g.cum[g.k] / g.len);
            lx.beginPath(); lx.moveTo(a[0], a[1]); lx.lineTo(b[0], b[1]); lx.stroke();
            g.k++;
          }
          if (tIn - g.tMove < g.tDraw) { pen = pointAt(g, target); lift = 0; break; }
          segIdx++;
        }
        if (t >= drawMs) {
          // Stift verlässt das Bild
          const u = ease((t - drawMs) / exitMs);
          pen = [lastPen[0] + (OW * 1.15 - lastPen[0]) * u, lastPen[1] + (OH * 1.1 - lastPen[1]) * u];
          lift = 1;
        }
        const v = Math.hypot(pen[0] - lastPen[0], pen[1] - lastPen[1]);
        if (t < drawMs) lastPen = pen;
        setScratch(lift < 0.05 && t < drawMs ? Math.min(0.16, v * 0.02) * (0.8 + Math.random() * 0.4) : 0);

        // 2) Farbe in Pinselzügen
        const ct = (t - tColor) / colorMs;
        if (ct > 0) {
          for (const b of bands) {
            const u = (ct - b.start) / b.dur;
            if (u <= 0) continue;
            const head = -60 + (OW + 120) * ease(Math.min(1, u));
            for (let x = b.last; x <= head; x += 16) {
              const y = b.y + Math.sin(x / 90 + b.ph) * b.amp + (Math.random() - 0.5) * 14;
              const r = 70 + Math.random() * 26;
              const gr = mx.createRadialGradient(x, y, 0, x, y, r);
              gr.addColorStop(0, "rgba(0,0,0,0.5)");
              gr.addColorStop(0.7, "rgba(0,0,0,0.25)");
              gr.addColorStop(1, "rgba(0,0,0,0)");
              mx.fillStyle = gr;
              mx.beginPath(); mx.arc(x, y, r, 0, Math.PI * 2); mx.fill();
            }
            b.last = Math.max(b.last, head);
          }
          if (ct >= 1) { mx.globalAlpha = Math.min(1, (ct - 1) * 4); mx.fillStyle = "#000"; mx.fillRect(0, 0, OW, OH); mx.globalAlpha = 1; }
        }

        // 3) Zusammensetzen: Papier → Farbe (maskiert) → Linien
        ctx.globalCompositeOperation = "source-over";
        ctx.drawImage(paper, 0, 0);
        if (ct > 0) {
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

        // 4) Signatur mit Schwung
        const st = (t - tSign) / signMs;
        if (st > 0 && name.trim()) {
          const label = `${name.trim()} · ${new Date().getFullYear()}`;
          ctx.save();
          ctx.font = `600 56px ${handFont()}`;
          const tw = ctx.measureText(label).width;
          const rx = OW * 0.92, ry = OH * 0.945;
          ctx.translate(rx, ry); ctx.rotate(-0.06);
          ctx.save();
          ctx.beginPath(); ctx.rect(-tw - 10, -60, (tw + 20) * Math.min(1, st / 0.75), 80); ctx.clip();
          ctx.fillStyle = "#3a2a2e"; ctx.textAlign = "right"; ctx.fillText(label, 0, 0);
          ctx.restore();
          const su = Math.max(0, Math.min(1, (st - 0.7) / 0.3));
          if (su > 0) {
            ctx.strokeStyle = "#3a2a2e"; ctx.lineWidth = 2.6; ctx.lineCap = "round";
            ctx.beginPath();
            const steps = Math.ceil(40 * su);
            for (let i = 0; i <= steps; i++) {
              const q = i / 40, x = -tw * 0.95 + tw * 1.05 * q, y = 16 + Math.sin(q * Math.PI) * -6 + q * 4;
              if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
            }
            ctx.stroke();
          }
          ctx.restore();
        }

        // 5) Stift obendrauf
        if (t < drawMs + exitMs) drawPen(ctx, pen[0], pen[1], lift, -0.62 + Math.sin(t / 420) * 0.04);

        if (t < tEnd) rafRef.current = requestAnimationFrame(frameFn);
        else { stopScratch(); setPhase("fertig"); }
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
        <label onPointerDown={unlockAudio} style={{ ...btnMain, opacity: busy ? 0.5 : 1, pointerEvents: busy ? "none" : "auto" }}>
          {skipAi ? "Fertige Zeichnung auswählen" : "📸 Selfie machen / Foto wählen"}
          <input type="file" accept="image/*" capture="user" onChange={onFile} style={{ display: "none" }} />
        </label>
        <button type="button" onClick={playDemo} disabled={busy} style={{ ...btnGhost, opacity: busy ? 0.5 : 1 }}>
          ✏️ Demo ansehen (ohne Foto, kostenlos)
        </button>
        {(phase === "fertig" || phase === "zeichnen") && imgRef.current && (
          <button type="button" onClick={() => { unlockAudio(); play(); }} disabled={phase === "zeichnen"} style={{ ...btnGhost, opacity: phase === "zeichnen" ? 0.5 : 1 }}>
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
            <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14 }}>
              <input type="checkbox" checked={sound} onChange={(e) => setSound(e.target.checked)} /> Zeichengeräusch des Stifts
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
