/* 光學效果的標準答案：瀏覽器裡用 App 的 utils/halationLayer（GPU／presentation 路線，跟原生同一套數學），
   對 400×300 測試圖跑柔焦、光暈、漏光、模糊、暈影、彩色雜訊（雜訊圖樣一起輸出，原生用同一份比）。
   用法：BASE_URL=http://127.0.0.1:4321/ node tests/native-parity/optics/gen-golden.cjs */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4321/';
const OUT = process.env.OUT || path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(BASE); await p.waitForTimeout(3000);
  const res = await p.evaluate(async () => {
    const { HalationLayer } = await import('/utils/halationLayer.ts');
    const fx = await import('/utils/photoFx.ts');
    const ed = await import('/components/ImageEditor.tsx');
    const W = 400, H = 300;
    const src = document.createElement('canvas'); src.width = W; src.height = H; const g = src.getContext('2d');
    const img = g.createImageData(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4, wave = 0.5 + 0.5 * Math.sin(x / 9) * Math.cos(y / 14), hi = (x > 250 && x < 300 && y > 80 && y < 130) || (x - 100) ** 2 + (y - 200) ** 2 < 900 ? 1 : 0;
      img.data[i] = Math.round(255 * Math.min(1, 0.1 + 0.6 * wave + hi)); img.data[i + 1] = Math.round(255 * Math.min(1, 0.08 + 0.6 * (y / H) + hi)); img.data[i + 2] = Math.round(255 * Math.min(1, 0.15 + 0.5 * (x / W) + hi)); img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768)); return btoa(s); };
    const D = ed.DEFAULT_PARAMS, hsl = ed.hslToRgb;
    const noise = ed.generateNoisePattern('color');
    const cases = [
      ['soft 60', 'soft', { soft: 60, softThreshold: 70, softRadius: 100, softColor: 0 }],
      ['soft 100 範圍 40 半徑 50', 'soft', { soft: 100, softThreshold: 40, softRadius: 50, softColor: 0 }],
      ['soft 有色 30', 'soft', { soft: 50, softThreshold: 60, softRadius: 80, softColor: 30 }],
      ['halo 50', 'halo', { fringeIntensity: 50, fringeSize: 10, fringeFeather: 100, fringeHue: 8 }],
      ['halo 100 大 羽化 30 色相 200', 'halo', { fringeIntensity: 100, fringeSize: 60, fringeFeather: 30, fringeHue: 200 }],
      ['leak 60 角度 45', 'leak', { leakOpacity: 60, leakAngle: 45, leakHue: 15 }],
      ['leak 100 角度 200 色相 250', 'leak', { leakOpacity: 100, leakAngle: 200, leakHue: 250 }],
      ['blur 30', 'blur', { blur: 30 }], ['blur 100', 'blur', { blur: 100 }],
      ['vignette 60', 'simple', { vignette: 60, colorNoise: 0 }], ['vignette 100', 'simple', { vignette: 100, colorNoise: 0 }],
      ['colorNoise 50', 'simple', { vignette: 0, colorNoise: 50 }],
    ];
    const out = [];
    for (const [name, kind, q] of cases) {
      const pres = document.createElement('canvas'), layer = new HalationLayer(pres);
      const c2 = document.createElement('canvas'); c2.width = W; c2.height = H; const ctx = c2.getContext('2d'); ctx.drawImage(src, 0, 0);
      const pp = { ...D, ...q }, key = name + '|' + kind;
      const r = kind === 'soft' ? layer.renderSoft(ctx, W, H, key, pp, hsl((q.softColor || 0) / 100, 1, .5))
        : kind === 'halo' ? layer.render(ctx, W, H, key, pp, hsl((q.fringeHue ?? 8) / 360, .8, .35))
        : kind === 'leak' ? layer.renderLeak(ctx, W, H, key, pp, hsl((q.leakHue ?? 15) / 360, 1, .5))
        : kind === 'blur' ? layer.renderBlur(ctx, W, H, key, q.blur) : layer.renderSimple(ctx, W, H, key, pp, noise, null);
      if (!r) return { error: name + '：沒有結果' };
      const rd = document.createElement('canvas'); rd.width = W; rd.height = H; const rx = rd.getContext('2d'); rx.drawImage(r, 0, 0, W, H);
      out.push({ name, params: q, px: b64(new Uint8Array(rx.getImageData(0, 0, W, H).data.buffer)) });
      layer.dispose();
    }
    const nd = noise.getContext('2d').getImageData(0, 0, noise.width, noise.height);
    return { W, H, img: b64(new Uint8Array(img.data.buffer)), out, noise: b64(new Uint8Array(nd.data.buffer)) };
  });
  if (res.error) { console.error(res.error, errs.slice(0, 3)); process.exit(1); }
  fs.writeFileSync(path.join(OUT, 'img.bin'), Buffer.from(res.img, 'base64'));
  fs.writeFileSync(path.join(OUT, 'noise.bin'), Buffer.from(res.noise, 'base64'));
  res.out.forEach((c, i) => fs.writeFileSync(path.join(OUT, `o-${i}.bin`), Buffer.from(c.px, 'base64')));
  fs.writeFileSync(path.join(OUT, 'cases.json'), JSON.stringify({ w: res.W, h: res.H, cases: res.out.map((c, i) => ({ i, name: c.name, params: c.params })) }));
  console.log(`光學標準答案 ${res.out.length} 組 → ${OUT}`, errs.length ? '｜' + errs.slice(0, 3).join(' | ') : '');
  await b.close();
})();
