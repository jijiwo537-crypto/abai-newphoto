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
fs.writeFileSync(entry, `export { shapePathD, trackSquaresD, stitchLineD } from '../utils/shapePaths';\n`);
const tmp = path.join(root, '.qa-tmp', 'abai-core.js');
execFileSync(path.join(root, 'node_modules/.bin/esbuild'), [entry, '--bundle', '--format=iife', '--global-name=ABAICore', '--platform=neutral',
  '--loader:.jpg=empty', '--loader:.png=empty', '--loader:.webp=empty', '--loader:.svg=dataurl', '--define:import.meta.env.DEV=false',
  '--main-fields=module,main', '--minify-whitespace', '--legal-comments=none', `--outfile=${tmp}`, '--log-level=error']);
const out = '/* 自動產生（scripts/build-native-core.mjs），不要手改 */\n' + fs.readFileSync(tmp, 'utf8');
const file = path.join(root, 'public/native/abai-core.js');
if (process.argv.includes('--check')) {
  if ((fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '') !== out) { console.error('public/native/abai-core.js 過期了：請跑 node scripts/build-native-core.mjs'); process.exit(1); }
  console.log('abai-core.js 是最新的');
} else { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, out); console.log(`產生 ${file}（${(out.length / 1024).toFixed(0)}KB）`); }
