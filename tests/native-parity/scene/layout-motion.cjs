/* 跨頁拼圖進出動畫頁：文字、圖形、佈局設定了進場動畫時，每一格跟上一格比不能突然整個消失或跳回（跟創意拼圖同一個問題）。
   用法：BASE_URL=http://127.0.0.1:4322/ CHANNEL=chrome node tests/native-parity/scene/layout-motion.cjs */
const pw = require('playwright'); const BASE = process.env.BASE_URL || 'http://127.0.0.1:4321/';
(async () => {
  let bad = 0; const say = (ok, t) => { if (!ok) bad++; console.log(`${ok ? '✓' : '✗'} ${t}`); };
  const b = await pw.chromium.launch(process.env.CHANNEL ? { channel: process.env.CHANNEL } : {});
  const p = await (await b.newContext({ viewport: { width: 430, height: 900 }, hasTouch: true })).newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(`${BASE}layout-tiled-qa.html?motion&float`); await p.waitForFunction(() => window.__abaiLayoutExportProbe, null, { timeout: 60000 }); await p.waitForTimeout(3000);
  const out = await p.evaluate(async () => {
    const sleep = ms => new Promise(r => setTimeout(r, ms)), res = [];
    const lay = () => document.querySelector('[data-layout-motion="l1"]');
    /* 看得到多少：佈局那層的透明度×大小；文字、圖形畫在場景畫布上 → 數有顏色的點 */
    const inks = () => { let n = 0; [document.querySelector('canvas[data-classic-scene]')].forEach(c => {   /* 第二張只有兩頁中間的細線 */ if (!c.width) return; const k = document.createElement('canvas'); k.width = 120; k.height = 120; const g = k.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, 120, 120); const d = g.getImageData(0, 0, 120, 120).data; for (let i = 3; i < d.length; i += 4) n += d[i] / 255; }); return n; };
    const layA = () => { const e = lay(); if (!e) return -1; const m = /scale\(([-\d.]+)/.exec(e.style.transform || ''); return +(e.style.opacity || 1) * (m ? Math.abs(+m[1]) : 1); };
    const LABEL = { motion: '動畫', ratio: '比例' }, find = t => document.querySelector(`button[aria-label="${LABEL[t]}"]`) || [...document.querySelectorAll('button')].find(e => e.textContent.trim() === LABEL[t]);
    if (!find('motion')) return { missing: 'motion' };
    for (const [id, label] of [['motion', '進入'], ['ratio', '離開'], ['motion', '再進入'], ['ratio', '再離開']]) {
      const seen = []; let on = true; const t0 = performance.now(), f = () => { seen.push([performance.now() - t0, layA(), inks()]); if (on) requestAnimationFrame(f); }; f();
      find(id).click(); await sleep(id === 'motion' ? 760 : 1100); on = false;   // 進場動畫播到一半就離開
      const r = { label, frames: seen.length };
      for (const [i, k] of [[1, 'layout'], [2, 'scene']]) { let w = 0, at = 0, lo = 1e9, hi = -1e9; seen.forEach((s, j) => { lo = Math.min(lo, s[i]); hi = Math.max(hi, s[i]); if (j && Math.abs(s[i] - seen[j - 1][i]) > w) { w = Math.abs(s[i] - seen[j - 1][i]); at = Math.round(s[0]); } }); r[k] = { worst: +w.toFixed(2), at, range: +(hi - lo).toFixed(2) }; }
      res.push(r);
    }
    return { res };
  });
  if (!out.res) { console.log(JSON.stringify(out)); bad++; }
  for (const r of out.res ?? []) for (const [k, n] of [['layout', '佈局'], ['scene', '文字與圖形']]) say(r[k].range > .05 && r[k].worst < r[k].range * .4, `${r.label}｜${n}：變化最大的一格 ${r[k].worst}（${r[k].at}ms），總變化 ${r[k].range}（${r.frames} 格）`);
  if (errs.length) { bad++; console.log(errs[0]); }
  await b.close(); console.log(bad ? `跨頁進出動畫頁：${bad} 項沒過` : '跨頁進出動畫頁：都過'); process.exit(bad ? 1 : 0);
})();
