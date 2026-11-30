/* 創意拼圖物件（文字、符號、貼圖、圖形、每種動畫）的比對場景：
   網頁（WebKit）跟原生（共用核心＋原生畫布）都呼叫同一支 paintObjectScene，裡面直接用 App 的
   utils/collageObjectPaint.makeObjectPainter（物件繪製）與 utils/collageAnim.buildCollageAnim（每格動畫狀態）。
   場景規格（物件、動畫設定、時間點）由標準答案產生器決定、寫進 cases.json，兩邊吃同一份。 */
import { makeObjectPainter } from '../../../utils/collageObjectPaint';
import { buildCollageAnim } from '../../../utils/collageAnim';
import { settleBlurForTest } from '../../../utils/selectedAnimations';

export type ObjectSceneSpec = { W: number; H: number; s: number; objs: any[]; t?: number; anim?: any };

export function paintObjectScene(spec: ObjectSceneSpec, cv: HTMLCanvasElement) {
  cv.width = spec.W; cv.height = spec.H;
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = '#20242a'; ctx.fillRect(0, 0, spec.W, spec.H);
  const ref = <T,>(v: T) => ({ current: v });
  const animRef = ref<any>(spec.t === undefined ? null : buildCollageAnim({
    holes: [], moShape: { in: 'none', idle: 'none', delay: 0, dur: 1, amp: 50, speed: 1 } as any, moLink: { delay: 0, dur: 1, ease: 'linear' },
    hasLink: false, glowIdle: 'none', glowAmp: 100, glowSpeed: 100, glowMoImg: null, glowMoText: null, ...(spec.anim || {}),
  }, spec.t));
  const { drawObjects } = makeObjectPainter({
    objects: spec.objs, isMain: false, waveObjectCanvasRef: ref(null), vp: { x: 0, y: 0, w: spec.W, h: spec.H }, targetCanvas: cv, ctx, animRef,
    swapHoverRef: ref(null), aabbOf: (w: number, h: number, rot: number) => { const r = (rot || 0) * Math.PI / 180, c = Math.abs(Math.cos(r)), s2 = Math.abs(Math.sin(r)); return { bw: w * c + h * s2, bh: w * s2 + h * c }; },
    s: spec.s, backdropObjectTokens: ref(new WeakMap()), backdropObjectSerial: ref(0), imageState: null, backdropSceneFingerprint: '', photoRegion: null,
    compactSceneValue: (_k: string, v: any) => v, maskScale: 1, imageTransform: { x: 0, y: 0, scale: 1 }, holes: [], objWarmStage: ref(null),
    fxCanvasOf: () => null, objPlacement: ref(null), polaPhotoRef: ref(null), previewCapture: true, hideChromeRef: ref(true), objPinchRef: ref(null),
    editingFieldRef: ref(null), editCaretRef: ref(null), editingTextRef: ref(null), objDragging: false, objPinching: false, symbolSizeTuningRef: ref(false),
    motionTargetFlashRef: ref(null), objStretching: false, tuningEdge: null, uiPx: 1, shapeSel: null, fxTick: 0, selectedObj: null, editingTextId: null,
    staticObjectTilesRef: ref(null), directMaskPhotos: null,
  });
  drawObjects(spec.objs);
  /* 失焦之類的模糊會在空閒時間慢慢補算更好的檔：一次算完再畫一次，兩邊比的是同一個最終狀態 */
  settleBlurForTest();
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#20242a'; ctx.fillRect(0, 0, spec.W, spec.H);
  drawObjects(spec.objs);
  return cv;
}
