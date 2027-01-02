/**
 * 影片來源。
 *
 * 整張拼圖的繪製只認一件事：`ctx.drawImage(來源, …)`。
 * 而 `drawImage` 本來就吃 `<video>`，所以這裡的目標不是「多開一條影片管線」，
 * 而是**把一段影片包成一個長得跟 `<img>` 一模一樣的東西** ——
 * 有 `width` / `height`、有 `src`、畫得上去。包好之後，畫布那邊
 * 一行都不必為影片改寫，位置、旋轉、形狀、描邊、發光、動畫、導出全部照舊。
 *
 * 只有兩件事是影片才有的，也只有這兩件要特別處理：
 *   ① 它的內容會變 —— 所有「參數沒變就沿用上一張」的快取都要多吃一個
 *      `videoToken()`（見下面）。
 *   ② 它要有人推著走 —— 畫布不會自己重畫，得有一支迴圈跟著影格重畫。
 */

/** 檔案選擇器要接受的影片格式 */
import { nativePathOf, nativeFileOf, nativePlugin, fileSrc } from './nativeBridge';
import { isNative } from './isNative';
import { get2dWide } from './colorSpace';
import { closeVideoGl, distrustGl, drawVideoCell, guideVideo, markPreviewCopy, readVideoGl, shrinkInto } from './videoFrameGL';
import { nativeFirstFrame } from './videoFirstFrame';
import { offerPoster } from './videoPoster';
import { bindLoop, dropLoop, loopOf, rawTime, setRawTime, takeLoop, videoSwap, type LoopFile } from './videoLoop';

export const VIDEO_ACCEPT = 'video/*,.mp4,.m4v,.mov,.webm,.ogv,.3gp';

/* 有些系統（尤其相簿匯出的 .mov）給的 MIME 是空的，只好退回看副檔名 */
const VIDEO_EXT = /\.(mp4|m4v|mov|qt|webm|ogv|ogg|3gp|3g2|avi|mkv)$/i;

/** 這個檔案是不是影片 */
export const isVideoFile = (f: File | null | undefined): boolean => {
  if (!f) return false;
  if (f.type) return f.type.startsWith('video/');
  return VIDEO_EXT.test(f.name || '');
};

/** 這個來源是不是影片（拿來分岔的唯一判斷，全 App 都用這一支） */
export const isVideoEl = (x: any): x is HTMLVideoElement =>
  !!x && typeof HTMLVideoElement !== 'undefined' && x instanceof HTMLVideoElement;

/**
 * 「現在是第幾格」的號碼牌。
 *
 * 拼圖裡到處都是「參數沒變就把上一張貼回去」的快取（洞裡的底圖、遮罩、
 * 物件的效果圖…），鑰匙都是那些參數本身。影片的參數從頭到尾不會變，
 * 但內容每一格都不一樣 —— 不多給一個會變的東西，畫面就會定格在第一幀。
 *
 * 用「播放時間（毫秒）」而不是「跑一個計數器」：暫停的時候它不會變，
 * 所以暫停時那些快取一樣全部命中，一格都不會白算。
 */
/* 存影片時由原生逐格讀出的畫面（見 utils/frameExactVideo 的 nativeFrameSession）：
   有的話，這支影片「現在這一格」就是它（時間記號跟著換，所有依影格快取的圖層都會跟著更新），不看 <video> 本身 */
const frameOverride = new WeakMap<HTMLVideoElement, { tok: number; src: CanvasImageSource; w: number; h: number }>();
export const setVideoFrameOverride = (el: HTMLVideoElement, o: { tok: number; src: CanvasImageSource; w: number; h: number } | null) => {
  if (o) frameOverride.set(el, o); else frameOverride.delete(el);
};
/** 這支影片上一次交出去的影格畫布有多大（videoFrame 會先把影片縮到畫面需要的大小，影片原生合成要照同一個尺寸先縮） */
export const videoFrameSize = (el: any): { w: number; h: number } | null => {
  const e = isVideoEl(el) ? frameCache.get(el) : undefined;
  return e && e.tok >= 0 ? { w: e.cv.width, h: e.cv.height } : null;
};
/** 直接畫 <video> 的地方用這個：存影片時有原生讀出的那一格就交那一格，沒有就交影片本身 */
export const currentVideoSource = (el: any): any => (isVideoEl(el) ? frameOverride.get(el)?.src ?? (waiting.has(el) ? waiting.get(el) ?? blank() : el) : el);
export const videoToken = (x: any): number =>
  isVideoEl(x) ? (frameOverride.get(x)?.tok ?? (waiting.has(x) ? -2 : frameTok(x))) : 0;
/* 播放中看「影片真的送出第幾張新畫面」，不看播放時間（12/25）：
   ① 影片轉回開頭時，蘋果核心回報的時間會停 0.3 秒才跳，看時間的話我們的畫面會跟著凍住；
   ② 拖東西時畫面一秒重畫 60 次，30 格的影片時間每次都不一樣，同一張畫面會白搬兩次。
   停著、跳時間點時（動畫頁拖進度）兩個都看：時間一換就要重拿 */
const frameNo = new WeakMap<HTMLVideoElement, number>();
/* 停著跳時間點（12/26 實機，四次有三次）：蘋果核心先說「跳好了」，新的那一格卻晚一點才真的換上，而且停著時不一定會通知。
   那一瞬間拿到的是舊畫面，記成「這個時間的畫面」之後就一直不更新。所以跳好之後 0.6 秒內每 80 毫秒重拿一次，最後一次為準 */
