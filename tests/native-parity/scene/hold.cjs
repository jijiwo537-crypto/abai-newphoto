/* 長按照片互換：照片上面疊著圖案、文字、外框時也拿得起來；已經選中的圖案長按再拖是拖圖案，不會變成拿起照片；全程沒有程式錯誤。
   用法：BASE_URL=http://127.0.0.1:4321/ CHANNEL=chrome node tests/native-parity/scene/hold.cjs */
const pw = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4321/';
(async () => {
  let bad = 0; const say = (ok, t) => { if (!ok) bad++; console.log(`${ok ? '✓' : '✗'} ${t}`); };
  const b = await pw.chromium.launch(process.env.CHANNEL ? { channel: process.env.CHANNEL } : {});
  const open = async name => {
    const ctx = await b.newContext({ viewport: { width: 430, height: 900 }, deviceScaleFactor: 1, hasTouch: true }), p = await ctx.newPage(), errs = [];
    p.on('pageerror', e => errs.push((e.stack || e.message).split('\n').slice(0, 3).join(' | ')));
    await p.goto(`${BASE}creative-scene-parity.html?case=${name}`);
    await p.waitForFunction(() => window.__abaiCreativeProbe && +document.querySelector('[data-creative-stage] canvas')?.getAttribute('width') > 300, null, { timeout: 60000 });
    await p.waitForTimeout(2500);
    const cdp = await ctx.newCDPSession(p);
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i + 1, radiusX: 5, radiusY: 5 })) });
    /* 照片上、壓在某種東西上面的一點（螢幕座標）＋那一點底下是哪一格照片 */
    const find = kind => p.evaluate(kind => {
      const q = window.__abaiCreativeProbe, o = q.offsets(), r = q.canvas().getBoundingClientRect(), sx = r.width / o.cw, sy = r.height / o.ch;
      for (let y = o.iy + 12; y < o.iy + o.ih - 12; y += 4) for (let x = o.ix + 12; x < o.ix + o.iw - 12; x += 4) {
        const { hole, obj } = q.hit(x, y);
        if (kind === 'hole' ? hole && !obj : kind === 'text' ? obj?.type === 'text' : !hole && !obj) return { x: r.left + x * sx, y: r.top + y * sy, hole };
      }
      return null;
    }, kind);
    const thumb = () => p.evaluate(() => !!document.querySelector('[data-swap-lift]:not([data-ending])'));
    return { p, errs, touch, find, thumb, close: () => ctx.close() };
  };
  for (const [name, kind, label] of [['solo-left-multi', 'plain', '沒有東西擋著'], ['solo-left-multi', 'hole', '壓在沒選中的圖案上'], ['solo-top-below', 'text', '壓在沒選中的文字上']]) {
    const t = await open(name), at = await t.find(kind);
    if (!at) { say(false, `${name}：找不到「${label}」的位置`); await t.close(); continue; }
    await t.touch('touchStart', [[at.x, at.y]]); await t.p.waitForTimeout(150); const early = await t.thumb();
    await t.p.waitForTimeout(400); const up = await t.thumb();
    await t.touch('touchEnd', []); await t.p.waitForTimeout(300); const after = await t.thumb();
    say(!early && up && !after && !t.errs.length, `${name}｜長按照片（${label}）：0.15 秒還沒拿起、0.55 秒拿起來了、放手就收掉${t.errs.length ? '｜程式錯誤 ' + t.errs[0] : ''}`);
    await t.close();
  }
  { /* 先點選圖案，再按住 0.5 秒才拖：動的要是圖案 */
    const t = await open('solo-left-multi'), at = await t.find('hole');
    const holeAt = id => t.p.evaluate(id => { const h = window.__abaiCreativeProbe.state().holes.find(z => z.id === id); return { x: h.x, y: h.y }; }, id);
    await t.touch('touchStart', [[at.x, at.y]]); await t.p.waitForTimeout(40); await t.touch('touchEnd', []); await t.p.waitForTimeout(400);
    const h0 = await holeAt(at.hole);
    await t.touch('touchStart', [[at.x, at.y]]); await t.p.waitForTimeout(520); const up = await t.thumb();
    for (let i = 1; i <= 10; i++) { await t.touch('touchMove', [[at.x + 3 * i, at.y + 2 * i]]); await t.p.waitForTimeout(16); }
    await t.touch('touchEnd', []); await t.p.waitForTimeout(300); const h1 = await holeAt(at.hole);
    say(!up && Math.hypot(h1.x - h0.x, h1.y - h0.y) > 10 && !t.errs.length, `solo-left-multi｜已選中的圖案按住 0.5 秒再拖：圖案移動 ${Math.hypot(h1.x - h0.x, h1.y - h0.y).toFixed(0)}、沒有拿起照片${t.errs.length ? '｜程式錯誤 ' + t.errs[0] : ''}`);
    await t.close();
  }
  { /* 剛按下去主執行緒就卡住 0.45 秒（手機忙的時候），這段時間手指已經開始拖：要當成拖照片，不能變成拿起照片 */
    const t = await open('solo-left-multi'), at = await t.find('plain');
    const lifted = await t.p.evaluate(({ x, y }) => new Promise(done => {
      const el = document.elementFromPoint(x, y), pe = (type, px, py) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: px, clientY: py, pointerType: 'touch', pointerId: 71, isPrimary: true, buttons: type === 'pointerup' ? 0 : 1 }));
      let seen = false; const look = () => { seen = seen || !!document.querySelector('[data-swap-lift]:not([data-ending])'); };
      pe('pointerdown', x, y); const t0 = performance.now(); while (performance.now() - t0 < 450);   // 卡住
      setTimeout(() => { let i = 0; const step = () => { look(); if (++i <= 14) { pe('pointermove', x + 15 + 3 * i, y + 10 + 2 * i); requestAnimationFrame(step); } else setTimeout(() => { look(); pe('pointerup', x + 57, y + 38); setTimeout(() => done(seen), 300); }, 250); }; step(); }, 0);
    }), at);
    say(!lifted && !t.errs.length, `solo-left-multi｜按下去剛好卡住 0.45 秒、手指在拖：${lifted ? '卻拿起了照片' : '沒有誤認成長按'}${t.errs.length ? '｜程式錯誤 ' + t.errs[0] : ''}`);
    await t.close();
  }
  await b.close(); console.log(bad ? `✗ 長按照片：${bad} 項沒過` : '長按照片：都過'); process.exit(bad ? 1 : 0);
})();
