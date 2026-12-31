/* 編輯裡的人像、仿色：蓋在工具照片上、帶著目前濾鏡與特效的那一張（怎麼算見 utils/studioLookGl）。
   工具自己的畫布照舊是沒套濾鏡的像素（筆刷、存檔都用它），這裡只負責看起來對。 */
import React, { useEffect, useImperativeHandle, useLayoutEffect, useRef } from 'react';
import { StudioLookGl, type LookFresh, type LookPatch } from '../utils/studioLookGl';
import { watchCanvas } from '../utils/toolZoom';
import { geoHomography, isGeoIdentity, type GeoParams } from '../utils/compose';

export interface StudioLook {
  key: string;
  cube: { size: number; data: Uint8ClampedArray };
  /** 有要看整張的特效時：用存檔那一套把這張（沒構圖的）算成完整的樣子（已構圖） */
  full: ((c: HTMLCanvasElement) => Promise<HTMLCanvasElement>) | null;
}
export interface StudioLookApi { /** 現在該看哪一張（沒有套東西時回 null） */ canvas(): HTMLCanvasElement | null; /** 前後對比：先藏起來；放開時畫好才出現 */ original(on: boolean): void; /** 工具剛在自己的顯示卡畫布上畫好：直接接著畫濾鏡。沒有在顯示就回 false */ live(c: HTMLCanvasElement): boolean }