const seekedAt = new WeakMap<HTMLVideoElement, number>(), hopping = new WeakSet<HTMLVideoElement>(), SETTLE = 8;
const settling = (el: HTMLVideoElement) => { const t = seekedAt.get(el); return t === undefined ? 0 : Math.min(SETTLE, Math.floor((performance.now() - t) / 80)); };
const countFrames = (el: HTMLVideoElement) => {
  const rvfc = (el as any).requestVideoFrameCallback; if (typeof rvfc !== 'function') return;
  /* 播放器有時候停著跳完、卻一直停在舊的那一格（12/26 實機約六次有一次）。實測：再推 1～20 毫秒沒有用；跳遠一點、
     **等那一格真的顯示出來**再跳回來就會換上（太快跳回來會卡在跳開的那一格）。
     通知裡有「顯示的是第幾秒的畫面」：跳好 0.15 秒後跟要的時間還差 0.1 秒以上才做，最多三輪。
     這段時間畫面留著原來那一格（hopping），不會閃過中間那一格。別人又跳走了、開始播了就馬上停手 */
  let shown = -1, mine = false;
  const off = (t: number) => Math.abs(shown - t) >= .1;
  const land = async (t: number) => {   // 跳過去，等播放器說那一格真的顯示了（最多 0.6 秒）。中途被別人接手就回 false
    mine = true; setRawTime(el, t); const t0 = performance.now();
    while (performance.now() - t0 < 600 && (el.seeking || off(t))) { await new Promise(r => setTimeout(r, 20)); if (!el.paused || Math.abs(rawTime(el) - t) > .02) return false; }
    return el.paused && Math.abs(rawTime(el) - t) <= .02;
  };
  const rescue = async (at: number) => {
    const end = Number.isFinite(el.duration) ? el.duration : 0; hopping.add(el);
    try { for (let n = 0; n < 3 && off(at); n++) { const gap = .5 + n * .25, far = at + gap + .05 < end ? at + gap : Math.max(0, at - gap); if (Math.abs(far - at) < .1 || !await land(far) || !await land(at)) return; } }
    finally { mine = false; hopping.delete(el); seekedAt.set(el, performance.now()); }
  };
  el.addEventListener('seeked', () => {
    seekedAt.set(el, performance.now()); if (mine) return;
    const at = rawTime(el);
    setTimeout(() => { if (el.paused && !el.seeking && !mine && Math.abs(rawTime(el) - at) < 1e-4 && shown >= 0 && off(at)) void rescue(at); }, 150);
  });
  const next = (_: number, m?: { mediaTime?: number }) => { frameNo.set(el, (frameNo.get(el) ?? 0) + 1); if (typeof m?.mediaTime === 'number') shown = m.mediaTime; rvfc.call(el, next); };
  rvfc.call(el, next);
};
const frameTok = (x: HTMLVideoElement) => {
  const n = frameNo.get(x), ms = Math.round((x.currentTime || 0) * 1000);
  return n === undefined ? ms : !x.paused && !x.seeking ? 2e9 + n : 4e9 + (n * 10 + settling(x)) * 1e7 + ms;
};

/* ── 還沒有真的畫面的影片（12/25）─────────────────────────────────────
   剛載入的 <video> 說「資料到了」時，畫面常常還沒解出來。這時候拿它去畫，蘋果核心會把整個畫面卡住等它，
   最多等滿一秒，等不到就畫出黑的（電腦上實測三支影片各卡 1.0 秒）——「導入影片一開始是黑的、又卡」就是這個。
   所以在它真的交出第一格之前（requestVideoFrameCallback 會通知），一律不碰 <video>：
   先用原生從檔案解出來的第一格頂著（畫面大小、位置都一樣），真的有畫面了才換過去。
   值＝頂著的那張（null＝連第一格都還沒有）；不在這裡面＝已經有真的畫面 */
const waiting = new WeakMap<HTMLVideoElement, HTMLImageElement | null>();
let blankCanvas: HTMLCanvasElement | null = null;
const blank = () => blankCanvas ?? (blankCanvas = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }));

/** 影片真的交出第一格時叫一次 cb（這之後拿它去畫才不會卡住畫面）。
    fallbackMs：資料到了、卻一直沒有通知（停著不播的影片）時最多等多久；0＝不設上限 */
export const whenFirstFrame = (el: HTMLVideoElement, cb: () => void, fallbackMs = 1200) => {
  let done = false, timer = 0;
  const go = () => { if (done) return; done = true; clearTimeout(timer); el.removeEventListener('timeupdate', walked); el.removeEventListener('seeked', go); el.removeEventListener('loadeddata', arm); cb(); };
  /* 時間在往前走不代表畫面解出來了（12/26：檔案大的影片時間先走、畫面還是黑的）：有真的通知可以等，就只看通知 */
  const walked = () => { if (el.currentTime > .25 && !(el as any).requestVideoFrameCallback) go(); };
  const arm = () => { if (!done && fallbackMs && !timer) timer = window.setTimeout(go, fallbackMs); };
  (el as any).requestVideoFrameCallback?.(go);
  el.addEventListener('timeupdate', walked); el.addEventListener('seeked', go); el.addEventListener('loadeddata', arm);
  if (el.readyState >= 2) arm();
};

