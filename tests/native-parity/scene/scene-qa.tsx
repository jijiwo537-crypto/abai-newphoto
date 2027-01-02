/* 整張畫面比對頁：掛上真正的 CollageTool（測試照片＋一份作品設定），
   window.__abaiSceneCompare() 會畫兩張：
   A＝CollageTool 自己存檔的那條路（renderToCanvas，開發模式探針）
   B＝作品狀態 → utils/collageSceneEnv → utils/collageScene.renderCollageScene（原生會走的路）
   回傳兩張的像素差。網址參數 ?case=<名稱> 選作品（見 CASES）。 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import '../../../styles.css';
import { CollageTool } from '../../../components/CollageTool';
import { collageSceneEnv } from '../../../utils/collageSceneEnv';
import { renderCollageScene } from '../../../utils/collageScene';
import { sliderHeld } from '../../../utils/sliderTouch';
import { CreativeSeamless } from '../../../utils/creativeSeamless';
import { applyPhotoFx, supportsResidentPhotoEffects, hasPhotoFx, getLoadedLut, warmPhotoFxSurface, warmPhotoSceneColour } from '../../../utils/photoFx';
import { awaitPhotoIdle } from '../../../utils/photoInteractionIdle';
import { warmLowfiLut } from '../../../utils/lowfiLut';
import { PhotoSceneColour, supportsSceneColour } from '../../../utils/photoSceneColour';
import { fake, installFakeLayer, soloCompare, soloDump, soloFx } from './soloLayer';
import { FX_DEFS } from '../../../utils/glEffects';
import { shapePickerSections } from '../../../utils/layoutShapes';
// 網頁版的 GPU 功能：跟 CollageTool 傳進去的同一批（比的是「狀態轉換」對不對，不是特效實作）
const gpu = { sliderHeld, CreativeSeamless, applyPhotoFx, supportsResidentPhotoEffects, hasPhotoFx, getLoadedLut, warmPhotoFxSurface, warmPhotoSceneColour, awaitPhotoIdle, warmLowfiLut, PhotoSceneColour, supportsSceneColour };

const params = new URLSearchParams(location.search);
const colors = ['#ef4444', '#22c55e', '#3b82f6', '#eab308'];
const files: File[] = [];
for (const [i, color] of colors.entries()) {
  const c = document.createElement('canvas'); c.width = 900; c.height = 675;
  const g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, c.width, c.height); gr.addColorStop(0, color); gr.addColorStop(1, '#13254f'); g.fillStyle = gr; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = 'white'; g.font = 'bold 120px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(i + 1), c.width / 2, c.height / 2);
  const blob = await new Promise<Blob>(r => c.toBlob(b => r(b!), 'image/png'));
  files.push(new File([blob], `p${i}.png`, { type: 'image/png' }));
}
const text = (o: any) => ({ id: 'tx', type: 'text', text: '拼圖 ABAI', color: '#ffffff', size: 60, fontFamily: 'Noto Sans TC', bold: false, italic: false, letterSpacing: 0, strokeWidth: 0, strokeColor: '#000000', glow: 0, glowColor: '#ffffff', x: 200, y: 300, w: 380, h: 90, rot: 0, ...o });
/* 給定圖案位置（有初始設定時 CollageTool 走「接回草稿」，不會自己灑圖案）：遮罩座標，格狀散開、每顆大小略有不同 */
const holesIn = (n: number, w: number, h: number) => Array.from({ length: n }, (_, i) => {
  const cols = Math.ceil(Math.sqrt(n * w / h)), rows = Math.ceil(n / cols), cx = i % cols, cy = Math.floor(i / cols);
  return { id: `h${i}`, x: (cx + .5 + (i % 3 - 1) * .15) * w / cols, y: (cy + .5 + (i % 2 ? .2 : -.2)) * h / rows, randomFactor: (i * 37 % 10) - 5, angle: (i * 23) % 60 };
});
/* 面板上的每一種圖形＋各種文字，一頁 15 個（?page=第幾頁）；輪流帶上旋轉、發光、半透明、描邊、虛線 */
const everyObject = (() => {
  const T = [{}, { bold: true, strokeWidth: 3, strokeColor: '#ff2d55' }, { glow: 14, glowColor: '#5ac8fa' }, { shadowAmt: 60 }, { bgOn: true, bgColor: '#ff9500', bgAlpha: 80 }, { color2: '#ff375f' }, { depth: 40, depthColor: '#5856d6' }, { strokeWidth: 2, stroke2Width: 3, stroke2Color: '#ffcc00' }, { underline: true, alpha: .5 }, { fontFamily: 'Inter', italic: true }];
  const all: any[] = [...T.map(t => (i: number) => text({ size: 34, w: 180, h: 48, rot: i * 13 % 50 - 25, ...t }))];
  for (const [, list] of shapePickerSections()) for (const it of list as any[]) all.push((i: number) => { const w = 130, h = it.ratio ? Math.max(4, Math.min(190, Math.round(w * it.ratio))) : w;
    return { type: 'shape', kind: it.kind, hole: it.hole, filled: it.filled, shapeItemId: it.id, lineBase: Math.max(w, h), textureBaseW: w, textureBaseH: h, lineW: 6, dash: i % 7 === 3 ? 8 : 0, color: ['#ffd60a', '#ffffff', '#34c759'][i % 3], glow: i % 4 === 1 ? 40 : 0, glowColor: '#5ac8fa', opacity: i % 5 === 2 ? 60 : 100, w, h, rot: (it.rot || 0) + i * 17 % 60 - 30 }; });
  const page = +(params.get('page') || 0), n = 15; (window as any).__abaiPages = Math.ceil(all.length / n);
  return all.slice(page * n, page * n + n).map((f, i) => { const o = f(page * n + i); return { id: `e${page * n + i}`, ...o, ...{ id: `e${page * n + i}` }, x: (i % 5 + .5) * 202 - o.w / 2, y: (Math.floor(i / 5) + .5) * 225 - o.h / 2 }; });
})();
export const CASES: Record<string, any> = {
  'every-object': { layout: 'image-full', canvasRatio: '3:2', holeCount: 0, holes: [], multi: true, objects: everyObject },
  /* 切換比例的動畫（ratio.cjs） */
  'ratio-star': { layout: 'mask-right', canvasRatio: '3:4', holeCount: 18, holeType: 'star', holeSize: 40, maskColor: '#A8C3E6', holes: holesIn(18, 300, 650), objects: [text({}), { id: 'sh', type: 'shape', kind: 'heart', filled: true, color: '#ff375f', glow: 0, glowColor: '#ff375f', x: 100, y: 120, w: 200, h: 180, rot: 12, lineW: 6, dash: 0 }] },
  'ratio-text': { layout: 'mask-bottom', canvasRatio: '3:4', holeCount: 12, holeType: 'custom', customText: 'Abai', holeSize: 40, maskColor: '#f4b6c2', holes: holesIn(12, 880, 280) },
  'ratio-stripes': { layout: 'mask-left', canvasRatio: '3:4', holeCount: 8, holeType: 'square', maskColor: '#ffd6a5', holes: holesIn(8, 300, 650), patternType: 'stripe' },
  'ratio-dots': { layout: 'mask-top', canvasRatio: '3:4', holeCount: 6, holeType: 'heart', holeSize: 35, holes: holesIn(6, 880, 280), patternType: 'dot', dotSize: 40, dotGap: 30, maskColor: '#c7e8c0' },
  'ratio-glow': { layout: 'mask-right', canvasRatio: '3:4', holeCount: 18, holeType: 'star', holeSize: 40, maskColor: '#A8C3E6', glowMode: 'image', holeGlow: 50, holeGlowColor: '#ff5fa2', holes: holesIn(18, 300, 650), objects: [text({})] },
  'ratio-glow-text': { layout: 'mask-bottom', canvasRatio: '3:4', holeCount: 10, holeType: 'heart', holeSize: 70, maskColor: '#1f2a44', glowMode: 'image', holeGlow: 100, holeGlowColor: '#ffe14d', holes: holesIn(10, 600, 500) },
  'ratio-glow-around': { layout: 'mask-around', canvasRatio: '4:5', holeCount: 14, holeType: 'circle', holeSize: 45, glowMode: 'image', holeGlow: 60, holeGlowColor: '#7df9ff', holes: holesIn(14, 520, 660), maskColor: '#1f2a44' },
  'ratio-glow-full': { layout: 'image-full', canvasRatio: '3:4', holeCount: 12, holeType: 'heart', holeSize: 40, glowMode: 'image', holeGlow: 80, holeGlowColor: '#ffffff', holes: holesIn(12, 700, 900), maskColor: '#ffffff' },
  'ratio-link': { layout: 'mask-right', canvasRatio: '3:4', holeCount: 18, holeType: 'star', holeSize: 40, maskColor: '#A8C3E6', linkMode: 'solid', holes: holesIn(18, 300, 650) },
  'ratio-link-dash': { layout: 'mask-bottom', canvasRatio: '3:4', holeCount: 12, holeType: 'heart', holeSize: 50, maskColor: '#1f2a44', linkMode: 'dash', linkColor: '#ffd60a', holes: holesIn(12, 600, 500) },
  'ratio-link-around': { layout: 'mask-around', canvasRatio: '4:5', holeCount: 14, holeType: 'circle', holeSize: 45, linkMode: 'solid', holes: holesIn(14, 520, 660), maskColor: '#1f2a44' },
  'ratio-link-full': { layout: 'image-full', canvasRatio: '3:4', holeCount: 12, holeType: 'heart', holeSize: 40, linkMode: 'dash', holes: holesIn(12, 700, 900), maskColor: '#ffffff' },
  'ratio-link-glow': { layout: 'mask-right', canvasRatio: '3:4', holeCount: 18, holeType: 'star', holeSize: 40, maskColor: '#A8C3E6', linkMode: 'solid', glowMode: 'image', holeGlow: 60, holeGlowColor: '#ff5fa2', holes: holesIn(18, 300, 650) },
  'ratio-link-glow-dash': { layout: 'mask-around', canvasRatio: '4:5', holeCount: 12, holeType: 'heart', holeSize: 45, linkMode: 'dash', linkColor: '#ffd60a', glowMode: 'image', holeGlow: 80, holeGlowColor: '#7df9ff', holes: holesIn(12, 520, 660), maskColor: '#1f2a44' },
  'ratio-gingham': { layout: 'mask-right', canvasRatio: '3:4', holeCount: 12, holeType: 'star', holeSize: 40, holes: holesIn(12, 300, 650), patternType: 'gingham', stripeN: 10, stripeDir: 'g0', stripeA: '#e4572e', stripeB: '#ffffff', linkMode: 'solid', maskColor: '#ffd6a5' },
  'ratio-gingham-tilt': { layout: 'mask-bottom', canvasRatio: '3:4', holeCount: 6, holeType: 'heart', holeSize: 40, holes: holesIn(6, 880, 280), patternType: 'gingham', stripeN: 24, stripeDir: 'g50', stripeA: '#2a6f97', stripeB: '#f6f1e7' },
  'ratio-mask-photo': { layout: 'mask-left', canvasRatio: '3:4', holeCount: 14, holeType: 'star', holeSize: 45, holes: holesIn(14, 300, 650), maskShot: true, maskColor: '#ffffff' },
  'ratio-mask-photo-link': { layout: 'mask-bottom', canvasRatio: '3:4', holeCount: 10, holeType: 'heart', holeSize: 45, holes: holesIn(10, 600, 400), maskShot: true, linkMode: 'solid', glowMode: 'image', holeGlow: 50, holeGlowColor: '#ffffff', patternType: 'dot', dotSize: 40, dotGap: 30 },
  'ratio-mask-photo-around': { layout: 'mask-around', canvasRatio: '4:5', holeCount: 12, holeType: 'circle', holeSize: 45, holes: holesIn(12, 520, 660), maskShot: true, linkMode: 'dash' },
  'ratio-mask-photo-text': { layout: 'mask-left', canvasRatio: '3:4', holeCount: 10, holeType: 'custom', customText: 'Abai', holeSize: 45, holes: holesIn(10, 300, 650), maskShot: true },
  'ratio-heart-grid': { layout: 'mask-right', canvasRatio: '3:4', holeCount: 0, holes: [], patternType: 'heart', dotSize: 60, dotGap: 10, maskColor: '#c7e8c0' },
  'ratio-around': { layout: 'mask-around', canvasRatio: '4:5', holeCount: 14, holeType: 'circle', holeSize: 45, holes: holesIn(14, 520, 660), maskColor: '#1f2a44', objects: [text({})] },
  'ratio-below': { layout: 'mask-right', canvasRatio: '3:4', holeCount: 18, holeType: 'star', holeSize: 40, maskColor: '#A8C3E6', holes: holesIn(18, 300, 650), objects: [text({ id: 'b1', below: true, x: 120, y: 300, w: 620, h: 160, size: 130, color: '#101010' }), { id: 'b2', type: 'shape', kind: 'heart', below: true, filled: true, color: '#ff375f', glow: 30, glowColor: '#ff375f', x: 330, y: 420, w: 380, h: 340, rot: 12, lineW: 6, dash: 0 }, text({})] },
  'ratio-below-around': { layout: 'mask-around', canvasRatio: '4:5', holeCount: 14, holeType: 'circle', holeSize: 45, linkMode: 'solid', holes: holesIn(14, 520, 660), maskColor: '#1f2a44', objects: [text({ id: 'b1', below: true, x: 120, y: 300, w: 620, h: 160, size: 130, color: '#101010' }), { id: 'b2', type: 'shape', kind: 'heart', below: true, filled: true, color: '#ff375f', glow: 30, glowColor: '#ff375f', x: 330, y: 420, w: 380, h: 340, rot: 12, lineW: 6, dash: 0 }, text({})] },
  'ratio-below-full': { layout: 'image-full', canvasRatio: '3:4', holeCount: 12, holeType: 'heart', holeSize: 40, glowMode: 'image', holeGlow: 60, holeGlowColor: '#ffe14d', holes: holesIn(12, 700, 900), maskColor: '#ffffff', objects: [text({ id: 'b1', below: true, x: 120, y: 300, w: 620, h: 160, size: 130, color: '#101010' }), { id: 'b2', type: 'shape', kind: 'heart', below: true, filled: true, color: '#ff375f', glow: 30, glowColor: '#ff375f', x: 330, y: 420, w: 380, h: 340, rot: 12, lineW: 6, dash: 0 }, text({})] },
  'ratio-below-photo': { layout: 'mask-bottom', canvasRatio: '3:4', holeCount: 10, holeType: 'heart', holeSize: 60, holes: holesIn(10, 600, 400), maskShot: true, linkMode: 'dash', linkColor: '#ffd60a', objects: [text({ id: 'b1', below: true, x: 120, y: 300, w: 620, h: 160, size: 130, color: '#101010' }), { id: 'b2', type: 'shape', kind: 'heart', below: true, filled: true, color: '#ff375f', glow: 30, glowColor: '#ff375f', x: 330, y: 420, w: 380, h: 340, rot: 12, lineW: 6, dash: 0 }, text({})] },
  'ratio-full': { layout: 'image-full', canvasRatio: '3:4', holeCount: 12, holeType: 'heart', holeSize: 40, holes: holesIn(12, 700, 900), maskColor: '#ffffff', objects: [text({})] },
  'ratio-multi': { layout: 'mask-right', canvasRatio: '3:4', holeCount: 10, holeType: 'star', holeSize: 40, holes: holesIn(10, 300, 650), maskColor: '#f4b6c2', multi: true, objects: [text({})] },
  'mask-right-star': { layout: 'mask-right', canvasRatio: '3:2', holeCount: 18, holeType: 'star', holeSize: 40, maskColor: '#A8C3E6', holes: holesIn(18, 300, 650) },
  'mask-bottom-dots': { layout: 'mask-bottom', canvasRatio: '1:1', holeCount: 12, holeType: 'heart', holeSize: 35, holes: holesIn(12, 880, 280), patternType: 'dot', dotSize: 15, dotGap: 0, maskColor: '#f4b6c2' },
  'around-glow-link': { layout: 'mask-around', canvasRatio: '4:5', holeCount: 10, holeType: 'circle', holeSize: 45, holes: holesIn(10, 520, 660), holeGlow: 60, linkMode: 'solid', maskColor: '#1f2a44' },
  /* 圖案發光的邊：各種形狀、亮光＋深色照片、兩側都有（使用者 12/27：圖案周圍有深色鋸齒邊） */
  ...Object.fromEntries(['star', 'circle', 'heart'].flatMap(k => [
    [`glow-right-${k}`, { layout: 'mask-right', canvasRatio: '3:2', holeCount: 12, holeType: k, holeSize: 40, holes: holesIn(12, 300, 650), holeGlow: 60, holeGlowColor: '#ffffff', maskColor: '#f4b6c2' }],
    [`glow-dark-${k}`, { layout: 'mask-right', canvasRatio: '3:2', holeCount: 12, holeType: k, holeSize: 40, holes: holesIn(12, 300, 650), holeGlow: 60, holeGlowColor: '#ffffff', maskColor: '#101014' }],
    [`glow-link-${k}`, { layout: 'mask-right', canvasRatio: '3:2', holeCount: 12, holeType: k, holeSize: 40, holes: holesIn(12, 300, 650), holeGlow: 60, holeGlowColor: '#ffffff', linkMode: 'solid', maskColor: '#ffffff' }],
    [`glow-full-${k}`, { layout: 'image-full', canvasRatio: '3:2', holeCount: 12, holeType: k, holeSize: 40, holes: holesIn(12, 900, 600), holeGlow: 60, holeGlowColor: '#ffffff', maskColor: '#ffffff' }],
  ])),
  'glow-shapes': { layout: 'image-full', canvasRatio: '1:1', holeCount: 0, holes: [], objects: ['star', 'heart', 'circle', 'triangle', 'square'].flatMap((kind, i) => [true, false].flatMap((filled, j) => ([['#ffffff', '#ffffff'], ['#ffd60a', '#ff2d55']] as const).map(([color, glowColor], q) =>
    ({ id: `g${i}${j}${q}`, type: 'shape', kind, filled, color, glow: 60, glowColor, x: 30 + i * 195, y: 30 + (j * 2 + q) * 240, w: 130, h: 130, rot: i * 11, lineW: 8, dash: 0 })))) },
  'glow-holes': { layout: 'image-full', canvasRatio: '1:1', holeCount: 0, holes: [], objects: ['star', 'heart', 'love', 'flower', 'bow'].flatMap((hole, i) => [true, false].flatMap((filled, j) => ([['#ffffff', '#ffffff'], ['#ffd60a', '#ff2d55']] as const).map(([color, glowColor], q) =>
    ({ id: `h${i}${j}${q}`, type: 'shape', kind: 'hole', hole, filled, color, glow: 60, glowColor, x: 30 + i * 195, y: 30 + (j * 2 + q) * 240, w: 130, h: 130, rot: i * 11, lineW: 8, opacity: q ? 50 : 100 })))) },
  'gingham': { layout: 'mask-right', canvasRatio: '3:2', holeCount: 8, holeType: 'circle', holes: holesIn(8, 300, 650), patternType: 'gingham', maskColor: '#c7e8c0' },
  'stripes': { layout: 'mask-bottom', canvasRatio: '1:1', holeCount: 8, holeType: 'square', holes: holesIn(8, 880, 280), patternType: 'stripe', maskColor: '#ffd6a5' },
  'full-objects': { layout: 'image-full', canvasRatio: '1:1', holeCount: 0, objects: [
    text({}), text({ id: 'tx2', text: '★彡', sym: '★彡', fontFamily: 'PingFang TC', x: 100, y: 100, w: 200, h: 100 }),
    { id: 'sh', type: 'shape', kind: 'heart', filled: true, color: '#ff375f', glow: 0, glowColor: '#ff375f', x: 600, y: 120, w: 200, h: 180, rot: 12, lineW: 6, dash: 0 } ] },
  /* 背景遮罩（會取樣周圍畫面的毛玻璃、玻璃磚、馬賽克）：分塊存檔時每塊要多畫夠寬的邊，接縫才不會斷 */
  'backdrop-masks': { layout: 'image-full', canvasRatio: '1:1', holeCount: 0, objects: [
    { id: 'm1', type: 'shape', kind: 'mask-frost', filled: true, color: '#ffffff', glow: 0, glowColor: '#ffffff', x: 180, y: 160, w: 360, h: 300, rot: 8, lineW: 6, dash: 0 },
    { id: 'm2', type: 'shape', kind: 'mask-bricks', filled: true, color: '#ffffff', glow: 0, glowColor: '#ffffff', x: 380, y: 420, w: 300, h: 260, rot: -6, lineW: 6, dash: 0 },
    { id: 'm3', type: 'shape', kind: 'mask-mosaic', filled: true, color: '#ffffff', glow: 0, glowColor: '#ffffff', x: 60, y: 480, w: 260, h: 240, rot: 0, lineW: 6, dash: 0 } ] },
  /* 毛玻璃類遮罩疊在多張照片＋圖案上（最重的組合：玻璃下面有照片、遮罩、圖案、文字） */
  'glass-multi': { layout: 'mask-right', canvasRatio: '3:2', holeCount: 6, holeType: 'star', holes: holesIn(6, 300, 650), multi: true, objects: [
    text({ id: 't1', x: 120, y: 200 }),
    { id: 'm1', type: 'shape', kind: 'mask-frost', filled: true, color: '#ffffff', glow: 0, glowColor: '#ffffff', x: 300, y: 180, w: 420, h: 320, rot: 8, lineW: 6, dash: 0 },
    { id: 'm2', type: 'shape', kind: 'mask-negative', filled: true, color: '#ffffff', glow: 0, glowColor: '#ffffff', x: 60, y: 380, w: 260, h: 200, rot: -6, lineW: 6, dash: 0 },
    text({ id: 't2', x: 420, y: 60, size: 60 }) ] },
  /* 影片當底＋照片（影片當底時，其餘照片一律變成浮動物件）：一張原樣、一張旋轉＋調色＋暗角 */
  'video-photo': { layout: 'image-full', canvasRatio: '4:5', holeCount: 0, objects: [
    { id: 'ph1', type: 'image', src: URL.createObjectURL(files[1]), x: 60, y: 80, w: 360, h: 270, rot: 0 },
    { id: 'ph2', type: 'image', src: URL.createObjectURL(files[2]), x: 380, y: 480, w: 400, h: 300, rot: -9, fx: { contrast: 30, sat: 25, vignette: 60 } },
    text({ y: 820 }) ] },
  'multi-photo': { layout: 'mask-right', canvasRatio: '3:2', holeCount: 6, holeType: 'star', holes: holesIn(6, 300, 650), multi: true },
  /* 整張由原生畫（solo.cjs）另外加的：佔比小於 1 的多張照片、遮罩在左／上／四周、放在遮罩下面的物件、沒有洞、空格子、無縫 */
  'solo-left-multi': { layout: 'mask-left', canvasRatio: '3:2', maskScale: .6, holeCount: 8, holeType: 'star', holeSize: 45, holes: holesIn(8, 300, 650), maskColor: '#31456a', multi: true },
  'solo-top-below': { layout: 'mask-top', canvasRatio: '1:1', maskScale: .7, holeCount: 8, holeType: 'heart', holeSize: 60, holes: holesIn(8, 880, 280), maskColor: '#ffd6a5', multi: true, objects: [
    text({ id: 'b1', below: true, x: 60, y: 60, w: 420, h: 120, size: 90, color: '#101010' }),
    { id: 'b2', type: 'shape', kind: 'heart', below: true, filled: true, color: '#ff375f', glow: 30, glowColor: '#ff375f', x: 480, y: 90, w: 260, h: 240, rot: 12, lineW: 6, dash: 0 },
    text({ id: 'a1', x: 200, y: 560 }) ] },
  'solo-text-holes': { layout: 'mask-bottom', canvasRatio: '1:1', maskScale: .8, holeCount: 6, holeType: 'text', customText: 'AB', holeSize: 70, holes: holesIn(6, 880, 280), maskColor: '#223322', linkMode: 'solid', objects: [
    text({ id: 'b1', below: true, x: 100, y: 700, w: 600, h: 120, size: 100, color: '#ffffff' }) ] },
  'solo-around-multi': { layout: 'mask-around', canvasRatio: '4:5', maskScale: .5, holeCount: 10, holeType: 'circle', holeSize: 45, holes: holesIn(10, 520, 660), maskColor: '#1f2a44', multi: true },
  'solo-full-multi': { layout: 'image-full', canvasRatio: '1:1', holeCount: 0, multi: true, objects: [text({})] },
  'solo-no-holes': { layout: 'mask-right', canvasRatio: '3:2', maskScale: .45, holeCount: 0, holes: [], patternType: 'dot', dotSize: 18, dotGap: 10, maskColor: '#c7e8c0', multi: true },
  'solo-empty-cell': { layout: 'mask-bottom', canvasRatio: '1:1', maskScale: .5, holeCount: 5, holeType: 'square', holeSize: 60, holes: holesIn(5, 880, 280), maskColor: '#445566', multi: true, emptyCell: 1 },
  'solo-seam': { layout: 'mask-right', canvasRatio: '3:2', maskScale: .6, holeCount: 5, holeType: 'circle', holeSize: 60, holes: holesIn(5, 300, 650), maskColor: '#665544', multi: true, patch: { seamless: true, seamlessAmount: 60 } },
  'solo-around-seam': { layout: 'mask-around', canvasRatio: '4:5', maskScale: .5, holeCount: 6, holeType: 'circle', holeSize: 60, holes: holesIn(6, 520, 660), maskColor: '#665544', multi: true, patch: { seamless: true, seamlessAmount: 40 } },
};
/* 「全部照片」「單張照片」的特效（?simple&plain&solo，見 fx.cjs）：每一種特效單獨開，再加上常見的搭配（特效＋調色、單張＋整體、無縫） */
const FX_ONE: Record<string, any> = { soft: { soft: 60, softThreshold: 80, softRadius: 100 }, fringe: { fringeIntensity: 60, fringeSize: 10, fringeFeather: 100 }, blur: { blur: 8 },
  leak: { leakOpacity: 60 }, noise: { colorNoise: 50 }, vignette: { vignette: 60 }, ...Object.fromEntries(FX_DEFS.map(d => [d.id, { [d.id]: d.onAmount ?? 60 }])) };
