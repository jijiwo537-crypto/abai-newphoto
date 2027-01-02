/* 從 utils/layoutLogic.ts 原封搬出的頂層純邏輯（R32 第三步，工具自動挑選：沒有畫面、沒有 React），原文一字不改 */
import { isSeamRaster } from './photoSeams';
import { videoPoster } from './videoPoster';
import { nativeFirstFrame } from './videoFirstFrame';
import { sourceHasAlpha } from './photoFx';
import { nativePathOf, fileSrc } from './nativeBridge';
/** 影片要不要走「跟照片一樣」的擺法（真實大小、不用 transform 縮放）：沒旋轉、沒形狀／圓角／羽化／描邊、不透明 */
export const videoPlainSeam = (image: any, moving: boolean) => !!image.isVideo && !moving && isSeamRaster(image);

/** 是不是影片檔（用 MIME 或副檔名判斷都可以） */
export const isVideoFile = (f: File) => f.type.startsWith('video/') || /\.(mp4|mov|m4v|webm|ogv|3gp)$/i.test(f.name);
/* App 從相簿選進來的影片只是一個「空殼」File（不把幾百 MB 讀進 JavaScript），真正的檔案在原生端。
   空殼的 blob 網址播不出來、也讀不到尺寸 —— 跨頁拼圖原本直接拿它來播，影片就導入不了。
   影片一律改用原生檔案的網址（支援分段讀取），預覽、尺寸、縮圖、匯出全部用這一條。網頁版沒有原生路徑，照舊用 blob。 */
export const playableMediaUrl = (f: File, url: string) => {
  const path = nativePathOf(f) || nativePathOf(url);
  return path ? fileSrc(path) : url;
};

/** 影片的原始尺寸：等 metadata 進來就有 videoWidth / videoHeight */
/**
 * 影片的尺寸，順便烤一張「第一格」。
 *
 * 那張第一格是給濾鏡／特效卡片牆用的：卡片是拿一條網址塞進 <img> 去重畫縮圖的，
 * 而 <img src="blob:…mp4"> 永遠載不出來 —— 不處理的話影片圖層的卡片牆整面是空的，
 * 使用者根本看不到每個濾鏡長什麼樣（「影片大部分東西不能調整」的一部分）。
 * 烤一張 PNG 當卡片的來源，卡片就跟圖片圖層長得一模一樣。
 * 真正畫到畫面上的仍然是影片本人，這張只給卡片看。
 */
export const pendingVideoPosters = new Map<string, Promise<string | undefined>>();
export const getVideoDimensions = async (url: string): Promise<{ width: number; height: number; poster?: string; posterReady: Promise<string | undefined> }> => {
  /* App 裡：尺寸和第一格由原生一次給齊（不必另開一個影片元素），放上去就有畫面 */
  const first = await nativeFirstFrame(url);
  if (first && first.videoWidth && first.videoHeight) return { width: first.videoWidth, height: first.videoHeight, poster: first.url, posterReady: Promise.resolve(first.url) };
  return new Promise((resolve) => {
    const v = document.createElement('video');
    v.preload = 'auto';
    v.muted = true;
    (v as any).playsInline = true;
    let done = false;
    let resolvePoster: (value?: string) => void;
    const posterReady = new Promise<string | undefined>(r => { resolvePoster = r; });
    pendingVideoPosters.set(url, posterReady);
    const dimensions = () => ({ width: v.videoWidth || 800, height: v.videoHeight || 600, posterReady });
    // 有中繼資料就能放圖層；解縮圖不能卡住導入佇列（尤其 iOS 上很大的 HEVC 檔）
    v.onloadedmetadata = () => resolve(dimensions());
    const finish = (poster?: string) => {
      if (done) return; done = true;
      clearTimeout(timeout);
      resolvePoster(poster);
      const release = () => {
        resolve({ ...dimensions(), poster });
        try { v.removeAttribute('src'); v.load(); } catch { /* 收不掉算了 */ }
      };
      // 縮圖比這裡的 metadata 先到：等尺寸讀到再收掉這個元素
      if (v.videoWidth || v.error) release(); else { v.addEventListener('loadedmetadata', release, { once: true }); v.addEventListener('error', release, { once: true }); }
    };
    // 第一格交給 videoPoster（跳到開頭、等畫面真的解出來才畫）；
    // 尺寸只要 metadata，上面已經先交出去了
    void videoPoster(url, 480).then(p => finish(p));
    v.onerror = () => finish();
    // 第一格一直等不到也不能卡住匯入
    const timeout = setTimeout(() => finish(), 9000);
    v.src = url;
  });
};

