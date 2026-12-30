/* 原生共用核心：純幾何／純計算的網頁模組（不碰畫面），打包成一個檔給 App 的 JavaScriptCore 執行（ios/App/App/ABAICore.swift）。
   網頁跟原生永遠同一份來源。輸出 public/native/abai-core.js（cap sync 會帶進 App）。
   用法：node scripts/build-native-core.mjs [--check] */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
/* 套件資料夾是捷徑時，打包會把它在這台電腦上的真正位置寫進檔案，換一台電腦產生就「不一樣」。統一成 node_modules/ 開頭 */
const bundled = f => fs.readFileSync(f, 'utf8').replace(/((?:"|\/\/ ))(?:\.\.\/)+[^"\n]*?node_modules\//g, '$1node_modules/');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const entry = path.join(root, '.qa-tmp', 'native-core-entry.ts');
fs.mkdirSync(path.dirname(entry), { recursive: true });
fs.writeFileSync(entry, `export { shapePathD, trackSquaresD, stitchLineD } from '../utils/shapePaths';
import { fillShapePath } from '../utils/holeShapes';
import { VECTOR_SHAPES } from '../utils/vectorShapes';
export { fontSource, DEFAULT_FONT, SYMBOL_FONT } from '../utils/fonts';
export { renderSceneJSON, hydrateScene, pickSceneJSON } from '../utils/collageSceneNative';
export { draftToSceneJSON, draftImageNeeds, baseImageState } from '../utils/collageDraftScene';
export { switchLayout, occupancySlider, occupancyFromSlider, occupancyLabel, textureModel, selectTexture, textureSlider, nextCanvasRatio, ratioButtons, customMaskTransform, placeBasePhoto, patternModel, pickPattern, rotateAllHoles } from '../utils/collageActions';
export { randomHoles } from '../utils/collageHoleGen';
export { hsvToHex, hexToHsv } from '../utils/hsv';
export { isDarkSwatch } from '../utils/swatch';
export { DEFAULT_COLORS, CREATIVE_MASK_COLORS, STROKE_COLORS } from '../utils/colorPalettes';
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
  '--loader:.jpg=empty', '--loader:.png=empty', '--loader:.webp=empty', '--loader:.wasm=empty', '--loader:.svg=dataurl', '--define:import.meta.env.DEV=false',
  '--main-fields=module,main', '--minify-whitespace', '--legal-comments=none', `--outfile=${tmp}`, '--log-level=error']);
// 畫布轉接（canvas-shim.js）要排在最前面：網頁模組載入時就可能建立畫布、讀 document
const shim = fs.readFileSync(path.join(root, 'scripts/native-core/canvas-shim.js'), 'utf8');
const out = '/* 自動產生（scripts/build-native-core.mjs），不要手改 */\n' + shim + '\n' + bundled(tmp);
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

/* 實機比對用的場景（只有專業測試會載入，一般使用不會讀）：文字／符號場景＋創意拼圖物件場景，
   跟 Mac 比對用的是同一份 tests/native-parity 程式。手機上網頁畫一次、這份在原生核心畫一次，直接在手機上比 */
const qaEntry = path.join(root, '.qa-tmp', 'qa-scenes-entry.ts');
fs.writeFileSync(qaEntry, `export * as text from '../tests/native-parity/text/scenes';
export * as obj from '../tests/native-parity/objects/scene';
`);
const qaTmp = path.join(root, '.qa-tmp', 'qa-scenes.js');
execFileSync(path.join(root, 'node_modules/.bin/esbuild'), [qaEntry, '--bundle', '--format=iife', '--global-name=ABAIQAScenes', '--platform=neutral',
  '--loader:.jpg=empty', '--loader:.png=empty', '--loader:.webp=empty', '--loader:.wasm=empty', '--loader:.svg=dataurl', '--define:import.meta.env.DEV=false',
  '--main-fields=module,main', '--minify-whitespace', '--legal-comments=none', `--outfile=${qaTmp}`, '--log-level=error']);
const qaOut = '/* 自動產生（scripts/build-native-core.mjs），不要手改：實機比對場景 */\n' + bundled(qaTmp);
const qaFile = path.join(root, 'public/native/qa-scenes.js');
if (/process\.env\.NODE_ENV/.test(qaOut)) { console.error('✗ 實機比對場景混進了 React'); process.exit(1); }
if (process.argv.includes('--check')) {
  if ((fs.existsSync(qaFile) ? fs.readFileSync(qaFile, 'utf8') : '') !== qaOut) { console.error('public/native/qa-scenes.js 過期了：請跑 node scripts/build-native-core.mjs'); process.exit(1); }
} else { fs.writeFileSync(qaFile, qaOut); console.log(`產生 ${qaFile}（${(qaOut.length / 1024).toFixed(0)}KB）`); }
