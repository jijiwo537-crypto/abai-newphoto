/* 原生共用核心：純幾何／純計算的網頁模組（不碰畫面），打包成一個檔給 App 的 JavaScriptCore 執行（ios/App/App/ABAICore.swift）。
   網頁跟原生永遠同一份來源。輸出 public/native/abai-core.js（cap sync 會帶進 App）。
   用法：node scripts/build-native-core.mjs [--check] */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const entry = path.join(root, '.qa-tmp', 'native-core-entry.ts');
fs.mkdirSync(path.dirname(entry), { recursive: true });
fs.writeFileSync(entry, `export { shapePathD, trackSquaresD, stitchLineD } from '../utils/shapePaths';
import { fillShapePath } from '../utils/holeShapes';
import { VECTOR_SHAPES } from '../utils/vectorShapes';
export { fontSource } from '../utils/fonts';
export { renderSceneJSON, hydrateScene, pickSceneJSON } from '../utils/collageSceneNative';
export { draftToSceneJSON, draftImageNeeds, baseImageState } from '../utils/collageDraftScene';
/* 記錄用的假畫布：網頁「用畫布指令描路徑」的函式照常執行，每個指令記成陣列（JSON），原生（ABAICanvas2D.replay）原樣重播。
   不用逐行改寫那些函式，結果也一定跟網頁一樣 */
export function recordPath(fn: (ctx: any) => void): string {
  const ops: any[] = [];
  const ctx: any = { globalAlpha: 1,
    beginPath: () => ops.push(['B']), closePath: () => ops.push(['Z']),
    moveTo: (x: number, y: number) => ops.push(['M', x, y]), lineTo: (x: number, y: number) => ops.push(['L', x, y]),
    quadraticCurveTo: (a: number, b: number, x: number, y: number) => ops.push(['Q', a, b, x, y]),
    bezierCurveTo: (a: number, b: number, c: number, d: number, x: number, y: number) => ops.push(['C', a, b, c, d, x, y]),
    arc: (x: number, y: number, r: number, a0: number, a1: number, ccw?: boolean) => ops.push(['A', x, y, r, a0, a1, ccw ? 1 : 0]),
    ellipse: (x: number, y: number, rx: number, ry: number, rot: number, a0: number, a1: number, ccw?: boolean) => ops.push(['E', x, y, rx, ry, rot, a0, a1, ccw ? 1 : 0]),
    rect: (x: number, y: number, w: number, h: number) => ops.push(['R', x, y, w, h]),
    fill: (a?: any) => ops.push(['F', ctx.globalAlpha, typeof a === 'string' ? a : 'nonzero']),
    save: () => {}, restore: () => {}, clip: () => {}, translate: () => { throw Error('recordPath：不支援 translate'); },
  };
  fn(ctx);
  return JSON.stringify(ops);
}
/** 挖洞圖案（utils/holeShapes.fillShapePath）的路徑指令 */
export const holeShapeOps = (type: string, cx: number, cy: number, size: number) => recordPath(c => fillShapePath(c, type, cx, cy, size));
export const vectorShapeIds = () => JSON.stringify(Object.keys(VECTOR_SHAPES));
`);
const tmp = path.join(root, '.qa-tmp', 'abai-core.js');
execFileSync(path.join(root, 'node_modules/.bin/esbuild'), [entry, '--bundle', '--format=iife', '--global-name=ABAICore', '--platform=neutral',
  '--loader:.jpg=empty', '--loader:.png=empty', '--loader:.webp=empty', '--loader:.svg=dataurl', '--define:import.meta.env.DEV=false',
  '--main-fields=module,main', '--minify-whitespace', '--legal-comments=none', `--outfile=${tmp}`, '--log-level=error']);
// 畫布轉接（canvas-shim.js）要排在最前面：網頁模組載入時就可能建立畫布、讀 document
const shim = fs.readFileSync(path.join(root, 'scripts/native-core/canvas-shim.js'), 'utf8');
const out = '/* 自動產生（scripts/build-native-core.mjs），不要手改 */\n' + shim + '\n' + fs.readFileSync(tmp, 'utf8');
const file = path.join(root, 'public/native/abai-core.js');
/* 共用核心跑在 JavaScriptCore（沒有 process、沒有 React）：網頁介面的程式被連帶打包進來的話，
   核心一載入就失敗、原生畫面整個畫不出來 —— 在這裡就擋下來，不等到手機上才發現 */
const leak = ['node_modules/react/', 'node_modules/react-dom/', 'components/'].filter(m => out.includes(`"${m}`) || out.includes(`// ${m}`));
if (/process\.env\.NODE_ENV/.test(out) || leak.length) {
  console.error(`✗ 共用核心混進了網頁介面的程式（${leak.join('、') || 'process.env'}）：檢查最近新增的 import，純計算的部分搬到不連介面的檔案`);
  process.exit(1);
}
if (process.argv.includes('--check')) {
  if ((fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '') !== out) { console.error('public/native/abai-core.js 過期了：請跑 node scripts/build-native-core.mjs'); process.exit(1); }
  console.log('abai-core.js 是最新的');
} else { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, out); console.log(`產生 ${file}（${(out.length / 1024).toFixed(0)}KB）`); }
