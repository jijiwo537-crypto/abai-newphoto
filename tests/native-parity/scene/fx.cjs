/* 簡易拼圖的特效（全部照片、單張照片、加上調色、無縫）：交給原生的資料與先後順序對不對。
   A＝照原生的順序用網頁同一支特效程式算、B＝正確答案（網頁自己畫一張沒有整體設定的 → 套整體設定 → 只換照片那幾格）。
   用法：BASE_URL=http://127.0.0.1:4321/ CHANNEL=chrome node tests/native-parity/scene/fx.cjs [名稱…]
   NATIVE=<資料夾> 存成「送給原生的資料＋照片＋網頁那層＋正確答案」，給 tests/native-parity/layer 用真正的 Swift 畫一次來比。
   DUMP=<資料夾> 存圖看。TABS＝同時開幾頁（預設 4）。
   單張照片的特效：網頁和原生各自在不同解析度算，雜訊粗細不同、方格和 VHS 錯位橫條的邊會差不到一個像素 → 只比整體顏色，不比清楚程度。
   柔光ll（曝光溢出）的亮部門檻是從整張的亮度分布算的：照片邊緣差一點點，亮部的邊界就會挪一點 → 容許多一點 */
const fs = require('fs'), path = require('path'), crypto = require('crypto'), pw = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4321/', NATIVE = process.env.NATIVE, DUMP = process.env.DUMP, TABS = +(process.env.TABS || 4);
const raw = u => Buffer.from(u.split(',')[1], 'base64');
const save = (c, r) => {
  fs.mkdirSync(NATIVE, { recursive: true }); const at = {};
  for (const [p, u] of Object.entries(r.files)) { const b = raw(u), f = path.join(NATIVE, `photo-${crypto.createHash('md5').update(b).digest('hex').slice(0, 10)}.png`); if (!fs.existsSync(f)) fs.writeFileSync(f, b); at[p] = f; }
  for (const q of r.payload.cells) q.path = at[q.path] ?? q.path;
  for (const k of ['b', 'web']) fs.writeFileSync(path.join(NATIVE, `${c}-${k}.png`), raw(r[k]));
  const { files, a, b, web, ...rest } = r; fs.writeFileSync(path.join(NATIVE, `${c}.json`), JSON.stringify(rest));
};
(async () => {
  const b = await pw.chromium.launch(process.env.CHANNEL ? { channel: process.env.CHANNEL } : { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  let cases = process.argv.slice(2);
  if (!cases.length || cases[0].endsWith('*')) { const p = await b.newPage(), pre = (cases[0] || '').replace('*', ''); await p.goto(`${BASE}creative-scene-parity.html?case=solo-full-multi`); await p.waitForFunction(() => window.__abaiFxCases, null, { timeout: 60000 }); cases = (await p.evaluate(() => window.__abaiFxCases)).filter(c => c.startsWith(pre)); await p.close(); }
  const left = [...cases]; let failed = 0;
  const one = async c => {
    const p = await b.newPage({ viewport: { width: 430, height: 900 }, deviceScaleFactor: +(process.env.DPR || 2) }), errs = []; p.on('pageerror', e => errs.push(e.message));
    try {
      await p.goto(`${BASE}creative-scene-parity.html?case=${c}&simple&plain&solo`);
      await p.waitForFunction(() => window.__abaiCreativeProbe?.canvas?.()?.width > 300, null, { timeout: 60000 });
      await p.waitForTimeout(1200);
      await p.waitForFunction(() => window.__abaiSoloReady(), null, { timeout: 15000, polling: 200 }).catch(() => {});
      await p.waitForTimeout(1200);
      const r = await p.evaluate(([native, dump]) => native ? window.__abaiSoloDump(true) : window.__abaiSoloFx(dump), [!!NATIVE, !!DUMP]).catch(e => ({ error: String(e) }));
      if (NATIVE) { if (r.error) { failed++; console.log(`✗ ${c}：${r.error}`); } else { save(c, r); console.log(`✓ ${c}：${r.W}x${r.H}，${r.payload.cells.length} 格，色表 ${r.payload.cubes.length} 張，整體${r.payload.spatial ? (r.payload.spatial.series ? '直接算在整張上' : '光暈層') : '沒有特效'}`); } return; }
      const all = c.includes('-all-') || c.includes('seam-'), colourOnly = r.want && !r.spatial;
      const ok = !r.error && !errs.length && (r.seam || r.mean < (r.optics ? 3 : 1.2) && r.block < (c.includes('ExposureSpill') ? 12 : r.optics && /Mosaic|Glass|Blocks|Slice|Vhs/.test(c) ? 99 : 6) && (r.optics || r.sharp > .9 && r.sharp < 1.11)) && (!all || r.spatial || colourOnly);
      if (!ok) failed++;
      console.log(`${ok ? '✓' : '✗'} ${c}：` + (r.error ? r.error : `${r.w}x${r.h}，${r.spatial ? `整體 ${r.spatial}${r.series ? '（直接算在整張上）' : '（光暈層）'}` : '整體沒有特效'}，有自己特效 ${r.optics} 格、自己的色表 ${r.cube}、整體的色表 ${r.gcube}` + (r.seam ? '，無縫只在 Mac 上比' : `；平均差 ${r.mean.toFixed(2)}、一塊最多差 ${r.block.toFixed(1)}（${r.blockAt}）、清楚程度 ${(r.sharp * 100).toFixed(0)}%`) + `；網頁停下來的樣子清楚程度 ${(r.rest * 100).toFixed(0)}%`) + (errs.length ? `，錯誤 ${errs[0]}` : ''));
      if (DUMP && !r.error) { fs.mkdirSync(DUMP, { recursive: true }); for (const k of ['a', 'b', 'own', 'web']) if (r[k]) fs.writeFileSync(path.join(DUMP, `${c}-${k}.png`), raw(r[k])); }
    } catch (e) { failed++; console.log(`✗ ${c}：${String(e).slice(0, 200)}`); } finally { await p.close(); }
  };
  await Promise.all(Array.from({ length: TABS }, async () => { while (left.length) await one(left.shift()); }));
  await b.close();
  console.log(failed ? `✗ 拼圖特效：${failed}/${cases.length} 組不對` : `拼圖特效：${cases.length} 組都對`);
  process.exit(failed ? 1 : 0);
})();
