/* 編輯頁的照片縮放區。手感在 utils/photoZoom.ts；照片由原生畫的時候手指由原生直接接（見 NativePreviewPlugin），
   這裡只在停好時收到最後的位置；照片由網頁畫的時候（網頁才會畫的特效、遮色片…）由這裡接，同一套公式。 */
import React, { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef } from 'react';
import { PhotoZoom, type Cam, type Pt } from '../utils/photoZoom';

export interface ZoomStageApi {
  /** scale／position：內容左上角為原點的寫法（跟 CSS 的 translate＋scale 一樣） */
  instance: { transformState: { scale: number; positionX: number; positionY: number }; wrapperComponent: HTMLDivElement | null; contentComponent: HTMLDivElement | null };
  setTransform(x: number, y: number, k: number, ms?: number, ease?: string): void;
  resetTransform(ms?: number, ease?: string): void;
  centerView(k?: number, ms?: number): void;
  /** 舞台中央為原點的鏡頭 */
  cam(): Cam; setCam(c: Cam): void; max: number;
  /** 原生說這次手指它接不了：從手指現在的位置接著由網頁帶 */
  takeOver(): void;
  busy(): boolean;
}
/** 預覽區裡自己要接手指的東西（按鈕、滑桿、浮動欄位）：不當成移動照片 */
const UI = 'button,input,select,textarea,a,[data-zoom-block],[data-mask-stack],[data-mask-params],[data-hsl-panel],[data-mask-pin]';

