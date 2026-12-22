/* 網頁那條存檔（原生存不了時的備援）：「全部照片」的濾鏡、特效只套在照片那幾格，底色、空格子一個像素都不動（跟預覽、原生存檔一樣）；
   分塊存出來跟整張存的一樣。做法：四格裡拿掉一張照片（那一格只剩底色），有／沒有整體設定各存一張來比。
   用法：BASE_URL=http://127.0.0.1:4321/ CHANNEL=chrome node tests/native-parity/scene/export-frame.cjs */
const pw = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4321/';
const CASES = { 濾鏡調節: { exposure: 25, tint: 20 }, 映像管: { fxCrt: 60 }, 柔光: { soft: 60, softThreshold: 80, softRadius: 100 }, '柔光（大圖，一條一條套）': { soft: 60, softThreshold: 80, softRadius: 100, big: 1 }, 噪點: { colorNoise: 60 }, 暗角: { vignette: 60 } };
(async () => {
  const b = await pw.chromium.launch(process.env.CHANNEL ? { channel: process.env.CHANNEL } : { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  let bad = 0;
  const one = async ([name, { big, ...fx }]) => {
    const p = await b.newPage({ viewport: { width: 430, height: 900 }, deviceScaleFactor: 1 }), errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(`${BASE}creative-scene-parity.html?case=fx-all-soft&simple&plain`);
    await p.waitForFunction(() => window.__abaiCreativeProbe?.canvas?.()?.width > 300 && window.__abaiCreativeProbe.state().photoRegion?.photos.length === 4, null, { timeout: 60000 });
    await p.waitForTimeout(1500);
    const r = await p.evaluate(async ([fx, big]) => {
      const probe = window.__abaiCreativeProbe, wait = ms => new Promise(f => setTimeout(f, ms)), data = c => c.getContext('2d').getImageData(0, 0, c.width, c.height);
      const photos = probe.state().photoRegion.photos.map((q, i) => i === 2 ? { ...q, src: '' } : { ...q, fx: undefined });
      const st = probe.state(), scale = 1200 / Math.max(st.imageState.baseW, st.imageState.baseH);
      if (big) window.__abaiExportFxWork = 200000;
      probe.patchRegion({ photos, globalFx: undefined }); await wait(400); const plain = data(probe.render(scale));
      probe.patchRegion({ photos, globalFx: fx }); await wait(900); const whole = probe.render(scale), full = data(whole), W = full.width, H = full.height;
      let out = 0, max = 0, inside = 0, n = 0;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, d = Math.max(Math.abs(plain.data[i] - full.data[i]), Math.abs(plain.data[i + 1] - full.data[i + 1]), Math.abs(plain.data[i + 2] - full.data[i + 2])); const empty = x < W / 2 - 1 && y > H / 2 + 1; if (empty) { if (d) { out++; max = Math.max(max, d); } } else if (x > W / 2 + 1 || y < H / 2 - 1) { n++; if (d > 1) inside++; } }
      /* 分塊：只有顏色時網頁才會一塊一塊存 */
      let tile = -1;
      if (Object.keys(fx).every(k => ['exposure', 'tint'].includes(k))) { const win = { x: Math.round(W * .3), y: Math.round(H * .35), w: Math.round(W * .5), h: Math.round(H * .4) }, t = data(probe.renderTile(scale, win)); tile = 0; for (let y = 0; y < win.h; y++) for (let x = 0; x < win.w; x++) for (let k = 0; k < 3; k++) tile = Math.max(tile, Math.abs(t.data[(y * win.w + x) * 4 + k] - full.data[((y + win.y) * W + x + win.x) * 4 + k])); }
      return { W, H, out, max, changed: inside / n, tile };
    }, [fx, !!big]).catch(e => ({ error: String(e).slice(0, 200) }));
    const ok = !r.error && !errs.length && r.out === 0 && r.changed > .3 && r.tile <= 2; if (!ok) bad++;
    console.log(`${ok ? '✓' : '✗'} ${name}：` + (r.error || `${r.W}x${r.H}，沒有照片的那格變了 ${r.out} 個像素${r.out ? `（最多差 ${r.max}）` : ''}，照片裡變了 ${(r.changed * 100).toFixed(0)}%${r.tile >= 0 ? `，分塊跟整張最多差 ${r.tile}` : ''}`) + (errs[0] ? `，錯誤 ${errs[0]}` : ''));
    await p.close();
  };
  const all = Object.entries(CASES); await Promise.all([0, 1, 2].map(async i => { for (let k = i; k < all.length; k += 3) await one(all[k]); }));
  await b.close(); console.log(bad ? `✗ 網頁存檔的整體設定：${bad} 組不對` : '網頁存檔的整體設定：都只套在照片上'); process.exit(bad ? 1 : 0);
})();
