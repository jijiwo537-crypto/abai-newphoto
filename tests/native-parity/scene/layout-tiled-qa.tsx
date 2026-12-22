/* 版面分塊存檔比對頁：兩頁、9:16、多格照片（含無縫）、文字、圖形、畫筆、紋理底。
   tests/native-parity/scene/layout-tiled.cjs 用 __abaiLayoutExportProbe 各匯出一次（整張／分塊），逐像素比 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import '../../../styles.css';
import { GridLayoutTool } from '../../../components/GridLayoutTool';
const photo = (i: number) => {
  const cv = document.createElement('canvas'); cv.width = 1200; cv.height = 1600; const g = cv.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 1200, 1600); gr.addColorStop(0, ['#ba4c38', '#3870ba', '#389e70', '#c9a227'][i]); gr.addColorStop(1, '#101830'); g.fillStyle = gr; g.fillRect(0, 0, 1200, 1600);
  g.strokeStyle = '#fff'; g.lineWidth = 3; for (let x = 0; x < 1200; x += 40) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 300, 1600); g.stroke(); }
  g.fillStyle = 'white'; g.font = 'bold 160px sans-serif'; g.fillText(String(i + 1), 500, 800);
  return cv.toDataURL('image/jpeg', 0.9);
};
const cells = [0, 1, 2, 3].map(i => ({ id: `c${i}`, url: photo(i), zoom: 1, offsetX: 0, offsetY: 0, rotation: 0, naturalWidth: 1200, naturalHeight: 1600 }));
const state: any = {
  coordinateVersion: 2, pageWidth: 300, selectedRatio: '9:16', isLandscape: false,
  floatingImages: [
    { id: 't1', src: '', text: '拼圖 ABAI 版面', x: 30, y: 40, width: 240, height: 60, scale: 1, rotation: 6, opacity: 100, color: '#ffffff', fontSize: 28 },
    { id: 's1', src: '', x: 160, y: 380, width: 90, height: 90, scale: 1, rotation: 15, opacity: 100, shape: 'star', shapeFilled: true, color: '#ffd23f', shapeLineW: 6, shapeGlow: 60, shapeGlowColor: '#ff8800' },
    { id: 's2', src: '', x: 250, y: 300, width: 110, height: 16, scale: 1, rotation: 0, opacity: 100, shape: 'wave', color: '#dce7db', shapeLineW: 6 },
  ],
  pages: [
    { id: 'p1', bgColor: '#20242a', layouts: [{ id: 'l1', images: cells.slice(0, 2), templateIndex: 1, t: { x: 0, y: -60, scale: .9 }, gap: 8, radius: 10, z: 0 }] },
    { id: 'p2', bgColor: '#f4e9d8', layouts: [{ id: 'l2', images: cells.slice(1, 4), templateIndex: 0, t: { x: 0, y: 40, scale: .85 }, gap: 6, radius: 0, z: 0, seamless: true, seamlessAmount: 60 }] },
  ],
};
// ?float：加一張浮動照片（測選中照片時的 GPU 預熱不改畫面）
if (new URLSearchParams(location.search).has('float')) state.floatingImages.push({ id: 'f1', src: cells[0].url, x: 60, y: 120, width: 180, height: 240, scale: 1, rotation: 0, opacity: 100 });
// ?motion：文字、圖形、佈局都設定進場動畫（測進出動畫頁有沒有突然消失）
if (new URLSearchParams(location.search).has('motion')) { const mo = { delay: 0, dur: 1, in: 'pop', idle: 'breathe', amp: 60, speed: 1 }; state.floatingImages.forEach((f: any) => { f.mo = { ...mo }; }); state.pages.forEach((p: any) => p.layouts.forEach((l: any) => { l.mo = { ...mo }; })); }
createRoot(document.getElementById('root')!).render(<GridLayoutTool onHome={() => {}} initialState={state} />);
