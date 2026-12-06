/* 測試網站「Logo」分頁：品牌開場動畫（只在 order.html，App 本身沒用到）。
   四款最後都落在 App 裡的「Abai」手寫字標向量（components/AbaiLogo.tsx 的 ABAI_LOGO_D）。
   每款約 5 秒，分成好幾拍、好幾層同時進行（光點、筆跡、填色、衝擊光環、反光、星芒、餘韻），每 6.5 秒自動重播。 */
import React, { useEffect, useRef, useState } from 'react';
import { ABAI_LOGO_D } from './AbaiLogo';

const VB = '0 0 737 342';
const LW = 270, LH = LW * 342 / 737;
/* 「i」的點、A 的尖、尾巴：星芒和光點落的位置（logo 座標） */
const DOT = [672, 150], PEAK = [300, 12], TAIL = [380, 312];
const MASK = `url("data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='${VB}'><path fill-rule='evenodd' d='${ABAI_LOGO_D}'/></svg>`)}")`;

const CSS = `
.lgStage{position:relative;width:${LW}px;height:${LH}px}
.lgStage svg,.lgStage .lgLayer{position:absolute;inset:0;width:100%;height:100%}
@keyframes lgPing{0%{transform:scale(0);opacity:0}10%{opacity:1}100%{transform:scale(1);opacity:0}}
@keyframes lgDraw{0%,6%{stroke-dashoffset:1}38%,100%{stroke-dashoffset:0}}
@keyframes lgStrokeOut{0%,40%{opacity:1}52%,100%{opacity:0}}
@keyframes lgWipe{0%,36%{clip-path:inset(0 100% 0 0)}48%,100%{clip-path:inset(0 0 0 0)}}
@keyframes lgPunch{0%,46%{transform:scale(1)}50%{transform:scale(1.06)}56%{transform:scale(.985)}62%,100%{transform:scale(1)}}
@keyframes lgRing{0%,47%{transform:scale(.3);opacity:0}50%{opacity:.9}70%,100%{transform:scale(1.9);opacity:0}}
@keyframes lgSheenX{0%,58%{transform:translateX(-130%) skewX(-20deg)}74%,100%{transform:translateX(130%) skewX(-20deg)}}
@keyframes lgStar{0%{transform:scale(0) rotate(-45deg);opacity:0}30%{transform:scale(1.2) rotate(20deg);opacity:1}60%{transform:scale(.9) rotate(45deg);opacity:1}100%{transform:scale(0) rotate(90deg);opacity:0}}
@keyframes lgBreathe{0%,72%{opacity:0}82%{opacity:.7}100%{opacity:.35}}
@keyframes lgAuroraMove{0%{background-position:0% 50%}100%{background-position:300% 50%}}
@keyframes lgAuroraIn{0%,18%{clip-path:inset(100% 0 0 0)}40%,100%{clip-path:inset(0 0 0 0)}}
@keyframes lgToWhite{0%,60%{opacity:0}74%,100%{opacity:1}}
@keyframes lgHeart{0%,74%{transform:scale(1)}78%{transform:scale(1.045)}82%{transform:scale(1)}86%{transform:scale(1.03)}90%,100%{transform:scale(1)}}
@keyframes lgOutline{0%,2%{stroke-dashoffset:1;opacity:1}18%{stroke-dashoffset:0;opacity:1}30%,100%{stroke-dashoffset:0;opacity:0}}
@keyframes lgBeam{0%{transform:scaleX(0);opacity:0}12%{transform:scaleX(1);opacity:1}28%{transform:scaleX(1) scaleY(1);opacity:1}40%,100%{transform:scaleX(1.5) scaleY(0);opacity:0}}
@keyframes lgOpen{0%,22%{clip-path:inset(50% 0 50% 0)}42%,100%{clip-path:inset(0 0 0 0)}}
@keyframes lgFlare{0%,38%{transform:translateX(-260px) scaleX(.6);opacity:0}48%{opacity:1}66%,100%{transform:translateX(260px) scaleX(1.3);opacity:0}}
@keyframes lgGlowIn{0%,30%{opacity:0}48%{opacity:1}100%{opacity:.3}}
@keyframes lgDust{0%{transform:translate(0,0);opacity:0}20%{opacity:.8}100%{transform:translate(var(--dx),var(--dy));opacity:0}}
@keyframes lgFade{0%{opacity:0}100%{opacity:1}}
`;

