/* 創意拼圖進出動畫頁：每一格「看得到的上層物件」跟上一格比，不能有一格突然整個換掉（使用者：上方的東西會閃一下）。
   瀏覽器裡用假的原生層：由原生顯示的那幾格，看到的就是網頁最後交出去的靜止圖。
   用法：BASE_URL=http://127.0.0.1:4322/ CHANNEL=chrome node tests/native-parity/scene/motion.cjs [作品…]　（NOSLIDE=1 走沒有原生過場的那條路） */
const pw = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4321/', NOSLIDE = !!process.env.NOSLIDE;
const CASES = process.argv.slice(2).length ? process.argv.slice(2) : ['solo-left-multi', 'solo-top-below'];
(async () => {
  let bad = 0; const say = (ok, t) => { if (!ok) bad++; console.log(`${ok ? '✓' : '✗'} ${t}`); };
  const b = await pw.chromium.launch(process.env.CHANNEL ? { channel: process.env.CHANNEL } : {});
  for (const name of CASES) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 760 }, deviceScaleFactor: 1, hasTouch: true }), p = await ctx.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.route('**/utils/nativeImage.ts*', async r => { const f = await r.fetch(); const t = (await f.text()).replace(/if \(!p\)\s*throw new Error\([^)]*\);/, () => "if (!p) { await new Promise(r => setTimeout(r, 60)); return '/fake/overlay' + Math.random() + '.png'; }"); await r.fulfill({ response: f, body: t }); });
    await p.goto(`${BASE}creative-scene-parity.html?case=${name}&solo`);
    await p.waitForFunction(() => window.__abaiSoloReady && window.__abaiCreativeProbe, null, { timeout: 60000 });
    await p.waitForFunction(() => window.__abaiSoloReady(), null, { timeout: 60000, polling: 200 }); await p.waitForTimeout(1500);
    const out = await p.evaluate(async noSlide => {
      const q = window.__abaiCreativeProbe, fake = window.__abaiFake, sleep = ms => new Promise(r => setTimeout(r, ms)), N = 72;
      const end = why => { const s = fake.slide; fake.slide = null; fake.fire('slideEnd', { id: s.id, why }); };
      const run = () => { fake.slide.begin = performance.now(); setTimeout(() => { if (fake.slide) end(''); }, fake.slide.dur); };
      if (!noSlide) { fake.overlayShow = async o => { fake.shown = o.on; if (o.on && fake.slide && !fake.slide.begin) run(); }; fake.overlay = async () => ({ ok: !(fake.slide && fake.slide.begin) }); }
      fake.fitCancel = async () => { if (fake.slide) end('cancel'); };
      const up = fake.update; fake.update = async o => { if (o.slide) { fake.slide = { ...o.slide }; if (fake.shown) run(); } return up(o); };
      const cv = () => q.canvas(), small = document.createElement('canvas'); small.width = small.height = N; const g = small.getContext('2d', { willReadFrequently: true });
      const shot = () => { g.globalCompositeOperation = 'copy'; g.drawImage(cv(), 0, 0, N, N); return g.getImageData(0, 0, N, N).data; };   // 含透明度：照片的洞也算
      const diff = (a, c) => { let s = 0; for (let i = 0; i < a.length; i += 4) { const x = a[i + 3], y = c[i + 3]; s += Math.max(Math.abs(x - y), Math.abs(a[i] * x - c[i] * y) / 255, Math.abs(a[i + 1] * x - c[i + 1] * y) / 255, Math.abs(a[i + 2] * x - c[i + 2] * y) / 255); } return s / (N * N); };
      await sleep(900); const still = shot(), res = [];
      for (const [id, label] of [['motion', '進入'], ['setting', '離開'], ['motion', '再進入'], ['shape', '再離開']]) {
        const seen = []; let on = true, t0 = performance.now();
        const f = () => { seen.push({ t: Math.round(performance.now() - t0), n: +(cv().style.opacity || 1) < .5, d: +(cv().style.opacity || 1) < .5 ? still : shot() }); if (on) requestAnimationFrame(f); };
        await new Promise(r => requestAnimationFrame(r)); f();
        document.querySelector(`[data-creative-tab="${id}"]`).click(); await sleep(1300); on = false;
        let worst = 0, at = 0, total = 0; for (let i = 1; i < seen.length; i++) { const d = diff(seen[i].d, seen[i - 1].d); total = Math.max(total, diff(seen[i].d, seen[0].d)); if (d > worst) { worst = d; at = seen[i].t; } }
        res.push({ label, worst: +worst.toFixed(2), at, total: +total.toFixed(2), frames: seen.length, back: +diff(seen[seen.length - 1].d, still).toFixed(2) });
        if (id === 'motion') await sleep(900);   // 播到一半（圖案正在彈出來）才離開
      }
      return { res, slides: window.__abaiSlides, solo: q.layer().isSolo };
    }, NOSLIDE);
    for (const r of out.res) {
      say(r.total > 1 && r.worst < r.total * .35, `${name}｜${r.label}：變化最大的一格 ${r.worst}（${r.at}ms），整段總變化 ${r.total}（${r.frames} 格）`);
      if (/離開/.test(r.label)) say(r.back < .3, `${name}｜${r.label}之後跟原本靜止的樣子差 ${r.back}`);
    }
    console.log('  過場', JSON.stringify(out.slides), errs[0] || ''); if (errs.length) bad++;
    await ctx.close();
  }
  await b.close(); console.log(bad ? `進出動畫頁：${bad} 項沒過` : '進出動畫頁：都過'); process.exit(bad ? 1 : 0);
})();
