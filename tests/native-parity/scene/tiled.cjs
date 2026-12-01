/* 分塊存檔比對：每種作品「整張畫」vs「小塊畫再拼」逐像素相同才算過。
   用法：BASE_URL=http://127.0.0.1:4321/ node tests/native-parity/scene/tiled.cjs */
const pw = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4321/';
const CASES = (process.env.CASES || 'mask-right-star,mask-bottom-dots,around-glow-link,gingham,stripes,full-objects,multi-photo,multi-photo+seamless,backdrop-masks').split(',');
(async () => {
  const b = await pw.chromium.launch({ args: process.env.GPU ? [] : ['--disable-accelerated-2d-canvas', '--disable-gpu'] }); let failed = 0;
  for (const c of CASES) {
    const p = await b.newPage({ viewport: { width: 430, height: 900 } }); const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    const [cs, extra] = c.split('+');
    await p.goto(`${BASE}creative-scene-parity.html?case=${cs}`);
    await p.waitForFunction(() => window.__abaiCreativeProbe && document.querySelector('[data-creative-stage] canvas')?.getAttribute('width'), null, { timeout: 60000 }).catch(() => {});
    await p.waitForTimeout(2500);
    // 無縫：照片之間融成一張（GPU 合成），打開後等它畫好
    if (extra === 'seamless') { await p.evaluate(() => window.__abaiCreativeProbe.patchRegion({ seamless: true, seamlessAmount: 60 })); await p.waitForTimeout(2500); }
    for (const scale of [1, 1.7]) {
      const r = await p.evaluate(s => window.__abaiTiledCompare(s, 300, 64), scale).catch(e => ({ error: String(e) }));
      const ok = !r.error && r.ok;
      if (!ok) failed++;
      console.log(`${ok ? '✓' : '✗'} ${c} ×${scale}：${r.error ? r.error : `${r.w}x${r.h}、${r.tiles} 塊，不同的像素 ${r.diff}（接縫上 ${r.seam}、明顯 ${r.big}、最大差 ${r.maxd}${r.firstAt ? '，第一個在 ' + r.firstAt : ''}）`}${errs.length ? '｜頁面錯誤：' + errs.slice(0, 2).join(' / ') : ''}`);
    }
    await p.close();
  }
  console.log(failed ? `✗ 分塊存檔：${failed} 組不一致` : `分塊存檔：全部通過（接縫上沒有差異）`);
  await b.close(); process.exit(failed ? 1 : 0);
})();