const LogoPath = (p: React.SVGProps<SVGPathElement>) => <path d={ABAI_LOGO_D} fillRule="evenodd" {...p} />;
const at = (pt: number[], sz: number): React.CSSProperties => ({ position: 'absolute', left: pt[0] / 737 * LW - sz / 2, top: pt[1] / 342 * LH - sz / 2, width: sz, height: sz });
const Star = ({ pt, sz, delay, dur = 0.9 }: { pt: number[]; sz: number; delay: number; dur?: number }) => (
  <svg viewBox="0 0 36 36" style={{ ...at(pt, sz), inset: 'auto', animation: `lgStar ${dur}s ease-out ${delay}s both`, filter: 'drop-shadow(0 0 6px #fff)' }}>
    <path d="M18 0 Q20 16 36 18 Q20 20 18 36 Q16 20 0 18 Q16 16 18 0Z" fill="#fff" />
  </svg>
);

/** 1. 光筆書寫：光點出現→帶光的筆跡寫出輪廓→白色從左灌滿→衝擊一下＋光環→反光掃過→三顆星芒依序閃→泛光呼吸 */
function PenWrite() {
  const T = 5;
  return (
    <div className="lgStage">
      <span style={{ ...at(PEAK, 120), borderRadius: '50%', border: '1.5px solid rgba(160,200,255,.8)', animation: 'lgPing .9s ease-out both' }} />
      <div className="lgLayer" style={{ animation: `lgPunch ${T}s cubic-bezier(.2,.9,.2,1) both` }}>
        <svg viewBox={VB} style={{ filter: 'blur(6px)', opacity: .9 }}><LogoPath fill="none" stroke="url(#pw)" strokeWidth={10} pathLength={1} strokeDasharray="1" style={{ animation: `lgDraw ${T}s cubic-bezier(.45,0,.25,1) both, lgStrokeOut ${T}s ease both` }} /></svg>
        <svg viewBox={VB}>
          <defs><linearGradient id="pw" x1="0" x2="1"><stop offset="0" stopColor="#7ad7ff" /><stop offset=".5" stopColor="#b18cff" /><stop offset="1" stopColor="#ff8fd0" /></linearGradient></defs>
          <LogoPath fill="none" stroke="url(#pw)" strokeWidth={3.5} strokeLinecap="round" pathLength={1} strokeDasharray="1" style={{ animation: `lgDraw ${T}s cubic-bezier(.45,0,.25,1) both, lgStrokeOut ${T}s ease both` }} />
          <LogoPath fill="#fff" style={{ animation: `lgWipe ${T}s cubic-bezier(.65,0,.35,1) both` }} />
        </svg>
        <div className="lgLayer" style={{ WebkitMaskImage: MASK, maskImage: MASK, WebkitMaskSize: '100% 100%', maskSize: '100% 100%', overflow: 'hidden' }}>
          <span style={{ position: 'absolute', top: 0, bottom: 0, width: '35%', left: '32%', background: 'linear-gradient(90deg,transparent,rgba(150,190,255,.95),transparent)', animation: `lgSheenX ${T}s ease-in-out both` }} />
        </div>
      </div>
      <span style={{ position: 'absolute', left: '50%', top: '50%', width: 180, height: 180, margin: -90, borderRadius: '50%', border: '2px solid rgba(255,255,255,.7)', animation: `lgRing ${T}s ease-out both` }} />
      <div className="lgLayer" style={{ background: 'radial-gradient(50% 50% at 50% 55%, rgba(130,160,255,.35), transparent 70%)', animation: `lgBreathe ${T}s ease both`, pointerEvents: 'none' }} />
      <Star pt={DOT} sz={34} delay={3.0} /><Star pt={PEAK} sz={24} delay={3.25} /><Star pt={TAIL} sz={20} delay={3.5} />
    </div>
  );
}

