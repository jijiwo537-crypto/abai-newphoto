import { editorTurn } from '../utils/editorWarmup';
/* 從 components/GridLayoutTool.tsx 原封搬出的頂層純邏輯（R32 第三步，工具自動挑選：沒有畫面、沒有 React），原文一字不改 */
import { isFancyKind, fancyCanRandom, fancyHasParams, fancyPack, FANCY_PARAM, FANCY_SIZE_DEFAULT, fancyHasJit, fancyJitDefault } from '../utils/fancyShapes';
import { isScoreKind, scoreCanRandom } from '../utils/scoreShapes';
import { swatchEdge } from '../utils/swatch';
import { scoreRandomFeedback, CROSS_RANDOM_BTN } from '../utils/scoreFeedback';
import { BUBBLE_KINDS } from '../utils/bubbleShapes';
import React, { useState, useRef, useEffect, useLayoutEffect, useCallback, useMemo } from 'react';
import { TEXT_SHADOW_DEFAULTS } from '../utils/textDeco';
import { Bold, Italic, Underline } from 'lucide-react';
import { Icon } from './Icon';
import { isBlurShape, blurShapeDefault } from '../utils/blurShapes';
import { isBackdropMask } from '../utils/backdropMasks';
import { BackdropMaskControls } from './BackdropMaskControls';
import { FONT_PREVIEW_CELL } from '../utils/fontPreviewIndex';
import { isFontDownloaded, isFontDownloading, onFontStoreChange } from '../utils/fontStore';
import { preloadHanConvert, convertForFontSync, convertForFont } from '../utils/hanConvert';
import { FONTS, FONT_CATEGORIES, FONT_SAMPLE, FontCategory, DEFAULT_FONT, SYMBOL_FONT, ensureFont, ensureItalic, knownItalic, fontStack, prepareFontSample, downloadFontFully } from '../utils/fonts';
import { markDirectSource } from '../utils/photoFx';
import { awaitPhotoIdle } from '../utils/photoInteractionIdle';
import { DEFAULT_COLORS, STROKE_COLORS } from '../utils/colorPalettes';
import { SYMBOLS, SYMBOL_LAYOUT } from '../utils/symbols';
import { measureSymbolAdvance, clearSymbolInkCache, symbolTextPresentation } from '../utils/symbolGeometry';
import { GLYPH_HOLES, glowAmount, SHAPE_TEX_COLOR, texOf, glintDefaultGlow, clefSizeToUi, clefSizeFromUi, patternPathBounds, isClefTex, CLEF_TEX_DEFAULTS, CLEF_STRIPE_MAX, CLEF_STRIPE_MIN, clefGapToUi, clefGapFromUi, clefStripeToUi, clefStripeFromUi } from '../utils/holeShapes';
import { ICON_IMAGES } from '../utils/shapeImages';
import { VECTOR_SHAPES } from '../utils/vectorShapes';
import { STAR_BURSTS } from '../utils/starBursts';
import { STITCH_LINE_KINDS, stitchGapDefault, shapePathD } from '../utils/shapePaths';
import { isFrameShape, frameRangeDefault, FRAME_ITEMS, frameIconURL, FRAME_SLIDERS, isScatterFrame, scatterAllNoGlow, polaroidResize } from '../utils/frameShapes';
import { isMistFrame, MIST_RANGE_DEFAULT, MIST_FEATHER_DEFAULT, MIST_ROUND_DEFAULT, MIST_TEX_SIZE_DEFAULT, MIST_TEX_GAP_DEFAULT, mistGapToUi, mistGapFromUi, mistRangeToUi, mistRangeFromUi, mistSizeToUi, mistSizeFromUi } from '../utils/mistFrame';
import { isStripeLikeTex, gingAngleUi, gingDirOf, GINGHAM_N_MAX, ginghamDefaultFor, polaGingFromUi, polaGingToUi, POLA_GING_DEFAULT, TEX_SWATCHES, STRIPE_DIRS, STRIPE_A, STRIPE_N_DEFAULT, STRIPE_N_MAX, isGridTex } from '../utils/pattern';
import { maskTextureSquashFromUi, maskTextureSquashToUi } from '../utils/maskTexture';
import { enablePreviewAudio, paintVideo, releasePreviewAudio, whenFirstFrame } from '../utils/videoSource';
import { filmSize, filmSink, onFilmAgain, filmPage, refilm, setFilmScale } from '../utils/filmFeed';
import { closeWhenGone } from '../utils/videoClose';
import { bindLoop, dropLoop, takeLoop, type LoopFile } from '../utils/videoLoop';
import { nativeFirstFrame, videoStill } from '../utils/videoFirstFrame';
import { hasPhotoFx } from '../utils/photoFx';
import { nativeFileOf } from '../utils/nativeBridge';
import { GeoParams, isGeoIdentity, geoCssBox } from '../utils/compose';
import { SPECIAL_LINE_KINDS, GRID_SHAPE_KINDS, GRID_DOT_KINDS, DUAL_COLOR_SHAPE_KINDS, CUTOUT_SHAPE_KINDS, compositeInnerDefault, DOUBLE_CONTOUR_SHAPE_KINDS, SHAPE_DEFAULT_COLOR, shapeSupportsFeather, isArrowShape, isOutlineShape, cornerR, isImgShaped, imgShapeXform } from '../utils/gridShapePaint';
import { TEXT_GLOW_MAX, GLOW_COLORS, SOFT_COLORS, TEXT_COLORS, SYMBOL_GLOW_MAX, LINE_GLOW_CAP, GRID_GLOW_CAP, shapeGlowToUi, shapeGlowFromUi } from '../utils/layoutGlow';
import { previewVideos } from '../utils/layoutMedia';
import { stitchWidthForGap, lineWFromUi, lineWToUi, shapeTexOptions, NO_TEXTURE_SHAPE_IDS, texKey, strokeCapOf, shapeHasNoDash, arrowShaftUi, arrowResize, shapePickerSections, PATH_PATTERN_ICONS, pathPatternIconParts, scatterShapeItems } from '../utils/layoutShapes';
import { clampImgZoom, imgShapePan, maskUrlCache, buildMaskUrl, maskWarmQueue } from '../utils/layoutImageShape';
import { classicSymbolPlacementCache, NEW_LAYOUT_SCALE, preDecodeIcon, centeredGlyphIcon, FONT_PREVIEW_ROW, spriteReady, prepareSprite, type TextTab, TEXT_LINE_HEIGHT, TEXT_ARRANGE, type FloatingImage, videoDeco } from '../utils/layoutLogic';
import { CustomColorButton, swatchStrip, ColorPickerPage, PolaroidFormatPicker, PolaroidPhotoControls, GapSlider, ScatterKindsPicker, SmoothRange, SymbolGlyph, ColorPick, DecoCanvas, GlCanvasHost } from './layoutParts.tsx';
/* 符號頁不能在打開後才開始下載字體。模組載入時就在背景把清單會用到的
   字形預熱；使用者點進頁面時，按鈕與新增物件便直接使用最終字身。 */
export let symbolFontDidSettle = typeof document === 'undefined';
export const symbolFontReady: Promise<void> = typeof document === 'undefined'
  ? Promise.resolve()
  : ensureFont(SYMBOL_FONT)
      .then(async () => {
        try {
          await document.fonts?.load(`400 32px "${SYMBOL_FONT}"`, SYMBOLS.join(''));
          await document.fonts?.ready;
          /* FontFaceSet ready 只代表字體檔可用，不代表 WebKit 已完成所有 fallback
             glyph 的 shaping。先在畫面外排一次完整符號表，再等兩個 layout frame；
             使用者點進選單時每顆按鈕便直接是最終字身與最終位置。 */
          const warm = document.createElement('span');
          warm.textContent = SYMBOLS.join('\n');
          Object.assign(warm.style, {
            position: 'fixed', left: '-100000px', top: '-100000px',
            visibility: 'hidden', whiteSpace: 'pre', fontFamily: fontStack(SYMBOL_FONT),
            fontSize: '32px', lineHeight: '1.9', contain: 'layout paint style',
          });
          document.body.appendChild(warm);
          warm.getBoundingClientRect();
          await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
          warm.getBoundingClientRect();
          warm.remove();
        } catch { /* 離線時穩定使用系統 fallback */ }
        clearSymbolInkCache();
        classicSymbolPlacementCache.clear();
      })
      .catch(() => {})
      .then(() => { symbolFontDidSettle = true; });

