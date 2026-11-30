/* 紋理的標準答案：瀏覽器裡用 App 的 utils/pattern.paintPattern，畫在深色底上。輸出 OUT：cases.json、p-<n>.bin */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4321/';
const OUT = process.env.OUT || path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const b = await chromium.launch(); const p = await b.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(BASE); await p.waitForTimeout(3000);
  const res = await p.evaluate(async () => {
    const P = await import('/utils/pattern.ts');
    const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768)); return btoa(s); };
    const cases = [];
    for (const type of ['dot', 'star', 'heart']) for (const [size, gap, squash] of [[50, 20, 50], [0, 0, 50], [100, 100, 50], [70, 40, 25], [30, 60, 75]]) cases.push({ w: 600, h: 450, o: { type, color: '#F2C94C', size, gap, squash } });
    for (const [n, dir] of [[13, 'v'], [13, 'h'], [1, 'v'], [30, 'h'], [7, 'v']]) cases.push({ w: 600, h: 450, o: { type: 'stripe', color: '', stripeN: n, stripeDir: dir, stripeA: '#A8C3E6', stripeB: '#FFFFFF' } });
    for (const [n, dir] of [[10, 'g0'], [20, 'g30'], [10, 'g100'], [5, 'g55']]) cases.push({ w: 600, h: 450, o: { type: 'gingham', color: '', stripeN: n, stripeDir: dir, stripeA: '#E05A5A', stripeB: '#FFFFFF' } });
    const out = [];
    for (const c of cases) {
      const cv = document.createElement('canvas'); cv.width = c.w; cv.height = c.h; const g = cv.getContext('2d');
      g.fillStyle = '#20242a'; g.fillRect(0, 0, c.w, c.h);
      P.paintPattern(g, c.w, c.h, c.o);
      out.push({ ...c, px: b64(new Uint8Array(g.getImageData(0, 0, c.w, c.h).data.buffer)) });
    }
    return out;
  });
  res.forEach((c, i) => fs.writeFileSync(path.join(OUT, `p-${i}.bin`), Buffer.from(c.px, 'base64')));
  fs.writeFileSync(path.join(OUT, 'cases.json'), JSON.stringify(res.map((c, i) => ({ i, w: c.w, h: c.h, o: c.o }))));
  console.log(`紋理標準答案 ${res.length} 組 → ${OUT}`, errs.slice(0, 3).join(' | '));
  await b.close();
})();