export const StudioLookLayer: React.FC<{
  look: StudioLook | null; /** 工具的照片已經在畫布上了 */ ready: boolean; geo: GeoParams | null | undefined; className?: string;
  source: React.MutableRefObject<HTMLCanvasElement | null>; /** 修補時蓋在照片上的預覽 */ over?: React.MutableRefObject<HTMLCanvasElement | null>;
  /** 工具自己的顯示卡畫布（仿色）：濾鏡接在同一個環境裡算 */ share?: () => HTMLCanvasElement | null; onReady?: (on: boolean) => void; onSwap?: () => void; api: React.MutableRefObject<StudioLookApi | null>;
}> = ({ look, ready, geo, className, source, over, share, onReady, onSwap, api }) => {
  const outRef = useRef<HTMLCanvasElement>(null);
  const st = useRef({ shown: false, orig: false, draw: () => false as boolean, live: (_: HTMLCanvasElement) => false as boolean });
  const cb = useRef({ onReady, onSwap, share }); cb.current = { onReady, onSwap, share };
  const on = !!look && ready, lookRef = useRef(look); lookRef.current = look; const geoRef = useRef(geo); geoRef.current = geo;
  const freshRef = useRef<() => void>(() => {});
  /* 蓋著的時候底下那張完全透明（位置照量得到）：邊緣不會透出沒套濾鏡的顏色，縮放交給原生時也不會擋在前面 */
  const show = () => { const o = outRef.current, s = source.current, v = st.current.shown && !st.current.orig; if (o) o.style.visibility = v ? '' : 'hidden'; if (s) s.style.opacity = v ? '0' : ''; };
  useImperativeHandle(api, () => ({
    canvas: () => st.current.shown ? outRef.current : null,
    live: c => st.current.live(c),
    original: (v: boolean) => { if (st.current.orig === v) return; if (!v) { st.current.orig = false; st.current.draw(); } else st.current.orig = true; show(); },
  }), []);

  useLayoutEffect(() => {
    const src = source.current, out = outRef.current; if (!on || !src || !out) return;
    let dead = false, gl: StudioLookGl | null = null, key = '', timer = 0, busy = false, again = false, queued = false, told = false, mix: HTMLCanvasElement | null = null, fresh: LookFresh = 'all';
    const s = st.current; s.shown = false; s.orig = false;
    const input = () => {
      const h = over?.current; if (!h || h.style.display === 'none' || !h.width || h.width !== src.width || h.height !== src.height) return src;
      mix ??= document.createElement('canvas'); if (mix.width !== src.width || mix.height !== src.height) { mix.width = src.width; mix.height = src.height; }
      const g = mix.getContext('2d')!; g.globalCompositeOperation = 'copy'; g.drawImage(src, 0, 0); g.globalCompositeOperation = 'source-over'; g.drawImage(h, 0, 0); return mix;
    };
    const place = () => {
      if (geoRef.current && !isGeoIdentity(geoRef.current)) { for (const k of ['left', 'top'] as const) out.style[k] = '0'; out.style.width = out.style.height = '100%'; return; }
      out.style.left = src.offsetLeft + 'px'; out.style.top = src.offsetTop + 'px'; out.style.width = src.offsetWidth + 'px'; out.style.height = src.offsetHeight + 'px';
      /* offsetLeft 是整數；照片停在半個像素上時補回來，才不會跟底下那張差半格 */
      const a = src.getBoundingClientRect(), b = out.getBoundingClientRect(), k = a.width / Math.max(1, src.offsetWidth);
      if (a.width > 1 && k > 0) { const cw = parseFloat(getComputedStyle(src).width), ch = parseFloat(getComputedStyle(src).height); out.style.left = src.offsetLeft + (a.left - b.left) / k + 'px'; out.style.top = src.offsetTop + (a.top - b.top) / k + 'px'; if (cw > 0 && ch > 0) { out.style.width = cw + 'px'; out.style.height = ch + 'px'; } }
    };
    const setup = () => {
      const l = lookRef.current; if (!l) return false;
      if (gl?.lost) { gl.dispose(); gl = null; }
      if (!gl) { gl = StudioLookGl.create(cb.current.share?.()) ?? StudioLookGl.create(); key = ''; fresh = 'all'; if (!gl) return false; }
      if (key !== l.key) { gl.setCube(l.cube.data, l.cube.size); if (!l.full) gl.setFull(null, null); key = l.key; }
      return true;
    };
    const draw = (): boolean => {
      queued = false; if (dead || s.orig || !setup()) return false;
      if (lookRef.current!.full && !gl!.hasFull) return false;   // 特效還沒算好：先不露出沒有特效的樣子
      const news = fresh; fresh = []; const g = geoRef.current, a = input(), gh = g && !isGeoIdentity(g) ? geoHomography(a.width, a.height, g) : null;
      const x = out.getContext('2d')!; let spent = 0;
      if (!gl!.draw(a, gh, a !== src ? 'all' : news, (w, h, parts) => { if (out.width !== w || out.height !== h) { out.width = w; out.height = h; } StudioLookGl.stat.size = `${w}x${h}`; if (parts > 1) x.clearRect(0, 0, w, h); x.globalCompositeOperation = parts > 1 ? 'source-over' : 'copy'; },
        (c, w, h, dx, dy) => { const t1 = performance.now(); x.drawImage(c, 0, 0, w, h, dx, dy, w, h); spent += performance.now() - t1; })) { fresh = 'all'; return false; }
      if (a !== src) fresh = 'all';   // 下一次換回照片本身：重傳整張
      StudioLookGl.stat.copy += spent;
      if (!s.shown) { place(); s.shown = true; show(); cb.current.onSwap?.(); }
      if (!told) { told = true; cb.current.onReady?.(true); }
      return true;
    };
    s.draw = draw;
    s.live = c => { if (!s.shown || s.orig || dead || c !== cb.current.share?.()) return false; fresh = c; return draw(); };
    const settle = (ms: number) => { const l = lookRef.current; if (!l?.full) return; clearTimeout(timer); timer = window.setTimeout(() => void full(), ms); };
    const full = async () => {
      const l = lookRef.current; if (dead || !l?.full) return; if (busy) { again = true; return; } if (s.orig) { settle(300); return; }
      busy = true; const a = input(), snap = document.createElement('canvas'); snap.width = a.width; snap.height = a.height; snap.getContext('2d')!.drawImage(a, 0, 0);
      let r: HTMLCanvasElement | null = null;
      try { r = await l.full(snap); if (!dead && lookRef.current?.key === l.key && setup()) { gl!.setFull(r, snap); draw(); } }
      catch { /* 算不出來：維持上一張 */ } finally { snap.width = snap.height = 0; if (r) r.width = r.height = 0; busy = false; if (again && !dead) { again = false; settle(60); } }
    };
    /* 工具在畫布上畫了東西：同一格裡就跟著畫（這個工作一結束、畫面出來之前） */
    const note = (m: string, a: unknown[]) => {
      if (m === 'clearRect') return;   // 都是清掉馬上重畫，後面那一筆才算
      if (m === 'putImageData' && fresh !== 'all') { const [im, dx, dy, sx = 0, sy = 0, sw = im.width, sh = im.height] = a as [ImageData, number, number, number?, number?, number?, number?], l = Math.max(0, sx, -dx), t = Math.max(0, sy, -dy), r = Math.min(im.width, sx + sw, src.width - dx), b = Math.min(im.height, sy + sh, src.height - dy);
        if (r <= l || b <= t) return; const p: LookPatch = { image: im, x: dx + l, y: dy + t, w: r - l, h: b - t, sx: l, sy: t }; if (Array.isArray(fresh) && fresh.length < 12) { fresh.push(p); return; } fresh = 'all'; return; }
      if (m === 'drawImage' && a.length === 3 && a[1] === 0 && a[2] === 0 && a[0] instanceof HTMLCanvasElement && a[0].width === src.width && a[0].height === src.height) { fresh = a[0]; return; }
      fresh = 'all';
    };
    const hearSrc = (m: string, a: unknown[]) => { note(m, a); hear(); };
    const hear = () => { if (s.orig) return; if (!queued) { queued = true; queueMicrotask(() => { draw(); }); } settle(320); };
    freshRef.current = () => { if (!draw()) settle(0); else settle(0); };
    const off = [watchCanvas(src, hearSrc)]; if (over?.current) off.push(watchCanvas(over.current, hear));
    const mo = over?.current ? new MutationObserver(hear) : null; mo?.observe(over!.current!, { attributes: true, attributeFilter: ['style'] });
    const ro = new ResizeObserver(() => { if (s.shown) place(); }); ro.observe(src); if (src.parentElement) ro.observe(src.parentElement);
    freshRef.current();
    return () => {
      dead = true; clearTimeout(timer); off.forEach(f => f()); mo?.disconnect(); ro.disconnect(); gl?.dispose(); if (mix) mix.width = mix.height = 0;
      s.shown = s.orig = false; s.draw = () => false; s.live = () => false; freshRef.current = () => {}; show(); out.width = out.height = 0; cb.current.onSwap?.(); cb.current.onReady?.(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on]);
  /* 濾鏡、構圖換了（復原、重做）：同一層繼續用，換一張色表 */
  const sig = `${look?.key}|${geo ? JSON.stringify(geo) : ''}`, was = useRef(sig);
  useEffect(() => { if (was.current === sig) return; was.current = sig; if (on) freshRef.current(); }, [sig, on]);
  return <canvas ref={outRef} data-studio-look className={`absolute pointer-events-none rounded-sm object-contain ${className ?? ''}`} style={{ visibility: 'hidden', zIndex: 2 }} />;
};
