/* 毛玻璃類遮罩：
   ① 按著拖到一半的畫面＝放手後的畫面（玻璃、玻璃底下的文字、玻璃底下的照片），逐像素
   ② 只搬那一塊／沿用底層算出來的＝全部丟掉、整張重算的，逐像素
   ③ 影片當底：玻璃裡面要跟著影片每一格變（以前只放玻璃時會停在第一格）
   用法：BASE_URL=http://127.0.0.1:4321/ CHANNEL=chrome node tests/native-parity/scene/glass.cjs */
const pw = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4321/', SHOT = process.env.SHOT;
(async () => {
  let bad = 0; const say = (ok, t) => { if (!ok) bad++; console.log(`${ok ? '✓' : '✗'} ${t}`); };
  const b = await pw.chromium.launch(process.env.CHANNEL ? { channel: process.env.CHANNEL } : {});
  const open = async q => {
    const ctx = await b.newContext({ viewport: { width: 430, height: 900 }, deviceScaleFactor: 2, hasTouch: true }), p = await ctx.newPage(), errs = [];
    p.on('pageerror', e => errs.push((e.stack || e.message).split('\n').slice(0, 2).join(' | ')));
    await p.goto(`${BASE}creative-scene-parity.html?${q}`);
    await p.waitForFunction(() => window.__abaiCreativeProbe && +document.querySelector('[data-creative-stage] canvas')?.getAttribute('width') > 300, null, { timeout: 60000 });
    await p.waitForTimeout(2500);
    await p.evaluate(async () => {
      const q = window.__abaiCreativeProbe, M = await import('/utils/backdropMasks.ts'), raf = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      /* 先複製一份再讀：直接一直讀主畫布的像素，瀏覽器會把它改成 CPU 畫，邊緣取樣差 1～2 階（真實使用不會發生），比出來的是假的差異 */
      const px = () => { const c = q.canvas(), t = document.createElement('canvas'); t.width = c.width; t.height = c.height; const g = t.getContext('2d', { willReadFrequently: true, colorSpace: c.getContext('2d').getContextAttributes().colorSpace }); g.drawImage(c, 0, 0); return { w: c.width, h: c.height, d: g.getImageData(0, 0, c.width, c.height).data }; };
      window.__g = {
        shot: () => { window.__held = px(); return { regions: M.backdropMaskDiagnostics.regions, uploads: M.backdropMaskDiagnostics.uploads, reuses: M.backdropMaskDiagnostics.reuses, err: M.backdropMaskDiagnostics.lastError, cpu: M.backdropMaskDiagnostics.cpuFrames }; },
        diff: () => { const a = window.__held, z = px(); if (a.w !== z.w || a.h !== z.h) return [999, 0]; let m = 0, n = 0; for (let i = 0; i < a.d.length; i++) { const v = Math.abs(a.d[i] - z.d[i]); if (v > m) m = v; if (v > 1) n++; } return [m, n]; },
        png: () => q.canvas().toDataURL('image/png'),
        fresh: async () => { M.disposeBackdropMasks(q.canvas()); M.backdropMaskDiagnostics.whole = true; q.paint(); await raf(); const r = window.__g.diff(); M.backdropMaskDiagnostics.whole = false; return r; },
        at: o => { const f = q.offsets(), r = q.canvas().getBoundingClientRect(); return [r.left + (f.ix + o.x + o.w / 2) * r.width / f.cw, r.top + (f.iy + o.y + o.h / 2) * r.height / f.ch]; },
      };
    });
    const cdp = await ctx.newCDPSession(p);
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i + 1, radiusX: 5, radiusY: 5 })) });
    const tap = async (x, y) => { await touch('touchStart', [[x, y]]); await p.waitForTimeout(40); await touch('touchEnd', []); await p.waitForTimeout(450); };
    return { p, errs, touch, tap, close: () => ctx.close() };
  };
  const find = (t, want) => t.p.evaluate(want => {
    const q = window.__abaiCreativeProbe, o = q.offsets(), r = q.canvas().getBoundingClientRect(), S = q.state();
    const hit = (x, y) => { const h = q.hit(x, y); return want === 'photo' ? !h.hole && !h.obj : h.obj && (h.obj.id === want); };
    for (let y = o.iy + 20; y < o.iy + o.ih - 20; y += 6) for (let x = o.ix + 20; x < o.ix + o.iw - 20; x += 6) if (hit(x, y) && hit(x + 8, y + 8)) return [r.left + x * r.width / o.cw, r.top + y * r.height / o.ch];
    void S; return null;
  }, want);
  for (const [name, list] of [['backdrop-masks', [['m1', '毛玻璃'], ['m2', '玻璃磚'], ['photo', '底下的照片']]], ['glass-multi', [['m1', '毛玻璃'], ['m2', '負片'], ['t1', '玻璃底下的文字'], ['t2', '玻璃上面的文字']]]]) for (const [id, label] of list) {
    const t = await open(`case=${name}`), at = await find(t, id); if (!at) { say(false, `${name}：找不到「${label}」`); await t.close(); continue; }
    await t.tap(...at); await t.touch('touchStart', [at]); await t.p.waitForTimeout(60);
    for (let i = 1; i <= 14; i++) { await t.touch('touchMove', [[at[0] + 3 * i, at[1] + 2 * i]]); await t.p.waitForTimeout(16); }
    await t.p.waitForTimeout(250); const held = await t.p.evaluate(() => window.__g.shot()), a = SHOT && await t.p.evaluate(() => window.__g.png());
    await t.touch('touchEnd', []); await t.p.waitForTimeout(500); const up = await t.p.evaluate(() => window.__g.diff());
    if (SHOT) for (const [k, v] of [['held', a], ['up', await t.p.evaluate(() => window.__g.png())]]) require('fs').writeFileSync(`${SHOT}/${name}-${id}-${k}.png`, Buffer.from(v.split(',')[1], 'base64'));
    const moved = await t.p.evaluate(id => { const S = window.__abaiCreativeProbe.state(); return id === 'photo' ? JSON.stringify(S.imageTransform) : JSON.stringify(S.objects.find(o => o.id === id)); }, id);
    const fresh = await t.p.evaluate(() => window.__g.fresh());
    say(up[0] <= 1 && fresh[1] <= 40 && !held.err && !held.cpu && !t.errs.length, `${name}｜拖${label}：按著＝放手（差最多 ${up[0]}、${up[1]} 點）；＝整張重算（差最多 ${fresh[0]}、${fresh[1]} 點）；只搬一塊 ${held.regions} 次、上傳 ${held.uploads}、沿用 ${held.reuses}${held.err}${t.errs[0] || ''}${moved ? '' : '？'}`);
    await t.close();
  }
  { const t = await open('case=backdrop-masks&video');
    const got = await t.p.evaluate(async () => {
      const q = window.__abaiCreativeProbe, { setVideoFrameOverride } = await import('/utils/videoSource.ts'), vid = q.state().imageState.img, out = [], raf = () => new Promise(r => setTimeout(r, 200));
      const o = q.state().objects, c = q.canvas(), f = q.offsets(), k = c.width / f.cw;
      for (const [i, col] of ['#ff0000', '#00c800', '#0000ff'].entries()) {
        const s = document.createElement('canvas'); s.width = 900; s.height = 675; const g = s.getContext('2d'); g.fillStyle = col; g.fillRect(0, 0, 900, 675);
        setVideoFrameOverride(vid, { tok: 1000 + i, src: s, w: 900, h: 675 }); q.paint(); await raf(); q.paint(); await raf();
        const t = document.createElement('canvas'); t.width = c.width; t.height = c.height; const tg = t.getContext('2d'); tg.drawImage(c, 0, 0);
        out.push(o.map(z => [...tg.getImageData(Math.round((f.ix + z.x + z.w / 2) * k), Math.round((f.iy + z.y + z.h / 2) * k), 1, 1).data].slice(0, 3)));
      }
      setVideoFrameOverride(vid, null); return { video: vid instanceof HTMLVideoElement, out, kinds: o.map(z => z.kind) };
    });
    const top = v => v.indexOf(Math.max(...v)), ok = got.video && got.kinds.every((_, i) => top(got.out[0][i]) === 0 && top(got.out[1][i]) === 1 && top(got.out[2][i]) === 2);
    say(ok, `影片當底：玻璃裡面跟著影片每一格變 ${JSON.stringify(got)}`); await t.close(); }
  await b.close(); console.log(bad ? `✗ 玻璃：${bad} 項沒過` : '玻璃：都過'); process.exit(bad ? 1 : 0);
})();