export let layoutSeq = 0;
export const makeLayout = (templateIndex: number, count: number, gap = 0, radius = 0) => ({
  id: `layout-${Date.now()}-${layoutSeq++}`,
  templateIndex,
  images: Array.from({ length: count }).map((_, i) => ({
    id: `empty-${Date.now()}-${layoutSeq}-${i}`,
    url: '', file: undefined, zoom: 1.0, offsetX: 0, offsetY: 0, rotation: 0,
  })),
  t: { x: 0, y: 0, scale: NEW_LAYOUT_SCALE },
  z: 0,
  gap,
  radius,
});
export let noTexKeys: Set<string> | null = null;
export const shapeTexDisabled = (kind?: string, filled?: boolean, hole?: string) => {
  if (isFancyKind(kind || '')) return true; // 花式排列不給紋理
  if (!NO_TEXTURE_SHAPE_IDS.length) return false;
  if (!noTexKeys) noTexKeys = new Set(shapePickerSections().flatMap(([, items]) => items as any[])
    .filter(it => NO_TEXTURE_SHAPE_IDS.includes(it.id)).map(it => texKey(it.kind, it.filled, it.hole)));
  return noTexKeys.has(texKey(kind, filled, hole));
};
/** 音樂符號的小圖要量字、畫圖、轉成圖片（幾十毫秒）—— 開場空檔先做好，點「新增圖形」時就不用等 */
export const warmGlyphIconsWhenIdle = () => {
  void (async () => {
    await new Promise(r => setTimeout(r, 1500));
    /* 第一次打開「新增圖形／新增符號」會卡一下：按鈕上的星芒小圖要逐像素畫（最花時間，排第一）、
       邊框的小圖要先畫一次（散落圖形還要先畫好幾顆圖形）、向量圖案的小圖要先量外框，
       全部擠在點下去的那一格。趁閒置先一顆一顆做好。 */
    for (const spec of STAR_BURSTS) { await awaitPhotoIdle(); void ICON_IMAGES[spec.id]; }
    // 圖片類的小圖先解碼（見 preDecodeIcon）
    for (const key of Object.keys(ICON_IMAGES)) { const v = ICON_IMAGES[key]; if (v?.src) preDecodeIcon(v.src); }
    for (const it of FRAME_ITEMS) { await awaitPhotoIdle(); try { frameIconURL(it.kind); } catch { /* 用到時再畫 */ } }
    for (const s of Object.keys(GLYPH_HOLES)) if (s.startsWith('music-')) { await awaitPhotoIdle(); centeredGlyphIcon(s); }
    // 新增符號：每一顆按鈕都要先量字寬；字型好了之後一批一批先量進快取
    await symbolFontReady;
    for (let i = 0; i < SYMBOLS.length; i += 40) {
      await awaitPhotoIdle();
      for (const sym of SYMBOLS.slice(i, i + 40)) measureSymbolAdvance(symbolTextPresentation(sym), SYMBOL_FONT, 15);
    }
    for (const s of new Set([...Object.keys(VECTOR_SHAPES), ...PATH_PATTERN_ICONS])) {
      await awaitPhotoIdle();
      try { patternPathBounds(s, 100); pathPatternIconParts(s); } catch { /* 用到時再算 */ }
    }
  })();
};
export let fontLabelMeasure: CanvasRenderingContext2D | null = null;
/* 一百七十幾個字體名稱的寬度：第一次打開文字頁現場量要 90ms（12/30 WebKit 實測）→ 量過就記著，而且先趁空檔量好 */
const fontLabelWidths = new Map<string, number>();
const fontLabelWidth = (family: string, label: string) => {
  const key = family + '|' + label; let w = fontLabelWidths.get(key);
  if (w === undefined) { const c = fontLabelMeasure || (fontLabelMeasure = document.createElement('canvas').getContext('2d')); if (!c) return 0; c.font = `700 9px ${family}`; w = c.measureText(label).width; fontLabelWidths.set(key, w); }
  return w;
};
let fontLabelsWarm = false;
export async function warmFontLabels() {
  if (fontLabelsWarm) return; fontLabelsWarm = true;
  const family = getComputedStyle(document.body).fontFamily;
  for (let i = 0; i < FONTS.length; i += 12) { await editorTurn(); for (const f of FONTS.slice(i, i + 12)) fontLabelWidth(family, f.label); }
}
/* React.memo：選字體、換分頁時只有狀態真的變了的那一兩顆重畫（不是一百多顆全部重畫） */
export const FontCard = React.memo<{
  font: { name: string; label: string; category: FontCategory };
  active: boolean;
  loading?: boolean;
  onPick: (name: string) => void;
}>(({ font, active, loading, onPick }) => {
  /* 範例字用「預先畫好的預覽圖」：跟 App 一起發佈，打開選單就已經是完整的樣子，不用等字體下載；
     每個字體都照它實際畫出來的範圍（墨水）統一成一樣的視覺高度、上下左右置中 ——
     不再有的大、有的小、整排偏上。真正選用時才下載那個字體（見 ensureFont）。 */
  const row = FONT_PREVIEW_ROW[font.category]?.get(font.name);
  const ref = useRef<HTMLButtonElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (row !== undefined) return;
    let alive = true;
    prepareFontSample(font).then(() => { if (alive) setReady(true); });
    return () => { alive = false; };
  }, [font.name, row]);
  const { w: PW, h: PH } = FONT_PREVIEW_CELL;
  const [spriteOk, setSpriteOk] = useState(() => spriteReady.has(font.category));
  useEffect(() => { if (row === undefined || spriteOk) return; let alive = true; void prepareSprite(font.category).then(() => { if (alive && spriteReady.has(font.category)) setSpriteOk(true); }); return () => { alive = false; }; }, [font.category, row, spriteOk]);
  /* 下載狀態：還沒下載＝下載圖示（跟字體名同一排）；下載中＝按鈕變暗＋轉圈；下載過＝之後都從本機讀 */
  const [, setStoreTick] = useState(0);
  useEffect(() => onFontStoreChange(() => setStoreTick(t => t + 1)), []);
  const builtin = font.name === DEFAULT_FONT;
  const busy = loading || (!builtin && isFontDownloading(font.name));
  const needDl = !builtin && !busy && !isFontDownloaded(font.name);
  /* 字體名稱只排一行：照按鈕實際的寬度量字寬，太長就把字級縮小（最小 6px），不換行 */
  const [labelPx, setLabelPx] = useState(9);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    const avail = el.clientWidth - 12;
    if (avail <= 0) return;
    const w = fontLabelWidth(getComputedStyle(el).fontFamily, font.label);
    setLabelPx(w > avail ? Math.max(6, Math.floor(9 * avail / w * 10) / 10) : 9);
  }, [font.label]);

  return (
    <button
      ref={ref}
      onClick={() => onPick(font.name)}
      title={font.label}
      className={`relative isolate flex flex-col items-center justify-center gap-1 h-[62px] px-1.5 rounded-xl border transition-all ${
        active ? 'bg-white/10 border-white' : 'bg-white/[0.03] border-white/10 hover:border-white/25'
      }`}
      aria-busy={busy || undefined}
    >
      {needDl && (
        <svg aria-label="下載" viewBox="0 0 24 24" className="absolute right-[5px] top-[5px] w-[10px] h-[10px] text-white/55 pointer-events-none" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 4v11M7 10.5l5 5 5-5M5 20h14" />
        </svg>
      )}
      {busy && (
        <span aria-hidden className="absolute inset-0 rounded-xl bg-black/45 flex items-center justify-center pointer-events-none">
          <span className="block w-5 h-5 rounded-full border-2 border-white/25 border-t-white animate-spin" />
        </span>
      )}
      {row !== undefined ? (
        <span aria-hidden data-font-sprite={spriteOk ? '1' : '0'} className="block shrink-0 transition-opacity duration-150" style={{
          width: PW, height: PH, marginTop: 4, opacity: spriteOk ? 1 : 0,
          backgroundImage: `url(${import.meta.env.BASE_URL}font-previews/${font.category}.png)`,
          backgroundSize: `${PW}px auto`, backgroundPosition: `0 ${-row * PH}px`, backgroundRepeat: 'no-repeat',
        }} />
      ) : (
        <span
          className="text-[19px] leading-[1.6] text-white truncate max-w-full"
          style={{ fontFamily: fontStack(font.name), visibility: ready ? 'visible' : 'hidden' }}
        >
          {FONT_SAMPLE[font.category]}
        </span>
      )}
      <span className="leading-[12px] h-3 block text-center font-bold text-white/40 max-w-full whitespace-nowrap overflow-hidden" style={{ fontSize: `${labelPx}px` }}>{font.label}</span>
    </button>
  );
});
/**
 * 「新增符號」那一頁：上面一顆返回，下面一長串符號，點一下就加到版面正中間。
 * 一排只放一顆 —— 長的符號要一整排的寬度才擺得完整。
 * 跟「新增圖形」一樣，點完留在這一頁、不跳去編輯，可以連著加好幾顆。
 */
