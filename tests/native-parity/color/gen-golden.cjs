/* 產生色彩核心的標準答案：在瀏覽器裡直接呼叫 App 自己的 utils/photoPixelCore（bakePixelMaster、processPixels）
   與 utils/lutBake，濾鏡用 App 真正的濾鏡檔（photoFx.loadLut）。抖色設為 0（原生版另外處理）。
   輸出到 OUT（預設 tests/native-parity/color/out）：
     cases.json        每個案例的參數（Swift 版讀同一份）
     film-<id>.bin     濾鏡的 size³×3 RGB
     master-<n>.bin    32³ 主表（bakePixelMaster 的輸出：Float32、值是 0…1，r g b 交錯，不含 alpha）
     bake33-<n>.bin    33³ 色彩表 RGBA8
   用法：BASE_URL=http://127.0.0.1:4321/ node tests/native-parity/color/gen-golden.cjs */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4321/';
const OUT = process.env.OUT || path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });

const KEYS = ['exposure', 'brightness', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'temp', 'tint', 'sat', 'vib'];
const cases = [];
const add = (name, p) => cases.push({ name, p });
add('原圖', {});
/* 每一項調節：±25、±60、±100 */
for (const k of KEYS) for (const v of [25, -25, 60, -60, 100, -100]) add(`${k}${v > 0 ? '+' : ''}${v}`, { [k]: v });
/* 組合（彼此會互相影響的：白平衡＋曝光觸發肩部、色調曲線＋飽和度、自然飽和度＋膚色） */
add('曝光+60 色溫+40', { exposure: 60, temp: 40 });
add('色溫-70 色調+50 曝光-30', { temp: -70, tint: 50, exposure: -30 });
add('對比+80 亮度-40 陰影+50 高光-60', { contrast: 80, brightness: -40, shadows: 50, highlights: -60 });
add('白色+70 黑色-70 飽和+50', { whites: 70, blacks: -70, sat: 50 });
add('自然飽和+90 飽和-30', { vib: 90, sat: -30 });
add('全部 +', Object.fromEntries(KEYS.map(k => [k, 45])));
add('全部 -', Object.fromEntries(KEYS.map(k => [k, -45])));
add('全部 交錯', Object.fromEntries(KEYS.map((k, i) => [k, i % 2 ? -80 : 80])));
/* HSL：每個色帶各一次＋全部 */
for (let b = 0; b < 8; b++) add(`HSL 色帶${b}`, { hsl: Array.from({ length: 8 }, (_, i) => i === b ? { h: 60, s: -40, l: 30 } : { h: 0, s: 0, l: 0 }) });
add('HSL 全部', { hsl: Array.from({ length: 8 }, (_, i) => ({ h: (i % 3 - 1) * 90, s: (i % 2 ? 1 : -1) * 70, l: (i % 4 - 1.5) * 40 })) });
/* 曲線（傳 256 項表） */
add('曲線 S 形＋紅通道', { curves: 'S' });
/* 濾鏡：強度 100、50、0；濾鏡＋調節＋HSL */
for (const id of ['f1', 'f5', 'f10', 'f17', 'f23']) for (const a of [100, 50]) add(`濾鏡 ${id} ${a}%`, { film: id, lutAmount: a });
add('濾鏡 f10 0%', { film: 'f10', lutAmount: 0 });
add('濾鏡 f5＋曝光+40 色溫-30 HSL', { film: 'f5', lutAmount: 80, exposure: 40, temp: -30, hsl: Array.from({ length: 8 }, (_, i) => ({ h: i * 10 - 40, s: 20, l: -10 })) });

/* 調色輪：一級色輪（lift／gamma／gain／offset）、Log 色輪、HDR 六區＋全域 */
const W = (n, d = {}) => ({ y: n, r: n, g: n, b: n, ...d });
add('色輪 lift', { grade: { lift: W(0, { y: 0.1, r: 0.08, b: -0.05 }) } });
add('色輪 gamma', { grade: { gamma: W(0, { y: -0.2, g: 0.1, b: 0.15 }) } });
add('色輪 gain', { grade: { gain: W(1, { y: 1.3, r: 1.2, b: 0.85 }) } });
add('色輪 offset', { grade: { offset: W(25, { r: 30, g: 22 }) } });
add('Log 色輪', { grade: { logSh: W(0, { r: 0.05, b: -0.04 }), logMid: W(0, { g: 0.03 }), logHi: W(0, { r: -0.05, b: 0.06 }) } });
for (const z of ['black', 'dark', 'shadow', 'light', 'highlight', 'specular']) add(`HDR ${z}`, { grade: { hdr: { [z]: { x: 0.4, y: -0.3, exp: 0.6, sat: 1.3 } } } });
add('HDR 全域', { grade: { hdr: { global: { x: -0.2, y: 0.25, exp: -0.4, sat: 0.7 } } } });
add('HDR 柔化 0', { grade: { hdr: { shadow: { x: 0.2, y: 0.2, exp: 0.5, sat: 1, falloff: 0 } } } });
add('色輪＋HDR＋濾鏡＋調節', { film: 'f17', lutAmount: 70, exposure: 30, contrast: 20, grade: { gain: W(1, { y: 1.1, r: 1.05 }), hdr: { light: { x: 0.1, y: 0.2, exp: 0.3, sat: 1.1 } } } });

