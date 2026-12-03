/* 影片長度上限（使用者規定：只能導入 10 秒以內的影片）。
 * App 自己的相簿在原生查詢時就只列 10 秒以內（見 PhotoLibraryPlugin.options）；
 * 這裡擋其他所有來源：系統照片選擇器、「檔案」App、其他 App 分享進來、網頁版的選擇器。
 * 做法：任何檔案輸入框收到檔案時，先攔下 change，讀出每段影片的長度，超過的拿掉並提示一次，
 * 剩下的照常交給原本的程式（重新發一次 change）。讀不到長度的影片照常放行（不因為讀不到就擋）。 */
import { isVideoFileName } from './fileTypes';
import { nativePathOf, fileSrc } from './nativeBridge';

/** 最長幾秒（不到 10.5 秒，也就是「照片」App 顯示 0:10 以內） */
export const MAX_VIDEO_SECONDS_IMPORT = 10.5;
export const VIDEO_TOO_LONG_MSG = '只能導入 10 秒以內的影片，超過 10 秒的影片已略過。';

const isVideo = (f: File) => (f.type || '').startsWith('video/') || isVideoFileName(f);

/** 讀影片長度（秒）。讀不到回 NaN */
export function videoSeconds(f: File): Promise<number> {
  return new Promise(resolve => {
    const path = nativePathOf(f);
    const own = path ? null : URL.createObjectURL(f);
    const v = document.createElement('video');
    let done = false;
    const finish = (d: number) => {
      if (done) return; done = true;
      clearTimeout(timer);
      v.removeAttribute('src'); try { v.load(); } catch { /* 收掉就好 */ }
      if (own) URL.revokeObjectURL(own);
      resolve(d);
    };
    const timer = window.setTimeout(() => finish(NaN), 6000);
    v.preload = 'metadata'; v.muted = true;
    v.onloadedmetadata = () => finish(Number.isFinite(v.duration) ? v.duration : NaN);
    v.onerror = () => finish(NaN);
    v.src = path ? fileSrc(path) : own!;
  });
}

const PASS = '__abaiVideoLenChecked';
let installed = false;
export function installVideoLengthGuard() {
  if (installed) return;
  installed = true;
  document.addEventListener('change', e => {
    const input = e.target;
    if (!(input instanceof HTMLInputElement) || input.type !== 'file') return;
    if ((e as any)[PASS]) return;                       // 已經檢查過、重新發出來的那一次
    const files = Array.from(input.files || []);
    if (!files.some(isVideo)) return;
    e.stopImmediatePropagation();
    void (async () => {
      const keep: File[] = [];
      let dropped = 0;
      for (const f of files) {
        if (!isVideo(f)) { keep.push(f); continue; }
        const d = await videoSeconds(f);
        if (Number.isFinite(d) && d >= MAX_VIDEO_SECONDS_IMPORT) dropped++;
        else keep.push(f);
      }
      if (dropped) alert(VIDEO_TOO_LONG_MSG);
      try {
        const dt = new DataTransfer();
        keep.forEach(f => dt.items.add(f));
        input.files = dt.files;
      } catch { /* 換不了就照原本的檔案 */ }
      if (!keep.length) {
        /* 全部都被拿掉：讓工具知道這次沒有東西（跟按取消一樣），輸入框清空才能再選同一個檔案 */
        input.dispatchEvent(new CustomEvent('abai-pick-fail'));
        window.dispatchEvent(new CustomEvent('abai-import-cover', { detail: false }));
        try { input.value = ''; } catch { /* 清不掉就算了 */ }
        return;
      }
      const again = new Event('change', { bubbles: true });
      (again as any)[PASS] = true;
      input.dispatchEvent(again);
    })();
  }, true);
}
