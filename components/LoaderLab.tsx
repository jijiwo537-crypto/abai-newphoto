/* 測試網站「加載」分頁：20 款加載動畫給使用者挑（只在 order.html，App 本身沒用到）。
   全部純 CSS、黑底白色系，跟 App 現在的轉圈同一個調性；挑中再換進 BusySpinner／ImportSpinner。 */
import React, { useState } from 'react';

const CSS = `
.ld{position:relative;width:44px;height:44px;display:flex;align-items:center;justify-content:center}
.ld *{box-sizing:border-box}
@keyframes ldSpin{to{transform:rotate(360deg)}}
@keyframes ldPulse{0%,100%{transform:scale(.6);opacity:.3}50%{transform:scale(1);opacity:1}}
@keyframes ldBounce{0%,80%,100%{transform:translateY(0);opacity:.35}40%{transform:translateY(-10px);opacity:1}}
@keyframes ldRipple{0%{transform:scale(.2);opacity:1}100%{transform:scale(1);opacity:0}}
@keyframes ldBar{0%,100%{transform:scaleY(.3)}50%{transform:scaleY(1)}}
@keyframes ldDash{0%{stroke-dasharray:1 150;stroke-dashoffset:0}50%{stroke-dasharray:90 150;stroke-dashoffset:-35}100%{stroke-dasharray:90 150;stroke-dashoffset:-124}}
@keyframes ldFade{0%,100%{opacity:.15}50%{opacity:1}}
@keyframes ldOrbit{to{transform:rotate(360deg)}}
@keyframes ldFlip{0%{transform:perspective(120px) rotateX(0) rotateY(0)}50%{transform:perspective(120px) rotateX(-180deg) rotateY(0)}100%{transform:perspective(120px) rotateX(-180deg) rotateY(-180deg)}}
@keyframes ldMorph{0%,100%{border-radius:50%;transform:rotate(0)}50%{border-radius:18%;transform:rotate(180deg)}}
@keyframes ldSlide{0%{left:-40%}100%{left:100%}}
@keyframes ldShutter{0%,100%{transform:rotate(0) scale(1)}50%{transform:rotate(60deg) scale(.55)}}
@keyframes ldGrid{0%,70%,100%{transform:scale(1);opacity:1}35%{transform:scale(.2);opacity:.3}}
@keyframes ldShimmer{0%{background-position:-120px 0}100%{background-position:120px 0}}
@keyframes ldBreath{0%,100%{transform:scale(.75);box-shadow:0 0 0 0 rgba(255,255,255,.35)}50%{transform:scale(1);box-shadow:0 0 0 10px rgba(255,255,255,0)}}
@keyframes ldTrail{0%{transform:rotate(0)}100%{transform:rotate(360deg)}}
@keyframes ldSquare{0%,100%{transform:translate(0,0)}25%{transform:translate(20px,0)}50%{transform:translate(20px,20px)}75%{transform:translate(0,20px)}}
@keyframes ldWave{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
@keyframes ldAperture{to{transform:rotate(360deg)}}
`;

const W = 'rgba(255,255,255,';
type Loader = { name: string; note: string; el: React.ReactNode };