/** 2. 粒子聚合：光塵像在寫字一樣由左到右聚攏→一閃凝固成字＋衝擊波→多餘的光塵往上飄散→反光 */
function Particles() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!, dpr = Math.min(3, devicePixelRatio || 1), W = 340, H = 200;
    cv.width = W * dpr; cv.height = H * dpr; const ctx = cv.getContext('2d')!; ctx.scale(dpr, dpr);
    const k = LW / 737, ox = (W - LW) / 2, oy = (H - LH) / 2, path = new Path2D(ABAI_LOGO_D);
    const off = document.createElement('canvas'); off.width = W; off.height = H;
    const o = off.getContext('2d')!; o.setTransform(k, 0, 0, k, ox, oy); o.fillStyle = '#fff'; o.fill(path, 'evenodd');
    const px = o.getImageData(0, 0, W, H).data;
    type P = { x: number; y: number; sx: number; sy: number; d: number; r: number; vx: number; vy: number; extra: boolean };
    const pts: P[] = [];
    for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) if (px[(y * W + x) * 4 + 3] > 128) {
      const a = Math.random() * 6.283, R = 140 + Math.random() * 200;
      pts.push({ x, y, sx: W / 2 + Math.cos(a) * R, sy: H / 2 + Math.sin(a) * R, d: (x / W) * 0.9 + Math.random() * 0.25, r: .5 + Math.random() * .9, vx: (Math.random() - .5) * 20, vy: -15 - Math.random() * 40, extra: Math.random() < .18 });
    }
    const e4 = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 4);
    const t0 = performance.now(); let raf = 0;
    const draw = (now: number) => {
      const t = (now - t0) / 1000; ctx.clearRect(0, 0, W, H);
      const snap = e4((t - 2.1) / .35);
      /* 光塵 */
      for (const p of pts) {
        const q = e4((t - p.d) / 1.3);
        let x = p.sx + (p.x - p.sx) * q, y = p.sy + (p.y - p.sy) * q, a = .2 + .8 * q;
        if (p.extra && t > 2.2) { const u = t - 2.2; x += p.vx * u; y += p.vy * u; a = Math.max(0, 1 - u / 1.6); }
        else a *= 1 - snap * .9;
        if (a <= 0) continue;
        ctx.fillStyle = `rgba(${190 + 65 * q},${205 + 50 * q},255,${a})`;
        ctx.beginPath(); ctx.arc(x, y, p.r * (1.7 - .7 * q), 0, 7); ctx.fill();
      }
      /* 一閃凝固 */
      if (t > 2.05) {
        const flash = Math.max(0, 1 - (t - 2.1) / .5);
        ctx.save(); ctx.globalAlpha = snap; ctx.shadowColor = 'rgba(160,190,255,1)'; ctx.shadowBlur = 10 + 30 * flash; ctx.drawImage(off, 0, 0); ctx.restore();
        if (flash > 0) { ctx.save(); ctx.globalAlpha = flash * .6; ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(off, 0, 0); ctx.restore(); }
        /* 衝擊波 */
        const u = (t - 2.1) / .8; if (u > 0 && u < 1) { ctx.strokeStyle = `rgba(255,255,255,${(1 - u) * .8})`; ctx.lineWidth = 2 * (1 - u) + .5; ctx.beginPath(); ctx.ellipse(W / 2, H / 2, 40 + u * 160, 20 + u * 80, 0, 0, 7); ctx.stroke(); }
        /* 反光 */
        const s = (t - 2.9) / .8; if (s > 0 && s < 1) { const sx = -60 + s * (W + 120), g = ctx.createLinearGradient(sx - 45, 0, sx + 45, 0);
          g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.5, 'rgba(170,200,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.save(); ctx.globalCompositeOperation = 'source-atop'; ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.restore(); }
      }
      if (t < 5.5) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw); return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} style={{ width: 340, height: 200 }} />;
}

