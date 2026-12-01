/* 原生拼圖畫面的「畫圖引擎」頁（collage-renderer.html）：原生畫面用 WKWebView 開這一頁（網頁引擎有 JIT，畫一張只要幾毫秒），
   這一頁只負責把作品畫在一張全頁的畫布上 —— 沒有任何介面。手勢、面板、選取框全部是原生的，疊在這一頁上面。
   畫法跟網頁 CollageTool 存檔同一份（renderCollageScene＋collageSceneEnv），GPU 功能也傳網頁原本那一套，所以兩邊畫出來一模一樣。

   原生呼叫：window.abaiRender({ state, images: {代號: 網址}, regionSrc: {src: 代號}, scale, view: {x,y,w,h} })
   ‧ state：作品狀態 JSON（照片用 {__img: 代號}）；images：照片網址（abai://file/…，同一個網址只解碼一次）
   ‧ 畫完在 webkit.messageHandlers.abai 送 {type:'drawn', w, h, ms}：w、h 是作品原始尺寸（原生拿來算選取框、點擊座標） */
import { collageSceneEnv } from './collageSceneEnv';
import { renderCollageScene } from './collageScene';
import { hydrateScene } from './collageSceneNative';
import { sliderHeld } from './sliderTouch';
import { CreativeSeamless } from './creativeSeamless';
import { applyPhotoFx, supportsResidentPhotoEffects, hasPhotoFx, getLoadedLut, warmPhotoFxSurface, warmPhotoSceneColour } from './photoFx';
import { awaitPhotoIdle } from './photoInteractionIdle';
import { warmLowfiLut } from './lowfiLut';
import { PhotoSceneColour, supportsSceneColour } from './photoSceneColour';
import { ensureFont, DEFAULT_FONT, SYMBOL_FONT } from './fonts';

const GPU = { sliderHeld, CreativeSeamless, applyPhotoFx, supportsResidentPhotoEffects, hasPhotoFx, getLoadedLut, warmPhotoFxSurface, warmPhotoSceneColour, awaitPhotoIdle, warmLowfiLut, PhotoSceneColour, supportsSceneColour };

const decoded = new Map<string, Promise<HTMLImageElement>>();
const loadImage = (url: string) => {
  let p = decoded.get(url);
  if (!p) { p = new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error(url)); im.src = url; }); decoded.set(url, p); }
  return p;
};
/** 不再用到的照片放掉（換照片時） */
const forget = (keep: Set<string>) => { for (const k of [...decoded.keys()]) if (!keep.has(k)) decoded.delete(k); };

const canvas = document.createElement('canvas');
canvas.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;object-fit:contain;background:#000';
document.body.style.cssText = 'margin:0;background:#000;overflow:hidden';
document.body.appendChild(canvas);
const creativeSeam = { current: null as any };
let seq = 0;
const post = (m: any) => { try { (window as any).webkit?.messageHandlers?.abai?.postMessage(m); } catch { /* 沒有原生就算了 */ } };

(window as any).abaiRender = async (req: { state: string; images: Record<string, string>; regionSrc?: Record<string, string>; scale: number }) => {
  const my = ++seq, t0 = performance.now();
  try {
    forget(new Set(Object.values(req.images)));
    const entries = await Promise.all(Object.entries(req.images).map(async ([k, url]) => [k, await loadImage(url).catch(() => null)] as const));
    if (my !== seq) return;   // 新的要求來了：這一張不用畫了
    const imgs: Record<string, any> = Object.fromEntries(entries.filter(([, v]) => v));
    const st = hydrateScene(JSON.parse(req.state), imgs);
    // 用到的字體先載好（跟網頁一樣；沒載好就畫會先用系統字型）
    const fams = new Set<string>([DEFAULT_FONT, SYMBOL_FONT, ...(st.objects ?? []).map((o: any) => o?.fontFamily).filter(Boolean)]);
    await Promise.all([...fams].map(f => Promise.resolve(ensureFont(f)).catch(() => {})));
    await (document as any).fonts?.ready;
    if (my !== seq) return;
    const region = new Map<string, any>();
    for (const [src, key] of Object.entries(req.regionSrc || {})) if (imgs[key]) region.set(src, imgs[key]);
    const off = document.createElement('canvas');
    const env = collageSceneEnv(st, off, req.scale > 0 ? req.scale : 1, { decodedRegionPhotos: region, gpu: GPU });
    (env as any).creativeSeam = creativeSeam;   // 無縫拼接的 GPU 資源跨次沿用
    renderCollageScene(env);
    if (my !== seq) return;
    // 畫完一次換上（不會看到畫一半）
    if (canvas.width !== off.width || canvas.height !== off.height) { canvas.width = off.width; canvas.height = off.height; }
    canvas.getContext('2d')!.drawImage(off, 0, 0);
    off.width = off.height = 0;
    const scale = req.scale > 0 ? req.scale : 1;
    post({ type: 'drawn', w: canvas.width / scale, h: canvas.height / scale, ms: Math.round(performance.now() - t0), seq: my });
  } catch (e: any) {
    post({ type: 'error', message: String(e?.message ?? e), seq: my });
  }
};
post({ type: 'ready' });