/**
 * 預覽用的影片元素：跟照片一樣一個網址共用一個元素，
 * 這樣重畫、匯出都拿到同一個播放中的影片（不會各自播各自的）。
 */
export const previewVideos = new Map<string, HTMLVideoElement>();
export const getPreviewVideo = (src: string) => {
  let v = previewVideos.get(src);
  if (!v) {
    v = document.createElement('video');
    v.src = src;
    v.muted = true;
    v.loop = true;
    v.autoplay = true;
    v.playsInline = true;
    (v as any).disablePictureInPicture = true;
    v.play().catch(() => { /* 使用者還沒互動就先不播 */ });
    previewVideos.set(src, v);
  }
  return v;
};

/** 離開拼圖：預覽用的影片全部停掉、放掉解碼器（不然每段影片都在背景一直循環播放、佔著記憶體與電量） */
export const releasePreviewVideos = () => {
  previewVideos.forEach(v => { try { v.pause(); v.removeAttribute('src'); v.load(); } catch { /* 已經不能用了 */ } });
  previewVideos.clear();
};

export const getImageDimensions = (url: string): Promise<{ width: number; height: number }> => {
  return new Promise((resolve) => {
    const img = new Image();
    /* 12/13 實機：只為了讀尺寸卻把整張原圖解開，讀完一直留著（回主頁後還佔 186MB）→ 讀到就拿掉 src，當場放掉像素 */
    const done = () => { img.onload = img.onerror = null; img.removeAttribute('src'); };
    img.onload = () => {
      const d = { width: img.naturalWidth || img.width, height: img.naturalHeight || img.height };
      done(); resolve(d);
    };
    img.onerror = () => {
      done(); resolve({ width: 800, height: 600 });
    };
    img.src = url;
  });
};
/* 去背圖（有透明像素）：可以縮得比一般照片更小，放大最多到「一整頁」那麼大。
   判斷結果依網址快取；還沒載入的先當一般照片，載入完下一次手勢就會套用。 */
export const floatingAlpha = new Map<string, boolean>();

/* 這張圖是去背圖嗎（有透明像素）。圖還沒解碼就先當不是，解好後重畫一次。 */
/* 這張是不是去背圖：true／false＝確定，null＝還不知道（圖還沒解碼）。
   先查快取、再試著同步判斷（畫面上已經在用的圖通常已經解碼好），都不行才等載入。
   「還不知道」時面板先畫空白，不能先畫一般面板 —— 那就是「先閃出濾鏡頁」。 */
export const alphaBySrc = new Map<string, boolean>();
export const alphaNow = (src: string): boolean | null => {
  const known = alphaBySrc.get(src);
  if (known !== undefined) return known;
  const im = new Image(); im.src = src;
  if (im.complete && im.naturalWidth) { const v = sourceHasAlpha(im); alphaBySrc.set(src, v); im.removeAttribute('src'); return v; }
  return null;
};

/** 卡片縮圖做好了：大張的來源（原圖）就不必留在快取裡了。卡片才幾十個點寬，每張照片的原圖
    為了做卡片一直解開著（一張 1200 萬像素約 48MB），編輯幾張照片之後就把記憶體吃光。
    還有人在用的那個元素不受影響（只是這裡不再替它留著） */
/* 12/8 深夜：拿出快取的大圖還解開著（要等回收，網頁程序不一定會回收；實機回主頁後還留 47MB）→ 記下來，離開工具時一定放掉 */
export const droppedPreviewImgs = new Set<HTMLImageElement>();
export const madePreviewImgs = new Set<WeakRef<HTMLImageElement>>();
