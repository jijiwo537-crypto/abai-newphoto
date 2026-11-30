/* 照片區繪製的標準答案：瀏覽器裡用 App 的 utils/creativePhotoLayout.paintPhotoRegion（drawCoveredPhoto），
   幾種版面／照片數／裁切（縮放、位移）／畫布大小，畫在 2D 畫布上。照片是合成的（有細節、有邊）。
   輸出 OUT：photo-<k>.bin（RGBA8）、cases.json、c-<n>.bin（畫布 RGBA8） */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4321/';
const OUT = process.env.OUT || path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const b = await chromium.launch(); const p = await b.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(BASE); await p.waitForTimeout(3000);
  const res = await p.evaluate(async () => {
    const L = await import('/utils/creativePhotoLayout.ts');
    const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768)); return btoa(s); };
    const sizes = [[800, 600], [600, 800], [700, 700], [900, 500], [640, 960]];
    const photos = [];
    for (let k = 0; k < sizes.length; k++) {
      const [w, h] = sizes[k], c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); const im = g.createImageData(w, h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, a = 0.5 + 0.5 * Math.sin((x + k * 37) / 13) * Math.cos((y - k * 11) / 17);
        im.data[i] = 255 * a; im.data[i + 1] = 255 * (y / h); im.data[i + 2] = 255 * (x / w) * (1 - a * 0.5); im.data[i + 3] = 255; if (x < 3 || y < 3 || x > w - 4 || y > h - 4) { im.data[i] = 255; im.data[i + 1] = 0; im.data[i + 2] = 0; } }
      g.putImageData(im, 0, 0); const img = new Image(); img.src = c.toDataURL('image/png'); await img.decode();
      photos.push({ w, h, img, px: b64(new Uint8Array(im.data.buffer)) });
    }
    const cases = [];
    const mk = (n, t, zooms, canvas, rect) => ({ n, t, zooms, canvas, rect });
    cases.push(mk(2, 0, [1, 1], [1080, 1350], [0, 0, 1080, 1350]));
    cases.push(mk(3, 1, [1.5, 1, 2.2], [1080, 1350], [40, 60, 1000, 1230]));
    cases.push(mk(4, 0, [1, 1.3, 1, 3], [1200, 1200], [0, 0, 1200, 1200]));
    cases.push(mk(4, 3, [1, 1, 1.7, 1], [1080, 1350], [0, 0, 1080, 1350]));
    cases.push(mk(5, 2, [1, 2, 1, 1, 1.2], [1350, 1080], [13.5, 7.25, 1320.3, 1060.6]));
    cases.push(mk(3, 3, [1, 1, 1], [1080, 1350], [0, 0, 1080, 1350]));
    cases.push(mk(2, 1, [1, 1], [1080, 1350], [0, 0, 1080, 1350]));
    const out = [];
    for (const c of cases) {
      const region = { photos: Array.from({ length: c.n }, (_, i) => { const ph = photos[i % photos.length]; return { src: 'p' + (i % photos.length), width: ph.w, height: ph.h, zoom: c.zooms[i], offsetX: ((i * 37) % 7 - 3) / 10, offsetY: ((i * 53) % 5 - 2) / 10 }; }), arrangement: 'grid', landscape: false, templateIndex: c.t, multi: true };
      if (c.n === 3 && c.t === 3) region.photos[2].src = '';   // 一格空的
      const decoded = new Map(photos.map((ph, i) => ['p' + i, ph.img]));
      const cv = document.createElement('canvas'); cv.width = c.canvas[0]; cv.height = c.canvas[1]; const g = cv.getContext('2d');
      g.fillStyle = '#000'; g.fillRect(0, 0, cv.width, cv.height);
      L.paintPhotoRegion(g, region, decoded, c.rect[0], c.rect[1], c.rect[2], c.rect[3]);
      out.push({ region: { ...region, photos: region.photos.map(p => ({ ...p })) }, canvas: c.canvas, rect: c.rect, px: b64(new Uint8Array(g.getImageData(0, 0, cv.width, cv.height).data.buffer)) });
    }
    return { photos: photos.map(p => ({ w: p.w, h: p.h, px: p.px })), out };
  });
  res.photos.forEach((ph, k) => fs.writeFileSync(path.join(OUT, `photo-${k}.bin`), Buffer.from(ph.px, 'base64')));
  res.out.forEach((c, i) => fs.writeFileSync(path.join(OUT, `c-${i}.bin`), Buffer.from(c.px, 'base64')));
  fs.writeFileSync(path.join(OUT, 'cases.json'), JSON.stringify({ photos: res.photos.map(p => [p.w, p.h]), cases: res.out.map((c, i) => ({ i, region: c.region, canvas: c.canvas, rect: c.rect })) }));
  console.log(`照片區標準答案 ${res.out.length} 組 → ${OUT}`, errs.slice(0, 3).join(' | '));
  await b.close();
})();