for (const [id, fx] of Object.entries(FX_ONE)) { CASES[`fx-all-${id}`] = { patch: { globalFx: fx } }; CASES[`fx-one-${id}`] = { photoFx: { 1: fx } }; }
Object.assign(CASES, {
  'fx-mix-all-vhs-colour': { patch: { globalFx: { fxVhs: 60, exposure: 20, contrast: 20 } } },
  'fx-mix-all-y2k-colour': { patch: { globalFx: { fxY2k: 60, exposure: -30 } } },
  'fx-mix-all-soft-colour': { patch: { globalFx: { ...FX_ONE.soft, exposure: -30 } } },
  'fx-mix-all-fringe-colour': { patch: { globalFx: { ...FX_ONE.fringe, contrast: 40, exposure: 20, temp: 30 } } },
  'fx-mix-all-blur-colour': { patch: { globalFx: { blur: 8, contrast: 40 } } },
  'fx-mix-all-noise-colour': { patch: { globalFx: { colorNoise: 50, exposure: 20 } } },
  'fx-mix-one-soft-colour': { photoFx: { 0: { ...FX_ONE.soft, exposure: -30 } } },
  'fx-mix-one-y2k-colour': { photoFx: { 0: { fxY2k: 60, exposure: -30 } } },
  'fx-mix-one-vhs-colour': { photoFx: { 0: { fxVhs: 60, exposure: 20, contrast: 20 } } },
  'fx-mix-one-vhs-all-colour': { photoFx: { 1: { fxVhs: 60 } }, patch: { globalFx: { exposure: 20, sat: -40 } } },
  'fx-mix-one-soft-all-colour': { photoFx: { 1: { ...FX_ONE.soft, contrast: 20 } }, patch: { globalFx: { exposure: -20, temp: 30 } } },
  'fx-mix-one-soft-all-vhs': { photoFx: { 0: FX_ONE.soft }, patch: { globalFx: { fxVhs: 60 } } },
  'fx-mix-one-colour-all-soft': { photoFx: { 0: { exposure: 30 }, 2: { sat: -100 } }, patch: { globalFx: { ...FX_ONE.soft, contrast: 30 } } },
  'fx-mix-one-colour-all-vhs': { photoFx: { 0: { exposure: 30 }, 2: { sat: -100 } }, patch: { globalFx: { fxVhs: 60, contrast: 30 } } },
  'fx-mix-seam-vhs-colour': { patch: { seamless: true, seamlessAmount: 60, globalFx: { fxVhs: 60, exposure: 20 } } },
  'fx-mix-seam-soft-colour': { patch: { seamless: true, seamlessAmount: 60, globalFx: { ...FX_ONE.soft, exposure: -30 } } },
  'fx-mix-seam-colour': { patch: { seamless: true, seamlessAmount: 60, globalFx: { contrast: 40, sat: 40 } } },
});
(window as any).__abaiFxCases = Object.keys(CASES).filter(k => k.startsWith('fx-'));
const name = params.get('case') || 'mask-right-star';
const st = CASES[name];
/* ?video：底圖用一段影片（跟使用者匯入影片同一條路）。用畫布錄 1 秒的 webm 當測試影片 */
async function testVideo(): Promise<File> {
  const c = document.createElement('canvas'); c.width = 900; c.height = 675; const g = c.getContext('2d')!;
  const rec = new MediaRecorder((c as any).captureStream(30), { mimeType: 'video/webm' });
  const chunks: Blob[] = []; rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
  const done = new Promise<void>(r => { rec.onstop = () => r(); });
  rec.start();
  const t0 = performance.now();
  await new Promise<void>(r => { const f = () => { const t = performance.now() - t0; g.fillStyle = `hsl(${t / 5 % 360},60%,45%)`; g.fillRect(0, 0, 900, 675); g.fillStyle = '#fff'; g.font = 'bold 120px sans-serif'; g.fillText('VIDEO', 200, 380); if (t > 1000) r(); else requestAnimationFrame(f); }; f(); });
  rec.stop(); await done;
  return new File([new Blob(chunks, { type: 'video/webm' })], 'test.webm', { type: 'video/webm' });
}
const baseFile = params.has('video') ? await testVideo() : files[0];
/* 簡易拼圖用：細節多的大照片（細線、小字），模糊或位移一看就知道 */
const detailFiles: File[] = [];
if (params.has('plain')) detailFiles.push(...files);   // 比顏色、特效用：不要細線（縮圖演算法不同會蓋過真正的差別）
else if (params.has('simple')) for (const [i, color] of colors.entries()) {
  const c = document.createElement('canvas'); c.width = 4000; c.height = 3000; const g = c.getContext('2d')!;
  g.fillStyle = color; g.fillRect(0, 0, 4000, 3000); g.strokeStyle = '#fff'; g.lineWidth = 3;
  for (let x = 0; x < 4000; x += 24) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 600, 3000); g.stroke(); }
  g.fillStyle = '#000'; g.font = 'bold 60px sans-serif';
  for (let y = 80; y < 3000; y += 160) for (let x = 40; x < 4000; x += 500) g.fillText(`ABAI ${i}`, x, y);
  const blob = await new Promise<Blob>(r => c.toBlob(b => r(b!), 'image/jpeg', 0.92));
  detailFiles.push(new File([blob], `d${i}.jpg`, { type: 'image/jpeg' }));
}
/* ?solo：塞一個假的原生照片層（見 soloLayer.ts），照 App 的走法「整張由原生畫」 */
if (params.has('solo')) {
  installFakeLayer(params.has('simple') ? detailFiles : files);
  if (name.startsWith('fx-')) fake.flags = ['abaiNativeCollageSpatial'];   // App 裡預設打開；瀏覽器要指定（見 utils/isNative.ts）
  const w = window as any;
  w.__abaiFake = fake;
  w.__abaiSoloReady = async () => {
    const probe = w.__abaiCreativeProbe; if (!probe) return false;
    if (st.photoFx && !w.__abaiPhotoFx) { const ps = probe.state().photoRegion?.photos; if (!ps?.length) return false; w.__abaiPhotoFx = true; probe.patchRegion({ photos: ps.map((p: any, i: number) => st.photoFx[i] ? { ...p, fx: st.photoFx[i] } : p) }); }
    if (st.patch && !w.__abaiPatched) { w.__abaiPatched = true; probe.patchRegion(st.patch); }
    if (st.emptyCell !== undefined && !w.__abaiPatched) { w.__abaiPatched = true; const ps = probe.state().photoRegion?.photos; if (ps) probe.patchRegion({ photos: ps.map((p: any, i: number) => i === st.emptyCell ? { src: '', width: 0, height: 0 } : p) }); }
    return !!probe.layer()?.isSolo;
  };
  w.__abaiSoloCompare = (tol = 2, dump = false) => soloCompare(w.__abaiCreativeProbe, tol, dump);
  w.__abaiSoloDump = (fx = false) => soloDump(w.__abaiCreativeProbe, fx);
  w.__abaiSoloFx = (dump = false) => soloFx(w.__abaiCreativeProbe, dump);
  /* 作品座標（或第幾顆圖案；照片側的）→ 螢幕上的點；k＝作品 1 單位是幾個螢幕像素 */
  w.__abaiSoloPoint = (x: number | 'hole' | 'photo', y: number) => {
    const probe = w.__abaiCreativeProbe, c = probe.canvas() as HTMLCanvasElement, r = c.getBoundingClientRect(), s0 = probe.state(), o = probe.offsets();
    if (!o) return null; const k = r.width / o.cw;
    if (x === 'photo') {   // 第幾格照片（沒有圖案擋住的一點）
      const cells = fake.last?.cells.filter((q: any) => (q.part ?? 0) !== 1) ?? [], q = cells[y]; if (!q) return null;
      const dots = (s0.holes ?? []).map((h: any) => [r.left + (h.x + (s0.layout === 'mask-around' ? o.mx : o.ix)) * k, r.top + (h.y + (s0.layout === 'mask-around' ? o.my : o.iy)) * k]);
      let best = null as any, far = -1;
      for (let i = 1; i < 10; i++) for (let j = 1; j < 10; j++) { const X = q.l + (q.r - q.l) * i / 10, Y = q.t + (q.b - q.t) * j / 10, d = Math.min(999, ...dots.map((p: number[]) => Math.hypot(p[0] - X, p[1] - Y))); if (d > far) { far = d; best = { x: X, y: Y, k }; } }
      return best;
    }
    if (x === 'hole') { const h = s0.holes?.filter((q: any) => q.side !== 'mask')[y]; return h ? { x: r.left + (h.x + o.ix) * k, y: r.top + (h.y + o.iy) * k, k } : null; }
    return { x: r.left + x * k, y: r.top + y * k, k };
  };
  let watching = false, seen = { frames: 0, left: 0, hides: 0, moved: false }, hides0 = 0, first = '';
  const watch = () => { if (!watching) return; const probe = w.__abaiCreativeProbe; if (fake.comparing) { hides0 = fake.hides - seen.hides; requestAnimationFrame(watch); return; }
    seen.frames++; seen.hides = fake.hides - hides0; if (!probe.layer()?.isSolo) seen.left++; const st0 = probe.state(), sig = JSON.stringify([st0.objects, st0.holes, st0.imageTransform, st0.photoRegion]); if (!first) first = sig; else if (sig !== first) seen.moved = true; requestAnimationFrame(watch); };
  w.__abaiSoloWatch = (on: boolean) => { if (on) { seen = { frames: 0, left: 0, hides: 0, moved: false }; first = ''; hides0 = fake.hides; watching = true; watch(); return null; } watching = false; return seen; };
}
/* ?simple：編輯裡的拼圖（簡易拼圖），跟 App 一樣只給照片、不給作品設定 */
createRoot(document.getElementById('root')!).render(params.has('simple')
  ? <CollageTool simple onHome={() => {}} onImportNew={() => {}} initialFile={detailFiles[0]} initialExtras={detailFiles.slice(1, 4)} />
  : <CollageTool onHome={() => {}} onImportNew={() => {}} initialFile={baseFile} initialExtras={st.multi ? files.slice(1, 3) : []} initialState={st} />
);