export const ZoomStage = forwardRef<ZoomStageApi, {
  children: React.ReactNode; max?: number; disabled?: boolean;
  /** 連點兩下不放大（正在點照片放東西） */
  noTap?: boolean;
  /** 照片四周留的空 */
  pad?: string;
  /** 照片本人（量它 1 倍時多大、在哪） */
  photo: () => HTMLElement | null;
  /** 這次手指由原生接（照片是原生在畫，而且原生準備好了） */
  native?: () => boolean;
  /** 手指按在按鈕上：請原生這次別動 */
  onVeto?: () => void;
  /** 要開始動照片了 */
  onStart?: () => void;
  /** 這一刻先不要讓照片動（例如匯入的照片還在飛） */
  hold?: () => boolean;
  onChange?: (s: { scale: number; positionX: number; positionY: number }) => void;
}>(function ZoomStage(props, ref) {
  const P = useRef(props); P.current = props;
  const wrap = useRef<HTMLDivElement>(null), content = useRef<HTMLDivElement>(null);
  const z = useRef<PhotoZoom | null>(null); const Z = z.current ??= new PhotoZoom(); Z.max = props.max ?? 5; Z.taps = !props.noTap;
  const state = useRef({ scale: 1, positionX: 0, positionY: 0 });
  const pts = useRef(new Map<number, Pt>()), owner = useRef<'js' | 'native' | 'none'>('none'), raf = useRef(0), last = useRef(0), shown = useRef<Cam | null>(null), tween = useRef(0), started = useRef(false);

  const paint = () => {
    const w = wrap.current, el = content.current; if (!w || !el || shown.current === Z.cam) return;
    const c = shown.current = Z.cam, cx = w.clientWidth / 2, cy = w.clientHeight / 2, s = state.current = { scale: c.k, positionX: cx * (1 - c.k) + c.tx, positionY: cy * (1 - c.k) + c.ty };
    if (Math.abs(c.k - 1) < 1e-9 && Math.abs(c.tx) < 1e-6 && Math.abs(c.ty) < 1e-6) s.scale = 1, s.positionX = 0, s.positionY = 0;
    el.style.transform = `translate(${s.positionX}px, ${s.positionY}px) scale(${s.scale})`;
    P.current.onChange?.(s);
  };
  const measure = () => {
    const w = wrap.current?.getBoundingClientRect(), r = P.current.photo()?.getBoundingClientRect(); if (!w || !r || !(r.width > 0) || !(w.width > 0)) return;
    const c = Z.cam, cx = w.left + w.width / 2, cy = w.top + w.height / 2;
    Z.box = { w: w.width, h: w.height, pw: r.width / c.k, ph: r.height / c.k, ox: (r.left + r.width / 2 - cx - c.tx) / c.k, oy: (r.top + r.height / 2 - cy - c.ty) / c.k };
  };
  const stopTween = () => { if (tween.current) { cancelAnimationFrame(tween.current); tween.current = 0; } };
  const loop = () => {
    if (raf.current) return; last.current = 0;
    const tick = (now: number) => {
      raf.current = 0;
      const dt = last.current ? Math.min(.05, (now - last.current) / 1000) : 1 / 60; last.current = now;
      if (Z.mode === 'settle' || Z.mode === 'fling') Z.step(dt);
      if (Z.busy && !started.current) { started.current = true; P.current.onStart?.(); }
      paint();
      if (Z.busy || Z.held) raf.current = requestAnimationFrame(tick); else started.current = false;
    };
    raf.current = requestAnimationFrame(tick);
  };
  const local = (): Pt[] => { const r = wrap.current!.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2; return [...pts.current.values()].map(p => ({ x: p.x - cx, y: p.y - cy })); };
  const jump = (c: Cam) => { stopTween(); Z.set(c); paint(); };
  const animate = (to: Cam, ms: number, linear: boolean) => {
    stopTween(); if (!(ms > 0)) { jump(to); return; }
    const a = Z.cam, t0 = performance.now(); Z.set(a);
    const f = (now: number) => {
      const u = Math.min(1, Math.max(0, (now - t0) / ms)), e = linear ? u : 1 - (1 - u) ** 3;
      Z.set(u >= 1 ? to : { k: a.k + (to.k - a.k) * e, tx: a.tx + (to.tx - a.tx) * e, ty: a.ty + (to.ty - a.ty) * e }); paint();
      tween.current = u >= 1 ? 0 : requestAnimationFrame(f);
    };
    tween.current = requestAnimationFrame(f);
  };
  const fromCss = (x: number, y: number, k: number): Cam => { const w = wrap.current; return { k, tx: x - (w?.clientWidth ?? 0) / 2 * (1 - k), ty: y - (w?.clientHeight ?? 0) / 2 * (1 - k) }; };
  const api = useRef<ZoomStageApi | null>(null);
  api.current ??= {
    instance: { get transformState() { return state.current; }, get wrapperComponent() { return wrap.current; }, get contentComponent() { return content.current; } },
    setTransform: (x, y, k, ms = 0, ease) => animate(fromCss(x, y, k), ms, ease === 'linear'),
    resetTransform: (ms = 0, ease) => { const c = Z.cam; if (c.k === 1 && !c.tx && !c.ty) return; animate({ k: 1, tx: 0, ty: 0 }, ms, ease === 'linear'); },
    centerView: (k = Z.cam.k, ms = 0) => animate({ k, tx: 0, ty: 0 }, ms, false),
    cam: () => Z.cam, setCam: c => jump(c), get max() { return Z.max; }, set max(v) { Z.max = v; },
    takeOver: () => { if (owner.current !== 'native' || !pts.current.size) { owner.current = 'none'; return; } owner.current = 'js'; measure(); Z.fingers(local(), performance.now() / 1000); loop(); },
    busy: () => owner.current === 'js' && (Z.busy || Z.held) || Z.mode === 'settle' || Z.mode === 'fling' || !!tween.current,
  };
  useImperativeHandle(ref, () => api.current!, []);
  useLayoutEffect(() => { shown.current = null; paint(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (!pts.current.has(e.pointerId)) return; pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (owner.current === 'js') { Z.move(local(), performance.now() / 1000); if (Z.busy) loop(); }
    };
    const up = (e: PointerEvent) => {
      if (!pts.current.delete(e.pointerId)) return;
      if (owner.current === 'js') { Z.fingers(local(), performance.now() / 1000); if (Z.busy || Z.held) loop(); }
      if (!pts.current.size) owner.current = 'none';
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    const w = wrap.current!, wheel = (e: WheelEvent) => {
      if (P.current.disabled) return; e.preventDefault(); stopTween(); measure();
      const r = w.getBoundingClientRect(), p = { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 }, c = Z.cam, k = Math.max(1, Math.min(Z.max, c.k * Math.exp(-Math.max(-80, Math.min(80, e.deltaY)) * .004)));
      Z.set(Z.legal({ k, tx: p.x - (p.x - c.tx) / c.k * k, ty: p.y - (p.y - c.ty) / c.k * k }, p)); paint();
    };
    w.addEventListener('wheel', wheel, { passive: false });
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); w.removeEventListener('wheel', wheel); if (raf.current) cancelAnimationFrame(raf.current); raf.current = 0; stopTween(); };
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  /* 手勢途中這一頁變成不能縮放（切到遮色片…）：手指放掉，照片彈回合法的位置 */
  useEffect(() => { if (!props.disabled || !pts.current.size) return; pts.current.clear(); if (owner.current === 'js') { Z.fingers([], performance.now() / 1000); loop(); } owner.current = 'none'; }, [props.disabled]);   // eslint-disable-line react-hooks/exhaustive-deps

  const down = (e: React.PointerEvent) => {
    const p = P.current; if (p.disabled) return;
    if ((e.target as Element).closest?.(UI)) { p.onVeto?.(); return; }
    if (!pts.current.size) {
      if (p.hold?.()) { p.onVeto?.(); return; }
      stopTween(); owner.current = p.native?.() ? 'native' : 'js'; if (owner.current === 'js') measure();
    }
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (owner.current === 'js') { Z.fingers(local(), performance.now() / 1000); if (Z.busy) loop(); }
  };
  return (
    <div ref={wrap} data-zoom-stage className="absolute inset-0 w-full h-full overflow-hidden" style={{ touchAction: 'none' }} onPointerDown={down}>
      <div ref={content} data-zoom-content className={`relative w-full h-full flex items-center justify-center ${props.pad ?? 'p-4'}`} style={{ transformOrigin: '0 0' }}>{props.children}</div>
    </div>
  );
});