/* 12/26 使用者：剛導入影片是全黑的，過幾秒才出現。
   「第一格好了」的通知來了，拿它去畫卻還是黑的（顯示卡那邊還沒收到、解碼器剛開）—— 不猜是哪一種，換過去之前直接看一眼：
   畫出來幾乎全黑就先不換，繼續顯示原生解出來的第一格，等下一格再看。
   影片本來就從黑畫面開始的（第一格自己就是黑的）不用等。最多等 8 秒 */
let peek: CanvasRenderingContext2D | null = null;
export const isDark = (src: CanvasImageSource): boolean => {
  peek ??= Object.assign(document.createElement('canvas'), { width: 16, height: 16 }).getContext('2d', { willReadFrequently: true });
  if (!peek) return false;
  try { peek.fillRect(0, 0, 16, 16); peek.drawImage(src, 0, 0, 16, 16); const d = peek.getImageData(0, 0, 16, 16).data; let l = 0; for (let i = 0; i < d.length; i += 4) l += d[i] + d[i + 1] + d[i + 2]; return l / 768 < 6; } catch { return false; }
};
/* 看的時候一定要走「真的會畫上去的那一條」（12/26 第二次）：iPhone 拍的 HDR 影片是顯示卡搬的，跟 2D 畫布各走各的 ——
   以前只看 2D 有畫面就換過去，顯示卡那條還是黑的，載入動畫一收就是一塊黑。
   顯示卡那條連續黑了 0.6 秒、2D 卻有畫面：這支影片改走 2D，不再等 */
const darkSince = new WeakMap<HTMLVideoElement, number>();
const shows = (el: HTMLVideoElement): boolean => {
  if (el.readyState < 2 || !el.videoWidth) return false;
  const k = Math.min(1, 480 / Math.max(el.videoWidth, el.videoHeight)), cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(el.videoWidth * k)); cv.height = Math.max(1, Math.round(el.videoHeight * k));
  const g = cv.getContext('2d', { alpha: false }); if (!g) return true;
  try {
    drawVideoCell(el, cv, g, () => g.drawImage(el, 0, 0, cv.width, cv.height));
    if (!isDark(cv)) { darkSince.delete(el); return true; }
    if (isDark(el)) { darkSince.delete(el); return false; }
    const now = performance.now(), from = darkSince.get(el) ?? now; darkSince.set(el, from);
    if (now - from > 600) { distrustGl(el); darkSince.delete(el); }
    return false;
  } catch { return true; } finally { cv.width = cv.height = 1; }
};
/* 剛接上、或停了 0.4 秒以上又恢復的頭 4 格：畫好的那一塊直接看一眼。顯示卡交出黑的、2D 卻有畫面 → 這一格當場用 2D 補上，
   連續 10 格都這樣就整支改走 2D。平常播放不看（每看一次要等顯示卡回覆） */
const fresh = new WeakMap<HTMLVideoElement, { n: number; at: number; bad: number }>();
const mend = (el: HTMLVideoElement, cv: HTMLCanvasElement, g: CanvasRenderingContext2D) => {
  const now = performance.now(), c = fresh.get(el) ?? { n: 0, at: 0, bad: 0 }; fresh.set(el, c);
  if (now - c.at > 400) c.n = 0; c.at = now;
  if (c.n >= 4) return;
  if (isDark(cv) && !isDark(el)) { g.drawImage(el, 0, 0, cv.width, cv.height); if (++c.bad >= 10) distrustGl(el); } else { c.n++; c.bad = 0; }
};
/** 影片真的畫得出東西了（連續看到兩次）才叫 cb。maxMs：一直是黑的最多等多久；wanted：每次再看之前問一下還要不要 */
const whenVisible = (el: HTMLVideoElement, maxMs: number, wanted: () => boolean, cb: (waited: number) => void) => {
  const t0 = performance.now(); let good = 0;
  const look = () => {
    if (!wanted()) return;
    const waited = performance.now() - t0;
    if (waited < maxMs && (good = shows(el) ? good + 1 : 0) < 2) {
      let again = false; const next = () => { if (!again) { again = true; clearTimeout(timer); look(); } };
      const timer = setTimeout(next, 150); (el as any).requestVideoFrameCallback?.(next); return;
    }
    cb(waited);
  };
  look();
};
/** 這支影片「畫面上那一塊」已經畫好、而且不是黑的（影片本來就是黑的也算）。載入動畫要等它才收 */
export const videoPainted = (el: any): boolean => {
  if (!isVideoEl(el)) return true;
  const e = frameCache.get(el); if (!e || e.tok === -1) return false;
  return !isDark(e.cv) || (waiting.has(el) ? isDark(waiting.get(el) ?? blank()) && !!waiting.get(el) : el.readyState >= 2 && isDark(el));
};

/** 一組來源裡所有的影片（重複的只留一份） */
export const videosIn = (sources: any[]): HTMLVideoElement[] => {
  const out: HTMLVideoElement[] = [];
  for (const s of sources) if (isVideoEl(s) && out.indexOf(s) < 0) out.push(s);
  return out;
};

/** 這一組來源合起來的號碼牌 —— 直接串進快取鑰匙用 */
export const videoTokenOf = (sources: any[]): string => {
  const v = videosIn(sources);
  return v.length ? v.map(videoToken).join(',') : '';
};