(window as any).__abaiSceneCompare = async (scale = 1) => {
  const probe = (window as any).__abaiCreativeProbe;
  if (!probe) return { error: '沒有探針（不是開發模式？）' };
  const A = probe.render(scale);
  const state = probe.state();
  const B = document.createElement('canvas');
  const env = collageSceneEnv(state, B, scale, { decodedRegionPhotos: probe.decodedRegionPhotos, fxCanvasOf: probe.fxCanvasOf, gpu });
  renderCollageScene(env);
  if (A.width !== B.width || A.height !== B.height) return { error: `尺寸不同 A ${A.width}x${A.height} B ${B.width}x${B.height}` };
  const a = A.getContext('2d')!.getImageData(0, 0, A.width, A.height).data, b = B.getContext('2d')!.getImageData(0, 0, B.width, B.height).data;
  let diff = 0, maxd = 0;
  for (let i = 0; i < a.length; i += 4) { const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]), Math.abs(a[i + 3] - b[i + 3])); if (d) diff++; if (d > maxd) maxd = d; }
  let nonBg = 0; for (let i = 0; i < a.length; i += 4) if (a[i] + a[i + 1] + a[i + 2] > 30) nonBg++;
  /* 標準答案用：存檔路線那張的像素指紋（拆檔、重構前後要一模一樣） */
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', a))).map(x => x.toString(16).padStart(2, '0')).join('');
  return { w: A.width, h: A.height, diff, maxd, nonBg, hash };
};

