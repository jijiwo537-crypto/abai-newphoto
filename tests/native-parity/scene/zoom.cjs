/* 「一張圖」縮放（網頁自己畫的拼圖：影片底、毛玻璃、整體特效、原生還沒就緒）：
   兩指放大縮小全程只動鏡頭 —— 按著時不重畫主畫布、大小不變；放手前後畫面一樣；縮過頭有彈性、放手回到一模一樣的 1 倍。
   用法：BASE_URL=http://127.0.0.1:4321/ CHANNEL=chrome node tests/native-parity/scene/zoom.cjs [作品…]   SHOT=<資料夾> 存截圖 */
const fs = require('fs'), path = require('path'), pw = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4321/';
const CASES = {
  'mask-right-star': { q: 'case=mask-right-star' }, 'solo-around-multi': { q: 'case=solo-around-multi' }, 'backdrop-masks': { q: 'case=backdrop-masks' },
  'video-photo': { q: 'case=video-photo&video', live: true },
  simple: { q: 'case=mask-right-star&simple' }, 'simple-vhs': { q: 'case=mask-right-star&simple', global: { fxGrain: 60, fxAberration: 40, vignette: 50 } },
};
const png = b => 'data:image/png;base64,' + b.toString('base64');
(async () => {
  const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(CASES); let bad = 0;
  const b = await pw.chromium.launch(process.env.CHANNEL ? { channel: process.env.CHANNEL } : {});
  for (const name of names) {
    const c = CASES[name], ctx = await b.newContext({ viewport: { width: 430, height: 900 }, deviceScaleFactor: +(process.env.DPR || 2), hasTouch: true }), p = await ctx.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.goto(`${BASE}creative-scene-parity.html?${c.q}`);
    await p.waitForFunction(() => window.__abaiCreativeProbe && +document.querySelector('[data-creative-stage] canvas')?.getAttribute('width') > 300, null, { timeout: 60000 });
    await p.waitForTimeout(2500);
    if (c.global) { await p.evaluate(g => window.__abaiCollageSetPhotoFx(null, false, g), c.global); await p.waitForTimeout(2500); }
    const cdp = await ctx.newCDPSession(p);
    const box = await p.evaluate(() => { const r = document.querySelector('[data-creative-stage]').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
    const clip = { x: box.x, y: box.y, width: box.w, height: box.h }, cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i + 1, radiusX: 5, radiusY: 5 })) });
    const shot = () => p.screenshot({ clip });
    const cmp = (a, z) => p.evaluate(async ([u, v]) => {
      const px = async s => { const i = new Image(); i.src = s; await i.decode(); const k = document.createElement('canvas'); k.width = i.width; k.height = i.height; const g = k.getContext('2d', { willReadFrequently: true }); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height); };
      const A = await px(u), B = await px(v); let n = 0, m = 0, s = 0; for (let i = 0; i < A.data.length; i += 4) { const d = Math.max(Math.abs(A.data[i] - B.data[i]), Math.abs(A.data[i + 1] - B.data[i + 1]), Math.abs(A.data[i + 2] - B.data[i + 2])); s += d; if (d > m) m = d; if (d > 24) n++; }
      return { over: n / (A.data.length / 4), max: m, mean: s / (A.data.length / 4) };
    }, [png(a), png(z)]);
    const view = () => p.evaluate(() => { const v = window.__abaiViewT(); const m = document.querySelector('[data-creative-stage] canvas'); return { k: v.k, tx: v.tx, ty: v.ty, w: m.width, h: m.height, ops: window.__ops }; });
    /* 數主畫布被畫了幾次（主畫布：舞台裡面積最大的那張） */
    await p.evaluate(() => {
      const main = window.__abaiCreativeProbe.canvas(); window.__ops = 0; const P = CanvasRenderingContext2D.prototype;
      for (const k of ['drawImage', 'fillRect', 'clearRect', 'fill', 'putImageData']) { const f = P[k]; P[k] = function (...a) { if (this.canvas === window.__abaiCreativeProbe.canvas()) window.__ops++; return f.apply(this, a); }; }
      void main; window.__abaiViewLog = [];
    });
    const say = (ok, t) => { if (!ok) bad++; console.log(`${ok ? '✓' : '✗'} ${name}｜${t}`); };
    const start = await shot(), v0 = await view();
    const pinch = async (from, to, dx = 0, dy = 0, ang = .6) => {
      const at = d => [[cx - Math.cos(ang) * d + dx * (d - from) / (to - from || 1), cy - Math.sin(ang) * d + dy * (d - from) / (to - from || 1)], [cx + Math.cos(ang) * d + dx * (d - from) / (to - from || 1), cy + Math.sin(ang) * d + dy * (d - from) / (to - from || 1)]];
      const [p1, p2] = at(from); await touch('touchStart', [p1]); await p.waitForTimeout(30); await touch('touchStart', [p1, p2]);
      for (let i = 1; i <= 14; i++) { await touch('touchMove', at(from + (to - from) * i / 14)); await p.waitForTimeout(16); }
      await p.waitForTimeout(260);
    };
    /* ① 放大到 2.4 倍，按著 vs 放手 */
    await p.evaluate(() => { window.__ops = 0; });
    await pinch(60, 144, 20, -30);
    const held = await shot(), v1 = await view();
    await touch('touchEnd', []); await p.waitForTimeout(700);
    const done = await shot(), v2 = await view(), d1 = await cmp(held, done);
    say(v1.k > 2.2 && v1.k < 2.6 && Math.abs(v2.k - v1.k) < .02, `放大：按著 ${v1.k.toFixed(3)} 倍、放手 ${v2.k.toFixed(3)} 倍`);
    say(v1.w === v0.w && v1.h === v0.h && v2.w === v0.w && v2.h === v0.h && (c.live || v2.ops === 0), `主畫布大小不變（${v0.w}x${v0.h}→${v2.w}x${v2.h}）、縮放全程${c.live ? '（影片會自己更新）' : ''}重畫 ${v2.ops} 次`);
    say(c.live || d1.over < .0005 && d1.mean < .6, `按著和放手後的畫面：最大差 ${d1.max}、平均 ${d1.mean.toFixed(3)}、明顯不同的 ${(d1.over * 100).toFixed(3)}%`);
    /* ② 縮到 1 倍以下：有彈性、放手回到原樣 */
    await p.evaluate(() => { window.__ops = 0; });
    await pinch(150, 38);
    const v3 = await view(), low = await shot();
    await touch('touchEnd', []); await p.waitForTimeout(150); const mid = await view(); await p.waitForTimeout(700);
    const v4 = await view(), back = await shot(), d2 = await cmp(start, back);
    say(v3.k < .97 && v3.k > .5, `縮過頭：按著 ${v3.k.toFixed(3)} 倍（有阻力）`);
    say(mid.k > v3.k - 1e-6 && v4.k === 1 && v4.tx === 0 && v4.ty === 0, `放手彈回：0.15 秒時 ${mid.k.toFixed(3)}、最後 ${v4.k}（位移 ${v4.tx},${v4.ty}）`);
    say(c.live || (d2.max <= 2 && v4.ops === 0), `回到 1 倍跟一開始一模一樣：最大差 ${d2.max}、重畫 ${v4.ops} 次`);
    /* ③ 拖過頭：放手回到邊界內 */
    await pinch(60, 130); await touch('touchEnd', []); await p.waitForTimeout(500);
    await pinch(100, 100.01, 500, 0); const v5 = await view(); await touch('touchEnd', []); await p.waitForTimeout(800); const v6 = await view(), lim = (v6.k - 1) * box.w / 2;
    say(v5.tx > lim + 1 && v6.tx <= lim + .01, `拖過頭：按著 ${v5.tx.toFixed(1)}（邊界 ${lim.toFixed(1)}）、放手 ${v6.tx.toFixed(1)}`);
    if (errs.length) say(false, '頁面錯誤：' + errs.slice(0, 2).join(' / '));
    if (process.env.SHOT) for (const [k, s] of Object.entries({ start, held, done, low, back })) fs.writeFileSync(path.join(process.env.SHOT, `${name}-${k}.png`), s);
    await ctx.close();
  }
  await b.close(); console.log(bad ? `✗ 一張圖縮放：${bad} 項沒過` : `一張圖縮放：${names.length} 種都過`); process.exit(bad ? 1 : 0);
})();