/* ── 影片要掛在文件上 ────────────────────────────────────────────────
   iOS 對「沒有掛進畫面的 <video>」很不客氣：解碼器可能根本不會動，
   drawImage 就一直畫出同一格（或全黑）。掛進去、但擺在一個 1×1 的角落，
   使用者看不到，解碼器卻會照常工作。
   opacity 不能寫 0 —— 完全透明的元素在部分裝置上跟 display:none 同一個待遇。 */
let stage: HTMLDivElement | null = null;
export const videoStage = (): HTMLDivElement => {
  if (stage && stage.isConnected) return stage;
  stage = document.createElement('div');
  stage.setAttribute('data-abai-video-stage', '');
  stage.style.cssText =
    'position:fixed;left:0;top:0;width:1px;height:1px;overflow:hidden;'
    + 'opacity:0.01;pointer-events:none;z-index:-1;contain:strict';
  document.body.appendChild(stage);
  return stage;
};

/* 全部疊在同一個看得到的點上：照文件流往下排的話，第二支以後就排到那一個點外面去了，
   系統會把看不到的影片當成不用播。大小也只給一個點（畫的時候用的是影片原始尺寸，跟這裡無關） */
const PARKED = 'position:absolute;left:0;top:0;width:1px;height:1px';

/**
 * 讀一段影片，回傳一個「畫得上去、而且長得像 <img>」的元素。
 *
 * 什麼時候算好：有東西可以畫的時候。App 裡是「尺寸讀到＋原生解出第一格」（很快），
 * 其他情況要等影片自己真的交出第一格。
 */
/* iOS App（WKWebView、capacitor:// 頁面）常常播不了 blob: 網址的影片 —— 解碼器拿不到
   可以分段讀取（Range）的來源，就只會觸發 error。從相簿選進來的影片在原生端有實體檔，
   改用 Capacitor 的檔案網址（支援 Range）播放；任一來源失敗就換另一個再試一次。 */
export const loadVideoEl = (url: string): Promise<HTMLVideoElement> => {
  const path = nativePathOf(url);
  if (!path) return loadVideoFrom(url);
  const first = nativeFirstFrame(url), still = first.then(async f => {
    if (!f) return null;
    const im = new Image(); im.src = f.url;
    try { await im.decode(); return im; } catch { return null; }
  });
  /* 播「同一段接很多次」的那一份，轉回開頭才不會停頓（見 videoLoop）；它播不了就退回原檔 */
  const making = takeLoop(url), hdr = first.then(f => f?.hdr ? 'hdr' as const : new Promise<never>(() => { /* 不是 HDR：等循環檔就好 */ }));
  return Promise.race([making, hdr]).then(async loop => {
    if (loop === 'hdr') return loadVideoFrom(fileSrc(path), still, undefined, { url, file: making }).catch(() => { dropLoop(url); return loadVideoFrom(url); });
    if (loop) { try { const el = await loadVideoFrom(loop.url, still, loop); markPreviewCopy(el, !!(await first)?.hdr); return el; } catch { /* 改播原檔 */ } }   // 同一支第二次載入：預覽檔已經在，直接播它
    dropLoop(url);
    return loadVideoFrom(fileSrc(path), still).catch(() => loadVideoFrom(url));
  });
};
/* HDR 影片：預覽檔還在背景轉的時候，元件先掛著原檔（尺寸、檔案路徑都有），畫面停在第一格、不播也不出聲；
   轉好才換過去開始播。值＝原本的網址 */
