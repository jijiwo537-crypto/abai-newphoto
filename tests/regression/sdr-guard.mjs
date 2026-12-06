/* SDR 守門（使用者規定：照片、影片的預覽、存好頁面、成品一律一般亮度，不准 HDR 超亮）。
   規則寫死在程式裡，所以用程式碼檢查最快：每次推送 CI 秒速跑，不佔手機專業測試的時間。
   任何一條不成立就失敗：
   1. 原生不開 EDR：所有 wantsExtendedDynamicRangeContent 都是 false
   2. 原生存檔不寫增益圖：NativeImagePlugin 的 wantHDR 固定 false；沒有任何地方把 expandHDR 設成 true
   3. 網頁：styles.css 有 dynamic-range-limit: standard（根元素＋img/video/canvas）
   4. 影片：VideoWriterPlugin 寫入時標 BT.709（色域、轉換函數、矩陣） */
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const swiftDir = path.join(root, 'ios/App/App');
const swift = fs.readdirSync(swiftDir).filter(f => f.endsWith('.swift')).map(f => [f, fs.readFileSync(path.join(swiftDir, f), 'utf8')]);
const fail = [];
for (const [f, s] of swift) {
  for (const m of s.matchAll(/wantsExtendedDynamicRangeContent\s*=\s*(\w+)/g)) if (m[1] !== 'false') fail.push(`${f}：開了 EDR（wantsExtendedDynamicRangeContent = ${m[1]}）`);
  for (const m of s.matchAll(/expandHDR:\s*(\w+)/g)) if (m[1] === 'true') fail.push(`${f}：展開 HDR 增益圖（expandHDR: true）`);
  if (/preferredDynamicRange\s*=\s*\.high/.test(s)) fail.push(`${f}：preferredDynamicRange = .high`);
}
if (!/let wantHDR = false/.test(read('ios/App/App/NativeImagePlugin.swift'))) fail.push('NativeImagePlugin.swift：wantHDR 不是固定 false');
const css = read('styles.css');
if (!/:root\s*\{[^}]*dynamic-range-limit:\s*standard/.test(css)) fail.push('styles.css：:root 沒有 dynamic-range-limit: standard');
if (!/img,\s*video,\s*canvas\s*\{[^}]*dynamic-range-limit:\s*standard/.test(css)) fail.push('styles.css：img/video/canvas 沒有 dynamic-range-limit: standard');
const vw = read('ios/App/App/VideoWriterPlugin.swift');
for (const k of ['AVVideoColorPrimaries_ITU_R_709_2', 'AVVideoTransferFunction_ITU_R_709_2', 'AVVideoYCbCrMatrix_ITU_R_709_2'])
  if (!vw.includes(k)) fail.push(`VideoWriterPlugin.swift：影片沒標 ${k}`);
if (fail.length) { console.error('SDR 守門沒過：\n' + fail.map(x => ' - ' + x).join('\n')); process.exit(1); }
console.log(`SDR 守門通過（檢查 ${swift.length} 支 Swift、styles.css、影片色彩標記）`);
