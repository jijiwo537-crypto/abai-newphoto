/* 「整張由原生畫」的比對（第十九輪）：每種作品，假原生層照原生順序拼起來的 vs 網頁自己畫整張。
   用法：BASE_URL=http://127.0.0.1:4321/ CHANNEL=chrome node tests/native-parity/scene/solo.cjs [作品名稱…]
   DUMP=<資料夾> 會把兩張圖存下來看。
   NATIVE=<資料夾> 只存「送給原生的資料＋照片＋網頁那層＋正確答案」，給 tests/native-parity/layer 用真正的 Swift 畫一次來比。 */
const fs = require('fs'), path = require('path'), pw = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4321/';
const ALL = ['mask-right-star', 'mask-bottom-dots', 'around-glow-link', 'gingham', 'stripes', 'full-objects', 'multi-photo',
  'solo-left-multi', 'solo-top-below', 'solo-text-holes', 'solo-around-multi', 'solo-full-multi', 'solo-no-holes', 'solo-empty-cell', 'solo-seam', 'solo-around-seam'];
/* 四周包圍＋無縫只用 WebKit 比：Chrome 自己的 GPU 接縫在框線落在小數像素時，左右各多一條暗線（網頁那份的問題，原生送的資料一樣），
   iPhone 用的是 WebKit，那邊一致 */
const WEBKIT_ONLY = ['solo-around-seam'];
/* 無縫：網頁用 GPU 著色器、這裡用 JavaScript 算同一條式子（跟原生一樣在廣色域的編碼值上混），取整不同會差 1～3；
   WebKit 上網頁那份是在 sRGB 上混的（見 creativeSeamless），鮮豔的紅綠交界會差到 17 —— 只有原生還沒就緒時看得到網頁那份 */
const TOL = process.env.WEBKIT ? { 'solo-seam': 20, 'solo-around-seam': 20 } : { 'solo-seam': 6, 'solo-around-seam': 6 };
/* 接照片那一層的比對只容許雜訊：半透明邊的捨入、GPU 取樣的浮點誤差（最多 NOISE 階、不到萬分之二的像素） */
const NOISE = 12;
const judge = (c, r, errs = []) => {
  const n = r.error ? 0 : r.w * r.h, ok = !r.error && (r.over === 0 || r.maxd <= NOISE && r.over < n * 2e-4) && r.bleed === 0 && r.clear > 0.05 && r.opaque > 0.999 && !errs.length;
  console.log(`${ok ? '✓' : '✗'} ${c}：${r.error ? r.error : `${r.w}x${r.h}，差超過容許的像素 ${r.over}（最大差 ${r.maxd}，在 ${r.at}；平均 ${r.mean.toFixed(3)}），照片格子 中間${r.parts[0]}／墊底${r.parts[1]}／疊上${r.parts[2]}，網頁那層透明 ${(r.clear * 100).toFixed(0)}%，多畫的那圈露出 ${r.bleed}${r.bleed ? `（${r.bleedAt}）` : ''}`}${errs.length ? '｜頁面錯誤：' + errs.slice(0, 2).join(' / ') : ''}`);
  return ok;
};
const dumpOut = (c, r) => { if (process.env.DUMP && !r.error) for (const k of ['a', 'b', 'm', 'web', 'd']) fs.writeFileSync(path.join(process.env.DUMP, `${c}-${k}.png`), Buffer.from(r[k].split(',')[1], 'base64')); };
/* 照片存成檔案（內容一樣的只存一次）、資料裡的路徑換成檔案的位置 */
const saveNative = (c, r) => {
  const dir = process.env.NATIVE; fs.mkdirSync(dir, { recursive: true });
  if (r.error) { console.log(`✗ ${c}：${r.error}`); return; }
  const raw = u => Buffer.from(u.split(',')[1], 'base64'), at = {};
  for (const [p, u] of Object.entries(r.files)) { const b = raw(u), f = path.join(dir, `photo-${require('crypto').createHash('md5').update(b).digest('hex').slice(0, 10)}.${u.slice(11, 14) === 'png' ? 'png' : 'jpg'}`); if (!fs.existsSync(f)) fs.writeFileSync(f, b); at[p] = f; }
  for (const q of r.payload.cells) q.path = at[q.path] ?? q.path;
  for (const k of ['a', 'b', 'web']) fs.writeFileSync(path.join(dir, `${c}-${k}.png`), raw(r[k]));
  const { files, a, b, web, ...rest } = r; fs.writeFileSync(path.join(dir, `${c}.json`), JSON.stringify(rest));
  console.log(`✓ ${c}：${r.W}x${r.H}，${r.payload.cells.length} 格，一點 ${r.kx.toFixed(4)}／${r.ky.toFixed(4)} 像素，螢幕倍率 ${r.dpr}，左上角 ${r.left.toFixed(3)},${r.top.toFixed(3)}，色域 ${r.space}`);
};
const READY = 'window.__abaiSoloReady && await window.__abaiSoloReady()';
/* 手還按著的時候也要一致：拖物件（上面的、遮罩底下的）、拖圖案、拖照片。座標是作品座標（跟物件的 x、y 同一套）。
   每段按住、分幾步移動，中途（>300 毫秒，跨過「剛開始拖」那段）比一次，放手後再比一次；整段都不可以退出「整張由原生畫」 */
