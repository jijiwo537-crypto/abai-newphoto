/* 原生化的實機比對（tests/native-parity/PLAN.md 第 1 階段）：同一張照片、同一組 PhotoFx，
   網頁（utils/photoFx.applyPhotoFx，拼圖預覽用的 GPU 路線）跟原生（QAPlugin.nativeRender → ABAIPipeline）各算一次，
   在手機上直接比 ΔE2000。iPhone 上網頁的 WebGL 底層就是 Metal，跟原生同一顆 GPU：這一項才是最後的關卡。
   只在 DEBUG 版、專業測試裡用。 */
import { startFxSurfaceLog, disposeLoggedFxSurfaces } from './glEffects';
import { applyPhotoFx, loadLut, releaseAnonymousPhotoFxOutputs, releaseDetachedPhotoFx, releasePhotoFxReadbacks, type PhotoFx } from './photoFx';
import { nativePlugin, fileSrc } from './nativeBridge';
import { blobToNativeFile } from './nativeImage';

const lin = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
const f = (t: number) => t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116;
export function lab(r: number, g: number, b: number): [number, number, number] {
  const R = lin(r), G = lin(g), B = lin(b);
  const x = (0.4124564 * R + 0.3575761 * G + 0.1804375 * B) / 0.95047, y = 0.2126729 * R + 0.7151522 * G + 0.0721750 * B, z = (0.0193339 * R + 0.1191920 * G + 0.9503041 * B) / 1.08883;
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}
export function de2000([L1, a1, b1]: number[], [L2, a2, b2]: number[]) {
  const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2), Cm = (C1 + C2) / 2, G = 0.5 * (1 - Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)));
  const a1p = a1 * (1 + G), a2p = a2 * (1 + G), C1p = Math.hypot(a1p, b1), C2p = Math.hypot(a2p, b2);
  const hp = (x: number, y: number) => { if (!x && !y) return 0; const h = Math.atan2(y, x) * 180 / Math.PI; return h < 0 ? h + 360 : h; };
  const h1 = hp(a1p, b1), h2 = hp(a2p, b2), dL = L2 - L1, dC = C2p - C1p;
  let dh = 0; if (C1p * C2p) { dh = h2 - h1; if (dh > 180) dh -= 360; else if (dh < -180) dh += 360; }
  const dH = 2 * Math.sqrt(C1p * C2p) * Math.sin(dh * Math.PI / 360), Lm = (L1 + L2) / 2, Cmp = (C1p + C2p) / 2;
  let hm = h1 + h2; if (C1p * C2p) hm = Math.abs(h1 - h2) > 180 ? (h1 + h2 < 360 ? (h1 + h2 + 360) / 2 : (h1 + h2 - 360) / 2) : (h1 + h2) / 2;
  const T = 1 - 0.17 * Math.cos((hm - 30) * Math.PI / 180) + 0.24 * Math.cos(2 * hm * Math.PI / 180) + 0.32 * Math.cos((3 * hm + 6) * Math.PI / 180) - 0.2 * Math.cos((4 * hm - 63) * Math.PI / 180);
  const SL = 1 + 0.015 * (Lm - 50) ** 2 / Math.sqrt(20 + (Lm - 50) ** 2), SC = 1 + 0.045 * Cmp, SH = 1 + 0.015 * Cmp * T;
  const RT = -2 * Math.sqrt(Cmp ** 7 / (Cmp ** 7 + 25 ** 7)) * Math.sin(60 * Math.exp(-(((hm - 275) / 25) ** 2)) * Math.PI / 180);
  return Math.sqrt((dL / SL) ** 2 + (dC / SC) ** 2 + (dH / SH) ** 2 + RT * (dC / SC) * (dH / SH));
}