export const SymbolPicker: React.FC<{
  onBack: () => void;
  onPick: (s: string) => void;
  /** 創意拼圖用：目前要交給畫筆連續生成的符號。 */
  selected?: string | null;
  /** 在手指放下、click 觸發以前先把這一顆的精確外框算進快取。 */
  onPrepare?: (s: string) => void;
  /** 「編輯」的符號分頁本身就是這一頁，不需要返回鍵 */
  hideBack?: boolean;
  hideHeader?: boolean;
}> = ({ onBack, onPick, onPrepare, selected = null, hideBack = false, hideHeader = false }) => {
  /* 全部選項一次建立，使用者第一次滑到底時不會再遇到分批載入或空按鈕。
     不在背景逐顆掃 alpha；那會與 iPhone 的捲動、拖曳競爭主執行緒。 */
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
  const onPrepareRef = useRef(onPrepare);
  onPrepareRef.current = onPrepare;
  /* Mobile Safari 會先用 fallback 字體畫第一幀，再於正式字體完成後整片換字。
     按鈕尺寸照常立即建立，但字形只在預熱完成後一次顯示，避免看見錯誤字身
     跳到正確位置。通常模組載入時的預熱早已完成，所以不會增加進頁延遲。 */
  const [symbolFaceReady, setSymbolFaceReady] = useState(symbolFontDidSettle);
  useLayoutEffect(() => {
    if (symbolFontDidSettle) { setSymbolFaceReady(true); return; }
    let alive = true;
    symbolFontReady.then(() => { if (alive) setSymbolFaceReady(true); });
    return () => { alive = false; };
  }, []);
  const symbolButtons = useMemo(() => SYMBOLS.map((symbol, index) => (
    <button
      key={index}
      onPointerDown={() => onPrepareRef.current?.(symbol)}
      onClick={() => { onPickRef.current(symbol); }}
      aria-label={symbol}
      aria-pressed={selected === symbol}
      className={`min-h-11 px-3 py-1 max-w-full overflow-visible rounded-[10px] bg-white/[0.012] border grow ${selected === symbol ? 'border-white' : 'border-white/10 hover:border-white/30'} hover:bg-white/10 active:scale-[0.98] transition-[border-color,background-color,transform] inline-flex items-center justify-center text-white/85`}
    >
      <span style={{ opacity: symbolFaceReady ? 1 : 0 }}>
        <SymbolGlyph text={symbol} px={SYMBOL_LAYOUT?.px[symbol]} />
      </span>
    </button>
  )), [selected, symbolFaceReady]);

  return (
    <div className="pt-1">
      {!hideHeader && <div className={`flex items-center gap-2 ${hideBack ? 'mb-2 h-6' : 'mb-3'}`}>
        {!hideBack && <button
          onClick={onBack}
          aria-label="返回"
          title="返回"
          className="shrink-0 w-9 h-9 -ml-2 flex items-center justify-center text-white/60 hover:text-white active:scale-90 transition-[color,transform]"
        >
          <Icon name="arrow_back" className="text-[20px]" />
        </button>}
        <span className="text-[10px] font-bold text-[#888] uppercase tracking-widest">新增符號</span>
      </div>}
      {/* 一次渲染完整清單，避免往下滑到一半才等待下一批。
          少數碼位在 iOS 沒有單色字身時仍會退回 Color Emoji；選單統一轉成白色（跟新增到畫布後一致）。
          濾鏡只套在整片清單這一層：每一顆符號各自一個濾鏡的話，幾百層濾鏡會讓 Safari 捲到哪才畫到哪。
          這一層裡面本來就全是白色（底色、外框都是半透明白），套上去不會變。 */}
      {SYMBOL_LAYOUT ? (
        /* 有排序網站記錄的排版：一排一個不換行的容器，每排放的就是記錄的那幾顆 ——
           就算這台手機的字寬差了零點幾點，也不會被擠到下一排（不會再出現「一排只剩一顆」） */
        <div data-cross-symbol-list="" className="flex flex-col gap-1.5 pb-4" style={{ filter: 'grayscale(1) brightness(0) invert(1)', containerType: 'inline-size' }}>
          {SYMBOL_LAYOUT.rows.map((start, r) => (
            <div key={start} className={`flex flex-nowrap gap-1.5 ${start === 63 || start === 94 ? 'mt-2' : ''}`}>
              {symbolButtons.slice(start, SYMBOL_LAYOUT!.rows[r + 1] ?? symbolButtons.length)}
            </div>
          ))}
        </div>
      ) : (
        <div data-cross-symbol-list="" className="flex flex-wrap gap-1.5 pb-4" style={{ filter: 'grayscale(1) brightness(0) invert(1)', containerType: 'inline-size' }}>
          {symbolButtons}
        </div>
      )}
    </div>
  );
};
export let lastTextTab: TextTab = 'font';
export const TextEditorPanel: React.FC<{
  layer: FloatingImage;
  onChange: (patch: Partial<FloatingImage>) => void;
  /** 有給的話，描邊／發光的顏色就改成「點一下開調色盤」那種一列（跟連線顏色一樣） */
  onPickColor?: (which: 'stroke' | 'glow') => void;
  /** 這一層是「符號」：可以調的東西比一般文字少，只留顏色、大小、發光 */
  symbol?: boolean;
  /** 滑桿正在連續拖動；經典拼圖用它暫停昂貴的最終快照編碼。 */
  onTuningChange?: (active: boolean) => void;
  /** 這邊的文字只有一行（創意拼圖）：排列頁不放行距 */
  singleLine?: boolean;
  initialTab?: TextTab;
  crosspageFixedFontTabs?: boolean;
}> = ({ layer: committedLayer, onChange: commitChange, onPickColor, symbol, onTuningChange, singleLine, initialTab, crosspageFixedFontTabs = false }) => {
  const [layer, setLayer] = useState(committedLayer);
  const tuningRef = useRef(false);
  useEffect(() => {
    if (!tuningRef.current) setLayer(committedLayer);
  }, [committedLayer]);
  const onChange = useCallback((patch0: Partial<FloatingImage>) => {
    /* 換文字顏色時發光顏色跟著換（之後一樣可以在發光那邊單獨挑別的顏色，挑發光顏色不會動到文字顏色） */
    const patch = patch0.color !== undefined && patch0.glowColor === undefined ? { ...patch0, glowColor: patch0.color } : patch0;
    setLayer(prev => ({ ...prev, ...patch }));
    commitChange(patch);
  }, [commitChange]);
  const setTuning = (active: boolean) => {
    tuningRef.current = active;
    onTuningChange?.(active);
  };
  /* 文字的分頁（在最上面一排）：字體／顏色／描邊／陰影／粗斜體／背景／排列。
     記住上一次停在哪一頁（換一段文字時不會跳回第一頁） */
  const [sub, setSubState] = useState<TextTab>(() => initialTab ?? lastTextTab);
  const setSub = (t: TextTab) => { if(initialTab===undefined)lastTextTab = t; setSubState(t); };
  /* 以前這裡會把「目前這段字」在全部四百多種字體裡都先下載一遍（每改一個字又來一次）：
     打開文字頁的 10 秒內發出近千個請求，每載到一份整個畫面就重算一次 —— 新增文字後拖動、縮放都很卡。
     現在點字體時才下載（按鈕轉圈），這段預熱拿掉 */
  const fontPickVersion = useRef(0);
  useEffect(() => () => { fontPickVersion.current++; }, [layer.id]);
  // 簡繁轉換的字典：打開文字面板就先在背景載好，點字體時立刻轉
  /* 簡繁字典（約 1MB）、字體預覽圖：等打開面板的動畫和第一下操作過了才在背景準備（不跟拖文字搶時間）。
     點字體時字典還沒好的話，會等它（按鈕轉圈） */
  useEffect(() => {
    if (symbol) return;
    const t = window.setTimeout(() => { void preloadHanConvert(); }, 1500);
    return () => clearTimeout(t);
  }, [symbol]);
  const pickRef = useRef<(name: string) => Promise<void>>(async () => {});
  const onPickFont = useCallback((name: string) => { void pickRef.current(name).catch(() => {}); }, []);
  /* 正在準備的字體（按鈕變暗＋轉圈）：簡繁轉換、字型下載都好了才一次換上 */
  const [loadingFont, setLoadingFont] = useState<string | null>(null);
  const pickFont = async (name: string) => {
    const version = ++fontPickVersion.current;
    setLoadingFont(name);
    try {
      /* 選「（簡）」字體 → 整段轉簡體；選其他中文字體 → 轉繁體。
         轉好的字、字體一起換（不會先換字體、字晚一點才變） */
      let text = layer.text || '';
      if (!symbol && text) {
        text = convertForFontSync(name, text) ?? await convertForFont(name, text);
        if (version !== fontPickVersion.current) return;
      }
      // 還沒下載過：整個字體下載到本機（之後打開 App 都不用再等）
      if (name !== DEFAULT_FONT && !isFontDownloaded(name)) await downloadFontFully(name);
      if (version !== fontPickVersion.current) return;
      await ensureFont(name);
      if (layer.italic) await ensureItalic(name);
      await document.fonts.load(`${layer.italic ? 'italic ' : ''}${layer.bold ? 700 : 400} 40px "${name}"`, text || ' ');
      if (version !== fontPickVersion.current) return;
      onChange(text !== (layer.text || '') ? { fontFamily: name, text } : { fontFamily: name });
    } finally {
      if (version === fontPickVersion.current) setLoadingFont(null);
    }
  };
  pickRef.current = pickFont;
  /* 顏色改成「點進去有一頁」：這裡存的是那一頁要調哪個顏色。 */
  const [colorPage, setColorPage] = useState<
    { value: string; colors?: readonly string[]; onPick: (c: string) => void } | null
  >(null);
  const [cat, setCat] = useState<FontCategory>('zh');

  const list = FONTS.filter(f => f.category === cat);

  /* 這個字體有沒有真正的斜體？沒有的話就不給斜體鈕（瀏覽器會自己歪一個
     假斜體出來，那個不好看也不是這個字體本來的樣子）。答案問到之前先當成
     沒有，才不會閃一下又消失。換字體時如果新的字體沒有斜體，順手把已經
     打開的斜體關掉，不然會留下一個看不到開關的假斜體。 */
  const family = layer.fontFamily || DEFAULT_FONT;
  const [hasItalic, setHasItalic] = useState(() => knownItalic(family) === true);
  useEffect(() => {
    let alive = true;
    setHasItalic(knownItalic(family) === true);
    ensureItalic(family).then(ok => {
      if (!alive) return;
      setHasItalic(ok);
      if (!ok && layer.italic) onChange({ italic: false });
    });
    return () => { alive = false; };
  }, [family]);

  /** 可以點開調色盤的那一列（樣式跟創意拼圖的「連線顏色」逐項相同） */
  const colorRow = (label: string, value: string, onOpen: () => void) => (
    <div
      className="h-[47px] flex items-center justify-between bg-[#111] px-3 border border-[#222] rounded-[6px] cursor-pointer hover:bg-[#151515] transition-colors"
      onClick={onOpen}
    >
      <span className="text-[10px] font-bold text-[#888]">{label}</span>
      <div className="flex items-center gap-2">
        <div className={`w-6 h-5 rounded-[4px] shadow-inner ${swatchEdge(value, 'border border-white/10')}`} style={{ backgroundColor: value }} />
      </div>
    </div>
  );

  const swatchRow = (value: string | undefined, onPick: (c: string) => void, colors = symbol ? DEFAULT_COLORS : TEXT_COLORS) => (
    <div className="flex items-center gap-2 overflow-x-auto no-scrollbar px-0.5 py-0.5">
      {/* 第一顆固定是自訂顏色 */}
      <CustomColorButton value={value || '#FFFFFF'} onPick={onPick} />
      {colors.map(c => (
        <button
          key={c}
          onClick={() => onPick(c)}
          title={c}
          className={`shrink-0 w-8 h-8 rounded-[7px] transition-all active:scale-90 ${
            (value || '').toUpperCase() === c ? 'border-2 border-white' : swatchEdge(c, 'border border-white/20')
          }`}
          style={{ backgroundColor: c }}
        />
      ))}
    </div>
  );

  /* step 可以是小數：給邊緣發光那種「格數要多、拖起來才不會一格一格跳」的滑桿用。
     小數的時候要用 parseFloat（parseInt 會把 0.1 讀成 0），顯示也要跟著補到
     對應的小數位，不然 2.5 會顯示成 2.5000000000000004。 */
  const slider = (
    label: string, value: number, min: number, max: number,
    onVal: (v: number) => void, suffix = '', step = 1,
  ) => {
    const digits = step < 1 ? String(step).split('.')[1].length : 0;
    return (
      <div className="space-y-1.5">
        <div className="flex justify-between items-center">
          <span className="text-[11px] font-bold text-white/70">{label}</span>
          <span className="text-xs font-sans tabular-nums font-bold bg-white/10 px-2 py-0.5 rounded text-white">{value.toFixed(digits)}{suffix}</span>
        </div>
        <div className="slider-wrap" style={{ height: 16 }}>
          <SmoothRange
            min={min} max={max} step={step} value={value}
            onValue={v => onVal(digits ? v : Math.round(v))}
            className="premium-slider w-full"
          />
        </div>
      </div>
    );
  };

  const strokeRow = (
    <div className="flex items-center gap-3 px-2">
      <div className="flex-1 min-w-0">
        {slider('描邊', layer.strokeWidth || 0, 0, 2, v => onChange({ strokeWidth: v }), 'px', 0.04)}
      </div>
      <ColorPick compact label="顏色" value={layer.strokeColor || '#000000'} colors={STROKE_COLORS}
        onPick={c => onChange({ strokeColor: c })}
        onOpen={() => onPickColor ? onPickColor('stroke') : setColorPage({
          value: layer.strokeColor || '#000000', colors: STROKE_COLORS, onPick: c => onChange({ strokeColor: c }),
        })} />
    </div>
  );
  /* 文字發光上限＝原本滑桿 30 的位置（原本滿格是 15），滑桿照樣 0～100 */
  const glowRow = (max: number) => (
    <div className="flex items-center gap-3 px-2">
      <div className="flex-1 min-w-0">
        {slider('發光', Math.round(Math.min(100, ((layer.glow || 0) / max) * 100)), 0, 100,
          v => onChange({ glow: (v / 100) * max }), '', 1)}
      </div>
      <ColorPick compact label="顏色" value={layer.glowColor || '#FFFFFF'} colors={GLOW_COLORS}
        onPick={c => onChange({ glowColor: c })}
        onOpen={() => onPickColor ? onPickColor('glow') : setColorPage({
          value: layer.glowColor || '#FFFFFF', colors: GLOW_COLORS, onPick: c => onChange({ glowColor: c }),
        })} />
    </div>
  );
  const tabs: [TextTab, string][] = [['font', '字體'], ['color', '顏色'], ['stroke', '描邊'], ['glow', '發光'], ['shadow', '陰影'], ['weight', '粗斜體'], ['layout', '排列']];
  const tab = symbol ? 'color' : sub === 'bg' || sub === 'card' ? 'font' : sub;
  const [fontTabSeen, setFontTabSeen] = useState(false);
  if (!fontTabSeen && !symbol && tab === 'font' && !colorPage) setFontTabSeen(true);
  // 進到字體頁才準備四張預覽圖（解碼好才顯示）
  useEffect(() => { if (!symbol && tab === 'font') for (const c of FONT_CATEGORIES) void prepareSprite(c.id); }, [symbol, tab]);

  const fontCategories = (
            <div data-font-categories className={crosspageFixedFontTabs ? "shrink-0 px-2 pt-2 pb-1 mb-2.5" : "sticky top-0 z-10 bg-[#0a0a0a] pt-2 pb-1"}>
            <div className="flex items-center gap-1 bg-white/[0.06] rounded-full p-0.5">
              {FONT_CATEGORIES.map(c => (
                <button
                  key={c.id}
                  onClick={e => {
                    setCat(c.id);
                    // 換語言：回到這個語言列表的最上面（不是停在原本捲到的相對位置）
                    let el: HTMLElement | null = crosspageFixedFontTabs ? e.currentTarget.closest('[data-text-editor]')?.querySelector<HTMLElement>('[data-text-editor-scroll]') ?? null : e.currentTarget.parentElement;
                    while (el && !(el.scrollHeight > el.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(el).overflowY))) el = el.parentElement;
                    if (el) el.scrollTop = 0;
                  }}
                  className={`flex-1 h-7 rounded-full text-[11px] font-bold tracking-widest transition-all ${
                    cat === c.id ? 'bg-white text-black' : 'text-white/60'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
            </div>
  );

  return (
    <div
      data-text-editor="1" className="max-w-md mx-auto h-full flex flex-col animate-in fade-in duration-300"
      onPointerDownCapture={e => {
        if ((e.target as HTMLElement).matches?.('input[type="range"]')) setTuning(true);
      }}
      onPointerUpCapture={() => setTuning(false)}
      onPointerCancelCapture={() => setTuning(false)}
    >
      {/* 分頁在最上面一排：細細一條、可以左右滑，不佔左右的寬度，也只用掉很少的高度。
          符號沒有分頁（只有顏色與發光）。 */}
      {!symbol && !colorPage && (
        /* 七個分頁固定一排、平均分寬 */
        <div className="shrink-0 mt-1 mb-3 flex select-none" data-text-tabs>
          {tabs.map(([id, label]) => (
            /* 選中的那一頁只是字變亮（不加底色） */
            <button key={id} aria-pressed={initialTab!==undefined?tab===id:undefined} onClick={() => setSub(id)}
              className={`flex-1 min-w-0 whitespace-nowrap h-7 px-0 text-[12px] font-bold tracking-wider transition-colors ${
                tab === id ? 'text-white' : 'text-[#6b6b6b]'}`}>
              {label}
            </button>
          ))}
        </div>
      )}

      {crosspageFixedFontTabs && !symbol && !colorPage && tab === 'font' && fontCategories}
      <div data-text-editor-scroll className={`flex-1 min-h-0 no-scrollbar ${colorPage ? 'overflow-hidden' : 'overflow-y-auto'} overflow-x-hidden px-2`}>
        {colorPage && (
          <ColorPickerPage
            value={colorPage.value}
            colors={colorPage.colors}
            onPick={colorPage.onPick}
            onBack={() => setColorPage(null)}
          />
        )}
        {/* 字體頁打開過一次就留著（切到別頁只是藏起來）：一百多顆字體按鈕不用每次重建，切分頁不延遲 */}
        {fontTabSeen && (
          <div className="space-y-2.5 pb-6" style={!colorPage && tab === 'font' ? undefined : { display: 'none' }}>
            {/* 語言按鈕固定在上面：字體列表上下捲動時它不跟著跑 */}
            {!crosspageFixedFontTabs && fontCategories}
            <div className="grid grid-cols-3 gap-2">
              {list.map(f => (
                <FontCard
                  key={f.name + f.category}
                  font={f}
                  active={(layer.fontFamily || DEFAULT_FONT) === f.name}
                  loading={loadingFont === f.name}
                  onPick={onPickFont}
                />
              ))}
            </div>
            {/* 捲到最底才看得到的小提示 */}
            <p className="pt-3 text-center text-[9px] tracking-wider text-white/25">字體僅供個人非商業用途使用</p>
          </div>
        )}
        {!colorPage && tab !== 'font' && (
          /* 每一頁只放兩三樣東西，上下空間夠用，不必捲動 */
          <div className={`space-y-3.5 pt-2 ${tab === 'shadow' ? 'pb-20' : 'pb-8'}`}>
            {tab === 'color' && <>
              {swatchRow(layer.color, c => onChange({ color: c }))}
              {!symbol && <div className="px-2">{slider('透明度', layer.opacity ?? 100, 0, 100, v => onChange({ opacity: v }))}</div>}

              {/* 符號：顏色下面就是發光（符號只有這兩樣）。符號的發光最大值是文字的一半 */}
              {symbol && glowRow(SYMBOL_GLOW_MAX)}
            </>}
            {tab === 'stroke' && <>
              {strokeRow}
            </>}
            {tab === 'glow' && glowRow(TEXT_GLOW_MAX)}
            {tab === 'shadow' && <>
              {/* 陰影：強度 0＝沒有陰影；拉起來才出現模糊、距離、角度 */}
              <div className="flex items-center gap-3 px-2">
                <div className="flex-1 min-w-0">
                  {slider('強度', layer.shadowAmt || 0, 0, 100, v => onChange({ shadowAmt: v }))}
                </div>
                <ColorPick compact label="顏色" value={layer.shadowColor || TEXT_SHADOW_DEFAULTS.shadowColor} colors={STROKE_COLORS}
                  onPick={c => onChange({ shadowColor: c })}
                  onOpen={() => setColorPage({
                    value: layer.shadowColor || TEXT_SHADOW_DEFAULTS.shadowColor, colors: STROKE_COLORS,
                    onPick: c => onChange({ shadowColor: c }),
                  })} />
              </div>
              <div className={`space-y-3.5 px-2 transition-opacity ${(layer.shadowAmt || 0) > 0 ? '' : 'opacity-35 pointer-events-none'}`}>
                {slider('模糊', layer.shadowBlur ?? TEXT_SHADOW_DEFAULTS.shadowBlur, 0, 100, v => onChange({ shadowBlur: v }))}
                {slider('距離', layer.shadowDist ?? TEXT_SHADOW_DEFAULTS.shadowDist, 0, 100, v => onChange({ shadowDist: v }))}
                {slider('角度', layer.shadowAngle ?? TEXT_SHADOW_DEFAULTS.shadowAngle, 0, 360, v => onChange({ shadowAngle: v }), '°')}
              </div>
            </>}
            {tab === 'weight' && (
              /* 三顆一直都在；這個字體沒有真斜體時斜體鈕變暗、不能按（已經是斜體的話照樣可以按掉）。
                 選中＝字和框變白，不是整顆變白 */
              <div className="flex items-center gap-2 px-2">
                {([['bold', '粗體', <Bold size={15} strokeWidth={2.7} />, true], ['italic', '斜體', <Italic size={14} />, hasItalic || !!layer.italic],
                  ['underline', '底線', <Underline size={14} />, true]] as [keyof FloatingImage, string, React.ReactNode, boolean][]).map(([k, label, icon, ok]) => (
                  <button key={k as string} disabled={!ok}
                    onClick={() => onChange({ [k]: !layer[k] } as any)}
                    className={`flex-1 h-10 rounded-xl border flex items-center justify-center gap-1.5 text-[12px] font-bold tracking-widest transition-all ${
                      !ok ? 'border-[#1f1f1f] text-[#3a3a3a]' : layer[k] ? 'border-white text-white' : 'border-[#2e2e2e] text-[#8c8c8c]'
                    }`}
                  >
                    {icon}{label}
                  </button>
                ))}
              </div>
            )}
            {tab === 'layout' && (
              <div className="space-y-3 px-2">
                {/* 六種排列：橫排靠左／置中／靠右，直排靠上／置中／靠下 */}
                <div className="grid grid-cols-6 gap-1.5">
                  {TEXT_ARRANGE.map(a => {
                    const on = a.vertical ? !!layer.vertical && (layer.vAlign || 'center') === a.align
                      : !layer.vertical && (layer.textAlign || 'center') === a.align;
                    return (
                      <button key={(a.vertical ? 'v' : 'h') + a.align} aria-label={a.label} aria-pressed={on}
                        onClick={() => onChange(a.vertical ? { vertical: true, vAlign: a.align as any } : { vertical: false, textAlign: a.align as any })}
                        className={`h-7 flex items-center justify-center transition-colors ${on ? 'text-white' : 'text-[#5c5c5c]'}`}>
                        <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                          {a.vertical
                            ? [[5, a.align === 'top' ? 3 : a.align === 'bottom' ? 12 : 7.5, 7], [11, 3, 16], [17, 3, 16]].map(([x, y, l], i) =>
                              <line key={i} x1={x} y1={y} x2={x} y2={y + l} />)
                            /* 短的那條：靠左從 3、靠右貼齊 21、置中以 12 為中心（8.5～15.5） */
                            : [[3, 18], [3, 18], [a.align === 'left' ? 3 : a.align === 'right' ? 14 : 8.5, 7]].map(([x, l], i) =>
                              <line key={i} x1={x} y1={5 + i * 6} x2={x + l} y2={5 + i * 6} />)}
                        </svg>
                      </button>
                    );
                  })}
                </div>
                {slider('字距', layer.letterSpacing || 0, -10, 40, v => onChange({ letterSpacing: v }), 'px')}
                {slider('行距', layer.lineHeight ?? TEXT_LINE_HEIGHT, 0.8, 2.4, v => onChange({ lineHeight: v }), '', 0.01)}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

/**
 * 圖形圖層的參數面板（顏色／粗細／虛線）。
 *
 * 顏色用的是 swatchStrip ＋ SOFT_COLORS —— 跟「文字顏色」「描邊顏色」
 * 同一個元件、同一組色，不是另外設計一套。
 * 實心的圖形沒有框，所以粗細與虛線只在細框／線條的時候才出現。
 */
export const ShapeEditorPanel: React.FC<{
  layer: FloatingImage;
  onChange: (patch: Partial<FloatingImage>) => void;
  /** 滑桿正在連續拖動；經典拼圖用它暫停昂貴的最終快照編碼。 */
  onTuningChange?: (active: boolean) => void;
}> = ({ layer: committedLayer, onChange: commitChange, onTuningChange }) => {
  const [layer, setLayer] = useState(committedLayer);
  const tuningRef = useRef(false);
  useEffect(() => {
    if (!tuningRef.current) setLayer(committedLayer);
  }, [committedLayer]);
  const onChange = useCallback((patch0: Partial<FloatingImage>) => {
    /* 換文字顏色時發光顏色跟著換（之後一樣可以在發光那邊單獨挑別的顏色，挑發光顏色不會動到文字顏色） */
    const patch = patch0.color !== undefined && patch0.glowColor === undefined ? { ...patch0, glowColor: patch0.color } : patch0;
    setLayer(prev => ({ ...prev, ...patch }));
    commitChange(patch);
  }, [commitChange]);
  const setTuning = (active: boolean) => {
    tuningRef.current = active;
    onTuningChange?.(active);
  };
  const isLine = SPECIAL_LINE_KINDS.has(layer.shape || '');
  const isGridShape = GRID_SHAPE_KINDS.has(layer.shape || '');
  const isDoubleContour = DOUBLE_CONTOUR_SHAPE_KINDS.has(layer.shape || '');
  /* 空心對話框：只給顏色、發光 */
  const bubbleO = !layer.shapeFilled && BUBBLE_KINDS.includes(layer.shape || '');
  const hasOutline = (!layer.shapeFilled || isLine) && !isGridShape && !bubbleO;
  const hasWidth = hasOutline || isGridShape;
  const hasDash = !bubbleO && !layer.shapeFilled && (!isLine || layer.shape === 'line') && layer.shape !== 'grid-plus' && !shapeHasNoDash(layer.shape);
  const outlineShape = isOutlineShape(layer.shape === 'hole' ? 'hole' : layer.shape, !!layer.shapeFilled);
  const texChoices = shapeTexOptions(layer.shape, !!layer.shapeFilled);
  /* 星芒是一束光，描邊、紋理都不合理，不給調 */
  const isGlint = layer.shape === 'hole' && String(layer.holeType || '').startsWith('sb-');
  // 霧白邊框也沒有描邊、紋理、發光
  const noDecor = isGlint || isFrameShape(layer.shape);
  const canFeather = shapeSupportsFeather(layer.shape, layer.shapeFilled, layer.holeType);
  /* 顏色改成「點進去有一頁」（跟文字那一頁同一顆元件） */
  const [colorPage, setColorPage] = useState<
    { value: string; colors?: readonly string[]; onPick: (c: string) => void } | null
  >(null);

  const slider = (label: string, value: number, min: number, max: number, onVal: (v: number) => void) => (
    <div className="space-y-1.5">
      <div className="flex justify-between items-center">
        <span className="text-[11px] font-bold text-white/70">{label}</span>
        <span className="text-xs font-sans tabular-nums font-bold bg-white/10 px-2 py-0.5 rounded text-white">{value}</span>
      </div>
      <div className="slider-wrap" style={{ height: 16 }}>
        <SmoothRange
          min={min} max={max} step={1} value={value}
          onValue={v => onVal(Math.round(v))}
          onInteractionChange={setTuning}
          className="premium-slider w-full"
        />
      </div>
    </div>
  );

  if(isBackdropMask(layer.shape))return <BackdropMaskControls kind={layer.shape!} settings={layer} onChange={onChange} onInteraction={setTuning}/>;
  return (
    <div
      className="max-w-md mx-auto h-full animate-in fade-in duration-300"
    >
      <div className={`edge-scroll ${colorPage || isBlurShape(layer.shape) ? 'overflow-hidden' : 'overflow-y-auto'} overflow-x-hidden no-scrollbar px-2`}>
        {colorPage && (
          <ColorPickerPage
            value={colorPage.value}
            colors={colorPage.colors}
            onPick={colorPage.onPick}
            onBack={() => setColorPage(null)}
          />
        )}
        {!colorPage && (
        /* 底部留一段：捲到最底時最後一根滑桿不會貼著邊 */
        <div className="flex flex-col gap-3.5 -mt-1 pb-14">
          {/* 最上面就是圖形自己的顏色，色票直接攤開（不再放「顏色」標題）。
              換圖形顏色時發光也一起換成同一個色 —— 發光本來就是圖形自己的光暈。
              反過來不成立：單獨挑發光的顏色時，圖形的顏色不會被動到。 */}
          {swatchStrip(layer.color, SOFT_COLORS, c => onChange({ color: c, shapeGlowColor: c }), true)}
          {(DUAL_COLOR_SHAPE_KINDS.has(layer.shape || '') || CUTOUT_SHAPE_KINDS.has(layer.shape || '')) && (
            <div className="flex items-center gap-3 px-2">
              <div className="flex-1 min-w-0">{slider('圖案大小', layer.shapeInnerSize ?? compositeInnerDefault(layer.shape || ''), 10, 90,
                v => onChange({ shapeInnerSize: v }))}</div>
              {DUAL_COLOR_SHAPE_KINDS.has(layer.shape || '') && <button
                title="圖案顏色" className="w-8 h-6 rounded-[4px] shrink-0 border border-white/10"
                style={{ backgroundColor: layer.shapeInnerColor || '#FFFFFF' }}
                onClick={() => setColorPage({value:layer.shapeInnerColor || '#FFFFFF', colors:TEX_SWATCHES,
                  onPick:c=>onChange({shapeInnerColor:c})})} />}
            </div>
          )}
          {hasWidth && <div className={`grid ${hasDash || STITCH_LINE_KINDS.has(layer.shape || '') ? 'grid-cols-2' : 'grid-cols-1'} gap-5 px-2`}>
            {isGridShape ? slider(GRID_DOT_KINDS.has(layer.shape!) ? '大小' : '粗細', Math.round(((layer.shapeLineW ?? 6) - 6) / 12 * 100), 0, 100,
              v => onChange({ shapeLineW: 6 + v * .12 }))
              : isLine
                /* 線條：最細只到原本的 10，滑桿照樣 0～100（跟創意拼圖同一套） */
                ? slider('粗細', lineWToUi(layer.shapeLineW ?? 4), 0, 100, v => onChange({ shapeLineW: lineWFromUi(v) }))
                : slider('粗細', Math.round((layer.shapeLineW ?? 6) * 10), 1, 100, v => onChange({ shapeLineW: v / 10 }))}
            {hasDash && slider('虛線', layer.shapeDash || 0, 0, 100, v => onChange({ shapeDash: v }))}
            {STITCH_LINE_KINDS.has(layer.shape || '') && <GapSlider value={layer.shapeLineGap ?? stitchGapDefault(layer.shape)} onInteraction={setTuning}
              onValue={v => {
                // 元素數量不變，框的寬度跟著間距變，中心不動
                const g0 = layer.shapeLineGap ?? stitchGapDefault(layer.shape);
                const nw = stitchWidthForGap(layer.shape!, layer.width, layer.height, g0, v);
                onChange({ shapeLineGap: v, width: nw, x: layer.x + (layer.width - nw) / 2,
                  ...(layer.shapeTextureBaseW ? { shapeTextureBaseW: layer.shapeTextureBaseW * nw / layer.width } : {}) });
              }} />}
          </div>}
          {/* 發光、描邊各自跟自己的顏色並排；顏色是兩段式的（點一下才攤開色票） */}
          {!isBlurShape(layer.shape) && !noDecor && <div className="flex items-center gap-3 px-2 order-1 w-full">
            <div className="flex-1 min-w-0">
              {/* 滑桿 100 ＝ 發光強度 3（glowToUi）；已放好的圖形外觀不變 */}
              {/* 線條類：上限是原本的 40%；網格類：原本的 10%（滑桿照樣 0～100）—— 跟創意拼圖同一套 */}
              {(() => {
                const glowFlag = outlineShape || isLine;
                // 樂譜：發光上限是一般圖形的一成（滑桿照樣 0～100）
                const cap = isLine ? LINE_GLOW_CAP : isGridShape ? GRID_GLOW_CAP : isScoreKind(layer.shape) ? 0.1 : isFancyKind(layer.shape) ? 0.1 : 1;  // 花式排列：一成
                const perUi = shapeGlowFromUi(1, glowFlag) * cap;
                const ui = cap < 1 ? Math.min(100, Math.round(glowAmount(layer.shapeGlow as any) * 100 / perUi)) : shapeGlowToUi(layer.shapeGlow as any, glowFlag);
                return slider('發光', ui, 0, 100, v => onChange({ shapeGlow: shapeGlowFromUi(v * cap, glowFlag) } as any));
              })()}
            </div>
            <ColorPick compact label="顏色" value={layer.shapeGlowColor || layer.color || SHAPE_DEFAULT_COLOR}
              colors={GLOW_COLORS} onPick={c => onChange({ shapeGlowColor: c })}
              onOpen={() => setColorPage({
                value: layer.shapeGlowColor || layer.color || SHAPE_DEFAULT_COLOR, colors: GLOW_COLORS,
                onPick: c => onChange({ shapeGlowColor: c }),
              })} />
          </div>}
          {/* 霧白邊框：範圍（全白往內多少）與羽化（淡出那段多寬）並排，下面一排是圓角 */}
          {/* 拍立得：選規格（真實比例，框跟著換成那個比例、中心不動）、導入照片與調整、透明度 */}
          {layer.shape === 'frame-polaroid' && <div className="px-2 order-1 w-full space-y-4">
            <PolaroidFormatPicker value={layer.shapeFrameOpts?.fmt} onPick={fmt => {
              const r = polaroidResize(layer.width, layer.height, fmt);
              onChange({ shapeFrameOpts: { ...layer.shapeFrameOpts, fmt }, width: r.w, height: r.h,
                x: layer.x + (layer.width - r.w) / 2, y: layer.y + (layer.height - r.h) / 2, shapeTextureBaseW: r.w, shapeTextureBaseH: r.h });
            }} />
            <PolaroidPhotoControls opts={layer.shapeFrameOpts} onChange={d => onChange({ shapeFrameOpts: { ...layer.shapeFrameOpts, ...d } })}
              slider={(l, v, mn, mx, f) => slider(l, v, mn, mx, f)} />
          </div>}
          {isFrameShape(layer.shape) && !isMistFrame(layer.shape) && layer.shape !== 'frame-polaroid' && <div className="px-2 order-1 w-full grid grid-cols-2 gap-x-6">
            {slider('範圍', Math.round(layer.shapeFrameRange ?? frameRangeDefault(layer.shape)), 0, 100, v => onChange({ shapeFrameRange: Math.round(v) }))}
            {(FRAME_SLIDERS[layer.shape!] || []).filter(sl => sl.key !== 'glow').map(sl => <React.Fragment key={sl.key}>
              {slider(sl.label, Math.round(layer.shapeFrameOpts?.[sl.key] ?? sl.def), 0, 100, v => onChange({ shapeFrameOpts: { ...layer.shapeFrameOpts, [sl.key]: Math.round(v) } }))}
            </React.Fragment>)}
          </div>}
          {/* 發光自己一整排（長的滑桿） */}
          {isScatterFrame(layer.shape) && <div className={`px-2 order-1 w-full ${scatterAllNoGlow(layer.shapeFrameOpts?.kinds) ? 'opacity-35 pointer-events-none' : ''}`}
            aria-disabled={scatterAllNoGlow(layer.shapeFrameOpts?.kinds) || undefined}>
            {slider('發光', Math.round(layer.shapeFrameOpts?.glow ?? 0), 0, 100, v => onChange({ shapeFrameOpts: { ...layer.shapeFrameOpts, glow: Math.round(v) } }))}
          </div>}
          {isScatterFrame(layer.shape) && <div className="px-2 order-1 w-full">
            <ScatterKindsPicker value={layer.shapeFrameOpts?.kinds} onChange={kinds => onChange({ shapeFrameOpts: { ...layer.shapeFrameOpts, kinds } })}
              onShuffle={() => onChange({ shapeFrameOpts: { ...layer.shapeFrameOpts, seed: Math.floor(Math.random() * 1e6) } })} />
          </div>}
          {isMistFrame(layer.shape) && <div className="px-2 order-1 w-full grid grid-cols-2 gap-x-6">
            {slider('範圍', mistRangeToUi(layer.shapeFrameRange ?? MIST_RANGE_DEFAULT), 0, 100, v => onChange({ shapeFrameRange: mistRangeFromUi(v) }))}
            {slider('羽化', Math.round(layer.shapeFrameFeather ?? MIST_FEATHER_DEFAULT), 0, 100, v => onChange({ shapeFrameFeather: Math.round(v) }))}
          </div>}
          {isMistFrame(layer.shape) && <div className={`px-2 order-1 w-full grid ${layer.shape === 'mist-frame-tb' ? 'grid-cols-1' : 'grid-cols-2'} gap-x-6`}>
            {/* 上下版只有上下兩條霧，沒有轉角，所以不給圓角 */}
            {layer.shape !== 'mist-frame-tb' && slider('圓角', Math.round(layer.shapeFrameRound ?? MIST_ROUND_DEFAULT), 0, 100, v => onChange({ shapeFrameRound: Math.round(v) }))}
            {slider('透明度', Math.round(layer.opacity ?? 100), 0, 100, v => onChange({ opacity: Math.round(v) }))}
          </div>}
          {/* 星芒只有這一個「發光」：排序工具裡叫「柔光範圍」，同一個數（0～80）。
              一般圖形那種陰影式的發光不給星芒用 */}
          {isGlint && <div className="px-2 order-1 w-full">
            {slider('發光', Math.round(layer.shapeGlintGlow ?? glintDefaultGlow(layer.holeType || '')), 0, 80,
              v => onChange({ shapeGlintGlow: Math.round(v) }))}
          </div>}
          {/* 樂譜：點一下就照樂理重新排一組音符（五線譜、譜號不變） */}
          {(fancyCanRandom(layer.shape) || fancyHasParams(layer.shape)) && (() => {
                            /* 花式排列：色票（最上面）→ 隨機排列按鈕 → 數量 → 其他滑桿 */
                            const kind = layer.shape as string, P = FANCY_PARAM[kind], ob: any = layer;
                            const box = kind === 'fancy-boxrandom', hasJit = fancyHasJit(kind);   // 魔法棒也有「隨機大小」
                            const cnt = ob.fancyCount ?? P?.count[2], gp = ob.fancyGap ?? P?.gap, sd = ob.fancySeed ?? 0;
                            const jit = ob.fancyJit ?? fancyJitDefault(kind), sz = ob.fancySize ?? FANCY_SIZE_DEFAULT;
                            const set = (q: { seed?: number; count?: number; jit?: number; size?: number }) => {
                              const seed = q.seed ?? sd, count = q.count ?? cnt, j2 = q.jit ?? jit, s2 = q.size ?? sz;
                              onChange({ fancySeed: seed, fancyCount: count, fancyGap: gp, ...(hasJit ? { fancyJit: j2, fancySize: s2 } : {}),
                                scoreSeed: P ? fancyPack(seed, count, gp, hasJit ? { jit: j2, size: s2 } : undefined) : seed } as any);
                            };
                            return <div className="px-2 w-full space-y-4" style={{ order: 0 }}>
                              {fancyCanRandom(kind) && <button onClick={(e) => { scoreRandomFeedback(e.currentTarget); set({ seed: 1 + Math.floor(Math.random() * (P ? 999998 : 1e9)) }); }}
                                className={CROSS_RANDOM_BTN}>隨機排列</button>}
                              {P && slider('數量', cnt, P.count[0], P.count[1], (v: number) => set({ count: Math.round(v) }))}
                              {box && slider('大小', sz, 0, 100, (v: number) => set({ size: Math.round(v) }))}
                              {hasJit && slider('隨機大小', jit, 0, 100, (v: number) => set({ jit: Math.round(v) }))}
                            </div>;
                          })()}
                          {scoreCanRandom(layer.shape) && <div className="px-2 order-1 w-full">
            <button onClick={(e) => { scoreRandomFeedback(e.currentTarget); onChange({ scoreSeed: 1 + Math.floor(Math.random() * 1e9) } as any); }}
              className={CROSS_RANDOM_BTN}>
              隨機音符
            </button>
          </div>}
          {/* 樂譜不給描邊 */}
          {!isDoubleContour && !isGridShape && !noDecor && !bubbleO && !isBlurShape(layer.shape) && !isScoreKind(layer.shape) && <div className="flex items-center gap-3 px-2 order-2 w-full">
            <div className="flex-1 min-w-0">
              {slider('描邊', Math.round(Math.min(strokeCapOf(layer.shape), layer.shapeStrokeW ?? 0) / strokeCapOf(layer.shape) * 100), 0, 100,
                v => onChange({ shapeStrokeW: v / 100 * strokeCapOf(layer.shape) }))}
            </div>
            <ColorPick compact label="顏色" value={layer.shapeStrokeColor || '#000000'}
              colors={STROKE_COLORS}
              onPick={c => onChange({ shapeStrokeColor: c })}
              onOpen={() => setColorPage({
                value: layer.shapeStrokeColor || '#000000',
                colors: STROKE_COLORS,
                onPick: c => onChange({ shapeStrokeColor: c }),
              })} />
          </div>}
          {isDoubleContour && (
            <div className="px-2 order-2 w-full">
              {slider('外框粗細', layer.shapeOutlineWidth ?? 0, 0, 100, v => onChange({ shapeOutlineWidth: v }))}
            </div>
          )}
          {/* 紋理整組收在同一格：種類、顏色、滑桿全部在同一個框裡
              （跟「背景紋理」那一格同一種排法）。顏色常駐，關著也能先挑好。
              點點是一個顏色＋大小／間距；條紋是兩個顏色＋粗細／方向。 */}
          {!isLine && !isGlint && !isGridShape && !bubbleO && !isBlurShape(layer.shape) && texChoices.length > 0 && !shapeTexDisabled(layer.shape, !!layer.shapeFilled, layer.holeType) && (() => {
            const tex0 = texOf({ tex: layer.shapeTex, dots: layer.shapeDots });
            const tex = texChoices.some(([id]) => id === tex0) ? tex0 : 'none';
            return (
          <div className="bg-[#111] border border-[#222] rounded-[6px] overflow-hidden order-3 w-full">
            <div className="h-[47px] flex items-center justify-between px-3">
              <span className="text-[10px] font-bold text-[#888]">紋理</span>
              <div className="flex items-center gap-2">
                <div className="flex bg-[#0a0a0a] border border-[#222] p-0.5 rounded-[4px]">
                  {texChoices.map(([id, label]) => (
                    <button
                      key={id}
                      onClick={() => onChange({ shapeTex: id, shapeDots: id === 'dot', ...(id === 'gingham' && tex !== 'gingham' ? { shapeStripeN: ginghamDefaultFor(layer.shape) } : {}),
                        // 樂譜：格紋預設 25、條紋 30，點點／星星／愛心的間距預設 0
                        ...(isScoreKind(layer.shape) && tex !== id ? (id === 'gingham' ? { shapeStripeN: 25 } : id === 'stripe' ? { shapeStripeN: 30 } : ['dot', 'star', 'heart'].includes(id) ? { shapeDotGap: 0 } : {}) : {}) } as any)}
                      className={`px-2 h-6 text-[10px] font-bold rounded-[2px] transition-all ${
                        tex === id ? 'bg-[#333] text-white shadow-sm' : 'text-[#555] hover:text-[#888]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {/* 條紋有兩個顏色，所以放兩塊色票；點點只有一塊 */}
                {isStripeLikeTex(tex) ? (
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => setColorPage({
                        value: layer.shapeStripeA || STRIPE_A, colors: TEX_SWATCHES,
                        onPick: c => onChange({ shapeStripeA: c }),
                      })}
                      title="條紋顏色一"
                      className="w-6 h-6 rounded-[4px] shrink-0 border border-white/10 shadow-inner hover:border-white/40 transition-colors"
                      style={{ backgroundColor: layer.shapeStripeA || STRIPE_A }}
                    />
                    <button
                      onClick={() => setColorPage({
                        value: layer.shapeStripeB || '#FFFFFF', colors: TEX_SWATCHES,
                        onPick: c => onChange({ shapeStripeB: c }),
                      })}
                      title="條紋顏色二"
                      className="w-6 h-6 rounded-[4px] shrink-0 border border-white/10 shadow-inner hover:border-white/40 transition-colors"
                      style={{ backgroundColor: layer.shapeStripeB || '#FFFFFF' }}
                    />
                  </div>
                ) : (
                  <button
                    onClick={() => setColorPage({
                      value: layer.shapeDotColor || SHAPE_TEX_COLOR, colors: TEX_SWATCHES,
                      onPick: c => onChange({ shapeDotColor: c }),
                    })}
                    title="紋理顏色"
                    className="w-8 h-6 rounded-[4px] shrink-0 border border-white/10 shadow-inner hover:border-white/40 transition-colors"
                    style={{ backgroundColor: layer.shapeDotColor || SHAPE_TEX_COLOR }}
                  />
                )}
              </div>
            </div>
            {isStripeLikeTex(tex) ? (
              /* 條紋沒有間距可以調（一條接著一條），只有條數。
                 右邊那一格放直式／橫式，跟滑桿並排。
                 左右各留 8px：滑桿本人比外框寬 14px（見 styles.css 的 .slider-wrap），
                 不留的話畫出來的線會比自己那一欄長、伸進隔壁的間隙。 */
              <div className="grid grid-cols-2 gap-x-7 gap-y-4 px-3 pt-2 pb-3 border-t border-[#1c1c1c] items-end">
                <div className="px-2">
                  {isClefTex(layer.holeType)
                    ? slider('數量', clefStripeToUi(layer.shapeStripeN ?? CLEF_TEX_DEFAULTS.stripeN), 0, CLEF_STRIPE_MAX - CLEF_STRIPE_MIN, v => onChange({ shapeStripeN: clefStripeFromUi(v) }))
                    : layer.shape === 'frame-polaroid' && tex === 'gingham'
                      /* 拍立得格紋：最少 10 格，滑桿照樣 0～100 */
                      ? slider('數量', polaGingToUi(layer.shapeStripeN ?? POLA_GING_DEFAULT), 0, 100, v => onChange({ shapeStripeN: polaGingFromUi(v) }))
                      : slider('數量', layer.shapeStripeN ?? STRIPE_N_DEFAULT, 0, tex === 'gingham' ? GINGHAM_N_MAX : STRIPE_N_MAX, v => onChange({ shapeStripeN: v }))}
                </div>
                {/* 格紋沒有方向，這一格換成角度（整格一起換） */}
                {tex === 'gingham' ? (
                  <div className="px-2">{slider('角度', gingAngleUi(layer.shapeStripeDir), 0, 100, v => onChange({ shapeStripeDir: gingDirOf(v) as any }))}</div>
                ) : <div className="space-y-1.5">
                  <span className="text-[11px] font-bold text-white/70">方向</span>
                  <div className="flex bg-[#0a0a0a] border border-[#222] p-0.5 rounded-[4px]">
                    {STRIPE_DIRS.map(([d, label]) => (
                      <button
                        key={d}
                        onClick={() => onChange({ shapeStripeDir: d })}
                        className={`flex-1 h-6 text-[10px] font-bold rounded-[2px] transition-all ${
                          (layer.shapeStripeDir === 'h' ? 'h' : 'v') === d ? 'bg-[#333] text-white shadow-sm' : 'text-[#555] hover:text-[#888]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-x-7 gap-y-4 px-3 pt-2 pb-3 border-t border-[#1c1c1c]">
                {isClefTex(layer.holeType)
                  ? slider('大小', clefSizeToUi(layer.shapeDotSize ?? CLEF_TEX_DEFAULTS.size), 0, 100, v => onChange({ shapeDotSize: clefSizeFromUi(v) }))
                  : isFrameShape(layer.shape)
                  ? slider('大小', mistSizeToUi(layer.shapeDotSize ?? MIST_TEX_SIZE_DEFAULT), 0, 100, v => onChange({ shapeDotSize: mistSizeFromUi(v) }))
                  : slider('大小', layer.shapeDotSize ?? 50, 0, 100, v => onChange({ shapeDotSize: v }))}
                {isClefTex(layer.holeType)
                  ? slider('間距', clefGapToUi(layer.shapeDotGap ?? CLEF_TEX_DEFAULTS.gap), 0, 100, v => onChange({ shapeDotGap: clefGapFromUi(v) }))
                  : isFrameShape(layer.shape)
                  ? slider('間距', mistGapToUi(layer.shapeDotGap ?? MIST_TEX_GAP_DEFAULT), 0, 100, v => onChange({ shapeDotGap: mistGapFromUi(v) }))
                  : slider('間距', layer.shapeDotGap ?? 20, 0, 100, v => onChange({ shapeDotGap: v }))}
                {isGridTex(tex) && <div className="col-span-2">{slider('擠壓', maskTextureSquashToUi(layer.shapeDotSquash ?? 50), 0, 100, v => onChange({ shapeDotSquash: maskTextureSquashFromUi(v) }))}</div>}
              </div>
            )}
          </div>
            );
          })()}
          {canFeather && (
            <div className="px-2 order-5 w-full">
              {slider('羽化', layer.shapeFeather || 0, 0, 100, v => onChange({ shapeFeather: v }))}
            </div>
          )}
          {isBlurShape(layer.shape) && (
            <div className="px-2 order-1 w-full">
              {slider('模糊', layer.shapeFeather ?? blurShapeDefault(layer.shape), 0, 100, v => onChange({ shapeFeather: v }))}
            </div>
          )}
          {/* 箭身長度放在發光上面（order-0 排在發光的 order-1 前面） */}
          {isArrowShape(layer.shape) && (
            <div className="px-2 order-0 w-full">
              {slider('箭身長度', arrowShaftUi(layer.width, layer.height, layer.shape, layer.shapeTextureBaseW || layer.width, layer.shapeTextureBaseH || layer.height), 0, 400, v => {
                const r = arrowResize(layer.width, layer.height, v, layer.shape, layer.shapeTextureBaseW || layer.width, layer.shapeTextureBaseH || layer.height);
                onChange({ width: r.w, x: layer.x + (layer.width - r.w) / 2, shapeTextureBaseW: r.baseW, shapeTextureBaseH: layer.shapeTextureBaseH || layer.height });
              })}
            </div>
          )}
          {/* 粗細與虛線只有細框／線條才有，放在最後面 */}
        </div>
        )}
      </div>
    </div>
  );
};

/** 這個點落在圖片「看得見的那一塊」裡面嗎？（形狀之外的角落不算） */
export let hitCtx: CanvasRenderingContext2D | null = null;
export const isPointInImgShape = (
  kind: string | undefined, w: number, h: number, lx: number, ly: number,
): boolean => {
  if (w <= 0 || h <= 0) return false;
  if (!isImgShaped(kind)) return lx >= 0 && lx <= w && ly >= 0 && ly <= h;
  if (!hitCtx) {
    const c = document.createElement('canvas'); c.width = c.height = 1;
    hitCtx = c.getContext('2d');
  }
  if (!hitCtx) return lx >= 0 && lx <= w && ly >= 0 && ly <= h;
  const t = imgShapeXform(kind!, w, h);
  try {
    return hitCtx.isPointInPath(new Path2D(shapePathD(kind!, t.S, t.S)), lx - t.tx, ly - t.ty);
  } catch {
    return lx >= 0 && lx <= w && ly >= 0 && ly <= h;
  }
};
export const shapeParts = (image: any, boxW: number, boxH: number) => {
  const kind = image?.imgShape as string | undefined;
  const radiusPct = image?.imgRadius || 0;
  const featherPct = image?.feather || 0;
  const needMaskImg = !!(featherPct || isImgShaped(kind));
  if (!needMaskImg) {
    return {
      needMaskImg: false,
      cssRadius: radiusPct > 0 && boxW && boxH ? `${cornerR(radiusPct, boxW, boxH)}px` : undefined,
      maskUrl: '',
    };
  }
  if (!boxW || !boxH) return { needMaskImg: true, cssRadius: undefined, maskUrl: '' };
  /* 網址照「長寬比＋圓角＋羽化＋外形」快取：兩邊拿到的是同一個字串，
     瀏覽器也就只解碼一次。 */
  /* 圓角與羽化吸到 2% 的格子上。
     拖羽化滑桿時每一格都是一個新數字，而每一個新數字都要重新編一張 PNG
     （toDataURL）再解碼一次 —— 實測拖曳中掉到 40 格。吸到 2% 之後，
     整段 0→100 最多只會編 50 張，而且來回拖時全部命中快取。
     1% 的差別肉眼看不出來，**匯出用的仍然是原始數值**，成品一點都沒變。 */
  const q = (v: number) => Math.round(v / 2) * 2;
  const ar = boxW / boxH;
  const qr = q(radiusPct), qf = q(featherPct);
  const key = `${ar.toFixed(2)}|${qr}|${qf}|${kind || ''}`;
  let url = maskUrlCache.get(key);
  if (!url) {
    url = buildMaskUrl(ar, qr, qf, kind);
    /* 慢慢拖的時候，下一個值幾乎一定是現在這個 ±2。
       趁空檔先把左右各兩格做好放進快取，手指移過去就完全不用再做一張 ——
       實測一張要 4~14 毫秒，那正是「拖起來一頓一頓」的來源。 */
    if (featherPct > 0) warmMasks(ar, qr, qf, kind);
  }
  return { needMaskImg: true, cssRadius: undefined, maskUrl: url };
};
export let maskWarmScheduled = false;
export const runMaskWarm = () => {
  maskWarmScheduled = false;
  const job = maskWarmQueue.shift();
  if (job) {
    const [ar, r, f, k] = job;
    const u = buildMaskUrl(ar, r, f, k);
    // 順手解碼好，真的換上去時就不用再等
    if (u) { try { const im = new Image(); im.src = u; } catch { /* ignore */ } }
  }
  if (maskWarmQueue.length) scheduleMaskWarm();
};
export const scheduleMaskWarm = () => {
  if (maskWarmScheduled || typeof window === 'undefined') return;
  maskWarmScheduled = true;
  const ric = (window as any).requestIdleCallback;
  if (typeof ric === 'function') ric(runMaskWarm, { timeout: 300 });
  else window.setTimeout(runMaskWarm, 60);
};
export const warmMasks = (ar: number, radiusPct: number, featherPct: number, kind?: string) => {
  for (const d of [2, -2, 4, -4]) {
    const f = featherPct + d;
    if (f < 0 || f > 100) continue;
    const key = `${ar.toFixed(2)}|${radiusPct}|${f}|${kind || ''}`;
    if (maskUrlCache.has(key)) continue;
    if (maskWarmQueue.some(j => j[0] === ar && j[1] === radiusPct && j[2] === f && j[3] === kind)) continue;
    maskWarmQueue.push([ar, radiusPct, f, kind]);
  }
  if (maskWarmQueue.length > 12) maskWarmQueue.splice(0, maskWarmQueue.length - 12);
  scheduleMaskWarm();
};
/** 卡片底圖：原圖（動輒 4000 點）一次縮成兩百多點，iPhone 的瀏覽器會縮得糊糊的、邊緣有鋸齒。
    改成每次縮一半、用高品質取樣，最後一步才縮到卡片大小（等比例填滿、置中裁切） */
/** 只有簡易拼圖用分段高品質縮小（其他工具維持原本那一次縮小：省計算，也是刻意設計的） */
export let cardHighQuality=false;
export const setCardHighQuality=(on:boolean)=>{cardHighQuality=on;};
export const drawCardCover=(dst:HTMLCanvasElement,img:HTMLImageElement)=>{
  /* 卡片小圖套效果時直接從這張畫布傳上 GPU，不用 getImageData 讀回 CPU：讀回要排在 GPU 正在做的事後面，
     剛拖完無縫／調整滑桿時 GPU 還在忙，主執行緒就整個卡住等（「剛開始卡一下」） */
  markDirectSource(dst);
  if(!cardHighQuality){
    const w=dst.width,h=dst.height,s=Math.max(w/img.naturalWidth,h/img.naturalHeight),dw=img.naturalWidth*s,dh=img.naturalHeight*s;
    dst.getContext('2d')!.drawImage(img,(w-dw)/2,(h-dh)/2,dw,dh);return;
  }
  const w=dst.width,h=dst.height,scale=Math.max(w/img.naturalWidth,h/img.naturalHeight);
  // 整張縮到最後的大小（等比例填滿卡片）
  const tw=img.naturalWidth*scale,th=img.naturalHeight*scale;
  let src:CanvasImageSource=img,sw=img.naturalWidth,sh=img.naturalHeight;
  const temps:HTMLCanvasElement[]=[];
  // 還能再縮一半而且不會小於最後的大小：先縮一半
  while(sw/2>=tw&&sh/2>=th){
    const nw=Math.max(1,Math.round(sw/2)),nh=Math.max(1,Math.round(sh/2));
    const t=document.createElement('canvas');t.width=nw;t.height=nh;
    const tg=t.getContext('2d')!;tg.imageSmoothingEnabled=true;tg.imageSmoothingQuality='high';tg.drawImage(src,0,0,nw,nh);
    temps.push(t);src=t;sw=nw;sh=nh;
  }
  const g=dst.getContext('2d')!;g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';
  g.drawImage(src,(w-tw)/2,(h-th)/2,tw,th);
  for(const t of temps)t.width=t.height=1;
};
// 一個面板有幾十張還沒算的卡片。各自的閒置回呼會一起醒來，在下一次輸入前把所有縮圖編譯完，所以要排隊
export let cardThumbWork:Promise<void>=Promise.resolve();
export function queueCardThumb(work:()=>void,cancelled:()=>boolean):Promise<void>{
  const task=cardThumbWork.then(async()=>{
    if(cancelled())return;
    await new Promise<void>(r=>requestAnimationFrame(()=>r()));
    if(cancelled())return;
    await awaitPhotoIdle();if(!cancelled())work();
  });
  cardThumbWork=task.catch(()=>{});return task;
}

/**
 * 影片圖層的畫面。
 *
 * 沒有裁切過就是原本那一行 <video> —— 一個像素都沒動。
 * 裁切／轉角度／翻轉過的話，就把構圖那組參數換成一個 CSS 的 matrix()
 * 套在 <video> 上，外層再用 overflow:hidden 把框外的部分切掉。
 * 用的是跟匯出完全同一個矩陣（utils/compose 的 geoAffine），
 * 所以「預覽看到的」與「匯出畫出來的」不可能對不起來。
 *
 * 刻意**不**把影片逐格畫進 canvas：那樣每一格都要 drawImage 一次整張，
 * 手機會燙；交給瀏覽器自己合成則幾乎不花 CPU，而且維持原生解析度。
 */
export const VideoLayer: React.FC<{
  image: any; boxW: number; boxH: number;
  /** 外層的版面樣式（位置／大小）。裁切過的時候會套在那個 overflow:hidden 的框上。 */
  style?: React.CSSProperties;
  /** 套了效果時，這個 <video> 只當 GPU 的來源 —— 讓外面拿得到它，不要再開第二份解碼 */
  videoRef?: React.MutableRefObject<HTMLVideoElement | null>;
  /** 第一格解出來了 */
  onReady?: () => void;
  /** 成品已經改由上面那張 canvas 顯示了，這一層就讓開（但**不能**卸載，卸載＝停止解碼） */
  hidden?: boolean;
  /**
   * 套了濾鏡／調節時，畫面上顯示的不是 <video> 本人，而是這張 GPU 畫布。
   * 它跟 <video> **套完全一樣的版面與變換** —— 裁切、旋轉、翻轉那一整套
   * 幾何完全沿用下面既有的那份（geoCssBox），一行都沒有另外算，
   * 所以「有沒有套濾鏡」不可能讓影片跑位。
   */
  glCanvas?: HTMLCanvasElement | null;
  /** 這一層在整排頁面裡被放大幾倍（物件自己的縮放）：決定影片要畫幾個像素 */
  onPage?: number;
  /** 動畫頁暫停時，真正顯示在畫面上的這個節點也必須停住。 */
  paused?: boolean;
}> = ({ image, boxW, boxH, style, videoRef, onReady, hidden, glCanvas, onPage = 1, paused = false }) => {
  const ref = useRef<HTMLVideoElement>(null);
  const readyRef = useRef(onReady); readyRef.current = onReady;
  /* App 裡播「同一段接很多次」的那一份，轉回開頭不停頓（見 videoLoop）。做好之前先不給網址，畫面是第一格那張 */
  const looped = !!nativeFileOf(image.src);
  const [made, setMade] = useState<{ src: string; loop: LoopFile | null } | null>(null);
  useEffect(() => {
    if (!looped) return;
    let on = true; const src = image.src;
    void takeLoop(src).then(loop => { if (on) setMade({ src, loop }); });
    return () => { on = false; dropLoop(src); };
  }, [image.src, looped]);
  const loop = looped && made?.src === image.src ? made.loop : null;
  const playSrc = !looped ? image.src : made?.src === image.src ? loop?.url ?? image.src : undefined;
  /* ── 形狀（圓角／外形／羽化）──────────────────────────────────────
     用 CSS 遮罩，來源是 previewMask —— **跟圖片那條路、跟匯出用的是同一支
     makeShapeMask**，所以邊緣與羽化的衰減曲線一模一樣，不是另外做一套。
     為什麼用 CSS 而不是畫在 canvas 上：影片的成品是交給瀏覽器合成的，
     一旦為了套形狀而把它畫進 2D 畫布，就等於把畫面從顯示卡讀回 CPU
     （實測一次 104 毫秒）。CSS 遮罩是合成器做的，不用回讀，而且
     **沒套濾鏡的影片也一樣有效**（那條路根本沒有 GPU 畫布）。 */
  const shapeKind = image.imgShape as string | undefined;
  const radiusPct = image.imgRadius || 0;
  const featherPct = image.feather || 0;
  /* 形狀怎麼表達交給 shapeParts —— 「拖曳互換時那層變暗」用的是同一支，
     所以暗下去的形狀跟影片現在的形狀一定一樣。
     單純圓角走 border-radius：不用解碼任何圖，拖滑桿就不會閃。 */
  const { cssRadius, maskUrl } = useMemo(
    () => shapeParts(image, boxW, boxH),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [boxW, boxH, radiusPct, featherPct, shapeKind],
  );
  /* 遮罩圖要**解碼完才換上去**。直接換的話，瀏覽器在解碼那幾十毫秒裡
     手上沒有遮罩可用，那一層就整個不見 —— 拖滑桿時就是一直閃。
     解碼中先沿用上一張；第一次還沒有上一張，那就維持「完全沒有遮罩」
     （也就是原本的方框），不會消失。 */
  const [liveMask, setLiveMask] = useState('');
  const liveMaskRef = useRef('');
  liveMaskRef.current = liveMask;
  useEffect(() => {
    if (!maskUrl) { setLiveMask(''); return; }
    let alive = true;
    /* 再壓一層 40ms 的合併：拖羽化滑桿時一秒會來六十個新數字，
       每一個都去編一張 PNG 再解碼，畫面就一路卡著。

       **第一次**不進這個合併（手上還沒有任何遮罩可以頂著）。
       原本不分第一次：拉下羽化之後要等 40 毫秒＋解碼才會有遮罩，而這段時間
       滑桿已經被拖到十幾了 —— 邊緣是「先完全不變，然後一次跳成很柔」，
       那一下看起來就是畫面閃了一下。第一張立刻做，之後才需要合併。 */
    const wait = liveMaskRef.current ? 40 : 0;
    const t = window.setTimeout(() => {
      const im = new Image();
      const done = () => { if (alive) setLiveMask(maskUrl); };
      /* decode() 比 onload 保險：onload 只保證「載進來了」，
         真正畫上去之前還要解一次碼 —— WebKit 在那一小段裡拿不到遮罩內容，
         整層會被當成「遮罩全黑」而不見。decode() 是解完才回來。 */
      im.src = maskUrl;
      if (typeof (im as any).decode === 'function') (im as any).decode().then(done, done);
      else { im.onload = done; im.onerror = done; }
    }, wait);
    return () => { alive = false; window.clearTimeout(t); };
  }, [maskUrl]);
  const maskCss: React.CSSProperties = liveMask
    ? {
      WebkitMaskImage: `url(${liveMask})`, maskImage: `url(${liveMask})`,
      WebkitMaskSize: '100% 100%', maskSize: '100% 100%',
      WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat',
    }
    : {};
  /* 同一個元素同時交給裡面的 ref 與外面的 videoRef */
  const setRef = (el: HTMLVideoElement | null) => {
    (ref as any).current = el;
    if (videoRef) videoRef.current = el;
  };
  useEffect(() => { const video = ref.current; return () => { if (video) closeWhenGone(video); }; }, []);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    // 動畫控制和即時繪製要共用畫面上那個解碼器，不然 getPreviewVideo 會替每個網址再建一個自動播放的影片
    const previous = previewVideos.get(image.src);
    if (previous && previous !== video && !previous.isConnected) {
      previous.pause();
      previous.removeAttribute('src');
      previous.load();
    }
    previewVideos.set(image.src, video);
    /* 真的交出第一格才算好：太早拿去畫，蘋果核心會把整個畫面卡住等它（見 videoSource 的 waiting） */
    whenFirstFrame(video, () => { videoStill.delete(video); if (ref.current === video) readyRef.current?.(); });
    return () => { videoStill.delete(video); if (previewVideos.get(image.src) === video) previewVideos.delete(image.src); };
  }, [image.src]);
  /* 播放檔還在準備（HDR 要一兩秒）：有濾鏡的先拿第一格去算，不然會先看到沒有濾鏡的樣子 */
  const stillFx = !playSrc && hasPhotoFx(image.fx);
  useEffect(() => {
    const video = ref.current;
    if (!video || !stillFx) return;
    let on = true;
    void nativeFirstFrame(image.src).then(async f => {
      if (!f || !on) return;
      const im = new Image(); im.src = f.url; await im.decode();
      if (on && ref.current === video) { videoStill.set(video, im); readyRef.current?.(); }
    }).catch(() => { /* 解不出來就等影片自己的畫面 */ });
    return () => { on = false; };
  }, [image.src, stillFx]);
  useEffect(() => {
    const video = ref.current;
    if (!video || !playSrc) return;
    bindLoop(video, loop);
    enablePreviewAudio(video, image.src);   // 編輯時聽得到這段影片的聲音（App 裡；同一段影片只有一個出聲）
    return () => { releasePreviewAudio(video); bindLoop(video, null); };
  }, [image.src, playSrc]);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (paused) video.pause();
    else video.play().catch(() => { /* 等待下一次使用者互動 */ });
  }, [paused, playSrc]);
  /* ── 圖片在形狀裡的位置與縮放（imgShapeX／Y／Zoom）──────────────────
     照片那條路是 drawImgBase 在畫的時候套上去的；影片沒有經過那一支，
     不然會「套了形狀之後怎麼拖都不會動」。這裡用完全同一條算式，
     只是換成 CSS：先開一個「形狀視窗」把影片按那個位置與大小擺好，
     外面那層再用形狀遮罩切出來。倍率 1、沒位移時，這個視窗剛好等於整個框。 */
  const shaped = isImgShaped(shapeKind);
  const shapeZoom = shaped ? clampImgZoom((image as any).imgShapeZoom) : 1;
  const innerW = boxW * shapeZoom;
  const innerH = boxH * shapeZoom;
  const shapeOff = (() => {
    if (!shaped) return { left: 0, top: 0 };
    const { rx, ry } = imgShapePan(boxW, boxH, shapeZoom);
    const cl = (v: any) => Math.max(-1, Math.min(1, Number(v) || 0));
    return {
      left: (boxW - innerW) / 2 + cl((image as any).imgShapeX) * rx,
      top: (boxH - innerH) / 2 + cl((image as any).imgShapeY) * ry,
    };
  })();

  const geo: GeoParams | undefined = image.geo;
  const cropped = !!geo && !isGeoIdentity(geo);
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v || !cropped) return;
    const on = () => { if (v.videoWidth) setNat({ w: v.videoWidth, h: v.videoHeight }); };
    on();
    v.addEventListener('loadedmetadata', on);
    /* 播放檔還沒好也要先照裁切擺第一格 */
    let live = true; void nativeFirstFrame(image.src).then(f => { if (live && f?.videoWidth) setNat(n => n ?? { w: f.videoWidth, h: f.videoHeight }); });
    return () => { live = false; v.removeEventListener('loadedmetadata', on); };
  }, [cropped, image.src]);
  /* 這裡是 fill 不是 contain：匯出是 drawImage(src, x, y, w, h)，直接把圖填滿
     整個框、不留信箱邊。預覽如果用 contain，只要圖層框的長寬比跟原圖差一點點
     （匯入時取整就會差），四周就會多出零點幾 px 的空白 —— 貼齊畫布邊緣時那就
     是一條白縫，而匯出沒有。用 fill 才跟匯出一致。 */
  /* 影片與 GPU 畫布是**疊在一起**的兩層，所以兩個都要絕對定位。
     影片「讓開」時不能改成 position:absolute 才讓畫布回到左上角；
     現在讓開只動透明度、影片一直在原位，要是還照文件流排，
     畫布就會被擠到影片正下方（實測整整低了一個圖層的高度）。 */
  const plain: React.CSSProperties = style
    ? { ...style, objectFit: 'fill', pointerEvents: 'none' }
    : { position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', objectFit: 'fill', pointerEvents: 'none' };
  const box = cropped && nat && innerW > 0 && innerH > 0
    ? geoCssBox(nat.w, nat.h, geo!, innerW, innerH)
    : null;
  /* 讓開只在「GPU 那張畫布真的在場」時才成立。
     不能只看 hidden（＝glLive），不然把濾鏡按回「原始」的那一格，
     glCanvas 已經變成 null、glLive 卻還是 true —— 影片被藏起來、
     畫布又不在，畫面就空了（實測連續空白 120 毫秒）。 */
  const stepAside = !!hidden && !!glCanvas;
  /* 讓開＝**什麼都不做**：影片一直在原位、一直是不透明的，
     只是被上面那張不透明的 GPU 畫布整片蓋住。

     為什麼可以這樣：這條路從來不把形狀遮罩交給 WebGL（videoGl 的 setMask
     一次都沒被呼叫過），形狀與羽化是套在**外面那一層**的 CSS 遮罩上的，
     影片與畫布一起被裁 —— 所以畫布必定是整片不透明的，底下的影片
     一個像素都露不出來。
     這樣做的好處是：萬一哪一格畫布是空的（著色器剛換、材質剛配好、
     軟體合成偶爾漏一格），看到的會是**底下那格影片**，而不是頁面的底色。
     那正是「第一次套特效會黑一下」的最後一個來源。

     （再往前一版是把影片縮成 1×1 想省合成成本。那會讓合成器手上留著
       「1 像素的那一層」再放大到整個框，換回來的那一格畫面就被拉得很扁 ——
       也就是「濾鏡切回原始時影片突然變扁」；尺寸一變也是一次版面變動，
       影片那一層要重新配置，中間會空一格。所以現在連大小都不動。） */
  const vid = (
    <video
      ref={setRef}
      src={playSrc}
      onError={loop ? () => setMade({ src: image.src, loop: null }) : undefined}   // 那一份播不了：改播原檔
      autoPlay
      loop
      muted
      playsInline
      preload="auto"
      poster={image.poster && image.poster !== image.src ? image.poster : undefined}   // 影片自己的第一格出來之前先顯示這張，不會先黑
      style={box
        ? {
          position: 'absolute', left: 0, top: 0,
          width: `${box.width}px`, height: `${box.height}px`,
          /* Tailwind 的 preflight 給 img/video 掛了 max-width:100%，
             那會把「來源原始寬度」直接夾成外框那麼寬 —— 變換算得再對，
             畫出來的還是錯的（實測 480px 被夾成 160px）。這裡要明講不要夾。 */
          maxWidth: 'none', maxHeight: 'none',
          transformOrigin: '0 0', transform: box.transform,
          pointerEvents: 'none',
        }
        : plain}
    />
  );
  /* GPU 畫布：跟上面那個 <video> 套同一份 style。
     它是 WebGL 畫布，**絕對不能**被 drawImage 到 2D 畫布上 ——
     那會強迫把畫面從顯示卡讀回 CPU，實測一次 104 毫秒，整個優勢就沒了。
     所以這裡是「直接掛在畫面上讓瀏覽器合成」，中間沒有任何一次回讀。 */
  /* 畫布在「還沒畫出任何東西」之前是**看不見**的。
     它一被掛上去就是蓋在影片上面的一層，而剛建立的 WebGL 畫布是
     300×150 的空緩衝區（實測：掛上去 33 毫秒之後才第一次畫）——
     那 33 毫秒它蓋著影片、自己又什麼都沒有，就是「第一次套濾鏡／套特效時
     閃黑一下」。畫出第一格（glLive）之後才顯形，中間完全看不到破綻。
     反過來也一樣：哪一格畫不出來（著色器還在編、材質還沒配好）就自動退回
     看不見，底下那個 <video> 立刻接手，不會露出背景。 */
  const glHost = glCanvas ? (
    <GlCanvasHost
      canvas={glCanvas}
      style={box
        ? {
          position: 'absolute', left: 0, top: 0,
          width: `${box.width}px`, height: `${box.height}px`,
          maxWidth: 'none', maxHeight: 'none',
          transformOrigin: '0 0', transform: box.transform,
          pointerEvents: 'none',
          opacity: stepAside ? 1 : 0,
        }
        : { ...plain, opacity: stepAside ? 1 : 0 }}
    />
  ) : null;

  /* 沒有濾鏡的影片：每一格用 Lanczos 縮到螢幕真正的像素，畫在影片上面這張畫布（見 filmFeed）。<video> 留在底下負責解碼；
     畫布還沒有畫面時看到的就是它，不會空一格 */
  const crisp = useRef<HTMLCanvasElement>(null), inGl = !!glCanvas, filmW = box ? box.width : innerW, filmH = box ? box.height : innerH;
  const boxK = box ? (() => { const m = /matrix\(([^)]+)\)/.exec(box.transform)?.[1].split(',').map(Number); return m ? Math.max(Math.hypot(m[0], m[1]), Math.hypot(m[2], m[3])) : 1; })() : 1;
  const filmBox = useRef({ w: filmW, h: filmH }); filmBox.current = { w: filmW, h: filmH };
  useLayoutEffect(() => { if (ref.current) setFilmScale(ref.current, onPage * boxK); }, [onPage, boxK]);
  useEffect(() => {
    const v = ref.current as any, cv = crisp.current; if (!v || !cv) return;
    if (inGl) { cv.style.opacity = '0'; delete cv.dataset.live; return; }
    let live = true, handle = 0; const timers: number[] = [], rvfc = typeof v.requestVideoFrameCallback === 'function';
    const paint = () => { const q = filmSize(v, filmBox.current.w, filmBox.current.h), to = filmSink(v), got = paintVideo(v, cv, q.w, q.h, !!to, q.over); if (!got) return; if (cv.dataset.live !== '1') { cv.dataset.live = '1'; cv.style.opacity = '1'; } if (to && got.px) to({ w: q.w, h: q.h, px: got.px, flip: got.flip }); };
    const next = () => { if (!live) return; paint(); handle = rvfc ? v.requestVideoFrameCallback(next) : requestAnimationFrame(next); };
    /* 停著跳時間點：新的那一格會晚一點才真的換上，多看幾次 */
    const hop = () => { for (const t of [0, 80, 240, 600]) timers.push(window.setTimeout(() => { if (live && v.paused) paint(); }, t)); };
    next(); if (rvfc) paint(); const off = onFilmAgain(v, paint); v.addEventListener('seeked', hop);
    return () => { live = false; off(); timers.forEach(clearTimeout); v.removeEventListener('seeked', hop); if (rvfc) v.cancelVideoFrameCallback?.(handle); else cancelAnimationFrame(handle); };
  }, [inGl, playSrc]);
  /* 停著的影片：大小變了要照新的大小重畫一次（播放中下一格自己會換） */
  const zoomNow = filmPage();
  useEffect(() => { if (!inGl && ref.current?.paused) refilm(ref.current); }, [filmW, filmH, onPage, boxK, zoomNow, inGl]);
  useEffect(() => { const c = crisp.current; return () => { if (c) c.width = c.height = 1; }; }, []);
  const film = <canvas ref={crisp} data-film-crisp="1" width={1} height={1} style={{ ...(vid.props.style as React.CSSProperties), opacity: crisp.current?.dataset.live === '1' && !inGl ? 1 : 0 }} />;
  const innerRaw = <>{vid}{film}{glHost}</>;
  /* 形狀視窗。沒有形狀時（shaped=false）它剛好等於整個框，
     等同於直接放 inner，一個像素都沒有變。 */
  const inner = (
    <div
      style={{
        position: 'absolute',
        left: `${shapeOff.left}px`, top: `${shapeOff.top}px`,
        width: `${innerW}px`, height: `${innerH}px`,
        pointerEvents: 'none',
      }}
    >
      {innerRaw}
    </div>
  );

  /* 描邊與發光。兩張都只跟形狀有關，所以只在那幾個值變動時才重算 ——
     影格再怎麼跑都不會碰到它們。 */
  const deco = useMemo(
    () => videoDeco(image, boxW, boxH, Math.min(2, typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [boxW, boxH, image.imgStrokeWidth, image.imgStrokeColor, image.imgStrokeDash, image.imgStrokeGap,
      image.imgGlow, image.imgGlowColor, image.imgRadius, image.feather, image.imgShape,
      image.scale, image.width, image.height],
  );

  /* 這裡**只有一種回傳結構**，而且不管有沒有形狀／描邊／發光都一樣。
     不依情況回傳三種不同深度的樹（裸 <video>／包一層／包兩層）——
     只要在這幾種之間切換，React 就會把 <video> 拆掉重建，
     而重建一個 <video> 等於重新載入：畫面會空一下、播放也從頭來。
     那正是「調整影片時它一直短暫消失」的其中一個來源。
     結構固定之後，切換效果只是換樣式，<video> 從頭到尾是同一個節點。

     外層只負責定位；中間那層才是原本那個 overflow:hidden ＋ 遮罩的盒子；
     發光在影片底下、描邊在影片上面（跟匯出的疊法一致）。
     光暈與描邊會長到框外面，所以它們**不能**放進中間那層。 */
  return (
    <div
      style={style
        ? { ...style, pointerEvents: 'none' }
        : { position: 'relative', width: '100%', height: '100%', pointerEvents: 'none' }}
    >
      {deco.glow ? <DecoCanvas cv={deco.glow} pad={deco.pad} w={boxW} h={boxH} /> : null}
      {/* 遮罩那張圖也掛一份在畫面上（1px、看不見）。
          上面雖然已經等 decode() 解完才換上去，但解好的那張只活在一個區域變數裡，
          回收之後 CSS 再要就得重解一次 —— 重解的那一小段 WebKit 會把整層當成
          「遮罩是空的」而不見，也就是羽化偶爾閃一下。掛著就一直是解好的狀態。 */}
      {liveMask ? (
        <img src={liveMask} alt="" aria-hidden="true"
             style={{ position: 'absolute', left: 0, top: 0, width: 1, height: 1, opacity: 0, pointerEvents: 'none' }} />
      ) : null}
      <div
        style={{
          position: 'absolute', left: 0, top: 0, width: '100%', height: '100%',
          /* 裁切過就要切掉框外的部分；單純圓角用 border-radius ＋ overflow 夾住，
             不必動用圖片遮罩（見上面 cssRadius 的說明）。 */
          /* 套了形狀又放大時，多出來的部分也在這裡切掉（遮罩本來就會擋，
             這一行是保險，免得放大很多倍時蓋到隔壁圖層）。 */
          overflow: (box || cssRadius || shaped) ? 'hidden' : undefined,
          borderRadius: cssRadius,
          pointerEvents: 'none',
          ...maskCss,
        }}
      >
        {inner}
      </div>
      {deco.stroke ? <DecoCanvas cv={deco.stroke} pad={deco.pad} w={boxW} h={boxH} /> : null}
    </div>
  );
};
export let scatterItemMap: Map<string, any> | null = null;
export const scatterItemOf = (id: string) => {
  if (!scatterItemMap) scatterItemMap = new Map(scatterShapeItems().map(i => [i.id, i]));
  return scatterItemMap.get(id) || scatterItemMap.get(`${id}-f`) || null;
};
