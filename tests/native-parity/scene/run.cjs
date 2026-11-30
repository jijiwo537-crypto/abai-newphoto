/* 整張畫面比對：每種作品，CollageTool 自己存檔畫的 vs 作品狀態＋renderCollageScene 畫的，逐像素相同才算過。
   用法：BASE_URL=http://127.0.0.1:4321/ node tests/native-parity/scene/run.cjs */
const pw = require('playwright'), browserType = pw[process.env.BROWSER || 'chromium'];
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4321/';
const CASES = ['mask-right-star', 'mask-bottom-dots', 'around-glow-link', 'gingham', 'stripes', 'full-objects', 'multi-photo'];
(async () => {
  const b = await browserType.launch(); let failed = 0;
  for (const c of CASES) {
    const p = await b.newPage({ viewport: { width: 430, height: 900 } }); const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.goto(`${BASE}creative-scene-parity.html?case=${c}`);
    await p.waitForFunction(() => window.__abaiCreativeProbe && document.querySelector('[data-creative-stage] canvas')?.getAttribute('width'), null, { timeout: 60000 }).catch(() => {});
    await p.waitForTimeout(2500);
    const r = await p.evaluate(() => window.__abaiSceneCompare(1)).catch(e => ({ error: String(e) }));
    const ok = !r.error && r.diff === 0 && r.nonBg > 0;
    if (!ok) failed++;
    console.log(`${ok ? '✓' : '✗'} ${c}：${r.error ? r.error : `${r.w}x${r.h}，不同的像素 ${r.diff}（最大差 ${r.maxd}），有畫東西 ${r.nonBg}`}${errs.length ? '｜頁面錯誤：' + errs.slice(0, 2).join(' / ') : ''}`);
    await p.close();
  }
  console.log(failed ? `✗ 整張畫面：${failed}/${CASES.length} 組不一致` : `整張畫面：${CASES.length} 組逐像素相同`);
  await b.close(); process.exit(failed ? 1 : 0);
})();
