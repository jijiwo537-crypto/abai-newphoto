/* 從 utils/layoutLogic.ts 原封搬出的頂層純邏輯（R32 第三步，工具自動挑選：沒有畫面、沒有 React），原文一字不改 */
import { cornerR, isImgShaped, imgShapeBox, withImgOutline } from './gridShapePaint';
import { featherBlurPixels } from './featherBlur';
/* 描邊（加上間距）往外長多少，畫布四周就要留多少，不然粗描邊會被畫布邊切成直線（看起來變方形）。
   至少留 20（跟以前一樣），往上以 10 為一級：拖滑桿時不會每一格都重新配置畫布。 */
export const imgStrokePad = (image: { imgStrokeWidth?: number; imgStrokeGap?: number }) =>
  image.imgStrokeWidth ? Math.max(20, Math.ceil(((image.imgStrokeWidth || 0) + (image.imgStrokeGap || 0) + 2) / 10) * 10) : 0;

/* ── 圖片的外形（形狀）───────────────────────────────────────────────
 *
 * 圖片本來只有「方形＋圓角」一種外形。這一組讓它可以換成圓形、星型、愛心。
 *
 * 路徑直接借用「新增圖形」那一份（shapePathD）—— 兩邊畫出來的圓形、星星、
 * 愛心因此是同一顆，不會出現「圖形的星星跟圖片的星星長得不一樣」。
 *
 * 最要緊的一條規矩：**沒設形狀時，這幾支的行為要跟一般矩形完全一樣。**
 * 所有既有的圖片都沒有 imgShape，一律走 isImgShaped() 為 false 的那條路，
 * 也就是原本的 roundRectPath／drawImage，一個像素都不會變。
 */

/** 圖片可以選的外形。'rect' ＝ 原本的方形（還是可以再套圓角）。 */
export const IMG_SHAPES: { id: string; label: string; glyph: string }[] = [
  // glyph ＝ 按鈕上要畫哪一顆（用 shapePathD 的向量，不靠圖示字型）
  { id: 'rect', label: '方形', glyph: 'square' },
  { id: 'circle', label: '圓形', glyph: 'circle' },
  { id: 'star', label: '星型', glyph: 'star' },
  { id: 'heart', label: '愛心', glyph: 'heart' },
];

/** 圖片在形狀裡最多能放到幾倍（跟佈局的格子同一個上限） */
export const IMG_SHAPE_MAX_ZOOM = 5;

export const clampImgZoom = (z: any) =>
  Math.max(1, Math.min(IMG_SHAPE_MAX_ZOOM, Number(z) || 1));

/**
 * 圖片在形狀裡還能往各方向挪多遠（單位跟 w／h 一樣，回傳的是半徑）。
 *
 * 看得見的只有中間那個正方形，所以只要「圖片蓋得住那個正方形」就不會露出空隙：
 *   橫向可拖 = (圖片寬 × 倍率 − 正方形邊長) / 2
 * 因此橫的照片在倍率 1 時就已經可以左右拖了（寬比正方形寬），
 * 上下要拖則得先放大一點 —— 跟佈局裡調整格子內照片是同一種手感。
 */
/**
 * 兩指放大／縮小時，位移要怎麼跟著變，才會像是「以形狀的中心為基準」在縮放。
 *
 * imgShapeX／Y 存的是「佔可拖範圍的幾成」。可拖範圍會隨倍率一起變大，
 * 所以倍率一動、同樣的比例換算出來的實際位移就變了 —— 畫面上看起來就是
 * 一邊放大一邊往旁邊滑，基準點跑掉。
 *
 * 要讓形狀中心底下的那一個點固定不動，實際位移必須跟倍率成正比
 * （位移 / 圖片寬度 不變）。所以這裡先還原成實際位移、乘上倍率的變化，
 * 再換算回新的比例，最後夾回範圍內。
 */
export const zoomAboutShapeCenter = (
  w: number, h: number, z0: number, z1: number, x0: any, y0: any,
) => {
  const a = imgShapePan(w, h, z0), b = imgShapePan(w, h, z1);
  const cl = (v: number) => Math.max(-1, Math.min(1, v));
  const k = (Number(z0) || 1) > 0 ? (z1 / (Number(z0) || 1)) : 1;
  const offX = (Number(x0) || 0) * a.rx * k;
  const offY = (Number(y0) || 0) * a.ry * k;
  return {
    x: b.rx > 0.5 ? cl(offX / b.rx) : 0,
    y: b.ry > 0.5 ? cl(offY / b.ry) : 0,
  };
};

export const imgShapePan = (w: number, h: number, zoom: any) => {
  const b = imgShapeBox(w, h);
  const z = clampImgZoom(zoom);
  return { rx: Math.max(0, (w * z - b.s) / 2), ry: Math.max(0, (h * z - b.s) / 2) };
};

