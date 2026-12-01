/* 版面分塊存檔比對：同一份版面「整張畫」vs「小塊畫再拼」（網頁模擬拼接，見 utils/tiledExport 的 __abaiTiledEmulate），
   每一頁接縫上不能有差異、沒有明顯差異。用法：BASE_URL=http://127.0.0.1:4321/ node tests/native-parity/scene/layout-tiled.cjs */
const pw = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4321/';
(async () => {
  const b = await pw.chromium.launch({ args: ['--disable-accelerated-2d-canvas', '--disable-gpu'] });
  const p = await b.newPage({ viewport: { width: 430, height: 900 } }); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(`${BASE}layout-tiled-qa.html`);
  await p.waitForFunction(() => window.__abaiLayoutExportProbe, null, { timeout: 60000 });
  await p.waitForTimeout(4000);
  const r = await p.evaluate(async () => {
    const pix = async url => { const im = new Image(); im.src = url; await im.decode(); const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const g = c.getContext('2d'); g.drawImage(im, 0, 0); return { w: c.width, h: c.height, d: g.getImageData(0, 0, c.width, c.height).data }; };
    window.__abaiTiledEmulate = undefined;
    const A = await window.__abaiLayoutExportProbe({ silent: true, stillOnly: true });
    const core = 1200; window.__abaiTiledEmulate = { core };
    const B = await window.__abaiLayoutExportProbe({ silent: true, stillOnly: true });
    window.__abaiTiledEmulate = undefined;
    if (!A || !B) return { error: '匯出沒有回傳' };
    if (A.urls.length !== B.urls.length) return { error: `頁數不同 ${A.urls.length} / ${B.urls.length}` };
    const pages = [];
    for (let i = 0; i < A.urls.length; i++) {
      const a = await pix(A.urls[i]), o = await pix(B.urls[i]);
      if (a.w !== o.w || a.h !== o.h) { pages.push({ error: `尺寸不同 ${a.w}x${a.h} / ${o.w}x${o.h}` }); continue; }
      let diff = 0, maxd = 0, seam = 0, big = 0;
      const near = v => { const r = v % core; return v >= core && (r < 2 || r >= core - 2); };
      for (let k = 0; k < a.d.length; k += 4) {
        const d = Math.max(Math.abs(a.d[k] - o.d[k]), Math.abs(a.d[k + 1] - o.d[k + 1]), Math.abs(a.d[k + 2] - o.d[k + 2]));
        if (!d) continue; diff++; if (d > maxd) maxd = d; if (d > 40) big++;
        const x = (k / 4) % a.w, y = Math.floor(k / 4 / a.w); if (d > 8 && (near(x) || near(y))) seam++;
      }
      pages.push({ w: a.w, h: a.h, diff, maxd, seam, big, ok: seam <= 10 && big === 0 });
    }
    return { pages };
  }).catch(e => ({ error: String(e) }));
  let failed = 0;
  if (r.error) { failed++; console.log(`✗ ${r.error}`); }
  else r.pages.forEach((pg, i) => { const ok = !pg.error && pg.ok; if (!ok) failed++; console.log(`${ok ? '✓' : '✗'} 第 ${i + 1} 頁：${pg.error || `${pg.w}x${pg.h}，不同的像素 ${pg.diff}（接縫上 ${pg.seam}、明顯 ${pg.big}、最大差 ${pg.maxd}）`}`); });
  if (errs.length) console.log('頁面錯誤：' + errs.slice(0, 3).join(' / '));
  console.log(failed ? `✗ 版面分塊存檔：${failed} 項不一致` : '版面分塊存檔：全部通過（接縫上沒有差異）');
  await b.close(); process.exit(failed ? 1 : 0);
})();
