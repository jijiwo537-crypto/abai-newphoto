/* 毛玻璃、馬賽克、混合模式：網頁畫一次（正式那支），參數和底圖交給 main.swift 用原生合成器再畫一次 */
import { drawBackdropMask, maskPlan } from '../../../utils/backdropMasks';
import { PHOTO_BLENDS } from '../../../utils/photoStyle';
const W = 640, H = 720, canvas = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
const b64 = (c: HTMLCanvasElement) => { const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let s = ''; for (let i = 0; i < d.length; i += 32768) s += String.fromCharCode(...d.subarray(i, i + 32768)); return btoa(s); };
/* 四周留一圈透明＝頁面外面 */
const back = () => { const c = canvas(), g = c.getContext('2d')!; const l = g.createLinearGradient(0, 0, W, H); ['#d8462f', '#f1c84b', '#2e9e6b', '#2b5fc4', '#7a2fa0'].forEach((v, i) => l.addColorStop(i / 4, v)); g.fillStyle = l; g.fillRect(40, 40, W - 80, H - 80); g.lineWidth = 5; g.strokeStyle = '#f8f8f8'; for (let x = 60; x < W - 40; x += 37) { g.beginPath(); g.moveTo(x, 40); g.lineTo(x + 40, H - 40); g.stroke(); } g.fillStyle = '#101010'; g.beginPath(); g.arc(300, 330, 90, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = '700 64px sans-serif'; g.fillText('ABAI 123', 170, 560); return c; };
const photo = () => { const c = canvas(), g = c.getContext('2d')!; g.translate(330, 350); g.rotate(.3); const l = g.createLinearGradient(-150, 0, 150, 0); l.addColorStop(0, '#203a8c'); l.addColorStop(.5, '#e8b070'); l.addColorStop(1, '#4fd08a'); g.globalAlpha = .85; g.fillStyle = l; g.fillRect(-160, -120, 320, 240); g.globalAlpha = 1; g.fillStyle = '#808080'; g.fillRect(-60, -60, 60, 120); g.fillStyle = '#fff'; g.fillRect(0, -60, 40, 60); g.fillStyle = '#000'; g.fillRect(0, 0, 40, 60); return c; };
const P = (cx: number, cy: number, w: number, h: number, rot = 0) => ({ cx, cy, w, h, rot });
const glass: [string, string, any, any, number?][] = [
  ['毛玻璃', 'mask-frost', {}, P(320, 340, 300, 260)], ['毛玻璃轉', 'mask-frost', { maskAmount: 100 }, P(310.4, 360.7, 330, 240, 23)], ['毛玻璃很小', 'mask-frost', { maskAmount: 20 }, P(200, 500, 90, 70)], ['毛玻璃貼邊', 'mask-frost', {}, P(70, 90, 260, 300, 8)],
  ['毛玻璃圓', 'mask-frost-circle', {}, P(320, 340, 300, 260, 12)], ['羽化毛玻璃', 'mask-frost-feather', { maskFeather: 40 }, P(320, 340, 340, 300, 10)], ['星形毛玻璃', 'mask-frost', { maskShape: 'star' }, P(320, 340, 380, 360, 15)],
  ['馬賽克', 'mask-mosaic', {}, P(320, 340, 300, 260)], ['馬賽克轉', 'mask-mosaic', { maskCells: 27 }, P(311.3, 352.6, 330, 220, -17)], ['馬賽克粗', 'mask-mosaic', { maskCells: 4, maskShape: 'circle' }, P(320, 340, 380, 380, 5)],
  ['玻璃磚', 'mask-bricks', {}, P(320, 340, 300, 260)], ['玻璃磚轉', 'mask-bricks', { maskCells: 9, maskRefract: 70 }, P(311.3, 352.6, 330, 220, 31)], ['負片', 'mask-negative', {}, P(320, 340, 300, 260, 9)], ['黑白負片', 'mask-negative-mono', {}, P(320, 340, 300, 260)],
  ['黑白半透明', 'mask-monochrome', { maskAmount: 70 }, P(320, 340, 300, 260, 9), .6], ['熱感', 'mask-thermal', {}, P(320, 340, 300, 260)], ['負片星形', 'mask-negative', { maskShape: 'star' }, P(320, 340, 380, 360, -8)],
];
const web = (kind: string, set: any, p: any, alpha: number, on = back()) => { const g = on.getContext('2d')!; g.save(); g.globalAlpha = alpha; g.translate(p.cx, p.cy); g.rotate(p.rot * Math.PI / 180); drawBackdropMask(g, kind, p.w, p.h, set); g.restore(); return on; };
const mix = (mode: string, on = back()) => { const g = on.getContext('2d')!; g.save(); g.globalCompositeOperation = (mode === 'normal' ? 'source-over' : mode) as any; g.drawImage(photo(), 0, 0); g.restore(); return on; };
(window as any).__mix = () => ({ W, H, back: b64(back()), photo: b64(photo()), jobs: [
  ...glass.map(([name, kind, set, p, a = 1]) => ({ name, items: [{ glass: maskPlan(kind, set, a), ...p }], want: b64(web(kind, set, p, a)) })),
  ...PHOTO_BLENDS.map(([id, label]) => ({ name: `混合 ${label}`, items: [{ blend: id }], want: b64(mix(id)) })),
  { name: '混合之後再蓋毛玻璃', items: [{ blend: 'multiply' }, { glass: maskPlan('mask-frost', {}), ...P(260, 300, 260, 240, 6) }], want: b64(web('mask-frost', {}, P(260, 300, 260, 240, 6), 1, mix('multiply'))) },
  { name: '混合之後再蓋馬賽克', items: [{ blend: 'multiply' }, { glass: maskPlan('mask-mosaic', {}), ...P(400, 430, 240, 200, 0) }], want: b64(web('mask-mosaic', {}, P(400, 430, 240, 200, 0), 1, mix('multiply'))) },
  { name: '混合之後再蓋毛玻璃、馬賽克', items: [{ blend: 'multiply' }, { glass: maskPlan('mask-frost', {}), ...P(260, 300, 260, 240, 6) }, { glass: maskPlan('mask-mosaic', {}), ...P(400, 430, 240, 200, 0) }], want: b64(web('mask-mosaic', {}, P(400, 430, 240, 200, 0), 1, web('mask-frost', {}, P(260, 300, 260, 240, 6), 1, mix('multiply')))) },
] });
