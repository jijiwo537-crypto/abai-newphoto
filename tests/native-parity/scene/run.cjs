/* 整張畫面比對：每種作品，CollageTool 自己存檔畫的 vs 作品狀態＋renderCollageScene 畫的，逐像素相同才算過。
   用法：BASE_URL=http://127.0.0.1:4321/ node tests/native-parity/scene/run.cjs
   標準答案（golden.json）：每組作品存檔那張的像素指紋。拆檔／重構前後必須一模一樣；
   刻意改畫面時才用 UPDATE_GOLDEN=1 重寫，並在提交說明寫為什麼。CHANNEL=chrome 用本機 Chrome。 */
const fs = require('fs'), path = require('path');
const GOLDEN = path.join(__dirname, 'golden.json');
const golden = fs.existsSync(GOLDEN) ? JSON.parse(fs.readFileSync(GOLDEN, 'utf8')) : {};
const update = !!process.env.UPDATE_GOLDEN, engine = `${process.env.BROWSER || 'chromium'}${process.env.CHANNEL ? '/' + process.env.CHANNEL : ''}`;
const pw = require('playwright'), browserType = pw[process.env.BROWSER || 'chromium'];
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4321/';
const CASES = ['backdrop-masks', 'mask-right-star', 'mask-bottom-dots', 'around-glow-link', 'gingham', 'stripes', 'full-objects', 'multi-photo', 'glow-right-star', 'glow-link-heart', 'glow-shapes', 'glow-holes'];
(async () => {
  const b = await browserType.launch(process.env.CHANNEL ? { channel: process.env.CHANNEL } : {}); let failed = 0;
  for (const c of CASES) {
    const p = await b.newPage({ viewport: { width: 430, height: 900 } }); const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.goto(`${BASE}creative-scene-parity.html?case=${c}`);
    await p.waitForFunction(() => window.__abaiCreativeProbe && document.querySelector('[data-creative-stage] canvas')?.getAttribute('width'), null, { timeout: 60000 }).catch(() => {});
    await p.waitForTimeout(2500);
    const r = await p.evaluate(() => window.__abaiSceneCompare(1)).catch(e => ({ error: String(e) }));
    const key = `${engine}:${c}`, want = golden[key];
    const goldenOk = update || !want || want === `${r.w}x${r.h}:${r.hash}`;
    if (update && !r.error) golden[key] = `${r.w}x${r.h}:${r.hash}`;
    const ok = !r.error && r.diff === 0 && r.nonBg > 0 && goldenOk;
    if (!ok) failed++;
    console.log(`${ok ? '✓' : '✗'} ${c}：${r.error ? r.error : `${r.w}x${r.h}，不同的像素 ${r.diff}（最大差 ${r.maxd}），有畫東西 ${r.nonBg}${!want && !update ? '，（還沒有標準答案）' : goldenOk ? '，跟標準答案相同' : '，✗ 跟標準答案不同'}`}${errs.length ? '｜頁面錯誤：' + errs.slice(0, 2).join(' / ') : ''}`);
    await p.close();
  }
  console.log(failed ? `✗ 整張畫面：${failed}/${CASES.length} 組不一致` : `整張畫面：${CASES.length} 組逐像素相同`);
  if (update) fs.writeFileSync(GOLDEN, JSON.stringify(golden, null, 1) + '\n');
  await b.close(); process.exit(failed ? 1 : 0);
})();