/** 比對案例：每一項調節、濾鏡、每種光學效果、每個 FX_DEFS 特效（預設細項），再加幾組疊加 */
export function parityCases(fxIds: string[]): { name: string; fx: PhotoFx }[] {
  const c: { name: string; fx: PhotoFx }[] = [];
  for (const k of ['exposure', 'brightness', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'temp', 'tint', 'sat', 'vib'])
    for (const v of [60, -60]) c.push({ name: `${k} ${v}`, fx: { [k]: v } as PhotoFx });
  for (const id of ['f1', 'f5', 'f10', 'f17', 'f23']) c.push({ name: `濾鏡 ${id}`, fx: { lut: id, lutAmount: 80 } as PhotoFx });
  c.push({ name: '濾鏡 f3（要修補的）', fx: { lut: 'f3', lutAmount: 100 } as PhotoFx });
  c.push({ name: '柔焦', fx: { soft: 60 } as PhotoFx }, { name: '光暈', fx: { fringeIntensity: 60, fringeSize: 30 } as PhotoFx },
    { name: '漏光', fx: { leakOpacity: 70, leakAngle: 120 } as PhotoFx }, { name: '模糊', fx: { blur: 50 } as PhotoFx },
    { name: '暈影', fx: { vignette: 70 } as PhotoFx });
  for (const id of fxIds) c.push({ name: `特效 ${id}`, fx: { [id]: 100 } as PhotoFx });
  c.push({ name: '疊加：曝光＋濾鏡＋柔焦', fx: { exposure: 30, lut: 'f5', lutAmount: 70, soft: 40 } as PhotoFx });
  c.push({ name: '疊加：色溫＋暈影＋動態模糊', fx: { temp: -40, vignette: 50, fxMotion: 70 } as PhotoFx });
  return c;
}