const MOVES = {
  'solo-top-below': [['拖上面的文字', 380, 620, 90, -60], ['拖遮罩底下的愛心', 610, 210, -150, 60]],
  'solo-text-holes': [['拖遮罩底下的文字', 400, 760, 60, -90]],
  'around-glow-link': [['拖中間的照片', 'photo', 0, 30, 40]],
  /* 多張照片：第一下是全部照片、第二下才是這一張（最後一個數字＝先點幾下） */
  'solo-around-multi': [['拖中間第二張照片', 'photo', 1, 60, 40, 2]],
  'solo-left-multi': [['拖第一張照片', 'photo', 0, -50, 40, 2], ['拖圖案', 'hole', 2, 40, 30]],
  'solo-seam': [['拖無縫裡的照片', 'photo', 0, 30, 60, 2]],
  'mask-bottom-dots': [['拖照片', 'photo', 0, 0, -60], ['拖圖案', 'hole', 3, 40, 30]],
  'mask-right-star': [['拖圖案', 'hole', 4, 40, 30]],
};
async function moving(p, c, list, errs) {
  let bad = 0;
  for (const [name, x, y, dx, dy, taps = 1] of list) {
    const at = await p.evaluate(([x, y]) => window.__abaiSoloPoint(x, y), [x, y]);
    if (!at) { console.log(`✗ ${c}｜${name}：找不到位置`); bad++; continue; }
    for (let i = 0; i < taps; i++) { await p.mouse.click(at.x, at.y); await p.waitForTimeout(450); }   // 先點一下選起來，再拖
    await p.evaluate(() => window.__abaiSoloWatch(true));
    await p.mouse.move(at.x, at.y); await p.mouse.down();
    for (let i = 1; i <= 12; i++) { await p.mouse.move(at.x + dx * at.k * i / 12, at.y + dy * at.k * i / 12); await p.waitForTimeout(40); }
    const held = await p.evaluate(tol => window.__abaiSoloCompare(tol, false), TOL[c] || 2).catch(e => ({ error: String(e) }));
    if (!judge(`${c}｜${name}（按著）`, held, errs)) bad++;
    if (process.env.SHOT) await p.screenshot({ path: path.join(process.env.SHOT, `${c}-${name}.png`) });
    await p.mouse.up(); await p.waitForTimeout(700);
    const seen = await p.evaluate(() => window.__abaiSoloWatch(false));
    const after = await p.evaluate(tol => window.__abaiSoloCompare(tol, false), TOL[c] || 2).catch(e => ({ error: String(e) }));
    if (!judge(`${c}｜${name}（放手）`, after, errs)) bad++;
    const ok = seen.left === 0 && seen.hides === 0 && seen.moved;
    if (!ok) bad++;
    console.log(`${ok ? '✓' : '✗'} ${c}｜${name}：看了 ${seen.frames} 格，退出原生整張 ${seen.left} 格、原生層收掉 ${seen.hides} 次、畫面${seen.moved ? '有' : '沒有'}跟著動`);
  }
  return bad;
}
(async () => {
  const cases = process.argv.slice(2).length ? process.argv.slice(2) : ALL.filter(c => process.env.WEBKIT || !WEBKIT_ONLY.includes(c)); let failed = 0;
  /* WEBKIT=<page-run 執行檔>：用 Mac 內建的 WebKit（跟 iPhone 同一個核心）跑，見 tests/webkit/page-run.swift */
  if (process.env.WEBKIT) {
    const { execFileSync } = require('child_process');
    for (const c of cases) {
      let out = ''; try { out = execFileSync(process.env.WEBKIT, [`${BASE}creative-scene-parity.html?case=${c}&solo`, READY, `return JSON.stringify(await window.__abaiSoloCompare(${TOL[c] || 2}, ${!!process.env.DUMP}))`, '60'], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { out = String(e.stdout || e.message); }
      let r; try { r = JSON.parse(out); } catch { r = { error: out.slice(0, 300) }; }
      if (!judge(c, r)) failed++; dumpOut(c, r);
    }
  } else {
    const b = await pw.chromium.launch(process.env.CHANNEL ? { channel: process.env.CHANNEL } : {});
    for (const c of cases) {
      const p = await b.newPage({ viewport: { width: 430, height: 900 }, deviceScaleFactor: +(process.env.DPR || 2) }); const errs = [];
      p.on('pageerror', e => errs.push(e.message));
      await p.goto(`${BASE}creative-scene-parity.html?case=${c}&solo`);
      await p.waitForFunction(() => window.__abaiCreativeProbe && document.querySelector('[data-creative-stage] canvas')?.getAttribute('width'), null, { timeout: 60000 }).catch(() => {});
      await p.waitForTimeout(1500);
      await p.waitForFunction(() => window.__abaiSoloReady(), null, { timeout: 15000, polling: 200 }).catch(() => {});
      await p.waitForTimeout(1200);
      if (process.env.NATIVE) { saveNative(c, await p.evaluate(() => window.__abaiSoloDump()).catch(e => ({ error: String(e) }))); await p.close(); continue; }
      const r = await p.evaluate(([tol, dump]) => window.__abaiSoloCompare(tol, dump), [TOL[c] || 2, !!process.env.DUMP]).catch(e => ({ error: String(e) }));
      if (!judge(c, r, errs)) failed++; dumpOut(c, r);
      if (MOVES[c]) failed += await moving(p, c, MOVES[c], errs);
      await p.close();
    }
    await b.close();
  }
  console.log(failed ? `✗ 整張由原生畫：${failed}/${cases.length} 組不一致` : `整張由原生畫：${cases.length} 組都一致`);
  process.exit(failed ? 1 : 0);
})();
