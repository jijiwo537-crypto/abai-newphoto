import { fileSrc, nativeFileOf, nativePlugin } from './nativeBridge';

/* 影片的第一格，由原生直接從檔案解出來（12/25）。
 *
 * 為什麼不等 <video> 自己給：蘋果的網頁核心要先建好整套播放器，第一格常常要等幾百毫秒；這段時間拿 <video>
 * 去畫，核心會把整個畫面卡住等它，最多等滿一秒，等不到就畫出黑的（電腦上實測三支影片各卡 1.0 秒）。
 * 原生 AVAssetReader 只解一格，跟播放器無關；HDR 在解碼時就轉成一般亮度，方向也轉正，跟存影片時的每一格同一套。
 *
 * 同一個檔案只做一次。不是 App、或這版 App 沒有這支方法就回 null，由網頁自己的方法頂著。 */
/** hdr：這支是 HDR，要先轉一份一般亮度的預覽檔才播（見 videoLoop） */
export interface FirstFrame { url: string; videoWidth: number; videoHeight: number; hdr: boolean }
interface FirstFrameApi { firstFrame(o: { path: string; maxSide: number }): Promise<{ path: string; videoWidth: number; videoHeight: number; hdr?: boolean }> }

/** <video> 還沒有自己的畫面時，濾鏡先拿這張第一格去算（第一格交出來就拿掉）：重新打開有濾鏡的影片不會先看到沒有濾鏡的樣子 */
export const videoStill = new WeakMap<HTMLVideoElement, HTMLImageElement>();

const made = new Map<string, Promise<FirstFrame | null>>();

export function nativeFirstFrame(url: string): Promise<FirstFrame | null> {
  const path = nativeFileOf(url);
  if (!path) return Promise.resolve(null);
  let hit = made.get(path);
  if (!hit) {
    hit = Promise.race([read(path), new Promise<null>(r => setTimeout(() => r(null), 4000))]).catch(() => null);
    made.set(path, hit);
    void hit.then(f => { if (!f) made.delete(path); });   // 失敗的不留，下次還能再試
  }
  return hit;
}

async function read(path: string): Promise<FirstFrame | null> {
  const api = await nativePlugin<FirstFrameApi>('VideoWriter');
  if (!api) return null;
  const r = await api.firstFrame({ path, maxSide: 1440 });
  try {
    const blob = await (await fetch(fileSrc(r.path))).blob();
    return blob.size ? { url: URL.createObjectURL(blob), videoWidth: r.videoWidth, videoHeight: r.videoHeight, hdr: !!r.hdr } : null;
  } finally { void import('./nativeImage').then(m => m.nativeImage()).then(n => n?.remove({ path: r.path })).catch(() => {}); }
}
