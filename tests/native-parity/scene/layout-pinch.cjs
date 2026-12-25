/* 跨頁拼圖整頁放大縮小：手指在動時不能一口氣補畫一大張（第六十輪改成分條畫）、每一格都要有東西顯示而且只顯示一張清晰的、
   停手那一刻和最清楚時差多少、停住後有沒有變到最清楚、用不到的畫布有沒有放掉。
   用法：BASE_URL=http://127.0.0.1:4322/ CHANNEL=chrome node tests/native-parity/scene/layout-pinch.cjs
   SHOTS=<資料夾>：每一段停好之後存一張截圖（拿來跟舊版逐點比） */
const pw = require('playwright'), fs = require('fs'), path = require('path'); const BASE = process.env.BASE_URL || 'http://127.0.0.1:4321/', SHOTS = process.env.SHOTS;
const STEPS = [   // [名稱, 兩指距離起, 迄, 格數, 手指中心移動多少（點）, 最多補畫幾次大張]
  ['放大 2 倍', 40, 80, 20, 0], ['再放大 1.5 倍', 60, 90, 20, 0], ['縮回一半', 90, 45, 20, 0], ['很快放大', 45, 100, 6, 0], ['縮到底', 110, 30, 14, 0], ['邊放大邊移動', 40, 100, 24, 60], ['來回', 60, 75, 10, 0], ['來回縮', 75, 58, 10, -20], ['縮回原樣', 100, 40, 16, 0]];
