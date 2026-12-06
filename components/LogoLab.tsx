/* 測試網站「Logo」分頁：四款動態 ABAI logo 給使用者挑（只在 order.html，App 本身沒用到）。
   全部 SVG＋CSS，黑底白色，可以無限循環；點「重播」從頭看一次。 */
import React, { useState } from 'react';

const CSS = `
@keyframes lgIris{0%{transform:rotate(-90deg) scale(.4);opacity:0}35%{opacity:1}60%,100%{transform:rotate(0) scale(1);opacity:1}}
@keyframes lgFadeUp{0%,45%{opacity:0;transform:translateY(8px)}70%,100%{opacity:1;transform:translateY(0)}}
@keyframes lgTile{0%{opacity:0;transform:translate(var(--dx),var(--dy)) scale(.6)}50%,100%{opacity:1;transform:translate(0,0) scale(1)}}
@keyframes lgDraw{0%{stroke-dashoffset:400;fill-opacity:0}55%{stroke-dashoffset:0;fill-opacity:0}80%,100%{stroke-dashoffset:0;fill-opacity:1}}
@keyframes lgSweep{0%,30%{transform:translateX(-160px)}70%,100%{transform:translateX(160px)}}
@keyframes lgStar{0%,40%{transform:scale(0) rotate(0);opacity:0}55%{transform:scale(1.2) rotate(90deg);opacity:1}75%,100%{transform:scale(0) rotate(180deg);opacity:0}}
@keyframes lgPop{0%{opacity:0;transform:scale(.85)}30%,100%{opacity:1;transform:scale(1)}}
@keyframes lgSpinSlow{to{transform:rotate(360deg)}}
`;

const Word = ({ y = 0, size = 30, delay = 0 }: { y?: number; size?: number; delay?: number }) => (
  <div style={{ fontWeight: 800, fontSize: size, letterSpacing: '.28em', paddingLeft: '.28em', marginTop: y, animation: `lgFadeUp 3s ease-out ${delay}s both` }}>ABAI</div>
);

const LOGOS: { name: string; note: string; el: (k: number) => React.ReactNode }[] = [
  {
    name: '光圈', note: '鏡頭光圈轉開，字從下浮上來。代表「相機／照片」',
    el: k => (
      <div key={k} className="flex flex-col items-center">
        <svg width="96" height="96" viewBox="0 0 100 100" style={{ animation: 'lgIris 3s cubic-bezier(.2,.8,.2,1) both' }}>
          <circle cx="50" cy="50" r="44" fill="none" stroke="#fff" strokeWidth="3" />
          {Array.from({ length: 6 }, (_, i) => <path key={i} d="M50 50 L50 8 A42 42 0 0 1 86 29 Z" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinejoin="round" transform={`rotate(${i * 60} 50 50)`} opacity={0.55 + (i % 2) * 0.45} />)}
          <circle cx="50" cy="50" r="12" fill="#000" stroke="#fff" strokeWidth="2.2" />
        </svg>
        <Word y={14} />
      </div>
    ),
  },
  {
    name: '拼圖', note: '四格從四個方向拼起來，右下格是亮的。代表「拼圖／排版」',
    el: k => (
      <div key={k} className="flex flex-col items-center">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,40px)', gap: 6 }}>
          {[[-40, -40, .9], [40, -40, .55], [-40, 40, .55], [40, 40, 1]].map(([dx, dy, o], i) => (
            <span key={i} style={{ width: 40, height: 40, borderRadius: 8, background: i === 3 ? '#fff' : 'transparent', border: '2.5px solid #fff', opacity: o as number,
              ['--dx' as string]: `${dx}px`, ['--dy' as string]: `${dy}px`, animation: `lgTile 3s cubic-bezier(.2,.9,.2,1) ${i * 0.1}s both` } as React.CSSProperties} />
          ))}
        </div>
        <Word y={16} delay={0.2} />
      </div>
    ),
  },
  {
    name: '光筆描字', note: '像用光一筆一筆寫出 ABAI，再填滿。簡潔、文字為主',
    el: k => (
      <svg key={k} width="240" height="90" viewBox="0 0 240 90">
        <text x="120" y="62" textAnchor="middle" fontSize="56" fontWeight="800" letterSpacing="10" fill="#fff" stroke="#fff" strokeWidth="1.5"
          strokeDasharray="400" style={{ animation: 'lgDraw 3.2s ease-in-out both', fontFamily: 'system-ui, -apple-system, sans-serif' }}>ABAI</text>
      </svg>
    ),
  },
  {
    name: '星芒閃光', note: '字先出現，一道光掃過，角落閃一顆星芒。精緻、有質感',
    el: k => (
      <div key={k} style={{ position: 'relative', overflow: 'hidden', padding: '18px 26px' }}>
        <div style={{ fontWeight: 800, fontSize: 44, letterSpacing: '.22em', paddingLeft: '.22em', animation: 'lgPop 3s ease-out both' }}>ABAI</div>
        <span style={{ position: 'absolute', top: 0, bottom: 0, left: 60, width: 40, background: 'linear-gradient(90deg,transparent,rgba(255,255,255,.75),transparent)', mixBlendMode: 'overlay', transform: 'skewX(-20deg)', animation: 'lgSweep 3s ease-in-out both' }} />
        <svg width="26" height="26" viewBox="0 0 36 36" style={{ position: 'absolute', right: 6, top: 4, animation: 'lgStar 3s ease-in-out both' }}><path d="M18 2 Q20 16 34 18 Q20 20 18 34 Q16 20 2 18 Q16 16 18 2Z" fill="#fff" /></svg>
      </div>
    ),
  },
];

export function LogoLab({ onToast }: { onToast: (s: string) => void }) {
  const [play, setPlay] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  return (
    <div className="mt-4">
      <style>{CSS}</style>
      <div className="flex items-center justify-between mb-3">
        <div className="text-[11px] text-white/45">四款動態 logo，點一下選中</div>
        <button onClick={() => setPlay(p => p + 1)} className="h-7 px-3 rounded-full bg-white text-black text-[11px] font-bold">重播</button>
      </div>
      <div className="flex flex-col gap-3">
        {LOGOS.map((l, i) => (
          <button key={i} onClick={() => { setPicked(i); onToast(`已選 logo ${i + 1}：${l.name}`); }}
            className={`rounded-2xl flex flex-col items-center py-6 ${picked === i ? 'ring-2 ring-white' : 'ring-1 ring-white/10'}`} style={{ background: 'rgba(255,255,255,.03)' }}>
            <div className="h-[150px] flex items-center justify-center">{l.el(play)}</div>
            <div className="mt-3 text-[13px] font-bold">{i + 1}. {l.name}</div>
            <div className="text-[11px] text-white/45 px-6 text-center">{l.note}</div>
          </button>
        ))}
      </div>
      {picked !== null && <div className="mt-4 text-[12px] text-white/60 text-center">選中：{picked + 1}. {LOGOS[picked].name}（告訴 Claude 就會換上開場畫面和圖示）</div>}
    </div>
  );
}
