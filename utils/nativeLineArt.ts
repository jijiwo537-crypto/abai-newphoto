import { nativeImage, blobToNativeFile } from './nativeImage';
import { fileSrc, nativePlugin } from './nativeBridge';

/* 點陣文字的線稿模型交給手機的顯示卡算（12/25，見 ios/App/App/ABAILineArt.swift）。
 * 同一個模型、同一份權重，結果跟網頁 CPU 那支平均差不到 0.1 階；iPhone 13 Pro 從 8 秒左右變成 1 秒內。
 * 不是 App、尺寸不合、或算失敗都回 null，呼叫端改用原本的背景執行緒。 */
interface LineApi { lineArt(o: { path: string; width: number; height: number }): Promise<{ path: string; ms: number }>; lineArtRelease(): Promise<void> }
const api = () => nativePlugin<LineApi>('NativeImage');

/** 照片像素（RGBA）→ 線稿（每點 0～255） */
export async function nativeLineArt(px: Uint8ClampedArray, w: number, h: number): Promise<{ data: Uint8Array; ms: number } | null> {
  if (w % 4 || h % 4 || w < 32 || h < 32) return null;
  const p = await api(); if (!p) return null;
  const drop = (path: string) => { void nativeImage().then(n => n?.remove({ path })).catch(() => {}); };
  let input = '';
  try {
    input = await blobToNativeFile(new Blob([px as unknown as BlobPart]), 'raw');
    const r = await p.lineArt({ path: input, width: w, height: h });
    const data = new Uint8Array(await (await fetch(fileSrc(r.path), { cache: 'no-store' })).arrayBuffer()); drop(r.path);
    return data.length === w * h ? { data, ms: r.ms } : null;
  } catch (e) { console.warn('native line art → worker', e); return null; }
  finally { if (input) drop(input); }
}
/** 離開點陣工具：放掉權重 */
export const releaseNativeLineArt = () => { void api().then(p => p?.lineArtRelease()).catch(() => {}); };