/* 分塊存檔（utils/tiledExport）：同一份作品「整張畫」和「一塊一塊畫（每塊多畫 margin 再裁掉）再拼起來」要逐像素相同。
   故意用很小的塊（core），接縫越多越容易抓到「某一層沒照分塊的範圍畫」 */
(window as any).__abaiTiledCompare = async (scale = 1, core = 300, margin = 64) => {
  const probe = (window as any).__abaiCreativeProbe;
  if (!probe?.renderTile) return { error: '沒有探針' };
  const A = probe.render(scale);
  const W = A.width, H = A.height;
  const a = A.getContext('2d')!.getImageData(0, 0, W, H).data;
  const out = new Uint8ClampedArray(W * H * 4);
  let tiles = 0;
  for (let y = 0; y < H; y += core) for (let x = 0; x < W; x += core) {
    const tw = Math.min(core, W - x), th = Math.min(core, H - y);
    // 跟 utils/tiledExport 一樣：只在跟別塊相鄰的邊多畫
    const x0 = Math.max(0, x - margin), y0 = Math.max(0, y - margin), x1 = Math.min(W, x + tw + margin), y1 = Math.min(H, y + th + margin);
    const c = probe.renderTile(scale, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    if (c.width !== x1 - x0 || c.height !== y1 - y0) return { error: `塊的大小不對 ${c.width}x${c.height}` };
    const d = c.getContext('2d')!.getImageData(x - x0, y - y0, tw, th).data;
    for (let r = 0; r < th; r++) out.set(d.subarray(r * tw * 4, (r + 1) * tw * 4), ((y + r) * W + x) * 4);
    tiles++;
  }
  /* 圖形、文字邊緣那一圈反鋸齒會差一點點（瀏覽器畫小數位置的邊時的取整，肉眼看不出來）；
     毛玻璃先縮小再模糊，縮小的格線跟著每一塊的起點，整片會差 1～6（肉眼看不出），所以「最大差 ≤ 8」也算過。
     真正要抓的是「接縫」：接縫出問題會是一整條線（幾百個像素）。剛好落在接縫上的圖形邊緣只會有零星幾個，容許 10 個以內；明顯差（>40）一個都不行 */
  let diff = 0, maxd = 0, firstAt = '', seam = 0, big = 0;
  for (let i = 0; i < a.length; i += 4) {
    const d = Math.max(Math.abs(a[i] - out[i]), Math.abs(a[i + 1] - out[i + 1]), Math.abs(a[i + 2] - out[i + 2]), Math.abs(a[i + 3] - out[i + 3]));
    if (!d) continue;
    const x = (i / 4) % W, y = Math.floor(i / 4 / W);
    diff++; if (!firstAt) firstAt = `${x},${y}`;
    if (d > maxd) maxd = d;
    if (d > 40) big++;
    const nearSeam = (v: number) => { const r = v % core; return v >= core && (r < 2 || r >= core - 2); };
    if (d > 8 && (nearSeam(x) || nearSeam(y))) seam++;
  }
  return { w: W, h: H, tiles, diff, maxd, firstAt, seam, big, ok: seam <= 10 && big === 0 && (diff < W * H * 0.005 || maxd <= 8) };
};

/* 影片原生合成（utils/videoSplit）：底圖換成影片，「直接畫這一格」vs「四張參考圖＋這一格用公式算」要一樣。
   影片元件是假的（不播放），每一格的畫面用 setVideoFrameOverride 餵進去，跟存影片時原生逐格讀出來的路完全一樣 */
(window as any).__abaiVideoSplitCompare = async (scale = 1, frames = 3) => {
  const probe = (window as any).__abaiCreativeProbe;
  if (!probe?.setBaseImg) return { error: '沒有探針' };
  const { setVideoFrameOverride } = await import('../../../utils/videoSource');
  const { splitFrames, reconstruct } = await import('../../../utils/videoSplit');
  const vw = 900, vh = 675;
  // 底圖本來就是影片（?video）：直接用畫面上那個影片元件；不是的話換成一個假的
  const st0 = probe.state();
  const vid: HTMLVideoElement = st0.imageState?.img instanceof HTMLVideoElement ? st0.imageState.img : document.createElement('video');
  let tok = 1;
  const feed = (src: HTMLCanvasElement) => setVideoFrameOverride(vid, { tok: 2e9 + (tok++), src, w: vw, h: vh });
  const black = document.createElement('canvas'); black.width = vw; black.height = vh;
  feed(black);
  if (!(st0.imageState?.img instanceof HTMLVideoElement)) probe.setBaseImg(vid);
  await new Promise(r => setTimeout(r, 1500));
  const grab = (src: HTMLCanvasElement) => { feed(src); const c = probe.render(scale); return { w: c.width, h: c.height, d: (c.getContext('2d') as any).getImageData(0, 0, c.width, c.height, { colorSpace: 'srgb' }).data as Uint8ClampedArray }; };
  const S = splitFrames(vw, vh);
  const A = grab(S.black), B = grab(S.white), C = grab(S.coarse), D = grab(S.fine), E = grab(S.fine2);
  // 影片在畫面上被縮放了多少（從座標圖量：中間一列相鄰兩點的 u 差）
  let scaleX = 0; { const { unfold } = await import('../../../utils/videoSplit'); const y = Math.floor(A.h / 2); const us: number[] = [];
    for (let x = 0; x < A.w; x++) { const i = (y * A.w + x) * 4, k = B.d[i] - A.d[i]; if (k > 250) us.push(unfold((C.d[i] - A.d[i]) / k, (D.d[i] - A.d[i]) / k, (E.d[i] - A.d[i]) / k)); else us.push(NaN); }
    const ds: number[] = []; for (let x = 1; x < us.length; x++) if (!isNaN(us[x]) && !isNaN(us[x - 1])) ds.push(us[x] - us[x - 1]);
    ds.sort((a, b) => a - b); scaleX = ds.length ? 1 / (ds[Math.floor(ds.length / 2)] * vw) : 0;
    // 除錯：這一列解出來的 u 跟直線擬合差多少（單位：影片像素）
    const pts = us.map((u, x) => [x, u]).filter(p => !isNaN(p[1]));
    const n = pts.length, sx = pts.reduce((a, p) => a + p[0], 0), su = pts.reduce((a, p) => a + p[1], 0), sxx = pts.reduce((a, p) => a + p[0] * p[0], 0), sxu = pts.reduce((a, p) => a + p[0] * p[1], 0);
    const m = (n * sxu - sx * su) / (n * sxx - sx * sx), c0 = (su - m * sx) / n;
    const res = pts.map(p => (p[1] - (m * p[0] + c0)) * vw); const absr = res.map(Math.abs).sort((a, b) => a - b);
    const med = ds[Math.floor(ds.length / 2)];
    const jumps: string[] = []; for (let x = 1; x < us.length; x++) if (!isNaN(us[x]) && !isNaN(us[x - 1]) && Math.abs(us[x] - us[x - 1] - med) * vw > 0.5) jumps.push(`${x}:${((us[x] - us[x - 1] - med) * vw).toFixed(1)}`);
    (window as any).__vsJumps = jumps.slice(0, 30).join(' ') + ` （共 ${jumps.length}）`;
    (window as any).__vsUv = { n, p50: absr[Math.floor(n * .5)], p90: absr[Math.floor(n * .9)], max: absr[n - 1], sample: res.slice(100, 140).map(r => r.toFixed(2)).join(' ') }; }
  const results: any[] = [];
  // 檢查影片真的有畫進去：黑白兩張不同的像素數（影片佔的面積）
  let videoPx = 0; for (let i = 0; i < A.d.length; i += 4) if (B.d[i + 1] - A.d[i + 1] > 8) videoPx++;
  let prevDirect: Uint8ClampedArray | null = null;
  for (let f = 0; f < frames; f++) {
    // 測試畫面：漸層＋細線＋文字（邊緣多，取樣位置錯一點就看得出來）
    const v = document.createElement('canvas'); v.width = vw; v.height = vh; const g = v.getContext('2d')!;
    const gr = g.createLinearGradient(0, 0, vw, vh); gr.addColorStop(0, ['#e63946', '#2a9d8f', '#f4a261'][f % 3]); gr.addColorStop(1, '#1d3557'); g.fillStyle = gr; g.fillRect(0, 0, vw, vh);
    g.strokeStyle = '#fff'; g.lineWidth = 2; for (let x = f * 7; x < vw; x += 23) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x - 200, vh); g.stroke(); }
    g.fillStyle = '#ffe66d'; g.font = 'bold 90px sans-serif'; g.fillText('ABAI ' + f, 120 + f * 40, 360);
    const direct = grab(v);
    /* 跟 videoFrame 一樣先把這一格縮到「這次畫面需要的大小」（高品質縮圖），再照座標取樣 */
    const { videoFrameSize } = await import('../../../utils/videoSource');
    const fs = videoFrameSize(vid) || { w: vw, h: vh };
    const mid = document.createElement('canvas'); mid.width = fs.w; mid.height = fs.h;
    const mg = mid.getContext('2d', { alpha: false })!; mg.imageSmoothingQuality = 'high'; mg.drawImage(v, 0, 0, fs.w, fs.h);
    const V = mg.getImageData(0, 0, fs.w, fs.h).data;
    const rec = reconstruct(A.d, B.d, C.d, D.d, E.d, A.w, A.h, V, fs.w, fs.h);
    if (f === 0) (window as any).__vsMid = fs;
    let diff = 0, big = 0, maxd = 0, sum = 0;
    for (let i = 0; i < rec.length; i += 4) {
      const d = Math.max(Math.abs(rec[i] - direct.d[i]), Math.abs(rec[i + 1] - direct.d[i + 1]), Math.abs(rec[i + 2] - direct.d[i + 2]));
      if (d) diff++; if (d > 40) big++; if (d > maxd) maxd = d; sum += d;
    }
    if (f === 1) { const dump = (d: Uint8ClampedArray) => { const c = document.createElement('canvas'); c.width = A.w; c.height = A.h; const id = new ImageData(new Uint8ClampedArray(d), A.w, A.h); c.getContext('2d')!.putImageData(id, 0, 0); return c.toDataURL(); };
      (window as any).__vsDump = { direct: dump(direct.d), rec: dump(rec), A: dump(A.d), B: dump(B.d) }; }
    let changed = 0; if (prevDirect) for (let i = 0; i < rec.length; i += 4) if (prevDirect[i] !== direct.d[i]) changed++;
    prevDirect = direct.d;
    results.push({ w: A.w, h: A.h, diff, big, maxd, mean: sum / (rec.length / 4), videoPx, changed, scaleX });
  }
  setVideoFrameOverride(vid, null);
  return { results };
};

