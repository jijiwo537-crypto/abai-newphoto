/* 網頁創意拼圖的草稿（toolDraft 'collage' 存的 state）→ 原生整張畫面用的作品狀態（CollageSceneState）。
   規則一律照 CollageTool 讀草稿的那段（restore effect＋applyEnvRef）：舊版成對圖案拆開、自動紋理色、
   條紋第二色白色＝跟遮罩色、舊版發光開關、預設值。照片不在這裡讀：狀態裡用 {__img: 代號} 指向，
   需要哪些照片由 draftImageNeeds 列出（代號 → 草稿裡的 src），原生讀進來後交給 renderSceneJSON。 */
import { AROUND, FULL } from './collageGeometry';
import { STRIPE_A } from './pattern';
import { texDotColorFor, texStripeColorFor } from './texColor';
import { GLOW_BASE } from './collagePatternPaint';
import type { CollageSceneState } from './collageSceneEnv';

const HOLE_GLOW_LEGACY_ON = 50;   // 跟 CollageTool 一樣
const DEFAULT_LAYOUT = 'mask-bottom';
export const BASE_IMG = 'base', MASK_IMG = 'mask', objImg = (id: string) => `obj:${id}`;

const autoTex = (v: string | null | undefined, mc: string, f: (c: string) => string) =>
  !v || v.toUpperCase() === '#728C86' || v.toUpperCase() === STRIPE_A.toUpperCase() || v.toUpperCase() === f(mc).toUpperCase() ? null : v;

/** 底圖工作尺寸：跟 CollageTool 匯入照片一樣（長邊最多 1080、四捨五入） */
export const baseImageState = (w0: number, h0: number) => {
  let bw = w0, bh = h0;
  if (Math.max(bw, bh) > 1080) { const s = 1080 / Math.max(bw, bh); bw *= s; bh *= s; }
  bw = Math.round(bw); bh = Math.round(bh);
  return { baseW: bw, baseH: bh, originalW: w0, originalH: h0, globalScale: Math.max(bw, bh) / 1080 };
};

/** 草稿需要的照片：代號 → src（底圖、自訂遮罩圖、圖片物件；照片區的照片照 photoRegion.photos[].src） */
export function draftImageNeeds(draftJSON: string, baseSrc: string | null): string {
  const st = JSON.parse(draftJSON) || {};
  const out: Record<string, string> = {};
  if (baseSrc) out[BASE_IMG] = baseSrc;
  if (st.maskImageState?.src) out[MASK_IMG] = st.maskImageState.src;
  for (const o of Array.isArray(st.objects) ? st.objects : []) if (o?.type === 'image' && o.src && !o.vid) out[objImg(o.id)] = o.src;
  for (const p of st.photoRegion?.photos ?? []) if (p?.src && !out[`region:${p.src}`]) out[`region:${p.src}`] = p.src;
  return JSON.stringify(out);
}

/** 草稿 → 作品狀態 JSON。baseW0/baseH0：底圖原始像素尺寸（原生讀照片後得知） */
export function draftToSceneJSON(draftJSON: string, baseW0: number, baseH0: number): string {
  const st = JSON.parse(draftJSON) || {};
  const complete = st.__completeDraft === 1;
  const layout: string = st.layout ?? DEFAULT_LAYOUT;
  const maskColor: string = st.maskColor ?? '#A8C3E6';
  const holes = !Array.isArray(st.holes) ? [] : layout !== AROUND && layout !== FULL
    ? st.holes.flatMap((h: any) => (h.side || 'both') === 'both'
      ? [{ ...h, id: h.id + '_img', side: 'image' }, { ...h, id: h.id + '_msk', side: 'mask' }] : [h])
    : st.holes;
  const holeGlow = st.holeGlow !== undefined ? st.holeGlow : st.glowMode && st.glowMode !== 'off' ? HOLE_GLOW_LEGACY_ON : 0;
  const objects = (Array.isArray(st.objects) ? st.objects : []).map((o: any) =>
    o?.type === 'image' && o.src && !o.vid ? { ...o, img: { __img: objImg(o.id) } } : { ...o });
  const scene: CollageSceneState & Record<string, any> = {
    ...st,
    layout, maskScale: st.maskScale, canvasRatio: st.canvasRatio, maskColor,
    dotColor: autoTex(st.dotColor, maskColor, texDotColorFor),
    stripeA: st.stripeA !== undefined ? autoTex(st.stripeA, maskColor, texStripeColorFor) : null,
    stripeB: !st.stripeB || String(st.stripeB).toUpperCase() === '#FFFFFF' ? null : st.stripeB,
    dotSquash: st.dotSquash ?? 50,
    maskImageState: complete && st.maskImageState?.src ? { src: st.maskImageState.src, img: { __img: MASK_IMG } } : null,
    holeGlow, // 完整草稿走 applyEnv（沒有就 GLOW_BASE）；舊草稿只在有值時才改（預設＝遮罩預設色）
    holeGlowColor: st.holeGlowColor || (complete ? GLOW_BASE : '#A8C3E6'), glowIdle: st.glowIdle || 'none',
    linkColor: st.linkColor ?? null,
    holes, objects,
    imageState: { img: { __img: BASE_IMG }, ...baseImageState(baseW0, baseH0), vid: false },
  };
  delete scene.__completeDraft; delete scene.__histKey; delete scene.simple;
  return JSON.stringify(scene);
}
