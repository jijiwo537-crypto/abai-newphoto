/* 從 components/GridLayoutTool.tsx 原封搬出的頂層純邏輯（R32 第三步，工具自動挑選：沒有畫面、沒有 React），原文一字不改 */
import { frameDash } from '../utils/selectionFrame';
import { isFancyKind, fancyPathD, fancyRatio } from '../utils/fancyShapes';
import { isScoreKind, scorePathD, scoreRatio } from '../utils/scoreShapes';
import { swatchEdge } from '../utils/swatch';
import { isPuzzleKind, puzzleGlyph } from '../utils/puzzleShapes';
import { hsvToHex, hexToHsv } from '../utils/hsv';
import React, { useState, useRef, useEffect, useLayoutEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, Check, Type, Circle, Square, Star } from 'lucide-react';
import { Icon } from './Icon';
import { ClassicVectorScene } from './ClassicVectorScene';
import { HEART_MAIN, HEART_ICON, unitShapeD, hexStarPoints, radialParts, radialPartD, spinnerAlpha } from '../utils/heartShapes';
import { isBlurShape, blurLookValue } from '../utils/blurShapes';
import { isBackdropMask, maskGeometry } from '../utils/backdropMasks';
import { layoutGeomPreviews } from './LayoutPhotoSurface';
import { SOLID_PLUS_PATH } from '../utils/photoCellChrome';
import { DEFAULT_FONT, SYMBOL_FONT, fontStack } from '../utils/fonts';
import { sourceHasAlpha } from '../utils/photoFx';
import { bakePhotoFxLut, colorKeyOf, getNoisePattern } from '../utils/photoFx';
import { DEFAULT_COLORS } from '../utils/colorPalettes';
import { measureSymbolAdvance, symbolTextPresentation } from '../utils/symbolGeometry';
import { GLYPH_HOLES, GLYPH_BTN, holeImgRatio, patternPathBounds } from '../utils/holeShapes';
import { SHAPE_IMAGES, ICON_IMAGES } from '../utils/shapeImages';
import { isVectorShape } from '../utils/vectorShapes';
import { TRACK_SQUARE_KINDS, trackSquaresD, shapePathD } from '../utils/shapePaths';
import { isFrameShape, frameIconURL, SCATTER_KINDS_DEFAULT, POLAROID_FORMATS, POLAROID_DEFAULT_FORMAT, polaroidGeom, loadFramePhoto, polaroidPhotoRect, photoCellOf, switchPhotoCell, photoCellHit, type FrameOpts } from '../utils/frameShapes';
import { isMistFrame } from '../utils/mistFrame';
import { VideoGl } from '../utils/videoGl';
import { filmFxSize, filmSink, onFilmAgain } from '../utils/filmFeed';
import { ObjectMotionFrame } from '../utils/objectMotion';
import { useSmoothSlider, snapToStep } from '../utils/smoothSlider';
import { LiveRange } from './LiveRange';
import { stitchKindD, GRID_SHAPE_KINDS, GRID_DOT_KINDS, DUAL_COLOR_SHAPE_KINDS, CUTOUT_SHAPE_KINDS, compositeOuterKind, compositeInnerDefault, COMPOSITE_SHAPE_KINDS, SHAPE_FIT, compositeInnerKind, circleInsetMatrix } from '../utils/gridShapePaint';
import { SOFT_COLORS } from '../utils/layoutGlow';
import { type ShapeItem, shapePickerSections, SCATTER_SECTION_LABELS, pathPatternIconParts, PATH_PATTERN_ICON_FIT } from '../utils/layoutShapes';
import { alphaBySrc, alphaNow } from '../utils/layoutMedia';
import { videoStill } from '../utils/videoFirstFrame';
import { r3, polaScreenGeo, polaToLocal, polaToScreen, GLYPH_ZOOM, blurGlyphURL, PATTERN_LINE_ICON_KINDS, GLYPH_ICON_BOX, glyphIconBox, centeredGlyphIcon, emptyPromptFit, type FloatingImage } from '../utils/layoutLogic';
export const ReplayIcon: React.FC<{ size?: number }> = ({ size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth={1.7}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path transform="translate(.36 1.3)" d="M8.25 6.75H4.2V2.7 M4.45 6.55A8 8 0 1 1 4 14" />
  </svg>
);

/* 經典拼圖動畫頁原先直接使用了創意拼圖檔案內的區域元件；那個元件沒有
   export，桌面開發環境有時直到點進動畫才報錯，iPhone WebKit 則會直接把
   整個 React 畫面清成黑色。這裡保留同款外觀，但讓經典拼圖自己持有元件。 */
export const CompactSlider = ({ label, value, min, max, onChange, step = 'any', decimals = 0, fixedDecimals = false, onCommit, disabled = false, format, loop = false }: any) => {
  const safeMin = Number.isFinite(Number(min)) ? Number(min) : 0;
  const requestedMax = Number.isFinite(Number(max)) ? Number(max) : 100;
  const safeMax = Math.max(safeMin, requestedMax);
  const numericValue = Number(value);
  const safeValue = Math.max(safeMin, Math.min(safeMax, Number.isFinite(numericValue) ? numericValue : safeMin));
  // 白點跟著手指連續走，交給編輯器的值一幀一次、照原本的刻度取整（utils/smoothSlider）
  const { shown, input, end } = useSmoothSlider(safeValue, safeMin, safeMax, step, v => onChange(v), onCommit);
  const label2 = snapToStep(shown, safeMin, safeMax, step);
  return (
    <div className={`flex flex-col ${disabled ? 'opacity-45' : ''}`}>
      <div className="flex justify-between text-[10px] font-bold text-[#888] mb-2 uppercase tracking-widest">
        <span>{label}</span>
        <span className="text-white font-sans tabular-nums">
          {format ? format(label2) : decimals > 0
            ? (fixedDecimals ? label2.toFixed(decimals) : label2.toFixed(decimals).replace(/\.?0+$/, '') || '0')
            : Math.round(label2)}
        </span>
      </div>
      <div className="slider-wrap" style={{ height: 16 }}>
        <input
          type="range" min={safeMin} max={safeMax} step="any" value={shown}
          disabled={disabled}
          onChange={e => input(Number(e.target.value))}
          onPointerUp={end} onPointerCancel={end} onTouchEnd={end} onKeyUp={end}
          onPointerDown={e => e.stopPropagation()}
          className={`premium-slider w-full${loop ? ' loop-slider' : ''}`} style={loop ? { '--fill': (shown - safeMin) / Math.max(1e-9, safeMax - safeMin) } as React.CSSProperties : undefined}
        />
      </div>
    </div>
  );
};

// 共用的目錄保留原本的範本編號，舊作品才打得開


export interface ColorPickerProps {
  color: string;
  onChange: (color: string) => void;
  onClose: () => void;
  /** 換掉預設的那一排色票。條紋的兩個顏色用的就是遮罩那一組（全 App 同一份）。 */
  colors?: readonly string[];
  /** 有給的話，最上面會多一列「這個節點 ＋ 色號」，色票那一排就整排讓出來給色票 */
  headerLeft?: React.ReactNode;
}


/**
 * 色票最前面那顆「自訂顏色」。外觀跟美顏那顆一致：
 * 彩虹環 ＋ 深色圓心 ＋ 滴管圖標，點下去開系統調色盤。
 */
export const CustomColorButton: React.FC<{
  value: string;
  onPick: (c: string) => void;
  size?: number;
}> = ({ value, onPick, size = 32 }) => (
  <label
    title="自訂顏色"
    aria-label="自訂顏色"
    className="rounded-full shrink-0 relative cursor-pointer flex items-center justify-center overflow-hidden active:scale-90 transition-transform"
    style={{
      width: size, height: size,
      background: 'conic-gradient(#f43,#fa3,#fd3,#3d6,#3cf,#63f,#f3a,#f43)',
    }}
  >
    <span className="absolute inset-[5px] rounded-full bg-[#080808] flex items-center justify-center">
      <Icon name="colorize" className="text-[13px] text-white" />
    </span>
    <input
      type="color"
      value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#ffffff'}
      onChange={e => onPick(e.target.value.toUpperCase())}
      aria-label="自訂顏色"
      className="absolute inset-0 opacity-0 cursor-pointer"
    />
  </label>
);

/**
 * 色票列：第一顆固定是自訂顏色（開系統調色盤），後面才是預設色。
 *
 * 這一段本來寫在 ImageAdjustPanel 裡面。圖形圖層的顏色要「跟發光的完全一樣」，
 * 所以整段原封不動搬到模組層共用 —— **一行邏輯都沒有改**，
 * 發光、描邊、圖形三個地方看到的就是同一個東西。
 */
export const swatchStrip = (
  value: string | undefined, colors: readonly string[], onPick: (c: string) => void, big = false,
) => (
  <div className={`flex items-center overflow-x-auto no-scrollbar min-w-0 px-0.5 py-0.5 ${big ? 'gap-2 w-full' : 'gap-1.5'}`}>
    <CustomColorButton value={value || '#FFFFFF'} onPick={onPick} size={big ? 32 : 24} />
    {colors.map(c => (
      <button
        key={c}
        onClick={() => onPick(c)}
        title={c}
        className={`shrink-0 rounded-[7px] transition-all active:scale-90 ${big ? 'w-8 h-8' : 'w-6 h-6'} ${
          (value || '#FFFFFF').toUpperCase() === c ? 'border-2 border-white' : swatchEdge(c, 'border border-white/20')
        }`}
        style={{ backgroundColor: c }}
      />
    ))}
  </div>
);

/**
 * 顏色的「獨立調整頁」。
 * 兩段式的顏色欄（點一下在下面攤開色票）改成：點下去整個面板換成這一頁，
 * 上面一顆返回，下面是排好幾列的色票 —— 跟創意拼圖的紋理顏色同一種操作。
 */
export const ColorPickerPage: React.FC<{
  value: string;
  colors?: readonly string[];
  onPick: (c: string) => void;
  onBack: () => void;
}> = ({ value, colors, onPick, onBack }) => {
  /* 進來時把外面那個捲動容器捲回最上面 ——
     不然會沿用上一頁捲到哪就停在哪，一進顏色頁看到的是中間某一段。 */
  const rootRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    let el = rootRef.current?.parentElement as HTMLElement | null;
    while (el) {
      if (el.scrollHeight > el.clientHeight + 1) { el.scrollTop = 0; break; }
      el = el.parentElement;
    }
  }, []);
  return (
  <div ref={rootRef} data-fixed-color-page className="h-full overflow-hidden animate-in fade-in duration-200 pt-1 pb-1">
    <div className="h-[38px] flex items-center gap-1">
      <button
        onClick={onBack}
        aria-label="返回"
        title="返回"
        className="flex items-center gap-1 px-2 h-7 -ml-1 rounded-[4px] text-[10px] font-bold text-[#888] hover:text-white hover:bg-white/[0.06] transition-colors"
      >
        <ChevronLeft size={14} />
        <span>返回</span>
      </button>
    </div>
    {/* 色票只排一排（排不下就橫向捲），下面接色相／飽和度／明度 ——
        跟紋理顏色那一頁是同一顆元件、同一種操作。
        外面包一層高度 auto 的盒子：挑色器的根是 h-full，直接放會撐滿整格。 */}
    <div>
      <ColorPickerEmbedded color={value || '#FFFFFF'} colors={colors} onChange={onPick} onClose={onBack} />
    </div>
  </div>
  );
};
/** 把間距帶進路徑用的 kind（shapePathD 認得 'stitch-plus~30'）；其他圖形原樣 */
/** 間距滑桿：連續值（不取整數），拉起來像文字間距一樣順 */
/** 線條「間距」滑桿。拖動中數字由這顆自己顯示：呼叫端走即時通道時，狀態要放開才更新 */
/** 拍立得邊框的規格選擇：每一顆畫出那個規格真實比例的小卡片（窗口、厚邊），下面是名稱 */
export const PolaroidFormatPicker = ({ value, onPick }: { value?: string; onPick: (id: string) => void }) => {
  const cur = value || POLAROID_DEFAULT_FORMAT;
  return (
    /* 六種排成一排 */
    <div className="grid grid-cols-6 gap-1">
      {POLAROID_FORMATS.map(f => {
        const [cw, ch] = f.card, G = polaroidGeom(cw, ch, f.id);
        const S = 26 / Math.max(cw, ch), W = cw * S, H = ch * S, on = f.id === cur;
        // 兩行：上面是牌子（Polaroid／Instax），下面是款式
        const [brand, ...rest] = f.label.split(' ');
        const lines = [brand, rest.join(' ')].filter(Boolean);
        return (
          <button key={f.id} type="button" aria-pressed={on} aria-label={f.label} onClick={() => onPick(f.id)}
            className={`min-w-0 flex flex-col items-center gap-1 rounded-[9px] pt-2 pb-1.5 px-0.5 border transition-colors ${on ? 'border-white bg-white/10' : 'border-white/10'}`}>
            <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
              <g transform={`translate(${(28 - W) / 2} ${(28 - H) / 2})`}>
                <rect x="0" y="0" width={W} height={H} rx={f.cr * S} fill="currentColor" opacity={on ? .95 : .7} />
                {G.wins.map((r, i) => <rect key={i} x={r.x * S} y={r.y * S} width={r.w * S} height={r.h * S} rx={f.wr * S} fill="#111" />)}
              </g>
            </svg>
            <span className={`min-h-[20px] flex flex-col justify-center text-[8px] font-bold leading-tight text-center ${on ? 'text-white' : 'text-white/60'}`}>{lines.map((t, i) => <span key={i} className="block whitespace-nowrap">{t}</span>)}</span>
          </button>
        );
      })}
    </div>
  );
};
/** 拍立得裡的照片：導入／換一張／移除（創意拼圖、跨頁拼圖共用）。
    大小、位置不用滑桿：在畫面上選中照片後直接拖動、兩指縮放 */