/** 3. 極光填色：細線快速描出輪廓→極光從下往上灌進字裡流動→退成純白→心跳兩下→星芒落在 i 的點上 */
function Aurora() {
  const T = 5;
  const m: React.CSSProperties = { WebkitMaskImage: MASK, maskImage: MASK, WebkitMaskSize: '100% 100%', maskSize: '100% 100%' };
  return (
    <div className="lgStage" style={{ animation: `lgHeart ${T}s ease-in-out both` }}>
      <div className="lgLayer" style={{ filter: 'blur(18px)', opacity: .55, ...m, background: 'linear-gradient(90deg,#7b5cff,#00d4ff,#ff5fa2,#ffb547,#7b5cff)', backgroundSize: '300% 100%', animation: `lgAuroraMove 3s linear infinite, lgAuroraIn ${T}s cubic-bezier(.65,0,.35,1) both` }} />
      <svg viewBox={VB}><LogoPath fill="none" stroke="rgba(255,255,255,.85)" strokeWidth={2} pathLength={1} strokeDasharray="1" style={{ animation: `lgOutline ${T}s cubic-bezier(.45,0,.25,1) both` }} /></svg>
      <div className="lgLayer" style={{ ...m, background: 'linear-gradient(90deg,#7b5cff,#00d4ff,#ff5fa2,#ffb547,#7b5cff)', backgroundSize: '300% 100%', animation: `lgAuroraMove 3s linear infinite, lgAuroraIn ${T}s cubic-bezier(.65,0,.35,1) both` }} />
      <div className="lgLayer" style={{ ...m, background: '#fff', animation: `lgToWhite ${T}s ease both` }} />
      <div className="lgLayer" style={{ ...m, overflow: 'hidden' }}>
        <span style={{ position: 'absolute', top: 0, bottom: 0, width: '30%', left: '35%', background: 'linear-gradient(90deg,transparent,rgba(255,255,255,.9),transparent)', mixBlendMode: 'overlay', animation: `lgSheenX ${T}s ease-in-out both` }} />
      </div>
      <Star pt={DOT} sz={40} delay={3.9} dur={1} />
    </div>
  );
}

