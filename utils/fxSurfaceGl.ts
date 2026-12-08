/* 畫面上每張特效畫布一個 GPU context。
   glEffects 和顯示在同一張畫布上的 HalationLayer 都對它呼叫 getContext，共用瀏覽器回傳的那一個。
   用 preferWebgl2() 標記過的畫布會拿到 WebGL2，色彩階段（LutGpu，需要 3D 貼圖）才能畫進同一個 context，
   把結果當貼圖交給特效：每格滑桿不必把照片從一個 GPU context 複製到另一個。
   特效的 WebGL1 著色器在 WebGL2 上照樣能跑。一定要在任何地方跟它要 context 之前就先標記 */
const webgl2 = new WeakSet<HTMLCanvasElement>();

export function preferWebgl2(canvas: HTMLCanvasElement) { webgl2.add(canvas); }

/* 12/8 深夜：特效都是畫一個蓋滿整張的三角形，反鋸齒（多重取樣）每一點結果都一樣、深度／模板也從來不用。
   但 WebKit 預設兩個都開：每個特效畫布多一份 4 倍取樣緩衝＋深度緩衝（4096 長邊一張就多一兩百 MB），
   而且記在網頁程序帳上、JS 量不到 —— 網頁程序被系統以記憶體超過上限收掉時，量得到的只有約 630MB，其餘就在這種地方 */
export const SURFACE_ATTRS: WebGLContextAttributes = { premultipliedAlpha: false, preserveDrawingBuffer: true, antialias: false, depth: false, stencil: false };

export function surfaceGl(canvas: HTMLCanvasElement, attrs: WebGLContextAttributes = SURFACE_ATTRS): WebGLRenderingContext | null {
  if (webgl2.has(canvas)) {
    const g = canvas.getContext('webgl2', attrs) as WebGLRenderingContext | null;
    if (g) return g;
  }
  return (canvas.getContext('webgl', attrs) || canvas.getContext('experimental-webgl', attrs)) as WebGLRenderingContext | null;
}

export const isWebgl2 = (gl: WebGLRenderingContext | null | undefined): gl is WebGL2RenderingContext =>
  typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;

/**
 * 已經是這張畫布自己 context 裡的貼圖的照片。列是由下往上的，跟用 UNPACK_FLIP_Y_WEBGL 上傳的畫布一樣
 */
export type GpuImage = { texture: WebGLTexture; w: number; h: number; dirty?: { x: number; y: number; w: number; h: number } };

/** 放掉特效畫布的 WebGL 環境（立刻 loseContext，跟以前一樣）。
 *  12/8 晚實驗：懷疑「畫一張被丟掉環境的畫布」讓 iOS 網頁程序當機，改成不丟 —— 實機兩次一過一當，沒有證據有幫助，
 *  而且環境會變多，所以預設維持立刻丟。測試開關 abaiLoseCtx='0' 改成不丟（之後要再驗可以用） */
export function releaseSharedGl(gl: WebGLRenderingContext | null | undefined) {
  let keep = false;
  try { keep = localStorage.getItem('abaiLoseCtx') === '0'; } catch { /* 無痕 */ }
  if (!keep) gl?.getExtension('WEBGL_lose_context')?.loseContext();
}
