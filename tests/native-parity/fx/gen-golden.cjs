/* 特效的標準答案：在瀏覽器裡用 App 自己的 utils/glEffects.applyGlEffects（auditReference＝不帶快取的那條）
   對同一張 320×240 測試圖跑每個特效（強度 100 與 50，各自的預設細項），再加幾組疊加。
   輸出 OUT（預設 tests/native-parity/fx/out）：img.bin（RGBA8）、cases.json、fx-<n>.bin（RGBA8，上到下）
   用法：BASE_URL=http://127.0.0.1:4321/ node tests/native-parity/fx/gen-golden.cjs */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4321/';
const OUT = process.env.OUT || path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (/glEffects/.test(m.text())) errs.push(m.text()); });
  await p.goto(BASE); await p.waitForTimeout(3000);
  const res = await p.evaluate(async () => {
    const fx = await import('/utils/glEffects.ts');
    const W = 320, H = 240;
    const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
    const src = mk(), g = src.getContext('2d');
    const img = g.createImageData(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4, wave = 0.5 + 0.5 * Math.sin(x / 7) * Math.cos(y / 11), hi = (x > 200 && x < 240 && y > 60 && y < 100) ? 1 : 0;
      img.data[i] = Math.round(255 * Math.min(1, 0.15 + 0.7 * wave + hi)); img.data[i + 1] = Math.round(255 * Math.min(1, 0.1 + 0.8 * (y / H) + hi)); img.data[i + 2] = Math.round(255 * Math.min(1, 0.2 + 0.6 * (x / W) + hi)); img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768)); return btoa(s); };
    const cases = [];
    for (const d of fx.FX_DEFS) {
      for (const a of [d.onAmount ?? 100, 50]) cases.push({ name: `${d.id} ${a}`, params: { [d.id]: a } });
    }
    /* 細項改過的（不全用預設） */
    cases.push({ name: 'fxMotion 長度 60 角度 30', params: { fxMotion: 100, fxMotionLength: 60, fxMotionAngle: 30 } });
    cases.push({ name: 'fxVignette 範圍 20 形狀 80', params: { fxVignette: 100, fxVigRange: 20, fxVigShape: 80 } });
    cases.push({ name: 'fxExposureSpill 範圍 40', params: { fxExposureSpill: 100, fxSpillRange: 40 } });
    /* 疊加（順序照 FX_DEFS） */
    cases.push({ name: '疊加 動態＋暗角＋色差', params: { fxMotion: 70, fxVignette: 80, fxAberration: 100 } });
    cases.push({ name: 'fxLowfi 細項', params: { fxLowfi: 100, fxLowfiGrain: 80, fxLowfiFilter: 60, fxLowfiAberration: 50, fxLowfiContrast: 30, fxLowfiHalo: 90 } });
    cases.push({ name: '疊加 柔光ll＋VHS＋馬賽克', params: { fxExposureSpill: 80, fxVhs: 100, fxMosaic: 100 } });
    /* 低保真：先把色階圖載好（不然第一次是「還沒準備好」）；色階圖修補後的像素另外輸出，App 用無損 PNG 裝同一份 */
    const lut = await import('/utils/lowfiLut.ts'); await lut.warmLowfiLut();
    const url = (await import('/assets/lowfi-lut.jpg?url')).default;
    const im = new Image(); await new Promise((r, j) => { im.onload = r; im.onerror = j; im.src = url; });
    const atlasCanvas = (await import('/utils/lutAtlasRepair.ts')).repairedLutCanvas(im);
    const atlas = atlasCanvas.getContext('2d').getImageData(0, 0, atlasCanvas.width, atlasCanvas.height);
    const atlasPng = atlasCanvas.toDataURL('image/png');
    const out = [];
    for (const c of cases) {
      const cv = mk(), ctx = cv.getContext('2d'); ctx.drawImage(src, 0, 0);
      /* 低保真的光暈遮罩在網頁 auditReference 路線上走 CPU（瀏覽器縮圖），正式路線走 GPU（跟原生同一套）：低保真用正式路線 */
      const r = fx.applyGlEffects(ctx, W, H, c.params, undefined, undefined, !('fxLowfi' in c.params));
      if (!r) return { error: `${c.name}：applyGlEffects 沒有結果（WebGL 不可用？）` };
      out.push({ name: c.name, params: c.params, px: b64(new Uint8Array(ctx.getImageData(0, 0, W, H).data.buffer)) });
    }
    return { W, H, img: b64(new Uint8Array(img.data.buffer)), out, atlas: { w: atlas.width, h: atlas.height, px: b64(new Uint8Array(atlas.data.buffer)), png: atlasPng } };
  });
  if (res.error) { console.error(res.error, errs.slice(0, 3)); process.exit(1); }
  fs.writeFileSync(path.join(OUT, 'img.bin'), Buffer.from(res.img, 'base64'));
  res.out.forEach((c, i) => fs.writeFileSync(path.join(OUT, `fx-${i}.bin`), Buffer.from(c.px, 'base64')));
  fs.writeFileSync(path.join(OUT, 'lowfi-atlas.bin'), Buffer.from(res.atlas.px, 'base64'));
  if (process.env.WRITE_ATLAS_PNG) fs.writeFileSync(process.env.WRITE_ATLAS_PNG, Buffer.from(res.atlas.png.split(',')[1], 'base64'));
  fs.writeFileSync(path.join(OUT, 'cases.json'), JSON.stringify({ w: res.W, h: res.H, atlas: [res.atlas.w, res.atlas.h], cases: res.out.map((c, i) => ({ i, name: c.name, params: c.params })) }));
  console.log(`特效標準答案 ${res.out.length} 組 → ${OUT}`, errs.length ? '｜頁面訊息：' + errs.slice(0, 3).join(' | ') : '');
  await b.close();
})();
