/* 影片原生合成比對：底圖換成影片後，「直接畫」vs「五張參考圖＋公式」每一格要一樣（平均差 < 1.5、差超過 40 的像素 < 影片面積 0.5%；
   剩下的差只在硬邊細線上：瀏覽器放大影片用的平滑方法跟公式的雙線性略有不同，原生本來也會用自己的，肉眼看不出）。
   用法：BASE_URL=http://127.0.0.1:4321/ node tests/native-parity/scene/video-split.cjs */
const pw = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4321/';
const CASES = (process.env.CASES || 'mask-right-star,mask-bottom-dots,around-glow-link,gingham,stripes,full-objects,video-photo').split(',');
(async () => {
  const b = await pw.chromium.launch({ args: ['--disable-accelerated-2d-canvas', '--disable-gpu'] }); let failed = 0;
  for (const c of CASES) {
    const p = await b.newPage({ viewport: { width: 430, height: 900 } }); const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.goto(`${BASE}creative-scene-parity.html?case=${c}&video`);
    await p.waitForFunction(() => window.__abaiCreativeProbe && document.querySelector('[data-creative-stage] canvas')?.getAttribute('width'), null, { timeout: 60000 }).catch(() => {});
    await p.waitForTimeout(4000);
    const r = await p.evaluate(() => window.__abaiVideoSplitCompare(1, 3)).catch(e => ({ error: String(e) }));
    if (r.error) { failed++; console.log(`✗ ${c}：${r.error}`); await p.close(); continue; }
    for (const [i, x] of r.results.entries()) {
      const ok = x.mean < 1.5 && x.big < x.videoPx * 0.005 && x.videoPx > x.w * x.h * 0.05 && (i === 0 || x.changed > 1000);
      if (!ok) failed++;
      console.log(`${ok ? '✓' : '✗'} ${c} 第 ${i + 1} 格：${x.w}x${x.h}，平均差 ${x.mean.toFixed(3)}、最大差 ${x.maxd}、差超過 40 的 ${x.big} 個；影片佔 ${x.videoPx} 像素、跟上一格不同 ${x.changed}、影片縮放 ${x.scaleX?.toFixed(3)}${errs.length ? '｜頁面錯誤：' + errs.slice(0, 2).join(' / ') : ''}`);
    }
    await p.close();
  }
  console.log(failed ? `✗ 影片原生合成：${failed} 項不一致` : '影片原生合成：全部一致');
  await b.close(); process.exit(failed ? 1 : 0);
})();
