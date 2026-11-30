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
export const CASES: Record<string, any> = {
  'mask-right-star': { layout: 'mask-right', canvasRatio: '3:2', holeCount: 18, holeType: 'star', holeSize: 40, maskColor: '#A8C3E6', holes: holesIn(18, 300, 650) },
  'mask-bottom-dots': { layout: 'mask-bottom', canvasRatio: '1:1', holeCount: 12, holeType: 'heart', holeSize: 35, holes: holesIn(12, 880, 280), patternType: 'dot', dotSize: 15, dotGap: 0, maskColor: '#f4b6c2' },
  'around-glow-link': { layout: 'mask-around', canvasRatio: '4:5', holeCount: 10, holeType: 'circle', holeSize: 45, holes: holesIn(10, 520, 660), holeGlow: 60, linkMode: 'solid', maskColor: '#1f2a44' },
  'gingham': { layout: 'mask-right', canvasRatio: '3:2', holeCount: 8, holeType: 'circle', holes: holesIn(8, 300, 650), patternType: 'gingham', maskColor: '#c7e8c0' },
  'stripes': { layout: 'mask-bottom', canvasRatio: '1:1', holeCount: 8, holeType: 'square', holes: holesIn(8, 880, 280), patternType: 'stripe', maskColor: '#ffd6a5' },
  'full-objects': { layout: 'image-full', canvasRatio: '1:1', holeCount: 0, objects: [
    text({}), text({ id: 'tx2', text: '★彡', sym: '★彡', fontFamily: 'PingFang TC', x: 100, y: 100, w: 200, h: 100 }),
    { id: 'sh', type: 'shape', kind: 'heart', filled: true, color: '#ff375f', glow: 0, glowColor: '#ff375f', x: 600, y: 120, w: 200, h: 180, rot: 12, lineW: 6, dash: 0 } ] },
  'multi-photo': { layout: 'mask-right', canvasRatio: '3:2', holeCount: 6, holeType: 'star', holes: holesIn(6, 300, 650), multi: true },
};
const name = params.get('case') || 'mask-right-star';
const st = CASES[name];
createRoot(document.getElementById('root')!).render(
  <CollageTool onHome={() => {}} onImportNew={() => {}} initialFile={files[0]} initialExtras={st.multi ? files.slice(1, 3) : []} initialState={st} />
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
  return { w: A.width, h: A.height, diff, maxd, nonBg };
};
