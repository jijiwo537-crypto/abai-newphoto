/* 文字／符號的標準答案：Playwright WebKit（跟 iOS App 同一套 WebKit＋CoreText）執行 scenes.ts，存每個場景的像素。
   要在 macOS 上跑（原生比對程式在同一台機器上、用同一套系統字型）。輸出 OUT：cases.json、t-<n>.bin */
const pw = require('playwright'), webkit = pw[process.env.BROWSER || 'webkit'];
const fs = require('fs'), path = require('path');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4321/';
const OUT = process.env.OUT || path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const b = await webkit.launch(); const p = await b.newPage({ deviceScaleFactor: 1 }); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(BASE); await p.waitForTimeout(3000);
  const res = await p.evaluate(async () => {
    const S = await import('/tests/native-parity/text/scenes.ts'), F = await import('/utils/fonts.ts');
    await F.ensureFont('Anton');
    for (const f of ['400 44px "Inter"', '800 44px "Inter"', '400 44px "Playfair Display"', '800 44px "Playfair Display"', '400 44px "Anton"', '800 44px "Anton"', 'italic 400 44px "Inter"'])
      await document.fonts.load(f);
    await document.fonts.ready;
    const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768)); return btoa(s); };
    const out = [];
    for (const c of S.scenes()) {
      const cv = S.paintScene(c.id, c.W, c.H, document.createElement('canvas'));
      out.push({ ...c, px: b64(new Uint8Array(cv.getContext('2d').getImageData(0, 0, c.W, c.H).data.buffer)) });
    }
    return { metrics: S.metrics(), cases: out, nav: { userAgent: navigator.userAgent, platform: navigator.platform, maxTouchPoints: navigator.maxTouchPoints }, anton: F.fontSource('Anton'), fonts: { [F.DEFAULT_FONT]: F.fontSource(F.DEFAULT_FONT) } };
  });
  res.cases.forEach((c, i) => fs.writeFileSync(path.join(OUT, `t-${i}.bin`), Buffer.from(c.px, 'base64')));
  fs.writeFileSync(path.join(OUT, 'cases.json'), JSON.stringify({ metrics: res.metrics, nav: res.nav, anton: res.anton, fonts: res.fonts, cases: res.cases.map((c, i) => ({ i, id: c.id, W: c.W, H: c.H })) }));
  console.log(`文字／符號標準答案 ${res.cases.length} 組 → ${OUT}`, errs.slice(0, 3).join(' | '));
  await b.close();
})();
