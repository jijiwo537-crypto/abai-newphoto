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
@keyframes ldOrbit2{to{transform:rotate(-360deg)}}
@keyframes ldScaleX{0%,100%{transform:scaleX(.2)}50%{transform:scaleX(1)}}
@keyframes ldHeart{0%,100%{transform:scale(1)}15%{transform:scale(1.25)}30%{transform:scale(1)}45%{transform:scale(1.15)}}
@keyframes ldSwing{0%,100%{transform:rotate(-35deg)}50%{transform:rotate(35deg)}}
@keyframes ldDraw{0%{stroke-dashoffset:120}60%,100%{stroke-dashoffset:0}}
@keyframes ldTicker{0%,100%{transform:translateX(-14px)}50%{transform:translateX(14px)}}
@keyframes ldStack{0%,100%{transform:translateY(0) scale(1)}50%{transform:translateY(-8px) scale(.85)}}
@keyframes ldGlow{0%,100%{opacity:.25;filter:blur(0)}50%{opacity:1;filter:blur(.5px)}}
@keyframes ldHue{0%{opacity:1}50%{opacity:.2}100%{opacity:1}}
@keyframes ldFill{0%{height:0}100%{height:100%}}
@keyframes ldZoom{0%{transform:scale(0);opacity:1}100%{transform:scale(1.2);opacity:0}}
@keyframes ldTilt{0%,100%{transform:rotate(0)}25%{transform:rotate(90deg)}50%{transform:rotate(180deg)}75%{transform:rotate(270deg)}}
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
  { name: '雙點互繞', note: '兩顆追逐', el: <div style={{ position: 'relative', width: 36, height: 36, animation: 'ldOrbit 1s linear infinite' }}><span style={{ position: 'absolute', left: 0, top: 14, width: 8, height: 8, borderRadius: '50%', background: '#fff' }} /><span style={{ position: 'absolute', right: 0, top: 14, width: 8, height: 8, borderRadius: '50%', background: `${W}.5)` }} /></div> },
  { name: '原子軌道', note: '三條軌道', el: <div style={{ position: 'relative', width: 42, height: 42 }}>{[0, 60, 120].map(d => <span key={d} style={{ position: 'absolute', inset: 0, border: `1.5px solid ${W}.15)`, borderTopColor: '#fff', borderRadius: '50%', transform: `rotate(${d}deg) scaleY(.4)`, animation: `ldSpin ${1 + d / 200}s linear infinite` }} />)}</div> },
  { name: '四角方點', note: '四顆轉方形', el: <div style={{ position: 'relative', width: 30, height: 30, animation: 'ldTilt 2s steps(1) infinite, ldSpin 2s ease-in-out infinite' }}>{[0, 1, 2, 3].map(i => <span key={i} style={{ position: 'absolute', left: (i % 2) * 22, top: Math.floor(i / 2) * 22, width: 8, height: 8, borderRadius: '50%', background: '#fff' }} />)}</div> },
  { name: '心跳', note: '跳兩下', el: <div style={{ width: 18, height: 18, borderRadius: '50%', background: '#fff', animation: 'ldHeart 1.2s ease-in-out infinite' }} /> },
  { name: '鐘擺', note: '左右擺動', el: <div style={{ width: 2, height: 30, transformOrigin: 'top center', animation: 'ldSwing 1.2s ease-in-out infinite', position: 'relative', background: `${W}.4)` }}><span style={{ position: 'absolute', bottom: -6, left: -5, width: 12, height: 12, borderRadius: '50%', background: '#fff' }} /></div> },
  { name: '畫圓', note: '一筆畫出來', el: <svg width="40" height="40" viewBox="0 0 40 40"><circle cx="20" cy="20" r="17" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="120" style={{ animation: 'ldDraw 1.6s ease-in-out infinite' }} /></svg> },
  { name: '勾勾', note: '畫一個勾', el: <svg width="40" height="40" viewBox="0 0 40 40"><path d="M9 21 L17 29 L31 12" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="120" style={{ animation: 'ldDraw 1.6s ease-in-out infinite' }} /></svg> },
  { name: '來回小點', note: '左右來回', el: <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#fff', animation: 'ldTicker 1s ease-in-out infinite' }} /> },
  { name: '伸縮短線', note: '中間伸縮', el: <div style={{ width: 40, height: 3, borderRadius: 2, background: '#fff', animation: 'ldScaleX 1s ease-in-out infinite' }} /> },
  { name: '照片堆疊', note: '三張疊起', el: <div style={{ position: 'relative', width: 32, height: 32 }}>{[0, 1, 2].map(i => <span key={i} style={{ position: 'absolute', left: i * 4, top: 8 - i * 4, width: 22, height: 22, borderRadius: 3, border: '1.5px solid #fff', background: '#000', animation: `ldStack 1.2s ease-in-out ${i * 0.15}s infinite` }} />)}</div> },
  { name: '底片孔', note: '底片走動', el: <div style={{ width: 52, height: 18, overflow: 'hidden', borderTop: '2px solid #fff', borderBottom: '2px solid #fff', position: 'relative' }}><div style={{ display: 'flex', gap: 5, position: 'absolute', top: 4, animation: 'ldSlide 1.4s linear infinite', width: '200%' }}>{Array.from({ length: 10 }, (_, i) => <span key={i} style={{ width: 6, height: 6, borderRadius: 1, background: '#fff', flex: 'none' }} />)}</div></div> },
  { name: '快門', note: '相機觀景框', el: <div style={{ position: 'relative', width: 36, height: 36 }}>{[[0, 0, 'Top', 'Left'], [1, 0, 'Top', 'Right'], [0, 1, 'Bottom', 'Left'], [1, 1, 'Bottom', 'Right']].map(([x, y, a, b]) => <span key={`${x}${y}`} style={{ position: 'absolute', left: x ? undefined : 0, right: x ? 0 : undefined, top: y ? undefined : 0, bottom: y ? 0 : undefined, width: 10, height: 10, [`border${a}`]: '2px solid #fff', [`border${b}`]: '2px solid #fff', animation: 'ldPulse 1.2s ease-in-out infinite' } as React.CSSProperties} />)}<span style={{ position: 'absolute', left: 14, top: 14, width: 8, height: 8, borderRadius: '50%', background: '#fff', animation: 'ldFade 1.2s ease-in-out infinite' }} /></div> },
  { name: '對焦框', note: '縮放對焦', el: <div style={{ width: 30, height: 30, border: '1.5px solid #fff', borderRadius: 4, animation: 'ldPulse 1s ease-in-out infinite' }} /> },
  { name: '光點擴散', note: '點變成圈', el: <div style={{ position: 'relative', width: 40, height: 40 }}>{[0, 0.5, 1].map(d => <span key={d} style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: `${W}.6)`, animation: `ldZoom 1.5s ease-out ${d}s infinite` }} />)}</div> },
  { name: '倒水', note: '慢慢填滿', el: <div style={{ position: 'relative', width: 22, height: 32, border: '2px solid #fff', borderRadius: 4, overflow: 'hidden', display: 'flex', alignItems: 'flex-end' }}><span style={{ width: '100%', background: '#fff', animation: 'ldFill 1.6s ease-in-out infinite' }} /></div> },
  { name: '十二點時鐘', note: '指針轉動', el: <div style={{ position: 'relative', width: 36, height: 36, border: '2px solid #fff', borderRadius: '50%' }}><span style={{ position: 'absolute', left: 15, top: 4, width: 2, height: 13, background: '#fff', transformOrigin: '1px 13px', animation: 'ldSpin 1s linear infinite' }} /><span style={{ position: 'absolute', left: 15, top: 9, width: 2, height: 8, background: `${W}.6)`, transformOrigin: '1px 8px', animation: 'ldSpin 6s linear infinite' }} /></div> },
  { name: '閃爍星芒', note: '四芒星', el: <svg width="36" height="36" viewBox="0 0 36 36" style={{ animation: 'ldGlow 1.2s ease-in-out infinite' }}><path d="M18 2 Q20 16 34 18 Q20 20 18 34 Q16 20 2 18 Q16 16 18 2Z" fill="#fff" /></svg> },
  { name: '旋轉星芒', note: '星星慢轉', el: <svg width="36" height="36" viewBox="0 0 36 36" style={{ animation: 'ldSpin 2s linear infinite' }}><path d="M18 2 Q20 16 34 18 Q20 20 18 34 Q16 20 2 18 Q16 16 18 2Z" fill="#fff" /></svg> },
  { name: '三角旋轉', note: '三顆點', el: <div style={{ position: 'relative', width: 34, height: 34, animation: 'ldSpin 1.2s linear infinite' }}>{[0, 120, 240].map(d => <span key={d} style={{ position: 'absolute', left: 13, top: 0, width: 8, height: 8, borderRadius: '50%', background: '#fff', transformOrigin: '4px 17px', transform: `rotate(${d}deg)` }} />)}</div> },
  { name: '漸層圓環', note: '柔和轉動', el: <div style={{ width: 38, height: 38, borderRadius: '50%', background: `conic-gradient(${W}0), ${W}.9), ${W}0))`, WebkitMask: 'radial-gradient(farthest-side, transparent calc(100% - 5px), #000 calc(100% - 5px))', mask: 'radial-gradient(farthest-side, transparent calc(100% - 5px), #000 calc(100% - 5px))', animation: 'ldSpin 1.4s linear infinite' }} /> },
  { name: '虛線圓', note: '虛線轉圈', el: <svg width="40" height="40" viewBox="0 0 40 40" style={{ animation: 'ldSpin 3s linear infinite' }}><circle cx="20" cy="20" r="17" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="3 7" /></svg> },
  { name: '半圓翻轉', note: '上下兩半', el: <div style={{ width: 32, height: 32, borderRadius: '50%', borderTop: '3px solid #fff', borderBottom: `3px solid ${W}.3)`, animation: 'ldSpin .8s ease-in-out infinite' }} /> },
  { name: '節拍點', note: '四顆依序亮', el: <div style={{ display: 'flex', gap: 6 }}>{[0, 1, 2, 3].map(i => <span key={i} style={{ width: 6, height: 6, borderRadius: '50%', background: '#fff', animation: `ldHue 1.2s ease-in-out ${i * 0.3}s infinite` }} />)}</div> },
  { name: '上下方塊', note: '方塊彈跳', el: <div style={{ display: 'flex', gap: 4 }}>{[0, 1, 2].map(i => <span key={i} style={{ width: 9, height: 9, borderRadius: 2, background: '#fff', animation: `ldBounce 1.2s ease-in-out ${i * 0.15}s infinite` }} />)}</div> },
  { name: '光環呼吸', note: '外圈發光', el: <div style={{ width: 30, height: 30, borderRadius: '50%', border: '2px solid #fff', animation: 'ldBreath 1.6s ease-in-out infinite' }} /> },
  { name: '雙圈脈衝', note: '大小交替', el: <div style={{ position: 'relative', width: 36, height: 36 }}><span style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: `${W}.35)`, animation: 'ldPulse 1.4s ease-in-out infinite' }} /><span style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: '#fff', animation: 'ldPulse 1.4s ease-in-out -.7s infinite' }} /></div> },
  { name: '方框轉角', note: '方形轉 90°', el: <div style={{ width: 24, height: 24, border: '2.5px solid #fff', borderRadius: 4, animation: 'ldTilt 1.6s cubic-bezier(.6,0,.4,1) infinite' }} /> },
  { name: '小字點點', note: '「處理中…」', el: <div style={{ fontSize: 13, letterSpacing: '.15em', display: 'flex', whiteSpace: 'nowrap' }}>處理中{[0, 1, 2].map(i => <span key={i} style={{ animation: `ldHue 1.2s ease-in-out ${i * 0.2}s infinite` }}>.</span>)}</div> },
  { name: '條碼掃描', note: '細條掃過', el: <div style={{ position: 'relative', width: 40, height: 28, border: `1px solid ${W}.3)`, borderRadius: 3, overflow: 'hidden' }}><span style={{ position: 'absolute', top: 0, bottom: 0, width: 2, background: '#fff', boxShadow: '0 0 8px #fff', animation: 'ldTicker 1.2s ease-in-out infinite', left: 19 }} /></div> },
  { name: '反向雙點', note: '內外繞圈', el: <div style={{ position: 'relative', width: 40, height: 40 }}><div style={{ position: 'absolute', inset: 0, animation: 'ldSpin 1.2s linear infinite' }}><span style={{ position: 'absolute', left: 16, top: 0, width: 7, height: 7, borderRadius: '50%', background: '#fff' }} /></div><div style={{ position: 'absolute', inset: 10, animation: 'ldOrbit2 .9s linear infinite' }}><span style={{ position: 'absolute', left: 6, top: 0, width: 6, height: 6, borderRadius: '50%', background: `${W}.6)` }} /></div></div> },
];

export function LoaderLab({ onToast }: { onToast: (s: string) => void }) {
  const [picked, setPicked] = useState<number | null>(null);
  const [onPhoto, setOnPhoto] = useState(false);
  return (
    <div className="mt-4">
      <style>{CSS}</style>
      <div className="flex items-center justify-between mb-3">
        <div className="text-[11px] text-white/45">第 1 款是現在用的，另外 50 款可以挑。點一下選中。</div>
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