const later = new WeakMap<HTMLVideoElement, string>();
const holdUntil = (el: HTMLVideoElement, url: string, file: Promise<LoopFile | null>, live: () => void) => {
  let want = true;   // 這段時間有人按播放／暫停只記下來，換好之後照最後說的做
  const own = { play: { configurable: true, value: () => { want = true; return Promise.resolve(); } }, pause: { configurable: true, value: () => { want = false; } }, paused: { configurable: true, get: () => !want } };
  Object.defineProperties(el, own); el.autoplay = false;
  const done = file.then(l => {
    for (const k of Object.keys(own)) delete (el as any)[k];
    if (!later.has(el)) return;   // 等的時候就被收掉了（releaseVideoEl 已經還過循環檔）
    later.delete(el); videoSwap.delete(el);
    const original = el.src;
    const start = (src: string, loop: LoopFile | null) => { markPreviewCopy(el, !!loop); if (loop) bindLoop(el, loop); el.autoplay = want; el.src = src; const s = sounds.get(el); if (s) { dropSound(el); openSound(el, s.key); } if (want) el.play().catch(() => {}); };
    if (l) { el.addEventListener('error', () => { if (loopOf(el) !== l) return; bindLoop(el, null); dropLoop(url); start(original, null); }, { once: true }); start(l.url, l); }
    else { dropLoop(url); start(original, null); }
    whenFirstFrame(el, live, 0);
  });
  later.set(el, url); videoSwap.set(el, done);
};
const loadVideoFrom = (url: string, still?: Promise<HTMLImageElement | null>, loop?: LoopFile, copy?: { url: string; file: Promise<LoopFile | null> }): Promise<HTMLVideoElement> =>
  new Promise((resolve, reject) => {
    const el = document.createElement('video');
    /* muted 是自動播放的唯一條件（所有瀏覽器都一樣）。
       defaultMuted 也要設 —— Safari 看的是這個屬性，不是那個欄位。 */
    el.muted = true;
    (el as any).defaultMuted = true;
    el.loop = true;
    el.autoplay = true;
    el.playsInline = true;
    (el as any).webkitPlaysinline = true;
    el.preload = 'auto';
    el.setAttribute('muted', '');
    el.setAttribute('playsinline', '');
    el.style.cssText = PARKED;
    let settled = false;
    const fail = () => {
      if (settled) return;
      settled = true; clearTimeout(limit);
      waiting.delete(el); later.delete(el);
      try { el.removeAttribute('src'); el.load(); el.remove(); } catch { /* 本來就不在上面 */ }
      reject(new Error('video load failed'));
    };
    const limit = setTimeout(fail, 20000);
    const ready = () => {
      if (settled || el.readyState < 1 || (waiting.has(el) && !waiting.get(el))) return;   // 尺寸有了、而且有東西可以畫
      const w = el.videoWidth, h = el.videoHeight;
      if (!w || !h) return fail();
      settled = true; clearTimeout(limit);
      /* 這兩行就是「長得像 <img>」的全部 —— 管線讀的是 width / height，
         設好之後它跟一張圖再也分不出來。（元素不在畫面上，設了也不影響版面。） */
      el.width = w;
      el.height = h;
      el.play().catch(() => { /* 擋下來就先停著，之後互動時再播 */ });
      resolve(el);
    };
    let turning = false;
    const live = () => {
      if (turning || !waiting.has(el)) return;
      turning = true;
      const im = waiting.get(el), dark = !!im && isDark(im);
      /* 有第一格頂著就慢慢等；第一格本身是黑的就直接換。連第一格都沒有：畫面還蓋著載入動畫，寧可多轉一下也不要露出黑的（最多 8 秒） */
      whenVisible(el, dark ? 0 : 8000, () => waiting.has(el) && el.hasAttribute('src'), waited => {
        waiting.delete(el); im?.removeAttribute('src'); if (!im) offerPoster(url, el);
        if (waited > 100 || !im || dark) void import('./stability').then(m => m.stabilityLog(`影片 ${el.videoWidth}×${el.videoHeight}：${!im ? '沒有第一格' : dark ? '影片自己的第一格就是黑的' : '第一格先頂著'}，回報有畫面後又等了 ${Math.round(waited)}ms`)).catch(() => {});
        ready(); syncSound(el);   // 畫面真的動起來了，聲音這時候才出來
      });
    };
    waiting.set(el, null);
    el.addEventListener('error', fail, { once: true });
    el.addEventListener('loadedmetadata', () => { el.play().catch(() => {}); ready(); }, { once: true });
    videoStage().appendChild(el);
    if (loop) bindLoop(el, loop);
    if (copy) holdUntil(el, copy.url, copy.file, live);
    el.src = url;
    countFrames(el);
    if (!still) whenFirstFrame(el, live);
    else {
      if (!copy) whenFirstFrame(el, live, 0);   // 有第一格頂著，慢慢等沒關係
      void still.then(im => { if (!waiting.has(el)) return; if (im) { waiting.set(el, im); guideVideo(el, im); ready(); } else whenFirstFrame(el, live); });
    }
  });

/**
 * 把 <video> 放回那個 1×1 的角落。
 *
 * 借去別的地方掛（例如直接讓它自己在版面上播）之後，一定要用這支還回來 ——
 * **不能只做 removeChild**。規格寫得很清楚：媒體元素一離開文件就會被暫停，
 * 而暫停之後沒有人會再去播它，畫面就停在最後一格不動了。
 * 這裡是同一個工作階段內「拔起來、立刻插回去」，中間沒有回到穩定狀態，
 * 所以那條暫停規則不會觸發，播放完全不受影響。
 */
export const parkVideoEl = (el: any) => {
  if (!isVideoEl(el)) return;
  try {
    el.style.cssText = PARKED;
    videoStage().appendChild(el);
  } catch { /* 放不回去也不能讓畫面掛掉 */ }
};

/* ── 編輯時聽得到影片的聲音（只在 App 裡：網頁瀏覽器不准有聲音的影片自動播放）─────────
   <video> 一律靜音，聲音由原生播同一個檔案的聲音軌，跟著影片走（VideoWriterPlugin 的 soundOpen／soundSync，12/25）。
   原因：iPhone 規定「有聲音的 <video> 同時只能播一支」，一支開始播，其他的就被系統按暫停 ——
   所以導入好幾支影片時只有一支會動。靜音的 <video> 沒有這個限制，才能一起播、一起有聲音
   （存影片時本來就是把每一支的聲音混在一起，這樣預覽也跟成品一樣）。
   不用網頁的 <audio>：它跟畫面在同一個程序，開始播、轉回開頭時畫面會卡 0.2～0.4 秒（電腦上實測）。
   同一段影片可能有好幾個播放元件（預覽、匯出、效果用），每段影片只讓一個出聲，不會重疊成回音。
   存影片的過程中、存好那一頁播成品時，編輯畫面的聲音先關掉（suspend），結束再打開（resume） */
