/* 挖洞圖案的標準答案：瀏覽器裡直接用 App 的 utils/holeShapes.fillShapePath 畫（白色、深色底）。
   原生從共用核心（JavaScriptCore）錄指令重播比對。輸出 OUT：cases.json、h-<n>.bin */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4321/';
const OUT = process.env.OUT || path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const b = await chromium.launch(); const p = await b.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(BASE); await p.waitForTimeout(3000);
  const res = await p.evaluate(async () => {
    const H = await import('/utils/holeShapes.ts'), V = await import('/utils/vectorShapes.ts');
    const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768)); return btoa(s); };
    const types = ['circle', 'square', 'heart', 'heart-icon', 'sparkle4', 'burst-dash', 'spinner', 'star-rounded', 'hexstar', 'heart-classic', 'star', 'cross-star', ...Object.keys(V.VECTOR_SHAPES)];
    const out = [];
    for (const t of types) for (const size of [160, 61]) {
      const W = 220, cv = document.createElement('canvas'); cv.width = W; cv.height = W; const g = cv.getContext('2d');
      g.fillStyle = '#20242a'; g.fillRect(0, 0, W, W); g.fillStyle = '#ffffff';
      H.fillShapePath(g, t, 110.5, 109.25, size);
      out.push({ t, size, W, px: b64(new Uint8Array(g.getImageData(0, 0, W, W).data.buffer)) });
    }
    return out;
  });
  res.forEach((c, i) => fs.writeFileSync(path.join(OUT, `h-${i}.bin`), Buffer.from(c.px, 'base64')));
  fs.writeFileSync(path.join(OUT, 'cases.json'), JSON.stringify(res.map((c, i) => ({ i, t: c.t, size: c.size, W: c.W }))));
  console.log(`挖洞圖案標準答案 ${res.length} 組 → ${OUT}`, errs.slice(0, 3).join(' | '));
  await b.close();
})();