const LOADERS: Loader[] = [
  { name: '現在的轉圈', note: 'App 目前用的', el: <div style={{ width: 40, height: 40, border: `4px solid ${W}.2)`, borderTopColor: '#fff', borderRadius: '50%', animation: 'ldSpin .8s linear infinite' }} /> },
  { name: '細線轉圈', note: '更細、更輕', el: <div style={{ width: 36, height: 36, border: `1.5px solid ${W}.15)`, borderTopColor: '#fff', borderRadius: '50%', animation: 'ldSpin .9s cubic-bezier(.5,.1,.5,.9) infinite' }} /> },
  { name: '伸縮弧線', note: 'iOS／Material 風格', el: <svg width="40" height="40" viewBox="0 0 50 50" style={{ animation: 'ldSpin 1.6s linear infinite' }}><circle cx="25" cy="25" r="20" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" style={{ animation: 'ldDash 1.4s ease-in-out infinite' }} /></svg> },
  { name: '系統花瓣', note: '像 iPhone 原生', el: <div style={{ position: 'relative', width: 36, height: 36 }}>{Array.from({ length: 8 }, (_, i) => <span key={i} style={{ position: 'absolute', left: 16.5, top: 2, width: 3, height: 10, borderRadius: 2, background: '#fff', transformOrigin: '1.5px 16px', transform: `rotate(${i * 45}deg)`, animation: `ldFade .8s linear ${-0.8 + i * 0.1}s infinite` }} />)}</div> },
  { name: '三點跳動', note: '輕快', el: <div style={{ display: 'flex', gap: 6 }}>{[0, 1, 2].map(i => <span key={i} style={{ width: 8, height: 8, borderRadius: '50%', background: '#fff', animation: `ldBounce 1.2s ease-in-out ${i * 0.15}s infinite` }} />)}</div> },
  { name: '三點呼吸', note: '安靜', el: <div style={{ display: 'flex', gap: 7 }}>{[0, 1, 2].map(i => <span key={i} style={{ width: 7, height: 7, borderRadius: '50%', background: '#fff', animation: `ldPulse 1.2s ease-in-out ${i * 0.2}s infinite` }} />)}</div> },
  { name: '漣漪', note: '向外擴散', el: <div style={{ position: 'relative', width: 44, height: 44 }}>{[0, 1].map(i => <span key={i} style={{ position: 'absolute', inset: 0, border: '2px solid #fff', borderRadius: '50%', animation: `ldRipple 1.6s cubic-bezier(0,.2,.8,1) ${i * 0.8}s infinite` }} />)}</div> },
  { name: '音量條', note: '五條起伏', el: <div style={{ display: 'flex', gap: 3, height: 28, alignItems: 'center' }}>{[0, 1, 2, 3, 4].map(i => <span key={i} style={{ width: 3.5, height: 28, borderRadius: 2, background: '#fff', animation: `ldBar 1s ease-in-out ${i * 0.1}s infinite` }} />)}</div> },
  { name: '光圈刻度', note: '像鏡頭對焦環', el: <svg width="42" height="42" viewBox="0 0 42 42" style={{ animation: 'ldAperture 2.4s linear infinite' }}><circle cx="21" cy="21" r="18" fill="none" stroke="#fff" strokeWidth="3" strokeDasharray="2 4.3" opacity=".9" /><circle cx="21" cy="21" r="10" fill="none" stroke="rgba(255,255,255,.5)" strokeWidth="2" strokeDasharray="10 5.7" style={{ transformOrigin: '21px 21px', animation: 'ldSpin 1.2s linear infinite reverse' }} /></svg> },
  { name: '環繞小點', note: '一顆繞圈', el: <div style={{ position: 'relative', width: 40, height: 40, border: `1.5px solid ${W}.12)`, borderRadius: '50%', animation: 'ldOrbit 1.1s linear infinite' }}><span style={{ position: 'absolute', top: -4, left: 15, width: 7, height: 7, borderRadius: '50%', background: '#fff', boxShadow: '0 0 8px #fff' }} /></div> },
  { name: '彗星尾巴', note: '漸層拖尾', el: <div style={{ width: 38, height: 38, borderRadius: '50%', background: 'conic-gradient(from 0deg, transparent 0 15%, #fff)', WebkitMask: 'radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 3px))', mask: 'radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 3px))', animation: 'ldTrail .9s linear infinite' }} /> },
  { name: '翻轉方塊', note: '立體翻面', el: <div style={{ width: 24, height: 24, background: '#fff', borderRadius: 3, animation: 'ldFlip 1.4s ease-in-out infinite' }} /> },
  { name: '圓方變形', note: '圓↔方旋轉', el: <div style={{ width: 26, height: 26, border: '2.5px solid #fff', animation: 'ldMorph 1.6s ease-in-out infinite' }} /> },
  { name: '九宮格', note: '像拼圖格子', el: <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,8px)', gap: 3 }}>{Array.from({ length: 9 }, (_, i) => <span key={i} style={{ width: 8, height: 8, borderRadius: 1.5, background: '#fff', animation: `ldGrid 1.3s ease-in-out ${((i % 3) + Math.floor(i / 3)) * 0.1}s infinite` }} />)}</div> },
  { name: '拼圖跑格', note: '四格輪流', el: <div style={{ position: 'relative', width: 32, height: 32 }}>{[0, 1, 2, 3].map(i => <span key={i} style={{ position: 'absolute', left: (i % 2) * 17, top: Math.floor(i / 2) * 17, width: 15, height: 15, borderRadius: 2, background: '#fff', animation: `ldFade 1.2s ease-in-out ${[0, 0.3, 0.9, 0.6][i]}s infinite` }} />)}</div> },
  { name: '跑格小方塊', note: '沿方框移動', el: <div style={{ position: 'relative', width: 32, height: 32, border: `1px solid ${W}.15)`, borderRadius: 3 }}><span style={{ position: 'absolute', left: 2, top: 2, width: 8, height: 8, background: '#fff', borderRadius: 1.5, animation: 'ldSquare 1.6s ease-in-out infinite' }} /></div> },
  { name: '進度細條', note: '左右滑動', el: <div style={{ position: 'relative', width: 64, height: 3, borderRadius: 2, background: `${W}.15)`, overflow: 'hidden' }}><span style={{ position: 'absolute', top: 0, height: '100%', width: '40%', borderRadius: 2, background: '#fff', animation: 'ldSlide 1.1s ease-in-out infinite' }} /></div> },
  { name: '光澤掃過', note: '骨架屏風格', el: <div style={{ width: 64, height: 40, borderRadius: 8, background: `linear-gradient(90deg, ${W}.08) 0%, ${W}.35) 50%, ${W}.08) 100%)`, backgroundSize: '120px 100%', animation: 'ldShimmer 1.2s linear infinite' }} /> },
  { name: '呼吸光點', note: '一顆慢慢發光', el: <div style={{ width: 16, height: 16, borderRadius: '50%', background: '#fff', animation: 'ldBreath 1.6s ease-in-out infinite' }} /> },
  { name: '波浪字', note: 'ABAI 字母起伏', el: <div style={{ display: 'flex', gap: 2, fontWeight: 800, fontSize: 18, letterSpacing: 1 }}>{'ABAI'.split('').map((c, i) => <span key={i} style={{ display: 'inline-block', animation: `ldWave 1.2s ease-in-out ${i * 0.12}s infinite` }}>{c}</span>)}</div> },
  { name: '雙環反轉', note: '內外反方向', el: <div style={{ position: 'relative', width: 42, height: 42 }}><span style={{ position: 'absolute', inset: 0, border: '2px solid transparent', borderTopColor: '#fff', borderBottomColor: '#fff', borderRadius: '50%', animation: 'ldSpin 1.2s linear infinite' }} /><span style={{ position: 'absolute', inset: 9, border: '2px solid transparent', borderLeftColor: `${W}.6)`, borderRightColor: `${W}.6)`, borderRadius: '50%', animation: 'ldSpin .9s linear infinite reverse' }} /></div> },
];

export function LoaderLab({ onToast }: { onToast: (s: string) => void }) {
  const [picked, setPicked] = useState<number | null>(null);
  const [onPhoto, setOnPhoto] = useState(false);
  return (
    <div className="mt-4">
      <style>{CSS}</style>
      <div className="flex items-center justify-between mb-3">
        <div className="text-[11px] text-white/45">第 1 款是現在用的，另外 20 款可以挑。點一下選中。</div>
        <button onClick={() => setOnPhoto(v => !v)} className="h-7 px-3 rounded-full border border-white/15 text-[11px] text-white/70">{onPhoto ? '黑底' : '蓋在照片上'}</button>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {LOADERS.map((l, i) => (
          <button key={i} onClick={() => { setPicked(i); onToast(`已選第 ${i} 款：${l.name}`); }}
            className={`rounded-2xl flex flex-col items-center justify-between py-3 h-[132px] transition-colors ${picked === i ? 'ring-2 ring-white' : 'ring-1 ring-white/10'}`}
            style={{ background: onPhoto ? 'linear-gradient(135deg,#c9a27e,#6d8fb3 55%,#e8d9c4)' : 'rgba(255,255,255,.04)' }}>
            <div className="text-[10px] text-white/40 self-start pl-3">{i === 0 ? '現在' : `#${i}`}</div>
            <div className="ld" style={{ filter: onPhoto ? 'drop-shadow(0 1px 2px rgba(0,0,0,.45))' : undefined }}>{l.el}</div>
            <div className="text-center leading-tight">
              <div className="text-[12px] font-bold">{l.name}</div>
              <div className="text-[10px] text-white/45">{l.note}</div>
            </div>
          </button>
        ))}
      </div>
      {picked !== null && <div className="mt-4 text-[12px] text-white/60 text-center">選中：{picked === 0 ? '現在的轉圈（不換）' : `#${picked} ${LOADERS[picked].name}`}（把編號告訴 Claude 就會換上）</div>}
    </div>
  );
}
