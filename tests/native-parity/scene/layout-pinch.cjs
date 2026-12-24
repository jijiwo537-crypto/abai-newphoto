/* 跨頁拼圖整頁放大：手指在動時補畫幾次、停手那一刻和最清楚時差多少、停住後有沒有變到最清楚。
   用法：BASE_URL=http://127.0.0.1:4322/ CHANNEL=chrome node tests/native-parity/scene/layout-pinch.cjs */
const pw = require('playwright'); const BASE = process.env.BASE_URL || 'http://127.0.0.1:4321/';
(async () => {
  let bad = 0; const say = (ok, t) => { if (!ok) bad++; console.log(`${ok ? '✓' : '✗'} ${t}`); };
  const b = await pw.chromium.launch(process.env.CHANNEL ? { channel: process.env.CHANNEL } : {});
  /* 手機上照片常常比頁面大，底圖只畫得下 1 倍密度（手勢中要補畫的就是這種）；電腦用 4 倍螢幕重現同樣條件 */
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: +(process.env.DPR || 4), hasTouch: true, isMobile: true })).newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(`${BASE}layout-tiled-qa.html`); await p.waitForSelector('[data-page-id]', { timeout: 60000 }); await p.waitForTimeout(4000);
  /* 清晰度：畫面中央一塊，相鄰像素差的平均 */
  const sharp = async () => { const r = await p.evaluate(() => { const q = document.querySelector('[data-page-id]').getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2 }; });
    const png = (await p.screenshot({ clip: { x: Math.max(0, r.x - 90), y: Math.max(0, r.y - 90), width: 180, height: 180 }, animations: 'allow' })).toString('base64');
    return p.evaluate(async u => { const i = new Image(); i.src = 'data:image/png;base64,' + u; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let s = 0, n = 0; for (let y = 0; y < c.height; y++) for (let x = 1; x < c.width; x++) { const k = (y * c.width + x) * 4; s += Math.abs(d[k + 1] - d[k - 3]); n++; } return s / n; }, png); };
  for (const [label, from, to] of [['放大 2 倍', 40, 80], ['再放大 1.5 倍', 60, 90]]) {
    const r = await p.evaluate(async ([from, to]) => {
      const page = document.querySelector('[data-page-id]'), q = page.getBoundingClientRect(), cx = q.left + q.width / 2, cy = q.top + q.height / 2, target = document.elementFromPoint(cx, cy) || page;
      const raf = () => new Promise(f => requestAnimationFrame(f)), T = (id, x, y) => new Touch({ identifier: id, target, clientX: x, clientY: y, pageX: x, pageY: y, radiusX: 2, radiusY: 2, force: 1 });
      const fire = (t, pts) => { const a = pts.map((v, i) => T(i + 1, v[0], v[1])); target.dispatchEvent(new TouchEvent(t, { bubbles: true, cancelable: true, touches: a, targetTouches: a, changedTouches: a })); };
      window.__fire = fire; window.__abaiFilmLog = []; const w0 = q.width;
      fire('touchstart', [[cx - from, cy]]); fire('touchstart', [[cx - from, cy], [cx + from, cy]]); await raf();
      for (let i = 1; i <= 20; i++) { const d = from + (to - from) * i / 20; fire('touchmove', [[cx - d, cy], [cx + d, cy]]); await raf(); }
      return { paints: window.__abaiFilmLog.filter(e => e.ev === 'lay').map(e => (e.px / 1e6).toFixed(1)), base: window.__abaiFilmLog.filter(e => e.ev === 'base').length, zoom: page.getBoundingClientRect().width / w0 };
    }, [from, to]);
    const now = await sharp(); await p.waitForTimeout(2000); const held = await sharp();
    await p.evaluate(() => window.__fire('touchend', [])); await p.waitForTimeout(1500); const after = await sharp();
    console.log(`  ${label}：頁面 ${r.zoom.toFixed(2)} 倍、補畫 ${r.paints.length} 次（${r.paints.join('、')} 百萬像素）、底圖 ${r.base} 次；停手那一刻是最清楚的 ${(now / after * 100).toFixed(0)}%`);
    say(r.zoom > 1.2, `${label}：真的有放大`); say(r.paints.length <= 1, `${label}：手指在動時最多補畫 1 次`);
    say(held / after > .97 && held / after < 1.03, `${label}：按著停住跟放手一樣清楚（${(held / after * 100).toFixed(0)}%）`);
  }
  if (errs.length) { bad++; console.log(errs[0]); }
  await b.close(); console.log(bad ? `跨頁整頁放大：${bad} 項沒過` : '跨頁整頁放大：都過'); process.exit(bad ? 1 : 0);
})();
