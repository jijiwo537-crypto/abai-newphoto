/* 創意拼圖「作品狀態 → 整張畫面需要的元件狀態」：給 renderCollageScene（utils/collageScene.ts）用，原生（共用核心）組整張畫面靠它。
   網頁的 CollageTool 自己有這些狀態；這裡照它的初始值建一份「存檔路線」（不是主畫面：沒有選取、手勢、預覽快取）的版本，
   作品內容（排版、照片、遮罩、紋理、圖案、物件、發光、連線、動畫）從 st 取。
   正確性由 tests/native-parity/scene/ 驗證：同一份作品，網頁 CollageTool 自己存檔畫的 vs 這裡＋renderCollageScene 畫的，逐像素相同。 */
import { StableSceneTiles } from './stableSceneTiles';
import { regionRects, photoCrop } from './creativePhotoLayout';
import { photoPreviewCapacity } from './photoPreviewResolution';
import { texDotColorFor } from './texColor';
import { holeSizeOf, holeFullyInsideMask } from './collageHoles';
import { MO_DEFAULT, durFromSpeed } from './collageObjectPaint';
import { STRIPE_N_DEFAULT } from './pattern';
import { maskTextureGapFromUi } from './textureSpacing';
import { maskTextureSizeFromUi } from './maskTexture';
import type { renderCollageSceneEnv } from './collageScene';

/** 作品狀態：跟 CollageTool 的 envSrcRef（復原紀錄用的那份）同一組欄位，再加上圖案、物件、照片 */
export type CollageSceneState = {
  layout: string; maskScale: number; canvasRatio: string; photoRegion?: any;
  maskColor: string; patternType?: string; dotColor?: string | null; dotSize?: number; dotGap?: number; dotSquash?: number;
  stripeN?: number; stripeDir?: 'h' | 'v'; stripeA?: string | null; stripeB?: string | null;
  maskImageState?: any; maskTransform?: any; imageTransform: any;
  holeType: string; customText?: any; holeSize: number; sizeJitter: number; holeAngle?: number;
  holeGlow?: number; holeGlowColor?: string; glowIdle?: string; linkMode?: 'none' | 'solid' | 'dash'; linkColor?: string | null;
  moShape?: any; holes: any[]; objects: any[]; imageState: any;
};
/** 原生（或測試）提供的：照片特效（沒給就用原圖）、已解碼的照片、這一格的動畫狀態 */
export type CollageSceneHooks = {
  fxCanvasOf?: (o: any, isMain?: boolean, onScreenPx?: number) => any; decodedRegionPhotos?: Map<string, any>; anim?: any;
  /** 網頁專用的 GPU／照片特效功能（見 collageScene.ts 開頭）：網頁傳原本的；原生傳自己的，沒給就用安全的預設（不預熱、不常駐、照片原樣） */
  gpu?: Partial<Record<'sliderHeld' | 'CreativeSeamless' | 'applyPhotoFx' | 'supportsResidentPhotoEffects' | 'hasPhotoFx' | 'getLoadedLut' | 'warmPhotoFxSurface'
    | 'warmPhotoSceneColour' | 'awaitPhotoIdle' | 'warmLowfiLut' | 'PhotoSceneColour' | 'supportsSceneColour', any>>;
};

const SUPERSAMPLE = 1.8;   // 跟 CollageTool 一樣
const CREATIVE_MASK_DEFAULT = '#A8C3E6';

