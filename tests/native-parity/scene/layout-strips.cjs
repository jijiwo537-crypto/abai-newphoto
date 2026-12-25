/* 第六十輪：清楚的那張「分條畫」要跟「一口氣畫」一模一樣（分開、無縫、圓角、轉角度、變暗都比），中途照片換清楚的也不能上糊下清楚。
   用法：BASE_URL=http://127.0.0.1:4322/ CHANNEL=chrome node tests/native-parity/scene/layout-strips.cjs */
const pw = require('playwright'); const BASE = process.env.BASE_URL || 'http://127.0.0.1:4321/';
(async () => {
  let bad = 0; const b = await pw.chromium.launch(process.env.CHANNEL ? { channel: process.env.CHANNEL } : {});
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(`${BASE}layout-tiled-qa.html`); await p.waitForTimeout(1500);
  const out = await p.evaluate(async () => {
    const S = await import('/utils/seamlessPreview.ts'), G = await import('/utils/seamlessSurfaceGeometry.ts'), res = [];
    const photo = (k, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); for (let y = 0; y < h; y += 7) for (let x = 0; x < w; x += 7) { g.fillStyle = `hsl(${(x * 3 + y * 5 + k * 90) % 360} ${40 + (x * y) % 50}% ${20 + (x + y * 2) % 60}%)`; g.fillRect(x, y, 7, 7); } return c; };
    const pics = [photo(0, 900, 1200), photo(1, 1200, 800), photo(2, 700, 700)], cells = pics.map((_, i) => ({ url: 'x' + i, zoom: 1, offsetX: 0, offsetY: 0, rotation: 0, opacity: i === 2 ? 80 : 100 }));
    const rects = [{ x: 0, y: 0, w: .5, h: 1 }, { x: .5, y: 0, w: .5, h: .5 }, { x: .5, y: .5, w: .5, h: .5 }], sources = pics.map(c => ({ image: c, width: c.width, height: c.height }));
    const W = 300, H = 400, crops = pics.map((c, i) => ({ tx: i * 3, ty: -i * 4, scale: Math.max(W / c.width, H / c.height) * 1.1, angle: i * .07 }));
    const read = c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    for (const [name, deg, amount, extra] of [['分開', 0, -1, { isolated: true, sealEdges: true }], ['分開＋圓角', 0, -1, { isolated: true, sealEdges: false, radii: [18, 18, 18] }], ['分開＋變暗', 0, -1, { isolated: true, sealEdges: true, dims: [1, .5, 1] }], ['無縫 60', 0, 60, {}], ['轉 12 度', 12, -1, { isolated: true, sealEdges: true }], ['無縫＋轉 12 度', 12, 60, {}]]) {
      const r = deg * Math.PI / 180, z = 4.3, a = { x: 17.3, y: 21.7 }, pt = (x, y) => ({ x: a.x + (x * Math.cos(r) - y * Math.sin(r)) * z, y: a.y + (x * Math.sin(r) + y * Math.cos(r)) * z }), pts = [pt(0, 0), pt(W, 0), pt(0, H)], far = pt(W, H);
      const xs = [...pts, far].map(q => q.x), ys = [...pts, far].map(q => q.y), bounds = { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
      const s = G.resolveSeamSurface(pts, W, H, W, H, bounds, { left: -1e6, top: -1e6, right: 1e6, bottom: 1e6 }, 1.3), view = { ...s.view, crops, ...extra };
      const one = document.createElement('canvas'), many = document.createElement('canvas'); one.width = s.pixelWidth; one.height = s.pixelHeight;
      const okA = S.drawSeamShared(one, cells, rects, sources, amount, view); let frames = 0; const t0 = performance.now();
      const okB = await new Promise(done => { S.noteSeamMotion(); S.drawSeamStrips(many, s.pixelWidth, s.pixelHeight, cells, rects, sources, amount, view, done); const f = () => { frames++; requestAnimationFrame(f); }; requestAnimationFrame(f); });
      const A = read(one), B = read(many); let max = 0, n = 0, ink = 0; for (let i = 0; i < A.length; i += 4) { const a = A[i + 3] / 255, b = B[i + 3] / 255; if (A[i + 3]) ink += 4;   /* 乘上透明度再比：圓角邊上幾乎全透明的點，讀回來的顏色本來就不準 */
        for (let k = 0; k < 4; k++) { const d = k === 3 ? Math.abs(A[i + 3] - B[i + 3]) : Math.abs(A[i + k] * a - B[i + k] * b); if (d > max) max = d; if (d > 1.01) n++; } }
      res.push({ name, okA, okB, px: +(one.width * one.height / 1e6).toFixed(2), max: +max.toFixed(2), over1: n, share: n / A.length, ink: +(ink / A.length).toFixed(2), frames, ms: Math.round(performance.now() - t0) });
      S.releaseSeamShared(one); S.releaseSeamShared(many);
    }
    /* 取消：不要了就不會再叫 done；同時排兩張，先排的先完成 */
    { const mk = () => document.createElement('canvas'), view = { width: W, height: H, xx: W, xy: 0, x0: 0, yx: 0, yy: H, y0: 0, isolated: true, sealEdges: true, crops }, order = [];
      const stop = S.drawSeamStrips(mk(), 1200, 1500, cells, rects, sources, -1, view, () => order.push('取消的')); stop();
      await new Promise(done => { S.drawSeamStrips(mk(), 1200, 1500, cells, rects, sources, -1, view, ok => order.push('甲' + ok)); S.drawSeamStrips(mk(), 1200, 1500, cells, rects, sources, -1, view, ok => { order.push('乙' + ok); done(); }); S.drawSeamStrips(mk(), 1200, 1500, cells, rects, sources, -1, view, ok => order.push('插隊' + ok), true); });
      res.push({ order: order.join('、') }); }
    return res;
  });
  for (const r of out) {
    if (r.order) { const ok = r.order === '插隊true、甲true、乙true'; if (!ok) bad++; console.log(`${ok ? '✓' : '✗'} 排隊與取消：${r.order}`); continue; }
    const ok = r.okA && r.okB && r.max <= 3 && r.share < 1e-4 && r.ink > .3; if (!ok) bad++;
    console.log(`${ok ? '✓' : '✗'} ${r.name}：${r.px} 百萬像素分 ${r.frames} 格畫完（${r.ms}ms），跟一口氣畫最多差 ${r.max} 階、差超過 1 階的只有 ${r.over1} 個（${(r.share * 1e6).toFixed(1)}／百萬）`);
  }
  if (errs.length) { bad++; console.log(errs[0]); }
  await b.close(); console.log(bad ? `分條畫：${bad} 項沒過` : '分條畫：都過'); process.exit(bad ? 1 : 0);
})();
