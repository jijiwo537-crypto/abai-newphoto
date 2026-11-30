/* 圖形的標準答案：App 的 shapePathD（GridLayoutTool）產生每一種圖形的 SVG d 字串，瀏覽器用 Path2D 填色。
   原生拿同一串 d 解析（ABAISVGPath）填色比對。輸出 OUT：cases.json（含 d）、s-<n>.bin */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4321/';
const OUT = process.env.OUT || path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
const KINDS = 'arrow arrow-double bubble bubble-mirror bubble-v burst-dash circle circle-heart-cutout circle-heart-dual circle-star-cutout circle-star-dual cloud cloud-oval diamond diamond-n ellipse grid-chevron grid-cross grid-diag grid-diag-cross grid-dots grid-dots-fade grid-dots-fade-diagonal grid-dots-staggered grid-frame grid-h grid-orbits grid-plus heart heart-classic heart-double heart-icon hexagon hexstar lightning-wave line pentagon rounded slash sparkle4 spinner square square-heart-cutout square-heart-dual square-star-cutout square-star-dual star star-double star-rounded star8 stitch-plus track-cross track-select track-select8 triangle wave'.split(' ');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(BASE); await p.waitForTimeout(3000);
  const res = await p.evaluate(async (KINDS) => {
    const G = await import('/components/GridLayoutTool.tsx');
    const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768)); return btoa(s); };
    const out = [];
    for (const kind of KINDS) for (const [w, h] of [[300, 240], [180, 300]]) {
      let d = '';
      try { d = G.shapePathD(kind, w, h); } catch (e) { continue; }
      if (!d) continue;
      const cv = document.createElement('canvas'); cv.width = w + 100; cv.height = h + 100; const g = cv.getContext('2d');
      g.fillStyle = '#20242a'; g.fillRect(0, 0, cv.width, cv.height);
      g.translate(50, 50); g.fillStyle = '#ffffff'; g.fill(new Path2D(d));
      out.push({ kind, w: cv.width, h: cv.height, d, px: b64(new Uint8Array(g.getImageData(0, 0, cv.width, cv.height).data.buffer)) });
    }
    return out;
  }, KINDS);
  res.forEach((c, i) => fs.writeFileSync(path.join(OUT, `s-${i}.bin`), Buffer.from(c.px, 'base64')));
  fs.writeFileSync(path.join(OUT, 'cases.json'), JSON.stringify(res.map((c, i) => ({ i, kind: c.kind, w: c.w, h: c.h, d: c.d }))));
  console.log(`圖形標準答案 ${res.length} 組 → ${OUT}`, errs.slice(0, 3).join(' | '));
  await b.close();
})();
