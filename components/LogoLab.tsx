/* 測試網站「Logo」分頁：十款品牌開場動畫（只在 order.html，App 本身沒用到）。
   全部用同一套 canvas 時間軸畫，最後都停在 App 的「Abai」手寫字標向量（components/AbaiLogo.tsx 的 ABAI_LOGO_D）。
   前三款是 ASCII 風格。每款約 5 秒，每 6.5 秒自動重播。 */
import React, { useEffect, useRef, useState } from 'react';
import { ABAI_LOGO_D } from './AbaiLogo';

const W = 340, H = 200, LW = 280, LH = LW * 342 / 737, OX = (W - LW) / 2, OY = (H - LH) / 2, K = LW / 737;
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const eOut = (x: number) => 1 - Math.pow(1 - x, 3);
const eInOut = (x: number) => (x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const eBack = (x: number) => { const c = 1.7; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
const hash = (i: number) => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

type Kit = { logo: HTMLCanvasElement; path: Path2D; inside: (x: number, y: number) => boolean; edge: (x: number, y: number) => boolean };
let kitCache: Kit | null = null;
function kit(): Kit {
  if (kitCache) return kitCache;
  const path = new Path2D(ABAI_LOGO_D);
  const logo = document.createElement('canvas'); logo.width = W * 2; logo.height = H * 2;
  const g = logo.getContext('2d')!; g.setTransform(K * 2, 0, 0, K * 2, OX * 2, OY * 2); g.fillStyle = '#fff'; g.fill(path, 'evenodd');
  const small = document.createElement('canvas'); small.width = W; small.height = H;
  const s = small.getContext('2d')!; s.drawImage(logo, 0, 0, W, H);
  const a = s.getImageData(0, 0, W, H).data;
  const inside = (x: number, y: number) => { x |= 0; y |= 0; return x >= 0 && y >= 0 && x < W && y < H && a[(y * W + x) * 4 + 3] > 120; };
  const edge = (x: number, y: number) => inside(x, y) && (!inside(x - 3, y) || !inside(x + 3, y) || !inside(x, y - 3) || !inside(x, y + 3));
  return (kitCache = { logo, path, inside, edge });
}
const drawLogo = (c: CanvasRenderingContext2D, k: Kit, alpha = 1) => { if (alpha <= 0) return; c.save(); c.globalAlpha = alpha; c.drawImage(k.logo, 0, 0, W, H); c.restore(); };
const glowLogo = (c: CanvasRenderingContext2D, k: Kit, alpha: number, blur: number, color = 'rgba(170,200,255,.9)') => { if (alpha <= 0) return; c.save(); c.globalAlpha = alpha; c.shadowColor = color; c.shadowBlur = blur; c.drawImage(k.logo, 0, 0, W, H); c.restore(); };
function sheen(c: CanvasRenderingContext2D, k: Kit, p: number, color = 'rgba(180,210,255,1)') {
  if (p <= 0 || p >= 1) return;
  const x = -80 + p * (W + 160), g = c.createLinearGradient(x - 50, 0, x + 50, 0);
  g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.5, color); g.addColorStop(1, 'rgba(255,255,255,0)');
  const tmp = document.createElement('canvas'); tmp.width = W; tmp.height = H; const t = tmp.getContext('2d')!;
  t.drawImage(k.logo, 0, 0, W, H); t.globalCompositeOperation = 'source-in'; t.fillStyle = g; t.fillRect(0, 0, W, H);
  c.drawImage(tmp, 0, 0);
}
function star(c: CanvasRenderingContext2D, x: number, y: number, p: number, size = 16) {
  if (p <= 0 || p >= 1) return;
  const s = Math.sin(p * Math.PI) * size, r = p * 1.6;
  c.save(); c.translate(x, y); c.rotate(r); c.fillStyle = '#fff'; c.shadowColor = '#fff'; c.shadowBlur = 10;
  c.beginPath(); c.moveTo(0, -s); c.quadraticCurveTo(s * .12, -s * .12, s, 0); c.quadraticCurveTo(s * .12, s * .12, 0, s);
  c.quadraticCurveTo(-s * .12, s * .12, -s, 0); c.quadraticCurveTo(-s * .12, -s * .12, 0, -s); c.fill(); c.restore();
}
const DOT = [OX + 672 * K, OY + 150 * K];
const finale = (c: CanvasRenderingContext2D, k: Kit, t: number, from: number) => { sheen(c, k, seg(t, from, from + .9)); star(c, DOT[0], DOT[1], seg(t, from + .6, from + 1.5)); };

/* ── ASCII 共用 ── */
const CELL = 7, COLS = Math.ceil(W / CELL), ROWS = Math.ceil(H / (CELL * 1.4));
const RAMP = ' .:-=+*#%@', GLYPH = '01アイウエオカキクケコABAI#$%&*+=<>/\\|{}[]';
const ascii = (c: CanvasRenderingContext2D) => { c.font = `600 ${CELL + 2}px ui-monospace, Menlo, monospace`; c.textAlign = 'center'; c.textBaseline = 'middle'; };
const cells = (fn: (cx: number, cy: number, i: number, x: number, y: number) => void) => {
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) fn(x * CELL + CELL / 2, y * CELL * 1.4 + CELL * .7, y * COLS + x, x, y);
};

