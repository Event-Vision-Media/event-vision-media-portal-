"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PhotoCategory } from "@/lib/photo-game";

/**
 * Foto-Spiel für die Gäste: Glücksrad (wischen oder tippen) mit Tick-Ton, Vibration und wippendem Zeiger.
 * Ergebnis: Blitz + Auslöser-Geräusch, die Aufgabe erscheint auf einem Polaroid, das sich „entwickelt“.
 */
const COLORS = ["#e8566f", "#f2c25b", "#2fb5a5", "#8f63d6", "#f08a4b", "#4b9fe0"];
const INK_ON = ["#fff", "#2a1b10", "#fff", "#fff", "#2a1b10", "#fff"];
const TAU = Math.PI * 2;
const norm = (a: number) => ((a % TAU) + TAU) % TAU;

function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v + v * amt)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

const CSS = `
.pw{--gold:#f2c25b;--gold-deep:#b8862b;--cream:#fbf5ea;--ink:#241a22;--muted:#c9b5cf;
  color:var(--cream);font-family:var(--vb-font-ui),system-ui,sans-serif;display:flex;flex-direction:column;align-items:center;gap:14px}
.pw .eyebrow{font:700 12px/1 var(--vb-font-ui),sans-serif;letter-spacing:.22em;text-transform:uppercase;color:var(--gold);display:flex;align-items:center;gap:10px}
.pw .eyebrow::before,.pw .eyebrow::after{content:"";width:22px;height:1px;background:currentColor;opacity:.6}
.pw h1{margin:0;text-align:center;text-wrap:balance;font:800 clamp(27px,7.4vw,38px)/1.05 var(--vb-font-ui),sans-serif;letter-spacing:-.01em}
.pw .wrap{position:relative;width:min(92vw,430px);aspect-ratio:1;max-width:100%;touch-action:none;user-select:none;-webkit-user-select:none}
.pw canvas.wheel{width:100%;height:100%;display:block;cursor:grab;-webkit-tap-highlight-color:transparent}
.pw canvas.wheel:active{cursor:grabbing}
.pw .hint{margin:0;font-size:14px;color:var(--muted);text-align:center}
.pw .spin{appearance:none;border:0;cursor:pointer;font:800 18px/1 var(--vb-font-ui),sans-serif;letter-spacing:.04em;color:var(--ink);padding:17px 38px;border-radius:999px;
  background:linear-gradient(180deg,#ffe39a,var(--gold) 55%,var(--gold-deep));box-shadow:0 6px 0 #7a5418,0 12px 28px rgba(0,0,0,.45),inset 0 1px 0 rgba(255,255,255,.7);transition:transform .08s,box-shadow .08s}
.pw .spin:active{transform:translateY(5px);box-shadow:0 1px 0 #7a5418,0 6px 14px rgba(0,0,0,.4),inset 0 1px 0 rgba(255,255,255,.7)}
.pw .spin:disabled{filter:grayscale(.4) brightness(.8);cursor:default}
.pw button:focus-visible{outline:3px solid #fff;outline-offset:3px}
.pw .sound{position:fixed;top:calc(12px + env(safe-area-inset-top,0px));right:calc(12px + env(safe-area-inset-right,0px));width:42px;height:42px;border-radius:50%;
  border:1px solid rgba(242,194,91,.35);background:rgba(34,18,43,.7);color:var(--gold);font-size:18px;cursor:pointer;z-index:5}
.pw .brand{margin-top:8px;font-size:12px;color:var(--muted);letter-spacing:.04em;text-align:center}
.pw .brand strong{color:var(--cream)}
.pw-flash{position:fixed;inset:0;background:#fff;opacity:0;pointer-events:none;z-index:40}
.pw-flash.go{animation:pwflash .55s ease-out}
@keyframes pwflash{0%{opacity:.95}100%{opacity:0}}
.pw-confetti{position:fixed;inset:0;pointer-events:none;z-index:36;width:100%;height:100%}
.pw-result{position:fixed;inset:0;z-index:35;display:grid;place-items:center;background:rgba(20,8,26,.74);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);
  padding:calc(20px + env(safe-area-inset-top,0px)) max(16px,env(safe-area-inset-right,0px)) calc(20px + env(safe-area-inset-bottom,0px)) max(16px,env(safe-area-inset-left,0px))}
.pw-result .inner{display:flex;flex-direction:column;align-items:center;gap:18px;width:min(360px,100%);font-family:var(--vb-font-ui),system-ui,sans-serif;color:#fbf5ea}
.pw-pol{width:100%;box-sizing:border-box;background:#fbf5ea;color:#241a22;padding:14px 14px 18px;border-radius:4px;box-shadow:0 30px 60px rgba(0,0,0,.55);transform:rotate(-3deg);animation:pwdrop .7s cubic-bezier(.2,1.3,.4,1) both}
@keyframes pwdrop{from{transform:translateY(70px) rotate(6deg) scale(.9);opacity:0}to{transform:rotate(-3deg);opacity:1}}
.pw-photo{aspect-ratio:1/.86;border-radius:2px;position:relative;overflow:hidden;display:grid;place-items:center;text-align:center;animation:pwdev 2.2s ease-out .25s both}
.pw-photo::after{content:"";position:absolute;inset:0;opacity:.18;mix-blend-mode:overlay;background-image:radial-gradient(rgba(255,255,255,.9) 1px,transparent 1px);background-size:3px 3px}
@keyframes pwdev{from{filter:brightness(.15) sepia(1) contrast(.6)}60%{filter:brightness(.8) sepia(.4)}to{filter:none}}
.pw-photo .cat{font:800 clamp(30px,10vw,44px)/.98 var(--vb-font-ui),sans-serif;padding:0 12px;text-wrap:balance;text-shadow:0 3px 0 rgba(0,0,0,.15)}
.pw-photo .tag{position:absolute;top:10px;left:10px;font:700 10px/1 var(--vb-font-ui),sans-serif;letter-spacing:.18em;text-transform:uppercase;color:rgba(255,255,255,.88)}
.pw-cap{margin:14px 4px 0;font:600 26px/1.15 var(--vb-font-hand),"Comic Sans MS",cursive;color:#2d2330;text-wrap:balance}
.pw-steps{display:flex;gap:8px;width:100%}
.pw-steps div{flex:1;min-width:0;text-align:center;font-size:12.5px;line-height:1.3;padding:10px 6px;border-radius:12px;background:rgba(255,255,255,.07);border:1px solid rgba(242,194,91,.22)}
.pw-steps b{display:block;font:800 17px/1 var(--vb-font-ui),sans-serif;color:#f2c25b;margin-bottom:4px}
.pw-row{display:flex;gap:10px;flex-wrap:wrap;justify-content:center}
.pw-ghost{appearance:none;cursor:pointer;border-radius:999px;padding:13px 20px;font:700 15px/1 var(--vb-font-ui),sans-serif;color:#fbf5ea;background:transparent;border:1px solid rgba(251,245,234,.35)}
@media (prefers-reduced-motion:reduce){.pw-pol,.pw-photo{animation-duration:.01s;animation-delay:0s}}
`;