/** 4. 電影光束：橫向光束展開→上下打開露出金屬字→變形鏡頭光暈掃過→光塵飄落→i 的點上一顆星芒收尾 */
function Cinematic() {
  const T = 5;
  const dust = Array.from({ length: 14 }, (_, i) => ({ l: 10 + (i * 37) % 90, t: 20 + (i * 53) % 60, dx: ((i * 29) % 40) - 20, dy: 20 + (i * 17) % 30, d: 1.6 + (i % 7) * .15 }));
  return (
    <div style={{ position: 'relative', width: 320, height: 190, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      <span style={{ position: 'absolute', inset: 0, background: 'radial-gradient(55% 35% at 50% 50%, rgba(120,170,255,.28), transparent 70%)', animation: `lgGlowIn ${T}s ease-out both` }} />
      <span style={{ position: 'absolute', left: 0, right: 0, top: '50%', height: 2, marginTop: -1, background: 'linear-gradient(90deg,transparent,#bfe3ff 25%,#fff 50%,#bfe3ff 75%,transparent)', boxShadow: '0 0 20px 5px rgba(150,200,255,.6)', animation: `lgBeam ${T}s cubic-bezier(.65,0,.35,1) both` }} />
      <div className="lgStage" style={{ animation: `lgOpen ${T}s cubic-bezier(.65,0,.35,1) both` }}>
        <svg viewBox={VB}>
          <defs><linearGradient id="mt" x1="0" x2="1" y1="0" y2=".3">
            <stop offset="0" stopColor="#8a93a3" /><stop offset=".2" stopColor="#fff" /><stop offset=".38" stopColor="#aeb7c6" /><stop offset=".55" stopColor="#fff" /><stop offset=".75" stopColor="#8a93a3" /><stop offset="1" stopColor="#fff" />
            <animateTransform attributeName="gradientTransform" type="translate" from="-1 0" to="1 0" dur="4s" repeatCount="indefinite" />
          </linearGradient></defs>
          <LogoPath fill="url(#mt)" />
        </svg>
        <Star pt={DOT} sz={38} delay={3.4} dur={1.1} />
      </div>
      <span style={{ position: 'absolute', top: '50%', left: '50%', width: 260, height: 3, marginLeft: -130, marginTop: -1.5, borderRadius: 3, background: 'linear-gradient(90deg,transparent,rgba(120,180,255,.9),#fff,rgba(120,180,255,.9),transparent)', filter: 'blur(1px)', animation: `lgFlare ${T}s ease-in-out both` }} />
      {dust.map((p, i) => <span key={i} style={{ position: 'absolute', left: `${p.l}%`, top: `${p.t}%`, width: 2, height: 2, borderRadius: 1, background: '#cfe3ff', ['--dx' as string]: `${p.dx}px`, ['--dy' as string]: `${p.dy}px`, animation: `lgDust 2.4s ease-out ${p.d}s both` } as React.CSSProperties} />)}
    </div>
  );
}

const LOGOS = [
  { name: '光筆書寫', note: '光點→帶光的筆跡寫出 Abai→白色灌滿→衝擊光環→反光→三顆星芒依序閃→泛光呼吸', C: PenWrite },
  { name: '粒子聚合', note: '光塵由左到右像寫字一樣聚攏→一閃凝固＋衝擊波→多的光塵往上飄散→反光', C: Particles },
  { name: '極光填色', note: '細線描出輪廓→極光從下灌進字裡流動→退成純白→心跳兩下→星芒落在 i 的點', C: Aurora },
  { name: '電影光束', note: '光束展開→打開露出金屬質感的字→鏡頭光暈掃過→光塵飄落→星芒收尾', C: Cinematic },
];

export function LogoLab({ onToast }: { onToast: (s: string) => void }) {
  const [run, setRun] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  useEffect(() => { const id = setInterval(() => setRun(r => r + 1), 6500); return () => clearInterval(id); }, []);
  return (
    <div className="mt-4">
      <style>{CSS}</style>
      <div className="flex items-center justify-between mb-3">
        <div className="text-[11px] text-white/45">四款開場動畫，最後都是 App 的 Abai 字標；每 6.5 秒自動重播</div>
        <button onClick={() => setRun(r => r + 1)} className="h-7 px-3 rounded-full bg-white text-black text-[11px] font-bold shrink-0">重播</button>
      </div>
      <div className="flex flex-col gap-3">
        {LOGOS.map(({ name, note, C }, i) => (
          <button key={i} onClick={() => { setPicked(i); onToast(`已選 logo ${i + 1}：${name}`); }}
            className={`rounded-3xl flex flex-col items-center pt-5 pb-5 ${picked === i ? 'ring-2 ring-white' : 'ring-1 ring-white/10'}`}
            style={{ background: 'radial-gradient(120% 80% at 50% 0%, #10121a, #000)' }}>
            <div className="h-[200px] flex items-center justify-center"><C key={run} /></div>
            <div className="mt-2 text-[13px] font-bold">{i + 1}. {name}</div>
            <div className="text-[11px] text-white/45 px-6 text-center">{note}</div>
          </button>
        ))}
      </div>
      {picked !== null && <div className="mt-4 text-[12px] text-white/60 text-center">選中：{picked + 1}. {LOGOS[picked].name}（告訴 Claude 就會做成 App 開場）</div>}
    </div>
  );
}
