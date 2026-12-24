/* 拼圖單張特效「從 0 往上拖」的頭幾格（12/25 實機：照片空了約 40 毫秒）。
   塞一個假的原生層（特效圖故意晚 LATE 毫秒才回報畫好），每一格看：網頁那層的照片格子是不是一直挖空、有沒有別的網頁疊層蓋上來、
   交給原生的資料有沒有少了照片。任何一格不對就算沒過。
   用法：BASE_URL=http://127.0.0.1:4322/ CHANNEL=chrome node tests/native-parity/scene/fx-start.cjs [特效 id…] */
const pw = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4322/', LATE = +(process.env.LATE || 80);
(async () => {
  const ids = process.argv.slice(2).length ? process.argv.slice(2) : ['softLight', 'fxExposureSpill', 'fxLowfi', 'fxVhs'];
  const b = await pw.chromium.launch(process.env.CHANNEL ? { channel: process.env.CHANNEL } : {}); let bad = 0;
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true }); p.on('pageerror', e => console.log('錯誤', e.message));
  await p.goto(`${BASE}creative-scene-parity.html?case=fx-plain&simple&plain&solo`);
  await p.waitForFunction(() => window.__abaiCreativeProbe?.canvas?.()?.width > 300, null, { timeout: 60000 }); await p.waitForTimeout(2500);
  const out = await p.evaluate(async ([ids, late]) => {
    const sleep = ms => new Promise(r => setTimeout(r, ms)), frame = () => new Promise(r => requestAnimationFrame(r)), fake = window.__abaiFakeLayer;
    const vis = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; }, click = e => e.click();
    const stage = () => document.querySelector('[data-creative-stage]'), res = [];
    const tab = document.querySelector('[data-creative-tab="objedit"]'); if (tab) { click(tab); await sleep(700); }
    const r = stage().getBoundingClientRect(), x = r.left + r.width * .25, y = r.top + r.height * .25, el = document.elementFromPoint(x, y);
    for (const t of ['pointerdown', 'pointerup']) el.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 5, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, button: 0, buttons: t === 'pointerdown' ? 1 : 0 }));
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: x, clientY: y })); await sleep(900);
    const fx = [...document.querySelectorAll('button')].filter(vis).find(e => (e.textContent || '').trim().endsWith('特效')); if (!fx) return { error: '找不到特效分頁' }; click(fx); await sleep(900);
    const plain = fake.update; fake.update = async o => { fake.log.push({ t: performance.now(), n: o.cells.length, fx: o.cells.map(c => c.optics ? 1 : 0).join('') }); const slow = o.cells.some(c => c.optics); if (!slow) return plain.call(fake, o); fake.mute = true; const v = await plain.call(fake, o); fake.mute = false; setTimeout(() => { fake.fire('placed', { generation: o.generation }); fake.fire('drawn', { generation: o.generation }); }, late); return v; };
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set, put = (s, v) => { setter.call(s, String(v)); s.dispatchEvent(new Event('input', { bubbles: true })); };
    const press = (s, on) => { if (!on) s.dispatchEvent(new Event('change', { bubbles: true })); s.dispatchEvent(new PointerEvent(on ? 'pointerdown' : 'pointerup', { bubbles: true, pointerType: 'touch' })); };
    /* 照片格子中間那一塊：每一層蓋在上面的畫布是不是透明 */
    const look = () => { const q = stage().getBoundingClientRect(), px = q.left + q.width * .25, py = q.top + q.height * .25, o = [];
      for (const c of document.querySelectorAll('canvas')) { const k = c.getBoundingClientRect(); if (!vis(c) || px < k.left || px > k.right || py < k.top || py > k.bottom) continue; const s = getComputedStyle(c); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) continue;
        const t = document.createElement('canvas'); t.width = t.height = 1; const g = t.getContext('2d'); g.drawImage(c, (px - k.left) * c.width / k.width, (py - k.top) * c.height / k.height, 1, 1, 0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; if (d[3]) o.push(`${c.className.slice(0, 20) || c.id || '畫布'}#${[...c.parentElement.children].indexOf(c)}:${[...d].join(',')}`); }
      return o; };
    for (const id of ids) {
      const card = [...document.querySelectorAll(`[data-fx-card="${id}"]`)].find(vis); if (!card) { res.push({ id, error: '找不到卡片' }); continue; }
      card.scrollIntoView({ block: 'nearest', inline: 'center' }); click(card); await sleep(900);
      const s = [...document.querySelectorAll('input[type=range]')].filter(vis).find(e => +e.min === 0 && +e.max === 100); if (!s) { res.push({ id, error: '沒有滑桿' }); continue; }
      press(s, true); put(s, 100); await frame(); press(s, false); await sleep(700); press(s, true); put(s, 0); await frame(); press(s, false); await sleep(900);
      fake.log = []; const rows = [], t0 = performance.now(); let why = ''; const go = { on: true };
      const watch = (async () => { while (go.on) { await frame(); rows.push([Math.round(performance.now() - t0), look(), window.__abaiLayerMode?.(window.__abaiCreativeProbe.canvas())]); } })();
      press(s, true); for (let i = 1; i <= 12; i++) { put(s, i); why += window.__abaiRecolourWhy ? `[${i}:${window.__abaiRecolourWhy}]` : ''; await frame(); } await sleep(160); go.on = false; await watch; press(s, false); await sleep(400);
      res.push({ id, why, cover: rows.filter(q => q[1].length).map(q => `${q[0]}ms ${q[1].join(' ')}`), modes: [...new Set(rows.map(q => q[2]))], sent: fake.log.map(q => `${Math.round(q.t - t0)}:${q.n}/${q.fx}`), n: rows.length });
    }
    return { res, shown: fake.sent };
  }, [ids, LATE]);
  if (out.error) { console.log('✗', out.error); bad++; }
  for (const r of out.res || []) { const ok = !r.error && !r.cover.length && !r.why; if (!ok) bad++; console.log(`${ok ? '✓' : '✗'} ${r.id}：${r.error || `看了 ${r.n} 格，網頁層蓋住照片 ${r.cover.length} 格，狀態 ${r.modes.join('/')}，送 ${r.sent.length} 次${r.why ? '，走了網頁那條 ' + r.why : ''}`}`); if (!ok && r.cover) console.log('   ', r.cover.slice(0, 6).join('\n    '), '\n    ', r.sent.slice(0, 14).join(' ')); }
  await b.close(); process.exit(bad ? 1 : 0);
})();