/**
 * 把圖片畫進外框裡。
 *
 * **預設不放大**（imgShapeZoom 沒設就是 1）—— 選了形狀之後圖片的大小、
 * 看到的範圍都跟原本一模一樣，只是被裁成那個形狀而已。要放大是使用者
 * 自己兩指捏出來的，不是我們偷偷幫他放大。
 *
 * 倍率 1、沒有位移時，這一行等同於原本的 drawImage(base, x, y, w, h)。
 */
export const drawImgBase = (
  g: CanvasRenderingContext2D, base: CanvasImageSource,
  x: number, y: number, w: number, h: number, o: any,
) => {
  if (!isImgShaped(o?.imgShape)) { g.drawImage(base, x, y, w, h); return; }
  const z = clampImgZoom(o.imgShapeZoom);
  const dw = w * z, dh = h * z;
  const { rx, ry } = imgShapePan(w, h, z);
  const cl = (v: any) => Math.max(-1, Math.min(1, Number(v) || 0));
  g.drawImage(
    base,
    x + (w - dw) / 2 + cl(o.imgShapeX) * rx,
    y + (h - dh) / 2 + cl(o.imgShapeY) * ry,
    dw, dh,
  );
};


/**
 * 產生一張遮罩（白色、alpha 就是可見度）。
 * radiusPct 是圓角，佔短邊的百分比 0~50。
 *
 * featherPct（0~100）＝ 羽化要從圖片邊緣往中心走多遠：
 *    0 ＝ 不羽化，邊緣是硬的
 *   50 ＝ 淡出帶佔短邊的四分之一（邊緣走到「邊緣與中心的正中間」）
 *  100 ＝ 淡出帶一路走到圖片中心，整張圖都在漸層裡
 * 不管調多少，最外緣一定是完全透明、帶子的內側一定是完全不透明。
 */
export const makeShapeMask = (
  w: number, h: number, radiusPct: number, featherPct: number,
  /** 圖片的外形。沒給就是原本的圓角矩形 */
  kind?: string,
  /** 一律在原尺寸上算模糊（比對用） */
  exact = false,
  /* 畫進這張（呼叫端馬上就用掉、不留著的時候傳）。拖羽化滑桿每一格都要一張新遮罩：
     每次開新畫布，iOS 回收畫布記憶體又很慢，連續拖一陣子分頁就被系統砍掉重開。 */
  into?: HTMLCanvasElement,
) => {
  const c = into || document.createElement('canvas');
  c.width = Math.max(4, Math.round(w));
  c.height = Math.max(4, Math.round(h));
  const g = c.getContext('2d', { willReadFrequently: featherPct > 0 })!;
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  g.clearRect(0, 0, c.width, c.height);
  const fp = Math.max(0, Math.min(100, featherPct));
  const rp = Math.max(0, Math.min(50, radiusPct));
  /* 淡出帶要多寬。
     以「短邊的一半」當滿分：fp = 100 時帶寬就是短邊的一半，
     也就是從邊緣一路淡到圖片中心。

     模糊是三次盒狀模糊：半徑 r 疊三次會把一條硬邊抹開到 ±3r，
     所以帶寬 = 2 × 3r；形狀再往內縮 3r，最外緣才會剛好收斂到 0。
     反推就是 r = 帶寬 / 6。 */
  const w0 = c.width, h0 = c.height;
  const half = Math.min(c.width, c.height) / 2;
  /* 滑桿的數字＝「淡出帶從邊緣往內走多少」，直接對應、不加任何曲線：
       10  → 走到「邊緣到中心」的 10%
       50  → 走一半
       100 → 一路走到中心
     這樣滑桿上看到的數字就是實際的效果，調起來心裡有底。 */
  const bandW = (fp / 100) * half;
  /* 半徑不能取整數：預覽那張遮罩邊長 240，取整數的話整條滑桿只有 20 種樣子，拖起來一格一格跳 */
  const r = fp > 0 ? bandW / 6 : 0;
  // 讓出 3r（最多 +1，是因為離散的盒狀模糊在邊界還會留一點點；剛離開 0 的時候也要連續）
  const inset = r > 0 ? r * 3 + Math.min(1, r) : 0;
  g.fillStyle = '#fff';
  const R = Math.max(0, cornerR(rp, c.width, c.height) - inset);
  /* 羽化帶寬一點的時候，模糊在縮小 d 倍的那一張上算，而且**直接把那張小的交回去**，
     由呼叫端畫上去時讓 GPU 一次放大（呼叫端本來就是照目標尺寸 drawImage）。
     不在 CPU 上把小張用高品質平滑放大回原尺寸 —— iPhone 上那一步本身就要幾十毫秒，
     羽化越大越常走這條，就是「接近 100 特別卡」。
     縮小後的半徑通常不是整數，用小數半徑的盒狀模糊（tripleBoxKernel），模糊寬度連續；
     再扣掉「縮小時的平均」與「放大時的雙線性內插」本身帶來的那一點點模糊
     （變異數各 d²/12、d²/6），整體跟原尺寸算的同一個寬度。 */
  let d = 1;
  if (!exact && r >= 6) d = Math.max(1, Math.floor(r / 3));
  if (d > 1) {
    const sw = Math.max(4, Math.ceil(c.width / d)), sh = Math.max(4, Math.ceil(c.height / d));
    const kx = sw / c.width, ky = sh / c.height, dd = 1 / Math.min(kx, ky);
    // 原尺寸的三次盒狀模糊變異數 = r(r+1)；減去縮放本身的 d²/4，再換回縮小後的半徑 ρ（ρ(ρ+1)=σ²/d²）
    const target = Math.max(1, r * (r + 1) - dd * dd / 4) / (dd * dd);
    const rho = (-1 + Math.sqrt(1 + 4 * target)) / 2;
    c.width = sw; c.height = sh;
    const sg = c.getContext('2d', { willReadFrequently: true })!;
    sg.setTransform(kx, 0, 0, ky, 0, 0);
    sg.fillStyle = '#fff';
    withImgOutline(
      sg, inset, inset, w0 - inset * 2, h0 - inset * 2, kind, R, R,
      p => { p ? sg.fill(p) : sg.fill(); },
    );
    sg.setTransform(1, 0, 0, 1, 0, 0);
    const px = sg.getImageData(0, 0, sw, sh);
    featherBlurPixels(px, sw, sh, rho);
    sg.putImageData(px, 0, 0);
    return c;
  }
  withImgOutline(
    g, inset, inset, c.width - inset * 2, c.height - inset * 2, kind, R, R,
    p => { p ? g.fill(p) : g.fill(); },
  );

  if (r > 0) {
    const px = g.getImageData(0, 0, c.width, c.height);
    featherBlurPixels(px, c.width, c.height, r);
    g.putImageData(px, 0, 0);
  }
  return c;
};

