import { nativeImage, blobToNativeFile } from './nativeImage';
import { fileSrc, nativePlugin } from './nativeBridge';

/* 「專業」仿色的模型交給手機的顯示卡算（12/26，見 ios/App/App/ABAIColorMatch.swift）。
 * 同一個模型、同一份權重、同樣 32 位元，結果跟網頁 CPU 那支逐點相同；iPhone 13 Pro 從 36 秒以上變成 1 秒左右。
 * 不是 App、尺寸不合、或算失敗都回 null，呼叫端改用原本的背景執行緒。 */
interface MatchApi { colorMatch(o: { path: string; width: number; height: number; refPath: string; refWidth: number; refHeight: number }): Promise<{ path: string; ms: number }>; colorMatchCancel(): Promise<void> }
const api = () => nativePlugin<MatchApi>('NativeImage');
export interface Pixels { px: Uint8ClampedArray; w: number; h: number }

/** 這台會不會用顯示卡算（不會的話要等十幾秒以上） */
export const hasNativeColorMatch = async () => !!await api();
/** 原圖、參考圖的像素（RGBA）→ 仿色後的原圖（先整張紅、再綠、再藍，0～1）。gone()＝已經不要了：不再重試 */
export async function nativeColorMatch(c: Pixels, s: Pixels, gone: () => boolean): Promise<{ data: Float32Array; ms: number } | null> {
  if ([c, s].some(p => p.w % 4 || p.h % 4 || p.w < 16 || p.h < 16)) return null;
  const p = await api(); if (!p) return null;
  const drop = (path: string) => { if (path) void nativeImage().then(n => n?.remove({ path })).catch(() => {}); };
  let path = '', refPath = '';
  try {
    [path, refPath] = await Promise.all([c, s].map(q => blobToNativeFile(new Blob([q.px as unknown as BlobPart]), 'raw')));
    for (let i = 0; ; i++) {
      /* 離開 App 的時候 iOS 不讓用顯示卡：等回來再算，不要改走要三十幾秒的那條路 */
      while (document.hidden && !gone()) await new Promise<void>(r => document.addEventListener('visibilitychange', () => r(), { once: true }));
      if (gone()) return null;
      try {
        const r = await p.colorMatch({ path, width: c.w, height: c.h, refPath, refWidth: s.w, refHeight: s.h });
        const data = new Float32Array(await (await fetch(fileSrc(r.path), { cache: 'no-store' })).arrayBuffer()); drop(r.path);
        return data.length === c.w * c.h * 3 ? { data, ms: r.ms } : null;
      } catch (e: any) {
        if (gone()) return null;
        if (e?.code !== 'background' || i >= 5) throw e;
        await new Promise(r => setTimeout(r, 150));
      }
    }
  } catch (e) { console.warn('native color match → worker', e); return null; }
  finally { drop(path); drop(refPath); }
}
/** 不要了（換參考圖、離開仿色）：算到一半的那次在下一個步驟之前停下來 */
export const cancelNativeColorMatch = () => { void api().then(p => p?.colorMatchCancel()).catch(() => {}); };
