/* 原生（共用核心）畫整張創意拼圖：作品狀態 JSON（照片用 {__img: 代號} 表示）＋原生交進來的照片 → 畫布。
   照片在原生端是 ABAINativeImage（見 scripts/native-core/canvas-shim.js），代號由原生決定。 */
import { collageSceneEnv, type CollageSceneHooks } from './collageSceneEnv';
import { renderCollageScene } from './collageScene';
import { objectAtIn, holeHit } from './collageHit';
import { holeSizeOf, holeFullyInsideMask } from './collageHoles';
import { AROUND, layoutGeometry } from './collageGeometry';
import { regionRects, photoRegionHit } from './creativePhotoLayout';
import { NativeSeamless } from './nativeSeamless';

/* 照片物件跨次重畫沿用同一個（同代號＝同一張照片）：無縫拼接等快取用照片物件當鍵，
   每次換新物件會讓快取每格都失效（每格重新複製整張照片、重新上傳 GPU） */
const stableImgs = new Map<number, any>();
const stabilize = (imgs: Record<string, any>) => {
  const out: Record<string, any> = {}, seen = new Set<number>();
  for (const [k, v] of Object.entries(imgs)) {
    const id = v?._img;
    if (typeof id !== 'number') { out[k] = v; continue; }
    const old = stableImgs.get(id);
    const use = old && old.width === v.width && old.height === v.height ? old : v;
    stableImgs.set(id, use); seen.add(id); out[k] = use;
  }
  for (const id of [...stableImgs.keys()]) if (!seen.has(id)) stableImgs.delete(id);
  return out;
};
/* 無縫拼接（Codex 的 Metal 實作）：整個核心共用一個，照片的 GPU 材質跨格沿用；原生沒提供 __ncSeam 時維持不畫（安全退回） */
let seam: NativeSeamless | null = null;
const seamHooks = (): CollageSceneHooks['gpu'] => (globalThis as any).__ncSeam
  ? { CreativeSeamless: class { constructor() { return (seam ||= new NativeSeamless()) as any; } } as any }
  : {};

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
  imgs = stabilize(imgs);
  const st = hydrateScene(JSON.parse(stateJSON), imgs);
  const decoded = new Map<string, any>();
  for (const [src, key] of Object.entries(regionSrc)) if (imgs[key]) decoded.set(src, imgs[key]);
  const cv = document.createElement('canvas');
  renderCollageScene(collageSceneEnv(st, cv, scale, { decodedRegionPhotos: decoded, ...hooks, gpu: { ...seamHooks(), ...(hooks.gpu || {}) } }));
  return cv;
}

/* ── 點擊：原生手勢點下去的那一點（作品座標）點到什麼 ──
   順序跟網頁 CollageTool 一樣：上層物件 → 圖案（照片側或遮罩側）→ 下層物件 → 照片格。
   判定本身全部是共用的同一份程式（utils/collageHit、utils/collageHoles、utils/creativePhotoLayout）。 */

export type ScenePick = { kind: 'object'; id: string } | { kind: 'hole'; id: string; side: 'image' | 'mask' } | { kind: 'photo'; index: number } | { kind: 'none' };
export function pickSceneJSON(stateJSON: string, x: number, y: number, imgs: Record<string, any> = {}, anim: any = null): string {
  const st = hydrateScene(JSON.parse(stateJSON), imgs);
  const im = st.imageState; if (!im) return JSON.stringify({ kind: 'none' });
  const off = layoutGeometry(st.layout, im.baseW, im.baseH, st.maskScale, st.canvasRatio);
  const objects = st.objects ?? [], holes = st.holes ?? [];
  const pick = (r: ScenePick) => JSON.stringify(r);
  const above = objectAtIn(objects, x, y, false, anim);
  if (above) return pick({ kind: 'object', id: above.id });
  const getHoleSize = (h: any) => holeSizeOf(h, { holeSize: st.holeSize, sizeJitter: st.sizeJitter, globalScale: im.globalScale, layout: st.layout });
  const isHoleFullyInsideMask = (h: any, s: number, mw: number, mh: number) => holeFullyInsideMask(h, s, mw, mh, { layout: st.layout, holeType: st.holeType, customText: st.customText ?? 'Abai', sizeOf: getHoleSize });
  const inImg = x >= off.ix && x <= off.ix + off.iw && y >= off.iy && y <= off.iy + off.ih;
  const side: 'image' | 'mask' = st.layout === AROUND || !inImg ? 'mask' : 'image';
  for (let i = holes.length - 1; i >= 0; i--) {
    const h = holes[i];
    if (holeHit(x, y, h, off, side, { layout: st.layout, holeType: st.holeType, customText: st.customText ?? 'Abai', maskScale: st.maskScale, canvasRatio: st.canvasRatio, imageState: im, getHoleSize, isHoleFullyInsideMask }))
      return pick({ kind: 'hole', id: h.id, side });
  }
  const below = objectAtIn(objects, x, y, true, anim);
  if (below) return pick({ kind: 'object', id: below.id });
  if (inImg) {
    const k = st.layout === AROUND ? Math.max(off.iw / Math.max(1, im.baseW), off.ih / Math.max(1, im.baseH)) : 1, t = st.imageTransform;
    if (st.photoRegion && t) {
      const i = photoRegionHit(regionRects(st.photoRegion, t.w * k, t.h * k), (x - off.ix - t.x * k) / (t.w * k), (y - off.iy - t.y * k) / (t.h * k));
      if (i >= 0) return pick({ kind: 'photo', index: i });
    }
    return pick({ kind: 'photo', index: 0 });
  }
  return pick({ kind: 'none' });
}
