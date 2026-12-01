"use client";

import { useEffect, useRef, useState } from "react";
import { pollLabCaricature, startLabCaricature } from "@/app/actions/labor-karikatur";

/**
 * LABOR: Live-Karikatur. Foto → KI-Karikatur (fal) → Linien werden im Browser in Striche zerlegt
 * (Schwelle → Verdünnung → Pfade) und wie von Hand gezeichnet, danach fließt die Farbe hinein
 * und der Name erscheint als Signatur. Alles läuft auf dem Handy, nichts wird gespeichert.
 */

const STYLES = [
  { id: "airbrush", label: "Airbrush-Karikatur (wie Beispiel)" },
  { id: "charmant", label: "Charmante Karikatur" },
  { id: "skizze", label: "Porträt-Skizze" },
  { id: "comic", label: "Comic-Figur" },
];

const TW = 400; // Auflösung fürs Zerlegen in Striche (4:5)
const TH = 500;
const OW = 800; // Ausgabe-Auflösung des Gemäldes
const OH = 1000;
const PAPER = "#fbf7ef";
/** Höchstlänge des Spruchs – passt so immer gut lesbar in die Blase (max. 3 Zeilen) */
const BUBBLE_MAX = 40;
const INK = "#1d1517";

export type Pt = [number, number];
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
export function makeDemo(v: { hair?: string; shirt?: string; skin?: string; eyes?: string } = {}): string {
  const c = document.createElement("canvas");
  c.width = OW; c.height = OH;
  const x = c.getContext("2d")!;
  x.fillStyle = "#fff"; x.fillRect(0, 0, OW, OH);
  const shape = (fill: string, path: () => void) => { x.beginPath(); path(); x.fillStyle = fill; x.fill(); x.lineWidth = 9; x.strokeStyle = "#111"; x.lineJoin = "round"; x.stroke(); };
  // Körper
  shape(v.shirt ?? "#2f6fb3", () => { x.moveTo(250, 1000); x.quadraticCurveTo(260, 760, 400, 740); x.quadraticCurveTo(540, 760, 550, 1000); });
  shape("#f4d9c2", () => { x.moveTo(360, 700); x.lineTo(360, 770); x.quadraticCurveTo(400, 800, 440, 770); x.lineTo(440, 700); });
  // Ohren
  shape("#f2cfb4", () => x.ellipse(205, 450, 38, 60, -0.2, 0, Math.PI * 2));
  shape("#f2cfb4", () => x.ellipse(595, 450, 38, 60, 0.2, 0, Math.PI * 2));
  // Kopf (groß, Karikatur)
  shape(v.skin ?? "#f6dcc6", () => x.ellipse(400, 430, 200, 270, 0, 0, Math.PI * 2));
  // Haare
  shape(v.hair ?? "#6b4423", () => { x.moveTo(205, 380); x.bezierCurveTo(180, 160, 330, 110, 420, 150); x.bezierCurveTo(520, 110, 640, 200, 598, 390); x.bezierCurveTo(560, 270, 470, 250, 400, 280); x.bezierCurveTo(320, 250, 250, 290, 205, 380); });
  // Augen
  for (const ex of [325, 475]) {
    shape("#fff", () => x.ellipse(ex, 420, 46, 34, 0, 0, Math.PI * 2));
    shape(v.eyes ?? "#3b7a57", () => x.arc(ex + 4, 424, 17, 0, Math.PI * 2));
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
export function smooth(s: Pt[], it: number): Pt[] {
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
export function drawPen(ctx: CanvasRenderingContext2D, x: number, y: number, lift: number, tilt: number) {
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

// ---------- Aufbau des Bildes ----------
// Die Zeichnung sitzt mittig, darunter bleibt Platz für die Signatur
const IX = 60, IY = 30, IW = 680, IH = 850;
const toOut = ([x, y]: Pt): Pt => [IX + (x / TW) * IW, IY + (y / TH) * IH];

/** Farbpixel in Arbeits-Auflösung */
function lowRes(img: HTMLImageElement): Uint8ClampedArray {
  const c = document.createElement("canvas");
  c.width = TW; c.height = TH;
  const x = c.getContext("2d", { willReadFrequently: true })!;
  x.fillStyle = "#fff"; x.fillRect(0, 0, TW, TH);
  x.drawImage(img, 0, 0, TW, TH);
  return x.getImageData(0, 0, TW, TH).data;
}

type Kind = "haut" | "haare" | "rest" | "detail" | "hinter";
interface Region { kind: Kind; labels: Set<number>; area: number; x0: number; y0: number; x1: number; y1: number }

/**
 * Flächen zwischen den Linien finden und einordnen – fürs Ausmalen in der Reihenfolge eines Zeichners:
 * Gesicht/Haut → Haare → Kleidung & Rest → kleine Details → Hintergrund.
 */
function findRegions(ink: Uint8Array, px: Uint8ClampedArray): Region[] {
  const w = TW, h = TH;
  // Linien um 1 Pixel verbreitern, damit kleine Lücken die Flächen nicht verbinden
  const wall = new Uint8Array(ink);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    if (ink[i]) { wall[i - 1] = 1; wall[i + 1] = 1; wall[i - w] = 1; wall[i + w] = 1; }
  }
  const lab = new Int32Array(w * h).fill(-1);
  const info: { area: number; r: number; g: number; b: number; x0: number; y0: number; x1: number; y1: number; border: boolean }[] = [];
  const q = new Int32Array(w * h);
  for (let s = 0; s < w * h; s++) {
    if (wall[s] || lab[s] >= 0) continue;
    const id = info.length;
    const it = { area: 0, r: 0, g: 0, b: 0, x0: w, y0: h, x1: 0, y1: 0, border: false };
    let qh = 0, qt = 0;
    q[qt++] = s; lab[s] = id;
    while (qh < qt) {
      const i = q[qh++], x = i % w, y = (i / w) | 0;
      it.area++; it.r += px[i * 4]; it.g += px[i * 4 + 1]; it.b += px[i * 4 + 2];
      if (x < it.x0) it.x0 = x; if (x > it.x1) it.x1 = x; if (y < it.y0) it.y0 = y; if (y > it.y1) it.y1 = y;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) it.border = true;
      const nb = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1];
      for (const j of nb) if (j >= 0 && !wall[j] && lab[j] < 0) { lab[j] = id; q[qt++] = j; }
    }
    info.push(it);
  }
  let bg = -1;
  info.forEach((it, id) => { if (it.border && (bg < 0 || it.area > info[bg].area)) bg = id; });
  const groups: Record<Kind, Region[]> = { haut: [], haare: [], rest: [], detail: [], hinter: [] };
  const detail: Region = { kind: "detail", labels: new Set(), area: 0, x0: w, y0: h, x1: 0, y1: 0 };
  info.forEach((it, id) => {
    const r = it.r / it.area, g = it.g / it.area, b = it.b / it.area;
    const L = 0.299 * r + 0.587 * g + 0.114 * b, mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = (mx - mn) / (mx || 1);
    let kind: Kind;
    if (id === bg) kind = "hinter";
    else if (it.area < 60 || (L > 236 && sat < 0.08)) kind = "detail";
    else if (r > g && g > b && r - b > 22 && L > 105 && L < 236 && sat < 0.62) kind = "haut";
    else if (L < 112) kind = "haare";
    else kind = "rest";
    if (kind === "detail") {
      detail.labels.add(id); detail.area += it.area;
      detail.x0 = Math.min(detail.x0, it.x0); detail.y0 = Math.min(detail.y0, it.y0); detail.x1 = Math.max(detail.x1, it.x1); detail.y1 = Math.max(detail.y1, it.y1);
    } else groups[kind].push({ kind, labels: new Set([id]), area: it.area, x0: it.x0, y0: it.y0, x1: it.x1, y1: it.y1 });
  });
  const byArea = (a: Region, b: Region) => b.area - a.area;
  // Viele kleine Flächen einer Sorte zusammenfassen (sonst wirkt es hektisch)
  const merge = (list: Region[], keep: number): Region[] => {
    const sorted = list.sort(byArea), top = sorted.slice(0, keep), restL = sorted.slice(keep);
    if (restL.length) {
      const m: Region = { kind: restL[0].kind, labels: new Set(), area: 0, x0: w, y0: h, x1: 0, y1: 0 };
      for (const r of restL) { r.labels.forEach((l) => m.labels.add(l)); m.area += r.area; m.x0 = Math.min(m.x0, r.x0); m.y0 = Math.min(m.y0, r.y0); m.x1 = Math.max(m.x1, r.x1); m.y1 = Math.max(m.y1, r.y1); }
      top.push(m);
    }
    return top;
  };
  const out = [...merge(groups.haut, 4), ...merge(groups.haare, 4), ...merge(groups.rest, 8)];
  if (detail.labels.size) out.push(detail);
  out.push(...groups.hinter);
  // Maske je Fläche (um 2 Pixel aufgeweitet, damit unter den Linien keine weißen Ränder bleiben)
  (out as (Region & { mask?: HTMLCanvasElement })[]).forEach((r) => {
    const pad = 3, bw = r.x1 - r.x0 + 1 + pad * 2, bh = r.y1 - r.y0 + 1 + pad * 2;
    const c = document.createElement("canvas");
    c.width = bw; c.height = bh;
    const x = c.getContext("2d")!;
    const im = x.createImageData(bw, bh);
    for (let yy = 0; yy < bh; yy++) for (let xx = 0; xx < bw; xx++) {
      const gx = r.x0 - pad + xx, gy = r.y0 - pad + yy;
      if (gx < 0 || gy < 0 || gx >= w || gy >= h) continue;
      let on = false;
      for (let dy = -2; dy <= 2 && !on; dy++) for (let dx = -2; dx <= 2 && !on; dx++) {
        const X = gx + dx, Y = gy + dy;
        if (X >= 0 && Y >= 0 && X < w && Y < h && r.labels.has(lab[Y * w + X])) on = true;
      }
      if (on) im.data[(yy * bw + xx) * 4 + 3] = 255;
    }
    x.putImageData(im, 0, 0);
    r.mask = c;
  });
  return out;
}

interface Bubble { cx: number; cy: number; rw: number; rh: number; tip: Pt; dir: number; lines: string[]; size: number; lh: number }

/** Summenbild für schnelle Rechteck-Abfragen */
function integral(m: Uint8Array): Int32Array {
  const I = new Int32Array((TW + 1) * (TH + 1));
  for (let y = 0; y < TH; y++) {
    let row = 0;
    for (let x = 0; x < TW; x++) {
      row += m[y * TW + x];
      I[(y + 1) * (TW + 1) + x + 1] = I[y * (TW + 1) + x + 1] + row;
    }
  }
  return I;
}
function rectSum(I: Int32Array, x0: number, y0: number, x1: number, y1: number): number {
  x0 = Math.max(0, Math.min(TW, Math.floor(x0))); x1 = Math.max(0, Math.min(TW, Math.ceil(x1)));
  y0 = Math.max(0, Math.min(TH, Math.floor(y0))); y1 = Math.max(0, Math.min(TH, Math.ceil(y1)));
  if (x1 <= x0 || y1 <= y0) return 0;
  const W = TW + 1;
  return I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0];
}