export function PhotoWheel({ title, categories, spinUrl }: { title: string; categories: PhotoCategory[]; spinUrl: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const confettiRef = useRef<HTMLCanvasElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const againRef = useRef<HTMLButtonElement>(null);
  const [result, setResult] = useState<{ ci: number; task: string; key: number } | null>(null);
  const [spinning, setSpinning] = useState(false);
  const [soundOn, setSoundOn] = useState(true);

  // Veränderliche Werte für die Animation (kein Re-Render pro Frame)
  const s = useRef({
    rot: 0, omega: 0, spinning: false, flap: 0, flapV: 0, lastPeg: 0, celebrate: 0,
    dragging: false, moved: false, dragAngle: 0, samples: [] as { t: number; a: number }[],
    W: 0, DPR: 1, font: "system-ui, sans-serif", sound: true, touched: false, audio: null as AudioContext | null, lastTick: 0,
    used: {} as Record<number, number[]>, parts: [] as any[], cfRun: false, reduce: false,
  });
  const n = categories.length;

  const ensureAudio = useCallback(() => {
    const st = s.current;
    st.touched = true; // erst nach echter Berührung vibrieren (Browser blockt es sonst)
    if (!st.sound) return;
    try {
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      st.audio = st.audio || new AC();
      if (st.audio.state === "suspended") st.audio.resume();
    } catch {
      st.audio = null;
    }
  }, []);

  const pickTask = useCallback(
    (ci: number) => {
      const st = s.current;
      const list = categories[ci][1];
      const used = (st.used[ci] = st.used[ci] || []);
      if (used.length >= list.length) used.length = 0;
      let i: number;
      do i = Math.floor(Math.random() * list.length);
      while (used.includes(i) && list.length > 1);
      used.push(i);
      return list[i];
    },
    [categories]
  );

  useEffect(() => {
    const st = s.current;
    st.reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const fam = getComputedStyle(canvas).getPropertyValue("--vb-font-ui").trim();
    st.font = `${fam ? fam + ", " : ""}system-ui, sans-serif`;

    const wrapText = (text: string, maxW: number, font: string) => {
      ctx.font = font;
      const words = text.split(" "), lines: string[] = [];
      let line = "";
      for (const w of words) {
        const test = line ? `${line} ${w}` : w;
        if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = w; } else line = test;
      }
      if (line) lines.push(line);
      return lines.slice(0, 2);
    };

    const draw = (t: number) => {
      const S = st.W * st.DPR, c = S / 2;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, S, S);
      if (!S) return;
      const R = S * 0.44, rimW = S * 0.045, seg = TAU / n;
      // Rand mit Glühbirnen
      ctx.beginPath(); ctx.arc(c, c, R + rimW, 0, TAU);
      const rimG = ctx.createLinearGradient(0, 0, S, S); rimG.addColorStop(0, "#ffe7a6"); rimG.addColorStop(0.5, "#c8922f"); rimG.addColorStop(1, "#7d5317");
      ctx.fillStyle = rimG; ctx.fill();
      ctx.beginPath(); ctx.arc(c, c, R + rimW * 0.28, 0, TAU); ctx.fillStyle = "#3b1a45"; ctx.fill();
      const bulbs = 24;
      for (let i = 0; i < bulbs; i++) {
        const a = (i / bulbs) * TAU;
        const x = c + Math.cos(a) * (R + rimW * 0.64), y = c + Math.sin(a) * (R + rimW * 0.64);
        const k = (i + Math.floor(t / 70)) % 4;
        const on = st.celebrate > 0 ? Math.floor(t / 140) % 2 === i % 2 : st.spinning ? k === 0 || k === 1 : 0.55 + 0.45 * Math.sin(t / 700 + i * 0.6) > 0.5;
        ctx.beginPath(); ctx.arc(x, y, rimW * 0.22, 0, TAU);
        if (on) { ctx.shadowColor = "rgba(255,226,140,.95)"; ctx.shadowBlur = S * 0.025; ctx.fillStyle = "#fff4c9"; } else { ctx.shadowBlur = 0; ctx.fillStyle = "#8a6a3a"; }
        ctx.fill(); ctx.shadowBlur = 0;
      }
      // Felder
      ctx.save(); ctx.translate(c, c); ctx.rotate(st.rot - Math.PI / 2);
      for (let i = 0; i < n; i++) {
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, R, i * seg, (i + 1) * seg); ctx.closePath();
        const g = ctx.createRadialGradient(0, 0, R * 0.2, 0, 0, R);
        g.addColorStop(0, COLORS[i % 6]); g.addColorStop(1, shade(COLORS[i % 6], -0.18));
        ctx.fillStyle = g; ctx.fill();
        ctx.strokeStyle = "rgba(255,240,200,.55)"; ctx.lineWidth = S * 0.004; ctx.stroke();
        ctx.save(); ctx.rotate(i * seg + seg / 2);
        ctx.fillStyle = INK_ON[i % 6]; ctx.textAlign = "right"; ctx.textBaseline = "middle";
        const font = `800 ${Math.round(S * 0.046)}px ${st.font}`;
        const lines = wrapText(categories[i][0], R * 0.56, font);
        ctx.font = font;
        lines.forEach((ln, k) => ctx.fillText(ln, R * 0.9, (k - (lines.length - 1) / 2) * S * 0.05));
        ctx.restore();
      }
      for (let i = 0; i < n * 2; i++) {
        const a = (i * seg) / 2;
        ctx.beginPath(); ctx.arc(Math.cos(a) * R * 0.965, Math.sin(a) * R * 0.965, S * 0.008, 0, TAU);
        ctx.fillStyle = "#fff3cf"; ctx.fill();
      }
      ctx.restore();
      // Nabe als Kameraobjektiv
      const hub = S * 0.105;
      const hg = ctx.createRadialGradient(c - hub * 0.3, c - hub * 0.3, hub * 0.1, c, c, hub);
      hg.addColorStop(0, "#5a5560"); hg.addColorStop(1, "#141016");
      ctx.beginPath(); ctx.arc(c, c, hub, 0, TAU); ctx.fillStyle = hg; ctx.fill();
      ctx.lineWidth = S * 0.012; ctx.strokeStyle = "#e9b956"; ctx.stroke();
      ctx.beginPath(); ctx.arc(c, c, hub * 0.68, 0, TAU); ctx.lineWidth = S * 0.004; ctx.strokeStyle = "rgba(255,255,255,.25)"; ctx.stroke();
      const lg = ctx.createRadialGradient(c, c, 0, c, c, hub * 0.5);
      lg.addColorStop(0, "#3a4f8f"); lg.addColorStop(0.6, "#1b2340"); lg.addColorStop(1, "#0b0d16");
      ctx.beginPath(); ctx.arc(c, c, hub * 0.5, 0, TAU); ctx.fillStyle = lg; ctx.fill();
      ctx.beginPath(); ctx.ellipse(c - hub * 0.17, c - hub * 0.2, hub * 0.14, hub * 0.08, -0.6, 0, TAU); ctx.fillStyle = "rgba(255,255,255,.55)"; ctx.fill();
      // Zeiger
      ctx.save(); ctx.translate(c, c - R - rimW * 0.55); ctx.rotate(st.flap);
      ctx.beginPath(); ctx.moveTo(-S * 0.04, -S * 0.03); ctx.lineTo(S * 0.04, -S * 0.03); ctx.lineTo(0, S * 0.075); ctx.closePath();
      const pg = ctx.createLinearGradient(0, -S * 0.03, 0, S * 0.075); pg.addColorStop(0, "#fff7dc"); pg.addColorStop(1, "#d9a441");
      ctx.shadowColor = "rgba(0,0,0,.45)"; ctx.shadowBlur = S * 0.015; ctx.shadowOffsetY = S * 0.006;
      ctx.fillStyle = pg; ctx.fill(); ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      ctx.beginPath(); ctx.arc(0, -S * 0.012, S * 0.014, 0, TAU); ctx.fillStyle = "#7d5317"; ctx.fill();
      ctx.restore();
    };

    const resize = () => {
      st.DPR = Math.min(window.devicePixelRatio || 1, 2.5);
      st.W = canvas.getBoundingClientRect().width;
      canvas.width = Math.round(st.W * st.DPR);
      canvas.height = Math.round(st.W * st.DPR);
    };
    resize();
    window.addEventListener("resize", resize);
    document.fonts?.ready.then(resize).catch(() => {});

    let raf = 0, lastT = performance.now();
    const frame = (t: number) => {
      const dt = Math.min(0.05, (t - lastT) / 1000);
      lastT = t;
      if (st.spinning && !st.dragging) {
        st.rot += st.omega * dt;
        st.omega *= Math.exp(-0.55 * dt);
        const dec = 1.15 * dt * Math.sign(st.omega);
        st.omega = Math.abs(st.omega) <= Math.abs(dec) ? 0 : st.omega - dec;
        if (st.omega === 0) finishRef.current();
      }
      const peg = Math.floor(st.rot / (TAU / n / 2));
      if (peg !== st.lastPeg) {
        const dir = peg > st.lastPeg ? 1 : -1;
        st.lastPeg = peg;
        if (st.spinning || st.dragging) {
          tickRef.current();
          st.flapV -= dir * Math.min(14, 4 + Math.abs(st.omega) * 0.6);
        }
      }
      st.flapV += -st.flap * 260 * dt;
      st.flapV *= Math.exp(-14 * dt);
      st.flap = Math.max(-0.6, Math.min(0.6, st.flap + st.flapV * dt));
      if (st.celebrate > 0) st.celebrate -= dt;
      draw(t);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [categories, n]);

  // Ton & Haptik
  const tickRef = useRef(() => {});
  tickRef.current = () => {
    const st = s.current, now = performance.now();
    if (now - st.lastTick < 28) return;
    st.lastTick = now;
    if (st.touched) try { navigator.vibrate?.(6); } catch {}
    const a = st.audio;
    if (!a || !st.sound) return;
    const o = a.createOscillator(), g = a.createGain();
    o.type = "square"; o.frequency.value = 1900 + Math.random() * 300;
    g.gain.setValueAtTime(0.06, a.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + 0.025);
    o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + 0.03);
  };
  const shutter = () => {
    const st = s.current, a = st.audio;
    if (st.touched) try { navigator.vibrate?.([18, 40, 30]); } catch {}
    if (!a || !st.sound) return;
    const burst = (t: number, dur: number, vol: number) => {
      const len = Math.floor(a.sampleRate * dur), buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
      const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
      src.buffer = buf; f.type = "bandpass"; f.frequency.value = 2600; f.Q.value = 0.7; g.gain.value = vol;
      src.connect(f).connect(g).connect(a.destination); src.start(a.currentTime + t);
    };
    burst(0, 0.05, 0.9);
    burst(0.085, 0.07, 0.6);
  };

  const confetti = (main: string) => {
    const st = s.current, cf = confettiRef.current;
    if (st.reduce || !cf) return;
    const cx = cf.getContext("2d")!;
    cf.width = innerWidth * st.DPR; cf.height = innerHeight * st.DPR;
    const palette = [main, "#f2c25b", "#fff4c9", "#e8566f", "#2fb5a5"];
    for (let i = 0; i < 140; i++) {
      st.parts.push({ x: innerWidth / 2 + (Math.random() - 0.5) * 80, y: innerHeight * 0.42, vx: (Math.random() - 0.5) * 900, vy: -Math.random() * 900 - 250,
        r: Math.random() * TAU, vr: (Math.random() - 0.5) * 12, w: 6 + Math.random() * 6, h: 3 + Math.random() * 5, c: palette[i % palette.length], life: 2.6 + Math.random() });
    }
    if (st.cfRun) return;
    st.cfRun = true;
    let lt = performance.now();
    const step = (t: number) => {
      const dt = Math.min(0.05, (t - lt) / 1000); lt = t;
      cx.setTransform(st.DPR, 0, 0, st.DPR, 0, 0); cx.clearRect(0, 0, innerWidth, innerHeight);
      st.parts = st.parts.filter((p) => (p.life -= dt) > 0);
      for (const p of st.parts) {
        p.vy += 1500 * dt; p.vx *= Math.exp(-1.6 * dt); p.vy *= Math.exp(-0.9 * dt);
        p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt;
        cx.save(); cx.translate(p.x, p.y); cx.rotate(p.r); cx.globalAlpha = Math.min(1, p.life);
        cx.fillStyle = p.c; cx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r * 1.7)) + 1); cx.restore();
      }
      if (st.parts.length) requestAnimationFrame(step);
      else { st.cfRun = false; cx.clearRect(0, 0, innerWidth, innerHeight); }
    };
    requestAnimationFrame(step);
  };

  const finishRef = useRef(() => {});
  finishRef.current = () => {
    const st = s.current;
    st.spinning = false;
    const ci = Math.floor(norm(-st.rot) / (TAU / n)) % n;
    const task = pickTask(ci);
    setTimeout(() => {
      shutter();
      const f = flashRef.current;
      if (f) { f.classList.remove("go"); void f.offsetWidth; f.classList.add("go"); }
      setResult({ ci, task, key: Date.now() });
      st.celebrate = 2.5;
      confetti(COLORS[ci % 6]);
      setSpinning(false);
    }, st.reduce ? 50 : 380);
  };

  const spin = (power?: number) => {
    const st = s.current;
    if (st.spinning) return;
    ensureAudio();
    setResult(null);
    const p = power ?? 15 + Math.random() * 7;
    st.omega = st.reduce ? Math.sign(p) * 9 : p;
    st.spinning = true;
    setSpinning(true);
    fetch(spinUrl, { method: "POST", keepalive: true }).catch(() => {});
  };

  // Wischen / Antippen
  const angleAt = (e: React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2));
  };
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = s.current;
    if (st.spinning) return;
    ensureAudio();
    st.dragging = true; st.moved = false;
    e.currentTarget.setPointerCapture(e.pointerId);
    st.dragAngle = angleAt(e);
    st.samples = [{ t: performance.now(), a: st.rot }];
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = s.current;
    if (!st.dragging) return;
    const a = angleAt(e);
    let d = a - st.dragAngle;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    st.dragAngle = a;
    st.rot += d;
    if (Math.abs(st.rot - st.samples[0].a) > 0.04) st.moved = true;
    st.samples.push({ t: performance.now(), a: st.rot });
    if (st.samples.length > 8) st.samples.shift();
  };
  const onUp = () => {
    const st = s.current;
    if (!st.dragging) return;
    st.dragging = false;
    if (!st.moved) return spin();
    const a = st.samples[0], b = st.samples[st.samples.length - 1];
    const dt = Math.max(0.016, (b.t - a.t) / 1000);
    const w = (b.a - a.a) / dt;
    const dir = Math.sign(w) || 1;
    spin(dir * Math.min(32, Math.max(11, Math.abs(w) * 1.1)));
  };

  useEffect(() => {
    if (result) againRef.current?.focus({ preventScroll: true });
  }, [result]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setResult(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const col = result ? COLORS[result.ci % 6] : COLORS[0];

  return (
    <div className="pw">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <button
        type="button"
        className="sound"
        aria-label={soundOn ? "Ton aus" : "Ton an"}
        onClick={() => {
          const on = !soundOn;
          setSoundOn(on);
          s.current.sound = on;
          if (on) ensureAudio();
        }}
      >
        {soundOn ? "🔊" : "🔇"}
      </button>
      <div className="eyebrow">Foto-Spiel</div>
      <h1>{title}</h1>
      <div className="wrap">
        <canvas
          ref={canvasRef}
          className="wheel"
          role="img"
          aria-label="Glücksrad mit Foto-Aufgaben"
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
        />
      </div>
      <p className="hint">{spinning ? "Und es dreht sich …" : "Schwung holen: übers Rad wischen – oder einfach tippen."}</p>
      <button type="button" className="spin" disabled={spinning} onClick={() => spin()}>
        Drehen!
      </button>
      <div className="brand">
        Ein Spiel von <strong>Event Vision Media</strong> · Fotobox &amp; Fotospiegel
      </div>

      <div ref={flashRef} className="pw-flash" />
      <canvas ref={confettiRef} className="pw-confetti" />
      {result && (
        <div className="pw-result" onClick={(e) => { if (e.target === e.currentTarget) setResult(null); }}>
          <div className="inner">
            <div className="pw-pol" key={result.key}>
              <div className="pw-photo" style={{ background: `radial-gradient(120% 90% at 30% 20%, ${shade(col, 0.25)}, ${col} 45%, ${shade(col, -0.35)})` }}>
                <span className="tag">Foto-Aufgabe</span>
                <span className="cat" style={{ color: INK_ON[result.ci % 6] }}>{categories[result.ci][0]}</span>
              </div>
              <p className="pw-cap">{result.task}</p>
            </div>
            <div className="pw-steps" aria-label="So geht's">
              <div><b>1</b>Aufgabe merken</div>
              <div><b>2</b>Ab vor die Box</div>
              <div><b>3</b>Auslöser drücken</div>
            </div>
            <div className="pw-row">
              <button ref={againRef} type="button" className="spin" onClick={() => spin()}>Nochmal drehen</button>
              <button type="button" className="pw-ghost" onClick={() => setResult({ ci: result.ci, task: pickTask(result.ci), key: Date.now() })}>Andere Aufgabe</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
