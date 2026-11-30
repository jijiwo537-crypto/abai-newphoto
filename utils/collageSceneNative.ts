/* 原生（共用核心）畫整張創意拼圖：作品狀態 JSON（照片用 {__img: 代號} 表示）＋原生交進來的照片 → 畫布。
   照片在原生端是 ABAINativeImage（見 scripts/native-core/canvas-shim.js），代號由原生決定。 */
import { collageSceneEnv, type CollageSceneHooks } from './collageSceneEnv';
import { renderCollageScene } from './collageScene';

/** 把 {__img: 代號} 換回照片物件（深層走訪；其他值原樣） */
export const hydrateScene = (v: any, imgs: Record<string, any>): any => {
  if (Array.isArray(v)) return v.map(x => hydrateScene(x, imgs));
  if (v && typeof v === 'object') {
    if (typeof v.__img === 'string') return imgs[v.__img] ?? null;
    const o: any = {};
    for (const k of Object.keys(v)) o[k] = hydrateScene(v[k], imgs);
    return o;
  }
  return v;
};

/** 畫整張：回傳畫布（尺寸由 renderCollageScene 依作品與 scale 決定）。regionSrc：照片區每張照片的 src → 照片代號 */
export function renderSceneJSON(stateJSON: string, scale: number, imgs: Record<string, any>, regionSrc: Record<string, string> = {}, hooks: CollageSceneHooks = {}) {
  const st = hydrateScene(JSON.parse(stateJSON), imgs);
  const decoded = new Map<string, any>();
  for (const [src, key] of Object.entries(regionSrc)) if (imgs[key]) decoded.set(src, imgs[key]);
  const cv = document.createElement('canvas');
  renderCollageScene(collageSceneEnv(st, cv, scale, { decodedRegionPhotos: decoded, ...hooks }));
  return cv;
}