/**
 * Sprechblase planen: Gesichter (alle Hautflächen + Sicherheitsabstand) sind tabu. Gesucht wird über das ganze Bild
 * der Platz, an dem die Blase am wenigsten verdeckt – lieber weiter oben und nah an einem Gesicht (kurzer Zipfel).
 * Findet sich kein guter Platz, wird die Schrift kleiner; klappt es gar nicht → null (Spruch kommt dann unten hin).
 */
function planBubble(ctx: CanvasRenderingContext2D, text: string, font: (px: number) => string, px: Uint8ClampedArray, regions: (Region & { mask: HTMLCanvasElement })[]): Bubble | null {
  // Belegt: alles, was nicht (fast) weiß ist
  const busy = new Uint8Array(TW * TH);
  for (let i = 0; i < TW * TH; i++) busy[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2] < 232 ? 1 : 0;
  // Gesichter: Hautflächen (ohne Mini-Flächen) aus den Flächen-Masken
  const fc = document.createElement("canvas");
  fc.width = TW; fc.height = TH;
  const fx = fc.getContext("2d", { willReadFrequently: true })!;
  const faces = regions.filter((r) => r.kind === "haut" && r.area > 350);
  for (const r of faces) fx.drawImage(r.mask, r.x0 - 3, r.y0 - 3);
  const fd = fx.getImageData(0, 0, TW, TH).data;
  const face = new Uint8Array(TW * TH);
  for (let i = 0; i < TW * TH; i++) face[i] = fd[i * 4 + 3] > 0 ? 1 : 0;
  const IB = integral(busy), IF = integral(face);
  const toLow = (x: number, y: number): Pt => [((x - IX) / IW) * TW, ((y - IY) / IH) * TH];
  const sx = TW / IW, sy = TH / IH;
  const centers = faces.map((r) => toOut([(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2]));
  const boxes = faces.map((r) => ({ x0: toOut([r.x0, r.y0])[0], y0: toOut([r.x0, r.y0])[1], x1: toOut([r.x1, r.y1])[0], y1: toOut([r.x1, r.y1])[1] }));

  for (let size = 54; size >= 30; size -= 4) {
    ctx.font = font(size);
    const lines = wrapLines(ctx, text, Math.max(180, size * 6), 3);
    const tw = Math.max(...lines.map((l) => ctx.measureText(l).width));
    const th = lines.length * size * 0.98;
    const rw = (tw / 2) * 1.22 + 26, rh = (th / 2) * 1.32 + 22;
    let best: { cx: number; cy: number; score: number; faceHit: number; busy: number } | null = null;
    for (let cy = rh + 14; cy <= IY + IH * 0.8 - rh; cy += 16) {
      for (let cx = rw + 16; cx <= OW - rw - 16; cx += 16) {
        // Rechteck etwas kleiner als die Ellipse (Ecken sind frei)
        const [lx0, ly0] = toLow(cx - rw * 0.92, cy - rh * 0.92), [lx1, ly1] = toLow(cx + rw * 0.92, cy + rh * 0.92);
        const area = Math.max(1, (lx1 - lx0) * (ly1 - ly0));
        const m = 12; // Sicherheitsabstand zum Gesicht (Arbeits-Pixel)
        const fHit = rectSum(IF, lx0 - m, ly0 - m, lx1 + m, ly1 + m);
        const bFrac = rectSum(IB, lx0, ly0, lx1, ly1) / area;
        const near = centers.length ? Math.min(...centers.map(([fx2, fy2]) => Math.hypot(fx2 - cx, fy2 - cy))) / OW : 0.3;
        const score = fHit * 5 + bFrac * 3 + ((cy - IY) / IH) * 0.35 + near * 0.5;
        if (!best || score < best.score) best = { cx, cy, score, faceHit: fHit, busy: bFrac };
      }
    }
    void sx; void sy;
    if (best && best.faceHit === 0 && best.busy < 0.12) {
      // Zipfel: zum nächsten Gesicht, auf die zugewandte Seite in Mundhöhe
      let target: Pt = [OW / 2, IY + IH * 0.4];
      if (boxes.length) {
        const fb = boxes.reduce((a, b) => (Math.hypot((a.x0 + a.x1) / 2 - best!.cx, (a.y0 + a.y1) / 2 - best!.cy) <= Math.hypot((b.x0 + b.x1) / 2 - best!.cx, (b.y0 + b.y1) / 2 - best!.cy) ? a : b));
        const side = best.cx > (fb.x0 + fb.x1) / 2 ? fb.x1 - (fb.x1 - fb.x0) * 0.1 : fb.x0 + (fb.x1 - fb.x0) * 0.1;
        target = [side, fb.y0 + (fb.y1 - fb.y0) * 0.62];
      }
      const dir = Math.atan2((target[1] - best.cy) / rh, (target[0] - best.cx) / rw);
      const edge: Pt = [best.cx + Math.cos(dir) * rw, best.cy + Math.sin(dir) * rh];
      const dx = target[0] - edge[0], dy = target[1] - edge[1], dl = Math.hypot(dx, dy) || 1;
      const reach = Math.min(70, Math.max(30, dl * 0.4));
      const tip: Pt = [edge[0] + (dx / dl) * reach, edge[1] + (dy / dl) * reach];
      return { cx: best.cx, cy: best.cy, rw, rh, tip, dir, lines, size, lh: size * 0.98 };
    }
  }
  return null;
}

/** Ersatz, wenn keine Blase passt: Spruch handschriftlich unten links (neben der Signatur) */
function planCaption(ctx: CanvasRenderingContext2D, text: string, font: (px: number) => string) {
  for (let size = 46; size >= 26; size -= 2) {
    ctx.font = font(size);
    const lines = wrapLines(ctx, `„${text}“`, OW * 0.5, 2);
    if (lines.every((l) => ctx.measureText(l).width <= OW * 0.52) && lines.length * size * 1.02 <= OH - (IY + IH) - 14) {
      return { lines, size, lh: size * 1.02, x: IX - 10, y: IY + IH + 14 + size * 0.75 };
    }
  }
  return null;
}

/** Umriss als ein durchgehender Strich: Oval (leicht von Hand) → Zipfel → zurück */
function bubbleOutline(b: Bubble): Pt[] {
  const gap = 0.26, pts: Pt[] = [];
  for (let k = 0; k <= 80; k++) {
    const a = b.dir + gap + (k / 80) * (Math.PI * 2 - gap * 2);
    const wob = 1 + Math.sin(a * 2 + 0.7) * 0.018;
    pts.push([b.cx + Math.cos(a) * b.rw * wob, b.cy + Math.sin(a) * b.rh * wob]);
  }
  const ring = smooth(pts, 1);
  return [...ring, b.tip, ring[0]];
}

function bubblePath(ctx: CanvasRenderingContext2D, outline: Pt[]) {
  ctx.beginPath();
  outline.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean), lines: string[] = [];
  let line = "";
  for (const wd of words) {
    const t = line ? `${line} ${wd}` : wd;
    if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = wd; } else line = t;
  }
  if (line) lines.push(line);
  return lines.length > maxLines ? [...lines.slice(0, maxLines - 1), lines.slice(maxLines - 1).join(" ")] : lines;
}