export function collageSceneEnv(st: CollageSceneState, targetCanvas: any, renderScale: number, hooks: CollageSceneHooks = {}): renderCollageSceneEnv {
  const maskColor = st.maskColor ?? CREATIVE_MASK_DEFAULT;
  const layout = st.layout, holeType = st.holeType, customText = st.customText ?? 'Abai';
  const getHoleSize = (h: any) => holeSizeOf(h, { holeSize: st.holeSize, sizeJitter: st.sizeJitter, globalScale: st.imageState?.globalScale, layout });
  const sourceTokens = new Map<string, number>(); let tokenCounter = 0;
  const holeGlow = st.holeGlow ?? 0;
  const env: any = {
    targetCanvas, renderScale, previewCapture: false,
    // ── 作品內容 ──
    imageState: st.imageState ?? null, layout, canvasRatio: st.canvasRatio,
    holeType, customText, holeAngle: st.holeAngle ?? 0,
    maskImageState: st.maskImageState ?? null, maskTransform: st.maskTransform ?? { x: 0, y: 0, w: 0, h: 0 },
    patternType: st.patternType ?? 'none', maskColor,
    dotColor: st.dotColor || texDotColorFor(maskColor), dotSize: st.dotSize ?? maskTextureSizeFromUi(10), dotGap: st.dotGap ?? maskTextureGapFromUi(20), dotSquash: st.dotSquash ?? 50,
    stripeN: st.stripeN ?? STRIPE_N_DEFAULT, stripeDir: st.stripeDir ?? 'v', stripeA: st.stripeA || '#FFFFFF', stripeB: st.stripeB || maskColor,
    holeGlow, holeGlowColor: st.holeGlowColor ?? CREATIVE_MASK_DEFAULT, glowMode: holeGlow > 0 ? 'image' : 'off',
    glowIdle: st.glowIdle ?? 'none', linkMode: st.linkMode ?? 'none', linkColor: st.linkColor ?? null,
    committedImageTransform: st.imageTransform, committedHoles: st.holes ?? [],
    bvEdit: null,
    // ── 介面狀態：存檔路線一律是「沒有在操作」 ──
    activeTab: 'setting', editingTextId: null, shapeSel: null, swapSource: null, lutRevision: 0, guides: [],
    objDragging: false, objPinching: false, objStretching: false, tuningEdge: false, fxTick: 0,
    // ── 元件裡的函式（純計算的照搬；預覽專用的給空的） ──
    getHoleSize,
    isHoleFullyInsideMask: (h: any, s: number, maskW: number, maskH: number) => holeFullyInsideMask(h, s, maskW, maskH, { layout, holeType, customText, sizeOf: getHoleSize }),
    aabbOf: (w: number, h: number, rot: number) => {
      const r = ((rot || 0) * Math.PI) / 180;
      const c = Math.abs(Math.cos(r)), s2 = Math.abs(Math.sin(r));
      return { bw: w * c + h * s2, bh: w * s2 + h * c };
    },
    compactSceneValue: (_key: string, value: any) => {
      if (typeof value === 'string' && (value.startsWith('data:') || value.startsWith('blob:'))) {
        if (!sourceTokens.has(value)) { if (sourceTokens.size >= 64) sourceTokens.delete(sourceTokens.keys().next().value!); sourceTokens.set(value, ++tokenCounter); }
        return `source:${sourceTokens.get(value)}`;
      } return value;
    },
    /* 照片特效的工作解析度（CollageTool.regionEffectCapacity，不帶預覽快取：存檔需要的一定比預覽大） */
    regionEffectCapacity: (photo: any, index: number, w: number, h: number, onScreenPx: number) => {
      const transform = st.imageTransform, sourceSize = Math.max(w, h);
      const cell = st.photoRegion && regionRects(st.photoRegion, Math.abs(transform.w), Math.abs(transform.h))[index];
      const scale = onScreenPx / Math.max(1, Math.abs(transform.w), Math.abs(transform.h));
      let required = onScreenPx;
      if (cell) { const dw = Math.abs(transform.w) * cell.w, dh = Math.abs(transform.h) * cell.h, crop = photoCrop(photo, dw, dh), logical = Math.max(photo.width || w, photo.height || h);
        required = Math.min(sourceSize, logical * Math.max(dw * scale / Math.max(1, crop.sw), dh * scale / Math.max(1, crop.sh))); }
      required /= SUPERSAMPLE;
      required *= 1.5;
      return photoPreviewCapacity(required, 0, sourceSize, 1024);
    },
    placeOverMain: () => {}, backdropSceneFingerprint: '', patternSceneIdentity: {}, objEditImage: false,
    fxCanvasOf: hooks.fxCanvasOf ?? ((o: any) => o?.img ?? null),
    // ── 網頁專用的 GPU／照片特效（掛勾；沒給就是安全的預設） ──
    sliderHeld: () => false,
    /* 無縫拼接（照片之間羽化）：網頁是 WebGL。預設空殼的 paint 回傳 false → 照片照一般方式畫（沒開無縫時結果完全一樣）；
       開了無縫的照片需要原生提供實作（hooks.gpu.CreativeSeamless） */
    CreativeSeamless: class { beginFrame() {} present() { return false; } hide() {} paint() { return false; } flush() {} }, applyPhotoFx: (src: any) => src, supportsResidentPhotoEffects: () => false,
    hasPhotoFx: (fx: any) => !!fx && Object.keys(fx).some(k => !!fx[k]), getLoadedLut: () => null, warmPhotoFxSurface: () => {}, warmPhotoSceneColour: () => {},
    awaitPhotoIdle: () => Promise.resolve(), warmLowfiLut: () => {}, PhotoSceneColour: undefined, supportsSceneColour: () => false,
    ...(hooks.gpu || {}),
    // ── refs：跟 CollageTool 的初始值一樣；作品內容那幾個從 st 取 ──
    liveMaskScale: { current: null },
    maskScaleValue: { current: st.maskScale },
    photoRegionRef: { current: st.photoRegion ?? null },
    objectsRef: { current: st.objects ?? [] },
    liveHolesRef: { current: null },
    chromeSelectionRef: { current: { selectedTarget: null, selectedPatternSide: null, selectedObj: null, baseSelected: false } },
    canvasRef: { current: null },
    motionTransitionUntilRef: { current: 0 },
    regionSceneStamp: { current: null },
    selectedRegionPhotoRef: { current: null },
    creativeSeam: { current: null },
    regionHold: { current: null },
    swapPaintForced: { current: false },
    regionColour: { current: null },
    regionSpatial: { current: null },
    baseEditingWas: { current: false },
    baseEditGate: { current: true },
    imageStateRef: { current: st.imageState ?? null },
    leavingRef: { current: false },
    activePointers: { current: new Map() },
    regionPaintRef: { current: () => {} },
    regionSliderHeld: { current: false },
    objComposite: { current: null },
    regionPreflight: { current: false },
    regionSelectionFeedbackPending: { current: false },
    decodedRegionPhotos: { current: hooks.decodedRegionPhotos ?? new Map() },
    objDragRef: { current: null },
    objPinchRef: { current: null },
    objStretchRef: { current: null },
    baseDragRef: { current: null },
    basePinchRef: { current: null },
    viewPinchRef: { current: null },
    wheelUntilRef: { current: 0 },
    regionGpuSceneKey: { current: '' },
    regionColourActive: { current: false },
    regionSpatialActive: { current: false },
    animRef: { current: hooks.anim ?? null },
    regionWarmStage: { current: null },
    regionPlacements: { current: null },
    aroundBdRef: { current: null },
    renderToCanvasRef: { current: () => {} },
    regionSpatialInput: { current: null },
    sceneColourWarmKey: { current: '' },
    regionTouches: { current: new Map() },
    adjustSubRef: { current: null },
    activeTabRef: { current: 'setting' },
    swapHoverRef: { current: null },
    objCompositeBaseRef: { current: '' },
    maskSliderLive: { current: null },
    objCompositePrewarm: { current: null },
    objWarmStage: { current: null },
    objPlacement: { current: null },
    vidScratchRef: { current: new Map() },
    objGpuIdsRef: { current: new Set() },
    objFxCache: { current: new Map() },
    allSliderHeld: { current: false },
    allBlendToolRef: { current: '' },
    allBlendStamp: { current: null },
    allBlendKeyRef: { current: '' },
    allBlendDummy: { current: null },
    allBlend: { current: null },
    simpleAllFxRef: { current: {} },
    regionSceneKey: { current: '' },
    regionBlend: { current: null },
    regionBlendTool: { current: '' },
    motionFrameRef: { current: null },
    forceFullPreviewRef: { current: false },
    motionLockRef: { current: false },
    stageRef: { current: null },
    sceneTileWindow: { current: null },
    baseCssWRef: { current: 0 },
    pinchBackingCapacity: { current: null },
    polaPhotoRef: { current: null },
    tunePrewarmPass: { current: false },
    regionPhotoEditingRef: { current: false },
    motionTargetFlashRef: { current: null },
    interactionRef: { current: null },
    stableScene: { current: new StableSceneTiles() },
    drawnScaleRef: { current: 1 },
    lastMainDrawRef: { current: 0 },
    pinchSnapRef: { current: null },
    lastPatternPaintRef: { current: null },
    hideChromeRef: { current: false },
    patternBaseRef: { current: null },
    baseVidCoverRef: { current: {} },
    baseMaskCanvasRef: { current: document.createElement('canvas') },
    maskCacheKeyRef: { current: '' },
    fullMaskCanvasRef: { current: document.createElement('canvas') },
    regionDrawables: { current: new Map() },
    seamFlats: { current: new Map() },
    exportFlats: { current: [] },
    seamLiveRef: { current: false },
    holeBackdropCanvasRef: { current: document.createElement('canvas') },
    regionAllRef: { current: false },
    globalInner: { current: false },
    tunePrewarmId: { current: null },
    backdropObjectTokens: { current: new WeakMap() },
    backdropObjectSerial: { current: 0 },
    backdropPrefix: { current: null },
    basePatRef: { current: { key: '', pat: null } },
    cutMaskCacheKeyRef: { current: '' },
    editCaretRef: { current: null },
    editingFieldRef: { current: null },
    editingTextRef: { current: null },
    glowBmpRef: { current: new Map() },
    glowLayerCacheRef: { current: { image: null, mask: null } },
    glowLayerRef: { current: null },
    holeBdKeyRef: { current: '' },
    holeTopCacheRef: { current: null },
    linkGlowScratchRef: { current: null },
    linkGlowTilesRef: { current: null },
    linkLightCacheRef: { current: {} },
    lowerMaskCanvasRef: { current: document.createElement('canvas') },
    maxZoomRef: { current: 6 },
    moShapeAmpRef: { current: st.moShape?.amp ?? 50 },
    moShapeCfgRef: { current: st.moShape ?? { ...MO_DEFAULT, dur: durFromSpeed(30), idle: 'pattern-breathe', amp: 100, speed: 1 } },
    staticObjectTilesRef: { current: new Map() },
    symbolSizeTuningRef: { current: false },
    viewTRef: { current: { k: 1, tx: 0, ty: 0 } },
    waveObjectCanvasRef: { current: document.createElement('canvas') },
  };
  return env as renderCollageSceneEnv;
}