type Draw = (c: CanvasRenderingContext2D, t: number, k: Kit) => void;
const DESIGNS: { name: string; note: string; draw: Draw }[] = [
  { name: 'ASCII 解碼', note: '整面亂碼閃動→由左到右解碼，字裡的字元鎖定成明暗→收成清楚的字標', draw: (c, t, k) => {
    ascii(c); const lock = seg(t, .6, 2.4), solid = eOut(seg(t, 2.7, 3.3));
    cells((x, y, i, gx) => {
      const ins = k.inside(x, y), my = lock * (COLS + 12) - gx - hash(i) * 10 > 0;
      const a = ins ? 1 : Math.max(0, .35 - lock * .5) * (hash(i + 9) > .5 ? 1 : .4);
      if (a <= 0) return;
      const ch = my && ins ? RAMP[k.edge(x, y) ? 9 : 6 + ((i % 3))] : GLYPH[(Math.floor(t * 18 + hash(i) * 50)) % GLYPH.length];
      c.fillStyle = my && ins ? `rgba(255,255,255,${(1 - solid) * a})` : `rgba(120,255,170,${a * (1 - solid)})`;
      c.fillText(ch, x, y);
    });
    glowLogo(c, k, solid, 18 * (1 - seg(t, 3.3, 4))); finale(c, k, t, 3.4);
  } },
  { name: 'ASCII 雨落', note: '字元像雨一樣一欄欄落下→落進字裡堆疊、按明暗換字元→白光一閃變成字標', draw: (c, t, k) => {
    ascii(c); const solid = eOut(seg(t, 2.9, 3.4));
    for (let gx = 0; gx < COLS; gx++) {
      const sp = 1.4 + hash(gx) * 1.2, start = hash(gx + 3) * .9;
      for (let gy = 0; gy < ROWS; gy++) {
        const x = gx * CELL + CELL / 2, y = gy * CELL * 1.4 + CELL * .7, land = start + (gy / ROWS) * sp * .9;
        const ins = k.inside(x, y), head = (t - start) * ROWS / sp;
        if (ins && t > land) { const n = k.edge(x, y) ? 9 : 5 + ((gx + gy) % 3); c.fillStyle = `rgba(255,255,255,${1 - solid})`; c.fillText(RAMP[n], x, y); }
        else if (head > gy && head - gy < 6 && t < 2.8) { c.fillStyle = `rgba(150,220,255,${(1 - (head - gy) / 6) * .8})`; c.fillText(GLYPH[(gy * 7 + gx + Math.floor(t * 12)) % GLYPH.length], x, y); }
      }
    }
    if (t > 2.85 && t < 3.2) { c.fillStyle = `rgba(255,255,255,${.5 * (1 - seg(t, 2.85, 3.2))})`; c.fillRect(0, 0, W, H); }
    glowLogo(c, k, solid, 16 * (1 - seg(t, 3.4, 4.2))); finale(c, k, t, 3.5);
  } },
  { name: 'ASCII 掃描', note: '一條掃描線往下掃，邊緣用 / \\ | - 描出字形、裡面填點→故障抖動兩下→變成字標', draw: (c, t, k) => {
    ascii(c); const scan = eInOut(seg(t, .3, 2.2)) * (H + 20), solid = eOut(seg(t, 3.0, 3.4)), glitch = (t > 2.4 && t < 2.55) || (t > 2.75 && t < 2.85);
    cells((x, y, i) => {
      if (y > scan || !k.inside(x, y)) return;
      let ch = '.';
      if (k.edge(x, y)) { const l = k.inside(x - 4, y), r = k.inside(x + 4, y), u = k.inside(x, y - 5), d = k.inside(x, y + 5); ch = !u || !d ? (l && r ? '-' : (!u && !l) || (!d && !r) ? '/' : '\\') : '|'; }
      else ch = RAMP[3 + (i % 4)];
      const off = glitch && hash(Math.floor(y) + Math.floor(t * 30)) > .6 ? (hash(i) - .5) * 14 : 0;
      c.fillStyle = `rgba(255,255,255,${(1 - solid) * (Math.abs(y - scan) < 10 ? 1 : .85)})`; c.fillText(ch, x + off, y);
    });
    if (scan < H + 10) { const g = c.createLinearGradient(0, scan - 18, 0, scan + 2); g.addColorStop(0, 'rgba(120,200,255,0)'); g.addColorStop(1, 'rgba(160,220,255,.8)'); c.fillStyle = g; c.fillRect(0, scan - 18, W, 20); }
    glowLogo(c, k, solid, 14 * (1 - seg(t, 3.4, 4.2))); finale(c, k, t, 3.5);
  } },
  { name: '霓虹點燈', note: '霓虹燈管閃爍幾下才亮穩→管內填滿白光→整體電流嗡嗡呼吸→星芒', draw: (c, t, k) => {
    const flick = [[.4, .48], [.62, .66], [.8, .95], [1.1, 1.13]].some(([a, b]) => t > a && t < b) || t > 1.3;
    c.save(); c.setTransform(K, 0, 0, K, OX, OY);
    if (flick) { c.strokeStyle = '#ff7ad9'; c.lineWidth = 7 / K * .35; c.shadowColor = '#ff4fd0'; c.shadowBlur = 22 + Math.sin(t * 40) * 3; c.stroke(k.path); c.strokeStyle = '#ffe3f6'; c.lineWidth = 2.2 / K * .35; c.shadowBlur = 6; c.stroke(k.path); }
    else if (t > .3) { c.strokeStyle = 'rgba(255,122,217,.15)'; c.lineWidth = 2; c.stroke(k.path); }
    c.restore();
    const fill = eOut(seg(t, 2.0, 2.8)); glowLogo(c, k, fill, 20 + 6 * Math.sin(t * 6), 'rgba(255,120,220,.8)');
    finale(c, k, t, 3.2);
  } },
  { name: '切片重組', note: '字被切成十幾條，左右交錯高速滑進→撞到位置回彈→紅藍分色抖一下→穩住', draw: (c, t, k) => {
    const N = 14, sh = H / N;
    for (let i = 0; i < N; i++) {
      const p = eBack(seg(t, .3 + i * .07, 1.2 + i * .07)), dir = i % 2 ? 1 : -1, dx = (1 - p) * dir * 260;
      if (p <= 0) continue;
      c.save(); c.beginPath(); c.rect(0, i * sh, W, sh + .5); c.clip(); c.globalAlpha = clamp(p * 2);
      c.drawImage(k.logo, dx, 0, W, H); c.restore();
    }
    const g = seg(t, 2.4, 2.8); if (g > 0 && g < 1) { const o = Math.sin(g * Math.PI * 4) * 5 * (1 - g);
      c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = .7; c.filter = 'none';
      const tint = (col: string, x: number) => { const tmp = document.createElement('canvas'); tmp.width = W; tmp.height = H; const q = tmp.getContext('2d')!; q.drawImage(k.logo, 0, 0, W, H); q.globalCompositeOperation = 'source-in'; q.fillStyle = col; q.fillRect(0, 0, W, H); c.drawImage(tmp, x, 0); };
      tint('#ff2a55', o); tint('#2ad4ff', -o); c.restore(); }
    finale(c, k, t, 3.0);
  } },
  { name: '翻牌看板', note: '像機場翻牌看板，一欄一欄翻過來（有翻牌的節奏感）→全部翻完一道反光', draw: (c, t, k) => {
    const N = 18, cw = W / N;
    for (let i = 0; i < N; i++) {
      const p = seg(t, .3 + i * .09 + hash(i) * .1, .75 + i * .09 + hash(i) * .1); if (p <= 0) continue;
      const flips = 2, f = p * flips, ph = f % 1, sx = Math.abs(Math.cos(ph * Math.PI)), last = f >= flips - .5;
      c.save(); c.translate(i * cw + cw / 2, 0); c.scale(p >= 1 ? 1 : sx, 1); c.translate(-(i * cw + cw / 2), 0);
      c.beginPath(); c.rect(i * cw, 0, cw + .5, H); c.clip();
      if (p >= 1 || last) c.drawImage(k.logo, 0, 0, W, H); else { c.fillStyle = 'rgba(255,255,255,.12)'; c.fillRect(i * cw + 1, OY, cw - 2, LH); }
      c.restore();
    }
    finale(c, k, t, 2.9);
  } },
  { name: '對焦馬賽克', note: '從大方塊馬賽克一格一格「咔、咔、咔」對焦變清楚，像相機對焦的節奏→清楚後光暈', draw: (c, t, k) => {
    const steps = [24, 16, 10, 6, 3, 1], i = Math.min(steps.length - 1, Math.floor(seg(t, .3, 2.4) * steps.length)), b = steps[i];
    const pop = 1 + .04 * Math.max(0, 1 - ((seg(t, .3, 2.4) * steps.length) % 1) * 4);
    c.save(); c.translate(W / 2, H / 2); c.scale(pop, pop); c.translate(-W / 2, -H / 2);
    if (b > 1) { const s = document.createElement('canvas'); s.width = Math.ceil(W / b); s.height = Math.ceil(H / b); const q = s.getContext('2d')!; q.drawImage(k.logo, 0, 0, s.width, s.height);
      c.imageSmoothingEnabled = false; c.globalAlpha = clamp(t / .5); c.drawImage(s, 0, 0, W, H); c.imageSmoothingEnabled = true; }
    else glowLogo(c, k, 1, 18 * (1 - seg(t, 2.4, 3.2)));
    c.restore(); finale(c, k, t, 2.8);
  } },
  { name: '墨水暈開', note: '幾滴墨在字的不同位置滴下、一圈圈暈開把字染滿→邊緣收乾變銳利→星芒', draw: (c, t, k) => {
    const drops = [[120, 160], [330, 90], [480, 230], [640, 170], [250, 260], [560, 120]].map(([x, y]) => [OX + x * K, OY + y * K]);
    const tmp = document.createElement('canvas'); tmp.width = W; tmp.height = H; const q = tmp.getContext('2d')!;
    q.filter = `blur(${6 * (1 - seg(t, 2.2, 2.9))}px)`;
    drops.forEach(([x, y], i) => { const p = eOut(seg(t, .3 + i * .22, 1.9 + i * .18)); if (p <= 0) return; q.fillStyle = '#fff'; q.beginPath(); q.arc(x, y, p * 120, 0, 7); q.fill(); });
    q.filter = 'none'; q.globalCompositeOperation = 'destination-in'; q.drawImage(k.logo, 0, 0, W, H);
    c.drawImage(tmp, 0, 0);
    drops.forEach(([x, y], i) => { const p = seg(t, .3 + i * .22, 1.1 + i * .22); if (p > 0 && p < 1) { c.strokeStyle = `rgba(255,255,255,${.6 * (1 - p)})`; c.lineWidth = 1; c.beginPath(); c.arc(x, y, p * 40, 0, 7); c.stroke(); } });
    finale(c, k, t, 3.0);
  } },
  { name: '網點印刷', note: '印刷網點由左到右一波波長大、彼此融合成實心→一道光掃過', draw: (c, t, k) => {
    const S = 6, solid = eOut(seg(t, 2.5, 3.0));
    c.fillStyle = `rgba(255,255,255,${1 - solid})`;
    for (let y = S / 2; y < H; y += S) for (let x = S / 2 + ((y / S) % 2) * S / 2; x < W; x += S) {
      if (!k.inside(x, y)) continue;
      const p = eOut(seg(t, .3 + (x / W) * 1.3 + Math.sin(y * .08) * .1, 1.2 + (x / W) * 1.3)); if (p <= 0) continue;
      c.beginPath(); c.arc(x, y, p * S * .62, 0, 7); c.fill();
    }
    drawLogo(c, k, solid); finale(c, k, t, 3.0);
  } },
  { name: '光圈開幕', note: '黑幕中間一圈光環打開→字從放大模糊落定到清楚→餘光擴散→反光與星芒', draw: (c, t, k) => {
    const o = eInOut(seg(t, .3, 1.6)), R = o * 220, land = eOut(seg(t, .9, 2.2));
    c.save(); c.beginPath(); c.arc(W / 2, H / 2, Math.max(.1, R), 0, 7); c.clip();
    const s = 1.25 - .25 * land; c.translate(W / 2, H / 2); c.scale(s, s); c.translate(-W / 2, -H / 2);
    c.filter = `blur(${8 * (1 - land)}px)`; c.drawImage(k.logo, 0, 0, W, H); c.filter = 'none'; c.restore();
    if (o > 0 && o < 1) { c.strokeStyle = `rgba(190,220,255,${1 - o * .7})`; c.lineWidth = 2; c.shadowColor = '#9cc8ff'; c.shadowBlur = 14; c.beginPath(); c.arc(W / 2, H / 2, R, 0, 7); c.stroke(); c.shadowBlur = 0; }
    const g = seg(t, 2.1, 3.0); if (g > 0 && g < 1) { const rg = c.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, 200); rg.addColorStop(0, `rgba(140,180,255,${.25 * (1 - g)})`); rg.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = rg; c.fillRect(0, 0, W, H); }
    finale(c, k, t, 2.8);
  } },
];

