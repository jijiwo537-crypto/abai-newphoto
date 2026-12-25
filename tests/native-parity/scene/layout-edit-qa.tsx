/* 佈局照片層單獨掛起來，給 layout-edit.cjs 一步一步改內容、改視角用 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { LayoutPhotoSurface } from '../../../components/LayoutPhotoSurface';
import { updateCellPhoto, setEditingCell } from '../../../utils/liveCellPhoto';
const photo = (i: number) => {
  const cv = document.createElement('canvas'); cv.width = 1200; cv.height = 1600; const g = cv.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 1200, 1600); gr.addColorStop(0, ['#ba4c38', '#3870ba', '#389e70', '#c9a227'][i % 4]); gr.addColorStop(1, '#8090b0'); g.fillStyle = gr; g.fillRect(0, 0, 1200, 1600);
  g.strokeStyle = '#fff'; g.lineWidth = 3; for (let x = 0; x < 1200; x += 60) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 300, 1600); g.stroke(); }
  g.fillStyle = 'white'; g.font = 'bold 300px sans-serif'; g.fillText(String(i + 1), 500, 800); return cv.toDataURL('image/jpeg', 0.9);
};
const urls = [0, 1, 2, 3].map(photo), W = 300, H = 533;
const st: any = { gap: 0, radius: 0, dims: undefined, fusion: undefined, rev: 0, view: { x: 45, y: 120, s: 1, r: 0 },
  cells: [0, 1, 2].map(i => ({ id: `e${i}`, url: urls[i], zoom: 1, offsetX: 0, offsetY: 0, rotation: 0, naturalWidth: 1200, naturalHeight: 1600 })),
  rects: [{ x: 0, y: 0, w: 1, h: .5 }, { x: 0, y: .5, w: .5, h: .5 }, { x: .5, y: .5, w: .5, h: .5 }] };
document.body.innerHTML = '<div id="edit" style="position:fixed;inset:0;background:#234"></div>';
const root = createRoot(document.getElementById('edit')!);
const css = () => `translate(${st.view.x}px,${st.view.y}px) scale(${st.view.s}) rotate(${st.view.r}deg)`;
const render = () => flushSync(() => root.render(<div data-grid-preview-viewport style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}><div id="strip" style={{ position: 'absolute', left: 0, top: 0, width: W, height: H, transformOrigin: '0 0', transform: css() }}>
  <div data-page-id="p" style={{ position: 'absolute', inset: 0, overflow: 'hidden', background: '#567' }}><LayoutPhotoSurface cells={st.cells} rects={st.rects} width={W} height={H} gap={st.gap} radius={st.radius} revision={st.rev} fusion={st.fusion} previewId="edit" dims={st.dims} /></div></div></div>));
const go = (part: any) => { Object.assign(st, part); render(); };
const move = (v: any) => { Object.assign(st.view, v); document.getElementById('strip')!.style.transform = css(); window.dispatchEvent(new Event('abai-preview-transform')); };
const cell = (i: number, part: any) => go({ cells: st.cells.map((c: any, k: number) => k === i ? { ...c, ...part } : c) });
(window as any).__edit = { st, urls, go, move, cell, fx: updateCellPhoto, editing: setEditingCell }; render();
