import { nativeFileOf, fileSrc } from './nativeBridge';
import { nativeFirstFrame } from './videoFirstFrame';
import { videoStage } from './videoSource';
/* 影片的第一格縮圖（濾鏡／特效卡片牆、拖曳預覽用）。
 *
 * 卡片是把網址塞進 <img> 重畫的，影片網址畫不出東西，所以要先烤一張第一格。
 * 不在「影格資料到了」那一刻直接畫：iOS 上那時常常還沒有真的解出畫面，
 * 畫出來是黑的或透明的；有的地方甚至只等到 metadata 就交差，根本沒有縮圖。
 *
 * App 裡直接用原生解出來的第一格（跟導入時先顯示的是同一張）；拿不到才用下面網頁的做法。
 *
 * 網頁的做法：另開一個靜音的 <video>，跳到開頭（0.001 秒，強迫解出第一格），
 * 等 seeked 之後再等畫面真的交出來（requestVideoFrameCallback，沒有就等兩幀），
 * 才畫進小畫布存成 blob 網址。同一個網址只做一次，大家共用結果。
 */
const cache = new Map<string, Promise<string | undefined>>();

export function videoPoster(url: string, maxSide = 512): Promise<string | undefined> {
  if (!url) return Promise.resolve(undefined);
  let hit = cache.get(url);
  if (!hit) {
    hit = nativeFirstFrame(url).then(f => f?.url ?? grab(url, maxSide));
    cache.set(url, hit);
    // 失敗的不要留著，下次還能再試
    hit.then(p => { if (!p) cache.delete(url); });
  }
  return hit;
}

const shrink = (v: HTMLVideoElement, maxSide: number) => new Promise<string | undefined>(done => {
  try {
    const w = v.videoWidth, h = v.videoHeight, k = Math.min(1, maxSide / Math.max(w, h)), c = document.createElement('canvas'), g = c.getContext('2d');
    if (!w || !h || !g) return done(undefined);
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    g.drawImage(v, 0, 0, c.width, c.height);
    c.toBlob(b => { c.width = c.height = 0; done(b ? URL.createObjectURL(b) : undefined); }, 'image/jpeg', 0.85);
  } catch { done(undefined); }
});
/** 沒有原生第一格時（網頁版）：剛導入的影片交出第一格的那一刻，順手留一張當縮圖。
    不要再另開一個影片元素去抓：兩個會搶解碼，正在播的那支會停住一兩秒、縮圖也抓不到（電腦上實測） */
export function offerPoster(url: string, v: HTMLVideoElement) {
  if (cache.has(url)) return;
  const made = shrink(v, 512); cache.set(url, made);
  void made.then(p => { if (!p) cache.delete(url); });
}

function grab(url: string, maxSide: number): Promise<string | undefined> {
  /* 從相簿選的影片：網址只是代表用的空殼，實際內容在原生端的檔案，直接讀那個檔 */
  const native = nativeFileOf(url);
  if (native) url = fileSrc(native);
  return new Promise(resolve => {
    const v = document.createElement('video');
    v.muted = true; v.preload = 'auto'; (v as any).playsInline = true;
    v.setAttribute('playsinline', ''); v.setAttribute('muted', '');
    if (!url.startsWith('blob:') && !url.startsWith('data:')) v.crossOrigin = 'anonymous';
    let done = false;
    const finish = (out?: string) => {
      if (done) return; done = true;
      clearTimeout(timer);
      try { v.pause(); v.removeAttribute('src'); v.load(); v.remove(); } catch { /* 收不掉算了 */ }
      resolve(out);
    };
    const timer = setTimeout(() => finish(), 8000);
    const draw = () => { void shrink(v, maxSide).then(finish); };
    const whenPainted = () => {
      const rvfc = (v as any).requestVideoFrameCallback;
      if (typeof rvfc === 'function') {
        rvfc.call(v, () => draw());
        // 有些瀏覽器暫停中的影片不會回呼：給它一點時間，不來就直接畫
        setTimeout(() => { if (!done) draw(); }, 300);
      } else requestAnimationFrame(() => requestAnimationFrame(draw));
    };
    v.addEventListener('seeked', whenPainted, { once: true });
    v.addEventListener('loadedmetadata', () => {
      try { v.currentTime = Math.min(0.001, (v.duration || 1) / 2); } catch { whenPainted(); }
    }, { once: true });
    v.addEventListener('error', () => finish(), { once: true });
    videoStage().appendChild(v);   // iOS 不會替沒掛在頁面上的影片解畫面（原本縮圖一直空白的原因）
    v.src = url;
    try { v.load(); } catch { /* 有 src 就會自己載 */ }
  });
}
