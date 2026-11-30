/* 產生 ios/App/App/ABAILayoutTemplates.swift：創意拼圖的版面範本（utils/creativePhotoLayout.photoTemplates，
   含共用的 layoutTemplates.TEMPLATE_MAP 與創意拼圖自己的疊放範本）。只有一份來源，CI 檢查產生檔沒過期。
   用法：node scripts/gen-native-layout.mjs [--check] */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = path.join(root, '.qa-tmp', 'layoutbundle.mjs');
fs.mkdirSync(path.dirname(tmp), { recursive: true });
execFileSync(path.join(root, 'node_modules/.bin/esbuild'), [path.join(root, 'utils/creativePhotoLayout.ts'), '--bundle', '--format=esm', '--platform=browser',
  `--outfile=${tmp}`, '--log-level=error']);
const m = await import(pathToFileURL(tmp).href + '?t=' + Date.now());
const num = v => Number.isInteger(v) ? `${v}.0` : String(v);
let body = '';
for (let n = 1; n <= 10; n++) {
  const ts = m.photoTemplates(n);
  body += `        ${n}: [\n` + ts.map(t => `            Template(name: ${JSON.stringify(t.name)}, rects: [${t.rects.map(r =>
    `.init(x: ${num(r.x)}, y: ${num(r.y)}, w: ${num(r.w)}, h: ${num(r.h)}, squareOverlay: ${!!r.squareOverlay}, overlayAspect: ${r.overlayAspect ? num(r.overlayAspect) : 'nil'})`).join(', ')}])`).join(',\n') + `\n        ],\n`;
}
const out = `// 自動產生（scripts/gen-native-layout.mjs），來源：utils/layoutTemplates.ts、utils/creativePhotoLayout.ts。不要手改。
import Foundation

enum ABAILayoutTemplates {
    struct Rect { var x: Double; var y: Double; var w: Double; var h: Double; var squareOverlay = false; var overlayAspect: Double? = nil }
    struct Template { let name: String; let rects: [Rect] }
    /// 照片張數 → 可選的版面（順序＝網頁的 templateIndex）
    static let creative: [Int: [Template]] = [
${body}    ]
}
`;
const file = path.join(root, 'ios/App/App/ABAILayoutTemplates.swift');
if (process.argv.includes('--check')) {
  if ((fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '') !== out) { console.error('ABAILayoutTemplates.swift 過期了：請跑 node scripts/gen-native-layout.mjs'); process.exit(1); }
  console.log('ABAILayoutTemplates.swift 是最新的');
} else { fs.writeFileSync(file, out); console.log('產生 ' + file); }