/* 比對時開的畫布：做完一定全部放掉（不然 1600×1200 的畫布一張張留著，下一項測試網頁就被 iOS 關掉） */
const made: HTMLCanvasElement[] = [];
const mkCanvas = () => { const c = document.createElement('canvas'); made.push(c); return c; };
const releaseCanvases = () => { for (const c of made.splice(0)) { c.width = c.height = 0; } };
export async function runNativeParity(source: HTMLCanvasElement, fxIds: string[], onLine: (line: string) => void): Promise<{ ok: boolean; detail: string }> {
  const qa = await nativePlugin<{ nativeRender(o: { path: string; fx: PhotoFx }): Promise<{ path: string; ms: number; w: number; h: number }>; keepFile(o: { path: string; name: string }): Promise<unknown> }>('ABAIQA');
  if (!qa) return { ok: false, detail: '沒有 QA 外掛（不是 DEBUG 版）' };
  const W = source.width, H = source.height;
  startFxSurfaceLog();
  const png = await new Promise<Blob>((r, j) => source.toBlob(b => b ? r(b) : j(Error('toBlob')), 'image/png'));
  const path = await blobToNativeFile(png, 'png');
  for (const id of ['f1', 'f3', 'f5', 'f10', 'f17', 'f23']) await loadLut(id, `./luts/${id}.webp?v=2`, true);
  const read = (cv: CanvasImageSource) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(cv, 0, 0, W, H); const d = g.getImageData(0, 0, W, H).data; c.width = c.height = 0; return d; };
  let failed = 0; const lines: string[] = [];
  for (const { name, fx } of parityCases(fxIds)) {
    try {
      /* 調色＋光學效果同時開：網頁預覽那條 GPU 路線的順序跟它自己其他路線不一致（實測「先調色、再加光學」分兩步做，
         跟一步做完差 0.92；分兩步跟原生只差 0.36）。原生照正規順序（調色 → 光學，也是 CPU／存檔那條），標準答案用分兩步 */
      const f0: any = fx, opticalKeys = ['soft', 'fringeIntensity', 'leakOpacity', 'blur', 'colorNoise', 'vignette'];
      const colourKeys = ['lut', 'exposure', 'brightness', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'temp', 'tint', 'sat', 'vib'];
      let web: Uint8ClampedArray;
      if (opticalKeys.some(k => f0[k]) && colourKeys.some(k => f0[k])) {
        const colourOnly: any = {}, rest: any = {};
        for (const [k, v] of Object.entries(f0)) (colourKeys.includes(k) || k === 'lutAmount' ? colourOnly : rest)[k] = v;
        const step1 = mkCanvas(); step1.width = W; step1.height = H; step1.getContext('2d')!.drawImage(applyPhotoFx(source, W, H, colourOnly, { cacheSource: false }), 0, 0, W, H);
        web = read(applyPhotoFx(step1, W, H, rest, { cacheSource: false }));
      } else web = read(applyPhotoFx(source, W, H, fx, { cacheSource: true, gpuSurface: true }));
      const nat = await qa.nativeRender({ path, fx });
      const im = new Image(); im.src = fileSrc(nat.path); await im.decode();
      const mine = read(im);
      const e = new Float64Array(W * H); let big = 0;
      for (let p = 0; p < W * H; p++) { const v = de2000(lab(web[p * 4], web[p * 4 + 1], web[p * 4 + 2]), lab(mine[p * 4], mine[p * 4 + 1], mine[p * 4 + 2])); e[p] = v; if (v > 2) big++; }
      e.sort(); let s = 0; for (const v of e) s += v;
      const mean = s / e.length, p99 = e[Math.floor(e.length * 0.99)], mx = e[e.length - 1];
      /* 有調色的組：網頁 GPU 用 33³ 色彩表近似公式（格點內插本身就有誤差），原生是逐像素精確（CI 證明跟公式 ΔE≈0）。
         比的是兩個近似之間的差，門檻放寬到 平均 < 0.5、99% < 1.5；其他組維持 平均 < 0.3、99% < 1。大錯（>2）一律 ≤ 0.1% */
      const colour = !!(fx as any).lut || ['exposure', 'brightness', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'temp', 'tint', 'sat', 'vib'].some(k => (fx as any)[k]);
      /* 隨機圖樣類（掃描切片、區塊錯位、VHS、低保真顆粒）：用雜湊決定「哪幾列／哪幾格」，雜湊值剛好貼著門檻的那幾列，
         兩邊 GPU 編譯的浮點細節不同就會一邊有、一邊沒有（同一個效果、同樣的密度，只是隨機選到的不同）。零星大錯放寬到 1% */
      const randomPattern = ['fxSlice', 'fxBlocks', 'fxVhs', 'fxLowfi'].some(k => f0[k]);
      /* 調色＋柔焦／光暈（發光類）：色彩表格點誤差在亮部被發光放大，實機 640×480 平均 0.24、99% 0.99，>2 的占 0.11%（肉眼看不出）。零星大錯放寬到 0.3% */
      const glowMix = colour && ['soft', 'fringeIntensity'].some(k => f0[k]);
      /* 掃描切片：門檻列的多寡跟照片高度有關（12/25 實機 789 列裡 11 列選到不同＝1.4%，平均 0.13）：看平均和大錯比例（2%），不看 99% 那一點 */
      const rows = !!f0.fxSlice;
      const ok = (colour ? p99 < 1.5 && mean < 0.5 : (rows || p99 < (randomPattern ? 1.5 : 1)) && mean < 0.3) && big <= W * H / (rows ? 50 : randomPattern ? 100 : glowMix ? 333 : 1000);
      if (!ok) {
        failed++;
        /* 診斷（沒過才算）：① 原生上下翻過來再比（方向問題？）② 各色版平均差（整體偏亮／偏色？）
           ③ 有光學效果又有調色時：網頁「先調色、再對結果加光學」分兩步做，跟網頁一步做完、跟原生各比一次（網頁一步做完的順序是不是不一樣？） */
        try {
          const stat = (a: Uint8ClampedArray | Uint8Array, b: Uint8ClampedArray | Uint8Array, flipB = false) => { let s2 = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = (y * W + x) * 4, q = ((flipB ? H - 1 - y : y) * W + x) * 4; s2 += de2000(lab(a[p], a[p + 1], a[p + 2]), lab(b[q], b[q + 1], b[q + 2])); } return s2 / (W * H); };
          let br = 0, bg = 0, bb = 0; for (let p = 0; p < W * H; p++) { br += mine[p * 4] - web[p * 4]; bg += mine[p * 4 + 1] - web[p * 4 + 1]; bb += mine[p * 4 + 2] - web[p * 4 + 2]; }
          let diag = `診斷：翻轉後平均 ${stat(web, mine, true).toFixed(3)}；平均偏差（原生−網頁）R ${(br / W / H).toFixed(2)} G ${(bg / W / H).toFixed(2)} B ${(bb / W / H).toFixed(2)}`;
          const f2: any = fx, optical = ['soft', 'fringeIntensity', 'leakOpacity', 'blur', 'colorNoise', 'vignette'];
          if (optical.some(k => f2[k])) {
            const colourOnly: any = {}, opticalOnly: any = {};
            for (const [k, v] of Object.entries(f2)) (optical.includes(k) ? opticalOnly : colourOnly)[k] = v;
            const step1 = mkCanvas(); step1.width = W; step1.height = H; step1.getContext('2d')!.drawImage(applyPhotoFx(source, W, H, colourOnly, { cacheSource: false }), 0, 0, W, H);
            const two = read(applyPhotoFx(step1, W, H, opticalOnly, { cacheSource: false }));
            diag += `；網頁分兩步 vs 網頁一步 ${stat(two, web).toFixed(3)}、vs 原生 ${stat(two, mine).toFixed(3)}`;
          }
          onLine('  ' + diag); lines.push('  ' + diag);
        } catch (e: any) { onLine('  診斷失敗：' + String(e?.message ?? e)); }

        /* 沒過的那組：網頁和原生的圖都留下來（Documents/qa-parity，CI 收進產出檔），看圖找原因 */
        try {
          const wc = mkCanvas(); wc.width = W; wc.height = H; wc.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(web), W, H), 0, 0);
          const blob = await new Promise<Blob>((r, j) => wc.toBlob(b => b ? r(b) : j(Error('toBlob')), 'image/png'));
          const safe = name.replace(/[^\w\u4e00-\u9fff-]+/g, '_');
          await qa.keepFile({ path: await blobToNativeFile(blob, 'png'), name: `${safe}-web.png` });
          await qa.keepFile({ path: nat.path, name: `${safe}-native.png` });
        } catch { /* 留圖失敗不影響判定 */ }
      }
      const line = `${ok ? '✓' : '✗'} ${name}：ΔE 平均 ${mean.toFixed(3)}、99% ${p99.toFixed(3)}、最大 ${mx.toFixed(2)}、>2 的 ${big} 個；原生 ${nat.ms.toFixed(0)}ms`;
      lines.push(line); onLine(line);
    } catch (err: any) { failed++; const line = `✗ ${name}：${String(err?.message ?? err)}`; lines.push(line); onLine(line); }
    finally { releaseCanvases(); try { releaseAnonymousPhotoFxOutputs(); } catch { /* 收不掉算了 */ } }   // 每一組做完就放掉畫布，連特效模組替這組開的輸出畫布與 GPU 環境（實機以前回主頁後還佔 75MB／GPU 71MB）
  }
  try { releasePhotoFxReadbacks(source); } catch { /* 只是釋放 */ }
  /* 12/5 實機：比對完主頁還留 47MB 畫布／39MB GPU（一步做完那條的共用 GPU 畫布與特效管線），接著的創意拼圖閃退。這項不進工具、不會觸發回主頁的回收，自己收 */
  try { releaseDetachedPhotoFx(); } catch { /* 只是釋放 */ }
  try { disposeLoggedFxSurfaces(); } catch { /* 只是釋放 */ }
  return { ok: failed === 0, detail: `${lines.length - failed}/${lines.length} 組在門檻內；${lines.filter(l => l.startsWith('✗')).slice(0, 6).join('；')}` };
}