(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(BASE); await p.waitForTimeout(3000);
  const res = await p.evaluate(async (cases) => {
    const core = await import('/utils/photoPixelCore.ts');
    const bake = await import('/utils/lutBake.ts');
    const fx = await import('/utils/photoFx.ts');
    const ed = await import('/components/ImageEditor.tsx');
    core.setPixelDither(new Float32Array(4096));
    const D = ed.DEFAULT_PARAMS;
    const ident = Uint8Array.from({ length: 256 }, (_, i) => i);
    const S = Uint8Array.from({ length: 256 }, (_, i) => Math.round(255 / (1 + Math.exp(-(i - 128) / 32)) * 1.0 - 0) ), Rr = Uint8Array.from({ length: 256 }, (_, i) => Math.min(255, Math.round(i * 1.12)));
    const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768)); return btoa(s); };
    const films = {}, out = [];
    for (const c of cases) {
      let film = null;
      if (c.p.film) {
        const lut = await fx.loadLut(c.p.film, `/luts/${c.p.film}.webp`, true);
        if (!lut) return { error: '濾鏡載入失敗 ' + c.p.film };
        film = lut; if (!films[c.p.film]) films[c.p.film] = { size: lut.size, data: b64(new Uint8Array(lut.data.buffer, lut.data.byteOffset, lut.data.byteLength)) };
      }
      const params = { ...D, ...c.p, hsl: c.p.hsl || D.hsl, curves: D.curves, lutAmount: c.p.lutAmount ?? D.lutAmount };
      let curveLuts = { rgb: ident, r: ident, g: ident, b: ident };
      if (c.p.curves === 'S') { params.curves = { ...D.curves, rgb: [{ x: 0, y: 0 }, { x: 128, y: 140 }, { x: 255, y: 255 }] }; curveLuts = { rgb: S, r: Rr, g: ident, b: ident }; }
      delete params.film;
      /* 主表：跟 bakePixelMaster 同一條（它內部用恆等曲線；有曲線的案例另外直接跑 processPixels） */
      const base = new Uint8Array(256); core.generateBaseCorrectionLut(params.exposure, params.contrast, params.brightness, base);
      const masterRGBA = core.bakePixelMaster(params, film);
      const master = new Float32Array(32768 * 3); for (let i = 0; i < 32768; i++) { master[i * 3] = masterRGBA[i * 4]; master[i * 3 + 1] = masterRGBA[i * 4 + 1]; master[i * 3 + 2] = masterRGBA[i * 4 + 2]; }
      const baked = bake.bakedToTexture(bake.bakeColorLut((a, d, w, h) => core.processPixels(a, d, w, h, params, film?.data || null, film?.size || 0, base, null, false, curveLuts), 33));
      out.push({ name: c.name, params: { ...c.p, curves: undefined, curveLuts: c.p.curves === 'S' ? { rgb: Array.from(S), r: Array.from(Rr) } : undefined, hsl: params.hsl, lutAmount: params.lutAmount, film: c.p.film || null },
        master: b64(new Uint8Array(master.buffer)), bake33: b64(baked) });
    }
    /* 局部陰影／亮部：一張 320×240 的合成圖（有明暗交界與漸層），底圖與幾組增益表 */
    const lt = await import('/utils/localTone.ts');
    const LW = 320, LH = 240, img = new Uint8ClampedArray(LW * LH * 4);
    for (let y = 0; y < LH; y++) for (let x = 0; x < LW; x++) {
      const i = (y * LW + x) * 4, dark = x < LW * 0.45 ? 0.25 : 1, wave = 0.5 + 0.5 * Math.sin(x / 9) * Math.cos(y / 13);
      img[i] = Math.round(255 * dark * (0.2 + 0.7 * wave)); img[i + 1] = Math.round(255 * dark * (0.15 + 0.6 * (y / LH))); img[i + 2] = Math.round(255 * dark * (0.1 + 0.8 * (1 - wave))); img[i + 3] = 255;
    }
    const base = lt.buildLocalBase(img, LW, LH);
    const localCases = [{ shadows: 60 }, { shadows: -60 }, { highlights: 60 }, { highlights: -60 }, { shadows: 100, highlights: -100 }, { shadows: -40, highlights: 50, exposure: 30, contrast: 40, brightness: -20 }];
    const local = { w: LW, h: LH, img: b64(new Uint8Array(img.buffer)), bw: base.w, bh: base.h, base: b64(new Uint8Array(base.data.buffer)),
      cases: localCases.map(p => ({ p, gain: b64(new Uint8Array(lt.makeLocalGain({ ...D, ...p }).buffer)) })) };
    return { out, films, local };
  }, cases);
  if (res.error) { console.error(res.error); process.exit(1); }
  for (const [id, f] of Object.entries(res.films)) fs.writeFileSync(path.join(OUT, `film-${id}.bin`), Buffer.from(f.data, 'base64'));
  const meta = res.out.map((c, i) => {
    fs.writeFileSync(path.join(OUT, `master-${i}.bin`), Buffer.from(c.master, 'base64'));
    fs.writeFileSync(path.join(OUT, `bake33-${i}.bin`), Buffer.from(c.bake33, 'base64'));
    return { i, name: c.name, params: c.params, filmSize: c.params.film ? res.films[c.params.film].size : 0 };
  });
  fs.writeFileSync(path.join(OUT, 'cases.json'), JSON.stringify(meta));
  const L = res.local;
  fs.writeFileSync(path.join(OUT, 'local-img.bin'), Buffer.from(L.img, 'base64'));
  fs.writeFileSync(path.join(OUT, 'local-base.bin'), Buffer.from(L.base, 'base64'));
  L.cases.forEach((c, k) => fs.writeFileSync(path.join(OUT, `local-gain-${k}.bin`), Buffer.from(c.gain, 'base64')));
  fs.writeFileSync(path.join(OUT, 'local.json'), JSON.stringify({ w: L.w, h: L.h, bw: L.bw, bh: L.bh, cases: L.cases.map(c => c.p) }));
  console.log(`標準答案 ${meta.length} 組 → ${OUT}`, errs.length ? '頁面錯誤：' + errs.slice(0, 3).join(' | ') : '');
  await b.close();
})();