interface SoundApi {
  /** period、times：影片播的是接了很多次的那一份，聲音也照同一條時間軸接 */
  soundOpen(o: { path: string; period?: number; times?: number }): Promise<{ id: number }>;
  soundSync(o: { id: number; time: number; playing: boolean; sent: number }): Promise<void>;
  soundClose(o: { id: number }): Promise<void>;
  soundState(): Promise<{ items: { id: number; playing: boolean; drift: number }[] }>;
}
const soundApi = () => nativePlugin<SoundApi>('VideoWriter');
const audible = new Map<string, HTMLVideoElement>();
let audioSuspended = 0;
const audioKeyOf = new WeakMap<HTMLVideoElement, string>();
/** id：原生那邊的號碼（0＝還在開、或這支沒有聲音）；told＝最後告訴原生「在播」還是「停」，at＝什麼時候說的 */
interface Sound { key: string; id: number; told: boolean; at: number; off: () => void }
const sounds = new Map<HTMLVideoElement, Sound>();
const SOUND_EVENTS = ['play', 'playing', 'pause', 'waiting', 'seeking', 'seeked', 'timeupdate', 'ended', 'emptied'];

/** 告訴原生現在該不該出聲、影片在第幾秒：狀態變了馬上說，一直在播就每秒對一次 */
const syncSound = (el: HTMLVideoElement, jumped = false) => {
  const s = sounds.get(el); if (!s?.id) return;
  const playing = !audioSuspended && !later.has(el) && !waiting.has(el) &&   // 還在用第一格頂著：畫面沒動，聲音不能先出來（12/26 使用者）
    audible.get(s.key) === el && !el.paused && !el.seeking && el.readyState >= 3 && !document.hidden;
  const now = performance.now();
  if (playing === s.told && !jumped && (!playing || now - s.at < 1000)) return;
  s.told = playing; s.at = now;
  const o = { id: s.id, time: rawTime(el), playing, sent: Date.now() };
  void soundApi().then(p => p?.soundSync(o)).catch(() => {});
};
const syncAllSounds = () => { for (const el of [...sounds.keys()]) syncSound(el); };
const dropSound = (el: HTMLVideoElement) => {
  const s = sounds.get(el); if (!s) return;
  sounds.delete(el); s.off();
  if (s.id) void soundApi().then(p => p?.soundClose({ id: s.id })).catch(() => {});
  if (!sounds.size) document.removeEventListener('visibilitychange', syncAllSounds);
};
const openSound = (el: HTMLVideoElement, key: string) => {
  const path = nativeFileOf(el.currentSrc || el.src); if (!path) return;
  const follow = (e: Event) => syncSound(el, e.type === 'seeked');
  for (const e of SOUND_EVENTS) el.addEventListener(e, follow);
  if (!sounds.size) document.addEventListener('visibilitychange', syncAllSounds);
  const s: Sound = { key, id: 0, told: false, at: 0, off: () => { for (const e of SOUND_EVENTS) el.removeEventListener(e, follow); } };
  sounds.set(el, s);
  void soundApi().then(async p => {
    if (!p) return;
    const l = loopOf(el), id = (await p.soundOpen(l ? { path, period: l.period, times: l.times } : { path })).id;
    if (sounds.get(el) !== s) { if (id) await p.soundClose({ id }); return; }   // 開好之前就不要了
    s.id = id; syncSound(el);
  }).catch(() => { /* 沒有這支方法、讀不開：這支就沒有聲音，畫面不受影響 */ });
};

/** 這個影片元件目前在不在畫面上用：不在（例如物件被刪掉、復原紀錄裡）就靜音，回來再出聲 */
export const setPreviewAudioActive = (el: HTMLVideoElement, active: boolean) => {
  const key = audioKeyOf.get(el);
  if (!key) return;
  if (active) enablePreviewAudio(el, key);
  else { if (audible.get(key) === el) audible.delete(key); dropSound(el); }
};
export const enablePreviewAudio = (el: HTMLVideoElement | null | undefined, key: string | undefined) => {
  if (!el || !key || !isNative()) return;
  audioKeyOf.set(el, key);
  const cur = audible.get(key);
  if (cur && cur !== el && cur.isConnected && (cur.currentSrc || cur.src)) return;   // 這段影片已經有一個在出聲
  audible.set(key, el);
  if (!sounds.has(el)) openSound(el, key);
};
export const releasePreviewAudio = (el: any) => {
  if (!isVideoEl(el)) return;
  for (const [k, v] of audible) if (v === el) audible.delete(k);
  dropSound(el);
};
export const suspendPreviewAudio = () => { audioSuspended++; syncAllSounds(); };
export const resumePreviewAudio = () => { audioSuspended = Math.max(0, audioSuspended - 1); syncAllSounds(); };
/** 測試用：每一支有聲音的影片，聲音有沒有真的在播、比畫面快幾秒 */
export const previewAudioState = async (): Promise<{ playing: boolean; drift: number }[]> =>
  (await soundApi().then(p => p?.soundState()).catch(() => null))?.items ?? [];

/** 收掉一段影片：停下來、解掉解碼器、從角落拿走 */
export const releaseVideoEl = (el: any) => {
  if (!isVideoEl(el)) return;
  releasePreviewAudio(el); waiting.delete(el);
  const loop = loopOf(el); if (loop) { bindLoop(el, null); dropLoop(loop.url); }
  const wait = later.get(el); if (wait) { later.delete(el); dropLoop(wait); }
  const cell = frameCache.get(el); if (cell) { cell.cv.width = cell.cv.height = 1; frameCache.delete(el); }   // 影格畫布一張 5～8MB，不等系統回收
  try {
    el.pause();
    el.removeAttribute('src');
    el.load();
    el.remove();
  } catch { /* 收不掉就算了，不能影響流程 */ }
  if (!stage?.querySelector('video')) closeVideoGl();
};

