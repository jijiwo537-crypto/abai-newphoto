/* 切換比例的動畫拆成的圖層，跟真正的畫面比（見 scene-qa.tsx 的 __abaiRatioCompare）。
   用法：BASE_URL=http://127.0.0.1:4321/ node tests/native-parity/scene/ratio.cjs [作品…]　DUMP=資料夾 會存圖 */
const fs = require('fs'), path = require('path'), pw = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4321/', dump = process.env.DUMP;
const CASES = process.argv.slice(2).length ? process.argv.slice(2) : ['ratio-star', 'ratio-text', 'ratio-stripes', 'ratio-dots', 'ratio-around', 'ratio-full', 'ratio-below', 'ratio-below-around', 'ratio-below-full', 'ratio-below-photo', 'ratio-multi', 'ratio-heart-grid', 'ratio-glow', 'ratio-glow-text', 'ratio-glow-around', 'ratio-glow-full', 'ratio-link', 'ratio-link-dash', 'ratio-link-around', 'ratio-link-full', 'ratio-link-glow', 'ratio-link-glow-dash', 'ratio-gingham', 'ratio-gingham-tilt', 'ratio-mask-photo', 'ratio-mask-photo-link', 'ratio-mask-photo-around', 'ratio-mask-photo-text'];
(async () => {
  const b = await pw.chromium.launch(process.env.CHANNEL ? { channel: process.env.CHANNEL } : {}); let failed = 0;
  for (const c of CASES) {
    const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 }); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(`${BASE}creative-scene-parity.html?case=${c}`);
    await p.waitForFunction(() => window.__abaiCreativeProbe?.canvas?.()?.width > 300, null, { timeout: 60000 }); await p.waitForTimeout(2500);
    for (const to of ['9:16', '1:1', '3:2']) {
      const r = await p.evaluate(([t, d]) => window.__abaiRatioCompare(t, d), [to, !!dump]).catch(e => ({ error: String(e) }));
      const ok = !r.error && !r.why && !errs.length && !r.first.blocks && !r.last.blocks && !r.gaps; if (!ok) failed++;
      console.log(`${ok ? '✓' : '✗'} ${c} → ${to}：${r.error || r.why || `第一格差 ${r.first.far}%（成塊 ${r.first.blocks}${r.first.at && ' 在 ' + r.first.at}）、最後一格差 ${r.last.far}%（成塊 ${r.last.blocks}${r.last.at && ' 在 ' + r.last.at}）、中間露縫 ${r.gaps}／25 格（最多 ${r.worst} 點）、圖層 ${r.nodes}、圖案 ${r.sprites} 張 ${r.sheet}`}${errs.length ? ' 錯誤 ' + errs[0] : ''}`);
      if (dump && r.first) { fs.mkdirSync(dump, { recursive: true }); const put = (n, u) => fs.writeFileSync(path.join(dump, `${c}-${to.replace(':', 'x')}-${n}.png`), Buffer.from(u.split(',')[1], 'base64')); put('first-a', r.first.a); put('first-b', r.first.b); put('last-a', r.last.a); put('last-b', r.last.b); r.mids.forEach((u, i) => put('mid' + i, u)); }
    }
    await p.close();
  }
  console.log(failed ? `✗ ${failed} 組不一致` : '比例動畫：全部一致'); await b.close(); process.exit(failed ? 1 : 0);
})();
