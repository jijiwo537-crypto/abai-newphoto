/* 測試用：讀 components/CollageTool.tsx 時，還原成「繪製程式還沒搬出去」的樣子。
   創意拼圖的繪製程式原封搬到 utils/collage*.ts（網頁與原生共用），CollageTool 裡只留一行呼叫。
   很多測試直接比對 CollageTool 的原始碼文字（含「從某處切到某處」），這裡把每一行呼叫換回那段程式的原文，
   那些測試不用改、檢查的內容也不變。用法：node --import ./tests/support/collage-source.mjs --test tests/*.test.mjs（npm test） */
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const target = path.join(root, 'components/CollageTool.tsx');
// GridLayoutTool 搬出去的頂層宣告（圖形繪製、特效參數預設）：讀它時接在後面
const gridTarget = path.join(root, 'components/GridLayoutTool.tsx');
const GRID_MOVED = ['utils/gridShapePaint.ts', 'utils/fxParamDefaults.ts', 'utils/featherBlur.ts', 'utils/layoutLogic.ts', 'utils/layoutMedia.ts', 'utils/layoutShapes.ts', 'utils/layoutGlow.ts', 'utils/layoutImageShape.ts', 'utils/layoutFx.ts', 'components/layoutParts.tsx', 'components/layoutPanels.tsx'];
// R32 第三步：從元件檔原封搬出的頂層純邏輯；讀元件檔時接在後面，比對原始碼文字的測試照樣找得到
const editorTarget = path.join(root, 'components/ImageEditor.tsx');
const EDITOR_MOVED = ['utils/editorLogic.ts', 'utils/editorParams.ts', 'utils/editorTools.ts', 'utils/editorMaskPixels.ts', 'utils/editorHistory.ts', 'utils/editorThumbs.ts', 'utils/editorPixels.ts', 'utils/curveLut.ts', 'utils/boxBlur.ts', 'components/editorParts.tsx', 'components/editorThumbWorker.tsx'];
const CREATIVE_MOVED = ['utils/creativeLogic.ts', 'utils/creativeMotion.ts', 'utils/creativeLimits.ts', 'components/creativeParts.tsx', 'components/creativeTextMeasure.tsx'];
const withMoved = (file, moved) => orig(file, 'utf8') + '\n' + moved.filter(m => fs.existsSync(path.join(root, m))).map(m => orig(path.join(root, m), 'utf8')).join('\n');
// 搬出去的函式：名稱 → 檔案
const MOVED = [
  ['renderCollageScene', 'utils/collageScene.ts'],
  ['makeObjectPainter', 'utils/collageObjectPaint.ts'],
  ['makePatternPainter', 'utils/collagePatternPaint.ts'],
  ['makeMaskTopPainter', 'utils/collageMaskTop.ts'],
];
const bodyOf = (src, fn) => {
  const start = src.indexOf(`export function ${fn}(`);
  if (start < 0) return null;
  const open = src.indexOf('\n', src.indexOf(' = env;', start)) + 1;
  const end = src.lastIndexOf('\n}', src.length);
  let body = src.slice(open, end);
  body = body.replace(/\n {2}return \{[^\n]*\};\s*$/, '\n');   // 片段版最後的 return { ... }
  return body;
};
const orig = fs.readFileSync;
let cache = null;
function restored() {
  if (cache) return cache;
  let text = orig(target, 'utf8');
  const tails = [];
  for (const [fn, file] of MOVED) {
    const full = path.join(root, file);
    if (!fs.existsSync(full)) continue;
    const src = orig(full, 'utf8');
    const body = bodyOf(src, fn);
    if (body === null) continue;
    const lines = text.split('\n');
    const i = lines.findIndex(l => l.includes(`${fn}({`));
    if (i < 0) continue;
    lines.splice(i, 1, body);
    text = lines.join('\n');
    // 模組裡其餘的部分（頂層輔助函式）接在最後；函式本體已經還原進去了，不再重複
    const fStart = src.indexOf(`export function ${fn}(`);
    tails.push(src.slice(0, fStart));
  }
  // 其他搬出去的模組（頂層輔助函式）接在最後，只用來「找得到」
  for (const f of ['utils/collageAnim.ts', 'utils/gridShapePaint.ts', 'utils/collageHoleGen.ts']) if (fs.existsSync(path.join(root, f))) tails.push(orig(path.join(root, f), 'utf8'));
  for (const f of CREATIVE_MOVED) if (fs.existsSync(path.join(root, f))) tails.push(orig(path.join(root, f), 'utf8'));
  cache = text + '\n' + tails.join('\n');
  return cache;
}
fs.readFileSync = function (p, ...rest) {
  try {
    const f = p instanceof URL ? fileURLToPath(p) : typeof p === 'string' ? path.resolve(p) : null;
    if (f === target) { const enc = rest[0]; const s = restored(); return enc ? s : Buffer.from(s); }
    if (f === editorTarget) { const enc = rest[0]; const t = withMoved(editorTarget, EDITOR_MOVED); return enc ? t : Buffer.from(t); }
    if (f === gridTarget) {
      const enc = rest[0];
      const s = orig(gridTarget, 'utf8') + '\n' + GRID_MOVED.filter(m => fs.existsSync(path.join(root, m))).map(m => orig(path.join(root, m), 'utf8')).join('\n');
      return enc ? s : Buffer.from(s);
    }
  } catch { /* 照原本 */ }
  return orig.call(this, p, ...rest);
};
// 測試裡 import { readFileSync } from 'node:fs' 的具名匯出也要換成上面這個
syncBuiltinESMExports();