/** 全部從頭開始播（導出影片時用：錄下來的第一格就要是第一格） */
export const rewindVideos = async (list: HTMLVideoElement[]) => {
  await Promise.all(list.map(v => new Promise<void>(res => {
    try {
      if (Math.abs(v.currentTime) < 0.01) { res(); return; }
      const on = () => { v.removeEventListener('seeked', on); res(); };
      v.addEventListener('seeked', on);
      v.currentTime = 0;
      // 有些格式 seek 不會回報，給一個上限免得卡住整個導出
      setTimeout(() => { v.removeEventListener('seeked', on); res(); }, 400);
    } catch { res(); }
  })));
};

/** 一起播 */
export const playVideos = (list: HTMLVideoElement[]) => {
  list.forEach(v => { try { if (v.paused) v.play().catch(() => { /* 擋下來就算了 */ }); } catch { /* 同上 */ } });
};

/** 一起停。看不到畫面的時候一定要停 —— 解碼器不會因為沒人看就自己休息。 */
export const pauseVideos = (list: HTMLVideoElement[]) => {
  list.forEach(v => { try { if (!v.paused) v.pause(); } catch { /* 停不了就算了 */ } });
};

/* ── 影片的「這一格」先落到一張普通畫布上 ────────────────────────────────
   把 <video> 直接畫進拼圖的畫布很貴，而且貴得很不直覺：

     ‧ 拼圖的畫布是 Display P3 的（見 utils/colorSpace），
     ‧ 畫上去的時候還帶著旋轉與縮放，
     ‧ 而影片解出來的那一格是 YUV、不是 RGB。

   三件事湊在一起，Skia 每一次 drawImage 都得重做「YUV → P3 ＋ 幾何變換」，
   一條快速路徑都走不到。實測**一次 13.9 毫秒**、佔掉整個畫面 42% 的時間 ——
   那就是「導入影片之後格數掉下來」的全部原因，跟圖案、遮罩、濾鏡都無關。

   改成兩段：影片先「原尺寸、不縮放、普通 sRGB」地畫進一張自己的畫布
   （這是瀏覽器最擅長、也最短的那條路），之後所有人都拿那張畫布當來源。
   畫布對畫布的 drawImage 是純記憶體搬移，同樣的縮放旋轉只要 0.06 毫秒。

   同一格只會落一次（拿播放時間當號碼牌），所以一格裡被畫幾次都不會多花；
   畫布掛在 WeakMap 上，影片被回收時它自己跟著走。 */
const frameCache = new WeakMap<HTMLVideoElement, { cv: HTMLCanvasElement; tok: number; wide?: boolean }>();

/**
 * 拿這段影片「現在這一格」的畫布。
 * 不是影片（或第一格還沒解出來）就原樣回傳 —— 所以呼叫端可以無腦包在外面，
 * 圖片那條路一個位元組都不會變。
 *
 * freeze = true：手上已經有一張夠大的就直接用，**不要**去落新的一格。
 * 手指正在畫面上拖的時候用這個。落一格 1080p 在手機等級的 CPU 上要 45 毫秒，
 * 而拖曳中畫面每一格都會重畫 —— 那 45 毫秒就直接排在使用者那一下的前面
 * （實測拖曳的輸入延遲 p90 從 16 毫秒變成 70 毫秒）。
 * 拖的那一兩秒裡影格停著沒有人會發現，手感差別卻是立刻看得出來的。
 */