(async () => {
  let bad = 0; const say = (ok, t) => { if (!ok) bad++; console.log(`${ok ? '✓' : '✗'} ${t}`); };
  const b = await pw[process.env.ENGINE || 'chromium'].launch(process.env.CHANNEL ? { channel: process.env.CHANNEL } : {});
  /* 手機上照片常常比頁面大，底圖只畫得下 1 倍密度（手勢中要補畫的就是這種）；電腦用 4 倍螢幕重現同樣條件 */
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: +(process.env.DPR || 4), hasTouch: true, isMobile: true })).newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(`${BASE}layout-tiled-qa.html`); await p.waitForSelector('[data-page-id]', { timeout: 60000 }); await p.waitForTimeout(4000);
  /* 清晰度：畫面中央一塊，相鄰像素差的平均 */
  const sharp = async () => { const r = await p.evaluate(() => { const q = document.querySelector('[data-page-id]').getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2 }; });
    const png = (await p.screenshot({ clip: { x: Math.min(210, Math.max(0, r.x - 90)), y: Math.min(660, Math.max(0, r.y - 90)), width: 180, height: 180 }, animations: 'allow' })).toString('base64');
    return p.evaluate(async u => { const i = new Image(); i.src = 'data:image/png;base64,' + u; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let s = 0, n = 0; for (let y = 0; y < c.height; y++) for (let x = 1; x < c.width; x++) { const k = (y * c.width + x) * 4; s += Math.abs(d[k + 1] - d[k - 3]); n++; } return s / n; }, png); };
  const probe = () => p.evaluate(() => { window.__layers = () => [...document.querySelectorAll('[data-layout-photo-clip]')].map(h => { const cs = [...h.querySelectorAll('canvas')], on = c => c.style.display !== 'none' && c.style.visibility !== 'hidden' && c.width > 1;
    const bases = cs.filter(c => c.hasAttribute('data-layout-base')), rest = cs.filter(c => !bases.includes(c) && !c.style.zIndex.startsWith('9')); const q = h.getBoundingClientRect(), seen = q.right > 1 && q.left < innerWidth - 1 && q.bottom > 1 && q.top < innerHeight - 1;   // 捲到畫面外的那一頁本來就不標
      return { seen, base: bases.some(on), bases: bases.filter(on).length, baseKept: bases.filter(c => c.width > 1).length, detail: rest.filter(on).length, unpainted: rest.filter(c => on(c) && c.dataset.seamPainted !== '1').length, marked: cs.filter(c => c.hasAttribute('data-layout-photo-surface')).length, px: rest.map(c => c.width * c.height) }; }); });
  await probe(); let at = 0;
  for (const [label, from, to, n, move] of STEPS) {
    const film = process.env.FILM; if (film) { fs.mkdirSync(film, { recursive: true }); at++; let k = 0;   // 逐格：每動一格就截一張（跟舊版同一格比，看有沒有閃、錯位、空一塊）
      const spot = await p.evaluate(() => { const q = document.querySelector('[data-page-id]').getBoundingClientRect(); return [Math.min(300, Math.max(90, q.left + q.width / 2)), Math.min(600, Math.max(200, q.top + q.height / 2))]; });
      const send = (type, d, mx) => p.evaluate(async ([type, x, y, d, mx, first]) => { if (first) window.__tg = document.elementFromPoint(x, y); const g = window.__tg, T = (id, px) => new Touch({ identifier: id, target: g, clientX: px, clientY: y, pageX: px, pageY: y, radiusX: 2, radiusY: 2, force: 1 }), a = type === 'touchend' ? [] : [T(1, x - d + mx), T(2, x + d + mx)]; if (first) g.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [a[0]], targetTouches: [a[0]], changedTouches: [a[0]] })); g.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: a, targetTouches: a, changedTouches: a })); await new Promise(f => requestAnimationFrame(f)); }, [type, spot[0], spot[1], d, mx, type === 'touchstart']);
      await send('touchstart', from, 0);
      for (let i = 1; i <= n; i++) { await send('touchmove', from + (to - from) * i / n, move * i / n); await p.screenshot({ path: path.join(film, `${at}-${String(++k).padStart(2, '0')}.png`), animations: 'allow' }); }
      await send('touchend', 0, 0); await p.waitForTimeout(1500); continue; }
    const r = await p.evaluate(async ([from, to, n, move]) => {
      const page = document.querySelector('[data-page-id]'), q = page.getBoundingClientRect(), cx = Math.min(300, Math.max(90, q.left + q.width / 2)), cy = Math.min(600, Math.max(200, q.top + q.height / 2)), target = document.elementFromPoint(cx, cy) || page;
      const raf = () => new Promise(f => requestAnimationFrame(f)), T = (id, x, y) => new Touch({ identifier: id, target, clientX: x, clientY: y, pageX: x, pageY: y, radiusX: 2, radiusY: 2, force: 1 });
      const fire = (t, pts) => { const a = pts.map((v, i) => T(i + 1, v[0], v[1])); target.dispatchEvent(new TouchEvent(t, { bubbles: true, cancelable: true, touches: a, targetTouches: a, changedTouches: a })); };
      window.__fire = fire; window.__abaiFilmLog = []; const w0 = q.width; let empty = 0, twice = 0, raw = 0, marks = 0, worst = 0, last = performance.now();
      const look = () => { for (const l of window.__layers()) { if (!l.base && !l.detail) empty++; if (l.detail > 1 || l.bases > 1) twice++; if (l.unpainted) raw++; if (l.marked > 1 || l.seen && !l.marked) marks++; } };
      fire('touchstart', [[cx - from, cy]]); fire('touchstart', [[cx - from, cy], [cx + from, cy]]); await raf();
      for (let i = 1; i <= n; i++) { const d = from + (to - from) * i / n, mx = move * i / n; fire('touchmove', [[cx - d + mx, cy], [cx + d + mx, cy]]); await raf(); const t = performance.now(); worst = Math.max(worst, t - last); last = t; look(); }
      const ev = window.__abaiFilmLog.slice(), of = k => ev.filter(e => e.ev === k);
      return { big: of('lay').filter(e => e.px > 1e6).map(e => (e.px / 1e6).toFixed(1)), base: of('base').length, strip: of('strip').length, swap: of('swap').length, zoom: page.getBoundingClientRect().width / w0, empty, twice, raw, marks, worst };
    }, [from, to, n, move]);
    const now = await sharp(); await p.evaluate(() => { window.__abaiFilmLog = []; }); await p.waitForTimeout(2000); const held = await sharp();
    const hold = await p.evaluate(() => { const l = window.__layers(); const ev = window.__abaiFilmLog; return { big: ev.filter(e => (e.ev === 'lay' || e.ev === 'base') && e.px > 1e6).map(e => `${e.ev}${(e.px / 1e6).toFixed(1)}`), strip: ev.filter(e => e.ev === 'strip').length, swaps: ev.filter(e => e.ev === 'swap' || e.ev === 'baseSwap').length, empty: l.filter(x => !x.base && !x.detail).length, twice: l.filter(x => x.detail > 1 || x.bases > 1).length, spare: l.map(x => Math.max(x.px.filter(n => n > 1).length, x.baseKept)) }; });
    await p.evaluate(() => window.__fire('touchend', [])); await p.waitForTimeout(1500); const after = await sharp();
    if (process.env.STATE) console.log('   狀態 ' + JSON.stringify(await p.evaluate(() => [...document.querySelectorAll('[data-layout-photo-clip]')].map(h => { const q = h.getBoundingClientRect(); return { x: +q.left.toFixed(2), w: +q.width.toFixed(2), z: +(q.width / parseFloat(h.style.width)).toFixed(4), layers: [...h.querySelectorAll('canvas')].filter(c => c.width > 1).map(c => `${c.hasAttribute('data-layout-base') ? '底' : '清'}${c.style.display}/${c.style.visibility || '-'} ${c.width}x${c.height} 密度${(c.width / (parseFloat(c.style.width) || 1) / (+(/matrix\(([^,]+)/.exec(c.style.transform) || [0, 1])[1]) / (q.width / parseFloat(h.style.width)) / devicePixelRatio).toFixed(3)}`) }; }))));
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, `${++at}.png`), animations: 'allow' }); }
    console.log(`  ${label}：頁面 ${r.zoom.toFixed(2)} 倍；手指在動時 一口氣補畫大張 ${r.big.length} 次（${r.big.join('、')}）、分條 ${r.strip} 條、換上 ${r.swap} 次、底圖 ${r.base} 次、最慢一格 ${r.worst.toFixed(0)}ms；停手那一刻是最清楚的 ${(now / after * 100).toFixed(0)}%`);
    say(Math.abs(r.zoom - 1) > .05, `${label}：真的有縮放`); say(!r.big.length || !!process.env.OLD, `${label}：手指在動時沒有一口氣補畫大張`);
    say(!r.empty && !r.twice && !r.raw && !r.marks, `${label}：每一格都有畫面、清晰的只有一張（空的 ${r.empty}、兩張一起 ${r.twice}、沒畫好就拿出來 ${r.raw}、標記不對 ${r.marks}）`);
    say(!hold.empty && !hold.twice && hold.spare.every(n => n <= 1), `${label}：停好之後只留一張清晰的（各佈局 ${hold.spare.join('、')} 張）`);
    say(!hold.big.length || !!process.env.OLD, `${label}：停手後變清楚也是分條畫（分條 ${hold.strip} 條、換上 ${hold.swaps} 次；一口氣畫的：${hold.big.join('、') || '沒有'}）`);
    say(now / after >= .97 && now / after < 1.03, `${label}：手指剛停那一刻就跟最清楚時一樣（${(now / after * 100).toFixed(0)}%）`);   // 第六十四輪：縮放時每一格直接用原照片畫
    say(held / after > .97 && held / after < 1.03, `${label}：按著停住跟放手一樣清楚（${(held / after * 100).toFixed(0)}%）`);
  }
  if (errs.length) { bad++; console.log(errs[0]); }
  await b.close(); console.log(bad ? `跨頁整頁放大：${bad} 項沒過` : '跨頁整頁放大：都過'); process.exit(bad ? 1 : 0);
})();