/**
 * 預覽用的遮罩。只依「長寬比 + 圓角 + 羽化」快取，縮放圖片時不用重算；
 * 遮罩本來就是平滑的，拉伸貼上看不出差別。
 */
export const maskCanvasCache = new Map<string, HTMLCanvasElement>();
export const previewMask = (aspect: number, radiusPct: number, featherPct: number, kind?: string) => {
  const key = `${aspect.toFixed(2)}|${radiusPct}|${featherPct}|${kind || ''}`;
  const hit = maskCanvasCache.get(key);
  if (hit) return hit;
  /* 有羽化的遮罩用比較小的邊長。
     這一張的成本幾乎全在「模糊」那一步，而模糊是隨面積成長的 ——
     實測 400×267 要 13.6 毫秒、240×160 只要 4.2 毫秒（PNG 編碼本身
     只有 0.6 毫秒，因為這張圖就是一片平滑的漸層、壓完才 4KB）。
     拖羽化滑桿時每換一個數字就要做一次，那 13.6 毫秒正是「很卡」。
     羽化本來就是一片平滑的過渡，放大貼上看不出任何差別；
     沒有羽化的（純外形／圓角）邊緣是硬的，維持 400 不動。
     匯出走的是另一條全解析度的路（makeShapeMask），成品一個像素都沒變。 */
  const MAX = featherPct > 0 ? 240 : 400;
  const w = aspect >= 1 ? MAX : Math.max(16, Math.round(MAX * aspect));
  const h = aspect >= 1 ? Math.max(16, Math.round(MAX / aspect)) : MAX;
  const c = makeShapeMask(w, h, radiusPct, featherPct, kind);
  if (maskCanvasCache.size > 60) maskCanvasCache.clear();
  maskCanvasCache.set(key, c);
  return c;
};

/**
 * 一個圖層「看得到的那一塊形狀」，換成 CSS 講得出來的東西。
 *
 * 單純圓角 → border-radius。值就是 cornerR（(比例/100)×短邊），跟匯出一模一樣，
 *   而且合成器直接畫，**不用解碼任何圖** —— 拖圓角滑桿因此不會閃。
 * 羽化或非矩形的外形 → 遮罩圖，來源是跟匯出同一支 makeShapeMask。
 *
 * 影片圖層與「拖曳互換時那層變暗」用的是這同一支，所以暗下去的形狀
 * 一定跟圖層現在的形狀一致。
 */
export const maskUrlCache = new Map<string, string>();

/** 做一張遮罩網址（失敗就回空字串，呼叫端會當成「這一格先不套遮罩」） */
export const buildMaskUrl = (ar: number, radiusPct: number, featherPct: number, kind?: string): string => {
  const key = `${ar.toFixed(2)}|${radiusPct}|${featherPct}|${kind || ''}`;
  const hit = maskUrlCache.get(key);
  if (hit !== undefined) return hit;
  let url = '';
  try { url = previewMask(ar, radiusPct, featherPct, kind).toDataURL('image/png'); }
  catch { url = ''; }
  if (maskUrlCache.size > 80) maskUrlCache.clear();
  maskUrlCache.set(key, url);
  return url;
};

/* 預熱：把「現在這個羽化值的左右各兩格」在空檔時先做好。
   一次只做一張，而且是在 requestIdleCallback 裡做 —— 有別的事要忙就讓開，
   絕對不會跟畫面搶時間。 */
export const maskWarmQueue: [number, number, number, string | undefined][] = [];
