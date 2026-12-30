/* 靜止不動的物件貼小圖（省時間），正在拖、選中的物件直接畫。用手指真的點選、拖動、放手、取消選取，每一步前後畫面都要一樣，
   不然選取、放手的那一格會抖一下。（面板上每一種圖形的比對在 tests/webkit/still-objects.sh，用跟 iPhone 同一個核心）
   用法：BASE_URL=http://127.0.0.1:4321/ CHANNEL=chrome node tests/native-parity/scene/still.cjs */
const pw = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4321/';
(async () => {
  let bad = 0; const say = (ok, t) => { if (!ok) bad++; console.log(`${ok ? '✓' : '✗'} ${t}`); };
  const b = await pw.chromium.launch(process.env.CHANNEL ? { channel: process.env.CHANNEL } : {});
  const open = async q => {
    const ctx = await b.newContext({ viewport: { width: 430, height: 900 }, deviceScaleFactor: 2, hasTouch: true }), p = await ctx.newPage(), errs = [];
    p.on('pageerror', e => errs.push((e.stack || e.message).split('\n').slice(0, 2).join(' | ')));
    await p.goto(`${BASE}creative-scene-parity.html?${q}`);
    await p.waitForFunction(() => window.__abaiCreativeProbe && +document.querySelector('[data-creative-stage] canvas')?.getAttribute('width') > 300, null, { timeout: 60000 });
    await p.waitForTimeout(2200);
    await p.evaluate(() => {
      const q = window.__abaiCreativeProbe, shots = {};
      /* 先複製一份再讀：直接一直讀主畫布，瀏覽器會把它改成 CPU 畫，比出來的是假的差異 */
      const px = () => { const c = q.canvas(), t = document.createElement('canvas'); t.width = c.width; t.height = c.height; const g = t.getContext('2d', { willReadFrequently: true, colorSpace: c.getContext('2d').getContextAttributes().colorSpace }); g.drawImage(c, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; };
      window.__s = { shot: k => { shots[k] = px(); }, diff: (a, z, box) => { const A = shots[a], B = shots[z], W = q.canvas().width; if (A.length !== B.length) return [999, 0]; let m = 0, n = 0; const [l, t, r, d] = box || [0, 0, W, A.length / 4 / W]; for (let y = Math.max(0, t | 0); y < Math.min(d, A.length / 4 / W); y++) for (let i = (y * W + Math.max(0, l | 0)) * 4, e = (y * W + Math.min(W, Math.ceil(r))) * 4; i < e; i++) { const v = Math.abs(A[i] - B[i]); if (v > m) m = v; if (v > 2) n++; } return [m, n]; } };
    });
    const cdp = await ctx.newCDPSession(p);
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i + 1, radiusX: 5, radiusY: 5 })) });
    return { p, errs, touch, close: () => ctx.close() };
  };
  for (const [name, id] of [['every-object', 'e2'], ['every-object', 'e10'], ['every-object', 'e14'], ['solo-full-multi', null], ['multi-photo', null]]) {
    const t = await open(`case=${name}`), at = await t.p.evaluate(id => { const q = window.__abaiCreativeProbe, o = q.offsets(), r = q.canvas().getBoundingClientRect(); for (const z of q.state().objects) { if (id && z.id !== id) continue; let best = null; for (let y = 8; y < o.ch - 8; y += 4) for (let x = 8; x < o.cw - 8; x += 4) if (q.hit(x, y).obj?.id === z.id) { const d = Math.hypot(x - o.ix - z.x - z.w / 2, y - o.iy - z.y - z.h / 2); if (!best || d < best[2]) best = [r.left + x * r.width / o.cw, r.top + y * r.height / o.ch, d, z.id]; } if (best) return best; } return null; }, id);
    if (!at) { say(true, `${name}：這個作品沒有可以點的物件，略過`); await t.close(); continue; }
    const shot = k => t.p.evaluate(k => window.__s.shot(k), k), diff = (a, z) => t.p.evaluate(([a, z]) => window.__s.diff(a, z), [a, z]);
    const tap = async (x, y) => { await t.touch('touchStart', [[x, y]]); await t.p.waitForTimeout(40); await t.touch('touchEnd', []); await t.p.waitForTimeout(700); };
    await shot('原本'); await tap(at[0], at[1]); await shot('選中'); const sel = await diff('原本', '選中');
    await t.touch('touchStart', [[at[0], at[1]]]); await t.p.waitForTimeout(60); for (let i = 1; i <= 12; i++) { await t.touch('touchMove', [[at[0] + 2 * i, at[1] + 1.5 * i]]); await t.p.waitForTimeout(16); }
    await t.p.waitForTimeout(250); await shot('按著'); await t.touch('touchEnd', []); await t.p.waitForTimeout(120); await shot('剛放手'); await t.p.waitForTimeout(900); await shot('放手一秒'); const up = await diff('按著', '剛放手'), rest = await diff('按著', '放手一秒');
    await tap(5, 200); await shot('取消'); const off = await diff('放手一秒', '取消');
    say(sel[0] <= 2 && up[0] <= 1 && rest[0] <= 1 && off[0] <= 2 && !t.errs.length, `${name}｜${at[3]}：點選前後 ${sel}、按著＝剛放手 ${up}、＝放手一秒 ${rest}、取消選取 ${off}${t.errs[0] || ''}`); await t.close();
  }
  await b.close(); console.log(bad ? `✗ 靜止小圖：${bad} 項沒過` : '靜止小圖：都過'); process.exit(bad ? 1 : 0);
})();