/* 切換比例的動畫（utils/ratioStage）：拆成一件一件疊回來，第一格要跟切換前一樣、最後一格要跟切換後一樣；
   中間每一格，整張裡不能露出任何底色（底色換成洋紅來抓：照片和色塊之間有縫就會看到） */
(window as any).__abaiRatioCompare = async (target: any, dump = false) => {
  (window as any).__abaiCreativeProbe.fitBase(); await new Promise(f => setTimeout(f, 400));   // 照片先照 App 的規則鋪滿（測試作品是硬塞的）
  { const p = (window as any).__abaiCreativeProbe, w = window as any;   // 遮罩照片：畫面準備好之後才放得進去（只放一次）
    if (st.maskShot && !p.state().maskImageState) { const im = new Image(); im.src = URL.createObjectURL(files[1]); await im.decode(); p.setMaskPhoto(im); await new Promise(f => setTimeout(f, 900)); if (!p.state().maskImageState?.img) return { error: '遮罩照片沒放上去' }; } }
  const probe = (window as any).__abaiCreativeProbe, { paintRatioPlan } = await import('../../../utils/ratioStage'), S = window.devicePixelRatio || 1;
  const st0 = probe.state(), out = probe.ratioPlan(target); if (typeof out === 'string') return { why: out }; if (!out.sheet) return { error: '圖案太大張' };
  const photos = st0.photoRegion?.photos?.length ? st0.photoRegion.photos.map((p: any) => probe.decodedRegionPhotos.get(p.src)) : [st0.imageState.img];
  const page = out.plan.nodes[0], stage = document.querySelector('[data-creative-stage]')!.getBoundingClientRect(), stop = (r: number[]) => r.map(v => Math.round(v * S));
  const shot = (e: number, colour?: string) => { const c = document.createElement('canvas'); c.width = Math.ceil(stage.width * S); c.height = Math.ceil(stage.height * S); const under = [page, ...page.kids.filter((k: any) => k.color === '#1A1A1A')], was = under.map(n => n.color); if (colour) under.forEach(n => { n.color = colour; }); paintRatioPlan(c.getContext('2d')!, out.plan.nodes, e, S, out.sheet, (i: number) => photos[i] ?? photos[0]); under.forEach((n, i) => { n.color = was[i]; }); return c; };
  const cut = (c: HTMLCanvasElement, r: number[]) => { const [x, y, w, h] = stop(r), o = document.createElement('canvas'); o.width = w; o.height = h; o.getContext('2d')!.drawImage(c, -x, -y); return o; };
  const same = (a: HTMLCanvasElement, r: number[]) => { const now = (window as any).__abaiCreativeProbe, cw = now.offsets().cw, real = now.render(r[2] * S / cw), b = document.createElement('canvas'); b.width = a.width; b.height = a.height; const fits = Math.abs(real.width - a.width) <= 1 && Math.abs(real.height - a.height) <= 1; if (fits) b.getContext('2d')!.drawImage(real, 0, 0); else b.getContext('2d')!.drawImage(real, 0, 0, a.width, a.height);   // 尺寸只差進位的那一個像素：一比一比，拉伸會讓下半張整塊偏移
    const p = a.getContext('2d')!.getImageData(0, 0, a.width, a.height).data, q = b.getContext('2d')!.getImageData(0, 0, a.width, a.height).data, W = a.width, H = a.height, bad = new Uint8Array(W * H); let far = 0;
    for (let i = 0; i < W * H; i++) { const d = Math.max(Math.abs(p[i * 4] - q[i * 4]), Math.abs(p[i * 4 + 1] - q[i * 4 + 1]), Math.abs(p[i * 4 + 2] - q[i * 4 + 2])); if (d > 48) { bad[i] = 1; far++; } }
    /* 真的不一樣＝成塊的：3×3 全都差很多（邊緣反鋸齒最多一個像素寬，不會成塊） */
    let blocks = 0, at = ''; for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (bad[i] && bad[i - 1] && bad[i + 1] && bad[i - W] && bad[i + W] && bad[i - W - 1] && bad[i - W + 1] && bad[i + W - 1] && bad[i + W + 1]) { blocks++; if (!at) at = `${x},${y}`; } }
    return { far: +(far / (W * H) * 100).toFixed(3), blocks, at, a: dump ? a.toDataURL() : '', b: dump ? b.toDataURL() : '' }; };
  const first = same(cut(shot(0), page.a), page.a); let gaps = 0, worst = 0; const mids: string[] = [];
  for (let i = 0; i <= 24; i++) { const e = i / 24, r = page.a.map((v: number, j: number) => v + (page.b[j] - v) * e), c = cut(shot(e, '#ff00ff'), r); if (dump && i % 6 === 0) mids.push(cut(shot(e), r).toDataURL());
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let y = 2; y < c.height - 2; y++) for (let x = 2; x < c.width - 2; x++) { const k = (y * c.width + x) * 4; if (d[k] > 120 && d[k + 2] > 120 && d[k + 1] < Math.min(d[k], d[k + 2]) - 90) n++; } if (n) { gaps++; worst = Math.max(worst, n); } }
  const done = cut(shot(1), page.b), end = page.b; probe.setRatio(target); await new Promise(f => setTimeout(f, 1600)); const last = same(done, end);
  const count = (n: any): number => 1 + [...(n.kids ?? []), ...(n.mask ?? [])].reduce((t, k) => t + count(k), 0);
  return { first, last, gaps, worst, mids, nodes: count(page), sprites: out.plan.sprites.length, sheet: [out.sheet.canvas.width, out.sheet.canvas.height] };
};
