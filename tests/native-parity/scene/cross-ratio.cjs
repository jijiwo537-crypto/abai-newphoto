/* 跨頁拼圖切換比例：拆成的圖層跟真正的畫面比。
   用法：BASE_URL=http://127.0.0.1:4321/ CHANNEL=chrome node tests/native-parity/scene/cross-ratio.cjs [作品…]　DUMP=資料夾 會存圖 */
const fs = require('fs'), path = require('path'), pw = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4321/', dump = process.env.DUMP;
const CASES = process.argv.slice(2).length ? process.argv.slice(2) : ['photos', 'styled', 'full', 'gap', 'turned', 'empty', 'emptygap', 'seamless', 'dots', 'stripes'];
(async () => {
  const b = await pw.chromium.launch(process.env.CHANNEL ? { channel: process.env.CHANNEL } : {}); let failed = 0;
  for (const c of CASES) {
    const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true }); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(`${BASE}tests/native-parity/scene/cross-ratio-qa.html?case=${c}`);
    await p.waitForFunction(() => window.__crossReady?.() && document.querySelector('[data-page-id]'), null, { timeout: 60000 }); await p.waitForTimeout(2500);
    await p.evaluate(() => document.querySelector('[data-cross-ui="ratio"]')?.click()); await p.waitForTimeout(1500);
    const shot = async () => 'data:image/png;base64,' + (await p.screenshot()).toString('base64');
    /* 頁面上的選取框、按鈕不算（原生按鈕另外一層） */
    await p.addStyleTag({ content: '[data-cross-native-page],[data-cross-page-control-layer]{visibility:hidden!important}' });
    for (const to of ['ratio:9:16', 'ratio:1:1', 'orientation:landscape', 'ratio:3:4', 'orientation:portrait', 'ratio:4:5'].slice(0, c === 'styled' ? 3 : 6)) {
      await p.evaluate(() => { window.__crossReady(); window.__crossClear(); }); const before = await shot();
      await p.evaluate(id => document.querySelector(`[data-cross-segment-id="${id}"]`)?.click(), to); await p.waitForTimeout(1600);
      const seen = await p.evaluate(() => window.__crossSeen()), why = await p.evaluate(() => window.__crossWhy()); if (!seen) { if (to.startsWith('ratio') || why) { failed++; console.log(`✗ ${c} → ${to}：沒走原生 ${why} ${errs.join('；')}`); } continue; }
      const after = await shot(), first = await p.evaluate(u => window.__crossCompare(u, 0), before), last = await p.evaluate(u => window.__crossCompare(u, 1), after), gaps = await p.evaluate(() => window.__crossGaps());
      const ok = !errs.length && !first.blocks && !last.blocks && !gaps.bad; if (!ok) failed++;
      console.log(`${ok ? '✓' : '✗'} ${c} → ${to}：第一格差 ${first.far}%（成塊 ${first.blocks}${first.at && ' 在 ' + first.at}）、最後一格差 ${last.far}%（成塊 ${last.blocks}${last.at && ' 在 ' + last.at}）、露縫 ${gaps.bad} 格 ${gaps.where.join('；')}、圖 ${seen.sheet.join('×')} ${errs.join('；')}`);
      if (dump) { fs.mkdirSync(dump, { recursive: true }); const put = (n, u) => fs.writeFileSync(path.join(dump, `${c}-${to.replace(/:/g, '_')}-${n}.png`), Buffer.from(u.split(',')[1], 'base64')); put('first-a', first.mine); put('first-b', first.real); put('last-a', last.mine); put('last-b', last.real); }
    }
    await p.close();
  }
  console.log(failed ? `✗ ${failed} 組不一致` : '跨頁比例動畫：全部一致'); await b.close(); process.exit(failed ? 1 : 0);
})();
