/* 畫面上每張特效畫布一個 GPU context。
   glEffects 和顯示在同一張畫布上的 HalationLayer 都對它呼叫 getContext，共用瀏覽器回傳的那一個。
   用 preferWebgl2() 標記過的畫布會拿到 WebGL2，色彩階段（LutGpu，需要 3D 貼圖）才能畫進同一個 context，
   把結果當貼圖交給特效：每格滑桿不必把照片從一個 GPU context 複製到另一個。
   特效的 WebGL1 著色器在 WebGL2 上照樣能跑。一定要在任何地方跟它要 context 之前就先標記 */
const webgl2 = new WeakSet<HTMLCanvasElement>();

export function preferWebgl2(canvas: HTMLCanvasElement) { webgl2.add(canvas); }

export const SURFACE_ATTRS: WebGLContextAttributes = { premultipliedAlpha: false, preserveDrawingBuffer: true };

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

/** 12/8 晚：放掉一張「可能還被別人拿去畫」的特效畫布的 WebGL 環境。
 *  iOS WebKit 上畫（drawImage／上傳貼圖）一張被 loseContext() 丟掉環境的 WebGL 畫布會讓網頁程序當機
 *  （實機：連按柔光、柔光→濾鏡）。呼叫端已經刪掉貼圖、程式，畫布也縮成 1×1（大塊記憶體已放掉）；
 *  環境本身交給回收，不主動丟。測試開關 abaiLoseCtx='1' 恢復舊做法（立刻丟） */
export function releaseSharedGl(gl: WebGLRenderingContext | null | undefined) {
  let lose = false;
  try { lose = localStorage.getItem('abaiLoseCtx') === '1'; } catch { /* 無痕 */ }
  if (lose) gl?.getExtension('WEBGL_lose_context')?.loseContext();
}