// ---------- Komponente ----------
export function CaricatureLab() {
  const [style, setStyle] = useState("airbrush");
  const [message, setMessage] = useState("Herzlichen Glückwunsch!");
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
    setTimeout(() => {
      const t0 = performance.now();
      const px = lowRes(img);
      const ink = inkMask(img, threshold);
      const regions = findRegions(ink, px) as (Region & { mask: HTMLCanvasElement })[];
      const figure = order(trace(thin(new Uint8Array(ink)))).map((s) => smooth(s.map(toOut), 2));
      const text = message.trim();
      const bctx = canvas.getContext("2d")!;
      const bubFont = (n: number) => `600 ${n}px ${handFont()}`;
      const bub = text ? planBubble(bctx, text, bubFont, px, regions) : null;
      const caption = text && !bub ? planCaption(bctx, text, bubFont) : null;
      const outline = bub ? bubbleOutline(bub) : null;
      const bubbleLines = outline ? [outline] : [];
      const tTrace = Math.round(performance.now() - t0);
      setStats((prev) => `${prev ? prev.split(" · ")[0] + " · " : ""}${figure.length} Striche · ${regions.length} Flächen · ${tTrace} ms${bub ? " · Sprechblase" : caption ? " · Spruch unten (kein freier Platz)" : ""}`);

      // ---- Zeitplan Linien (Figur, dann Sprechblase) ----
      type Seg = { s: Pt[]; cum: number[]; len: number; from: Pt; t0: number; tMove: number; tDraw: number; w: number; k: number; bubble: boolean };
      let cursor: Pt = [OW * 1.05, OH * 0.9];
      let acc = 0;
      const mkSeg = (s: Pt[], bubble: boolean): Seg => {
        const cum = [0];
        for (let k = 1; k < s.length; k++) cum.push(cum[k - 1] + Math.hypot(s[k][0] - s[k - 1][0], s[k][1] - s[k - 1][1]));
        const len = cum[cum.length - 1] || 1;
        const dist = Math.hypot(s[0][0] - cursor[0], s[0][1] - cursor[1]);
        const tMove = 70 + Math.min(380, dist * 0.7);
        const speed = 0.45 + 0.9 * Math.min(1, len / 600);
        const seg: Seg = { s, cum, len, from: cursor, t0: acc, tMove, tDraw: 50 + len / (bubble ? speed * 0.8 : speed), w: bubble ? 4.6 : 2.3 + Math.min(1.7, len / 380), k: 1, bubble };
        acc += tMove + seg.tDraw;
        cursor = s[s.length - 1];
        return seg;
      };
      const segs: Seg[] = [...figure.map((s) => mkSeg(s, false)), ...bubbleLines.map((s) => mkSeg(s, true))];
      const drawMs = seconds * 1000;
      const f = drawMs / (acc || 1);
      for (const g of segs) { g.t0 *= f; g.tMove *= f; g.tDraw *= f; }
      const bubbleStart = segs.find((g) => g.bubble)?.t0 ?? Infinity;

      // ---- Zeitplan Text, Ausmalen, Signatur ----
      const textMs = bub || caption ? 1400 + text.length * 55 : 0;
      const tText = drawMs;
      const tColor = tText + textMs + 200;
      const durs = regions.map((r) => {
        const areaOut = r.area * (IW / TW) * (IH / TH);
        return r.kind === "hinter" ? 1600 : r.kind === "detail" ? 900 : 260 + Math.sqrt(areaOut) * 2.4;
      });
      const colorRaw = durs.reduce((a, b) => a + b, 0) || 1;
      const colorMs = Math.min(10000, Math.max(5000, colorRaw));
      let accC = 0;
      const plan = regions.map((r, i) => {
        const d = (durs[i] / colorRaw) * colorMs;
        const p = { r, t0: accC, d };
        accC += d;
        return p;
      });
      const exitMs = 700, signMs = 1900;
      const tSign = tColor + colorMs + 150;
      const tEnd = tSign + signMs + 400;

      setPhase("zeichnen");

      const ctx = canvas.getContext("2d")!;
      const mk = (w = OW, h = OH) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
      const lines = mk(), lx = lines.getContext("2d")!;
      const bubC = mk(), bx = bubC.getContext("2d")!;
      for (const c of [lx, bx]) { c.lineCap = "round"; c.lineJoin = "round"; c.strokeStyle = INK; }
      const color = mk();
      color.getContext("2d")!.drawImage(img, IX, IY, IW, IH);
      const mask = mk(), mx = mask.getContext("2d")!;
      const tmp = mk(), tx = tmp.getContext("2d")!;

      // Ausmal-Pfade je Fläche: Schlangenlinien über die Fläche (in Ausgabe-Koordinaten)
      const paints = plan.map(({ r }) => {
        const [ox0, oy0] = toOut([r.x0 - 3, r.y0 - 3]);
        const [ox1, oy1] = toOut([r.x1 + 4, r.y1 + 4]);
        const bw = Math.max(4, Math.round(ox1 - ox0)), bh = Math.max(4, Math.round(oy1 - oy0));
        const rad = Math.max(16, Math.min(46, Math.sqrt(bw * bh) / 5));
        const path: Pt[] = [];
        const rows = Math.max(1, Math.ceil(bh / (rad * 1.1)));
        for (let i = 0; i <= rows; i++) {
          const y = (i / rows) * bh;
          const xs = i % 2 ? [bw, 0] : [0, bw];
          for (let x = 0; x <= bw; x += rad * 0.55) path.push([i % 2 ? bw - x : x, y + Math.sin(x / 40) * rad * 0.2]);
          void xs;
        }
        const paint = mk(bw, bh), pm = mk(bw, bh);
        pm.getContext("2d")!.drawImage(r.mask, 0, 0, bw, bh);
        return { ox: ox0, oy: oy0, bw, bh, rad, path, done: 0, paint, pctx: paint.getContext("2d")!, maskC: pm, tmp: mk(bw, bh) };
      });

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
        let pen: Pt = lastPen, lift = 1, show = true;

        // 1) Linien weiterziehen
        if (t < drawMs) {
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
            const L = g.bubble ? bx : lx;
            while (g.k < g.s.length && g.cum[g.k] <= target) {
              const a = g.s[g.k - 1], b = g.s[g.k];
              L.lineWidth = g.bubble ? g.w * (0.75 + 0.25 * pressure(g.cum[g.k] / g.len)) : g.w * pressure(g.cum[g.k] / g.len);
              L.beginPath(); L.moveTo(a[0], a[1]); L.lineTo(b[0], b[1]); L.stroke();
              g.k++;
            }
            if (tIn - g.tMove < g.tDraw) { pen = pointAt(g, target); lift = 0; break; }
            segIdx++;
          }
        } else {
          // restliche Linien sicher fertig zeichnen
          for (; segIdx < segs.length; segIdx++) {
            const g = segs[segIdx], L = g.bubble ? bx : lx;
            for (; g.k < g.s.length; g.k++) { const a = g.s[g.k - 1], b = g.s[g.k]; L.lineWidth = g.w * pressure(g.cum[g.k] / g.len); L.beginPath(); L.moveTo(a[0], a[1]); L.lineTo(b[0], b[1]); L.stroke(); }
          }
        }

        // 2) Text in der Sprechblase (Stift schreibt mit)
        const tu = bub || caption ? (t - tText) / textMs : -1;
        if (caption && tu > 0 && tu < 1) {
          const n = caption.lines.length, li = Math.min(n - 1, Math.floor(tu * n)), lu = tu * n - li;
          ctx.font = bubFont(caption.size);
          const lw = ctx.measureText(caption.lines[li]).width;
          pen = [caption.x + lw * lu, caption.y + li * caption.lh + caption.size * 0.2 + Math.sin(t / 45) * 4];
          lift = 0;
        }
        if (bub && tu > 0 && tu < 1) {
          const n = bub.lines.length, li = Math.min(n - 1, Math.floor(tu * n)), lu = tu * n - li;
          ctx.font = bubFont(bub.size);
          const lw = ctx.measureText(bub.lines[li]).width;
          const y0 = bub.cy - ((n - 1) * bub.lh) / 2;
          pen = [bub.cx - lw / 2 + lw * lu, y0 + li * bub.lh + bub.size * 0.25 + Math.sin(t / 45) * 4];
          lift = 0;
        }

        // 3) Ausmalen: Fläche für Fläche (Gesicht → Haare → Kleidung → Details → Hintergrund)
        const ct = t - tColor;
        if (ct > 0) {
          plan.forEach((p, i) => {
            const u = (ct - p.t0) / p.d;
            if (u <= 0 || paints[i].done >= paints[i].path.length) return;
            const P = paints[i];
            const upto = Math.min(P.path.length, Math.ceil(ease(Math.min(1, u)) * P.path.length));
            for (; P.done < upto; P.done++) {
              const [x, y] = P.path[P.done];
              const rr = P.rad * (0.85 + Math.random() * 0.3);
              const gr = P.pctx.createRadialGradient(x, y, 0, x, y, rr);
              gr.addColorStop(0, "rgba(0,0,0,0.75)"); gr.addColorStop(0.75, "rgba(0,0,0,0.45)"); gr.addColorStop(1, "rgba(0,0,0,0)");
              P.pctx.fillStyle = gr; P.pctx.beginPath(); P.pctx.arc(x, y, rr, 0, Math.PI * 2); P.pctx.fill();
            }
            if (u >= 1) { P.pctx.fillStyle = "#000"; P.pctx.fillRect(0, 0, P.bw, P.bh); P.done = P.path.length; }
            const T = P.tmp.getContext("2d")!;
            T.globalCompositeOperation = "source-over"; T.clearRect(0, 0, P.bw, P.bh); T.drawImage(P.paint, 0, 0);
            T.globalCompositeOperation = "destination-in"; T.drawImage(P.maskC, 0, 0);
            mx.drawImage(P.tmp, P.ox, P.oy);
            if (u < 1 && P.path.length) {
              const [hx, hy] = P.path[Math.max(0, Math.min(P.path.length - 1, upto - 1))];
              pen = [P.ox + hx, P.oy + hy]; lift = 0.15;
            }
          });
          if (ct >= colorMs) { mx.fillStyle = "#000"; mx.fillRect(0, 0, OW, OH); }
        }

        // Stift: am Ende aus dem Bild fahren
        const tPenOut = tColor + colorMs;
        if (t >= tPenOut) {
          const u = ease((t - tPenOut) / exitMs);
          pen = [lastPen[0] + (OW * 1.15 - lastPen[0]) * u, lastPen[1] + (OH * 1.1 - lastPen[1]) * u];
          lift = 1; show = u < 1;
        } else lastPen = pen;

        // 4) Zusammensetzen: Papier → Farbe → Linien → Sprechblase → Signatur → Stift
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
        if (bub && outline && t >= bubbleStart) {
          // Blase weiß hinterlegen (blendet weich ein), dann Umriss und Text
          ctx.save();
          ctx.globalAlpha = Math.min(1, (t - bubbleStart) / 500);
          ctx.fillStyle = "#fffdf8";
          bubblePath(ctx, outline);
          ctx.fill();
          ctx.restore();
          ctx.drawImage(bubC, 0, 0);
          if (tu > 0) {
            ctx.save();
            ctx.font = bubFont(bub.size);
            ctx.fillStyle = INK; ctx.strokeStyle = INK; ctx.lineWidth = 1.6; ctx.lineJoin = "round";
            ctx.textAlign = "center"; ctx.textBaseline = "middle";
            const n = bub.lines.length, y0 = bub.cy - ((n - 1) * bub.lh) / 2;
            bub.lines.forEach((ln, i) => {
              const lu = Math.max(0, Math.min(1, tu * n - i));
              if (lu <= 0) return;
              const lw = ctx.measureText(ln).width, y = y0 + i * bub.lh;
              ctx.save();
              ctx.beginPath(); ctx.rect(bub.cx - lw / 2 - 6, y - bub.size, (lw + 12) * lu, bub.size * 2); ctx.clip();
              ctx.translate(bub.cx, y); ctx.rotate(-0.025);
              ctx.strokeText(ln, 0, 0); ctx.fillText(ln, 0, 0);
              ctx.restore();
            });
            ctx.restore();
          }
        }

        if (caption && tu > 0) {
          ctx.save();
          ctx.font = bubFont(caption.size);
          ctx.fillStyle = INK; ctx.strokeStyle = INK; ctx.lineWidth = 1.2; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
          caption.lines.forEach((ln, i) => {
            const lu = Math.max(0, Math.min(1, tu * caption.lines.length - i));
            if (lu <= 0) return;
            const lw = ctx.measureText(ln).width, y = caption.y + i * caption.lh;
            ctx.save();
            ctx.beginPath(); ctx.rect(caption.x - 6, y - caption.size, (lw + 12) * lu, caption.size * 1.6); ctx.clip();
            ctx.translate(caption.x, y); ctx.rotate(-0.02);
            ctx.strokeText(ln, 0, 0); ctx.fillText(ln, 0, 0);
            ctx.restore();
          });
          ctx.restore();
        }

        const st = (t - tSign) / signMs;
        if (st > 0 && name.trim()) {
          const label = name.trim();
          ctx.save();
          ctx.font = `600 64px ${handFont()}`;
          const tw = ctx.measureText(label).width;
          ctx.translate(OW * 0.9, IY + IH + 62); ctx.rotate(-0.05);
          ctx.save();
          ctx.beginPath(); ctx.rect(-tw - 10, -70, (tw + 20) * Math.min(1, st / 0.75), 90); ctx.clip();
          ctx.fillStyle = "#2a1d21"; ctx.textAlign = "right"; ctx.fillText(label, 0, 0);
          ctx.restore();
          const su = Math.max(0, Math.min(1, (st - 0.7) / 0.3));
          if (su > 0) {
            ctx.strokeStyle = "#2a1d21"; ctx.lineWidth = 2.8; ctx.lineCap = "round";
            ctx.beginPath();
            const steps = Math.ceil(40 * su);
            for (let i = 0; i <= steps; i++) {
              const q2 = i / 40, x = -tw * 0.95 + tw * 1.05 * q2, y = 18 - Math.sin(q2 * Math.PI) * 6 + q2 * 4;
              if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
            }
            ctx.stroke();
          }
          ctx.restore();
        }

        if (show && t < tPenOut + exitMs) drawPen(ctx, pen[0], pen[1], lift, -0.62 + Math.sin(t / 420) * 0.04);

        if (t < tEnd) rafRef.current = requestAnimationFrame(frameFn);
        else setPhase("fertig");
      };
      rafRef.current = requestAnimationFrame(frameFn);
    }, 60);
  }

  const busy = phase === "ki" || phase === "zerlegen" || phase === "zeichnen";

  return (
    <div style={{ maxWidth: 560, margin: "0 auto", padding: "max(16px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) 40px max(16px, env(safe-area-inset-left))", color: "#f3ebe0", fontFamily: "var(--vb-font-ui), system-ui, sans-serif" }}>
      <p style={{ margin: 0, fontSize: 11, letterSpacing: ".2em", textTransform: "uppercase", color: "#d9b26a", fontWeight: 700 }}>Labor · nur für dich sichtbar</p>
      <h1 style={{ margin: "6px 0 4px", fontSize: 26, fontWeight: 800 }}>Live-Karikatur</h1>
      <a href="/admin/labor/atelier" style={{ display: "inline-block", margin: "0 0 14px", fontSize: 14, color: "#d9b26a" }}>→ Startbildschirm fürs Gemälde ansehen</a>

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
        <label style={{ display: "block" }}>
          <span style={lbl}>Spruch in der Sprechblase (leer = keine Blase) · {message.length}/{BUBBLE_MAX}</span>
          <input value={message} onChange={(e) => setMessage(e.target.value.slice(0, BUBBLE_MAX))} maxLength={BUBBLE_MAX} placeholder="z. B. Congrats Anna & Tom!" style={field} />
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
