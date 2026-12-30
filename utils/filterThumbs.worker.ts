/* 濾鏡縮圖在背景執行緒算（跟主畫面完全不搶）：一張一張算好就送回去，主執行緒只負責貼上。
 * 跟主執行緒用同一支 processPixels、同一張抖色表 —— 算出來的每一個像素跟原本在主執行緒算的一模一樣。 */
import { processPixels, setPixelDither } from './photoPixelCore';
import { bakeColorLut, bakedToTexture } from './lutBake';

const identity = Uint8Array.from({ length: 256 }, (_, i) => i), identityCurves = { rgb: identity, r: identity, g: identity, b: identity };
const luts = new Map<string, { data: Uint8ClampedArray; size: number }>();
let current = 0;

self.onmessage = async (e: MessageEvent) => {
  const m = e.data;
  if (m.dither) { setPixelDither(m.dither); return; }
  if (m.lut) { luts.set(m.lut.id, { data: m.lut.data, size: m.lut.size }); return; }
  /* 點濾鏡要用的 65³ 色彩表：參數由主執行緒給（editorPixels 的 filmBakeParams），跟 filmTex 同一支 processPixels、同一張抖色表，結果逐位元一樣，只是不佔畫面那條執行緒 */
  if (m.film) {
    const t = luts.get(m.film.lutId);
    try {
      if (!t) throw new Error('沒有這顆濾鏡的資料');
      const tex = bakedToTexture(bakeColorLut((bs, bd, bw, bh) => processPixels(bs, bd, bw, bh, m.film.params, t.data, t.size, identity, null, false, identityCurves), 65));
      (self as unknown as Worker).postMessage({ film: m.film.key, tex }, [tex.buffer]);
    } catch (error) { (self as unknown as Worker).postMessage({ film: m.film.key, error: String(error) }); }
    return;
  }
  if (m.cancel) { if (m.cancel === current) current = 0; return; }
  const { id, src, W, H, flat, baseLut, curveLuts, jobs } = m;
  current = id;
  for (const j of jobs as { key: string; lutId: string | null; amount: number; sig: string }[]) {
    if (current !== id) return;   // 換照片、離開了：剩下的不算
    const t = j.lutId ? luts.get(j.lutId) : null;
    if (j.lutId && !t) continue;
    const dst = new Uint8ClampedArray(src);
    try {
      processPixels(src, dst, W, H, { ...flat, lutAmount: j.amount }, t ? t.data : null, t ? t.size : 0, baseLut, null, false, curveLuts);
    } catch { continue; }
    (self as unknown as Worker).postMessage({ id, key: j.key, sig: j.sig, px: dst }, [dst.buffer]);
    await new Promise<void>(r => setTimeout(r, 0));   // 讓「取消」有機會插進來
  }
  if (current === id) (self as unknown as Worker).postMessage({ id, done: true });
};