export const videoFrame = (el: any, maxPx = 0, freeze = false): CanvasImageSource => {
  if (!isVideoEl(el)) return el;
  let ov = frameOverride.get(el);
  if (!ov && waiting.has(el)) {
    const im = waiting.get(el);
    if (!im) return blank();   // 什麼畫面都還沒有：絕對不能去畫 <video>（見 waiting）
    ov = { tok: -2, src: im, w: el.videoWidth || im.naturalWidth, h: el.videoHeight || im.naturalHeight };
  }
  const vw = ov ? ov.w : el.videoWidth | 0, vh = ov ? ov.h : el.videoHeight | 0;
  /* 播放器中途沒資料（剛換檔、系統收走解碼器）：留著上一格，不能去畫 <video> —— 那會是空的，畫面就黑一塊 */
  if (!ov && (el.readyState < 2 || hopping.has(el))) { const last = frameCache.get(el); if (last && last.tok !== -1 && last.cv.width > 1) return last.cv; }
  if (!vw || !vh || (!ov && el.readyState < 2)) return el;
  /* maxPx：這一格最後會被畫成多大。一段 1080p 的影片顯示在 268px 的框裡，
     落格時就直接落成 308px 就好 —— 落成 1920px 再讓每一次 drawImage 去做
     高品質縮圖，等於同一件事做很多遍，而且每一遍都比這一次貴。
     不傳就是原尺寸（底圖那一路要畫得很大，不能先縮）。 */
  /* 要的尺寸分段（每段差 25%）：放大縮小預覽時，畫面上的大小每一格都在變，
     照著每一格的大小重新落格的話，影格的寬高每次取整都不一樣 —— 影片就在框裡一直微微抖、
     貼齊邊緣時那一條白線也跟著出現、消失。分段之後同一段內完全不重落，跨段才換一次 */
  const want = maxPx > 0 ? 64 * Math.pow(1.25, Math.ceil(Math.log(Math.max(64, maxPx) / 64) / Math.log(1.25))) : 0;
  const k = want > 0 ? Math.min(1, want / Math.max(vw, vh)) : 1;
  const w = Math.max(1, Math.round(vw * k)), h = Math.max(1, Math.round(vh * k));
  let e = frameCache.get(el);
  const wide = !!(globalThis as any).__abaiVideoCellWide;   // 量測用：影片格跟主畫布同一種色域
  if (!e || !!e.wide !== wide) { if (e) e.cv.width = e.cv.height = 1; e = { cv: document.createElement('canvas'), tok: -1, wide }; frameCache.set(el, e); }
  const cv = e.cv;
  const tok = videoToken(el);
  /* 什麼時候要重畫這一格：
       ① 影格換了（正常的播放）—— 順便換成這一次要的尺寸；
       ② 這一次要得比手上這張大（例如影片停下來、預覽切回完整倍率）。
     反過來，「同一格、只是這次要得比較小」就**不要重畫**，直接把手上這張
     交出去讓呼叫端自己縮 —— 離開工具時要做一張縮圖，那一下如果照著小尺寸
     重新落一次格，等於把 1080p 的影格再解一次（實測那一下佔掉整個離開時間
     的四分之一）。 */
  const needBigger = cv.width < w || cv.height < h;
  /* 拖曳中：手上那張夠大就直接交出去。夠不夠大是硬條件 ——
     沒有的話畫出來會是糊的，那不能省。 */
  if (freeze && e.tok >= 0 && !needBigger) return cv;
  if (e.tok !== tok || needBigger) {
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    // alpha:false —— 影片沒有透明度，關掉這一項瀏覽器可以少做一次混色
    const g = wide ? get2dWide(cv, { alpha: false }) : cv.getContext('2d', { alpha: false });
    if (!g) return el;
    g.imageSmoothingQuality = 'high';
    try { if (ov) { if (!shrinkInto(ov.src as TexImageSource, srcSide(ov.src, 'w') || vw, srcSide(ov.src, 'h') || vh, cv, g, w, h)) g.drawImage(ov.src, 0, 0, w, h); } else { drawVideoCell(el, cv, g, () => g.drawImage(el, 0, 0, w, h)); mend(el, cv, g); } } catch { return el; }
    e.tok = tok;
  }
  return cv;
};

/** 一張圖自己的像素大小（影格覆蓋記的是影片的大小，實際交來的圖可能比較小） */
const srcSide = (s: any, side: 'w' | 'h'): number => (side === 'w' ? s.naturalWidth || s.videoWidth || s.width : s.naturalHeight || s.videoHeight || s.height) | 0;

/* 存影片時：一張來源（影片那一格）最後只會被畫成 long 像素長，先用 Lanczos 縮到剛好，再交給 2D 擺位置。
   key：同一支影片重複用同一張畫布，不會每一格開新的 */
const shrunk = new WeakMap<object, HTMLCanvasElement>();
export const shrinkFrame = (src: any, long: number, key: object): any => {
  if (!src || !(long > 0)) return src; const sw = srcSide(src, 'w'), sh = srcSide(src, 'h'), k = long / Math.max(1, sw, sh); if (!sw || !sh || k > .95) return src;
  const w = Math.max(1, Math.round(sw * k)), h = Math.max(1, Math.round(sh * k)); let cv = shrunk.get(key); if (!cv) shrunk.set(key, cv = document.createElement('canvas'));
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } const g = cv.getContext('2d', { alpha: false }); if (!g) return src;
  if (isVideoEl(src)) { g.imageSmoothingQuality = 'high'; drawVideoCell(src, cv, g, () => g.drawImage(src, 0, 0, w, h)); mend(src, cv, g); return cv; }
  return shrinkInto(src, sw, sh, cv, g, w, h) ? cv : src;
};

/** 把影片現在這一格照 w×h 畫滿 cv（跨頁拼圖的預覽）。還沒有真的畫面、正在換檔：回 null，留著上一格。
 *  over＝畫布比螢幕多幾倍（濾鏡照螢幕的細度算，系統再縮那一點時才不會冒出鋸齒）；read＝順便把像素讀出來（縮放時交給原生） */
export const paintVideo = (el: HTMLVideoElement, cv: HTMLCanvasElement, w: number, h: number, read = false, over = 1): { px: Uint8Array | Uint8ClampedArray | null; flip: boolean } | null => {
  if (waiting.has(el) || hopping.has(el) || el.readyState < 2 || !el.videoWidth) return null;
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const g = cv.getContext('2d', { alpha: false }); if (!g) return null; g.imageSmoothingQuality = 'high';
  const gpu = drawVideoCell(el, cv, g, () => g.drawImage(el, 0, 0, w, h), over); mend(el, cv, g);
  if (!read) return { px: null, flip: false }; const fast = gpu ? readVideoGl(w, h) : null;
  return fast ? { px: fast, flip: true } : { px: g.getImageData(0, 0, w, h).data, flip: false };
};

/** 這幾段影片裡最長的那一段有幾秒（讀不到就 0） */
export const longestDuration = (list: HTMLVideoElement[]): number => {
  let d = 0;
  for (const v of list) {
    const n = v.duration;
    if (Number.isFinite(n) && n > d) d = n;
  }
  return d;
};
