/* 整張畫面的標準答案（給原生比對）：WebKit 掛上真正的 CollageTool（scene-qa），每種作品存
   ① CollageTool 存檔路線畫的像素 s-<n>.bin ② 作品狀態 JSON（照片換成 {__img: 代號}）③ 每張照片的 PNG img-<代號>.png
   原生（tests/native-parity/scene/main.swift）讀回照片、用共用核心的 renderSceneJSON 畫同一份，比 ΔE2000。 */
const pw = require('playwright'), browserType = pw[process.env.BROWSER || 'webkit'];
const fs = require('fs'), path = require('path');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4321/';
const OUT = process.env.OUT || path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
const CASES = ['mask-right-star', 'mask-bottom-dots', 'around-glow-link', 'gingham', 'stripes', 'full-objects', 'multi-photo'];
(async () => {
  const b = await browserType.launch(); const meta = { cases: [] }; let nav = null;
  for (const [i, c] of CASES.entries()) {
    const p = await b.newPage({ viewport: { width: 430, height: 900 }, deviceScaleFactor: 1 });
    await p.goto(`${BASE}creative-scene-parity.html?case=${c}`);
    await p.waitForFunction(() => window.__abaiCreativeProbe && document.querySelector('[data-creative-stage] canvas')?.getAttribute('width'), null, { timeout: 60000 }).catch(() => {});
    await p.waitForTimeout(3000);
    // 畫面上會用到的字所在的字型分包先下載好（之後的那一張才是穩定狀態）
    await p.evaluate(async () => { for (const w of [400, 800]) await document.fonts.load(`${w} 44px "Noto Sans TC"`, '拼圖 ABAI★彡Abai').catch(() => {}); await document.fonts.ready; });
    const r = await p.evaluate(() => {
      const probe = window.__abaiCreativeProbe; const A = probe.render(1);
      const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768)); return btoa(s); };
      const imgs = {}, seen = new Map(); let k = 0;
      const keyOf = el => { if (seen.has(el)) return seen.get(el); const key = 'i' + (k++); seen.set(el, key);
        const w = el.naturalWidth || el.videoWidth || el.width, h = el.naturalHeight || el.videoHeight || el.height;
        const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').drawImage(el, 0, 0); imgs[key] = cv.toDataURL('image/png'); return key; };
      const isImg = v => v instanceof HTMLImageElement || v instanceof HTMLCanvasElement || v instanceof HTMLVideoElement || (typeof ImageBitmap !== 'undefined' && v instanceof ImageBitmap);
      const walk = v => { if (isImg(v)) return { __img: keyOf(v) }; if (Array.isArray(v)) return v.map(walk); if (v && typeof v === 'object' && !(v instanceof Map) && !(v instanceof Set)) { const o = {}; for (const kk of Object.keys(v)) { const x = v[kk]; if (typeof x !== 'function') o[kk] = walk(x); } return o; } return typeof v === 'function' ? undefined : v; };
      const state = walk(probe.state());
      const regionSrc = {}; for (const [src, el] of probe.decodedRegionPhotos) regionSrc[src] = keyOf(el);
      return { w: A.width, h: A.height, px: b64(new Uint8Array(A.getContext('2d').getImageData(0, 0, A.width, A.height, { colorSpace: 'srgb' }).data.buffer)), state: JSON.stringify(state), imgs, regionSrc,
        nav: { userAgent: navigator.userAgent, platform: navigator.platform, maxTouchPoints: navigator.maxTouchPoints } };
    });
    nav = r.nav;
    fs.writeFileSync(path.join(OUT, `s-${i}.bin`), Buffer.from(r.px, 'base64'));
    for (const [key, url] of Object.entries(r.imgs)) fs.writeFileSync(path.join(OUT, `img-${i}-${key}.png`), Buffer.from(url.split(',')[1], 'base64'));
    meta.cases.push({ i, id: c, W: r.w, H: r.h, state: r.state, imgs: Object.keys(r.imgs), regionSrc: r.regionSrc });
    await p.close();
  }
  meta.nav = nav;
  fs.writeFileSync(path.join(OUT, 'cases.json'), JSON.stringify(meta));
  console.log(`整張畫面標準答案 ${meta.cases.length} 組 → ${OUT}`);
  await b.close();
})();