export const PolaroidPhotoControls = ({ opts, onChange, slider }: {
  opts?: FrameOpts; onChange: (d: Partial<FrameOpts>) => void;
  slider?: unknown;
}) => {
  const input = React.useRef<HTMLInputElement>(null);
  const [busy, setBusy] = React.useState(false);
  const o = opts || {};
  const booth = o.fmt === 'photobooth';
  const n = booth ? 4 : 1, cur = Math.min(n - 1, o.cell ?? 0);
  const has = !!o.imageSrc;
  // 只看每一格「現在」的照片（目前這一格看最外層；cells 裡那一格可能是換格前留下的舊資料）
  const anyPhoto = Array.from({ length: n }, (_, i) => photoCellOf(o, i).imageSrc).some(Boolean);
  /* 拍貼機：一次可以選好幾張，從目前這一格開始往下填；只有一格的規格只取第一張 */
  const pick = async (fl?: FileList | null) => {
    const files = [...(fl || [])].slice(0, n);
    if (!files.length) return;
    setBusy(true);
    try {
      const urls = files.map(f => URL.createObjectURL(f));
      await Promise.all(urls.map(loadFramePhoto));
      if (!booth) { onChange({ imageSrc: urls[0], imageZoom: 1, imageX: 0, imageY: 0 }); return; }
      const cells = [...(o.cells || [])];
      cells[cur] = photoCellOf(o, cur);
      urls.forEach((u, k) => { cells[(cur + k) % n] = { imageSrc: u, imageZoom: 1, imageX: 0, imageY: 0 }; });
      const c = cells[cur];
      onChange({ cells, cell: cur, imageSrc: c.imageSrc, imageZoom: c.imageZoom, imageX: c.imageX, imageY: c.imageY });
    } finally { setBusy(false); if (input.current) input.current.value = ''; }
  };
  return (
    <div className="space-y-3">
      <input ref={input} type="file" data-allow-alpha="" accept="image/*" multiple={booth} className="hidden" onChange={e => pick(e.target.files)} />
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={() => input.current?.click()}
          className="flex-1 h-10 rounded-[10px] bg-white text-black text-[12px] font-bold active:scale-[0.98] transition-transform disabled:opacity-60">
          {busy ? '載入中…' : has ? '更換照片' : '導入照片'}
        </button>
        {has && <button type="button" onClick={() => onChange({ imageSrc: undefined, imageZoom: undefined, imageX: undefined, imageY: undefined })}
          className="h-10 px-4 rounded-[10px] border border-white/15 text-white/70 text-[12px] font-bold active:scale-[0.98] transition-transform">移除</button>}
      </div>
      {booth && anyPhoto && (
        /* 導入過照片才出現、放在按鈕下面。四格：點一格就是在調那一格（導入、更換、移除、在畫面上拖動縮放） */
        <div className="grid grid-cols-4 gap-1.5">
          {Array.from({ length: n }, (_, i) => {
            const c = photoCellOf(o, i), on = i === cur;
            return (
              <button key={i} type="button" aria-label={`第 ${i + 1} 格`} aria-pressed={on}
                onClick={() => { if (!on) onChange(switchPhotoCell(o, i)); }}
                className={`relative h-12 rounded-[8px] overflow-hidden border transition-colors ${on ? 'border-white' : 'border-white/10'}`}>
                {c.imageSrc
                  ? <img src={c.imageSrc} alt="" className="absolute inset-0 w-full h-full object-cover" />
                  : null}
                <span className={`absolute inset-0 flex items-center justify-center text-[12px] font-bold ${c.imageSrc ? 'text-white [text-shadow:0_1px_3px_rgba(0,0,0,.8)]' : on ? 'text-white' : 'text-white/50'}`}>{i + 1}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
export const PolaPhotoLayer: React.FC<{ img: FloatingImage; onPatch: (o: FrameOpts) => void; onExit: () => void }> = ({ img, onPatch, onExit }) => {
  const tapAt = React.useRef<{ x: number; y: number } | null>(null);
  const pts = React.useRef(new Map<number, { x: number; y: number }>());
  const gest = React.useRef<any>(null);
  const [, tick] = React.useState(0);
  React.useLayoutEffect(() => { const id = requestAnimationFrame(() => tick(n => n + 1)); return () => cancelAnimationFrame(id); }, [img]);
  const g = typeof document !== 'undefined' ? polaScreenGeo(img) : null;
  const r = g ? polaroidPhotoRect(img.width, img.height, img.shapeFrameOpts || {}) : null;
  // 虛線框框住照片窗口（不是整張照片）
  const poly = g && r ? [[r.win.x, r.win.y], [r.win.x + r.win.w, r.win.y], [r.win.x + r.win.w, r.win.y + r.win.h], [r.win.x, r.win.y + r.win.h]].map(([X, Y]) => polaToScreen(g, X, Y)) : null;
  const opts = () => img.shapeFrameOpts || {};
  const start = () => {
    const list = [...pts.current.values()], o = opts();
    if (list.length >= 2) gest.current = { mode: 'pinch', d0: Math.max(1, Math.hypot(list[0].x - list[1].x, list[0].y - list[1].y)), z0: o.imageZoom ?? 1, moved: true };
    else if (list.length === 1) gest.current = { mode: 'pan', sx: list[0].x, sy: list[0].y, ix0: o.imageX ?? 0, iy0: o.imageY ?? 0, moved: false };
  };
  return (
    <>
      <div className="absolute inset-0 z-[95]" style={{ touchAction: 'none' }}
        onPointerDown={e => { e.stopPropagation(); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); tapAt.current = { x: e.clientX, y: e.clientY }; start(); }}
        onPointerMove={e => {
          if (!pts.current.has(e.pointerId)) return;
          e.stopPropagation();
          pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          const G = gest.current, geo = polaScreenGeo(img);
          if (!G || !geo || G.mode === 'done') return;
          const o = { ...opts() };
          if (G.mode === 'pan' && pts.current.size >= 2) { start(); return; }
          if (G.mode === 'pinch') {
            const l = [...pts.current.values()]; if (l.length < 2) return;
            o.imageZoom = Math.max(1, Math.min(4, G.z0 * Math.hypot(l[0].x - l[1].x, l[0].y - l[1].y) / G.d0));
          } else {
            const dx = e.clientX - G.sx, dy = e.clientY - G.sy;
            if (!G.moved && Math.hypot(dx, dy) < 6) return;
            G.moved = true;
            const c = Math.cos(-geo.rot), s = Math.sin(-geo.rot);
            const lx = (dx * c - dy * s) / geo.k / geo.sc, ly = (dx * s + dy * c) / geo.k / geo.sc;
            const rr = polaroidPhotoRect(img.width, img.height, { ...o, imageX: G.ix0, imageY: G.iy0 }); if (!rr) return;
            o.imageX = rr.ox > .01 ? Math.max(-1, Math.min(1, G.ix0 + lx / rr.ox)) : 0;
            o.imageY = rr.oy > .01 ? Math.max(-1, Math.min(1, G.iy0 + ly / rr.oy)) : 0;
          }
          onPatch(o);
        }}
        onPointerUp={e => {
          if (!pts.current.has(e.pointerId)) return;
          e.stopPropagation();
          pts.current.delete(e.pointerId);
          const G = gest.current;
          // 原地點一下＝什麼都不選（不是退回選中拍立得）
          if (G && G.mode === 'pan' && !G.moved && pts.current.size === 0) {
            gest.current = null;
            // 拍貼機：點到另一格有照片的窗口 → 換成選中那一格
            const geo = polaScreenGeo(img), o = opts();
            if (geo && tapAt.current) {
              const p = polaToLocal(geo, tapAt.current.x, tapAt.current.y), hit = photoCellHit(img.width, img.height, o, p.x, p.y);
              if (hit >= 0 && hit !== (o.cell ?? 0)) { onPatch({ ...o, ...switchPhotoCell(o, hit) }); return; }
            }
            onExit(); return;
          }
          // 兩指放開一指：剩下那一指不要接著變成拖動
          gest.current = pts.current.size ? { mode: 'done' } : null;
        }}
        onPointerCancel={e => { pts.current.delete(e.pointerId); gest.current = pts.current.size ? { mode: 'done' } : null; }}
      />
      {poly && <svg className="fixed inset-0 pointer-events-none z-[96]" width="100%" height="100%" style={{ overflow: 'visible' }} aria-hidden="true">
        <polygon points={poly.map(p => `${p.x},${p.y}`).join(' ')} fill="none" stroke="#FFFFFF" strokeWidth={1}
          strokeDasharray={poly.length === 4 ? frameDash(Math.hypot(poly[1].x - poly[0].x, poly[1].y - poly[0].y), Math.hypot(poly[2].x - poly[1].x, poly[2].y - poly[1].y)) : '4 4'}
          shapeRendering={poly.every((p, i) => { const q = poly[(i + 1) % poly.length]; return Math.min(Math.abs(p.x - q.x), Math.abs(p.y - q.y)) < .02; }) ? 'crispEdges' : undefined}
          style={{ filter: 'drop-shadow(0 0 1.5px rgba(0,0,0,0.35))' }} />
      </svg>}
    </>
  );
};
export const GapSlider = ({ value, onValue, onInteraction }: { value: number; onValue: (v: number) => void; onInteraction?: (b: boolean) => void }) => {
  const [shown, setShown] = React.useState(value);
  const dragging = React.useRef(false);
  React.useEffect(() => { if (!dragging.current) setShown(value); }, [value]);
  return (
  <div className="space-y-1.5">
    <div className="flex justify-between items-center">
      <span className="text-[11px] font-bold text-white/70">間距</span>
      <span className="text-xs font-sans tabular-nums font-bold bg-white/10 px-2 py-0.5 rounded text-white">{Math.round(shown)}</span>
    </div>
    <div className="slider-wrap" style={{ height: 16 }}>
      <SmoothRange min={0} max={100} step={0.01} value={value} onValue={v => { setShown(v); onValue(v); }}
        onInteractionChange={a => { dragging.current = a; onInteraction?.(a); if (!a) setShown(value); }} className="premium-slider w-full" style={{ touchAction: 'none' }} />
    </div>
  </div>
  );
};
/** 跟「新增圖形」選單同一顆按鈕的樣子（同大小、同圖示），選中的是白底 */
export const ScatterKindBtn = React.memo(({ it, on, toggle }: { it: ShapeItem; on: boolean; toggle: (id: string) => void }) => (
  <button aria-label={it.id} aria-pressed={on} onClick={() => toggle(it.id)}
    className={`h-11 rounded-[10px] border active:scale-95 transition-colors flex items-center justify-center ${on ? 'bg-white border-white text-black' : 'bg-white/5 border-white/10 text-white/85'}`}>
    {(it as any).hole ? <HoleGlyph s={(it as any).hole} filled={(it as any).filled} /> : <ShapeGlyph item={it} />}
  </button>
));
export const ScatterKindsPicker: React.FC<{ value?: string[]; onChange: (k: string[]) => void; onShuffle?: () => void }> = React.memo(({ value, onChange, onShuffle }) => {
  // 舊資料只存形狀名（star），當成實心那顆（star-f）
  const groups = React.useMemo(() => shapePickerSections().filter(([label]) => SCATTER_SECTION_LABELS.includes(label))
    .map(([label, items]) => [label, items as ShapeItem[]] as const), []);
  const all = React.useMemo(() => new Set(groups.flatMap(([, items]) => items.map(i => i.id))), [groups]);
  const kinds = (value?.length ? value : SCATTER_KINDS_DEFAULT).map(k => all.has(k) ? k : `${k}-f`);
  // 按鈕本身不跟著滑桿重畫：點下去才讀最新的選取（存在 ref 裡）
  const ref = React.useRef({ kinds, onChange });
  ref.current = { kinds, onChange };
  const toggle = React.useCallback((id: string) => {
    const { kinds: ks, onChange: oc } = ref.current, on = ks.includes(id);
    oc(on ? (ks.length > 1 ? ks.filter(x => x !== id) : ks) : [...ks, id]);
  }, []);
  return (
    <div className="pt-1 pb-2" data-scatter-kinds>
      {/* 跟藝術效果（遮罩頁）的「隨機分佈」同一種樣式：細框、灰字、整排寬，點下去框線亮一下再淡回去 */}
      {onShuffle && <div className="mb-3">
        <button data-scatter-shuffle
          onClick={e => {
            const el = e.currentTarget;
            el.getAnimations().forEach(a => a.cancel());
            el.animate([{ borderColor: '#ffffffb3' }, { borderColor: '#ffffff16' }], { duration: 260, easing: 'ease-out' });
            onShuffle();
          }}
          className="w-full h-10 text-[13px] whitespace-nowrap border border-[#ffffff16] rounded-[8px] text-[#aaa] bg-transparent text-center">隨機分佈</button>
      </div>}
      {groups.map(([label, items]) => (
        <div key={label} className="mb-3">
          <div className="text-[9px] font-bold text-[#666] mb-1.5 tracking-widest">{label}（可多選）</div>
          <div className="grid grid-cols-6 gap-2">
            {items.map(it => <ScatterKindBtn key={it.id} it={it} on={kinds.includes(it.id)} toggle={toggle} />)}
          </div>
        </div>
      ))}
    </div>
  );
});
/** 「新增圖形」整片清單：拖動、擠壓時工具每一格都重畫，清單用 memo 包起來就不會跟著重建 */
export const GridShapePicker = React.memo(({ onPick }: { onPick: (it: any) => void }) => (
  <>
    {shapePickerSections().map(([label, list]) => (
      <div key={label} className="mb-3">
        <div className="text-[9px] font-bold text-[#666] mb-1.5 tracking-widest">{label}</div>
        <div className="grid grid-cols-6 gap-2">
          {list.map(it => (
            <button
              key={it.id}
              onClick={() => onPick(it)}
              aria-label={'label' in it ? String(it.label) : it.id}
              title={'label' in it ? String(it.label) : it.id}
              className="h-11 rounded-[10px] bg-white/[0.012] border border-white/10 hover:border-white/30 hover:bg-white/10 active:scale-95 transition-all flex items-center justify-center text-white/85"
            >
              {(it as any).hole
                ? <HoleGlyph s={(it as any).hole} filled={(it as any).filled} />
                : <ShapeGlyph item={it as any} />}
            </button>
          ))}
        </div>
      </div>
    ))}
  </>
));
/** 貼圖清單第一次做要一百多毫秒：進來閒著時先在畫面外做一次（可被打斷、不會卡到手勢），之後打開就快 */
let shapesWarm = false;
export const WarmShapes = React.memo(() => {
  const [on, setOn] = React.useState(false);
  React.useEffect(() => {
    if (shapesWarm) return; let off = 0;
    const t = window.setTimeout(() => { React.startTransition(() => setOn(true)); off = window.setTimeout(() => { shapesWarm = true; setOn(false); }, 900); }, 1200);
    return () => { clearTimeout(t); clearTimeout(off); };
  }, []);
  return on ? <div aria-hidden="true" inert style={{ position: 'fixed', left: 0, top: 0, width: 340, height: 300, overflow: 'hidden', visibility: 'hidden', pointerEvents: 'none', contain: 'strict' }}><GridShapePicker onPick={() => {}} /></div> : null;
});
export const ShapeGlyph: React.FC<{ item: ShapeItem; size?: number }> = ({ item, size = 20 }) => {
  const maskId = React.useId().replace(/:/g, '');
  // 樂譜：寬寬的，照比例畫成按鈕寬度的大約八成（比其他圖示大）
  if (isScoreKind(item.kind)) { const W = 44, H = W * scoreRatio(item.kind);
    return <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden style={{ overflow: 'visible' }}><path d={scorePathD(item.kind, W, H)} fill="currentColor" /></svg>; }
  // 花式排列：照比例畫滿按鈕（很多顆小星星，太小看不出排法）
  if (isFancyKind(item.kind)) { const W = 30, H = W * fancyRatio(item.kind);
    return <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden style={{ overflow: 'visible' }}><path d={fancyPathD(item.kind, W, H)} fill="currentColor" /></svg>; }
  // 拼圖：中間的方形每顆一樣大（不照整體外框縮放，凸比較多的才不會看起來比較小）
  if (isPuzzleKind(item.kind)) { const g = puzzleGlyph(item.kind, 24, 15);
    return <svg width={size} height={size} viewBox="0 0 24 24" style={{ overflow: 'visible' }} aria-hidden><path d={g.d} transform={`translate(${g.x} ${g.y})`} fill="currentColor" /></svg>; }
  if(isBackdropMask(item.kind))return <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
    <defs><clipPath id={`material-${maskId}`}>{maskGeometry(item.kind)==='circle'?<circle cx="12" cy="12" r="10"/>:<rect x="2" y="2" width="20" height="20"/>}</clipPath><linearGradient id={`heat-${maskId}`} x1="0" y1="1" x2="1" y2="0"><stop stopColor="#2d0e7c"/><stop offset=".5" stopColor="#ff5519"/><stop offset="1" stopColor="#ffde42"/></linearGradient></defs>
    <g clipPath={`url(#material-${maskId})`}>
      {item.kind==='mask-mosaic'||item.kind==='mask-bricks'?Array.from({length:25},(_,i)=><rect key={i} x={2+i%5*4} y={2+Math.floor(i/5)*4} width={item.kind==='mask-bricks'?3.2:4} height={item.kind==='mask-bricks'?3.2:4} fill="currentColor" opacity={.2+(i*7%11)/14}/> ):<>
      <rect x="2" y="2" width="20" height="20" fill="currentColor" opacity=".18"/>
      {item.kind==='mask-negative-mono'?<path d='M2 2H12V22H2Z' fill="currentColor"/>:item.kind==='mask-negative'||item.kind==='mask-monochrome'?<path d={item.kind==='mask-monochrome'?'M2 22L22 2V22Z':'M12 2H22V22H12Z'} fill="currentColor"/>:item.kind==='mask-thermal'?<rect x="2" y="2" width="20" height="20" fill={`url(#heat-${maskId})`}/>:<>{[5,9,13,17].map((y,i)=><path key={y} d={`M2 ${y}H22`} stroke="currentColor" strokeWidth="2" opacity={item.kind==='mask-frost-feather'?.25+i*.1:.5}/>)}</>}
      </>}
    </g><path d={maskGeometry(item.kind)==='circle'?'M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12':'M2 2H22V22H2Z'} fill="none" stroke="currentColor" strokeWidth=".8" opacity={item.kind==='mask-frost-feather'?.4:1}/>
  </svg>;
  if (isFrameShape(item.kind) && !isMistFrame(item.kind)) return (
    // 其他邊框：用同一支畫法畫一張小圖，拿來當遮罩、底色用 currentColor
    <span aria-hidden style={{
      display: 'block', width: size * .78, height: size * 1.04, backgroundColor: 'currentColor',
      WebkitMaskImage: `url(${frameIconURL(item.kind)})`, maskImage: `url(${frameIconURL(item.kind)})`,
      WebkitMaskSize: '100% 100%', maskSize: '100% 100%',
    }} />
  );
  if (isMistFrame(item.kind)) return (
    /* 霧白邊框：四邊、四角往外越來越白，中間空的。
       外框比例與大小跟其他邊框一樣（寬 0.78×、高 1.04× 的直式 3:4，細外框貼齊邊緣），並排時三顆一致。 */
    <svg viewBox="0 0 60 80" width={size * .78} height={size * 1.04} aria-hidden="true" style={{ display: 'block' }}>
      <defs>
        <filter id={`mist-${maskId}`} x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="5" /></filter>
        <clipPath id={`mistc-${maskId}`}><rect x="0" y="0" width="60" height="80" /></clipPath>
      </defs>
      <g clipPath={`url(#mistc-${maskId})`}>
        {item.kind === 'mist-frame-tb'
          /* 上下版：只有上緣、下緣兩條霧 */
          ? <><rect x="-10" y="-7" width="80" height="14" fill="currentColor" opacity=".85" filter={`url(#mist-${maskId})`} />
              <rect x="-10" y="73" width="80" height="14" fill="currentColor" opacity=".85" filter={`url(#mist-${maskId})`} /></>
          : <rect x="0" y="0" width="60" height="80" fill="none" stroke="currentColor" strokeWidth="14" opacity=".85" filter={`url(#mist-${maskId})`} />}
      </g>
      <rect x=".6" y=".6" width="58.8" height="78.8" fill="none" stroke="currentColor" strokeWidth="1.2" opacity=".35" />
    </svg>
  );
  const isLine = item.kind === 'line';
  const isGridGlyph = GRID_SHAPE_KINDS.has(item.kind);
  /* viewBox 與圖案的框一樣大 —— 每一顆圖案的長邊都剛好等於 size（預設 20px），
     所以不管哪一種形狀，看起來都一樣大。 */
  const VB = 24;
  const BOX = VB;
  if (COMPOSITE_SHAPE_KINDS.has(item.kind)) {
    const innerKind = compositeInnerKind(item.kind)!;
    const fit = SHAPE_FIT[innerKind];
    const tf = (fraction: number, offsetYFraction = 0) => {
      if (compositeOuterKind(item.kind) === 'circle' && fraction < 0.9 + 1e-6 && (DUAL_COLOR_SHAPE_KINDS.has(item.kind) || CUTOUT_SHAPE_KINDS.has(item.kind)))
        return `matrix(${circleInsetMatrix(innerKind, VB, VB, fraction).map(r3).join(' ')})`;
      const sx = (VB * fraction) / (fit[2] * 100);
      const sy = (VB * fraction) / (fit[3] * 100);
      const cx = (fit[0] + fit[2] / 2) * 100;
      const cy = (fit[1] + fit[3] / 2) * 100;
      return `matrix(${r3(sx)} 0 0 ${r3(sy)} ${r3(VB / 2 - cx * sx)} ${r3(VB / 2 - cy * sy + VB * offsetYFraction)})`;
    };
    const innerD = shapePathD(innerKind, 100, 100);
    if (DUAL_COLOR_SHAPE_KINDS.has(item.kind)) return (
      <svg width={size} height={size} viewBox={`0 0 ${VB} ${VB}`} aria-hidden>
        {compositeOuterKind(item.kind) === 'circle' ? <circle cx={VB / 2} cy={VB / 2} r={VB / 2} fill="#C4D1C6" /> : <rect width={VB} height={VB} fill="#C4D1C6" />}
        <path d={innerD} transform={tf(compositeInnerDefault(item.kind) / 100, innerKind === 'heart' ? 0.01 : 0)} fill="#fff" />
      </svg>
    );
    if (CUTOUT_SHAPE_KINDS.has(item.kind)) return (
      <svg width={size} height={size} viewBox={`0 0 ${VB} ${VB}`} aria-hidden>
        <defs><mask id={maskId}><rect width={VB} height={VB} fill="#fff" /><path d={innerD} transform={tf(compositeInnerDefault(item.kind) / 100, innerKind === 'heart' ? 0.01 : 0)} fill="#000" /></mask></defs>
        {compositeOuterKind(item.kind) === 'circle'
          ? <circle cx={VB / 2} cy={VB / 2} r={VB / 2} fill="currentColor" mask={`url(#${maskId})`} />
          : <rect width={VB} height={VB} fill="currentColor" mask={`url(#${maskId})`} />}
      </svg>
    );
    return (
      <svg width={size} height={size} viewBox={`-1 -1 ${VB + 2} ${VB + 2}`}
        style={{ overflow: 'visible', display: 'block' }} aria-hidden>
        <path d={innerD} transform={tf(0.52, innerKind === 'star' ? 0.018 : 0)} fill="currentColor" />
        <path d={innerD} transform={tf(0.93)} fill="none" stroke="currentColor"
          strokeWidth={0.58} vectorEffect="non-scaling-stroke"
          strokeLinejoin={innerKind === 'star' ? 'miter' : 'round'}
          strokeLinecap={innerKind === 'star' ? 'butt' : 'round'} />
      </svg>
    );
  }
  /* 有指定比例的（3:4、2:3… 那種邊框、橢圓）要照比例畫，
     不然按鈕上會全部變成正方形、看不出差別。 */
  const ratio = isLine ? 0 : ((item as any).glyphRatio ?? (item as any).ratio ?? 0);
  const bw = BOX;
  const bh = isLine ? 0 : (ratio ? BOX * ratio : BOX);
  // 圖標可以用自己的間距（斜線預設很密，圖標上元素少一點、高度跟其他線條一致）
  const src = shapePathD(stitchKindD(item.kind, (item as any).glyphGap), bw, bh);
  const solid = item.filled && (!isLine || GRID_DOT_KINDS.has(item.kind));

  const fit = SHAPE_FIT[item.kind] || [0, 0, 1, 1];
  // 內容的實際大小（線條的高度是 0，縮放只看寬度）
  const cw = fit[2] * bw, ch = fit[3] * bh;
  const k = (GLYPH_ZOOM[item.kind] || 1)
    * Math.min(cw > 0 ? BOX / cw : Infinity, ch > 0 ? BOX / ch : Infinity);
  // 先把內容的中心搬到原點、放大、再搬到 viewBox 的正中央
  const ccx = (fit[0] + fit[2] / 2) * bw;
  // 線條的路徑高度是 0（畫在 y=0 那一條），所以它的內容中心 y 就是 0
  const ccy = isLine ? 0 : (fit[1] + fit[3] / 2) * bh;
  /* 順序有講究：先把內容中心搬到原點 → 轉角度 → 縮放 → 搬到 viewBox 正中央。
     （SVG 的 transform 是由左往右套用到座標系上，所以寫起來剛好是反過來的。）
     轉角度要在「搬到原點之後」，不然斜線會繞著自己的端點轉，就歪掉了。 */
  const tf = `translate(${r3(VB / 2)} ${r3(VB / 2)}) scale(${r3(k)})`
    + (item.rot ? ` rotate(${item.rot})` : '')
    + ` translate(${r3(-ccx)} ${r3(-ccy)})`;

  if (item.kind === 'spinner') return (
    <svg width={size} height={size} viewBox={`0 0 ${VB} ${VB}`} aria-hidden>
      {radialParts('spinner').map((p, i) => <path key={i} d={radialPartD(p, VB / 2, VB / 2, VB / 2 - 1, VB / 2 - 1)} fill="currentColor" opacity={spinnerAlpha(i)} />)}
    </svg>
  );
  return (
    <svg width={size} height={size} viewBox={`0 0 ${VB} ${VB}`} style={{ overflow: 'visible' }} aria-hidden>
      {isBlurShape(item.kind) && (() => {
        /* 模糊類的小圖：不用 SVG 的 feGaussianBlur（Safari 捲到那裡才開始算，看起來像滑到哪才載到哪），
           改成一開始就用畫布糊好一張圖（快取），這裡當遮罩貼上 */
        const url = blurGlyphURL(item.kind, src, VB, k, item.rot || 0, ccx, ccy, VB * 0.3 * (5 + 0.18 * blurLookValue(item.kind)) / 100 * 0.62 * 2);
        return <><defs><mask id={`blurm-${maskId}`} maskUnits="userSpaceOnUse" x={-VB / 2} y={-VB / 2} width={VB * 2} height={VB * 2}>
          <image href={url} x={-VB / 2} y={-VB / 2} width={VB * 2} height={VB * 2} /></mask></defs>
          <rect x={-VB / 2} y={-VB / 2} width={VB * 2} height={VB * 2} fill="currentColor" mask={`url(#blurm-${maskId})`} /></>;
      })()}
      {!isBlurShape(item.kind) && <g transform={tf}>
        <path
          d={src}
          fill={solid ? 'currentColor' : 'none'}
          stroke={solid ? 'none' : 'currentColor'}
          strokeWidth={(item.kind === 'grid-plus' ? .7 : isGridGlyph ? 1.5 : (isLine ? 1.9 : 1.6)) / k}
          strokeLinecap="butt"
          strokeLinejoin={isLine ? 'round' : 'miter'}
        />
        {!solid && TRACK_SQUARE_KINDS.has(item.kind) && <path d={trackSquaresD(item.kind, bw, bh)} fill="currentColor" />}
      </g>}
    </svg>
  );
};

/**
 * iOS 的 range 在手指移動時可能一秒送出上百筆事件。受控 input 會等 React
 * 畫完整個預覽後才把圓點推到新位置，因此圖形愈複雜，滑桿本人反而愈卡。
 * 這顆讓瀏覽器原生滑塊先即時移動，預覽更新則合併成每個螢幕幀最後一筆；
 * 放手時一定同步送出最終值，不會漏掉最後一格。
 */
export const SmoothRange: React.FC<{
  value: number;
  min: number;
  max: number;
  step?: number;
  onValue: (value: number) => void;
  onInteractionChange?: (active: boolean) => void;
  className?: string;
  style?: React.CSSProperties;
}> = ({ value, min, max, step = 1, onValue, onInteractionChange, className = '', style }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const draggingRef = useRef(false);
  const pendingRef = useRef(value);
  const rafRef = useRef(0);
  const onValueRef = useRef(onValue);
  onValueRef.current = onValue;
  const onInteractionRef = useRef(onInteractionChange);
  onInteractionRef.current = onInteractionChange;

  useLayoutEffect(() => {
    if (!draggingRef.current && inputRef.current) inputRef.current.value = String(value);
  }, [value]);
  useEffect(() => () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); }, []);

  const queue = (next: number) => {
    pendingRef.current = next;
    if (rafRef.current) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0;
      onValueRef.current(pendingRef.current);
    });
  };
  const finish = () => {
    const wasDragging = draggingRef.current;
    draggingRef.current = false;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    // 上層的 pointer-up 攔截可能在這個處理之前就用舊的受控值重新 render。提交最後一次實際的輸入值，
    // 不是那個 DOM 值
    const next = pendingRef.current;
    pendingRef.current = next;
    onValueRef.current(next);
    // 拇指是連續移動的，最後停在送出去的（有級距的）值上
    if (inputRef.current) inputRef.current.value = String(next);
    // 最後一次輸入值送出後才結束草稿
    if (wasDragging) onInteractionRef.current?.(false);
  };
  return (
    <input
      ref={inputRef}
      type="range"
      /* 白點連續移動（step any），交給預覽的值照原本的 step 取整 ——
         20～30 格的滑桿（數量、描邊…）不再一格一格地跳。 */
      min={min} max={max} step="any"
      defaultValue={value}
      onPointerDown={() => {
        if (!draggingRef.current) onInteractionRef.current?.(true);
        draggingRef.current = true;
        pendingRef.current = snapToStep(Number(inputRef.current?.value ?? value), min, max, step);
      }}
      onInput={e => { const next = snapToStep(Number((e.currentTarget as HTMLInputElement).value), min, max, step); if (next !== pendingRef.current) queue(next); }}
      onPointerUp={finish}
      onPointerCancel={finish}
      onBlur={() => { if (draggingRef.current) finish(); }}
      className={className}
      style={style}
    />
  );
};

/* 「圖案」那幾顆借過來的圖形，按鈕上的小圖跟創意拼圖用同一份 —— 
   兩個工具的清單長得一樣，點下去加出來的也是同一顆。 */
/* --- 自製十字星圖標 ---
   同一條路徑兩種畫法：filled 就填滿、不填就描邊。
   （「新增圖形」實心那一排的第 11 顆是實心版，邊框那排是描邊版。） */
export const CrossStarIcon = ({ size = 20, strokeWidth = 1.5, filled = false }) => (
  <svg
    width={size} height={size} viewBox="0 0 24 24"
    fill={filled ? 'currentColor' : 'none'}
    stroke={filled ? 'none' : 'currentColor'}
    strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round"
  >
    {/* 跟畫面上真正畫出來的十字星（holeShapes.ts 的 drawShapePath 'cross-star'：
        直線四角星、內圈半徑 0.25）同一個形狀。按鈕上的樣子要跟生成出來的一樣，不能是弧形的；
        那個弧形的樣子現在是獨立的圖形 sparkle4。 */}
    <path d="M 12 2 L 13.768 10.232 L 22 12 L 13.768 13.768 L 12 22 L 10.232 13.768 L 2 12 L 10.232 10.232 Z" />
  </svg>
);

/** 圖案按鈕上用的線條小圖：直接拿 shapePathD 的路徑畫，所以跟生成出來的形狀一樣 */
export const ShapeLineIcon = ({ kind, size = 18, strokeWidth = 2 }: { kind: string; size?: number; strokeWidth?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
    <path d={kind === 'heart' ? unitShapeD(HEART_MAIN, 2, 2, 20, 20) : kind === 'heart-icon' ? unitShapeD(HEART_ICON, 2, 2, 20, 20)
      : kind === 'sparkle4' ? 'M 12 2 Q 12 12 2 12 Q 12 12 12 22 Q 12 12 22 12 Q 12 12 12 2 Z'
      : kind === 'hexstar' ? `M ${hexStarPoints(12, 12, 10, 10).map(p => p.map(n => Math.round(n * 100) / 100).join(' ')).join(' L ')} Z`
      : (() => { // 原本那顆愛心：路徑本身沒撐滿框，照 SHAPE_FIT 放大到 20px 置中
        const f = SHAPE_FIT['heart-classic'], k = 20 / Math.max(f[2], f[3]);
        return shapePathD('heart-classic', k, k); })()}
      transform={kind === 'heart-classic' ? (() => { const f = SHAPE_FIT['heart-classic'], k = 20 / Math.max(f[2], f[3]);
        return `translate(${12 - (f[0] + f[2] / 2) * k} ${12 - (f[1] + f[3] / 2) * k})`; })() : undefined} />
  </svg>
);
/** 虛線星芒、轉圈圈的圖案按鈕：實心小圖（線條版看不清楚） */
export const RadialIcon = ({ kind, size = 24 }: { kind: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
    {radialParts(kind).map((p, i) => <path key={i} d={radialPartD(p, 12, 12, 11, 11)} fill="currentColor" opacity={kind === 'spinner' ? spinnerAlpha(i) : 1} />)}
  </svg>
);

// --- 自製單線旋渦圖標 ---
export const VortexIcon = ({ size = 20, strokeWidth = 2.2 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round">
    <path d="M12 2.5a9.5 9.5 0 0 1 9.5 9.5 8.5 8.5 0 0 1-8.5 8.5 7.5 7.5 0 0 1-7.5-7.5 6.5 6.5 0 0 1 6.5-6.5 5.5 5.5 0 0 1 5.5 5.5 4.5 4.5 0 0 1-4.5 4.5 3.5 3.5 0 0 1-3.5-3.5 2.5 2.5 0 0 1 2.5-2.5 1.5 1.5 0 0 1 1.5 1.5" />
  </svg>
);
export const CenteredGlyphIcon: React.FC<{ s: string }> = ({ s }) => {
  const url = centeredGlyphIcon(s);
  if (!url) return <span className="font-bold font-sans leading-none inline-block whitespace-nowrap" style={{ fontSize: `${GLYPH_BTN[s]?.size ?? 18}px` }}>{GLYPH_HOLES[s]}</span>;
  return (
    <span aria-hidden style={{
      display: 'block', width: glyphIconBox(s), height: glyphIconBox(s), margin: (GLYPH_ICON_BOX - glyphIconBox(s)) / 2, backgroundColor: 'currentColor',
      WebkitMaskImage: `url(${url})`, maskImage: `url(${url})`,
      WebkitMaskSize: 'contain', maskSize: 'contain', WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat',
      WebkitMaskPosition: 'center', maskPosition: 'center',
    }} />
  );
};
export const HoleGlyph: React.FC<{ s: string; filled?: boolean }> = ({ s, filled }) => (
  <>
    {isVectorShape(s) && !ICON_IMAGES[s] ? <PathPatternIcon s={s} /> : s === 'circle' ? <Circle size={18} /> : s === 'square' ? <Square size={18} /> : s === 'cross-star' ? <CrossStarIcon size={filled ? 24 : 22} filled={filled} /> : PATTERN_LINE_ICON_KINDS.has(s) ? <ShapeLineIcon kind={s} /> : (s === 'burst-dash' || s === 'spinner') ? <RadialIcon kind={s} /> : s === 'star' ? <Star size={18} /> : s === 'love' ? <span className="text-xs font-black font-mono tracking-tighter leading-none">&lt;3</span> : s === 'love3' ? <span className="text-[10px] font-black font-mono tracking-tighter leading-none">&lt;333</span> : s === 'vortex' ? <VortexIcon size={18} /> : s === 'random-num' ? <span className="text-sm font-bold font-sans leading-none tracking-tight">(9)</span> : (ICON_IMAGES[s] || SHAPE_IMAGES[s]) ? (
                        /* 去背的圖：拿它當遮罩、底色用 currentColor，
                           顏色就跟旁邊那些圖示走同一條規則 ——
                           沒選中時是暗的（#555），選中才變白。
                           （不用 filter 硬染成白色，那樣會永遠亮著。） */
                        <span
                          aria-hidden
                          style={{
                            display: 'block',
                            /* 星芒是一束光，芒尖是淡的：跟其他圖示一樣 26px 看起來只剩一小點，給 1.4 倍大 */
                            width: s === 'abai' ? 29 : s.startsWith('sb-') ? 36 : 26,
                            height: (s === 'abai' ? 29 : s.startsWith('sb-') ? 36 : 26) / (ICON_IMAGES[s]?.ratio ?? holeImgRatio(s)),
                            ...(s.startsWith('sb-') ? { flexShrink: 0 } : {}),
                            backgroundColor: 'currentColor',
                            WebkitMaskImage: `url(${ICON_IMAGES[s]?.src ?? SHAPE_IMAGES[s]})`,
                            maskImage: `url(${ICON_IMAGES[s]?.src ?? SHAPE_IMAGES[s]})`,
                            WebkitMaskSize: 'contain',
                            maskSize: 'contain',
                            WebkitMaskRepeat: 'no-repeat',
                            maskRepeat: 'no-repeat',
                            WebkitMaskPosition: 'center',
                            maskPosition: 'center',
                          }}
                        />
                      ) : s.startsWith('music-') && GLYPH_HOLES[s] ? <CenteredGlyphIcon s={s} /> : GLYPH_HOLES[s] ? (
                        <span
                          className="font-bold font-sans leading-none inline-block whitespace-nowrap"
                          style={{
                            fontSize: `${GLYPH_BTN[s]?.size ?? 18}px`,
                            ...(s === "question" ? { fontFamily: "-apple-system, \"SF Pro Text\", \"Helvetica Neue\", sans-serif", fontWeight: 500 } : {}),
                            transform: (GLYPH_BTN[s]?.dx || GLYPH_BTN[s]?.dy)
                              ? `translate(${GLYPH_BTN[s]?.dx ?? 0}px, ${GLYPH_BTN[s]?.dy ?? 0}px)`
                              : undefined,
                          }}
                        >
                          {GLYPH_HOLES[s]}
                        </span>
                      ) : <Type size={18} />}
  </>
);

/* ── 新增符號 ──────────────────────────────────────────────────────────
   符號說到底就是一段文字，所以加進畫面之後就是一個文字圖層：一樣可以拖、
   可以縮放旋轉、可以點兩下直接在畫布上改字。差別只在可以調的東西比較少
   （顏色、大小、發光），那是 TextEditorPanel 的 symbol 模式在管。 */

/**
 * 一顆符號按鈕上的圖。
 *
 * 有些符號特別長（最長的接近一百個字），照原本的字級畫一定會戳出按鈕，
 * 所以量完真正需要的寬度之後，整串等比縮小塞進去。縮的是「畫出來的大小」
 * （transform），不是字級 —— 排版、組合附加符號（疊在前一個字上面的小點、
 * 小星星）的位置都不會跑掉，而且看到的一定是完整的一整串，不會被裁掉、
 * 也不會變成「…」。字型晚一點才載好時寬度會變，所以 fonts.ready 之後
 * 再量一次；按鈕本身寬度變了（轉向）也用 ResizeObserver 重量。
 */
export const SymbolGlyph: React.FC<{ text: string; base?: number; px?: number }> = ({ text, base = 15, px }) => {
  /* 不再為清單中的每一顆建立 state、ResizeObserver 與 fonts.ready 回呼。
     那套做法會讓幾百顆按鈕先用 fallback 畫一遍，再同時換字體與縮放一次，
     正是進頁面時「整片符號抖一下」與點擊延遲的來源。Canvas advance 是同步、
     有快取的純量測；第一次繪製前就已經得到最終尺寸。 */
  const displayText = symbolTextPresentation(text);
  const naturalWidth = measureSymbolAdvance(displayText, SYMBOL_FONT, base);
  /* 長符號縮放後仍需與整排按鈕兩側保持安全距離。 */
  const nw = Math.max(1, naturalWidth);
  /* 螢幕比 13 Pro 窄（例如 SE、mini）時，用畫面寬度再限制一次，長符號不會戳出按鈕 */
  /* px：排序網站上記錄下來的實際大小（見 SYMBOL_LAYOUT）—— 有的話就照它畫，跟網站上看到的一模一樣 */
  /* 一定塞得進按鈕：左右各保留約 22px，避免長字形貼住邊框。
     100cqw 是符號清單那一層的寬度（清單設了 container-type）—— App 和排序網站都一樣，
     所以兩邊縮的大小完全相同。本來就放得下的符號照原本的大小，一點都不變；
     只有比一整排還長的邊框類（以前會從左右凸出按鈕）才縮到剛好放進去。 */
  const fit = `calc((100cqw - 44px) * ${base / nw})`;
  const fontSize = px !== undefined
    ? `min(${px}px, ${fit})`
    : (nw > 200 ? `min(${base * Math.min(1, 332 / nw)}px, ${fit})` : base * Math.min(1, 332 / nw));
  return (
    <span
      className="inline-flex max-w-full items-center justify-center whitespace-pre text-center"
      style={{
        flexShrink: 0,
        fontFamily: fontStack(SYMBOL_FONT),
        fontSize,
        lineHeight: 1.9,
        minHeight: base * 1.9,
        overflow: 'visible',
      }}
    >
      {text === "\u22b9 \u08ea \u02d6\u0359\u0358\u0361\u2605" ? (() => {
        const [before, after] = displayText.split("\u08ea");
        return <>{before}<span style={{ display: 'inline-block', transform: 'translateX(-0.08em)' }}>{"\u08ea"}</span>{after}</>;
      })() : displayText}
    </span>
  );
};
export const LayoutEmptyPromptLayer: React.FC<{
  cells: { x: number; y: number; w: number; h: number }[];
  width:number;
  height:number;
  /** 縮放手勢中整組佈局用 transform 放大縮小的倍率（見 holdLayoutVisual）。提示要扣掉它，
      才會在手勢途中就是「放開後」該有的大小，不會等放開才突然變。 */
  visualK?: number;
}> = ({ cells, width, height, visualK = 1 }) => (
  <svg data-layout-empty-prompts="1" aria-hidden
    viewBox={`0 0 ${width} ${height}`}
    className="absolute inset-0 w-full h-full pointer-events-none z-[6]">
    {cells.map((cell,idx)=>{
      const fit=emptyPromptFit(cell.w,cell.h,visualK);
      /* 只有一個加號，正中心對準格子中心（使用者 12/28：不要文字、加號大一點） */
      return <g key={idx} data-layout-empty-prompt="1"
        data-cx={cell.x+cell.w/2} data-cy={cell.y+cell.h/2} data-w={cell.w} data-h={cell.h}
        transform={`translate(${cell.x+cell.w/2} ${cell.y+cell.h/2}) scale(${fit})`}
        fill="white" opacity=".2">
        <path data-layout-empty-plus="1" d="M-1.1-12H1.1V-1.1H12V1.1H1.1V12H-1.1V1.1H-12V-1.1H-1.1Z"/>
      </g>;
    })}
  </svg>
);

/**
 * 兩段式的顏色欄：平常只是一列（標題＋色號＋一小塊顏色），
 * 點一下才把色票攤開來 —— 這樣它可以跟滑桿並排，不會把版面撐開。
 * 兩個拼圖工具的描邊／發光／點點顏色都用這一顆，長相與操作完全一致。
 */
export const ColorPick: React.FC<{
  label: string;
  value: string;
  colors?: readonly string[];
  onPick: (c: string) => void;
  /** 有給就不再原地攤開色票，改成叫呼叫端切到獨立的顏色頁 */
  onOpen?: () => void;
  /** 只留最右邊那一顆色塊：不畫外框、不寫「顏色」、也不寫色號。
      跟滑桿並排時就是這一種 —— 左邊那個標題（發光／描邊）已經說明了它是誰的顏色，
      色號沒有人會去讀，而那張卡片本來吃掉了一半的寬度，滑桿只剩一半可以拖。 */
  compact?: boolean;
}> = ({ label, value, colors, onPick, onOpen, compact }) => {
  const [open, setOpen] = useState(false);
  if (compact) {
    return (
      <button
        type="button"
        title={label}
        aria-label={label}
        onClick={() => (onOpen ? onOpen() : setOpen(o => !o))}
        /* 垂直位置交給外層那一列的 items-center：色塊會自己對齊
           「標題那一行 ＋ 軌道」整塊的垂直中心，不必寫死任何位移，
           標題換行或滑桿高度改了也不會跑掉。 */
        className={`shrink-0 w-8 h-6 rounded-[4px] shadow-inner hover:border-white/40 transition-colors ${swatchEdge(value, 'border border-white/10')}`}
        style={{ backgroundColor: value }}
      />
    );
  }
  return (
    <div className="space-y-1.5">
      <div
        className="h-[38px] flex items-center justify-between bg-[#111] px-3 border border-[#222] rounded-[8px] cursor-pointer hover:bg-[#151515] transition-colors"
        onClick={() => (onOpen ? onOpen() : setOpen(o => !o))}
      >
        <span className="text-[10px] font-bold text-[#888] shrink-0">{label}</span>
        <div className="flex items-center gap-2 shrink-0">
          <div className={`w-5 h-4 rounded-[4px] shadow-inner ${swatchEdge(value, 'border border-white/10')}`} style={{ backgroundColor: value }} />
        </div>
      </div>
      {open && !onOpen && (
        <div className="animate-in fade-in duration-150">
          {swatchStrip(value, colors || SOFT_COLORS, c => onPick(c), true)}
        </div>
      )}
    </div>
  );
};

/** 文字編輯頁：選中文字時從下面冒出來的一大塊（會蓋住一部分預覽，換來夠大、好操作的編輯空間）。
    右上角的 ✓ 收起：先往下滑出去，再交給 onDone（取消選中）。兩個拼圖共用。 */
export const TextEditSheet: React.FC<{ onDone: () => void; children: React.ReactNode }> = ({ onDone, children }) => {
  const [closing, setClosing] = useState(false);
  /* 進場跟退場同一種動作、同樣 220ms：一開始在螢幕外（往下推 100%），下一格才滑上來 */
  const [shown, setShown] = useState(false);
  useEffect(() => { const r = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true))); return () => cancelAnimationFrame(r); }, []);
  const close = () => { if (closing) return; setClosing(true); window.setTimeout(onDone, 220); };
  return createPortal(
    <div data-text-sheet
      className="fixed inset-x-0 bottom-0 z-[90] flex flex-col bg-[#0b0b0b] rounded-t-[18px] border-t border-white/10 shadow-[0_-12px_32px_rgba(0,0,0,0.55)]"
      style={{ height: 'min(43dvh, 400px)',
        transform: closing || !shown ? 'translateY(100%)' : 'translateY(0)',
        transition: `transform 220ms ${closing ? 'cubic-bezier(0.4, 0, 1, 1)' : 'cubic-bezier(0, 0, 0.2, 1)'}` }}
      onPointerDown={e => e.stopPropagation()}>
      <div className="shrink-0 h-12 flex items-center justify-end pl-5 pr-3">
        <button aria-label="完成" onClick={close}
          className="w-9 h-9 rounded-full flex items-center justify-center text-white active:scale-90 transition-transform">
          <Check size={22} strokeWidth={2.4} />
        </button>
      </div>
      {/* 內容一路捲到螢幕最下面（不在底部留一條黑邊）；最後一排下面再留出 iPhone 橫條的高度 */}
      <div className="flex-1 min-h-0 px-3 [&_[data-text-editor-scroll]]:pb-[env(safe-area-inset-bottom)]">{children}</div>
    </div>,
    document.body,
  );
};
export const useImgIsAlpha = (src: string | undefined, hint?: boolean | null): boolean | null => {
  const [, bump] = useState(0);
  if (src && typeof hint === 'boolean' && !alphaBySrc.has(src)) alphaBySrc.set(src, hint);
  const now = !src ? false : typeof hint === 'boolean' ? hint : alphaNow(src);
  useEffect(() => {
    if (!src || now !== null) return;
    let alive = true;
    const im = new Image();
    im.onload = () => { void (im.decode ? im.decode() : Promise.resolve()).catch(() => {}).then(() => { alphaBySrc.set(src, sourceHasAlpha(im)); if (alive) bump(v => v + 1); }); };
    im.onerror = () => { alphaBySrc.set(src, false); if (alive) bump(v => v + 1); };
    im.src = src;
    return () => { alive = false; };
  }, [src, now]);
  return now;
};

export const ColorPickerEmbedded: React.FC<ColorPickerProps> = ({ color, onChange, onClose, headerLeft, colors }) => {
  const [hsv, setHsv] = useState(() => hexToHsv(color));
  const [hexInput, setHexInput] = useState(color);

  /* 拖色相／飽和度／明度時，白點只看自己的狀態，顏色一幀交給編輯器一次 ——
     如果每動一下就讓整個編輯器重畫一次，白點要等它畫完才前進。
     編輯器晚一幀回傳的舊顏色不能把白點拉回去：自己送出去的顏色一律略過。 */
  const colorFrame = useRef(0), colorPending = useRef<string | null>(null), sentColors = useRef<string[]>([]);
  const onChangeRef = useRef(onChange); onChangeRef.current = onChange;
  const queueColor = (hex: string) => {
    sentColors.current = [...sentColors.current.slice(-7), hex.toUpperCase()];
    colorPending.current = hex;
    if (!colorFrame.current) colorFrame.current = requestAnimationFrame(() => {
      colorFrame.current = 0; const h = colorPending.current; colorPending.current = null; if (h) onChangeRef.current(h);
    });
  };
  useEffect(() => () => { if (colorFrame.current) { cancelAnimationFrame(colorFrame.current); const h = colorPending.current; if (h) onChangeRef.current(h); } }, []);

  useEffect(() => { 
    if (sentColors.current.includes(color.toUpperCase())) return;
    setHexInput((prev) => {
      if (color.toUpperCase() !== prev.toUpperCase()) {
        setHsv(hexToHsv(color));
        return color.toUpperCase();
      }
      return prev;
    });
  }, [color]);

  const handleHsvChange = (key: string, val: string) => {
    const newHsv = { ...hsv, [key]: Number(val) };
    setHsv(newHsv as any);
    const newHex = hsvToHex(newHsv.h, newHsv.s, newHsv.v);
    setHexInput(newHex);
    queueColor(newHex);
  };

  // 跟發光同一條漸層，明度提到 90%；第一顆是純白
  const PRESETS = colors || [...DEFAULT_COLORS];

  return (
    <div className="h-full flex flex-col animate-in fade-in slide-in-from-bottom-2 duration-300">
      {headerLeft && (
        <div className="h-[38px] flex items-center gap-1 px-0.5 shrink-0">
          {headerLeft}
        </div>
      )}
      <div className="flex items-center gap-2 mb-3">
        {/* 韓系拼貼常用色：一點就換。
            內距是留給選取外框的，否則第一顆與外框上緣會被捲動容器裁掉。 */}
        <div className="flex-1 flex items-center gap-2 overflow-x-auto no-scrollbar min-w-0 px-0.5 py-0.5">
          {/* 第一顆固定是自訂顏色 */}
          <CustomColorButton
            value={/^#[0-9A-F]{6}$/i.test(hexInput) ? hexInput : color}
            onPick={c => { setHsv(hexToHsv(c)); setHexInput(c.toUpperCase()); onChange(c); }}
          />
          {PRESETS.map(c => {
            const active = c.toUpperCase() === (color || '').toUpperCase();
            return (
              <button
                key={c}
                onClick={() => { setHsv(hexToHsv(c)); setHexInput(c.toUpperCase()); onChange(c); }}
                title={c}
                className={`shrink-0 w-8 h-8 rounded-[7px] transition-all active:scale-90 ${
                  active ? 'border-2 border-white' : swatchEdge(c, 'border border-white/20')
                }`}
                style={{ backgroundColor: c }}
              />
            );
          })}
        </div>
      </div>
      
      <div className="flex-1 flex flex-col space-y-3">
        <div className="space-y-3">
          <div className="flex flex-col gap-1.5">
            <div className="flex justify-between items-center text-[9px] font-bold text-[#666] tracking-tighter uppercase">
              <span>色相</span>
              <span className="text-white/40">{Math.round(hsv.h)}°</span>
            </div>
            <div className="slider-wrap" style={{ height: 6 }}><input type="range" min="0" max="360" value={hsv.h} onInput={e => handleHsvChange('h', (e.target as HTMLInputElement).value)} className="designer-color-slider w-full" style={{ ['--bar' as any]: 'linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)' }} /></div>
          </div>
          <div className="grid grid-cols-2 gap-x-7 gap-y-4">
            <div className="flex flex-col gap-1.5">
              <div className="flex justify-between items-center text-[9px] font-bold text-[#666] tracking-tighter uppercase">
                <span>飽和度</span>
                <span className="text-white/40">{Math.round(hsv.s)}%</span>
              </div>
              <div className="slider-wrap" style={{ height: 6 }}><input type="range" min="0" max="100" value={hsv.s} onInput={e => handleHsvChange('s', (e.target as HTMLInputElement).value)} className="designer-color-slider w-full" style={{ ['--bar' as any]: `linear-gradient(to right, #808080, ${hsvToHex(hsv.h, 100, 100)})` }} /></div>
            </div>
            <div className="flex flex-col gap-1.5">
              <div className="flex justify-between items-center text-[9px] font-bold text-[#666] tracking-tighter uppercase">
                <span>明度</span>
                <span className="text-white/40">{Math.round(hsv.v)}%</span>
              </div>
              <div className="slider-wrap" style={{ height: 6 }}><input type="range" min="0" max="100" value={hsv.v} onInput={e => handleHsvChange('v', (e.target as HTMLInputElement).value)} className="designer-color-slider w-full" style={{ ['--bar' as any]: `linear-gradient(to right, #000, ${hsvToHex(hsv.h, hsv.s, 100)})` }} /></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/**
 * 「形狀」那一顆的圖標。
 *
 * 固定長這樣，不跟著目前選的形狀變 —— 分類鈕要一直是同一張臉，
 * 變來變去反而認不出來（要知道現在選了哪一個，點進去那一排就看得到）。
 * 一個方框疊一個圓，是「形狀」最好認的畫法；空心跟裡面那排一致。
 */
export const ImgShapeIcon: React.FC<{ size?: number }> = ({ size = 19 }) => (
  /* 方形、圓形與三角形用清楚的留白分隔，直覺表達「選擇形狀」。
     三個封閉輪廓合併成一次 SVG 描邊，透明狀態也不會在接點疊白。 */
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth={1.35}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M3.5 3.5h6.25v6.25H3.5z M20.5 6.625a3.125 3.125 0 1 1-6.25 0 3.125 3.125 0 1 1 6.25 0 M3.5 20.5h7l-3.5-6z" />
  </svg>
);

export interface FloatingImageComponentProps {
  /** 動畫頁：只能點選，不能拖動、縮放、旋轉、擠壓 */
  motionLock?: boolean;
  scene?: ClassicVectorScene;
  sceneMotionFrame?: (image: FloatingImage, index: number) => ObjectMotionFrame | null;
  image: FloatingImage;
  isSelected: boolean;
  /** 第二段選取：選中的是「形狀」而不是整張圖片（外框改成貼著形狀、角球收起來） */
  shapeSelected?: boolean;
  /** 滑鼠按在這張圖上（觸控走畫布層級那條，不會叫這支）。座標交給外面判斷在不在形狀裡 */
  onShapeTap?: (clientX: number, clientY: number) => void;
  onSelect: () => void;
  onChange: (updated: Partial<FloatingImage>) => void;
  onDelete: () => void;
  pagesContainerRef: React.RefObject<HTMLDivElement | null>;
  /** 畫布目前真正套用的縮放倍率（使用者雙指縮放預覽用的那個）。
      手指走的是螢幕像素、物件的座標是未縮放的內容單位，兩者要靠它換算。 */
  canvasKRef?: React.RefObject<number>;
  /** 已提交的預覽倍率；只用來在縮放手勢結束後重建高清 Canvas backing store。 */
  canvasScale?: number;
  hasActiveGuidelines?: boolean;
  onDragStart?: () => void;
  onDragMove?: (rawX: number, rawY: number) => void;
  onDragEnd?: () => void;
  /** 拉角落、拉四邊：請原生接手；taken＝原生答應了 */
  onGrip?: (grip: Record<string, unknown>, taken: () => void) => void;
  onScaleStart?: () => void;
  onScaleMove?: (
    newX: number,
    newY: number,
    newScale: number,
    corner?: 'tl' | 'tr' | 'bl' | 'br',
    pivotContainerX?: number,
    pivotContainerY?: number,
    K_x?: number,
    K_y?: number,
    oppositeLocalX?: number,
    oppositeLocalY?: number
  ) => void;
  /** 四邊擠壓的候選幾何；外層負責吸附並回寫，固定對邊的基準一併傳出。 */
  onStretchMove?: (
    next: Partial<FloatingImage>,
    side: 't' | 'r' | 'b' | 'l',
    base: { x: number; y: number; width: number; height: number; rotationRad: number }
  ) => void;
  onScaleEnd?: () => void;
  isSwapTarget?: boolean;
  isSwapSource?: boolean;
  stackIndex?: number;
  onLayerAction?: (action: 'up' | 'down' | 'delete' | 'copy' | 'edit') => void;
  canLayerUp?: boolean;
  canLayerDown?: boolean;
  /** 下方空間不夠時把工具列翻到物件上方 */
  toolbarAbove?: boolean;
  /** 文字圖層自動貼合寬度時的上限（未縮放像素） */
  maxTextWidth?: number;
  /** 固定向量畫布需要的頁面高度（與 maxTextWidth 同為內容座標）。 */
  canvasHeight?: number;
  /** 直接在畫布上打字：選中後再點一次就進入這個狀態 */
  isTextEditing?: boolean;
  onTextEditEnd?: () => void;
  /** 雙指縮放／旋轉進行中：工具列先收起來 */
  hideToolbar?: boolean;
  /** 文字／符號／圖形正在雙指縮放：改用固定畫布、逐幀重畫內容。 */
  gestureRendering?: boolean;
  /** 遮罩：這段手勢期間它底下的東西不會變（沿用同一張底圖） */
  backdropFrozen?: boolean;
  /** 編輯滑桿正在拖動：即時預覽維持螢幕級高清，放手才建立最終超取樣快照。 */
  liveTuning?: boolean;
  /** 正在拖形狀的滑桿：選取框、四角圓球、工具列全部收起來，邊緣的效果才看得清楚 */
  hideChrome?: boolean;
  /** 濾鏡載完會 +1，用來讓已經套用濾鏡的圖層重畫 */
  lutRevision?: number;
  /** 沒有選取任何東西時交回 pan-x，橫向捲動就由瀏覽器處理，手感跟空白處一致 */
  touchMode?: 'none' | 'pan-x';
  /**
   * 排頁面拖曳中，這一層要跟著自己那一頁一起移動（順便跟著那一頁整組縮小）。
   * live = 正在被手指拖的那一頁（不加動畫），其餘是讓開的頁面（200ms 滑過去）。
   */
  dragShift?: { tx: number; ty: number; s: number; live: boolean; /** 每一格都給準確位置（刪頁滑動），不再另外緩動 */ exact?: boolean } | null;
  sortPage?: { index: number; width: number; height: number; totalWidth: number; clipLeft: number; clipContents: boolean } | null;
  onSwapTouchStart?: (e: React.TouchEvent) => void;
  onSwapTouchMove?: (e: React.TouchEvent) => void;
  onSwapTouchEnd?: (e: React.TouchEvent) => void;
  /**
   * 選取框、四角圓球、工具列要改掛到這一層去畫。
   * 這一層是「頁面容器的兄弟」，不在那個 overflow-hidden 底下，
   * 所以物件被拖出畫布邊緣時，框跟按鈕不會被邊緣的黑色切掉 ——
   * 但物件本身仍然留在原本會被裁切的那一層，超出畫布的部分照樣看不到。
   * 拿不到這一層時就退回原本的畫法（掛在自己身上），行為完全不變。
   */
  chromeLayer?: HTMLElement | null;
  /** 動畫頁當下這一格；選中框不吃這個變形，避免跟著動畫跳動。 */
  motionFrame?: ObjectMotionFrame | null;
  /** 動畫頁只允許點選目標，不允許移動、縮放、旋轉或換位。 */
  motionPickOnly?: boolean;
  /** 切換動畫目標時短暫顯示的虛線提示框。 */
  motionTargetFlash?: number | null;
  /** 經典動畫頁暫停時，同步暫停可見的影片節點。 */
  videoPaused?: boolean;
}

/** 把一張算好的裝飾畫布擺到「比影片框大 pad 一圈」的位置 */
export const DecoCanvas: React.FC<{ cv: HTMLCanvasElement; pad: number; w: number; h: number }> = ({ cv, pad, w, h }) => {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = host.current;
    if (!el) return;
    cv.style.width = '100%';
    cv.style.height = '100%';
    cv.style.display = 'block';
    el.appendChild(cv);
    return () => { try { el.removeChild(cv); } catch { /* 已經不在了 */ } };
  }, [cv]);
  return (
    <div
      ref={host}
      style={{
        position: 'absolute', left: `${-pad}px`, top: `${-pad}px`,
        width: `${w + pad * 2}px`, height: `${h + pad * 2}px`, pointerEvents: 'none',
      }}
    />
  );
};

/**
 * 影片的顏色鏈（濾鏡／調節）交給 GPU。
 *
 * 每來一格新影格就上一次材質、查一次烤好的 33³ 色表、畫在自己的畫布上，
 * 那張畫布**直接掛在版面上讓瀏覽器合成** —— 全程沒有任何一次回讀。
 *
 * 用 requestVideoFrameCallback 而不是 rAF：它是「真的有新影格才叫我」，
 * 所以 25fps 的素材就畫 25 次，不會為了同一格畫兩遍。
 * 舊 Safari 沒有這支就退回 rAF，行為一樣，只是會多畫幾次。
 *
 * （這一段本來直接寫在 FloatingImageComponent 裡面，內容一行都沒有改，
 *   只是拉出來變成一支具名的 hook，讀起來清楚一點。）
 */
export const useVideoFxGl = (
  videoRef: React.MutableRefObject<HTMLVideoElement | null>,
  fx: any, lutRevision: number, boxW: number, boxH: number, dpr: number,
  want: boolean,
) => {
  const glRef = useRef<VideoGl | null>(null);
  const glFxKeyRef = useRef('');
  /** 特效那一串自己的鍵（跟顏色分開） */
  const glFxOnlyKeyRef = useRef('');
  /** 上一次換數值的時間 —— 手停下來之後才補完整的那顆表 */
  const fxChangedAtRef = useRef(0);
  /** 現在手上這顆是不是「拖曳用的粗表」 */
  const fxCoarseRef = useRef(false);
  const glLiveRef = useRef(false);
  /** 連續畫成功幾格了 —— 要滿三格才讓畫布顯形（見下面的說明） */
  const glReadyRef = useRef(0);
  const [glDead, setGlDead] = useState(false);
  const [glLive, setGlLive] = useState(false);
  const [glCanvas, setGlCanvas] = useState<HTMLCanvasElement | null>(null);
  const on = want && !glDead;
  /* fx 是個物件，每次 render 都是新的一份 —— 直接放進相依陣列的話，
     這支 effect 每一次 render 都會被拆掉重建，而重建會立刻再跑一次 step()。
     拖滑桿時 React 一秒 render 六十次，於是烤表也跟著變成一秒六十次。
     改成只認「內容有沒有變」的字串，值本身用 ref 拿最新的。 */
  const fxKey = JSON.stringify(fx || null);
  const fxRef = useRef(fx);
  fxRef.current = fx;
  /* 效果被清光時把旗子放掉：下次再套效果，底下的 <video> 要能先頂著，
     不然會有一格空白。 */
  if (!want && glLiveRef.current) glLiveRef.current = false;
  /* 這一層收掉時把 GL 上下文一起收掉。不收的話每個影片圖層都佔著一個，
     瀏覽器對同時存在的 WebGL 上下文數量是有上限的（超過就整批被收走）。 */
  useEffect(() => () => { glRef.current?.dispose(); glRef.current = null; }, []);
  useEffect(() => {
    if (!on) {
      glReadyRef.current = 0;
      if (glLiveRef.current) { glLiveRef.current = false; setGlLive(false); }
      return;
    }
    const v = videoRef.current;
    if (!v) return;
    let gl = glRef.current;
    if (!gl) {
      gl = VideoGl.create();
      if (!gl) { setGlDead(true); return; }
      glRef.current = gl;
      glFxKeyRef.current = '';
      setGlCanvas(gl.canvas);
    }
    let live = true;
    let handle = 0;
    const anyV = v as any;
    const useRvfc = typeof anyV.requestVideoFrameCallback === 'function';
    const step = () => {
      if (!live || !gl) return;
      if (gl.lost) { setGlDead(true); return; }
      /* ── 查色表只在「換濾鏡／動滑桿」時重烤，跟影格數無關 ──────────────
         但「動滑桿」時每一格都會換一次數值，而烤一顆 33³ 的表在手機等級的
         CPU 上要 8～11 毫秒（強度不是 100 時要烤兩顆，×2）——
         一秒 30 格就吃掉三分之一條主執行緒，那正是「影片的調整滑桿很卡」。

         改成兩段：手指在動的時候烤 17³（只要十分之一的成本，肉眼看不出差別），
         停下來 180 毫秒之後再補一顆完整的 33³。
         所以「拖的時候順、放手之後精準」，而匯出永遠走的是另一條完整的路。 */
      const cur = fxRef.current;
      /* 只認「顏色」那幾個欄位。不拿整包 fx 當鍵，不然拖特效強度、圓角、
         羽化這些跟顏色無關的滑桿時，每一格也會重烤一顆表（白花 8～11 毫秒）。 */
      const key = `${colorKeyOf(cur)}|${lutRevision}`;
      const now = performance.now();
      if (key !== glFxKeyRef.current) {
        glFxKeyRef.current = key;
        fxChangedAtRef.current = now;
        fxCoarseRef.current = true;
        gl.setLut(bakePhotoFxLut(cur, 17));
        /* 特效（朦朧／動態模糊／VHS／馬賽克…）：它們不是顏色，塞不進查色表，
           所以另外交給 videoGl 的特效鏈跑（跟照片同一份著色器）。 */
      }
      /* 特效那一串跟顏色是兩回事，各自認自己的鍵 */
      const fk = JSON.stringify(cur || null);
      if (fk !== glFxOnlyKeyRef.current) {
        glFxOnlyKeyRef.current = fk;
        gl.setFx(cur, getNoisePattern());
      }
      if (fxCoarseRef.current && now - fxChangedAtRef.current > 180) {
        fxCoarseRef.current = false;
        gl.setLut(bakePhotoFxLut(cur, 33));
      }
      /* 畫出來的大小＝畫面上真正的實體像素。裁切過的話，版面是把「整格」
         放大之後再用 overflow 切，所以這裡要照那個放大後的尺寸開。
         幾何完全交給 VideoLayer 既有的那份 CSS（geoCssBox），這裡只管像素。 */
      /* 尺寸**只能**問「這張畫布真正被擺在哪個框裡」。
         量不到時不退回 boxW/boxH（圖層框）—— 裁切過的圖層，那兩個數字
         跟畫布實際被拉伸到的大小長寬比是不一樣的，畫出來就被壓扁。
         而「量不到」是真的會發生：把濾鏡切回原始時這張畫布會被拔下來，
         下次再套濾鏡的那一格它還沒被掛回去，parentElement 就是 null。
         量不到就這一格不畫（底下的 <video> 還在頂著，畫面照常）。 */
      const el = gl.canvas.parentElement;
      const cw = el ? el.clientWidth : 0;
      const ch = el ? el.clientHeight : 0;
      if (cw > 0 && ch > 0) {
        const { w, h, over } = filmFxSize(v, cw, ch, dpr);   // 螢幕需要多少就畫多少：縮很小時不再交給系統一次縮很多倍（鋸齒）
        /* 「畫出來了沒」要**每一格**都跟著走，不是只認第一次成功。
           特效剛打開的那幾格著色器還在編、材質還沒配好，drawFrame 會回 false
           而畫布是被清空的 —— 這時候一定要讓底下的 <video> 回來頂著，
           不然那一格看到的是背景色（黑底就是閃黑）。

           「顯形」還要多等兩格。畫布是新長出來的一層，合成器第一次
           把它排進畫面時那一格是黑的（實測：第一次套特效必定黑一格，
           第二次以後完全不會 —— 因為那時候這一層早就在了）。
           讓它先在**看不見**的狀態下被畫上兩三格，合成器把這一層準備好之後
           才顯形，那一格黑就發生在沒人看得到的時候。
           反過來一失敗就立刻收回去，不必等。 */
        const ok = gl.drawFrame(v, w, h, over);
        if (!ok) {
          glReadyRef.current = 0;
          if (glLiveRef.current) { glLiveRef.current = false; setGlLive(false); }
        } else {
          if (glReadyRef.current < 3) glReadyRef.current++;
          const to = filmSink(v), shot = to && gl.read(); if (to && shot) to({ ...shot, flip: true });
          const show = glReadyRef.current >= 3;
          if (show !== glLiveRef.current) { glLiveRef.current = show; setGlLive(show); }
        }
        handle = useRvfc && !videoStill.has(v) ? anyV.requestVideoFrameCallback(step) : requestAnimationFrame(step);
        return;
      }
      /* 還沒掛上去：用 rAF 再問一次（不能用 rVFC —— 影片停著就永遠等不到下一格） */
      handle = requestAnimationFrame(step);
    };
    step();
    const offAgain = onFilmAgain(v, () => { if (!live || !gl || gl.lost) return; const to = filmSink(v), el = gl.canvas.parentElement; if (!to || !el?.clientWidth) return; const q = filmFxSize(v, el.clientWidth, el.clientHeight, dpr), shot = gl.drawFrame(v, q.w, q.h, q.over) ? gl.read() : null; if (shot) to({ ...shot, flip: true }); });
    return () => {
      live = false; offAgain();
      try {
        if (useRvfc) anyV.cancelVideoFrameCallback?.(handle);
        else cancelAnimationFrame(handle);
      } catch { /* 收不掉就算了 */ }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  // The frame loop reads its mounted host size itself. Object pinch only changes
  // geometry; restarting the decoder callback on every scale sample drops frames.
  }, [on, fxKey, lutRevision, dpr, videoRef]);
  return { glCanvas: on ? glCanvas : null, glLive, glDead };
};

/** 把一張「不是 React 生的」畫布掛進版面裡，樣式照給。 */
export const GlCanvasHost: React.FC<{ canvas: HTMLCanvasElement; style: React.CSSProperties }> = ({ canvas, style }) => {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const h = host.current;
    if (!h) return;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    h.appendChild(canvas);
    return () => { try { h.removeChild(canvas); } catch { /* 已經不在了 */ } };
  }, [canvas]);
  return <div ref={host} style={style} />;
};

/** 佈局的間距／圓角滑桿。格子全都有照片時，畫面上看得到的只有佈局那張照片畫布（格子本身是透明的觸控範圍），
 *  所以拖動中直接把值交給那張畫布重畫（layoutGeomPreviews），整個編輯器不必每一格重新渲染；
 *  旁邊的數字由這個小元件自己更新。放開才寫回佈局（一次）。有空格子時空格子的外觀要跟著變，照舊每一格寫回。 */
export function LayoutGeomSlider({ label, field, min, max, value, previewId, live, onStart, onValue }: {
  label: string; field: 'gap' | 'radius'; min: number; max: number; value: number; previewId?: string;
  live: boolean; onStart: () => void; onValue: (v: number) => void;
}) {
  const [shown, setShown] = useState(value);
  const last = useRef(value), started = useRef(false);
  useEffect(() => { setShown(value); last.current = value; }, [value]);
  return (
    <div className="space-y-1.5">
      <div className="flex justify-between text-[11px] font-bold text-white/70">
        <span>{label}</span>
        <span className="font-mono text-white">{shown}px</span>
      </div>
      <LiveRange ariaLabel={label} min={min} max={max} step={1} value={value}
        onValue={v => {
          if (!started.current) { started.current = true; onStart(); }
          last.current = v; setShown(v);
          const preview = live && previewId ? layoutGeomPreviews.get(previewId) : undefined;
          if (preview) preview({ [field]: v });
          else onValue(v);
        }}
        onCommit={() => {
          started.current = false;
          if (live && previewId && layoutGeomPreviews.has(previewId)) onValue(last.current);
        }} />
    </div>
  );
}
export const PathPatternIcon: React.FC<{ s: string }> = ({ s }) => {
  const BOX = 26, FIT = PATH_PATTERN_ICON_FIT[s] ?? 16;
  const b = patternPathBounds(s, 100), side = Math.max(b.w, b.h, 1e-6) * BOX / FIT;
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  return (
    <svg aria-hidden width={BOX} height={BOX} viewBox={`${cx - side / 2} ${cy - side / 2} ${side} ${side}`} style={{ display: 'block' }}>
      {pathPatternIconParts(s).map((p, i) => <path key={i} d={p.d} fill="currentColor" opacity={p.alpha < 1 ? p.alpha : undefined} />)}
    </svg>
  );
};