function Stage({ draw, run }: { draw: Draw; run: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!, dpr = Math.min(3, devicePixelRatio || 1);
    cv.width = W * dpr; cv.height = H * dpr; const c = cv.getContext('2d')!;
    const k = kit(), t0 = performance.now(); let raf = 0;
    const loop = (now: number) => {
      const t = (now - t0) / 1000; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
      c.save(); draw(c, t, k); c.restore();
      if (t < 5.5) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop); return () => cancelAnimationFrame(raf);
  }, [draw, run]);
  return <canvas ref={ref} style={{ width: W, height: H }} />;
}

export function LogoLab({ onToast }: { onToast: (s: string) => void }) {
  const [run, setRun] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  useEffect(() => { const id = setInterval(() => setRun(r => r + 1), 6500); return () => clearInterval(id); }, []);
  return (
    <div className="mt-4">
      <div className="flex items-center justify-between mb-3">
        <div className="text-[11px] text-white/45">十款開場動畫（1～3 是 ASCII 風格），最後都是 App 的 Abai 字標；每 6.5 秒自動重播</div>
        <button onClick={() => setRun(r => r + 1)} className="h-7 px-3 rounded-full bg-white text-black text-[11px] font-bold shrink-0 ml-2">重播</button>
      </div>
      <div className="flex flex-col gap-3">
        {DESIGNS.map(({ name, note, draw }, i) => (
          <button key={i} onClick={() => { setPicked(i); onToast(`已選 logo ${i + 1}：${name}`); }}
            className={`rounded-3xl flex flex-col items-center pt-4 pb-4 ${picked === i ? 'ring-2 ring-white' : 'ring-1 ring-white/10'}`}
            style={{ background: 'radial-gradient(120% 80% at 50% 0%, #10121a, #000)' }}>
            <Stage draw={draw} run={run} />
            <div className="mt-1 text-[13px] font-bold">{i + 1}. {name}</div>
            <div className="text-[11px] text-white/45 px-6 text-center">{note}</div>
          </button>
        ))}
      </div>
      {picked !== null && <div className="mt-4 text-[12px] text-white/60 text-center">選中：{picked + 1}. {DESIGNS[picked].name}（告訴 Claude 就會做成 App 開場）</div>}
    </div>
  );
}
