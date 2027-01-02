import {usePictureOutput} from '../utils/pictureOutput';
import { guideBeside } from '../utils/seamGuide';
import type { MultiPageTemplate } from '../utils/homeTemplates';
import { pinchRotation, pinchScale } from '../utils/pinchTransform';
import { collectRecording, videoReachesEnd, IncompleteVideoError } from '../utils/videoCompletion';
import { createLayoutExportImages } from '../utils/layoutExportImages';
import { shrinkSeamShared } from '../utils/seamlessPreview';
import { dropImgOnUnmount } from '../utils/imgRelease';
import { slideBack, revealBack } from '../utils/pageTransition';
import { texDotColorFor, texStripeColorFor } from '../utils/texColor';
import { centerActiveChip } from '../utils/centerChip';
import { isFancyMotion, fancyEntryDur, fancyMotionTag, fancyGroupMotion, fancyMotionLists, fancyMotionCfg } from '../utils/fancyMotion';
import { FANCY_KINDS, isFancyKind, fancyPathD, fancyGeometry, fancyAlphaMask, paintWithFancyMask, fancyRatio, fancyCanRandom, fancyFixedFrame, fancyHasParams, fancyPack, fancyStretchSize, FANCY_PARAM, FANCY_SIZE_DEFAULT, FANCY_JIT_DEFAULT, fancyHasJit, fancyJitDefault } from '../utils/fancyShapes';
import { SCORE_KINDS, isScoreKind, scorePathD, scoreRatio, scoreKindOf, scoreCanRandom } from '../utils/scoreShapes';
import { swatchEdge } from '../utils/swatch';
import { scoreRandomFeedback, SCORE_RANDOM_BTN } from '../utils/scoreFeedback';
import { BUBBLE_KINDS, bubblePathD, bubbleRatio, isNewBubbleKind, NO_SHRINK_KINDS } from '../utils/bubbleShapes';
import { PUZZLE_PIECES, isPuzzleKind, puzzlePathD, puzzleRatio, puzzleGlyph } from '../utils/puzzleShapes';
import { selectedKinds, paintSelectedAnimation } from '../utils/selectedAnimations';
import { BusyLayer } from './BusyLayer';
import { PanelWarmup } from './PanelWarmup';
import { boxOf, dropSheetMove, finishSheetMove, sheetMoveScale, sheetMoving, startSheetMove } from '../utils/sheetMove';
import { uiBox, uiPx } from '../utils/crossUi';
import { flashDashes, snapFlash } from '../utils/selectionFrame';
import { onScreenRevive } from '../utils/screenRevive';
import { grabPad } from './grabPad';
import { warmFontLabels } from './layoutPanels';
import { EditBar, EditBarTab, EDIT_BAR_PAD } from './EditBar';
import { snapHaptic, haptic } from '../utils/haptics';
import { useSelectHaptic } from '../utils/selectHaptic';
import { chooseSnap, snapCandidate, type SnapCandidate } from '../utils/dragSnap';
import { movingFast, watchDragSpeed } from '../utils/dragSpeed';
import { breatheSwapped, liftPhoto, prepareLift, quadOf, watchSwapFinger, type Quad, type SwapLift } from '../utils/swapLift';
import { holdTimeout } from '../utils/holdTimer';
import { hsvToHex, hexToHsv } from '../utils/hsv';
import React, { useState, useRef, useEffect, useLayoutEffect, useCallback, useMemo, useSyncExternalStore, startTransition } from 'react';
import { waveWarp } from '../utils/waveWarp';
import { paintTextBg, paintTextShadow, TEXT_SHADOW_DEFAULTS, TEXT_BG_DEFAULT, layoutText, drawTextRuns, drawUnderline, needsTextLayout, textInkShift, textInkShiftX, inkExtent, drawTextRunsAnimated, textFillStyle, setRunGradient, paintOuterStroke, paintTextDepth, paintDecoLines, textEffectPad, type TextLayout } from '../utils/textDeco';
import { createPortal, flushSync } from 'react-dom';
import { classicTextureSizeFromUi, classicTextureSizeToUi } from '../utils/classicTextureSize';
import { motion, AnimatePresence, Reorder } from 'motion/react';
import { useKeyboardRecovery } from '../utils/useKeyboardRecovery';
import { KeyboardSafeInput } from './KeyboardSafeInput';
import {CollageExportOptions,openCollageExportMenu} from './CollageExportOptions';
import { openGlassMenu, useNativeGlass } from '../utils/nativeGlass';
import { useCrossHeader } from '../utils/crossHeader';
import { openExportPage, exportPageProgress, exportPageRefresh, type ExportOptions } from '../utils/exportPage';
import { noteExportForReview } from '../utils/nativePhotos';
import { FileImage, Layers, X, Undo2, Redo2, MoreHorizontal, Share, ChevronDown, ArrowUp, ArrowDown, Lock, Sticker, Images, Minus, ImagePlus, Paintbrush, ArrowUpToLine, ArrowDownToLine } from 'lucide-react';
import './CrosspageChrome.css';
import { PAGE_MORPH_MS, captureLayoutGhosts, mountLayoutGhosts, fitLayoutGhosts, clearPageMorph, layoutLook, morphPageSize, pageObjectScale, paintPageMorph, type PageMorph } from '../utils/crosspagePageMorph';
import { tierOf } from '../utils/photoTiers';
import { previewRect, stageRect, workRect, useCrosspageGlass } from '../utils/crosspageGlass';
import { restackCopiedLayouts } from '../utils/crosspageDuplicate';
import { MediaPhotoIcon, MediaVideoIcon, MediaFileIcon, PhotoReplaceIcon, PhotoEditIcon, PhotoStyleIcon, PhotoCutoutIcon } from './CrossMediaIcons';
import { useCrosspageNativeControls, followPageControls, controlCentres, slidePageControls, refreshPageControls } from '../utils/crosspageNativeControls';
import { planCross, packCross, crossNow, CROSS_RIDE_CURVE, CROSS_RIDE_MS, type CrossLook, type CrossNode, type CrossPaint, type CrossPart, type CrossThing } from '../utils/crossRatio';
import { CrossStage, sortPieces, stageHex, type LiftView, type SortThing, type Stretch, groupFilms, type FilmGroup, type FilmSpot } from '../utils/crossStage';
import { liftWindow } from '../utils/objectLift';
import { useCrosspageNativeSheet } from '../utils/crosspageNativeSheet';
import { CROSS_DOCK_ENTER, CROSS_DOCK_EXIT, CROSS_SHEET_EASE, CROSS_SHEET_MS, crossEase } from '../utils/crosspageSheetMotion';
import { isWebPickerOpen, mediaPickerExit, watchMediaPicker, beginMediaPicker } from '../utils/pickerVisibility';
import { useDockReturnReady } from '../utils/dockReturnTiming';
import {collageVideoMime,type CollageVideoFormat,videoScaleFor,videoBitrateFor,VIDEO_RES_CHOICES} from '../utils/collageVideoFormat';
import {canExportHeic} from '../utils/heicExport';
import {exportHeic} from '../utils/heicExport';
import { isMobileDevice, MOBILE_MAX_PIXELS } from '../utils/exportLimits';
import { exportTiled, lastTiledFailure, tiledEmulated } from '../utils/tiledExport';
import { isNative } from '../utils/isNative';
import { nativeImage } from '../utils/nativeImage';
import { stabilityLog } from '../utils/stability';
import { idleDefaults, idleSpeedToUi, idleSpeedFromUi, glintSpeedToUi, glintSpeedFromUi, glintZoomSpeedToUi, glintZoomSpeedFromUi, blinkSpeedToUi, blinkSpeedFromUi, delayToUi, delayFromUi, holdToUi, holdFromUi, hasSpeedRange, rangedSpeedToUi, rangedSpeedFromUi, entrySpeedDefaultUi, SHARED_MID, toShared, fromShared, actualOnScale, floorActual } from '../utils/animationDefaults';
import { ArrowLeft, ChevronLeft, Download, Plus, Trash2, RotateCw, Sliders, SlidersHorizontal, UserRound, LayoutGrid, Sparkles, Asterisk, MoveUp, MoveDown, Check, RefreshCw, Maximize2, Move, Smartphone, Image as ImageIcon, Crop, Palette, Magnet, Type, Bold, Italic, Underline, Copy, GalleryHorizontal, ChevronRight, Heart, Circle, Square, Star, Hexagon, Blocks, MessageCircle, Bookmark, Volume2, VolumeX, Shapes, Film, Play, Pause } from 'lucide-react';
import { Icon } from './Icon';
import { ClassicVectorScene, sceneRectBounds, unionSceneBounds, type SceneBounds } from './ClassicVectorScene';
import { HEART_MAIN, HEART_ICON, unitShapeD, hexStarPoints, radialD, radialParts, radialPartD, spinnerAlpha } from '../utils/heartShapes';
import { blurAlpha, setBlurRebuildListener, isBlurShape, blurShapeBaseD, drawBlurredShape, blurShapeDefault, blurLookValue } from '../utils/blurShapes';
import {SHAPE_ORDER,SHAPE_SECTIONS,orderBy,type ShapeSection} from '../utils/pickerOrder';
import {MASK_SHAPE_ITEMS,isBackdropMask,maskGeometry,maskDefaults,drawBackdropMask,maskPlan,trimBackdropMasks} from '../utils/backdropMasks';
import { templateFile } from '../utils/layoutShare';
import {cellPhotoPlacement,cellTurned,CELL_COVER_BLEED} from '../utils/layoutCellPhoto';
import {BackdropMaskControls} from './BackdropMaskControls';
import { paintCachedClassicGlow } from './ClassicGlowCache';
import { photoSeamEdges, photoSeamSpans, drawSeamBleed, isSeamRaster, type SeamEdges, type SeamSpan } from '../utils/photoSeams';
/** 影片貼著頁面邊緣或被上面的照片蓋住的那幾邊（見 utils/photoSeams）：影片在預覽裡是 <video>，
 *  沒辦法像照片那樣只延伸最外面一排像素，改成整格往那幾邊多放大 1.5 個畫面像素（約 1%，看不出來）。
 *  多出來的被頁面邊緣切掉、或藏在上面那張底下 —— 放大縮小時邊緣不管落在哪，都不會透出白縫。
 *  選中框、吸附、匯出的座標都不動 */
function videoSeamStyle(image: any, moving: boolean, k = 1): { outer: React.CSSProperties; inner: React.CSSProperties } {
  const base: React.CSSProperties = { position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', pointerEvents: 'none' };
  const none = { outer: base, inner: base };
  if (!(image.width > 0) || !(image.height > 0) || moving || !isSeamRaster(image)) return none;
  /* 影片跟照片同一套：照片的邊是畫在頁面同一層裡的，邊落在哪裡就跟頁面、分割線同一套取整，所以貼齊就沒有縫。
     影片是 <video>，iPhone 會把它單獨一層、位置大小各自取整，邊緣就會跟頁面差到一個像素 —— 那就是一直消不掉的細縫，
     縮放到某些倍率又剛好消失。
     做法：
     ‧ 外面這層（一般的方框、overflow:hidden）才是畫面上看到的影片邊緣，它跟照片、頁面走同一套版面取整。
       貼著整條頁面最外圈或被上面照片蓋住的邊，跟照片一樣往外多 3 個螢幕像素（被頁面切掉／藏在照片底下）；
       貼著分割線的邊不延伸，剛好切在分割線上。
     ‧ 裡面的 <video> 每邊再多 2 個螢幕像素，被外面那層切掉 —— 影片那一層怎麼取整都碰不到看得到的邊。
     螢幕像素用 --preview-inverse-scale 換算（每一格縮放都會更新），放大縮小都一樣。 */
  const pg = previewSeamPage, under = previewSeamUnder.get(image.id);
  const cx = image.x + image.width / 2, cy = image.y + image.height / 2;
  const hw = image.width * image.scale / 2, hh = image.height * image.scale / 2, T = 1e-3;
  const L = cx - hw, R = cx + hw, Tp = cy - hh, B = cy + hh;
  const onDivider = (x: number) => { if (!pg || !(pg.width > 0)) return false; const j = Math.round(x / pg.width); return j > 0 && j < pg.count && Math.abs(x - j * pg.width) <= T; };
  const outer = pg ? [Math.abs(L) <= T, Math.abs(R - pg.width * pg.count) <= T, Math.abs(Tp) <= T, Math.abs(B - pg.height) <= T] : [false, false, false, false];
  const aligned = [onDivider(L), onDivider(R), false, false].map((d, i) => d || outer[i] || !!under?.[i]);
  if (!aligned.some(Boolean)) return none;
  const px = [0, 1, 2, 3].map(i => (outer[i] || under?.[i]) ? 3 : 0);
  const u = (n: number) => `(${n} * var(--preview-inverse-scale, 1px))`;
  return {
    outer: { ...base, overflow: 'hidden', left: `calc(-1 * ${u(px[0])})`, top: `calc(-1 * ${u(px[2])})`,
      width: `calc(100% + ${u(px[0] + px[1])})`, height: `calc(100% + ${u(px[2] + px[3])})` },
    /* 裡面的影片：原本的框，再整個放大一點點（現在的倍率下每邊約 4 個螢幕像素，縮小到一半仍有 2 個），
       多出來的被外面那層切掉 */
    inner: (() => {
      const sw = image.width * image.scale * Math.max(.05, k), sh = image.height * image.scale * Math.max(.05, k);
      return { position: 'absolute', pointerEvents: 'none', left: `calc(${u(px[0])})`,
        top: `calc(${u(px[2])})`, width: `calc(100% - ${u(px[0] + px[1])})`, height: `calc(100% - ${u(px[2] + px[3])})`,
        transformOrigin: 'center center', transform: `scale(${1 + 8 / Math.max(1, sw)}, ${1 + 8 / Math.max(1, sh)})` } as React.CSSProperties;
    })(),
  };
}
/** 預覽用：每張照片哪幾段貼著上面的照片（照片貼照片），由編輯器每次畫面更新時算好 */
let previewSeamSpans: Map<string, SeamSpan[]> = new Map();
/** 影片用：只有「照片貼照片」（不含頁面），以及頁面大小（判斷整條頁面最外圈） */
let previewSeamUnder: Map<string, SeamEdges> = new Map();
let previewSeamPage: { width: number; height: number; count: number } | null = null;
import { settledSortSeams } from '../utils/sortSeams';
import { swapFloatingMedia } from '../utils/swapFloatingMedia.mjs';
import { SeamlessAmountSlider } from './SeamlessLayout';
import {LayoutPhotoSurface,layoutGeomPreviews,layoutPieces,seeThrough,type LayoutPieces} from './LayoutPhotoSurface';
import {ensurePreviewCopy,ensurePreviewCopies,previewSrc, sharpNeed, previewPhotoCount,usePreviewCopies,setPreviewZoom,previewZoom,forgetPreviewCopies,setPreviewGesture} from '../utils/previewCopies';
import { previewSurfaceDpr, previewEffectLongEdge } from '../utils/previewSurfaceBudget';
import {registerTrim, trimMemory} from '../utils/memoryPressure';
import {releaseSelectedMotionSurfaces} from '../utils/selectedMotionWarp';
registerTrim('selected-animation-surfaces', releaseSelectedMotionSurfaces);
import {screenCTM} from '../utils/screenCTM';
import {subscribeCellPhoto,updateCellPhoto,primeCellPhoto,setEditingCell} from '../utils/liveCellPhoto';
import { FONT_PREVIEW_INDEX, FONT_PREVIEW_CELL } from '../utils/fontPreviewIndex';
import { isFontDownloaded, isFontDownloading, onFontStoreChange } from '../utils/fontStore';
import { preloadHanConvert, convertForFontSync, convertForFont } from '../utils/hanConvert';
import {drawStableText, drawGlowText, hasEmoji, shadowOnly} from '../utils/stableText';
import {warmPhotoEffectsWhenIdle,warmMasksAfterPanelOpens} from '../utils/fxWarmup';
import { ExportActionLift } from './ExportActionLift';
import { renderSeamlessLayout } from '../utils/seamlessLayout';
import { TEMPLATE_MAP } from '../utils/layoutTemplates';
import {SOLID_PLUS_PATH,emptyCellSeparators} from '../utils/photoCellChrome';
import { FONTS, FONT_CATEGORIES, FONT_SAMPLE, FontCategory, DEFAULT_FONT, SYMBOL_FONT, ensureFont, ensureItalic, knownItalic, fontCssLoaded, waitForFont, fontStack, prepareFontSample, primeCanvasFont, ensureTextFonts, downloadFontFully } from '../utils/fonts';
import { videoPoster } from '../utils/videoPoster';
import { canEncodeFrames, encodeCanvasFrames, seekVideosTo } from '../utils/frameExactVideo';
import { sourceHasAlpha, lutMaxAmount, warmPhotoFxSurface, markDirectSource } from '../utils/photoFx';
import { strokeAlphaContour } from '../utils/alphaStroke';
import { PhotoFx, ADJUST_KEYS, applyPhotoFx, releasePhotoFxSurface, settlePhotoFx, hasPhotoFx, loadLut, getLoadedLut, bakePhotoFxLut, lutDefaultAmount, colorKeyOf, getNoisePattern, warmEditorLuts } from '../utils/photoFx';
import {awaitPhotoIdle,deferHeavyWork,holdPhotoInteraction,isPhotoInteractionBusy} from '../utils/photoInteractionIdle';
import { press, watchPress } from '../utils/tapPress';
import { get2dWide } from '../utils/colorSpace';
import { FX_DEFS, warmFx } from '../utils/glEffects';
import {DEFAULT_COLORS,SHAPE_COLORS,STROKE_COLORS,TEXT_COLORS as NEW_TEXT_COLORS} from '../utils/colorPalettes';
import {effectControlValue,effectStoredValue,effectControlMin,effectControlStep} from '../utils/effectControlValues';
import {effectPreset} from '../utils/effectPresets';
import {effectDetailIcon} from '../utils/effectDetailIcons';
import { orderEffectCards } from '../utils/effectDisplayOrder';
import { saveDraft, loadDraft, clearDraft, hasDraft, archiveLayoutProject, markLayoutProjectSaved, newLayoutProjectId } from '../utils/collageDraft';
import { CLASSIC_COORDINATE_VERSION, joinLegacyPages } from '../utils/classicPageCoordinates';
// 匯出成品一律走這一支（內建 toBlob 的看門狗，見那個檔案的說明）
import { canvasToUrl } from '../utils/blobUrl';
import { SYMBOLS, SYMBOL_LAYOUT } from '../utils/symbols';
import {
  measureSymbolInk, measureSymbolInkAtSize, measureSymbolStickerInk, measureSymbolAdvance, clearSymbolInkCache,
  symbolTextPresentation, rasterizeSymbolAnimationLayers, symbolBreatheScale, countSymbolAnimationBeats,
} from '../utils/symbolGeometry';
/* 從「圖案」借過來的那批圖形：清單、按鈕小圖、算圖全部跟創意拼圖共用同一份 */
import {
  GLYPH_HOLES, GLYPH_BTN, holeImgRatio, getHoleImg, isImageHole, isTextHole, drawHoleShape, holeOverflow, glowAmount, glowToUi, glowFromUi, SHAPE_TEX_COLOR,
  texOf, paintStripes,
  HoleShapeItem, HOLE_ITEM_CROSS, HOLE_ITEM_CROSS_O, HOLE_ITEMS_EXTRA, STAR_BURST_ITEMS, glintDefaultGlow, paintTex, holeCanStretch, paintTextureInsideOutline,
  glyphInk, glyphFont, clefSizeToUi, clefSizeFromUi, fillShapePath, patternPathBounds,
  isClefTex, CLEF_TEX_DEFAULTS, CLEF_STRIPE_MAX, CLEF_STRIPE_MIN, clefGapToUi, clefGapFromUi, clefStripeToUi, clefStripeFromUi,
} from '../utils/holeShapes';
import { SHAPE_IMAGES, ICON_IMAGES } from '../utils/shapeImages';
import { installCanvasShadowSpace } from '../utils/canvasShadowSpace';
installCanvasShadowSpace();
import { PHOTO_BLENDS, PHOTO_SHADOW_DEFAULTS, photoBlend, photoShadow, shadowReach, paintPhotoShadow, blendLayer } from '../utils/photoStyle';
import { isVectorShape, VECTOR_SHAPES } from '../utils/vectorShapes';
import { STAR_BURSTS, glintHasRing } from '../utils/starBursts';
import { applyFrameZoom, snapFrame, snapFrames, axisAligned, crispStroke, frameDash, STRETCH_BAR, stretchBarLong } from '../utils/selectionFrame';
import { TRACK_SQUARE_KINDS, trackSquareCenters, trackSquaresD, STITCH_LINE_KINDS, stitchGapDefault, stitchPitch, stitchLineD, shapePathD } from '../utils/shapePaths';
export { TRACK_SQUARE_KINDS, trackSquaresD, STITCH_LINE_KINDS, stitchGapDefault, shapePathD };
import { isFrameShape, paintFrameShape, frameRangeDefault, FRAME_ITEMS, frameIconURL, setFrameShapeD, setFrameShapeItem, setFrameSprite, FRAME_SLIDERS, SCATTER_KINDS_DEFAULT, FRAME_SCATTER, isScatterFrame, scatterAllNoGlow, POLAROID_FORMATS, POLAROID_DEFAULT_FORMAT, polaroidGeom, polaroidBox, polaroidResize, loadFramePhoto, onFramePhotoReady, framePhotoReady, polaroidPhotoRect, photoCellOf, switchPhotoCell, photoCellHit, polaroidWindowAt, polaroidWindowRect, setPhotoCell, type FrameOpts, type FrameSprite } from '../utils/frameShapes';
import { isMistFrame, MIST_RANGE_DEFAULT, MIST_FEATHER_DEFAULT, MIST_ROUND_DEFAULT, MIST_TEX_SIZE_DEFAULT, MIST_TEX_GAP_DEFAULT, mistGapToUi, mistGapFromUi, mistRangeToUi, mistRangeFromUi, mistSizeToUi, mistSizeFromUi } from '../utils/mistFrame';
import { paintPattern, PatternOpts, isStripeLikeTex, stripeDirArg, gingAngleUi, gingDirOf, GINGHAM_N_MAX, GINGHAM_N_DEFAULT, ginghamDefaultFor, polaGingFromUi, polaGingToUi, POLA_GING_DEFAULT, TEX_OPTIONS, TEX_SWATCHES, STRIPE_DIRS, stripeBand, STRIPE_A, STRIPE_B,
  STRIPE_N_DEFAULT, STRIPE_N_MAX, isGridTex } from '../utils/pattern';
import { maskTextureSquashFromUi, maskTextureSquashToUi } from '../utils/maskTexture';
import { PatternLayer } from './PatternLayer';
import { ComposeStudio } from './ComposeStudio';
import { closeOnLeave } from '../utils/videoClose';
import { VIDEO_ACCEPT, loadVideoEl, isVideoEl, releaseVideoEl, currentVideoSource, shrinkFrame, enablePreviewAudio, releasePreviewAudio, suspendPreviewAudio, resumePreviewAudio } from '../utils/videoSource';
import { hydrateNativeFile, nativePathOf, fileSrc, nativePlugin, nativeVideoFile, rememberNativeFile } from '../utils/nativeBridge';
import { VideoGl } from '../utils/videoGl';
import { cutoutPhoto } from '../utils/photoCutout';
import { selectFailText } from '../utils/subjectSelect';
import { normalizeImageFiles } from '../utils/imageLoader';
import { RAW_ACCEPT as RAW_ACCEPT_IMG, MEDIA_ACCEPT, PHOTO_EXTS, RAW_EXTS, VIDEO_EXTS } from '../utils/fileTypes';
import { IgPreview } from './IgPreview';
import { SaveButton } from './SaveButton';
import type { RequestExit } from '../types';
import { DEFAULT_GEO, GeoParams, composeCanvas, fitCropToAspect, isGeoIdentity, geoFrameCanvas, geoReach, geoCssBox } from '../utils/compose';
import {
  ObjectMotionConfig, ObjectMotionFrame, CLASSIC_OBJECT_MOTION_DEFAULT, OBJECT_IN_KINDS,
  SYMBOL_OBJECT_IN_KINDS, OBJECT_IDLE_KINDS, GLINT_IDLE_KINDS, classicObjectMotionOf, objectMotionFrame,
  motionDurationFromUi, motionUiFromDuration,
} from '../utils/objectMotion';
import { easeMotionFrame } from '../utils/motionEase';
import { smooth } from '../utils/canvasDissolve';
import { preferredVideoFrameRate } from '../utils/videoFrameRate';
import { useSmoothSlider, snapToStep } from '../utils/smoothSlider';
import { LiveRange } from './LiveRange';

import { pushHistory as pushHistoryEntry } from '../utils/history';
import { shapeMiterLimit, shapeInkCache, measureShapeInk, fillTrackSquares, strokeOutlineBody, shapeGlowBlurs, SPECIAL_LINE_KINDS, stitchKindD, GRID_SHAPE_KINDS, GRID_DOT_KINDS, DUAL_COLOR_SHAPE_KINDS, CUTOUT_SHAPE_KINDS, compositeOuterKind, compositeInnerDefault, DOUBLE_CONTOUR_SHAPE_KINDS, COMPOSITE_SHAPE_KINDS, lineEndsOf, SHAPE_DEFAULT_COLOR, shapeSupportsFeather, shapeFeatherBlur, drawFeatheredShapeBody, strokeTexCache, strokeWithTexture, stripeCountFor, isArrowShape, isOutlineShape, SHAPE_FIT, compositeInnerKind, insetShapePath, pathSamples, circleFits, circleFitOf, circleInsetMatrix, compositeInnerPath, compositeOutlineInk, drawCompositeShapeBody, strokeCompositeShape, cornerR, roundRectPath, isImgShaped, imgShapeBox, imgShapeXform, withImgOutline, imgShapeInk, imgShapePathIn } from '../utils/gridShapePaint';
import type { TrackOutline } from '../utils/gridShapePaint';
import { FX_ROOT_TOOLS, FX_ALL_AMOUNTS, FX_DETAIL, FX_SUB_TOOLS, FX_PARAM_DEFAULTS } from '../utils/fxParamDefaults';
export { FX_PARAM_DEFAULTS } from '../utils/fxParamDefaults';
export { shapeMiterLimit, measureShapeInk, fillTrackSquares, strokeOutlineBody, shapeGlowBlurs, SPECIAL_LINE_KINDS, stitchKindD, GRID_SHAPE_KINDS, GRID_DOT_KINDS, DUAL_COLOR_SHAPE_KINDS, CUTOUT_SHAPE_KINDS, compositeInnerDefault, DOUBLE_CONTOUR_SHAPE_KINDS, COMPOSITE_SHAPE_KINDS, lineEndsOf, SHAPE_DEFAULT_COLOR, shapeSupportsFeather, shapeFeatherBlur, drawFeatheredShapeBody, strokeWithTexture, stripeCountFor, isArrowShape, isOutlineShape, SHAPE_FIT, insetShapePath, compositeOutlineInk, drawCompositeShapeBody, strokeCompositeShape, cornerR, roundRectPath, isImgShaped, imgShapeBox, imgShapeXform, withImgOutline, imgShapeInk, imgShapePathIn } from '../utils/gridShapePaint';
export type { TrackOutline } from '../utils/gridShapePaint';
SPECIAL_LINE_KINDS.add('stitch-plus'); SPECIAL_LINE_KINDS.add('stitch-x'); SPECIAL_LINE_KINDS.add('slash');

/* 樣式頁多出來的三顆：跟旁邊的圖示同樣的線條粗細 */
const StyleGlyph = ({ d, fill }: { d: string; fill?: string }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {fill && <path d={fill} fill="currentColor" stroke="none" opacity=".45" />}<path d={d} />
  </svg>
);
const STYLE_GLYPHS: Record<string, React.ReactNode> = {
  shadow: <StyleGlyph d="M6.5 4h7A2.5 2.5 0 0 1 16 6.5v7a2.5 2.5 0 0 1-2.5 2.5h-7A2.5 2.5 0 0 1 4 13.5v-7A2.5 2.5 0 0 1 6.5 4z" fill="M17.5 8.2a2.6 2.6 0 0 1 2.5 2.6v6.6a2.6 2.6 0 0 1-2.6 2.6h-6.6a2.6 2.6 0 0 1-2.6-2.5h5.8a3.5 3.5 0 0 0 3.5-3.5z" />,
  blend: <StyleGlyph d="M14.5 9.5a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0zM20.5 14.5a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0z" fill="M14.3 9a5.5 5.5 0 0 1-4.6 6 5.5 5.5 0 0 1 4.6-6z" />,
  imgShadow: 'light_mode',
  imgShadowBlur: <StyleGlyph d="M12 8.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7zM12 3.4v.1M12 20.5v.1M3.4 12h.1M20.5 12h.1M5.9 5.9l.1.1M18 18l.1.1M18.1 5.9l-.1.1M6 18l-.1.1" />,
  imgShadowDist: <StyleGlyph d="M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4" />,
  imgShadowAngle: <StyleGlyph d="M12 3.8a8.2 8.2 0 1 0 0 16.4 8.2 8.2 0 0 0 0-16.4zM12 12l4.4 3.6" />,
  imgShadowColor: 'palette',
};
const SHADOW_TOOLS: [keyof typeof STYLE_GLYPHS & string, string, number, number, number][] = [
  ['imgShadow', '強度', 0, 100, 0],
  ['imgShadowBlur', '模糊', 0, 100, PHOTO_SHADOW_DEFAULTS.imgShadowBlur],
  ['imgShadowDist', '距離', 0, 100, PHOTO_SHADOW_DEFAULTS.imgShadowDist],
  ['imgShadowAngle', '方向', 0, 360, PHOTO_SHADOW_DEFAULTS.imgShadowAngle],
  ['imgShadowColor', '顏色', 0, 0, 0],
];
const STYLE_TOOLS: [string, string][] = [['shadow', '陰影'], ['blend', '混合']];

/** 影片的影子只看外框（圓角、形狀、羽化、描邊），不讀影片畫面。w、h 含描邊，ext＝描邊佔的寬度 */
const videoSilhouette = (o: Partial<FloatingImage>, w: number, h: number, ext: number): HTMLCanvasElement => {
  const k = Math.min(1, 1024 / Math.max(w, h)), W = Math.max(2, Math.round(w * k)), H = Math.max(2, Math.round(h * k)), e = ext * k;
  if (o.feather && !e) return makeShapeMask(W, H, o.imgRadius || 0, o.feather, o.imgShape);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!, r = o.imgRadius ? cornerR(o.imgRadius, W - e * 2, H - e * 2) + e : 0;
  withImgOutline(g, 0, 0, W, H, o.imgShape, r, r, p => { g.fillStyle = '#000'; p ? g.fill(p) : g.fill(); });
  return c;
};

export const ImageAdjustPanel: React.FC<ImageAdjustPanelProps> = ({
  img, set, lutList, loadingLut, setLoadingLut, lutRevision, setLutRevision,
  adjustSub: adjustSubProp, setAdjustSub, effectCard: effectCardProp, setEffectCard: setEffectCardProp, effectDetail: effectDetailProp, setEffectDetail: setEffectDetailProp,
  shapeMenu, setShapeMenu, shapeTool, setShapeTool, tuneTool, setTuneTool,
  setTuningEdge, openComposeFor, composeOpen, onLeaveCompose, hideShape, hideCompose, onlyFilterTune, deferSlider, onSliderOpenChange, inlineSlider,
  isolateFxUpdates, onAdjustmentStart, onAdjustmentCommit, alphaHint, warmFxFor, styleOnly, styleMoved,
}) => {
const adjustSub = styleOnly ? 'shape' : styleMoved && adjustSubProp === 'shape' ? 'filter' : adjustSubProp;
/* 選中哪一顆特效、細項有沒有打開：面板自己先記一份、馬上換。
   這兩個值放在整個跨頁拼圖那一層 —— 每點一次卡片整個編輯器都要重新 render，
   滑桿就比按鈕慢一拍。現在面板自己的狀態先變（只重畫面板），上層低優先度跟上。 */
const [effectCard, setEffectCardLocal] = useState(effectCardProp);
const [effectDetail, setEffectDetailLocal] = useState(effectDetailProp);
useLayoutEffect(() => { setEffectCardLocal(effectCardProp); }, [effectCardProp]);
useLayoutEffect(() => { setEffectDetailLocal(effectDetailProp); }, [effectDetailProp]);
const setEffectCard = (id: string) => { setEffectCardLocal(id); startTransition(() => setEffectCardProp(id)); };
const setEffectDetail = (v: boolean) => { setEffectDetailLocal(v); startTransition(() => setEffectDetailProp(v)); };
const [detailTool,setDetailTool] = useState('');
useEffect(() => { setDetailTool(''); }, [effectCard,img.id]);
const [,setLocalFx] = useState<PhotoFx>(img.fx || {});
const liveFx = useRef<PhotoFx>(img.fx || {});
/* 回到「濾鏡」或「特效」時，把目前套用中的那一顆捲到工具列正中間（在兩端的就
   捲到盡頭為止）；什麼都沒套＝「原始」，停在最前面。在畫出來之前設好，不會先閃最前面。 */
const stripRef = useRef<HTMLDivElement>(null);
useLayoutEffect(() => {
  const strip = stripRef.current;
  if (!strip || (adjustSub !== 'filter' && adjustSub !== 'effect')) return;
  const f = liveFx.current;
  let selector = '';
  if (adjustSub === 'filter') { if (f.lut && f.lut !== 'none') selector = `[data-lut-card="${CSS.escape(f.lut)}"]`; }
  else {
    const on = FX_ROOT_TOOLS.find(([id]) => ((f as any)[fxAmountId(id)] || 0) !== 0);
    if (on) selector = `[data-fx-card="${CSS.escape(on[0])}"]`;
  }
  const center = () => {
    const el = selector ? strip.querySelector<HTMLElement>(selector) : null;
    if (!el) { strip.scrollLeft = 0; return !selector; }
    const er = el.getBoundingClientRect(), sr = strip.getBoundingClientRect();
    strip.scrollLeft += (er.left + er.width / 2) - (sr.left + sr.width / 2);
    return true;
  };
  if (!center()) requestAnimationFrame(center);
}, [adjustSub, img.id]);
const pendingCommit = useRef<ReturnType<typeof setTimeout> | null>(null);
/* 調整滑桿：白點由瀏覽器原生即時移動（不受控），交給編輯器的值一幀一次。
   非隔離模式下白點如果綁在整個編輯器的 state 上，每動一下都要等整棵重畫完
   白點才前進 —— 物件一多就變成一幀一幀地跳。 */
const editorDrag = useRef(false);
const editorFrame = useRef(0);
const editorPending = useRef<{ deliver: (v: number) => void; v: number } | null>(null);
const flushEditorSlider = () => {
  if (editorFrame.current) cancelAnimationFrame(editorFrame.current);
  editorFrame.current = 0;
  const p = editorPending.current; editorPending.current = null;
  if (p) p.deliver(p.v);
};
useEffect(() => () => { if (editorFrame.current) cancelAnimationFrame(editorFrame.current); }, []);
const sliderInput = useRef(false);
const lutChoiceSerial = useRef(0);
useEffect(()=>{lutChoiceSerial.current++;setLoadingLut(null);return()=>{lutChoiceSerial.current++;};},[img.id]);
const sliderHeld = useRef(false);
const releaseBackgroundHold=useRef<(()=>void)|null>(null);
const commitAdjustmentRef = useRef(onAdjustmentCommit);
commitAdjustmentRef.current = onAdjustmentCommit;
useLayoutEffect(() => {
  if(!isolateFxUpdates)return;
  liveFx.current = img.fx || {};
  setLocalFx(liveFx.current);
},[img.id,img.fx,isolateFxUpdates]);
const finishAdjustment = () => {
  /* 造型分頁的滑桿（羽化、圓角…）不走 setFx，pendingCommit 一直是 null —— 所以放手時
     就直接 return，拖的值從來沒寫回文件：畫面上有羽化，但面板讀到的還是 0，
     下一次一碰滑桿白點就跳回 0。按下過滑桿就一定要寫回。 */
  const started=sliderHeld.current;
  sliderHeld.current=false;
  releaseBackgroundHold.current?.();releaseBackgroundHold.current=null;
  if(pendingCommit.current === null){if(started)commitAdjustmentRef.current?.();return;}
  deliverDeferredFx();
  clearTimeout(pendingCommit.current);pendingCommit.current=null;
  setLocalFx(liveFx.current);
  commitAdjustmentRef.current?.();
};
useEffect(() => () => {
  releaseBackgroundHold.current?.();releaseBackgroundHold.current=null;
  if(pendingCommit.current !== null){clearTimeout(pendingCommit.current);pendingCommit.current=null;commitAdjustmentRef.current?.();}
},[]);
const fx = isolateFxUpdates ? liveFx.current : (img.fx || {});
/* 點卡片（特效、濾鏡、原始）時：面板（卡片的框、下面那根滑桿）先換好、先畫出來，
   照片的效果下一格才套。不在同一個點擊裡先把效果整個算完、面板才跟著重畫 ——
   手指一按卡片的按壓動畫就出來了，滑桿卻要等效果算完才換，看起來就是「慢一拍」。 */
// 排程時記下當時那一張的 set：換選別張照片時也只會寫回原本那一張
const deferredFx = useRef<{ raf: number; wait?: any; next: PhotoFx; owner: string; set: ImageAdjustPanelProps["set"] } | null>(null);
/* 連按特效排隊（12/7 實機：App 剛開第一輪快速換特效，網頁程序當機，WebKit 回報原因是當機不是記憶體）：
   第一次用某個特效要編譯、配置大貼圖，GPU 還在做上一顆就又丟下一顆。這裡量「交出去之後那一格花多久」，
   很久（第一次準備）就等同樣長的時間再交下一顆；中間按的只留最後一顆。平常（已準備好）一格 16ms，不會等 */
const fxCoolUntil = useRef(0);
const deliverDeferredFx = () => {
  const d = deferredFx.current; if (!d) return;
  cancelAnimationFrame(d.raf); clearTimeout(d.wait); deferredFx.current = null;
  const at = performance.now();
  d.set({fx:d.next}, {deferred:true});
  requestAnimationFrame(() => requestAnimationFrame(() => { const dt = performance.now() - at; if (dt > 80) fxCoolUntil.current = performance.now() + Math.min(dt, 1200); }));
};
useEffect(() => () => deliverDeferredFx(), []);
const setFx = (patch: Partial<PhotoFx>, deferApply = false) => {
  deferHeavyWork();
  const next = {...(isolateFxUpdates ? liveFx.current : fx),...patch};
  if(isolateFxUpdates){
    liveFx.current=next;
    if(!sliderInput.current)setLocalFx(next);
    if(pendingCommit.current !== null)clearTimeout(pendingCommit.current);
    pendingCommit.current=setTimeout(()=>{if(!sliderHeld.current){deliverDeferredFx();finishAdjustment();}},180);
    if(deferApply){
      // 兩格之後：第一格讓 React 把面板畫出來，第二格再算效果
      // 排隊中的卡片只能被「同一張」的新卡片取代；換了別張先把舊的送出去
      if (deferredFx.current && deferredFx.current.owner !== img.id) deliverDeferredFx();
      if (deferredFx.current) {
        cancelAnimationFrame(deferredFx.current.raf);
        clearTimeout(deferredFx.current.wait);
      }
      const job={raf:0,wait:0 as any,next,set,owner:img.id};
      const go=()=>{if(deferredFx.current!==job)return;const left=fxCoolUntil.current-performance.now();if(left>0){job.wait=setTimeout(go,left);return;}deliverDeferredFx();};
      job.raf=requestAnimationFrame(()=>{job.raf=requestAnimationFrame(go);});
      deferredFx.current=job;
      return;
    }
  }
  deliverDeferredFx();
  set({fx:next}, {deferred:false,delta:patch});
};
const fxVal = (key: string, dflt: number) => (fx as any)[key] ?? dflt;
/* 卡片牆的縮圖來源。
   影片不能直接用 img.src —— 卡片是把網址塞進 <img> 重畫的，
   而 <img src="blob:…mp4"> 永遠載不出來，整面卡片會是空的。
   匯入時已經烤了一張第一格（poster），拿它當來源，卡片就跟圖片長得一樣。
   （創意拼圖是在外面就把 src 換成 poster 了，所以那邊照樣走 img.src。） */
const panelIsVideo = !!(img.isVideo || img.vid || (typeof HTMLVideoElement !== 'undefined' && img.img instanceof HTMLVideoElement));
const videoUrl = panelIsVideo ? (img.img instanceof HTMLVideoElement ? (img.img.currentSrc || img.img.src) : img.src) || img.src : '';
/* 沒有縮圖（匯入時第一格還沒解出來、或那時烤失敗）：當場從第一格烤一張。
   烤好之前先用空白卡，絕不把影片網址塞給 <img>。 */
const knownPoster = panelIsVideo && img.poster && img.poster !== videoUrl ? img.poster as string : '';
const [madePoster, setMadePoster] = useState<{ url: string; poster: string } | null>(null);
useEffect(() => {
  if (!panelIsVideo || knownPoster || !videoUrl) return;
  let live = true;
  void videoPoster(videoUrl).then(p => { if (live && p) setMadePoster({ url: videoUrl, poster: p }); });
  return () => { live = false; };
}, [panelIsVideo, knownPoster, videoUrl]);
const cardSrc = !panelIsVideo ? img.src
  : knownPoster || (madePoster?.url === videoUrl ? madePoster.poster : BLANK_CARD_SRC);
useEffect(()=>{
  /* 濾鏡縮圖很便宜：面板一出現、閒下來就算；特效那排照舊晚一點（見 primeCardThumbs） */
  return primeCardThumbs(cardSrc,lutList);
},[cardSrc]);

/* ── 兩段式的那幾顆（形狀／描邊／發光）按下去要立刻有反應 ──────────────
 *
 * 同一排裡，圓角與羽化點下去會變白 —— 因為它們只是把下面的滑桿換掉，
 * 按鈕本人還留在原位。形狀／描邊／發光是「兩段式」的：點下去整排會被
 * 子選單換掉，那顆按鈕根本來不及被畫成選中的樣子。
 *
 * 本來的做法是「先亮 150ms 再換頁」，但那 150ms 在手上就是「按了沒馬上進去」。
 * 改成換頁完全不延遲，回饋交給 CSS 的 :active —— 手指一碰按鈕就變白
 * （比 click 還早，因為 :active 在按下的當下就套用），放開時頁面已經換好了。
 * 兩件事同時成立：立刻進分頁，而且按下去看得到它亮。 */

/* 點特效卡片＝只留這一顆（其他整組歸零）；
   長按＝疊在現在這些上面，好幾個同時生效（再長按一次就關掉那一顆）。 */
const pickEffect = (id: string) => {
  // 底圖用專屬的 GPU 畫布。在這裡編譯無關的共用縮圖 context 會卡住點擊，之後還要全部再編譯一次
  if (FX_DETAIL[id]&&!isolateFxUpdates) warmFx(id);
  setEffectCard(id);
  setEffectDetail(false);
  const amountId = fxAmountId(id);
  const on = fxVal(amountId, 0) !== 0;
  /* 打開一顆特效＝從頭來過：所有特效的參數**連細項一起**打回預設，
     再把這一顆的強度設成預設值 —— 跟編輯頁一模一樣
     （見 ImageEditor 的 handleEffectToolSelect）。
     已經亮著的那一顆再點一次只是要開細項面板，它自己那幾根維持現況。 */
  const patch: any = { ...FX_PARAM_DEFAULTS };
  if (on) for (const k of (FX_CARD_KEYS[id] || [amountId])) delete patch[k];
  else patch[amountId] = FX_ON_AMOUNT[id] ?? 100;
  setFx(patch, true);
};

/* 長按 450ms＝疊加，並把接著那一次 click 吃掉 */

/* 佈局裡的格子沒有「形狀」——羽化／發光／描邊都會長到格子外面，
   而格子是被裁切的，畫出來會被切掉；圓角則已經有佈局那根共用滑桿。 */
/* 去背圖：不給特效（著色器會把透明處算壞），「造型」改叫「外觀」、只留描邊與發光 */
const alphaState = useImgIsAlpha(img?.vid ? undefined : img?.src, img?.vid ? false : alphaHint);
const isAlphaImg = alphaState === true;
/** 去背圖面板：正在挑哪一個顏色（null＝兩根滑桿那一頁） */
const [alphaColor, setAlphaColor] = useState<null | 'stroke' | 'glow'>(null);
/* 去背圖兩根滑桿的顯示值：跨頁拼圖拖滑桿時不會重畫這個面板（isolateFxUpdates），
   數字要自己記，不然滑桿動了、旁邊的數字還停在舊的 */
const [alphaVals, setAlphaVals] = useState<{ id: string; s?: number; g?: number }>({ id: '' });
const CATS = ([
  ['filter', 'palette', '濾鏡'],
  ['tune', 'tune', '調節'],
  ['effect', 'magic_button', '特效'],
  ['shape', 'shapes', '造型'],
  // 構圖圖標跟「編輯」那邊用同一顆（crop）
  ['compose', 'crop', '構圖'],
] as const).filter(c => !((hideShape || styleMoved) && c[0] === 'shape') && !(hideCompose && c[0] === 'compose') && !(isAlphaImg && c[0] === 'effect')
    && !(onlyFilterTune && c[0] !== 'filter' && c[0] !== 'tune' && c[0] !== 'effect'))
  .map(c => (isAlphaImg && c[0] === 'shape' ? [c[0], c[1], '外觀'] : c) as readonly [string, string, string]);
useEffect(() => { if (isAlphaImg && adjustSub === 'effect') setAdjustSub('filter' as any); }, [isAlphaImg, adjustSub]);
useEffect(() => { if (onlyFilterTune && adjustSub !== 'filter' && adjustSub !== 'tune' && adjustSub !== 'effect') setAdjustSub('filter' as any); }, [onlyFilterTune, adjustSub]);
const shapeTools = isAlphaImg ? SHAPE_TOOLS.filter(t => t[0] === 'stroke' || t[0] === 'glow') : SHAPE_TOOLS;
const shapeSubTools = (menu: string) => (SHAPE_SUB_TOOLS[menu] || []).filter(t => !(isAlphaImg && t[0] === 'imgStrokeDash'));
/* 打開特效頁：在這張圖實際用的 GPU 畫布上，把每個特效預先畫一次（跟編輯頁同一套）。
   iPhone 的 GPU 要到第一次真的畫才建管線，一顆動輒幾百毫秒 —— 不預熱的話，第一次點某個特效
   就會像「點了沒反應」。手指在動或剛操作過就先等（awaitPhotoIdle），一次只做一顆，不搶畫面。 */
useEffect(() => {
  if (adjustSub !== 'effect' || !warmFxFor || isAlphaImg) return;
  let dead = false;
  void (async () => {
    for (const [id] of FX_ROOT_TOOLS) {
      await awaitPhotoIdle();
      if (dead) return;
      try { warmFxFor(id); } catch { /* 預熱失敗不影響使用 */ }
      await new Promise(r => setTimeout(r, 40));
    }
  })();
  return () => { dead = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
}, [adjustSub, img?.id, !!warmFxFor, isAlphaImg]);

// 編輯同款的圓形工具鈕
/* icon 傳字串＝用圖示字型那一顆；傳一個元素＝直接畫那個元素。
   形狀那幾顆走後者：圖示字型是**子集化過的**（只包含專案已經用到的那些），
   隨手加一個新名字它並不在字型裡，畫面上就會直接顯示成那串英文字。
   形狀本來就有現成的向量路徑，畫出來還比圖示更清楚。 */
const toolBtn = (id: string, label: string, icon: string | React.ReactNode, active: boolean, adjusted: boolean, onClick: () => void) => (
  <button key={id} onClick={onClick} className="tool-cell flex flex-col items-center gap-1 shrink-0 group w-16">
    {/* 按下去的回饋：只是稍微放大一點點，別的都不動。
        不用「放大到跟選中一樣大（1.10）＋ 150ms 的 transition-all」——
        那一圈是 40px，1.10 等於上下各長 2px，而且是慢慢脹上去的；
        下面又緊接著文字，往下長的那 2px 被文字擋著、往上那 2px 是空的，
        看起來就變成「圖標往上跑了一下」。
        現在只長 1.05（上下各 1px）、而且 90ms 就到位，
        是「按到了」的一下，不是一段會被眼睛追著看的位移。
        底色與顏色維持原本的 150ms，跟大小分開跑，才不會又混在一起。 */}
    <div
      style={{
        transitionProperty: 'transform, background-color, color',
        transitionDuration: '90ms, 150ms, 150ms',
        transitionTimingFunction: 'cubic-bezier(0.2, 0.8, 0.3, 1)',
      }}
      data-tool-disc={active ? 'on' : 'off'}
      className={`w-10 h-10 rounded-full flex items-center justify-center ${active ? 'bg-white text-black scale-110' : 'bg-white/5 text-white group-hover:bg-white/10 group-active:scale-105'}`}
    >
      {/* 未選中時讓整顆圖標一次合成後再降低透明度；若 SVG 內有線條交會，
          不會因每段半透明描邊重複混色而在交界處變白。 */}
      <span data-tool-glyph={active ? 'on' : 'off'} className={`flex items-center justify-center transition-opacity duration-150 ${active ? 'opacity-100' : 'opacity-40 group-hover:opacity-70'}`}>
        {typeof icon === 'string' ? <Icon name={icon} className="text-lg" fill={active} /> : icon}
      </span>
    </div>
    <span data-tool-label={active ? 'on' : 'off'} className={`text-[9px] font-bold uppercase tracking-tighter whitespace-nowrap ${active ? 'text-white' : 'text-white/20'}`}>{label}</span>
    <div className={`w-1 h-1 rounded-full mt-0.5 transition-all duration-200 ${adjusted ? 'bg-white opacity-100 scale-100' : 'bg-transparent opacity-0 scale-50'}`} />
  </button>
);

// 編輯同款的滑桿（label 在左、數字在右、track 一樣是 custom-range）
// 上面那一行（名稱＋數值）往下挪一點，不要貼著上面的細線。
// hideChrome：拖這根滑桿的期間把圖片的選取框整組收起來（形狀分頁用）
const editorSlider = (
  label: string, value: number, min: number, max: number,
  onVal: (v: number) => void,
  /** 放在滑桿左邊、取代名稱的東西（濾鏡、特效的禁止圖標） */
  lead?: React.ReactNode,
  hideChrome = false,
  /* 一格多大。預設 1；羽化這種「低段位差一點就差很多」的用 0.5 才調得準。 */
  step = 1,
  /** 預設值（滑桿自己的刻度）：雙擊白點回到這裡（見 utils/sliderTouch） */
  dflt?: number,
  /** 值照 step 連續變、數字只顯示整數（圓角、羽化、陰影：一格一格跳看得出來） */
  whole = false,
) => {
  const shown = (v: number) => whole ? String(Math.round(v)) : step < 1 ? v.toFixed(1) : String(v);
  const input = (cls: string) => (
    <input
      /* 換濾鏡＝換一根新的滑桿（白點直接在新的強度）。key 裡要有濾鏡：不然同一根滑桿會沿用，
         而點卡片時剛排了寫回的計時，下面那行 ref 不會去更新白點 —— 白點要等寫回之後才跳過去。 */
      key={`${img.id}|${adjustSub}|${tuneTool}|${shapeTool}|${effectCard}|${detailTool}|${adjustSub === 'filter' ? (fx.lut || '') : ''}`}
      type="range" aria-label={label || (adjustSub === 'tune' ? TUNE_TOOLS.find(t => t[0] === tuneTool)?.[1] ?? TUNE_TOOLS[0][1] : undefined)} min={min} max={max} step="any"
      data-default={dflt === undefined ? undefined : String(dflt)}
      defaultValue={value}
      ref={el=>{if(el && !editorDrag.current && (!isolateFxUpdates || pendingCommit.current===null))el.value=String(value);}}
      onChange={e => {
        // 白點連續；值照原本的刻度取整（發光強度只有 20 格也不再一格一格跳）。
        const v=snapToStep(Number(e.target.value),min,max,step);
        if(isolateFxUpdates){
          // 單獨的編輯不會讓這個面板重新 render，直接改數值標籤
          const row=e.currentTarget.closest('[data-adjust-slider]');
          const number=row?.querySelector('[data-adjust-number]');
          if(number)number.textContent=shown(v);
        }
        const deliver=(x:number)=>{sliderInput.current=true;try {onVal(x);} finally {sliderInput.current=false;}};
        if(isolateFxUpdates){deliver(v);return;}
        editorDrag.current=true;
        editorPending.current={deliver,v};
        if(!editorFrame.current)editorFrame.current=requestAnimationFrame(flushEditorSlider);
      }}
      onPointerDown={hideChrome ? () => setTuningEdge(true) : undefined}
      onPointerUp={e => { flushEditorSlider(); editorDrag.current=false; e.currentTarget.value=String(snapToStep(Number(e.currentTarget.value),min,max,step)); if (hideChrome) setTuningEdge(false); }}
      onPointerCancel={() => { flushEditorSlider(); editorDrag.current=false; if (hideChrome) setTuningEdge(false); }}
      onTouchEnd={() => { flushEditorSlider(); editorDrag.current=false; }}
      onKeyUp={() => { flushEditorSlider(); editorDrag.current=false; }}
      onLostPointerCapture={hideChrome ? () => setTuningEdge(false) : undefined}
      className={cls}
    />
  );
  /* 排成一排：名稱在左、軌道在中間、數值在右，上面那一排字整個拿掉。
     軌道用 dense 那一版 —— 原本那版刻意往左右各溢出 32px（讓圓點可以滑到
     邊緣外），排成一排時會壓到兩邊的字。 */
  /* 左右兩欄同寬，滑桿剛好在螢幕正中間；不管左邊有沒有字、是字還是圖標，每一頁的滑桿都一樣長、停在同一個地方。
     外層左右各留 32，這裡往外借 16：線的長度＝以前最長的那一根（調節頁），沒有變短。 */
  if (inlineSlider) return (
    <div className="flex items-center" style={{ marginInline: -16, columnGap: 2.8 }} data-adjust-slider>
      <div className="shrink-0 flex items-center justify-center" style={{ width: 46 }}>
        {lead ?? <span className="text-[10px] font-black text-white/40 uppercase pointer-events-none whitespace-nowrap" style={label.length > 3 ? { letterSpacing: '.04em' } : { letterSpacing: '.2em', marginRight: '-.2em' }}>{label}</span>}
      </div>
      <div className="slider-wrap relative flex-1 min-w-0 h-11 flex items-center touch-none">
        {input('custom-range dense')}
      </div>
      <div className="shrink-0 flex items-center justify-center" style={{ width: 46 }}>
        <span data-adjust-number className="text-xs font-sans tabular-nums font-bold bg-white/10 px-2 py-0.5 rounded text-center min-w-[2.6rem]">{shown(value)}</span>
      </div>
    </div>
  );
  return (
    <div className="w-full pt-1.5" data-adjust-slider>
      <div className="flex items-center justify-between gap-2 mb-0.5">
        <span className="text-[10px] font-black text-white/40 uppercase tracking-[0.2em] pointer-events-none shrink-0">{label}</span>
        <span data-adjust-number className="text-xs font-sans tabular-nums font-bold bg-white/10 px-2 py-0.5 rounded shrink-0">{whole ? shown(value) : value}</span>
      </div>
      <div className="slider-wrap relative h-11 flex items-center justify-center touch-none">
        {input('custom-range')}
      </div>
    </div>
  );
};


// 固定 5rem 的全寬滑桿加上 6rem 的參數按鈕，兩個拼圖共用
const fxDetailOpen = adjustSub === 'effect' && effectDetail && !!effectCard;
const detailTools = (FX_DETAIL[effectCard] || (FX_SUB_TOOLS[effectCard] || []).map(
 ([k,l,,mn,mx,d]) => [k,l,mn,mx,d] as [string,string,number,number,number]))
 // 設了 rootParam 的特效沒有「強度」（固定 100）：那一列換成它的那個參數。
 .map(t => { const r = FX_ROOT_PARAM[effectCard]; return r && t[0] === effectCard ? [r.id, r.label, r.min, r.max, r.def] as [string,string,number,number,number] : t; });
const detailActive = detailTools.find(t=>t[0]===detailTool) || detailTools[0];

const pickLut = async (l: (typeof lutList)[number]) => {
  const request=++lutChoiceSerial.current;
  // eager：使用者正在等這一顆，不排隊（背景預載那一支才要等空檔）
  if (l.url && !getLoadedLut(l.id)) {
    setLoadingLut(l.id);
    const loaded=await loadLut(l.id,l.url,true);
    if(request!==lutChoiceSerial.current)return;
    setLoadingLut(null);
    if(!loaded)return;
  } else setLoadingLut(null);
  /* 強度用跟編輯頁同一份預設值（F3 是 70、F12 是 50…）——
     這裡不能一律 100，不然同一顆濾鏡在拼圖裡就比編輯頁濃。 */
  setFx({ lut: l.id, lutAmount: lutDefaultAmount(l.id) }, true);
  /* lutRevision 在整個跨頁拼圖那一層：同一次點擊裡一起更新的話，面板（卡片框、滑桿）要等整個
     編輯器重畫完才一起出來。低優先度：面板先換好，其他的下一刻跟上（跟特效卡片同一招）。 */
  startTransition(() => setLutRevision(n => n + 1));
};
/** 滑桿左邊的禁止圖標：回到沒套濾鏡、沒開特效的樣子（以前要捲到最前面按「原始」） */
const resetLook = (kind: 'filter' | 'effect') => (
  <button type="button" data-reset-look={kind} data-fx-card={kind === 'effect' ? '' : undefined} data-haptic="tick" aria-label="原始"
    onClick={() => {
      if (kind === 'filter') { const none = lutList.find(l => !l.url); if (none) void pickLut(none); return; }
      setEffectCard(''); setEffectDetail(false); setFx({ ...FX_PARAM_DEFAULTS }, true);
    }}
    className="w-11 h-11 flex items-center justify-center text-white/60 active:scale-90 transition-transform">
    <Icon name="reset_look" className="text-xl" />
  </button>
);

// 目前這一段要放什麼
const sliderArea = (() => {
  if (adjustSub === 'filter') {
    if (!fx.lut || fx.lut === 'none') return null;
    /* 滑桿一律 0～100；存的是實際強度（0～這顆濾鏡的最大強度，見 LUT_MAX_AMOUNT） */
    const cap = lutMaxAmount(fx.lut);
    return editorSlider('強度', Math.min(100, Math.round((fx.lutAmount ?? cap) * 100 / cap)), 0, 100,
      v => setFx({ lutAmount: v * cap / 100 }), inlineSlider ? resetLook('filter') : undefined, false, 1, 100);
  }
  if (adjustSub === 'tune') {
    const t = TUNE_TOOLS.find(x => x[0] === tuneTool && (x[0] !== 'opacity' || (!styleMoved && (img.opacity ?? 100) !== 100))) || (deferSlider ? null : TUNE_TOOLS[0]);
    if (!t) return null;
    const isOpacity = t[0] === 'opacity';
    return editorSlider(
      '', isOpacity ? (img.opacity ?? 100) : fxVal(t[0], t[5]), t[3], t[4],
      v => isOpacity ? set({ opacity: v }) : setFx({ [t[0]]: v }), undefined, false, 1, isOpacity ? 100 : t[5],
    );
  }
  if (adjustSub === 'effect') {
    if (fxDetailOpen && detailActive) {
      const [key,label,mn,mx,dflt]=detailActive;
      return editorSlider(label,effectControlValue(key,fxVal(key,dflt)),effectControlMin(key,mn),mx,
        v=>setFx({[key]:effectStoredValue(key,v)}),undefined,false,effectControlStep(key),effectControlValue(key,dflt));
    }
    if (!effectCard) return null;
    /* 有些特效的「強度」沒有意義（馬賽克調到一半只是把原圖疊回來），
       那種就在 FX_DEFS 裡設了 rootParam：最外層這根直接調它指定的參數。 */
    const rootP = FX_ROOT_PARAM[effectCard];
    if (rootP) {
      return editorSlider(
        rootP.label, fxVal(rootP.id, rootP.def), rootP.min, rootP.max,
        v => setFx({ [rootP.id]: v }), inlineSlider ? resetLook('effect') : undefined, false, 1, rootP.def,
      );
    }
    // 其餘一律只有一根「強度」，跟編輯一樣
    const amountId = fxAmountId(effectCard);
    return editorSlider('強度', fxVal(amountId, 0), 0, 100, v => setFx({ [amountId]: v }), inlineSlider ? resetLook('effect') : undefined, false, 1, FX_ON_AMOUNT[effectCard] ?? 100);
  }
  if (adjustSub === 'shape') {
    if (styleOnly && shapeMenu === 'blend')
      return editorSlider('透明度', img.opacity ?? 100, 0, 100, v => set({ opacity: v }), undefined, true, 1, 100);
    if (styleOnly && shapeMenu === 'shadow') {
      const t = SHADOW_TOOLS.find(x => x[0] === shapeTool) || SHADOW_TOOLS[0];
      if (t[0] === 'imgShadowColor') return swatchStrip(img.imgShadowColor || PHOTO_SHADOW_DEFAULTS.imgShadowColor, STROKE_COLORS, c => set({ imgShadowColor: c }), true);
      return editorSlider(t[1], (img as any)[t[0]] ?? t[4], t[2], t[3], v => set({ [t[0]]: v }), undefined, true, .1, t[4], true);
    }
    const sub = SHAPE_SUB_TOOLS[shapeMenu];
    const subTool = sub?.find(t => t[0] === shapeTool);
    if (subTool) {
      // 描邊色跟發光色用同一組色票
      if (subTool[0] === 'imgStrokeColor') return swatchStrip(img.imgStrokeColor, STROKE_COLORS, c => set({ imgStrokeColor: c }), true);
      if (subTool[0] === 'imgGlowColor') return swatchStrip(img.imgGlowColor, GLOW_COLORS, c => set({ imgGlowColor: c }), true);
      const k = subTool[0] as 'imgStrokeWidth' | 'imgGlow' | 'imgStrokeDash' | 'imgStrokeGap';
      // 形狀的滑桿都會動到圖片邊緣，拖的時候把選取框收起來。
      // 羽化的「範圍」是佔短邊的百分比，只有 50 段太粗，改成 0.5 一格。
      const preciseStroke = k === 'imgStrokeWidth' || k === 'imgStrokeGap';
      return editorSlider(
        subTool[1], preciseStroke ? (((img[k] as number) || 0) * 10) : ((img[k] as number) || 0),
        subTool[3], subTool[4],
        v => set({ [k]: preciseStroke ? v / 10 : v }), undefined, true, .1, preciseStroke ? subTool[5] * 10 : subTool[5], true,
      );
    }
    // 形狀那一頁沒有滑桿，上面那一段就留白
    if (shapeMenu === 'imgShape') return null;
    const t = SHAPE_TOOLS.find(x => x[0] === shapeTool);
    if (t && (t[0] === 'imgRadius' || t[0] === 'feather')) {
      const key = t[0] as 'imgRadius' | 'feather';
      // 數字一律整數（不顯示小數點）
      return editorSlider(
        t[1], (img[key] as number) || 0, t[3], t[4],
        v => set({ [key]: v }), undefined, true, .1, t[5], true,
      );
    }
    return null;
  }
  return null;
})();

/* 跨頁拼圖把造型搬去「樣式」之後，去背圖的編輯頁就是一般的濾鏡、調節、構圖 */
const alphaPanel = isAlphaImg && !styleOnly && !styleMoved;
const sliderShown = !alphaPanel && (fxDetailOpen || !!sliderArea);
useEffect(() => { onSliderOpenChange?.(sliderShown); }, [sliderShown, onSliderOpenChange]);

/* 去背圖：只能調描邊與發光。兩根滑桿各一排，顏色鈕在滑桿右邊（跟文字的描邊／發光同一款）。
   外層的手勢處理跟一般面板一模一樣，拖滑桿的復原紀錄、先讓滑桿順的機制都照舊。 */
if (alphaState === null) return <div className="h-full bg-[#0A0A0A]" aria-busy="true" />;
if (alphaPanel) {
  /* 描邊：滑桿看起來 0～100，實際值是 0～10（原本的 10 分之一） */
  const mine = alphaVals.id === img.id ? alphaVals : { id: img.id } as typeof alphaVals;
  const strokeUi = mine.s ?? Math.max(0, Math.min(100, Math.round((img.imgStrokeWidth || 0) * 10)));
  const glowUi = mine.g ?? Math.max(0, Math.min(100, Math.round(((img.imgGlow || 0) / 20) * 100)));
  const row = (label: string, value: number, onVal: (v: number) => void, color: string, colors: readonly string[], which: 'stroke' | 'glow') => (
    <div className="flex items-center gap-3 px-2">
      <div className="flex-1 min-w-0 space-y-1.5" data-adjust-slider="">
        <div className="flex justify-between items-center">
          <span className="text-[11px] font-bold text-white/70">{label}</span>
          <span className="text-xs font-sans tabular-nums font-bold bg-white/10 px-2 py-0.5 rounded text-white">{value}</span>
        </div>
        <div className="slider-wrap" style={{ height: 16 }}>
          <SmoothRange min={0} max={100} step={1} value={value} onValue={v => onVal(Math.round(v))} className="premium-slider w-full" />
        </div>
      </div>
      <ColorPick compact label={`${label}顏色`} value={color} colors={colors as string[]}
        onPick={c => set(which === 'stroke' ? { imgStrokeColor: c } : { imgGlowColor: c })}
        onOpen={() => setAlphaColor(which)} />
    </div>
  );
  return (
    /* 版型跟符號／文字的編輯頁同一款：從上面開始排、標題在滑桿上方、右邊數值、顏色鈕在滑桿右側 */
    <div className="h-full overflow-y-auto bg-[#0A0A0A]" data-alpha-panel=""
      onClickCapture={e=>{if((e.target as Element).closest('button'))deferHeavyWork();}}
      onPointerDownCapture={isolateFxUpdates ? e=>{
        deferHeavyWork();
        if((e.target as Element).closest('input[type=range],.slider-wrap')){releaseBackgroundHold.current?.();releaseBackgroundHold.current=holdPhotoInteraction();sliderHeld.current=true;onAdjustmentStart?.();}
      } : undefined}
      onPointerUpCapture={isolateFxUpdates ? finishAdjustment : undefined}
      onPointerCancelCapture={isolateFxUpdates ? finishAdjustment : undefined}
      onKeyUpCapture={isolateFxUpdates ? finishAdjustment : undefined}>
      {alphaColor ? (
        /* 跟其他顏色頁同一款（ColorPickerPage）：最上面一顆「返回」，下面是色票與色相／飽和度／明度 */
        <div className="max-w-md mx-auto px-4 pt-2 pb-6 h-full">
          <ColorPickerPage
            value={(alphaColor === 'stroke' ? img.imgStrokeColor : img.imgGlowColor) || '#FFFFFF'}
            colors={[...(alphaColor === 'stroke' ? STROKE_COLORS : GLOW_COLORS)]}
            onPick={c => set(alphaColor === 'stroke' ? { imgStrokeColor: c } : { imgGlowColor: c })}
            onBack={() => setAlphaColor(null)} />
        </div>
      ) : (
        <div className="max-w-md mx-auto px-4 space-y-3.5 pt-4 pb-12">
          {row('描邊', strokeUi, v => { setAlphaVals(p => ({ ...(p.id === img.id ? p : { id: img.id }), s: v })); set({ imgStrokeWidth: v / 10 }); }, img.imgStrokeColor || '#FFFFFF', STROKE_COLORS, 'stroke')}
          {row('發光', glowUi, v => { setAlphaVals(p => ({ ...(p.id === img.id ? p : { id: img.id }), g: v })); set({ imgGlow: (v / 100) * 20 }); }, img.imgGlowColor || '#FFFFFF', GLOW_COLORS, 'glow')}
        </div>
      )}
    </div>
  );
}

return (
  <div data-cross-image-editor={styleOnly ? 'style' : 'edit'} className="h-full flex flex-col justify-end"
    onClickCapture={e=>{if((e.target as Element).closest('button'))deferHeavyWork();}}
    onPointerDownCapture={isolateFxUpdates ? e=>{
      deferHeavyWork();
      if((e.target as Element).closest('input[type=range],.slider-wrap')){releaseBackgroundHold.current?.();releaseBackgroundHold.current=holdPhotoInteraction();sliderHeld.current=true;onAdjustmentStart?.();}
    } : undefined}
    onPointerUpCapture={isolateFxUpdates ? finishAdjustment : undefined}
    onPointerCancelCapture={isolateFxUpdates ? finishAdjustment : undefined}
    onKeyUpCapture={isolateFxUpdates ? finishAdjustment : undefined}>

    {/* 固定 5rem 滑桿與 6rem 細項列，不改變預覽空間。 */}
    <div
      data-cross-photo-slider={sliderArea?"shown":"empty"} className={`flex flex-col justify-center shrink-0 overflow-hidden bg-[#111] px-8`}
      style={{ height: '5rem', borderBottom: '1px solid rgba(255,255,255,0.05)' }}
    >
      {deferSlider && sliderArea ? (
        /* key 一變就重播一次：每點一顆工具鈕，滑桿都是「從下面浮上來」 */
        <div key={`${adjustSub}|${tuneTool}|${shapeTool}|${effectCard}|${fx.lut || ''}`}
             className="w-full animate-in fade-in slide-in-from-bottom-2 duration-200">
          {sliderArea}
        </div>
      ) : sliderArea}
    </div>

    {/* 2. 工具列（6rem、px-4、gap-2、深一階的底色） */}
    <div ref={stripRef} className="flex items-center px-4 overflow-x-auto no-scrollbar gap-2 bg-[#080808] shrink-0"
         style={{ height: '6rem' }}>
      {/* 濾鏡卡片：外觀跟「編輯」完全一樣 —— 縮圖是這張照片套上這顆濾鏡的樣子，
          名稱壓在下緣，選中的那顆是內描邊的白框（不佔版面、不會位移）。 */}
      {adjustSub === 'filter' && lutList.map((l, li) => {
        if (!l.url) return null;   // 「原始」改成滑桿左邊的禁止圖標
        const active = (fx.lut || 'none') === l.id;
        return (
          <button
            key={l.id}
            data-lut-card={l.id}
            aria-pressed={active}
            onClick={() => { if (!active) void pickLut(l); }}
            className="flex flex-col items-center gap-2 shrink-0 group w-[64px]"
          >
            <div className="relative w-full h-[76px] look-card bg-[#111] overflow-hidden">
              <div className="absolute inset-0 bg-[#1a1a1a]" />
              <CardThumbFast src={cardSrc} delay={li * 24}
                         cacheKey={`${cardSrc}|lut:${l.id}|${getLoadedLut(l.id)?'ready':'pending'}`}
                         fx={{ lut: l.id, lutAmount: lutDefaultAmount(l.id) }} />
              {loadingLut === l.id && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                  <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                </div>
              )}
              <div className="absolute inset-x-0 bottom-0 h-[16px] bg-[#0b0b0b]/90 flex items-center justify-center pb-[4px]">
                <span className={`text-[8px] font-black uppercase tracking-widest leading-none ${active ? 'text-white' : 'text-white/60'}`}>
                  {l.name}
                </span>
              </div>
              {active && <span data-sel-ring="wide" aria-hidden="true" />}
            </div>
          </button>
        );
      })}

      {/* 圖片透明度已從調節拿掉；只有舊專案裡已經調過透明度的那張還會出現這顆，讓它能調回 100 */}
      {adjustSub === 'tune' && TUNE_TOOLS.filter(([id]) => id !== 'opacity' || (!styleMoved && (img.opacity ?? 100) !== 100)).map(([id, label, icon, , , dflt]) =>
        toolBtn(id, label, icon, tuneTool === id,
          id === 'opacity' ? (img.opacity ?? 100) !== 100 : fxVal(id, dflt) !== dflt,
          () => setTuneTool(id))
      )}

      {fxDetailOpen && <>
        <button aria-label="返回特效" onClick={()=>setEffectDetail(false)} className="flex flex-col items-center justify-center gap-2 shrink-0 group w-12">
          <div className="w-10 h-10 rounded-full flex items-center justify-center bg-white/10 text-white"><Icon name="arrow_back" className="text-xl" /></div>
        </button>
        <div className="w-[1px] h-8 bg-white/10 mx-2 shrink-0" />
        {detailTools.map(([key,label,,,dflt])=>{
          const definition=FX_DEFS.find(d=>d.id===effectCard);
          const existingIcon=definition?.params.find(p=>p.id===key)?.icon || definition?.icon;
          const icon=effectDetailIcon(label,
            FX_SUB_TOOLS[effectCard]?.find(t=>t[0]===key)?.[2] || existingIcon || 'blur_on');
          return toolBtn(key,label,icon,detailActive?.[0]===key,fxVal(key,dflt)!==dflt,()=>setDetailTool(key));
        })}
      </>}
      {/* 特效卡片：跟「編輯」同一份清單、同一種卡片外觀。
          縮圖是這個特效的預設效果，選中的那顆右上角會多一顆編輯鍵（有細項才有）。 */}
      {adjustSub === 'effect' && !fxDetailOpen && FX_ROOT_TOOLS.map(([id, label], fi) => {
        const amountId = fxAmountId(id);
        const on = fxVal(amountId, 0) !== 0;
        // 選取是介面狀態，不是特效的強度。調到 0 時卡片要保持選取，細節編輯也要進得去
        const selected = effectCard === id;
        const detail = FX_DETAIL[id] || FX_SUB_TOOLS[id];
        const hasDetail = !!detail && detail.length > 1;
        return (
          <button
            key={id}
            data-fx-card={id}
            aria-pressed={selected}
            onClick={() => pickEffect(id)}
            className="flex flex-col items-center gap-2 shrink-0 group w-[64px]"
          >
            <div className="relative w-full h-[76px] look-card bg-[#111] overflow-hidden">
              <div className="absolute inset-0 bg-[#1a1a1a]" />
              <CardThumbFast src={cardSrc} delay={fi * 24}
                         cacheKey={`${cardSrc}|fx:${id}`}
                         fx={effectPreset(id,FX_DEFS) as PhotoFx} />
              <div className="absolute inset-x-0 bottom-0 h-[16px] bg-[#0b0b0b]/90 flex items-center justify-center pb-[4px]">
                <span style={{textTransform:'none'}} className={`text-[8px] font-black tracking-widest leading-none whitespace-nowrap ${selected || on ? 'text-white' : 'text-white/60'}`}>
                  {label}
                </span>
              </div>
              {(selected || on) && <span data-sel-ring="wide" aria-hidden="true" />}
              {selected && hasDetail && (
                // 卡片本身就是一顆 button，裡面不能再放 button，所以用 span
                <span
                  role="button"
                  aria-label="調整細項"
                  onClick={e => { e.stopPropagation(); setEffectDetail(true); }}
                  onPointerDown={e => e.stopPropagation()}
                  style={{ position: 'absolute', top: 3, right: 3, width: 22, height: 22 }}
                  className="rounded-full flex items-center justify-center bg-black/55 text-white active:scale-90 transition-transform"
                >
                  <Icon name="tune" className="text-[13px]" />
                </span>
              )}
            </div>
          </button>
        );
      })}

      {adjustSub === 'shape' && (shapeMenu === 'root'
        ? shapeTools.map(([id, label, icon, , , dflt]) => {
            // 「形狀」也是點進去一頁，只是那一頁放的是形狀不是滑桿
            const isShapePick = id === 'imgShape';
            const isSub = !!SHAPE_SUB_TOOLS[id] || isShapePick;
            // 只看粗細／強度，顏色不算：值是 0 的時候畫面上根本沒有效果，
            // 按鈕下方就不該有白點
            const adjusted = isShapePick
              ? isImgShaped(img.imgShape)
              : SHAPE_SUB_TOOLS[id]
                ? SHAPE_SUB_TOOLS[id].some(([k, , , , , d]) =>
                    !k.endsWith('Color') && (((img as any)[k]) || 0) !== d)
                : (((img as any)[id]) || 0) !== dflt;
            /* 「形狀」直接共用下方「造型」分頁的 shapes 圖標，
               兩個入口使用完全相同的視覺語言。 */
            const glyph = isShapePick ? 'shapes' : icon;
            /* 兩段式的那幾顆（形狀／描邊／發光）點下去整排會被子選單換掉，
               所以按下去的回饋交給 CSS 的 :active（見上面 toolBtn），
               換頁本身一點延遲都沒有。退回上一層時，剛剛進去的那一顆會留在
               亮著的狀態（見下面返回鍵）。 */
            return toolBtn(id, label, glyph, shapeTool === id, adjusted, () => {
              if (isShapePick) {
                setShapeMenu('imgShape');
                setShapeTool('imgShape');
              } else if (isSub) {
                setShapeMenu(id as any);
                setShapeTool(SHAPE_SUB_TOOLS[id][0][0]);
              } else {
                setShapeTool(id);
              }
            });
          }).concat(!styleOnly ? [] : STYLE_TOOLS.map(([id, label]) => toolBtn(id, label, STYLE_GLYPHS[id], shapeTool === id,
            id === 'shadow' ? !!img.imgShadow : !!photoBlend(img) || (img.opacity ?? 100) !== 100,
            () => { setShapeTool(id === 'shadow' ? 'imgShadow' : id); setShapeMenu(id as any); })))
        : (
          <div className="flex items-center gap-4 animate-in slide-in-from-right duration-300">
            <button
              /* 退回上一層時，剛剛進去的那一顆要留在亮著的狀態
                 （shapeMenu 存的就是它的 id：imgShape／stroke／glow）。
                 原本一律跳回圓角，所以從形狀退出來亮的是圓角，
                 看起來就像「剛剛按的那一顆根本沒被選過」。
                 這三顆在根選單沒有自己的滑桿，所以上面那一段照樣留白。 */
              data-shape-back=""
              onClick={() => { setShapeMenu('root'); setShapeTool(shapeMenu); }}
              className="flex flex-col items-center justify-center gap-2 shrink-0 group w-12"
            >
              <div className="w-10 h-10 rounded-full flex items-center justify-center bg-white/10 hover:bg-white/20 transition-all text-white">
                <Icon name="arrow_back" className="text-xl" />
              </div>
            </button>
            <div className="w-[1px] h-8 bg-white/10 mx-2" />
            {shapeMenu === 'shadow' ? SHADOW_TOOLS.map(([id, label, , , dflt]) => toolBtn(id, label, STYLE_GLYPHS[id], shapeTool === id,
                id === 'imgShadowColor' ? !!img.imgShadowColor && img.imgShadowColor.toUpperCase() !== '#000000' : ((img as any)[id] ?? dflt) !== dflt,
                () => setShapeTool(id)))
              : shapeMenu === 'blend' ? PHOTO_BLENDS.map(([id, label]) => {
                  /* 每張卡片直接用這張照片、真的用那一種混合，疊在同一塊彩色底上：一眼看得出差別 */
                  const active = (photoBlend(img) ?? 'normal') === id;
                  return (
                    <button key={id} data-blend-card={id} aria-pressed={active} onClick={() => { if (!active) set({ imgBlend: id === 'normal' ? undefined : id }); }}
                      className="flex flex-col items-center gap-2 shrink-0 group w-[64px]">
                      <div className="relative w-full h-[76px] look-card bg-[#111] overflow-hidden">
                        <div className="absolute inset-0" style={{ isolation: 'isolate', background: 'linear-gradient(150deg,#ffe08a 0%,#ff7a59 34%,#7a5cff 66%,#16204a 100%)' }}>
                          <div className="absolute inset-0" style={{ mixBlendMode: id }}><CardSourceThumb src={cardSrc} /></div>
                        </div>
                        <div className="absolute inset-x-0 bottom-0 h-[16px] bg-[#0b0b0b]/90 flex items-center justify-center pb-[4px]">
                          <span style={{ textTransform: 'none' }} className={`text-[8px] font-black tracking-widest leading-none whitespace-nowrap ${active ? 'text-white' : 'text-white/60'}`}>{label}</span>
                        </div>
                        {active && <span data-sel-ring="wide" aria-hidden="true" />}
                      </div>
                    </button>
                  );
                })
              : shapeMenu === 'imgShape'
              /* 形狀那一頁：按下去直接換外形。再按一次同一顆就回到方形，
                 不然選了愛心就沒有路可以退回去了。 */
              ? IMG_SHAPES.map(({ id, label, glyph }) => {
                  const cur = img.imgShape || 'rect';
                  return toolBtn(id, label,
                    // 空心版：跟「形狀」那顆圖標同一種語言。
                    // 尺寸比其他工具鈕小兩成（19→15）—— 方形／圓形／星型／愛心
                    // 都是滿版的實心輪廓，跟那些留白多的線條圖示放在一起會顯得太胖。
                    <ShapeGlyph item={{ id, kind: glyph, filled: false }} size={15} />,
                    cur === id, false, () => {
                    const next = cur === id ? 'rect' : id;
                    /* 換形狀時把位移歸零 —— 上一個形狀拖到的位置換到新形狀上
                       通常不是使用者要的，從正中間開始比較好調。 */
                    set({ imgShape: next, imgShapeX: 0, imgShapeY: 0, imgShapeZoom: 1 });
                  });
                })
              : shapeSubTools(shapeMenu).map(([id, label, icon, , , dflt]) => {
                  const cur = (img as any)[id];
                  const adjusted = id.endsWith('Color')
                    ? !!cur && cur.toUpperCase() !== '#FFFFFF'
                    : (cur || 0) !== dflt;
                  const glyph = id === 'imgStrokeGap' ? (
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
                      <path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4"
                        stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  ) : icon;
                  return toolBtn(id, label, glyph, shapeTool === id, adjusted, () => setShapeTool(id));
                })}
          </div>
        ))}
    </div>

    {/* 3. 分類列：跟編輯同一個元件（只有文字、選中的有底線、下面留空間好按） */}
    {styleOnly ? <div className="shrink-0" style={{ height: 'max(0px, calc(env(safe-area-inset-bottom, 0px) - 10px))' }} /> : <EditBar>
      {CATS.map(([id, , label]) => (
        <EditBarTab
          key={id}
          id={id}
          label={label}
          /* 構圖開著的時候，亮的是「構圖」那一顆（它不佔用 adjustSub） */
          active={composeOpen ? id === 'compose' : adjustSub === id}
          onClick={() => {
            if (id === 'compose') { openComposeFor(img.id); return; }
            // 先讓新的控制項畫出來，背景縮圖的著色器再佔主執行緒；預覽解析度不變
            deferHeavyWork();
            /* 從構圖切到別的分類：先把當下裁切的結果確認掉再切過去 ——
               不然構圖介面會一直蓋在上面，看起來就只是「圖標亮了但沒反應」。 */
            if (composeOpen) onLeaveCompose?.();
            setAdjustSub(id as any);
            // 跟編輯一樣：切分類就把該分類的第一個工具選起來
            if (id === 'tune') setTuneTool(deferSlider ? '' : TUNE_TOOLS[0][0]);
            if (id === 'shape') { setShapeMenu('root'); setShapeTool(''); }
            if (id === 'effect') { setEffectCard(''); setEffectDetail(false); }
          }}
        />
      ))}
    </EditBar>}
  </div>
);
};

import { boxBlurH, boxBlurV, featherBlurPixels } from '../utils/featherBlur';
import { videoPlainSeam, isVideoFile, playableMediaUrl, pendingVideoPosters, getVideoDimensions, previewVideos, getPreviewVideo, releasePreviewVideos, getImageDimensions, alphaBySrc, alphaNow, droppedPreviewImgs, madePreviewImgs } from '../utils/layoutMedia';
import { imageBreathAmpToUi, imageBreathAmpFromUi, imageBreathSpeedToUi, imageBreathSpeedFromUi, classicFxInputs, warmedFx, classicFxInput, TUNE_TOOLS, fxAmountId, FX_ON_AMOUNT, FX_ROOT_PARAM, FX_CARD_KEYS } from '../utils/layoutFx';
import { TEXT_GLOW_MAX, GLOW_COLORS, SOFT_COLORS, TEXT_COLORS, SYMBOL_GLOW_MAX, LINE_GLOW_CAP, GRID_GLOW_CAP, shapeGlowToUi, shapeGlowFromUi, shadeHex, GLOW_BLUR_UNIT, GLOW_EXTENT, makeGlowCanvas } from '../utils/layoutGlow';
import { setFilmPage } from '../utils/filmFeed';
import { imgStrokePad, IMG_SHAPES, clampImgZoom, zoomAboutShapeCenter, imgShapePan, drawImgBase, makeShapeMask, previewMask, maskUrlCache, buildMaskUrl, maskWarmQueue } from '../utils/layoutImageShape';
import { SHAPE_TOOLS, SHAPE_SUB_TOOLS, WAVE_LIKE_KINDS, stitchWidthForGap, lineOutlineW, strokeLineOutline, lineWFromUi, lineWToUi, SHAPE_DEFAULT_LINEW, shapeSupportsStretch, shapeTexOptions, NO_TEXTURE_SHAPE_IDS, texKey, PATTERN_NONE, strokeCapOf, shapeHasNoDash, arrowShaftUi, arrowResize, type ShapeItem, shapePickerSections, ADD_SHAPE_ITEMS, SCATTER_SECTION_LABELS, SHAPE_PATTERNS, shapePatternUrl, PATH_PATTERN_ICONS, pathPatternIconParts, PATH_PATTERN_ICON_FIT, scatterShapeItems, scatterIconCache } from '../utils/layoutShapes';
import { releaseSprites, classicSymbolPlacementCache, prepareClassicSymbolPlacement, resolveLayoutRect, isInsetLayout, type ImageCell, EMPTY_CELLS, MIN_LAYOUT_SCALE, floatingAlphaKnown, classicPage, floatingScaleFloor, floatingScaleCeil, NEW_LAYOUT_SCALE, RATIOS, layoutBox, LONG_PRESS_MS, type LiveDraw, type LivePage, r3, polaScreenGeo, polaToLocal, polaToScreen, GLYPH_ZOOM, blurGlyphURL, preDecodeIcon, PATTERN_LINE_ICON_KINDS, GLYPH_ICON_BOX, glyphIconBox, centeredGlyphIcon, FONT_PREVIEW_ROW, spriteReady, prepareSprite, emptyPromptFit, applyLayoutOverlay, type TextTab, TEXT_LINE_HEIGHT, TEXT_ARRANGE, type ImageAdjustPanelProps, type AlignmentGuideline, TEXT_PLACEHOLDER, WORKSPACE_BG, PAGE_SEAM_INK, CARD_W, CARD_H, CARD_DPR, cardThumbCache, putCardThumb, cardSourceThumbCache, BLANK_CARD_SRC, type FloatingImage, classicVectorDraft, publishClassicVectorDraft, clearClassicVectorDraft, subscribeClassicVectorDraft, type ClassicBrushKind, type ClassicBrushPoint, type ClassicBrushStroke, type SwapSource, type SwapTarget, videoDeco, classicScoreKd, classicScenePathD, classicScenePath, makeShapeItem, makeSymbolItem, classicSpriteCache, spriteCache, markArchivedLayoutOutput } from '../utils/layoutLogic';
import { ReplayIcon, CompactSlider, CustomColorButton, swatchStrip, ColorPickerPage, PolaroidFormatPicker, PolaroidPhotoControls, PolaPhotoLayer, GapSlider, ScatterKindsPicker, GridShapePicker, WarmShapes, ShapeGlyph, SmoothRange, VortexIcon, SymbolGlyph, LayoutEmptyPromptLayer, ColorPick, TextEditSheet, useImgIsAlpha, ColorPickerEmbedded, type FloatingImageComponentProps, DecoCanvas, useVideoFxGl, GlCanvasHost, LayoutGeomSlider } from './layoutParts.tsx';
import { makeLayout, warmGlyphIconsWhenIdle, SymbolPicker, TextEditorPanel, ShapeEditorPanel, isPointInImgShape, shapeParts, drawCardCover, queueCardThumb, VideoLayer, scatterItemOf } from './layoutPanels.tsx';
export { symbolFontReady, shapeTexDisabled, warmGlyphIconsWhenIdle, SymbolPicker, TextEditorPanel, ShapeEditorPanel, isPointInImgShape, setCardHighQuality } from './layoutPanels.tsx';
export { swatchStrip, ColorPickerPage, PolaroidFormatPicker, PolaroidPhotoControls, GapSlider, ScatterKindsPicker, GridShapePicker, ShapeGlyph, SmoothRange, CrossStarIcon, ShapeLineIcon, RadialIcon, VortexIcon, CenteredGlyphIcon, HoleGlyph, SymbolGlyph, ColorPick, TextEditSheet, ImgShapeIcon, PathPatternIcon } from './layoutParts.tsx';
export { TEXT_GLOW_MAX, type ImageCell, getPreviewVideo, effectStrengthKey, GLOW_COLORS, SOFT_COLORS, shapeLineWidth, WAVE_LIKE_KINDS, stitchWidthForGap, lineOutlineW, strokeLineOutline, LINE_GLOW_CAP, GRID_GLOW_CAP, lineWFromUi, lineWToUi, SHAPE_DEFAULT_LINEW, SHAPE_DEFAULT_RATIO, shapeDefaultColorFor, shapeSupportsStretch, OUTLINE_GLOW_SCALE, shapeGlowToUi, shapeGlowFromUi, shapeTexOptions, NO_TEXTURE_SHAPE_IDS, strokeCapOf, shapeTexAvailable, shapeHasNoDash, arrowShaftUi, arrowResize, type ShapeItem, shapePickerSections, PUZZLE_ITEMS, BUBBLE_ITEMS, SCORE_ITEMS, FANCY_ITEMS, ADD_SHAPE_ITEMS, preDecodeIcon, PATTERN_LINE_ICON_KINDS, TEXT_LINE_HEIGHT, type ImageAdjustPanelProps, IMG_SHAPES, IMG_SHAPE_MAX_ZOOM, clampImgZoom, zoomAboutShapeCenter, imgShapePan, drawImgBase, makeShapeMask, GLOW_BLUR_UNIT, GLOW_EXTENT, makeGlowCanvas, type FloatingImage, shapeDotGrid, drawShapeDotsCanvas, makeShapeItem, makeSymbolItem, SHAPE_PATTERNS, SHAPE_PATTERN_ICON_SIZE, shapePatternIconItem, PATH_PATTERN_ICONS, scatterShapeItems } from '../utils/layoutLogic';
/** 特效卡片的縮圖從哪張照片縮：畫面上已經有一張解好的（photoTiers）就用它，不必為了一張小圖再打開整張原圖
 *  （1/1：連續匯入 36 張時 36 張原圖一起打開，最多佔 1.6GB） */
const cardPhoto=(src:string,key:string)=>{const im=tierOf(src)?.img;return im?.complete&&im.naturalWidth?im:getPreviewImg(key);};
export const CardSourceThumb:React.FC<{src:string}>=({src})=>{
  const ref=useRef<HTMLCanvasElement|null>(null);
  useLayoutEffect(()=>{
    /* 卡片的底圖跟縮圖共用同一份小圖（見 makeCardThumb）：已經有了就直接畫，不再去讀原圖 */
    const key=previewSrc(src,0),ready=cardSourceThumbCache.get(key);
    /* 先清乾淨再畫：同一格換照片時，去背圖透明的地方會透出上一張 */
    const put=(b?:HTMLCanvasElement)=>{const c=ref.current,g=c?.getContext('2d');if(!c||!g)return;g.clearRect(0,0,c.width,c.height);if(b)g.drawImage(b,0,0);};
    if(ready){put(ready);return;}
    put();let dead=false;const img=cardPhoto(src,key);
    const paint=()=>{
      if(dead||!ref.current||!img.naturalWidth)return;
      let base=cardSourceThumbCache.get(key);
      if(!base){
        base=document.createElement('canvas');base.width=CARD_W*CARD_DPR;base.height=CARD_H*CARD_DPR;
        drawCardCover(base,img);
        if(cardSourceThumbCache.size>=20){const key=cardSourceThumbCache.keys().next().value!;const old=cardSourceThumbCache.get(key)!;old.width=old.height=1;cardSourceThumbCache.delete(key);}
        cardSourceThumbCache.set(key,base);
        dropBigPreviewImg(img);
      }
      put(base);
    };
    if(img.complete)paint();else img.addEventListener('load',paint,{once:true});
    return()=>{dead=true;img.removeEventListener('load',paint);
      /* 還沒讀完就換成別張：這張原圖沒有人會用了，讀完就放 */
      if(!cardSourceThumbCache.has(key)){if(img.complete)dropBigPreviewImg(img);else img.addEventListener('load',()=>dropBigPreviewImg(img),{once:true});}};
  },[src]);
  return <canvas ref={ref} width={CARD_W*CARD_DPR} height={CARD_H*CARD_DPR} className="absolute inset-0 w-full h-full object-cover"/>;
};

/**
 * 先把一張照片的濾鏡／特效卡片縮圖算好放進快取（跟編輯頁一樣：使用者還在別處時趁空檔算，點進濾鏡、特效頁時縮圖已經在了）。
 * 濾鏡（便宜，查一次色表）閒下來就馬上算；特效等 fxDelay 毫秒再算（有幾張第一次要編譯 GPU 程式，不要撞上使用者第一下拖滑桿）。
 * 柔光ll 不先備（一張要編十幾段 GPU 程式），等卡片出現才算。回傳取消函式。拼圖導入照片後也會叫這支。
 */
export function primeCardThumbs(cardSrc:string,lutList:{id:string;url:string}[],fxDelay=2500,withFx=true):()=>void{
  let cancelled=false;
  if(!cardSrc||cardSrc.startsWith('data:'))return()=>{};
  const key0=previewSrc(cardSrc,0),cutOf=()=>cardSourceThumbCache.get(key0);
  const source=cutOf()?null:getPreviewImg(key0);
  const one=(key:string,preset:PhotoFx)=>{if(cardThumbCache.has(key))return;
    void queueCardThumb(()=>{if(cardThumbCache.has(key))return;const cut=cutOf();
      const thumb=cut?applyPhotoFx(cut,CARD_W*CARD_DPR,CARD_H*CARD_DPR,preset):source?.naturalWidth?makeCardThumb(source,preset):null;if(thumb)putCardThumb(key,thumb);},()=>cancelled);};
  const filters=()=>{if(cancelled)return;for(const l of lutList){if(!l.url||!getLoadedLut(l.id))continue;one(`${cardSrc}|lut:${l.id}|ready`,{lut:l.id,lutAmount:lutDefaultAmount(l.id)} as PhotoFx);}};
  const effects=()=>{if(cancelled)return;for(const [id] of FX_ROOT_TOOLS){if(id==='fxExposureSpill')continue;one(`${cardSrc}|fx:${id}`,effectPreset(id,FX_DEFS) as PhotoFx);}};
  const ready=(f:()=>void)=>{if(!source||source.complete)f();else source.addEventListener('load',f,{once:true});};
  const ric=(window as any).requestIdleCallback as ((f:()=>void,o?:any)=>number)|undefined;
  const idle=ric?ric(()=>ready(filters),{timeout:600}):window.setTimeout(()=>ready(filters),150);
  const t=withFx?window.setTimeout(()=>ready(effects),fxDelay):0;
  return()=>{cancelled=true;if(ric)(window as any).cancelIdleCallback?.(idle);else clearTimeout(idle);if(t)clearTimeout(t);source?.removeEventListener('load',filters);source?.removeEventListener('load',effects);};
}

/** 這一格縮圖：把來源縮成卡片大小之後才套效果，所以很快 */
const makeCardThumb = (img: HTMLImageElement, fx: PhotoFx): HTMLCanvasElement | null => {
  if (!img.naturalWidth) return null;
  const w = CARD_W * CARD_DPR, h = CARD_H * CARD_DPR;
  // 先等比例填滿卡片（object-cover），再把效果套在這張小圖上
  let cut=cardSourceThumbCache.get(img.src);
  if(!cut){cut=document.createElement('canvas');cut.width=w;cut.height=h;
    drawCardCover(cut,img);
    if(cardSourceThumbCache.size>=20){const key=cardSourceThumbCache.keys().next().value!;const old=cardSourceThumbCache.get(key)!;old.width=old.height=1;cardSourceThumbCache.delete(key);}
    cardSourceThumbCache.set(img.src,cut);
    dropBigPreviewImg(img);
  }
  return applyPhotoFx(cut, w, h, fx);
};
const CardThumb: React.FC<{ src: string; cacheKey: string; fx: PhotoFx; delay?: number }> = ({ src, cacheKey, fx, delay = 0 }) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const [paintedKey, setPaintedKey] = useState(()=>cardThumbCache.has(cacheKey)?cacheKey:'');
  useLayoutEffect(() => {
    let dead = false;
    const mount=ref.current;
    const detach=()=>{dead=true;mount?.replaceChildren();};
    const copy = (thumb: HTMLCanvasElement) => {
      const host=ref.current;if(dead||!host)return;
      // 固定的快取畫布本來就是完整的縮圖，直接搬過去，不要每次切分頁都把每張快取的 GPU 點陣讀出來複製。
      // 同時開好幾個面板時各給一份複本；一般單一編輯器不會再配置、上傳一整組畫布或全尺寸 <img>
      let shown=thumb;
      if(thumb.parentElement?.isConnected&&thumb.parentElement!==host){shown=document.createElement('canvas');shown.width=thumb.width;shown.height=thumb.height;shown.getContext('2d')!.drawImage(thumb,0,0);}
      shown.style.cssText='width:100%;height:100%;display:block;object-fit:cover';
      host.replaceChildren(shown);setPaintedKey(cacheKey);
    };
    // 快取命中要在第一次看得到的畫格前就畫好，不要等閒置再加上卡片錯開的延遲。只有要重算的才延後
    const cached=cardThumbCache.get(cacheKey);
    if(cached){copy(cached);return detach;}
    const paint = async () => {
      await queueCardThumb(()=>{
      const cvs = ref.current;
      if (dead || !cvs) return;
      let thumb = cardThumbCache.get(cacheKey);
      if (!thumb) {
        /* 這張照片的卡片小圖已經做好了就直接拿它套效果，不必再把原圖讀進來 */
        const cut0 = cardSourceThumbCache.get(previewSrc(src, 0));
        let made: HTMLCanvasElement | null;
        if (cut0) made = applyPhotoFx(cut0, CARD_W * CARD_DPR, CARD_H * CARD_DPR, fx);
        else {
          const img = getPreviewImg(previewSrc(src, 0));
          if (!img.complete || !img.naturalWidth) {
            const ready = () => { if (!dead) paint(); };
            img.addEventListener('load', ready, { once: true });
            if (img.decode) img.decode().then(ready).catch(() => {});
            return;
          }
          made = makeCardThumb(img, fx);
        }
        if (!made || !made.width || !made.height) return;
        putCardThumb(cacheKey,made);
        thumb = made;
      }
      if (dead || !ref.current) return;
      copy(thumb);
      },()=>dead);
    };
    // 一次算 20 幾張會卡住主執行緒，錯開一點點就順了
    const t = setTimeout(()=>{void paint();}, delay);
    return () => { detach();clearTimeout(t); };
  }, [src, cacheKey, delay]);
  return <>
    {paintedKey!==cacheKey&&<CardSourceThumb src={src}/>}
    <div ref={ref} className="absolute inset-0 w-full h-full object-cover" style={{ visibility: paintedKey === cacheKey ? 'visible' : 'hidden' }} />
  </>;
};
/* 卡片縮圖只跟 cacheKey（來源＋哪一顆效果／濾鏡）有關：點選別張卡片時整排不必重新 render。
   fx 每次都是新的物件，不能拿來比。 */
const CardThumbFast = React.memo(CardThumb, (a, b) => a.src === b.src && a.cacheKey === b.cacheKey && a.delay === b.delay);

/** 預覽重畫時要馬上有圖可以畫，所以原圖載過一次就留著。 */
const previewImgCache = new Map<string, HTMLImageElement>();
const previewImgUsed = new Map<string, number>();
/* 記憶體吃緊時（見 utils/memoryPressure）：預覽用的圖片快取、卡片縮圖都可以重建。
   畫面上正在用的元素各自還拿著自己的那一份，不受影響 */
/* 12/8 晚：拼圖（CollageTool）也用這裡的卡片縮圖（特效卡片的底圖），但從編輯進拼圖不會經過跨頁拼圖的卸載，
   快取裡解開的原圖（5 張約 60MB＋47MB）一路留著，實機累積到網頁程序 1.6GB 被收掉 —— 匯出給拼圖離開時也清 */
export const releaseGridPreviewCaches = (dropImages = false) => {
  /* 離開工具時：解開的原圖（一張 1200 萬像素約 48MB）不能留到下一次 —— 下次進來是新的照片、新的網址，
     舊的那幾張永遠用不到，卻一直佔著記憶體，進出幾次 App 就會被系統砍掉重開。
     拿掉 src 讓瀏覽器當場放掉解碼好的像素，不必等回收 */
  /* 12/8 實機：回主頁後還留一張卡片用的原圖（36MB）—— 被快取清掉之後、預備縮圖的工作手上還拿著的那張。
     自己開過的每一張都記著（弱參照），離開時一律放掉 */
  if (dropImages) { for (const r of madePreviewImgs) r.deref()?.removeAttribute('src'); madePreviewImgs.clear(); }
  if (dropImages) { gridPreviewsClosed = true; releaseSprites(); }
  /* 12/13 實機：回主頁後還留 60MB —— 離開那一刻之後，還在跑的預覽工作又開了幾張原圖（卸載後才排到的那幾格）。
     1.5 秒後再掃一次：拼圖畫面都已經不在了才放（又進工具的話新開的照片不動） */
  if (dropImages) for (const ms of [300, 1500]) window.setTimeout(() => {
    if (document.querySelector('[data-grid-preview-viewport],[data-creative-stage]')) return;
    for (const r of madePreviewImgs) r.deref()?.removeAttribute('src');
    madePreviewImgs.clear();
    for (const im of previewImgCache.values()) im.removeAttribute('src');
    previewImgCache.clear(); previewImgUsed.clear();
  }, ms);
  if (dropImages) { for (const im of previewImgCache.values()) im.removeAttribute('src'); for (const im of droppedPreviewImgs) im.removeAttribute('src'); droppedPreviewImgs.clear(); }
  previewImgCache.clear(); previewImgUsed.clear();
  for (const c of cardThumbCache.values()) if (!c.isConnected) c.width = c.height = 1;
  cardThumbCache.clear();
  for (const c of cardSourceThumbCache.values()) c.width = c.height = 1;
  cardSourceThumbCache.clear();
};
registerTrim('grid-preview-caches', () => releaseGridPreviewCaches(false));
/**
 * 佈局格子的照片。沒有套濾鏡就是原本那張 <img>（完全不變）；
 * 套了就換成 canvas，用跟浮動圖片同一支 applyPhotoFx 算，
 * 外層的裁切、縮放、位移邏輯都不動。
 */
const CellFxImage: React.FC<{id:string;url:string;fx:PhotoFx;style:React.CSSProperties;lutRevision:number;boxW:number;boxH:number}> = ({id,url,fx,style,lutRevision}) => {
  const host=useRef<HTMLDivElement>(null),input=useRef<HTMLCanvasElement|null>(null),frame=useRef(0),latest=useRef(fx),draw=useRef(()=>{});
  latest.current=fx;
  const schedule=()=>{if(!frame.current)frame.current=requestAnimationFrame(()=>{frame.current=0;draw.current();});};
  useEffect(()=>subscribeCellPhoto(id,next=>{latest.current=next;schedule();}),[id]);
  useEffect(()=>()=>{cancelAnimationFrame(frame.current);if(input.current){releasePhotoFxSurface(input.current);input.current.width=input.current.height=1;}},[]);
  useLayoutEffect(()=>{
    let dead=false;const img=getPreviewImg(url);
    draw.current=()=>{
      if(dead||!img.naturalWidth||!host.current)return;
      input.current??=document.createElement('canvas');
      const out=applyPhotoFx(img,img.naturalWidth,img.naturalHeight,latest.current,{cacheSource:true,gpuSurface:true,out:input.current});
      out.style.cssText='width:100%;height:100%;display:block;pointer-events:none';
      if(host.current.firstChild!==out)host.current.replaceChildren(out);
    };
    if(img.complete&&img.naturalWidth)draw.current();else img.addEventListener('load',schedule);
    return()=>{dead=true;img.removeEventListener('load',schedule);};
  },[url,lutRevision]);
  useLayoutEffect(schedule,[fx]);
  return <div ref={host} style={style}/>;
};
const dropBigPreviewImg = (img: HTMLImageElement) => {
  if (img.naturalWidth * img.naturalHeight > 4_000_000 && previewImgCache.get(img.src) === img) { previewImgCache.delete(img.src); droppedPreviewImgs.add(img); }
};
/** 12/13：工具已經關了（放掉快取之後）還在跑的預覽工作（排在後面的那幾格）不能再開原圖 —— 回主頁後又多解開 48MB */
let gridPreviewsClosed = false;
export const reopenGridPreviews = () => { gridPreviewsClosed = false; };
const getPreviewImg = (src: string) => {
  /* 沒有 src：不解碼、不佔記憶體；呼叫端看到沒載好會自己略過。保險：畫面上還有拼圖畫面（另一個工具開著）就照常開 */
  if (gridPreviewsClosed) {
    /* 只認「看得到」的拼圖畫面：離開後畫面節點可能還掛著（藏起來）一下，那時候不能又開原圖 */
    const st = document.querySelector('[data-grid-preview-viewport],[data-creative-stage]') as HTMLElement | null;
    if (!st || !st.isConnected || st.getClientRects().length === 0) return new Image();
    gridPreviewsClosed = false;
  }
  let el = previewImgCache.get(src);
  if (!el) {
    el = new Image();
    el.src = src;
    madePreviewImgs.add(new WeakRef(el));
    previewImgCache.set(src, el);
    /* 超過 60 張：只放掉 20 秒沒用到的。以前是整批清空 —— 一個專案放超過 60 張照片時，每一格都清掉又重讀，越拖越卡 */
    if (previewImgCache.size > 60) { const old = performance.now() - 20000; for (const u of previewImgCache.keys()) if (u !== src && (previewImgUsed.get(u) ?? 0) < old) { previewImgCache.delete(u); previewImgUsed.delete(u); } }
  }
  previewImgUsed.set(src, performance.now());
  return el;
};

/** 12/8 導入照片陸續出現：放上畫面之前，先把這批照片的預覽圖全部解碼好，一起出現（最多等 2 秒，不會卡住導入） */
const predecodePreviews = (urls: string[]) => Promise.race([
  Promise.all(urls.map(u => { const im = getPreviewImg(previewSrc(u, 0)); return im.decode ? im.decode().catch(() => {}) : Promise.resolve(); })),
  new Promise<void>(res => setTimeout(res, 2000)),
]);

let globalDragPointerId: number | null = null;

/** 場景繪製：固定的區域幾何、一次場景變換、不量 DOM */
/* 花式排列有星星在變淡時：照透明度分層、一層畫一次（那一層的星星＋那一層的透明度），描邊、發光跟著一起淡 */
const paintClassicSceneVector = (ctx: CanvasRenderingContext2D, image: FloatingImage,
  motionFrame: ObjectMotionFrame | null | undefined, backingScale: number, cacheGlow = false) => {
  const sa = (motionFrame as any)?.scoreAnim;
  const m = typeof sa === 'string' && image.shape ? fancyAlphaMask(scoreKindOf(image.shape, (image as any).scoreSeed, sa), image.width, image.height, image.shapeTextureBaseW || image.width, image.shapeTextureBaseH || image.height) : null;
  if (!m) { paintClassicSceneVector0(ctx, image, motionFrame, backingScale, cacheGlow); return; }
  /* 完整畫一次（'|m'＝星星照原本大小）到暫存畫布、蓋上每顆星星自己的透明度遮罩、再貼回來（見 fancyAlphaMask）。
     這裡的座標以物件中心為原點，路徑的左上角在 (-寬/2, -高/2) */
  const W = image.width, H = image.height;
  paintWithFancyMask(ctx, m, W, H, -W / 2, -H / 2, W, H,
    g => paintClassicSceneVector0(g, image, { ...motionFrame!, scoreAnim: `${sa}|m` } as any, backingScale, cacheGlow));
};
const paintClassicSceneVector0 = (ctx: CanvasRenderingContext2D, image: FloatingImage,
  motionFrame: ObjectMotionFrame | null | undefined, backingScale: number, cacheGlow = false) => {
  const drawW = image.width, drawH = image.height, contentScale = 1;
  const usesUnitMotion = image.text !== undefined && (motionFrame?.lab !== undefined || motionFrame?.seq !== undefined
    || (image.mo?.idle === 'symbol-breathe2' && motionFrame?.idleT !== undefined));
  ctx.save();
  if (image.shape === 'hole') {
    // 這個工具函式自己有一張點陣。餵它實際的顯示像素，不是物件的邏輯像素，字形和圖片做成的形狀在縮放時才清楚
    const rasterScale = Math.max(1, backingScale);
    ctx.scale(1 / rasterScale, 1 / rasterScale);
    drawHoleShape(ctx, {
      hole: image.holeType || 'circle', filled: image.shapeFilled,
      color: image.color || SHAPE_DEFAULT_COLOR,
      lineW: image.shapeLineW, glow: image.shapeGlow as any,
      glowColor: image.shapeGlowColor, strokeW: image.shapeStrokeW, glintGlow: image.shapeGlintGlow,
      glintRayK: motionFrame?.rayK,
      strokeColor: image.shapeStrokeColor, dots: image.shapeDots,
      dotSize: image.shapeDotSize, dotGap: image.shapeDotGap, dotSquash: image.shapeDotSquash, dotColor: image.shapeDotColor,
      tex: image.shapeTex, stripeN: image.shapeStripeN, stripeDir: image.shapeStripeDir,
      stripeA: image.shapeStripeA || STRIPE_A,
      stripeB: image.shapeStripeB || '#FFFFFF', id: image.id,
      lineUnit: Math.max(drawW, drawH) / 160 * rasterScale,
      // 四邊擠壓用：新增時的框（見 holeStretch）
      textureBaseW: (image.shapeTextureBaseW || image.width) * rasterScale,
      textureBaseH: (image.shapeTextureBaseH || image.height) * rasterScale,
    }, drawW * rasterScale, drawH * rasterScale,
      shapeGlowBlurs(drawW, drawH).map(r => r * rasterScale * glowAmount(image.shapeGlow as any)));
    ctx.restore();
    return;
  }
      if (image.shape && isFrameShape(image.shape)) {
        // 邊框・霧白：沒有描邊、發光；紋理只疊在霧上
        ctx.translate(-drawW / 2, -drawH / 2);
        const color = image.color || SHAPE_DEFAULT_COLOR;
        const tx = texOf({ tex: image.shapeTex, dots: image.shapeDots });
        paintFrameShape(ctx, image.shape, drawW, drawH, color, { ...image.shapeFrameOpts, dimCell: classicPolaDim?.id === image.id ? classicPolaDim.cell : undefined, itemFrame: motionFrame?.scatterItem, baseW: (image.shapeTextureBaseW || image.width) * drawW / Math.max(1e-6, image.width), baseH: (image.shapeTextureBaseH || image.height) * drawH / Math.max(1e-6, image.height), range: image.shapeFrameRange, feather: image.shapeFrameFeather, round: image.shapeFrameRound }, tx === 'none' ? undefined : (tc, bodyPath) => {
          tc.save(); tc.clip(bodyPath); tc.translate(drawW / 2, drawH / 2);
          if (tx === 'dot' || tx === 'star' || tx === 'heart') paintTex(tc, drawW, drawH, drawW, drawH, {
            tex: tx, dotSize: image.shapeDotSize, dotGap: image.shapeDotGap, dotSquash: image.shapeDotSquash, dotColor: image.shapeDotColor,
            textureBaseW: (image.shapeTextureBaseW || image.width) * contentScale,
            textureBaseH: (image.shapeTextureBaseH || image.height) * contentScale,
          });
          else paintStripes(tc, drawW, drawH, drawW, drawH, image.shapeStripeN ?? STRIPE_N_DEFAULT,
            stripeDirArg(image.shapeTex, image.shapeStripeDir), image.shapeStripeA || STRIPE_A, image.shapeStripeB || '#FFFFFF');
          tc.restore();
        });
        ctx.restore();
        return;
      }
      if (image.shape) {
        ctx.translate(-drawW / 2, -drawH / 2);
        const path = classicScenePath(image, motionFrame?.ringReveal ?? 1, (motionFrame as any)?.scoreAnim, (motionFrame as any)?.scoreWave);
        const color = image.color || SHAPE_DEFAULT_COLOR;
        const solid = !!image.shapeFilled && image.shape !== 'line';
        const lineBase = image.shapeLineBase || Math.max(image.width, image.height);
        const lw = GRID_SHAPE_KINDS.has(image.shape)
          ? 1.5 * (lineBase / 160) * Math.max(1, Math.min(3, (image.shapeLineW ?? 6) / 6))
          : Math.max(0.4, (image.shapeLineW ?? 6) * (lineBase / 160));
        const isLineKind = SPECIAL_LINE_KINDS.has(image.shape);
        // 線條類：描邊照線本身的粗細算（跟創意拼圖同一條式子）
        const outer = isLineKind ? lineOutlineW(image.shapeStrokeW, lw) : Math.min(8, Math.max(0, image.shapeStrokeW || 0)) * (lineBase / 160);
        ctx.lineJoin = image.shape === 'line' ? 'round' : 'miter';
        ctx.lineCap = 'butt';
        ctx.miterLimit = shapeMiterLimit(drawW, drawH);
        ctx.fillStyle = color;
        ctx.strokeStyle = color;
        ctx.lineWidth = lw;
        const dash = image.shapeDash || 0;
        ctx.setLineDash(dash > 0 ? [lw * (0.6 + dash / 100 * 4), lw * (0.6 + dash / 100 * 4) * 0.85] : []);
        const gAmt = glowAmount(image.shapeGlow as any);
        if (gAmt > 0) {
          const blurs = shapeGlowBlurs(image.width,image.height).map(r=>r*gAmt);
          const glowKey = [image.shape,image.width,image.height,image.shapeTextureBaseW,image.shapeTextureBaseH,
            lw,dash,image.shapeGlowColor||color,...blurs].join('|');
          const cached = cacheGlow && GRID_SHAPE_KINDS.has(image.shape) && !solid
            && paintCachedClassicGlow(ctx,path,glowKey,drawW,drawH,lw,ctx.getLineDash(),image.shapeGlowColor||color,blurs);
          // 只畫光，本體由後面照常畫一次（每層都連本體畫，邊緣會疊成鋸齒的硬邊）
          if (!cached) {
          ctx.save();
          ctx.shadowColor = image.shapeGlowColor || color;
          for (const r of shapeGlowBlurs(image.width, image.height)) {
            // shadowBlur 不吃目前的 CTM；補上 backingScale，縮回 CSS 尺寸後才是正確強度。
            ctx.shadowBlur = r * contentScale * gAmt * backingScale;
            shadowOnly(ctx, () => {
            if (solid && COMPOSITE_SHAPE_KINDS.has(image.shape)) {
              drawCompositeShapeBody(ctx, image.shape, drawW, drawH, color,
                image.shapeInnerColor || '#FFFFFF', undefined, { innerSize: image.shapeInnerSize, outlineWidth: image.shapeOutlineWidth });
            } else if (solid) ctx.fill(path); else strokeOutlineBody(ctx, path, image.shape, drawW, drawH, (image.shapeTextureBaseW || image.width) * contentScale, (image.shapeTextureBaseH || image.height) * contentScale);
            });
          }
          ctx.restore();
          }
        }
        if (outer > 0 && isLineKind) {
          // 線條類：描邊形狀跟線條本身一致（轉角、平頭線頭），見 strokeLineOutline
          strokeLineOutline(ctx, path, classicScenePathD(image, motionFrame?.ringReveal ?? 1, (motionFrame as any)?.scoreAnim, (motionFrame as any)?.scoreWave), image.shape, drawW, drawH, lw, outer, image.shapeStrokeColor || '#000000');
        } else if (outer > 0) {
          ctx.save();
          ctx.setLineDash([]);
          ctx.strokeStyle = image.shapeStrokeColor || '#000000';
          ctx.lineWidth = (solid ? 0 : lw) + outer * 2;
          // 選中框的小方塊是方的，描邊轉角也要是直角（其他圖形維持圓角）
          if (TRACK_SQUARE_KINDS.has(image.shape as string)) { ctx.lineJoin = 'miter'; ctx.miterLimit = 4; }
          if (!strokeCompositeShape(ctx, image.shape, drawW, drawH, image.shapeInnerSize)) ctx.stroke(path);
          ctx.restore();
        }
        const tx = texOf({ tex: image.shapeTex, dots: image.shapeDots });
        if (solid) {
          if (GRID_DOT_KINDS.has(image.shape)) {
            /* 點陣必須使用上面已帶入固定 base／固定半徑的 path。
               一般實心函式會用當前寬高重建路徑，會把點距重新平均並放大點徑。 */
            ctx.fill(path);
          } else drawFeatheredShapeBody(ctx, classicScoreKd(image, (motionFrame as any)?.scoreAnim, (motionFrame as any)?.scoreWave), drawW, drawH, image.shapeFeather, color, (tc, bodyPath) => {
            if (tx === 'none') return;
            tc.save(); tc.clip(bodyPath); tc.translate(drawW / 2, drawH / 2);
            if (tx === 'dot' || tx === 'star' || tx === 'heart') paintTex(tc, drawW, drawH, drawW, drawH, {
              tex: tx, dotSize: image.shapeDotSize, dotGap: image.shapeDotGap, dotSquash: image.shapeDotSquash, dotColor: image.shapeDotColor,
              textureBaseW: (image.shapeTextureBaseW || image.width) * contentScale,
              textureBaseH: (image.shapeTextureBaseH || image.height) * contentScale,
            });
            else paintStripes(tc, drawW, drawH, drawW, drawH, image.shapeStripeN ?? STRIPE_N_DEFAULT,
              stripeDirArg(image.shapeTex, image.shapeStripeDir), image.shapeStripeA || STRIPE_A, image.shapeStripeB || '#FFFFFF');
            tc.restore();
          }, image.shapeInnerColor || '#FFFFFF', { innerSize: image.shapeInnerSize, outlineWidth: image.shapeOutlineWidth,
            baseW: (image.shapeTextureBaseW || image.width) * contentScale, baseH: (image.shapeTextureBaseH || image.height) * contentScale });
        } else if (isArrowShape(image.shape) && isStripeLikeTex(tx)) {
          strokeWithTexture(ctx, path, drawW, drawH, JSON.stringify([tx, image.shapeDotSize, image.shapeDotGap, image.shapeDotSquash, image.shapeDotColor,
            image.shapeStripeN, image.shapeStripeDir, image.shapeStripeA || STRIPE_A, image.shapeStripeB, image.shapeTextureBaseW, image.shapeTextureBaseH, contentScale]), (tc, cw, ch) => {
            if ((tx as string) === 'dot' || (tx as string) === 'star' || (tx as string) === 'heart') paintTex(tc, drawW, drawH, cw, ch, {
              tex: tx, dotSize: image.shapeDotSize, dotGap: image.shapeDotGap, dotSquash: image.shapeDotSquash, dotColor: image.shapeDotColor,
              textureBaseW: (image.shapeTextureBaseW || image.width) * contentScale,
              textureBaseH: (image.shapeTextureBaseH || image.height) * contentScale,
            });
            else paintStripes(tc, drawW, drawH, cw, ch,
              stripeCountFor(image.shapeStripeN ?? STRIPE_N_DEFAULT, image.shapeStripeDir, drawW, drawH, cw, ch),
              stripeDirArg(image.shapeTex, image.shapeStripeDir), image.shapeStripeA || STRIPE_A, image.shapeStripeB || '#FFFFFF');
          });
        } else {
          strokeOutlineBody(ctx, path, image.shape, drawW, drawH, (image.shapeTextureBaseW || image.width) * contentScale, (image.shapeTextureBaseH || image.height) * contentScale,
            { w: outer, color: image.shapeStrokeColor || '#000000' });
          // 邊框：紋理懸空在框裡面（條紋不給邊框用）
          if (tx === 'dot' || tx === 'star' || tx === 'heart') {
            const opts = { tex: tx, dotSize: image.shapeDotSize, dotGap: image.shapeDotGap, dotSquash: image.shapeDotSquash, dotColor: image.shapeDotColor,
              textureBaseW: (image.shapeTextureBaseW || image.width) * contentScale, textureBaseH: (image.shapeTextureBaseH || image.height) * contentScale };
            paintTextureInsideOutline(ctx, path, 0, 0, drawW, drawH, lw, JSON.stringify([image.shape, opts]), (tc, w, h) => paintTex(tc, w, h, w, h, opts));
          }
        }
        ctx.restore();


        return;
      }

      const family = (image.sym ? SYMBOL_FONT : (image.fontFamily || DEFAULT_FONT));
      const size = image.fontSize || 40;
      const spacing = image.letterSpacing || 0;
      /* Safari 會依每一個 font-size 重新 hint 字形、再各自取整 baseline。之前
         捏合的每一幀都改 font-size，畫布中心雖然固定，真正的文字墨水中心卻
         會在相鄰像素間跳；符號的複合字形尤其明顯。固定基礎字級與字形度量，
         將連續倍率只套在 Canvas 矩陣上，與創意拼圖在固定主畫布裡變換物件
         座標的結構相同，也不會觸發 DOM／字型引擎重新排版。 */
      const textStretchX = !image.sym ? image.width / Math.max(1, image.textStretchBaseW || image.width) : 1;
      const textStretchY = !image.sym ? image.height / Math.max(1, image.textStretchBaseH || image.height) : 1;
      ctx.scale(contentScale * textStretchX, contentScale * textStretchY);
      ctx.font = `${image.italic ? 'italic ' : ''}${image.bold ? 700 : 400} ${size}px ${fontStack(family)}`; primeCanvasFont(ctx.font);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      (ctx as any).letterSpacing = `${spacing}px`;
      const lines = (image.text || '').split('\n');
      const lineH = size * (image.lineHeight ?? TEXT_LINE_HEIGHT);
      const startY = -((lines.length - 1) * lineH) / 2;
      const ink = image.sym ? measureSymbolStickerInk(image.text || image.sym, family) : null;
      const dx = ink ? -ink.cx * size : 0;
      const dy = ink ? -ink.cy * size : 0;
      const unitMotionFrame = usesUnitMotion && lines.length === 1 ? motionFrame : null;
      // 排列（左右對齊、直排）、底線、多行：照段落畫（見 utils/textDeco 的 layoutText）
      const layout: TextLayout | null = !image.sym && needsTextLayout(image, image.text || '')
        ? layoutText(ctx, image, image.text || '', size, lineH, spacing) : null;
      /* 畫發光的那三層時為 true：發光一律從「快取的文字點陣」投出來（見創意拼圖同一段的說明）。
         有描邊時填色、描邊改成直接畫，但發光不能跟著改 —— Safari 對直接畫的字的陰影是低解析度的、縮放時還會抖。 */
      let glowPass = false;
      /* 發光模式：每段字交給 drawGlowText 一次畫完三層（縮放時不抖，見 utils/stableText） */
      let glowMode: { blurs: number[]; color: string } | null = null;
      const drawAnimatedUnits = (stroke = false) => {
        // 排過版（多行、對齊、直排、底線）的文字套逐字動畫：一個字一個字照段落位置動
        if (layout && motionFrame?.lab) {
          drawTextRunsAnimated(ctx, layout, stroke, size, spacing, (paint, i, n, w, h) =>
            paintSelectedAnimation(ctx, motionFrame.lab, w, h, paint, i, n, { x: -w / 2, y: -h / 2, w, h }));
          return;
        }
        if (layout) {
          drawTextRuns(ctx, layout, stroke, (t, x, y) => {
            if (glowMode) { drawGlowText(ctx, t, x - spacing / 2, y, glowMode.blurs, glowMode.color, !layout.vertical && ctx.textAlign === 'center'); return true; }
            return (!image.strokeWidth || glowPass) && !layout.vertical && ctx.textAlign === 'center' && drawStableText(ctx, stroke ? 'stroke' : 'fill', t, x - spacing / 2, y);
          });
          return;
        }
        if (motionFrame?.lab) {
          const total = lines.reduce((n,line) => n + Array.from(line).length, 0);
          let offset = 0;
          lines.forEach((line,lineIndex) => {
            const raster = rasterizeSymbolAnimationLayers(line, family, size, stroke ? 'stroke' : 'fill',
              stroke ? (image.strokeColor || '#000000') : (image.color || '#FFFFFF'),
              stroke ? (image.strokeWidth || 0)*2 : 0, 7,
              image.sym ? undefined : {plainText:true,fontWeight:image.bold?700:400,fontStyle:image.italic?'italic':'normal',letterSpacing:spacing});
            // 字型還沒載入好時沒有貼圖：這一行照一般文字畫（不要整行消失，也不要用備用字型的貼圖）
            if (!raster) { const y = startY + lineIndex * lineH + dy; if (stroke) ctx.strokeText(line, dx, y); else ctx.fillText(line, dx, y); offset += Array.from(line).length; return; }
            raster.layers.forEach((layer,index) => {
              ctx.save();ctx.translate(dx+layer.pivotX,dy+startY+lineIndex*lineH+layer.pivotY);
              paintSelectedAnimation(ctx,motionFrame.lab,layer.w,layer.h,g=>g.drawImage(layer.canvas,layer.x-layer.pivotX,layer.y-layer.pivotY,layer.w,layer.h),offset+index,total,{x:layer.x-layer.pivotX,y:layer.y-layer.pivotY,w:layer.w,h:layer.h,src:layer.canvas});
              ctx.restore();
            });offset += raster.layers.length;
          });return;
        }
        if (!unitMotionFrame && !image.sym) {
          // 快取的點陣套在連續矩陣下：不會因為每個縮放倍率重新微調字形而抖動
          lines.forEach((line, i) => {
            const y = startY + i * lineH + dy;
            // 有描邊時填色也直接畫：描邊是直接畫的，兩者必須走同一套排字，描邊才不會歪
            if (glowMode) { drawGlowText(ctx, line, dx, y, glowMode.blurs, glowMode.color, true); return; }
            if ((!image.strokeWidth || glowPass) && drawStableText(ctx, stroke ? 'stroke' : 'fill', line, dx, y)) return;
            if (stroke) ctx.strokeText(line, dx, y); else ctx.fillText(line, dx, y);
          });
          return;
        }
        const raster = rasterizeSymbolAnimationLayers(
          image.text || '', family, size, stroke ? 'stroke' : 'fill',
          stroke ? (image.strokeColor || '#000000') : (image.color || '#FFFFFF'),
          stroke ? (image.strokeWidth || 0) * 2 : 0,
          // 穩定的高密度遮罩：預覽縮放不能換點陣的範圍
          7,
          image.sym ? undefined : {
            plainText: true,
            fontWeight: image.bold ? 700 : 400,
            fontStyle: image.italic ? 'italic' : 'normal',
            letterSpacing: spacing,
          },
        );
        if (!raster) {
          lines.forEach((line, i) => stroke
            ? ctx.strokeText(line, dx, startY + i * lineH + dy)
            : ctx.fillText(line, dx, startY + i * lineH + dy));
          return;
        }
        /* 符號靜止時也畫動畫所使用的同一張完整 raster，而不是切回 raw
           fillText。這是消除 iPhone 上「剛生成正常、進動畫就整串偏移」的
           關鍵：靜止、泡泡、縮放 II 現在共用同一個 anchor 與同一批像素。 */
        if (!unitMotionFrame) {
          ctx.drawImage(raster.fullCanvas,
            raster.fullSX, raster.fullSY, raster.fullSW, raster.fullSH,
            dx + raster.fullX, dy + raster.fullY, raster.fullW, raster.fullH);
          return;
        }
        const count = raster.layers.length;
        const bubbleSpan = 1 + Math.max(0, count - 1) * .2;
        const seq = unitMotionFrame.seq;
        raster.layers.forEach((layer, index) => {
          const q = seq === undefined ? 1 : Math.max(0, Math.min(1, seq * bubbleSpan - index * .2));
          if (seq !== undefined && q <= .001) return;
          const backQ = (() => {
            const c1 = 1.70158, c3 = c1 + 1, z = q - 1;
            return 1 + c3 * z * z * z + c1 * z * z;
          })();
          const scale = image.mo?.idle === 'symbol-breathe2' && unitMotionFrame.idleT !== undefined
            ? 1 + (symbolBreatheScale(index, unitMotionFrame.idleT, image.mo.amp, image.mo.speed) - 1)
                * (unitMotionFrame.waveMix ?? 1)
            : backQ;
          ctx.save();
          if (seq !== undefined) ctx.globalAlpha *= Math.min(1, q * 3);
          /* 每層只繞自己固定的墨水重心縮放；完整字串的 dx/dy 永遠不變，
             因此動畫與靜止共用同一個中心，不會向左漂移或重排組合字。 */
          ctx.translate(dx + layer.pivotX, dy + layer.pivotY);
          ctx.scale(scale, scale);
          paintSelectedAnimation(ctx, unitMotionFrame.lab, layer.w, layer.h, g => g.drawImage(layer.canvas,
            layer.x - layer.pivotX, layer.y - layer.pivotY,
            layer.w, layer.h), index, count,
            { x: layer.x - layer.pivotX, y: layer.y - layer.pivotY, w: layer.w, h: layer.h, src: layer.canvas });
          ctx.restore();
        });
      };
      const fill = () => drawAnimatedUnits(false);
      // 背景色塊、陰影在最底下（發光、描邊、字都疊在上面）；符號沒有這兩項
      if (!image.sym) {
        // 背景＝剛好填滿選中框（這裡的座標已經除掉四邊擠壓，框就是擠壓前的大小）
        paintTextBg(ctx, image, image.textStretchBaseW || image.width, image.textStretchBaseH || image.height);
        // 字的墨水在框裡上下置中（換字體不會忽上忽下）
        // 左右也照墨水置中（很多字體左右留白不對稱）。單行直接畫在 0；排過版的行畫在 spacing/2
        if (!image.vertical) ctx.translate(textInkShiftX(ctx, image.text || '', layout ? spacing / 2 : 0, image as any), textInkShift(ctx, image.text || '', lineH));
        ctx.fillStyle = image.color || '#FFFFFF';
        paintTextShadow(ctx, image, size, fill);
        // 字卡效果：立體厚度、外描邊（在發光、描邊、字的下面）
        paintTextDepth(ctx, image, size, 1, fill, () => drawAnimatedUnits(true));
        paintOuterStroke(ctx, image, 1, () => drawAnimatedUnits(true));
      }
      ctx.fillStyle = image.color || '#FFFFFF';
      if (image.glow) {
        ctx.shadowColor = image.glowColor || '#FFFFFF';
        glowPass = true;
        try {
          // shadowBlur 不吃目前的 CTM；高解析 backing store 必須手動換成實體像素。
          const blurs = [1, 2, 3].map(k => (Math.min(15, image.glow!) / 20) * 14 * k * contentScale * backingScale);
          // 一般文字（沒有逐字動畫）：三層一次畫好、縮放時重用；符號與逐字動畫照原本逐層畫
          if (!image.sym && !motionFrame?.lab && !unitMotionFrame) {
            glowMode = { blurs, color: image.glowColor || '#FFFFFF' };
            try { fill(); } finally { glowMode = null; }
          } else for (const b of blurs) {
            ctx.shadowBlur = b;
            shadowOnly(ctx, fill);
          }
        } finally { glowPass = false; }
        ctx.shadowBlur = 0;
        ctx.shadowColor = 'transparent';
      }
      if (image.strokeWidth) {
        // lineWidth 會跟著目前的 CTM 一起縮放，這裡維持基礎值即可。
        ctx.lineWidth = image.strokeWidth * 2;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = image.strokeColor || '#000000';
        drawAnimatedUnits(true);
      }
      // 填色（字卡可以是上下漸層）
      if (!image.sym) { ctx.fillStyle = textFillStyle(ctx, image, size); setRunGradient(ctx, image, size); }
      fill();
      setRunGradient(ctx, {}, size);
      if (!image.sym) {
        const L = layout || layoutText(ctx, image, image.text || '', size, lineH, spacing);
        ctx.fillStyle = image.color || '#FFFFFF';
        drawUnderline(ctx, image, L, size);
        paintDecoLines(ctx, image, L.w, L.h, size);
      }
      ctx.restore();

};
export { prepareClassicSymbolPlacement, TEXT_PLACEHOLDER };

/** 預覽和存檔的影格共用同一個區域動畫繪製 */
/* 預覽用：貼圖畫一次存成點陣，動畫每一格只貼圖（縮放／旋轉／位移／搖擺），波浪則把這張圖切條貼回去。
   原本每一格都整個重畫向量（波浪更是切 64 條、每條重畫一次），貼圖一多就卡。
   內容（物件本身、像素密度、星芒芒長、圓環揭露、照片／字型載入）沒變就不重畫。 */
/** 長按拖照片懸停的拍立得格子（那一格畫暗） */
let classicPolaDim: { id: string; cell: number } | null = null;
let classicSpriteEpoch = 0;
if (typeof window !== 'undefined') {
  window.addEventListener('abai-font-ready', () => { classicSpriteEpoch++; });
  onFramePhotoReady(() => { classicSpriteEpoch++; });
}
const classicSprite = (image: FloatingImage, motionFrame: ObjectMotionFrame | null | undefined, density: number) => {
  const frame = !!image.shape && isFrameShape(image.shape);
  const glow = frame ? 0 : glowAmount(image.shapeGlow as any);
  const lineBase = image.shapeLineBase || Math.max(image.width, image.height);
  // 發光、描邊會長到框外：留邊照匯出那條式子（框類沒有發光，只留一點）
  const pad = frame ? 4 : Math.max(24, Math.max(image.width, image.height) * (.22 + .19 * glow), lineBase / 160 * (12 + 4 * Math.max(0, image.shapeStrokeW || 0)));
  const W0 = image.width + pad * 2, H0 = image.height + pad * 2;
  // 密度取到 0.25 一格（縮放動畫的每一格不重畫）；總像素上限約 600 萬
  let d = Math.max(.5, Math.ceil(density * 4) / 4);
  d = Math.min(d, Math.sqrt(6e6 / Math.max(1, W0 * H0)), 4096 / Math.max(W0, H0));
  const holeImg = image.shape === 'hole' && image.holeType && isImageHole(image.holeType) ? getHoleImg(image.holeType) : null;
  const key = [d.toFixed(3), motionFrame?.ringReveal ?? 1, motionFrame?.rayK ?? '', (motionFrame as any)?.scoreAnim ?? '',
    classicSpriteEpoch, classicPolaDim?.id === image.id ? classicPolaDim.cell : '', holeImg ? +!!(holeImg.complete && holeImg.naturalWidth) : '',
    framePhotoReady(image.shapeFrameOpts?.imageSrc) ? 1 : 0].join('|');
  const hit = classicSpriteCache.get(image);
  if (hit && hit.key === key) return hit;
  const c = hit?.c ?? document.createElement('canvas');
  const pw = Math.max(1, Math.ceil(W0 * d)), ph = Math.max(1, Math.ceil(H0 * d));
  if (c.width !== pw || c.height !== ph) { c.width = pw; c.height = ph; }
  const g = c.getContext('2d')!;
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, pw, ph);
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.setTransform(pw / W0, 0, 0, ph / H0, pw / 2, ph / 2);
  paintClassicSceneVector(g, image, motionFrame, d, true);
  const out = { key, c, pad };
  classicSpriteCache.set(image, out);
  return out;
};

const inkKeys = new WeakMap<object, string>();
/** 一件東西現在畫出來的樣子（含滑桿正在拖的草稿）；照片本身是另外一層，不必把內容算進來 */
const sceneInkKey = (image: FloatingImage, photo: boolean) => {
  const draft = classicVectorDraft(image.id); if (photo && !draft) return '';
  if (draft) return JSON.stringify({ ...image, ...draft });
  let key = inkKeys.get(image); if (key === undefined) inkKeys.set(image, key = JSON.stringify(image)); return key;
};
export const paintClassicAnimatedVector = (ctx: CanvasRenderingContext2D, image: FloatingImage,
  motionFrame: ObjectMotionFrame | null | undefined, density: number, cacheGlow = false, sprite = false) => {
  if (motionFrame?.lab && image.text === undefined) {
    paintSelectedAnimation(ctx, motionFrame.lab, image.width, image.height,
      g => paintClassicSceneVector(g, image, motionFrame, density, cacheGlow), 0, 1,
      // 失焦快取的身分＝這個物件（範圍跟舊的一樣：對角線的 0.8 倍）
      { x: -image.width * .8, y: -image.height * .8, w: image.width * 1.6, h: image.height * 1.6, src: image });
    return;
  }
  const phase = motionFrame?.gridWave;
  const mix = motionFrame?.waveMix ?? 1;
  const waving = phase !== undefined && mix > 1e-5;
  const amp = waving ? Math.min(10, image.height * .065) * Math.max(.15, (image.mo?.amp ?? 50) / 100) * mix : 0;
  // 樂譜：波浪直接套在形狀的每個點上（不切片、不重畫好幾次）
  if (image.shape && isScoreKind(image.shape)) {
    const wf = waving ? { ...motionFrame, scoreWave: [phase!, amp / Math.max(1, image.height)] } as any : motionFrame;
    paintClassicSceneVector(ctx, image, wf, density, cacheGlow);
    return;
  }
  /* 只用在拍立得（相紙紋理每格重畫很貴）。實測霧白邊框、集中線、一般貼圖直接畫向量反而比貼整張大圖快 */
  const useSprite = sprite && image.shape === 'frame-polaroid' && !motionFrame?.scatterItem;
  const spr = useSprite ? classicSprite(image, motionFrame, density) : null;
  const paintBody = (g: CanvasRenderingContext2D) => {
    if (spr) g.drawImage(spr.c, -image.width / 2 - spr.pad, -image.height / 2 - spr.pad, image.width + spr.pad * 2, image.height + spr.pad * 2);
    else paintClassicSceneVector(g, image, motionFrame, density, cacheGlow);
  };
  if (!waving) { paintBody(ctx); return; }
  // 發光會長到框外（最大那層模糊＝長邊 × 0.135 × 強度），切片的範圍要包住它，不然發光被切掉
  const pad = spr ? spr.pad : Math.max(100, Math.max(image.width, image.height) * .5 * glowAmount(image.shapeGlow as any) + 40);
  const span = image.width + pad * 2;
  const reveal = Math.max(0, Math.min(1, motionFrame?.gridReveal ?? 1));
  const step = span / 64;
  for (let i = 0; i < 64; i++) {
    const x = -span / 2 + i * step;
    if (x > -image.width / 2 + image.width * reveal) break;
    const y0 = Math.sin(((x + image.width / 2) / image.width - phase!) * Math.PI * 2) * amp;
    const y1 = Math.sin(((x + step + image.width / 2) / image.width - phase!) * Math.PI * 2) * amp;
    const slope = (y1 - y0) / step;
    ctx.save();
    ctx.beginPath(); ctx.rect(x, -image.height / 2 - pad, step + .1, image.height + pad * 2); ctx.clip();
    ctx.transform(1, slope, 0, 1, 0, y0 - slope * x);
    paintBody(ctx);
    ctx.restore();
  }
};

/* 選中框、控制點、工具列一定要有自己的圖層：沒有的話 WebKit 有時把它跟工作區併成同一張畫，
   頁面（自己有圖層）就會蓋在上面，只剩露出頁面外的半顆控制點。用 opacity 宣告，不影響清晰度。 */
const CHROME_OWN_LAYER = 'opacity';
const FloatingImageComponentBase: React.FC<FloatingImageComponentProps> = ({
  motionLock = false,
  scene,
  sceneMotionFrame,
  image: committedImage,
  isSelected,
  shapeSelected,
  onShapeTap,
  onSelect,
  onChange,
  onDelete,
  pagesContainerRef,
  canvasKRef,
  canvasScale = 1,
  hasActiveGuidelines = false,
  onDragStart,
  onDragMove,
  onDragEnd,
  onGrip,
  onScaleStart,
  onScaleMove,
  onStretchMove,
  onScaleEnd,
  isSwapTarget = false,
  isSwapSource = false,
  stackIndex = 0,
  onLayerAction,
  canLayerUp = true,
  canLayerDown = true,
  toolbarAbove,
  maxTextWidth,
  canvasHeight,
  isTextEditing = false,
  onTextEditEnd,
  hideToolbar = false,
  gestureRendering = false,
  backdropFrozen = false,
  liveTuning = false,
  hideChrome = false,
  lutRevision = 0,
  touchMode = 'none',
  dragShift = null,
  sortPage = null,
  onSwapTouchStart,
  onSwapTouchMove,
  onSwapTouchEnd,
  chromeLayer = null,
  motionFrame = null,
  motionPickOnly = false,
  motionTargetFlash = null,
  videoPaused = false,
}) => {
  const liveDraft = useSyncExternalStore(
    useCallback(notify => subscribeClassicVectorDraft(committedImage.id, notify), [committedImage.id]),
    useCallback(() => classicVectorDraft(committedImage.id), [committedImage.id]),
    () => null,
  );
  /* 只有本物件會因 draft 改變而 render；父層與其他頁面完全不參與。 */
  const image = liveDraft ? { ...committedImage, ...liveDraft } : committedImage;
  const imageRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isScaling, setIsScaling] = useState(false);
  
  const dragStart = useRef<{ pointerId: number; startX: number; startY: number; imgX: number; imgY: number } | null>(null);
  const rotateStart = useRef<{ pointerId: number; startAngle: number; imgRotation: number } | null>(null);
  const scaleStart = useRef<{
    pointerId: number;
    corner: 'tl' | 'tr' | 'bl' | 'br';
    pivotX: number;
    pivotY: number;
    dragLocalX: number;
    dragLocalY: number;
    oppositeLocalX: number;
    oppositeLocalY: number;
    rotationRad: number;
  } | null>(null);
  const stretchStart = useRef<{
    pointerId: number; side: 't' | 'r' | 'b' | 'l'; startX: number; startY: number;
    width: number; height: number; x: number; y: number; rotationRad: number;
  } | null>(null);

  /* iOS 偶爾會把最後一個 pointerup/touchend 送到被重新合成後的祖先，而不是
     起手的物件節點。局部 isDragging/isScaling 若因此卡住，外框和藥丸就永遠
     過不了顯示條件。和創意拼圖一樣加全域兜底；延後一格讓正常的局部收尾先跑。 */
  useEffect(() => {
    /* 監聽器必須在手勢開始前就存在。若等 isDragging/isScaling render 後才掛，
       極快的按下／放開可能已錯過 pointerup，選中框便會一直隱藏。 */
    let timer = 0;
    const finish = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        dragStart.current = null;
        rotateStart.current = null;
        scaleStart.current = null;
        stretchStart.current = null;
        setIsDragging(false);
        setIsScaling(false);
      }, 0);
    };
    const finishTouch = (e: TouchEvent) => { if (e.touches.length === 0) finish(); };
    const finishVisibility = () => { if (document.visibilityState !== 'visible') finish(); };
    window.addEventListener('pointerup', finish, true);
    window.addEventListener('pointercancel', finish, true);
    window.addEventListener('touchend', finishTouch, true);
    window.addEventListener('touchcancel', finishTouch, true);
    window.addEventListener('blur', finish);
    document.addEventListener('visibilitychange', finishVisibility);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerup', finish, true);
      window.removeEventListener('pointercancel', finish, true);
      window.removeEventListener('touchend', finishTouch, true);
      window.removeEventListener('touchcancel', finishTouch, true);
      window.removeEventListener('blur', finish);
      document.removeEventListener('visibilitychange', finishVisibility);
    };
  }, []);

  /** 畫布縮放倍率；沒傳就是 1（不縮放） */
  const canvasK = () => (canvasKRef?.current || 1);

  const getClientCenter = () => {
    if (!pagesContainerRef.current) return { x: 0, y: 0 };
    const containerRect = pagesContainerRef.current.getBoundingClientRect();
    // 容器的 rect 是螢幕座標，物件的 x／y 是內容座標 —— 要先乘上倍率才對得起來
    const k = canvasK();
    const cx = containerRect.left + (image.x + (image.width * image.scale) / 2) * k;
    const cy = containerRect.top + (image.y + (image.height * image.scale) / 2) * k;
    return { x: cx, y: cy };
  };

  const touchStart = useRef<{ x: number, y: number, time: number, pointerId: number } | null>(null);

  // 文字圖層的框跟著內容貼合，選取框才不會離字太遠
  const textRef = useRef<HTMLDivElement>(null);
  const textInnerRef = useRef<HTMLSpanElement>(null);
  const textMeasureRef = useRef<HTMLSpanElement>(null);
  const textAreaRef = useRef<HTMLTextAreaElement>(null);
  /** 輸入中的插入點（自己畫的游標位置；真正的輸入框是看不見的） */
  const [textCaret, setTextCaret] = useState<number | null>(null);
  const syncTextCaret = (el: HTMLTextAreaElement) => setTextCaret(el.selectionEnd ?? el.value.length);

  /* 輸入框是「手指放開」那一刻才打開的，而瀏覽器在 touchend 之後還會補送
     一輪滑鼠事件（mousedown/click）到畫布上 —— 那一下會把焦點從剛冒出來的
     輸入框搶走，看起來就是鍵盤閃一下又收掉、字也打不進去。
     記下打開的時間，同一下手勢造成的失焦就不算數（見下面 textarea 的 onBlur）。 */
  const textOpenAt = useRef(0);

  // 進入畫布上打字時把游標移到最後面，並叫出原生鍵盤。
  // 內容還是預設的「輸入文字」就先清空 —— 使用者不用自己一個字一個字刪。
  useEffect(() => {
    if (!isTextEditing) return;
    textOpenAt.current = performance.now();
    if (image.text === TEXT_PLACEHOLDER) onChange({ text: '' });
    const el = textAreaRef.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    const n = el.value.length;
    try { el.setSelectionRange(n, n); } catch {}
    setTextCaret(n);
  }, [isTextEditing]);

  /* 輸入中點一下那段字＝把插入點移到點的位置。真正的輸入框看不見，所以用
     顯示層每個字的邊界（Range 的螢幕矩形，已含縮放與旋轉）找最近的位置。
     點在字外面就照常結束輸入。 */
  useEffect(() => {
    if (!isTextEditing) return;
    const onDown = (e: PointerEvent) => {
      const span = textInnerRef.current, field = textAreaRef.current;
      if (!span || !field) return;
      const box = span.getBoundingClientRect(), pad = 12;
      if (e.clientX < box.left - pad || e.clientX > box.right + pad || e.clientY < box.top - pad || e.clientY > box.bottom + pad) return;
      const nodes: Text[] = [];
      const walker = document.createTreeWalker(span, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) if (!(n.parentElement?.closest('.abai-text-caret'))) nodes.push(n as Text);
      const range = document.createRange();
      let best = 0, bestD = Infinity, offset = 0;
      const consider = (node: Text, i: number, at: number) => {
        range.setStart(node, i); range.setEnd(node, i);
        const r = range.getClientRects()[0] || range.getBoundingClientRect();
        if (!r || (!r.width && !r.height && !r.left && !r.top)) return;
        const d = Math.hypot(e.clientX - r.left, (e.clientY - (r.top + r.bottom) / 2) * 2);
        if (d < bestD) { bestD = d; best = at; }
      };
      for (const node of nodes) {
        const t = node.data;
        for (let i = 0; i <= t.length; i++) consider(node, i, offset + i);
        offset += t.length;
      }
      e.preventDefault(); e.stopPropagation();
      textOpenAt.current = performance.now();   // 這次點擊不能結束編輯
      try { field.focus({ preventScroll: true }); field.setSelectionRange(best, best); } catch {}
      setTextCaret(best);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [isTextEditing]);

  // 打完什麼都沒留就把預設字放回去，圖層才不會變成看不見的空框。
  // 符號放回去的是那顆符號本身 —— 刪過頭了也還救得回來。
  const prevTextEditing = useRef(isTextEditing);
  useEffect(() => {
    if (prevTextEditing.current && !isTextEditing && image.text === '') {
      onChange({ text: image.sym || TEXT_PLACEHOLDER });
    }
    prevTextEditing.current = isTextEditing;
  }, [isTextEditing, image.text]);
  // 量測用的是另一個「永遠 1 倍大」的隱藏 span，跟 scale 完全脫鉤。
  //
  // 而且只有「真的會改變排版的東西」變了才量：onChange 是行內箭頭函式，
  // 每次 render 都是新的參考，捏合的每一格都會跑進來強制同步 reflow
  // （offsetWidth/offsetHeight），手機上就是一邊縮放一邊抖。
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const dimsRef = useRef({ w: image.width, h: image.height });
  dimsRef.current = { w: image.width, h: image.height };

  /* 這裡一定要用 useLayoutEffect，不能用 useEffect。
     useEffect 是「畫完才跑」：改字級那一幀會先用『新字級 + 舊寬高』畫出來，
     下一幀量到新寬高才修正 —— 拉滑桿時每一格都閃一下，就是這個一幀落差。
     useLayoutEffect 在瀏覽器畫之前就量完並改好，錯的那一幀根本不會上畫面。 */
  useLayoutEffect(() => {
    if (image.text === undefined) return;
    if (image.sym) {
      let alive = true;
      const fam = (image.sym ? SYMBOL_FONT : (image.fontFamily || DEFAULT_FONT));
      /* 與創意拼圖完全同源：新增、顯示、命中和選中框都使用 symbolBox /
         measureSymbolInk。這裡不再用 SVG getBBox 覆蓋一次尺寸，不然等於同一個
         符號同時擁有 Canvas 與 SVG 兩套邊界，放大後框必然逐漸對不上。 */
      ensureFont(fam).then(() => {
        if (!alive) return;
        /* 新增符號時已在真正字體載入後量過同一個字級；沿用該快取，
           不在首次顯示／拖動前重新掃描整張 alpha 畫布。歷史資料若尚未
           有快取，這裡仍會正常量一次。 */
        const size = image.fontSize || 40;
        const ink = measureSymbolStickerInk(image.text || image.sym!, fam);
        /* 與創意拼圖相同：alpha 墨水的四邊各保留 4px；框以這個真正墨水盒
           為準，不再使用
           Unicode 字串的 advance width（長符號右側被截掉就是兩者混用）。 */
        const bounds = { w: Math.max(6, ink.w * size + 8), h: Math.max(6, ink.h * size + 8) };
        const patch: Partial<FloatingImage> = {};
        const nw = bounds.w, nh = bounds.h;
        if (Math.abs(nw - dimsRef.current.w) > 0.1) {
          patch.width = nw;
          patch.x = image.x + (dimsRef.current.w - nw) / 2;
        }
        if (Math.abs(nh - dimsRef.current.h) > 0.1) {
          patch.height = nh;
          patch.y = image.y + (dimsRef.current.h - nh) / 2;
        }
        if (patch.width !== undefined || patch.height !== undefined) onChangeRef.current(patch);
      });
      return () => { alive = false; };
    }
    const measure = (near = 1) => {
      /* 可見文字現在走 Canvas／快照，舊的隱藏 DOM span 位於已經不會進入的
         fallback 分支，因此 textMeasureRef 永遠是 null，文字便一直保留新增時
         70% 頁寬的大盒。直接用最終繪製引擎的 measureText 量同一套字體、字號
         與字距，框只包真正排版寬高；尺寸改變時同時守住中心。 */
      const c = document.createElement('canvas');
      const g = c.getContext('2d');
      if (!g) return;
      const size = image.fontSize || 40;
      g.font = `${image.italic ? 'italic ' : ''}${image.bold ? 700 : 400} ${size}px ${fontStack(fam)}`; primeCanvasFont(g.font);
      const spacing = image.letterSpacing || 0;
      const lines = (image.text === '' ? TEXT_PLACEHOLDER : (image.text || TEXT_PLACEHOLDER)).split('\n');
      const metrics = lines.map(line => g.measureText(line || ' '));
      /* 跟繪製端同一個寬度：Canvas 的 letterSpacing 在每個字（含最後一個）
         後面都加一次，textAlign center 也是以這個完整前進寬度置中。 */
      let w = Math.max(6, ...lines.map((line, index) => {
        const glyphs = Array.from(line);
        return metrics[index].width + glyphs.length * spacing;
      })) + 8;
      /* 有表情符號時 iPhone 量出來偏小（見 utils/stableText 的 emojiSafeInk），框要撐到表情符號真正的高度 */
      const emoji = lines.some(hasEmoji);
      const ascent = Math.max(size * (emoji ? 1 : .7), ...metrics.map(m => m.actualBoundingBoxAscent || 0));
      const descent = Math.max(size * (emoji ? .32 : .15), ...metrics.map(m => m.actualBoundingBoxDescent || 0));
      /* 行盒不再用整個 font-size × 1.12 當成字形高度。真正選中框只包住
         actualBoundingBox 的頂／底，再加對稱 4px，所以下方不會多留一截。 */
      let h = Math.max(6, (lines.length - 1) * size * (image.lineHeight ?? TEXT_LINE_HEIGHT) + ascent + descent) + 8;
      /* 實際像素量到的墨水（Safari 量字有些字體上下差很多）：框至少包住它；繪製時墨水會置中在框裡 */
      if (!image.sym && !image.vertical) {
        g.textAlign = 'center'; g.textBaseline = 'middle'; (g as any).letterSpacing = `${spacing}px`;
        const fi = inkExtent(g, lines[0] || ' '), la = inkExtent(g, lines[lines.length - 1] || ' ');
        let l = Infinity, r = -Infinity;
        for (const line of lines) { const e = line ? inkExtent(g, line) : null; if (e) { l = Math.min(l, e[0]); r = Math.max(r, e[1]); } }
        if (fi && la) h = Math.max(h, (lines.length - 1) * size * (image.lineHeight ?? TEXT_LINE_HEIGHT) + la[3] - fi[2] + 8);
        if (Number.isFinite(l)) w = Math.max(w, r - l + 8);
      }
      // 直排：寬＝行數×行距、高＝最長那一行的字數（跟繪製端 layoutText 同一條式子）
      if (!image.sym && image.vertical) {
        const L = layoutText(g, image, lines.join('\n'), size, size * (image.lineHeight ?? TEXT_LINE_HEIGHT), spacing);
        w = L.w + 8; h = L.h + 8;
      }
      // 字卡的立體厚度、裝飾線會長出字外，框要一起包住（兩邊對稱加，字才維持置中）
      if (!image.sym) { const ep = textEffectPad(image, size); w += ep.w * 2; h += ep.h; }
      const patch: Partial<FloatingImage> = {};
      /* 被四邊擠壓過的文字：量到的是未擠壓的自然尺寸。框要維持原本的擠壓
         比例，基準尺寸換成新的自然尺寸，字距／字級一改，框才會跟著等比變寬，
         而不是把擠壓還原、或把字拉變形。 */
      const sx = image.textStretchBaseW ? dimsRef.current.w / image.textStretchBaseW : 1;
      const sy = image.textStretchBaseH ? dimsRef.current.h / image.textStretchBaseH : 1;
      const nw = w * sx, nh = h * sy;
      if (Math.abs(nw - dimsRef.current.w) > near) {
        patch.width = nw;
        patch.x = image.x + (dimsRef.current.w - nw) / 2;
        if (image.textStretchBaseW) patch.textStretchBaseW = w;
      }
      if (Math.abs(nh - dimsRef.current.h) > near) {
        patch.height = nh;
        patch.y = image.y + (dimsRef.current.h - nh) / 2;
        if (image.textStretchBaseH) patch.textStretchBaseH = h;
      }
      if (patch.width !== undefined || patch.height !== undefined) onChangeRef.current(patch);
    };
    /* 換字體／換斜體會抖一下，是因為新的字身還沒下載完。這時候量到的是
       退回字體的寬高，先把框改成那個尺寸、等字身到了再改回來 —— 使用者看到
       的就是「跳一次又跳回來」。
       所以：字身已經在手上才立刻量；還沒在的話這一輪先不動框，等真的載好
       再量一次，框就只會變一次。 */
    const fam = (image.sym ? SYMBOL_FONT : (image.fontFamily || DEFAULT_FONT));
    const spec = `${image.italic ? 'italic ' : ''}${image.bold ? 700 : 400} ${(image.fontSize || 40)}px "${fam}"`;
    const fontsApi = typeof document !== 'undefined' ? document.fonts : undefined;
    // CSS 還沒到的時候 @font-face 還不存在，check 會拿到「可以」的假答案，
    // 所以要先確認 CSS 真的下載完了才信它。
    /* 斜體還要多確認一件事：斜體的 CSS 也回來了沒。CSS 還沒到的時候
       斜體的 @font-face 根本不存在，check 會配到系統的假斜體然後回「可以」，
       量到的就是假斜體的寬高。 */
    const italicSettled = !image.italic || knownItalic(fam) !== undefined;
    /* 要用這段字本身去問：中文字體拆成很多小份，不給字只問得到英數那一份，中文會用系統字量、之後也不會重量 */
    const words = image.text || TEXT_PLACEHOLDER;
    const ready = !fontsApi || (fontCssLoaded(fam) && italicSettled && fontsApi.check(spec, words));
    if (ready) { measure(); return; }

    let alive = true;
    /* 等太久先用手上的字量一次（暫時的）；字真的到了要再量一次，而且差一點點也要更新 ——
       以前差不到 1 點就不改，框會一直停在暫時的寬度，字就偏了一點 */
    let loaded = false, rough = false;
    const done = () => { loaded = true; if (alive) measure(rough ? .01 : 1); };
    Promise.all([ensureFont(fam), image.italic ? ensureItalic(fam) : Promise.resolve()])
      .then(() => fontsApi!.load(spec, words))
      .then(done, done);
    // 真的載不到（離線、家族名打錯）就別讓框永遠停在舊尺寸
    const t = setTimeout(() => { if (alive && !loaded) { rough = true; measure(); } }, 3000);
    return () => { alive = false; clearTimeout(t); };
  }, [image.text, image.sym, image.fontFamily, image.fontSize, image.bold, image.italic, image.letterSpacing, image.strokeWidth, image.lineHeight, image.vertical, image.depth, image.deco, maxTextWidth]);

  /* 圓角／羽化／發光都自己畫在 canvas 上，預覽與匯出走同一套邏輯 */
  const shapeCanvasRef = useRef<HTMLCanvasElement>(null), shapeHeld = useRef<HTMLCanvasElement | null>(null);
  /* 離開拼圖、刪掉照片：畫布馬上還記憶體，不等系統有空才回收（一張可以到 13MB） */
  useEffect(() => () => { const c = shapeHeld.current; if (c && !c.isConnected) c.width = c.height = 0; }, []);
  const waveImageCanvasRef = useRef<HTMLCanvasElement>(null);
  const waveImageScratchRef = useRef<HTMLCanvasElement | null>(null);
  /* 兩個 dpr 是不同的東西，之前混用是錯的：
       geoDpr —— 螢幕「真正」的實體像素密度。版面盒要吸到它的格線上才叫對齊；
                 iPhone 常見是 3，之前拿被上限砍到 2 的那個去吸等於吸到半格，
                 在 3 倍螢幕上根本沒對齊，縮放時照樣沿路留殘影。
       shapeDpr —— 只決定 canvas 內部像素密度，必須同時受畫布面積限制。 */
  const geoDpr = Math.min(4, Math.max(1, typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1));
  /** 把長度吸到整數個實體像素（見 wrapGeo 的說明） */
  const snapPx = (v: number) => Math.round(v * geoDpr) / geoDpr;
  /** 吸到「偶數個」實體像素 —— 這樣一半也還落在格線上（見 wrapGeo） */
  const snapPx2 = (v: number) => (Math.round((v * geoDpr) / 2) * 2) / geoDpr;
  /** 重畫收斂成一幀一次用的 */
  const rafRef = useRef(0);
  const drawnSrcRef = useRef<string | null>(null);
  /* 物件本體、選中框、控制點必須共用同一組「實體像素對齊後」尺寸。
     本體外殼用 snapPx2 的話，SVG／文字與 frameRect 仍用未取整尺寸；
     縮放經過半像素邊界時，兩邊會在不同幀進位，看起來就是圖形在框內抖動。 */
  // 四邊擠壓期間不能逐幀取整：取整點會讓本應固定的對邊在兩個實體像素間跳。
  // 放手後再恢復像素對齊，靜止畫面仍保持銳利。
  const stretching = !!stretchStart.current;
  /* 互動中絕不能逐幀跨越實體像素取整點：縮放、旋轉或拖曳時若每一格都
     Math.round，物件中心會在相鄰像素間跳。手勢期間保留連續幾何，放手後才
     一次吸回實體像素格，兼顧操作穩定與靜止清晰度。 */
  const liveGeometry = stretching || isScaling || isDragging || hideChrome;
  /* 對齊線出現時，物件邊緣必須嚴格使用吸附後的邏輯座標；若再用 snapPx/snapPx2
     二次取整，本體會相對頁面移動半個像素，產生白縫或越過藍線。 */
  /* 照片本體不能在放手後再各自取整位置與尺寸。頁面與照片處於同一個邏輯
     座標系，吸附後的邊本來已經嚴格相等；二次取整會讓兩者相差半個裝置像素，
     預覽就露出白縫。文字／圖形仍保留既有靜止取整以維持銳利。 */
  const isPlainRaster = image.text === undefined && !image.shape;
  /* 向量物件也始終保留連續幾何。舊做法在第一次拖動時才從 snapPx2 切到
     浮點尺寸，光是切換模式就會重建一次 Canvas，因此圖形第一下會黏住；
     而預覽縮放時，各物件跨越取整門檻的時機不同，也會看起來互相抖動。 */
  const exactAlignedGeometry = liveGeometry || hasActiveGuidelines || isPlainRaster
    || image.text !== undefined || !!image.shape;
  const boxW = exactAlignedGeometry ? image.width * image.scale : snapPx2(image.width * image.scale);
  const boxH = exactAlignedGeometry ? image.height * image.scale : snapPx2(image.height * image.scale);
  /* 形狀、發光、影片與特效不能隨物件尺寸無限制配置 backing store。
     例如 2000×2700 的照片以 8 倍密度會要求約 1.4 GB 的單張 RGBA 畫布，
     WebKit 會停頓甚至終止頁面。超出預算時反向降低內部密度；均勻縮放到
     預算後 W/H 保持固定，拖曳白點不再每一幀重新配置越來越大的畫布。 */
  /* 套了樣式（圓角、羽化、描邊、陰影、濾鏡…）的圖片：整組用「畫的那一刻的大小」排好，之後移動、縮放、旋轉
     只改最外層的變換，裡面的照片、影子、光暈完全不動也不重畫 —— 以前每動一格就重畫一張最多 800 萬像素的畫布，
     影子又另外用版面座標擺，各自取整，所以又卡又抖。放手後大小差太多才照新的大小重畫一次。 */
  const usedCanvasRef = useRef(false), aliveRef = useRef(true);
  useEffect(() => { aliveRef.current = true; return () => { aliveRef.current = false; }; }, []);
  const styledPhoto = isPlainRaster && !image.isVideo && !motionFrame && (usedCanvasRef.current
    || !!(image.feather || image.imgRadius || image.imgGlow || image.imgStrokeWidth || image.imgShadow || isImgShaped(image.imgShape) || hasPhotoFx(image.fx)));
  const drawnScaleRef = useRef(image.scale);
  if (!styledPhoto || (!liveGeometry && (image.scale > drawnScaleRef.current * 1.25 || image.scale < drawnScaleRef.current * .5))) drawnScaleRef.current = image.scale;
  /** 這一組畫布照幾倍畫、畫出來多寬多高（沒套樣式的東西就等於現在的大小） */
  const sS = styledPhoto ? drawnScaleRef.current : image.scale, sW = styledPhoto ? image.width * sS : boxW, sH = styledPhoto ? image.height * sS : boxH;
  const poseK = image.scale / Math.max(1e-6, sS);
  const surfacePad = ((image.imgGlow ? Math.ceil(GLOW_BLUR_UNIT * GLOW_EXTENT) : 0)
    + imgStrokePad(image)) * sS;
  const surfaceW = Math.max(1, sW + 2 * surfacePad);
  const surfaceH = Math.max(1, sH + 2 * surfacePad);
  /* 手指正按著滑桿、或正在擠壓：每一格都要重畫，照「螢幕上真的有幾個像素」畫就好（看起來一樣清楚），放手後再補成放大也清楚的那張 */
  const [redrawing, setRedrawing] = useState(false);
  const shapeDpr = previewSurfaceDpr(surfaceW, surfaceH, Math.min(8, geoDpr * (styledPhoto && (redrawing || stretching) ? Math.max(.5, canvasK()) * Math.max(1, poseK) * 1.25 : 3)));
  /* 畫到預覽上用「夠清楚就好」的那一份（見 utils/previewCopies）：一般大小用小副本，
     拉大或畫面放大到小副本不夠時才換原圖。存檔、構圖照樣用原圖 */
  usePreviewCopies();
  const requestedSrc = image.text !== undefined || image.isVideo || !image.src ? image.src
    : previewSrc(image.src, sharpNeed(Math.max(sW, sH) * Math.min(3, window.devicePixelRatio || 1) * previewZoom() * (styledPhoto ? 1.6 : 1.1), previewPhotoCount()));
  // 同一張照片切換解析度時，場景繼續使用上一個可畫的元素。不能提前把新網址
  // 傳給 paint，否則新元素還沒載入的那格會直接略過整張照片。
  const [ready, setReady] = useState<{ original:string; src:string; el:HTMLImageElement } | null>(null);
  const raster = image.text === undefined && !image.isVideo && !!image.src;
  const photo = raster && ready?.original === image.src ? ready : null;
  const pvSrc = photo?.src ?? requestedSrc;
  const shapeImgReady = !!photo;
  useEffect(() => {
    if (!raster) { setReady(null); return; }
    const el = getPreviewImg(requestedSrc);
    let active = true;
    const publish = () => {
      if (active && el.complete && el.naturalWidth) setReady({ original: image.src, src: requestedSrc, el });
    };
    if (el.complete && el.naturalWidth) publish();
    else el.addEventListener('load', publish);
    return () => { active = false; el.removeEventListener('load', publish); };
  }, [image.src, requestedSrc, raster]);
  const renderScale = Math.max(
    boxW / Math.max(1, image.width),
    boxH / Math.max(1, image.height),
  );
  const textRenderScale = liveGeometry ? image.scale : 1;
  const textMetricScale = liveGeometry ? 1 : image.scale;
  // 發光與描邊都會超出框，canvas 要留邊。
  // 留邊固定用「最大強度」算：拖發光滑桿時邊界就不會每一格都變，
  // 不然 canvas 的位置與大小一直重算，圖看起來就是在抖。
  // 發光留的是「最大強度的光散到哪裡」，留少了預覽的光會被 canvas 邊界
  // 切掉一個直角，跟匯出也對不起來。
  const rawGlowPad = Math.round(
    ((image.imgGlow ? Math.ceil(GLOW_BLUR_UNIT * GLOW_EXTENT) : 0)
      + imgStrokePad(image)) * sS,
  );
  /* 選取中（正在調描邊／發光）預留空間只增不減：描邊拉回 0、發光從有到無時，
     畫布尺寸若跟著縮，瀏覽器會先清空畫布、下一格才重畫 —— iPhone 上就看到閃一下（黑／底下透出來），
     或舊的那張被拉伸成新的大小（看起來突然變小）。取消選取時才收回。 */
  const padHoldRef = useRef(0);
  if (!isSelected) padHoldRef.current = rawGlowPad;
  else padHoldRef.current = Math.max(padHoldRef.current, rawGlowPad);
  const glowPad = padHoldRef.current;
  /* 長按拖曳互換時「變暗的那一塊」要照圖層現在的形狀走 */
  const dimShape = useMemo(
    () => shapeParts(image, sW, sH),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sW, sH, image.imgRadius, image.feather, image.imgShape],
  );
  /* ── 影片也要能調 ──────────────────────────────────────────────────
     這裡不把影片排除在 canvas 那條路之外，不然濾鏡、圓角、羽化、
     描邊、發光在影片上**全部按了沒反應**（面板照樣長出來，只是不會動）。
     原因不是懶得做，是那條路的第一個動作 `drawImage(來源, …)` 對影片太貴：
     一段 1080p 的片子，光這一下在手機等級的 CPU 上就要 20.9 毫秒，
     一秒 30 格根本畫不完。

     做法：影片的影格先由 utils/videoGl 上到 GPU（1.0 毫秒，而且不佔
     主執行緒），顏色鏈用烤好的 33³ 查色表在著色器裡查完，
     再把**那張已經是 RGB 的小畫布**餵進原本這條路。
     於是圓角／羽化／描邊／發光那一整段程式碼一行都不用改，
     照片跟影片走的是同一份，長相不可能不一樣。 */
  const isVid = !!image.isVideo;
  /** 這一層的 <video>。有 fx／形狀時它不上畫面，只當 GPU 的來源。 */
  const glVideoRef = useRef<HTMLVideoElement | null>(null);
  const [vidReady, setVidReady] = useState(false);
  /** 構圖裁切後那一張（重複使用，不要每格開一張新的） */
  const glGeoRef = useRef<HTMLCanvasElement | null>(null);
  /* GPU 那條路整段搬到 useVideoFxGl 了，內容一行都沒有改。 */
  const { glCanvas, glLive, glDead } = useVideoFxGl(
    glVideoRef, image.fx, lutRevision, boxW, boxH, shapeDpr,
    !!image.isVideo && vidReady && hasPhotoFx(image.fx),
  );

  /* 一旦用過 canvas 就一直用下去（usedCanvasRef，宣告在上面算尺寸的地方）：把滑桿拉回 0 的那一格如果從 canvas 換成 <img>，
     新的 <img> 還沒畫上來，圖片就會整張閃掉一下。值全是 0 的時候 canvas 畫的就是原圖，看起來一樣。 */
  /** 只有效果的照片：效果畫布直接掛在這裡顯示（見 shape 畫布的 draw） */
  const fxHostRef = useRef<HTMLDivElement>(null);
  const shapeScratchRef = useRef<HTMLCanvasElement | null>(null);
  const fxFlatRef = useRef<{ key: string; cv: HTMLCanvasElement; ready: boolean } | null>(null);
  useEffect(() => () => { const f = fxFlatRef.current; if (f) { f.cv.width = f.cv.height = 1; fxFlatRef.current = null; } }, []);
  useEffect(() => () => { const c = shapeScratchRef.current; if (c) { c.width = c.height = 1; shapeScratchRef.current = null; } }, []);
  /* 陰影：自己一張畫布，墊在照片下面。方向、距離、濃度只改位置與透明度，不必重算；模糊、顏色、輪廓變了才重畫 */
  const isRasterLayer = image.text === undefined && !image.shape;
  const shadow = isRasterLayer ? photoShadow(image, Math.min(sW, sH)) : null;
  const blend = isRasterLayer ? photoBlend(image) : null;
  const shadowExt = ((image.imgStrokeWidth || 0) ? (image.imgStrokeWidth || 0) + (image.imgStrokeGap || 0) : 0) * sS;
  const shadowCanvasRef = useRef<HTMLCanvasElement>(null);
  /** 照片現在的輪廓：裁好、描好邊的那張（沒有造型就是照片本身） */
  const shapedRef = useRef<CanvasImageSource | null>(null);
  const shadowKeyRef = useRef('');
  /** shapedRef 那張是用哪一組造型畫的：影子只在輪廓真的換了才重算 */
  const shapedKeyRef = useRef('');
  const shapedKey = shadow ? JSON.stringify([pvSrc, image.width, image.height, image.imgRadius, image.feather, image.imgShape, image.imgShapeX, image.imgShapeY, image.imgShapeZoom,
    image.imgStrokeWidth, image.imgStrokeGap, image.imgStrokeDash]) : '';
  const drawShadowRef = useRef<() => void>(() => {});
  drawShadowRef.current = () => {
    const c = shadowCanvasRef.current;
    if (!c || !shadow) { shadowKeyRef.current = ''; return; }
    const cw = sW + shadowExt * 2, ch = sH + shadowExt * 2;
    /* 尺寸用照片自己的比例當鑰匙：放大縮小時影子只是跟著放大，跨過一倍才換清楚一級的那張 */
    const dens = Math.min(3, geoDpr) * Math.max(1, canvasK()), step = Math.ceil(Math.log2(Math.max(1, Math.max(cw, ch) * dens)));
    const key = JSON.stringify([image.isVideo ? shapedKey : shapedKeyRef.current, image.imgShadowBlur, shadow.color, step]);
    if (key === shadowKeyRef.current) return;
    const source = image.isVideo ? videoSilhouette(image, cw, ch, shadowExt) : shapedRef.current;
    if (!source) return;
    const k = 2 ** step / Math.max(cw, ch);
    paintPhotoShadow(c, source, cw * k, ch * k, { sigma: shadow.sigma * k, pad: shadow.pad * k, color: shadow.color });
    shadowKeyRef.current = key;
  };
  const plainFxDisplay = !image.feather && !image.imgRadius && !image.imgGlow && !image.imgStrokeWidth && !isImgShaped(image.imgShape);
  /** 這一層身上有沒有「需要 canvas 才畫得出來」的東西 */
  const hasShapeWork = !!(image.feather || image.imgRadius || image.imgGlow || image.imgStrokeWidth
    || image.imgShadow || isImgShaped(image.imgShape) || hasPhotoFx(image.fx));
  /** 影片要不要走 GPU：有顏色調整就要（形狀那幾項另外處理，見下面） */
  const videoWantsGl = isVid && !glDead && vidReady && hasPhotoFx(image.fx);
  const wantsShapeCanvas = image.text === undefined && !isVid && shapeImgReady && hasShapeWork;
  if (wantsShapeCanvas) usedCanvasRef.current = true;
  /* 影片**不走**這條 2D 形狀畫布。
     一開始我讓它走了，結果每格 104 毫秒 —— 因為那條路會 drawImage(GPU 畫布)，
     而那一下等於把整張畫面從顯示卡讀回 CPU（實測就是 104 毫秒，
     跟 videoGl 檔頭寫的完全一致）。影片的成品直接讓瀏覽器合成，不經過 2D。 */
  const needsShapeCanvas = image.text === undefined && !isVid && shapeImgReady && usedCanvasRef.current;

  /* 濾鏡／調節算一次就留著。固定用長邊算，捏合時尺寸一直變也不會重算。

     拖滑桿時不先降到 380 長邊算一張「快的」、手停下來再補算全尺寸。
     那正是主人說的「拖動滑桿時圖片會有像素感」—— 380 比畫面上真正的實體像素
     少了一大截，拖的過程中看到的就是放大的糊圖。

     現在顏色鏈可以交給 GPU（烤 33³ 的表 2.2ms ＋ 一個 draw call），
     全尺寸本來就跑得動，所以拖曳中與靜止時**用同一個尺寸**：
     畫面上有幾個實體像素就算幾個。拖曳中看到的就是最終那一張。 */
  /* 正式那一張要算到「畫面上真的有幾個實體像素」。
     不固定 720：比實際顯示的像素少一大截，一套上濾鏡或特效，
     照片就明顯變糊。上限 1400 是為了不讓超大格子把一次重算拖太久。 */
  const fxFullMax = () => {
    const dpr = Math.min(4, typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1);
    /* 特效來源跟顯示畫布分開受控。用固定 2048／3072 階梯避免拖動尺寸時
       MAX 每幀改變，造成每幀重新跑整條濾鏡鏈及重新配置 GPU 紋理。 */
    const wanted = Math.max(sW, sH) * dpr * Math.max(1, canvasK());
    return previewEffectLongEdge(wanted);
  };
  const fxCacheRef = useRef<{ key: string; canvas: HTMLCanvasElement } | null>(null);
  const fxFastRef = useRef(false);
  /** 上一次 fx 變動的時間，用來分辨「點一下」與「拖滑桿」 */
  const fxLastChangeRef = useRef(0);
  const fxIdleRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fxKeyRef = useRef<string | null>(null);
  const drawRef = useRef<(() => void) | null>(null);
  useEffect(() => () => { if (fxIdleRef.current) clearTimeout(fxIdleRef.current); }, []);

  /* 拖滑桿時的即時效果值（見面板的 pendingFloatFx）：不經過 React，只重畫這一張。
     文件寫回（放開）之後就以文件為準。 */
  const liveFxRef = useRef<PhotoFx | null>(null);
  const liveFxFrame = useRef(0);
  /** 效果在 GPU 上算（跟佈局格子同一條管線）；閒下來而且沒被選取時收成一張 2D、放掉 GPU */
  const fxInputRef = useRef<HTMLCanvasElement | null>(null);
  const selectedRef = useRef(isSelected);
  selectedRef.current = isSelected;
  useLayoutEffect(() => { liveFxRef.current = null; }, [image.fx]);
  useEffect(() => subscribeCellPhoto(image.id, fx => {
    liveFxRef.current = fx;
    if (liveFxFrame.current) return;
    liveFxFrame.current = requestAnimationFrame(() => { liveFxFrame.current = 0; drawRef.current?.(); });
  }), [image.id]);
  const settlingFx = useRef<symbol | null>(null);
  useEffect(() => () => {
    cancelAnimationFrame(liveFxFrame.current);
    liveFxFrame.current = 0;
    settlingFx.current = null;
    // 面板可以先預熱特效，照片尚未真的套用時，畫布只在共用表內。
    const c = fxInputRef.current ?? classicFxInputs.get(image.id);
    fxInputRef.current = null;
    fxCacheRef.current = null;
    if (c) { releasePhotoFxSurface(c); c.width = c.height = 1; }
    if (c && classicFxInputs.get(image.id) === c) classicFxInputs.delete(image.id);
    for (const k of [...warmedFx]) if (k.startsWith(`${image.id}|`)) warmedFx.delete(k);
  }, []);
  const settleFx = () => {
    // 選取中不收掉 GPU。取消選取會再叫一次，連續調整不必每幀新增閒置輪詢。
    if (selectedRef.current || settlingFx.current || !fxCacheRef.current) return;
    const ticket = settlingFx.current = Symbol();
    void awaitPhotoIdle().then(() => {
      if (settlingFx.current !== ticket) return;
      settlingFx.current = null;
      const hit = fxCacheRef.current, input = fxInputRef.current;
      if (!hit || !input || liveFxRef.current || selectedRef.current || hit.canvas.dataset.fxSettled === '1') return;
      // 收 GPU 管線時那張 GPU 畫布會被拔掉：要先記下它是不是正掛在畫面上
      const wasShown = hit.canvas.parentElement === fxHostRef.current;
      const settled = settlePhotoFx(hit.canvas, input);
      // 2D 配置失敗會回傳原來的 GPU 畫布，不能當作已回收。
      if (settled !== input) return;
      settled.dataset.fxSettled = '1';
      fxCacheRef.current = { key: hit.key, canvas: settled };
      // 畫面上直接掛著的是 GPU 那張：換成同像素的 2D 那張
      if (wasShown) drawRef.current?.();
    });
  };
  useEffect(() => { if (!isSelected) settleFx(); }, [isSelected]);
  const fxSourceFor = (img: HTMLImageElement) => {
    const fx = liveFxRef.current ?? image.fx;
    if (!hasPhotoFx(fx)) return img as CanvasImageSource;
    const MAX = fxFullMax();
    const key = `${pvSrc}|${JSON.stringify(fx)}|${lutRevision}|${MAX}`;
    const hit = fxCacheRef.current;
    if (hit && hit.key === key) return hit.canvas;
    const aspect = (image.width || 1) / (image.height || 1);
    const fw = aspect >= 1 ? MAX : Math.max(16, Math.round(MAX * aspect));
    const fh = aspect >= 1 ? Math.max(16, Math.round(MAX / aspect)) : MAX;
    const input = fxInputRef.current ?? (fxInputRef.current = classicFxInput(image.id));
    const canvas = applyPhotoFx(img, fw, fh, fx!, { cacheSource: true, gpuSurface: true, out: input });
    delete canvas.dataset.fxSettled;
    fxCacheRef.current = { key, canvas };
    settleFx();
    return canvas;
  };

  /* 選中一張還沒調過的照片：趁手沒在動，先把「第一次調整」要用的 GPU 東西備好（同一張輸入畫布：原圖上傳、著色器編譯、色彩表）。
     實測第一次拖亮度／對比那一格 55～69ms，主要就是這些當場做。只算進內部貼圖，結果不上畫面、不寫快取，畫面完全不變；
     沒選中了、而且還是沒調過，就把這份 GPU 資源放掉（不多佔記憶體） */
  const fxWarmedRef = useRef(false);
  useEffect(() => {
    if (isVid || image.text !== undefined || image.shape || !image.src) return;
    if (!isSelected) {
      if (fxWarmedRef.current && !hasPhotoFx(image.fx) && !fxCacheRef.current) {
        const c = fxInputRef.current;
        if (c) releasePhotoFxSurface(c);
        fxWarmedRef.current = false;
      }
      return;
    }
    if (fxWarmedRef.current || hasPhotoFx(image.fx) || fxCacheRef.current) return;
    let alive = true;
    void awaitPhotoIdle().then(() => {
      if (!alive || !selectedRef.current || hasPhotoFx(image.fx) || liveFxRef.current || fxCacheRef.current) return;
      const img = getPreviewImg(pvSrc);
      if (!img.naturalWidth) return;
      try {
        const MAX = fxFullMax(), aspect = (image.width || 1) / (image.height || 1);
        const fw = aspect >= 1 ? MAX : Math.max(16, Math.round(MAX * aspect));
        const fh = aspect >= 1 ? Math.max(16, Math.round(MAX / aspect)) : MAX;
        const input = fxInputRef.current ?? (fxInputRef.current = classicFxInput(image.id));
        applyPhotoFx(img, fw, fh, { brightness: 1 } as PhotoFx, { cacheSource: true, gpuSurface: true, out: input });
        fxWarmedRef.current = true;
      } catch { /* 預熱失敗就照原本第一次調整時再做 */ }
    });
    return () => { alive = false; };
  }, [isSelected, pvSrc]);

  /* 一般圖片的波浪也不能靠根節點 translate 假裝。只有波浪播放期間才建立
     這張局部 Canvas；原圖、濾鏡來源與外框幾何都不改，結束後立刻回原本的
     <img> 路徑。 */
  const plainImageWave = image.text === undefined && !image.shape && !image.isVideo
    && motionFrame?.gridWave !== undefined
    && (motionFrame.waveMix ?? 1) > 1e-5;
  /** 影子比光暈留的邊還遠時，波浪那張畫布多留這麼多 */
  const waveShadow = plainImageWave && shadow ? Math.max(0, Math.ceil(shadowExt + shadowReach(shadow) - glowPad)) : 0;
  const waveGlowPad = glowPad + waveShadow;
  const waveImagePad = plainImageWave
    ? waveGlowPad + Math.ceil(Math.min(10, sH * .065) * Math.max(.15, (image.mo?.amp ?? 50) / 100) + 2)
    : 0;
  useEffect(() => {
    if (!plainImageWave) return;
    const canvas = waveImageCanvasRef.current;
    if (!canvas) return;
    const img = getPreviewImg(pvSrc);
    let alive = true;
    const draw = () => {
      if (!alive || !img.naturalWidth) return;
      /* 波浪另外有來源與輸出兩張畫布；同樣以可見畫面預算約束，
         否則放大過的照片一套波浪就可能同時配置兩張超大 RGBA。 */
      const dpr = previewSurfaceDpr(sW + waveGlowPad * 2, sH + waveImagePad * 2,
        Math.max(2, Math.min(4, geoDpr * Math.max(1, canvasK()))));
      const W = Math.max(1, Math.round((sW + waveGlowPad * 2) * dpr));
      const pad = waveImagePad * dpr;
      const bodyH = Math.max(1, Math.round(sH * dpr));
      const H = Math.max(1, Math.round(bodyH + pad * 2));
      if (canvas.width !== W) canvas.width = W;
      if (canvas.height !== H) canvas.height = H;
      const scratch = waveImageScratchRef.current || document.createElement('canvas');
      waveImageScratchRef.current = scratch;
      if (scratch.width !== W) scratch.width = W;
      if (scratch.height !== H) scratch.height = H;
      const sg = scratch.getContext('2d');
      const ctx = canvas.getContext('2d');
      if (!sg || !ctx) return;
      sg.setTransform(1, 0, 0, 1, 0, 0);
      sg.clearRect(0, 0, W, H);
      sg.imageSmoothingEnabled = true;
      sg.imageSmoothingQuality = 'high';
      const composed = needsShapeCanvas ? shapeCanvasRef.current : null;
      const sc = shadowCanvasRef.current;
      if (shadow && sc && sc.width > 1) {
        const w = sW + (shadowExt + shadow.pad) * 2, h = sH + (shadowExt + shadow.pad) * 2;
        sg.globalAlpha = shadow.alpha;
        sg.drawImage(sc, (waveGlowPad + (sW - w) / 2 + shadow.dx) * dpr, pad + ((sH - h) / 2 + shadow.dy) * dpr, w * dpr, h * dpr);
        sg.globalAlpha = 1;
      }
      if (composed && composed.width && composed.height && !fxHostRef.current?.childNodes.length) {
        sg.drawImage(composed, waveShadow * dpr, pad - glowPad * dpr, (sW + glowPad * 2) * dpr, (sH + glowPad * 2) * dpr);
      } else {
        sg.drawImage(fxSourceFor(img), waveGlowPad * dpr, pad, sW * dpr, bodyH);
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      const reveal = motionFrame?.gridReveal === undefined
        ? 1 : Math.max(0, Math.min(1, motionFrame.gridReveal));
      const shownW = W * reveal;
      const amp = Math.min(10 * dpr, bodyH * .065)
        * Math.max(.15, (image.mo?.amp ?? 50) / 100) * (motionFrame?.waveMix ?? 1);
      const phase = motionFrame?.gridWave ?? 0;
      // GPU 逐像素正弦位移，沒有直條切片（utils/waveWarp）
      const warped = waveWarp(scratch, 0, 0, W, H, amp, 1 / Math.max(1, W - 2 * waveShadow * dpr), -phase, shownW);
      if (warped) ctx.drawImage(warped.canvas, 0, 0, warped.w, warped.h, 0, -warped.padY, warped.w, warped.h);
    };
    if (img.complete && img.naturalWidth) draw();
    else img.addEventListener('load', draw, { once: true });
    return () => { alive = false; img.removeEventListener('load', draw); };
  }, [plainImageWave, pvSrc, image.fx, lutRevision, sW, sH, waveImagePad, glowPad, waveShadow, needsShapeCanvas, shadow?.alpha, shadow?.dx, shadow?.dy, shadow?.pad, shadow?.color,
      motionFrame?.gridWave, motionFrame?.gridReveal, motionFrame?.waveMix, image.mo?.amp]);

  useLayoutEffect(() => {
    if (!needsShapeCanvas) return;
    const c = shapeHeld.current = shapeCanvasRef.current;
    if (!c) return;
    const img = getPreviewImg(pvSrc);
    const draw = () => {
      if (!img.naturalWidth) return;
      const dpr = shapeDpr;
      { const g = globalThis as any; g.__abaiStyledDraws = (g.__abaiStyledDraws || 0) + 1; }   // 測試：移動、縮放途中有沒有重畫
      // 用「版面盒吸過之後」的尺寸去推內部像素，兩邊才會剛好整數倍
      const W = Math.max(1, Math.round(snapPx(sW + glowPad * 2) * dpr));
      const H = Math.max(1, Math.round(snapPx(sH + glowPad * 2) * dpr));
      if (c.width !== W) c.width = W;
      if (c.height !== H) c.height = H;
      const g = c.getContext('2d');
      if (!g) return;
      g.clearRect(0, 0, W, H);

      const iw = Math.max(1, Math.round(sW * dpr));
      const ih = Math.max(1, Math.round(sH * dpr));
      // 描邊是往外長的，所以形狀那一張要比框大 lw 一圈
      const lw = (image.imgStrokeWidth || 0) * sS * dpr;
      const strokeGap = (image.imgStrokeGap || 0) * sS * dpr;
      const strokeExtent = lw + strokeGap;
      const sw = iw + strokeExtent * 2;
      const sh = ih + strokeExtent * 2;
      const ox = (W - sw) / 2;
      const oy = (H - sh) / 2;

      const base = fxSourceFor(img);
      /* 沒有圓角／羽化／描邊／發光／形狀、只有效果的照片：跟主頁編輯一樣，
         效果那張畫布直接上畫面（瀏覽器縮放一次），不再每一格把 GPU 的結果
         複製進這張 2D 畫布 —— iPhone 上那一下等於把整張從 GPU 讀回來，是拖滑桿
         時最大的成本。放開後收成同尺寸的 2D 那張也照同樣方式顯示，像素一樣。 */
      const host = fxHostRef.current;
      if (host && plainFxDisplay && base !== img && base instanceof HTMLCanvasElement) {
        if (base.parentElement !== host || host.childNodes.length !== 1) host.replaceChildren(base);
        Object.assign(base.style, { position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', display: 'block', pointerEvents: 'none' });
        shapedRef.current = img; shapedKeyRef.current = shapedKey; drawShadowRef.current();
        return;
      }
      if (host && host.childNodes.length) host.replaceChildren();
      let shaped: CanvasImageSource = base;
      let drawW = iw, drawH = ih, drawX = (W - iw) / 2, drawY = (H - ih) / 2;
      const kind = image.imgShape;
      if (image.feather || image.imgRadius || image.imgStrokeWidth || isImgShaped(kind)) {
        // 固定重複使用同一張（拖造型滑桿每一格都會重畫；每次開新畫布 iOS 會記憶體吃緊）
        const off = shapeScratchRef.current || (shapeScratchRef.current = document.createElement('canvas'));
        const ow = Math.max(1, Math.round(sw)), ohh = Math.max(1, Math.round(sh));
        if (off.width !== ow || off.height !== ohh) { off.width = ow; off.height = ohh; }
        const oc = off.getContext('2d');
        if (!oc) return;
        oc.setTransform(1, 0, 0, 1, 0, 0); oc.globalCompositeOperation = 'source-over'; oc.globalAlpha = 1;
        oc.clearRect(0, 0, ow, ohh);
        /* 效果的成品是 GPU 那張：拖造型滑桿（羽化、圓角…）時效果沒變，不必每一格都把它整張抄進
           2D 畫布（iPhone 上等於整張讀回）。同一份效果第二次用到時抄一張 2D 的留著，之後直接用。 */
        let src3: CanvasImageSource = base;
        const fxHit = fxCacheRef.current;
        if (base !== img && fxHit && fxHit.canvas === base && base instanceof HTMLCanvasElement) {
          const fl = fxFlatRef.current;
          if (fl && fl.key === fxHit.key && fl.ready) src3 = fl.cv;
          else if (fl && fl.key === fxHit.key) {
            if (fl.cv.width !== base.width || fl.cv.height !== base.height) { fl.cv.width = base.width; fl.cv.height = base.height; }
            const gf = fl.cv.getContext('2d')!;
            gf.setTransform(1, 0, 0, 1, 0, 0); gf.globalCompositeOperation = 'copy'; gf.drawImage(base, 0, 0); gf.globalCompositeOperation = 'source-over';
            fl.ready = true; src3 = fl.cv;
          } else fxFlatRef.current = { key: fxHit.key, cv: fl?.cv || document.createElement('canvas'), ready: false };
        }
        // 圖片畫在中間，四周留給描邊
        drawImgBase(oc, src3, strokeExtent, strokeExtent, iw, ih, image);
        if (image.feather || image.imgRadius || isImgShaped(kind)) {
          oc.globalCompositeOperation = 'destination-in';
          if (image.feather) {
            // 有羽化才需要那張模糊過的遮罩；邊本來就是糊的，縮放貼回來看不出差別
            const m = previewMask(sW / sH, image.imgRadius || 0, image.feather, kind);
            oc.drawImage(m, strokeExtent, strokeExtent, iw, ih);
          } else {
            /* 只有圓角、沒有羽化：不走那張 400px 的遮罩再拉大，
               硬邊被放大就變成階梯狀的鋸齒。改成直接在這張畫布上填路徑 ——
               原生解析度、瀏覽器自己抗鋸齒，邊緣才會乾淨。 */
            const R = cornerR(image.imgRadius || 0, iw, ih);
            withImgOutline(oc, strokeExtent, strokeExtent, iw, ih, kind, R, R, p => {
              oc.fillStyle = '#fff';
              p ? oc.fill(p) : oc.fill();
            });
          }
          oc.globalCompositeOperation = 'source-over';
        }
        // 描邊（相框線）：整條線都長在圖片外面，內緣剛好貼著圖片的邊。
        // 圖片沒有圓角就描成直角（miter），不要自己多加一個圓角出來。
        // 去背圖：沿著圖案外緣描（不是沿著方框）
        if (lw > 0 && sourceHasAlpha(img)) {
          strokeAlphaContour(oc, lw, strokeGap, image.imgStrokeColor || '#FFFFFF');
        } else if (lw > 0) {
          const rp = image.imgRadius || 0;
          const sr = rp ? cornerR(rp, iw, ih) + strokeGap + lw / 2 : 0;
          withImgOutline(oc, lw / 2, lw / 2, iw + strokeGap * 2 + lw, ih + strokeGap * 2 + lw, kind, sr, sr, p => {
          oc.lineWidth = lw;
          oc.lineJoin = 'miter';
          oc.miterLimit = 4;
          /* 虛線。一段的長度用線寬當單位（0.6~4.6 倍），空隙是它的 0.85 倍，
             所以不管預覽、縮圖還是匯出，看到的節奏都一樣。 */
          const dashV = image.imgStrokeDash || 0;
          if (dashV > 0) {
            const seg = lw * (0.6 + (dashV / 100) * 4);
            oc.setLineDash([seg, seg * 0.85]);
            oc.lineCap = 'butt';
          } else {
            oc.setLineDash([]);
          }
          oc.strokeStyle = image.imgStrokeColor || '#FFFFFF';
          p ? oc.stroke(p) : oc.stroke();
          oc.setLineDash([]);
          });
        }
        shaped = off;
        drawW = off.width; drawH = off.height; drawX = ox; drawY = oy;
      }
      /* 效果不會改變輪廓：沒有造型時直接用原圖當影子的形狀，不必把 GPU 那張讀回來 */
      shapedRef.current = shaped === base ? img : shaped; shapedKeyRef.current = shapedKey; drawShadowRef.current();

      // 發光：跟文字同一組模糊半徑（(強度/20)×14 的 ×1、×2、×3 三層）。
      // 光暈本身很平滑，所以算在有上限的小張上再放大貼回來，
      // 留邊變大也不會讓拖滑桿變慢（跟匯出同一招）。
      if (image.imgGlow) {
        const gk = Math.min(1, 420 / Math.max(W, H));
        const glow = makeGlowCanvas(
          shaped, W * gk, H * gk, drawX * gk, drawY * gk, drawW * gk, drawH * gk,
          (image.imgGlow / 20) * GLOW_BLUR_UNIT * sS * dpr * gk,
          image.imgGlowColor || '#FFFFFF',
        );
        g.drawImage(glow, 0, 0, W, H);
      }
      g.drawImage(shaped, drawX, drawY, drawW, drawH);
    };
    drawRef.current = draw;
    /* 低解析度那張只給「連續在動」的情況用（拖滑桿）。
       fx 值一變時不先畫 380 的、220ms 後再換成正式的 ——
       所以「點一下濾鏡」也會先出現一張糊的、再跳成清楚的，看起來就是閃一下。
       改成看距離上一次變動多久：點一下（單一次變動）直接畫正式的，不閃；
       拖滑桿（連續變動）才走快的那條，維持原本的流暢度。 */
    const fxKey = `${JSON.stringify(image.fx)}|${lutRevision}`;
    if (fxKeyRef.current !== null && fxKeyRef.current !== fxKey && hasPhotoFx(image.fx)) {
      const now = Date.now();
      const streaming = now - fxLastChangeRef.current < 260;
      fxLastChangeRef.current = now;
      if (streaming) {
        fxFastRef.current = true;
        if (fxIdleRef.current) clearTimeout(fxIdleRef.current);
        fxIdleRef.current = setTimeout(() => {
          fxIdleRef.current = null;
          fxFastRef.current = false;
          drawRef.current?.();
        }, 220);
      }
    }
    fxKeyRef.current = fxKey;

    if (img.complete && img.naturalWidth) {
      // 拖滑桿時一格會送好幾個 input，每一個都重算就會一頓一頓。
      // 收斂成「最多一幀畫一次、只畫最後那個值」：畫面照樣即時，工作量少很多。
      // 第一次（或換圖）同步畫，不然會空一格。
      /* 畫布像素尺寸要變（預留空間、大小、密度變了）：這一格就同步畫完。
         改尺寸會清空畫布，延到下一格才畫的話中間那一格會是空的或被拉伸 */
      const wantW = Math.max(1, Math.round(snapPx(sW + glowPad * 2) * shapeDpr));
      const wantH = Math.max(1, Math.round(snapPx(sH + glowPad * 2) * shapeDpr));
      const resized = c.width !== wantW || c.height !== wantH;
      if (drawnSrcRef.current !== pvSrc || resized) {
        drawnSrcRef.current = pvSrc;
        if (rafRef.current) { cancelAnimationFrame(rafRef.current); rafRef.current = 0; }
        draw();
      } else {
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
        rafRef.current = requestAnimationFrame(() => { rafRef.current = 0; draw(); });
      }
      return () => { if (rafRef.current) { cancelAnimationFrame(rafRef.current); rafRef.current = 0; } };
    }
    img.addEventListener('load', draw);
    return () => img.removeEventListener('load', draw);
  }, [
    needsShapeCanvas, pvSrc, image.feather, image.imgRadius,
    image.imgGlow, image.imgGlowColor, image.imgStrokeWidth, image.imgStrokeColor, image.imgStrokeDash, image.imgStrokeGap,
    sS, sW, sH, glowPad, shapeDpr,
    image.fx, lutRevision,
    image.imgShape, image.imgShapeX, image.imgShapeY, image.imgShapeZoom,
  ]);
  const styleTick = useRef(''), styleNow = JSON.stringify([image.feather, image.imgRadius, image.imgGlow, image.imgStrokeWidth, image.imgStrokeDash, image.imgStrokeGap, image.imgShapeX, image.imgShapeY, image.imgShapeZoom]);
  useLayoutEffect(() => {
    const first = !styleTick.current, same = styleTick.current === styleNow; styleTick.current = styleNow;
    if (first || same || !styledPhoto || redrawing || !isPhotoInteractionBusy()) return;
    setRedrawing(true); void awaitPhotoIdle().then(() => { if (aliveRef.current) setRedrawing(false); });
  }, [styleNow]);
  /* 只動模糊、顏色，或影子剛出現：照片本身不用重畫 */
  useLayoutEffect(() => { drawShadowRef.current(); }, [!!shadow, image.imgShadowBlur, shadow?.color, image.isVideo, sW, sH, shadowExt, image.imgShape, image.imgRadius, image.feather]);

  const handleBodyPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') {
      // 觸控的選取一律交給畫布層級統一處理（保證同時只有一個選取目標），
      // 這裡不攔截、也不做選取。
      return;
    }

    e.stopPropagation();
    /* 形狀的第二段選取（滑鼠）：座標交給外面判斷在不在形狀裡面 ——
       觸控是走畫布層級的 applyTapSelection，那條路已經自己處理過了。 */
    onShapeTap?.(e.clientX, e.clientY);
    onSelect();
    if (motionLock) return;   // 動畫頁：點了只選取，不拖動
    
    // 不能同時移動兩張圖
    if (globalDragPointerId !== null && globalDragPointerId !== e.pointerId) {
      return;
    }

    globalDragPointerId = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStart.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      imgX: image.x,
      imgY: image.y,
    };
    setIsDragging(true);
    onDragStart?.();
  };

  const handleBodyPointerMove = (e: React.PointerEvent) => {
    if (e.buttons === 0) {
      if (dragStart.current && globalDragPointerId === dragStart.current.pointerId) {
        globalDragPointerId = null;
      }
      dragStart.current = null;
      setIsDragging(false);
      onDragEnd?.();
      return;
    }
    if (dragStart.current && dragStart.current.pointerId === e.pointerId) {
      e.stopPropagation();
      // 手指走的是螢幕像素，物件的座標是內容單位：除以倍率，
      // 手指移多少畫面上的物件就走多少（縮小時才不會覺得「拖起來很慢」）
      const k = canvasK();
      const dx = (e.clientX - dragStart.current.startX) / k;
      const dy = (e.clientY - dragStart.current.startY) / k;
      const rawX = dragStart.current.imgX + dx;
      const rawY = dragStart.current.imgY + dy;
      if (onDragMove) {
        onDragMove(rawX, rawY);
      } else {
        onChange({
          x: rawX,
          y: rawY,
        });
      }
    }
  };

  const handleBodyPointerUp = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') return;

    if (dragStart.current && dragStart.current.pointerId === e.pointerId) {
      if (globalDragPointerId === e.pointerId) {
        globalDragPointerId = null;
      }
      e.stopPropagation();
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch (err) {}
      dragStart.current = null;
      setIsDragging(false);
      onDragEnd?.();
    }
  };

  const handleRotatePointerDown = (e: React.PointerEvent) => {
    if (motionLock) { e.stopPropagation(); return; }   // 動畫頁：不能縮放、旋轉、擠壓
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    
    const center = getClientCenter();
    const currentAngle = Math.atan2(e.clientY - center.y, e.clientX - center.x);
    
    rotateStart.current = {
      pointerId: e.pointerId,
      startAngle: currentAngle,
      imgRotation: image.rotation,
    };
  };

  const handleRotatePointerMove = (e: React.PointerEvent) => {
    if (e.buttons === 0) {
      rotateStart.current = null;
      return;
    }
    if (rotateStart.current && rotateStart.current.pointerId === e.pointerId) {
      e.stopPropagation();
      const center = getClientCenter();
      const currentAngle = Math.atan2(e.clientY - center.y, e.clientX - center.x);
      const angleDiff = currentAngle - rotateStart.current.startAngle;
      const degDiff = (angleDiff * 180) / Math.PI;
      onChange({
        rotation: (rotateStart.current.imgRotation + degDiff + 360) % 360,
      });
    }
  };

  const handleRotatePointerUp = (e: React.PointerEvent) => {
    if (rotateStart.current && rotateStart.current.pointerId === e.pointerId) {
      e.stopPropagation();
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch (err) {}
      rotateStart.current = null;
    }
  };

  const handleScalePointerDown = (e: React.PointerEvent, corner: 'tl' | 'tr' | 'bl' | 'br') => {
    if (motionLock) { e.stopPropagation(); return; }   // 動畫頁：不能縮放、旋轉、擠壓
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    // 拉角落縮放時工具列也先收起來，不然框一長一縮它就會上下換邊
    setIsScaling(true);

    if (!pagesContainerRef.current) return;
    const containerRect = pagesContainerRef.current.getBoundingClientRect();

    const R = (image.rotation * Math.PI) / 180;
    /* 選了形狀的照片，角球是坐在「形狀那個正方形」的四角上（見 chromeBox），
       所以這裡的半寬半高要用同一個框，不然一抓下去比例就對不上、圖會跳一下。
       那個正方形跟圖片框同心，所以下面的中心點與 newX/newY 都不必改。 */
    const half = isImgShaped((image as any).imgShape)
      ? imgShapeBox(image.width, image.height).s / 2
      : 0;
    const halfW = half || image.width / 2;
    const halfH = half || image.height / 2;

    let dragLocalX = 0;
    let dragLocalY = 0;
    let oppositeLocalX = 0;
    let oppositeLocalY = 0;

    switch (corner) {
      case 'tl':
        dragLocalX = -halfW;
        dragLocalY = -halfH;
        oppositeLocalX = halfW;
        oppositeLocalY = halfH;
        break;
      case 'tr':
        dragLocalX = halfW;
        dragLocalY = -halfH;
        oppositeLocalX = -halfW;
        oppositeLocalY = halfH;
        break;
      case 'bl':
        dragLocalX = -halfW;
        dragLocalY = halfH;
        oppositeLocalX = halfW;
        oppositeLocalY = -halfH;
        break;
      case 'br':
        dragLocalX = halfW;
        dragLocalY = halfH;
        oppositeLocalX = -halfW;
        oppositeLocalY = -halfH;
        break;
    }

    /* 中心永遠是照片框的中心：選了形狀時 halfW 是形狀那個正方形的一半，拿它算中心，一抓就會跳 */
    const currentCx = image.x + image.width / 2;
    const currentCy = image.y + image.height / 2;

    const pivotX = currentCx + image.scale * (oppositeLocalX * Math.cos(R) - oppositeLocalY * Math.sin(R));
    const pivotY = currentCy + image.scale * (oppositeLocalX * Math.sin(R) + oppositeLocalY * Math.cos(R));

    // pivot 是內容座標，要換算成螢幕座標才能跟 e.clientX 比
    const kDown = canvasK();
    scaleStart.current = {
      pointerId: e.pointerId,
      corner,
      pivotX: containerRect.left + pivotX * kDown,
      pivotY: containerRect.top + pivotY * kDown,
      dragLocalX,
      dragLocalY,
      oppositeLocalX,
      oppositeLocalY,
      rotationRad: R,
    };
    const kx = dragLocalX - oppositeLocalX, ky = dragLocalY - oppositeLocalY, sc = image.scale || 1;
    nativeGrip.current = false;
    onGrip?.({ kind: 'corner', px: pivotX, py: pivotY, kx: sc * (kx * Math.cos(R) - ky * Math.sin(R)), ky: sc * (kx * Math.sin(R) + ky * Math.cos(R)), d0: 0, kMin: floatingScaleFloor(image) / sc, kMax: floatingScaleCeil(image) / sc,
      fx: (e.clientX - containerRect.left) / kDown, fy: (e.clientY - containerRect.top) / kDown }, () => { if (scaleStart.current) nativeGrip.current = true; });
    onScaleStart?.();
  };

  /** 這次拉把手由原生移動：網頁這邊不動，放手才寫回來（見 onGrip） */
  const nativeGrip = useRef(false);
  const handleScalePointerMove = (e: React.PointerEvent) => {
    if (nativeGrip.current) { e.stopPropagation(); return; }
    if (e.buttons === 0) {
      scaleStart.current = null;
      onScaleEnd?.();
      return;
    }
    if (scaleStart.current && scaleStart.current.pointerId === e.pointerId) {
      e.stopPropagation();
      if (!pagesContainerRef.current) return;
      const containerRect = pagesContainerRef.current.getBoundingClientRect();

      const {
        pivotX,
        pivotY,
        dragLocalX,
        dragLocalY,
        oppositeLocalX,
        oppositeLocalY,
        rotationRad: R,
      } = scaleStart.current;

      // 從 pivot 到手指的位移是螢幕像素，除回內容單位才能跟 L_local 相比
      const kMove = canvasK();
      const v_px = (e.clientX - pivotX) / kMove;
      const v_py = (e.clientY - pivotY) / kMove;

      const dx_local = dragLocalX - oppositeLocalX;
      const dy_local = dragLocalY - oppositeLocalY;
      const L_local = Math.hypot(dx_local, dy_local);

      if (L_local <= 0) return;

      const dx_rot = dx_local * Math.cos(R) - dy_local * Math.sin(R);
      const dy_rot = dx_local * Math.sin(R) + dy_local * Math.cos(R);

      const u_x = dx_rot / L_local;
      const u_y = dy_rot / L_local;

      const L_projected = v_px * u_x + v_py * u_y;

      const newScale = Math.max(floatingScaleFloor(image), Math.min(floatingScaleCeil(image), L_projected / L_local));

      const oppositeOffsetRotX = oppositeLocalX * Math.cos(R) - oppositeLocalY * Math.sin(R);
      const oppositeOffsetRotY = oppositeLocalX * Math.sin(R) + oppositeLocalY * Math.cos(R);

      const pivotContainerX = (pivotX - containerRect.left) / kMove;
      const pivotContainerY = (pivotY - containerRect.top) / kMove;

      const newCx = pivotContainerX - newScale * oppositeOffsetRotX;
      const newCy = pivotContainerY - newScale * oppositeOffsetRotY;

      const newX = newCx - image.width / 2;
      const newY = newCy - image.height / 2;

      const dx = dragLocalX - oppositeLocalX;
      const dy = dragLocalY - oppositeLocalY;
      const K_x = dx * Math.cos(R) - dy * Math.sin(R);
      const K_y = dx * Math.sin(R) + dy * Math.cos(R);

      if (onScaleMove) {
        onScaleMove(
          newX,
          newY,
          newScale,
          scaleStart.current.corner,
          pivotContainerX,
          pivotContainerY,
          K_x,
          K_y,
          oppositeLocalX,
          oppositeLocalY
        );
      } else {
        onChange({
          scale: newScale,
          x: newX,
          y: newY,
        });
      }
    }
  };

  const handleScalePointerUp = (e: React.PointerEvent) => {
    setIsScaling(false);
    if (scaleStart.current && scaleStart.current.pointerId === e.pointerId) {
      e.stopPropagation();
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch (err) {}
      scaleStart.current = null;
      nativeGrip.current = false;
      onScaleEnd?.();
    }
  };

  const handleStretchPointerDown = (e: React.PointerEvent, side: 't' | 'r' | 'b' | 'l') => {
    if (motionLock) { e.stopPropagation(); return; }   // 動畫頁：不能縮放、旋轉、擠壓
    e.stopPropagation(); e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId);
    dragStart.current = null;
    stretchStart.current = { pointerId: e.pointerId, side, startX: e.clientX, startY: e.clientY,
      width: image.width, height: image.height, x: image.x, y: image.y,
      rotationRad: image.rotation * Math.PI / 180 };
    nativeGrip.current = false;
    { const box = pagesContainerRef.current?.getBoundingClientRect(), k = canvasK(), sc = image.scale || 1, wide = side === 'l' || side === 'r', still = NO_SHRINK_KINDS.has(image.shape || '');
      if (box) onGrip?.({ kind: 'side', side, cx: image.x + image.width / 2, cy: image.y + image.height / 2, w: image.width * sc, h: image.height * sc, rot: image.rotation || 0,
        min: sc * (still ? (wide ? image.shapeTextureBaseW || image.width : image.shapeTextureBaseH || image.height) : 24), square: image.shape === 'grid-orbits',
        cell: isFancyKind(image.shape) ? sc * fancyStretchSize(scoreKindOf(image.shape!, (image as any).scoreSeed), 0, image.shapeTextureBaseW || image.width, image.shapeTextureBaseH || image.height, wide) : 0,
        fx: (e.clientX - box.left) / k, fy: (e.clientY - box.top) / k }, () => { if (stretchStart.current) nativeGrip.current = true; }); }
    if (image.shape && !image.shapeLineBase) onChange({ shapeLineBase: Math.max(image.width, image.height) });
    if (image.shape && (!image.shapeTextureBaseW || !image.shapeTextureBaseH)) {
      onChange({ shapeTextureBaseW: image.width, shapeTextureBaseH: image.height });
    }
    if (image.text !== undefined && !image.sym && (!image.textStretchBaseW || !image.textStretchBaseH)) {
      onChange({ textStretchBaseW: image.width, textStretchBaseH: image.height });
    }
    setIsScaling(true); onScaleStart?.();
  };
  const handleStretchPointerMove = (e: React.PointerEvent) => {
    const d = stretchStart.current; if (!d || d.pointerId !== e.pointerId) return;
    e.stopPropagation(); if (nativeGrip.current) return;
    const k = canvasK() * Math.max(0.01, image.scale || 1);
    const sx = (e.clientX - d.startX) / k, sy = (e.clientY - d.startY) / k;
    const lx = sx * Math.cos(d.rotationRad) + sy * Math.sin(d.rotationRad);
    const ly = -sx * Math.sin(d.rotationRad) + sy * Math.cos(d.rotationRad);
    const horizontal = d.side === 'l' || d.side === 'r';
    const signed = horizontal ? (d.side === 'r' ? lx : -lx) : (d.side === 'b' ? ly : -ly);
    const oldCx = d.x + d.width / 2, oldCy = d.y + d.height / 2;
    // 膠囊、圓角方對話框：不能擠壓到比原本的寬、高還小（可以拉大）
    const noShrink = NO_SHRINK_KINDS.has(image.shape || '');
    const minW = noShrink ? (image.shapeTextureBaseW || d.width) : 24, minH = noShrink ? (image.shapeTextureBaseH || d.height) : 24;
    const fq = (v: number, hz: boolean) => isFancyKind(image.shape) ? fancyStretchSize(scoreKindOf(image.shape!, (image as any).scoreSeed), v, image.shapeTextureBaseW || d.width, image.shapeTextureBaseH || d.height, hz) : v;
    if (horizontal) {
      const width = Math.max(minW, fq(d.width + signed, true));
      /* x/y 儲存的是未縮放物件盒的左上角；pointer 位移在上面也已經除過
         image.scale。這裡若再乘一次 scale，固定的對邊便會在擠壓時被推走，
         而且倍率愈大偏得愈遠。中心只移動基礎尺寸差的一半，顯示、框與文字
         就會永遠共用同一個固定對邊。 */
      const shift = (width - d.width) / 2 * (d.side === 'r' ? 1 : -1);
      const cx = oldCx + shift * Math.cos(d.rotationRad), cy = oldCy + shift * Math.sin(d.rotationRad);
      const height = image.shape === 'grid-orbits' ? width : d.height;
      const next = { width, height, x: cx - width / 2, y: cy - height / 2 };
      if (onStretchMove) onStretchMove(next, d.side, d);
      else onChange(next);
    } else {
      const height = Math.max(minH, fq(d.height + signed, false));
      const shift = (height - d.height) / 2 * (d.side === 'b' ? 1 : -1);
      const cx = oldCx - shift * Math.sin(d.rotationRad), cy = oldCy + shift * Math.cos(d.rotationRad);
      const width = image.shape === 'grid-orbits' ? height : d.width;
      const next = { width, height, x: cx - width / 2, y: cy - height / 2 };
      if (onStretchMove) onStretchMove(next, d.side, d);
      else onChange(next);
    }
  };
  const handleStretchPointerUp = (e: React.PointerEvent) => {
    if (stretchStart.current?.pointerId !== e.pointerId) return;
    e.stopPropagation(); try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    stretchStart.current = null; nativeGrip.current = false; setIsScaling(false); onScaleEnd?.();
  };

  /* 外框的幾何：選取框那一組要搬到另一層去畫（見 chromeLayer），
     搬過去之後必須落在完全一樣的位置，所以位置／大小／旋轉抽成同一份，
     兩邊共用 —— 不是各算一次，才不會有任何一格的偏差。 */
  /* 靜止向量物件維持一個永遠不改尺寸的基礎盒，倍率只存在於同一條 CSS
     matrix。這跟創意拼圖「固定主畫布＋物件矩陣」同構：縮放不再逐格改
     SVG viewport、left/top/width/height，iPhone 也就沒有四次取整與 reflow。
     動畫幀仍沿用動畫 Canvas 的既有幾何，避免改動其時間線。 */
  /* 所有物件都使用和圖片相同的「已換算完成外框」。不能再讓文字／符號／
     圖形把 scale 掛在外層 wrapper：父層預覽倍率或動畫倍率一變，WebKit 會
     分別量 wrapper transform 與選中框實際尺寸，兩者便會在相鄰實體像素間
     來回取整。創意拼圖只有一份最終外框；經典拼圖現在也遵守同一契約。 */
  // 物件縮放的整個過程中，解碼器的 CSS 方塊大小固定，只改 transform，跟原生照片層的幾何一樣
  /* 影片原本是「原尺寸＋transform 縮放」：整塊被當成獨立一層縮放、取整，邊緣永遠跟頁面差一點（貼齊還有細縫）。
     沒旋轉、沒形狀的影片改成跟照片一樣直接用真實大小擺放，邊緣跟頁面走同一套版面取整。 */
  // 正在縮放／拖動時維持原本的固定解碼框＋transform（不必每一格重新排版影片），停下來才換成真實大小
  const videoPlain = videoPlainSeam(image, !!motionFrame) && !dragShift && !liveGeometry;
  const stableVectorTransform = !!image.isVideo && !videoPlain;
  const wrapGeo: React.CSSProperties = {
    position: 'absolute',
    // 大小直接寫進版面而不是靠 transform: scale()。用 scale 放大時瀏覽器會沿用
    // 原尺寸的點陣快取再拉大，放大後就糊掉；改成實際尺寸才會用原圖重新取樣。
    // 幾何完全等價：scale 以中心為原點，所以左上角是 x + (w - w*s)/2。
    /* 版面盒一律吸到「整數個實體像素」。
       這一層因為有 transform 而被提升成合成層，合成層的框每一格都在變、而且
       落在小數位置時，瀏覽器算「要重畫哪一塊」是往內取整、實際畫出來的範圍
       卻是往外取整 —— 中間差的那一列永遠不會被重畫，縮放時就沿路留下一條
       一像素的殘影（照片是深色、頁面是白的，看起來就是一根根黑線）。
       吸到整數之後兩邊對齊，殘影就沒有可以躲的地方。 */
    /* 位置要用「中心」推回來，不能位置與大小各吸各的。
       縮放時中心點其實是不動的（x + (w - w·s)/2 + w·s/2 恆等於 x + w/2），
       但左上角與寬高分別吸到格線之後，兩個誤差不同步 —— 中心就會一路上下、
       左右來回抖（模擬一趟 1→3 倍：垂直來回 341 次）。
       改成：寬高先吸到「偶數個」實體像素（一半也還在格線上），再由固定的
       中心點推出左上角。這樣中心不再隨縮放跳動（來回 0 次），四個邊也仍然
       都落在整數實體像素上，殘影的防治沒有變。 */
    ...(() => {
      if (stableVectorTransform) {
        return {
          left: `${image.x}px`, top: `${image.y}px`,
          width: `${image.width}px`, height: `${image.height}px`,
        };
      }
      const cx = image.x + image.width / 2;
      const cy = image.y + image.height / 2;
      const w = sW;
      const h = sH;
      return {
        left: `${exactAlignedGeometry ? cx - w / 2 : snapPx(cx - w / 2)}px`,
        top: `${exactAlignedGeometry ? cy - h / 2 : snapPx(cy - h / 2)}px`,
        width: `${w}px`,
        height: `${h}px`,
      };
    })(),
    transformOrigin: 'center center',
    // 排頁面拖曳中要跟著自己那一頁一起走（平移＋群組縮放），最後才是自己的旋轉
    /* 這裡「一定要」保留 transform（即使旋轉是 0）。
       有 transform 時 Chrome 會把這一層提升成合成層，繪製位置吸附到整數
       像素，邊緣是實心的；拿掉之後改成次像素繪製，貼齊畫布邊緣時邊緣會被
       抗鋸齒抹成半透明的一條，看起來就像沒對齊 —— 而匯出是直接用座標畫在
       canvas 上、不受影響，於是變成「匯出是對的、預覽有誤差」。 */
    /* 只有「真的需要」才給 transform。
       有 transform 這一層就會被提升成合成層；合成層的框在縮放時每一格都在變，
       它讓出來的那一條舊區域瀏覽器常常不會重畫 —— 那就是縮小圖片時邊緣沿路
       留下一根根線的成因。沒有旋轉、也沒有排頁面的群組位移時就不留 transform，
       改走一般繪製，讓出來的區域一定會被重畫。
       （原本留著它是為了讓邊緣吸到整數像素，那件事現在由 snapPx 用「真正的」
       實體像素密度做掉了，不必再靠合成層。） */
    transform: (stableVectorTransform || styledPhoto || motionFrame || dragShift || (image.rotation % 360) !== 0)
      ? `${dragShift ? `translate(${dragShift.tx}px, ${dragShift.ty}px) scale(${dragShift.s}) ` : ''}${motionFrame ? `translate3d(${motionFrame.dx * boxW}px, ${motionFrame.dy * boxH}px, 0) scale(${motionFrame.k * (motionFrame.fx ?? 1)}, ${motionFrame.k}) ` : ''}${stableVectorTransform ? `scale(${image.scale}) ` : styledPhoto ? `scale(${poseK}) ` : ''}rotate(${image.rotation + (motionFrame?.rot || 0)}deg)`
      : undefined,
    /* 過場一定要跟頁面容器那邊「一模一樣」（220ms、同一條曲線）。
       兩邊的時間和曲線要一樣，不能一邊 200ms ease-out、一邊 220ms cubic-bezier(0.2,0,0,1)：
       兩者同時起跑卻走不同的速度、也不同時到，排頁面時就會看到圖層跟頁面
       分家 —— 那就是「圖片跟頁面沒有完全同步」的另一半。 */
    transition: sortPage ? 'none' : dragShift ? (dragShift.live ? 'none' : 'transform 220ms cubic-bezier(0.2,0,0,1)') : undefined,
  };

  /* 圖形本體用固定 backing store + scale() 才不會重建畫布；操作 UI 不能跟著
     scale，否則選中框、控制條與白色藥丸都會一起變粗變大。外框因此使用等價的
     已縮放幾何，尺寸跟圖形完全重合，但 UI 自己維持螢幕上的固定大小。 */
  const chromeWrapGeo: React.CSSProperties = (image.shape || image.text !== undefined || image.isVideo || styledPhoto) ? (() => {
    const cx = image.x + image.width / 2;
    const cy = image.y + image.height / 2;
    const w = boxW;
    const h = boxH;
    return {
      position: 'absolute',
      left: `${exactAlignedGeometry ? cx - w / 2 : snapPx(cx - w / 2)}px`,
      top: `${exactAlignedGeometry ? cy - h / 2 : snapPx(cy - h / 2)}px`,
      width: `${w}px`, height: `${h}px`,
      transformOrigin: 'center center',
      transform: (dragShift || (image.rotation % 360) !== 0)
        ? `${dragShift ? `translate(${dragShift.tx}px, ${dragShift.ty}px) scale(${dragShift.s}) ` : ''}rotate(${image.rotation}deg)`
        : undefined,
      transition: sortPage ? 'none' : dragShift ? (dragShift.live ? 'none' : 'transform 220ms cubic-bezier(0.2,0,0,1)') : undefined,
    };
  })() : motionFrame ? {
    /* 照片套了濾鏡／特效／羽化／發光／描邊／形狀後，動畫改走 DOM（wrapGeo 帶著
       motionFrame 的位移縮放）。外框容器不能再吃那一份：動畫時鐘會在
       data-chrome-motion 上另外套一次同一格，兩份疊加就是「一調整圖片，選中框就偏掉」。 */
    ...wrapGeo,
    transform: (stableVectorTransform || dragShift || (image.rotation % 360) !== 0)
      ? `${dragShift ? `translate(${dragShift.tx}px, ${dragShift.ty}px) scale(${dragShift.s}) ` : ''}${stableVectorTransform ? `scale(${image.scale}) ` : ''}rotate(${image.rotation}deg)`
      : undefined,
  } : wrapGeo;

  /* 選取框、四角圓球、工具列 —— 統稱「外框」。
     這一整組會被搬到 chromeLayer 那一層去畫（那一層不在 overflow-hidden 底下），
     所以物件被拖出畫布時，框跟按鈕不會被邊緣的黑色切掉。
     只有物件本身還留在會被裁切的那一層。 */
  /* 圖形圖層的描邊參數。全部用「沒有縮放前」的尺寸算 ——
     SVG 的 viewBox 也是那個尺寸，縮放交給外框，兩軸倍率一樣。
     ── 線一律再除以 scale ──────────────────────────────────────────
     viewBox 裡的 1 單位畫在畫面上就是 scale，所以不除的話「把圖形拉大」
     連框線也跟著變粗，拉到三倍就變成三倍粗的框。圖形的 width/height 是
     新增時就定下來的、之後縮放只動 scale，除掉它之後不論拉多大多小，
     框線、虛線的節奏、外描邊看起來都是同一個粗細。 */
  const shapeStroke = (() => {
    if (!image.shape) return null;
    const s = renderScale;
    const lineBase = image.shapeLineBase || Math.max(image.width, image.height);
    const lw = GRID_SHAPE_KINDS.has(image.shape)
      ? 1.5 * (lineBase / 160) / s * Math.max(1, Math.min(3, (image.shapeLineW ?? 6) / 6))
      : Math.max(0.4, (image.shapeLineW ?? 6) * (lineBase / 160)) / s;
    const dash = image.shapeDash || 0;
    const seg = lw * (0.6 + (dash / 100) * 4);
    return {
      lw,
      /** 外描邊的寬度（單邊）。跟框線同一個道理，也要除掉 scale */
      outer: SPECIAL_LINE_KINDS.has(image.shape) ? lineOutlineW(image.shapeStrokeW, Math.max(0.4, (image.shapeLineW ?? 6) * (lineBase / 160)) / s)
        : Math.min(8, Math.max(0, image.shapeStrokeW || 0)) * (lineBase / 160) / s,
      dashArray: dash > 0 ? `${r3(seg)} ${r3(seg * 0.85)}` : undefined,
      // 一律平頭：線條的兩端要是切齊的，不要圓角
      cap: 'butt' as const,
      join: (image.shape === 'line' ? 'round' : 'miter') as 'round' | 'miter',
    };
  })();

  /* 借來的圖案：畫的參數與「它會超出外框多少」。
     兩個地方要用到（畫布的像素尺寸、畫布在版面上的位置），
     所以算在這裡、兩邊吃同一份。 */
  const holeOpts = image.shape === 'hole' ? {
    hole: image.holeType || 'circle', filled: image.shapeFilled,
    color: image.color || SHAPE_DEFAULT_COLOR,
    lineW: image.shapeLineW, glow: image.shapeGlow as any,
    glowColor: image.shapeGlowColor, strokeW: image.shapeStrokeW, glintGlow: image.shapeGlintGlow,
    strokeColor: image.shapeStrokeColor,
    dots: image.shapeDots, dotSize: image.shapeDotSize,
    dotGap: image.shapeDotGap, dotSquash: image.shapeDotSquash, dotColor: image.shapeDotColor,
    tex: image.shapeTex, stripeN: image.shapeStripeN, stripeDir: image.shapeStripeDir,
    stripeA: image.shapeStripeA || STRIPE_A,
    stripeB: image.shapeStripeB || '#FFFFFF',
    id: image.id,
    /* 線寬的單位刻意不含 scale：不然「把圖案拉大」框線也跟著變粗。
       跟 SVG 那些圖形除以 scale 是同一條規則。 */
    lineUnit: Math.max(image.width, image.height) / 160 / renderScale,
  } : null;
  /* 超出量跟尺寸成正比，所以用「沒有縮放前」的框算一次就好，
     要換到畫布的像素只要再乘上 scale×dpr。
     （框有一邊是 0 的話後面的百分比會變成 NaN，所以先擋掉。） */
  const holeOv = (holeOpts && image.width > 0 && image.height > 0)
    ? holeOverflow(holeOpts, image.width, image.height, shapeGlowBlurs(image.width, image.height))
    : { x: 0, y: 0 };

  const isCanvasVector = !!image.shape || image.text !== undefined;
  // 一般照片跟向量共用螢幕密度的場景。巢狀 <img> 用原生縮放的話，邊緣的取整會跟頁面幾何對不上
  /* 用過自己那張畫布（調過描邊、發光、濾鏡…）的圖片就不再回到共用場景：
     拉回 0 時若切回場景，React 會先拿掉這張畫布、場景下一格才畫上去，中間那一格圖就不見了
     （去背圖透明處露出底下，看起來就是閃黑），來回切換時看起來還會一下變小。 */
  const isScenePhoto = !isCanvasVector && !image.isVideo && shapeImgReady
    && !plainImageWave && !image.feather && !image.imgGlow && !image.imgStrokeWidth
    && !isImgShaped(image.imgShape) && !hasPhotoFx(image.fx) && !usedCanvasRef.current;
  const isSceneInk = isCanvasVector || isScenePhoto;
  const sceneShift = useRef<{ tx: number; ty: number; s: number; fromX: number; fromY: number; fromS: number; at: number; exact?: boolean; sorted?: boolean }>({ tx: 0, ty: 0, s: 1, fromX: 0, fromY: 0, fromS: 1, at: 0 });
  useLayoutEffect(() => {
    if (!scene || !isSceneInk || isTextEditing) {
      scene?.remove(image.id);
      return;
    }
    const nextShift = { tx: dragShift?.tx ?? 0, ty: dragShift?.ty ?? 0, s: dragShift?.s ?? 1 };
    const previous = sceneShift.current;
    if (nextShift.tx !== previous.tx || nextShift.ty !== previous.ty || nextShift.s !== previous.s) {
      const t = Math.min(1, (performance.now() - previous.at) / 220);
      const q = 1 - Math.pow(1 - t, 3);
      sceneShift.current = { ...nextShift,
        fromX: previous.fromX + (previous.tx - previous.fromX) * q,
        fromY: previous.fromY + (previous.ty - previous.fromY) * q,
        fromS: previous.fromS + (previous.s - previous.fromS) * q,
        /* 刪頁的滑動每一格都給準確位置，不再另外緩動；收尾那一格（從準確位置變成沒有位移）也一樣 */
        exact: !!dragShift?.exact,
        /* 排序中文字、貼圖、符號的位置直接讀頁面的矩陣（見下面 sortPage），收尾那一格頁面已經到定位，
           這裡不能再從上一格的位置另外滑 0.22 秒 —— 手機那一格慢一點，差距就大到看得出來，放手時會抖一下 */
        at: sortPage || previous.sorted || dragShift?.live || dragShift?.exact || previous.exact ? 0 : performance.now() };
    }
    sceneShift.current.sorted = !!sortPage;
    const shift = sceneShift.current;
    const registeredMotionFrame = motionFrame;
    scene.set(image.id, {
      nativePhoto: isScenePhoto ? image.id : undefined,
      blend: blend ?? undefined,
      z: (dragShift?.live ? 450100 : 60) + stackIndex * 2,
      opacity: () => {
        const current = { ...committedImage, ...classicVectorDraft(committedImage.id) };
        return ((current.opacity ?? 100) / 100)
          * ((sceneMotionFrame ? sceneMotionFrame(current, stackIndex) : motionFrame)?.a ?? 1);
      },
      // 排序跟著頁面共用的畫格時鐘走，不另外跑一個迴圈
      animateUntil: sortPage ? 0 : shift.at + 220,
      backdropKey: () => {
        // 草稿、動畫畫格或排序姿態是內容，不是選取介面。不明的 DOM、影片圖層由場景收集器排除
        const current={...committedImage,...classicVectorDraft(committedImage.id)};
        const source=photo?.el;
        return JSON.stringify([Object.fromEntries(Object.entries(current).filter(([key])=>key!=='src')),
          source?.complete,source?.naturalWidth,scene.pageMorph,sceneMotionFrame?.(current,stackIndex),
          performance.now()<shift.at+220?performance.now():0,
          sortPage?scene.pageTransform(sortPage.index)?.toString():null]);
      },
      still: () => {
        if (isBackdropMask(committedImage.shape) || sortPage || motionFrame || sceneMotionFrame?.(committedImage, stackIndex) || dragShift || scene.pageMorph || performance.now() < shift.at + 220) return null;
        if (isScenePhoto && !(photo!.el.complete && photo!.el.naturalWidth)) return null;
        return `${motionLock ? 1 : 0},${maxTextWidth},${canvasHeight},` + sceneInkKey(committedImage, isScenePhoto);
      },
      paint: (ctx, density) => {
        const backdropRoot=ctx.getTransform();
        // 即時滑桿的值也屬於繪製，不只是 React 編輯器的事。畫的時候讀最新的草稿，
        // 排隊中的場景畫格才不會在 React 提交時重播拖動前的光暈或樣式
        const image = { ...committedImage, ...classicVectorDraft(committedImage.id) };
        let photoClip: { x: number; y: number; width: number; height: number } | null = null;
        // 畫的時候讀共用時鐘，不是更早那一格的 React render；圖片幾何保持不變
        const motionFrame = sceneMotionFrame ? sceneMotionFrame(image, stackIndex) : registeredMotionFrame;
        const t = Math.min(1, (performance.now() - shift.at) / 220);
        const q = 1 - Math.pow(1 - t, 3);
        let shiftX = shift.fromX + (shift.tx - shift.fromX) * q;
        let shiftY = shift.fromY + (shift.ty - shift.fromY) * q;
        let shiftS = shift.fromS + (shift.s - shift.fromS) * q;
        if (sortPage) {
          // 排序時的線條跟著實際的頁面合成走，不另外用一個緩動時鐘。尤其放開時不能再開一段新的 cubic-out 過渡
          const matrix = scene.pageTransform(sortPage.index);
          if (!matrix) return;
          shiftS = matrix.a;
          const cx = (sortPage.index + .5) * sortPage.width;
          const cy = sortPage.height / 2;
          shiftX = matrix.e + (1 - shiftS) * (cx - image.x - image.width / 2);
          shiftY = matrix.f + (1 - shiftS) * (cy - image.y - image.height / 2);
          // 先用目前的畫布裁切，再套頁面的抬起。重新排序後，原本藏住的來源像素可能會在目的畫布裡露出來；
          // 舊的外框遮罩絕不能烤進物件裡
          const halfW = image.width * image.scale / 2;
          const halfH = image.height * image.scale / 2;
          const imageCx = image.x + image.width / 2, imageCy = image.y + image.height / 2;
          const containedPhoto = isScenePhoto && image.rotation % 360 === 0
            && imageCx - halfW >= sortPage.clipLeft - 1e-6
            && imageCx + halfW <= sortPage.clipLeft + sortPage.totalWidth + 1e-6
            && imageCy - halfH >= -1e-6 && imageCy + halfH <= sortPage.height + 1e-6;
          // 頁面沒抬起時由整條負責裁切。同一條小數邊界在 SVG 再裁一次會讓反鋸齒覆蓋率相乘，進出排序時邊緣會變，
          // 尤其是超大的照片。只有拖動、回彈時整條的 overflow 裁切關掉，才需要各自裁
          if (sortPage.clipContents && !containedPhoto) {
            ctx.beginPath();
            photoClip = { x: sortPage.clipLeft * shiftS + matrix.e + (1 - shiftS) * cx,
              y: matrix.f + (1 - shiftS) * cy, width: sortPage.totalWidth * shiftS, height: sortPage.height * shiftS };
            {
              /* 裁切框往外對齊到整數裝置像素：裁切線落在小數像素上會被抗鋸齒，邊上那一排只畫一部分，
                 頁面白底就從那裡透出來（排頁面時左右兩側閃縫）。對齊到像素格線上就是一刀切齊。 */
              const rx = sortPage.clipLeft * shiftS + matrix.e + (1 - shiftS) * cx, ry = matrix.f + (1 - shiftS) * cy;
              const rw = sortPage.totalWidth * shiftS, rh = sortPage.height * shiftS;
              const m = ctx.getTransform();
              if (Math.abs(m.b) < 1e-9 && Math.abs(m.c) < 1e-9 && m.a > 0 && m.d > 0) {
                const X0 = Math.floor(m.a * rx + m.e), X1 = Math.ceil(m.a * (rx + rw) + m.e);
                const Y0 = Math.floor(m.d * ry + m.f), Y1 = Math.ceil(m.d * (ry + rh) + m.f);
                ctx.rect((X0 - m.e) / m.a, (Y0 - m.f) / m.d, (X1 - X0) / m.a, (Y1 - Y0) / m.d);
              } else ctx.rect(rx, ry, rw, rh);
            }
            ctx.clip();
          }
        }
        // 切換比例途中：物件的中心跟著頁面框一起走，大小由整排共用的倍率負責（不會被拉扁）
        const pageMorph = scene.pageMorph;
        if (pageMorph) { shiftX += (image.x + image.width / 2) * (pageMorph.x - 1); shiftY += (image.y + image.height / 2) * (pageMorph.y - 1); }
        const scale = image.scale * shiftS * (motionFrame?.k ?? 1);
        if (Math.abs(scale) < 1e-5) return;
        ctx.translate(image.x + image.width / 2 + shiftX
          + (motionFrame?.dx ?? 0) * image.width * image.scale,
          image.y + image.height / 2 + shiftY
          + (motionFrame?.dy ?? 0) * image.height * image.scale);
        ctx.rotate((image.rotation + (motionFrame?.rot ?? 0)) * Math.PI / 180);
        ctx.scale(scale * (motionFrame?.fx ?? 1), scale);
        if(isBackdropMask(image.shape)){
          const source=scene.backdrop(ctx,(dragShift?.live?450100:60)+stackIndex*2,density,backdropRoot,!!dragShift?.live||backdropFrozen||gestureRendering||isDragging||isScaling);
          drawBackdropMask(ctx,image.shape!,image.width,image.height,image,source,scene.backdropCacheStamp);
        } else if (isScenePhoto) {
          const source = photo!.el;
          if (source.complete && source.naturalWidth) {
            const cx = image.x + image.width / 2, cy = image.y + image.height / 2;
            const hw = image.width * image.scale / 2, hh = image.height * image.scale / 2;
            // 不到一個來源像素的差距只是數值誤差，不算新的吸附範圍。四條對齊的邊都要防，單頁也一樣
            const tolerance = Math.max(1e-6, Math.min(.05, image.width * image.scale / source.naturalWidth / 2));
            const atX = (x: number) => !!maxTextWidth && Math.abs(x - Math.round(x / maxTextWidth) * maxTextWidth) <= tolerance;
            const coverage = 2 * Math.max(1, window.devicePixelRatio || 1) * 1.5 / Math.max(.001, density * Math.abs(scale));
            const stripWidth = (maxTextWidth || 0) * (pagesContainerRef.current?.querySelectorAll(':scope > [data-page-id]').length || 1);
            const still = !motionFrame || ((motionFrame.k ?? 1) === 1 && !(motionFrame.dx || motionFrame.dy || motionFrame.rot));
            if (scene.paintPhoto(ctx, { source, width: image.width, height: image.height,
              radius: image.imgRadius ? cornerR(image.imgRadius, image.width, image.height) : 0,
              // 只改那幾張很小的邊緣快取貼圖的覆蓋率；原照片和它的邏輯矩形不動。用邏輯像素當防護，
              // 縮到最小時會小於一個像素，所以保留兩個螢幕像素的來源邊緣覆蓋，合成器各自取整背景和 SVG 裁切時也一樣
              pad: coverage,
              edgePads: [Math.abs(cx-hw)<=tolerance ? coverage : 0,
                Math.abs(cx+hw-stripWidth)<=tolerance ? coverage : 0],
              /* 照片貼照片（見 utils/photoSeams）：下面那張在貼住的那一段往外補 2 個螢幕實體像素，藏在上面那張底下，
                 放大縮小時兩邊各自取整差一格也不會透出白縫 */
              seams: image.rotation % 360 === 0 && still
                ? previewSeamSpans.get(image.id)?.map(s => ({ ...s, pad: coverage / Math.max(1, window.devicePixelRatio || 1) + s.gap / Math.max(.001, image.scale) })) : undefined,
              /* 貼頁面邊緣的那幾邊把最外面一排像素往外延伸，頁面邊緣會切掉多出來的 */
              edges: image.rotation % 360 === 0 && still
                ? [atX(cx - hw), atX(cx + hw), Math.abs(cy - hh) <= tolerance, Math.abs(cy + hh - canvasHeight) <= tolerance]
                : [false, false, false, false],
              // 一般模式下整條已經裁過一次。在同一條小數邊緣再裁每個 SVG 會讓邊緣覆蓋率相乘，
              // 排序開始、結束時反鋸齒也會切換；只有抬起的頁面需要自己的排序範圍
              clip: photoClip,
              dim: isSwapTarget ? .45 : isSwapSource ? .3 : 0 })) return;
            if (image.imgRadius) {
              const radius = cornerR(image.imgRadius, image.width, image.height);
              roundRectPath(ctx, -image.width / 2, -image.height / 2,
                image.width, image.height, radius, radius);
              ctx.clip();
            }
            if (!image.imgRadius && image.rotation % 360 === 0 && !motionFrame) {
              // 只在剛好對齊的頁面邊緣延伸最外面那一個來源像素，不改照片大小，也不改吸附或存檔幾何。
              // 不然 DOM 背景和畫布線條各自反鋸齒，會透出一點背景，抬起頁面時特別明顯
              const pageWidth = maxTextWidth, pageHeight = canvasHeight;
              if (pageWidth && pageHeight) {
                const cx = image.x + image.width / 2, cy = image.y + image.height / 2;
                const hw = image.width * image.scale / 2, hh = image.height * image.scale / 2;
                const edgeX = (x: number) => Math.abs(x / pageWidth - Math.round(x / pageWidth)) < 1e-6;
                const pad = 1.5 / Math.max(.001, density * Math.abs(scale));
                const l = -image.width / 2, t = -image.height / 2;
                const w = image.width, h = image.height;
                const sw = source.naturalWidth, sh = source.naturalHeight;
                if (edgeX(cx - hw)) ctx.drawImage(source, 0, 0, 1, sh, l - pad, t, pad * 2, h);
                if (edgeX(cx + hw)) ctx.drawImage(source, sw - 1, 0, 1, sh, l + w - pad, t, pad * 2, h);
                if (Math.abs(cy - hh) < 1e-6) ctx.drawImage(source, 0, 0, sw, 1, l, t - pad, w, pad * 2);
                if (Math.abs(cy + hh - pageHeight) < 1e-6) ctx.drawImage(source, 0, sh - 1, sw, 1, l, t + h - pad, w, pad * 2);
              }
            }
            ctx.drawImage(source, -image.width / 2, -image.height / 2, image.width, image.height);
            if (isSwapTarget || isSwapSource) {
              ctx.fillStyle = isSwapTarget ? 'rgba(0,0,0,0.45)' : 'rgba(0,0,0,0.3)';
              ctx.fillRect(-image.width / 2, -image.height / 2, image.width, image.height);
            }
          }
        } else {
          /* 圖形貼齊頁面邊緣時，跟照片同一招：貼齊的那幾邊往外多畫一個裝置像素（每一格照當下倍率算，
             縮放、排頁面縮小的過程中都一直是一個像素）。不然圖形邊緣抗鋸齒的那一排只蓋住一部分，
             底下頁面的白底就透出來 —— 填滿頁面時四周一直閃細縫。圖形本身的座標、吸附、匯出都不變。 */
          if (image.rotation % 360 === 0 && !motionFrame && maxTextWidth && canvasHeight) {
            const cx = image.x + image.width / 2, cy = image.y + image.height / 2;
            const hw = image.width * image.scale / 2, hh = image.height * image.scale / 2;
            const edgeX = (x: number) => Math.abs(x / maxTextWidth - Math.round(x / maxTextWidth)) < 1e-4;
            const pad = 1.5 / Math.max(.001, density * Math.abs(scale));
            /* 整條頁面最外圈（第一頁左邊、最後一頁右邊、上下兩邊）：跟照片完全同一個量 ——
               往外多蓋三個螢幕像素，只讓整條頁面那一刀去切（照片的 coverage／edgePads）。
               只多蓋 1.5 個裝置像素（約半個螢幕像素）不夠，縮放時頁面邊緣一落在小數像素上就蓋不滿。
               頁與頁中間的交界照舊只多蓋一點點，不能壓到隔壁那一頁。 */
            const cover = 2 * Math.max(1, window.devicePixelRatio || 1) * 1.5 / Math.max(.001, density * Math.abs(scale));
            const stripW = maxTextWidth * (pagesContainerRef.current?.querySelectorAll(':scope > [data-page-id]').length || 1);
            const pl = Math.abs(cx - hw) < 1e-4 || cx - hw < 0 ? cover : edgeX(cx - hw) ? pad : 0;
            const pr = Math.abs(cx + hw - stripW) < 1e-4 || cx + hw > stripW ? cover : edgeX(cx + hw) ? pad : 0;
            const pt = Math.abs(cy - hh) < 1e-4 || cy - hh < 0 ? cover : 0, pb = Math.abs(cy + hh - canvasHeight) < 1e-4 || cy + hh > canvasHeight ? cover : 0;
            if (pl || pr || pt || pb) {
              ctx.translate((pr - pl) / 2, (pb - pt) / 2);
              ctx.scale((image.width + pl + pr) / image.width, (image.height + pt + pb) / image.height);
            }
          }
          /* 有動畫時：畫一次存起來、每格只貼圖。沒動畫、又不在動畫頁時照舊直接畫向量（編輯時最清楚） */
          paintClassicAnimatedVector(ctx, image, motionFrame, density * Math.abs(scale), !motionFrame, !!motionFrame || motionLock);
          if (image.shape === 'grid-orbits' && !motionFrame) {
            const lineBase=image.shapeLineBase || Math.max(image.width,image.height);
            const localPad=lineBase / 160 * (12 + 4 * Math.max(0,image.shapeStrokeW || 0));
            const glowPad=3 * Math.max(...shapeGlowBlurs(image.width,image.height))
              * glowAmount(image.shapeGlow as any) * density * Math.abs(scale);
            return sceneRectBounds(ctx,-image.width/2-localPad,-image.height/2-localPad,
              image.width+localPad*2,image.height+localPad*2,glowPad+3);
          }
        }
      },
    });
  });
  useLayoutEffect(() => {
    if (!scene || !isSceneInk || isTextEditing) return;
    // SmoothRange 每個動畫畫格只送一個值，在同一格畫掉，不要排在 React 或手勢提交後面再等一格。
    // 繪製直接讀草稿，所以不靠上層 render，也不靠 pointer-up 的提交
    return subscribeClassicVectorDraft(committedImage.id, () => scene.flush());
  }, [scene, isSceneInk, isTextEditing, committedImage.id]);
  useLayoutEffect(() => () => scene?.remove(image.id), [scene, image.id]);
  const [holeAssetRevision, setHoleAssetRevision] = useState(0);
  useEffect(() => {
    if (image.shape !== 'hole' || !image.holeType || !isImageHole(image.holeType)) return;
    const asset = getHoleImg(image.holeType);
    if (!asset || (asset.complete && asset.naturalWidth)) return;
    let alive = true;
    const ready = () => { if (alive) setHoleAssetRevision(v => v + 1); };
    asset.addEventListener('load', ready, { once: true });
    asset.addEventListener('error', ready, { once: true });
    return () => {
      alive = false;
      asset.removeEventListener('load', ready);
      asset.removeEventListener('error', ready);
    };
  }, [image.shape, image.holeType]);



  /* 操作 UI 掛在整頁的縮放容器裡，但視覺尺寸必須維持螢幕 px。
     選取後一定會重新 render，所以這裡讀到的是當下真正的預覽倍率。 */
  const previewK = Math.max(0.0001, canvasK());

  /* 選取框、控制點只給選中的那一個。以前每一個物件都留著一整套（看不見、但還在頁面裡），
     而這一層的倍率每一格都在變，系統就得把全部重新排版一次 —— 20 張照片一格要 21 毫秒，放越多越卡（1/1 量到）。
     取消選取後先藏著 0.25 秒再拿掉：拿掉的時候它已經沒有畫任何東西，不會留下殘影 */
  const chromeKept = useRef(false), [, chromeGone] = useState(0);
  if (isSelected) chromeKept.current = true;
  useEffect(() => {
    if (isSelected || !chromeKept.current) return;
    const t = window.setTimeout(() => { chromeKept.current = false; chromeGone(n => n + 1); }, 250);
    return () => window.clearTimeout(t);
  }, [isSelected]);
  const chromeLive = isSelected || chromeKept.current || !chromeLayer;
  const chrome = !chromeLive ? null : (
    <>
    {/* 對齊線亮起來的時候，工具列先收起來 —— 那一刻使用者在看的是「有沒有對齊」，
        白色的按鈕壓在白色的對齊線上會看不清楚。放開手（線消失）就自己回來。 */}
    {isSelected && onLayerAction && !hideToolbar && !hideChrome && !isDragging && !isScaling && !hasActiveGuidelines && (() => {
      // 轉過角度之後要擺在「畫面上最靠下」的那一側：先算旋轉後外接框的半高，
      // 再把工具列沿著畫面的 Y 軸推出去（用區域座標表示，因為這層跟著框一起轉）。
      const rad = (image.rotation * Math.PI) / 180;
      /* 套了形狀的圖片／影片，白框與四顆角球已經縮到「形狀那個正方形」了
         （見下面的 chromeBox）—— 這一排白色藥丸也要跟著縮，不然它還停在
         原本那個長方形的下面。直式的圖層差距最明顯：正方形的下緣比長方形
         的下緣高出 (高-寬)/2，藥丸就會遠遠地掉在形狀底下一大截。
         正方形跟原本的框是同心的，所以只要換掉「半寬半高」就好，
         沒有形狀時 spanW/spanH 就是原本的 boxW/boxH，一個像素都不會動。 */
      const shapeSide = (!image.shape && image.text === undefined
        && isImgShaped((image as any).imgShape) && image.width > 0)
        ? imgShapeBox(image.width, image.height).s * (boxW / image.width)
        : 0;
      const spanW = shapeSide || boxW;
      const spanH = shapeSide || boxH;
      const halfSpan =
        (spanW * Math.abs(Math.sin(rad)) + spanH * Math.abs(Math.cos(rad))) / 2;
      const dir = toolbarAbove ? -1 : 1;
      // 物件半徑是內容座標；框外的 26px 間距則是螢幕座標，要除掉預覽倍率。
      const away = (q: number) => `calc((${halfSpan}px + ${uiPx(26)}) * ${dir * q})`;
      return (
      <div
        data-cross-context-pill=""
        className="absolute left-1/2 top-1/2 flex items-center gap-0.5 bg-white rounded-full p-0.5 pointer-events-auto z-50"
        style={{
          transform: `translate(-50%, -50%) translate(${away(Math.sin(rad))}, ${away(Math.cos(rad))}) rotate(${-image.rotation}deg)`,
          gap: uiPx(2),
          padding: uiPx(2),
          boxShadow: `0 ${uiPx(3)} ${uiPx(10)} rgba(0,0,0,0.22), 0 0 0 ${uiPx(0.5)} rgba(0,0,0,0.06)`,
        }}
        onPointerDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
      >
        <button
          onClick={(e) => { e.stopPropagation(); if (canLayerDown) onLayerAction('down'); }}
          disabled={!canLayerDown}
          title="下移一層"
          style={{ width: uiPx(28), height: uiPx(28) }}
          className={`rounded-full flex items-center justify-center ${canLayerDown ? 'text-black hover:bg-black/10' : 'text-black/25 cursor-default'}`}
        >
          <MoveDown style={uiBox(14)} />
        </button>
        <button
          onClick={(e) => { e.stopPropagation(); if (canLayerUp) onLayerAction('up'); }}
          disabled={!canLayerUp}
          title="上移一層"
          style={{ width: uiPx(28), height: uiPx(28) }}
          className={`rounded-full flex items-center justify-center ${canLayerUp ? 'text-black hover:bg-black/10' : 'text-black/25 cursor-default'}`}
        >
          <MoveUp style={uiBox(14)} />
        </button>
        <button
          onClick={(e) => { e.stopPropagation(); onLayerAction('copy'); }}
          title="複製"
          style={{ width: uiPx(28), height: uiPx(28) }}
          className="rounded-full hover:bg-black/10 flex items-center justify-center text-black"
        >
          <Copy style={uiBox(14)} />
        </button>
        {/* 編輯鍵：文字與圖片都用同一顆（跟佈局那顆同款） */}
        <button
          onClick={(e) => { e.stopPropagation(); onLayerAction('edit'); }}
          title={image.text !== undefined ? '編輯文字' : image.shape ? '圖形調整' : '圖片調整'}
          style={{ width: uiPx(28), height: uiPx(28) }}
          className="rounded-full hover:bg-black/10 flex items-center justify-center text-black"
        >
          <Sliders style={uiBox(14)} />
        </button>
        <button onClick={(e) => { e.stopPropagation(); onLayerAction('delete'); }} title="刪除" style={{ width: uiPx(28), height: uiPx(28) }}
          className="rounded-full hover:bg-black/10 flex items-center justify-center text-black">
          <Trash2 style={uiBox(14)} />
        </button>
      </div>
      );
    })()}

    {/* 選取框與四角圓球：不用「掛載／卸載」切換，改成一直在、用 visibility 開關。
        卸載時瀏覽器偶爾不會重繪那一層（尤其是有 transform 的圖層），
        畫面上就會留下已經取消選取的框與圓球。 */}
    {/* 套了動畫的物件：外框跟著動畫一起動（白色藥丸不動）。這一層由動畫時鐘直接改 transform */}
    <div data-chrome-motion={image.id} style={{ position: 'absolute', inset: 0, transformOrigin: '50% 50%', pointerEvents: 'none' }}>
    {(() => {
      // 對齊線亮起來時，選取框與四角圓球也一起讓位（跟工具列同一個理由）
      const showChrome = isSelected && !hideChrome && !isDragging && !isScaling && !hasActiveGuidelines;
      /* ── 縮放時陰影會留下殘影，但**不能**用 overflow:hidden 解 ──────────
         問題本身：白色選取框帶一圈 4px 的深色外陰影、四顆圓球也各帶一圈，
         那些都畫在「框的外面」。框在縮放時每一格都在縮，瀏覽器算要重畫哪一塊
         時只看框、不看陰影多出去的那一圈，舊陰影就沒被擦掉，一格留一條。

         我上一版是把這一層 overflow:hidden 裁掉。那確實沒有殘影了，但也把
         「本來就該露在框外面的東西」一起裁掉：
           ① 選取框的外陰影整個不見（所以才被迫改成 inset，看起來完全不一樣）
           ② 四顆圓球是用 translate(-50%,-50%) 掛在四個角上的，四分之三在框外
              —— 被裁成四分之一圓，圖層看起來就很怪。
         這正是主人說的「選中框的圖層很奇怪、影子也不見了」。

         改成正確的做法：把這一層**升成自己的合成層**（translateZ(0) ＋
         will-change）。整層自己重畫，陰影多出去的那一圈也在這一層裡，
         縮放時會整層一起更新，殘影同樣不會留 —— 而且什麼都不必裁。 */
      /* 圖片以外的東西（圖形、文字）用另一種框：跟創意拼圖同款的白色虛線，
         而且**不畫**四個角的圓球 —— 那兩種本來就是兩指縮放，圓球只是擋路。
         圖片維持原本的實線框＋四顆圓球（要靠它們拉比例）。 */
      const isPhoto = !image.shape && image.text === undefined;
      const kNow = previewK;
      /* 虛線框要真的把圖形「框住」：圖形畫出來的墨水常常長在外框外面 ——
         框線是騎在路徑上的（一半在框外），外描邊再往外一圈，
         借來的圖案更誇張（`<333` 的墨水有外框的 2.9 倍寬）。
         所以框要往外推到墨水外面，再留 2px 的空隙，才不會壓在圖形身上。
         推的是「看得到的框」而已，物件本身的大小、拖曳的範圍都沒有變。 */
  const framePad = (() => {
        const sc = image.scale || 1;
        /* 框線本身約 1.05 個螢幕像素且以路徑為中心繪製。保留略大於半根框線
           的距離，就能讓框緊貼墨水外緣、又不會有任何一半壓到圖形；原本固定
           2px 會讓愛心、星形等內容內縮的圖形看起來隔著一圈空白。 */
        /* 圖形框若只離墨水 0.65px，框線內半邊會與抗鋸齒邊緣混在一起，靜止時
           看起來像圖形自帶一條雜色細邊；雙指縮放時框隱藏，所以細邊又突然
           消失。圖形多留一個螢幕像素級的淨空，框仍緊貼但絕不覆蓋本體。 */
        /* 但只要留著不到一個螢幕像素的空隙，縮放時它就會在像素格裡移動，
           一下露成上方暗縫、一下是下方。改成框線內緣略壓進墨水（框線約 1.05px，半根 0.525）。 */
        const gap = (0.525 - 0.36) / kNow;
        if (image.shape === 'hole') {
          /* 借來的圖案：拿畫預覽時同一支算「會超出多少」，但把發光關掉 ——
             發光是散開的光暈，框不需要連光一起框進去。 */
          const ov = holeOpts
            ? holeOverflow({ ...holeOpts, glow: 0 }, image.width, image.height, [])
            : { x: 0, y: 0 };
          return { x: ov.x * sc + gap, y: ov.y * sc + gap };
        }
        /* 圖片的描邊往外長「粗細＋間距」：選中框一起框進去，拖描邊滑桿時框跟著即時變大變小 */
        if (!image.shape && image.text === undefined && (image.imgStrokeWidth || 0) > 0) {
          const sx = ((image.imgStrokeWidth || 0) + (image.imgStrokeGap || 0)) * sc;
          return { x: gap + sx, y: gap + sx };
        }
        if (!image.shape || !shapeStroke) return { x: gap, y: gap };
        // shapeStroke 是 viewBox 單位，乘回 scale 才是外框那一層的 px
        // 場景用物件的縮放畫原本的路徑，舊的 DOM 描邊參數則會除以 renderScale。
        // 量場景實際的線條時要把這個補償扣回來（介面上的描邊不用）
        const lwPx = shapeStroke.lw * renderScale * sc;
        const outPx = shapeStroke.outer * renderScale * sc;
        const half = (image.shapeFilled && image.shape !== 'line') ? 0 : lwPx / 2;
        const pad = half + outPx + gap;
        return { x: pad, y: pad };
      })();
      const starTopGap = (image.shape === 'star' || (image.shape === 'hole' && image.holeType === 'cross-star'))
        ? 3 / kNow : 0;
      const contourInk = compositeOutlineInk(image.shape || '', image.width, image.height, image.shapeOutlineWidth);
      const frameInk = contourInk ? [contourInk.x/image.width,contourInk.y/image.height,contourInk.w/image.width,contourInk.h/image.height] : image.shape && image.shape !== 'hole'
        ? (SHAPE_FIT[image.shape] || [0, 0, 1, 1])
        : null;
      /* 跟創意拼圖的 objectSelectionInk 完全相同：使用共用的 symInk、字號、
         描邊和固定 2 個螢幕像素留白，不再拿儲存用的 width/height 外盒加框。 */
      const symbolFrame = image.sym ? (() => {
        const ink = measureSymbolStickerInk(
          image.text || image.sym!, (image.sym ? SYMBOL_FONT : (image.fontFamily || DEFAULT_FONT)),
        );
        const size = image.fontSize || 40;
        const sc = image.scale || 1;
        /* 與 CollageTool.objectSelectionInk 逐項相同。符號本體也已改回同一支
           Canvas measureSymbolInk 繪製，因此這裡不再混入任何 SVG 度量。 */
        const inkW = ink.w * size * sc;
        const inkH = ink.h * size * sc;
        const edge = 2 / kNow + (image.strokeWidth || 0) * (size / 40) * sc;
        return {
          left: (boxW - inkW) / 2 - edge,
          top: (boxH - inkH) / 2 - edge,
          width: inkW + edge * 2,
          height: inkH + edge * 2,
        };
      })() : null;
      /* 圖形（線條、網格除外）的框貼齊真正畫出來的墨水：跟畫面同一組繪製呼叫
         量出來的外接框（measureShapeInk，創意拼圖同一支）。框線寬 1.05 螢幕 px，
         中心離墨水半根線寬再加 0.175 —— 內緣剛好碰到圖形，連邊緣那排抗鋸齒的
         半透明像素也不壓到。 */
      const hugInk = image.shape && !image.sym ? measureShapeInk({
        kind: image.shape, scoreSeed: (image as any).scoreSeed, hole: image.holeType, id: image.id, filled: image.shapeFilled,
        w: image.width, h: image.height, lineW: image.shapeLineW,
        lineBase: image.shape === 'hole' ? undefined : image.shapeLineBase,
        strokeW: image.shapeStrokeW, innerSize: image.shapeInnerSize, outlineWidth: image.shapeOutlineWidth,
        textureBaseW: image.shapeTextureBaseW, textureBaseH: image.shapeTextureBaseH,
        maskShape: (image as any).maskShape,
        // 經典挖洞繪製沿用畫布預設的 miter limit
        miterLimit: image.shape === 'hole' ? 10 : undefined,
      }) : null;
      // 字形圖案的墨水依字型在不同字級的描繪略有差異，頂端多留一點。
      /* 框線 1.05px（半根 0.525）：內緣要壓進墨水超過一個實體像素（0.36px），
         否則兩排抗鋸齒像素疊不滿，會露出一條隨倍率在四邊跳動的淡縫（見創意拼圖 selectionFrameGap）。 */
      const hugGap = (image.shape === 'hole' && isTextHole(image.holeType || '') ? 0.525 - 0.36 + 0.4 : 0.525 - 0.36) / kNow;
      // 依真正有墨水的範圍畫框，四周留相同距離；星形額外距離也上下對稱。
      const frameRect = symbolFrame || (hugInk ? {
        left: boxW * hugInk.x / image.width - hugGap,
        top: boxH * hugInk.y / image.height - hugGap,
        width: boxW * hugInk.w / image.width + hugGap * 2,
        height: boxH * hugInk.h / image.height + hugGap * 2,
      } : frameInk ? {
        left: boxW * frameInk[0] - framePad.x - starTopGap,
        top: boxH * frameInk[1] - framePad.y - starTopGap,
        width: boxW * frameInk[2] + framePad.x * 2 + starTopGap * 2,
        // 線條高度為 0；多補的 1px 只會長在框下側，視覺上反而不置中。
        height: (image.shape === 'line' ? 0 : Math.max(1, boxH * frameInk[3])) + framePad.y * 2 + starTopGap * 2,
      } : {
        left: -framePad.x - starTopGap,
        top: -framePad.y - starTopGap,
        width: boxW + framePad.x * 2 + starTopGap * 2,
        height: boxH + framePad.y * 2 + starTopGap * 2,
      });
      /** 一顆角球。看得見的白點比觸控範圍小 20%（14 → 11.2），
       *  外面那層維持 14×14、而且事件還是掛在它身上，所以手感一點都沒變。 */
      /* 圖片有描邊時，選中框往外擴「粗細＋間距」，四角圓點與四邊橫條也一起往外移，跟框對齊 */
      const strokeOut = !image.shape && image.text === undefined && (image.imgStrokeWidth || 0) > 0
        ? ((image.imgStrokeWidth || 0) + (image.imgStrokeGap || 0)) * (image.scale || 1) : 0;
      const outBy = (pos: string) => strokeOut ? {
        ...(pos.includes('top-0') ? { top: -strokeOut } : null),
        ...(pos.includes('bottom-0') ? { bottom: -strokeOut } : null),
        ...(pos.includes('left-0') ? { left: -strokeOut } : null),
        ...(pos.includes('right-0') ? { right: -strokeOut } : null),
      } : null;
      const cornerDot = (
        corner: 'tl' | 'tr' | 'bl' | 'br',
        pos: string, tx: string, cur: string,
      ) => (
        <div
          key={corner}
          className={`absolute ${pos} ${cur} z-50 pointer-events-auto touch-none`}
          style={{ width: uiPx(14), height: uiPx(14), transform: tx, ...outBy(pos) }}
          onPointerDown={(e) => handleScalePointerDown(e, corner)}
          onPointerMove={handleScalePointerMove}
          onPointerUp={handleScalePointerUp}
          onPointerCancel={handleScalePointerUp}
          title="縮放"
        >
          {grabPad(corner, frameRect.width * kNow, frameRect.height * kNow)}
          <div
            className="absolute rounded-full bg-white"
            style={{
              left: uiPx(1.4), top: uiPx(1.4),
              right: uiPx(1.4), bottom: uiPx(1.4),
              boxShadow: `0 ${uiPx(2)} ${uiPx(5)} rgba(0,0,0,0.5)`,
            }}
          />
        </div>
      );
      /* 選了形狀的照片：整組外框（白框＋四顆角球）縮到形狀真正佔的那一塊。
         形狀是「短邊的正方形、擺正中央」，所以這個框跟原本的框是**同心**的 ——
         角球縮放那一套是以中心與半寬半高在算的，中心沒變、只有半寬半高變小，
         所以拉角落的手感與結果完全不會跑掉（見 handleScalePointerDown）。 */
      const chromeBox = (() => {
        if (!isPhoto || !isImgShaped((image as any).imgShape)) return null;
        const b = imgShapeBox(image.width, image.height);
        return {
          left: `${r3((b.x / image.width) * 100)}%`,
          top: `${r3((b.y / image.height) * 100)}%`,
          width: `${r3((b.s / image.width) * 100)}%`,
          height: `${r3((b.s / image.height) * 100)}%`,
        };
      })();
      /* 進到「選中形狀」：方框與四顆角球都收起來，改成沿著形狀描一圈。
         那個正方形跟圖片框同心，所以直接畫在 chromeBox 這一格裡就對齊了。 */
      const shapeOutline = shapeSelected && isImgShaped((image as any).imgShape) ? (() => {
        /* chromeBox 已經把這一層縮到「形狀那個正方形」了，所以 viewBox 就用 b.s，
           路徑再照 imgShapeXform 平移過去 —— 跟畫在畫布上的那一份完全對齊。 */
        const t = imgShapeXform((image as any).imgShape, image.width, image.height);
        const d = shapePathD((image as any).imgShape, t.S, t.S);
        return (
          <svg
            className="absolute inset-0 pointer-events-none z-30"
            viewBox={`${r3(t.b.x - t.tx)} ${r3(t.b.y - t.ty)} ${r3(t.b.s)} ${r3(t.b.s)}`}
            preserveAspectRatio="none"
            style={{ overflow: 'visible', filter: `drop-shadow(0 0 ${uiPx(2)} rgba(0,0,0,0.28))` }}
            aria-hidden
          >
            <path
              d={d} fill="none" stroke="#ffffff"
              /* 線寬與虛線節奏跟創意拼圖那條一致；除掉預覽倍率與物件縮放，
                 放大之後線才不會跟著變粗。viewBox 的單位＝未縮放的內容單位。 */
              style={{ strokeWidth: uiPx(1.05 / (image.scale || 1)) }}
              vectorEffect="none"
            />
          </svg>
        );
      })() : null;
      return (
      <div
        className={`${chromeBox ? 'absolute pointer-events-none' : 'absolute inset-0 pointer-events-none'} ${showChrome ? '' : 'vis-off'}`}
        style={{
          ...(chromeBox || null),
          opacity: showChrome ? 1 : 0,
          /* 這是固定螢幕像素的操作 UI，不能先升成小型點陣合成層再讓外層
             預覽放大；否則高倍率時框、圓點、圖示與文字都會一起模糊。
             保留一般繪製，瀏覽器會在最終倍率重新光柵化 SVG 與文字。 */
        }}
      >
        {shapeOutline ? shapeOutline : isPhoto ? (
          /* Active border matching layout style（深色那一圈是往外畫的，跟原本一樣） */
          <svg
            data-classic-selection-frame={image.id}
            className="absolute pointer-events-none z-30"
            style={{
              /* 有描邊時框要把描邊一起框進去（描邊往外長「粗細＋間距」），拖描邊滑桿時跟著即時變大變小 */
              left: -strokeOut, top: -strokeOut, width: `calc(100% + ${2 * strokeOut}px)`, height: `calc(100% + ${2 * strokeOut}px)`,
              overflow: 'visible', filter: `drop-shadow(0 0 ${uiPx(2)} rgba(0,0,0,0.28))`,
            }}
            aria-hidden
          >
            {/* 框線整條畫在照片外面、內緣貼著照片的邊（data-frame-hug，見 utils/selectionFrame）。
                以前是 CSS 邊框：系統會把粗細往下取整，少掉的那一個像素就是框跟照片之間的縫 */}
            <rect x="0" y="0" width="100%" height="100%" fill="none" stroke="rgba(255,255,255,.95)" data-frame-hug
              style={{ strokeWidth: `calc(var(--layout-grid-stroke, 1px) * ${crispStroke(0.75)})` }}
              ref={el => snapFrame(el)} data-frame-snap={axisAligned(image.rotation) ? 'on' : 'off'} />
          </svg>
        ) : (
          /* 虛線框：數值跟創意拼圖那條 strokeRect 一模一樣（1.6px 寬、6.7/6.7 的節奏）。
             除掉預覽的倍率 k —— 放大預覽時框不會跟著變粗，跟那邊的 uiPx 同一個道理。
             線是畫在邊界上的（一半長在外面），所以要 overflow: visible。 */
          <svg
            data-classic-selection-frame={image.id}
            className="absolute pointer-events-none z-30"
            style={{
              left: frameRect.left, top: frameRect.top,
              width: frameRect.width, height: frameRect.height,
              overflow: 'visible',
              filter: `drop-shadow(0 0 ${uiPx(2)} rgba(0,0,0,0.28))`,
            }}
            aria-hidden
          >
            <rect
              x="0" y="0" width="100%" height="100%"
              fill="none" stroke="#ffffff"
              style={{ strokeWidth: `calc(var(--layout-grid-stroke, 1px) * ${crispStroke(image.sym ? 0.5 : image.shape === 'line' ? 0.55 : image.shape ? 1.05 : 0.75)})` }}
              ref={el => snapFrame(el)} data-frame-snap={axisAligned(image.rotation) ? 'on' : 'off'}
              /* 拍立得：選取框是虛線（跟圖案的選取框同款） */
              {...(image.shape === 'frame-polaroid' ? { 'data-frame-w': frameRect.width, 'data-frame-h': frameRect.height, strokeDasharray: frameDash(frameRect.width * kNow, frameRect.height * kNow, 4, 1 / kNow) } : null)}
            />
          </svg>
        )}

        {/* Four Corner scale dots（只有圖片才有；選中形狀時整組收起來） */}
        {isPhoto && !shapeOutline && cornerDot('tl', 'top-0 left-0', 'translate(-50%, -50%)', 'cursor-nwse-resize')}
        {isPhoto && !shapeOutline && cornerDot('tr', 'top-0 right-0', 'translate(50%, -50%)', 'cursor-nesw-resize')}
        {isPhoto && !shapeOutline && cornerDot('bl', 'bottom-0 left-0', 'translate(-50%, 50%)', 'cursor-nesw-resize')}
        {isPhoto && !shapeOutline && cornerDot('br', 'bottom-0 right-0', 'translate(50%, 50%)', 'cursor-nwse-resize')}

        {((image.shape
          ? shapeSupportsStretch(image.shape, image.shapeFilled, image.holeType)
          : image.text === undefined || !image.sym)
          && !image.isVideo && !shapeOutline) && ([
          ['t', 'top-0 left-1/2', 'translate(-50%, -50%)', 'w-6 h-2 cursor-ns-resize'],
          ['r', 'right-0 top-1/2', 'translate(50%, -50%)', 'w-2 h-6 cursor-ew-resize'],
          ['b', 'bottom-0 left-1/2', 'translate(-50%, 50%)', 'w-6 h-2 cursor-ns-resize'],
          ['l', 'left-0 top-1/2', 'translate(-50%, -50%)', 'w-2 h-6 cursor-ew-resize'],
        ] as const).filter(([side]) => !WAVE_LIKE_KINDS.has(image.shape as string) || side === 'l' || side === 'r').map(([side, pos, tx, size]) => {
          // 圖形的選取框依可見墨水縮過，控制點也必須使用同一個 frameRect，
          // 才會確實落在四邊中央而不是停在物件原始方框上。
          const preciseHandle = !!image.shape || (image.text !== undefined && !image.sym);
          const shapeHandleStyle = preciseHandle ? {
            left: side === 'l' ? frameRect.left : side === 'r' ? frameRect.left + frameRect.width : frameRect.left + frameRect.width / 2,
            top: side === 't' ? frameRect.top : side === 'b' ? frameRect.top + frameRect.height : frameRect.top + frameRect.height / 2,
          } : undefined;
          // 圖形四邊已經直接給「框線上的中心座標」，四個方向都只需把
          // 觸控盒自身的中心搬回該座標。舊的右／下 +50% 是搭配 right/bottom
          // 定位使用的，留在精確座標模式會多推出半個觸控盒。
          const handleTransform = preciseHandle ? 'translate(-50%, -50%)' : tx;
          const horizontalHandle = side === 't' || side === 'b';
          return (
          <div key={side} data-stretch-handle className={`absolute ${preciseHandle ? '' : pos} z-50 pointer-events-auto touch-none flex items-center justify-center`}
            style={{
              width: uiPx(horizontalHandle ? 24 : 8),
              height: uiPx(horizontalHandle ? 8 : 24),
              transform: handleTransform,
              ...(preciseHandle ? null : outBy(pos)),
              ...shapeHandleStyle,
            }} onPointerDown={(e) => handleStretchPointerDown(e, side)}
            onPointerMove={handleStretchPointerMove} onPointerUp={handleStretchPointerUp} onPointerCancel={handleStretchPointerUp}>
            {grabPad(side, frameRect.width * kNow, frameRect.height * kNow)}
            {/* 四邊擠壓的控制點：順著那一邊的細長小長條（四個角的圓點是縮放，一看就分得出來） */}
            <span className="rounded-full block bg-white" data-stretch-bar={side} style={{
              width: uiPx(horizontalHandle ? stretchBarLong(frameRect.width * kNow) : STRETCH_BAR.thick), height: uiPx(horizontalHandle ? STRETCH_BAR.thick : stretchBarLong(frameRect.height * kNow)),
              boxShadow: `0 ${uiPx(1)} ${uiPx(3)} rgba(0,0,0,0.5)`,
            }} />
          </div>
          );
        })}

      </div>
      );
    })()}
    </div>
    </>
  );



  return (
    <>
    {/* 一般圖形直接由 wrapper 裡的 SVG 畫向量輪廓。先畫成獨立 Canvas 再讓
        整頁縮放，會讓 WebKit 對 Canvas 的右／下邊界各自重採樣，形成使用者
        看到的抖動。hole 圖案仍需專用 Canvas；文字／符號維持既有穩定路徑。 */}
    {/* 只有借用圖片型圖案仍需要跨層工作區；文字與符號已放回自己的 wrapper，
        和圖形／照片一起接受同一個頁面矩陣，不再各自在 Portal 中取整。 */}
    <div
      ref={imageRef}
      data-floating-id={image.id}
      data-classic-scene-hit={scene && isSceneInk ? '1' : undefined}
      className="floating-image-wrapper group/floating"
      style={{
        ...wrapGeo,
        // 排序時看得到的向量線條用場景共用的頁面矩陣。一般編輯的點擊範圍在排序結束前不作用；先藏起來，
        // 頁面移動時才不必重建每個向量的編輯器
        visibility: scene && sortPage && isCanvasVector ? 'hidden' : undefined,
        ...(sortPage?.clipContents ? { clipPath: (() => {
          const rad = -image.rotation * Math.PI / 180;
          const cx = image.x + image.width / 2, cy = image.y + image.height / 2;
          const localScale = stableVectorTransform ? image.scale : poseK;
          const w = stableVectorTransform ? image.width : sW;
          const h = stableVectorTransform ? image.height : sH;
          const left = sortPage.clipLeft, right = left + sortPage.totalWidth;
          const halfX = (Math.abs(Math.cos(rad)) * boxW + Math.abs(Math.sin(rad)) * boxH) / 2;
          const halfY = (Math.abs(Math.sin(rad)) * boxW + Math.abs(Math.cos(rad)) * boxH) / 2;
          // 同一條對齊的圖片邊緣不要用重疊的裁切多邊形再反鋸齒一次，會露出一條細細的頁面背景
          if (cx - halfX >= left - .000001 && cx + halfX <= right + .000001
            && cy - halfY >= -.000001 && cy + halfY <= sortPage.height + .000001) return undefined;
          return `polygon(${[[left, 0], [right, 0], [right, sortPage.height], [left, sortPage.height]].map(([x, y]) => {
            const dx = x - cx, dy = y - cy;
            return `${(dx * Math.cos(rad) - dy * Math.sin(rad)) / localScale + w / 2}px ${(dx * Math.sin(rad) + dy * Math.cos(rad)) / localScale + h / 2}px`;
          }).join(',')})`;
        })() } : {}),
        // 要疊在選取時出現的透明拖曳層（z-40）之上，直接碰圖片才拖得動
        // 一般圖片用偶數層，佈局用奇數層，兩者才能互相穿插
        // 被拖的那一頁整組（頁面 900、上面的東西 1000+）要蓋過其他頁
        zIndex: (dragShift?.live ? 450100 : 60) + stackIndex * 2,
        touchAction: touchMode,
        opacity: (isCanvasVector ? 1 : (image.opacity ?? 100) / 100) * (motionFrame?.a ?? 1),
        /* 照片由共用場景畫的時候，混合掛在場景那一層（這一層只負責點擊） */
        mixBlendMode: blend && !(isSceneInk && scene) ? blend : undefined,
        /* 照片可以預先升成移動用合成層；Canvas／SVG 圖形則必須和頁面留在
           同一個 paint surface。否則 iOS 會讓小圖形的獨立貼圖與頁面在不同
           實體像素上取整，預覽捏合時就會上下或左右跳一格。 */
        /* 不把照片／影片預先凍結成低解析 compositor 貼圖。頁面縮放期間讓它
           和頁面一起重新取樣，縮小後也不會沿用手勢開始時的模糊快照。 */
        willChange: undefined,
        backfaceVisibility: undefined,
      }}
      onTouchStart={motionPickOnly ? undefined : onSwapTouchStart}
      onTouchMove={motionPickOnly ? undefined : onSwapTouchMove}
      onTouchEnd={motionPickOnly ? undefined : onSwapTouchEnd}
      onTouchCancel={motionPickOnly ? undefined : onSwapTouchEnd}
    >
      {shadow && !(isSceneInk && scene) && (
        <canvas ref={shadowCanvasRef} data-photo-shadow={image.id} style={{
          position: 'absolute', pointerEvents: 'none', opacity: shadow.alpha, visibility: plainImageWave ? 'hidden' : undefined,
          left: -shadowExt - shadow.pad + shadow.dx, top: -shadowExt - shadow.pad + shadow.dy,
          width: sW + (shadowExt + shadow.pad) * 2, height: sH + (shadowExt + shadow.pad) * 2,
        }} />
      )}
      {image.text !== undefined && isTextEditing ? (
        <div
          ref={textRef}
          style={{
            /* ── 縮放時的上下抖動：跟創意拼圖用同一套做法 ──────────────────
               創意拼圖的文字是畫在 canvas 上的：字級直接乘上倍率
               （ctx.font = size × s）、textBaseline = 'middle'、畫在 (0,0)。
               關鍵是 canvas 的字形度量是「連續的浮點數」，字就永遠對稱掛在
               中心點上，倍率再怎麼變都不會跳。

               DOM 這邊做不到同一件事：字級一變，瀏覽器就要重排一次行盒，而
               ascent／descent 是「每個字級各自取整」出來的，行盒高度卻是
               字級 × 1.12 連續變化 —— 兩者相減出來的半行距（half-leading）
               就是一條鋸齒，字因此一路往下爬、然後彈回去。上一版把這一層改掛
               在框心，只解掉了「框」那一半，字形度量取整這一半還在。

               所以改成跟 canvas 完全同構的做法：這一層永遠用「一倍大」的字級
               排版（度量從頭到尾只算一次、不會重新取整），縮放交給 transform
               的 scale 去做 —— 等同 canvas 連續縮放字形輪廓。
               字級、字距、描邊、發光在這裡一律用原值，倍率統一由 scale 帶。 */
            position: 'absolute', left: '50%', top: '50%',
            transform: isTextEditing ? `translate3d(-50%, -50%, 0) scale(${textRenderScale})` : 'none',
            transformOrigin: 'center center',
            /* 縮放時的殘影：這一層只有 transform 在變，可是它裡面是**文字**
               （還可能帶 text-shadow 的發光），瀏覽器把它當一般內容重畫時，
               上一格畫過的地方不一定會被清乾淨 —— 在手機上看起來就是一路
               留下一串愈來愈小的殘影。把它升成自己的合成層（translateZ ＋
               will-change），縮放就只是「把同一張貼圖拉大縮小」，
               不會再有沒清掉的舊像素。 */
            willChange: 'transform',
            backfaceVisibility: 'hidden',
            WebkitBackfaceVisibility: 'hidden',
            // 內容盒、字級和字距永遠維持一倍；只變上面的 transform，瀏覽器便不會
            // 每一幀重新計算字體 ascent/descent，文字與符號中心也不會跳動。
            width: `${image.width * (isTextEditing ? textMetricScale : 1)}px`, height: `${image.height * (isTextEditing ? textMetricScale : 1)}px`,
            pointerEvents: 'none',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontFamily: fontStack(image.fontFamily),
            fontSize: `${(image.fontSize || 40) * (isTextEditing ? textMetricScale : 1)}px`,
            lineHeight: image.lineHeight ?? TEXT_LINE_HEIGHT,
            fontWeight: image.bold ? 700 : 400,
            fontStyle: image.italic ? 'italic' : 'normal',
            // 倍率由外層的 scale 帶，這裡一律用原值（見上面的說明）
            letterSpacing: `${(image.letterSpacing || 0) * (isTextEditing ? textMetricScale : 1)}px`,
            color: image.color || '#FFFFFF',
            // 只有使用者自己按的換行才換行，不自動斷行
            whiteSpace: 'pre',
            wordBreak: 'normal',
            overflowWrap: 'normal',
            textAlign: image.textAlign || 'center', writingMode: image.vertical ? 'vertical-rl' : undefined,
            // 描邊：只描字的外圍輪廓。-webkit-text-stroke 是沿著輪廓中線描，
            // 一半會吃進字身，看起來像每一筆都被描了一圈。改成 paint-order
            // 把描邊畫在填色「下面」、寬度加倍 —— 字身蓋住內半邊，
            // 剩下的就是純外描邊。
            WebkitTextStrokeWidth: image.strokeWidth ? `${image.strokeWidth * 2 * (isTextEditing ? textMetricScale : 1)}px` : undefined,
            WebkitTextStrokeColor: image.strokeWidth ? (image.strokeColor || '#000000') : undefined,
            // 沒有描邊時不要留著 paint-order。
            paintOrder: image.strokeWidth ? 'stroke fill' : undefined,
            /* 發光不畫在這一層。text-shadow 的輪廓是「填色＋描邊」合起來的形狀，
               所以一旦加了描邊，光就沿著描邊的外緣散開 —— 看起來就是描邊突然
               變粗一大圈。匯出那邊是「先用填色的形狀畫光、再畫描邊、最後填色」，
               兩邊對不起來。改成下面另外疊一層只有光的文字，跟匯出同一套順序。 */
            textShadow: 'none',
            boxSizing: 'border-box',
            /* 非編輯狀態由上面的 Canvas 顯示；這層只保留量測與 textarea。 */
            opacity: isTextEditing ? 1 : 0,
          }}
        >
          {/* 發光層：疊在主層底下，只負責發光。發光跟描邊是兩件獨立的事 ——
              這一層把描邊明確歸零（-webkit-text-stroke 會從外層繼承下來，
              不歸零的話這一層也會被描到），所以光永遠只從「字身本來的輪廓」
              散出去，描邊粗細完全不參與計算：只調發光跟同時開描邊，看到的
              光一模一樣。

              用 text-shadow、而且只用「一層」，是刻意的：
              ① text-shadow 是文字墨跡的一部分，不會建立合成層、不會有
                 filter 的濾鏡區域，所以不會在光暈外圍被裁出一條硬邊；
              ② 疊多層會讓字緣的抗鋸齒像素重複合成（0.5 疊三次變 0.875），
                 在柔和的光暈上就浮出一圈明顯的分割線。
              三段模糊半徑寫在同一個 text-shadow 裡，濃度跟原本一樣，
              但整層只畫一次，邊緣乾淨。 */}
          {!!image.glow && (
            <span
              aria-hidden
              style={{
                position: 'absolute', left: 0, top: 0, right: 0, bottom: 0,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                pointerEvents: 'none', whiteSpace: 'pre', textAlign: image.textAlign || 'center', writingMode: image.vertical ? 'vertical-rl' : undefined,
                color: image.color || '#FFFFFF',
                // 這一層絕對不描邊，光才不會算到描邊的部分
                WebkitTextStrokeWidth: 0,
                paintOrder: 'normal',
                textShadow: [1, 2, 3]
                  .map(k => `0 0 ${(image.glow! / 20) * 14 * k * textMetricScale}px ${image.glowColor || '#FFFFFF'}`)
                  .join(', '),
                // 跟圖形的發光同一個理由：光長在框外面，不自己一層就會拖出殘影
                willChange: 'transform',
                visibility: isTextEditing ? 'hidden' : undefined,
              }}
            >
              {image.text}
            </span>
          )}

          <span
            ref={textInnerRef}
            style={{
              display: 'inline-block',
              // 主層要蓋在發光層上面
              position: 'relative', zIndex: 1,
              // width: max-content 才能不受外框寬度限制地量到真正需要的寬度，
              // 否則框被縮到上一次的寬度之後，文字就會一直卡在那個寬度換行
              width: 'max-content',
              // 外層是 flex，不擋住收縮的話這個 span 會被壓回外框寬度而提早換行
              flexShrink: 0,
              // 不設寬度上限：文字只在使用者自己換行的地方斷，
              // 有上限的話 pre 會直接被裁掉而不是換行。
              whiteSpace: 'pre',
              /* 打字時字也由這一層顯示（真正收鍵盤的輸入框是看不見的），
                 插入點用自己畫的游標標出來。 */
            }}
          >
            {isTextEditing ? (() => {
              const text = image.text || '', at = Math.max(0, Math.min(text.length, textCaret ?? text.length));
              return <>{text.slice(0, at)}<span aria-hidden className="abai-text-caret" style={{
                display: 'inline-block', width: 0, height: '1.05em', verticalAlign: '-0.15em',
                borderLeft: `${2 / Math.max(0.0001, textRenderScale)}px solid #FFFFFF`, marginRight: `${-2 / Math.max(0.0001, textRenderScale)}px`,
                animation: 'abai-caret-blink 1s steps(1) infinite',
              }} />{text.slice(at)}<style>{'@keyframes abai-caret-blink{0%,55%{opacity:1}56%,100%{opacity:0}}'}</style></>;
            })() : image.text}
          </span>

          {/* 量測專用：永遠 1 倍大、不參與版面，框的寬高只看它 */}
          <span
            ref={textMeasureRef}
            aria-hidden
            style={{
              position: 'absolute', left: 0, top: 0,
              visibility: 'hidden', pointerEvents: 'none',
              display: 'inline-block', width: 'max-content',
              whiteSpace: 'pre', wordBreak: 'normal', overflowWrap: 'normal',
              fontFamily: fontStack(image.fontFamily),
              fontSize: `${image.fontSize || 40}px`,
              fontWeight: image.bold ? 700 : 400,
              fontStyle: image.italic ? 'italic' : 'normal',
              letterSpacing: `${image.letterSpacing || 0}px`,
              lineHeight: image.lineHeight ?? TEXT_LINE_HEIGHT,
            }}
          >
            {/* 內容是空的（剛點進去打字、預設字被清掉）就拿預設那四個字來量，
                框才會維持原本的大小，等真的打了字再照打的內容量。
                符號則是拿自己那顆來量。 */}
            {image.text === '' ? (image.sym || TEXT_PLACEHOLDER) : image.text}
          </span>

          {/* 直接在畫布上打字：疊一層一模一樣排版的 textarea，
              原生鍵盤與游標都交給它，內容仍然即時寫回圖層 */}
          {isTextEditing && createPortal(
            <textarea
              ref={textAreaRef}
              value={image.text}
              // 關掉軟換行，打字時看到的斷行才跟收工後一樣
              wrap="off"
              onChange={e => { onChange({ text: e.target.value }); syncTextCaret(e.currentTarget); }}
              onSelect={e => syncTextCaret(e.currentTarget)}
              onKeyUp={e => syncTextCaret(e.currentTarget)}
              onBlur={e => {
                /* 剛打開的那一瞬間被搶走焦點的，是同一下手勢補送的滑鼠事件，
                   不是使用者真的點去別的地方 —— 把焦點搶回來就好。 */
                if (performance.now() - textOpenAt.current < 500) {
                  const el = e.currentTarget;
                  requestAnimationFrame(() => { try { el.focus({ preventScroll: true }); } catch {} });
                  return;
                }
                onTextEditEnd?.();
              }}
              onPointerDown={e => e.stopPropagation()}
              // 單指是在編輯文字，不要被畫布搶走；兩指則讓畫布接手，
              // 這樣打字中也還能直接縮放／旋轉
              onTouchStart={e => { if (e.touches.length < 2) e.stopPropagation(); }}
              onTouchMove={e => { if (e.touches.length < 2) e.stopPropagation(); }}
              /* 看不見的小輸入框，固定在畫面頂端（鍵盤永遠蓋不到）：字再大、打得
                 再長，iOS 都不必捲動畫面去追游標，整個介面不再隨按鍵抖動、視角也
                 留在原地。字與游標由上面那一層照原樣顯示。16px 避免 iOS 自動放大。 */
              style={{
                position: 'fixed', left: 0, top: 'calc(env(safe-area-inset-top, 0px) + 4px)',
                width: 2, height: 2, opacity: 0, fontSize: 16, margin: 0, padding: 0,
                border: 'none', outline: 'none', resize: 'none', overflow: 'hidden',
                background: 'transparent', color: 'transparent', caretColor: 'transparent',
                whiteSpace: 'pre', zIndex: 45,
              }}
            />,
            document.body,
          )}
        </div>
      ) : isSceneInk && scene ? null : needsShapeCanvas ? (<>
        {/* 圓角、羽化、發光先完成同一張來源，再進行波浪形變。 */}
        <canvas
          ref={shapeCanvasRef}
          style={{
            visibility: plainImageWave ? 'hidden' : undefined,
            position: 'absolute',
            left: `${-glowPad}px`,
            top: `${-glowPad}px`,
            /* 版面尺寸要對齊實體像素格線。
               內部畫布是 round((boxW+2pad)×dpr) 個像素，但 CSS 這裡本來寫的是
               沒有捨入的浮點寬高 —— 兩者對不上時瀏覽器會用非整數倍率重取樣，
               最外面那一列就跟外面的透明混在一起，縮放的過程中沿路留下一條
               忽隱忽現的細線。改成用「同一個捨入結果 ÷ dpr」，倍率剛好是 1:1。 */
            width: `${snapPx(sW + glowPad * 2)}px`,
            height: `${snapPx(sH + glowPad * 2)}px`,
            pointerEvents: 'none',
          }}
        />
        <div ref={fxHostRef} style={{ visibility: plainImageWave ? 'hidden' : undefined, position: 'absolute', left: `${-glowPad}px`, top: `${-glowPad}px`,
          width: `${snapPx(sW + glowPad * 2)}px`, height: `${snapPx(sH + glowPad * 2)}px`, pointerEvents: 'none' }} />
        {plainImageWave && <canvas ref={waveImageCanvasRef} data-classic-wave-canvas={image.id} style={{ position: 'absolute', left: -waveGlowPad, top: -waveImagePad, width: boxW + waveGlowPad * 2, height: boxH + waveImagePad * 2, pointerEvents: 'none' }} />}
        </>
      ) : plainImageWave ? (
        <canvas
          ref={waveImageCanvasRef}
          data-classic-wave-canvas={image.id}
          style={{
            position: 'absolute', left: -waveGlowPad, top: `${-waveImagePad}px`,
            width: boxW + waveGlowPad * 2, height: `${boxH + waveImagePad * 2}px`,
            pointerEvents: 'none',
          }}
        />
      ) : image.isVideo ? (
        /* 影片一律走這一層。
           沒套濾鏡時它就是原本那個 <video>（原生解析度、完全不佔主執行緒，
           這條路本來就沒問題）；套了濾鏡就多掛一張 GPU 畫布蓋在上面，
           **版面與變換兩者共用同一份**，所以套不套濾鏡都不會跑位。 */
        (() => { const vs = videoPlain ? videoSeamStyle(image, false, previewZoom()) : videoSeamStyle(image, true); return (
        <div style={vs.outer}><div style={vs.inner}>
        <VideoLayer
          image={image}
          boxW={videoPlain ? image.width * image.scale : image.width}
          boxH={videoPlain ? image.height * image.scale : image.height}
          videoRef={glVideoRef}
          onReady={() => setVidReady(true)}
          hidden={glLive}
          glCanvas={videoWantsGl ? glCanvas : null}
          onPage={videoPlain ? 1 : image.scale}
          paused={videoPaused}
        />
        </div></div>
        ); })()
      ) : (
        <img
          src={pvSrc}
          alt="floating-item"
          style={{
            /* 邏輯外框與吸附座標仍是精確貼邊；可見點陣只向外多取樣半個
               螢幕像素，再由整張畫布的 overflow 邊界裁回。這能覆蓋 Safari
               在小數 zoom 下把最外一列混成透明色所產生的髮絲白框，且不會
               改變選中框、跨頁範圍或匯出座標。 */
            position: 'absolute',
            inset: 'calc(-1 * var(--preview-inverse-half, 0.5px))',
            width: 'calc(100% + 2 * var(--preview-inverse-half, 0.5px))',
            height: 'calc(100% + 2 * var(--preview-inverse-half, 0.5px))',
            // Tailwind 對 img 設的 max-width:100% 會裁掉多出來的取樣欄，但負的左側位移還在，右邊就會短一截
            maxWidth: 'none',
            objectFit: 'fill', pointerEvents: 'none',
          }}
        />
      )}

      {/* 拖曳來源與拖放目標都只是變暗，不用半透明也不加白框。
          變暗的那一塊要跟圖層現在的形狀一樣 —— 圓角、羽化、愛心、星星…
          都跟著走（不然不管形狀怎麼改，暗下去的永遠是一個方塊）。
          用的是跟影片圖層同一支 shapeParts，所以兩邊不可能長得不一樣。 */}
      {(isSwapTarget || isSwapSource) && !(scene && isScenePhoto) && (
        <div
          data-dim-overlay="1"
          className="absolute inset-0 pointer-events-none z-40"
          style={{
            backgroundColor: isSwapTarget ? 'rgba(0,0,0,0.45)' : 'rgba(0,0,0,0.3)',
            borderRadius: dimShape.cssRadius,
            ...(dimShape.maskUrl ? {
              WebkitMaskImage: `url(${dimShape.maskUrl})`, maskImage: `url(${dimShape.maskUrl})`,
              WebkitMaskSize: '100% 100%', maskSize: '100% 100%',
              WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat',
            } : null),
          }}
        />
      )}

      <div
        className={`absolute inset-0 ${motionPickOnly ? 'cursor-pointer' : 'cursor-move'}`}
        onPointerDown={motionPickOnly ? (e) => { e.stopPropagation(); onSelect(); } : handleBodyPointerDown}
        onPointerMove={motionPickOnly ? undefined : handleBodyPointerMove}
        onPointerUp={motionPickOnly ? undefined : handleBodyPointerUp}
        onPointerCancel={motionPickOnly ? undefined : handleBodyPointerUp}
      />

      {/* 拿不到外框層時就照原本的方式掛在自己身上，行為完全不變 */}
      {!chromeLayer && !image.shape && chrome}
    </div>

      {chromeLayer && (chromeLive || !!motionTargetFlash) && createPortal(
        <div
          data-floating-id={image.id}
          className="floating-image-chrome"
          style={{
            ...chromeWrapGeo,
            /* 這一層只是外框的容器，本身不接手勢：
               只有圓球與工具列自己開 pointer-events，其餘一律穿透下去，
               點在框裡面時仍然是打到底下那個物件（拖曳手感完全不變）。 */
            pointerEvents: 'none',
            /* 外框永遠畫在最上面。頁面容器沒有自成堆疊環境（position: relative、
               z-index: auto），所以裡面那些 60～1000+ 的圖層是跟這一層平起平坐地
               比大小的 —— 要壓過它們就得比最大的那個還高。 */
            zIndex: 100000 + stackIndex * 2,
            willChange: CHROME_OWN_LAYER,
          }}
        >
          {/* 動畫頁點到物件：四邊完整的虛線框。畫在這一層才不會被頁面裁掉（以前畫在頁面裡，照片跟頁面一樣寬時左右兩邊就不見了） */}
          {motionTargetFlash && (
            <svg key={`motion-flash-${image.id}-${motionTargetFlash}`} data-motion-target-flash={image.id} className="absolute pointer-events-none"
              style={{ left: uiPx(-3), top: uiPx(-3), width: `calc(100% + ${uiPx(6)})`, height: `calc(100% + ${uiPx(6)})`, overflow: 'visible', /* 白線在白色頁面上也要看得到 */ filter: `drop-shadow(0 0 ${uiPx(1.5)} rgba(0,0,0,.6))`, animation: 'classic-motion-target-flash 850ms ease-out both' }} ref={snapFlash} aria-hidden>
              {/* 四邊各畫一條，每一邊都從整段線開始、整段線結束 → 四個角永遠是一樣的直角，不管物件多大、多斜 */}
              {([['0', '0', '100%', '0', boxW], ['100%', '0', '100%', '100%', boxH], ['100%', '100%', '0', '100%', boxW], ['0', '100%', '0', '0', boxH]] as [string, string, string, string, number][]).map(([x1, y1, x2, y2, len], i) => {
                const n = flashDashes(len * previewK + 6);
                return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} pathLength={n * 9 + 5} strokeDasharray="5 4" stroke="rgba(255,255,255,.95)" strokeLinecap="square" style={{ strokeWidth: `calc(var(--layout-grid-stroke, 1px) * ${crispStroke(1)})` }} />;
              })}
            </svg>
          )}
          {chrome}
        </div>,
        chromeLayer,
      )}
    </>
  );
};

/* 一顆物件移動或調滑桿時，父層的 floatingImages 會每幀換一次陣列；沒有
   memo 的話畫面上每一顆圖形都會重新跑路徑、字形量測與 Canvas 配置準備。
   這正是「只要畫面上有圖形，所有東西都變卡」的共同原因。物件數據採用
   immutable 更新，所以 image 參考沒變就代表該物件完全沒變；函數 props
   僅是父層行內包裝，不應迫使未變化物件重繪。被選取／拖動的物件本身仍會
   正常逐幀更新，切換選擇、圖層、動畫與頁面倍率也都明確列入比較。 */
const sameDragShift = (
  a: FloatingImageComponentProps['dragShift'],
  b: FloatingImageComponentProps['dragShift'],
) => a === b || (!!a && !!b && a.tx === b.tx && a.ty === b.ty && a.s === b.s && a.live === b.live && a.exact === b.exact);

const sameSortSceneShift = (a: FloatingImageComponentProps, b: FloatingImageComponentProps) =>
  !!a.scene && a.scene === b.scene && !!a.sortPage && !!b.sortPage
  && (!!a.image.shape || a.image.text !== undefined)
  && !a.isSelected && !b.isSelected && !a.isTextEditing && !b.isTextEditing
  // 抬起、放下還是會改疊放順序。位置和縮放由 ClassicVectorScene 在每次上層提交時直接從頁面取
  && !!a.dragShift?.live === !!b.dragShift?.live;

const FloatingImageComponent = React.memo(FloatingImageComponentBase, (a, b) =>
  a.image === b.image
  && a.isSelected === b.isSelected
  && a.shapeSelected === b.shapeSelected
  && a.pagesContainerRef === b.pagesContainerRef
  && a.canvasKRef === b.canvasKRef
  && a.canvasScale === b.canvasScale
  && (a.isSelected || b.isSelected ? a.hasActiveGuidelines === b.hasActiveGuidelines : true)
  && a.isSwapTarget === b.isSwapTarget
  && a.isSwapSource === b.isSwapSource
  && a.stackIndex === b.stackIndex
  && a.canLayerUp === b.canLayerUp
  && a.canLayerDown === b.canLayerDown
  && a.toolbarAbove === b.toolbarAbove
  && a.maxTextWidth === b.maxTextWidth
  && a.canvasHeight === b.canvasHeight
  && a.isTextEditing === b.isTextEditing
  && a.hideToolbar === b.hideToolbar
  && a.gestureRendering === b.gestureRendering
  && a.backdropFrozen === b.backdropFrozen
  && a.liveTuning === b.liveTuning
  && a.hideChrome === b.hideChrome
  && a.lutRevision === b.lutRevision
  && a.touchMode === b.touchMode
  && (sameSortSceneShift(a, b) || sameDragShift(a.dragShift, b.dragShift))
  && a.sortPage?.index === b.sortPage?.index
  && a.sortPage?.width === b.sortPage?.width
  && a.sortPage?.height === b.sortPage?.height
  && a.sortPage?.totalWidth === b.sortPage?.totalWidth
  && a.sortPage?.clipLeft === b.sortPage?.clipLeft
  && a.sortPage?.clipContents === b.sortPage?.clipContents
  && a.chromeLayer === b.chromeLayer
  && a.motionFrame === b.motionFrame
  && a.sceneMotionFrame === b.sceneMotionFrame
  && a.motionPickOnly === b.motionPickOnly
  && a.motionTargetFlash === b.motionTargetFlash
  && a.videoPaused === b.videoPaused
);

interface GridLayoutToolProps {
  /** 從歷史紀錄點開來的那一筆的 key。再記一次的時候沿用它＝更新同一筆 */
  histKey?: string | null;
  onHome: () => void;
  onRequestExit?: RequestExit;
  onImportNew?: () => void;
  initialFiles?: File[];
  initialTemplate?: MultiPageTemplate;
  /** 從首頁的歷史紀錄點回來時，把那一份版面餵回來（優先於自動存檔的草稿） */
  initialState?: any;
  /** 濾鏡清單，跟「編輯」用的是同一份 */
  lutList?: { id: string; name: string; url: string }[];
}

/** 從「檔案」一次最多匯入幾個（跟頁數上限一樣）：不設上限，一次選很多大圖會把記憶體用完 */
const MAX_DOCUMENT_IMPORT = 25;

/** 頁面底到工作區底至少要留的高度：間距 15＋按鈕 28＋離工具列 6 */
const PAGE_BTN_ROOM = 49;

/** 分割線停著時對齊到哪幾個實體像素：X0＝最左邊那個、off＝畫布在螢幕上的起點（實體像素）、q＝一個實體像素是幾個畫布像素（場景有超取樣，通常 1.5）。
    線的兩邊還要剛好落在畫布的整數像素上，不然畫布裡先被抗鋸齒成半透明、合成時又混一次，就變成每隔幾格一次的柔邊：
    在最近的幾個實體像素位置裡挑兩種格子都對得上的那個（差不到一個實體像素，看不出位移） */
const seamPixels = (ctx: CanvasRenderingContext2D, m: DOMMatrix, centre: number, k: number, dpr: number, devW: number) => {
  const q = m.a / k / dpr, off = Number(ctx.canvas.dataset.deviceLeft) || 0, cx = off + (m.a * centre + m.e) / q, r0 = Math.round(cx - devW / 2);
  const fits = (X: number) => [X, X + devW].every(v => { const c = (v - off) * q; return Math.abs(c - Math.round(c)) < .02; });
  return { X0: [r0, r0 + 1, r0 - 1].find(fits) ?? r0, off, q };
};

/** 預先建立文字頁用的假文字（只在看不見的地方用一次） */
const WARM_TEXT = { id: 'warm-text', src: '', x: 0, y: 0, width: 200, height: 96, scale: 1, rotation: 0, text: 'Aa', fontFamily: DEFAULT_FONT, fontSize: 20, color: '#1C1C1C', bold: false, italic: false, letterSpacing: 0, strokeColor: '#000000', glow: 0, glowColor: '#FFFFFF' } as unknown as FloatingImage;
/** 工作區往上多伸多少：標題列 56 點＋狀態列 */
const CROSS_TOP_LIFT = '(56px + env(safe-area-inset-top, 0px))';
export const GridLayoutTool: React.FC<GridLayoutToolProps> = ({ histKey, onHome, onRequestExit, onImportNew, initialFiles, initialTemplate, initialState, lutList = [] }) => {
  useEffect(() => () => shrinkSeamShared(), []);   // 12/15：離開工具時共用無縫 GPU 畫布縮回（不然一直佔 15MB）
  useEffect(() => () => releasePreviewVideos(), []);
  useKeyboardRecovery();
  /* 拍立得裡的照片：選中拍立得後再點一下照片窗口 → 選中照片（見 PolaPhotoLayer） */
  const [polaPhotoId, setPolaPhotoId] = useState<string | null>(null);
  // 拍立得裡的照片是非同步載入的：載好時重畫一次（重開草稿、從歷史紀錄打開時）
  const [, setFramePhotoTick] = useState(0);
  useEffect(() => onFramePhotoReady(() => setFramePhotoTick(t => t + 1)), []);
  // 離開跨頁拼圖：預覽用的原圖與卡片縮圖快取當場放掉（見 releaseGridPreviewCaches）
  useLayoutEffect(() => { reopenGridPreviews(); }, []);
  useEffect(() => () => { releaseGridPreviewCaches(true); trimBackdropMasks(); }, []);   // 玻璃、馬賽克用的顯示卡貼圖也縮掉（實機量到回主頁後還佔 49MB；創意拼圖本來就有做）
  /* 12/13 實機：回主頁後浮動照片的 <img>（一張 24MB）已經離開畫面卻還解開著（React 還拿著舊節點）。
     卸載前（節點還在畫面上、找得到）先把它們的 src 拿掉，當場放掉像素 */
  useLayoutEffect(() => () => {
    for (const im of Array.from(document.querySelectorAll('[data-floating-id] img, [data-cell-id] img, [data-grid-preview-viewport] img')) as HTMLImageElement[]) im.removeAttribute('src');
  }, []);
  /* 這一次匯入的照片／影片各自開了一個 blob 網址（指向原檔）。以前沒有人回收：
     每進出一次就多留一份原檔在記憶體裡，進出幾次 App 就可能被系統砍掉重開。
     離開時統一回收。存檔、寫歷史紀錄都在離開「之前」就做完了（見 handleLeave 的 await），
     這裡再多等 10 秒，讓任何還在收尾的非同步工作先用完 */
  const sessionUrlsRef = useRef<Set<string>>(new Set());
  const ownUrl = (u: string) => { sessionUrlsRef.current.add(u); return u; };
  useEffect(() => () => {
    const urls = [...sessionUrlsRef.current]; sessionUrlsRef.current.clear();
    if (urls.length) window.setTimeout(() => { for (const u of urls) { try { URL.revokeObjectURL(u); } catch { /* 已經收過 */ } } }, 10000);
  }, []);
  const openedFromDraftRef = useRef(!initialState && !(initialFiles && initialFiles.length) && hasDraft());
  /** 一頁上可以放多個佈局，每個佈局都是一個獨立物件（跟一般圖片一樣）。 */
  interface LayoutItem {
    id: string;
    templateIndex: number;
    images: ImageCell[];
    /** 佈局在頁面上的位移與縮放。新增時預設剛好填滿整頁。 */
    t: { x: number; y: number; scale: number; rot?: number };
    /** 圖層堆疊位置：0 = 在所有一般圖片下方，N = 在全部上方。 */
    z: number;
    /** 這個佈局自己的長寬比；舊檔案缺值時在改整頁比例前固定。 */
    ratio?: string;
    /** 這個佈局自己的比例是不是橫過來 */
    landscape?: boolean;
    /** 間距與圓角都是各佈局自己的設定，調整不會影響之後新增的佈局。 */
    gap: number;
    radius: number;
    seamless?: boolean;
    seamlessAmount?: number;
    overlaySize?: number;
    /** 動畫：整組佈局當成一張圖片（進場／常駐，跟圖片同一套） */
    mo?: Partial<ObjectMotionConfig>;
  }

  interface PageConfig {
    id: string;
    bgColor: string;
    layouts: LayoutItem[];
    /** 這一頁的背景紋理。沒設過就是「無」，所以舊作品讀回來也不會有東西冒出來 */
    pattern?: PatternOpts;
    /** 每頁自己的動畫循環停留秒數。 */
    motionHold?: number;
  }
  /** 讀某一頁的紋理設定（沒設過就給預設值） */
  const patternMemo = useMemo(() => new WeakMap<object, { bg: string; v: PatternOpts }>(), []);
  /* 紋理顏色跟著這一頁的底色走（見 utils/texColor）：沒手動挑過就自動算；
     舊作品存的顏色不是預設值的，當作挑過，不會被改 */
  const pagePattern = (p?: { pattern?: PatternOpts; bgColor?: string }): PatternOpts => {
    const o: any = p?.pattern || PATTERN_NONE;
    const bg = p?.bgColor || '#ffffff';
    const hit = patternMemo.get(o); if (hit && hit.bg === bg) return hit.v;   // 同一份設定回傳同一個物件，畫面不用重畫
    const dotAuto = o.dotAuto ?? (!o.color || o.color.toUpperCase() === '#A8DDE6');
    const stripeAuto = o.stripeAuto ?? !o.stripeA;
    const v = { ...o, dotAuto, stripeAuto, color: dotAuto ? texDotColorFor(bg) : o.color, stripeA: stripeAuto ? texStripeColorFor(bg) : o.stripeA };
    patternMemo.set(o, { bg, v }); return v;
  };

  /* 格子裡的照片是照 naturalWidth／naturalHeight 的比例畫的：這兩個數字跟照片本身不一致時
     （互換時量圖失敗、舊草稿沒存），照片就被擠扁拉長。每次格子內容變了都對照真正解出來的圖，
     比例不一樣就改正（只改比例，寬不動，裁切位置照舊） */
  const healCellRatio = useRef(0);
  const [pages, setPages] = useState<PageConfig[]>(() => Array.from({ length: initialTemplate?.count ?? 1 }, (_, i) =>
    ({ id: `page-${i + 1}`, bgColor: '#ffffff', layouts: [] })));
  const [activePageIndex, setActivePageIndex] = useState<number>(0);
  const [floatingImages, setFloatingImages] = useState<FloatingImage[]>([]);
  useEffect(() => {
    floatingImages.forEach(item => {
      const pending = pendingVideoPosters.get(item.src);
      if (!item.isVideo || !pending) return;
      pendingVideoPosters.delete(item.src);
      void pending.then(poster => {
        if (poster) setFloatingImages(items => items.map(current =>
          current.isVideo && current.src === item.src ? { ...current, poster } : current));
      });
    });
  }, [floatingImages]);
  const [selectedFloatingId, setSelectedFloatingId] = useState<string | null>(null);
  const [brushStrokes, setBrushStrokes] = useState<ClassicBrushStroke[]>([]);
  const [selectedBrushId, setSelectedBrushId] = useState<string | null>(null);
  const [brushKind, setBrushKind] = useState<ClassicBrushKind>('normal');
  const [brushColor, setBrushColor] = useState('#FFFFFF');
  const [brushWidth, setBrushWidth] = useState(12);
  const [brushHardness, setBrushHardness] = useState(80);
  const [brushEraser, setBrushEraser] = useState(false);
  const [brushSizing, setBrushSizing] = useState(false);
  const brushLiveRef = useRef<{ pointerId: number; stroke: ClassicBrushStroke } | null>(null);
  const [motionPlaying, setMotionPlaying] = useState(true);
  const [motionTime, setMotionTime] = useState(0);
  const [motionRunSeq, setMotionRunSeq] = useState(0);
  const motionClockRef = useRef(0);
  /** 進出動畫頁的溶接：w 0＝靜止、1＝動畫；out＝正在離開（還要再畫幾格動畫才收掉） */
  const motionEaseRef = useRef<{ w: number; out: boolean } | null>(null);
  const [, setMotionEaseTick] = useState(0);
  const vectorScene = useMemo(() => new ClassicVectorScene(), []);
  // 模糊圖形在手停下來之後才糊正確的那張；糊好重畫一次（擠壓中只是拉伸貼圖）
  useEffect(() => setBlurRebuildListener(() => vectorScene.flush()), [vectorScene]);
  // 畫布要用的字體剛下載好（見 primeCanvasFont）：整個場景重畫一次，換掉系統字體頂替的那一格
  useEffect(() => onScreenRevive(({ lost }) => { vectorScene.flush(); if (lost) { classicSpriteEpoch++; setLutRevision(n => n + 1); } }), [vectorScene]);
  useEffect(() => { const f = () => vectorScene.flush(); window.addEventListener('abai-font-ready', f); return () => window.removeEventListener('abai-font-ready', f); }, [vectorScene]);
  const [motionTargetId, setMotionTargetId] = useState<string | null>(null);
  const [motionFlash, setMotionFlash] = useState<{ id: string; nonce: number } | null>(null);
  const motionFlashTimerRef = useRef<number | null>(null);
  /** 手指正在移動任一已選物件；期間統一隱藏選中框與白色藥丸 */
  const [selectionDragging, setSelectionDragging] = useState(false);
  const selectionDraggingRef = useRef(false);
  /* iPhone 的觸控事件頻率可能高於螢幕更新率。把同一畫面幀內的中間狀態全部
     丟棄，只提交最新幾何，避免 React 依序畫出已過期倍率造成縮放往返抖動。 */
  const interactionRafRef = useRef<number | null>(null);
  const interactionPendingRef = useRef<(() => void) | null>(null);
  const flushInteraction = useCallback(() => {
    interactionRafRef.current = null;
    const job = interactionPendingRef.current;
    interactionPendingRef.current = null;
    job?.();
  }, []);
  const queueInteraction = useCallback((job: () => void) => {
    interactionPendingRef.current = job;
    if (interactionRafRef.current == null) interactionRafRef.current = requestAnimationFrame(flushInteraction);
  }, [flushInteraction]);
  const flushInteractionNow = useCallback(() => {
    if (interactionRafRef.current != null) cancelAnimationFrame(interactionRafRef.current);
    flushInteraction();
  }, [flushInteraction]);
  useEffect(() => () => {
    if (interactionRafRef.current != null) cancelAnimationFrame(interactionRafRef.current);
  }, []);
  const [enableSnapping, setEnableSnapping] = useState(true);
  const enableSnappingRef = useRef(true);
  enableSnappingRef.current = enableSnapping;
  /* 手指移動得快的時候不吸附、不亮線，慢下來才吸（見 utils/dragSpeed，跟創意拼圖同一套） */
  useEffect(watchDragSpeed, []);
  const snapNow = () => enableSnappingRef.current && !movingFast();
  const [activeGuidelines, setActiveGuidelinesRaw] = useState<AlignmentGuideline[]>([]);
  /* 拖、縮放物件時每一格都會算一次對齊線，算出來大多跟上一格一樣 —— 一樣就不要設狀態，
     不然整個跨頁拼圖每一格都要重新 render 一次。 */
  const guideKeyRef = useRef('[]');
  const setActiveGuidelines = useCallback((next: AlignmentGuideline[]) => {
    // 關閉對齊時這裡是最後一道保險：即使上一個畫格已排進佇列，也不能
    // 再把舊參考線、震動或吸附狀態提交回畫面。
    const safeNext = enableSnappingRef.current && !(next.length && movingFast()) ? next : [];
    const key = JSON.stringify(safeNext);
    if (key === guideKeyRef.current) return;
    guideKeyRef.current = key;
    setActiveGuidelinesRaw(prev => { snapHaptic(prev.length, safeNext.length); return safeNext; });
  }, []);
  /** 上方那顆三個點的選單 */
  const [moreOpen, setMoreOpen] = useState(false);
  /* 三個點的選單：點畫面上任何其他地方都要收起來。
     選單自己那塊 fixed inset-0 的遮罩不夠用 —— 它被關在頂欄裡面，而頂欄有
     backdrop-blur，帶 backdrop-filter 的祖先會變成 fixed 的「包含塊」，
     所以那片遮罩其實只蓋住頂欄那一條，點畫布是點不到它的。
     改成開著的時候在 document 上聽一次按下：只要不是按在選單自己身上就關掉
     （用捕獲階段，中途有人擋掉冒泡也照樣收得起來）。 */
  const moreWrapRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!moreOpen) return;
    const onDown = (ev: Event) => {
      const el = moreWrapRef.current;
      if (el && ev.target instanceof Node && el.contains(ev.target)) return;
      setMoreOpen(false);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [moreOpen]);
  /** IG 貼文預覽 */
  const [igPreview, setIgPreview] = useState(false);

  const workspacePointerDown = useRef<{ x: number, y: number, time: number, onBlank?: boolean, movesObject?: boolean } | null>(null);
  /** 這個位置是空白嗎（不是圖層、不是格子、也不是佈局） */
  useEffect(watchPress, []);
  /** 這一下真的是「點一下」才可以改變選取（見 utils/tapPress）：選著東西時長按旁邊、拖動它，都不會取消選取 */
  const tapped = () => press.isTap(!!(selectedFloatingId || selectedLayoutId || selectedIndex !== null || selectedBrushId), performance.now());
  const isBlankTarget = (t: Element | null) =>
    !t || (!t.closest('[data-floating-id]') && !t.closest('[data-brush-id]') && !t.closest('[data-cell-id]') && !t.closest('[data-layout-wrapper]'));
  const globalFloatingTouchState = useRef<{
    startX: number;
    startY: number;
    startImgX: number;
    startImgY: number;
    startDist?: number;
    startScale?: number;
    isDragging: boolean;
    isPinching: boolean;
  } | null>(null);

  const getPageRect = (pageIdx: number) => {
    if (!pagesContainerRef.current) return null;
    const activePageEl = document.getElementById(pageIdx === 0 ? "grid-preview-container" : `grid-preview-container-${pageIdx}`);
    if (!activePageEl) {
      return {
        left: 0,
        right: previewW,
        top: 0,
        bottom: previewH,
        centerX: previewW / 2,
        centerY: previewH / 2,
        width: previewW,
        height: previewH,
      };
    }
    const containerRect = pagesContainerRef.current.getBoundingClientRect();
    const pageRect = activePageEl.getBoundingClientRect();

    /* getBoundingClientRect 量到的是「螢幕上的大小」，已經乘過畫布縮放倍率；
       但圖片、文字的 x／y／寬高全都是「未縮放的內容座標」。
       兩邊直接混在一起算，只要使用者縮放過畫布，對齊線就會落在錯的位置、
       吸附也會吸到錯的地方 —— 所以這裡先除回內容座標。 */
    const k = kRef.current || 1;
    const left = (pageRect.left - containerRect.left) / k;
    const top = (pageRect.top - containerRect.top) / k;
    const width = pageRect.width / k;
    const height = pageRect.height / k;
    
    return {
      left,
      top,
      right: left + width,
      bottom: top + height,
      centerX: left + width / 2,
      centerY: top + height / 2,
      width,
      height,
    };
  };

  const getActivePageRect = () => getPageRect(activePageIndex);

  /** 直接以此刻螢幕中央判斷最近頁面，不依賴 onScroll 尚未提交的 state。 */
  const getClosestPageRect = () => {
    const viewport = containerRef.current?.getBoundingClientRect();
    if (!viewport) return getActivePageRect();
    const vx = viewport.left + viewport.width / 2;
    let best: ReturnType<typeof getPageRect> = null;
    let bestDistance = Infinity;
    pages.forEach((_, idx) => {
      const el = document.getElementById(idx === 0 ? 'grid-preview-container' : `grid-preview-container-${idx}`);
      const screen = el?.getBoundingClientRect();
      if (!screen) return;
      const d = Math.abs(screen.left + screen.width / 2 - vx);
      if (d < bestDistance) { bestDistance = d; best = getPageRect(idx); }
    });
    return best || getActivePageRect();
  };

  const getAllPageRects = () => {
    if (!pagesContainerRef.current) return [];
    const containerRect = pagesContainerRef.current.getBoundingClientRect();
    // 同 getPageRect：量到的是螢幕尺寸，要除回內容座標才能跟圖片的 x／y 比
    const k = kRef.current || 1;

    return pages.map((page, pageIdx) => {
      const pageEl = document.getElementById(pageIdx === 0 ? "grid-preview-container" : `grid-preview-container-${pageIdx}`);
      if (!pageEl) {
        const left = pageIdx * (previewW);
        return {
          left,
          top: 0,
          right: left + previewW,
          bottom: previewH,
          centerX: left + previewW / 2,
          centerY: previewH / 2,
          width: previewW,
          height: previewH,
          pageIdx,
        };
      }
      const pageRect = pageEl.getBoundingClientRect();
      const left = (pageRect.left - containerRect.left) / k;
      const top = (pageRect.top - containerRect.top) / k;
      const width = pageRect.width / k;
      const height = pageRect.height / k;
      return {
        left,
        top,
        right: left + width,
        bottom: top + height,
        centerX: left + width / 2,
        centerY: top + height / 2,
        width,
        height,
        pageIdx,
      };
    });
  };

  /**
   * 只回傳「物件目前所在的那一頁」的邊界。
   *
   * 相鄰兩頁中間留了 1px 的分隔（stride = previewW），所以上一頁的右緣和
   * 下一頁的左緣是兩個相差 1px 的獨立吸附點 —— 拖過去時會亮一次、再往前 1px
   * 又亮一次，看起來就像同一條邊觸發了兩次。改成只跟自己這一頁對齊之後，
   * 一條邊就只有一個吸附位置。
   * 中心點不在任何一頁上（例如拖到頁面外的空白處）時退回全部。
   */
  const pageRectsNear = (rects: ReturnType<typeof getAllPageRects>, centerX: number) => {
    const own = rects.filter(r => centerX >= r.left - 0.5 && centerX <= r.right + 0.5);
    return own.length ? own : rects;
  };

  /**
   * 頁與頁之間那條分割線的 x（內容座標）。
   * 物件的「中心」可以對到它 —— 跨頁擺放時要的就是「正好騎在接縫上」。
   */
  const seamXs = () => {
    const rs = getAllPageRects();
    const out: number[] = [];
    for (let i = 0; i < rs.length - 1; i++) out.push((rs[i].right + rs[i + 1].left) / 2);
    return out;
  };

  /**
   * 同一條線只留一份（吸附挑到的那條可能跟下面重新掃出來的重複）。
   * 傳了 centerX 就順便把「橫線只畫在這一頁」的左右範圍補上 ——
   * 水平的對齊線是對齊「這個物件所在的那一頁」，跨到隔壁頁去沒有意義。
   * 直線不限制：它本來就只有一頁那麼寬。
   */
  const dedupeGuidelines = (list: AlignmentGuideline[], centerX?: number) => {
    const pr = centerX == null ? null : (pageRectsNear(getAllPageRects(), centerX)[0] || null);
    const seen = new Set<string>();
    return list.filter(g => {
      const k = `${g.type}|${Math.round(g.coord * 10)}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    }).map(g => (g.type === 'horizontal' && pr && g.x0 == null)
      ? { ...g, x0: pr.left, x1: pr.right }
      : g.type === 'vertical' && centerX != null ? { ...g, cx: centerX > g.coord + .75 ? g.coord + 1 : centerX < g.coord - .75 ? g.coord - 1 : g.coord } : g);   // 只記在哪一邊，拖動時不會每一格都不同
  };

  /**
   * 在指定位置上，列出「現在真的對齊到」的畫布輔助線：
   * 垂直中線、水平中線、以及畫布的四個邊界。
   * 吸附時邊界會刻意外溢 1px 防止次像素縫，所以邊界的容許值放寬一點。
   */
  /** 旋轉之後真正佔的框（外接矩形）。0/180 度就是原本的寬高，90 度會對調。 */
  const rotExtent = (w: number, h: number, rot: number) => {
    const r = ((rot || 0) * Math.PI) / 180;
    const c = Math.abs(Math.cos(r)), sn = Math.abs(Math.sin(r));
    return { bw: w * c + h * sn, bh: w * sn + h * c };
  };

  /** 自由圖片拖動時不可進入圖形圖層的佔用範圍。選中框使用旋轉後的外接矩形，
      與畫面上真正看見的範圍一致；邊緣剛好相貼不算重疊。 */
  const floatingBoundsAt = (f: FloatingImage, x = f.x, y = f.y) => {
    const ext = rotExtent(f.width * (f.scale || 1), f.height * (f.scale || 1), f.rotation || 0);
    const cx = x + f.width / 2, cy = y + f.height / 2;
    return { left: cx - ext.bw / 2, right: cx + ext.bw / 2, top: cy - ext.bh / 2, bottom: cy + ext.bh / 2 };
  };
  const imageWouldOverlapShape = (moving: FloatingImage, x: number, y: number) => {
    if (moving.shape || moving.text !== undefined) return false;
    const a = floatingBoundsAt(moving, x, y);
    return floatingImages.some(f => {
      if (f.id === moving.id || !f.shape) return false;
      const b = floatingBoundsAt(f);
      return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    });
  };

  /* 吸附與對齊線一律用「選取框」那一塊（看得見的墨水），跟畫面上的框完全
     同一份量法：圖形／圖案／遮罩用 measureShapeInk，符號用字形墨水，其他
     （照片、一般文字）就是整個框。圖案與符號不能拿整個外框算，框明明還沒
     碰到邊，對齊線就先亮了。回傳相對於框心的範圍（已含旋轉）。 */
  const floatingInkOffsets = (item: FloatingImage | undefined, w: number, h: number, scale: number, rot: number) => {
    let fx0 = 0, fx1 = 1, fy0 = 0, fy1 = 1;
    if (item?.shape && !item.sym) {
      const ink = measureShapeInk({
        kind: item.shape, scoreSeed: (item as any).scoreSeed, hole: item.holeType, id: item.id, filled: item.shapeFilled,
        w: item.width, h: item.height, lineW: item.shapeLineW,
        lineBase: item.shape === 'hole' ? undefined : item.shapeLineBase,
        strokeW: item.shapeStrokeW, innerSize: item.shapeInnerSize, outlineWidth: item.shapeOutlineWidth,
        textureBaseW: item.shapeTextureBaseW, textureBaseH: item.shapeTextureBaseH,
        maskShape: (item as any).maskShape, miterLimit: item.shape === 'hole' ? 10 : undefined,
      });
      if (ink) { fx0 = ink.x / item.width; fx1 = (ink.x + ink.w) / item.width; fy0 = ink.y / item.height; fy1 = (ink.y + ink.h) / item.height; }
    } else if (item?.sym) {
      const ink = measureSymbolStickerInk(item.text || item.sym, SYMBOL_FONT);
      const size = item.fontSize || 40, edge = (item.strokeWidth || 0) * (size / 40);
      const iw = (ink.w * size + edge * 2) / Math.max(1e-6, item.width), ih = (ink.h * size + edge * 2) / Math.max(1e-6, item.height);
      fx0 = (1 - iw) / 2; fx1 = (1 + iw) / 2; fy0 = (1 - ih) / 2; fy1 = (1 + ih) / 2;
    }
    const W = w * scale, H = h * scale, r = (rot || 0) * Math.PI / 180, c = Math.cos(r), sn = Math.sin(r);
    let l = Infinity, rr = -Infinity, t = Infinity, b = -Infinity;
    for (const fx of [fx0, fx1]) for (const fy of [fy0, fy1]) {
      const x = (fx - .5) * W, y = (fy - .5) * H, X = x * c - y * sn, Y = x * sn + y * c;
      l = Math.min(l, X); rr = Math.max(rr, X); t = Math.min(t, Y); b = Math.max(b, Y);
    }
    return { l, r: rr, t, b };
  };

  const pageGuidelinesAt = (
    x: number, y: number, imgWidth: number, imgHeight: number, scale: number, edgeOnly = false, rot = 0,
    seamBleed = 0, ink?: { l: number; r: number; t: number; b: number },
  ): AlignmentGuideline[] => {
    const out: AlignmentGuideline[] = [];
    // 轉過的圖要用外接矩形去比，不然線會亮在離邊緣半個身子的地方
    const { bw: scaledW, bh: scaledH } = rotExtent(imgWidth * scale, imgHeight * scale, rot);
    const cx = x + imgWidth / 2;
    const cy = y + imgHeight / 2;
    const e = ink || { l: -scaledW / 2, r: scaledW / 2, t: -scaledH / 2, b: scaledH / 2 };
    const left = cx + e.l, right = cx + e.r;
    const top = cy + e.t, bottom = cy + e.b;
    const EPS_C = 0.75;   // 中線是精準吸附
    /* 貼齊是「剛好對齊、不外溢」，容差只留給次像素捨入。
       超過就代表真的有縫（或真的超出去），那就不該畫線 —— 不然會出現
       「線亮了、圖卻沒真的貼上去」的落差。 */
    /* 只在「真的」對齊時亮線（容差只留給浮點誤差）。以前給 0.6 個單位，
       另一邊差一點點也亮，看起來兩邊都對齊、實際上有一邊有縫。 */
    const EPS_E = 1e-3;
    getAllPageRects().forEach(pr => {
      /* 頁與頁之間有 1 個內容座標的分隔槽。照片只延伸到槽的正中央（0.5），
         也就是分割線真正所在的位置；不可再延伸整整 1px 到下一頁的邊界，
         否則高倍率下會明顯看成圖片越過分割線。 */
      const visualLeft = pr.left - (seamBleed && pr.pageIdx > 0 ? seamBleed : 0);
      const visualRight = pr.right + (seamBleed && pr.pageIdx < pages.length - 1 ? seamBleed : 0);
      if (!edgeOnly && Math.abs(cx - pr.centerX) < EPS_C) out.push({ type: 'vertical', coord: pr.centerX });
      if (Math.abs(left - visualLeft) < EPS_E) out.push({
        type: 'vertical',
        coord: pr.pageIdx > 0 && seamBleed ? pr.left - seamBleed : pr.left,
      });
      if (Math.abs(right - visualRight) < EPS_E) out.push({
        type: 'vertical',
        coord: pr.pageIdx < pages.length - 1 && seamBleed ? pr.right + seamBleed : pr.right,
      });
      if (!edgeOnly && Math.abs(cy - pr.centerY) < EPS_C) out.push({ type: 'horizontal', coord: pr.centerY });
      if (Math.abs(top - pr.top) < EPS_E) out.push({ type: 'horizontal', coord: pr.top });
      if (Math.abs(bottom - pr.bottom) < EPS_E) out.push({ type: 'horizontal', coord: pr.bottom });
    });
    // 中心騎在頁與頁的分割線上時，也亮一條線
    if (!edgeOnly) seamXs().forEach(sx => {
      if (Math.abs(cx - sx) < EPS_C) out.push({ type: 'vertical', coord: sx });
    });
    return out;
  };

  /** 「兩邊貼齊」微調大小前的原本大小（拖離對齊線時還原、下一格從它重新算） */
  const snapFitBaseRef = useRef<{ id: string; scale: number; fitted?: number } | null>(null);
  /** 現在貼住哪一條線（貼住之後要拖遠一點才放開，見 utils/dragSnap） */
  const snapHoldRef = useRef<{ id: string; x: string | null; y: string | null } | null>(null);
  const applySnapping = (
    imgId: string,
    rawX: number,
    rawY: number,
    imgWidth: number,
    imgHeight: number,
    imgScale: number,
    edgeOnly?: boolean,
    rot = 0
  ) => {
    if (!snapNow()) {
      snapHoldRef.current = null;
      return { snappedX: rawX, snappedY: rawY, fitScale: undefined, guidelines: [] };
    }
    /* 上一格為了「兩邊貼齊」微調過大小：這一格一律從原本的大小重新算（不然拖動時微調會累積，
       而且大小一變、邊就跑離對齊線） */
    {
      const base = snapFitBaseRef.current;
      if (base && base.id === imgId && base.fitted !== undefined && Math.abs(imgScale - base.fitted) < 1e-12) imgScale = base.scale;
      else if (base && (base.id !== imgId || Math.abs(imgScale - base.scale) > 1e-12)) snapFitBaseRef.current = null;
    }
    // 頁面共用精確的邊界（接縫只是線條）。大物件可能碰到離它中心好幾頁遠的邊界
    const pageRects = getAllPageRects();
    if (pageRects.length === 0) {
      return { snappedX: rawX, snappedY: rawY, fitScale: undefined, guidelines: [] };
    }

    /* 經典／創意拼圖共用 4 個螢幕像素的吸附距離。換算回內容座標，
       預覽無論放大或縮小，吸附手感都保持一致。 */
    const SNAP_THRESHOLD = 4 / Math.max(0.0001, kRef.current || 1);
    const ownPageRectsForFit = pageRectsNear(pageRects, rawX + imgWidth / 2);
    const movingItem = floatingImages.find(item => item.id === imgId);
    const seamBleed = 0;
    // 轉過的圖一律用外接矩形判定（跟創意拼圖同一套）
    const { bw: scaledW, bh: scaledH } = rotExtent(imgWidth * imgScale, imgHeight * imgScale, rot);

    /* 圖形吸附必須用「真正畫到的墨水」，不能拿儲存用的 width/height 外盒。
       例如愛心與五角星的路徑本來就沒有填滿外盒，舊算法雖然讓外盒貼線，
       肉眼看到的圖案仍差一截。這裡沿用選中框同一份 SHAPE_FIT，再把描邊算入，
       最後旋轉四個角取得精確可見外接框。 */
    const visibleOffsets = floatingInkOffsets(movingItem, imgWidth, imgHeight, imgScale, rot);

    // 原始輸入的中心座標
    const rawCenterX = rawX + imgWidth / 2;
    const rawCenterY = rawY + imgHeight / 2;

    // 原始輸入的邊緣
    const rawLeft = rawCenterX + visibleOffsets.l;
    const rawRight = rawCenterX + visibleOffsets.r;
    const rawTop = rawCenterY + visibleOffsets.t;
    const rawBottom = rawCenterY + visibleOffsets.b;

    let snappedX = rawX;
    let snappedY = rawY;
    let fitScale: number | undefined;
    const guidelines: AlignmentGuideline[] = [];

    /* 候選線：自己的中心對頁面中心、分割線、別人的中心；自己的兩邊對頁面邊界、別人的兩邊。
       挑哪一條、什麼時候放開見 utils/dragSnap（跟創意拼圖同一套）。
       吸附公式讓邊緣跟對齊線完全相等，不再做第二次像素取整，也不往外多出來。 */
    const others = edgeOnly ? [] : floatingImages.filter(other => other.id !== imgId).map(other => {
      // 別人的邊也用看得見的範圍（跟選取框同一份量法），不是外框
      const e = floatingInkOffsets(other, other.width, other.height, other.scale, other.rotation || 0);
      const x = other.x + other.width / 2, y = other.y + other.height / 2;
      return { x, y, l: x + e.l, r: x + e.r, t: y + e.t, b: y + e.b };
    });
    const candX: SnapCandidate[] = [], candY: SnapCandidate[] = [];
    if (!edgeOnly) {
      ownPageRectsForFit.forEach(pr => candX.push(snapCandidate('c', pr.centerX, rawCenterX)));
      pageRects.forEach(pr => candY.push(snapCandidate('c', pr.centerY, rawCenterY)));
    }
    pageRects.forEach(pr => {
      candX.push(snapCandidate('a', pr.left, rawLeft), snapCandidate('b', pr.right, rawRight));
      candY.push(snapCandidate('a', pr.top, rawTop), snapCandidate('b', pr.bottom, rawBottom));
    });
    // 物件的中心也能吸到頁與頁之間那條分割線：跨頁擺一個物件時，想要的就是正好騎在接縫上
    if (!edgeOnly) seamXs().forEach(sx => candX.push(snapCandidate('c', sx, rawCenterX)));
    others.forEach(o => {
      candX.push(snapCandidate('c', o.x, rawCenterX), snapCandidate('a', o.l, rawLeft), snapCandidate('a', o.r, rawLeft), snapCandidate('b', o.l, rawRight), snapCandidate('b', o.r, rawRight));
      candY.push(snapCandidate('c', o.y, rawCenterY), snapCandidate('a', o.t, rawTop), snapCandidate('a', o.b, rawTop), snapCandidate('b', o.t, rawBottom), snapCandidate('b', o.b, rawBottom));
    });
    const hold = snapHoldRef.current?.id === imgId ? snapHoldRef.current : null;
    const pickX = chooseSnap(candX, SNAP_THRESHOLD, hold?.x), pickY = chooseSnap(candY, SNAP_THRESHOLD, hold?.y);
    snapHoldRef.current = { id: imgId, x: pickX?.key ?? null, y: pickY?.key ?? null };
    const bestGuidelineX = pickX?.line ?? null, bestGuidelineY = pickY?.line ?? null;
    if (pickX) { snappedX = rawX + pickX.d; guidelines.push({ type: 'vertical', coord: pickX.line }); }
    if (pickY) { snappedY = rawY + pickY.d; guidelines.push({ type: 'horizontal', coord: pickY.line }); }
    const xGuide = bestGuidelineX;
    /* ── 照片跟頁面「幾乎一樣大」時補掉髮絲縫 ─────────────────────────────
       拖動不能改變物件大小（使用者 12/28：對齊時照片會被放大縮小）。唯一例外：照片／影片跟頁面的寬或高
       只差不到一個螢幕像素，貼住一邊、另一邊會露出髮絲白縫，成品也有 → 補到剛好，肉眼看不出大小有變。
       其他物件的邊一律不參與。 */
    const fitRaster = !!movingItem && !movingItem.shape && movingItem.text === undefined
      && ((rot || 0) % 360) === 0 && !edgeOnly;
    let fitted = false;
    if (fitRaster) {
      const vLines: number[] = [], hLines: number[] = [];
      pageRects.forEach(pr => { vLines.push(pr.left, pr.right); hLines.push(pr.top, pr.bottom); });
      const HAIR = 1 / Math.max(0.0001, kRef.current || 1);   // 一個螢幕像素
      const near = (v: number, lines: number[], not?: number) => {
        let best: number | null = null;
        for (const l of lines) {
          if (not !== undefined && Math.abs(l - not) < 1e-6) continue;
          if (Math.abs(v - l) < HAIR && (best === null || Math.abs(v - l) < Math.abs(v - best))) best = l;
        }
        return best;
      };
      /* 一個軸：回傳 [固定的那條線, 另一邊要對到的線, 哪一邊固定] 或 null */
      const axisFit = (lo: number, hi: number, guide: number | null, lines: number[]) => {
        const loOn = guide !== null && Math.abs(lo - guide) < 1e-6, hiOn = guide !== null && Math.abs(hi - guide) < 1e-6;
        if (loOn) { const t = near(hi, lines, lo); return t !== null && t > lo ? { a: lo, b: t } : null; }
        if (hiOn) { const t = near(lo, lines, hi); return t !== null && t < hi ? { a: t, b: hi } : null; }
        const a = near(lo, lines), b = near(hi, lines, a ?? undefined);
        return a !== null && b !== null && b > a ? { a, b } : null;
      };
      const cx0 = snappedX + imgWidth / 2, cy0 = snappedY + imgHeight / 2;
      const L = cx0 - scaledW / 2, R = cx0 + scaledW / 2, T = cy0 - scaledH / 2, B = cy0 + scaledH / 2;
      const yGuide = bestGuidelineY;
      const fx = axisFit(L, R, xGuide, vLines), fy = fx ? null : axisFit(T, B, yGuide, hLines);
      const fit = fx || fy;
      if (fit && scaledW > 0 && scaledH > 0) {
        const s2 = imgScale * (fit.b - fit.a) / (fx ? scaledW : scaledH);
        const w2 = imgWidth * s2, h2 = imgHeight * s2;
        let cx = cx0, cy = cy0;
        if (fx) {
          cx = (fit.a + fit.b) / 2;
          // 上下：原本貼住哪一邊就固定那一邊，沒貼就維持中心
          if (yGuide !== null && Math.abs(T - yGuide) < 1e-6) cy = T + h2 / 2;
          else if (yGuide !== null && Math.abs(B - yGuide) < 1e-6) cy = B - h2 / 2;
          guidelines.push({ type: 'vertical', coord: fit.a }, { type: 'vertical', coord: fit.b });
        } else {
          cy = (fit.a + fit.b) / 2;
          if (xGuide !== null && Math.abs(L - xGuide) < 1e-6) cx = L + w2 / 2;
          else if (xGuide !== null && Math.abs(R - xGuide) < 1e-6) cx = R - w2 / 2;
          guidelines.push({ type: 'horizontal', coord: fit.a }, { type: 'horizontal', coord: fit.b });
        }
        snappedX = cx - imgWidth / 2; snappedY = cy - imgHeight / 2; fitScale = s2; fitted = true;
      }
    }
    if (fitRaster) {
      const base = snapFitBaseRef.current;
      if (fitted) snapFitBaseRef.current = { id: imgId, scale: imgScale, fitted: fitScale };
      // 拖離對齊線：這一次沒有兩邊貼齊，就把之前為了貼齊微調的大小還原
      else if (base && base.id === imgId) { fitScale = base.scale; snapFitBaseRef.current = null; }
    }


    /* 貼齊只會挑「最近的那一條」來吸附，但畫面上該顯示的是「現在同時對齊的每一條」：
       例如剛好卡在畫布正中央時，垂直中線與水平中線要一起亮起來；貼齊左邊界時，
       如果高度也剛好跟畫布同高，上下兩條邊界線也要一起顯示。
       這裡在「已經吸附完的位置」上把畫布的中線與四個邊界重新對一次，全部符合的
       都加進去。跟其他物件的對齊線不列入（那是另一回事，維持原本只顯示吸附到的那一條）。 */
    if (!movingItem?.shape) {
      guidelines.push(...pageGuidelinesAt(
        snappedX, snappedY, imgWidth, imgHeight, fitScale ?? imgScale, edgeOnly, rot, seamBleed,
        floatingInkOffsets(movingItem, imgWidth, imgHeight, fitScale ?? imgScale, rot),
      ));
    }

    return { snappedX, snappedY, fitScale, guidelines: dedupeGuidelines(guidelines, snappedX + imgWidth / 2) };
  };

  const [draggedFloatingIndex, setDraggedFloatingIndex] = useState<number | null>(null);

  const handleReorder = (fromIndex: number, toIndex: number) => {
    setFloatingImages(prev => {
      const result = [...prev];
      if (fromIndex < 0 || fromIndex >= result.length || toIndex < 0 || toIndex >= result.length) {
        return prev;
      }
      const [removed] = result.splice(fromIndex, 1);
      result.splice(toIndex, 0, removed);
      return result;
    });
  };
  const pagesContainerRef = useRef<HTMLDivElement>(null);
  /**
   * 「外框層」。
   *
   * 頁面容器（pagesContainerRef）是開 overflow-hidden 的 —— 那條裁切線就是使用者
   * 看到的「畫布邊緣的黑」。物件被拖出去的部分本來就該被切掉，但選取框、四個角的
   * 圓球、上面那排按鈕不該一起被切：東西一超出畫布就抓不到角，也按不到刪除。
   *
   * 所以外框改掛在這一層。它是頁面容器的「兄弟」（同一個父層、同樣的座標原點、
   * 同樣的縮放與位移），只是不在那個 overflow-hidden 底下 ——
   * 於是位置分毫不差，卻不會被裁切。
   *
   * 用 state 而不是 ref：要等這個 DOM 節點真的掛上去，子層才能 createPortal 過去。
   * ref 不會觸發重新渲染，第一次渲染時子層拿到的還是 null。
   */
  const [chromeLayer, setChromeLayer] = useState<HTMLDivElement | null>(null);
  /* 選中框層不再放在 pagesCol 的 transform:scale 裡。它是 stripShell 的直接
     子層，使用 CSS zoom 以最終顯示尺寸重新排版 SVG、圖示與文字；Safari
     因此不會把低倍率時的操作 UI 當作一張貼圖放大。ref 供每一幀的預覽
     縮放直接同步，不等待 React render。 */
  const chromeLayerRef = useRef<HTMLDivElement | null>(null);
  const setChromeLayerNode = useCallback((node: HTMLDivElement | null) => {
    chromeLayerRef.current = node;
    setChromeLayer(node);
  }, []);

  // 選中浮動圖片時，整個工作區都能操作
  const wsDragStart = useRef<{
    startX: number;
    startY: number;
    imgX: number;
    imgY: number;
    pointerId: number;
    hasMoved: boolean;
  } | null>(null);

  const wsPinchStart = useRef<{
    startDist: number;
    imgScale: number;
  } | null>(null);

  const handleWorkspacePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as Element).closest?.('[data-stretch-handle]')) return;
    if (!selectedFloatingId) return;
    const selectedImg = floatingImages.find(img => img.id === selectedFloatingId);
    if (!selectedImg) return;

    e.currentTarget.setPointerCapture(e.pointerId);

    wsDragStart.current = {
      startX: e.clientX,
      startY: e.clientY,
      imgX: selectedImg.x,
      imgY: selectedImg.y,
      pointerId: e.pointerId,
      hasMoved: false,
    };
  };

  const handleWorkspacePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!selectedFloatingId || !wsDragStart.current || wsDragStart.current.pointerId !== e.pointerId) return;

    if (e.buttons === 0) {
      wsDragStart.current = null;
      setActiveGuidelines([]);
      return;
    }

    if (wsPinchStart.current) return;

    const dx = e.clientX - wsDragStart.current.startX;
    const dy = e.clientY - wsDragStart.current.startY;

    if (Math.hypot(dx, dy) > 3) {
      wsDragStart.current.hasMoved = true;
    }

    const selectedImg = floatingImages.find(img => img.id === selectedFloatingId);
    if (!selectedImg) return;

    const rawX = wsDragStart.current.imgX + dx;
    const rawY = wsDragStart.current.imgY + dy;

    const { snappedX, snappedY, fitScale, guidelines } = applySnapping(
      selectedImg.id,
      rawX,
      rawY,
      selectedImg.width,
      selectedImg.height,
      selectedImg.scale,
      undefined,
      selectedImg.rotation || 0,
    );

    setActiveGuidelines(guidelines);

    setFloatingImages(prev => prev.map(img => {
      if (img.id === selectedFloatingId) {
        return {
          ...img,
          x: snappedX,
          y: snappedY,
          ...(fitScale ? { scale: fitScale } : {}),
        };
      }
      return img;
    }));
  };

  const handleWorkspacePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!wsDragStart.current || wsDragStart.current.pointerId !== e.pointerId) return;

    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch (err) {}

    if (!wsDragStart.current.hasMoved) {
      setSelectedFloatingId(null);
    }

    wsDragStart.current = null;
    setActiveGuidelines([]);
  };

  const handleWorkspaceWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!selectedFloatingId) return;
    if (e.ctrlKey) {
      e.preventDefault();
      const selectedImg = floatingImages.find(img => img.id === selectedFloatingId);
      if (!selectedImg) return;

      const factor = 1 - e.deltaY * 0.01;
      const newScale = Math.max(floatingScaleFloor(selectedImg), Math.min(floatingScaleCeil(selectedImg), selectedImg.scale * factor));

      setFloatingImages(prev => prev.map(img => {
        if (img.id === selectedFloatingId) {
          return {
            ...img,
            scale: newScale,
          };
        }
        return img;
      }));
    }
  };

  // 按 Delete／Backspace 刪掉選中的浮動圖片
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (selectedFloatingId && (e.key === 'Delete' || e.key === 'Backspace')) {
        const activeEl = document.activeElement;
        if (
          activeEl &&
          (activeEl.tagName === 'INPUT' ||
            activeEl.tagName === 'TEXTAREA' ||
            activeEl.getAttribute('contenteditable') === 'true')
        ) {
          return;
        }
        setFloatingImages(prev => prev.filter(img => img.id !== selectedFloatingId));
        setSelectedFloatingId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedFloatingId]);

  /** 正在編輯的文字圖層 id，null 代表沒有打開文字面板 */
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  /** 正在畫布上直接打字的文字圖層 */
  const [inlineEditId, setInlineEditId] = useState<string | null>(null);
  /** 正在被雙指縮放／旋轉的圖層：這段期間工具列先收起來 */
  const [pinchFloatingId, setPinchFloatingId] = useState<string | null>(null);
  /** 文字／符號／圖形面板中正在拖動滑桿的圖層。 */
  const [vectorTuningId, setVectorTuningId] = useState<string | null>(null);
  const vectorTuningIdRef = useRef<string | null>(null);
  const vectorTuningPatchRef = useRef<Partial<FloatingImage>>({});
  /** 「圖片調整」的子分頁 */
  const [adjustSub, setAdjustSub] = useState<'shape' | 'tune' | 'filter' | 'effect'>('filter');
  /** 調節分頁目前選中的工具 */
  const [tuneTool, setTuneTool] = useState('brightness');
  /** 形狀分頁目前選中的工具 */
  /* 一開始不選任何一顆造型工具（見 CATS 那邊的說明）：進造型頁時全部是暗的 */
  const [shapeTool, setShapeTool] = useState('');
  /** 形狀分頁：root 是總覽，其餘是形狀／描邊／發光的子選單 */
  const [shapeMenu, setShapeMenu] = useState<'root' | 'stroke' | 'glow' | 'imgShape' | 'shadow' | 'blend'>('root');
  /** 照片面板現在是「編輯」還是「樣式」（跨頁拼圖選中照片時，下排各有一顆） */
  const [photoStyleOpen, setPhotoStyleOpen] = useState(false);
  /** 正在去背的那一張（照片 id 或格子 id） */
  const [cutting, setCutting] = useState<string | null>(null);
  /* ── 形狀的第二段選取 ────────────────────────────────────────────
     選中圖片之後再點一次圖片，才進到「選中形狀」：
       · 外框改成沿著形狀描一圈，方框與四顆角球收起來
       · 在圖案裡面拖曳 ＝ 調整圖片在形狀裡的位置
       · 兩指捏 ＝ 調整圖片在形狀裡的大小
       · 點到形狀外面就退回「只選中圖片」
     ref 是給手勢那幾支用的 —— 它們不會跟著 state 重新綁定。 */
  const [shapeSelId, setShapeSelId] = useState<string | null>(null);
  const shapeSelRef = useRef<string | null>(null);
  /** 剛剛因為「手指按在形狀外面」而退掉的那一顆。第二根手指跟上時要復原。 */
  const shapeSelUndoRef = useRef<string | null>(null);
  useEffect(() => { shapeSelRef.current = shapeSelId; }, [shapeSelId]);
  // 取消選取、或換選別張圖 → 形狀選取一起收掉
  useEffect(() => {
    if (shapeSelId && shapeSelId !== selectedFloatingId) setShapeSelId(null);
  }, [selectedFloatingId, shapeSelId]);
  /** 正在拖形狀的滑桿：圖片的選取框先整組收起來 */
  const [tuningEdge, setTuningEdge] = useState(false);
  /** 特效分頁：選中哪一張卡片，以及細項有沒有展開（跟「編輯」同一種操作） */
  const [effectCard, setEffectCard] = useState('');
  const [effectDetail, setEffectDetail] = useState(false);
  /** 正在下載的濾鏡：那張卡片上要有轉圈動畫 */
  const [loadingLut, setLoadingLut] = useState<string | null>(null);

  /* 切換編輯目標時一律回到各自最外層。圖片回到「濾鏡」，不能把上一張
     圖片停留的造型／特效細頁直接套到新目標；文字與圖形面板另外用 layer.id
     當 key，切回去也會重新建立自己的最外層頁面。 */
  useEffect(() => {
    if (vectorTuningIdRef.current) clearClassicVectorDraft(vectorTuningIdRef.current);
    vectorTuningIdRef.current = null;
    vectorTuningPatchRef.current = {};
    setAdjustSub('filter');
    setTuneTool('brightness');
    setShapeTool('');
    setShapeMenu('root');
    setEffectCard('');
    setEffectDetail(false);
    setTuningEdge(false);
    setVectorTuningId(null);
  }, [selectedFloatingId]);
  /** 構圖中的圖層：跟「編輯」共用同一個 ComposeStudio */
  const [composeState, setComposeState] = useState<{
    id: string;
    img: HTMLImageElement | HTMLVideoElement;
    geo: GeoParams;
    vid?: boolean;
    cell?: { layoutId: string; index: number };
  } | null>(null);

  /* 構圖用的 <video> 是臨時開的：套用、取消、整個離開都要收掉（以前只有套用會收，而且沒真的關） */
  useEffect(() => { const v = composeState?.img; return isVideoEl(v) ? () => releaseVideoEl(v) : undefined; }, [composeState?.img]);
  /* 構圖用的那張原圖（1200 萬像素約 48MB）：構圖關掉後就用不到了，馬上放掉，不等系統回收 */
  useEffect(() => { const im = composeState?.img; return im instanceof HTMLImageElement ? () => im.removeAttribute('src') : undefined; }, [composeState?.img]);
  const openComposeFor = (id: string) => {
    const layer = floatingImages.find(f => f.id === id);
    /* 佈局小格不是 floatingImages 圖層。編輯面板會為它建立一個臨時 layer，
       這裡不能只回頭找 floatingImages，不然點擊「構圖」必定直接 return。
       現在明確記錄格子所屬佈局與索引，套用時再準確寫回該格。 */
    if (!layer) {
      if (selectedIndex === null || !selectedLayoutId) return;
      const layoutHit = pages.flatMap(p => p.layouts).find(l => l.id === selectedLayoutId);
      const cell = layoutHit?.images[selectedIndex];
      if (!cell?.url) return;
      const el = new Image();
      el.onload = () => void (el.decode ? el.decode().catch(() => {}) : Promise.resolve()).then(() => setComposeState({
        id: cell.id,
        img: el,
        geo: DEFAULT_GEO,
        cell: { layoutId: selectedLayoutId, index: selectedIndex },
      }));
      el.src = cell.url;
      return;
    }
    /* ── 影片走另一條 ────────────────────────────────────────────────
       這裡不要不管三七二十一都開一張 <img> 去讀那條網址。影片的網址
       <img> 是讀不到的 → onload 永遠不會來 → 構圖介面根本打不開；
       就算硬打開，套用時又會把 src 換成烤好的 PNG，而圖層還標著 isVideo，
       於是 <video src="…png"> 播不出任何東西 —— 那就是「裁切後影片直接消失」。
       改成：拿一個真的 <video> 給構圖介面用，套用時只留下 geo、不烤圖。 */
    if (layer.isVideo) {
      loadVideoEl(layer.origSrc || layer.src)
        .then(v => {
          try { v.pause(); } catch { /* 停不了也沒關係 */ }
          setComposeState({ id, img: v, geo: layer.geo || DEFAULT_GEO, vid: true });
        })
        .catch(() => { /* 讀不到就當作沒按 */ });
      return;
    }
    const el = new Image();
    el.onload = () => void (el.decode ? el.decode().catch(() => {}) : Promise.resolve()).then(() => setComposeState({ id, img: el, geo: layer.geo || DEFAULT_GEO }));
    // baked 過就從原圖接續，參數還原成上次的樣子
    el.src = layer.origSrc || layer.src;
  };

  /* 構圖烤好的新圖：先讀進來並解碼好再換上，換上後等兩格（React 換好、瀏覽器畫好）才關構圖畫面 ——
     關掉時畫面上一定已經是構圖的結果，不會先看到舊圖再變。 */
  const swapAfterDecode = (url: string, swap: () => void) => {
    const im = new Image();
    const go = () => { swap(); requestAnimationFrame(() => requestAnimationFrame(() => setComposeState(null))); };
    im.onload = () => void (im.decode ? im.decode().catch(() => {}) : Promise.resolve()).then(go);
    im.onerror = go;
    im.src = url;
  };
  /* 一般照片存成 JPEG（品質 0.95）：PNG 壓一張 2400px 的大圖在 iPhone 上要半秒以上，就是「按完成要等一下」。
     有透明的（去背圖）才用 PNG */
  const bakeType = (img: CanvasImageSource): [string, number | undefined] =>
    img instanceof HTMLImageElement && sourceHasAlpha(img) ? ['image/png', undefined] : ['image/jpeg', 0.95];
  const applyComposeToLayer = () => {
    const st = composeState;
    if (!st) return;
    /* 佈局格子的構圖直接烤回該格；不經過 floatingImages，也不會誤寫當前頁
       上另一個同索引的佈局。 */
    if (st.cell) {
      const sw = (st.img as any).naturalWidth || st.img.width;
      const sh = (st.img as any).naturalHeight || st.img.height;
      if (isGeoIdentity(st.geo)) { setComposeState(null); return; }
      const baked = composeCanvas(st.img, sw, sh, st.geo, 2400);
      const [cellType, cellQ] = bakeType(st.img);
      baked.toBlob(blob => {
        if (!blob) { setComposeState(null); return; }
        const url = URL.createObjectURL(blob);
        swapAfterDecode(url, () => setPages(prev => prev.map(p => ({
          ...p,
          layouts: p.layouts.map(l => l.id !== st.cell!.layoutId ? l : {
            ...l,
            images: l.images.map((cell, i) => i !== st.cell!.index ? cell : {
              ...cell,
              url,
              file: undefined as any,
              naturalWidth: baked.width,
              naturalHeight: baked.height,
              zoom: 1,
              offsetX: 0,
              offsetY: 0,
              rotation: 0,
            }),
          }),
        }))));
      }, cellType, cellQ);
      return;
    }
    const layer = floatingImages.find(f => f.id === st.id);
    if (!layer) { setComposeState(null); return; }
    const srcUrl = layer.origSrc || layer.src;
    const finish = (newSrc: string, aspect: number) => swapAfterDecode(newSrc, () => {
      setFloatingImages(prev => prev.map(f => {
        if (f.id !== st.id) return f;
        const newH = Math.max(24, Math.round(f.width / aspect));
        return {
          ...f,
          src: newSrc,
          origSrc: srcUrl,
          geo: st.geo,
          // 高度變了讓中心留在原地
          y: f.y + (f.height - newH) / 2,
          height: newH,
        };
      }));
    });
    const sw = (st.img as any).naturalWidth || (st.img as any).videoWidth || st.img.width;
    const sh = (st.img as any).naturalHeight || (st.img as any).videoHeight || st.img.height;
    /* 影片：只留 geo，不烤圖（理由見 openComposeFor）。
       預覽是把同一個矩陣寫成 CSS transform，匯出是同一個矩陣畫在畫布上，
       所以兩邊看到的一定一樣。這裡只要把框的高度換成裁切後的長寬比。 */
    if (layer.isVideo) {
      const q = ((st.geo.quarter % 4) + 4) % 4;
      const swap = q === 1 || q === 3;
      const bw = swap ? sh : sw, bh = swap ? sw : sh;
      const c = st.geo.crop;
      const aspect = (bw * c.w) / Math.max(1e-6, bh * c.h);
      setFloatingImages(prev => prev.map(f => {
        if (f.id !== st.id) return f;
        const newH = Math.max(24, Math.round(f.width / aspect));
        return { ...f, geo: st.geo, y: f.y + (f.height - newH) / 2, height: newH };
      }));
      setComposeState(null);
      return;
    }
    if (isGeoIdentity(st.geo)) {
      finish(srcUrl, sw / sh);
      return;
    }
    const baked = composeCanvas(st.img, sw, sh, st.geo, 2400);
    const [layerType, layerQ] = bakeType(st.img);
    baked.toBlob(blob => {
      if (!blob) { setComposeState(null); return; }
      finish(URL.createObjectURL(blob), baked.width / baked.height);
    }, layerType, layerQ);
  };
  /** 濾鏡每載好一個就 +1，讓已經套用的圖層重畫 */
  const [lutRevision, setLutRevision] = useState(0);

  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  /** 第一次點佈局是選整個佈局（等同一張圖片被選取），再點一次才會選到裡面的格子 */
  const [selectedLayoutId, setSelectedLayoutId] = useState<string | null>(null);
  useSelectHaptic(selectedFloatingId ? `f:${selectedFloatingId}` : selectedBrushId ? `b:${selectedBrushId}` : selectedLayoutId ? `l:${selectedLayoutId}:${selectedIndex ?? ''}` : null);
  /* 取消選取／換選取時，選中框、角球、白色藥丸那一層是直接被拆掉的。iPhone 的 WebKit 有時候不會重畫它
     讓出來的那塊（底下是佈局照片那種自己一層的畫布時最常見）—— 畫面上就留著一個已經不存在的選中框。
     選取一變就讓整個外框層重畫一次（改一下透明度、下一格改回來）：那塊一定會被重新畫過，殘影不可能留下。 */
  useLayoutEffect(() => {
    const el = chromeLayerRef.current;
    if (!el) return;
    el.style.opacity = '0.999';
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => { el.style.opacity = ''; }));
    return () => cancelAnimationFrame(raf);
  }, [selectedFloatingId, selectedBrushId, selectedIndex, selectedLayoutId]);
  useEffect(() => {
    setAdjustSub('filter');
    setTuneTool('brightness');
    setShapeTool('');
    setShapeMenu('root');
    setEffectCard('');
    setEffectDetail(false);
    setTuningEdge(false);
    setVectorTuningId(null);
  }, [selectedIndex, selectedLayoutId]);

  const activePage = pages[activePageIndex] || pages[0];
  /** 被選取的佈局可能不在目前捲到的那一頁上（選好之後滑到別頁），所以一律用 id 全域找。 */
  const selectedLayoutPageIdx = selectedLayoutId
    ? pages.findIndex(p => p.layouts.some(l => l.id === selectedLayoutId))
    : -1;
  // 目前正在編輯的佈局：優先用被選取的那個，沒選就退回這一頁的第一個
  const activeLayout: LayoutItem | null =
    (selectedLayoutPageIdx >= 0
      ? pages[selectedLayoutPageIdx].layouts.find(l => l.id === selectedLayoutId)
      : undefined) || activePage.layouts[0] || null;
  const images = activeLayout?.images ?? EMPTY_CELLS;
  const templateIndex = activeLayout?.templateIndex ?? 0;
  const gap = activeLayout?.gap ?? 0;
  const radius = activeLayout?.radius ?? 0;
  /** 目前選中的佈局自己的長寬比（沒設就跟整頁一樣） */
  const layoutRatio = activeLayout?.ratio ?? '';
  const layoutLandscape = !!activeLayout?.landscape;
  /** 改「這個佈局」的比例；不影響整頁，也不影響其他佈局 */
  const patchLayoutShape = (patch: { ratio?: string; landscape?: boolean }) => {
    const id = selectedLayoutId;
    if (!id) return;
    setPages(prev => prev.map(p => p.layouts.some(l => l.id === id) ? ({
      ...p,
      layouts: p.layouts.map(l => l.id === id ? { ...l, ratio: l.ratio || selectedRatio, landscape: l.ratio ? l.landscape : isLandscape, ...patch } : l),
    }) : p));
  };
  const bgColor = activePage.bgColor;
  /* 背景紋理。跟創意拼圖的遮罩紋理同一套參數，畫法共用 utils/pattern.ts。
     每一頁各存一份：改紋理時只會動到「現在停在畫面正中央的那一頁」
     （activePageIndex 就是捲動時算出來、離中心最近的那一頁）。 */
  const patternOpts: PatternOpts = pagePattern(activePage);
  const patchPattern = (patch: Partial<PatternOpts>) => setPages(prev => prev.map((p, i) =>
    i === activePageIndex ? { ...p, pattern: { ...pagePattern(p), ...patch,
      ...('color' in patch ? { dotAuto: false } : {}), ...('stripeA' in patch ? { stripeAuto: false } : {}) } as PatternOpts } : p));
  const patternType = patternOpts.type;
  const patternColor = patternOpts.color;
  // 換成格紋時，數量給格紋自己的預設（10）
  const setPatternType = (t: string) => patchPattern(t === 'gingham' && patternOpts.type !== 'gingham' ? { type: t, stripeN: GINGHAM_N_DEFAULT } : { type: t });
  const setPatternColor = (c: string) => patchPattern({ color: c });
  /* 顏色分頁的子頁面：'bg' 是原本的底色挑色器，'pattern' 是點了紋理旁邊那顆
     色塊之後進去的紋理專屬調色頁（跟創意拼圖同一套操作）。 */
  const [colorSub, setColorSub] = useState<'bg' | 'pattern' | 'stripeA' | 'stripeB'>('bg');
  /** 顏色分頁的捲動容器：換子頁時要捲回最上面 */
  const colorTabRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { if (colorTabRef.current) colorTabRef.current.scrollTop = 0; }, [colorSub]);
  const patternSize = classicTextureSizeToUi(patternOpts.size);
  const patternGap = patternOpts.gap;
  const setPatternSize = (v: number) => patchPattern({ size: classicTextureSizeFromUi(v) });
  const setPatternGap = (v: number) => patchPattern({ gap: v });
  /* 條紋：粗細、方向、兩個顏色。跟點點／星星／愛心共用同一個「紋理」選單，
     但參數不一樣（沒有間距，改成粗細＋方向）。 */
  const stripeN = patternOpts.stripeN ?? STRIPE_N_DEFAULT;
  const stripeDir: 'h' | 'v' = patternOpts.stripeDir === 'h' ? 'h' : 'v';
  // 第一個顏色沒挑過就跟著「紋理當下的顏色」走，第二個從純白開始
  const stripeA = patternOpts.stripeA || STRIPE_A;
  const stripeB = patternOpts.stripeB || '#FFFFFF';

  /* 紋理的兩根滑桿。其他面板那幾支同名 helper 都關在各自的元件裡，
     主元件拿不到，所以就近寫一支。軌道用全域的 .premium-slider。 */
  const patternSlider = (label: string, value: number, onVal: (v: number) => void, max = 100) => (
    <div className="flex flex-col gap-1.5">
      <div className="flex justify-between items-center text-[9px] font-bold text-[#666] tracking-tighter uppercase">
        <span>{label}</span>
        <span className="text-white/70 tabular-nums">{value}</span>
      </div>
      {/* 圓點用「寬的那一種」（跟特效細項的並排滑桿同一顆） */}
      <LiveRange min={0} max={max} step={1} value={value} onValue={onVal} className="slim-slider w-full" />
    </div>
  );
  const layoutSelected = selectedLayoutId !== null;

  /** 只改動「正在編輯的那個佈局」，不管它現在在哪一頁。 */
  const patchActiveLayout = (fn: (l: LayoutItem) => LayoutItem) => {
    setPages(prev => prev.map((p, idx) => {
      if (selectedLayoutId) {
        if (!p.layouts.some(l => l.id === selectedLayoutId)) return p;
        return { ...p, layouts: p.layouts.map(l => (l.id === selectedLayoutId ? fn(l) : l)) };
      }
      if (idx !== activePageIndex || p.layouts.length === 0) return p;
      return { ...p, layouts: p.layouts.map((l, i) => (i === 0 ? fn(l) : l)) };
    }));
  };

  const setImages = (newImages: ImageCell[] | ((prev: ImageCell[]) => ImageCell[])) => {
    patchActiveLayout(l => ({ ...l, images: typeof newImages === 'function' ? newImages(l.images) : newImages }));
  };
  const pendingCellFx=useRef(new Map<string,PhotoFx>());
  /* 一般圖片也一樣：拖滑桿時只更新那一張圖的畫布（見 FloatingImageLayer 的訂閱），
     整個編輯器不跟著每一格重建；放開時才寫回文件一次（也只算一步上一步）。 */
  const pendingFloatFx=useRef(new Map<string,PhotoFx>());
  const pendingFloatShape=useRef(new Map<string,Partial<FloatingImage>>());
  const commitFloatFx=()=>{
    const shapes=new Map<string,Partial<FloatingImage>>(pendingFloatShape.current);pendingFloatShape.current.clear();
    if(!pendingFloatFx.current.size&&!shapes.size)return;
    const changes=new Map(pendingFloatFx.current);pendingFloatFx.current.clear();
    setFloatingImages(prev=>prev.map(f=>changes.has(f.id)||shapes.has(f.id)?{...f,...(shapes.get(f.id)||{}),...(changes.has(f.id)?{fx:changes.get(f.id)}:{})}:f));
    // 草稿等正式資料畫上去之後再收，中間不會閃回舊的
    if(shapes.size)requestAnimationFrame(()=>shapes.forEach((_,id)=>clearClassicVectorDraft(id)));
  };
  const commitCellFx=()=>{
    if(!pendingCellFx.current.size)return;
    const changes=new Map(pendingCellFx.current);pendingCellFx.current.clear();
    setPages(prev=>prev.map(p=>({...p,layouts:p.layouts.map(l=>l.images.some(c=>changes.has(c.id))
      ?{...l,images:l.images.map(c=>changes.has(c.id)?{...c,fx:changes.get(c.id)}:c)}:l)})));
  };

  const setTemplateIndex = (newTmplIdx: number | ((prev: number) => number)) => {
    patchActiveLayout(l => ({ ...l, templateIndex: typeof newTmplIdx === 'function' ? newTmplIdx(l.templateIndex) : newTmplIdx }));
  };

  const setGap = (v: number) => patchActiveLayout(l => ({ ...l, gap: v }));
  const setRadius = (v: number) => patchActiveLayout(l => ({ ...l, radius: v }));

  /* 底色跟紋理一樣，只改「現在停在畫面正中央的那一頁」
     （activePageIndex 就是捲動時算出來、離中心最近的那一頁）。 */
  const setBgColor = (newColor: string | ((prev: string) => string)) => {
    setPages(prev => prev.map((p, idx) => {
      if (idx !== activePageIndex) return p;
      const updatedColor = typeof newColor === 'function' ? newColor(p.bgColor) : newColor;
      return { ...p, bgColor: updatedColor };
    }));
  };

  const addedPagesCount = pages.length - 1;

  const setAddedPagesCount = (newCountOrFn: number | ((prev: number) => number)) => {
    setPages(prev => {
      const currentCount = prev.length - 1;
      const targetCount = typeof newCountOrFn === 'function' ? newCountOrFn(currentCount) : newCountOrFn;
      
      if (targetCount > currentCount) {
        const newPages = [...prev];
        const currentBgColor = prev[activePageIndex]?.bgColor || prev[0]?.bgColor || '#ffffff';
        for (let i = currentCount; i < targetCount; i++) {
          newPages.push({
            id: `page-${Math.random().toString(36).substring(2, 9)}`,
            bgColor: currentBgColor,
            layouts: [],
          });
        }
        return newPages;
      } else if (targetCount < currentCount) {
        return prev.slice(0, targetCount + 1);
      }
      return prev;
    });
  };

  const handleSwitchPage = (targetIdx: number) => {
    if (targetIdx >= 0 && targetIdx < pages.length) {
      setActivePageIndex(targetIdx);
    }
  };

  /** 在指定頁面「再加一個」佈局，不動既有的。 */
  /** 在目前這一頁的中央加一個文字圖層，並直接打開編輯面板。 */
  const handleAddTextLayer = (init?: Partial<FloatingImage>) => {
    const rect = getClosestPageRect();
    const w = Math.round((rect?.width ?? previewW) * 0.7);
    const h = 96;
    const id = `text-${Math.random().toString(36).substring(2, 9)}`;
    ensureFont(DEFAULT_FONT);
    const item: FloatingImage = {
      id, src: '',
      x: (rect ? rect.centerX : previewW / 2) - w / 2,
      y: (rect ? rect.centerY : previewH / 2) - h / 2,
      width: w, height: h, scale: 1, rotation: 0,
      text: TEXT_PLACEHOLDER,
      fontFamily: DEFAULT_FONT,
      fontSize: 20,
      // 頁面底色預設是白的，文字也用白色的話新增完會看不到
      color: '#1C1C1C',
      bold: false,
      italic: false,
      letterSpacing: 0,
      // 描邊沒設過就是黑的 —— 第一次把描邊拉出來就該看得到
      strokeColor: '#000000',
      glow: 0,
      glowColor: '#FFFFFF',
      ...init,
    };
    setFloatingImages(prev => [...prev, item]);
    setSelectedFloatingId(id);
    setSelectedIndex(null);
    setSelectedLayoutId(null);
    setEditingTextId(id);
    // 新增完直接進文字編輯頁，省掉「再按一次工具列的編輯」那一步
    setObjectEditorRevision(v=>v+1); setPhotoStyleOpen(false); setActiveTab('adjust');
  };

  /**
   * 新增一顆符號。
   *
   * 符號就是文字圖層，所以位置、縮放、旋轉、圖層順序、直接在畫布上改字
   * 全部跟文字共用同一套；差別只在 sym 有值，面板會換成符號那一組。
   * 字級照長度回推：符號長短差很多（最長的接近一百個字），字級寫死的話
   * 長的會直接戳出頁面 —— 用「大約佔頁寬七成」回推，挑哪一顆加進來的
   * 份量都差不多。刻意留在這一頁、也不進入打字狀態，可以連著加好幾顆。
   */
  const prepareAddSymbolLayer = (txt: string) => {
    const rect = getClosestPageRect();
    const pw = rect?.width ?? previewW;
    const ph = rect?.height ?? previewH;
    const geometry = prepareClassicSymbolPlacement(txt, pw);
    return { rect, pw, ph, ...geometry };
  };

  const handleAddSymbolLayer = (txt: string) => {
    /* pointerdown 已先準備這顆的幾何；即使由鍵盤觸發，這裡也只計算該顆，
       不等待字體 Promise、更不清掉整份快取。setState 能在同一個 click 提交。 */
    const rect = getClosestPageRect();
    const item = makeSymbolItem(txt, rect ? rect.centerX : previewW / 2, rect ? rect.centerY : previewH / 2, rect?.width ?? previewW);
    const id = item.id;
    setFloatingImages(prev => [...prev, item]);
    setSelectedFloatingId(id);
    setSelectedIndex(null);
    setSelectedLayoutId(null);
    setInlineEditId(null);
  };

  /**
   * 新增一個圖形圖層。
   * 大小預設佔頁面短邊的三成；線條類壓成細長條（高度只有寬度的 8%）。
   * 顏色跟文字一樣預設墨黑 —— 頁面底色預設是白的，白色圖形會看不到。
   */
  const shapePickRef = useRef<(it: any) => void>(() => {});
  const onGridShapePick = useCallback((it: any) => shapePickRef.current(it), []);
  const handleAddShapeLayer = (it: typeof ADD_SHAPE_ITEMS[number] | HoleShapeItem) => {
    const rect = getClosestPageRect();
    const item = makeShapeItem(it, rect ? rect.centerX : previewW / 2, rect ? rect.centerY : previewH / 2,
      rect?.width ?? previewW, rect?.height ?? previewH);
    const id = item.id;
    setFloatingImages(prev => [...prev, item]);
    setSelectedFloatingId(id);
    setSelectedIndex(null);
    setSelectedLayoutId(null);
    setInlineEditId(null);
    /* 刻意留在這一頁、不跳去編輯 —— 常常是要連著加好幾個，
       每加一個就被丟去編輯頁的話還得自己按回來。 */
  };

  /** 複製一份圖片／文字圖層，稍微錯開一點放在原件上面，並直接選中新的那一份。 */
  const handleDuplicateFloating = (id: string) => {
    const src = floatingImages.find(f => f.id === id);
    if (!src) return;
    const copy: FloatingImage = {
      ...src,
      id: `${src.text !== undefined ? 'text' : src.shape ? 'shape' : 'img'}-${Math.random().toString(36).substring(2, 9)}`,
      x: src.x + 16,
      y: src.y + 16,
    };
    setFloatingImages(prev => {
      const i = prev.findIndex(f => f.id === id);
      const next = [...prev];
      next.splice(i + 1, 0, copy);   // 疊在原件正上方
      return next;
    });
    setSelectedFloatingId(copy.id);
    setSelectedIndex(null);
    setSelectedLayoutId(null);
    setInlineEditId(null);
  };

  const patchTextLayer = (id: string, patch: Partial<FloatingImage>) => {
    /* 連續拖動期間只更新該物件的 external preview store。這裡若寫回父層，
       整個經典拼圖（所有頁面與物件）仍會逐幀 render，正是手機卡頓來源。 */
    if (vectorTuningIdRef.current === id) {
      vectorTuningPatchRef.current = { ...vectorTuningPatchRef.current, ...patch };
      publishClassicVectorDraft(id, patch);
      return;
    }
    setFloatingImages(prev => prev.map(f => (f.id === id ? { ...f, ...patch } : f)));
  };

  const handleVectorTuning = (id: string, active: boolean) => {
    if (active) {
      // 觸控代理和輸入欄可能都宣告同一個手勢。重複的開始事件絕不能丟掉已經送出的草稿
      if (vectorTuningIdRef.current === id) return;
      if (vectorTuningIdRef.current && vectorTuningIdRef.current !== id) {
        clearClassicVectorDraft(vectorTuningIdRef.current);
      }
      vectorTuningIdRef.current = id;
      vectorTuningPatchRef.current = {};
      setVectorTuningId(id);
      return;
    }
    if (vectorTuningIdRef.current !== id) return;
    const patch = vectorTuningPatchRef.current;
    vectorTuningIdRef.current = null;
    vectorTuningPatchRef.current = {};
    if (Object.keys(patch).length) {
      setFloatingImages(prev => prev.map(f => (f.id === id ? { ...f, ...patch } : f)));
    }
    setVectorTuningId(null);
    requestAnimationFrame(() => {
      clearClassicVectorDraft(id);
      flushInteractionNow();
    });
  };

  const handleAddLayoutToPage = (pageIdx: number, templateIdx = 0, count = 4) => {
    const item = {...makeLayout(templateIdx, count), ratio: selectedRatio, landscape: isLandscape};
    setPages(prev => prev.map((p, idx) => idx === pageIdx ? { ...p, layouts: [...p.layouts, item] } : p));
    setActivePageIndex(pageIdx);
    // 刻意不自動選中新佈局：選中＝進入編輯，會讓下一次點版型變成「換版型」而不是「再加一個」
    setSelectedLayoutId(null);
    setSelectedIndex(null);
    setSelectedFloatingId(null);
  };

  /**
   * 自由圖層的 x 是整條頁面帶的座標，所以「第幾頁」是用中心點除以一頁的寬度算出來的
   * （每頁之間還有預覽裡那 1px 的縫）。搬頁面或刪頁面時，這些圖層都要跟著處理。
   */
  const pageOfFloating = (f: FloatingImage, stride: number, count: number) =>
    Math.max(0, Math.min(count - 1, Math.floor((f.x + f.width / 2) / stride)));

  const handleDeletePage = (pageIdx: number) => {
    if (pages.length <= 1) return;
    const stride = previewW;
    const count = pages.length;
    // 這一頁上的自由圖層一起刪掉；後面幾頁的圖層往前挪一頁
    setFloatingImages(prev => prev
      .filter(f => pageOfFloating(f, stride, count) !== pageIdx)
      .map(f => {
        const p = pageOfFloating(f, stride, count);
        return p > pageIdx ? { ...f, x: f.x - stride } : f;
      }));
    setSelectedFloatingId(prev => {
      const sel = floatingImages.find(f => f.id === prev);
      return sel && pageOfFloating(sel, stride, count) === pageIdx ? null : prev;
    });
    setPages(prev => prev.filter((_, idx) => idx !== pageIdx));
    setActivePageIndex(prev => {
      if (pageIdx === prev) {
        return Math.max(0, pageIdx - 1);
      } else if (pageIdx < prev) {
        return prev - 1;
      }
      return prev;
    });
  };

  /* ---- 頁面順序模式 ---- */
  /**
   * 進這個模式時整條操作欄往下滑，只留最上面那排分頁鍵；空出來的高度
   * 讓畫布往下滑一半，看起來就是頁面平順地移到畫面中央。
   * 每一頁下面會出現一顆握把與刪除鍵，拖握把就是直接在拖真正的那一頁。
   */
  /**
   * 頁面順序模式：操作欄留在原位，畫布縮成一半 ——
   * 一次看得到前後好幾頁，排起來才知道自己在排什麼。
   * 用 transform 縮，不動 previewW/H，圖層的座標才不會跟著跑掉。
   */
  const PREVIEW_MIN_SCALE = 0.4;
  const PAGES_MODE_SCALE = PREVIEW_MIN_SCALE;
  /** 握把要按住這麼久才算開始拖（太短會誤觸） */
  const PAGE_DRAG_HOLD_MS = 260;
  /** 拖曳中被拿起來的那一頁：微微放大＋陰影，看起來像被拿離桌面（專業排序介面的做法） */
  const PAGE_DRAG_SCALE = 1.05;

  /** 正在拖的是哪一頁（拖的就是畫布上真正的那一頁） */
  const [pageDragIdx, setPageDragIdx] = useState<number | null>(null);
  const [crossDirectSort,setCrossDirectSort] = useState(false);
  const [pagesVisual, setPagesVisual] = useState(false);
  // 就算邊界頁移到中間，也保留排序前的外框遮罩範圍；放開時藏住的部分不能又跑出來
  const sortOriginalIndices = useRef<Map<string, number> | null>(null);
  const sortObjectOwners = useRef<Map<string, string> | null>(null);
  const sortingPageOf = (f: FloatingImage, stride: number, count: number) => {
    const owner = sortObjectOwners.current?.get(f.id);
    const index = owner ? pages.findIndex(p => p.id === owner) : -1;
    return index >= 0 ? index : pageOfFloating(f, stride, count);
  };
  /** 放手後的收尾：內容從「放手時看起來的位置」平順滑回新定位 */
  const [dragSettle, setDragSettle] = useState<{ page: number; x: number; s: number; ease: boolean; /** 刪頁：每一頁（新順序）從原本的位置滑過來，還差多少 */ slide?: number[] } | null>(null);
  const pageSlideRef = useRef(0);   // 最後一頁還差多少（加號跟著走）
  const settleTimerRef = useRef(0);
  const settleFrameRef = useRef(0);
  const sortSeamVisibleSince = useRef(new Map<number, number>());
  const [sortShiftFrame, setSortShiftFrame] = useState<Record<number, number>>({});
  const sortShiftFrameRef = useRef<Record<number, number>>({});

  /**
   * 拖曳中，每一頁該往哪邊讓開：
   * 被拖的那一頁跟著手指；夾在「原本位置」與「目標位置」之間的頁面各讓一格。
   */
  const pageDragOffset = (idx: number) => {
    const from = pageDragIdx;
    const to = pageDragTo;
    if (from === null || to === null) return { x: dragSettle?.slide?.[idx] ?? 0, live: false };
    if (idx === from) return { x: pageDragShift / Math.max(0.01, pagesScale), live: true };
    return { x: sortShiftFrame[idx] ?? 0, live: false };
  };

  /**
   * 排頁面時「畫布不動、動的是上面的東西」。
   *
   * 被拖的那一頁：整組跟著手指、而且統一縮到 80%（一眼就知道自己在搬哪一頁）。
   * 其他頁：讓開一格。縮放是以「那一頁的中心」為原點的群組縮放，但**每個元素
   * 各自算一個位移**、不包成一個容器 —— 包起來會多一個堆疊環境，佈局與圖層
   * 之間的前後關係就會跑掉。
   *
   * cx/cy 是那一頁的中心、ex/ey 是元素自己的中心，兩者要在同一個座標系裡
   * （佈局用頁內座標，自由圖層用整條頁面的座標）。
   */
  const pageContentShift = (pageIdx: number) => {
    if (!pagesMode) return null;
    if (pageDragIdx === null) {
      // 放手瞬間的收尾（FLIP）：換完順序後內容先停在「看起來的位置」，
      // 下一帧再平順滑回定位 —— 不做這一段的話會先閃回再跳走
      if (dragSettle?.slide) return { dx: dragSettle.slide[pageIdx] ?? 0, s: 1, live: false, exact: true };
      if (dragSettle && pageIdx === dragSettle.page) {
        return { dx: dragSettle.x, s: dragSettle.s, live: true };
      }
      return null;
    }
    // 拖曳中每一頁都回傳位移（包含 0）：讓開再讓回來時 transition 才接得上，
    // 不會從「有 transform」直接跳成「沒 transform」閃一下
    const off = pageDragOffset(pageIdx);
    const s = off.live ? PAGE_DRAG_SCALE : 1;
    return { dx: off.x, s, live: off.live };
  };
  const groupShift = (
    shift: { dx: number; s: number; live: boolean; exact?: boolean },
    cx: number, cy: number, ex: number, ey: number,
  ) => ({
    tx: shift.dx + (1 - shift.s) * (cx - ex),
    ty: (1 - shift.s) * (cy - ey),
    s: shift.s,
    live: shift.live,
    exact: shift.exact,
  });
  /** 自由圖層：中心就是 x + 寬/2（外框的 left 已經把縮放算進去了） */
  const floatingDragShift = (f: FloatingImage) => {
    const stride = previewW;
    const idx = sortingPageOf(f, stride, pages.length);
    const shift = pageContentShift(idx);
    if (!shift) return null;
    return groupShift(shift, idx * stride + previewW / 2, previewH / 2, f.x + f.width / 2, f.y + f.height / 2);
  };

  /** 手指位置落在畫布上第幾頁（用每一頁真正的位置判斷） */
  const pageUnder = (clientX: number) => {
    const els = [...document.querySelectorAll('[id^="grid-preview-container"]')] as HTMLElement[];
    let best: number | null = null;
    let bestD = Infinity;
    els.forEach((el, i) => {
      const r = el.getBoundingClientRect();
      const d = Math.abs(clientX - (r.left + r.width / 2));
      if (d < bestD) { bestD = d; best = i; }
    });
    return best;
  };

  const dragIdxRef = useRef<number | null>(null);
  /** 這次拖曳手指真的移動過了嗎（沒動過就不啟動邊緣自動捲動） */
  const dragMovedRef = useRef(false);
  /** 邊緣自動捲動「這個方向已經到底了」的鎖，手指離開感應範圍才鬆開 */
  const edgeScrollDoneRef = useRef({ left: false, right: false });
  const dragXRef = useRef(0);
  const dragStartXRef = useRef(0);
  const dragRafRef = useRef(0);
  /**
   * 拖曳中的位移：被拖的那一頁直接跟著手指走（不加動畫），
   * 被讓開的那幾頁用 200ms 平順地滑到新位置。放手時才真的改順序。
   */
  const [pageDragShift, setPageDragShift] = useState(0);
  /** 每一帧要用（按鈕跟著那一頁的東西走），所以另外留一份 ref */
  const pageDragShiftRef = useRef(0);
  const [pageDragTo, setPageDragTo] = useState<number | null>(null);
  const pageDragToRef = useRef<number | null>(null);
  useEffect(() => { pageDragToRef.current = pageDragTo; }, [pageDragTo]);

  /** 手指移動多少＝往前／往後幾頁（一頁的寬度就是一格） */
  const settlePageDrag = () => {
    const from = dragIdxRef.current;
    if (from === null) return;
    const stride = previewWRef.current * kRef.current;
    // 頭尾之外再多給「半格」：拖到第一頁之前／最後一頁之後時會露出一小塊黑，
    // 知道自己已經到底了，但不會整個甩出去（放手仍然只會落在有效的頁次上）
    const slack = stride / 2;
    const raw = Math.max(
      (0 - from) * stride - slack,
      Math.min((pagesCountRef.current - 1 - from) * stride + slack, dragXRef.current - dragStartXRef.current),
    );
    pageDragShiftRef.current = raw;
    setPageDragShift(raw);
    const slots = Math.round(raw / Math.max(1, stride));
    const to = Math.max(0, Math.min(pagesCountRef.current - 1, from + slots));
    // ref 當場就寫（自動捲動的煞車同一帧要用），state 慢一帧沒關係
    pageDragToRef.current = to;
    setPageDragTo(prev => (prev === to ? prev : to));
  };

  /**
   * 一頁差不多就跟螢幕一樣寬，所以隔壁那一頁通常在畫面外。
   * 手指靠近左右邊緣時就自動捲動，捲到隔壁那一頁就換過去。
   */
  const dragTick = () => {
    const el = containerRef.current;
    if (el && dragIdxRef.current !== null) {
      const r = el.getBoundingClientRect();
      // 手指還沒真的移動過就不捲：不然原地長按時，握把本來就落在感應範圍裡，
      // 頁面會自己往一邊飄走
      const EDGE = 80, SPEED = 13;
      if (!dragMovedRef.current) { settlePageDrag(); dragRafRef.current = requestAnimationFrame(dragTick); return; }
      let dir = 0;
      if (dragXRef.current < r.left + EDGE) dir = -1;
      else if (dragXRef.current > r.right - EDGE) dir = 1;
      let dx = dir === -1
        ? -SPEED * Math.min(1, (r.left + EDGE - dragXRef.current) / EDGE)
        : dir === 1
          ? SPEED * Math.min(1, (dragXRef.current - (r.right - EDGE)) / EDGE)
          : 0;
      if (dir === -1 && edgeScrollDoneRef.current.left) dx = 0;
      if (dir === 1 && edgeScrollDoneRef.current.right) dx = 0;
      /*
        什麼時候「這個方向捲到底了」：

        自動捲動會回頭把 dragStartX 補掉，所以「捲了多少」也會算進拖曳位移裡。
        煞車不能看那個位移有沒有到頂 —— 那會變成棘輪：一到頂就停，手指
        往回一點位移就掉下來、又開始捲，捲又把位移推回頂端⋯⋯在最邊邊來回晃
        就等於一直往那邊捲個不停。

        改成兩個條件，而且踩下去之後會「鎖住」，要真的往反方向捲過才鬆開
        （鎖在手指離開感應範圍時就放掉的話，手指再靠過來又會多捲一小段 ——
        「第二次頂到底又滑一下」就是這樣來的）：
        1) 容器已經捲到底：再捲也沒有新的畫面可看。
        2) 被拖的那一頁已經走到可以走的極限（最後一頁再多半格）：再捲的話
           頁面的位移被夾住、整排卻還在跑，那一頁就會被帶著離開手指。
      */
      if (dx) {
        const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
        const from = dragIdxRef.current;
        const stride = (previewWRef.current) * kRef.current;
        const shift = pageDragShiftRef.current;
        const atEnd = dx > 0
          ? el.scrollLeft >= maxScroll - 0.5
            || shift >= (pagesCountRef.current - 1 - from) * stride + stride / 2 - 0.5
          : el.scrollLeft <= 0.5
            || shift <= (0 - from) * stride - stride / 2 + 0.5;
        if (atEnd) {
          dx = 0;
          if (dir === 1) edgeScrollDoneRef.current.right = true;
          else if (dir === -1) edgeScrollDoneRef.current.left = true;
        }
      }
      if (dx) {
        // 捲動等於手指相對頁面又多移動了一點。捲動已經是一比一（捲 1px 畫面就走
        // 1px），所以補的量就是「真的捲了多少」—— 捲到頭時瀏覽器會夾住，
        // 這時一點都不能補，不然被拖的那一頁會愈跑愈離開手指。
        const before = el.scrollLeft;
        el.scrollLeft = before + dx;
        const applied = el.scrollLeft - before;
        dragStartXRef.current -= applied;
        // 往反方向捲過了＝另一邊又有東西可以捲出來，那邊的鎖就鬆開
        if (applied > 0) edgeScrollDoneRef.current.left = false;
        if (applied < 0) edgeScrollDoneRef.current.right = false;
      }
      settlePageDrag();
    }
    dragRafRef.current = requestAnimationFrame(dragTick);
  };

  /**
   * 拖曳中的事件掛在 window 上，不用 setPointerCapture ——
   * 換順序時握把在 DOM 裡會被搬位置，指標捕捉會因此掉掉，
   * 那樣就收不到放手事件（握把會一直停在按下的樣子）。
   */
  const crossRemoveRef=useRef<(idx:number)=>void>(()=>{});
  const [sortHeld,setSortHeld]=useState<string|null>(null);   // 原生正在排的那一頁
  const crossStageRef=useRef<CrossStage|null>(null);
  const beginDirectPageDrag=(idx:number,x:number,web=false)=>{
    if(!web&&dragIdxRef.current===null&&pagesCountRef.current>1&&idx>=0&&idx<pagesCountRef.current&&!crossPageBusy.current&&!dragSettle){
      stopCrossScroll();
      haltSysScroll();
      if(crossStageRef.current?.sort(idx,x,{seam:shadeHex(WORKSPACE_BG,PAGE_SEAM_INK),back:WORKSPACE_BG},(ok,at)=>{if(!ok)beginDirectPageDrag(idx,at,true);})){haptic('pagePickup');return true;}
    }
    if(dragIdxRef.current!==null||pagesCountRef.current<2||idx<0||idx>=pagesCountRef.current||crossPageBusy.current)return false;
    cancelAnimationFrame(settleFrameRef.current);clearTimeout(settleTimerRef.current);setDragSettle(null);
    stopCrossScroll();
    dragMovedRef.current=false;edgeScrollDoneRef.current={left:false,right:false};
    dragIdxRef.current=idx;dragXRef.current=x;dragStartXRef.current=x;
    pageDragToRef.current=idx;pageDragShiftRef.current=0;
    setCrossDirectSort(true);setPageDragIdx(idx);setPageDragTo(idx);setPageDragShift(0);
    // Stronger, single Taptic feedback at pickup only, not during movement.
    if(!web)haptic('pagePickup');
    if(!dragRafRef.current)dragRafRef.current=requestAnimationFrame(dragTick);
    return true;
  };
  const moveDirectPageDrag=(x:number)=>{
    if(crossStageRef.current?.sorting){crossStageRef.current.sortMove(x);return;}
    if(dragIdxRef.current===null)return;
    if(Math.abs(x-dragStartXRef.current)>6)dragMovedRef.current=true;
    dragXRef.current=x;settlePageDrag();
  };
  const endDirectPageDrag=(cancelled=false)=>{
    if(crossStageRef.current?.sorting){crossStageRef.current.sortLift();return;}
    const from=dragIdxRef.current;
    if(from===null)return;
    const to=cancelled?from:(pageDragToRef.current??from);
    const releasedShift=pageDragShiftRef.current;
    dragIdxRef.current=null;pageDragShiftRef.current=0;pageDragToRef.current=null;
    setPageDragIdx(null);setPageDragShift(0);setPageDragTo(null);
    if(dragRafRef.current){cancelAnimationFrame(dragRafRef.current);dragRafRef.current=0;}
    const liveDx=releasedShift/Math.max(.01,kRef.current);
    const remainder=liveDx-(to-from)*previewWRef.current;
    if(from!==to)handleMovePage(from,to);
    clearTimeout(settleTimerRef.current);cancelAnimationFrame(settleFrameRef.current);
    setDragSettle({page:to,x:remainder,s:PAGE_DRAG_SCALE,ease:false});
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      const start=performance.now();
      const tick=(now:number)=>{
        const t=Math.min(1,(now-start)/220),q=Math.pow(1-t,3);
        flushSync(()=>{setDragSettle(t<1?{page:to,x:remainder*q,s:1+(PAGE_DRAG_SCALE-1)*q,ease:true}:null);if(t>=1)setCrossDirectSort(false);});
        if(t<1)settleFrameRef.current=requestAnimationFrame(tick);else settleFrameRef.current=0;
      };
      settleFrameRef.current=requestAnimationFrame(tick);
    }));
  };
  const handlePageDragStart=(e:React.PointerEvent,idx:number)=>{
    e.preventDefault();e.stopPropagation();
    const x=e.clientX;
    let armed=false;
    // The handle is explicitly a reorder grip, so actual drag motion starts it immediately.
    const hold=window.setTimeout(()=>{armed=beginDirectPageDrag(idx,x);},180);
    function cleanup(){clearTimeout(hold);window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',cancel);}
    function move(ev:PointerEvent){if(!armed&&Math.abs(ev.clientX-x)>4){clearTimeout(hold);armed=beginDirectPageDrag(idx,x);}if(armed)moveDirectPageDrag(ev.clientX);}
    function up(ev:PointerEvent){if(armed){moveDirectPageDrag(ev.clientX);endDirectPageDrag();}cleanup();}
    function cancel(){if(armed)endDirectPageDrag(true);cleanup();}
    window.addEventListener('pointermove',move);window.addEventListener('pointerup',up);window.addEventListener('pointercancel',cancel);
  };

  useEffect(() => () => {
    if (dragRafRef.current) cancelAnimationFrame(dragRafRef.current);
    cancelAnimationFrame(settleFrameRef.current);
    clearTimeout(settleTimerRef.current);
  }, []);

  /**
   * React 的 onTouchMove 是 passive 的 —— 裡面的 e.preventDefault() 完全不會生效
   * （console 會一直噴 "Unable to preventDefault inside passive event listener"）。
   * 結果就是：操作物件（縮放佈局、平移格內照片）的時候，瀏覽器的原生捲動
   * 還是照跑，手勢被搶走、甚至被瀏覽器中斷，縮放做到一半就被打斷還原。
   * 這裡自己補一個「非 passive」的監聽器，真正把原生捲動擋掉。
   */
  useEffect(() => {
    const block = (e: TouchEvent) => {
      const busy = wsGestureRef.current || layoutGestureRef.current
        || layoutCornerRef.current || pointerState.current.isDraggingContent
        || floatSwapRef.current?.dragging || touchDragState.current
        // 雙指縮放畫布時也要擋掉原生捲動，不然會邊縮放邊被瀏覽器捲走
        || canvasZoomRef.current;
      if (busy && e.cancelable) e.preventDefault();
    };
    document.addEventListener('touchmove', block, { passive: false });
    return () => document.removeEventListener('touchmove', block);
  }, []);

  /* IG 預覽的翻頁已經改成自己搬位置（見 igMoveTrack），容器完全不捲動，
     所以「第一張再往左滑就擋掉」那個非 passive 的 touchmove 監聽器不用了 ——
     頭尾拖不出去的判斷直接寫在 onIgPointerMove 裡。 */

  /**
   * 換頁面順序：頁面裡的佈局本來就跟著頁面走，頁面上的自由圖層要自己搬過去。
   *
   * 「舊頁碼 → 新頁碼」用純算式算（搬一個項目的位移），不依賴當下的 pages，
   * 這樣拖曳過程中連續換好幾次也不會用到過期的狀態。
   */
  const pagesCountRef = useRef(pages.length);
  // render 當下就更新：整排的版面是在 useLayoutEffect 裡用這個值算的，
  // 放到 useEffect 才寫的話會晚一步，新增／刪除頁面那一帧會用到舊的頁數
  pagesCountRef.current = pages.length;
  /** 每一帧要照頁碼找元素，用 ref 拿最新的 pages（rAF 迴圈不跟著 pages 重掛） */
  const pagesRef = useRef(pages);
  const floatsNowRef = useRef(floatingImages);
  const layerStackNowRef = useRef<{ kind: string; id: string }[]>([]);
  useLayoutEffect(() => { floatsNowRef.current = floatingImages; }, [floatingImages]);
  useEffect(() => {
    const run = ++healCellRatio.current;
    const check = () => {
      if (run !== healCellRatio.current) return;
      const fixes = new Map<string, { w: number; h: number }>();
      let waiting = false;
      for (const pg of pagesRef.current) for (const l of pg.layouts) for (const c of l.images) {
        if (!c.url) continue;
        const im = getPreviewImg(c.url);
        if (!im.complete || !im.naturalWidth) { waiting = true; im.addEventListener('load', check, { once: true }); continue; }
        const r = im.naturalWidth / im.naturalHeight, w = c.naturalWidth || im.naturalWidth, h = c.naturalHeight || 0;
        if (!h || Math.abs(w / h - r) / r > .01) fixes.set(c.id, { w, h: Math.round(w / r) });
      }
      if (fixes.size) setPages(prev => prev.map(pg => ({ ...pg, layouts: pg.layouts.map(l => l.images.some(c => fixes.has(c.id))
        ? { ...l, images: l.images.map(c => fixes.has(c.id) ? { ...c, naturalWidth: fixes.get(c.id)!.w, naturalHeight: fixes.get(c.id)!.h } : c) } : l) })));
      void waiting;
    };
    check();
  }, [pages]);
  // 頁面與按鈕同一次 React commit 就要讀到新順序；useEffect 會晚一幀，
  // 互換的兩頁藥丸因而短暫停在舊索引，之後才被捲動事件拉回來。
  pagesRef.current = pages;
  const pageOrderKey = pages.map(page => page.id).join('|');

  const handleMovePage = (from: number, to: number) => {
    const count = pagesCountRef.current;
    if (from === to || from < 0 || to < 0 || from >= count || to >= count) return;
    const stride = previewW;
    const remap = (p: number) => {
      if (p === from) return to;
      if (from < to) return p > from && p <= to ? p - 1 : p;
      return p >= to && p < from ? p + 1 : p;
    };
    setPages(prev => {
      const next = [...prev];
      next.splice(to, 0, next.splice(from, 1)[0]);
      return next;
    });
    /* 這裡一定要用 pageOfFloating（跟畫面上判斷「這個圖層屬於哪一頁」是同一支）。
       不自己再算一次，也不能只夾下界不夾上界：中心點落在最後一頁右緣外面的
       圖層會算出 count（不存在的頁），remap 原封不動回傳，於是拖曳中它跟著最後
       一頁走、放手卻留在原地 —— 那就是「圖片跟頁面沒有完全同步」。 */
    setFloatingImages(prev => prev.map(f => {
      const p = sortingPageOf(f, stride, count);
      const np = remap(p);
      return np === p ? f : { ...f, x: f.x + (np - p) * stride };
    }));
    setActivePageIndex(prev => remap(prev));
  };

  const [selectedRatio, setSelectedRatio] = useState<string>(initialTemplate?.ratio ?? '3:4') /* 實際也會有 2:3、9:16、4:5（版面頁形） */;
  const [isLandscape, setIsLandscape] = useState(false);
  const layoutGhosts = useRef<Map<string, HTMLCanvasElement> | null>(null);
  /** 換比例前先留住佈局現在的樣子（新的畫好才淡出） */
  const keepLayoutLook = () => {
    const host = pagesContainerRef.current, view = containerRef.current;
    if (host && view && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) layoutGhosts.current = captureLayoutGhosts(host, view.getBoundingClientRect());
  };
  const changePageShape = (ratio = selectedRatio, landscape = isLandscape) => {
    rideRef.current.settle();
    if (ratio === selectedRatio && landscape === isLandscape) return;
    const change = () => {
      // 改頁面之前先把舊版面凍結。使用者明確改過的版面比例、方向、裁切或變形絕不能蓋掉
      setPages(prev => prev.map(p => p.layouts.some(l => !l.ratio) ? {...p,
        layouts: p.layouts.map(l => l.ratio ? l : {...l, ratio: selectedRatio, landscape: isLandscape}),
      } : p));
      setSelectedRatio(ratio);setIsLandscape(landscape);
    };
    /* 先交給原生（每件東西各自一個圖層，最高 120 幀）；拆不開的作品（影片、玻璃、混合模式…）照舊由網頁一格一格畫 */
    if (!rideRef.current.go(change)) { keepLayoutLook(); change(); }
  };
  /** 切換比例的原生動畫（實作在下面 crossRide）：settle＝還沒換好的那一次先換好 */
  const rideRef = useRef<{ go: (change: () => void) => boolean; settle: () => void }>({ go: () => false, settle: () => {} });
  const [containerSize, setContainerSize] = useState({ width: 420, height: 420 });
  const idleViewportHeight=useRef(420);
  const [activeTab, setActiveTab] = useState<'layout' | 'ratio' | 'color' | 'add' | 'adjust' | 'pages' | 'brush' | 'motion'>('ratio');
  const mainToolsRef = useRef<HTMLDivElement>(null);
  /* 只給實機測試用（見 __abaiLayoutQA） */
  const crossPageActionQA=useRef<(idx:number,id:string)=>void>(()=>{}), stackQA=useRef<()=>unknown>(()=>null);
  const moveInStackQA=useRef<(kind:'float'|'layout',id:string,dir:1|-1)=>void>(()=>{}), importCrossMediaQA=useRef<(files:File[])=>Promise<void>>(async()=>{});
  const [crossPageFallback,setCrossPageFallback] = useState<{idx:number,x:number,y:number}|null>(null);
  // Prototype keeps the existing document, undo, native preview and export paths.
  const [crossClosing,setCrossClosing]=useState(false);
  const crossCloseTimer=useRef<number|undefined>(undefined);
  const crossScrollFrame=useRef<number|undefined>(undefined);
  const crossGlide=useRef(0);
  const crossPageBusy=useRef(false);
  const crossPageScrollPending=useRef<{target:string;anchor?:string;anchorOffset?:number;removed?:{idx:number;scroll:number;ids:string[];instant?:boolean;ghost?:HTMLCanvasElement|null}}|null>(null);
  useEffect(()=>()=>{clearTimeout(crossCloseTimer.current);if(crossScrollFrame.current)cancelAnimationFrame(crossScrollFrame.current);},[]);
  const [crossPanel, setCrossPanel] = useState<'none' | 'tools' | 'layers' | 'media'>('none');
  // Only commit idle geometry from the real idle viewport, not the stale ResizeObserver value on dismissal.
  const crossPanelState=useRef({panel:crossPanel,closing:crossClosing});
  crossPanelState.current={panel:crossPanel,closing:crossClosing};
  if(crossPanel==='none' && !crossClosing && containerSize.height >= idleViewportHeight.current-8)idleViewportHeight.current=containerSize.height;
  useEffect(() => {
    if (activeTab !== 'ratio') setCrossPanel('tools');
  }, [activeTab]);
  const [motionSub, setMotionSub] = useState<'in' | 'idle'>('in');
  /* 文字編輯頁（從下面冒出來的那一塊）只在按「編輯」時打開：點文字本身不打開 */
  const [textSheetId, setTextSheetId] = useState<string | null>(null);
  /* 選到一般文字時：編輯頁已經開著（換編輯對象），或現在就在「編輯」分頁 → 直接打開／切到這段文字 */
  useEffect(() => {
    const f = floatingImages.find(x => x.id === selectedFloatingId);
    // 選到的不是一般文字：編輯頁收起（下次要再按編輯或在編輯分頁點文字才開）
    if (!f || f.text === undefined || f.sym) { if (textSheetId) setTextSheetId(null); return; }
    if (textSheetId || activeTab === 'adjust') setTextSheetId(f.id);
  }, [selectedFloatingId]);
  // 畫面上每一段文字（含打開草稿時就有的）都先把字體與用到的字載好
  useEffect(() => {
    ensureTextFonts(floatingImages.filter(f => f.text !== undefined && !f.sym).map(f => ({ family: f.fontFamily || DEFAULT_FONT, text: f.text || '', bold: f.bold, italic: f.italic })));
  }, [floatingImages]);
  /* 進入「選中拍立得裡的照片」：拍立得已經選中、裡面有照片，原地點一下照片窗口（手指沒移動）。
     在整頁的捕獲階段聽，不動原本選取／拖曳的那套手勢 */
  const polaSelRef = useRef<string | null>(null); polaSelRef.current = selectedFloatingId;
  const patchTextLayerRef = useRef(patchTextLayer); patchTextLayerRef.current = patchTextLayer;
  const polaImgsRef = useRef(floatingImages); polaImgsRef.current = floatingImages;
  useEffect(() => {
    let down: { x: number; y: number; sel: string | null } | null = null;
    const pd = (e: PointerEvent) => { down = e.isPrimary ? { x: e.clientX, y: e.clientY, sel: polaSelRef.current } : null; };
    const pu = (e: PointerEvent) => {
      const d = down; down = null;
      if (!d || !d.sel || d.sel !== polaSelRef.current || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) return;
      const img = polaImgsRef.current.find(f => f.id === d.sel);
      if (!img || img.shape !== 'frame-polaroid' || !img.shapeFrameOpts) return;
      const g = polaScreenGeo(img);
      if (!g) return;
      const p = polaToLocal(g, e.clientX, e.clientY), fo = img.shapeFrameOpts;
      // 點在哪一格有照片的窗口（拍貼機四格各自一張）
      const hit = photoCellHit(img.width, img.height, fo, p.x, p.y);
      if (hit < 0) return;
      // 等原本這一下的點選處理完，再換成選中照片（拍立得本身取消選中）
      setTimeout(() => {
        if (hit !== (fo.cell ?? 0)) patchTextLayerRef.current?.(img.id, { shapeFrameOpts: { ...fo, ...switchPhotoCell(fo, hit) } });
        setSelectedFloatingId(null); setPolaPhotoId(img.id);
      }, 0);
    };
    document.addEventListener('pointerdown', pd, true);
    document.addEventListener('pointerup', pu, true);
    return () => { document.removeEventListener('pointerdown', pd, true); document.removeEventListener('pointerup', pu, true); };
  }, []);
  // 選了別的東西、換分頁時結束照片的選取
  useEffect(() => { if (selectedFloatingId) setPolaPhotoId(null); }, [selectedFloatingId]);
  useEffect(() => { setPolaPhotoId(null); }, [activeTab]);
  // 選中格子的編輯器一打開，就預熱它的即時特效管線
  const primedCellId=activeTab==='adjust'&&!selectedFloatingId&&selectedIndex!==null&&selectedLayoutId
    ?activePage?.layouts.find(l=>l.id===selectedLayoutId)?.images[selectedIndex]?.id:undefined;
  useEffect(()=>{if(primedCellId)primeCellPhoto(primedCellId);setEditingCell(primedCellId||null);},[primedCellId]);
  useEffect(()=>()=>setEditingCell(null),[]);
  const normalPreviewSize = useRef<{ width: number; height: number } | null>(null);
  const [containerMeasured, setContainerMeasured] = useState(false);
  const [draftReady, setDraftReady] = useState(false);
  // 草稿的圖片、筆跡、裁切位移都用工作區的邏輯像素。換裝置或面板時只調顯示倍率。
  const pageWidths = useRef(new Map<string, number>());
  const pageKey = (ratio: string, landscape: boolean) => ratio + (landscape ? '-h' : '-v');
  const rememberPageWidth = (ratio: string, landscape: boolean, width?: number) => {
    if (width && Number.isInteger(width) && width > 0 && width <= 450)
      pageWidths.current.set(pageKey(ratio, landscape), width);
  };
  const ratioUnits = (ratio: string, landscape: boolean) => {
    let ratioW = 1, ratioH = 1;
    if (ratio === '3:4') { ratioW = landscape ? 4 : 3; ratioH = landscape ? 3 : 4; }
    else if (ratio === '2:3') { ratioW = landscape ? 3 : 2; ratioH = landscape ? 2 : 3; }
    else if (ratio === '9:16') { ratioW = landscape ? 16 : 9; ratioH = landscape ? 9 : 16; }
    else if (ratio === '4:5') { ratioW = landscape ? 5 : 4; ratioH = landscape ? 4 : 5; }
    return { ratioW, ratioH };
  };
  /** 沒有記頁寬（或記的不能用）的舊作品：物件座標是照舊版畫面排的，舊版底部固定 max(36dvh − 6px, 304px)。
      新版底部只有一條，直接照現在的畫面算頁面會變大、物件全部跑位 → 用舊版的高度算回當時的頁寬 */
  const legacyPageWidth = (ratio: string, landscape: boolean) => {
    const el = containerRef.current, slot = gridRootRef.current?.querySelector<HTMLElement>('.cross-footer-slot');
    if (!el || !slot) return getRatioDimensions(ratio, landscape).width;
    const css = getComputedStyle(el), box = (a: string, b: string) => (parseFloat(a) || 0) + (parseFloat(b) || 0);
    const w = el.clientWidth - box(css.paddingLeft, css.paddingRight);
    const h = el.clientHeight - box(css.paddingTop, css.paddingBottom) + slot.getBoundingClientRect().height - Math.max(window.innerHeight * .36 - 6, 304);
    const { ratioW, ratioH } = ratioUnits(ratio, landscape);
    return ratioW * Math.max(1, Math.floor(Math.min(Math.min(450, Math.max(200, w - 8)) / ratioW, Math.max(200, h - 8) / ratioH)));
  };
  /** 打開作品時決定頁寬：有記而且能用就照記的，不然用舊版畫面算 */
  const restorePageWidth = (ratio: string, landscape: boolean, saved?: number) => {
    const ok = saved && Number.isInteger(saved) && saved > 0 && saved <= 450 && saved % ratioUnits(ratio, landscape).ratioW === 0;
    rememberPageWidth(ratio, landscape, ok ? saved : legacyPageWidth(ratio, landscape));
  };
  const getRatioDimensions = (ratio = selectedRatio, landscape = isLandscape, fit = false) => {
    if (activeTab === 'pages' && normalPreviewSize.current) return normalPreviewSize.current;
    const pad = 8;
    const maxW = Math.min(450, Math.max(200, containerSize.width - pad));
    /* 頁面下方要留得下握把和「⋯」（12/28：9:16 頂到底，兩顆被底部工具列蓋住一半） */
    const maxH = Math.max(200, idleViewportHeight.current - pad - PAGE_BTN_ROOM);
    const { ratioW, ratioH } = ratioUnits(ratio, landscape);
    /* 畫布尺寸必須是比例的整數倍。寬、高不各自 Math.round，不然標示為 3:4 的
       畫布實際會變成 341×454（不是 3:4）；一張嚴格 600×800 的照片無論怎麼
       等比縮放，都不可能同時貼齊四邊，預覽與導出自然會留下次像素白縫。
       用同一個整數單位生成兩邊，頁面與同長寬比照片才能數學上完全重合。 */
    const unit = Math.max(1, Math.floor(Math.min(maxW / ratioW, maxH / ratioH)));
    const stored = !fit && pageWidths.current.get(pageKey(ratio, landscape));
    const units = stored && stored % ratioW === 0 ? stored / ratioW : unit;
    return { width: ratioW * units, height: ratioH * units };
  };
  const { width: previewW, height: previewH } = getRatioDimensions();
  if (activeTab !== 'pages' && activeTab !== 'motion') normalPreviewSize.current = { width: previewW, height: previewH };

  /** 觸控結束後瀏覽器還會補送一次 click，兩邊都處理的話一次點擊會被算成兩次 */
  const touchHandledAtRef = useRef(0);
  /** 有東西被選取時，畫布就進入編輯狀態：手勢全部給選取物，不再左右滑動 */
  const anySelected = selectedIndex !== null || selectedFloatingId !== null || layoutSelected;
  /* 預覽放大到頁面幾乎蓋滿整個畫面（看不到旁邊的黑邊）時，已經沒有「空白處」可以點來取消選取：
     有東西選著的時候，下一次點擊（不是拖曳）先取消選取，再點一次才選東西。
     點在選中的那個東西本身、或它的按鈕／控制點上照舊（例如選了佈局再點格子）。 */
  const zoomTapSel = useRef({ selectedIndex, selectedFloatingId, selectedLayoutId, anySelected });
  zoomTapSel.current = { selectedIndex, selectedFloatingId, selectedLayoutId, anySelected };
  useEffect(() => {
    const host = containerRef.current;
    if (!host) return;
    let armed: { id: number; x: number; y: number; t: number } | null = null;
    const pageCovers = () => {
      const vr = workRect(host);
      const tol = 6;
      return Array.from(host.querySelectorAll<HTMLElement>('[data-page-id]')).some((pg: HTMLElement) => {
        const r = pg.getBoundingClientRect();
        return r.left <= vr.left + tol && r.right >= vr.right - tol && r.top <= vr.top + tol && r.bottom >= vr.bottom - tol;
      });
    };
    const down = (e: PointerEvent) => {
      if (armed) { armed = null; clearTimeout(longTimer); show(); }
      const sel = zoomTapSel.current;
      if (!e.isPrimary || !sel.anySelected || !pageCovers()) return;
      const t = e.target as Element | null;
      if (!t) return;
      if (t.closest('button,[role="button"],[data-stretch-handle],.cursor-nwse-resize,.cursor-nesw-resize,input,textarea')) return;
      if (sel.selectedFloatingId && t.closest(`[data-floating-id="${sel.selectedFloatingId}"]`)) return;
      if (sel.selectedLayoutId && t.closest(`[data-layout-id="${sel.selectedLayoutId}"]`)) {
        // 選中的是格子：點同一格照舊，點同一佈局的別格才算「別的東西」
        if (sel.selectedIndex === null) return;
        const cell = t.closest('[data-cell-id]');
        if (cell && Number(cell.getAttribute('data-cell-id')) === sel.selectedIndex) return;
      }
      armed = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() };
      /* 按下的這一刻，原本的處理器已經在選別的東西了，下一幀它的選中框就會畫出來，
         放開後才被取消 → 閃一幀。所以按著的期間整層選中框先藏起來（opacity，子層無法蓋過），
         確定是點擊就等取消選取真的畫完才放回來；變成拖曳／長按就立刻放回來。 */
      hide();
      clearTimeout(longTimer);
      longTimer = window.setTimeout(() => { if (armed) { armed = null; show(); } }, 600);
    };
    let hidden = false;
    let longTimer = 0;
    let restoreGen = 0;
    const hide = () => {
      const c = chromeLayerRef.current;
      restoreGen++;
      if (!c || hidden) return;
      hidden = true;
      c.style.opacity = '0';
    };
    const show = () => {
      restoreGen++;
      if (!hidden) return;
      hidden = false;
      const c = chromeLayerRef.current;
      if (c) c.style.opacity = '';
    };
    const showAfterPaint = () => {
      const gen = ++restoreGen;
      requestAnimationFrame(() => requestAnimationFrame(() => { if (gen === restoreGen) show(); }));
    };
    const move = (e: PointerEvent) => {
      const a = armed;
      if (!a || a.id !== e.pointerId) return;
      if (Math.hypot(e.clientX - a.x, e.clientY - a.y) > 8) { armed = null; clearTimeout(longTimer); show(); }
    };
    const up = (e: PointerEvent) => {
      const a = armed;
      if (!a || a.id !== e.pointerId) return;
      armed = null; clearTimeout(longTimer);
      if (Math.hypot(e.clientX - a.x, e.clientY - a.y) > 8 || performance.now() - a.t > 600) { show(); return; }
      // 等這一次點擊原本的處理（可能已經選了別的東西）都跑完，再一起取消
      setTimeout(() => {
        flushSync(() => {
          setSelectedFloatingId(null); setSelectedIndex(null); setSelectedLayoutId(null); setSelectedBrushId(null);
        });
        showAfterPaint();
      }, 0);
    };
    const cancel = (e: PointerEvent) => {
      if (!armed || armed.id !== e.pointerId) return;
      armed = null; clearTimeout(longTimer); show();
    };
    host.addEventListener('pointerdown', down, true);
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', cancel, true);
    return () => {
      clearTimeout(longTimer); show();
      host.removeEventListener('pointerdown', down, true); window.removeEventListener('pointermove', move, true); window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', cancel, true);
    };
  }, []);
  const [archiveFailed, setArchiveFailed] = useState(false);
  const [exportState, setExportState] = useState<'idle' | 'processing' | 'success'>('idle');
  /* 存好那一頁：成品影片自己有聲音，編輯畫面的影片先靜音（不然兩個聲音疊在一起）；回到編輯再打開 */
  useEffect(() => {
    if (exportState !== 'success') return;
    suspendPreviewAudio();
    return () => resumePreviewAudio();
  }, [exportState]);
  /* 存好了（成品頁）：匯出是記憶體用最多的時候，先把可以重建的快取放掉 ——
     不然按「繼續編輯」回去時再長一次，iPhone 可能直接把 App 重開（又播一次開場動畫） */
  useEffect(() => { if (exportState !== 'success') return; const t = setTimeout(() => trimMemory('background'), 400); return () => clearTimeout(t); }, [exportState]);

  const [exportOptionsOpen,setExportOptionsOpen]=useState(false);
  const picture = usePictureOutput();
  const setImageExportFormat = picture.setFormat;
  const imageExportFormat = picture.format === 'auto' || picture.format === 'dng' ? 'png' : picture.format;
  const [videoExportFormat,setVideoExportFormat]=useState<CollageVideoFormat>('auto');
  /** 圖片成品多寬：0＝照原圖能給的最大，其他＝寬幾像素 */
  const imageExportWidth = picture.width, setImageExportWidth = picture.setWidth;
  const [exportPageOpen,setExportPageOpen]=useState(false);
  const [videoExportFps,setVideoExportFps]=useState(0);
  /** 影片畫質＝短邊解析度（720／1080／1440／2160）；預設 1080p */
  const [videoExportQuality,setVideoExportQuality]=useState(1080);
  const exportOptionsRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!exportOptionsOpen)return;
    const close=(e:PointerEvent)=>{if(!exportOptionsRef.current?.contains(e.target as Node)&&!(e.target as Element).closest('[data-grid-export-options-toggle]'))setExportOptionsOpen(false);};
    document.addEventListener('pointerdown',close,true);return()=>document.removeEventListener('pointerdown',close,true);
  },[exportOptionsOpen]);
  /* 匯出時的進度。整批共用一個畫面（不是每頁各跑一次）：
       videoProg  —— 0～1；只有「這批裡有影片」才會有值，純圖片是 null
       videoLabel —— 每頁都是影片就是「正在匯出影片」，混到圖片就是「正在匯出成品」 */
  const [videoProg, setVideoProg] = useState<number | null>(null);
  /** 匯出被使用者中止（忙碌畫面上那顆出口鍵按下去）—— 錄影迴圈看到就收工 */
  const videoAbortRef = useRef(false);
  /* 「取消匯出」按下去要**真的**取消。
     只把錄影迴圈叫停是不夠的：那一輪 handleExport 還在往下跑，收完尾就照樣
     setExportState('success') —— 使用者明明按了取消，畫面卻跳到成品頁，
     那正是主人回報的那件事。
     這裡給每一次「使用者按下匯出」發一個號碼，取消時把號碼往前推一格；
     那一輪回頭看到號碼變了就知道自己已經被作廢，安安靜靜收工。
     背景那些 silent 的匯出（IG 預覽、歷史紀錄縮圖）不吃這個號碼，
     所以取消一次不會順手把背景的工作也殺掉。 */
  const exportRunRef = useRef(0);
  const [videoLabel, setVideoLabel] = useState('正在匯出成品');
  useEffect(() => exportPageProgress(videoProg), [videoProg]);
  /* 匯出頁上會播成品影片：後面編輯畫面的聲音先關掉 */
  useEffect(() => { if (!exportPageOpen) return; suspendPreviewAudio(); return () => resumePreviewAudio(); }, [exportPageOpen]);
  // 每頁存一個檔。物件網址同步存一份到 ref，收掉時才不必讓每個使用的地方都依賴這個 state
  const [finalImages, setFinalImages] = useState<string[]>([]);
  /** 每一頁匯出的是圖片還是影片（有影片圖層的那一頁會輸出影片） */
  const [finalKinds, setFinalKinds] = useState<('image' | 'video')[]>([]);
  const finalImagesRef = useRef<string[]>([]);
  const archivedOutputRef = useRef<{output:string;done:Promise<boolean>;id:string}|null>(null);
  /** 分塊存的頁：成品網址 → 顯示用的小張（存到相簿的永遠是原尺寸） */
  const [finalPreviews, setFinalPreviews] = useState<Record<string, string>>({});
  const finalPreviewsRef = useRef<Record<string, string>>({});
  const resultStripRef = useRef<HTMLDivElement>(null);

  /** 匯出完成的預覽一定要從第一頁開始，不要停在剛才編輯的那一頁。 */
  const [resultIdx, setResultIdx] = useState(0);
  useEffect(() => {
    if (finalImages.length === 0) return;
    const el = resultStripRef.current;
    if (!el) return;
    /* 第一張、最後一張要能停在正中間：左右留白照「那一張實際多寬」算。
       原本假設每張都是 80vw 寬，但很多比例（例如 9:16）是被高度限制住、實際比較窄，第一張就偏左；
       圖還沒載入時寬度是 0，偏得更多。每次圖載入、尺寸改變都重算一次，並回到第一張 */
    let userMoved = false;
    const pad = () => {
      const kids = Array.from(el.children) as HTMLElement[];
      if (!kids.length) return;
      // 電腦版寬螢幕是換行排列、不左右捲：不加留白
      const ox = getComputedStyle(el).overflowX;
      if (ox !== 'auto' && ox !== 'scroll') { el.style.paddingLeft = el.style.paddingRight = ''; return; }
      const w = el.clientWidth;
      const first = kids[0].offsetWidth, last = kids[kids.length - 1].offsetWidth;
      if (!first || !w) return;
      el.style.paddingLeft = `${Math.max(0, (w - first) / 2)}px`;
      el.style.paddingRight = `${Math.max(0, (w - last) / 2)}px`;
      if (!userMoved) el.scrollLeft = 0;
    };
    const onUser = () => { userMoved = true; };
    el.addEventListener('touchstart', onUser, { passive: true });
    el.addEventListener('wheel', onUser, { passive: true });
    const media = Array.from(el.querySelectorAll<HTMLElement>('img,video')) as HTMLElement[];
    for (const m of media) { m.addEventListener('load', pad); m.addEventListener('loadedmetadata', pad); }
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(pad) : null;
    ro?.observe(el); for (const k of Array.from(el.children) as HTMLElement[]) ro?.observe(k);
    pad();
    el.scrollLeft = 0;
    setResultIdx(0);
    const t = setTimeout(pad, 60);
    return () => {
      clearTimeout(t); ro?.disconnect();
      el.removeEventListener('touchstart', onUser); el.removeEventListener('wheel', onUser);
      for (const m of media) { m.removeEventListener('load', pad); m.removeEventListener('loadedmetadata', pad); }
    };
  }, [finalImages, exportState]);
  /* 頁數只放一個，固定在圖片下面 —— 跟著捲到中間的那一頁走，
     不用每張圖底下都掛一個。用 rAF 跟捲動，慣性滑完也對得上。 */
  useEffect(() => {
    const el = resultStripRef.current;
    if (!el || finalImages.length < 2) return;
    let raf = 0;
    const pick = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const mid = r.left + r.width / 2;
      let best = 0, bestD = Infinity;
      Array.from(el.children).forEach((ch: Element, i: number) => {
        const c = ch.getBoundingClientRect();
        const d = Math.abs((c.left + c.width / 2) - mid);
        if (d < bestD) { bestD = d; best = i; }
      });
      setResultIdx(best);
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(pick); };
    el.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    pick();
    return () => {
      el.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [finalImages, exportState]);

  const clearFinalImages = useCallback((keepForTransition = false) => {
    const urls = [...new Set([...finalImagesRef.current, ...Object.values(finalPreviewsRef.current)])];
    finalImagesRef.current = [];
    finalPreviewsRef.current = {};
    setFinalPreviews({});
    setFinalImages([]);
    setFinalKinds([]);
    const release = () => urls.forEach(url => URL.revokeObjectURL(url));
    if (!keepForTransition) release();
    return release;
  }, []);
  useEffect(() => () => { finalImagesRef.current.forEach(u => URL.revokeObjectURL(u)); Object.keys(finalPreviewsRef.current).map(k => finalPreviewsRef.current[k]).forEach(u => URL.revokeObjectURL(u)); }, []);
  /** 頁面順序模式：操作欄往下滑、畫布往下移到中央、每一頁下面出現握把與刪除鍵 */
  const pagesMode = activeTab === 'pages' || crossDirectSort;
  // 移位的頁面、照片和向量線條每一格用同一個姿態。各自用 CSS 過渡的話，會在不同的提交或合成畫格開始
  useLayoutEffect(() => {
    if (!pagesMode || pageDragIdx === null) {
      sortShiftFrameRef.current = {};
      setSortShiftFrame({});
      return;
    }
    const from = { ...sortShiftFrameRef.current };
    const target: Record<number, number> = {};
    for (let i = 0; i < pages.length; i++) {
      target[i] = pageDragTo !== null && pageDragIdx < pageDragTo && i > pageDragIdx && i <= pageDragTo
        ? -previewW : pageDragTo !== null && pageDragTo < pageDragIdx && i >= pageDragTo && i < pageDragIdx
          ? previewW : 0;
    }
    const start = performance.now();
    let raf = 0;
    const tick = () => {
      const t = Math.min(1, (performance.now() - start) / 220);
      const q = 1 - Math.pow(1 - t, 3);
      const pose: Record<number, number> = {};
      for (const key of Object.keys(target)) {
        const i = Number(key);
        pose[i] = (from[i] ?? 0) + (target[i] - (from[i] ?? 0)) * q;
      }
      sortShiftFrameRef.current = pose;
      flushSync(() => setSortShiftFrame(pose));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [pagesMode, pageDragIdx, pageDragTo, previewW, pages.length]);
  if (!pagesMode && !pagesVisual) {
    sortOriginalIndices.current = null;
    sortObjectOwners.current = null;
  } else if (pagesMode && !sortOriginalIndices.current) {
    sortOriginalIndices.current = new Map(pages.map((p, i) => [p.id, i]));
    sortObjectOwners.current = new Map(floatingImages.map(f =>
      [f.id, pages[pageOfFloating(f, previewW, pages.length)].id]));
  }

  /** 動畫目標只看目前這一頁，而且影片永遠不是動畫目標。 */
  const motionItems = useMemo(() => floatingImages.filter(item =>
    !item.isVideo && pageOfFloating(item, previewW, pages.length) === activePageIndex,
  ), [floatingImages, previewW, pages.length, activePageIndex]);
  const pageVideoItems = useMemo(() => floatingImages.filter(item =>
    item.isVideo && pageOfFloating(item, previewW, pages.length) === activePageIndex,
  ), [floatingImages, previewW, pages.length, activePageIndex]);
  const motionHold = activePage.motionHold ?? 8;
  const setMotionHold = useCallback((seconds: number) => {
    setPages(prev => prev.map((page, index) => index === activePageIndex
      ? { ...page, motionHold: seconds }
      : page));
  }, [activePageIndex]);
  const hasConfiguredMotion = useCallback((item: FloatingImage) => {
    const cfg = classicObjectMotionOf(item.mo);
    return !item.isVideo && (cfg.in !== 'none' || cfg.idle !== 'none');
  }, []);
  /** 泡泡的每個小單位都保留完整果凍時間；符號越長，整段自然越長。
      相位也沿用創意拼圖的 id 雜湊，預覽、重播與匯出才會完全一致。 */
  const timedMotionConfig = useCallback((item: FloatingImage) => {
    const raw = classicObjectMotionOf(item.mo);
    /* 圖片原本的旋轉已改為透明度呼吸；舊草稿也直接遷移。 */
    const cfg = item.text === undefined && !item.shape && raw.idle === 'spin'
      ? { ...raw, idle: 'image-breathe' }
      : raw;
    if (!item.sym || cfg.in !== 'bubble') return cfg;
    const units = Math.max(1, countSymbolAnimationBeats(item.text || item.sym));
    return units > 1 ? { ...cfg, dur: cfg.dur * (1 + (units - 1) * .2) } : cfg;
  }, []);
  const motionPhase = useCallback((item: FloatingImage, index: number) => {
    let hash = 0;
    for (let i = 0; i < item.id.length; i++) hash = (hash * 31 + item.id.charCodeAt(i)) >>> 0;
    return (hash % 628) / 100 + index * .7;
  }, []);
  const frameForItem = useCallback((item: FloatingImage, index: number, time: number): ObjectMotionFrame => {
    /* 花式排列一顆一顆分開動的動畫（見 utils/fancyMotion）：整組那一套照跑，每顆星星的樣子接在 kind 後面 */
    if (isFancyKind(item.shape) && (isFancyMotion(item.mo?.in) || isFancyMotion(item.mo?.idle))) {
      const c0 = timedMotionConfig(item), tag = fancyMotionTag(c0 as any, time), g = fancyGroupMotion(c0 as any, time);
      const fr = objectMotionFrame(g.cfg as any, g.time, motionPhase(item, index));
      return (tag ? { ...fr, scoreAnim: tag } : fr) as any;
    }
    /* 樂譜果凍ll：整張不動（常駐照跑），進度交給樂譜自己畫：前四成畫五線譜，後面音符一顆一顆彈出來 */
    if (item.mo?.in === 'score-seq' && scoreCanRandom(item.shape)) {
      // 滑桿 50 的實際速度＝舊刻度 90（看起來仍是 50）
      const cfg = timedMotionConfig(item), total = Math.max(.8, cfg.dur * 4.5 * motionDurationFromUi(90) / motionDurationFromUi(50));
      const fr = objectMotionFrame({ ...cfg, in: 'none' } as any, time, motionPhase(item, index));
      const sa = Math.max(0, Math.min(1, (time - cfg.delay) / total));
      return (sa < 1 ? { ...fr, scoreAnim: sa } : fr) as any;
    }
    /* 散落圖形邊框：整個邊框不動，每一顆圖形各自跑（果凍I 同時、果凍II 從左上順時針一顆一顆） */
    if (isScatterFrame(item.shape) && !String(item.mo?.in || '').startsWith('lab-') && !String(item.mo?.idle || '').startsWith('lab-')) {
      const cfg = timedMotionConfig(item), phase = motionPhase(item, index);
      const seq = cfg.in === 'pop-seq', POP = Math.min(.5, cfg.dur * .45);
      return { k: 1, dx: 0, dy: 0, rot: 0, a: 1, fx: 1, scatterItem: (rank: number, n: number, idx: number) => {
        const step = seq && n > 1 ? Math.max(0, (cfg.dur - POP) / (n - 1)) : 0;
        const breathe = cfg.idle === 'scatter-breathe';
        const c = { ...(seq ? { ...cfg, in: 'pop', delay: cfg.delay + rank * step, dur: POP } : cfg), ...(breathe ? { idle: 'none' } : {}) };
        const fr = objectMotionFrame(c, time, phase + idx * .7 + (idx * 2.399) % 6.28);
        if (!breathe) return fr;
        // 呼吸：只改透明度；每顆自己的快慢，從全亮開始
        const end = c.in === 'none' ? 0 : c.delay + Math.max(.01, c.dur);
        if (time < end) return fr;
        const rate = .82 + (((idx * 2654435761) >>> 0) % 3600) / 10000;
        const pulse = (Math.cos((time - end) * Math.max(.35, cfg.speed) * 1.75 * rate) + 1) / 2;
        return { ...fr, a: fr.a * (1 - Math.min(1, cfg.amp / 100) * (1 - pulse)) };
      } } as ObjectMotionFrame;
    }
    return objectMotionFrame(timedMotionConfig(item), time, motionPhase(item, index));
  }, [timedMotionConfig, motionPhase]);
  /* 佈局也是動畫目標：整組佈局＝一張圖片，套跟圖片同一套（波浪由 paintLayoutWave 切片）。 */
  const motionLayouts = activePage.layouts;
  const layoutMotionCfg = useCallback((lay: LayoutItem): ObjectMotionConfig => {
    const raw = classicObjectMotionOf(lay.mo);
    return raw.idle === 'spin' ? { ...raw, idle: 'image-breathe' } : raw;
  }, []);
  const layoutHasMotion = useCallback((lay: LayoutItem) => {
    const cfg = classicObjectMotionOf(lay.mo);
    return cfg.in !== 'none' || cfg.idle !== 'none';
  }, []);
  const layoutMotionFrame = useCallback((lay: LayoutItem, time: number) => {
    let hash = 0;
    for (let i = 0; i < lay.id.length; i++) hash = (hash * 31 + lay.id.charCodeAt(i)) >>> 0;
    return objectMotionFrame(layoutMotionCfg(lay), time, (hash % 628) / 100);
  }, [layoutMotionCfg]);
  const sceneMotionRef = useRef(false);
  sceneMotionRef.current = floatingImages.some(hasConfiguredMotion);
  const anyClassicMotion = useMemo(
    () => floatingImages.some(hasConfiguredMotion) || pages.some(page => page.layouts.some(layoutHasMotion)),
    [floatingImages, hasConfiguredMotion, pages, layoutHasMotion],
  );
  /** 佈局的波浪：跟圖片一樣把畫面切成直條做正弦位移。來源是佈局自己那張照片畫布
      （data-layout-photo-surface，照它的 CSS 矩陣貼過來），畫在一張疊在上面的畫布，
      波浪播放期間把原本那層藏起來；不是波浪就收掉、原本那層回來。 */
  const layoutWaveScratch = useRef(new WeakMap<HTMLElement, HTMLCanvasElement>());
  const paintLayoutWave = useCallback((el: HTMLElement, lay: LayoutItem, f: ObjectMotionFrame | null, w: number, h: number, transform: string) => {
    const host = el.parentElement;
    let ov = host?.querySelector<HTMLCanvasElement>(':scope > canvas[data-layout-wave]') || null;
    const src = el.querySelector<HTMLCanvasElement>('canvas[data-layout-photo-surface]');
    const waving = !!f && f.gridWave !== undefined && (f.waveMix ?? 1) > 1e-5 && !!src && src.width > 0 && src.style.display !== 'none';
    if (!waving || !host || !src || !f) {
      if (ov && ov.style.display !== 'none') ov.style.display = 'none';
      if (el.style.visibility) el.style.visibility = '';
      return;
    }
    const cfg = layoutMotionCfg(lay);
    const amp = Math.min(10, h * .065) * Math.max(.15, cfg.amp / 100) * (f.waveMix ?? 1);
    const pad = Math.ceil(amp + 2);
    const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    const W = Math.max(1, Math.round(w * dpr)), H = Math.max(1, Math.round((h + pad * 2) * dpr));
    if (!ov) {
      ov = document.createElement('canvas');
      ov.dataset.layoutWave = lay.id;
      ov.style.cssText = 'position:absolute;left:0;pointer-events:none;';
      host.insertBefore(ov, el.nextSibling);
    }
    if (ov.width !== W) ov.width = W;
    if (ov.height !== H) ov.height = H;
    Object.assign(ov.style, { display: 'block', top: `${-pad}px`, width: `${w}px`, height: `${h + pad * 2}px`,
      transform, transformOrigin: `${w / 2}px ${pad + h / 2}px`, opacity: el.style.opacity, zIndex: '1' });
    let scratch = layoutWaveScratch.current.get(el);
    if (!scratch) { scratch = document.createElement('canvas'); layoutWaveScratch.current.set(el, scratch); }
    if (scratch.width !== W) scratch.width = W;
    if (scratch.height !== H) scratch.height = H;
    const sg = scratch.getContext('2d'), ctx = ov.getContext('2d');
    if (!sg || !ctx) return;
    // 照片畫布在佈局框裡的位置＝它的 CSS 矩陣（transform-origin 0 0）
    const m = /matrix\(([^)]+)\)/.exec(src.style.transform || '');
    const [a, b, c, d, e, g] = m ? m[1].split(',').map(Number) : [1, 0, 0, 1, 0, 0];
    const cssW = parseFloat(src.style.width) || w, cssH = parseFloat(src.style.height) || h;
    sg.setTransform(1, 0, 0, 1, 0, 0); sg.clearRect(0, 0, W, H);
    sg.setTransform(dpr * a, dpr * b, dpr * c, dpr * d, dpr * e, dpr * (g + pad));
    sg.imageSmoothingEnabled = true; sg.imageSmoothingQuality = 'high';
    sg.drawImage(src, 0, 0, cssW, cssH);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H);
    const reveal = f.gridReveal === undefined ? 1 : Math.max(0, Math.min(1, f.gridReveal));
    const shownW = W * reveal, A = amp * dpr, phase = f.gridWave!;
    const warped = waveWarp(scratch, 0, 0, W, H, A, 1 / W, -phase, shownW);
    if (warped) ctx.drawImage(warped.canvas, 0, 0, warped.w, warped.h, 0, -warped.padY, warped.w, warped.h);
    el.style.visibility = 'hidden';
  }, [layoutMotionCfg]);
  /** 選中的物件有動畫時，選取框（data-chrome-motion）跟著同一格動；工具列藥丸不在這一層，維持不動。
      外框容器已經轉了物件本身的角度，所以位移要轉回那個座標系。 */
  const chromeMotionRef = useRef({ selectedFloatingId: null as string | null, floatingImages, hasConfiguredMotion, frameForItem });
  chromeMotionRef.current = { selectedFloatingId, floatingImages, hasConfiguredMotion, frameForItem };
  const paintChromeMotion = useCallback((time: number) => {
    const { selectedFloatingId: id, floatingImages: items, hasConfiguredMotion: on, frameForItem: frameOf } = chromeMotionRef.current;
    document.querySelectorAll<HTMLElement>('[data-chrome-motion]').forEach(el => {
      const index = el.dataset.chromeMotion === id ? items.findIndex(f => f.id === id) : -1;
      const item = index >= 0 ? items[index] : null;
      if (!item || !on(item) || !motionModeRef.current) { if (el.style.transform) el.style.transform = ''; return; }
      const f = frameOf(item, index, time), w = el.offsetWidth, h = el.offsetHeight;
      const r = -((item.rotation || 0) * Math.PI) / 180, vx = f.dx * w, vy = f.dy * h;
      el.style.transform = `translate(${vx * Math.cos(r) - vy * Math.sin(r)}px, ${vx * Math.sin(r) + vy * Math.cos(r)}px) scale(${f.k * (f.fx ?? 1)}, ${f.k}) rotate(${f.rot}deg)`;
    });
  }, []);
  /** 佈局的動畫直接寫在它那一層 DOM 上（data-layout-motion），每一格不重畫 React。
      只有目前這一頁的佈局會動；其餘（或沒有設定動畫的）一律清回原位。 */
  const layoutMotionRef = useRef({ pages, activePageIndex, layoutHasMotion, layoutMotionFrame });
  layoutMotionRef.current = { pages, activePageIndex, layoutHasMotion, layoutMotionFrame };
  const paintLayoutMotion = useCallback((time: number) => {
    const { pages: all, activePageIndex: active, layoutHasMotion: on, layoutMotionFrame: frameOf } = layoutMotionRef.current;
    all.forEach((page, index) => page.layouts.forEach(lay => {
      const el = document.querySelector<HTMLElement>(`[data-layout-motion="${CSS.escape(lay.id)}"]`);
      if (!el) return;
      const chrome = document.querySelector<HTMLElement>(`[data-layout-chrome-motion="${CSS.escape(lay.id)}"]`);
      if (index !== active || !on(lay) || !(motionModeRef.current || motionEaseRef.current?.out)) {
        if (chrome?.style.transform) chrome.style.transform = '';
        if (el.style.transform || el.style.opacity) { el.style.transform = ''; el.style.opacity = ''; }
        paintLayoutWave(el, lay, null, 0, 0, '');
        return;
      }
      const e = motionEaseRef.current, f0 = frameOf(lay, time), f = e ? easeMotionFrame(f0, smooth(e.w), e.out, classicObjectMotionOf(lay.mo).in !== 'none') : f0, w = el.offsetWidth, h = el.offsetHeight;
      const transform = `translate3d(${f.dx * w}px, ${f.dy * h}px, 0) scale(${f.k * (f.fx ?? 1)}, ${f.k}) rotate(${f.rot}deg)`;
      el.style.transform = transform;
      el.style.opacity = String(Math.max(0, Math.min(1, f.a)));
      if (chrome) chrome.style.transform = transform;
      paintLayoutWave(el, lay, f, w, h, transform);
    }));
  }, [paintLayoutWave]);
  const easedFrame = (f: ObjectMotionFrame, entrance: string) => { const e = motionEaseRef.current; return e ? easeMotionFrame(f, smooth(e.w), e.out, entrance !== 'none') : f; };
  const sceneMotionFrame = useCallback((item: FloatingImage, index: number) =>
    /* 只有在動畫頁才播放：其他頁一律畫靜止的樣子（儲存影片走自己的時間，不受影響） */
    (motionModeRef.current || motionEaseRef.current?.out) && hasConfiguredMotion(item) ? easedFrame(frameForItem(item, index, motionClockRef.current), classicObjectMotionOf(item.mo).in) : null,
  [hasConfiguredMotion, frameForItem]);
  const needsDomMotion = useCallback((item: FloatingImage) => {
    if (item.shape || item.text !== undefined || !hasConfiguredMotion(item)) return false;
    const cfg = classicObjectMotionOf(item.mo);
    // 沒套濾鏡的照片已經直接在 ClassicVectorScene 裡動。為了這些畫格重新 render 整個編輯器是重複工作，
    // 頁面上有影片加動畫照片時拖動會很吃力
    return cfg.in === 'grid-wave' || cfg.idle === 'grid-wave'
      || !!item.feather || !!item.imgGlow || !!item.imgStrokeWidth
      || isImgShaped(item.imgShape) || hasPhotoFx(item.fx);
  }, [hasConfiguredMotion]);
  const hasDomMotion = useMemo(() => floatingImages.some(needsDomMotion),
    [floatingImages, needsDomMotion]);
  const [pageVideoDuration, setPageVideoDuration] = useState(0);
  useEffect(() => {
    let alive = true;
    if (!pageVideoItems.length) { setPageVideoDuration(0); return; }
    const videos = pageVideoItems.map(item => getPreviewVideo(item.src));
    const update = () => {
      if (!alive) return;
      const duration = Math.max(0, ...videos.map(v => Number.isFinite(v.duration) ? v.duration : 0));
      if (duration > 0) setPageVideoDuration(duration);
    };
    videos.forEach(v => v.addEventListener('loadedmetadata', update));
    update();
    return () => {
      alive = false;
      videos.forEach(v => v.removeEventListener('loadedmetadata', update));
    };
  }, [pageVideoItems]);

  /** 跟創意拼圖相同：最後一個物件完成進場後，再停留指定秒數才循環。 */
  const motionTotal = useMemo(() => {
    if (pageVideoItems.length && pageVideoDuration > 0) return pageVideoDuration;
    let end = 1.2;
    motionItems.forEach((item) => {
      const cfg = timedMotionConfig(item);
      if (cfg.in !== 'none') end = Math.max(end, cfg.delay + Math.max(.01, isFancyMotion(cfg.in) ? fancyEntryDur(cfg.dur) : cfg.dur));
    });
    motionLayouts.forEach((lay) => {
      const cfg = layoutMotionCfg(lay);
      if (cfg.in !== 'none') end = Math.max(end, cfg.delay + Math.max(.01, isFancyMotion(cfg.in) ? fancyEntryDur(cfg.dur) : cfg.dur));
    });
    return end + Math.max(0, motionHold);
  }, [motionItems, motionLayouts, layoutMotionCfg, motionHold, pageVideoItems.length, pageVideoDuration, timedMotionConfig]);

  const replayMotion = useCallback(() => {
    motionClockRef.current = 0;
    setMotionTime(0);
    setMotionPlaying(true);
    setMotionRunSeq(n => n + 1);
    pageVideoItems.forEach(item => {
      const video = getPreviewVideo(item.src);
      try { video.currentTime = 0; } catch { /* metadata 還沒完成時下一次播放會自己從頭 */ }
      video.play().catch(() => {});
    });
  }, [pageVideoItems]);

  const chooseMotionTarget = useCallback((id: string) => {
    if (!motionItems.some(item => item.id === id) && !motionLayouts.some(lay => lay.id === id)) return;
    setMotionTargetId(id);
    setMotionFlash({ id, nonce: Date.now() });
    if (motionFlashTimerRef.current) window.clearTimeout(motionFlashTimerRef.current);
    motionFlashTimerRef.current = window.setTimeout(() => setMotionFlash(null), 850);
  }, [motionItems, motionLayouts]);
  useEffect(() => () => {
    if (motionFlashTimerRef.current) window.clearTimeout(motionFlashTimerRef.current);
  }, []);

  const motionBarHeight = 57;
  /* 動畫頁頁面上、下各留 5 點（12/28 使用者：上下預留的空間減半再減半，原本各 20）；控制列離欄位 8 點 */
  const MOTION_PAGE_GAP = 5, MOTION_BAR_GAP = 8;
  const motionSheetActive = activeTab === 'motion' && !crossClosing;
  /* 進動畫頁：每個物件「不能拖、只能點」這些設定晚兩格才換。東西很多時一起換要重畫上百個物件，
     頁面縮小那段系統動畫就得等它做完才開始（96 個實測 140 毫秒）。先讓縮放動起來，重畫放在它底下做，畫面一樣。離開時照舊馬上換 */
  const [motionItemsOn, setMotionItemsOn] = useState(activeTab === 'motion');
  useEffect(() => {
    if (activeTab !== 'motion') { setMotionItemsOn(false); return; }
    let id = requestAnimationFrame(() => { id = requestAnimationFrame(() => setMotionItemsOn(true)); });
    return () => cancelAnimationFrame(id);
  }, [activeTab]);
  const motionSettled = activeTab === 'motion' && motionItemsOn;
  /* 進動畫頁要歸零、開始播、選好預設目標：跟進去的那次畫面一起定好。
     以前畫完才在 effect 裡設，整個編輯頁會馬上再畫一次（35 毫秒），剛好擋在系統縮放動畫開始之前 */
  const [motionShown, setMotionShown] = useState(motionSheetActive);
  if (motionShown !== motionSheetActive) {
    setMotionShown(motionSheetActive);
    if (motionSheetActive) {
      setMotionTime(0); setMotionRunSeq(n => n + 1); setMotionPlaying(true);
      if (!motionTargetId || (!motionItems.some(f => f.id === motionTargetId) && !motionLayouts.some(l => l.id === motionTargetId))) setMotionTargetId(motionLayouts[0]?.id || motionItems[0]?.id || null);
    }
  }

  const wasMotionTabRef = useRef(false), easeDomRef = useRef(false);
  easeDomRef.current = hasDomMotion;
  useEffect(() => {
    const entering = motionSheetActive && !wasMotionTabRef.current;
    // 進入、離開動畫頁都把目前選中的東西放掉
    if ((motionSheetActive) !== wasMotionTabRef.current) {
      setSelectedFloatingId(null); setSelectedBrushId(null); setSelectedIndex(null); setSelectedLayoutId(null);
    }
    if (entering) {
      motionClockRef.current = 0;   // 其餘的在畫第一次時就定好了（motionShown）
    }
    // 動畫只在動畫頁播放。離開時時鐘歸零，所有物件畫回靜止的樣子；下次進來從頭播。
    if (motionSheetActive) setMotionPlaying(true);
    else if (wasMotionTabRef.current) {
      const rest = () => { motionClockRef.current = 0; setMotionTime(0); vectorScene.flush(); paintLayoutMotion(0); paintChromeMotion(0); };
      const ease = motionEaseRef.current;
      if (!ease?.out || !anyClassicMotion) { motionEaseRef.current = null; rest(); }
      else {   // 0.2 秒平順回到靜止的樣子，不是一格跳回去
        let last = performance.now();
        const step = () => {
          if (motionEaseRef.current !== ease) return;   // 又切進動畫頁
          const now = performance.now(); ease.w = Math.max(0, ease.w - Math.min(34, now - last) / 200); last = now;
          if (ease.w <= 0) { motionEaseRef.current = null; rest(); setMotionEaseTick(n => n + 1); return; }
          if (sceneMotionRef.current) vectorScene.flush();
          paintLayoutMotion(motionClockRef.current);
          if (easeDomRef.current) setMotionEaseTick(n => n + 1);
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }
    }
    wasMotionTabRef.current = motionSheetActive;
  }, [motionSheetActive, anyClassicMotion]);

  /* 經典拼圖動畫使用與創意拼圖相同的「進場結束後 0.72 秒平順交棒」時間函式。
     每格只更新一個輕量時間值；照片／文字／符號都不改寫幾何資料，因此動畫
     不會污染草稿，也不會在停止後留下偏移。 */
  useEffect(() => {
    // 動畫只在動畫頁播放；離開動畫頁就停在靜止的樣子
    if (!motionSheetActive) return;
    if (!motionPlaying) { if (motionEaseRef.current && motionEaseRef.current.w > 0) { motionEaseRef.current = null; vectorScene.flush(); paintLayoutMotion(motionClockRef.current); setMotionEaseTick(n => n + 1); } return; }
    let raf = 0;
    let started = performance.now() - motionClockRef.current * 1000;
    let last = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      /* 某一格畫很久（第一次做星芒貼圖等）時，一格最多只往前走 1/30 秒，
         進場動畫才不會被那幾格吃掉、只剩頭尾兩格。 */
      /* 只有真正的卡頓（超過 0.1 秒）才扣時間；一般稍慢的格子照實際時間走，動畫不會一格一格變慢。 */
      if (now - last > 100) started += now - last - 1000 / 30;
      const ease = motionEaseRef.current;
      if (ease) {   // 剛進動畫頁：先從靜止的樣子平順接到第 0 秒，接完時鐘才開始走
        ease.w += Math.min(34, now - last) / 240; started = now;
        if (ease.w >= 1) motionEaseRef.current = null;
        if (hasDomMotion) setMotionEaseTick(n => n + 1);
      }
      last = now;
      // 動畫播放中，背景暖機（特效著色器編譯等）一律延後，不插進動畫中間
      deferHeavyWork(400);
      /* 預覽不再鎖 30fps，每一個螢幕刷新都更新：一般 iPhone 為 60fps，
         ProMotion 與高幀影片所在裝置則可跟到 120fps。 */
      const t = ((now - started) / 1000) % motionTotal;
      motionClockRef.current = t;
      // 只用畫布的動畫跟創意拼圖一樣，時鐘直接驅動繪製。不要每次單位脈衝都重建整個編輯器
      // 沒有任何貼圖／照片在動時不重畫（只有佈局在動的話，整頁大的邊框不用每格重畫）
      if (sceneMotionRef.current) vectorScene.flush();
      paintLayoutMotion(t);
      paintChromeMotion(t);
      if (hasDomMotion) setMotionTime(t);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [motionSheetActive, motionPlaying, motionTotal, motionRunSeq, anyClassicMotion, hasDomMotion, vectorScene, paintLayoutMotion, paintChromeMotion]);
  // 動畫拿掉、換頁或停住時：沒有動畫的佈局要回到原位（不能停在最後一格）
  useLayoutEffect(() => { paintLayoutMotion(motionClockRef.current); }, [pages, activePageIndex, paintLayoutMotion]);
  useLayoutEffect(() => { paintChromeMotion(motionClockRef.current); }, [selectedFloatingId, floatingImages, paintChromeMotion]);
  useEffect(() => {
    if (!motionSheetActive) return;
    setSelectedFloatingId(null);
    setSelectedBrushId(null);
    setSelectedIndex(null);
    setSelectedLayoutId(null);
    setInlineEditId(null);
    if (!motionTargetId || (!motionItems.some(f => f.id === motionTargetId) && !motionLayouts.some(l => l.id === motionTargetId))) {
      setMotionTargetId(motionLayouts[0]?.id || motionItems[0]?.id || null);
    }
  }, [motionSheetActive, activePageIndex, motionItems, motionLayouts, motionTargetId]);

  /* 每一頁有自己的動畫時間軸。滑到另一頁時從該頁第 0 幀開始，避免沿用
     上一頁的循環位置；影片也一起歸零，畫面與下方播放鍵保持同一時間。 */
  useEffect(() => {
    motionClockRef.current = 0;
    setMotionTime(0);
    setMotionRunSeq(n => n + 1);
    pageVideoItems.forEach(item => {
      const video = getPreviewVideo(item.src);
      try { video.currentTime = 0; } catch { /* metadata 未完成時維持待播 */ }
    });
  }, [activePageIndex]);

  /* 動畫頁的播放／暫停也控制該頁影片；離開動畫頁則恢復影片正常播放。 */
  useEffect(() => {
    const videos = pageVideoItems.map(item => getPreviewVideo(item.src));
    videos.forEach(video => {
      if (motionSheetActive && !motionPlaying) video.pause();
      else video.play().catch(() => {});
    });
  }, [motionSheetActive, motionPlaying, pageVideoItems]);
  const pagesModeRef = useRef(false);
  pagesModeRef.current = pagesMode;
  /** 排頁面時整排頁面縮成一半（用 transform，不動 previewW/H） */
  /* --- 雙指縮放預覽 ---
     整排頁面本來就有一套縮放機制（排頁面模式用的 k），這裡沿用同一套：
     使用者的倍率就是「沒有在排頁面時的 k」。這樣捲動幾何、頁面置中、
     底下那排按鈕的定位全部自動跟著對，不必再開一條平行的邏輯。 */
  const [userZoom, setUserZoom] = useState(1);
  const fullWidth = getRatioDimensions(selectedRatio, isLandscape, true).width;
  /* 進場的預設大小（12/28 使用者）：頁面置中，右邊剛好露出三分之一顆加號按鈕、還看不到加號的圖標。
     加號在頁面右邊 12 點、直徑 40，圖標從第 13 點左右開始 → 露出 12 點。高的比例（9:16）本來就比這個窄，照舊 */
  const fitWidth = Math.min(fullWidth, Math.max(120, containerSize.width - 2 * (12 + 12)));
  const lastFit = useRef(1), sharpFit = useRef(1);
  /* ── 切換比例、直式／橫式的過渡（utils/crosspagePageMorph.ts）──
     頁面框、物件、佈局從現在看到的樣子一路走到新的樣子；跟倍率、垂直位置同一個時鐘。 */
  const pageMorphRef = useRef<PageMorph | null>(null);
  /** 畫面上這一刻的頁面大小（內容單位）：平常＝previewW／previewH，過渡中＝中間值 */
  const stripSizeRef = useRef({ w: previewW, h: previewH });
  const shownPageRef = useRef<{ w: number; h: number; k: number } | null>(null);
  const morphKeyRef = useRef<{ key: string; ready: boolean; w: number; h: number } | null>(null);
  const layoutsById = () => new Map(pagesRef.current.flatMap(p => p.layouts.map(l => [l.id, l] as const)));
  useLayoutEffect(() => {
    const key = `${selectedRatio}|${isLandscape}`, last = morphKeyRef.current, ready = draftReady && containerMeasured;
    morphKeyRef.current = { key, ready, w: previewW, h: previewH };
    const shown = shownPageRef.current, view = containerRef.current, column = pagesColRef.current;
    if (!last?.ready || !ready || last.key === key || !shown || !view || !column || pagesMode || motionModeRef.current || canvasZoomRef.current) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const from = { w: shown.w * shown.k, h: shown.h * shown.k }, before = { w: last.w, h: last.h }, now = pageMorphRef.current;
    const k0 = shown.k / pageObjectScale(before, { w: previewW, h: previewH });
    const looks = new Map<string, ReturnType<typeof layoutLook>>();
    for (const [id, l] of layoutsById()) {
      const old = now?.looks.get(id), end = layoutLook(l, before, kAnimRef.current?.to ?? shown.k);
      looks.set(id, now && old ? { x: old.x + (end.x - old.x) * now.q, y: old.y + (end.y - old.y) * now.q, w: old.w + (end.w - old.w) * now.q } : layoutLook(l, before, shown.k));
    }
    const vr = view.getBoundingClientRect();
    const anchor = (vr.left + view.clientWidth / 2 - column.getBoundingClientRect().left) / Math.max(1, from.w);
    pageMorphRef.current = { from, k0, t0: performance.now(), fresh: true, anchor, looks, q: 0, k: k0 };
    if (layoutGhosts.current && pagesContainerRef.current) mountLayoutGhosts(pagesContainerRef.current, layoutGhosts.current);
    layoutGhosts.current = null;
    kRef.current = k0;
    pendingModeAnchorRef.current = anchor * from.w / k0;
  }, [selectedRatio, isLandscape, previewW, previewH, draftReady, containerMeasured]);
  useLayoutEffect(() => {
    if (!containerMeasured || !draftReady || (crossPanel!=='none' && activeTab!=='ratio') || activeTab === 'pages' || activeTab === 'motion') return;
    rememberPageWidth(selectedRatio, isLandscape, previewW);
    const fit = Math.max(PREVIEW_MIN_SCALE, Math.min(3, fitWidth / previewW));
    // 保留使用者手動調整的倍率。只有原本貼齊視窗時才跟著重新貼齊。
    const previous = lastFit.current;
    lastFit.current = fit;
    sharpFit.current = Math.max(PREVIEW_MIN_SCALE, Math.min(3, fullWidth / previewW)); // 照片清晰度照「貼齊畫面」挑，預設縮小一點不會變糊
    if (fit !== previous && !canvasZoomRef.current && userZoomRef.current === previous) {
      if (!pageMorphRef.current) scaleLayoutInitializedRef.current = false;
      userZoomRef.current = fit;
      setUserZoom(fit);
    }
  }, [containerMeasured, draftReady, crossPanel, activeTab, selectedRatio, isLandscape, previewW, fitWidth, fullWidth]);
  /* 手勢期間倍率是直接寫進 DOM 的（不經過 state，才不會每一帧重繪整棵樹），
     所以這個 ref 是「現在真正的倍率」。千萬不要在 render 裡把它蓋回 state ——
     捏合中如果剛好有別的原因重繪一次，就會把手勢的值抹掉。 */
  const userZoomRef = useRef(1);
  /* 第十四輪：照片解析度固定照「貼齊畫面」那個倍率挑，放大不換更清楚的圖 → 放手前後畫面一樣（使用者：拼圖放大不用變清楚） */
  useEffect(() => { userZoomRef.current = userZoom; setPreviewZoom(sharpFit.current); }, [userZoom]);
  /* 預覽小副本（見 utils/previewCopies）：做好或換成原圖時整棵重畫一次；離開時收掉 */
  usePreviewCopies();
  useEffect(() => () => forgetPreviewCopies(), []);
  /* 導入、接回草稿都是「先做好小副本才放上畫面」（見 restorePhotos）；這裡只補漏網的（復原紀錄等） */
  useEffect(() => {
    for (const pg of pages) for (const lay of pg.layouts) for (const c of lay.images) if (c.url) void ensurePreviewCopy(c.url);
    for (const f of floatingImages) if (f.src && !f.isVideo && f.text === undefined && !f.shape) void ensurePreviewCopy(f.src);
  }, [pages, floatingImages]);
  const ZOOM_MIN = PREVIEW_MIN_SCALE, ZOOM_MAX = 3;
  /** 正在雙指縮放畫布。有值的時候不准任何其他手勢介入 */
  /** 雙指縮放整個預覽：起手的兩指距離、起手倍率，以及「捏住的那個內容座標」與它在螢幕上的位置 */
  const canvasZoomRef = useRef<{ startDist: number; baseZoom: number; anchorC: number; anchorPx: number; lastZoom: number } | null>(null);
  /* 手指已經開始把頁面拖著走了。
     第二根手指落下時 handleWorkspaceTouchStart 會重跑一次、把 panRef 清掉，
     所以光看 panRef 分不出「剛按下去」跟「拖到一半」——另外用這個旗標記著，
     拖到一半再放第二根手指就不會突然變成縮放（放開全部手指才解除）。 */
  const panMovedRef = useRef(false);
  /* 動畫頁的縮小也走既有的頁面倍率管線。不要 transform 整個可捲動 viewport：
     iPhone Safari 會把超寬頁帶光柵化成一張 GPU 貼圖，超過紋理上限就整塊黑掉。 */
  const motionFitScale = Math.max(.24, Math.min(
    1,
    (Math.max(120, containerSize.width - 32)) / Math.max(1, previewW),
    /* containerSize 已經扣除了工作區上下各 8px 的 py-2。播放列是 absolute，
       所以必須扣掉它的真實高度與間隔；上下的 8px 也拿來用，畫布上緣到工作區頂部、
       下緣到播放列頂部都是 MOTION_PAGE_GAP。
       不再使用 userZoom：不論進入前把預覽放多大／多小，動畫頁尺寸都固定。 */
    (Math.max(100, containerSize.height + 16 - motionBarHeight - MOTION_BAR_GAP - 2 * MOTION_PAGE_GAP)) / Math.max(1, previewH),
  ));
  const panelShowing=crossPanel!=='none'&&!crossClosing&&activeTab!=='pages';
  // Use the user's existing zoom if it already fits. Only reduce it as far as
  // necessary to keep 12pt of vertical space above and below the visible page.
  const panelAvailableHeight=Math.max(48,containerSize.height-(activeTab==='motion'?(motionBarHeight+MOTION_BAR_GAP):0));
  const temporaryPanelScale=activeTab==='motion'?motionFitScale:Math.min(userZoom,Math.max(.06,(panelAvailableHeight-24)/Math.max(1,previewH)));
  const pagesScale = activeTab === 'pages' ? PAGES_MODE_SCALE : panelShowing ? temporaryPanelScale : userZoom;
  /** 沒開欄位時頁面的上緣：一般是上下置中；高的頁面往上靠一點，讓下面兩顆按鈕不會跑到工具列後面 */
  /* 往上靠多少只看「預設大小」那一頁，縮放途中固定不變 → 頁面中心全程不動。
     以前照當下的高度算：放大到快碰到按鈕時，那一段會用兩倍速度往上衝，看起來整頁突然上升 */
  const idlePageTop=(room:number,height:number)=>{const fitH=previewH*Math.min(3,Math.max(PREVIEW_MIN_SCALE,fitWidth/previewW)),middle=(room-fitH)/2;return (room-height)/2-Math.max(0,middle-Math.max(8,room-fitH-PAGE_BTN_ROOM));};
  /** 開著欄位時：頁面在欄位上方的空間裡上下置中（縮放途中、放手後都用這一條，不會一放手就掉到最下面） */
  const panelPageTop=(height:number)=>(panelAvailableHeight-height)/2;
  const crossTargetTop=panelShowing
    ? activeTab==='motion' ? MOTION_PAGE_GAP-8+Math.max(0,(containerSize.height+16-motionBarHeight-MOTION_BAR_GAP-2*MOTION_PAGE_GAP-previewH*pagesScale)/2)
      : Math.max(12,panelPageTop(previewH*pagesScale))
    : idlePageTop(crossClosing?idleViewportHeight.current:containerSize.height,previewH*pagesScale);
  /** 整排頁面左邊要留的空白（讓第一頁置中） */
  const stripOffset = (w: number, k: number) => Math.max(16, (w - previewW * k) / 2);
  /** 第 i 頁置中時的捲動位置 */
  const pageScrollLeft = (i: number, w: number, k: number) =>
    stripOffset(w, k) + k * (i * (previewW) + previewW / 2) - w / 2;
  // 這個模式是在排頁面，先把選取取消掉，免得順手拖到圖層
  useEffect(() => { if (draftReady) void warmFontLabels(); }, [draftReady]);
  useEffect(() => {
    if (!pagesMode) return;
    setSelectedFloatingId(null);
    setSelectedIndex(null);
    setSelectedLayoutId(null);
    // 正在畫布上打字也要一併收掉，不然鍵盤跟輸入框會留在畫面上
    setInlineEditId(null);
  }, [pagesMode]);

  /**
   * 握把與刪除鍵要長在「真正那一頁」的正下方，但畫布容器會裁切也會位移，
   * 所以控制項放在容器外面、用固定定位貼上去。位置每一帧量一次：
   * 這樣操作欄滑下去的動畫、左右捲動、換頁數都跟得上。
   */
  const pageCtlRefs = useRef(new Map<string, HTMLDivElement>());
  const embeddedSeamsRef = useRef(false);
  /* 一般預覽、選中物件與動畫頁都只使用外層那條固定螢幕像素分隔線。
     選中時不在「外層線／頁面槽內線」之間交棒：兩層座標並非同一套，
     過渡幀便會露出白槽，動畫縮放時也像有一條線停在原地。
     只有頁面排序真的會把單頁移走，才需要綁定在頁面上的分隔線。 */
  /* 有選中物件時，分割線必須和物件處在同一個畫布堆疊上下文，才能確定壓在
     chrome layer 下面。外層固定線即使寫再小的 z-index，也可能因為父層建立了
     stacking context 而蓋住傳送出來的選中框、控制點和白色藥丸。 */
  /* 影片頁的分割線直接綁在滾動的頁面帶上，不再由外層量位置追趕。
     手指移動多少，分割線就會在同一幀移動多少。 */
  const embeddedSeams = pagesMode || pageDragIdx !== null || anySelected || motionSheetActive;
  embeddedSeamsRef.current = embeddedSeams;
  /** 頁面控制鍵與畫布共用的定位根；不能使用 viewport-fixed，否則瀏覽器
      縮放／iOS visualViewport 改變時兩者會落在不同座標系。 */
  const gridRootRef = useRef<HTMLDivElement>(null);
  const pagesColRef = useRef<HTMLDivElement>(null);
  /** 整排頁面的外殼（尺寸＝縮放後真正佔的大小）與右邊的留白 */
  const stripShellRef = useRef<HTMLDivElement>(null);
  const stripPadRef = useRef<HTMLDivElement>(null);
  const addPageBtnRef = useRef<HTMLButtonElement>(null);
  /**
   * 縮放與「補回縮放造成的位移」必須是同一帧算出來的同一個值。
   * 之前縮放交給 CSS transition、位移自己每一帧補，兩邊差一帧 ——
   * 位移量又跟捲動位置成正比（可以到一百多 px），進出這個模式就會抖。
   * 所以動畫自己跑：每一帧算出 k，縮放與位移一起寫進同一個 transform。
   */
  /** 縮放動畫還沒結束前，視覺上仍然當作在排頁面（接縫、外框、陰影） */
  const kRef = useRef(1);
  /** scrollLeft 在 WebKit 只會落在離散像素；保留不足一像素的尾數，用純平移補回。
      這跟創意拼圖的 viewT.tx 一樣，只負責位置，不參與縮放與光柵化。 */
  const stripSubpixelXRef = useRef(0);
  const stripLayoutFractionRef = useRef({x:0,y:0});
  /** 倍率正在變（手指、彈回、動畫）。停著的時候四邊對齊螢幕像素 */
  const stripLiveRef = useRef(false);
  const applyStripPose = useCallback((k:number,snap=true) => {
    const col=pagesColRef.current,chrome=chromeLayerRef.current;
    const fraction=stripLayoutFractionRef.current;
    let x=fraction.x+stripSubpixelXRef.current*k,y=fraction.y,kx=k,ky=k;
    /* 停著的時候讓整條頁面的四條邊剛好落在螢幕像素上（最多挪不到半個像素）：邊落在小數位置時，頁面底色自己的
       抗鋸齒邊會從貼齊的佈局旁邊露出一條細線（12/28 使用者錄影：切換比例後底邊一條白線）。
       手指或動畫正在動的時候不對齊 —— 每一格各自取整，慢慢縮放會看到抖。 */
    if(!stripLiveRef.current){
      const D=window.devicePixelRatio||1,W=Math.max(1,pagesCountRef.current)*stripSizeRef.current.w,H=stripSizeRef.current.h,on=(v:number)=>Math.round(v*D)/D;
      x=on(x);y=on(y);if(W>0&&H>0){kx=Math.max(1/D,on(W*k))/W;ky=Math.max(1/D,on(H*k))/H;}
    }
    if(col){const live=stripLiveRef.current?'1':'';if((col.dataset.stripLive||'')!==live)col.dataset.stripLive=live;}
    // 整個手勢都用同一個 2D 仿射變換。捲動取整跨過零時在 scale() 和 translate3d()+scale() 之間切換，
    // WebKit 會把整條升降圖層，縮放到一半點陣化就失效了
    if(col)col.style.transform=`translate(${x}px, ${y}px) scale(${kx}, ${ky})`;
    /* 外框層只用排版定位（left／top），不能用 transform：外層只要有帶小數的 translate，
       WebKit 就把裡面的線畫在小數位置，一條線糊成三個像素（Mac 本機 WebKit 實測：放大過就全部糊） */
    if(chrome){chrome.style.transform='';chrome.style.left=`${x/k}px`;chrome.style.top=`${y/k}px`;if(snap)snapFrames(chrome);}
  },[]);
  const kAnimRef = useRef<{
    from: number; /** 還沒畫過第一格 */ fresh?: boolean; to: number; t0: number; fromTop: number; toTop: number; duration:number; sheet:boolean;
  } | null>(null);
  const stripTopRef = useRef(0);
  const plusMotionTransitionRef = useRef<{
    kind: 'enter' | 'exit'; from: number; to: number;
  } | null>(null);
  const lastMotionModeRef = useRef(activeTab === 'motion');
  const motionModeRef = useRef(activeTab === 'motion');
  /* 切進、切出動畫頁的那一次 render 就先記下（比任何重畫都早），第一格才不會先閃到動畫的樣子或靜止的樣子 */
  if (motionModeRef.current !== motionSheetActive) motionEaseRef.current = { w: motionSheetActive ? 0 : 1, out: !motionSheetActive };
  motionModeRef.current = motionSheetActive;
  /** 動畫期間繞著哪一頁縮放（就是動畫開始時停在畫面正中間的那一頁） */
  const kAnchorRef = useRef(0);
  const pendingModeAnchorRef = useRef<number | null>(null);
  // Preserve the real idle content anchor. A shorter viewport may clamp its scroll
  // range while the sheet is open; that temporary clamp must not become the new
  // content anchor when the sheet closes. User gestures/ratio changes opt out.
  const crossSheetIdleAnchorRef = useRef<{anchor:number;w:number;zoom:number;scroll:number;viewportW:number;order:string}|null>(null);
  const crossReturnScrollRef = useRef<{scroll:number;w:number;zoom:number;viewportW:number;order:string}|null>(null);
  const crossWasPanelShowingRef = useRef(false);
  const prevPagesScaleRef = useRef(pagesScale);
  /** 第一次掛載只是建立真實畫布幾何，不是一次模式切換；若也跑 300ms 動畫，
      繼續編輯時恢復畫面會從舊的預設位置向下滑到正確中心。 */
  const scaleLayoutInitializedRef = useRef(false);
  const containerWRef = useRef(0);
  const plusVisibleRef = useRef(true);
  plusVisibleRef.current = pages.length - 1 < 24;

  /**
   * 整排頁面在縮放倍率 k 之下該有的版面。**尺寸、留白、捲動位置全部由 k 算出來**，
   * 動畫每一帧重算一次 —— 這樣縮放的過程中版面本身永遠是對的，
   * 不會「外殼的大小和位置瞬間換成新的、只有縮放在慢慢跑」，
   * 一進去整排就先瞬移一百多 px 再縮小。
   */
  const applyStripGeometry = useCallback((k: number, liveTransform = false) => {
    stripLiveRef.current = liveTransform;
    const n = Math.max(1, pagesCountRef.current);
    const pw = stripSizeRef.current.w;
    shownPageRef.current = { ...stripSizeRef.current, k }; if (!liveTransform) setFilmPage(k);
    const w = containerWRef.current;
    const shell = stripShellRef.current;
    const col = pagesColRef.current;
    const pad = stripPadRef.current;
    // 跟 stripOffset 同一條式子，但頁寬取自 ref —— 這支是 useCallback([])，
    // 直接用外面的 stripOffset 會一直沿用第一次 render 那時候的頁寬
    const m = Math.max(16, (w - pw * k) / 2);
    const layoutX=Math.round(m),layoutY=Math.round(stripTopRef.current);
    stripLayoutFractionRef.current={x:m-layoutX,y:stripTopRef.current-layoutY};
    if (shell) {
      // 整數版面加上小數 transform，避免 1/64px 的版面對齊讓本來一路放大的預覽中心往回跳
      shell.style.marginLeft = `${layoutX}px`;
      shell.style.marginTop = `${layoutY}px`;
      shell.style.width = `${(n * pw) * k}px`;
      shell.style.height = `${stripSizeRef.current.h * k}px`;
    }
    // 右邊剛好留到「最後一頁停在正中間」為止；加號按鈕已經佔掉 18 + 40
    if (pad) pad.style.width = `${Math.max(0, m - (plusVisibleRef.current ? 54 : 0))}px`;
    if (col) {
      /* 跟創意拼圖一樣，整個預覽只保留一個 transform 座標系。Safari 的 CSS
         zoom 會讓每個 absolute/canvas/SVG 子層各自重新 layout 與取整；圖片、
         文字、符號、圖形和分割線因此可能在不同幀落到不同實體像素。整排只做
         一次 scale 後，所有內容先在同一座標系合成，再一起縮放，彼此不可能抖開。 */
      col.style.setProperty('--preview-scale', String(k));
      col.style.setProperty('--cross-ui', String(1 / Math.max(0.0001, k)));   // 操作介面固定螢幕大小：每一格都由這個值換算，不等 React 重畫
      /* 頁面內分割線每一幀直接讀取反倍率，不等待 React 重繪。 */
      col.style.setProperty('--preview-inverse-scale', `${1 / Math.max(0.0001, k)}px`);
      col.style.setProperty('--preview-inverse-half', `${0.5 / Math.max(0.0001, k)}px`);
      /* 分割線改由 SVG non-scaling-stroke 固定螢幕粗度。這裡只算一次最接近
         1.30 CSS px 的完整實體像素，不再逐幀反算內容線寬；iPhone Safari
         因此不會在捏合時不停重排 0.x px 的 div，線也不會抖動或突然變細。 */
      const dpr = Math.max(1, window.devicePixelRatio || 1);
      const seamScreenPx = Math.max(1 / dpr, Math.round(1.30 * dpr) / dpr);
      col.style.setProperty('--preview-seam-screen', `${seamScreenPx}px`);
      col.style.setProperty('--preview-seam-half-screen', `${seamScreenPx / 2}px`);
      /* 寬度補償只交給 compositor 的 scaleX，不再每幀重做 layout。 */
      col.style.setProperty('--preview-seam-inverse', String(1 / Math.max(0.0001, k)));
      col.style.setProperty('--preview-guide-scale', `${2 / Math.max(0.0001, k)}px`);
      /* SVG 的 non-scaling-stroke 在 WebKit native zoom 下仍會被 zoom 放大。
         每幀把佈局格線的內容線寬反向除掉 k，最終落到螢幕永遠是 1px。 */
      col.style.setProperty('--layout-grid-stroke', `${1 / Math.max(0.0001, k)}px`);
      // CSS zoom 會重排每個子元素、各自取整每個媒體方塊。用一個仿射變換，
      // 背景、原生 SVG 照片和影片才在同一套幾何上。ClassicVectorScene 照樣用顯示密度畫；
      // 不要把整條升成低解析度的點陣快取
      (col.style as any).zoom = '';
      col.style.transformOrigin = '0 0';
      col.style.willChange = '';
      /* 固定在螢幕座標層的空格提示收到通知後才量中心點。
         事件只排一個 rAF，不在手勢處理內同步讀取版面。 */
    }
    const chrome = chromeLayerRef.current;
    if (chrome) {
      /* pagesCol 用 transform 做即時手勢；操作 UI 則用 layout zoom 在目標倍率
         重新光柵化。left 使用內容座標，zoom 後剛好補回 scrollLeft 的次像素
         尾數，兩層中心仍完全重合，但框線／圓點／藥丸／Lucide 圖示保持銳利。 */
      (chrome.style as any).zoom = String(k);
      chrome.style.setProperty('--cross-ui', String(1 / Math.max(0.0001, k)));
      // 框的線寬、離照片的距離、虛線長度每一格都照目前倍率算（以前等鬆手才更新 → 縮放中變粗變糊）
      chrome.style.setProperty('--layout-grid-stroke', `${1 / Math.max(0.0001, k)}px`);
      applyFrameZoom(chrome, Math.max(0.0001, k));
      chrome.style.width = `${n * pw}px`;
      chrome.style.height = `${stripSizeRef.current.h}px`;
    }
    applyStripPose(k,!liveTransform);   // 縮放途中呼叫的人調完捲動位置會再叫一次 applyStripPose，那次才對齊
    if(!liveTransform)col?.dispatchEvent(new Event('abai-preview-transform'));
  }, [applyStripPose]);

  // 要在「把版面貼成目標倍率」那個 useLayoutEffect 之前先把動畫排好，
  // 不然版面會先一步跳到目標值，動畫就整段被跳過了
  useLayoutEffect(() => {
    prevPagesScaleRef.current = pagesScale;
    const nowMotion = motionSheetActive;
    if (nowMotion !== lastMotionModeRef.current) {
      plusMotionTransitionRef.current = {
        kind: nowMotion ? 'enter' : 'exit', from: kRef.current, to: pagesScale,
      };
      lastMotionModeRef.current = nowMotion;
    }
    /* 工作區固定使用 top 對齊；一般頁面的垂直置中改由同一條 rAF 幾何動畫
       算出。舊版在退出動畫頁的第一幀直接把 flex 從 items-start 切成
       items-center，畫面會先往下跳，再一邊放大一邊往回走。 */
    /* 一般模式永遠以工作區的垂直中心縮放。這裡不能把負值夾成 0：
       放大到高於工作區時，夾成 0 會把上緣釘死，視覺上就不是中心放大。 */
    const targetTop = crossTargetTop;
    const running=kAnimRef.current;
    const viewport=containerRef.current, anchorColumn=pagesColRef.current;
    const wasPanelShowing=crossWasPanelShowingRef.current;
    crossWasPanelShowingRef.current=panelShowing;
    if(panelShowing&&!wasPanelShowing&&viewport&&anchorColumn){
      const anchor=pendingModeAnchorRef.current??((viewport.getBoundingClientRect().left+viewport.clientWidth/2-anchorColumn.getBoundingClientRect().left)/Math.max(.0001,kRef.current*sheetMoveScale()));
      // WebKit can round the visual anchor differently when the selection layer
      // changes backing size. Preserve the exact original scroll + fractional pose.
      crossReturnScrollRef.current=null;
      crossSheetIdleAnchorRef.current={anchor,w:previewW,zoom:userZoom,
        scroll:viewport.scrollLeft-stripSubpixelXRef.current*kRef.current,viewportW:viewport.clientWidth,order:pageOrderKey};
    }
    const idleAnchor=crossSheetIdleAnchorRef.current;
    // Use the same anchor throughout both halves of the transition, even if
    // the smaller view temporarily cannot scroll far enough to center it.
    const returningAnchor=!panelShowing&&wasPanelShowing&&idleAnchor&&
      idleAnchor.w===previewW&&Math.abs(idleAnchor.zoom-userZoom)<.0001&&idleAnchor.viewportW===viewport?.clientWidth&&idleAnchor.order===pageOrderKey
        ? (idleAnchor.scroll+idleAnchor.viewportW/2-stripOffset(idleAnchor.viewportW,userZoom))/userZoom:null;
    if(returningAnchor!==null&&idleAnchor)crossReturnScrollRef.current=idleAnchor;
    if(!panelShowing&&wasPanelShowing)crossSheetIdleAnchorRef.current=null;
    if(returningAnchor!==null)pendingModeAnchorRef.current=returningAnchor;
    if(running&&Math.abs(running.to-pagesScale)<.0001&&Math.abs(running.toTop-targetTop)<.01&&returningAnchor===null&&!pageMorphRef.current?.fresh)return;
    if (!scaleLayoutInitializedRef.current) {
      // 工作區還沒量好、作品還沒讀好之前都算進場：直接就位，不要從預設大小滑過去（也才會走到第一頁置中）
      /* 「貼齊畫面」的倍率是同一輪才算出來的（上面那個 effect），這一輪拿到的還是舊倍率 → 等它跟上才算進場完成，
         不然下一輪會被當成一次縮放，頁面一出現就先大後小滑 0.3 秒 */
      scaleLayoutInitializedRef.current = containerMeasured && draftReady && userZoom === userZoomRef.current;
      kAnimRef.current = null;
      setPagesVisual(pagesMode);
      kRef.current = pagesScale;
      stripTopRef.current = targetTop;
      applyStripGeometry(pagesScale, false);
      return;
    }
    if (!pageMorphRef.current && Math.abs(kRef.current - pagesScale) < 0.0001
        && Math.abs(stripTopRef.current - targetTop) < .01) {
      pendingModeAnchorRef.current = null;
      kAnimRef.current = null;
      plusMotionTransitionRef.current = null;
      setPagesVisual(pagesMode);
      /* 手勢結束的 setUserZoom 會讓 React 再 commit 一次。Safari 在那次 commit
         會把手勢期間直接寫入的負 margin-top 清成 0；ref 仍是正確值，舊邏輯
         卻因此提早 return，畫布便瞬間跳回頂部安全距離。即使數值相同也要把
         幾何重新貼回 DOM，鬆手前後才會是完全同一幀位置。 */
      kRef.current = pagesScale;
      stripTopRef.current = targetTop;
      applyStripGeometry(pagesScale, false);
      return;
    }
    /* 記下動畫開始時「畫面正中央對到的那個內容座標」（未縮放單位），
       整段動畫都把同一個座標擺回正中央 —— 也就是原地縮放。
       不記「最接近中央的那一頁」再把那一頁擺到正中間：只要中心
       不是剛好落在某一頁正中央，第一帧就會被硬拉過去，那就是「一開始就跳」。 */
    const el = containerRef.current;
    const column = pagesColRef.current;
    if (pendingModeAnchorRef.current !== null) {
      kAnchorRef.current = pendingModeAnchorRef.current;
      pendingModeAnchorRef.current = null;
    } else if (running) {
      // ResizeObserver can refine the target one frame later. Do not sample
      // transient geometry and re-anchor the already-running animation.
    } else if (el && column && containerSize.width > 0) {
      // 擷取看得到的那一格，不是上一個目標縮放。過渡可能在到達目標前就被打斷，
      // 而捲動取整的補償已經算在欄位實際的位置裡
      const viewport = el.getBoundingClientRect();
      const rendered = column.getBoundingClientRect();
      kAnchorRef.current = (viewport.left + el.clientWidth / 2 - rendered.left)
        / Math.max(.0001, kRef.current * sheetMoveScale());
    } else {
      kAnchorRef.current = 0;
    }
    const morph = pageMorphRef.current;
    if (morph) {
      /* 倍率的目標在過渡途中又改了（例如同時收起欄位）：從現在看到的大小重新接 */
      if (!morph.fresh && morph.q > 0) {
        const end = kAnimRef.current?.to ?? pagesScale, page = { w: previewW, h: previewH };
        for (const [id, l] of layoutsById()) { const a = morph.looks.get(id), z = layoutLook(l, page, end); if (a) morph.looks.set(id, { x: a.x + (z.x - a.x) * morph.q, y: a.y + (z.y - a.y) * morph.q, w: a.w + (z.w - a.w) * morph.q }); }
        morph.from = { w: stripSizeRef.current.w * kRef.current, h: stripSizeRef.current.h * kRef.current }; morph.q = 0;
      }
      morph.fresh = false;
    }
    kAnimRef.current = {
      from: kRef.current, to: pagesScale, t0: performance.now(), fresh: true,
      fromTop: stripTopRef.current, toTop: targetTop,
      duration: morph ? PAGE_MORPH_MS : crossPanel!=='none' ? CROSS_SHEET_MS : 300, sheet:!morph&&crossPanel!=='none',
    };
    // 縮放動畫還在跑的時候，維持排頁面的樣子（接縫、外框、陰影都先不要回來），
    // 不然退出的瞬間會先閃一排線條再縮回去
    if(pagesMode || nowMotion || pagesVisual) setPagesVisual(true);
  }, [pagesScale, activeTab, crossTargetTop, panelShowing, motionSheetActive, previewW, previewH, containerMeasured, draftReady]);

  /**
   * 把握把／刪除鍵／加號貼到目前的捲動位置上。
   * 除了每一帧跑一次，手動捲頁時「寫完 scrollLeft 立刻」也要再跑一次 ——
   * 頁面是被 scrollLeft 直接帶著走的，按鈕是 transform，
   * 兩者不在同一帧寫就會差一帧，看起來就是按鈕跟不上頁面。
   */
  const positionPageCtls = useCallback(() => {
    (window as any).__abaiPlusPos = ((window as any).__abaiPlusPos || 0) + 1;   // 測試：縮放中有沒有重擺加號
    if (sheetMoving()) return;   // 合成器正在帶著頁面走：終點已經擺好，中途量到的位置不能拿來擺
    const k = kRef.current;
    const cont = containerRef.current;
    const col = pagesColRef.current;
    if (!cont || !col) return;
    const rc = previewRect(cont);
    const rootRect = gridRootRef.current?.getBoundingClientRect();
    const rootLeft = rootRect?.left || 0;
    const rootTop = rootRect?.top || 0;
    const colRect = col.getBoundingClientRect();
    const m = parseFloat((col.parentElement as HTMLElement).style.marginLeft) || 0;
    const stride = stripSizeRef.current.w;
    // 這裡拿到的是「那一頁沒被拖走時」該在的位置。
    // 不去量頁框本身：頁框拖曳時會被移走、還會放大，量它會把位移算兩次。
    const left0 = colRect.left;
    const bottom = colRect.top + k * stripSizeRef.current.h;
    pageCtlRefs.current.forEach((node, id) => {
      const i = pagesRef.current.findIndex(pg => pg.id === id);
      if (i < 0) return;
      node.style.transform =
        /* 與兩個灰色按鈕彼此的 gap-1.5 完全相同：頁面下緣到按鈕也是 6px。 */
        `translate3d(${left0 + k * (i * stride + stripSizeRef.current.w / 2) - rootLeft}px, ${bottom + 15 - rootTop}px, 0) translateX(-50%)`;
      node.style.visibility = 'visible';

    });
    // Keep every control fixed to its true page anchor and crop the layer itself.
    // A partially visible circle is cropped naturally rather than pushed inward.
    const clipLayer=gridRootRef.current?.querySelector<HTMLElement>('[data-cross-page-control-layer]');
    if(clipLayer&&rootRect&&!clipLayer.classList.contains('cross-page-controls-out')){
      const inset=`inset(${Math.max(0,rc.top-rootTop)}px ${Math.max(0,rootRect.right-rc.right)}px ${Math.max(0,rootRect.bottom-rc.bottom)}px ${Math.max(0,rc.left-rootLeft)}px)`;
      if(clipLayer.style.clipPath!==inset)clipLayer.style.clipPath=inset;
    }
    // 「新增一頁」貼在最後一頁原本的位置旁邊 —— 用算的，才不會被拖曳中的
    // 最後一頁拖著跑（看起來像跟那一頁黏在一起）
    const plus = addPageBtnRef.current;
    if (plus) {
      const transition = plusMotionTransitionRef.current;
      let alpha = motionModeRef.current ? 0 : 1;
      let transitionProgress = 1;
      if (transition && kAnimRef.current) {
        /* 用跟畫布同一條 300ms 時間軸，不再用倍率反推進度。若進出前後倍率
           恰好相同，倍率差是 0，舊邏輯會直接跳到終點，形成第一下閃／抖。 */
        const linearProgress = Math.max(0, Math.min(1,
          (performance.now() - kAnimRef.current.t0) / kAnimRef.current.duration));
        transitionProgress = kAnimRef.current.sheet ? crossEase(linearProgress) : 1 - Math.pow(1 - linearProgress, 3);
        alpha = transition.kind === 'enter'
          ? 1 - transitionProgress
          /* 退出剛開始是位移最快的一段，先保持不可見；進入緩和段後再一次漸顯，
             使用者不會看到加號先跳一下、隨後又跟版面歸位的“兩段抖動”。 */
          : Math.max(0, Math.min(1, (transitionProgress - .22) / .78));
      }
      const animateWithPreview = !!transition || motionModeRef.current;
      /* 一般模式的加號始終是螢幕 1 倍。退出時直接從動畫倍率平順回到 1，
         不會先跟著 userZoom 到終點、下一幀又跳回 1，造成兩段抖動。 */
      const plusScale = transition
        ? (transition.kind === 'enter'
            ? 1 + (transition.to - 1) * transitionProgress
            : transition.from + (1 - transition.from) * transitionProgress)
        : (animateWithPreview ? k : 1);
      /* X 完全交還 flex 版面：加號永遠自然接在最後一頁右側，不再於一般模式
         另外算一組螢幕座標。外殼寬度本來就逐幀跟著 k 改變，因此進退動畫時
         它仍會平順跟著最後一頁移動；這裡只補上垂直置中與等比例縮放。 */
      const parent = plus.offsetParent as HTMLElement | null;
      const parentRect = parent?.getBoundingClientRect();
      if (parentRect) {
        const baseCy = parentRect.top + plus.offsetTop + plus.offsetHeight / 2;
        const wantCy = colRect.top + k * stripSizeRef.current.h / 2;
        /* 12/10 實測（layoutZoomJitter）：兩指縮放時加號相對頁面左右來回跳 1 點（30 格裡 14 次）。
           頁面那一整排除了版面位置，還多一段「捨入剩下的小數＋捲動吸附誤差」的位移（applyStripPose 的 x）；
           加號只靠版面排版，少了這段 → 跟頁面差來回跳。加號套上同一段位移 */
        const dx = stripLayoutFractionRef.current.x + (stripSubpixelXRef.current + pageSlideRef.current) * k;
        plus.style.transform = `translate3d(${dx}px, ${wantCy - baseCy}px, 0) scale(${plusScale})`;
      }
      plus.style.opacity = `${alpha}`;
      plus.style.pointerEvents = alpha > .98 ? 'auto' : 'none';
      plus.style.visibility = 'visible';
      plus.style.transition = 'none';
    }
  }, []);

  /* 選中／取消選中與拖起／放下頁面時，立即在外層固定線和內層線之間交棒。 */
  useLayoutEffect(() => {
    positionPageCtls();
  }, [embeddedSeams, activeGuidelines, pageOrderKey, previewW, previewH, pagesScale, crossTargetTop, containerSize, crossPanel, crossClosing, positionPageCtls]);

  /** 過渡中的頁面大小、物件位置先寫好，再由同一格的幾何與場景一起畫 */
  const stepPageMorph = (k: number, kEnd: number, q: number) => {
    const m = pageMorphRef.current, host = pagesContainerRef.current;
    if (!m || !host) return;
    const page = { w: previewWRef.current, h: previewHRef.current };
    m.q = q; m.k = k;
    if (q >= 1) {
      pageMorphRef.current = null; vectorScene.pageMorph = null; stripSizeRef.current = page;
      clearPageMorph(host, page);
      if (chromeLayerRef.current) chromeLayerRef.current.style.opacity = '';
      return;
    }
    const size = stripSizeRef.current = morphPageSize(m, page, kEnd, k, q);
    paintPageMorph(host, m, layoutsById(), page, size, kEnd, k, q);
    vectorScene.pageMorph = { x: size.w / page.w, y: size.h / page.h };
    if (chromeLayerRef.current) chromeLayerRef.current.style.opacity = '0';
  };
  const animFrameRef = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    let raf = 0;
    const tick = () => {
      frame();
      if (kAnimRef.current || pagesMode || Math.abs(kRef.current - pagesScale) >= 0.0001) raf = requestAnimationFrame(tick);
    };
    const frame = () => {
      const anim = kAnimRef.current, moveShell = stripShellRef.current;
      /* 欄位開關：先記下現在看到的樣子，這一格直接擺好、畫好終點，剩下的交給合成器（utils/sheetMove） */
      const glide = anim?.fresh && anim.sheet && !pageMorphRef.current && !pagesModeRef.current && moveShell && typeof moveShell.animate === 'function'
        && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? { from: boxOf(moveShell), controls: controlCentres(gridRootRef.current), plus: addPageBtnRef.current?.getBoundingClientRect() } : null;
      if (glide && anim) { dropSheetMove(); anim.fresh = false; anim.t0 = -1e9; }
      // 縮放時觸控處理已經一起提交幾何和線條，閒置的過渡迴圈不能每格再做兩次
      if (!anim) return;
      if (anim) {
        /* 時間從「第一格真的畫得出來」起算：欄位內容這一次建立花掉的時間不能算進去，不然頁面一動就先跳一大段 */
        if (anim.fresh) { anim.fresh = false; anim.t0 = Math.max(anim.t0, performance.now() - 1000 / 60); }
        const t = Math.min(1, (performance.now() - anim.t0) / anim.duration);
        const eased = anim.sheet ? crossEase(t) : 1 - Math.pow(1 - t, 3);
        kRef.current = anim.from + (anim.to - anim.from) * eased;
        stripTopRef.current = anim.fromTop + (anim.toTop - anim.fromTop) * eased;
        if (pageMorphRef.current) stepPageMorph(kRef.current, anim.to, eased);
        if (t >= 1) {
          kRef.current = anim.to;
          kAnimRef.current = null;
          plusMotionTransitionRef.current = null;
          if (!glide) setPagesVisual(pagesModeRef.current);
        }
      }
      const k = kRef.current;
      // 版面（外殼尺寸、左右留白、縮放）全部由這一帧的 k 算出來，
      // 捲動幾何永遠跟看到的大小一致：捲 1px 畫面就走 1px
      applyStripGeometry(k, !!anim);
      if (anim && !kAnimRef.current) { stripLiveRef.current = false; applyStripPose(k); }   // 動畫最後一格＝停好
      if (anim) {
        // 先寫完尺寸（scrollWidth 才是對的）再寫捲動位置，
        // 讓「動畫開始時停在中間的那一頁」整段都待在正中間
        const cont = containerRef.current;
        const w = containerWRef.current;
        if (cont && w > 0) {
          // 同樣用 ref 版的頁寬（這個迴圈不跟著每次 render 重掛）
          const pw = stripSizeRef.current.w;
          if (pageMorphRef.current) kAnchorRef.current = pageMorphRef.current.anchor * pw;
          const m = Math.max(16, (w - pw * k) / 2);
          // kAnchorRef 存的是「內容座標」，乘上當下倍率就是它現在的位置
          const desired = Math.max(0, Math.min(
            Math.max(0, cont.scrollWidth - cont.clientWidth),
            (crossReturnScrollRef.current && Math.abs(k-crossReturnScrollRef.current.zoom)<.0001 && kAnimRef.current===null)
              ? crossReturnScrollRef.current.scroll : m + kAnchorRef.current * k - w / 2,
          ));
          cont.scrollLeft = desired;
          /* 進／出動畫頁也補回 WebKit scrollLeft 的次像素取整誤差。之前只有
             手勢縮放做這件事，所以退出時頁面放大的每幀會左右跳約 1px。 */
          const actual = cont.scrollLeft;
          stripSubpixelXRef.current = (actual - desired) / Math.max(.0001, k);
          applyStripPose(k);
        }
      }
      // 外層（貼在頁框正下方）由這裡每一帧定位 —— 頁框在排頁面時是不動的，
      // 所以這層只跟捲動與模式動畫有關。拖曳的位移放在「內層」、由 React
      // 跟內容用同一次 render 寫出來，兩邊永遠同一帧、速度不可能不一樣。
      positionPageCtls();
      if (anim && !glide) followPageControls();   // 原生的加號跟這一格的頁面一起送出去
      if (anim && pagesContainerRef.current) fitLayoutGhosts(pagesContainerRef.current);
      // 等捲動取整和它的次像素補償都定了才畫
      pagesColRef.current?.dispatchEvent(new Event('abai-preview-transform'));
      if (glide && moveShell) {
        const plus = addPageBtnRef.current, now = plus?.getBoundingClientRect(), was = glide.plus;
        slidePageControls(glide.controls, Math.abs(boxOf(moveShell).width - glide.from.width) > .5);
        startSheetMove(moveShell, glide.from, plus && was && now ? [{ el: plus, dx: was.left + was.width / 2 - now.left - now.width / 2, dy: was.top + was.height / 2 - now.top - now.height / 2 }] : [], () => {
          setPagesVisual(pagesModeRef.current);
          positionPageCtls(); refreshPageControls();
          if (chromeLayerRef.current) snapFrames(chromeLayerRef.current);
          pagesColRef.current?.dispatchEvent(new Event('abai-preview-transform'));
        });
      }
    };
    animFrameRef.current = frame;
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [pagesMode, pagesScale, activeTab, crossTargetTop, previewW, previewH, panelShowing, motionSheetActive, positionPageCtls, applyStripGeometry]);
  /* 新比例的內容一提交（還沒畫到螢幕上）就先擺回切換前的樣子，第一格才不會跳 */
  useLayoutEffect(() => { if (pageMorphRef.current && kAnimRef.current) animFrameRef.current(); });

  // 編輯器閒置時先解好濾鏡表（跟創意拼圖、首頁編輯器一樣），第一次點濾鏡就能立刻套上，
  // 不必等 LUT 下載、解碼、修復
  useEffect(() => { warmPhotoEffectsWhenIdle(); warmGlyphIconsWhenIdle(); }, []);
  useEffect(() => {
    let alive = true;
    void awaitPhotoIdle().then(() => { if (alive) void warmEditorLuts(lutList); });
    return () => { alive = false; };
    // The default `lutList = []` is a new array each render; key by content.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lutList.map(l => l.id).join('|')]);

  // 進到濾鏡分頁才在背景把濾鏡一個一個載進來，載好一個就重畫一次
  useEffect(() => {
    if (activeTab !== 'adjust' || adjustSub !== 'filter') return;
    let alive = true;
    (async () => {
      for (const l of lutList) {
        if (!alive) return;
        if (!l.url || getLoadedLut(l.id)) continue;
        await loadLut(l.id, l.url);
        if (!alive) return;
        setLutRevision(n => n + 1);
      }
    })();
    return () => { alive = false; };
  }, [activeTab, adjustSub, lutList]);

  const layoutEditMode = activeTab === 'adjust' && selectedLayoutId !== null
    && selectedIndex === null && !selectedFloatingId;
  /** 「新增」分頁：root＝三顆大按鈕，shape＝點進「新增圖形」之後的圖案清單 */
  const [addSub, setAddSub] = useState<'root' | 'shape' | 'symbol'>('root');
  // 形狀清單一打開就先編譯共用的遮罩程式，點遮罩時才不用等編譯
  // 遮罩著色器開場就在空檔暖好了；這裡只是保險，而且會等面板滑出來之後才做（見 fxWarmup）
  useEffect(()=>{if(addSub==='shape')warmMasksAfterPanelOpens();},[addSub]);
  /* 離開「新增」分頁就回到最外層：下次再進來看到的是那幾顆大按鈕，
     而不是上次停在的圖形／符號清單。 */
  useEffect(() => { if (activeTab !== 'add') setAddSub('root'); }, [activeTab]);
  // 離開「新增」分頁就退回大按鈕那一層，下次進來不會停在圖案清單
  useEffect(() => { if (activeTab !== 'add') setAddSub('root'); }, [activeTab]);
  const [colorPickerActive, setColorPickerActive] = useState(false);
  const [objectEditorRevision,setObjectEditorRevision]=useState(0);
  /** 編輯頁選到的是圖片（不是文字）—— 這時整個工具欄要換成跟「編輯」一樣的三段式 */
  /* 這個旗標控制外框要不要再包一層 p-4。編輯圖片的那套介面自己就把邊界算好了，
     多包一層 padding 就會整個縮一圈、位置也跟著偏 —— 佈局裡的格子走的是同一套
     介面，所以也要算進來，不然只有格子那邊會縮小跑位。 */
  const imageEditMode = activeTab === 'adjust'
    && (!!floatingImages.find(f => f.id === selectedFloatingId && f.text === undefined && !f.shape)
        || (!selectedFloatingId && selectedIndex !== null && selectedLayoutId !== null));
  const textEditMode = activeTab === 'adjust' && floatingImages.some(f=>f.id===selectedFloatingId&&f.text!==undefined);

  const initialLoadingRef = useRef(!!(initialFiles && initialFiles.length));
  const [historyState, setHistoryState] = useState<{
    history: { pages: PageConfig[]; floatingImages: FloatingImage[]; brushStrokes: ClassicBrushStroke[]; selectedRatio: string; isLandscape: boolean }[];
    index: number;
  }>({
    history: [],
    index: -1
  });
  const isUndoing = useRef(false);

  useEffect(() => {
    if (isUndoing.current) {
      isUndoing.current = false;
      return;
    }
    /* 一開始帶進來的照片還在讀（含做預覽小副本）：先別記第一格。不然第一格會是「空白頁」，
       導入完復原鍵就亮著、按下去照片全部不見 */
    if (initialLoadingRef.current) return;

    const timer = setTimeout(() => {
      setHistoryState(prev => {
        const stateToSave = { pages, floatingImages, brushStrokes, selectedRatio, isLandscape };
        
        if (prev.index === -1) {
          return { history: [stateToSave], index: 0 };
        }

        const current = prev.history[prev.index];
        if (current && JSON.stringify(current) === JSON.stringify(stateToSave)) {
          return prev;
        }

        /* 只留 30 格的話，編久一點就退不回最初的樣子了。
           改用共用的 pushHistoryEntry：留到 500 格，而且第 0 格永遠留著。
           一格只是參數的淺拷貝（圖片是共用參照），所以放寬不會吃記憶體。 */
        return pushHistoryEntry(prev.history, prev.index, stateToSave);
      });
    }, 300);

    return () => clearTimeout(timer);
  }, [pages, floatingImages, brushStrokes, selectedRatio, isLandscape]);

  const undo = () => {
    if (historyState.index > 0) {
      isUndoing.current = true;
      const prevIndex = historyState.index - 1;
      const state = historyState.history[prevIndex];
      pageFrameRef.current = null; // 歷史快照本身已經是目標比例
      setPages(state.pages);
      setFloatingImages(state.floatingImages);
      setBrushStrokes(state.brushStrokes || []);
      if (state.selectedRatio !== selectedRatio || state.isLandscape !== isLandscape) keepLayoutLook();
      setSelectedRatio(state.selectedRatio);
      setIsLandscape(state.isLandscape);
      setHistoryState(prev => ({ ...prev, index: prevIndex }));
    }
  };

  const redo = () => {
    if (historyState.index < historyState.history.length - 1) {
      isUndoing.current = true;
      const nextIndex = historyState.index + 1;
      const state = historyState.history[nextIndex];
      pageFrameRef.current = null; // 歷史快照本身已經是目標比例
      setPages(state.pages);
      setFloatingImages(state.floatingImages);
      setBrushStrokes(state.brushStrokes || []);
      if (state.selectedRatio !== selectedRatio || state.isLandscape !== isLandscape) keepLayoutLook();
      setSelectedRatio(state.selectedRatio);
      setIsLandscape(state.isLandscape);
      setHistoryState(prev => ({ ...prev, index: nextIndex }));
    }
  };

  useEffect(() => {
    if (activeTab !== 'color') {
      setColorPickerActive(false);
      // 離開顏色分頁就回到底色那一頁，下次進來不會停在紋理調色頁
      setColorSub('bg');
    }
    
    if (activeTab === 'layout') {
      setTimeout(() => {
        const el = document.getElementById('active-layout-button');
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      }, 50);
    }
  }, [activeTab]);

  const [slotToUpload, setSlotToUpload] = useState<number | null>(null);
  /** 容器還沒量到之前用的是預設值，先不要畫出來，不然量到的瞬間會跳一下 */
  const [allowSingleLayout, setAllowSingleLayout] = useState(false);
  const [layoutSortBase, setLayoutSortBase] = useState(() => 4);
  const isLayoutChangeRef = useRef(false);

  useEffect(() => {
    if (isLayoutChangeRef.current) {
      isLayoutChangeRef.current = false;
    } else {
      setLayoutSortBase(images.length);
    }
  }, [images.length]);

  // 拖放換位置的狀態
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [hoveredSwapTargetIndex, setHoveredSwapTargetIndex] = useState<number | null>(null);

  // 手機觸控的狀態
  const [touchDraggedIndex, setTouchDraggedIndex] = useState<number | null>(null);
  /* 長按拿起照片的小圖（utils/swapLift.ts，iPhone 上由原生畫）。按著時先準備好，長按成立馬上出現 */
  const swapLiftRef = useRef<{ lift?: SwapLift; unprepare?: () => void } | null>(null);
  useEffect(watchSwapFinger, []);
  const readySwapLift = (src: string, rotation = 0) => { dropSwapLift(); swapLiftRef.current = { unprepare: prepareLift(src, () => src, rotation) }; };
  const raiseSwapLift = (src: string, x: number, y: number, rotation = 0) => { (swapLiftRef.current ||= {}).lift = liftPhoto({ x, y, size: Math.round(80 * (0.65 + 0.35 * Math.min(1, kRef.current || 1))), name: src, rotation }); };
  const dropSwapLift = (swapped = false) => { const s = swapLiftRef.current; swapLiftRef.current = null; s?.unprepare?.(); s?.lift?.end(swapped); };
  const [touchDragOverIndex, setTouchDragOverIndex] = useState<number | null>(null);

  const touchDragState = useRef<{
    startX: number;
    startY: number;
    currentIndex: number;
    hasMoved: boolean;
  } | null>(null);

  const touchZoomState = useRef<{
    startDist: number;
    startZoom: number;
  } | null>(null);
  const wasZoomingRef = useRef<boolean>(false);

  const touchDragOverIndexRef = useRef<number | null>(null);
  const touchPosRef = useRef<{ x: number; y: number } | null>(null);

  // 手機長按拖動換位置用的 ref
  const longPressTimeoutRef = useRef<number | null>(null);
  const isLongPressedRef = useRef<boolean>(false);
  const touchStartPosRef = useRef<{ x: number; y: number } | null>(null);
  /** 長按成立前持續記錄手指真實位置，縮圖出現時才會正好以手指為中心。 */
  const pendingLongPressPosRef = useRef<{ x: number; y: number } | null>(null);
  // 格子要維持 touch-action:none，長按排序才拿得到手勢，但這樣照片蓋住畫布的地方原生的左右捲動就沒了。
  // 沒有長按進行中時，用原始觸控位移自己捲
  const cellSwipeRef = useRef<{ lastX: number; active: boolean } | null>(null);

  // 浮動圖片的長按換位置，以及格子拖動和這裡共用的放置目標提示
  const floatSwapRef = useRef<{
    id: string; src: string; cell?: number; startX: number; startY: number;
    lastX: number; lastY: number; swiping: boolean; dragging: boolean;
  } | null>(null);
  const floatSwapTimerRef = useRef<number | null>(null);
  const swapOverRef = useRef<SwapTarget | null>(null);
  const [swapOver, setSwapOver] = useState<SwapTarget | null>(null);
  const [floatDragSrc, setFloatDragSrc] = useState<string | null>(null);
  useEffect(() => () => { if (floatSwapTimerRef.current) clearTimeout(floatSwapTimerRef.current); dropSwapLift(); }, []);

  const setSwapOverTarget = (t: SwapTarget | null) => {
    const a = swapOverRef.current;
    const same = a && t && a.kind === t.kind &&
      (a.kind === 'cell'
        ? a.idx === (t as any).idx && a.layoutId === (t as any).layoutId
        : a.id === (t as any).id && (a.kind !== 'pola' || a.cell === (t as any).cell));
    if (same) return;
    swapOverRef.current = t;
    setSwapOver(t);
    classicPolaDim = t?.kind === 'pola' ? { id: t.id, cell: t.cell } : null;
    vectorScene.flush();
  };
  const pointerStartPosRef = useRef<{ x: number; y: number } | null>(null);
  const dragOrMoveOccurredRef = useRef<boolean>(false);

  // 在選中的格子裡拖動照片用的指標狀態
  const pointerState = useRef({
    isDraggingContent: false,
    // 只認第一根手指：第二根落下就是要縮放，不是要平移
    pointerId: -1,
    startX: 0,
    startY: 0,
    startOffsetX: 0,
    startOffsetY: 0,
    cellIdx: -1
  });

  const fileInputRef = useRef<HTMLInputElement>(null);
  /* 影片另外一顆 —— 一個 accept 同時寫圖片與影片的話，相簿那一頁會兩種混在
     一起，找起來反而慢。走的是同一支 handleFileChange，行為完全一樣。 */
  const vidInputRef = useRef<HTMLInputElement>(null);
  /** 「替換」：只換選中那一張（照片、影片各一個選擇器） */
  const swapPhotoInputRef = useRef<HTMLInputElement>(null);
  const swapVideoInputRef = useRef<HTMLInputElement>(null);
  const documentInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!pagesContainerRef.current || !containerRef.current) return;
    vectorScene.imageResolver=getPreviewImg;
    vectorScene.pagePatternPainter=(ctx,id,w,h)=>{const page=pagesRef.current.find(p=>p.id===id);if(page)paintPattern(ctx,w,h,pagePattern(page));};
    vectorScene.boundsOf=id=>sceneBoundsRef.current(id);
    vectorScene.pagePatternKey=id=>{const page=pagesRef.current.find(p=>p.id===id);return page&&pagePattern(page);};
    return vectorScene.attach(pagesContainerRef.current, containerRef.current, () => (kRef.current || 1) * sheetMoveScale());
  }, [vectorScene]);
  useLayoutEffect(() => {
    if (pages.length < 2) {
      vectorScene.remove('__page-seams');
      // 單頁在拖動回彈時也要一次提交照片和頁面；
      // 拿掉分隔線不能讓線條拖到下一格才畫（flushSoon 照樣在這格合成前畫，每次提交一次）
      vectorScene.flushSoon();
      return;
    }
    vectorScene.set('__page-seams', {
      z: 400000,
      // 只有露出來的接縫需要自己的淡入畫格。頁面移動時已經同步提交整個場景；
      // 一直跑的 240ms 計時器會讓每個拖動、縮放畫格多畫一次
      animateUntil: () => pagesMode
        ? Math.max(0, ...sortSeamVisibleSince.current.values()) + 160 : 0,
      still: () => pagesMode || kAnimRef.current || sheetMoving() || canvasZoomRef.current || zoomSpringRef.current || crossScrollFrame.current ? null : `${previewW},${previewH},${pages.length}`,
      clear: area => vectorScene.pageBounds().every((r, i) => !i || area.r < r.x - 4 || area.l > r.x + 4),
      paint: ctx => {
        const host = pagesContainerRef.current;
        if (!host || pages.length < 2) return;
        const k = Math.max(.0001, kRef.current || 1);
        const dpr = Math.max(1, window.devicePixelRatio || 1);
        /* 線寬固定：約 1.3pt，取整數個實體像素（不隨縮放改變，不然縮放時會一階一階地忽粗忽細） */
        const devW = Math.max(1, Math.round(1.3 * dpr));
        const width = devW / dpr / k;
        let bounds: SceneBounds = {x:0,y:0,width:0,height:0};
        /* 每一格都把線的左右兩邊對齊到實體像素格：沒對齊時線的兩邊是半透明的，
           放大縮小時每一格落在不同的小數位置，粗細深淺一直變 —— 看起來就是分割線在動。 */
        const seam = (x: number,y: number,h: number) => {
          const m = ctx.getTransform();
          /* 縮放、過渡中：線的位置跟照片一樣連續移動（粗細固定不變）。這時硬對齊像素格的話，
             線會一次跳兩個像素、照片卻平順走，看起來就是分割線在抖。停下來才對齊成最銳利。 */
          const moving = !!(kAnimRef.current || sheetMoving() || canvasZoomRef.current || zoomSpringRef.current || crossScrollFrame.current);
          if (!moving && Math.abs(m.b) < 1e-9 && Math.abs(m.c) < 1e-9 && m.a > 0) {
            const { X0, off, q } = seamPixels(ctx, m, x + width / 2, k, dpr, devW);
            ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
            const top = m.d * y + m.f, bottom = m.d * (y + h) + m.f;
            ctx.fillRect((X0 - off) * q, top, devW * q, bottom - top);
            ctx.restore();
          } else ctx.fillRect(x,y,width,h);
          bounds=unionSceneBounds(bounds,sceneRectBounds(ctx,x,y,width,h));
        };
        ctx.fillStyle = shadeHex(WORKSPACE_BG, PAGE_SEAM_INK);
        if (pagesMode) {
          const poses = pages.map((_, index) => {
            const move = pageContentShift(index);
            return { index, x: index * previewW + (move?.dx ?? 0), scale: move?.s ?? 1 };
          });
          const visible = new Set(settledSortSeams(poses, previewW, pageDragIdx ?? dragSettle?.page ?? null));
          const since = sortSeamVisibleSince.current;
          for (const slot of since.keys()) if (!visible.has(slot)) since.delete(slot);
          for (const slot of visible) {
            if (!since.has(slot)) since.set(slot, performance.now());
            const t = Math.min(1, (performance.now() - since.get(slot)!) / 160);
            ctx.globalAlpha = t * t * (3 - 2 * t);
            // 格位不動，移動的頁面不會帶著分隔線走
            seam(slot * previewW - width / 2, 0, previewH);
          }
          ctx.globalAlpha = 1;
          return bounds;
        }
        // 一般模式下接縫本來就看得到，進入排序時維持；只有真的被拖動藏住的接縫才淡入
        for (let slot = 1; slot < pages.length; slot++) {
          sortSeamVisibleSince.current.set(slot, performance.now() - 160);
        }
        // 重新排序時讀同一條實際畫出來的頁面邊緣；不另外加 CSS transform、反向縮放或合成器動畫
        vectorScene.pageBounds().forEach((r, i) => {
          if (!i) return;
          seam(r.x - width / 2, r.y, r.height);
        });
        ctx.globalAlpha = 1;
        return bounds;
      },
    });
    vectorScene.flushSoon();
  });

  // 參考線跟接縫用同一個畫格變換，寬度另外算
  useLayoutEffect(() => {
    if (!activeGuidelines.length) {
      vectorScene.remove('__alignment-guides');
      vectorScene.flushSoon();
      return;
    }
    vectorScene.set('__alignment-guides', {
      z: 475000,
      animateUntil: Infinity,
      paint: ctx => {
        const k = Math.max(.0001, kRef.current || 1);
        const width = 1.6 / k;
        const totalWidth = pages.length * previewW, dpr = Math.max(1, window.devicePixelRatio || 1);
        const seams = pages.slice(1).map((_, i) => (i + 1) * previewW), seamW = Math.max(1, Math.round(1.3 * dpr)) / dpr / k;
        /* 疊在分割線上的虛線：中心對準分割線真正畫出來的那幾個像素（分割線停下來時有對齊像素格） */
        const onSeam = (c: CanvasRenderingContext2D, at: number) => {
          const m = c.getTransform(); if (!seams.includes(at) || m.a <= 0 || Math.abs(m.b) > 1e-9 || Math.abs(m.c) > 1e-9) return at;
          const devW = Math.max(1, Math.round(1.3 * dpr)), { X0, off, q } = seamPixels(c, m, at, k, dpr, devW); return ((X0 + devW / 2 - off) * q - m.e) / m.a;
        };
        let bounds: SceneBounds = { x: 0, y: 0, width: 0, height: 0 };
        ctx.strokeStyle = '#3b82f6';ctx.lineWidth=width;
        ctx.setLineDash([6/k,5/k]);ctx.lineDashOffset=-(performance.now()*.018%11)/k;
        for (const guide of activeGuidelines) {
          const vertical = guide.type === 'vertical';
          const x = vertical
            ? Math.max(0, Math.min(totalWidth - width, onSeam(ctx, guideBeside(guide.coord, seams, guide.cx ?? guide.coord, seamW, width, 1 / dpr / k)) - width / 2))
            : guide.x0 ?? 0;
          const y = vertical ? 0 : Math.max(0, Math.min(previewH - width, guide.coord - width / 2));
          const w = vertical ? width : (guide.x1 ?? totalWidth) - x;
          const h = vertical ? previewH : width;
          ctx.beginPath();
          if(vertical){ctx.moveTo(x+width/2,y);ctx.lineTo(x+width/2,y+h);}
          else{ctx.moveTo(x,y+width/2);ctx.lineTo(x+w,y+width/2);}
          ctx.stroke();
          bounds = unionSceneBounds(bounds, sceneRectBounds(ctx, x, y, w, h));
        }
        ctx.setLineDash([]);ctx.lineDashOffset=0;return bounds;
      },
    });
    vectorScene.flushSoon();
  }, [activeGuidelines, pages.length, previewW, previewH, vectorScene]);

  // 動態量容器大小
  useEffect(() => {
    if (!containerRef.current) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          if(crossPanelState.current.panel==='none'||crossPanelState.current.closing)idleViewportHeight.current=height;
          setContainerSize(v=>v.width===width&&v.height===height?v:{ width, height });
          setContainerMeasured(true);
        }
      }
    });
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  // 版面、比例、間距或預覽尺寸改變時自動把圖片位移限制在範圍內，避免跑位、露出空白
  const imagesStateKey = images.map(img => `${img.zoom || 1}-${img.rotation || 0}-${img.url || ''}`).join(',');

  useEffect(() => {
    if (images.length === 0) return;
    const templates = TEMPLATE_MAP[images.length] || [];
    const activeTmpl = templates[templateIndex] || templates[0];
    if (!activeTmpl) return;
 
    const { width: previewW, height: previewH } = getRatioDimensions();
 
    let hasChanges = false;
    const clamped = images.map((cell, idx) => {
      if (!cell || !cell.url) return cell;
      const rawRect = activeTmpl.rects[idx];
      const rect = rawRect && resolveLayoutRect(rawRect, previewW, previewH, activeLayout?.overlaySize);
      if (!rect) return cell;
 
      const cellWidth = rect.w * previewW;
      const cellHeight = rect.h * previewH;
      if (cellWidth <= 0 || cellHeight <= 0) return cell;
 
      const w_img = cell.naturalWidth || 800;
      const h_img = cell.naturalHeight || 600;
      const is90or270 = (cell.rotation % 180) !== 0;
      const drawW = is90or270 ? h_img : w_img;
      const drawH = is90or270 ? w_img : h_img;
 
      const scaleX = cellWidth / drawW;
      const scaleY = cellHeight / drawH;
      const coverScale = Math.max(scaleX, scaleY);
      const finalScale = coverScale * (cell.zoom || 1);
 
      const rotatedImgW = is90or270 ? (h_img * finalScale) : (w_img * finalScale);
      const rotatedImgH = is90or270 ? (w_img * finalScale) : (h_img * finalScale);
 
      const maxShiftX = Math.max(0, (rotatedImgW - cellWidth) / 2) / cellWidth;
      const maxShiftY = Math.max(0, (rotatedImgH - cellHeight) / 2) / cellHeight;
 
      const newOffsetX = Math.max(-maxShiftX, Math.min(maxShiftX, cell.offsetX));
      const newOffsetY = Math.max(-maxShiftY, Math.min(maxShiftY, cell.offsetY));
 
      if (Math.abs(newOffsetX - cell.offsetX) > 0.001 || Math.abs(newOffsetY - cell.offsetY) > 0.001) {
        hasChanges = true;
        return {
          ...cell,
          offsetX: newOffsetX,
          offsetY: newOffsetY
        };
      }
      return cell;
    });
 
    if (hasChanges) {
      setImages(clamped);
    }
  }, [templateIndex, selectedRatio, isLandscape, gap, containerSize.width, containerSize.height, images.length, imagesStateKey]);

  const brushPoint = (clientX: number, clientY: number): ClassicBrushPoint | null => {
    const root = pagesContainerRef.current;
    if (!root) return null;
    const r = root.getBoundingClientRect();
    const totalW = pages.length * previewW;
    const kx = r.width / Math.max(1, totalW);
    const ky = r.height / Math.max(1, previewH);
    const p = { x: (clientX - r.left) / Math.max(.0001, kx), y: (clientY - r.top) / Math.max(.0001, ky) };
    return p.x >= 0 && p.x <= totalW && p.y >= 0 && p.y <= previewH ? p : null;
  };
  const brushBounds = (s: ClassicBrushStroke) => {
    const xs = s.points.map(p => p.x), ys = s.points.map(p => p.y), pad = s.width / 2 + 5;
    return {
      x: Math.min(...xs) - pad, y: Math.min(...ys) - pad,
      w: Math.max(1, Math.max(...xs) - Math.min(...xs) + pad * 2),
      h: Math.max(1, Math.max(...ys) - Math.min(...ys) + pad * 2),
    };
  };
  const eraseBrushAt = (p: ClassicBrushPoint) => {
    const radius = Math.max(8, brushWidth / 2);
    setBrushStrokes(prev => prev.flatMap(s => {
      const hit = radius + s.width / 2;
      const groups: ClassicBrushPoint[][] = [];
      let group: ClassicBrushPoint[] = [];
      s.points.forEach(q => {
        if (Math.hypot(q.x - p.x, q.y - p.y) <= hit) {
          if (group.length) groups.push(group);
          group = [];
        } else group.push(q);
      });
      if (group.length) groups.push(group);
      if (groups.length === 1 && groups[0].length === s.points.length) return [s];
      /* 橡皮擦只切掉碰到的路段，不會因為擦到一小點就刪除整組筆畫。 */
      return groups.map((points, index) => ({
        ...s, points,
        id: index === 0 ? s.id : `${s.id}-cut-${Date.now().toString(36)}-${index}`,
      }));
    }));
  };
  const brushAtPoint = (p: ClassicBrushPoint) => {
    const segmentDistance = (q: ClassicBrushPoint, a: ClassicBrushPoint, b: ClassicBrushPoint) => {
      const vx = b.x - a.x, vy = b.y - a.y;
      const vv = vx * vx + vy * vy;
      const t = vv <= 1e-6 ? 0 : Math.max(0, Math.min(1, ((q.x - a.x) * vx + (q.y - a.y) * vy) / vv));
      return Math.hypot(q.x - (a.x + vx * t), q.y - (a.y + vy * t));
    };
    return [...brushStrokes].sort((a, b) => b.z - a.z).find(s => {
      const hit = Math.max(8, s.width / 2 + 5);
      if (s.points.length === 1) return Math.hypot(p.x - s.points[0].x, p.y - s.points[0].y) <= hit;
      for (let i = 1; i < s.points.length; i++) if (segmentDistance(p, s.points[i - 1], s.points[i]) <= hit) return true;
      return false;
    }) || null;
  };
  const handleBrushPointerDown = (e: React.PointerEvent) => {
    if (activeTab !== 'brush') return;
    e.preventDefault(); e.stopPropagation();
    const p = brushPoint(e.clientX, e.clientY);
    if (!p) return;
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* iOS may decline */ }
    setSelectedFloatingId(null); setSelectedIndex(null); setSelectedLayoutId(null); setSelectedBrushId(null);
    if (brushEraser) { eraseBrushAt(p); brushLiveRef.current = { pointerId: e.pointerId, stroke: { id: 'eraser', kind: brushKind, points: [p], color: '#000', width: brushWidth, hardness: brushHardness, z: 0 } }; return; }
    /* 點在既有筆畫上＝選取；點空白處才開始新的一筆。這讓每次鬆手形成的
       path 都是真正可再次選取、調整圖層或刪除的物件。 */
    const hit = brushAtPoint(p);
    if (hit) { setSelectedBrushId(hit.id); return; }
    const stroke: ClassicBrushStroke = {
      id: `brush-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      kind: brushKind, points: [p], color: brushColor, width: brushWidth,
      hardness: brushHardness, z: layerStack.length + brushStrokes.length,
    };
    brushLiveRef.current = { pointerId: e.pointerId, stroke };
    setBrushStrokes(prev => [...prev, stroke]);
  };
  const handleBrushPointerMove = (e: React.PointerEvent) => {
    const live = brushLiveRef.current;
    if (activeTab !== 'brush' || !live || live.pointerId !== e.pointerId) return;
    e.preventDefault(); e.stopPropagation();
    const p = brushPoint(e.clientX, e.clientY);
    if (!p) return;
    const last = live.stroke.points[live.stroke.points.length - 1];
    if (last && Math.hypot(p.x - last.x, p.y - last.y) < Math.max(1.2, brushWidth * .08)) return;
    if (brushEraser) { eraseBrushAt(p); live.stroke.points.push(p); return; }
    live.stroke = { ...live.stroke, points: [...live.stroke.points, p] };
    const next = live.stroke;
    setBrushStrokes(prev => prev.map(s => s.id === next.id ? next : s));
  };
  const handleBrushPointerUp = (e: React.PointerEvent) => {
    const live = brushLiveRef.current;
    if (!live || live.pointerId !== e.pointerId) return;
    e.preventDefault(); e.stopPropagation();
    brushLiveRef.current = null;
    if (!brushEraser && live.stroke.points.length) setSelectedBrushId(live.stroke.id);
  };

  const brushPath = (s: ClassicBrushStroke) => {
    if (!s.points.length) return '';
    if (s.points.length === 1) return `M ${s.points[0].x} ${s.points[0].y} l .01 .01`;
    let d = `M ${s.points[0].x} ${s.points[0].y}`;
    for (let i = 1; i < s.points.length - 1; i++) {
      const p = s.points[i], n = s.points[i + 1];
      d += ` Q ${p.x} ${p.y} ${(p.x + n.x) / 2} ${(p.y + n.y) / 2}`;
    }
    const z = s.points[s.points.length - 1];
    return `${d} L ${z.x} ${z.y}`;
  };

  /* --- 換比例時，浮動物件要跟著頁面一起縮放 ---
     圖片／文字這些浮動物件的 x/y 是「從頁面左上角算起的絕對像素」，
     而佈局（格子）是以頁面中心為基準的偏移量。所以換頁面比例的時候，
     格子會自己待在中間，浮動物件卻原地不動 —— 頁面一變窄或變矮，
     原本靠邊的物件就跑到頁面外面、被裁掉（上方的物件最常中招）。

     這裡在頁面尺寸真的變了的那一刻，把每個浮動物件按比例重新擺一次：
       · 中心點：依 x、y 兩個方向各自的縮放比例移動 → 相對位置不變
       · 大小：頁面變小的時候乘上兩個比例中「較小」的那個 → 等比縮放，
               圖不會被壓扁，而且原本在框內的一定還在框內

     ── 大小那一項為什麼要分兩種 ─────────────────────────────────────
     不能不管變大變小都取 min，那是**不可逆**的：
     直式 → 橫式時 (sx, sy) = (1, 0.56)，取 min 縮成 0.56；
     切回來 (1, 1.77) 取 min 卻是 1 —— 沒有還原。所以只要來回切幾次，
     物件就一路縮下去（實測 56px → 32 → 18 → 10 → 8 → 6 → 4）。
     「頁面變小取 min、變大取 max」：變小的方向行為不變
     （不會有東西被裁掉），變大的方向剛好是它的反運算，來回切就原地不動。
     面積剛好沒變的那種（例如長寬互換）走幾何平均＝1，同樣是對稱的。 */
  const pageFrameRef = useRef<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const prev = pageFrameRef.current;
    pageFrameRef.current = { w: previewW, h: previewH };
    if (!prev || prev.w <= 0 || prev.h <= 0 || previewW <= 0 || previewH <= 0) return;
    // 只有真的變了才動（0.5px 以內當作沒變，避免量測誤差一直觸發）
    if (Math.abs(prev.w - previewW) < 0.5 && Math.abs(prev.h - previewH) < 0.5) return;
    const sx = previewW / prev.w;
    const sy = previewH / prev.h;
    const s = pageObjectScale(prev, { w: previewW, h: previewH });
    setFloatingImages(list => list.length === 0 ? list : list.map(f => {
      /* 版面盒的中心就是 x + width/2（scale 是以中心為原點放大的，
         見 wrapGeo），所以搬中心、再把左上角推回去就對了。 */
      const cx = (f.x + f.width / 2) * sx;
      const cy = (f.y + f.height / 2) * sy;
      return { ...f, scale: f.scale * s, x: cx - f.width / 2, y: cy - f.height / 2 };
    }));
  }, [previewW, previewH]);

  /** 頁面順序模式縮小的倍率：騰出下面那兩顆按鈕的高度 */
  /** rAF 迴圈裡要用到的頁寬（不想讓迴圈跟著每次 render 重掛） */
  const previewWRef = useRef(previewW);
  previewWRef.current = previewW;
  const previewHRef = useRef(previewH);
  previewHRef.current = previewH;
  if (!pageMorphRef.current) stripSizeRef.current = { w: previewW, h: previewH };
  classicPage.w = previewW; classicPage.h = previewH;
  containerWRef.current = containerSize.width;
  const lastFirstPageCenter = useRef<number | null>(null);
  /**
   * 沒有縮放動畫在跑的時候，整排的版面就是目標倍率該有的樣子。
   * （換頁數、換版型比例、視窗大小改變都走這裡；動畫期間交給 rAF 每一帧寫。）
   */
  useLayoutEffect(() => {
    if (kAnimRef.current) return;
    // 手指還在畫布上捏合時，倍率由手勢每一帧直接寫，這裡不要插手
    if (canvasZoomRef.current) return;
    kRef.current = pagesScale;
    /* 放大後高度超過工作區時 target 會是負值，這正是保持中心縮放所需的
       上移量。不能夾成 0，否則 state 提交後又會把畫布強制貼回頂部。 */
    stripTopRef.current = crossTargetTop;
    applyStripGeometry(pagesScale);
    // 最小 16pt 留白供拖動使用。寬頁若從 scrollLeft=0 起步，右邊會超出視窗。
    // 僅跟隨仍然置中的首頁。手動平移、縮放與模式切換保留自己的錨點。
    const viewport = containerRef.current;
    if (viewport && containerMeasured && draftReady && !pagesMode && !motionModeRef.current && crossPanel==='none' && !crossClosing) {
      const center = pageScrollLeft(0, containerSize.width, pagesScale);
      const previous = lastFirstPageCenter.current ?? 0;
      const restore=crossReturnScrollRef.current;
      if(restore&&restore.w===previewW&&Math.abs(restore.zoom-pagesScale)<.0001&&restore.viewportW===viewport.clientWidth&&restore.order===pageOrderKey){
        const desired=Math.max(0,Math.min(viewport.scrollWidth-viewport.clientWidth,restore.scroll));
        viewport.scrollLeft=desired;
        stripSubpixelXRef.current=(viewport.scrollLeft-desired)/Math.max(.0001,pagesScale);
        applyStripPose(pagesScale);
        crossReturnScrollRef.current=null;
      }else if (activePageIndex === 0 && (lastFirstPageCenter.current===null||Math.abs(center-previous)>.51) && Math.abs(viewport.scrollLeft - previous) < 0.51
          && Math.abs(previewW * pagesScale - fitWidth) < 0.51) {
        viewport.scrollLeft = center;
        // 內容還沒撐開、捲不到的話先不記，下一次量到再補（不然第一頁會一直偏右幾點、右邊被切掉）
        if (center - viewport.scrollLeft > 1) return;
      }
      lastFirstPageCenter.current = center;
    }
    /* 首次量到真正畫布尺寸時，幾何會由預設值再更新一次；加號也必須在
       同一輪 layout 後重新定位，不能沿用第一次量測留下的 Y 位移。 */
    positionPageCtls();
    const raf = requestAnimationFrame(positionPageCtls);
    return () => cancelAnimationFrame(raf);
  }, [pagesScale, pages.length, previewW, previewH, containerSize.width, containerSize.height, containerMeasured, draftReady, fitWidth, crossTargetTop, applyStripGeometry, positionPageCtls]);
  /** 格子在畫面上的實際大小會乘上整組佈局的縮放；把螢幕位移換算成格內偏移時要跟著乘。 */
  const layoutScale = activeLayout?.t?.scale ?? 1;

  // 在選中的格子裡拖動照片的指標事件
  const handleContentPointerDown = (e: React.PointerEvent<HTMLDivElement>, idx: number) => {
    if (selectedIndex !== idx) return;
    if (isLongPressedRef.current) return;
    // 第二根手指落下＝要雙指縮放了：把平移收掉，不然兩根手指的移動
    // 會輪流被拿來當平移量，照片就在兩根手指之間亂跳
    if (pointerState.current.isDraggingContent) {
      pointerState.current.isDraggingContent = false;
      pointerState.current.cellIdx = -1;
      return;
    }
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);

    // 重設內容拖動的移動旗標
    dragOrMoveOccurredRef.current = false;
    pointerStartPosRef.current = { x: e.clientX, y: e.clientY };

    const cell = images[idx];
    pointerState.current = {
      isDraggingContent: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startOffsetX: cell ? cell.offsetX : 0,
      startOffsetY: cell ? cell.offsetY : 0,
      cellIdx: idx
    };
  };

  const handleContentPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointerState.current.isDraggingContent) return;
    // 別的手指（或縮放中冒出來的事件）不算：平移只跟著當初按下的那一根
    if (e.pointerId !== pointerState.current.pointerId) return;
    if (wsGestureRef.current?.mode === 'pinch') {
      pointerState.current.isDraggingContent = false;
      return;
    }
    if (isLongPressedRef.current) {
      pointerState.current.isDraggingContent = false;
      return;
    }
    e.stopPropagation();

    // 看距離決定要不要取消點擊
    if (pointerStartPosRef.current) {
      const dx = e.clientX - pointerStartPosRef.current.x;
      const dy = e.clientY - pointerStartPosRef.current.y;
      if (Math.hypot(dx, dy) > 8) {
        dragOrMoveOccurredRef.current = true;
      }
    }

    const { startX, startY, startOffsetX, startOffsetY, cellIdx } = pointerState.current;
    /* 手指由畫布那一層（原生）移動；這裡只剩滑鼠用。以前兩邊每一格各改一次，白做一倍 */
    if (cellIdx === -1 || e.pointerType === 'touch') return;
    // 格子的寬高是內容單位（previewW／previewH），滑鼠是螢幕像素 —— 先除回去
    const kc = kRef.current || 1;
    applyCellPan(cellIdx, startOffsetX, startOffsetY, (e.clientX - startX) / kc, (e.clientY - startY) / kc);
  };

  const handleContentPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerState.current.isDraggingContent) {
      e.stopPropagation();
      pointerState.current.isDraggingContent = false;
      pointerState.current.cellIdx = -1;
    }
  };

  // HTML5 拖放換圖片
  const handleDragStart = (e: React.DragEvent<HTMLDivElement>, idx: number) => {
    if (pointerState.current.isDraggingContent) {
      e.preventDefault();
      return;
    }

    // 拖動預覽圖照原比例、不要圓角
    const img = e.currentTarget.querySelector('img');
    if (img) {
      const container = document.createElement('div');
      const w_nat = images[idx]?.naturalWidth || img.naturalWidth || 800;
      const h_nat = images[idx]?.naturalHeight || img.naturalHeight || 600;
      const aspect = w_nat / h_nat;

      // 長邊基準 200px
      let dragW = 200;
      let dragH = 200;
      if (aspect >= 1) {
        dragW = 200;
        dragH = Math.round(200 / aspect);
      } else {
        dragW = Math.round(200 * aspect);
        dragH = 200;
      }

      container.style.width = `${dragW}px`;
      container.style.height = `${dragH}px`;
      container.style.position = 'fixed';
      container.style.top = '-2000px';
      container.style.left = '-2000px';
      container.style.zIndex = '-9999';
      container.style.borderRadius = '0px';
      container.style.overflow = 'hidden';
      container.style.border = 'none';
      container.style.backgroundColor = '#000000';
      container.style.pointerEvents = 'none';

      const cloneImg = document.createElement('img');
      cloneImg.src = images[idx]?.url || img.src;
      cloneImg.style.width = '100%';
      cloneImg.style.height = '100%';
      cloneImg.style.maxWidth = 'none';
      cloneImg.style.maxHeight = 'none';
      cloneImg.style.objectFit = 'cover';
      cloneImg.style.borderRadius = '0px';
      cloneImg.style.transform = `rotate(${images[idx]?.rotation || 0}deg)`;

      container.appendChild(cloneImg);
      document.body.appendChild(container);
      e.dataTransfer.setDragImage(container, dragW / 2, dragH / 2);

      setTimeout(() => {
        if (container.parentNode) {
          container.parentNode.removeChild(container);
        }
      }, 0);
    }

    // 包在 setTimeout 裡，讓瀏覽器先拍好拖動預覽圖，再藏起來源格子的圖
    setTimeout(() => {
      setDraggedIndex(idx);
    }, 0);

    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>, idx: number) => {
    e.preventDefault();
    if (draggedIndex === null || draggedIndex === idx) return;
    if (selectedIndex === draggedIndex) return;
    setDragOverIndex(idx);
  };

  const handleDragLeave = () => {
    setDragOverIndex(null);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>, idx: number) => {
    e.preventDefault();
    if (draggedIndex === null || draggedIndex === idx) return;
    if (selectedIndex === draggedIndex) return;

    setImages(prev => {
      const copy = [...prev];
      const temp = { ...copy[draggedIndex] };
      // 換完之後兩張都要填滿格子（zoom = 1.0、offsetX = 0、offsetY = 0）
      copy[draggedIndex] = {
        ...copy[idx],
        zoom: 1.0,
        offsetX: 0,
        offsetY: 0
      };
      copy[idx] = {
        ...temp,
        zoom: 1.0,
        offsetX: 0,
        offsetY: 0
      };
      return copy;
    });

    if (selectedIndex === draggedIndex) {
      setSelectedIndex(idx);
    } else if (selectedIndex === idx) {
      setSelectedIndex(draggedIndex);
    }

    setDraggedIndex(null);
    setDragOverIndex(null);
  };

  const handleDragEnd = () => {
    setDraggedIndex(null);
    setDragOverIndex(null);
  };

  /* 同一時間只能選中一個：圖片／文字和佈局兩邊都被選到時，留下後來選的那個。
     在畫面畫出來之前就收掉，所以不會有一格同時看到兩個框、兩條工具列。 */
  const lastPickRef = useRef<{ float: string | null; layout: string | null }>({ float: null, layout: null });
  if (selectedFloatingId && selectedLayoutId) {
    if (selectedLayoutId === lastPickRef.current.layout) { setSelectedLayoutId(null); setSelectedIndex(null); }
    else setSelectedFloatingId(null);
  } else lastPickRef.current = { float: selectedFloatingId, layout: selectedLayoutId };
  /** 兩段式選取：先選整組佈局，已經選中同一個佈局時再點才選到裡面的格子。 */
  const selectCellOrLayout = (layoutId: string, idx: number) => {
    // 兩段式：第一次點先選整組佈局，已經選中同一個佈局時再點才選到裡面的格子。
    if (selectedLayoutId !== layoutId) {
      setSelectedLayoutId(layoutId);
      setSelectedIndex(null);
      setSelectedFloatingId(null);
      return;
    }
    setSelectedIndex(idx);
    // 空格子被選到就直接開選圖（觸控的合成 click 會被防重複機制擋掉，這裡要自己開）
    const lay = pages.flatMap(p => p.layouts).find(l => l.id === layoutId);
    if (lay && !lay.images[idx]?.url) {
      setSlotToUpload(idx);
      replaceInputRef.current?.click();
    }
  };

  const swapAutoSelectRef = useRef(false);
  /** 長按互換前原本選著的圖片／文字：互換時先讓開，放手後選回來 */
  const swapAutoFloatRef = useRef<string | null>(null);
  const endSwapAutoSelect = () => {
    if (!swapAutoSelectRef.current) return;
    swapAutoSelectRef.current = false; setSelectedLayoutId(null); setSelectedIndex(null);
    if (swapAutoFloatRef.current) setSelectedFloatingId(swapAutoFloatRef.current);
    swapAutoFloatRef.current = null;
  };
  /* 手勢不管怎麼結束（系統打斷、第二根手指、切到背景），暫時選起來的佈局都要放掉 */
  const swapWasDraggingRef = useRef(false);
  useLayoutEffect(() => { if (touchDraggedIndex !== null) swapWasDraggingRef.current = true; else if (swapWasDraggingRef.current) { swapWasDraggingRef.current = false; endSwapAutoSelect(); } });
  const handleCellTouchStart = (e: React.TouchEvent<HTMLDivElement>, idx: number, layoutId: string) => {
    const isSelected = selectedIndex === idx;

    // 重設觸控移動的追蹤
    dragOrMoveOccurredRef.current = false;

    // 清掉現有的長按計時器
    if (longPressTimeoutRef.current) {
      clearTimeout(longPressTimeoutRef.current);
      longPressTimeoutRef.current = null;
    }
    isLongPressedRef.current = false;

    // 已經選中別的東西時，這一手勢屬於「畫布層級手勢」（移動/縮放選中物件），
    // 不要在這裡再啟動長按交換或格內縮放。
    if (selectedFloatingId) return;
    // 別的佈局被選取時，手勢屬於那個佈局
    if (selectedLayoutId !== null && selectedLayoutId !== layoutId) return;
    if (selectedIndex !== null && selectedIndex !== idx) return;
    // 註：這個佈局整組被選取時仍然允許往下走 —— 短拖曳會搬整組佈局，
    //     但長按 150ms 之後就切換成「拖曳交換這一格的照片」。

    if (e.touches.length >= 2) {
      /* 第二根手指交由最外層 workspace 判斷是縮放物件或縮放預覽。
         這裡只取消這張格子自己的長按計時，不再重設畫布、pointer、zoom 等
         全域狀態；先前那種整批接管正是 iOS 上雙指手勢被吃掉的原因。 */
      if (longPressTimeoutRef.current) {
        clearTimeout(longPressTimeoutRef.current);
        longPressTimeoutRef.current = null;
      }
      isLongPressedRef.current = false;
      pendingLongPressPosRef.current = null;
      return;
    } else if (e.touches.length === 1) {
      // 空格子不能拖
      const thisLayout = pages.flatMap(p => p.layouts).find(l => l.id === layoutId);
      if (!thisLayout?.images[idx]?.url) {
        // 空格子沒有長按交換，但仍要記起點，滑動時才判斷得出這是拖曳而不是點擊
        touchStartPosRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        return;
      }

      const touch = e.touches[0];
      const previewCell = thisLayout?.images[idx];
      /* 12/21 實機：跟著手指的縮圖只有 80 點寬，以前直接拿原圖（1200 萬像素解開 48MB），放手後節點離開畫面還解開著
         （回主頁後還佔 72MB）→ 用預覽小副本（長邊 1024，約 3MB），看起來一樣 */
      const liftSrc = previewSrc(previewCell!.url, 0), liftRot = previewCell!.rotation || 0;
      readySwapLift(liftSrc, liftRot);
      touchStartPosRef.current = { x: touch.clientX, y: touch.clientY };
      pendingLongPressPosRef.current = { x: touch.clientX, y: touch.clientY };
      cellSwipeRef.current = { lastX: touch.clientX, active: false };

      /* 長按門檻。原本 150ms 太短，手指稍微停一下就被判定成「要拖去交換」，
         滑動與點選都很容易誤觸。250ms 是拖曳排序常見的手感：還是立即，
         但已經過了「手指剛放上去那一瞬間」。 */
      holdTimeout(LONG_PRESS_MS, () => {
        const point = pendingLongPressPosRef.current || { x: touch.clientX, y: touch.clientY };
        if (selectionDraggingRef.current && Math.hypot(point.x - touch.clientX, point.y - touch.clientY) > 3) return;   // 選中的格子照片、佈局已經在拖了，不是長按（同自由照片）
        isLongPressedRef.current = true;

        // 長按觸發時，確定指標的內容拖動完全關掉
        pointerState.current.isDraggingContent = false;
        pointerState.current.cellIdx = -1;
        // 長按交換勝過「搬動整組佈局」與畫布捲動
        crossStage.letGo();
        layoutGestureRef.current = null;
        stopInertia();
        panRef.current = null;
        wsGestureRef.current = null;

        /* 12/21 拿起照片輕震一下（跟創意拼圖、系統照片 App 一樣；navigator.vibrate 在 iPhone 上沒有作用） */
        haptic('press');
        raiseSwapLift(liftSrc, point.x, point.y, liftRot);

        /* 沒有先選這個佈局也能直接長按互換：互換的那一套（找手指下面是哪一格、讓那一格變暗、
           放手時交換）都是對「選中的佈局」做的，所以這裡把它暫時選起來，放手後再取消。 */
        if (selectedLayoutId !== layoutId) { swapAutoSelectRef.current = true; swapAutoFloatRef.current = selectedFloatingId; setSelectedFloatingId(null); setSelectedLayoutId(layoutId); setSelectedIndex(null); }

        // 初始化自訂的觸控拖動狀態
        touchPosRef.current = point;
        touchDragState.current = {
          startX: point.x,
          startY: point.y,
          currentIndex: idx,
          hasMoved: true, // Started with long-press, mark as moved so the floating preview shows up!
        };

        setTouchDraggedIndex(idx);
      }, id => { longPressTimeoutRef.current = id; });
    }
  };

  const handleCellTouchMove = (e: React.TouchEvent<HTMLDivElement>, idx: number, layoutId: string) => {
    const isSelected = selectedIndex === idx;

    if (touchZoomState.current && e.touches.length >= 2) {
      e.preventDefault();
      dragOrMoveOccurredRef.current = true;
      const currentDist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      const factor = currentDist / touchZoomState.current.startDist;
      let newZoom = touchZoomState.current.startZoom * factor;
      newZoom = Math.max(1.0, Math.min(5.0, newZoom));

      // 在 state setter 裡一起算位移並限制範圍，任何一格都不會露出空白邊
      setImages(prev => prev.map((cell, i) => {
        if (i !== idx) return cell;

        const templates = TEMPLATE_MAP[prev.length] || [];
        const activeTmpl = templates[templateIndex] || templates[0];
        const rawRect = activeTmpl?.rects[i];
        const rect = rawRect && resolveLayoutRect(rawRect, previewW, previewH, activeLayout?.overlaySize);
        if (!rect) return { ...cell, zoom: newZoom };

        const cellWidth = rect.w * previewW;
        const cellHeight = rect.h * previewH;
        if (cellWidth <= 0 || cellHeight <= 0) return { ...cell, zoom: newZoom };

        const w_img = cell.naturalWidth || 800;
        const h_img = cell.naturalHeight || 600;
        const is90or270 = (cell.rotation % 180) !== 0;
        const drawW = is90or270 ? h_img : w_img;
        const drawH = is90or270 ? w_img : h_img;

        const scaleX = cellWidth / drawW;
        const scaleY = cellHeight / drawH;
        const coverScale = Math.max(scaleX, scaleY);
        const finalScale = coverScale * newZoom;

        const rotatedImgW = is90or270 ? (h_img * finalScale) : (w_img * finalScale);
        const rotatedImgH = is90or270 ? (w_img * finalScale) : (h_img * finalScale);

        const maxShiftX = Math.max(0, (rotatedImgW - cellWidth) / 2) / cellWidth;
        const maxShiftY = Math.max(0, (rotatedImgH - cellHeight) / 2) / cellHeight;

        const newOffsetX = Math.max(-maxShiftX, Math.min(maxShiftX, cell.offsetX));
        const newOffsetY = Math.max(-maxShiftY, Math.min(maxShiftY, cell.offsetY));

        return {
          ...cell,
          zoom: newZoom,
          offsetX: newOffsetX,
          offsetY: newOffsetY
        };
      }));
    } else if (e.touches.length === 1) {
      if (wasZoomingRef.current) {
        // 剛剛在縮放、還有一根手指沒放開的話，不要變成拖動
        return;
      }
      const touch = e.touches[0];
      pendingLongPressPosRef.current = { x: touch.clientX, y: touch.clientY };
      
      if (touchStartPosRef.current) {
        const dx = touch.clientX - touchStartPosRef.current.x;
        const dy = touch.clientY - touchStartPosRef.current.y;
        if (Math.hypot(dx, dy) > 8) {
          dragOrMoveOccurredRef.current = true;
        }
      }

      // 長按還沒觸發時，手指移太遠就取消
      if (!isLongPressedRef.current) {
        if (touchStartPosRef.current) {
          const dx = touch.clientX - touchStartPosRef.current.x;
          const dy = touch.clientY - touchStartPosRef.current.y;
          if (Math.hypot(dx, dy) > 10) {
            // 取消長按計時
            if (longPressTimeoutRef.current) {
              clearTimeout(longPressTimeoutRef.current);
              longPressTimeoutRef.current = null;
            }
          }
        }
        return; // 長按之前不拖動
      }

      if (touchDragState.current) {
        // 手機觸控拖動時擋掉畫面捲動
        if (e.cancelable) {
          e.preventDefault();
        }

        swapLiftRef.current?.lift?.move(touch.clientX, touch.clientY);
        const dx = touch.clientX - touchDragState.current.startX;
        const dy = touch.clientY - touchDragState.current.startY;

        touchDragState.current.hasMoved = true;
        
        const hoveredIdx = getCellIndexFromPoint(touch.clientX, touch.clientY);
        if (hoveredIdx !== touchDragOverIndexRef.current) {
          touchDragOverIndexRef.current = hoveredIdx;
          setTouchDragOverIndex(hoveredIdx);
        }
        // 格子也可以拖到浮動圖片上，或「另一個」版面的格子上
        const swapTarget = getSwapTargetFromPoint(touch.clientX, touch.clientY);
        const otherLayoutCell = !!swapTarget && swapTarget.kind === 'cell' && !!swapTarget.layoutId && swapTarget.layoutId !== layoutId;
        const other = swapTarget && (swapTarget.kind === 'floating' || swapTarget.kind === 'pola' || otherLayoutCell) ? swapTarget : null;
        setSwapOverTarget(other);
        swapLiftRef.current?.lift?.over(!!other || (hoveredIdx !== null && hoveredIdx !== touchDragState.current.currentIndex));
      }
    }
  };

  const handleCellTouchEnd = (e: React.TouchEvent<HTMLDivElement>, idx: number, layoutId: string) => {
    if (e.type === 'touchcancel') dragOrMoveOccurredRef.current = true;   // 系統接手去捲頁了：這一下不是點選
    // 雙指的兩次 touchend 都不能當成點格子。WebKit 不一定送出足夠的 pointermove。
    if (wasZoomingRef.current || e.type === 'touchcancel') dragOrMoveOccurredRef.current = true;

    // 清掉進行中的長按計時器
    if (longPressTimeoutRef.current) {
      clearTimeout(longPressTimeoutRef.current);
      longPressTimeoutRef.current = null;
    }

    if (touchZoomState.current) {
      touchZoomState.current = null;
    }

    if (touchDragState.current) {
      if (isLongPressedRef.current && touchDragState.current.hasMoved) {
        // 執行觸控換位置
        const targetOverIndex = touchDragOverIndexRef.current;
        const floatTarget = swapOverRef.current;
        const fromIdx = touchDragState.current.currentIndex;
        /* 12/21 放下時真的換了位置才輕脆一下（拖回原位不震） */
        const otherSpot = !!floatTarget && (floatTarget.kind === 'pola' || floatTarget.kind === 'floating' || (floatTarget.kind === 'cell' && !!floatTarget.layoutId && floatTarget.layoutId !== layoutId));
        const willSwap = otherSpot || (targetOverIndex !== null && targetOverIndex !== fromIdx);
        if (willSwap) haptic('snap');
        dropSwapLift(willSwap);
        const breathe = () => breatheAfterSwap({ kind: 'cell', idx: fromIdx, layoutId }, otherSpot ? floatTarget! : { kind: 'cell', idx: targetOverIndex!, layoutId });
        let moving: Promise<unknown> | null = null;

        if (floatTarget && floatTarget.kind === 'pola') {
          // 版面格子 ↔ 拍立得的格子（指名是哪一個佈局）
          moving = applyPolaSwap({ kind: 'cell', idx: fromIdx, src: images[fromIdx]?.url || '', layoutId } as any, floatTarget);
        } else if (floatTarget && floatTarget.kind === 'floating') {
          moving = applySwap({ kind: 'cell', idx: fromIdx, src: images[fromIdx]?.url || '' }, floatTarget);
        } else if (floatTarget && floatTarget.kind === 'cell' && floatTarget.layoutId && floatTarget.layoutId !== layoutId) {
          /* 拖到「另一個佈局」的格子：兩格整個對調（跟同一個佈局裡互換一樣，裁切位置歸零）。
             不能只找同一個佈局的格子，不然拖到別的佈局上放手什麼都不會發生。 */
          const toLayout = floatTarget.layoutId, toIdx = floatTarget.idx;
          setPages(prev => {
            const all = prev.flatMap(p => p.layouts);
            const src = all.find(l => l.id === layoutId)?.images[fromIdx];
            const dst = all.find(l => l.id === toLayout)?.images[toIdx];
            if (!src || !dst) return prev;
            const reset = { zoom: 1.0, offsetX: 0, offsetY: 0 };
            return prev.map(p => p.layouts.some(l => l.id === layoutId || l.id === toLayout)
              ? { ...p, layouts: p.layouts.map(l => l.id === layoutId
                  ? { ...l, images: l.images.map((c, i) => i === fromIdx ? { ...dst, ...reset } : c) }
                  : l.id === toLayout
                    ? { ...l, images: l.images.map((c, i) => i === toIdx ? { ...src, ...reset } : c) }
                    : l) }
              : p);
          });
          if (selectedIndex === fromIdx) setSelectedIndex(null);
        } else if (targetOverIndex !== null && targetOverIndex !== fromIdx) {
          const toIdx = targetOverIndex;

          setImages(prev => {
            const copy = [...prev];
            const temp = { ...copy[fromIdx] };
            copy[fromIdx] = {
              ...copy[toIdx],
              zoom: 1.0,
              offsetX: 0,
              offsetY: 0
            };
            copy[toIdx] = {
              ...temp,
              zoom: 1.0,
              offsetX: 0,
              offsetY: 0
            };
            return copy;
          });

          if (selectedIndex === fromIdx) {
            setSelectedIndex(toIdx);
          } else if (selectedIndex === toIdx) {
            setSelectedIndex(fromIdx);
          }
        }
        if (willSwap) void Promise.resolve(moving).then(breathe);
      } else {
        // 單純點一下（沒移動、沒拖動）就選取格子
        if (!dragOrMoveOccurredRef.current && tapped()) {
          selectCellOrLayout(layoutId, idx);
        }
      }
      // 為了互換暫時選起來的佈局：放手後回到原本「什麼都沒選」
      endSwapAutoSelect();

      touchDragState.current = null;
      touchDragOverIndexRef.current = null;
      setTouchDraggedIndex(null);
      setTouchDragOverIndex(null);
      setSwapOverTarget(null);
      touchPosRef.current = null;
    } else {
      // 一般放開，沒有進入拖動狀態
      if (!isLongPressedRef.current && !dragOrMoveOccurredRef.current && tapped()) {
        selectCellOrLayout(layoutId, idx);
      }
    }

    isLongPressedRef.current = false;
    dropSwapLift();
    touchStartPosRef.current = null;
    pendingLongPressPosRef.current = null;
    cellSwipeRef.current = null;
    touchHandledAtRef.current = Date.now();
  };

  // 卸載時清掉長按計時器
  useEffect(() => {
    return () => {
      if (longPressTimeoutRef.current) {
        clearTimeout(longPressTimeoutRef.current);
      }
    };
  }, []);

  /** 這批匯入的圖只放一次（等版面量好之後才放，見下面） */
  const initialPlacedRef = useRef(false);

  // 有傳 initialFiles 的話先放進來
  useEffect(() => {
    /* 一定要等畫布量好才放。
       這支不能只掛在 [initialFiles] 上，第一次執行時 containerSize 還是 0 ——
       previewW/previewH 那時候是保底的 150×200，而不是真正的頁面大小。
       於是「置中」是照 150×200 算的，換算到真的頁面上就變成偏左上一大塊。
       改成等 containerMeasured 之後才放，第一張才會真的在正中央。 */
    if (!containerMeasured) return;
    if (initialPlacedRef.current) return;
    if (initialFiles && initialFiles.length > 0) {
      initialPlacedRef.current = true;
      const filesToLoad = initialFiles.slice(0, 25);
      const loadInitial = async () => {
        /* 每張要先讀尺寸、做預覽用的小副本（見 utils/previewCopies：畫面上不用原圖，存檔照樣用原圖）。
           同時做兩張（記憶體尖峰只多一張原圖），而且做好一張就照順序先放上畫面 ——
           第一張馬上出現，不必等全部做完才一次冒出來。 */
        const prepared = filesToLoad.map(f => { const video = isVideoFile(f), blob = ownUrl(URL.createObjectURL(f)); return { f, url: video ? playableMediaUrl(f, blob) : blob, video }; });
        const tasks: Promise<{ width: number; height: number; poster?: string }>[] = new Array(prepared.length);
        let next = 0;
        const worker = async () => {
          while (next < prepared.length) {
            const i = next++;
            const it = prepared[i];
            tasks[i] = (async () => {
              const dims = it.video ? await getVideoDimensions(it.url) : await getImageDimensions(it.url);
              if (!it.video) await ensurePreviewCopy(it.url, it.f.type);
              return dims as any;
            })();
            await tasks[i].catch(() => {});
          }
        };
        void Promise.all([worker(), worker()]);
        const waitFor = async (i: number) => { while (!tasks[i]) await new Promise(r => setTimeout(r, 16)); return tasks[i]; };
        if (initialTemplate) {
          // Each uploaded photo belongs to its own page, not a stack of floating layers.
          const dimensions = await Promise.all(prepared.map((_, i) => waitFor(i).catch(() => null)));
          const layouts = Array.from({ length: initialTemplate.count }, (_, i) => {
            const layout = makeLayout(0, 1);
            const info = dimensions[i];
            const source = prepared[i];
            const cell = info && source && !source.video
              ? { ...layout.images[0], url: source.url, file: source.f, naturalWidth: info.width, naturalHeight: info.height }
              : layout.images[0];
            return { ...layout, t: { ...layout.t, scale: 1 }, ratio: initialTemplate.ratio, landscape: false, images: [cell] };
          });
          setPages(prev => prev.map((page, i) => ({ ...page, layouts: layouts[i] ? [layouts[i]] : page.layouts })));
          return;
        }
        for (let idx = 0; idx < filesToLoad.length; idx++) {
          const { url, video } = prepared[idx];
          let dims: { width: number; height: number; poster?: string };
          try { dims = await waitFor(idx); } catch { continue; }

          const aspect = dims.width / dims.height;

          /* 讀圖是非同步的，中途畫面可能又量了一次（旋轉、鍵盤收起來…），
             所以每一張都當場拿最新的頁面尺寸，不要用閉包裡那份。 */
          const previewW = previewWRef.current;
          const previewH = previewHRef.current;

          const margin = 12; // 離邊界留一點舒服的距離
          const maxAllowedW = Math.max(10, previewW - 2 * margin);
          const maxAllowedH = Math.max(10, previewH - 2 * margin);

          let initialWidth = 160;
          let initialHeight = 160;
          
          if (aspect > 1) {
            initialHeight = initialWidth / aspect;
          } else {
            initialWidth = initialHeight * aspect;
          }
          
          if (initialWidth > maxAllowedW) {
            initialWidth = maxAllowedW;
            initialHeight = initialWidth / aspect;
          }
          if (initialHeight > maxAllowedH) {
            initialHeight = maxAllowedH;
            initialWidth = initialHeight * aspect;
          }
          
          const baseX = (previewW - initialWidth) / 2;
          const baseY = (previewH - initialHeight) / 2;
          
          const minX = margin;
          const maxX = Math.max(margin, previewW - margin - initialWidth);
          const minY = margin;
          const maxY = Math.max(margin, previewH - margin - initialHeight);
          
          const maxOffsetX = Math.max(0, maxX - baseX);
          const maxOffsetY = Math.max(0, maxY - baseY);
          
          let offsetStep = 16;
          if (filesToLoad.length > 1) {
            const maxNeededStepX = maxOffsetX / (filesToLoad.length - 1);
            const maxNeededStepY = maxOffsetY / (filesToLoad.length - 1);
            offsetStep = Math.min(16, maxNeededStepX, maxNeededStepY);
          }
          
          /* 第一張永遠是正中央（idx 0 ⇒ 位移 0），其餘依序往右下錯開。
             夾邊界時特別讓第一張免夾 —— 圖再大也不會超出（上面已經先縮到
             maxAllowedW/H 了），夾了反而會在極端比例下把它推離中心。 */
          let x = baseX + (idx * offsetStep);
          let y = baseY + (idx * offsetStep);

          if (idx > 0) {
            // 嚴格限制在邊距內
            x = Math.max(minX, Math.min(x, maxX));
            y = Math.max(minY, Math.min(y, maxY));
          }

          const placed: FloatingImage = {
            id: Math.random().toString(36).substring(2, 9),
            src: url,
            x,
            y,
            width: initialWidth,
            height: initialHeight,
            scale: 1.0,
            rotation: 0,
            ...(video ? { isVideo: true, poster: (dims as any).poster } : {}),
          };
          setFloatingImages(prev => idx === 0 ? [placed] : [...prev, placed]);
        }
        initialLoadingRef.current = false;
      };
      void loadInitial().catch(() => {}).finally(() => { initialLoadingRef.current = false; });
    }
  }, [initialFiles, initialTemplate, containerMeasured]);

  /* 收尾單獨一支：上面那支現在會因為 containerMeasured 變動而重跑，
     清空的動作要是還留在裡面，量好尺寸的那一刻就會把剛放好的圖全部清掉。 */
  useEffect(() => {
    return () => {
      // 卸載時收掉網址
      setImages(prev => {
        prev.forEach(img => {
          /* revoke */
        });
        return [];
      });
      setFloatingImages(prev => {
        prev.forEach(img => {
          /* revoke */
        });
        return [];
      });
    };
  }, []);

  /* ── 自動存檔 ────────────────────────────────────────────────────
     照片放 IndexedDB、版面放 JSON。帶著新照片進來就是全新的一份，
     重新整理（沒有帶照片）才會把上次的接回來。 */
  // 用 state 而不是 ref：旗標翻起來的時候要讓存檔的 effect 再跑一次，
  // 不然「進來就沒再動過」的那一份會漏存
  useEffect(() => {
    let alive = true;
    /* 12/26 手機：20 張 1200 萬像素的拼圖接回時，先放原圖、再同時補做 20 份小副本 → 照片同時解開 2.8GB，網頁程序被系統收掉，
       重開又問要不要接續、一按又被收掉，連續 7 次。跟導入一樣：小副本先做好（一次兩張），再放上畫面 */
    const restorePhotos = (d: { pages?: any[]; floatingImages?: any[] }) => ensurePreviewCopies([
      ...(d.pages || []).flatMap((p: any) => (p.layouts || []).flatMap((l: any) => (l.images || []).map((c: any) => c.url as string))),
      ...(d.floatingImages || []).filter(f => f.src && !f.isVideo && f.text === undefined && !f.shape).map(f => f.src),
    ]);
    (async () => {
      /* 從首頁的歷史紀錄點回來：直接套那一份，不要理自動存檔的草稿。 */
      if (initialState && Array.isArray(initialState.pages)) {
        await clearDraft();
        if (!alive) return;
        const restored = joinLegacyPages(initialState,
          legacyPageWidth(initialState.selectedRatio || '3:4', !!initialState.isLandscape));
        restorePageWidth(initialState.selectedRatio || '3:4', !!initialState.isLandscape, restored.pageWidth);
        await restorePhotos(restored);
        if (!alive) return;
        pageFrameRef.current = null; // 已在作品座標中，不可再從上一個空白畫布轉換一次
        setPages(restored.pages);
        setFloatingImages(restored.floatingImages || []);
        setBrushStrokes(restored.brushStrokes || []);
        if (initialState.selectedRatio) setSelectedRatio(initialState.selectedRatio);
        if (initialState.isLandscape !== undefined) setIsLandscape(initialState.isLandscape);
        setActivePageIndex(0);
        setDraftReady(true);
        return;
      }
      if (initialFiles && initialFiles.length > 0) {
        await clearDraft();
        if (alive) setDraftReady(true);
        return;
      }
      if (!hasDraft()) { setDraftReady(true); return; }
      const draft = await loadDraft();
      if (!alive) return;
      if (draft) {
        if (draft.projectId) projectIdRef.current = draft.projectId;
        const restored = joinLegacyPages(draft,
          legacyPageWidth(draft.selectedRatio || '3:4', !!draft.isLandscape));
        restorePageWidth(draft.selectedRatio || '3:4', !!draft.isLandscape, restored.pageWidth);
        await restorePhotos(restored);
        if (!alive) return;
        pageFrameRef.current = null; // 已在作品座標中，不可再從上一個空白畫布轉換一次
        setPages(restored.pages);
        setFloatingImages(restored.floatingImages);
        setBrushStrokes(restored.brushStrokes || []);
        setSelectedRatio(draft.selectedRatio);
        setIsLandscape(draft.isLandscape);
        setActivePageIndex(0);
      }
      setDraftReady(true);
    })();
    return () => { alive = false; };
  }, [initialFiles, initialState]);

  /** 離開拼圖＝這一份結束了：先關掉自動存檔再把草稿收掉，
      不然剛排隊的那次存檔會在清掉之後又寫回去。 */
  const leftRef = useRef(false);
  const projectIdRef = useRef<string>(newLayoutProjectId());

  const exitBaselineRef = useRef('');
  useEffect(() => {
    if (!draftReady || exitBaselineRef.current) return;
    const t = setTimeout(() => {
      exitBaselineRef.current = JSON.stringify({ pages, floatingImages, brushStrokes, selectedRatio, isLandscape });
    }, 500);
    return () => clearTimeout(t);
  }, [draftReady, pages, floatingImages, brushStrokes, selectedRatio, isLandscape]);

  /** 離開拼圖＝這一份結束了。選「保存」就存草稿，選「放棄」就清掉 */
  const leavingRef = useRef(false);
  const handleLeave = async () => {
    if (leavingRef.current) return;
    const sig = JSON.stringify({ pages, floatingImages, brushStrokes, selectedRatio, isLandscape });
    if (exitBaselineRef.current && sig === exitBaselineRef.current) {
      leavingRef.current = true;
      leftRef.current = true;
      if (!openedFromDraftRef.current && !initialState) await clearDraft();
      onHome();
      return;
    }
    const choice = onRequestExit ? await onRequestExit(async () => {
      const snapshot = latestDraftRef.current;
      const id = projectIdRef.current;
      return await archiveLayoutProject(snapshot, id) && await saveDraft({ ...snapshot, projectId: id }, true);
    }) : 'discard';
    if (choice === 'cancel') return;
    leavingRef.current = true;
    leftRef.current = true;
    if (choice === 'discard') await clearDraft();
    onHome();
  };

  const draftSnapshot = useMemo(() => ({ pages, floatingImages, brushStrokes, selectedRatio, isLandscape,
    coordinateVersion: CLASSIC_COORDINATE_VERSION, pageWidth: previewW }),
    [pages, floatingImages, brushStrokes, selectedRatio, isLandscape, previewW]);
  const latestDraftRef = useRef(draftSnapshot);
  latestDraftRef.current = draftSnapshot;
  const savedSnapshot = useRef<typeof draftSnapshot | null>(null);
  useEffect(() => {
    if (!draftReady) return;
    let waited = 0;
    const timer = window.setInterval(() => {
      if (leftRef.current) return;
      /* 正在縮放預覽就先等（同創意拼圖），最多等三次 */
      if ((canvasZoomRef.current || wsGestureRef.current) && waited < 3) { waited++; return; } waited = 0;
      const latest = latestDraftRef.current;
      const empty = latest.floatingImages.length === 0 && latest.brushStrokes.length === 0
        && latest.pages.every(p => p.layouts.length === 0);
      if (empty || savedSnapshot.current === latest) return;
      savedSnapshot.current = latest;
      void saveDraft({ ...latest, projectId: projectIdRef.current }).then(ok => {
        if (!ok && savedSnapshot.current === latest) savedSnapshot.current = null;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [draftReady]);

  // 圖片數量變了，選取的編號超出範圍就重設，templateIndex 也限制在範圍內
  useEffect(() => {
    const templates = TEMPLATE_MAP[images.length] || [];
    if (templateIndex >= templates.length) {
      setTemplateIndex(0);
    }
    if (selectedIndex !== null && selectedIndex >= images.length) {
      setSelectedIndex(null);
    }
  }, [images.length, templateIndex, selectedIndex]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>, append = false) => {
    await importCrossMedia(Array.from(e.target.files || []));
    e.target.value = '';
  };
  const importCrossMedia = async (picked: File[]) => {
    if (picked.length === 0) return;
    /* RAW／HEIC／TIFF 先解成一般 JPEG（影片與一般 JPEG 原樣放行）——
       不解的話 <img> 載不出來，圖層會是空的。 */
    const files = picked;
    const newFloatingImages: FloatingImage[] = [];
    for (let idx = 0; idx < files.length; idx++) {
      /* 一張處理完才讀下一張：從「檔案」選的只有路徑（空殼），輪到它才讀進來 */
      const source = isVideoFile(picked[idx]) ? picked[idx] : await hydrateNativeFile(picked[idx]);
      if (!source.size && !isVideoFile(source)) throw new Error('讀不到 ' + source.name);
      const [f] = await normalizeImageFiles([source]);
      const video = isVideoFile(f as File);
      const url = video ? playableMediaUrl(f as File, ownUrl(URL.createObjectURL(f))) : ownUrl(URL.createObjectURL(f));
      const dims = video ? await getVideoDimensions(url) : await getImageDimensions(url);
      if (!video) await ensurePreviewCopy(url, (f as File).type);
      
      const aspect = dims.width / dims.height;

      // 讀圖是非同步的，中途畫面可能又量過一次，所以當場拿最新的頁面尺寸
      const previewW = previewWRef.current;
      const previewH = previewHRef.current;

      const margin = 12; // 離邊界留一點舒服的距離
      const maxAllowedW = Math.max(10, previewW - 2 * margin);
      const maxAllowedH = Math.max(10, previewH - 2 * margin);
      
      let initialWidth = 160;
      let initialHeight = 160;
      
      if (aspect > 1) {
        initialHeight = initialWidth / aspect;
      } else {
        initialWidth = initialHeight * aspect;
      }
      
      if (initialWidth > maxAllowedW) {
        initialWidth = maxAllowedW;
        initialHeight = initialWidth / aspect;
      }
      if (initialHeight > maxAllowedH) {
        initialHeight = maxAllowedH;
        initialWidth = initialHeight * aspect;
      }
      
      const baseX = activePageIndex * (previewW) + (previewW - initialWidth) / 2;
      const baseY = (previewH - initialHeight) / 2;
      
      const minX = activePageIndex * (previewW) + margin;
      const maxX = Math.max(minX, activePageIndex * (previewW) + previewW - margin - initialWidth);
      const minY = margin;
      const maxY = Math.max(margin, previewH - margin - initialHeight);
      
      const maxOffsetX = Math.max(0, maxX - baseX);
      const maxOffsetY = Math.max(0, maxY - baseY);
      
      let offsetStep = 16;
      if (files.length > 1) {
        const maxNeededStepX = maxOffsetX / (files.length - 1);
        const maxNeededStepY = maxOffsetY / (files.length - 1);
        offsetStep = Math.min(16, maxNeededStepX, maxNeededStepY);
      }
      
      let x = baseX + (idx * offsetStep);
      let y = baseY + (idx * offsetStep);
      
      // 嚴格限制在目前頁面的邊距內
      x = Math.max(minX, Math.min(x, maxX));
      y = Math.max(minY, Math.min(y, maxY));
      
      newFloatingImages.push({
        id: Math.random().toString(36).substring(2, 9),
        src: url,
        x,
        y,
        width: initialWidth,
        height: initialHeight,
        scale: 1.0,
        rotation: 0,
        ...(video ? { isVideo: true, poster: (dims as any).poster } : {}),
      });
    }

    await predecodePreviews(newFloatingImages.filter(f => !f.isVideo).map(f => f.src));
    setFloatingImages(prev => [...prev, ...newFloatingImages]);
    if (fileInputRef.current) fileInputRef.current.value = '';
    // 影片那個選擇器也要清掉，不然同一支影片選第二次不會觸發
    if (vidInputRef.current) vidInputRef.current.value = '';
  };

  /* 替換選中的照片／影片：中心、角度、樣式、濾鏡、動畫、上下順序都留著，畫面上佔的面積不變，比例換成新照片的。
     裁切（構圖）是對舊照片做的，不能套到新照片上 */
  const handleSwapMedia = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target, picked = input.files?.[0], id = selectedFloatingId;
    if (!picked || !id) { input.value = ''; return; }
    try {
      const source = isVideoFile(picked) ? picked : await hydrateNativeFile(picked);
      const [f] = await normalizeImageFiles([source]), video = isVideoFile(f as File);
      const url = video ? playableMediaUrl(f as File, ownUrl(URL.createObjectURL(f))) : ownUrl(URL.createObjectURL(f));
      const dims = video ? await getVideoDimensions(url) : await getImageDimensions(url);
      if (!video) { await ensurePreviewCopy(url, (f as File).type); await predecodePreviews([url]); }
      /* 放進範本的空格子：格子大小不變，照片置中裁滿。裁切是「構圖」的參數，之後可以進構圖改；影片只記參數、不重做檔案 */
      const slot = floatingImages.find(o => o.id === id && o.slot), ratio = slot ? slot.width / slot.height : 1;
      const geo: GeoParams | undefined = slot && Math.abs(dims.width / dims.height / ratio - 1) > .002
        ? { ...DEFAULT_GEO, aspect: 'free', crop: fitCropToAspect(DEFAULT_GEO.crop, dims.width, dims.height, ratio) } : undefined;
      let baked = url;
      if (geo && !video) {
        const im = new Image(); im.src = url; await im.decode();
        const c = composeCanvas(im, im.naturalWidth, im.naturalHeight, geo, 2400), [type, q] = bakeType(im);
        const blob = await new Promise<Blob | null>(ok => c.toBlob(ok, type, q)); c.width = c.height = 1; im.removeAttribute('src');
        if (!blob) throw new Error('照片裁切失敗');
        baked = ownUrl(URL.createObjectURL(blob)); await ensurePreviewCopy(baked, type); await predecodePreviews([baked]);
      }
      setFloatingImages(prev => prev.map(o => {
        if (o.id !== id) return o;
        if (o.slot) return { ...o, slot: undefined, slotFx: undefined, fx: o.slotFx ?? o.fx, src: baked, origSrc: geo && !video ? url : undefined, geo,
          isVideo: video || undefined, poster: video ? (dims as any).poster : undefined };
        const area = o.width * o.height, aspect = dims.width / dims.height, width = Math.sqrt(area * aspect), height = area / width;
        return { ...o, src: url, width, height, x: o.x + (o.width - width) / 2, y: o.y + (o.height - height) / 2,
          origSrc: undefined, geo: undefined, imgShapeX: 0, imgShapeY: 0, imgShapeZoom: 1,
          isVideo: video || undefined, poster: video ? (dims as any).poster : undefined };
      }));
      haptic('tick');
    } catch (err) { alert('無法匯入檔案：' + String(err instanceof Error ? err.message : err)); }
    finally { input.value = ''; }
  };
  /* 一鍵去背：主體留在原地，框縮到剛好包住主體。原本的圓角、形狀、羽化是給整張照片用的，去背後不再適用 */
  const cutoutSelected = async () => {
    if (cutting) return;
    const layer = floatingImages.find(o => o.id === selectedFloatingId && o.text === undefined && !o.shape && !o.isVideo);
    const layoutId = selectedLayoutId, index = selectedIndex;
    const cell = !layer && index !== null ? activePage.layouts.find(l => l.id === layoutId)?.images[index] : undefined;
    const src = layer?.src ?? cell?.url, id = layer?.id ?? cell?.id;
    if (!src || !id) return;
    setCutting(id);
    try {
      const cut = await cutoutPhoto(src);
      if (!cut) { alert('這台裝置不支援自動去背'); return; }
      const url = ownUrl(cut.url);
      alphaBySrc.set(url, true);
      await ensurePreviewCopy(url, 'image/png'); await predecodePreviews([url]);
      if (layer) setFloatingImages(prev => prev.map(o => {
        /* 去背途中照片被換掉、刪掉就不套 */
        if (o.id !== id || o.src !== src) return o;
        const [bx, by, bw, bh] = cut.box, width = o.width * bw, height = o.height * bh, s = o.scale || 1, a = (o.rotation || 0) * Math.PI / 180;
        const ox = (bx + bw / 2 - .5) * o.width * s, oy = (by + bh / 2 - .5) * o.height * s;
        const cx = o.x + o.width / 2 + ox * Math.cos(a) - oy * Math.sin(a), cy = o.y + o.height / 2 + ox * Math.sin(a) + oy * Math.cos(a);
        return { ...o, src: url, width, height, x: cx - width / 2, y: cy - height / 2, origSrc: undefined, geo: undefined,
          imgRadius: 0, feather: 0, imgShape: undefined, imgShapeX: 0, imgShapeY: 0, imgShapeZoom: 1 };
      }));
      else setPages(prev => prev.map(p => ({ ...p, layouts: p.layouts.map(l => l.id !== layoutId ? l : { ...l,
        images: l.images.map(c => c.id !== id || c.url !== src ? c : { ...c, url, file: undefined as any, naturalWidth: cut.width, naturalHeight: cut.height, zoom: 1, offsetX: 0, offsetY: 0 }) }) })));
      haptic('success');
    } catch (err) { alert(selectFailText(err)); }
    finally { setCutting(null); }
  };

  type DocumentPicker = {prepareMediaDocuments?(o:{extensions:string[]}):Promise<void>;pickMediaDocuments(o:{extensions:string[]}):Promise<{items?:{path:string;name:string;type:string;size:number}[];cancelled?:boolean}>};
  const documentPlugin = useRef<Promise<DocumentPicker|null>|null>(null);
  const documentTypes = [...PHOTO_EXTS,...RAW_EXTS,...VIDEO_EXTS];
  /* 打開媒體欄位時就先把系統的檔案選擇器備好，點「檔案」馬上出來 */
  useEffect(()=>{
    if(crossPanel!=='media')return;
    documentPlugin.current??=nativePlugin<DocumentPicker>('NativePhotos');
    void documentPlugin.current.then(p=>p?.prepareMediaDocuments?.({extensions:documentTypes})).catch(()=>{});
  },[crossPanel]);
  const openCrossDocuments = async () => {
    let releasePicker=()=>{};
    try {
      const plugin = await (documentPlugin.current??=nativePlugin<DocumentPicker>('NativePhotos'));
      if (!plugin || !plugin.pickMediaDocuments) { documentInputRef.current?.click(); return; }
      /* 先叫系統打開，再做畫面上的事（順序反過來會先等整個介面重算完） */
      const opening=plugin.pickMediaDocuments({extensions:documentTypes});releasePicker=beginMediaPicker('systemPicker');
      const result=await opening;
      if(result.cancelled||!result.items?.length)return;
      const picked=result.items.slice(0,MAX_DOCUMENT_IMPORT);
      const files=picked.map(it=>{
        if(it.type.startsWith('video/')||VIDEO_EXTS.includes(it.name.split('.').pop()?.toLowerCase()||''))return nativeVideoFile(it);
        const f=new File([],it.name,{type:it.type,lastModified:Date.now()});rememberNativeFile(f,it.path);return f;
      });
      await importCrossMedia(files);
      if(result.items.length>picked.length)alert(`一次最多匯入 ${MAX_DOCUMENT_IMPORT} 個檔案，已匯入前 ${MAX_DOCUMENT_IMPORT} 個。`);
    } catch(e){alert('無法匯入檔案：'+String(e instanceof Error?e.message:e));} finally{releasePicker();}
  };

  const handleReplaceFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const targetLayout = activeLayout;
    if (!targetLayout) return;
    const files = Array.from<File>(e.target.files || []).slice(0, targetLayout.images.length);
    if (files.length === 0) return;

    const targetIdx = slotToUpload !== null ? slotToUpload : selectedIndex;

    const loadPromises = files.map(async (file) => {
      const url = ownUrl(URL.createObjectURL(file));
      try {
        const dims = await getImageDimensions(url);
        await ensurePreviewCopy(url, file.type);
        return { file, url, dims };
      } catch (error) {
        URL.revokeObjectURL(url);
        throw error;
      }
    });

    const loadedFiles = (await Promise.allSettled(loadPromises))
      .flatMap(result => result.status === 'fulfilled' ? [result.value] : []);

    await predecodePreviews(loadedFiles.map(f => f.url));
    const destinations = files.length > 1
      ? targetLayout.images.map((_, index) => index)
      : [targetIdx ?? targetLayout.images.findIndex(cell => !cell.url)].filter(index => index >= 0);
    setPages(previous => previous.map(page => ({...page, layouts: page.layouts.map(layout => {
      if (layout.id !== targetLayout.id) return layout;
      const updated = [...layout.images];
      loadedFiles.forEach(({file, url, dims}, index) => {
        const slot = destinations[index];
        if (slot === undefined || !updated[slot]) return;
        updated[slot] = {...updated[slot], file, url, zoom: 1, offsetX: 0, offsetY: 0, rotation: 0,
          naturalWidth: dims.width, naturalHeight: dims.height};
      });
      return {...layout, images: updated};
    })})));
    /* 批次導入一律放進原本的版面，照片解碼期間使用者換了選取也一樣 */
    setSlotToUpload(null);
    if (replaceInputRef.current) replaceInputRef.current.value = '';
  };
  const handleRemoveImage = (index: number) => {
    const cell = images[index];
    /* 收掉 */
    const updated = images.filter((_, idx) => idx !== index);
    setImages(updated);
    setSelectedIndex(null);
  };

  const handleDeleteCellImage = (index: number) => {
    setImages(prev => prev.map((img, idx) => {
      if (idx !== index) return img;
      return {
        ...img,
        url: '',
        zoom: 1.0,
        offsetX: 0,
        offsetY: 0,
        rotation: 0
      };
    }));
  };

  const handleResetCellImage = (index: number) => {
    setImages(prev => prev.map((img, idx) => {
      if (idx !== index) return img;
      return {
        ...img,
        zoom: 1.0,
        offsetX: 0,
        offsetY: 0,
        rotation: 0
      };
    }));
  };

  /* 長按互換找目標時，看的是「手指底下整疊元素」，不是只看最上面那一個：
     圖形、文字、符號（以及選取框、工具列這類介面）疊在格子上方時，
     不然會直接擋住，底下的格子永遠收不到這張照片。現在跳過它們往下找，
     第一個「照片格子」或「自由圖片」才算數。 */
  const pointStack = (clientX: number, clientY: number) =>
    (document.elementsFromPoint ? document.elementsFromPoint(clientX, clientY) : [document.elementFromPoint(clientX, clientY)].filter(Boolean)) as Element[];
  const isPhotoFloating = (id: string | null) => {
    const f = id ? floatingImages.find(x => x.id === id) : null;
    return !!f && !f.shape && f.text === undefined;
  };

  const getCellIndexFromPoint = (clientX: number, clientY: number): number | null => {
    for (const elem of pointStack(clientX, clientY)) {
      const fEl = elem.closest('[data-floating-id]');
      // 疊在上面的圖形／文字不擋；真正的自由圖片蓋住的話就不是格子
      if (fEl) { if (isPhotoFloating(fEl.getAttribute('data-floating-id'))) return null; continue; }
      const cellElem = elem.closest('[data-cell-id]');
      if (!cellElem) continue;
      // 一頁上可能有多個佈局，只有「正在編輯的那個」的格子才算數
      if (!cellElem.closest(`[data-layout-id="${selectedLayoutId}"]`)) return null;
      const idAttr = cellElem.getAttribute('data-cell-id');
      return idAttr !== null ? parseInt(idAttr, 10) : null;
    }
    return null;
  };

  // 長按拖動可以從版面格子或浮動圖片開始，也可以放到其中任何一種上，所以兩種放置目標都要找。貼圖在格子上面，
  // 那個位置最上層的那個優先
  const getSwapTargetFromPoint = (clientX: number, clientY: number): SwapTarget | null => {
    for (const elem of pointStack(clientX, clientY)) {
      const fEl = elem.closest('[data-floating-id]');
      if (fEl) {
        const id = fEl.getAttribute('data-floating-id');
        // 拍立得／拍貼機的照片窗口（空的也可以放進去）
        const pf = id ? floatingImages.find(f => f.id === id) : null;
        if (pf?.shape === 'frame-polaroid') {
          const cell = polaCellUnder(pf, clientX, clientY, false);
          if (cell >= 0) return { kind: 'pola', id: pf.id, cell };
        }
        /* 只有真正的自由圖片能成為交換目標。
           圖形與文字不接收拖入，也不再擋住底下的格子：跳過它們繼續往下找。 */
        if (isPhotoFloating(id)) {
          const target = floatingImages.find(f => f.id === id)!;
          if (target.isVideo && touchDragState.current) return null;
          return { kind: 'floating', id: id! };
        }
        continue;
      }
      const cEl = elem.closest('[data-cell-id]');
      if (cEl) {
        if (floatingImages.find(f => f.id === floatSwapRef.current?.id)?.isVideo) return null;
        // 拖放不需要先選中佈局，任何佈局的格子都可以接收
        const idAttr = cEl.getAttribute('data-cell-id');
        const layEl = cEl.closest('[data-layout-id]');
        if (idAttr !== null) {
          return { kind: 'cell', idx: parseInt(idAttr, 10), layoutId: layEl?.getAttribute('data-layout-id') || undefined };
        }
      }
    }
    return null;
  };

  /** 手指底下是拍立得的第幾格窗口（needPhoto：只算有照片的） */
  const polaCellUnder = (img: FloatingImage, clientX: number, clientY: number, needPhoto: boolean) => {
    const g = polaScreenGeo(img); if (!g) return -1;
    const p = polaToLocal(g, clientX, clientY), fo = img.shapeFrameOpts || {};
    return needPhoto ? photoCellHit(img.width, img.height, fo, p.x, p.y) : polaroidWindowAt(img.width, img.height, fo, p.x, p.y);
  };
  // 把照片換進浮動外框時，外框要照新照片的比例重新算，不然照片會被拉長。外框的長邊、位置和旋轉保持不變
  const reframeFloating = (box: { width: number; height: number }, url: string): Promise<{ width: number; height: number }> =>
    new Promise(resolve => {
      const longest = Math.max(box.width, box.height);
      const img = new Image();
      img.onload = () => {
        const aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
        resolve(aspect >= 1
          ? { width: longest, height: longest / aspect }
          : { width: longest * aspect, height: longest });
      };
      img.onerror = () => resolve({ width: box.width, height: box.height });
      img.src = url;
    });

  const applySwap = async (source: SwapSource, target: SwapTarget) => {
    if (source.kind === 'pola' || target.kind === 'pola') { await applyPolaSwap(source, target); return; }
    if (source.kind === 'cell' && target.kind === 'cell') {
      if (source.idx === target.idx) return;
      const fromIdx = source.idx, toIdx = target.idx;
      setImages(prev => {
        const copy = [...prev];
        const temp = { ...copy[fromIdx] };
        copy[fromIdx] = { ...copy[toIdx], zoom: 1.0, offsetX: 0, offsetY: 0 };
        copy[toIdx] = { ...temp, zoom: 1.0, offsetX: 0, offsetY: 0 };
        return copy;
      });
      if (selectedIndex === fromIdx) setSelectedIndex(toIdx);
      else if (selectedIndex === toIdx) setSelectedIndex(fromIdx);
      return;
    }

    if (source.kind === 'floating' && target.kind === 'floating') {
      /* 外框比例照「照片本身」的寬高算（量真正的圖），不是拿對方外框的寬高：
         對方外框萬一跟它的照片比例不一致（舊草稿、構圖後），換過來就被擠扁 */
      const fa = floatingImages.find(f => f.id === source.id), fb = floatingImages.find(f => f.id === target.id);
      if (!fa || !fb) return;
      if (fa.isVideo || fb.isVideo) { setFloatingImages(prev => swapFloatingMedia(prev, source.id, target.id)); return; }
      const [boxA, boxB] = await Promise.all([reframeFloating(fa, fb.src), reframeFloating(fb, fa.src)]);
      setFloatingImages(prev => {
        const sw = swapFloatingMedia(prev, source.id, target.id);
        return sw.map(f => f.id === source.id ? { ...f, ...boxA } : f.id === target.id ? { ...f, ...boxB } : f);
      });
      return;
    }

    // 混合：一邊是版面格子，一邊是浮動圖片
    const cellIdx = source.kind === 'cell' ? source.idx : (target as { kind: 'cell'; idx: number }).idx;
    const floatId = source.kind === 'floating' ? source.id : (target as { kind: 'floating'; id: string }).id;
    // 目標格子可能屬於「沒有被選中的佈局」，所以要指名是哪一個佈局
    const targetLayoutId = target.kind === 'cell' ? target.layoutId : undefined;
    const targetLayout = targetLayoutId
      ? pages.flatMap(p => p.layouts).find(l => l.id === targetLayoutId)
      : activeLayout;
    const setCells = (fn: (imgs: ImageCell[]) => ImageCell[]) => {
      if (!targetLayoutId) { setImages(fn); return; }
      setPages(prev => prev.map(p => p.layouts.some(l => l.id === targetLayoutId)
        ? { ...p, layouts: p.layouts.map(l => l.id === targetLayoutId ? { ...l, images: fn(l.images) } : l) }
        : p));
    };
    const cellImages = targetLayout?.images ?? images;
    const cell = cellImages[cellIdx];
    const float = floatingImages.find(f => f.id === floatId);
    if (!cell || !float) return;
    if (float.slot) return;
    // 版面格子只放靜態圖片。絕不把影片移進格子又刪掉它可以播放的圖層；這種情況兩個圖層都不動
    if (float.isVideo) return;
    // 格子必須拿到新圖的原始長寬，否則 cover 會用上一張圖的比例算，畫面就被拉扁了
    const incoming = await getImageDimensions(float.src);

    if (!cell.url) {
      // 空格子沒有東西可以換，等於把圖片搬進去，自由圖層就此消失
      setCells(prev => prev.map((c, i) => i === cellIdx
        ? { ...c, url: float.src, file: undefined, zoom: 1.0, offsetX: 0, offsetY: 0, rotation: 0,
            naturalWidth: incoming.width, naturalHeight: incoming.height }
        : c));
      setFloatingImages(prev => prev.filter(f => f.id !== floatId));
      setSelectedFloatingId(null);
      return;
    }

    const box = await reframeFloating(float, cell.url);
    setCells(prev => prev.map((c, i) => i === cellIdx
      // 旋轉屬於原本那張照片，換成新照片要歸零（不然新照片被轉 90° 塞進格子）
      ? { ...c, url: float.src, file: undefined, zoom: 1.0, offsetX: 0, offsetY: 0, rotation: 0,
          naturalWidth: incoming.width, naturalHeight: incoming.height }
      : c));
    setFloatingImages(prev => prev.map(f => f.id === floatId ? { ...f, src: cell.url, ...box } : f));
  };

  /* 拍立得（含拍貼機）的格子參與長按互換：格子之間、跟版面格子、跟自由圖片都可以換。
     放到「空的」那一邊＝搬過去（原本那邊變空；自由圖片搬進去就消失，跟搬進空的版面格子一樣） */
  const applyPolaSwap = async (source: SwapSource, target: SwapTarget) => {
    const layouts = pages.flatMap(p => p.layouts);
    const cellLayoutId = (t: SwapSource | SwapTarget) => (t.kind === 'cell' && (t as any).layoutId) || activeLayout?.id;
    const srcOf = (t: SwapSource | SwapTarget): string | undefined => {
      if (t.kind === 'pola') { const f = floatingImages.find(x => x.id === t.id); return f ? photoCellOf(f.shapeFrameOpts || {}, t.cell).imageSrc : undefined; }
      if (t.kind === 'floating') { const f = floatingImages.find(x => x.id === t.id); return f && !f.isVideo ? f.src : undefined; }
      const lay = layouts.find(l => l.id === cellLayoutId(t)); return (lay?.images ?? images)[t.idx]?.url || undefined;
    };
    if (source.kind === 'pola' && target.kind === 'pola' && source.id === target.id && source.cell === target.cell) return;
    if ([source, target].some(t => t.kind === 'floating' && floatingImages.find(x => x.id === t.id)?.slot)) return;   // 範本的空格子沒有照片可換
    if (source.kind === 'floating' && floatingImages.find(x => x.id === source.id)?.isVideo) return;
    if (target.kind === 'floating' && floatingImages.find(x => x.id === target.id)?.isVideo) return;
    const a = srcOf(source), b = srcOf(target);
    if (!a) return;
    // 一邊放 b（可能是空的）、一邊放 a
    const plan: [SwapSource | SwapTarget, string | undefined][] = [[source, b], [target, a]];
    const polaPatch = new Map<string, FrameOpts>();
    let floats = floatingImages;
    for (const [t, src] of plan) {
      if (t.kind === 'pola') {
        const f = floats.find(x => x.id === t.id); if (!f) continue;
        const fo = setPhotoCell(polaPatch.get(t.id) ?? f.shapeFrameOpts ?? {}, t.cell, src);
        polaPatch.set(t.id, fo);
      } else if (t.kind === 'floating') {
        if (!src) { floats = floats.filter(x => x.id !== t.id); continue; }
        const f = floats.find(x => x.id === t.id); if (!f) continue;
        const box = await reframeFloating(f, src);
        floats = floats.map(x => x.id === t.id ? { ...x, src, origSrc: undefined, geo: undefined, ...box } : x);
      } else {
        const dims = src ? await getImageDimensions(src) : null;
        const lid = cellLayoutId(t);
        setPages(prev => prev.map(p => ({ ...p, layouts: p.layouts.map(l => l.id !== lid ? l : {
          ...l, images: l.images.map((c, i) => i !== t.idx ? c : src
            ? { ...c, url: src, file: undefined, zoom: 1, offsetX: 0, offsetY: 0, rotation: 0, naturalWidth: dims!.width, naturalHeight: dims!.height }
            : { ...c, url: '', file: undefined, zoom: 1, offsetX: 0, offsetY: 0 }) }) })));
      }
    }
    floats = floats.map(x => polaPatch.has(x.id) ? { ...x, shapeFrameOpts: polaPatch.get(x.id) } : x);
    setFloatingImages(floats);
    if (source.kind === 'floating' && !b && target.kind === 'pola') setSelectedFloatingId(null);
  };

  /* 換好之後：兩張照片一起輕輕呼吸一下（原生畫）。疊在上面的文字、圖形、照片不動 */
  type SwapSpot = { kind: 'cell'; idx: number; layoutId?: string } | { kind: 'floating'; id: string } | { kind: 'pola'; id: string; cell: number };
  const breatheAfterSwap = (a: SwapSpot, b: SwapSpot) => {
    const layoutOf = (t: SwapSpot) => t.kind === 'cell' ? pagesRef.current.flatMap(p => p.layouts).find(l => l.id === (t.layoutId ?? activeLayout?.id)) : undefined;
    const float = (id: string) => floatsNowRef.current.find(f => f.id === id), z = (kind: string, id?: string) => layerStackNowRef.current.findIndex(l => l.id === id && (l.kind === 'layout') === (kind === 'cell')), low = () => Math.min(...[a, b].map(t => z(t.kind, t.kind === 'cell' ? layoutOf(t)?.id : t.id)));
    const quad = (t: SwapSpot): Quad | null => {
      if (t.kind === 'cell') {
        const lay = layoutOf(t); if (!lay?.images[t.idx]?.url) return null;
        const el = document.querySelector<HTMLElement>(`[data-layout-id="${lay.id}"] [data-cell-id="${t.idx}"] > *`), r = el?.getBoundingClientRect(); if (!el || !r) return null;
        const k = r.width / Math.max(1e-6, Math.abs(Math.cos((lay.t?.rot || 0) * Math.PI / 180)) * el.offsetWidth + Math.abs(Math.sin((lay.t?.rot || 0) * Math.PI / 180)) * el.offsetHeight);
        return quadOf(r.left + r.width / 2, r.top + r.height / 2, el.offsetWidth * k, el.offsetHeight * k, lay.t?.rot || 0);
      }
      const f = float(t.id), g = f && polaScreenGeo(f); if (!f || !g) return null;
      if (t.kind === 'floating') return quadOf(g.cx, g.cy, g.W * g.k, g.H * g.k, f.rotation || 0);
      const w = polaroidWindowRect(f.width, f.height, f.shapeFrameOpts || {}, t.cell); if (!w) return null;
      const c = polaToScreen(g, w.x + w.w / 2, w.y + w.h / 2); return quadOf(c.x, c.y, w.w * g.sc * g.k, w.h * g.sc * g.k, f.rotation || 0);
    };
    /** 佈局的照片真的換上去了才開始，不然動的會是舊畫面 */
    const painted = (t: SwapSpot) => { const lay = layoutOf(t); if (!lay) return true; const el = document.querySelector<HTMLElement>(`[data-layout-id="${lay.id}"] [data-layout-photo-clip]`); return !el || el.dataset.painted === lay.images.map(c => c.url).join('|'); };
    return breatheSwapped({ ready: () => painted(a) && painted(b), quads: () => [a, b].map(quad).filter((q): q is Quad => !!q),
      holes: () => floatsNowRef.current.filter(f => z('floating', f.id) > low() && ![a, b].some(t => t.kind !== 'cell' && t.id === f.id)).map(f => quad({ kind: 'floating', id: f.id })).filter((q): q is Quad => !!q),
      clip: () => { const v = containerRef.current && previewRect(containerRef.current), s = pagesContainerRef.current?.getBoundingClientRect(); if (!v || !s) return null;
        const l = Math.max(v.left, s.left), t = Math.max(v.top, s.top), r = Math.min(v.right, s.right), d = Math.min(v.bottom, s.bottom, innerHeight); return r > l && d > t ? new DOMRect(l, t, r - l, d - t) : null; } });
  };

  const handleFloatSwapTouchStart = (fImg: FloatingImage) => (e: React.TouchEvent) => {
    // 拍立得：按在有照片的格子上才能長按拿起那張照片
    const polaCell = fImg.shape === 'frame-polaroid' && e.touches.length === 1
      ? polaCellUnder(fImg, e.touches[0].clientX, e.touches[0].clientY, true) : -1;
    // 文字與圖形圖層沒有照片，不參與長按交換
    if (fImg.text !== undefined || fImg.slot || (fImg.shape && polaCell < 0)) return;
    if (e.touches.length !== 1) {
      if (floatSwapTimerRef.current) { clearTimeout(floatSwapTimerRef.current); floatSwapTimerRef.current = null; }
      setFloatDragSrc(null);
      dropSwapLift();
      setSwapOverTarget(null);
      floatSwapRef.current = null;
      return;
    }
    const t = e.touches[0];
    // 先解碼、先建立合成層；長按成立時只切可見度，不臨時建立黑色方塊。
    const polaSrc = polaCell >= 0 ? photoCellOf(fImg.shapeFrameOpts || {}, polaCell).imageSrc! : '';
    /* 12/21：跟著手指的縮圖用預覽小副本（同上，不為 80 點的縮圖解開整張原圖） */
    const dragPoster = previewSrc(polaCell >= 0 ? polaSrc : fImg.isVideo ? (fImg.poster || fImg.src) : fImg.src, 0);
    readySwapLift(dragPoster);
    floatSwapRef.current = {
      id: fImg.id, src: polaCell >= 0 ? polaSrc : fImg.src, cell: polaCell,
      startX: t.clientX, startY: t.clientY, lastX: t.clientX, lastY: t.clientY,
      swiping: false, dragging: false,
    };
    if (floatSwapTimerRef.current) clearTimeout(floatSwapTimerRef.current);
    holdTimeout(LONG_PRESS_MS, () => {
      const s = floatSwapRef.current;
      /* 選中的照片移動 3 點就開始跟手；慢慢拖的話，長按時間到了可能還沒走到取消長按的 10 點 →
         以前照片會被長按搶走、跳回原位，這次拖動白拖。已經在拖就不是長按（3 點以內是手抖，照樣可以長按互換） */
      if (!s || s.swiping || selectionDraggingRef.current && Math.hypot(s.lastX - s.startX, s.lastY - s.startY) > 3) return;
      // 使用計時結束這一刻的真實觸點，不沿用剛按下時可能已有漂移的舊座標。
      s.startX = s.lastX;
      s.startY = s.lastY;
      s.dragging = true;
      // 換位置的拖動優先於畫布本來會處理的自由移動
      globalFloatingTouchState.current = null;
      // 也要把畫布的捲動／物件手勢一起取消，長按拖曳時頁面不該跟著滑
      stopInertia();
      panRef.current = null;
      wsGestureRef.current = null;
      setActiveGuidelines([]);
      crossStage.letGo(); haptic('press');   // 12/21 拿起輕震（同上）
      raiseSwapLift(dragPoster, s.lastX, s.lastY);
      setFloatDragSrc(dragPoster);
    }, id => { floatSwapTimerRef.current = id; });
  };

  const handleFloatSwapTouchMove = (e: React.TouchEvent) => {
    const s = floatSwapRef.current;
    if (!s || e.touches.length !== 1) return;
    const t = e.touches[0];
    s.lastX = t.clientX;
    s.lastY = t.clientY;

    if (s.dragging) {
      // 擋原生捲動的是那個非 passive 的 document 監聽器（React 這層是 passive 的）
      swapLiftRef.current?.lift?.move(t.clientX, t.clientY);
      const target = getSwapTargetFromPoint(t.clientX, t.clientY);
      const other = target && !(target.kind === 'floating' && target.id === s.id)
        && !(target.kind === 'pola' && target.id === s.id && target.cell === s.cell) ? target : null;
      setSwapOverTarget(other); swapLiftRef.current?.lift?.over(!!other);
      return;
    }

    const dx = t.clientX - s.startX;
    const dy = t.clientY - s.startY;
    if (Math.hypot(dx, dy) > 10) {
      if (floatSwapTimerRef.current) { clearTimeout(floatSwapTimerRef.current); floatSwapTimerRef.current = null; }
      dropSwapLift();
    }
  };

  const handleFloatSwapTouchEnd = () => {
    if (floatSwapTimerRef.current) { clearTimeout(floatSwapTimerRef.current); floatSwapTimerRef.current = null; }
    const s = floatSwapRef.current;
    floatSwapRef.current = null;
    if (!s?.dragging) dropSwapLift();
    if (!s) return;
    if (s.dragging) {
      const target = swapOverRef.current;
      setSwapOverTarget(null);
      setFloatDragSrc(null);
      const willSwap = !!target && !(target.kind === 'floating' && target.id === s.id);
      dropSwapLift(willSwap);
      if (target && willSwap) {
        haptic('snap');   // 12/21 放下互換輕脆一下
        const from: SwapSource = (s.cell ?? -1) >= 0 ? { kind: 'pola', id: s.id, cell: s.cell!, src: s.src } : { kind: 'floating', id: s.id, src: s.src };
        void applySwap(from, target).then(() => breatheAfterSwap(from, target));
      }
    }
  };


  // ------ 佈局被選取時的手勢：拖曳移動、雙指縮放 ------
  const layoutGestureRef = useRef<{
    mode: 'drag' | 'pinch';
    startX: number; startY: number;
    baseX: number; baseY: number; baseScale: number;
    startDist: number;
  } | null>(null);

  /**
   * 全選佈局的縮放：就是單純把整組等比例放大縮小，位置不動。
   *
   * 這裡刻意「每一帧就直接寫進真實尺寸」，不做那種「手勢中先用 transform 撐著、
   * 放手才提交」的把戲 —— 只要提交那一步因為任何原因沒跑到（手勢被瀏覽器中斷、
   * 選取狀態剛好被清掉…），畫面就會整個彈回原大小。沒有提交這一步就不會有這種事。
   */
  const scaleLayout = (next: number, targetId: string | null) => {
    patchLayoutT({ scale: Math.max(MIN_LAYOUT_SCALE, Math.min(4, next)) }, targetId);
  };

  /**
   * 雙指縮放佈局：跟一般圖片的捏合完全一樣 —— 邊界會吸附頁緣，而且把「現在真的
   * 對齊到」的線畫出來。捏合時中心不動，只有四個邊會隨倍率移動，所以把倍率解成
   * 「這條邊剛好落在頁緣上」的值，最近的那一個在門檻內就吸附過去。
   *
   * 四角的縮放圓點刻意不套這一支（見 handleLayoutCornerMove 的註解）：佈局在
   * scale 1 時剛好等於整頁，四個邊會同時對齊，拉角的時候會一直被拉回 1。
   * 捏合是兩根手指、位移量大得多，4px 的黏著範圍推得過去，不會卡住。
   */
  const layoutScaleSnapRef = useRef<{id: string | null; scale: number; extent: number} | null>(null);
  /* 縮放整組佈局的手勢中，佈局維持「手勢開始時」的實際尺寸，只用 transform 等比例放大縮小
     ——整組就像一張圖片：格子、間距、照片不會每一格重新排版、重新對齊像素（那就是縮放時
     佈局裡照片在抖），也不必每一格重畫。停下來（300ms 沒有新的縮放）才換成真正的尺寸畫清楚。 */
  const layoutVisualBase = useRef(new Map<string, number>());
  const layoutVisualTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [, bumpLayoutVisual] = useState(0);
  const holdLayoutVisual = (id: string | null) => {
    const layout = id ? pages.flatMap(p => p.layouts).find(l => l.id === id) : activeLayout;
    if (!layout) return;
    if (!layoutVisualBase.current.has(layout.id)) layoutVisualBase.current.set(layout.id, layout.t?.scale ?? 1);
    // 縮小時原本在畫面外的部分會露出來：通知佈局畫布檢查一下（蓋得住就什麼都不做）
    requestAnimationFrame(() => window.dispatchEvent(new Event('abai-layout-visual')));
    if (layoutVisualTimer.current) clearTimeout(layoutVisualTimer.current);
    layoutVisualTimer.current = setTimeout(() => {
      layoutVisualTimer.current = null;
      layoutVisualBase.current.clear();
      bumpLayoutVisual(v => v + 1);
    }, 300);
  };
  useEffect(() => () => { if (layoutVisualTimer.current) clearTimeout(layoutVisualTimer.current); }, []);
  /* 拖、捏、轉整組佈局的期間，佈局外框自己升成一個合成層（will-change: transform）。
     iOS Safari 對「沒有自己合成層」的容器，會把裡面那張照片畫布的位置每一格重新取整到整數像素
     （外框、間距卻是平滑移動的）——佈局裡的照片看起來就在框裡抖。升成一層之後，畫布在這一層
     裡的位置固定不動，整組由 GPU 一起位移縮放，就像一張圖片。停下來 300ms 再拿掉，
     讓瀏覽器照實際倍率重畫清楚（平常不升層，放大預覽時框線、圓點才不會糊）。 */
  const layoutMotion = useRef(new Set<string>());
  const layoutMotionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [, bumpLayoutMotion] = useState(0);
  const markLayoutMotion = (id: string) => {
    if (!layoutMotion.current.has(id)) {
      layoutMotion.current.add(id);
      /* 12/14：升層當下就直接寫到外框上（跟第一格的 transform 同一格），不等 React 下一次重畫 ——
         以前第一格已經縮放、下一兩格才升層，升層那一格 iOS 重新點陣化，實機逐格 91／100ms 照片右緣露出一條底色 */
      document.querySelectorAll<HTMLElement>(`[data-layout-wrapper][data-layout-id="${id}"]`).forEach(el => { el.style.willChange = 'transform'; });
      bumpLayoutMotion(v => v + 1);
    }
    if (layoutMotionTimer.current) clearTimeout(layoutMotionTimer.current);
    layoutMotionTimer.current = setTimeout(() => {
      layoutMotionTimer.current = null;
      layoutMotion.current.clear();
      bumpLayoutMotion(v => v + 1);
    }, 300);
  };
  useEffect(() => () => { if (layoutMotionTimer.current) clearTimeout(layoutMotionTimer.current); }, []);
  const scaleLayoutSnapped = (next: number, targetId: string | null) => {
    let ns = Math.max(MIN_LAYOUT_SCALE, Math.min(4, next));
    const rect = getPageRect(selectedLayoutPageIdx >= 0 ? selectedLayoutPageIdx : activePageIndex);
    const t = activeLayout?.t;
    if (!rect || !t) { scaleLayout(ns, targetId); return; }
    /* 佈局的「未縮放框」不一定等於整頁 —— 它可以有自己的長寬比（layoutBox），
       而且是置中的。吸附一定要用這個框算，不然設過比例的佈局會照著整頁的
       邊界吸，畫面上的框跟實際行為就對不上。 */
    const box = layoutBox(activeLayout, rect.width, rect.height);
    const x = rect.left + (rect.width - box.w) / 2 + t.x;
    const y = rect.top + (rect.height - box.h) / 2 + t.y;
    const cx = x + box.w / 2, cy = y + box.h / 2;
    /* 佈局轉過角度之後，貼齊要看的是「轉完真正佔的那個外框」，
       跟一般圖片、文字同一套（見 rotExtent）—— 不然轉 90 度時線會亮在
       離邊緣半個身子的地方。倍率對外框是線性的，所以拿「一倍」的外框去解就好。 */
    const lRot = t.rot || 0;
    const ext1 = rotExtent(box.w, box.h, lRot);
    if (!snapNow()) layoutScaleSnapRef.current = null;
    else {
      const SNAP = 4;
      let best = Infinity, bestScale = ns, bestExtent = 0;
      getAllPageRects().forEach(pr => {
        const cands: { scale: number; extent: number }[] = [];
        if (ext1.bw > 1) {
          cands.push({ scale: (2 * (cx - pr.left)) / ext1.bw, extent: ext1.bw });
          cands.push({ scale: (2 * (pr.right - cx)) / ext1.bw, extent: ext1.bw });
        }
        if (ext1.bh > 1) {
          cands.push({ scale: (2 * (cy - pr.top)) / ext1.bh, extent: ext1.bh });
          cands.push({ scale: (2 * (pr.bottom - cy)) / ext1.bh, extent: ext1.bh });
        }
        cands.forEach(({ scale: cand, extent }) => {
          if (!(cand > MIN_LAYOUT_SCALE) || cand > 4) return;
          // 換算成「畫面上差幾個像素」再比門檻，倍率本身的差沒有意義
          const px = Math.abs(cand - ns) * extent / 2 * Math.max(.0001, kRef.current);
          if (px < SNAP && px < best) { best = px; bestScale = cand; bestExtent = extent; }
        });
      });
      // 抓到的邊緣要真的離開 7px 的放開範圍才放。原始值和吸附共用一個門檻的話，
      // 慢慢縮放時感測器的雜訊就會讓整個版面來回跳，就算羽化照片的母版是穩定的
      const locked = layoutScaleSnapRef.current;
      if (locked && locked.id === targetId && Math.abs(locked.scale - ns) * locked.extent / 2 * Math.max(.0001, kRef.current) <= 7) {
        ns = locked.scale;
      } else {
        layoutScaleSnapRef.current = best < SNAP ? {id: targetId, scale: bestScale, extent: bestExtent} : null;
        if (best < SNAP) ns = bestScale;
      }
    }
    patchLayoutT({ scale: ns }, targetId);
    /* 只畫「邊」的線（edgeOnly）：捏合時中心點根本不會動，中線會從頭亮到尾 ——
       佈局沒搬過的時候本來就正正對在頁面中心，那兩條線等於整趟手勢都掛在畫面上，
       看起來像壞掉。會隨倍率移動的只有四個邊，那才是這個手勢真正的回饋。 */
    /* 這裡一定要傳佈局自己的框（box）跟角度：
       傳整頁的寬高會讓中心點算錯（設過比例的佈局比整頁小、而且是置中的），
       少傳角度則是轉過之後線會亮錯位置。 */
    setActiveGuidelines(snapNow()
      ? dedupeGuidelines(pageGuidelinesAt(x, y, box.w, box.h, ns, true, lRot), x + box.w / 2)
      : []);
  };

  /**
   * 改佈局的位置／大小。targetId 由手勢在「開始的時候」記下來 ——
   * 不要靠當下的 selectedLayoutId：手指放開的瞬間選取狀態可能已經被別的
   * handler 清掉，那樣這一筆就會寫不進去，看起來就是「縮放完自己彈回原大小」。
   */
  /* 拖、捏、轉整組佈局：手勢中每一格不再寫進 React 狀態（那會讓整個跨頁拼圖每一格重新 render，
     佈局裡有照片時就是「縮放佈局非常卡」）。改成直接改畫面上那幾個元素的位置與倍率
     （佈局本體、外框層的框／角球、白色藥丸），手指放開才寫回狀態一次。
     保險：停下來 200ms 沒有新的變化也會先寫回（比 holdLayoutVisual 的 300ms 早），
     手勢被瀏覽器中斷、收不到放開事件時也不會彈回原大小。 */
  const liveLayoutT = useRef<{ id: string; t: { x: number; y: number; scale: number; rot?: number } } | null>(null);
  const liveLayoutTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushLayoutT = () => {
    if (liveLayoutTimer.current) { clearTimeout(liveLayoutTimer.current); liveLayoutTimer.current = null; }
    const live = liveLayoutT.current; if (!live) return;
    liveLayoutT.current = null;
    setPages(prev => prev.map(p => p.layouts.some(l => l.id === live.id) ? ({
      ...p,
      layouts: p.layouts.map(l => l.id === live.id ? { ...l, t: { ...l.t, ...live.t } } : l),
    }) : p));
  };
  /** 原生接手了：網頁這邊剛動的那一點點不算（back＝連畫面也擺回作品裡的樣子） */
  const dropLiveLayoutT = (back = false) => {
    const live = liveLayoutT.current; if (liveLayoutTimer.current) { clearTimeout(liveLayoutTimer.current); liveLayoutTimer.current = null; } liveLayoutT.current = null;
    const id = live?.id ?? (back ? selectedLayoutId : null), l = id ? pages.flatMap(p => p.layouts).find(o => o.id === id) : undefined;
    if (l) applyLiveLayoutDom(l, { x: l.t?.x || 0, y: l.t?.y || 0, scale: l.t?.scale ?? 1, rot: l.t?.rot || 0 });
  };
  const flushLayoutTRef = useRef(flushLayoutT); flushLayoutTRef.current = flushLayoutT;
  useEffect(() => {
    const end = () => flushLayoutTRef.current();
    window.addEventListener('touchend', end, true); window.addEventListener('touchcancel', end, true);
    window.addEventListener('pointerup', end, true); window.addEventListener('pointercancel', end, true);
    return () => {
      window.removeEventListener('touchend', end, true); window.removeEventListener('touchcancel', end, true);
      window.removeEventListener('pointerup', end, true); window.removeEventListener('pointercancel', end, true);
    };
  }, []);
  /** 白色藥丸：掛在佈局中心，沿畫面的 Y 軸推到（轉完的）外接框外面；下面放不下就放上面。 */
  const layoutPillTransform = (lwT: number, lhT: number, ty: number, lrot: number) => {
    const rad = (lrot * Math.PI) / 180;
    const halfSpan = (lwT * Math.abs(Math.sin(rad)) + lhT * Math.abs(Math.cos(rad))) / 2;
    const cy = previewH / 2 + ty;
    const dir = cy + halfSpan + 52 > previewH ? -1 : 1;
    const away = (q: number) => `calc((${halfSpan}px + ${uiPx(26)}) * ${dir * q})`;
    return `translate(-50%, -50%) translate(${away(Math.sin(rad))}, ${away(Math.cos(rad))}) rotate(${-lrot}deg)`;
  };
  const applyLiveLayoutDom = (layout: LayoutItem, t: { x: number; y: number; scale: number; rot?: number }) => {
    const lbox = layoutBox(layout, previewW, previewH);
    const ls = layoutVisualBase.current.get(layout.id) ?? (layout.t?.scale ?? 1);
    const lw = lbox.w * ls, lh = lbox.h * ls, k = t.scale / Math.max(1e-9, ls), rot = t.rot || 0;
    const lwT = lbox.w * t.scale, lhT = lbox.h * t.scale;
    const lLeft = (previewW - lw) / 2 + (t.x || 0), lTop = (previewH - lh) / 2 + (t.y || 0);
    document.querySelectorAll<HTMLElement>(`[data-layout-content-wrapper][data-layout-id="${layout.id}"]`).forEach(el => {
      el.style.transform = `translate(${lLeft}px, ${lTop}px)${rot !== 0 ? ` rotate(${rot}deg)` : ''}${Math.abs(k - 1) > 1e-9 ? ` scale(${k})` : ''}`;
    });
    document.querySelectorAll<HTMLElement>(`[data-layout-chrome-box][data-layout-id="${layout.id}"]`).forEach(el => {
      el.style.left = `${(previewW - lwT) / 2 + (t.x || 0)}px`; el.style.top = `${(previewH - lhT) / 2 + (t.y || 0)}px`;
      el.style.width = `${lwT}px`; el.style.height = `${lhT}px`;
      el.style.transform = rot !== 0 ? `rotate(${rot}deg)` : '';
    });
    document.querySelectorAll<HTMLElement>(`[data-layout-pill="${layout.id}"]`).forEach(el => { el.style.transform = layoutPillTransform(lwT, lhT, t.y || 0, rot); });
    /* 空格的「＋ 新增圖片」：佈局這時是用 transform 放大縮小的，提示要每一格照當下倍率重算大小，
       才會跟放開後一樣（以前要等放開、React 重畫才變） */
    // 虛線那一層：反向縮放、尺寸、線寬與虛線間隔都照當下倍率（見 render 裡 data-layout-overlay 的說明）
    document.querySelectorAll<HTMLElement>(`[data-layout-overlay="${layout.id}"]`).forEach(el => applyLayoutOverlay(el, lw, lh, k));
    window.dispatchEvent(new Event('abai-layout-visual'));
  };
  const patchLayoutT = (patch: Partial<{ x: number; y: number; scale: number; rot: number }>, targetId?: string | null) => {
    const id = targetId ?? selectedLayoutId;
    if (!id) return;
    const layout = pages.flatMap(p => p.layouts).find(l => l.id === id);
    if (!layout) return;
    if (patch.scale !== undefined) holdLayoutVisual(id);
    markLayoutMotion(id);
    if (liveLayoutT.current && liveLayoutT.current.id !== id) flushLayoutT();
    const base = liveLayoutT.current?.t ?? { x: layout.t?.x || 0, y: layout.t?.y || 0, scale: layout.t?.scale ?? 1, rot: layout.t?.rot || 0 };
    const t = { ...base, ...patch };
    liveLayoutT.current = { id, t };
    applyLiveLayoutDom(layout, t);
    if (liveLayoutTimer.current) clearTimeout(liveLayoutTimer.current);
    liveLayoutTimer.current = setTimeout(() => flushLayoutTRef.current(), 200);
  };

  /**
   * 每個物件（照片、文字、佈局）共用同一條圖層順序。
   *
   * 畫面上的 z-index 一般圖片是 60 + 2i、佈局是 59 + 2z，兩邊剛好交錯 ——
   * 也就是「佈局的 z」＝「它下面有幾張一般圖片」。這裡把兩邊攤平成一條
   * 由下到上的清單，上移／下移就只是跟清單裡的隔壁換位子。
   * 兩邊不各排各的（圖片只跟圖片換、佈局只跟佈局換），不然圖片永遠爬不到
   * 最上面那組佈局上面，這就是「圖片無法超過佈局的圖層」的原因。
   */
  type StackRef = { kind: 'float' | 'layout'; id: string };
  const layerStack = useMemo<StackRef[]>(() => {
    const items: { key: number; ref: StackRef }[] = [];
    floatingImages.forEach((f, i) => items.push({ key: 60 + i * 2, ref: { kind: 'float', id: f.id } }));
    pages.forEach(p => p.layouts.forEach(l =>
      items.push({ key: 59 + (l.z ?? 0) * 2, ref: { kind: 'layout', id: l.id } })));
    // 同一層的兩個佈局 key 會相同，穩定排序會保留陣列順序＝DOM 順序＝畫面上的上下
    items.sort((a, b) => a.key - b.key);
    return items.map(i => i.ref);
  }, [floatingImages, pages]);

  const stackPos = (kind: StackRef['kind'], id: string | null) =>
    id ? layerStack.findIndex(s => s.kind === kind && s.id === id) : -1;

  /** 在共用的圖層清單裡跟上／下一個物件換位子，再換算回各自的表示法 */
  const moveInStack = (kind: StackRef['kind'], id: string, dir: 1 | -1) => {
    const i = stackPos(kind, id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= layerStack.length) return;
    const next = [...layerStack];
    [next[i], next[j]] = [next[j], next[i]];

    const floatRank = new Map<string, number>();
    const layoutZ = new Map<string, number>();
    const layoutRank = new Map<string, number>();
    let floats = 0;
    next.forEach((s, k) => {
      if (s.kind === 'float') floatRank.set(s.id, floats++);
      // 佈局的 z 就是「底下有幾張一般圖片」；同 z 的佈局再用陣列順序分上下
      else { layoutZ.set(s.id, floats); layoutRank.set(s.id, k); }
    });
    setFloatingImages(prev => [...prev].sort((a, b) => (floatRank.get(a.id) ?? 0) - (floatRank.get(b.id) ?? 0)));
    setPages(prev => prev.map(p => ({
      ...p,
      layouts: [...p.layouts]
        .sort((a, b) => (layoutRank.get(a.id) ?? 0) - (layoutRank.get(b.id) ?? 0))
        .map(l => (layoutZ.has(l.id) ? { ...l, z: layoutZ.get(l.id)! } : l)),
    })));
  };

  // 佈局四角的縮放圓點：拖哪一角，對角就固定不動（與一般圖片的縮放邏輯相同）
  const layoutCornerRef = useRef<{
    pointerId: number;
    /** 手勢一開始就記住在縮哪一組，之後不看當下的選取狀態 */
    layoutId: string | null;
    pivotX: number; pivotY: number;
    startDist: number;
    baseScale: number; baseX: number; baseY: number;
    ox: number; oy: number;
  } | null>(null);

  /** 拉四個角、四邊：請原生接手（每秒 120 格）；taken＝原生答應了，網頁這邊就不動。貼齊的線在這裡一起給 */
  const crossGrip = (grip: any, taken: () => void, id?: string) => {
    const n = pages.length, xs = Array.from({ length: n + 1 }, (_, i) => i * previewW), ys = [0, previewH];
    if (grip.kind === 'corner' && !grip.d0) for (const o of floatingImages) if (o.id !== id) { const w = o.width * o.scale / 2, h = o.height * o.scale / 2, x = o.x + o.width / 2, y = o.y + o.height / 2; xs.push(x - w, x + w); ys.push(y - h, y + h); }
    crossStageRef.current?.grab(taken, { ...grip, xs, ys, reach: 4 / Math.max(.001, kRef.current || 1) });
  };
  const handleLayoutCornerDown = (e: React.PointerEvent, corner: 'tl' | 'tr' | 'bl' | 'br') => {
    e.stopPropagation();
    const wrapper = (e.currentTarget as HTMLElement).closest('[data-layout-wrapper]') as HTMLElement | null;
    if (!wrapper || !activeLayout) return;
    const r = wrapper.getBoundingClientRect();
    const base = activeLayout.t;
    const box = layoutBox(activeLayout, previewW, previewH);
    const angle = (base.rot || 0) * Math.PI / 180;
    const dx = (corner.endsWith('l') ? -1 : 1) * box.w * base.scale / 2;
    const dy = (corner.startsWith('t') ? -1 : 1) * box.h * base.scale / 2;
    const ox = dx * Math.cos(angle) - dy * Math.sin(angle);
    const oy = dx * Math.sin(angle) + dy * Math.cos(angle);
    const pivotX = r.left + r.width / 2 - ox * kRef.current;
    const pivotY = r.top + r.height / 2 - oy * kRef.current;
    const dist = Math.hypot(e.clientX - pivotX, e.clientY - pivotY);
    if (dist < 1) return;
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch (err) {}
    layoutCornerRef.current = {
      pointerId: e.pointerId,
      layoutId: wrapper.getAttribute('data-layout-id') || selectedLayoutId,
      pivotX, pivotY, startDist: dist,
      baseScale: base.scale || 1, baseX: base.x, baseY: base.y,
      ox, oy,
    };
    const strip = pagesContainerRef.current?.getBoundingClientRect(), k = kRef.current || 1, sc = base.scale || 1, mine = layoutCornerRef.current as any;
    if (strip) crossGrip({ kind: 'corner', px: (pivotX - strip.left) / k, py: (pivotY - strip.top) / k, kx: ox * 2, ky: oy * 2, d0: dist / k, kMin: MIN_LAYOUT_SCALE / sc, kMax: 4 / sc, fx: (e.clientX - strip.left) / k, fy: (e.clientY - strip.top) / k },
      () => { if (layoutCornerRef.current === mine) mine.native = true; });
  };

  const handleLayoutCornerMove = (e: React.PointerEvent) => {
    const g = layoutCornerRef.current;
    if (!g || g.pointerId !== e.pointerId) return;
    e.stopPropagation(); if ((g as any).native) return;
    const dist = Math.hypot(e.clientX - g.pivotX, e.clientY - g.pivotY);
    const scale = Math.max(MIN_LAYOUT_SCALE, Math.min(4, g.baseScale * dist / g.startDist));
    const ratio = scale / g.baseScale;
    patchLayoutT({ scale, x: g.baseX + g.ox * (ratio - 1), y: g.baseY + g.oy * (ratio - 1) }, g.layoutId);
  };

  const handleLayoutCornerUp = (e: React.PointerEvent) => {
    if (!layoutCornerRef.current || layoutCornerRef.current.pointerId !== e.pointerId) return;
    e.stopPropagation();
    try { (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId); } catch (err) {}
    layoutCornerRef.current = null;
    setActiveGuidelines([]);
  };

  /** 手勢開始時記下在操作哪一組佈局（不看之後的選取狀態） */
  const layoutGestureIdRef = useRef<string | null>(null);
  const wsGestureLayoutIdRef = useRef<string | null>(null);

  const handleLayoutTouchStart = (e: React.TouchEvent) => {
    if (!layoutSelected || selectedIndex !== null) return;
    layoutGestureIdRef.current = (e.currentTarget as HTMLElement)
      .closest('[data-layout-wrapper]')?.getAttribute('data-layout-id') || selectedLayoutId;
    const t = e.target as Element;
    if (t.closest('.cursor-nwse-resize') || t.closest('.cursor-nesw-resize')) return;
    const base = activeLayout?.t || { x: 0, y: 0, scale: 1 };
    if (e.touches.length >= 2) {
      // 只讓 workspace 建立一個 pinch；事件照常冒泡，不能 stopPropagation。
      layoutGestureRef.current = null;
      return;
    } else {
      layoutGestureRef.current = {
        mode: 'drag',
        startX: e.touches[0].clientX, startY: e.touches[0].clientY,
        baseX: base.x, baseY: base.y, baseScale: base.scale, startDist: 1,
      };
    }
  };

  const handleLayoutTouchMove = (e: React.TouchEvent) => {
    if (isLongPressedRef.current || touchDragState.current || (wsGestureRef.current as any)?.native) { layoutGestureRef.current = null; return; }
    const g = layoutGestureRef.current;
    if (!g) return;
    if (g.mode === 'pinch' && e.touches.length >= 2) {
      const d = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      scaleLayoutSnapped(g.baseScale * (d / g.startDist), layoutGestureIdRef.current);
    } else if (g.mode === 'drag' && e.touches.length === 1) {
      // 同上：螢幕位移要先換算回內容單位
      const kd = kRef.current || 1;
      moveLayoutTo(
        g.baseX + (e.touches[0].clientX - g.startX) / kd,
        g.baseY + (e.touches[0].clientY - g.startY) / kd,
      );
    }
  };

  const handleLayoutTouchEnd = () => { layoutGestureRef.current = null; setActiveGuidelines([]); };

  /**
   * 佈局被整組選取時就等同一張圖片，移動時同樣要吸附並顯示對齊線。
   * 佈局未變形時剛好等於整頁，所以它的「未縮放框」就是頁面本身。
   */
  const moveLayoutTo = (nx: number, ny: number) => {
    const scale = activeLayout?.t?.scale ?? 1;
    const rect = getPageRect(selectedLayoutPageIdx >= 0 ? selectedLayoutPageIdx : activePageIndex);
    if (!rect) { patchLayoutT({ x: nx, y: ny }); return; }
    // 跟上面同一個理由：用佈局自己的框（可能比整頁小、而且是置中的）
    const box = layoutBox(activeLayout, rect.width, rect.height);
    const { snappedX, snappedY, guidelines } = applySnapping(
      `layout:${selectedLayoutId}`,
      rect.left + (rect.width - box.w) / 2 + nx,
      rect.top + (rect.height - box.h) / 2 + ny,
      box.w,
      box.h,
      scale,
      undefined,
      // 轉過角度的佈局，一樣用轉完的外框去比（跟一般圖片、文字同一套）
      activeLayout?.t?.rot || 0,
    );
    setActiveGuidelines(guidelines);
    // 吸附回來的是「框的左上角」，扣掉置中的那一段才是佈局的位移量
    patchLayoutT({
      x: snappedX - rect.left - (rect.width - box.w) / 2,
      y: snappedY - rect.top - (rect.height - box.h) / 2,
    });
  };

  // 依格子尺寸算出照片可位移的範圍（單位為格子寬/高的比例）
  const cellShiftLimits = (idx: number, zoom: number) => {
    const templates = TEMPLATE_MAP[images.length] || [];
    const activeTmpl = templates[templateIndex] || templates[0];
    const rawRect = activeTmpl?.rects[idx];
    const cell = images[idx];
    if (!rawRect || !cell || !activeLayout) return null;
    /* 佈局可以有自己的比例和間距：照它真正的大小算（以前拿整頁的比例算，比例不同的佈局會拖到露出空白或拖不到底） */
    const box = layoutBox(activeLayout, previewW, previewH), gutter = activeLayout.seamless || isInsetLayout(activeLayout) ? 0 : gap, rect = resolveLayoutRect(rawRect, box.w, box.h, activeLayout.overlaySize);
    const cellWidth = rect.w * Math.max(1, box.w - gutter) * layoutScale;
    const cellHeight = rect.h * Math.max(1, box.h - gutter) * layoutScale;
    if (cellWidth <= 0 || cellHeight <= 0) return null;
    const w_img = cell.naturalWidth || 800;
    const h_img = cell.naturalHeight || 600;
    const is90or270 = (cell.rotation % 180) !== 0;
    const drawW = is90or270 ? h_img : w_img;
    const drawH = is90or270 ? w_img : h_img;
    const coverScale = Math.max(cellWidth / drawW, cellHeight / drawH);
    const finalScale = coverScale * zoom;
    const rotatedImgW = (is90or270 ? h_img : w_img) * finalScale;
    const rotatedImgH = (is90or270 ? w_img : h_img) * finalScale;
    return {
      cellWidth,
      cellHeight,
      maxShiftX: Math.max(0, (rotatedImgW - cellWidth) / 2) / cellWidth,
      maxShiftY: Math.max(0, (rotatedImgH - cellHeight) / 2) / cellHeight,
    };
  };

  const applyCellZoom = (idx: number, zoom: number) => {
    const lim = cellShiftLimits(idx, zoom);
    setImages(prev => prev.map((cell, i) => i !== idx ? cell : ({
      ...cell,
      zoom,
      offsetX: lim ? Math.max(-lim.maxShiftX, Math.min(lim.maxShiftX, cell.offsetX)) : cell.offsetX,
      offsetY: lim ? Math.max(-lim.maxShiftY, Math.min(lim.maxShiftY, cell.offsetY)) : cell.offsetY,
    })));
  };

  const applyCellPan = (idx: number, baseOffsetX: number, baseOffsetY: number, dx: number, dy: number) => {
    const cell = images[idx];
    if (!cell) return;
    const lim = cellShiftLimits(idx, cell.zoom), turn = (activeLayout?.t?.rot || 0) * Math.PI / 180;
    if (!lim) return;
    const nx = Math.max(-lim.maxShiftX, Math.min(lim.maxShiftX, baseOffsetX + (dx * Math.cos(turn) + dy * Math.sin(turn)) / lim.cellWidth));
    const ny = Math.max(-lim.maxShiftY, Math.min(lim.maxShiftY, baseOffsetY + (dy * Math.cos(turn) - dx * Math.sin(turn)) / lim.cellHeight));
    setImages(prev => prev.map((c, i) => i !== idx ? c : ({ ...c, offsetX: nx, offsetY: ny })));
  };

  // ------ 畫布層級手勢 ------
  // 1) 有選中物件時：在畫布任何地方拖曳都能移動它、雙指縮放都能改變它的大小。
  // 2) 沒選中東西時：手動做水平捲頁（含慣性），這樣長按拖曳圖片時才不會被瀏覽器
  //    的原生捲動搶走手勢。
  const wsGestureRef = useRef<{
    kind: 'floating' | 'cell' | 'layout';
    floatingId: string | null;
    mode: 'drag' | 'pinch';
    startX: number; startY: number; startDist: number;
    /** 兩指連線的起始角度與物件當下的角度，雙指旋轉用 */
    startAngle: number; baseRotation: number;
    rotOn?: boolean;
    lastScale?: number; snapScale?: number; snapExtent?: number;
    /** 第二指落下不等於手勢已開始；超過微小移動門檻後才允許改幾何。 */
    gestureStarted?: boolean;
    baseX: number; baseY: number; baseScale: number;
    /** 整組佈局當下的角度（佈局的雙指旋轉用） */
    baseLayoutRot: number;
    cellIdx: number; baseOffsetX: number; baseOffsetY: number; baseZoom: number;
    baseShapeX?: number; baseShapeY?: number; baseShapeZoom?: number; startInShape?: boolean;
  } | null>(null);
  /**
   * 第一根手指按下時就鎖定本次手勢操作的物件。iOS 在第二根手指落下時，
   * React 送來的 target 可能會變成透明控制層或頁面本身；若此時才依 target
   * 與尚未 commit 的 selection state 判斷，整次 pinch 就會被誤認成畫布手勢。
   */
  const wsTouchTargetRef = useRef<{
    kind: 'floating' | 'cell' | 'layout' | 'canvas';
    floatingId?: string | null;
    cellIdx?: number;
    layoutId?: string | null;
  } | null>(null);

  const panRef = useRef<{
    startX: number; startScroll: number;
    lastX: number; lastT: number; v: number;
  } | null>(null);
  const inertiaRef = useRef<number | null>(null);

  /* 沒選東西時左右滑由系統捲動（每秒 120 格）；選了東西、畫筆、排頁、取色時手指是別的用途，照舊由這裡處理 */
  const sysScroll = isNative() && !anySelected && !selectedBrushId && !inlineEditId && !colorPickerActive && !pagesMode && pageDragIdx === null && !sortHeld && activeTab !== 'brush' && activeTab !== 'motion';
  const sysScrollRef = useRef(sysScroll); sysScrollRef.current = sysScroll;
  const sysScrollAt = useRef(-1e9), sysIdleTimer = useRef(0), sysPanRef = useRef(false);
  /** 還在滑的時候要做別的事（刪頁、排頁、捲到某頁）：先讓系統停在現在這裡 */
  const haltSysScroll = () => {
    const el = containerRef.current; if (!el || !sysScrollRef.current || performance.now() - sysScrollAt.current > 200) return;
    const left = el.scrollLeft; el.scrollLeft = left > 1 ? left - 1 : left + 1; el.scrollLeft = left; positionPageCtls();
    void nativePlugin<any>('NativeGlass').then(p => p?.haltScroll?.()).catch(() => {});
  };
  const stopInertia = () => {
    if (inertiaRef.current !== null) {
      cancelAnimationFrame(inertiaRef.current);
      inertiaRef.current = null;
    }
  };

  const stopPreviewForModeChange = () => {
    stopInertia();
    panRef.current = null;
    const el = containerRef.current, column = pagesColRef.current;
    if (!el || !column) return;
    // 在 React 改分頁版面「之前」先擷取。之後的位置全部交給模式動畫，放開手指時前一次的拖動絕不能接著跑
    const viewport = el.getBoundingClientRect();
    pendingModeAnchorRef.current = (viewport.left + el.clientWidth / 2
      - column.getBoundingClientRect().left) / Math.max(.0001, kRef.current);
    const left = el.scrollLeft;
    el.style.overflowX = 'hidden';
    el.scrollLeft = left;
    void el.offsetWidth;
    el.style.overflowX = '';
    el.scrollLeft = left;
  };

  useEffect(() => () => stopInertia(), []);

  /**
   * 手勢的歸屬：
   *  'none'  —— 該元素自己處理（畫布不捲動、也不搬任何東西）
   *  'floating' —— 由畫布層級手勢搬動「被選中的那張圖片」
   *  'pan'   —— 屬於畫布，左右捲頁
   * 規則就是「拖到被選中的物件身上＝操作它，拖別的地方＝捲頁」。
   */
  /**
   * 螢幕上這一點，落在這張浮動圖片的形狀裡面嗎？
   *
   * 轉過角度的元素，bounding rect 是它的外接矩形 —— 但**中心點還是同一個**，
   * 所以從中心往外量、再轉回沒旋轉的方向，就能換算成圖片自己的座標。
   */
  const hitFloatingShape = (fImg: any, cx: number, cy: number): boolean => {
    if (!fImg || !isImgShaped(fImg.imgShape)) return false;
    const el = document.querySelector(`[data-floating-id="${fImg.id}"]`);
    if (!el) return false;
    const r = el.getBoundingClientRect();
    const kd = kRef.current || 1;
    const sc = fImg.scale || 1;
    const rot = ((fImg.rotation || 0) * Math.PI) / 180;
    const ax = (cx - (r.x + r.width / 2)) / kd;
    const ay = (cy - (r.y + r.height / 2)) / kd;
    const ux = (ax * Math.cos(-rot) - ay * Math.sin(-rot)) / sc + fImg.width / 2;
    const uy = (ax * Math.sin(-rot) + ay * Math.cos(-rot)) / sc + fImg.height / 2;
    return isPointInImgShape(fImg.imgShape, fImg.width, fImg.height, ux, uy);
  };
  /** 這一下的觸控點在不在形狀裡（touchstart 算好，放開時判斷要不要進形狀選取） */
  const tapInShapeRef = useRef(false);
  /** 這一下按在形狀外面，放手時如果只是「點一下」就要退出「選中形狀」 */
  const shapeExitPendingRef = useRef<string | null>(null);
  /**
   * 手指放開時結算那件事。
   * isTap ＝ 幾乎沒移動。拖過就不退出（那一段拖曳是在挪動形狀裡的圖片）。
   */
  const resolveShapeExit = (isTap: boolean) => {
    const pending = shapeExitPendingRef.current;
    shapeExitPendingRef.current = null;
    if (!pending || !isTap) return;
    if (shapeSelRef.current !== pending) return;
    shapeSelRef.current = null;
    setShapeSelId(null);
    justLeftShapeRef.current = true;
  };
  /** 這一下是不是「剛從選中形狀退回選中圖片」——是的話就不要再取消選取 */
  const justLeftShapeRef = useRef(false);

  const gestureScope = (target: Element | null): 'none' | 'floating' | 'layout' | 'pan' => {
    if (!target) return 'pan';
    if (target.closest('button')) return 'none';
    if (target.closest('[data-stretch-handle]')) return 'none';
    if (target.closest('.cursor-nwse-resize') || target.closest('.cursor-nesw-resize')) return 'none';

    const cellEl = target.closest('[data-cell-id]');
    if (cellEl && selectedIndex !== null
      && Number(cellEl.getAttribute('data-cell-id')) === selectedIndex
      && cellEl.closest(`[data-layout-id="${selectedLayoutId}"]`)) {
      // 已經被選中的那一格：在它身上拖曳＝平移格內照片
      return 'none';
    }
    if (layoutSelected && selectedIndex === null) {
      // 整組佈局被選取＝它就是現在唯一在操作的物件：畫布任何地方拖曳都是搬它，
      // 完全不捲頁（要換頁請先點空白處取消選取）。
      // 落在佈局自己身上時交給它自己的處理器，其餘由畫布層級手勢代勞。
      return target.closest(`[data-layout-id="${selectedLayoutId}"]`) ? 'none' : 'layout';
    }
    if (selectedFloatingId) {
      // 圖片被選取時同理：拖畫布任何地方都是搬這張圖
      return 'floating';
    }
    return 'pan';
  };

  /**
   * 點一下的選取一律走這裡：選取目標只有一個，其餘全部清掉。
   * （之前圖片自己也會選取，兩邊搶著設 state，偶爾會出現上一張的圓球沒消失。）
   */
  /**
   * 第一次把發光打開時的預設顏色。
   * 文字（含符號）一律用純白 —— 白光在任何底色上都好看，
   * 也不會因為字本身是深色而看起來「沒開」。
   * 圖形仍然沿用圖形自己的顏色（那一種本來就是要同色的光暈）。
   * 一個圖層只做這一次（glowInit），之後手動挑過的顏色不會再被蓋掉。
   * 圖片不算在內 —— 它的發光是另一組參數（imgGlow）。
   */
  const withGlowInit = (layer: FloatingImage, patch0: Partial<FloatingImage>): Partial<FloatingImage> => {
    /* 圖形的紋理顏色跟著圖形顏色走（見 utils/texColor）：手動挑過紋理顏色就照手動的；
       沒挑過的話，換圖形顏色或剛開紋理時自動算好 */
    let patch: any = patch0;
    if (layer.shape) {
      const p0: any = patch0;
      if (p0.shapeDotColor !== undefined || p0.shapeStripeA !== undefined) patch = { ...p0, shapeTexColorManual: true };
      else if (!(layer as any).shapeTexColorManual && (p0.color !== undefined || (p0.shapeTex && p0.shapeTex !== 'none'))) {
        const c = p0.color ?? layer.color ?? SHAPE_DEFAULT_COLOR;
        patch = { ...p0, shapeDotColor: texDotColorFor(c), shapeStripeA: texStripeColorFor(c) };
      }
    }
    return withGlowInit0(layer, patch);
  };
  const withGlowInit0 = (layer: FloatingImage, patch: Partial<FloatingImage>): Partial<FloatingImage> => {
    /* 符號：換顏色時發光跟著換成同一色（之後一樣能在發光那邊單獨挑別的顏色）；
       第一次打開發光也用符號自己的顏色 */
    /* 符號和文字一樣：換顏色時發光跟著換成同一色（之後一樣能在發光那邊單獨挑別的顏色）。跟創意拼圖同一套 */
    if ((layer.sym || layer.text !== undefined) && (patch as any).color && (patch as any).glowColor === undefined) return { ...patch, glowColor: (patch as any).color } as any;
    if (layer.sym && !layer.glowInit && ((patch as any).glow || 0) > 0) {
      return { ...patch, glowColor: layer.color || '#FFFFFF', glowInit: true } as any;
    }
    if (layer.glowInit) return patch;
    if (layer.text !== undefined && (patch as any).glow !== undefined && ((patch as any).glow || 0) > 0) {
      // 第一次打開發光：用文字自己的顏色（跟創意拼圖一樣）
      return { ...patch, glowColor: layer.color || '#FFFFFF', glowInit: true } as any;
    }
    if (layer.shape && (patch as any).shapeGlow) {
      return { ...patch, shapeGlowColor: layer.color || SHAPE_DEFAULT_COLOR, glowInit: true } as any;
    }
    return patch;
  };

  const applyTapSelection = (target: Element) => {
    /* 點到的是選中框自己的把手（四角圓點、四邊長條）：把手的感應範圍比看到的大，物件小的時候會蓋到物件上。
       那還是在點「選中的這個東西」，不是點空白，不可以取消選取 */
    if (target.closest('[data-stretch-handle], .cursor-nwse-resize, .cursor-nesw-resize')) return;
    const brushEl = target.closest('[data-brush-id]');
    if (brushEl) {
      const id = brushEl.getAttribute('data-brush-id');
      if (id) {
        setSelectedBrushId(id);
        setSelectedFloatingId(null); setSelectedIndex(null); setSelectedLayoutId(null);
      }
      return;
    }
    const fEl = target.closest('[data-floating-id]');
    if (fEl) {
      const id = fEl.getAttribute('data-floating-id');
      if (id) {
        // 已經選取的文字圖層再點一次＝直接在畫布上打字（不會自己跳到編輯頁）
        /* 只有一般文字可以點進去改字；符號的內容是固定的，
           再點一次不進入編輯（所以也不會有剪下／複製／貼上）。 */
        const fl = floatingImages.find(f => f.id === id);
        /* 已經選中的圖片、而且這一下點在形狀裡面 → 進到「選中形狀」 */
        if (id === selectedFloatingId && isImgShaped((fl as any)?.imgShape) && tapInShapeRef.current) {
          setShapeSelId(id);
          return;
        }
        if (id === selectedFloatingId && fl?.text !== undefined && !fl?.sym) {
          setEditingTextId(id);
          setInlineEditId(id);
        } else if (id !== inlineEditId) {
          setInlineEditId(null);
        }
        /* 空格子：第一下選中、再點一下選照片，跟空的佈局格一樣 */
        if (id === selectedFloatingId && fl?.slot && activeTab !== 'motion') swapPhotoInputRef.current?.click();
        setSelectedFloatingId(id);
        setSelectedBrushId(null);
        setSelectedIndex(null);
        setSelectedLayoutId(null);
      }
      return;
    }
    setInlineEditId(null);
    /* 這一下才剛從「選中形狀」退回「選中圖片」：停在這一層，不要再往下掉。 */
    if (justLeftShapeRef.current) { justLeftShapeRef.current = false; return; }
    if (target.closest('[data-cell-id]')) {
      // 格子／佈局的兩段式選取由 handleCellTouchEnd 負責，這裡只清掉圖片
      setSelectedFloatingId(null);
      return;
    }
    setSelectedIndex(null);
    setSelectedLayoutId(null);
    setSelectedFloatingId(null);
    setSelectedBrushId(null);
  };

  const handleWorkspaceTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    // 第二指可能落在另一個格子或背景，必須由整個工作區記住，直到下一次單指起手。
    wasZoomingRef.current = e.touches.length >= 2;
    if (pageMorphRef.current && kAnimRef.current) { kAnimRef.current.t0 = -1e9; animFrameRef.current(); }   // 比例還在變時手指就下來：直接到位，手勢才不會接到中間的大小
    layoutScaleSnapRef.current = null;
    /* 長按尚在等待期間，只要第二根手指落下就確定是雙指手勢。無論第二根
       手指落在同一張圖或畫布其他位置，都立即取消格子圖與自由圖片的長按
       計時；只保留原本的單指長按門檻，不再讓它稍後突然搶走縮放。 */
    if (e.touches.length >= 2) {
      if (longPressTimeoutRef.current && !isLongPressedRef.current) {
        clearTimeout(longPressTimeoutRef.current);
        longPressTimeoutRef.current = null;
        pendingLongPressPosRef.current = null;
      }
      if (floatSwapTimerRef.current && !floatSwapRef.current?.dragging) {
        clearTimeout(floatSwapTimerRef.current);
        floatSwapTimerRef.current = null;
      }
    }
    stopInertia();
    panRef.current = null;
    wsGestureRef.current = null;
    if (e.touches.length === 1) {
      /* 第一根手指落下時只記錄「當下已經選中的目標」。沒有選中任何東西就
         明確鎖成 canvas；不能因為手指剛好碰到一個未選中的 DOM 物件，就把
         隨後的雙指手勢誤判為縮放該物件。這樣兩指碰在圖片／文字／圖形上，
         只要起手前沒選中它們，仍然能穩定縮放整個預覽。 */
      wsTouchTargetRef.current = selectedFloatingId
        ? { kind: 'floating', floatingId: selectedFloatingId }
        : selectedIndex !== null
          ? { kind: 'cell', cellIdx: selectedIndex, layoutId: selectedLayoutId }
          : layoutSelected
            ? { kind: 'layout', layoutId: selectedLayoutId }
            : { kind: 'canvas' };
    }
    if (isLongPressedRef.current || touchDragState.current) return;

    /* 先算「這一下是不是按在選中那張圖的形狀裡面」——
       進出「選中形狀」都靠它，所以要在 gestureScope 判斷之前就算好。 */
    if (e.touches.length === 1) {
      const selImg = selectedFloatingId ? floatingImages.find(f => f.id === selectedFloatingId) : null;
      tapInShapeRef.current = hitFloatingShape(selImg, e.touches[0].clientX, e.touches[0].clientY);
      /* 點到形狀外面 → 退回「只選中圖片」。
         這一下只退一層，不能順手把圖片也取消選取，所以記一個旗標給
         applyTapSelection 看（放開時它才不會把 selectedFloatingId 清掉）。 */
      justLeftShapeRef.current = false;
      shapeSelUndoRef.current = null;
      if (shapeSelRef.current && !tapInShapeRef.current) {
        /* 按在形狀外面。
           這裡不能直接退出「選中形狀」—— 不然「從形狀外面拖」永遠變成
           搬動整個圖層，而不是挪動圖片在形狀裡的位置。
           做法是先記著，放開手的時候再看：
             ‧ 只是點一下（幾乎沒移動）→ 才真的退出去
             ‧ 拖了一段            → 不退出，整段拖曳都是在挪動形狀裡的圖片 */
        shapeExitPendingRef.current = shapeSelRef.current;
      }
    }

    const scope = gestureScope(e.target as Element);
    /* 第二根手指很容易剛好落在選中框控制點或透明互動層上；這些元素會讓
       gestureScope 回 none。單指仍然必須尊重它，但已選中的自由物件遇到雙指時
       要無條件交給縮放／旋轉，不能因為第二根手指的位置而整次失效。 */
    const lockedTarget = wsTouchTargetRef.current;
    const selectedObjectPinch = e.touches.length >= 2
      && !!lockedTarget && lockedTarget.kind !== 'canvas';
    /* 單指按在選中的那一格上：挪格子裡的照片（按在按鈕、把手上不算） */
    const onCell = e.touches.length === 1 && lockedTarget?.kind === 'cell' && scope === 'none' ? (e.target as Element).closest?.('[data-cell-id]') : null;
    const cellDrag = !!onCell && Number(onCell.getAttribute('data-cell-id')) === selectedIndex && !!onCell.closest(`[data-layout-id="${selectedLayoutId}"]`)
      && !(e.target as Element).closest('button, [data-stretch-handle], .cursor-nwse-resize, .cursor-nesw-resize');
    /* 單指按在選中的整組佈局上：跟按在佈局外面拖一樣，由這裡（原生）搬。以前交給佈局自己的處理器，那條沒有接原生 */
    const layoutDrag = e.touches.length === 1 && lockedTarget?.kind === 'layout' && selectedIndex === null && scope === 'none'
      && !!(e.target as Element).closest?.(`[data-layout-id="${selectedLayoutId}"]`) && !(e.target as Element).closest('button, [data-stretch-handle], .cursor-nwse-resize, .cursor-nesw-resize');
    if (layoutDrag) layoutGestureRef.current = null;
    if (scope === 'none' && !selectedObjectPinch && !cellDrag && !layoutDrag) return;
    const gestureFloatingId = lockedTarget?.kind === 'floating'
      ? (lockedTarget.floatingId || null)
      : selectedFloatingId;

    // 雙指縮放不會跟捲頁衝突，所以不管手指落在哪裡都拿來縮放選中的物件
    const twoFingerOnSelection = selectedObjectPinch;
    const kind: 'floating' | 'cell' | 'layout' | null =
      selectedObjectPinch && lockedTarget.kind !== 'canvas' ? lockedTarget.kind
      : cellDrag ? 'cell'
      : layoutDrag ? 'layout'
      : scope === 'floating' ? 'floating'
      : scope === 'layout' ? 'layout'
      : twoFingerOnSelection ? (selectedFloatingId ? 'floating' : selectedIndex !== null ? 'cell' : 'layout')
      : null;
    if (kind) {
      const twoFinger = e.touches.length >= 2;
      /* 第一根手指落在形狀外面時，上面那一段已經把「選中形狀」退掉了 ——
         但第二根手指跟上就代表這其實是一個縮放手勢，不是「點外面退出去」。
         復原之後，在圖片外面捏也是在調「形狀裡面那張圖」的大小。 */
      if (twoFinger && !shapeSelRef.current && shapeSelUndoRef.current
        && shapeSelUndoRef.current === gestureFloatingId) {
        shapeSelRef.current = shapeSelUndoRef.current;
        setShapeSelId(shapeSelUndoRef.current);
        justLeftShapeRef.current = false;
      }
      if (twoFinger) shapeSelUndoRef.current = null;
      const dist = twoFinger
        ? Math.hypot(
            e.touches[0].clientX - e.touches[1].clientX,
            e.touches[0].clientY - e.touches[1].clientY
          ) || 1
        : 1;
      const cx = twoFinger ? (e.touches[0].clientX + e.touches[1].clientX) / 2 : e.touches[0].clientX;
      const cy = twoFinger ? (e.touches[0].clientY + e.touches[1].clientY) / 2 : e.touches[0].clientY;
      const ang = twoFinger
        ? Math.atan2(
            e.touches[1].clientY - e.touches[0].clientY,
            e.touches[1].clientX - e.touches[0].clientX
          ) * 180 / Math.PI
        : 0;

      const fImg = kind === 'floating' ? floatingImages.find(img => img.id === gestureFloatingId) : undefined;
      if (kind === 'floating' && !fImg) return;
      const gestureCellIdx = kind === 'cell'
        ? (lockedTarget?.kind === 'cell' ? (lockedTarget.cellIdx ?? -1) : (selectedIndex ?? -1))
        : -1;
      const cell = kind === 'cell' && gestureCellIdx >= 0 ? images[gestureCellIdx] : undefined;
      if (kind === 'cell' && !cell?.url) return;
      const lt = activeLayout?.t || { x: 0, y: 0, scale: 1 };

      /* 第二根手指剛落下時完全不改任何可見狀態。等 touchmove 真正超過
         手勢門檻後才收起工具列；否則光是 gestureRendering 的切換就會讓
         文字／符號／圖形換一張工作畫布，看起來像瞬間放大或變形。 */
      /* 動畫頁：只能點選，不能拖動、縮放、旋轉（點選照常由 touchend／click 處理） */
      if (activeTab === 'motion') { wsGestureRef.current = null; return; }
      setPinchFloatingId(null);
      wsGestureLayoutIdRef.current = lockedTarget?.layoutId ?? selectedLayoutId;
      wsGestureRef.current = {
        kind,
        floatingId: gestureFloatingId,
        mode: twoFinger ? 'pinch' : 'drag',
        startX: cx, startY: cy, startDist: dist,
        startAngle: ang,
        baseRotation: fImg?.rotation ?? 0,
        rotOn: false,
        baseX: kind === 'floating' ? (fImg?.x ?? 0) : lt.x,
        baseY: kind === 'floating' ? (fImg?.y ?? 0) : lt.y,
        baseScale: kind === 'floating' ? (fImg?.scale ?? 1) : lt.scale,
        lastScale: kind === 'floating' ? (fImg?.scale ?? 1) : lt.scale,
        gestureStarted: !twoFinger,
        baseLayoutRot: lt.rot || 0,
        cellIdx: gestureCellIdx,
        baseOffsetX: cell?.offsetX ?? 0,
        baseOffsetY: cell?.offsetY ?? 0,
        baseZoom: cell?.zoom ?? 1,
        // 「形狀」那一頁開著時拖曳挪的是圖片在形狀裡的位置（見 handleWorkspaceTouchMove）
        baseShapeX: (fImg as any)?.imgShapeX ?? 0,
        baseShapeY: (fImg as any)?.imgShapeY ?? 0,
        baseShapeZoom: clampImgZoom((fImg as any)?.imgShapeZoom),
        /* 手指是不是從「圖案裡面」按下去的。從形狀外面（愛心旁邊那塊空白）
           按下去要照舊搬動整個物件，所以在這裡先算好、整段拖曳都用同一個答案。 */
        startInShape: kind === 'floating' ? hitFloatingShape(fImg, cx, cy) : false,
      };
      if (kind === 'floating' || kind === 'cell' || (kind === 'layout' && selectedIndex === null)) { const g = wsGestureRef.current as any; if (crossStage.grab(() => { if (wsGestureRef.current?.kind === kind) { (wsGestureRef.current as any).native = true; layoutGestureRef.current = null; } })) { g.native = true; layoutGestureRef.current = null; } }
      return;
    }

    /* --- 雙指縮放整個預覽 ---
       條件很嚴格，因為這個手勢絕對不能跟別的動作打架：
         · 一定要兩根手指（單指永遠是左右捲頁，不受影響）
         · 什麼都沒選中（選中東西時兩指是縮放那個物件，上面已經接走了）
         · 不在排頁面模式（那個模式有自己的倍率）
         · 手指沒有落在按鈕或角球上（gestureScope 早就回 'none' 擋掉了）
       開始之前先把捲頁狀態清乾淨：第二根手指落下時 handleWorkspaceTouchStart
       會重跑一次，開頭已經 panRef = null，所以不可能同時在捲頁。 */
    if (
      e.touches.length >= 2 && !pagesMode
      && (lockedTarget?.kind === 'canvas'
        || (!lockedTarget && !selectedFloatingId && selectedIndex === null && !layoutSelected))
      // 頁面已經被拖到一半了就不接手 —— 這一次手勢從頭到尾都是捲頁
      && !panMovedRef.current
    ) {
      const cont = containerRef.current;
      const w = containerSize.width;
      panRef.current = null;
      wsGestureRef.current = null;
      /* 上一次縮放還在原生手上回彈：先把網頁擺到同一個倍率，下面才量得到對的捲動位置 */
      if (webBehind.current && lastCanvasZoomRef.current) zoomFrame(userZoomRef.current, lastCanvasZoomRef.current, true);
      const d = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY,
      ) || 1;
      /* 原地放大：錨點固定用「預覽畫面的正中央」，不是兩指的中點 ——
         手指落在哪裡都一樣，畫面中央那個東西就待在中央不動。
         記下正中央此刻對到的那個內容座標（未縮放單位），整段手勢都把它
         擺回正中央。
         （不記「離中心最近的那一頁」再把那一頁擺到正中間 —— 只要
         中心不在某頁正中央，手指一碰下去第一帧就會被拉過去。） */
      const k0 = kRef.current || 1;
      const anchorPx = w / 2;
      let anchorC = 0;
      if (cont && w > 0) {
        anchorC = (cont.scrollLeft + anchorPx - stripOffset(w, k0)
          - stripSubpixelXRef.current * k0) / k0;
      }
      finishSheetMove();
      /* 基準倍率取「現在畫面上真正套用的」那個（kRef），不是 state ——
         連續捏兩次時，第二次一定要從第一次的結果接著算。 */
      if (zoomSpringRef.current) { cancelAnimationFrame(zoomSpringRef.current); zoomSpringRef.current = 0; }   // 回彈中又捏：從現在的倍率接著
      canvasZoomRef.current = { startDist: d, baseZoom: k0, anchorC, anchorPx, lastZoom: k0 };
      lastCanvasZoomRef.current = { anchorC, anchorPx };
      crossStage.begin(d, { seam: shadeHex(WORKSPACE_BG, PAGE_SEAM_INK), back: WORKSPACE_BG });
      setPreviewGesture(true);
      // 手勢接手目前的姿態。還在跑的模式過渡絕不能在兩次觸控取樣之間再寫一次姿態
      kAnimRef.current = null;
      plusMotionTransitionRef.current = null;
      setPagesVisual(false);
      applyStripGeometry(k0, true);
      return;
    }

    // 沒有接管物件手勢 → 準備手動捲頁。
    // （手勢沒有落在「已選中的那個物件」身上時就屬於畫布，可以左右滑動。）
    const el = containerRef.current;
    if (!el || e.touches.length !== 1 || sysScrollRef.current) return;
    panRef.current = {
      startX: e.touches[0].clientX,
      startScroll: el.scrollLeft,
      lastX: e.touches[0].clientX,
      lastT: performance.now(),
      v: 0,
    };
  };

  const rubberZoom = (raw: number) => raw < ZOOM_MIN ? ZOOM_MIN * Math.pow(raw / ZOOM_MIN, 0.35) : raw > ZOOM_MAX ? ZOOM_MAX * Math.pow(raw / ZOOM_MAX, 0.35) : raw;
  /** 縮放的一格：倍率、垂直置中、把錨點（預覽正中央對到的內容）擺回原位。捏合與放手回彈共用同一條式子 */
  /** 原生正在顯示整排頁面時，網頁在底下不必一格一格跟著重畫（看不到，還會搶走處理器和顯示卡）；停好再一次擺到定位 */
  const webBehind = useRef(false);
  const zoomFrame = (z: number, cz: { anchorC: number; anchorPx: number }, now = false) => {
    userZoomRef.current = z;
    kRef.current = z;
    stripTopRef.current = panelShowing ? panelPageTop(previewHRef.current * z) : idlePageTop(containerSize.height, previewHRef.current * z);
    if (!now && (crossStageRef.current?.showing ?? 0) > 0) { webBehind.current = true; return; }
    webBehind.current = false;
    applyStripGeometry(z, true);
    const cont = containerRef.current;
    const w = containerSize.width;
    if (cont && w > 0) {
      const desired = Math.max(0, Math.min(Math.max(0, cont.scrollWidth - cont.clientWidth), stripOffset(w, z) + cz.anchorC * z - cz.anchorPx));
      cont.scrollLeft = desired;
      stripSubpixelXRef.current = (cont.scrollLeft - desired) / Math.max(0.0001, z);
      applyStripPose(z);
    }
    positionPageCtls();
    pagesColRef.current?.dispatchEvent(new Event('abai-preview-transform'));
  };
  const zoomFrameRef = useRef(zoomFrame); zoomFrameRef.current = zoomFrame;
  const zoomSpringRef = useRef(0);
  const lastCanvasZoomRef = useRef<{ anchorC: number; anchorPx: number } | null>(null);
  /* 整排頁面交給原生縮放（utils/crossStage）：這裡只回答「現在長什麼樣子」 */
  const stageHostRef = useRef<any>(null), filmStopped = useRef<HTMLVideoElement[]>([]);
  const crossDockOwned = useRef(false);
  const sceneBoundsRef = useRef<(id: string) => { l: number; t: number; r: number; b: number } | null>(() => null);
  /** 可以由原生另外畫的虛線：上面沒有別的東西蓋著的空佈局（被蓋住的就畫進頁面圖裡，上下層才不會錯） */
  const stageLines = (k: number) => {
    const host = pagesContainerRef.current; if (!host) return [];
    const hr = host.getBoundingClientRect(), things = Array.from(host.querySelectorAll<HTMLElement>('[data-layout-wrapper],[data-floating-id]')).map(e => ({ z: Number(e.style.zIndex || 0), r: e.getBoundingClientRect() }));
    return Array.from(host.querySelectorAll<SVGPathElement>('[data-layout-overlay] path[data-grid-dash="3"]')).flatMap(p => {
      const own = p.closest<HTMLElement>('[data-layout-wrapper]'), m = screenCTM(p); if (!own || !m) return [];
      const z = Number(own.style.zIndex || 0), r = own.getBoundingClientRect();
      if (things.some(o => o.z > z && o.r.left < r.right && o.r.right > r.left && o.r.top < r.bottom && o.r.bottom > r.top)) return [];
      const at = (x: number, y: number) => [(m.a * x + m.c * y + m.e - hr.left) / k, (m.b * x + m.d * y + m.f - hr.top) / k], dash = (parseFloat(p.getAttribute('stroke-dasharray') || '3') || 3) * Math.hypot(m.a, m.b) / k;
      return [{ id: p.closest<HTMLElement>('[data-layout-overlay]')!.dataset.layoutOverlay!, lines: (p.getAttribute('d') || '').split('M').filter(Boolean).map(s => { const v = (s.match(/-?[\d.]+(?:e-?\d+)?/g) || []).map(Number); return [...at(v[0], v[1]), ...at(v[2], v[3]), dash]; }) }];
    });
  };
  /** 浮在上面的東西真正有顏色的範圍（含陰影、發光；整排頁面的座標） */
  const inkBox = (f: FloatingImage) => {
    const e = floatingInkOffsets(f, f.width, f.height, f.scale, f.rotation || 0), cx = f.x + f.width / 2, cy = f.y + f.height / 2, o = f as any, soft = Object.keys(o).some(key => /glow/i.test(key) && Number(o[key]) > 0), reach = shadowReach(photoShadow(o, Math.min(f.width, f.height) * f.scale));
    const a = (f.rotation || 0) * Math.PI / 180, line = f.text === undefined && !f.shape ? imgStrokePad(f) * f.scale * (Math.abs(Math.cos(a)) + Math.abs(Math.sin(a))) : 0;   // 照片的描邊畫在外面
    let box = { l: cx + e.l - line, r: cx + e.r + line, t: cy + e.t - line, b: cy + e.b + line }; if (reach) box = { l: box.l - reach, r: box.r + reach, t: box.t - reach, b: box.b + reach };
    if (soft) { const w = liftWindow({ x: cx - f.width * f.scale / 2, y: cy - f.height * f.scale / 2, w: f.width * f.scale, h: f.height * f.scale, rot: f.rotation || 0 }, 1, true); box = { l: w.x, t: w.y, r: w.x + w.w, b: w.y + w.h }; }
    return box;
  };
  /* 場景只替「真的有東西的那一塊」開畫布。不確定的（動畫、排頁面、比例過渡、玻璃要看整個底圖）回 null＝整個畫面 */
  sceneBoundsRef.current = id => {
    const f = floatingImages.find(o => o.id === id); if (!f || pagesMode || pagesVisual || vectorScene.pageMorph || motionModeRef.current || motionEaseRef.current || isBackdropMask(f.shape)) return null;
    return inkBox({ ...f, ...classicVectorDraft(id) } as FloatingImage);
  };
  /** 整組佈局交給原生移動、縮放、旋轉：跟照片同一套，只是「物件」換成整組佈局 */
  /* ── 格子裡的照片：id＝cell|佈局|第幾格 ── */
  const cellOf = (id: string) => {
    if (!id.startsWith('cell|')) return null; const [, lid, n] = id.split('|'), at = pages.findIndex(p => p.layouts.some(l => l.id === lid)), l = at < 0 ? undefined : pages[at].layouts.find(o => o.id === lid), i = Number(n);
    return l && l.images[i]?.url ? { at, l, i } : null;
  };
  /** 佈局自己的座標 → 整排頁面的座標 */
  const layoutMatrix = (at: number, l: LayoutItem, lw: number, lh: number) => new DOMMatrix().translate((at + .5) * previewW + (l.t?.x || 0), previewH / 2 + (l.t?.y || 0)).rotate(l.t?.rot || 0).scale(layoutBox(l, previewW, previewH).w * (l.t?.scale ?? 1) / lw).translate(-lw / 2, -lh / 2);
  /** 有小方塊疊在中間的佈局是另一種畫法（SVG）：同樣拆成照片、其他格子、形狀 */
  const insetPieces = (l: LayoutItem): LayoutPieces | string => {
    if (l.images.some(c => hasPhotoFx(c.fx))) return '內嵌佈局套了特效';
    const box = layoutBox(l, previewW, previewH), rects = (TEMPLATE_MAP[l.images.length]?.[l.templateIndex]?.rects ?? []).map(r => resolveLayoutRect(r, box.w, box.h, l.overlaySize)).map(r => [r.x * box.w, r.y * box.h, r.w * box.w, r.h * box.h]);
    const draw = (g: CanvasRenderingContext2D, i: number) => { const c = l.images[i], im = c?.url ? getPreviewImg(c.url) : null, [x, y, w, h] = rects[i]; if (!im?.complete || !im.naturalWidth) return false; const p = cellPhotoPlacement(w, h, c.naturalWidth || 800, c.naturalHeight || 600, c); g.save(); g.globalAlpha = (c.opacity ?? 100) / 100; g.translate(x + w / 2 + p.dx, y + h / 2 + p.dy); g.rotate(p.angle); g.scale(p.scale, p.scale); g.drawImage(im, -(c.naturalWidth || 800) / 2, -(c.naturalHeight || 600) / 2, c.naturalWidth || 800, c.naturalHeight || 600); g.restore(); return true; };
    const pieces: LayoutPieces = {
      geom: i => { const c = l.images[i], r = rects[i]; if (!c?.url || !r) return '照片還沒好'; const [x, y, w, h] = r, iw = c.naturalWidth || 800, ih = c.naturalHeight || 600, p = cellPhotoPlacement(w, h, iw, ih, c), turn = cellTurned(c.rotation), W = iw * p.scale, H = ih * p.scale;
        return { lw: box.w, lh: box.h, x: x + w / 2, y: y + h / 2, ow: w, oh: h, fw: w, fh: h, pw: (turn ? H : W) / CELL_COVER_BLEED, ph: (turn ? W : H) / CELL_COVER_BLEED, cx: x + w / 2 + p.dx, cy: y + h / 2 + p.dy, w: W, h: H, angle: p.rotation }; },
      paint: (i, side, m, W, H) => {
        const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.setTransform(m); let ok = true;
        if (side === 'object') ok = draw(g, i);
        else if (side === 'mask') { g.fillRect(...(rects[i] as [number, number, number, number])); g.globalCompositeOperation = 'destination-out'; for (const r of rects.slice(i + 1)) g.fillRect(...(r as [number, number, number, number])); }
        else rects.forEach((r, n) => { if (n === i) return; g.save(); g.beginPath(); g.rect(...(r as [number, number, number, number])); g.clip(); if (l.images[n]?.url) ok = draw(g, n) && ok; else { g.fillStyle = '#0c0c0c'; g.fill(); } g.restore(); });
        if (!ok) { c.width = c.height = 1; return null; } return c;
      },
      clear: i => { const c = l.images[i], im = c?.url ? getPreviewImg(c.url) : null; return !!im && ((c.opacity ?? 100) < 100 || im.complete && seeThrough(im)); },
      ready: () => true,
    };
    return pieces;
  };
  const piecesOf = (l: LayoutItem) => isInsetLayout(l) ? insetPieces(l) : layoutPieces.get(l.id) ?? '佈局還沒畫好';
  const cellPart = (id: string, side: 'below' | 'object' | 'above' | 'mask', x: number, y: number, w: number, h: number, d: number) => {
    const q = cellOf(id), pc = q && piecesOf(q.l); if (!q || !pc || typeof pc === 'string') return null; const g = pc.geom(q.i); if (typeof g === 'string') return null;
    const W = Math.round(w * d), H = Math.round(h * d), m = new DOMMatrix([W / w, 0, 0, H / h, -x * W / w, -y * H / h]).multiply(layoutMatrix(q.at, q.l, g.lw, g.lh)), blank = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; }, area = { x, y, width: w, height: h };
    if (side === 'object' || side === 'mask') return pc.paint(q.i, side, m, W, H);
    if (side === 'above') { const c = blank(); if (vectorScene.capture(c, area, 400000, undefined, { own: q.l.id, side })) return c; c.width = c.height = 1; return null; }
    /* 下面：平常就用畫面上那張（照片永遠蓋滿格子，底下留著舊的看不到）。
       無縫融合或照片有透明時：頁面和更下層的東西 → 這個佈局的其他格子 → 空格子的虛線 */
    if (!pc.clear(q.i)) { const c = blank(); if (vectorScene.capture(c, area, 400000, undefined, { own: q.l.id, side, self: true })) return c; c.width = c.height = 1; return null; }
    const c = blank(), others = pc.paint(q.i, 'below', m, W, H); if (!others || !vectorScene.capture(c, area, 400000, undefined, { own: q.l.id, side })) return null;
    const ctx = c.getContext('2d')!; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.drawImage(others, 0, 0); others.width = others.height = 1;
    if (q.l.images.some(o => !o.url)) { const e = blank(); if (vectorScene.capture(e, area, 400000, undefined, { only: (own, line) => !!line && own === q.l.id })) ctx.drawImage(e, 0, 0); e.width = e.height = 1; }
    return c;
  };
  const liftCell = () => {
    const base = liftLayout(); if (typeof base === 'string') return base; const id = `cell|${selectedLayoutId}|${selectedIndex}`, q = cellOf(id); if (!q) return '沒有照片';
    const pc = piecesOf(q.l); if (typeof pc === 'string') return pc; const g = pc.geom(q.i); if (typeof g === 'string') return g;
    const c = q.l.images[q.i], m = layoutMatrix(q.at, q.l, g.lw, g.lh), K = Math.hypot(m.a, m.b), at = m.transformPoint({ x: g.x, y: g.y }), o = m.transformPoint({ x: g.cx, y: g.cy }), rot = q.l.t?.rot || 0, zoom = Math.max(1, c.zoom || 1), { zoom: _z, offsetX: _x, offsetY: _y, ...rest } = c as any;
    return { ...base, id, key: JSON.stringify([id, q.l.t, { ...q.l, t: 0, images: q.l.images.map((im, i) => i === q.i ? rest : im) }, previewW, previewH, lutRevision]),
      config: { ...base.config, id, cx: o.x, cy: o.y, w: g.w * K, h: g.h * K, rot: rot + g.angle, kMin: 1 / zoom, kMax: Math.max(1, 5 / zoom), xs: [], ys: [], seamXs: [], midXs: [], midYs: [], snap: false, redraw: false,
        cell: { x: at.x, y: at.y, w: g.fw * K, h: g.fh * K, pw: g.pw * K, ph: g.ph * K, rot } } };
  };
  /* 會透出底下的東西（玻璃、馬賽克、混合模式）：移動時原生每格重新合成。沒有這種東西回 undefined，照平常分三層就好 */
  const mixes = (mine: any, above: any[]): LiftView['mix'] => {
    const one = (o: any) => isBackdropMask(o.shape) ? { glass: maskPlan(o.shape, o, (o.opacity ?? 100) / 100) } : o.text === undefined && !o.shape && photoBlend(o) ? { blend: photoBlend(o)! } : null, self = mine && one(mine), up = above.flatMap(o => { const m = one(o); return m ? [{ id: o.id as string, ...m, pose: [o.x + o.width / 2, o.y + o.height / 2, o.width * o.scale, o.height * o.scale, o.rotation || 0], wide: Object.keys(o).some(key => /glow|shadow/i.test(key) && Number(o[key]) > 0) }] : []; });
    return self || up.length ? { ...self, above: up } : undefined;
  };
  /* 欄位沒開、下面那排按鈕是原生的（在最上層）：原生畫到螢幕底；欄位開著時網頁的欄位要露出來，只畫到欄位上緣 */
  const nativeArea = (cont: Element) => crossPanel === 'none' && !crossClosing && crossDockOwned.current ? stageRect(cont) : previewRect(cont);
  /* 1/2 使用者：縮放中影片不要停住。每支影片在哪裡、跟誰疊在一起（見 utils/crossStage 的 groupFilms）；null＝有格子裡的影片，照舊先停一格 */
  const cellFilm = () => pages.some(p => p.layouts.some(l => l.images.some(c => (c as any).isVideo)));
  const stageFilms = (): FilmGroup[] | null => {
    if (cellFilm()) return null; const spots = vectorScene.films(), W = pages.length * previewW, list: Parameters<typeof groupFilms>[0] = [], above: Parameters<typeof groupFilms>[1] = [];
    for (const [z, f] of floatingImages.entries()) {
      const ink = inkBox(f), box = { x: ink.l, y: ink.t, w: ink.r - ink.l, h: ink.b - ink.t };
      if (isBackdropMask(f.shape) || f.text === undefined && !f.shape && photoBlend(f)) above.push({ z, box });
      if (!f.isVideo) continue; const at = spots.find(s => s.id === f.id); if (!at) return null;
      const a = (f.rotation || 0) * Math.PI / 180, w = f.width * f.scale, h = f.height * f.scale, bw = Math.abs(w * Math.cos(a)) + Math.abs(h * Math.sin(a)) + 2, bh = Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a)) + 2, cx = f.x + f.width / 2, cy = f.y + f.height / 2;
      const deco = box.w > bw + .5 || box.h > bh + .5;   // 有影子、光暈、描邊又半透明：要先合在一起才能疊，拆開會混兩次
      list.push({ ...at, z, mixes: !!photoBlend(f) || (f.opacity ?? 100) < 100 && deco, box: { x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh } });
    }
    return groupFilms(list, above, W, previewH);
  };
  const stageCanvas = (b: { x: number; y: number; w: number; h: number }, d: number, draw: (c: HTMLCanvasElement, r: { x: number; y: number; width: number; height: number }, skip: Set<string>, whole: (id: string, unit: DOMMatrix, W: number, H: number) => HTMLCanvasElement | null) => boolean) => {
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(b.w * d)); c.height = Math.max(1, Math.round(b.h * d));
    if (draw(c, { x: b.x, y: b.y, width: b.w, height: b.h }, new Set(stageLines(kRef.current || 1).map(v => v.id)), (id, unit, W, H) => layoutPieces.get(id)?.whole?.(unit, W, H) ?? null)) return c; c.width = c.height = 1; return null;
  };
  const liftLayout = () => {
    const cont = containerRef.current, col = pagesColRef.current, at = pages.findIndex(p => p.layouts.some(l => l.id === selectedLayoutId)), l = at < 0 ? undefined : pages[at].layouts.find(o => o.id === selectedLayoutId);
    if (!cont || !col || !l) return '沒有選中';
    if (pagesMode || pagesVisual || activeTab === 'motion' || kAnimRef.current || sheetMoving() || crossClosing || dragSettle) return '這時候不交給原生';
    if (floatingImages.some(o => o.isVideo) || pages.some(p => p.layouts.some(o => o.images.some(c => (c as any).isVideo)))) return '有影片';
    const mix = mixes(null, floatingImages.slice(l.z ?? 0));
    const D = Math.max(1, window.devicePixelRatio || 1), on = (v: number) => Math.round(v * D) / D, r = nativeArea(cont), q = col.getBoundingClientRect(), k = kRef.current || 1, n = pages.length, box = layoutBox(l, previewW, previewH), scale = l.t?.scale ?? 1;
    const { t: _t, ...rest } = l as any, others = floatingImages.map(o => { const e = floatingInkOffsets(o, o.width, o.height, o.scale, o.rotation || 0), x = o.x + o.width / 2, y = o.y + o.height / 2; return { x, y, l: x + e.l, r: x + e.r, t: y + e.t, b: y + e.b }; });
    return { id: l.id, mix, key: JSON.stringify([rest, previewW, previewH, lutRevision]), k, wide: false, box: [on(r.left), on(r.top), on(containerSize.width), on(r.height)],
      strip: [on(q.left - r.left), on(q.top - r.top), on(n * previewW * k), on(previewH * k)], seams: Array.from({ length: n - 1 }, (_, i) => (i + 1) * previewW * k), seam: Math.round(1.3 * D) / D, seamColor: shadeHex(WORKSPACE_BG, PAGE_SEAM_INK), back: WORKSPACE_BG,
      config: { id: l.id, cw: n * previewW, ch: previewH, cx: (at + .5) * previewW + (l.t?.x || 0), cy: previewH / 2 + (l.t?.y || 0), w: box.w * scale, h: box.h * scale, rot: l.t?.rot || 0, kMin: Math.min(1, MIN_LAYOUT_SCALE / scale), kMax: Math.max(1, 4 / scale), ink: [0, 0, 1, 1],
        xs: others.flatMap(o => [o.l, o.r]), ys: others.flatMap(o => [o.t, o.b]), seamXs: Array.from({ length: n - 1 }, (_, i) => (i + 1) * previewW), midXs: [...pages.map((_, i) => (i + .5) * previewW), ...others.map(o => o.x)], midYs: others.map(o => o.y),
        slop: 3 / k, snap: enableSnappingRef.current, redraw: !!document.querySelector(`[data-layout-overlay="${CSS.escape(l.id)}"] path`) } };
  };
  stageHostRef.current = {
    lift: () => {
      if (selectedLayoutId && !selectedFloatingId) return selectedIndex === null ? liftLayout() : liftCell();
      const cont = containerRef.current, col = pagesColRef.current, f = floatingImages.find(o => o.id === selectedFloatingId), at = f ? floatingImages.indexOf(f) : -1;
      if (!cont || !col || !f) return '沒有選中';
      if (pagesMode || pagesVisual || activeTab === 'motion' || kAnimRef.current || sheetMoving() || crossClosing || dragSettle || shapeSelRef.current === f.id) return '這時候不交給原生';
      if (f.isVideo || floatingImages.some(o => o.isVideo) || pages.some(p => p.layouts.some(l => l.images.some(c => (c as any).isVideo)))) return '有影片';
      const D = Math.max(1, window.devicePixelRatio || 1), on = (n: number) => Math.round(n * D) / D, r = nativeArea(cont), q = col.getBoundingClientRect(), k = kRef.current || 1, n = pages.length, ink = floatingInkOffsets(f, f.width, f.height, 1, 0);
      const { x: _x, y: _y, scale: _s, rotation: _r, ...rest } = f as any, others = floatingImages.filter(o => o.id !== f.id).map(o => { const e = floatingInkOffsets(o, o.width, o.height, o.scale, o.rotation || 0), x = o.x + o.width / 2, y = o.y + o.height / 2; return { x, y, l: x + e.l, r: x + e.r, t: y + e.t, b: y + e.b }; });
      return { id: f.id, mix: mixes(f, floatingImages.slice(at + 1)), key: JSON.stringify([rest, lutRevision]), k, wide: Object.keys(rest).some(key => /glow/i.test(key) && Number(rest[key]) > 0), box: [on(r.left), on(r.top), on(containerSize.width), on(r.height)],
        strip: [on(q.left - r.left), on(q.top - r.top), on(n * previewW * k), on(previewH * k)], seams: Array.from({ length: n - 1 }, (_, i) => (i + 1) * previewW * k), seam: Math.round(1.3 * D) / D, seamColor: shadeHex(WORKSPACE_BG, PAGE_SEAM_INK), back: WORKSPACE_BG,
        config: { id: f.id, cw: n * previewW, ch: previewH, cx: f.x + f.width / 2, cy: f.y + f.height / 2, w: f.width * f.scale, h: f.height * f.scale, rot: f.rotation || 0, kMin: floatingScaleFloor(f) / f.scale, kMax: floatingScaleCeil(f) / f.scale,
          ink: [ink.l / f.width + .5, ink.t / f.height + .5, ink.r / f.width + .5, ink.b / f.height + .5], xs: others.flatMap(o => [o.l, o.r]), ys: others.flatMap(o => [o.t, o.b]), seamXs: Array.from({ length: n - 1 }, (_, i) => (i + 1) * previewW),
          midXs: [...pages.map((_, i) => (i + .5) * previewW), ...others.map(o => o.x)], midYs: others.map(o => o.y), slop: 3 / k, snap: enableSnappingRef.current } };
    },
    painted: (id: string) => { const q = cellOf(id); return !q || (layoutPieces.get(q.l.id)?.ready() ?? true); },
    between: (own: string, a: string | null, b: string | null, x: number, y: number, w: number, h: number, d: number) => { const c = document.createElement('canvas'); c.width = Math.round(w * d); c.height = Math.round(h * d); if (vectorScene.capture(c, { x, y, width: w, height: h }, 400000, undefined, { between: [a ?? cellOf(own)?.l.id ?? own, b] })) return c; c.width = c.height = 1; return null; },
    part: (own: string, side: 'below' | 'object' | 'above' | 'mask', x: number, y: number, w: number, h: number, d: number) => {
      if (own.startsWith('cell|')) return cellPart(own, side, x, y, w, h, d); if (side === 'mask') return null; const c = document.createElement('canvas'); c.width = Math.round(w * d); c.height = Math.round(h * d); return vectorScene.capture(c, { x, y, width: w, height: h }, 400000, undefined, { own, side }) ? c : null; },
    resize: (id: string, k: number, rot: number, stretch?: Stretch) => {
      if (stretch) {
        const f = floatingImages.find(o => o.id === id); if (!f) return false; const width = stretch.w / (f.scale || 1), height = stretch.h / (f.scale || 1);
        flushSync(() => setFloatingImages(prev => prev.map(o => o.id === id ? { ...o, width, height, x: stretch.cx - width / 2, y: stretch.cy - height / 2 } : o))); return true;
      }
      const l = pages.flatMap(p => p.layouts).find(o => o.id === id); if (!l) return false;
      applyLiveLayoutDom(l, { x: l.t?.x || 0, y: l.t?.y || 0, scale: (l.t?.scale ?? 1) * k, rot }); return true;
    },
    lifted: (pinch: boolean) => { dropLiveLayoutT(); selectionDraggingRef.current = true; setSelectionDragging(true); if (pinch) setPinchFloatingId(selectedFloatingId); },
    released: () => { dropLiveLayoutT(true); selectionDraggingRef.current = false; setSelectionDragging(false); setPinchFloatingId(null); setActiveGuidelines([]); },
    dropped: (r: { mode: string; cx: number; cy: number; k: number; rot: number; w: number; h: number }, id: string) => {
      const cellAt = cellOf(id);
      if (cellAt) {
        const pc = piecesOf(cellAt.l), g = typeof pc === 'string' ? pc : pc.geom(cellAt.i); if (typeof g === 'string') return false;
        const m = layoutMatrix(cellAt.at, cellAt.l, g.lw, g.lh).inverse(), p = m.transformPoint({ x: r.cx, y: r.cy }), at = { offsetX: (p.x - g.x) / g.ow, offsetY: (p.y - g.y) / g.oh };
        flushSync(() => { setPages(prev => prev.map(q => q.layouts.some(l => l.id === cellAt.l.id) ? { ...q, layouts: q.layouts.map(l => l.id === cellAt.l.id ? { ...l, images: l.images.map((c, i) => i === cellAt.i ? { ...c, ...at, zoom: Math.max(1, Math.min(5, (c.zoom || 1) * (r.mode === 'pinch' ? r.k : 1))) } : c) } : l) } : q)); setSelectionDragging(false); });
        selectionDraggingRef.current = false; return true;
      }
      const pageAt = pages.findIndex(p => p.layouts.some(l => l.id === id)), layout = pageAt < 0 ? undefined : pages[pageAt].layouts.find(l => l.id === id);
      if (layout) {
        /* 佈局的位移是從「自己那一頁的正中央」算的 */
        const t = { ...layout.t, x: r.cx - (pageAt + .5) * previewW, y: r.cy - previewH / 2, scale: r.mode === 'corner' ? r.w / layoutBox(layout, previewW, previewH).w : (layout.t?.scale ?? 1) * r.k, rot: r.mode === 'pinch' ? r.rot : layout.t?.rot || 0 };
        layoutVisualBase.current.delete(id);
        flushSync(() => { setPages(prev => prev.map(p => p.layouts.some(l => l.id === id) ? { ...p, layouts: p.layouts.map(l => l.id === id ? { ...l, t } : l) } : p)); setSelectionDragging(false); setPinchFloatingId(null); setActiveGuidelines([]); });
        applyLiveLayoutDom({ ...layout, t }, t);   // 途中重畫時直接改過的虛線層、外框，一起對回新的大小
        selectionDraggingRef.current = false; vectorScene.flush(); return true;
      }
      const f = floatingImages.find(o => o.id === id); if (!f) return false;
      /* 拉把手：用放手時的實際大小（接手前網頁可能已經先動了一點點，不能再乘一次） */
      const width = r.mode === 'side' ? r.w / (f.scale || 1) : f.width, height = r.mode === 'side' ? r.h / (f.scale || 1) : f.height;
      let x = r.cx - width / 2, y = r.cy - height / 2, scale = r.mode === 'side' ? f.scale : r.mode === 'corner' ? r.w / f.width : f.scale * r.k;
      /* 照片跟頁面只差不到一個像素時補到剛好（跟以前同一條規則）；位置原生已經吸好了 */
      if (r.mode === 'drag') { const s = applySnapping(f.id, x, y, f.width, f.height, f.scale, undefined, f.rotation || 0); if (Math.hypot(s.snappedX - x, s.snappedY - y) < 1.5 / (kRef.current || 1)) { x = s.snappedX; y = s.snappedY; if (s.fitScale) scale = s.fitScale; } snapHoldRef.current = null; }
      flushSync(() => { setFloatingImages(prev => prev.map(o => o.id === f.id ? { ...o, x, y, width, height, scale, rotation: r.mode === 'pinch' ? r.rot : o.rotation } : o)); setSelectionDragging(false); setPinchFloatingId(null); setActiveGuidelines([]); });
      selectionDraggingRef.current = false; vectorScene.flush();
    },
    view: () => {
      const cont = containerRef.current, col = pagesColRef.current, root = gridRootRef.current, w = containerSize.width;
      if (!cont || !col || !root || w <= 0 || pagesMode || pagesVisual || activeTab === 'motion' || kAnimRef.current || sheetMoving() || crossClosing || pageDragIdx !== null || dragSettle) return null;
      const film = floatingImages.some(f => f.isVideo), films = film || pages.some(p => p.layouts.some(l => l.images.some(c => (c as any).isVideo))) ? stageFilms() : undefined;
      const r = nativeArea(cont), q = col.getBoundingClientRect(), k = kRef.current || 1, controls: Record<string, [number, number, number]> = {};
      root.querySelectorAll<HTMLElement>('[data-cross-native-page]').forEach(el => {
        const id = el.dataset.crossNativePage!, b = el.getBoundingClientRect(), i = id === 'plus' ? -1 : pages.findIndex(p => p.id === id.replace('drag:', '')); if (id !== 'plus' && i < 0) return;
        controls[id] = i < 0 ? [-1, b.left + b.width / 2 - (q.left + pages.length * previewW * k), b.top + b.height / 2 - (q.top + previewH * k / 2)]
          : [i, b.left + b.width / 2 - (q.left + (i + .5) * previewW * k), b.top + b.height / 2 - (q.top + previewH * k)];
      });
      return { ids: pages.map(p => p.id), pw: previewW, ph: previewH, l: r.left, t: r.top, w, h: r.height, k, anchorPx: w / 2,
        anchorC: (cont.scrollLeft + w / 2 - stripOffset(w, k) - stripSubpixelXRef.current * k) / k, cy: cont.getBoundingClientRect().top + (parseFloat(getComputedStyle(cont).paddingTop) || 0) + (panelShowing ? panelPageTop(previewH * k) : idlePageTop(containerSize.height, previewH * k)) + previewH * k / 2,
        film: film || films === null, films: films ?? undefined, plus: pages.length - 1 < 24, min: ZOOM_MIN, max: ZOOM_MAX, controls, lines: stageLines(k).flatMap(v => v.lines) };
    },
    pieces: () => {
      const host = pagesContainerRef.current; if (!host) return '沒有頁面';
      const k = Math.max(.0001, kRef.current || 1), hr = host.getBoundingClientRect(), things: SortThing[] = [], z = (id: string, attr: string) => Number(host.querySelector<HTMLElement>(`[${attr}="${CSS.escape(id)}"]`)?.style.zIndex || 0);
      pages.forEach((p, page) => p.layouts.forEach(l => { const r = host.querySelector<HTMLElement>(`[data-layout-wrapper][data-layout-id="${CSS.escape(l.id)}"]`)?.getBoundingClientRect(); if (!r) return;
        things.push({ id: l.id, page, z: Number(host.querySelector<HTMLElement>(`[data-layout-wrapper][data-layout-id="${CSS.escape(l.id)}"]`)!.style.zIndex || 0), mixes: false, box: { l: (r.left - hr.left) / k, r: (r.right - hr.left) / k, t: (r.top - hr.top) / k, b: (r.bottom - hr.top) / k } }); }));
      for (const f of floatingImages) {
        things.push({ id: f.id, page: pageOfFloating(f, previewW, pages.length), z: z(f.id, 'data-floating-id'), box: inkBox(f), mixes: isBackdropMask(f.shape) || !!(f as any).imgBlend && (f as any).imgBlend !== 'normal' });
      }
      if (brushStrokes.length && things.some(t => t.box.l < t.page * previewW - .3 || t.box.r > (t.page + 1) * previewW + .3)) return '有塗鴉';
      return sortPieces(things, pages.length, previewW, previewH);
    },
    /* base：頁面底色；own＝null 是整頁所有東西 */
    piece: (own: string[] | null, base: boolean, x: number, y: number, w: number, h: number, d: number) => { const c = document.createElement('canvas'), mine = new Set(own); c.width = Math.round(w * d); c.height = Math.round(h * d); return vectorScene.capture(c, { x, y, width: w, height: h }, 400000, undefined, !own ? undefined : { only: o => o ? mine.has(o) : base }) ? c : null; },
    removed: (idx: number) => crossRemoveRef.current(idx),
    sortHeld: (id: string) => { setSelectedFloatingId(null); setSelectedIndex(null); setSortHeld(id); },
    sorted: (from: number, to: number, scroll: number) => { const cont = containerRef.current; flushSync(() => { handleMovePage(from, to); setSortHeld(null); }); if (cont && scroll) cont.scrollLeft += scroll; vectorScene.flush(); },
    /* copy：抄畫面上那張（測試比對用） */
    capture: (x: number, y: number, w: number, h: number, d: number, copy = false) => { const c = document.createElement('canvas'); c.width = Math.round(w * d); c.height = Math.round(h * d); return vectorScene.capture(c, { x, y, width: w, height: h }, 400000, new Set(stageLines(kRef.current || 1).map(v => v.id)), copy || !floatingImages.some(f => f.isVideo) || cellFilm() ? undefined : { only: (_o: any, _l: any, film?: boolean) => !film }, copy ? undefined : (id, unit, W, H) => layoutPieces.get(id)?.whole?.(unit, W, H) ?? null) ? c : null; },
    busy: () => isLongPressedRef.current || !!touchDragState.current || !!floatSwapRef.current?.dragging || performance.now() - sysScrollAt.current < 180 || isPhotoInteractionBusy() || !!canvasZoomRef.current || !!zoomSpringRef.current || !!panRef.current || !!inertiaRef.current || !!wsGestureRef.current || !!kAnimRef.current || selectionDraggingRef.current,
    filmSlab: (g: FilmGroup, slot: number, d: number) => stageCanvas(g.box, d, (c, r, skip, whole) => vectorScene.captureBetweenFilms(c, r, g.films.map(f => f.id), slot, skip, whole)),
    filmShape: (f: FilmSpot, d: number) => stageCanvas(f.box, d, (c, r) => vectorScene.captureFilmShape(c, r, f.id)),
    filmScene: (g: FilmGroup, d: number) => stageCanvas(g.box, d, (c, r, skip, whole) => vectorScene.capture(c, r, 400000, skip, undefined, whole)),
    still: () => !canvasZoomRef.current && !zoomSpringRef.current,
    film: (hold: boolean) => { if (hold) { filmStopped.current = [...previewVideos.values()].filter(v => !v.paused); filmStopped.current.forEach(v => v.pause()); } else { filmStopped.current.forEach(v => { v.play().catch(() => {}); }); filmStopped.current = []; } },
    settle: (z: number) => { const cz = lastCanvasZoomRef.current; if (!cz || !webBehind.current && Math.abs(userZoomRef.current - z) < 1e-6) return; flushSync(() => { zoomFrame(z, cz, true); applyStripGeometry(z, false); setUserZoom(z); }); },
  };
  const crossStage = useMemo(() => crossStageRef.current = new CrossStage({ pieces: () => stageHostRef.current.pieces(), piece: (...a) => stageHostRef.current.piece(...a), sortHeld: id => stageHostRef.current.sortHeld(id), sorted: (...a) => stageHostRef.current.sorted(...a), lift: () => stageHostRef.current.lift(), resize: (id, k, rot, s) => stageHostRef.current.resize(id, k, rot, s), part: (...a) => stageHostRef.current.part(...a), between: (...a) => stageHostRef.current.between(...a), lifted: p => stageHostRef.current.lifted(p), released: () => stageHostRef.current.released(), dropped: (r, id) => stageHostRef.current.dropped(r, id), painted: id => stageHostRef.current.painted(id), removed: i => stageHostRef.current.removed(i), view: () => stageHostRef.current.view(), capture: (...a) => stageHostRef.current.capture(...a), busy: () => stageHostRef.current.busy(), still: () => stageHostRef.current.still(), filmSlab: (...a) => stageHostRef.current.filmSlab(...a), filmShape: (...a) => stageHostRef.current.filmShape(...a), filmScene: (...a) => stageHostRef.current.filmScene(...a), film: h => stageHostRef.current.film(h), settle: z => stageHostRef.current.settle(z) }), []);
  /* ── 切換比例、直式橫式：整排拆成一件一件交給原生一起動（utils/crossRatio、ABAICrossRide.swift）──
     順序：先請原生蓋上一張跟現在一模一樣的畫面 → 網頁在底下直接換到新比例（不播自己的動畫）→ 量新的位置、每件東西畫一張 →
     原生從舊位置走到新位置 → 網頁也畫好了才露出來。動的時候畫面完全不經過網頁。 */
  type RideRun = { nodes: CrossNode[]; t0: number; ms: number };
  const rideTok = useRef(0), rideWait = useRef<(() => void) | null>(null), rideRun = useRef<RideRun | null>(null);
  /** 現在畫面上每一件東西在哪裡；字串＝有拆不開的東西 */
  const rideLook = (): CrossLook | string => {
    const cont = containerRef.current, col = pagesColRef.current, host = pagesContainerRef.current, root = gridRootRef.current; if (!cont || !col || !host || !root) return '還沒有畫面';
    const D = Math.max(1, window.devicePixelRatio || 1), on = (v: number) => Math.round(v * D) / D, r = previewRect(cont), q = col.getBoundingClientRect(), n = pages.length, X = on(r.left), Y = on(r.top), sx = q.left - X, sy = q.top - Y, kx = q.width / (n * previewW), ky = q.height / previewH;
    const at = (x: number, y: number, w: number, h: number): [number, number, number, number] => [sx + x * kx, sy + y * ky, w * kx, h * ky], things: CrossThing[] = [], level = (attr: string, id: string) => Number(host.querySelector<HTMLElement>(`[${attr}="${CSS.escape(id)}"]`)?.style.zIndex || 0);
    for (const f of floatingImages) {
      const w = Math.max(.01, f.width * f.scale), h = Math.max(.01, f.height * f.scale), x = f.x + f.width / 2 - w / 2, y = f.y + f.height / 2 - h / 2, e = inkBox(f), pad = 1.5 / D / kx;
      things.push({ id: f.id, z: level('data-floating-id', f.id), place: at(x, y, w, h), parts: [{ id: `物:${f.id}`, place: at(x, y, w, h), ink: [(e.l - pad - x) / w, (e.t - pad - y) / h, (e.r - e.l + pad * 2) / w, (e.b - e.t + pad * 2) / h] }] });
    }
    for (const [i, p] of pages.entries()) for (const l of p.layouts) {
      const b = layoutBox(l, previewW, previewH), s = l.t?.scale ?? 1, w = b.w * s, h = b.h * s, place = at((i + .5) * previewW + (l.t?.x || 0) - w / 2, previewH / 2 + (l.t?.y || 0) - h / 2, w, h), rot = l.t?.rot || 0, parts: CrossPart[] = [], inset = isInsetLayout(l), pc = layoutPieces.get(l.id);
      const size = pc?.size?.(); if (!inset && size && (Math.abs(size[0] - w) > .5 || Math.abs(size[1] - h) > .5)) return '佈局還沒畫好';
      const spread = !inset && !l.seamless && (l.gap > 0 || l.radius > 0);
      if (!spread) { const a = rot * Math.PI / 180, W = w * Math.abs(Math.cos(a)) + h * Math.abs(Math.sin(a)), H = w * Math.abs(Math.sin(a)) + h * Math.abs(Math.cos(a)); parts.push({ id: `局:${l.id}`, place, ink: [.5 - W / w / 2, .5 - H / h / 2, W / w, H / h], seal: !rot }); }
      else {
        /* 間距、圓角不跟著佈局一起放大縮小：每一格各自一件，格子的框和裡面的照片各走各的 */
        if (!pc?.frame || !size) return '佈局還沒畫好'; const kw = place[2] / size[0], kh = place[3] / size[1], box = (x: number, y: number, W: number, H: number): [number, number, number, number] => [place[0] + x * kw, place[1] + y * kh, W * kw, H * kh];
        for (const [c, im] of l.images.entries()) {
          const fr = pc.frame(c); if (!fr) return '佈局還沒畫好'; const cell = box(fr.x, fr.y, fr.w, fr.h), radius = fr.r * kw, id = `照:${l.id}:${c}`;
          if (!im.url) { parts.push({ id, place: cell, ink: [0, 0, 1, 1], cell, radius, color: '#121212' }); continue; }
          if ((im.opacity ?? 100) < 100) return '佈局裡有半透明的照片'; const g = pc.geom(c); if (typeof g === 'string') return g;
          /* 照片可能轉了任意角度：圖照轉好的外框畫，所以整件的框用外框 */
          const a = g.angle * Math.PI / 180, W = g.w * Math.abs(Math.cos(a)) + g.h * Math.abs(Math.sin(a)), H = g.w * Math.abs(Math.sin(a)) + g.h * Math.abs(Math.cos(a)); parts.push({ id, place: box(g.cx - W / 2, g.cy - H / 2, W, H), ink: [0, 0, 1, 1], cell, radius });
        }
      }
      /* 空格的虛線（粗細不變）和加號 */
      for (const [j, node] of Array.from(host.querySelectorAll<SVGPathElement>(`[data-layout-overlay="${CSS.escape(l.id)}"] path`)).entries()) {
        const m = screenCTM(node), d = node.getAttribute('d') || ''; if (!m || !d) continue; const id = `空:${l.id}:${j}`;
        if (node.getAttribute('data-grid-dash')) {
          const lines = d.split('M').filter(Boolean).map(v => { const t = (v.match(/-?[\d.]+(?:e-?\d+)?/g) || []).map(Number), P = (x: number, y: number) => [m.a * x + m.c * y + m.e - X, m.b * x + m.d * y + m.f - Y]; return [...P(t[0], t[1]), ...P(t[2], t[3])]; });
          parts.push({ id, place, ink: [0, 0, 1, 1], lines, dash: (parseFloat(node.getAttribute('stroke-dasharray') || '3') || 3) * Math.hypot(m.a, m.b), ink2: '#FFFFFF1A' });
        } else { const v = node.getBoundingClientRect(); if (v.width && v.height) parts.push({ id: `加:${l.id}:${j}`, place: [v.left - X, v.top - Y, v.width, v.height], ink: [-.02, -.02, 1.04, 1.04] }); }
      }
      things.push({ id: l.id, z: 59 + (l.z ?? 0) * 2, place, ...(spread && rot ? { rot } : null), parts });
    }
    const controls: Record<string, [number, number]> = {}; root.querySelectorAll<HTMLElement>('[data-cross-native-page]').forEach(el => { const b = el.getBoundingClientRect(); if (b.width) controls[el.dataset.crossNativePage!] = [b.left + b.width / 2 - X, b.top + b.height / 2 - Y]; });
    return { w: on(containerSize.width), h: on(r.height), strip: [sx, sy, q.width, q.height], things, controls,
      pages: pages.map(p => { const o = pagePattern(p); return { id: p.id, color: stageHex(p.bgColor || '#ffffff'), ...(o.type === 'none' ? null : { pattern: o.type === 'stripe' ? 'fill' as const : 'width' as const, patternKey: JSON.stringify(o) }) }; }) };
  };
  /** 拆不開、或這時候不適合的原因；空字串＝可以 */
  const rideWhy = (look: CrossLook | string): string => {
    if (!crossStage.canRide || crossStage.qaWeb) return '沒有原生'; if (typeof look === 'string') return look;
    if (pagesMode || pagesVisual || activeTab === 'motion' || motionModeRef.current || crossClosing || pageDragIdx !== null || dragSettle || canvasZoomRef.current || zoomSpringRef.current || panRef.current || inertiaRef.current || selectionDraggingRef.current || inlineEditId || !draftReady || !containerMeasured) return '正在做別的事';
    if ((kAnimRef.current || sheetMoving()) && !rideRun.current) return '網頁正在動'; if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return '減少動態';
    if (floatingImages.some(f => f.isVideo) || pages.some(p => p.layouts.some(l => l.images.some(c => (c as any).isVideo)))) return '有影片';
    if (floatingImages.some(f => isBackdropMask(f.shape))) return '玻璃或馬賽克'; if (floatingImages.some(f => (f as any).imgBlend && (f as any).imgBlend !== 'normal')) return '混合模式';
    if (brushStrokes.length) return '有塗鴉'; if (pages.some(p => pagePattern(p).type === 'gingham')) return '格紋';
    if (look.pages.some(p => !/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(p.color))) return '頁面顏色';
    /* 看得到的照片加起來太大張：圖會太多，照舊由網頁畫 */
    const D = Math.max(1, window.devicePixelRatio || 1); let area = 0;
    for (const t of look.things) for (const p of t.parts) if (!p.lines && !p.color) { const c = p.cell ?? [p.place[0] + p.ink[0] * p.place[2], p.place[1] + p.ink[1] * p.place[3], p.ink[2] * p.place[2], p.ink[3] * p.place[3]]; area += Math.max(0, Math.min(look.w, c[0] + c[2]) - Math.max(0, c[0])) * Math.max(0, Math.min(look.h, c[1] + c[3]) - Math.max(0, c[1])) * D * D; }
    return area > 1.1e7 ? '東西太多' : '';
  };
  const ridePaint: CrossPaint = {
    pattern: (page, w, h, g) => { paintPattern(g, w, h, pagePattern(pages[page])); return true; },
    part: (thing, part, rect, w, h, g) => {
      const cont = containerRef.current!, col = pagesColRef.current!, D = Math.max(1, window.devicePixelRatio || 1), on = (v: number) => Math.round(v * D) / D, r = previewRect(cont), q = col.getBoundingClientRect(), kx = q.width / (pages.length * previewW), ky = q.height / previewH;
      const x = (rect[0] - (q.left - on(r.left))) / kx, y = (rect[1] - (q.top - on(r.top))) / ky, area = { x, y, width: rect[2] / kx, height: rect[3] / ky };
      if (part.id.startsWith('物:')) { if (vectorScene.paintOne(g, thing.id, area, w, h)) return true; }
      const put = (c: HTMLCanvasElement | null) => { if (!c) return false; g.drawImage(c, 0, 0); c.width = c.height = 1; return true; };
      if (part.cell) {
        const pc = layoutPieces.get(thing.id), size = pc?.size?.(), i = Number(part.id.slice(part.id.lastIndexOf(':') + 1)); if (!pc || !size) return false; const s = w / rect[2], kw = thing.place[2] / size[0], kh = thing.place[3] / size[1];
        return put(pc.paint(i, 'object', new DOMMatrix([kw * s, 0, 0, kh * s, (thing.place[0] - rect[0]) * s, (thing.place[1] - rect[1]) * s]), w, h));
      }
      const plus = part.id.startsWith('加:'), c = document.createElement('canvas'); c.width = w; c.height = h;
      return vectorScene.capture(c, area, 400000, new Set([thing.id]), { only: (own, line) => own === thing.id && !!line === plus }, (id, unit, W, H) => layoutPieces.get(id)?.whole?.(unit, W, H) ?? null) ? put(c) : false;
    },
  };
  /** 佈局的照片都用新的大小畫好了沒（畫面上的） */
  const ridePainted = () => pages.every(p => p.layouts.every(l => layoutPieces.get(l.id)?.ready() ?? true)) && !Array.from(pagesContainerRef.current?.querySelectorAll<HTMLElement>('[data-layout-photo-clip]') ?? []).some(e => e.dataset.photosReady === 'false');
  const rideHost = useRef({ look: rideLook, why: rideWhy, paint: ridePaint, painted: ridePainted }); rideHost.current = { look: rideLook, why: rideWhy, paint: ridePaint, painted: ridePainted };
  const rideNote = (o: object) => { const g = globalThis as any; (g.__abaiCrossRide ||= []).push(o); if (g.__abaiCrossRide.length > 40) g.__abaiCrossRide.shift(); };
  /** 馬上收掉（碰到畫面、離開）：網頁底下早就在新的位置 */
  const rideStop = useRef(() => {}); rideStop.current = () => {
    if (!crossStage.riding) return; rideTok.current++; const first = rideWait.current; rideWait.current = null; if (first) flushSync(first);
    crossStage.riding = false; rideRun.current = null; void crossStage.ride({ do: 'drop', id: 0 }); crossStage.dirty();
  };
  const rideGo = (change: () => void): boolean => {
    const t0 = performance.now(), a = rideLook(), why = rideWhy(a); (globalThis as any).__abaiCrossRideWhy = why; if (why || typeof a === 'string') { rideStop.current(); return false; }
    const tok = ++rideTok.current, again = !!rideRun.current, frames = async (n: number) => { while (n--) await new Promise(r => requestAnimationFrame(r)); }, alive = () => tok === rideTok.current;
    const D = Math.max(1, window.devicePixelRatio || 1), v = previewRect(containerRef.current!), stage = [Math.round(v.left * D) / D, Math.round(v.top * D) / D, a.w, a.h], seam = Math.round(1.3 * D) / D;
    crossStage.riding = true; let ran = false; const run = () => { if (!ran) { ran = true; change(); } }; rideWait.current = run;
    const quit = (reason: string) => { if (!alive()) return; rideNote({ why: reason, wait: Math.round(performance.now() - t0) }); (globalThis as any).__abaiCrossRideWhy = reason; crossStage.riding = false; rideRun.current = null; void crossStage.ride({ do: 'drop', id: tok }); crossStage.dirty(); };
    void (async () => {
      const h = await crossStage.ride({ do: 'hold', id: tok, stage, back: stageHex(WORKSPACE_BG), controls: a.controls }, 250); if (!alive()) return;
      if (!h?.ok) { rideWait.current = null; crossStage.riding = false; rideRun.current = null; keepLayoutLook(); flushSync(run); void crossStage.ride({ do: 'drop', id: tok }); rideNote({ why: h?.why ?? '沒蓋住' }); (globalThis as any).__abaiCrossRideWhy = h?.why ?? '沒蓋住'; return; }
      rideWait.current = null; flushSync(run);
      /* 網頁自己的過渡直接走到底：同一條路、同一個終點，只是不播 */
      for (let i = 0; i < 3 && kAnimRef.current; i++) { const m = kAnimRef.current; m.t0 = performance.now() - m.duration * .9999; animFrameRef.current(); if (kAnimRef.current === m) { m.t0 = performance.now() - m.duration; animFrameRef.current(); } }
      const committed = performance.now(); let b = rideHost.current.look(); while (typeof b === 'string' && performance.now() - committed < 400) { await frames(1); if (!alive()) return; b = rideHost.current.look(); }
      if (typeof b === 'string') { await frames(2); quit(b); return; }
      const past = rideRun.current, now = past ? crossNow(past.nodes, 1 - Math.pow(1 - Math.min(1, (performance.now() - past.t0) / past.ms), 3)) : undefined;
      const plan = planCross(a, b, { dpr: D, seam, seamColor: stageHex(shadeHex(WORKSPACE_BG, PAGE_SEAM_INK)), now, paint: rideHost.current.paint }); if (typeof plan === 'string') { quit(plan); return; }
      const sheet = plan.sprites.length ? packCross(plan.sprites, (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }) : null; if (typeof sheet === 'string') { quit(sheet); return; }
      (globalThis as any).__abaiCrossRidePeek?.({ plan, sheet, a, b, stage });   // 只給比對測試看
      const drawn = performance.now(); let file: object = {};
      if (sheet) { const { canvasRawOffMain } = await import('../utils/nativeCollageLayer'), { blobToNativeFile } = await import('../utils/nativeImage'), sw = sheet.canvas.width, sh = sheet.canvas.height, blob = await canvasRawOffMain(sheet.canvas).finally(() => { sheet.canvas.width = sheet.canvas.height = 1; }); file = { sheet: await blobToNativeFile(blob, 'raw'), sw, sh, at: sheet.at }; if (!alive()) return; }
      const r = await crossStage.ride({ do: 'go', id: tok, stage, back: stageHex(WORKSPACE_BG), nodes: plan.nodes, controls: plan.controls, ms: CROSS_RIDE_MS, curve: CROSS_RIDE_CURVE, ...file }, 900); if (!alive()) return; if (!r?.ok) { quit(r?.why ?? '原生沒接'); return; }
      const began = performance.now(); rideRun.current = { nodes: plan.nodes, t0: began - Math.max(0, CROSS_RIDE_MS - r.ms), ms: CROSS_RIDE_MS };
      const lim = began + 2000; await frames(2); while (alive() && performance.now() < lim && !rideHost.current.painted()) await frames(1); await frames(2); if (!alive()) return;
      await crossStage.ride({ do: 'drop', id: tok, after: true }, 1500); if (!alive()) return;
      rideNote({ by: '原生', start: Math.round(began - t0), change: Math.round(committed - t0), paint: Math.round(drawn - committed), send: Math.round(began - drawn), nodes: r.layers, wait: Math.round(performance.now() - t0), again });
      crossStage.riding = false; rideRun.current = null; crossStage.dirty();
    })().catch(e => { if (!alive()) return; rideWait.current = null; if (!ran) flushSync(run); quit(String(e?.message ?? e)); });
    return true;
  };
  rideRef.current = { go: rideGo, settle: () => { const first = rideWait.current; if (first) { rideWait.current = null; flushSync(first); } } };
  /* 手指碰到畫面：馬上露出真正的畫面，手勢照平常走（按比例按鈕不算） */
  useEffect(() => {
    const touch = (e: Event) => { if (e.target instanceof Node && containerRef.current?.contains(e.target)) rideStop.current(); };
    window.addEventListener('touchstart', touch, { capture: true, passive: true }); window.addEventListener('pointerdown', touch, true);
    return () => { window.removeEventListener('touchstart', touch, true); window.removeEventListener('pointerdown', touch, true); rideTok.current++; if (crossStageRef.current?.riding) { crossStageRef.current.riding = false; void crossStageRef.current.ride({ do: 'drop', id: 0 }); } };
  }, []);
  useEffect(() => crossStage.start(), [crossStage]);
  /* 內容變了、只是看的方式變了分開記：縮放、點選之後手上的圖還能用，馬上再縮放一樣由原生接 */
  useEffect(() => { crossStage.dirty(); }, [crossStage, pages, floatingImages, brushStrokes, previewW, previewH, lutRevision, pagesVisual, touchDraggedIndex, floatDragSrc]);
  useEffect(() => { crossStage.dirty(260, true); }, [crossStage, userZoom, activeTab, crossPanel, crossClosing, selectedFloatingId, selectedLayoutId, selectedIndex, activePageIndex, containerSize.width, containerSize.height]);
  const handleWorkspaceTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    // 長按拖曳圖片時，任何捲頁 / 物件位移都不該發生
    if (isLongPressedRef.current || touchDragState.current || floatSwapRef.current?.dragging) {
      panRef.current = null;
      wsGestureRef.current = null;
      return;
    }

    /* 畫布縮放放在最前面：它在跑的時候，捲頁與物件手勢一律不處理 */
    const cz = canvasZoomRef.current;
    if (cz) {
      panRef.current = null;
      /* 放開任何一根手指就結束這次縮放並提交 —— 留著等 touchend 的話，
         剩下那根手指接著滑會變成「一邊縮放一邊捲頁」，正是要避免的情況。 */
      if (e.touches.length < 2) {
        /* 第一根手指先離開時先維持最後一幀，不要提早提交 state。
           iOS 會在「還有一根手指按著」時重算 scrollLeft，造成鬆手瞬間跑位；
           等兩根都離開後由 touchend 一次完成收尾。 */
        return;
      }
      const d = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY,
      ) || 1;
      /* 第十四輪：超出 0.4～3 倍不再硬卡住，有彈性（越拉越緊），放手彈簧回位 */
      const rawZ = rubberZoom(cz.baseZoom * (d / cz.startDist));
      // 觸控距離會在相鄰事件間抖動零點幾個像素；直接把每一筆噪聲寫入 zoom
      // 會讓整張預覽反覆放大縮小。輕量低通只濾掉這種高頻抖動，手勢方向與範圍不變。
      // 慢慢縮放時也要連續。這裡設死區的話，門檻以下的移動會累積起來，然後整個畫布突然跳一下
      const z = cz.lastZoom + (rawZ - cz.lastZoom) * 0.72;
      cz.lastZoom = z;
      zoomFrame(z, cz);
      return;
    }
    const g = wsGestureRef.current;
    if (g) {
      if ((g as any).native) return;   // 原生正在移動這個物件（ABAICrossStage），放手才寫回來
      const twoFinger = e.touches.length >= 2;
      if (g.mode === 'pinch' && twoFinger) {
        const d = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
        const angleNow = Math.atan2(
          e.touches[1].clientY - e.touches[0].clientY,
          e.touches[1].clientX - e.touches[0].clientX
        ) * 180 / Math.PI;
        const angleTravel = ((angleNow - g.startAngle + 180) % 360 + 360) % 360 - 180;
        /* 跟創意拼圖相同：第二指落下後的感測雜訊不算縮放。未超過 2px／2°
           之前倍率嚴格維持 1，連工具列、快照與選中框都不切換。 */
        if (!g.gestureStarted) {
          if (Math.abs(d - g.startDist) < 2 && Math.abs(angleTravel) < 2) return;
          g.gestureStarted = true;
          if (g.kind === 'floating') setPinchFloatingId(g.floatingId);
        }
        const k = d / g.startDist;
        if (g.kind === 'floating') {
          const target = floatingImages.find(img => img.id === g.floatingId);
          /* 進到「選中形狀」時，兩指捏的是**圖片在形狀裡的大小** ——
             物件本身的大小與角度都不動。縮回 1 倍以下沒意義（圖就蓋不滿形狀），
             所以下限是 1；倍率變小時位移要跟著夾回去，不然會露出空隙。 */
          if (target && shapeSelRef.current === target.id && isImgShaped((target as any).imgShape)) {
            const nz = clampImgZoom((g.baseShapeZoom || 1) * k);
            // 以形狀的中心為基準放大：位移要跟著倍率等比走，中心底下那一點才不會跑掉
            const n = zoomAboutShapeCenter(
              target.width, target.height, g.baseShapeZoom || 1, nz, g.baseShapeX, g.baseShapeY);
            queueInteraction(() => setFloatingImages(prev => prev.map(img => img.id === g.floatingId
              ? { ...img, imgShapeZoom: nz, imgShapeX: n.x, imgShapeY: n.y } : img)));
            return;
          }
          const { rotation: rot, straight } = pinchRotation(g.baseRotation, angleTravel);
          /* 雙指縮放時也要吸附畫布邊界並顯示輔助線 —— 不能只有拖曳和拉四角
             才有，捏合完全沒有，很難把圖縮到剛好貼齊畫布。
             中心點在捏合時不動，所以只有「四個邊界」會隨倍率移動：把倍率解成
             「這條邊剛好落在畫布邊界上」的值，最近的那一個在門檻內就吸附過去。 */
          const targetScaleFloor = floatingScaleFloor(target);
          const rawScale = Math.max(targetScaleFloor, Math.min(floatingScaleCeil(target), g.baseScale * k));
          let ns = pinchScale(rawScale, g.lastScale, g.baseScale);
          g.lastScale = ns;
          const rasterSeamBleed = 0;
          /* 圖片、圖形、符號、文字共用完全相同的邊緣倍率吸附。舊版刻意把
             向量物件排除，卻仍然替它們畫對齊線，於是看得到藍線但手指沒有
             真正吸住，鬆手位置也像差了一格。現在候選倍率、4px 進入門檻、
             7px 離開遲滯與固定中心都只走這一條路。 */
          const snapping = snapNow();
          if (!snapping) g.snapScale = undefined;
          if (target && snapping) {
            /* 門檻統一用螢幕像素。這裡不能把內容座標當成螢幕像素；預覽縮放後
               會提早／延後吸附。現在無論畫布倍率多少，都是離邊緣 4px 才鎖定。 */
            const previewK = Math.max(.0001, kRef.current || 1);
            const SNAP_IN = 4, SNAP_OUT = 7;
            const cx = target.x + target.width / 2;
            const cy = target.y + target.height / 2;
            let best = Infinity, bestScale = ns, bestExtent = 0;
            // 倍率吸附也要用轉過的外框，不然轉 90 度之後貼齊的位置會差半個身子
            const ext = rotExtent(target.width, target.height, rot);
            getAllPageRects().forEach(pr => {
              const cands: { scale: number; extent: number }[] = [];
              if (ext.bw > 1) {
                const coverLeft = pr.left - (rasterSeamBleed && pr.pageIdx > 0 ? rasterSeamBleed : 0);
                const coverRight = pr.right + (rasterSeamBleed && pr.pageIdx < pages.length - 1 ? rasterSeamBleed : 0);
                cands.push({ scale: (2 * (cx - coverLeft)) / ext.bw, extent: ext.bw });
                cands.push({ scale: (2 * (coverRight - cx)) / ext.bw, extent: ext.bw });
              }
              if (ext.bh > 1) {
                cands.push({ scale: (2 * (cy - pr.top)) / ext.bh, extent: ext.bh });
                cands.push({ scale: (2 * (pr.bottom - cy)) / ext.bh, extent: ext.bh });
              }
              cands.forEach(({ scale: cand, extent }) => {
                if (!(cand >= targetScaleFloor)) return;
                // 換算成「畫面上差幾個像素」再比門檻，倍率本身的差沒有意義
                const px = Math.abs(cand - ns) * extent / 2 * previewK;
                if (px < SNAP_IN && px < best) { best = px; bestScale = cand; bestExtent = extent; }
              });
            });
            /* 吸住後使用較寬的離開門檻。沒有遲滯時，手指的微小雜訊會讓倍率
               在 raw/snap 兩個值之間逐幀切換，視覺上就是圖形與符號抖動。 */
            if (g.snapScale !== undefined) {
              const px = Math.abs(ns - g.snapScale) * (g.snapExtent ?? Math.max(ext.bw, ext.bh)) / 2 * previewK;
              if (px <= SNAP_OUT) ns = g.snapScale;
              else g.snapScale = undefined;
            }
            if (g.snapScale === undefined && best < SNAP_IN) {
              g.snapScale = bestScale;
              g.snapExtent = bestExtent;
              ns = bestScale;
            }
            // 記錄實際吸附後的倍率。
            g.lastScale = ns;
          }
          let nextGuidelines: AlignmentGuideline[] | null = null;
          if (target && snapping) {
            // 同樣只畫「邊」的線：捏合時中心不動，中線會整趟亮著（見 scaleLayoutSnapped）
            const pageLines = pageGuidelinesAt(
              target.x, target.y, target.width, target.height, ns, true, rot, rasterSeamBleed,
            );
            nextGuidelines = dedupeGuidelines(straight
              ? [
                  { type: 'vertical', coord: target.x + target.width / 2 },
                  { type: 'horizontal', coord: target.y + target.height / 2 },
                  ...pageLines,
                ]
              : pageLines, target.x + target.width / 2);
          }
          const finalNs = Math.max(targetScaleFloor, ns), finalRot = rot;
          queueInteraction(() => {
            setFloatingImages(prev => prev.map(img =>
              img.id === g.floatingId
                ? { ...img, scale: finalNs, rotation: finalRot }
                : img
            ));
            if (nextGuidelines) setActiveGuidelines(nextGuidelines);
          });
        } else if (g.kind === 'layout') {
          scaleLayoutSnapped(g.baseScale * k, wsGestureLayoutIdRef.current);
          // Returning through the dead zone must restore the starting angle.
          if (Math.abs(angleTravel) > 8 || g.rotOn) {
            g.rotOn = true;
            const { rotation: rot } = pinchRotation(g.baseLayoutRot, angleTravel);
            patchLayoutT({ rot }, wsGestureLayoutIdRef.current);
          }
        } else if (g.kind === 'cell' && g.cellIdx >= 0) {
          applyCellZoom(g.cellIdx, Math.max(1.0, Math.min(5.0, g.baseZoom * k)));
        }
      } else if (g.mode === 'drag' && e.touches.length === 1) {
        const firstDragFrame = !selectionDraggingRef.current;
        if (firstDragFrame) {
          selectionDraggingRef.current = true;
          setSelectionDragging(true);
        }
        // 手指是螢幕像素、物件座標是內容單位：除以畫布倍率，
        // 縮小預覽時拖東西才不會變得又慢又不跟手
        const kd = kRef.current || 1;
        const dx = (e.touches[0].clientX - g.startX) / kd;
        const dy = (e.touches[0].clientY - g.startY) / kd;
        if (g.kind === 'floating') {
          const selectedImg = floatingImages.find(img => img.id === g.floatingId);
          /* 「形狀」那一頁開著、這張圖有形狀、而且手指是從圖案裡面按下去的：
             拖曳是在挪動「圖片在形狀裡的位置」，不是搬動圖片本身。
             從形狀外面按下去、或關掉那一頁，都還是原本的搬移。 */
          /* 「形狀」那一頁開著、而且這張圖有形狀 → 單指拖曳一律是在挪動
             「圖片在形狀裡的位置」，不管手指是從形狀裡面還是外面按下去的。
             要搬動圖層就退出這一頁（點一下形狀外面）。 */
          if (selectedImg && shapeSelRef.current === selectedImg.id
              && isImgShaped((selectedImg as any).imgShape)) {
            /* 可以拖的範圍就是「圖比框大出來的那一圈」，除以它換算成 -1~1。
               圖片轉過角度的話，手指的方向也要跟著轉回去，不然會歪著跑。 */
            const rot = ((selectedImg.rotation || 0) * Math.PI) / 180;
            const lx = dx * Math.cos(-rot) - dy * Math.sin(-rot);
            const ly = dx * Math.sin(-rot) + dy * Math.cos(-rot);
            const sc = selectedImg.scale || 1;
            /* 可以拖的範圍＝圖片蓋過那個正方形之後多出來的部分（乘上物件本身的縮放，
               因為手指的位移已經換算成內容單位了）。倍率 1 時橫的照片本來就左右有得拖。 */
            const pan = imgShapePan(selectedImg.width, selectedImg.height, (selectedImg as any).imgShapeZoom);
            const rx = pan.rx * sc, ry = pan.ry * sc;
            const cl = (v: number) => Math.max(-1, Math.min(1, v));
            const px = rx > 0.5 ? cl((g.baseShapeX || 0) + lx / rx) : (g.baseShapeX || 0);
            const py = ry > 0.5 ? cl((g.baseShapeY || 0) + ly / ry) : (g.baseShapeY || 0);
            queueInteraction(() => setFloatingImages(prev => prev.map(img =>
              img.id === g.floatingId ? { ...img, imgShapeX: px, imgShapeY: py } : img)));
            if (firstDragFrame) flushInteractionNow();
            return;
          }
          if (selectedImg) {
            const { snappedX, snappedY, fitScale, guidelines } = applySnapping(
              selectedImg.id, g.baseX + dx, g.baseY + dy,
              selectedImg.width, selectedImg.height, selectedImg.scale,
              undefined, selectedImg.rotation || 0,
            );
            /* 圖片碰到圖形時只是不觸發任何交換／套用效果，不能把位置鎖在
               上一幀。舊的碰撞阻擋會讓圖片一碰到圖形便像撞牆卡死；現在圖片
               始終跟隨手指穿過，圖形本身完全不回應。 */
            queueInteraction(() => {
              setActiveGuidelines(guidelines);
              setFloatingImages(prev => prev.map(img =>
                img.id === g.floatingId ? { ...img, x: snappedX, y: snappedY, ...(fitScale ? { scale: fitScale } : {}) } : img
              ));
            });
            if (firstDragFrame) flushInteractionNow();
          }
        } else if (g.kind === 'layout') {
          moveLayoutTo(g.baseX + dx, g.baseY + dy);
        } else if (g.kind === 'cell' && g.cellIdx >= 0) {
          applyCellPan(g.cellIdx, g.baseOffsetX, g.baseOffsetY, dx, dy);
        }
      }
      return;
    }

    const p = panRef.current;
    const el = containerRef.current;
    if (!p || !el || e.touches.length !== 1) return;
    const x = e.touches[0].clientX;
    const now = performance.now();
    const dt = Math.max(1, now - p.lastT);
    // 捲動方向與手指相反；速度單位為 px/ms（捲動座標）
    p.v = (p.lastX - x) / dt;
    p.lastX = x;
    p.lastT = now;
    // 到頭到尾就重新抓一次起點。不然手指還可以繼續往外滑幾百 px（scrollLeft
    // 被夾住、畫面不動），回頭時要先把那幾百 px 滑回來畫面才開始動，
    // 手感就是「滑到最邊邊卡住又彈不回來」。
    const max = Math.max(0, el.scrollWidth - el.clientWidth);
    let target = p.startScroll - (x - p.startX);
    if (target < 0) { target = 0; p.startX = x; p.startScroll = 0; }
    else if (target > max) { target = max; p.startX = x; p.startScroll = max; }
    if(Math.abs(el.scrollLeft-target)>.5){crossSheetIdleAnchorRef.current=null;crossReturnScrollRef.current=null;}
    el.scrollLeft = target;
    // 手指真的把頁面帶動了：這一次手勢從此只能是捲頁
    panMovedRef.current = true;
    // 頁面是 scrollLeft 帶著走的，按鈕是 transform：同一帧寫完才不會慢半拍
    positionPageCtls();
  };

  const handleWorkspaceTouchEnd = (e?: React.TouchEvent<HTMLDivElement>) => {
    /* 系統開始捲動時會取消網頁這邊的觸控：從這裡知道是手指在滑，不是程式自己捲的 */
    if (e?.type === 'touchcancel' && sysScrollRef.current && !canvasZoomRef.current) { sysPanRef.current = true; crossSheetIdleAnchorRef.current = null; crossReturnScrollRef.current = null; workspacePointerDown.current = null; }
    // 雙指縮放必須等最後一根手指也離開才收尾，避免中途重排造成畫面跳動。
    if (canvasZoomRef.current && e && e.touches.length > 0) return;
    const endingObjectGesture = !!wsGestureRef.current;
    /* 最後一筆幾何與操作框在同一次同步提交中完成。若讓 React 分成兩次畫，
       第一幀會是「物件已到終點、框仍隱藏」，下一幀框才回來；更糟的是舊的
       PNG 管線會趁這一格切圖。同步提交後鬆手當幀就以同一座標恢復外框。 */
    flushSync(() => {
      flushInteractionNow();
      setSelectionDragging(false);
      setPinchFloatingId(null);
      if (endingObjectGesture) {
        setActiveGuidelines([]);
      }
    });
    if (!e || e.touches.length === 0) wsTouchTargetRef.current = null;
    selectionDraggingRef.current = false;
    // 手指全部離開了，下一次手勢才能重新決定是捲頁還是縮放
    panMovedRef.current = false;
    /* 畫布縮放收尾：把手勢期間直接寫進 DOM 的倍率同步回 state。
       此時 kRef 已經等於目標值，所以上面那支縮放動畫的 layout effect
       會判定「沒有變化」直接跳過，不會再補一段動畫。 */
    if (canvasZoomRef.current) {
      const cz = canvasZoomRef.current;
      canvasZoomRef.current = null;
      panRef.current = null;
      const z0 = userZoomRef.current, zf = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z0));
      const commit = () => { zoomSpringRef.current = 0; if (webBehind.current) zoomFrame(userZoomRef.current, cz, true); setPreviewGesture(false); applyStripGeometry(userZoomRef.current, false); setUserZoom(userZoomRef.current); };
      if (Math.abs(zf - z0) < 1e-4) { commit(); return; }
      if (z0 < ZOOM_MIN - 1e-4) haptic('pageZoomRebound');
      /* 放手時超出範圍：彈簧回到範圍內（以預覽中央為錨點，跟捏合同一條式子），回完才正式提交 */
      const t0 = performance.now(); const g = globalThis as any; g.__abaiGridSprings = (g.__abaiGridSprings || 0) + 1;
      const step = () => { const u = Math.min(1, (performance.now() - t0) / 320), e = 1 - Math.pow(1 - u, 3);
        zoomFrame(z0 + (zf - z0) * e, cz); if (u < 1) zoomSpringRef.current = requestAnimationFrame(step); else commit(); };
      zoomSpringRef.current = requestAnimationFrame(step);
      return;
    }
    if (wsGestureRef.current) {
      wsGestureRef.current = null;
      return;
    }
    const p = panRef.current;
    panRef.current = null;
    const el = containerRef.current;
    if (!p || !el) return;
    // 慣性滑行，讓手感接近原生捲動
    let v = Math.max(-4, Math.min(4, p.v));
    if (Math.abs(v) < 0.05) return;
    let last = performance.now();
    const step = () => {
      const now = performance.now();
      const dt = Math.min(32, now - last);
      last = now;
      el.scrollLeft += v * dt;
      positionPageCtls();
      v *= Math.pow(0.95, dt / 16);
      if (Math.abs(v) < 0.02 || el.scrollLeft <= 0 || el.scrollLeft >= el.scrollWidth - el.clientWidth) {
        inertiaRef.current = null;
        return;
      }
      inertiaRef.current = requestAnimationFrame(step);
    };
    inertiaRef.current = requestAnimationFrame(step);
  };

  /* React 的 onTouchEnd 在 Safari 重建合成層的同一幀偶爾收不到。用 window 捕獲
     最後一根手指離開的事件，並延後到本輪事件結束後檢查；正常收尾已執行時這
     是無操作，漏掉時則統一清掉所有會隱藏外框／藥丸的旗標與手勢引用。 */
  useEffect(() => {
    let timer = 0;
    const restoreChrome = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        flushInteractionNow();
        setSelectionDragging(false);
        selectionDraggingRef.current = false;
        setPinchFloatingId(null);
        setActiveGuidelines([]);
        wsGestureRef.current = null;
        layoutGestureRef.current = null;
        layoutGestureIdRef.current = null;
        wsGestureLayoutIdRef.current = null;
        layoutCornerRef.current = null;
        pointerState.current.isDraggingContent = false;
        pointerState.current.pointerId = -1;
        panRef.current = null;
        panMovedRef.current = false;
        if (canvasZoomRef.current) {
          const cz = canvasZoomRef.current; canvasZoomRef.current = null;
          if (webBehind.current) zoomFrameRef.current(userZoomRef.current, cz, true);
          setPreviewGesture(false);
          applyStripGeometry(userZoomRef.current, false);
          setUserZoom(userZoomRef.current);
        }
      }, 0);
    };
    const finishTouch = (e: TouchEvent) => { if (e.touches.length === 0) restoreChrome(); };
    const finishVisibility = () => { if (document.visibilityState !== 'visible') restoreChrome(); };
    /* Pointer Events 與 Touch Events 在不同 iOS／WebView 版本不一定同時送達。
       記錄仍按著的 pointer，最後一根離開時才恢復，避免雙指縮放先放開一根就閃框。 */
    const activePointers = new Set<number>();
    const pointerDown = (e: PointerEvent) => { activePointers.add(e.pointerId); };
    const pointerFinish = (e: PointerEvent) => {
      activePointers.delete(e.pointerId);
      if (activePointers.size === 0) restoreChrome();
    };
    window.addEventListener('pointerdown', pointerDown, true);
    window.addEventListener('pointerup', pointerFinish, true);
    window.addEventListener('pointercancel', pointerFinish, true);
    window.addEventListener('touchend', finishTouch, true);
    window.addEventListener('touchcancel', finishTouch, true);
    window.addEventListener('blur', restoreChrome);
    window.addEventListener('pagehide', restoreChrome);
    document.addEventListener('visibilitychange', finishVisibility);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', pointerDown, true);
      window.removeEventListener('pointerup', pointerFinish, true);
      window.removeEventListener('pointercancel', pointerFinish, true);
      window.removeEventListener('touchend', finishTouch, true);
      window.removeEventListener('touchcancel', finishTouch, true);
      window.removeEventListener('blur', restoreChrome);
      window.removeEventListener('pagehide', restoreChrome);
      document.removeEventListener('visibilitychange', finishVisibility);
    };
  }, [applyStripGeometry, flushInteractionNow]);

  const handleDeleteLayout = () => {
    setPages(prev => prev.map(p => p.layouts.some(l => l.id === selectedLayoutId)
      ? { ...p, layouts: p.layouts.filter(l => l.id !== selectedLayoutId) }
      : p));
    setSelectedLayoutId(null);
    setSelectedIndex(null);
  };

  const handleRotateImage = (index: number) => {
    setImages(prev => prev.map((img, idx) => {
      if (idx !== index) return img;
      return { ...img, rotation: (img.rotation + 90) % 360 };
    }));
  };

  const handleSwapLeft = (index: number) => {
    if (index === 0) return;
    setImages(prev => {
      const next = [...prev];
      const tmp = next[index];
      next[index] = next[index - 1];
      next[index - 1] = tmp;
      return next;
    });
    setSelectedIndex(index - 1);
  };

  const handleSwapRight = (index: number) => {
    if (index === images.length - 1) return;
    setImages(prev => {
      const next = [...prev];
      const tmp = next[index];
      next[index] = next[index + 1];
      next[index + 1] = tmp;
      return next;
    });
    setSelectedIndex(index + 1);
  };

  const currentTemplates = TEMPLATE_MAP[images.length] || [];
  const activeTemplate = currentTemplates[templateIndex] || currentTemplates[0] || { name: '預設', rects: [] };

  const allTemplatesFlattened: { count: number, idx: number, tmpl: any, isCurrentCount: boolean }[] = [];
  const C = layoutSortBase;
  const availableCounts = [2, 3, 1, 4, 5, 6, 7, 8, 9, 10].filter(c => c !== 1 || allowSingleLayout);
  
  const orderedCounts = availableCounts;

  orderedCounts.forEach(count => {
    if (TEMPLATE_MAP[count]) {
      TEMPLATE_MAP[count].forEach((tmpl, idx) => {
        allTemplatesFlattened.push({ count, idx, tmpl, isCurrentCount: count === images.length });
      });
    }
  });

  /**
   * 匯出影片圖層時用的來源：直接拿預覽在播的那個 video 元素，
   * 所以存出來的就是畫面上看到的那一格。
   */
  const loadExportVideo = (url: string) => new Promise<HTMLVideoElement | null>((resolve) => {
    const v = getPreviewVideo(url);
    if (v.readyState >= 2) return resolve(v);
    const on = () => { v.removeEventListener('loadeddata', on); resolve(v.readyState >= 2 ? v : null); };
    v.addEventListener('loadeddata', on);
    setTimeout(on, 3000);
  });

  /**
   * 匯出時把文字圖層畫上去。字級、字距、行高、換行規則都跟預覽同一套，
   * 位置才會落在一樣的地方。
   */
  const drawTextLayer = async (
    ctx: CanvasRenderingContext2D,
    fImg: FloatingImage,
    scaleFactor: number,
    motionFrame?: ObjectMotionFrame | null,
  ) => {
    const family = fImg.fontFamily || DEFAULT_FONT;
    await waitForFont(family, fImg.bold ? 700 : 400, !!fImg.italic, fImg.text || '');

    const adjustedX = fImg.x;
    const fw = fImg.width * scaleFactor;
    const fh = fImg.height * scaleFactor;
    const cx = adjustedX * scaleFactor + fw / 2;
    const cy = fImg.y * scaleFactor + fh / 2;
    const size = (fImg.fontSize || 40) * scaleFactor * fImg.scale;
    const spacing = (fImg.letterSpacing || 0) * scaleFactor * fImg.scale;
    ctx.save();
    ctx.globalAlpha *= (fImg.opacity ?? 100) / 100;
    ctx.translate(cx, cy);
    ctx.rotate((fImg.rotation * Math.PI) / 180);
    ctx.font = `${fImg.italic ? 'italic ' : ''}${fImg.bold ? 700 : 400} ${size}px ${fontStack(family)}`; primeCanvasFont(ctx.font);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    (ctx as any).letterSpacing = `${spacing}px`;

    // 與預覽相同的斷行：只在使用者自己按的換行處斷，不再依寬度自動換行
    const lines: string[] = (fImg.text || '').split('\n');
    const lineH = size * (fImg.lineHeight ?? TEXT_LINE_HEIGHT);
    const startY = -((lines.length - 1) * lineH) / 2;

    const symInk = fImg.sym ? measureSymbolInk(fImg.text || fImg.sym, family) : null;
    const symDx = symInk ? -symInk.cx * size : 0;
    const symDy = symInk ? -symInk.cy * size : 0;
    const unitMotion = fImg.sym && lines.length === 1 && motionFrame
      && (motionFrame.seq !== undefined || (fImg.mo?.idle === 'symbol-breathe2' && motionFrame.idleT !== undefined));
    const drawAnimated = (stroke = false) => {
      if (!unitMotion) {
        lines.forEach((ln, i) => stroke
          ? ctx.strokeText(ln, symDx, startY + i * lineH + symDy)
          : ctx.fillText(ln, symDx, startY + i * lineH + symDy));
        return;
      }
      const raster = rasterizeSymbolAnimationLayers(
        fImg.text || '', family, size, stroke ? 'stroke' : 'fill',
        stroke ? (fImg.strokeColor || '#000000') : (fImg.color || '#FFFFFF'),
        stroke ? (fImg.strokeWidth || 0) * 2 * scaleFactor * fImg.scale : 0,
        Math.max(2, Math.min(5, window.devicePixelRatio || 1)),
      );
      // 字型還沒載入好時沒有貼圖：照一般文字畫（不要消失）
      if (!raster) { lines.forEach((ln, i) => stroke ? ctx.strokeText(ln, symDx, startY + i * lineH + symDy) : ctx.fillText(ln, symDx, startY + i * lineH + symDy)); return; }
      const count = raster.layers.length;
      const bubbleSpan = 1 + Math.max(0, count - 1) * .2;
      raster.layers.forEach((layer, index) => {
        const q = motionFrame?.seq === undefined ? 1
          : Math.max(0, Math.min(1, motionFrame.seq * bubbleSpan - index * .2));
        if (motionFrame?.seq !== undefined && q <= .001) return;
        const c1 = 1.70158, c3 = c1 + 1, z = q - 1;
        const popScale = 1 + c3 * z * z * z + c1 * z * z;
        const unitScale = fImg.mo?.idle === 'symbol-breathe2' && motionFrame?.idleT !== undefined
          ? 1 + (symbolBreatheScale(index, motionFrame.idleT, fImg.mo.amp, fImg.mo.speed) - 1)
              * (motionFrame.waveMix ?? 1)
          : popScale;
        ctx.save();
        if (motionFrame?.seq !== undefined) ctx.globalAlpha *= Math.min(1, q * 3);
        ctx.translate(symDx + layer.pivotX, symDy + layer.pivotY);
        ctx.scale(unitScale, unitScale);
        ctx.drawImage(layer.canvas, layer.x - layer.pivotX, layer.y - layer.pivotY, layer.w, layer.h);
        ctx.restore();
      });
    };
    // 排列、底線、多行：跟預覽同一份段落
    const textLayout = !fImg.sym ? layoutText(ctx, fImg, fImg.text || '', size, lineH, spacing) : null;
    const drawAnimatedPlain = drawAnimated;
    const drawAnimatedL = (stroke = false) => textLayout && !unitMotion ? drawTextRuns(ctx, textLayout, stroke) : drawAnimatedPlain(stroke);
    const drawLines = () => drawAnimatedL(false);
    if (!fImg.sym) {
      paintTextBg(ctx, fImg, fw * fImg.scale, fh * fImg.scale);
      if (!fImg.vertical) ctx.translate(textInkShiftX(ctx, fImg.text || '', textLayout && !unitMotion ? spacing / 2 : 0, fImg as any), textInkShift(ctx, fImg.text || '', lineH));
      ctx.fillStyle = fImg.color || '#FFFFFF';
      paintTextShadow(ctx, fImg, size, drawLines);
      const u = scaleFactor * fImg.scale;
      paintTextDepth(ctx, fImg, size, u, drawLines, () => drawAnimatedL(true));
      paintOuterStroke(ctx, fImg, u, () => drawAnimatedL(true));
    }
    if (fImg.glow) {
      ctx.shadowColor = fImg.glowColor || '#FFFFFF';
      ctx.fillStyle = fImg.color || '#FFFFFF';
      /* 只用填色的字形投影，完全不碰描邊 —— 跟預覽的發光層一樣。
         這裡如果先 strokeText，光就會從描邊的外緣散出去，等於把描邊
         算進發光裡；發光與描邊要各自獨立，所以這一段不描邊。 */
      // 疊三層，跟預覽那一層的三段 text-shadow 對齊
      for (const k of [1, 2, 3]) {
        ctx.shadowBlur = (Math.min(15, fImg.glow) / 20) * 14 * k * scaleFactor * fImg.scale;
        // 只畫光、不畫字（字最後畫一次）：字調透明時才不會因為疊了好幾次變得不透明，跟預覽一致
        shadowOnly(ctx, drawLines);
      }
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';
    }
    // 描邊先畫（寬度加倍），填色再蓋上去 —— 只剩外圍的一圈，
    // 跟預覽的 paint-order: stroke fill 同一套邏輯
    if (fImg.strokeWidth) {
      ctx.lineWidth = fImg.strokeWidth * 2 * scaleFactor * fImg.scale;
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      ctx.strokeStyle = fImg.strokeColor || '#000000';
      drawAnimatedL(true);
    }
    ctx.fillStyle = fImg.sym ? (fImg.color || '#FFFFFF') : textFillStyle(ctx, fImg, size);
    if (!fImg.sym) setRunGradient(ctx, fImg, size);
    drawLines();
    setRunGradient(ctx, {}, size);
    if (textLayout) { ctx.fillStyle = fImg.color || '#FFFFFF'; drawUnderline(ctx, fImg, textLayout, size); paintDecoLines(ctx, fImg, textLayout.w, textLayout.h, size); }
    ctx.restore();
  };

  /**
   * 匯出時把圖形圖層畫上去。
   * 路徑跟預覽是同一支 shapePathD、同一條 d 字串，線寬也是同一支 shapeLineWidth ——
   * 畫布上看到的跟存下來的不可能長得不一樣。
   */
  /** 帶動畫的那一格：花式排列有星星在變淡時，完整畫一次再蓋透明度遮罩（見 fancyAlphaMask） */
  const drawShapeLayerAnim = (ctx: CanvasRenderingContext2D, fImg: FloatingImage, scaleFactor: number, frame: ObjectMotionFrame | null | undefined) => {
    const sa = (frame as any)?.scoreAnim as number | string | undefined;
    const m = typeof sa === 'string' ? fancyAlphaMask(scoreKindOf(fImg.shape!, (fImg as any).scoreSeed, sa), fImg.width, fImg.height, fImg.shapeTextureBaseW || fImg.width, fImg.shapeTextureBaseH || fImg.height) : null;
    if (!m) { drawShapeLayer(ctx, fImg, scaleFactor, false, frame?.ringReveal ?? 1, sa); return; }
    // 匯出：路徑左上角在 (x, y)×倍率，大小是寬高×倍率
    paintWithFancyMask(ctx, m, fImg.width, fImg.height, fImg.x * scaleFactor, fImg.y * scaleFactor, fImg.width * scaleFactor, fImg.height * scaleFactor,
      g => drawShapeLayer(g, fImg, scaleFactor, false, frame?.ringReveal ?? 1, `${sa}|m`));
  };
  const drawShapeLayer = (
    ctx: CanvasRenderingContext2D,
    fImg: FloatingImage,
    scaleFactor: number,
    alphaFlattened = false,
    ringReveal = 1,
    /** 花式排列／樂譜的動畫進度（見 scoreKindOf）；匯出影片時跟預覽一樣動 */
    scoreAnim?: number | string,
  ) => {
    // 扣掉預覽裡每頁之間那 1px 的間隔（跟圖片同一套）
    const adjustedX = fImg.x;
    const fx = adjustedX * scaleFactor;
    const fy = fImg.y * scaleFactor;
    const fw = fImg.width * scaleFactor;
    const fh = fImg.height * scaleFactor;

    /* 匯出也必須跟預覽一樣，先把本體、紋理、外描邊與發光合成成一張，
       再對結果只套一次透明度。直接在主 Canvas 上逐層套 alpha，半透明時
       重疊處會變深，還可能顯出發光暫存層的矩形邊緣。只建立物件附近的
       小畫布，避免 iPhone 匯出高解析圖片時多配置一張完整大畫布。 */
    const shapeAlpha = Math.max(0, Math.min(1, (fImg.opacity ?? 100) / 100));
    if (!alphaFlattened && shapeAlpha < .999) {
      const scaledW = fw * Math.max(.01, fImg.scale || 1);
      const scaledH = fh * Math.max(.01, fImg.scale || 1);
      const rr = (fImg.rotation || 0) * Math.PI / 180;
      const aabbW = Math.abs(Math.cos(rr)) * scaledW + Math.abs(Math.sin(rr)) * scaledH;
      const aabbH = Math.abs(Math.sin(rr)) * scaledW + Math.abs(Math.cos(rr)) * scaledH;
      const pad = Math.max(24 * scaleFactor, Math.max(scaledW, scaledH) * .75);
      const cx = fx + fw / 2, cy = fy + fh / 2;
      const left = Math.floor(Math.max(0, cx - aabbW / 2 - pad));
      const top = Math.floor(Math.max(0, cy - aabbH / 2 - pad));
      const right = Math.ceil(Math.min(ctx.canvas.width, cx + aabbW / 2 + pad));
      const bottom = Math.ceil(Math.min(ctx.canvas.height, cy + aabbH / 2 + pad));
      const tmp = document.createElement('canvas');
      tmp.width = Math.max(1, right - left); tmp.height = Math.max(1, bottom - top);
      const tc = tmp.getContext('2d');
      if (tc) {
        tc.translate(-left, -top);
        drawShapeLayer(tc, { ...fImg, opacity: 100 }, scaleFactor, true, ringReveal, scoreAnim);
        ctx.save();
        ctx.globalAlpha *= shapeAlpha;
        ctx.drawImage(tmp, left, top);
        ctx.restore();
        tmp.width = 1; tmp.height = 1;
        return;
      }
    }

    ctx.save();
    ctx.globalAlpha *= alphaFlattened ? 1 : shapeAlpha;
    // CSS 的 scale 以未縮放框的中心為原點，所以先搬到中心再縮放，最後推回左上角
    ctx.translate(fx + fw / 2, fy + fh / 2);
    ctx.rotate((fImg.rotation * Math.PI) / 180);
    ctx.scale(fImg.scale, fImg.scale);
    ctx.translate(-fw / 2, -fh / 2);

    if (fImg.shape === 'hole') {
      /* 借來的圖案：跟預覽同一支 drawHoleShape，原點在中心 */
      ctx.save();
      ctx.translate(fw / 2, fh / 2);
      drawHoleShape(
        ctx,
        {
          hole: fImg.holeType || 'circle', filled: fImg.shapeFilled,
          color: fImg.color || SHAPE_DEFAULT_COLOR,
          lineW: fImg.shapeLineW, glow: fImg.shapeGlow as any,
          glowColor: fImg.shapeGlowColor, strokeW: fImg.shapeStrokeW, glintGlow: fImg.shapeGlintGlow,
          strokeColor: fImg.shapeStrokeColor,
          tex: fImg.shapeTex, stripeN: fImg.shapeStripeN, stripeDir: fImg.shapeStripeDir,
          stripeA: fImg.shapeStripeA || STRIPE_A,
          stripeB: fImg.shapeStripeB || '#FFFFFF',
          dots: fImg.shapeDots, dotSize: fImg.shapeDotSize,
          dotGap: fImg.shapeDotGap, dotSquash: fImg.shapeDotSquash, dotColor: fImg.shapeDotColor,
          id: fImg.id,
          // 線寬的單位不含 scale（上面已經 ctx.scale 過了）—— 跟預覽同一條規則
          lineUnit: ((fImg.shapeLineBase || Math.max(fImg.width, fImg.height)) * scaleFactor)
            / 160 / (fImg.scale || 1),
          textureBaseW: (fImg.shapeTextureBaseW || fImg.width) * scaleFactor,
          textureBaseH: (fImg.shapeTextureBaseH || fImg.height) * scaleFactor,
        },
        fw, fh, shapeGlowBlurs(fw, fh).map(r => r * glowAmount(fImg.shapeGlow as any)),
      );
      ctx.restore();
      ctx.restore();
      return;
    }
    if (isFrameShape(fImg.shape)) {
      // 邊框・霧白：跟預覽同一套畫法（紋理只疊在霧上）
      const mColor = fImg.color || SHAPE_DEFAULT_COLOR;
      const mTx = texOf({ tex: fImg.shapeTex, dots: fImg.shapeDots });
      paintFrameShape(ctx, fImg.shape!, fw, fh, mColor, { ...fImg.shapeFrameOpts, baseW: (fImg.shapeTextureBaseW || fImg.width) * fw / Math.max(1e-6, fImg.width), baseH: (fImg.shapeTextureBaseH || fImg.height) * fh / Math.max(1e-6, fImg.height), range: fImg.shapeFrameRange, feather: fImg.shapeFrameFeather, round: fImg.shapeFrameRound }, mTx === 'none' ? undefined : (tc, bodyPath) => {
        tc.save(); tc.clip(bodyPath); tc.translate(fw / 2, fh / 2);
        if (mTx === 'dot' || mTx === 'star' || mTx === 'heart') paintTex(tc, fw, fh, fw, fh, {
          tex: mTx, dotSize: fImg.shapeDotSize, dotGap: fImg.shapeDotGap, dotSquash: fImg.shapeDotSquash, dotColor: fImg.shapeDotColor,
          textureBaseW: (fImg.shapeTextureBaseW || fImg.width) * scaleFactor,
          textureBaseH: (fImg.shapeTextureBaseH || fImg.height) * scaleFactor,
        });
        else paintStripes(tc, fw, fh, fw, fh, fImg.shapeStripeN ?? STRIPE_N_DEFAULT,
          stripeDirArg(fImg.shapeTex, fImg.shapeStripeDir), fImg.shapeStripeA || STRIPE_A, fImg.shapeStripeB || '#FFFFFF');
        tc.restore();
      });
      ctx.restore();
      return;
    }
    const pathD = shapePathD(
      stitchKindD(scoreKindOf(fImg.shape!, (fImg as any).scoreSeed, scoreAnim), fImg.shapeLineGap), fw, fh,
      (fImg.shapeTextureBaseW || fImg.width) * scaleFactor,
      (fImg.shapeTextureBaseH || fImg.height) * scaleFactor,
      ((fImg.shapeLineBase || Math.max(fImg.width, fImg.height)) * scaleFactor / 160) * 2.325
        / Math.pow(Math.max(0.01, fImg.scale || 1), 0.65) * (GRID_DOT_KINDS.has(fImg.shape!) ? Math.max(1, Math.min(3, (fImg.shapeLineW ?? 6) / 6)) : 1),
      ringReveal,
    );
    const path = new Path2D(pathD);
    const color = fImg.color || SHAPE_DEFAULT_COLOR;
    const solid = fImg.shapeFilled && fImg.shape !== 'line';
    /* 線寬要除掉 scale：上面已經 ctx.scale(fImg.scale, ...) 過了，
       不除的話「圖形拉大」連框線也跟著變粗 —— 跟預覽同一條規則。 */
    const sScale = fImg.scale || 1;
    const exportLineBase = (fImg.shapeLineBase || Math.max(fImg.width, fImg.height)) * scaleFactor;
    const lw = GRID_SHAPE_KINDS.has(fImg.shape!)
      ? 1.5 * (exportLineBase / 160) / sScale * Math.max(1, Math.min(3, (fImg.shapeLineW ?? 6) / 6))
      : Math.max(0.4 * scaleFactor, (fImg.shapeLineW ?? 6) * (exportLineBase / 160)) / sScale;
    if (!solid) {
      const dash = fImg.shapeDash || 0;
      ctx.lineWidth = lw;
      ctx.lineJoin = fImg.shape === 'line' ? 'round' : 'miter';
      ctx.miterLimit = shapeMiterLimit(fw, fh);
      // 一律平頭：線條的兩端要切齊
      ctx.lineCap = 'butt';
      if (dash > 0) {
        const seg = lw * (0.6 + (dash / 100) * 4);
        ctx.setLineDash([seg, seg * 0.85]);
      } else {
        ctx.setLineDash([]);
      }
      ctx.strokeStyle = color;
    } else {
      ctx.fillStyle = color;
    }
    // 發光：三段模糊疊起來，跟預覽的三層 drop-shadow 同一組半徑
    const gAmt = glowAmount(fImg.shapeGlow as any);
    if (gAmt > 0) {
      ctx.save();
      ctx.shadowColor = fImg.shapeGlowColor || color;
      for (const r of shapeGlowBlurs(fw, fh)) {
        ctx.shadowBlur = r * gAmt;
        shadowOnly(ctx, () => {   // 只畫光，本體由後面照常畫一次（跟預覽同一套）
        if (solid && COMPOSITE_SHAPE_KINDS.has(fImg.shape!)) {
          drawCompositeShapeBody(ctx, fImg.shape!, fw, fh, color, fImg.shapeInnerColor || '#FFFFFF', undefined, { innerSize: fImg.shapeInnerSize, outlineWidth: fImg.shapeOutlineWidth });
        } else if (solid) ctx.fill(path); else strokeOutlineBody(ctx, path, fImg.shape, fw, fh, (fImg.shapeTextureBaseW || fImg.width) * scaleFactor, (fImg.shapeTextureBaseH || fImg.height) * scaleFactor);
        });
      }
      ctx.restore();
    }
    /* 外描邊：畫在本體底下、寬度加倍，跟預覽那一條 path 同一套 */
    const isLineKind = SPECIAL_LINE_KINDS.has(fImg.shape!);
    const strokeW = isLineKind ? lineOutlineW(fImg.shapeStrokeW, lw) : Math.min(8, Math.max(0, fImg.shapeStrokeW || 0))
      * (Math.max(fw, fh) / 160) / sScale;
    if (strokeW > 0 && isLineKind) {
      // 線條類：描邊形狀跟線條本身一致（跟預覽同一支）
      strokeLineOutline(ctx, path, pathD, fImg.shape!, fw, fh, lw, strokeW, fImg.shapeStrokeColor || '#000000');
    } else if (strokeW > 0) {
      ctx.save();
      ctx.setLineDash([]);
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      ctx.strokeStyle = fImg.shapeStrokeColor || '#000000';
      ctx.lineWidth = (solid ? 0 : lw) + strokeW * 2;
      // 選中框的小方塊是方的，描邊轉角也要是直角（其他圖形維持圓角）
      if (TRACK_SQUARE_KINDS.has(fImg.shape! as string)) { ctx.lineJoin = 'miter'; ctx.miterLimit = 4; }
      if (!strokeCompositeShape(ctx, fImg.shape!, fw, fh, fImg.shapeInnerSize)) ctx.stroke(path);
      ctx.restore();
    }
    ctx.save();
    const featherBlur = solid ? shapeFeatherBlur(fw, fh, fImg.shapeFeather) : 0;
    if (featherBlur > 0) ctx.filter = `blur(${featherBlur}px)`;
    const paintShapeTexture = (tc: CanvasRenderingContext2D, bodyPath: Path2D) => {
      const tx = texOf({ tex: fImg.shapeTex, dots: fImg.shapeDots });
      if (tx !== 'none') {
        tc.save();
        tc.clip(bodyPath);
        tc.translate(fw / 2, fh / 2);   // 紋理那兩支都是以圖形中心為原點
        if (tx === 'dot' || tx === 'star' || tx === 'heart') paintTex(tc, fw, fh, fw, fh, {
          tex: tx,
          dotSize: fImg.shapeDotSize, dotGap: fImg.shapeDotGap, dotSquash: fImg.shapeDotSquash, dotColor: fImg.shapeDotColor,
          textureBaseW: (fImg.shapeTextureBaseW || fImg.width) * scaleFactor,
          textureBaseH: (fImg.shapeTextureBaseH || fImg.height) * scaleFactor,
        });
        else paintStripes(tc, fw, fh, fw, fh,
          fImg.shapeStripeN ?? STRIPE_N_DEFAULT, stripeDirArg(fImg.shapeTex, fImg.shapeStripeDir),
          fImg.shapeStripeA || STRIPE_A, fImg.shapeStripeB || '#FFFFFF');
        tc.restore();
      }
    };
    if (solid) {
      drawFeatheredShapeBody(ctx, scoreKindOf(fImg.shape!, (fImg as any).scoreSeed, scoreAnim), fw, fh, fImg.shapeFeather, color, paintShapeTexture,
        fImg.shapeInnerColor || '#FFFFFF', { innerSize: fImg.shapeInnerSize, outlineWidth: fImg.shapeOutlineWidth,
          baseW: (fImg.shapeTextureBaseW || fImg.width) * scaleFactor, baseH: (fImg.shapeTextureBaseH || fImg.height) * scaleFactor });
    } else {
      const tx = texOf({ tex: fImg.shapeTex, dots: fImg.shapeDots });
      if (isArrowShape(fImg.shape) && isStripeLikeTex(tx)) {
        const stA = fImg.shapeStripeA || STRIPE_A;
        strokeWithTexture(ctx, path, fw, fh, JSON.stringify([tx, fImg.shapeDotSize, fImg.shapeDotGap, fImg.shapeDotSquash, fImg.shapeDotColor,
          fImg.shapeStripeN, fImg.shapeStripeDir, stA, fImg.shapeStripeB, fImg.shapeTextureBaseW, fImg.shapeTextureBaseH, scaleFactor]), (tc, cw, ch) => {
          if ((tx as string) === 'dot' || (tx as string) === 'star' || (tx as string) === 'heart') paintTex(tc, fw, fh, cw, ch, {
            tex: tx,
            dotSize: fImg.shapeDotSize, dotGap: fImg.shapeDotGap, dotSquash: fImg.shapeDotSquash, dotColor: fImg.shapeDotColor,
            textureBaseW: (fImg.shapeTextureBaseW || fImg.width) * scaleFactor,
            textureBaseH: (fImg.shapeTextureBaseH || fImg.height) * scaleFactor,
          });
          else paintStripes(tc, fw, fh, cw, ch,
            stripeCountFor(fImg.shapeStripeN ?? STRIPE_N_DEFAULT, fImg.shapeStripeDir, fw, fh, cw, ch),
            stripeDirArg(fImg.shapeTex, fImg.shapeStripeDir), stA, fImg.shapeStripeB || '#FFFFFF');
        });
      } else {
        strokeOutlineBody(ctx, path, fImg.shape, fw, fh, (fImg.shapeTextureBaseW || fImg.width) * scaleFactor, (fImg.shapeTextureBaseH || fImg.height) * scaleFactor,
          { w: strokeW, color: fImg.shapeStrokeColor || '#000000' });
        // 邊框：紋理懸空在框裡面（條紋不給邊框用）
        if (tx === 'dot' || tx === 'star' || tx === 'heart') {
          const opts = { tex: tx, dotSize: fImg.shapeDotSize, dotGap: fImg.shapeDotGap, dotSquash: fImg.shapeDotSquash, dotColor: fImg.shapeDotColor,
            textureBaseW: (fImg.shapeTextureBaseW || fImg.width) * scaleFactor, textureBaseH: (fImg.shapeTextureBaseH || fImg.height) * scaleFactor };
          paintTextureInsideOutline(ctx, path, 0, 0, fw, fh, ctx.lineWidth, JSON.stringify([fImg.shape, opts]), (tc, w, h) => paintTex(tc, w, h, w, h, opts));
        }
      }
    }
    ctx.setLineDash([]);
    ctx.restore();
  };

  /** 匯出時把自由圖層畫到頁面座標系上，順序就是陣列順序。 */
  /** 匯出（含 IG 預覽）用：每張照片哪幾邊要往外延伸，照現在的照片與頁面算（見 utils/photoSeams） */
  const exportSeamEdges = () => photoSeamEdges(floatingImages as any, { width: previewW, height: previewH, count: pages.length }, false);
  previewSeamSpans = useMemo(() => photoSeamSpans(floatingImages as any), [floatingImages]);
  previewSeamUnder = useMemo(() => photoSeamEdges(floatingImages as any), [floatingImages]);
  previewSeamPage = { width: previewW, height: previewH, count: pages.length };
  const drawFloatingLayers = async (
    sources: ReturnType<typeof createLayoutExportImages>,
    ctx: CanvasRenderingContext2D,
    layers: FloatingImage[],
    scaleFactor: number,
    live?: LiveDraw,
    motionFrame?: ObjectMotionFrame | null,
    /** 存成圖片：每張畫完就把原圖放掉（錄影片時每一格都要重畫，不能放） */
    release = false,
  ) => {
    /* 逐帧合成時，中間畫布只算到「這一格真的會被看到的大小」，
       而且整輪共用同一批畫布（見 LiveDraw 的說明）。 */
    const q = live ? Math.max(0.02, Math.min(1, live.k)) : 1;
    const scratch = (key: string, w: number, h: number): HTMLCanvasElement => {
      const W = Math.max(1, Math.round(w)), H = Math.max(1, Math.round(h));
      if (!live) { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; }
      let c = live.cache.get(key) as HTMLCanvasElement | undefined;
      if (!c) { c = document.createElement('canvas'); live.cache.set(key, c); }
      if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
      else { const g = c.getContext('2d'); if (g) g.clearRect(0, 0, W, H); }
      return c;
    };
    for (const fImg of layers) {
      const frame = fImg.isVideo ? null : motionFrame;
      /* 有混合，或半透明又帶著陰影／發光：先把這一層完整畫成一張，再整張疊上去（跟預覽同一個順序）。
         分開疊的話，半透明的照片會透出自己的影子，混合也會變成影子、照片各混一次 */
      const fBlend = fImg.text === undefined && !fImg.shape ? photoBlend(fImg) : null;
      const groupAlpha = (fImg.opacity ?? 100) / 100 * (frame?.a ?? 1);
      if (fImg.text === undefined && !fImg.shape && (fBlend || (groupAlpha < 1 && (fImg.imgShadow || fImg.imgGlow)))) {
        if (groupAlpha <= 0) continue;
        const off = scratch('photo-group', ctx.canvas.width, ctx.canvas.height), g = get2dWide(off)!;
        g.save();
        try {
          g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
          g.clearRect(0, 0, off.width, off.height);
          g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
          g.setTransform(ctx.getTransform());
          await drawFloatingLayers(sources, g, [{ ...fImg, opacity: 100, imgBlend: undefined }], scaleFactor, live, frame ? { ...frame, a: 1 } : null, release);
        } finally { g.restore(); }
        /* 存大張照片時這幾張跟成品一樣大：用完就還，不要等系統回收 */
        const used: HTMLCanvasElement[] = [off];
        blendLayer(ctx, off, fBlend ?? 'source-over', groupAlpha, (key, w, h) => { const c = scratch(key, w, h); used.push(c); return c; });
        if (!live) for (const c of used) c.width = c.height = 1;
        continue;
      }
      if(isBackdropMask(fImg.shape)){
        ctx.save();try{
          ctx.globalAlpha*=((fImg.opacity??100)/100)*(frame?.a??1);
          ctx.scale(scaleFactor,scaleFactor);
          ctx.translate(fImg.x+fImg.width/2+(frame?.dx??0)*fImg.width*fImg.scale,fImg.y+fImg.height/2+(frame?.dy??0)*fImg.height*fImg.scale);
          ctx.rotate((fImg.rotation+(frame?.rot??0))*Math.PI/180);
          ctx.scale(fImg.scale*(frame?.k??1)*(frame?.fx??1),fImg.scale*(frame?.k??1));
          drawBackdropMask(ctx,fImg.shape!,fImg.width,fImg.height,fImg);
        }finally{ctx.restore();}continue;
      }
      if (fImg.shape || fImg.text !== undefined) {
        // 用實際目標的座標合成。平移或動畫之後，物件本地的暫存範圍不能拿來跟頁面本地的畫布尺寸比，
        // 那樣會裁掉後面頁面的物件、漏出圖層
        const opacity = ((fImg.opacity ?? 100) / 100) * (frame?.a ?? 1);
        if (opacity <= 0) continue;
        const off = opacity < 1 ? scratch('vector-frame', ctx.canvas.width, ctx.canvas.height) : null;
        const g = off ? get2dWide(off)! : ctx;
        g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
        if (off) {
          g.setTransform(1, 0, 0, 1, 0, 0);
          g.globalAlpha = 1;
          g.globalCompositeOperation = 'source-over';
          g.clearRect(0, 0, off.width, off.height);
        }
        g.save();
        try {
          g.setTransform(ctx.getTransform());
          g.scale(scaleFactor, scaleFactor);
          const adjustedX = fImg.x;
          const scale = fImg.scale * (frame?.k ?? 1);
          g.translate(adjustedX + fImg.width / 2 + (frame?.dx ?? 0) * fImg.width * fImg.scale,
            fImg.y + fImg.height / 2 + (frame?.dy ?? 0) * fImg.height * fImg.scale);
          g.rotate((fImg.rotation + (frame?.rot ?? 0)) * Math.PI / 180);
          g.scale(scale * (frame?.fx ?? 1), scale);
          if (Math.abs(scale) > 1e-5) paintClassicAnimatedVector(g, fImg, frame, scaleFactor * q * Math.abs(scale));
        } finally { g.restore(); }
        if (off) {
          ctx.save();
          try {
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.globalAlpha *= opacity;
            ctx.drawImage(off, 0, 0);
          } finally { ctx.restore(); }
        }
        continue;
      }
      /* 匯出與 IG 即時預覽也要畫真正的波浪。DOM 預覽是把物件切成直條後
         做正弦位移；Canvas 若只忽略 gridWave，IG 預覽就會停在靜態第 0 幀。
         先把單一物件完整畫進有安全邊界的離屏畫布，再用相同切片邏輯貼回，
         文字、圖形與圖片都共用這條路，根節點座標完全不會被搬動。 */
      if (frame?.gridWave !== undefined) {
        const adjustedX = fImg.x;
        const fw = fImg.width * scaleFactor;
        const fh = fImg.height * scaleFactor;
        const cx = adjustedX * scaleFactor + fw / 2;
        const cy = fImg.y * scaleFactor + fh / 2;
        const s = Math.max(.01, fImg.scale || 1);
        const rad = ((fImg.rotation || 0) * Math.PI) / 180;
        const bw = Math.abs(fw * s * Math.cos(rad)) + Math.abs(fh * s * Math.sin(rad));
        const bh = Math.abs(fw * s * Math.sin(rad)) + Math.abs(fh * s * Math.cos(rad));
        // 振幅＝完整振幅 × 強度，從 0 平滑長出來；邊界用完整振幅算，整段匯出暫存畫布大小不變（見佈局的波浪）
        const fullAmp = Math.max(2 * scaleFactor,
          Math.min(Math.max(1, bw) * .055, Math.max(1, bh) * .13)
          * Math.max(.15, (fImg.mo?.amp ?? 50) / 100));
        const amplitude = fullAmp * Math.max(0, Math.min(1, frame.waveMix ?? 1));
        // 留給發光：最大那層模糊是長邊 × 0.135 × 強度，散到約 1.3 倍
        const basePad = Math.max(24 * scaleFactor, Math.max(bw, bh) * (.22 + .19 * glowAmount((fImg.shapeGlow ?? (fImg as any).glow) as any)), fullAmp * 2 + 4);
        // 影子伸得更遠就多留一點；波長照原本的寬度算，加了影子波浪不會變長
        const pad = Math.max(basePad, shadowReach(photoShadow(fImg, Math.min(fw, fh) * s)) + 4 * scaleFactor);
        const W = Math.max(2, Math.ceil(bw + pad * 2));
        const H = Math.max(2, Math.ceil(bh + pad * 2));
        const off = scratch(`wave-object|${fImg.id}`, W, H);
        const og = get2dWide(off)!;
        og.imageSmoothingEnabled = true; og.imageSmoothingQuality = 'high';
        og.clearRect(0, 0, W, H);
        og.save();
        og.translate(W / 2 - cx, H / 2 - cy);
        await drawFloatingLayers(sources, og, [fImg], scaleFactor, live, null);
        og.restore();

        const x0 = cx - W / 2;
        const y0 = cy - H / 2;
        const reveal = frame.gridReveal === undefined ? 1 : Math.max(0, Math.min(1, frame.gridReveal));
        // GPU 逐像素正弦位移，沒有直條切片（utils/waveWarp）
        const warped = waveWarp(off, 0, 0, W, H, amplitude, 1.1 / Math.max(1, W - 2 * (pad - basePad)), -frame.gridWave, W * reveal);
        if (warped) ctx.drawImage(warped.canvas, 0, 0, warped.w, warped.h, x0, y0 - warped.padY, warped.w, warped.h);
        continue;
      }
      /* 縮放中的文字／圖形：發光、描邊是 canvas shadow，不吃座標縮放，Safari 遇到
         非等比縮放（翻轉）還會整個不畫。先用原尺寸畫進暫存圖，再整張縮放貼上。 */
      if (frame && (frame.k !== 1 || (frame.fx ?? 1) !== 1) && (fImg.text !== undefined || fImg.shape) && frame.a > 0.004 && frame.k > 0.002) {
        const fw = fImg.width * scaleFactor, fh = fImg.height * scaleFactor;
        const cx = fImg.x * scaleFactor + fw / 2, cy = fImg.y * scaleFactor + fh / 2;
        const half = Math.ceil(Math.hypot(fw, fh) * Math.max(1, fImg.scale || 1) * .5 + Math.max(fw, fh) * .6 + 40 * scaleFactor);
        const S = Math.min(4096, half * 2);
        const sp = scratch(`motion-sprite|${fImg.id}`, S, S);
        const sg = get2dWide(sp)!;
        sg.imageSmoothingEnabled = true; sg.imageSmoothingQuality = 'high';
        sg.setTransform(1, 0, 0, 1, 0, 0);
        sg.clearRect(0, 0, S, S);
        sg.setTransform(S / (half * 2), 0, 0, S / (half * 2), 0, 0);
        sg.translate(half - cx, half - cy);
        if (fImg.text !== undefined) await drawTextLayer(sg, fImg, scaleFactor, frame);
        else drawShapeLayerAnim(sg, fImg, scaleFactor, frame);
        ctx.save();
        ctx.globalAlpha *= frame.a;
        ctx.translate(cx + frame.dx * fw, cy + frame.dy * fh);
        ctx.rotate((frame.rot * Math.PI) / 180);
        ctx.scale(frame.k * (frame.fx ?? 1), frame.k);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(sp, 0, 0, S, S, -half, -half, half * 2, half * 2);
        ctx.restore();
        continue;
      }
      if (frame) {
        const adjustedX = fImg.x;
        const fw = fImg.width * scaleFactor;
        const fh = fImg.height * scaleFactor;
        const cx = adjustedX * scaleFactor + fw / 2;
        const cy = fImg.y * scaleFactor + fh / 2;
        ctx.save();
        ctx.globalAlpha *= frame.a;
        ctx.translate(cx + frame.dx * fw, cy + frame.dy * fh);
        ctx.rotate((frame.rot * Math.PI) / 180);
        ctx.scale(frame.k * (frame.fx ?? 1), frame.k);
        ctx.translate(-cx, -cy);
      }
      if (fImg.text !== undefined) {
        await drawTextLayer(ctx, fImg, scaleFactor, frame);
        if (frame) ctx.restore();
        continue;
      }
      if (fImg.shape) {
        drawShapeLayerAnim(ctx, fImg, scaleFactor, frame);
        if (frame) ctx.restore();
        continue;
      }
      let img: any = fImg.isVideo ? await loadExportVideo(fImg.src) : await sources.load(fImg.src);
      if (!img) { if (frame) ctx.restore(); throw new Error('Cannot load layout video'); }
      // 存影片時：原生精準讀出的那一格（見 utils/frameExactVideo），沒有就是影片本身
      if (fImg.isVideo) {
        /* 影片縮小：先用跟預覽同一套 Lanczos 縮到成品裡真正的大小，2D 只負責擺位置。一次縮很多倍交給 2D 會有鋸齒、播放時閃 */
        const el = img; img = currentVideoSource(img);
        const vw = img.videoWidth || img.naturalWidth || img.width, vh = img.videoHeight || img.naturalHeight || img.height, turned = !!fImg.geo && !isGeoIdentity(fImg.geo);
        const long = Math.max(fImg.width, fImg.height) * fImg.scale * scaleFactor * q * (isImgShaped(fImg.imgShape) ? clampImgZoom((fImg as any).imgShapeZoom) : 1);
        img = shrinkFrame(img, long * (turned ? geoReach(vw, vh, fImg.geo!) : 1), el);
        /* 影片的構圖是「留著參數、畫的時候才套」（照片是烤成一張新圖）。
           這裡用的是跟預覽完全同一個矩陣，所以匯出跟畫面上看到的一致。 */
        if (turned) img = geoFrameCanvas(img, img.videoWidth || img.naturalWidth || img.width, img.videoHeight || img.naturalHeight || img.height, fImg.geo!, Math.max(64, Math.min(2400, Math.ceil(long))));
      }

      ctx.save();
      ctx.globalAlpha *= (fImg.opacity ?? 100) / 100;
      // 扣掉預覽裡每頁之間那 1px 的間隔
      const adjustedX = fImg.x;
      const fx = adjustedX * scaleFactor;
      const fy = fImg.y * scaleFactor;
      const fw = fImg.width * scaleFactor;
      const fh = fImg.height * scaleFactor;

      // CSS 的 scale 以未縮放框的中心為原點
      const cx = fx + fw / 2;
      const cy = fy + fh / 2;

      ctx.translate(cx, cy);
      ctx.rotate((fImg.rotation * Math.PI) / 180);
      ctx.scale(fImg.scale, fImg.scale);

      // 濾鏡／調節先套上去（用匯出解析度重算一次，不是拿預覽那張小圖放大）
      let src: CanvasImageSource = img;
      if (hasPhotoFx(fImg.fx)) {
        /* 逐帧合成時上限改成「這個圖層在合成畫布上真正佔幾個像素」。
           一段影片本來每一格都被算到 2400²（570 萬像素）再縮小貼上，
           而它在畫面上可能只佔 300 像素寬 —— 白算了六十幾倍的量。 */
        const cap = live
          ? Math.max(64, Math.ceil(Math.max(fw, fh) * (fImg.scale || 1) * q))
          : 2400;
        const k = Math.min(1, cap / Math.max(img.naturalWidth || fw, img.naturalHeight || fh));
        /* 逐帧合成時把「畫在哪張畫布上」也一起交出去（applyPhotoFx 的 out）。
           不給的話它每一格都會開一張新的畫布 —— 那支自己的註解就寫了：
           「來源是影片的時候一秒要跑幾十次，每次開一張幾百萬像素的畫布，
             手機的畫布記憶體幾秒就會被系統收走（＝閃退回主畫面）」。 */
        let fxOut: HTMLCanvasElement | undefined;
        if (live) {
          fxOut = live.cache.get('fxOut') as HTMLCanvasElement | undefined;
          if (!fxOut) { fxOut = document.createElement('canvas'); live.cache.set('fxOut', fxOut); }
        }
        src = applyPhotoFx(
          img,
          Math.max(1, Math.round((img.naturalWidth || fw) * k)),
          Math.max(1, Math.round((img.naturalHeight || fh) * k)),
          fImg.fx!,
          fxOut ? { out: fxOut } : undefined,
        );
      }

      // 有圓角、羽化或描邊就先在離屏畫布上處理好，再整張貼回來。
      // 離屏尺寸含 fImg.scale，放大過的圖才不會先畫小張再拉大而變糊。
      // 描邊往外長，所以離屏要比圖片本身大 lw 一圈；貼回去時也要跟著放大
      /* 這裡已經在 ctx.scale(fImg.scale) 裡面，描邊跟照片本身一樣不能再乘一次倍率（以前多乘了一次，照片放大後成品的邊比預覽粗） */
      const strokeLw = (fImg.imgStrokeWidth || 0) * scaleFactor;
      let drawW = fw, drawH = fh;
      const kind = fImg.imgShape;
      if (fImg.imgRadius || fImg.feather || fImg.imgStrokeWidth || isImgShaped(kind)) {
        const iw = Math.max(1, Math.round(fw * fImg.scale * q));
        const ih = Math.max(1, Math.round(fh * fImg.scale * q));
        const lw = strokeLw * fImg.scale * q;
        const strokeGap = (fImg.imgStrokeGap || 0) * scaleFactor * fImg.scale * q;
        const strokeExtent = lw + strokeGap;
        const off = scratch('off', iw + strokeExtent * 2, ih + strokeExtent * 2);
        const oc = get2dWide(off)!;
        oc.imageSmoothingEnabled = true; oc.imageSmoothingQuality = 'high';
        drawImgBase(oc, src, strokeExtent, strokeExtent, iw, ih, fImg);
        if (fImg.imgRadius || fImg.feather || isImgShaped(kind)) {
          // 只把「圖片那一塊」裁形狀，描邊的區域不能被裁掉
          const shapeOnly = scratch('shapeOnly', iw, ih);
          const sc = get2dWide(shapeOnly)!;
          sc.imageSmoothingEnabled = true; sc.imageSmoothingQuality = 'high';
          drawImgBase(sc, src, 0, 0, iw, ih, fImg);
          sc.globalCompositeOperation = 'destination-in';
          if (fImg.feather) {
            // 遮罩的模糊很吃 CPU，超過這個邊長就先算小張再放大貼上；
            // 遮罩本來就是平滑的，放大看不出差別
            const cap = 1200;
            const k = Math.min(1, cap / Math.max(iw, ih));
            /* 遮罩只跟「大小＋圓角＋羽化＋外形」有關，跟影片播到第幾格無關 ——
               逐帧合成時算一次留著用，不然每一格都要再做一次模糊。 */
            const mk = `mask|${Math.round(iw * k)}x${Math.round(ih * k)}|${fImg.imgRadius || 0}|${fImg.feather}|${kind || ''}`;
            let mask = live ? live.cache.get(mk) : null;
            if (!mask) {
              mask = makeShapeMask(iw * k, ih * k, fImg.imgRadius || 0, fImg.feather, kind);
              if (live) live.cache.set(mk, mask);
            }
            sc.drawImage(mask, 0, 0, iw, ih);
          } else {
            sc.fillStyle = '#000';
            const R = cornerR(fImg.imgRadius || 0, iw, ih);
            withImgOutline(sc, 0, 0, iw, ih, kind, R, R, p => { p ? sc.fill(p) : sc.fill(); });
          }
          sc.globalCompositeOperation = 'source-over';
          oc.clearRect(0, 0, off.width, off.height);
          oc.drawImage(shapeOnly, strokeExtent, strokeExtent, iw, ih);
        }
        /* 去背圖：沿著圖案外緣描（不是沿著方框） */
        if (lw > 0 && img instanceof HTMLImageElement && sourceHasAlpha(img)) {
          strokeAlphaContour(oc, lw, strokeGap, fImg.imgStrokeColor || '#FFFFFF');
        } else if (lw > 0) {
          const rp = fImg.imgRadius || 0;
          const sr = rp ? cornerR(rp, iw, ih) + strokeGap + lw / 2 : 0;
          withImgOutline(oc, lw / 2, lw / 2, iw + strokeGap * 2 + lw, ih + strokeGap * 2 + lw, kind, sr, sr, p => {
          oc.lineWidth = lw;
          oc.lineJoin = 'miter';
          oc.miterLimit = 4;
          /* 虛線。一段的長度用線寬當單位（0.6~4.6 倍），空隙是它的 0.85 倍，
             所以不管預覽、縮圖還是匯出，看到的節奏都一樣。 */
          const dashV = fImg.imgStrokeDash || 0;
          if (dashV > 0) {
            const seg = lw * (0.6 + (dashV / 100) * 4);
            oc.setLineDash([seg, seg * 0.85]);
            oc.lineCap = 'butt';
          } else {
            oc.setLineDash([]);
          }
          oc.strokeStyle = fImg.imgStrokeColor || '#FFFFFF';
          p ? oc.stroke(p) : oc.stroke();
          oc.setLineDash([]);
          });
        }
        src = off;
        const exportGap = (fImg.imgStrokeGap || 0) * scaleFactor;
        drawW = fw + (strokeLw + exportGap) * 2;
        drawH = fh + (strokeLw + exportGap) * 2;
      }

      // 陰影：跟預覽同一支，形狀取自已經裁好、描好邊的那一張（影片用外框，不必每一格重算）
      const fShadow = photoShadow(fImg, Math.min(fw, fh));
      if (fShadow) {
        const px = (fImg.scale || 1) * q, key = live ? `shadow|${JSON.stringify([fImg.id, drawW * px, drawH * px, fShadow, fImg.imgRadius, fImg.feather, kind, fImg.imgShapeX, fImg.imgShapeY, fImg.imgShapeZoom, fImg.imgStrokeDash, fImg.src])}` : '';
        let sc = live?.cache.get(key) as HTMLCanvasElement | undefined;
        if (!sc) {
          const outline = fImg.isVideo ? videoSilhouette(fImg, drawW * px, drawH * px, (drawW - fw) / 2 * px) : src;
          sc = paintPhotoShadow(document.createElement('canvas'), outline, drawW * px, drawH * px, { sigma: fShadow.sigma * px, pad: fShadow.pad * px, color: fShadow.color });
          live?.cache.set(key, sc);
        }
        ctx.save();
        ctx.globalAlpha *= fShadow.alpha;
        ctx.drawImage(sc, -drawW / 2 - fShadow.pad + fShadow.dx, -drawH / 2 - fShadow.pad + fShadow.dy, drawW + fShadow.pad * 2, drawH + fShadow.pad * 2);
        ctx.restore();
        if (!live) sc.width = sc.height = 1;
      }

      // 發光：跟預覽同一支（文字那三層的濃淡），形狀取自已經裁好的那一張。
      // 光暈本身很平滑，所以算在有上限的小張上再放大貼回去（省掉大圖的成本）。
      if (fImg.imgGlow) {
        const blurUnit = (fImg.imgGlow / 20) * GLOW_BLUR_UNIT * scaleFactor;
        const pad = blurUnit * GLOW_EXTENT + 2;
        const fullW = drawW + pad * 2;
        const fullH = drawH + pad * 2;
        const k = Math.min(1, (live ? Math.max(64, Math.max(fullW, fullH) * q) : 1200) / Math.max(fullW, fullH));
        const glow = makeGlowCanvas(
          src, fullW * k, fullH * k,
          pad * k, pad * k, drawW * k, drawH * k,
          blurUnit * k, fImg.imgGlowColor || '#FFFFFF',
        );
        ctx.drawImage(glow, -drawW / 2 - pad, -drawH / 2 - pad, fullW, fullH);
      }
      /* 貼齊的邊沒有縫（見 utils/photoSeams）：在下面那張／貼頁面邊緣的那幾邊，把最外面一排像素往外延伸 1.5 個成品像素，
         藏在上面那張底下、或被頁面邊緣切掉。IG 預覽用的就是這一條，所以兩邊一樣。動畫中不做（位置在動） */
      if (!frame && drawW === fw && drawH === fh) {
        const seam = exportSeamEdges().get(fImg.id), spans = photoSeamSpans(floatingImages as any).get(fImg.id), s = Math.max(.001, fImg.scale || 1);
        if (seam || spans) drawSeamBleed(ctx, src, fw, fh, seam ?? [false, false, false, false], 1.5 / s, spans, scaleFactor / s);
      }
      ctx.drawImage(src, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();
      if (frame) ctx.restore();
      /* 存成圖片（不是逐格錄影片、也不是一直在重畫的即時預覽）：畫完就把這張原圖放掉，
         同一時間只解開一張。不然 20 幾張圖層的原圖會在存檔時全部同時解開（實測將近 1.5GB） */
      if (release && !live && !fImg.isVideo && fImg.src) sources.drop(fImg.src);
    }
  };


  /* ---- IG 貼文預覽 ---- */
  /**
   * 直式 2:3 與 9:16 比 IG 的極限（4:5）還要更長，IG 根本吃不下，
   * 預覽出來也不是發文後的樣子 —— 這兩種比例直接不給預覽，
   * 「更多」選單裡連那顆按鈕都不出現（不用跳任何提示）。
   * 橫過來的 3:2、16:9 在 IG 的橫式範圍內，照常可以預覽。
   */
  const igPreviewSupported = (() => {
    if (previewH <= previewW) return true;          // 正方形與橫式都沒問題
    const r = previewW / previewH;
    return !( Math.abs(r - 2 / 3) < 0.01 || Math.abs(r - 9 / 16) < 0.01 );
  })();
  /* IG 預覽顯示的就是「匯出的成品」本人 —— 打開時用同一支 handleExport
     算一次（壓低解析度、不動任何畫面狀態），顯示回傳的那幾張圖。
     IG 預覽不另外用 DOM 重畫一次，兩份程式碼永遠會有對不上的地方
     （比例、裁切、跨頁、次像素…），改成共用同一條管線就不可能不一樣。 */
  const [igShots, setIgShots] = useState<string[]>([]);
  /** 每一頁的成品是圖還是影片（影片那幾頁要放 <video> 才會動） */
  const [igKinds, setIgKinds] = useState<('image' | 'video')[]>([]);
  /** 有影片的那幾頁：一張持續重畫的畫布，直接掛到 IG 預覽裡 */
  const [igCanvases, setIgCanvases] = useState<(HTMLCanvasElement | null)[]>([]);
  const igShotsRef = useRef<string[]>([]);
  const igLiveRef = useRef<LivePage[]>([]);
  /* 算 IG 預覽的成品（每一頁一張圖；有影片／動畫的頁是一張一直在重畫的畫布）。
     打開「⋯」選單時就先開始算（預熱）：選「預覽」的那一刻多半已經算好，就算還沒好也已經算了一段。
     選單收起來卻沒選預覽，就把算好的丟掉。 */
  type IgBuild = { urls: string[]; live: (LivePage | null)[] } | null;
  const igWarmRef = useRef<{
    p: Promise<IgBuild>; controller: AbortController; snapshot: typeof draftSnapshot; claimed: boolean;
  } | null>(null);
  const buildIgShots = async (signal: AbortSignal): Promise<IgBuild> => {
    /* 這一疊裡有影片嗎。有的話就走「現場合成」那條路：
       有影片的那幾頁交出一張一直在重畫的畫布，打開的當下就在動。
       不先出靜態圖、背景再用 MediaRecorder 錄一段真正的影片換上去 ——
       錄影是即時的，八秒的片子就要等八秒（「剛開始都不會動、要等很久」），
       而且錄的時候編碼器跟合成搶 CPU，掉的格是直接烤進檔案裡的（「播起來很卡」）。 */
    /* IG 預覽不只影片要持續重畫；頁面上只要有經典拼圖動畫，也必須走
       同一張即時合成 Canvas。否則預覽拿到的只是動畫第 0 幀靜態 PNG。 */
    const needsLivePreview = pages.some((_p, i) => igPageHasVideoRef.current(i)) || anyClassicMotion;
    /* IG 圖片區在 iPhone Retina 上約需 3 倍實體像素。舊的 900px 成品在
       390pt 寬螢幕只有約 2.3 倍，細小圖形會先被壓成低解析再放大。
       1800px 足以覆蓋 3x 顯示，同時仍遠低於正式匯出的記憶體成本。 */
    const opts = needsLivePreview
      ? { signal, silent: true as const, previewWidth: 1800, live: true }
      : { signal, silent: true as const, previewWidth: 1800, stillOnly: true };
    let r = await handleExport(opts);
    let urls = (r && 'urls' in r) ? r.urls : [];
    // 偶爾第一次會算不出來（圖還沒解碼完之類），隔一下再試一次
    if (!urls.length && !signal.aborted) {
      if (r && 'live' in r && r.live) r.live.forEach(l => l && l.stop());
      await new Promise(res => setTimeout(res, 400));
      if (signal.aborted) return null;
      r = await handleExport(opts);
      urls = (r && 'urls' in r) ? r.urls : [];
    }
    const live = (r && 'live' in r && r.live) ? r.live : [];
    if (!urls.length) { live.forEach(l => l && l.stop()); return null; }
    /* 先把每一張都解碼完再交給畫面。
       不能拿到網址就立刻 setState，<img> 還在解碼的那幾百毫秒畫面上是空的，
       看起來就是「進 IG 預覽時整片白」。等解碼完再換就沒有那段空窗。 */
    const build = { urls, live };
    try {
      if (!signal.aborted && urls.length === pages.length) {
        await Promise.all(urls.map(u => {
          const img = new Image();
          img.src = u;
          return img.decode();
        }));
        if (!signal.aborted) return build;
      }
    } catch { /* 有一頁無法顯示，整批重試或提示使用者。 */ }
    dropIgBuild(build);
    return null;
  };
  const dropIgBuild = (b: IgBuild) => { if (!b) return; b.urls.forEach(u => URL.revokeObjectURL(u)); b.live.forEach(l => l && l.stop()); };
  useEffect(() => {
    if (!moreOpen || igPreview || !igPreviewSupported) return;
    const controller = new AbortController();
    const warm = { p: buildIgShots(controller.signal), controller, snapshot: draftSnapshot, claimed: false };
    igWarmRef.current = warm;
    return () => {
      // 同一次 React commit 中，預覽 effect 可接手選單那份工作。
      queueMicrotask(() => {
        if (warm.claimed) return;
        if (igWarmRef.current === warm) igWarmRef.current = null;
        controller.abort();
        void warm.p.then(dropIgBuild);
      });
    };
  }, [moreOpen, igPreview, igPreviewSupported]);
  /* 真機測試用：原生選單點不到，直接開關 IG 預覽 */
  useEffect(() => { (window as any).__abaiQAIgPreview = (on: boolean) => setIgPreview(on); });
  useEffect(() => {
    if (!igPreview) return;
    let alive = true;
    const stopLive = () => { igLiveRef.current.forEach(l => l && l.stop()); igLiveRef.current = []; };
    const warm = igWarmRef.current;
    igWarmRef.current = null;
    const useWarm = warm && warm.snapshot === draftSnapshot && !warm.controller.signal.aborted;
    if (useWarm) warm.claimed = true;
    const controller = useWarm ? warm.controller : new AbortController();
    (async () => {
      let b = useWarm ? await warm.p : null;
      if (!b && alive) b = await buildIgShots(controller.signal);
      if (!alive) { dropIgBuild(b); return; }
      if (!b) {
        setIgPreview(false);
        alert('無法完整載入預覽，請檢查照片或影片後重試');
        return;
      }
      const { urls, live } = b;
      igShotsRef.current.forEach(u => URL.revokeObjectURL(u));
      igShotsRef.current = urls;
      stopLive();
      igLiveRef.current = live;
      setIgShots(urls);
      setIgKinds(urls.map(() => 'image' as const));
      setIgCanvases(urls.map((_u, i) => (live[i] ? live[i]!.canvas : null)));
      let told = false;
      live.forEach(l => { if (!l) return; l.onFail = () => {
        if (!alive) return;
        setIgCanvases(cs => cs.map(c => (c === l.canvas ? null : c)));   // 換回這一頁的靜態畫面
        if (!told) { told = true; alert('影片預覽播放失敗，已改顯示靜態畫面。成品不受影響。'); }
      }; });
    })();
    return () => {
      alive = false;
      controller.abort();
      stopLive();
      igShotsRef.current.forEach(u => URL.revokeObjectURL(u));
      igShotsRef.current = [];
      setIgShots([]);
      setIgKinds([]);
      setIgCanvases([]);
    };
  }, [igPreview]);
  /** 頭像與「說讚」那排的小頭像：直接拿拼圖裡的照片來用，看起來才像真的貼文 */
  const igFaces = (() => {
    const out: string[] = [];
    const push = (s?: string) => { if (s && out.length < 3 && !out.includes(s)) out.push(s); };
    floatingImages.forEach(f => { if (f.text === undefined && !f.isVideo) push(f.src); });
    pages.forEach(p => p.layouts.forEach(l => l.images.forEach(im => push(im?.url))));
    return [out[0] || '', out[1] || '', out[2] || ''];
  })();
  /** 這一頁有沒有影片 */
  const igPageHasVideo = (pageIdx: number) =>
    floatingImages.some(f => f.isVideo && f.src && pageOfFloating(f, previewW, pages.length) === pageIdx);
  /* 上面那支 IG 預覽的 effect 只在「打開預覽」時跑一次，相依裡不放 floatingImages
     （放了的話拖一下圖層就整個重算一次）。所以用 ref 拿到最新的那一份。 */
  const igPageHasVideoRef = useRef(igPageHasVideo);
  igPageHasVideoRef.current = igPageHasVideo;

  /* 這裡本來有一支 renderMiniPage（連同它專用的 MiniShapeImage）——
     那是舊版「IG 預覽自己用 DOM 重畫一次」留下來的。IG 預覽早就改成
     直接顯示匯出成品（見上面 igShots），這一整段已經沒有任何人呼叫，
     留著只會讓人以為 IG 預覽走的是它。整段移除。 */

  // 輸出到畫布
  /**
   * 匯出。
   * silent = true 時不動任何畫面狀態，直接把每一頁的圖回傳 ——
   * IG 預覽就是靠這個顯示「跟匯出一模一樣」的畫面（同一支程式碼、同一條管線，
   * 定義上不可能不一樣）。previewWidth 用來壓低解析度，預覽不需要 4096。
   *
   * stillOnly = true：有影片的那一頁也出「一張圖」，不去錄影片。
   * IG 預覽與歷史紀錄縮圖都只需要一張圖 —— 不能讓這兩個地方為了一張縮圖
   * 去錄一段完整的影片（實測 8 秒），而 IgPreview 拿到影片網址是塞進 <img>，
   * 結果就是**有影片時 IG 預覽整片空白**、離開拼圖也要多等好幾秒。
   */
  /* 開發模式探針：分塊存檔比對（tests/native-parity/scene/layout-tiled.cjs）直接叫匯出拿每一頁的網址 */
  const handleExport = async (
    opts?: { silent?: boolean; previewWidth?: number; stillOnly?: boolean; live?: boolean; noTile?: boolean; signal?: AbortSignal;
      /** 匯出頁：做完交回成品，不切到成品頁 */ page?: boolean; /** 每做好一頁就先交出來（網址由收的人放掉） */ onPage?: (i: number, url: string) => void },
  ): Promise<{ urls: string[]; kinds: ('image' | 'video')[]; live?: LivePage[] } | void> => {
    if (pages.length === 0) return;
    const silent = !!opts?.silent;
    const stillOnly = !!opts?.stillOnly;
    if (!silent) {
      setExportState('processing');
      // 按儲存：文字編輯頁一起關掉（存完回來不會還開著）
      setTextSheetId(null); setSelectedFloatingId(null);
      videoAbortRef.current = false;
    }
    // 取消存檔與關閉預覽各有自己的訊號，不相互覆寫。
    const runId = silent ? -1 : ++exportRunRef.current;
    const cancelled = () => opts?.signal?.aborted || (!silent && exportRunRef.current !== runId);
    /** 已經產出的網址在中途放棄時要收回去，不然那幾個 blob 會一直留在記憶體 */
    const dropUrls = (list: string[]) => { list.forEach(u => { try { URL.revokeObjectURL(u); } catch { /* ignore */ } }); };
    /* live = true：有影片的那幾頁不錄影，改成交出一張「一直在重畫的畫布」
       （IG 預覽用）。那幾頁照樣也會出一張靜態圖當底，畫布還沒接上時先頂著。 */
    const live = !!opts?.live;
    const livePages: LivePage[] = [];
    const sources = createLayoutExportImages();
    if (cancelled()) return;
    opts?.signal?.addEventListener('abort', sources.dispose, { once: true });
    const { load: loadExportImage, prefetch: prefetchExportImage, drop: dropExportImage } = sources;
    const urls: string[] = [];
    const previewOf: Record<string, string> = {};
    let published = false;
    let running = 0;
    let mainCanvas: HTMLCanvasElement | null = null;

    try {
      const canvas = document.createElement('canvas');
      mainCanvas = canvas;
      /* 導出鏈上的畫布用 Display P3：照片本身的廣色域不會在這裡被裁掉。
         已經套過特效的那些是 sRGB 的畫布，畫進來時瀏覽器會做色彩管理轉換，
         看起來完全一樣 —— 所以現有成品的樣子不會變。 */
      const ctx = get2dWide(canvas)!;
      /* 成品的縮放品質跟預覽一樣用「高」：預設是「低」，大張原圖縮進成品時細線、邊緣會有鋸齒
         （波浪彎過之後更明顯）。下面每一張暫存畫布也都一樣設。 */
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';

      // 輸出寬度跟著頁面裡最大的原圖走，而不是永遠壓在 1800。
      // 原本 4000px 的照片存出來只剩不到一半的細節。上限 4096 是為了避免
      // 多頁時長條畫布超過瀏覽器的單一 canvas 尺寸限制。
      const sourceWidths: number[] = [];
      for (const pg of pages) {
        for (const lay of pg.layouts) {
          const tpls = TEMPLATE_MAP[lay.images.length] || [];
          const tpl = tpls[lay.templateIndex] || tpls[0];
          lay.images.forEach((c, i) => {
            const r = tpl?.rects[i];
            // 格子只佔頁面的一部分（再乘上佈局本身的縮放），換算回整頁需要的解析度
            const frac = Math.max(0.05, (r?.w ?? 1) * (lay.t?.scale ?? 1));
            if (c.url && c.naturalWidth && r) sourceWidths.push(c.naturalWidth / frac);
          });
        }
      }
      for (const f of floatingImages) {
        if (f.text !== undefined) {
          const family = f.sym ? SYMBOL_FONT : f.fontFamily || DEFAULT_FONT;
          ensureFont(family);
          await waitForFont(family, f.bold ? 700 : 400, !!f.italic, f.text || '');
          continue;
        }
        if (f.shape) continue;
        if (cancelled()) return;
        const d = f.isVideo ? await getVideoDimensions(f.src) : await getImageDimensions(f.src);
        // 圖層在版面上只佔一部分寬度，換算回整頁需要的解析度
        const frac = Math.max(0.05, (f.width * f.scale) / previewW);
        sourceWidths.push(d.width / frac);
      }
      const wanted = sourceWidths.length ? Math.max(...sourceWidths) : 1800;
      // 每一頁各自輸出一張畫布，所以上限不再被頁數瓜分
      /* 分塊存檔（見 utils/tiledExport）：App 裡、正式存檔、整份沒有影片和動畫時，每一頁一塊一塊畫、交給原生拼成一張，
         不受網頁單張畫布的上限（寬可以到照片需要的程度，長邊 ≤ 8192、≤ 4000 萬像素）。
         分塊時任何一步不行（暫存畫布超過上限、記憶體不夠）就整個改回原本的大小重來一次 */
      const singleMaxPx = isMobileDevice() ? MOBILE_MAX_PIXELS : 20_000_000;
      const emulateTiles = import.meta.env.DEV && tiledEmulated();   // 開發模式的比對頁：分塊在網頁裡拼（見 utils/tiledExport）
      let canTile = !opts?.noTile && !live && (emulateTiles || (!opts?.previewWidth && !silent && isNative()))
        && !floatingImages.some(f => f.isVideo || hasConfiguredMotion(f)) && !pages.some(pg => pg.layouts.some(l => layoutHasMotion(l)));
      if (canTile && !emulateTiles) {
        try {
          const api = await nativeImage();
          const avail = api ? (await api.memory()).available : 0;
          // 每塊的畫布和暫存（約 1600 萬像素×4×6），留 2 倍餘裕；量不到就不分塊
          if (!api || !(avail > 16_000_000 * 4 * 6 * 2)) canTile = false;
        } catch { canTile = false; }
      }
      let targetW = opts?.previewWidth
        ? Math.max(320, Math.round(opts.previewWidth))
        : Math.max(1800, Math.min(canTile ? 8192 : 4096, Math.round(wanted)));
      /* 面積上限：寬 4096 時直式 9:16 的高是 7281，整張近 3000 萬像素，超過 iPhone 單張畫布的上限（約 1677 萬）——
         超過時不會報錯，只會畫不出東西、存檔失敗。高寬比照預覽算，寬往下收到面積在上限內（電腦 2000 萬、手機 1600 萬；分塊 4000 萬） */
      {
        const ratio = previewW > 0 ? previewH / previewW : 1;
        const maxPx = canTile ? 40_000_000 : singleMaxPx;
        if (targetW * targetW * ratio > maxPx) targetW = Math.max(320, Math.floor(Math.sqrt(maxPx / ratio)));
        if (canTile && targetW * ratio > 8192) targetW = Math.max(320, Math.floor(8192 / ratio));
      }
      let targetH = targetW;

      if (selectedRatio === '1:1') {
        targetH = targetW;
      } else if (selectedRatio === '3:4') {
        targetH = Math.round(isLandscape ? targetW * (3 / 4) : targetW * (4 / 3));
      } else if (selectedRatio === '2:3') {
        targetH = Math.round(isLandscape ? targetW * (2 / 3) : targetW * (3 / 2));
      } else if (selectedRatio === '9:16') {
        targetH = Math.round(isLandscape ? targetW * (9 / 16) : targetW * (16 / 9));
      } else if (selectedRatio === '4:5') {
        targetH = Math.round(isLandscape ? targetW * (4 / 5) : targetW * (5 / 4));
      }

      const scaleFactor = targetW / previewW;
      /* 高度一定要是「預覽高度 × 同一個縮放倍率」，不能用比例公式另外算。
         previewH 是量出來的實際像素（含小數），跟公式算出來的值會差幾個 px；
         而所有物件的座標都是乘 scaleFactor 換算過去的 —— 兩邊對不上的話，
         擺在頁面正中央的圖，匯出後就會偏離中心（差多少就偏多少的一半）。
         這也是 IG 預覽看起來「圖比較靠近下面」的原因，因為它顯示的就是匯出圖。 */
      /* 這裡要用 floor 不能用 round：round 有一半機率往上進位，畫布就比
         內容高了不到 1px —— 那一列沒有任何東西蓋到，露出來的就是畫布底色，
         在 IG 預覽（顯示的就是這張匯出圖）下緣看到的那條白線就是它。
         往下取整之後畫布永遠不會比內容高，白線不可能出現。 */
      targetH = Math.floor(previewH * scaleFactor);
      /** 這一輪每一頁都分塊畫（只有整張超過單張畫布上限時才需要） */
      const tiled = canTile && (targetW * targetH > singleMaxPx || emulateTiles);

      if (!tiled) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      // 每個物件仍然用「整條頁面帶」的座標計算，畫的時候再把畫布平移到該頁，
      // 所以被拖到隔壁頁的東西一樣會正確接續過去。
      /* release＝存成圖片（不是逐格錄影片）：每一格畫完就把那張原圖放掉，同一時間只解開一張原圖。
         整次匯出的原圖不能全部留在快取裡、永遠不清 —— 20 幾張照片就是將近 1GB，iPhone 存檔時會閃退 */
      const drawPageLayout = async (ctx: CanvasRenderingContext2D, pageIdx: number, layout: LayoutItem, release = false) => {
        const pageOffsetX = pageIdx * targetW;
        {
          const gap = isInsetLayout(layout) ? 0 : layout.gap;
          const radius = isInsetLayout(layout) ? 0 : layout.radius;
          const canvasGap = gap * scaleFactor;
          const canvasRadius = radius * scaleFactor;
          // 整組佈局可能被移動或縮放過，匯出時套用同一個變形
          const lt = layout.t || { x: 0, y: 0, scale: 1 };
          const ltScale = lt.scale || 1;
          const ltRot = lt.rot || 0;
          ctx.save();
          if (lt.x !== 0 || lt.y !== 0 || ltScale !== 1 || ltRot !== 0) {
            ctx.translate(pageOffsetX + targetW / 2 + lt.x * scaleFactor, targetH / 2 + lt.y * scaleFactor);
            // 旋轉與縮放都以佈局中心為軸，跟預覽的 transform-origin: center 一致
            if (ltRot !== 0) ctx.rotate((ltRot * Math.PI) / 180);
            ctx.scale(ltScale, ltScale);
            ctx.translate(-(pageOffsetX + targetW / 2), -targetH / 2);
          }

          // 畫這一頁的版面圖片
          const pageTemplates = TEMPLATE_MAP[layout.images.length] || [];
          const pageActiveTemplate = pageTemplates[layout.templateIndex] || pageTemplates[0] || { name: '預設', rects: [] };

          // 無縫的那種要整組一起合成，照舊一次讀齊；一般佈局改成一格一格讀（見下面的迴圈）
          const seamlessHere = !!layout.seamless && !isInsetLayout(layout);
          const loadedImages = seamlessHere
            ? await Promise.all(layout.images.map(cell => cell.url ? loadExportImage(cell.url) : Promise.resolve(null)))
            : [];

          if (seamlessHere) {
            const box = layoutBox(layout, targetW, targetH);
            const merged = await renderSeamlessLayout(layout.images, pageActiveTemplate.rects.map(r => resolveLayoutRect(r, box.w, box.h, layout.overlaySize)), box.w, box.h, layout.seamlessAmount ?? 0, lutRevision);
            ctx.drawImage(merged, pageOffsetX + (targetW-box.w)/2, (targetH-box.h)/2, box.w, box.h);
            ctx.restore();
            if (release) layout.images.forEach(cell => { if (cell.url) dropExportImage(cell.url); });
            return;
          }

          for (const [idx, rawRect] of pageActiveTemplate.rects.entries()) {
            const cell = layout.images[idx];
            /* 畫這一格的同時先讀下一格（同一時間最多兩張原圖）：存檔速度接近一次全讀，記憶體只多一張 */
            if (release) prefetchExportImage(layout.images.slice(idx + 1).find(c => c?.url)?.url);
            const img = cell?.url ? await loadExportImage(cell.url) : null;
            try {

            // 格子的基本座標，對齊像素避免出現縫（已經加上 pageOffsetX）
            // 與預覽同一套幾何：整體內縮半個間距，格子再各留半個 padding
            const inset = canvasGap / 2;
            /* 佈局可以有自己的長寬比，框不一定等於整頁 —— 跟預覽呼叫同一支
               layoutBox，而且一樣置中，所以匯出跟畫面上長得一模一樣。 */
            const lbox = layoutBox(layout, targetW, targetH);
            const boxX = pageOffsetX + (targetW - lbox.w) / 2;
            const boxY = (targetH - lbox.h) / 2;
            const areaW = Math.max(1, lbox.w - inset * 2);
            const areaH = Math.max(1, lbox.h - inset * 2);
            const rect = resolveLayoutRect(rawRect, areaW, areaH, layout.overlaySize);
            const leftPx = boxX + inset + Math.round(rect.x * areaW);
            const rightPx = boxX + inset + Math.round((rect.x + rect.w) * areaW);
            const topPx = boxY + inset + Math.round(rect.y * areaH);
            const bottomPx = boxY + inset + Math.round((rect.y + rect.h) * areaH);

            const bw = rightPx - leftPx;
            const bh = bottomPx - topPx;
            const bx = leftPx;
            const by = topPx;

            // 套用間距
            const ix = bx + canvasGap / 2;
            const iy = by + canvasGap / 2;
            const iw = bw - canvasGap;
            const ih = bh - canvasGap;

            if (iw <= 0 || ih <= 0) continue;

            /* 這一格自己設了圓角就蓋掉佈局那根共用滑桿（跟預覽同一套） */
            const cellRadius = cell?.imgRadius
              ? cornerR(cell.imgRadius, iw, ih)
              : canvasRadius;

            // 格位先畫實心背景
            ctx.save();
            ctx.beginPath();
            if (ctx.roundRect) {
              ctx.roundRect(ix, iy, iw, ih, cellRadius);
            } else {
              ctx.rect(ix, iy, iw, ih);
            }
            ctx.fillStyle = '#121212';
            ctx.fill();
            ctx.restore();

            if (!cell || !img) continue;

            // 在裁切路徑裡畫圖片
            ctx.save();
            ctx.beginPath();
            if (ctx.roundRect) {
              ctx.roundRect(ix, iy, iw, ih, cellRadius);
            } else {
              ctx.rect(ix, iy, iw, ih);
            }
            ctx.clip();
            ctx.globalAlpha *= (cell.opacity ?? 100) / 100;

            const imgW = img.naturalWidth || img.width;
            const imgH = img.naturalHeight || img.height;

            /* 取景跟預覽完全同一條規則（utils/layoutCellPhoto）：以「沒取整」的
               格子槽（含它那一份間距）計算縮放與位移，照片中心＝格子中心。
               這裡不用扣掉間距、又取整過的內框，縮放係數也要一致
               （×1.015＋0.005 對預覽的 ×1.02），匯出構圖會跟畫面差一點。
               取整只留給上面的裁切框（相鄰格共用同一條像素邊界、不露縫）。 */
            const slotW = rect.w * areaW, slotH = rect.h * areaH;
            const place = cellPhotoPlacement(slotW, slotH, imgW, imgH, cell);
            const finalScale = place.scale;

            /* 套了濾鏡／調節／特效就先算出處理過的那一張，再照原本的裁切與縮放畫上去 —— 跟預覽同一支 applyPhotoFx。
               算的大小＝這張照片在成品裡實際畫出來的像素（跟創意拼圖的匯出同一個原則），不超過原圖：
               不一律用原圖全尺寸（1200 萬像素）算：套柔光之類的特效時顯示卡要開好幾張同樣大的暫存，
               編輯過幾張再存檔就把記憶體撐爆。成品裡多出來的像素本來就會被縮掉，畫質不變 */
            const outK = Math.min(1, finalScale * Math.abs(ltScale || 1));
            const src: CanvasImageSource = hasPhotoFx(cell.fx)
              ? applyPhotoFx(
                  img,
                  Math.max(1, Math.ceil(imgW * outK)),
                  Math.max(1, Math.ceil(imgH * outK)),
                  cell.fx!,
                )
              : img;
            const centerX = boxX + inset + (rect.x + rect.w / 2) * areaW;
            const centerY = boxY + inset + (rect.y + rect.h / 2) * areaH;

            // 套用變形
            ctx.translate(centerX, centerY);

            // 套用使用者的位移（在未旋轉的座標裡算，跟預覽一致）
            ctx.translate(place.dx, place.dy);

            ctx.rotate(place.angle);

            // Scale and draw（整組佈局是一個群組，格內照片跟著一起縮放）
            ctx.scale(finalScale, finalScale);
            ctx.drawImage(src, -imgW / 2, -imgH / 2, imgW, imgH);
            ctx.restore();
            } finally { if (release && cell?.url) dropExportImage(cell.url); }
          }
          ctx.restore();
        }
      };

      // 依畫面上的圖層順序合成：一般圖片是偶數層，佈局是奇數層（見預覽的 zIndex）。
      // minX/maxX 是物件在「整條頁面帶」上的範圍，用來跳過畫不到這一頁的東西。
      const drawJobs: {
        z: number; minX: number; maxX: number;
        isVideo?: boolean; src?: string; motionItem?: FloatingImage;
        /** 設了動畫的佈局（整組當成一張圖片動） */
        layoutMotion?: LayoutItem;
        /** 這一層要畫的第一張原圖（存檔時先讀，見 prefetchExportImage） */
        firstUrl?: string;
        /* live 只有影片那條「一秒要畫三十次」的路會傳（見 LiveDraw） */
        run: (c: CanvasRenderingContext2D, live?: LiveDraw, motionAt?: number) => Promise<void>;
      }[] = [];
      pages.forEach((page, pageIdx) => {
        page.layouts.forEach(lay => {
          const ls = lay.t?.scale ?? 1;
          // 佈局有自己的比例時佔的橫向範圍會比整頁窄，要照它自己的框算
          const lb0 = layoutBox(lay, targetW, targetH);
          // 轉過角度之後佔的橫向範圍會變寬，要用「轉過的外接框」
          const lbw = rotExtent(lb0.w * ls, lb0.h * ls, lay.t?.rot || 0).bw;
          const left = pageIdx * targetW + (targetW - lbw) / 2 + (lay.t?.x || 0) * scaleFactor;
          let waveRaster: HTMLCanvasElement | null = null;
          drawJobs.push({
            z: 59 + (lay.z ?? 0) * 2,
            minX: left,
            maxX: left + lbw,
            layoutMotion: layoutHasMotion(lay) ? lay : undefined,
            firstUrl: lay.images.find(c => c.url)?.url,
            run: async (c, _live, motionAt) => {
              const f = motionAt !== undefined && layoutHasMotion(lay) ? layoutMotionFrame(lay, motionAt) : null;
              if (!f) return drawPageLayout(c, pageIdx, lay, motionAt === undefined);
              if (f.gridWave !== undefined && (f.waveMix ?? 1) > 1e-5) {
                /* 波浪：先把整組佈局畫進一張有安全邊界的離屏畫布，再用跟圖片相同的
                   直條正弦位移貼回來（見下面浮動圖片的波浪）。 */
                const cx = pageIdx * targetW + targetW / 2 + (lay.t?.x || 0) * scaleFactor;
                const cy = targetH / 2 + (lay.t?.y || 0) * scaleFactor;
                const r = ((lay.t?.rot || 0) * Math.PI) / 180, fw = lb0.w * ls, fh = lb0.h * ls;
                const bw = Math.abs(fw * Math.cos(r)) + Math.abs(fh * Math.sin(r)), bh = Math.abs(fw * Math.sin(r)) + Math.abs(fh * Math.cos(r));
                /* 振幅＝完整振幅 × 強度（常駐剛開始的 0.72 秒強度從 0 慢慢加到 1），從 0 平滑長出來。
                   邊界用「完整振幅」算：舊版用「振幅 ÷ 強度」，強度剛開始只有 0.0006，
                   暫存畫布一下變成四萬多像素寬，手機畫不出來 —— 成品裡的圖片就在那一下消失、又冒回來。 */
                const fullAmp = Math.max(2 * scaleFactor, Math.min(Math.max(1, bw) * .055, Math.max(1, bh) * .13)
                  * Math.max(.15, layoutMotionCfg(lay).amp / 100));
                const amplitude = fullAmp * Math.max(0, Math.min(1, f.waveMix ?? 1));
                // 邊界用最大振幅算，佈局本身每一格都一樣 —— 整段匯出只畫一次
                const pad = Math.max(24 * scaleFactor, Math.max(bw, bh) * .22, fullAmp * 2 + 4);
                const W = Math.max(2, Math.ceil(bw + pad * 2)), H = Math.max(2, Math.ceil(bh + pad * 2));
                if (!waveRaster || waveRaster.width !== W || waveRaster.height !== H) {
                  waveRaster = document.createElement('canvas'); waveRaster.width = W; waveRaster.height = H;
                  const og = get2dWide(waveRaster)!;
                  og.imageSmoothingEnabled = true; og.imageSmoothingQuality = 'high';
                  og.translate(W / 2 - cx, H / 2 - cy);
                  await drawPageLayout(og, pageIdx, lay);
                }
                const off = waveRaster;
                const x0 = cx - W / 2, y0 = cy - H / 2;
                const reveal = f.gridReveal === undefined ? 1 : Math.max(0, Math.min(1, f.gridReveal));
                c.save();
                try {
                  c.globalAlpha *= Math.max(0, Math.min(1, f.a));
                  const warped = waveWarp(off, 0, 0, W, H, amplitude, 1.1 / W, -f.gridWave, W * reveal);
                  if (warped) c.drawImage(warped.canvas, 0, 0, warped.w, warped.h, x0, y0 - warped.padY, warped.w, warped.h);
                } finally { c.restore(); }
                return;
              }
              /* 跟預覽同一個變形：佈局中心為軸，先轉到佈局自己的角度，再套動畫的
                 位移（以佈局寬高為單位）、縮放、旋轉，最後轉回來交給原本的畫法。 */
              const cx = pageIdx * targetW + targetW / 2 + (lay.t?.x || 0) * scaleFactor;
              const cy = targetH / 2 + (lay.t?.y || 0) * scaleFactor;
              const rot = ((lay.t?.rot || 0) * Math.PI) / 180;
              c.save();
              try {
                c.translate(cx, cy);
                c.rotate(rot);
                c.translate(f.dx * lb0.w * ls, f.dy * lb0.h * ls);
                c.scale(f.k * (f.fx ?? 1), f.k);
                c.rotate((f.rot * Math.PI) / 180);
                c.rotate(-rot);
                c.translate(-cx, -cy);
                c.globalAlpha *= Math.max(0, Math.min(1, f.a));
                await drawPageLayout(c, pageIdx, lay);
              } finally { c.restore(); }
            },
          });
        });
      });
      floatingImages.forEach((fImg, i) => {
        if (fImg.slot) return;   // 範本裡還沒放照片的空格子：跟空的佈局格一樣，成品裡不畫
        const adjustedX = fImg.x;
        const fw = fImg.width * scaleFactor;
        const cx = adjustedX * scaleFactor + fw / 2;
        /*
          轉過角度之後「外接框」的半寬 —— 要用外接『框』，不能用外接『圓』。
          外接圓的半徑是 hypot(寬, 高)/2，滿版的圖層算出來會比實際寬 60% 以上，
          範圍直接吃進隔壁那一頁 —— 影片旁邊那一頁就會被判定成「這頁有影片」，
          結果整頁被當成影片輸出。
        */
        const rad = ((fImg.rotation || 0) * Math.PI) / 180;
        const half = (Math.abs(fImg.width * Math.cos(rad)) + Math.abs(fImg.height * Math.sin(rad)))
          * fImg.scale * scaleFactor / 2;
        drawJobs.push({
          z: 60 + i * 2,
          minX: cx - half,
          maxX: cx + half,
          isVideo: !!fImg.isVideo,
          src: fImg.src,
          // 文字、圖形沒有原圖；影片不先讀
          firstUrl: fImg.isVideo || fImg.text !== undefined || fImg.shape ? undefined : fImg.src,
          motionItem: fImg,
          /* 裁在自己那一頁裡面。貼齊畫布邊緣時圖層會刻意往外多蓋半個像素
             （不然預覽會露出一條抗鋸齒的白縫），預覽有 overflow:hidden 擋著，
             但匯出是把所有頁面畫在同一張長畫布上、沒有任何裁切 ——
             多出來的那半個像素就跑到隔壁那一頁去了。 */
          run: async (c, live, motionAt) => {
            /* 裁切範圍是「這個圖層真正橫跨到的每一頁」，不是只有一頁 ——
               只裁一頁的話，刻意跨在兩頁上的物件會被切掉一半。
               判斷跨頁時留 1.5px 的容差：貼齊邊緣時圖層會往外多蓋半個像素
               （不然預覽會露出抗鋸齒的白縫），那半個像素不能被當成「跨頁」。 */
            const TOL = 1.5 * scaleFactor;
            /* 左右邊界要用「中心 ± 一半」，而且是**縮放與旋轉之後**的那個一半 ——
               也就是上面 minX／maxX 用的同一組數字。

               這裡不能是「沒有縮放時的左邊」＋「縮放後的寬度」。CSS 的 scale
               是以中心為原點的，所以那一段整個往右偏了 寬×(倍率-1)÷2：
               放大過的圖層，這裡算出來的頁碼就跟 minX／maxX 對不起來 ——
               某一頁被判定成「這一頁有影片」（照 minX／maxX），畫的時候卻被
               這個裁切框整片切掉。那一頁錄出來就只剩靜止的底圖，
               也就是「影片跨頁時有一頁變成靜止的」「套了形狀的影片在 IG 預覽
               與成品都不會動」（一般預覽走的是 DOM，沒有這道裁切，所以正常）。 */
            const lx = cx - half;
            const rx = cx + half;
            const last = Math.max(0, pages.length - 1);
            const p0 = Math.min(last, Math.max(0, Math.floor((lx + TOL) / targetW)));
            const p1 = Math.min(last, Math.max(p0, Math.floor((rx - TOL) / targetW)));
            c.save();
            c.beginPath();
            c.rect(p0 * targetW, 0, (p1 - p0 + 1) * targetW, targetH);
            c.clip();
            try {
              const frame = motionAt === undefined || !hasConfiguredMotion(fImg)
                ? null
                : frameForItem(fImg, i, motionAt);
              await drawFloatingLayers(sources, c, [fImg], scaleFactor, live, frame, motionAt === undefined);
            } finally {
              c.restore();
            }
          },
        });
      });
      /* 畫筆同樣走圖層工作佇列，預覽與匯出共用原始點列；不先點陣化，
         因此輸出放大後仍是銳利的向量筆畫。 */
      brushStrokes.forEach((stroke, i) => {
        if (!stroke.points.length) return;
        const exportPoint = (p: ClassicBrushPoint) => ({
          x: p.x * scaleFactor,
          y: p.y * scaleFactor,
        });
        const ep = stroke.points.map(exportPoint);
        const xs = ep.map(p => p.x), pad = stroke.width * scaleFactor;
        drawJobs.push({
          z: 60 + stroke.z * 2,
          minX: Math.min(...xs) - pad,
          maxX: Math.max(...xs) + pad,
          run: async c => {
            c.save();
            c.beginPath();
            c.moveTo(ep[0].x, ep[0].y);
            if (ep.length === 1) c.lineTo(ep[0].x + .01, ep[0].y + .01);
            for (let j = 1; j < ep.length - 1; j++) {
              const p = ep[j], n = ep[j + 1];
              c.quadraticCurveTo(p.x, p.y, (p.x + n.x) / 2, (p.y + n.y) / 2);
            }
            if (ep.length > 1) c.lineTo(ep[ep.length - 1].x, ep[ep.length - 1].y);
            c.strokeStyle = stroke.color;
            c.lineWidth = stroke.width * scaleFactor;
            c.lineCap = 'round'; c.lineJoin = 'round';
            c.globalAlpha *= stroke.kind === 'highlight' ? .36 : stroke.kind === 'pencil' ? .82 : 1;
            if (stroke.kind === 'dash') c.setLineDash([Math.max(4, stroke.width * 1.4) * scaleFactor, Math.max(3, stroke.width) * scaleFactor]);
            if (stroke.kind === 'highlight') { c.shadowColor = stroke.color; c.shadowBlur = 2.3 * scaleFactor; }
            if (stroke.kind === 'normal' && stroke.hardness < 100) c.shadowBlur = (100 - stroke.hardness) / 100 * stroke.width * .36 * scaleFactor;
            c.stroke();
            c.restore();
          },
        });
      });
      drawJobs.sort((x, y) => x.z - y.z);

      /**
       * 有影片圖層的那一頁輸出影片。
       *
       * 錄影是即時的（一秒要交出 30 張畫面），所以不會用匯出照片那個
       * 動輒 3000px 的解析度，而是壓到長邊 1280；而且先把「不是影片」的東西
       * 各畫成一張靜態底圖（影片下面一張、上面一張），每一帧只要貼兩張圖
       * ＋畫影片，才跟得上即時錄影。
       */
      /* 這一批一共要錄幾頁影片、現在錄完第幾頁 —— 進度是整批一起算的，
         三頁影片就是 0→100 跑一次，不是每頁各跑一次。 */
      let vidTotal = 0, vidDone = 0;
      /**
       * 把「這一頁要逐帧合成」需要的東西準備好：影片下面那一層、上面那一層、
       * 影片來源，以及一支 composite()。
       *
       * 錄影（匯出）與 IG 預覽的即時畫面共用這一份 —— 兩邊看到的東西
       * 是同一條程式碼畫出來的，不可能長得不一樣。
       */
      const preparePageVideo = async (pageIdx: number, pageLeft: number, realtime = false) => {
        const pageJobs = drawJobs.filter(j =>
          j.maxX > pageLeft + 0.5 && j.minX < pageLeft + targetW - 0.5);
        const videoJobs = pageJobs.filter(j => j.isVideo);
        const animated = pageJobs.filter(j => (j.motionItem && hasConfiguredMotion(j.motionItem)) || j.layoutMotion);
        /* 正式錄影仍維持長邊 1280，避免 iOS 即時編碼耗盡記憶體；IG 的 live
           預覽不經編碼，必須保留 Retina 所需的實體像素。舊版把兩者一起壓到
           1280，3:4 頁實際只剩 960px 寬，細字、符號與小圖形必然被放糊。 */
        /* 正式輸出：解析度＝匯出設定選的畫質（短邊 720／1080／1440／2160，見 videoScaleFor）。
           現在是逐格輸出（不是即時錄影），不必再為了即時編碼把長邊壓到 1280 */
        const k = opts?.live ? Math.min(1, 2400 / Math.max(targetW, targetH))
          : realtime ? Math.min(videoScaleFor(videoExportQuality, targetW, targetH), 1280 / Math.max(targetW, targetH))
          : videoScaleFor(videoExportQuality, targetW, targetH);
        // 編碼器要求偶數邊長
        const VW = Math.max(2, Math.round(targetW * k / 2) * 2);
        const VH = Math.max(2, Math.round(targetH * k / 2) * 2);

        const rc = document.createElement('canvas');
        rc.width = VW; rc.height = VH;
        const rg = rc.getContext('2d')!;
        rg.imageSmoothingEnabled = true;
        rg.imageSmoothingQuality = 'high';

        // 有影片時循環長度只能等於影片；純動畫頁則用該頁最晚完成的進場＋停留。
        const vids = videoJobs.map(j => getPreviewVideo(j.src!));
        await Promise.all(vids.map(v => new Promise<void>(res => {
          if (v.readyState >= 1) return res();
          const on = () => { v.removeEventListener('loadedmetadata', on); res(); };
          v.addEventListener('loadedmetadata', on);
          setTimeout(on, 3000);
        })));
        const motionEnd = animated.reduce((end, job) => {
          const cfg = job.motionItem ? timedMotionConfig(job.motionItem) : layoutMotionCfg(job.layoutMotion!);
          return cfg.in === 'none' ? end : Math.max(end, cfg.delay + Math.max(.01, isFancyMotion(cfg.in) ? fancyEntryDur(cfg.dur) : cfg.dur));
        }, 1.2) + Math.max(0, pages[pageIdx]?.motionHold ?? 8);
        const dur = vids.length
          ? Math.min(15, Math.max(...vids.map(v => (isFinite(v.duration) && v.duration > 0 ? v.duration : 3))))
          : motionEnd;
        /*
          倒回開頭，而且要等到「真的有畫面可以畫」（readyState ≥ HAVE_CURRENT_DATA）。
          只等 loadedmetadata 的話只有長寬、還沒有任何一帧，畫上去是空的。
        */
        await Promise.all(vids.map(v => new Promise<void>(res => {
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            v.removeEventListener('loadeddata', check);
            v.removeEventListener('seeked', check);
            v.removeEventListener('canplay', check);
            res();
          };
          const check = () => { if (v.readyState >= 2) finish(); };
          v.addEventListener('loadeddata', check);
          v.addEventListener('seeked', check);
          v.addEventListener('canplay', check);
          try { v.currentTime = 0; } catch { /* ignore */ }
          check();
          setTimeout(finish, 3000);
        })));

        /* 每格都走與預覽相同的 objectMotionFrame；靜態、影片及動畫物件按原本
           z 順序一起合成，才不會因拆成上下兩張底圖而讓動畫物件穿層。 */
        const live: LiveDraw = { k: VW / targetW, cache: new Map() };
        const composite = async (motionAt = 0) => {
          rg.setTransform(1, 0, 0, 1, 0, 0);
          rg.globalAlpha = 1;
          rg.globalCompositeOperation = 'source-over';
          rg.clearRect(0, 0, VW, VH);
          rg.fillStyle = pages[pageIdx].bgColor || '#ffffff';
          rg.fillRect(0, 0, VW, VH);
          paintPattern(rg, VW, VH, pagePattern(pages[pageIdx]));
          rg.save();
          try {
            rg.scale(VW / targetW, VH / targetH);
            rg.translate(-pageLeft, 0);
            for (const job of pageJobs) await job.run(rg, live, motionAt);
          } finally {
            rg.restore();
          }
        };
        /*
          先把第一帧合成上去再開始錄。captureStream 會把「開始錄的當下」畫布上
          的內容當成第一帧 —— 畫布還是空的就會錄到一段黑畫面，而第一次合成又
          特別慢（要載入影片、解碼、套濾鏡），黑掉的那段就更長。
        */
        // 開始錄製計時前先預熱字形遮罩和特效畫布。
        // 不然透明的開場畫格會把所有第一次使用的工作都推到第一個看得到的畫格，錄出來的開頭會空白太久
        await composite(Math.min(dur * .5, 1.2));
        await composite(0);

        return { rc, composite, dur, vids };
      };

      const recordPageVideo = async (pageIdx: number, pageLeft: number): Promise<string> => {
        let { rc, composite, dur, vids } = await preparePageVideo(pageIdx, pageLeft);

        /* 逐格輸出（見 utils/frameExactVideo）：每一格先把影片停在那個時間點、
           合成完才交給編碼器，時間戳是算出來的 —— 合成多慢都不會掉格，
           成品頁播的、存下來的都是順的。做不到（沒有 WebCodecs）才走下面的即時錄影。 */
        if (canEncodeFrames()) {
          const fps = videoExportFps || preferredVideoFrameRate(vids);
          const wasPlaying = vids.map(v => !v.paused);
          try {
            let blob = await encodeCanvasFrames({
              canvas: rc, fps, frames: Math.max(1, Math.round(dur * fps)), bitrate: videoBitrateFor(rc.width, rc.height, fps),
              type: videoExportFormat === 'mov' ? 'video/quicktime' : 'video/mp4',
              // 取每一格的正中間，不會因為浮點誤差拿到前一格
              draw: async (_i, t) => { if (vids.length) await seekVideosTo(vids, t + .5 / fps); await composite(t); },
              onProgress: f => setVideoProg(Math.max(0, Math.min(1, (vidDone + f) / Math.max(1, vidTotal)))),
              aborted: () => videoAbortRef.current || cancelled(),
              audioSources: vids.length ? vids : undefined,   // 原聲：App 裡原生編碼時混進成品（這一頁上的影片）
            });
            /* 播不出來的檔案不交出去：當作這條路失敗，改走下面的即時錄影 */
            if (blob && !videoAbortRef.current && !cancelled() && !(await videoReachesEnd(blob, dur))) {
              throw new IncompleteVideoError(`第 ${pageIdx + 1} 頁影片不完整，請重試`);
            }
            if (blob || videoAbortRef.current || cancelled()) {
              vidDone++;
              return blob ? URL.createObjectURL(blob) : '';
            }
          } catch (error) {
            if (error instanceof IncompleteVideoError) throw error;
            // 編碼器不可用時保留既有即時錄影路徑。
          }
          finally {
            vids.forEach((v, i) => { if (wasPlaying[i]) { try { v.play().catch(() => {}); } catch { /* ignore */ } } });
          }
          await seekVideosTo(vids, 0);
          await composite(0);
        }
        /* 退到即時錄影：長邊壓回 1280（跟以前一樣）。即時錄影要在時間內畫完每一格，
           編碼器和畫布同時佔記憶體，太大會掉格，iPhone 上甚至可能被系統關掉 */
        if (Math.max(rc.width, rc.height) > 1280) {
          rc.width = 0; rc.height = 0;
          ({ rc, composite, dur, vids } = await preparePageVideo(pageIdx, pageLeft, true));
        }

        if (typeof MediaRecorder === 'undefined') throw new Error('此裝置無法錄製影片');
        const mime = collageVideoMime(videoExportFormat);
        if(!mime)throw Error('此裝置不支援所選的影片格式');
        const stream = rc.captureStream(videoExportFps||preferredVideoFrameRate(vids));
        const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: videoBitrateFor(rc.width, rc.height, videoExportFps || preferredVideoFrameRate(vids)) });
        const finishRecording = collectRecording(rec, mime);
        rec.start();
        // 錄影開始之後才播，第一帧才會剛好是影片的第 0 秒
        vids.forEach(v => { try { v.play().catch(() => {}); } catch { /* ignore */ } });

        const t0 = performance.now();
        await new Promise<void>((resolve, reject) => {
          const frame = async () => {
            const el = performance.now() - t0;
            try { await composite(el / 1000); }
            catch (error) {
              if (rec.state !== 'inactive') rec.stop();
              stream.getTracks().forEach(track => track.stop());
              reject(error);
              return;
            }
            // 整批的進度＝(已錄完的頁數 + 這一頁錄到幾成) ÷ 總共要錄的頁數
            const local = Math.max(0, Math.min(1, el / (dur * 1000)));
            setVideoProg(Math.max(0, Math.min(1, (vidDone + local) / Math.max(1, vidTotal))));
            if (el >= dur * 1000 || videoAbortRef.current || cancelled()) return resolve();
            requestAnimationFrame(frame);
          };
          requestAnimationFrame(frame);
        });
        if (rec.state !== 'inactive') rec.stop();
        stream.getTracks().forEach(track => track.stop());
        if (videoAbortRef.current || cancelled()) return '';
        const blob = await finishRecording();
        if (!await videoReachesEnd(blob, dur)) throw new Error(`第 ${pageIdx + 1} 頁影片不完整，請重試`);
        vidDone++;
        return URL.createObjectURL(blob);
      };

      /**
       * IG 預覽用的「活的」那一頁：不錄影，直接把這一頁持續合成到一張畫布上，
       * 那張畫布掛到畫面上讓瀏覽器合成。
       *
       * 不先用 MediaRecorder 錄一段再放。錄影是**即時**的 ——
       * 八秒的片子就得等八秒才會開始動（主人說的「要等很久才播」），
       * 而且錄的時候編碼器跟合成搶同一顆 CPU，錄出來的東西本身就是掉格的
       * （「播起來很卡」）。
       * 現在打開的當下就在動，而且畫面是即時合成的，不會有掉格被烤進檔案裡。
       */
      const livePageCanvas = async (pageIdx: number, pageLeft: number) => {
        const { rc, composite, vids } = await preparePageVideo(pageIdx, pageLeft);
        vids.forEach(v => { try { v.play().catch(() => {}); } catch { /* ignore */ } });
        let alive = true, busy = false, raf = 0, fails = 0;
        const started = performance.now();
        /* 偶爾一格合成失敗：下一格照常再畫（會自己恢復）；連續 3 格都失敗就停下不再空轉，改回靜態畫面並告知（R16） */
        const page: NonNullable<LivePage> = { canvas: rc, stop: () => {
          if (!alive) return;                     // 停幾次都只釋放一次
          alive = false;
          cancelAnimationFrame(raf);
          rc.width = rc.height = 0;
          if (--running === 0) { sources.dispose(); const qa = (window as any).__abaiLiveQA; if (qa) qa.disposed++; }
        } };
        const tick = () => {
          if (!alive) return;
          raf = requestAnimationFrame(tick);
          if (busy) return;                       // 上一格還沒畫完就跳過，不要堆積
          busy = true;
          const qa = (window as any).__abaiLiveQA; if (qa) qa.calls++;
          const draw = qa?.failNext > 0 ? (qa.failNext--, Promise.reject(new Error('qa'))) : composite((performance.now() - started) / 1000);
          draw.then(() => { fails = 0; }, () => {
            if (++fails >= 3 && alive) { page.failed = true; page.stop(); try { page.onFail?.(); } catch { /* */ } }
          }).then(() => { busy = false; });
        };
        raf = requestAnimationFrame(tick);
        running++;
        return page;
      };

      // 每頁各自輸出一張畫布：解析度不再被頁數瓜分，跨頁的東西靠平移座標接續。
      if (!silent) {
        setVideoProg(null);
        setVideoLabel('正在匯出成品');
      }
      const kinds: ('image' | 'video')[] = [];
      /**
       * 這一頁上面真的有影片嗎。
       * 留 0.5px 的容差：滿版的影片剛好切齊頁面邊界，浮點誤差會讓隔壁那一頁
       * 也算「碰到了」，那一頁就會被誤判成影片頁。
       */
      const VIDEO_EDGE_EPS = 0.5;
      const pageHasVideo = (pageIdx: number) => {
        const left = pageIdx * targetW;
        return drawJobs.some(j =>
          (j.isVideo || (j.motionItem && hasConfiguredMotion(j.motionItem)) || !!j.layoutMotion)
          && j.maxX > left + VIDEO_EDGE_EPS && j.minX < left + targetW - VIDEO_EDGE_EPS);
      };
      /* 先數過一遍：有幾頁是影片。
         一頁都沒有 → 不顯示百分比（純圖片本來就很快，只留轉圈）；
         每一頁都是影片 → 文案「正在匯出影片」；
         有影片也有圖片 → 文案「正在匯出成品」。 */
      /* live 那條路不錄影（改成現場合成），所以也沒有「錄到第幾成」可言 —— 算 0。 */
      const videoPages = (stillOnly || live) ? 0 : pages.reduce(
        (n, _p, i) => n + (pageHasVideo(i) ? 1 : 0), 0);
      vidTotal = videoPages;
      /* stillOnly 時根本不會去錄影片，那個進度畫面就不能跳出來
         （它是整片蓋住的一層，閃一下很明顯）。 */
      if (videoPages > 0) {
        setVideoLabel(videoPages === pages.length ? '正在匯出影片' : '正在匯出成品');
        setVideoProg(0);
      }

      // 有影片的那一頁輸出影片、沒有影片的那一頁照舊輸出無損 PNG，各出各的
      for (let pageIdx = 0; pageIdx < pages.length; pageIdx++) {
        // 按了取消就別再做下一頁 —— 多頁時剩下的每一頁都要再等一輪錄影
        if (cancelled()) return;
        const pageLeft = pageIdx * targetW;
        const hasVideo = pageHasVideo(pageIdx);
        if (hasVideo && live) {
          // 現場合成：畫布留給呼叫端，這一頁再往下走一次，出一張靜態圖當底
          livePages[pageIdx] = await livePageCanvas(pageIdx, pageLeft);
        } else if (hasVideo && !stillOnly) {
          urls.push(await recordPageVideo(pageIdx, pageLeft));
          kinds.push('video');
          continue;
        }
        if (tiled) {
          const pg = pages[pageIdx];
          const onPageT = drawJobs.filter(job => !(job.maxX <= pageLeft || job.minX >= pageLeft + targetW));
          const res = await exportTiled(targetW, targetH, 16, async (tc, win) => {
            tc.width = win.w; tc.height = win.h;
            const g = get2dWide(tc)!;
            g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
            g.translate(-win.x, -win.y);
            g.fillStyle = pg.bgColor || '#ffffff';
            g.fillRect(0, 0, targetW, targetH);
            paintPattern(g, targetW, targetH, pagePattern(pg));
            g.save();
            g.translate(-pageLeft, 0);
            // 只畫碰得到這一塊的圖層；照片每塊各讀一次（不同時留著整頁的原圖，記憶體跟整張存一樣）
            const jobs = onPageT.filter(job => !(job.maxX <= pageLeft + win.x || job.minX >= pageLeft + win.x + win.w));
            for (const [n, job] of jobs.entries()) { prefetchExportImage(jobs[n + 1]?.firstUrl); await job.run(g); }
            g.restore();
          }, imageExportFormat === 'jpg' ? 'jpeg' : imageExportFormat, imageExportFormat === 'jpg' ? 1 : 0.97);
          if (!res) {
            stabilityLog(`版面分塊存檔沒成功，改用整張存（${targetW}×${targetH}）：${lastTiledFailure}`);
            return handleExport({ ...opts, noTile: true });
          }
          stabilityLog(`ℹ️ 版面分塊存檔：第 ${pageIdx + 1} 頁 ${targetW}×${targetH}（${(targetW * targetH / 1e6).toFixed(1)}MP）`);
          urls.push(res.url);
          if (res.preview) previewOf[res.url] = res.preview;
          kinds.push('image');
          continue;
        }
        canvas.width = targetW;
        canvas.height = targetH;
        ctx.clearRect(0, 0, targetW, targetH);
        ctx.fillStyle = pages[pageIdx].bgColor || '#ffffff';
        ctx.fillRect(0, 0, targetW, targetH);
        paintPattern(ctx, targetW, targetH, pagePattern(pages[pageIdx]));   // 紋理跟底色是一組的（每頁各自）

        ctx.save();
        ctx.translate(-pageLeft, 0);
        const onPage = drawJobs.filter(job => !(job.maxX <= pageLeft || job.minX >= pageLeft + targetW));
        for (const [n, job] of onPage.entries()) {
          // 畫這一層的同時先讀下一層的第一張原圖（見 prefetchExportImage）
          prefetchExportImage(onPage[n + 1]?.firstUrl);
          if (cancelled()) return;
          await job.run(ctx);
        }
        ctx.restore();

        /* 一定要走 canvasToUrl，不能直接叫 toBlob：畫布很大又碰上記憶體吃緊時，
           iOS 的 toBlob 有機會永遠不回來（見 utils/blobUrl 的看門狗）——
           那時候整個匯出就停在「正在匯出成品」，而那一層蓋著返回鍵。 */
        const format=opts?.onPage?'jpg':silent?'png':imageExportFormat;
        const url = format==='heic'?await exportHeic(canvas):await canvasToUrl(canvas,format==='jpg'?'image/jpeg':'image/png',opts?.onPage?.92:1);
        if (!url) throw new Error('Blob creation failed');
        if (opts?.onPage) { opts.onPage(pageIdx, url); continue; }
        urls.push(url);
        kinds.push('image');
      }

      if (opts?.onPage) return;
      if (urls.length === 0) throw new Error('Blob creation failed');
      if (cancelled()) return;
      if (silent) {
        published = true;
        return { urls, kinds, live: live ? livePages : undefined };
      }
      setVideoProg(null);
      if (opts?.page) {
        published = true; dropUrls(Object.values(previewOf)); setExportState('idle');
        const id = projectIdRef.current; archivedOutputRef.current = { output: urls[0], done: archiveLayoutProject(latestDraftRef.current, id), id };
        setTimeout(() => trimMemory('background'), 400);   // 匯出是記憶體用最多的時候，做完先把可以重建的快取放掉
        return { urls, kinds };
      }
      finalImagesRef.current.forEach(u => URL.revokeObjectURL(u));
      Object.keys(finalPreviewsRef.current).map(k => finalPreviewsRef.current[k]).forEach(u => URL.revokeObjectURL(u));
      finalPreviewsRef.current = previewOf; setFinalPreviews(previewOf);
      finalImagesRef.current = urls;
      setFinalImages(urls);
      setFinalKinds(kinds);
      published = true;
      setArchiveFailed(false);
      setExportState('success');
      const snapshot = latestDraftRef.current;
      const id = projectIdRef.current;
      const done = archiveLayoutProject(snapshot, id);
      archivedOutputRef.current = { output: urls[0], done, id };
      void done.then(ok => {
        if (exportRunRef.current === runId) setArchiveFailed(!ok);
      });
    } catch (err) {
      if (cancelled()) return;
      console.error(err);
      if (silent) return;
      setVideoProg(null);
      if (opts?.page) { setExportState('idle'); throw err; }
      alert('存檔失敗，請重試');
      setExportState('idle');
    } finally {
      if (!published) {
        dropUrls(urls);
        dropUrls(Object.values(previewOf));
        livePages.forEach(l => l?.stop());
      }
      opts?.signal?.removeEventListener('abort', sources.dispose);
      if (!running) sources.dispose();
      if (mainCanvas) mainCanvas.width = mainCanvas.height = 0;
    }
  };
  /* 開發模式探針：分塊存檔比對（tests/native-parity/scene/layout-tiled.cjs）直接叫匯出拿每一頁的網址 */
  if (import.meta.env.DEV) (window as any).__abaiLayoutExportProbe = handleExport;
  /* 實機測試掛勾（R27 文字跨頁接縫）：只讀狀態、叫既有的新增文字與靜音匯出，不改任何流程；離開拼圖就拿掉 */
  useEffect(() => {
    (window as any).__abaiLayoutQA = {
      pageAction: (idx: number, id: string) => crossPageActionQA.current(idx, id),
      stack: () => stackQA.current(),
      raiseLayout: (id: string) => moveInStackQA.current('layout', id, 1),
      importMedia: (files: File[]) => importCrossMediaQA.current(files),
      pages: () => pages.length, previewW, previewH,
      /* 僅供專業測試：把合成測試浮圖填進指定的空佈局 */
      filledTestLayout: (id: string) => !floatingImages.length && pages.some(p => p.layouts.some(l =>
        l.id === id && l.images.length > 0 && l.images.every(c => c.url && c.naturalWidth && c.naturalHeight))),
      fillTestLayout: async (id: string, files: File[]) => {
        /* 只在專業測試進行中可用（測試會先掛上 __abaiQAFiles）；一般使用時呼叫一律拒絕 */
        if (typeof (window as any).__abaiQAFiles !== 'function') throw Error('僅限專業測試');
        const layout = pages.flatMap(p => p.layouts).find(l => l.id === id);
        if (!layout || !layout.images.length || layout.images.some(c => c.url) ||
            !files.length || floatingImages.length !== files.length || floatingImages.some(f => !f.src || f.text || f.sym))
          throw Error(`需空白佈局與完整測試照片（格子 ${layout?.images.length ?? '沒有'}、已有照片的 ${layout?.images.filter(c => c.url).length ?? 0}、浮圖 ${floatingImages.length}／${files.length}）`);
        const pics = await Promise.all(floatingImages.map(async (f, i) => {
          const img = new Image();
          try {
            img.src = f.src;
            await img.decode();
            return {url: f.src, file: files[i], naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight};
          } finally { img.removeAttribute('src'); }
        }));
        setPages(ps => ps.map(p => ({...p, layouts: p.layouts.map(l => l.id !== id ? l : {
          ...l, images: l.images.map((c, i) => ({...c, ...pics[i % pics.length]}))
        })})));
        setFloatingImages([]);
      },
      /* 12/21 只讀：佈局每一格現在是哪張照片（長按互換測試核對兩格有沒有對調） */
      cellUrls: (id: string) => pages.flatMap(p => p.layouts).find(l => l.id === id)?.images.map(c => c.url || '') ?? [],
      addPage: () => addPageBtnRef.current?.click(),
      addText: (init?: Partial<FloatingImage>) => handleAddTextLayer(init),
      /* 僅供專業測試：跟點符號面板同一條路 */
      addSymbol: (txt: string) => handleAddSymbolLayer(txt),
      /* 僅供專業測試：直接走縮放每一格的那條式子（量網頁自己要花多久） */
      zoomStep: (z: number) => zoomFrame(z, { anchorC: previewW / 2, anchorPx: containerSize.width / 2 }),
      /* 僅供專業測試：現在亮著幾條對齊線 */
      guideCount: () => JSON.parse(guideKeyRef.current).length,
      /* 僅供專業測試：跟長按頁面按鈕同一條路（開始、移動、放手） */
      pageSort: (step: 'begin' | 'move' | 'end', x: number, idx = 0) => step === 'begin' ? beginDirectPageDrag(idx, x) : step === 'move' ? moveDirectPageDrag(x) : endDirectPageDrag(),
      /* 僅供專業測試：把測試照片擺到指定位置（白縫測試要剛好貼齊、或差零點零幾）；只動位置、大小、上下順序 */
      placeFloats: (list: { i: number; x: number; y: number; width: number; height: number }[]) => {
        if (typeof (window as any).__abaiQAFiles !== 'function') throw Error('僅限專業測試');
        /* 一次最多匯入 20 張：要更多時用已經有的那幾張再複製（各自獨立的物件） */
        setFloatingImages(old => list.map(({ i, ...box }) => ({ ...(old[i] ?? { ...old[i % old.length], id: `img-qa-${i}-${Math.random().toString(36).slice(2, 8)}` }), ...box, scale: 1, rotation: 0 })));
      },
      /* 僅供專業測試：每一組佈局現在的位置（跟 floats 同一種寫法）；poseLayout 擺到指定的樣子 */
      layouts: () => pages.flatMap((p, i) => p.layouts.map(l => { const b = layoutBox(l, previewW, previewH); return { id: l.id, x: (i + .5) * previewW + (l.t?.x || 0) - b.w / 2, y: previewH / 2 + (l.t?.y || 0) - b.h / 2, width: b.w, height: b.h, scale: l.t?.scale ?? 1, rotation: l.t?.rot || 0, cells: l.images.map(c => [c.url?.slice(-6), c.zoom, c.offsetX, c.offsetY, c.rotation]) }; })),
      /** 專業測試：直接設定佈局、某一格的照片；選中某一格 */
      patchLayout: (id: string, patch: any) => { if (typeof (window as any).__abaiQAFiles !== 'function') throw Error('僅限專業測試'); setPages(ps => ps.map(p => ({ ...p, layouts: p.layouts.map(l => l.id === id ? { ...l, ...(typeof patch === 'function' ? patch(l) : patch) } : l) }))); },
      poseCell: (id: string, i: number, patch: any) => { if (typeof (window as any).__abaiQAFiles !== 'function') throw Error('僅限專業測試'); setPages(ps => ps.map(p => ({ ...p, layouts: p.layouts.map(l => l.id === id ? { ...l, images: l.images.map((c, n) => n === i ? { ...c, ...patch } : c) } : l) }))); },
      cells: (id: string) => pages.flatMap(p => p.layouts).find(l => l.id === id)?.images.map(c => ({ zoom: c.zoom, offsetX: c.offsetX, offsetY: c.offsetY, rotation: c.rotation })) ?? [],
      selectCell: (id: string, i: number) => { setSelectedFloatingId(null); setSelectedLayoutId(id); setSelectedIndex(i); },
      poseLayout: (id: string, t: { x: number; y: number; scale: number; rot: number }) => { if (typeof (window as any).__abaiQAFiles !== 'function') throw Error('僅限專業測試'); setPages(ps => ps.map(p => ({ ...p, layouts: p.layouts.map(l => l.id === id ? { ...l, t: { ...l.t, ...t } } : l) }))); },
      floats: () => floatingImages.map(f => ({ id: f.id, x: f.x, y: f.y, width: f.width, height: f.height, text: f.text, scale: f.scale, rotation: f.rotation })),
      /* 僅供專業測試：第 i 張照片的樣式、位置（樣式的預覽與存檔要逐種比對）；photo 讀回那一張的全部設定 */
      styleFloat: (i: number, patch: Partial<FloatingImage>) => {
        if (typeof (window as any).__abaiQAFiles !== 'function') throw Error('僅限專業測試');
        setFloatingImages(old => old.map((f, k) => k === i ? { ...f, ...patch } : f));
      },
      photo: (i: number) => { const { file, ...rest } = (floatingImages[i] ?? {}) as any; return rest; },
      /* 僅供專業測試：這一份做成範本的內容 */
      template: () => { if (typeof (window as any).__abaiQAFiles !== 'function') throw Error('僅限專業測試'); return templateFile(latestDraftRef.current).text(); },
      pageColors: () => pages.map(p => p.bgColor),
      paintPage: (i: number, bgColor: string) => { if (typeof (window as any).__abaiQAFiles !== 'function') throw Error('僅限專業測試'); setPages(ps => ps.map((p, n) => n === i ? { ...p, bgColor } : p)); },
      selected: () => selectedFloatingId,
      deselect: () => crossDeselect(),
      /* 僅供專業測試：原生縮放那一層的狀態 */
      stage: () => crossStage,
      /* 僅供專業測試：第 i 頁照原樣畫成圖（交給原生移動用的那張），d＝一個 CSS 點幾個像素 */
      stagePicture: (i: number, d: number) => { const c = document.createElement('canvas'); c.width = Math.round(previewW * d); c.height = Math.round(previewH * d); return vectorScene.capture(c, { x: i * previewW, y: 0, width: previewW, height: previewH }) ? c : null; },
      exportStill: () => handleExport({ silent: true, stillOnly: true }),
    };
  });
  useEffect(() => () => { delete (window as any).__abaiLayoutQA; }, []);

  const crossSelected = floatingImages.find(f => f.id === selectedFloatingId);
  /* 選中照片（或影片、佈局裡的一格）：下排換成這張照片要用的按鈕 */
  const crossCell = !crossSelected && selectedLayoutId && selectedIndex !== null ? activePage.layouts.find(l => l.id === selectedLayoutId)?.images[selectedIndex] : undefined;
  const crossPhotoKind = crossSelected ? (crossSelected.text === undefined && !crossSelected.shape ? (crossSelected.isVideo ? 'video' : 'photo') : null) : crossCell?.url ? 'cell' : null;
  const crossPhotoTools = !crossPhotoKind ? null : ([
    ['photo-replace', '替換', 'abai.dock.photo-replace', PhotoReplaceIcon],
    ['photo-edit', '編輯', 'abai.dock.photo-edit', PhotoEditIcon],
    /* 佈局裡的格子由佈局決定外形，沒有自己的樣式 */
    ...(crossPhotoKind !== 'cell' ? [['photo-style', '樣式', 'abai.dock.photo-style', PhotoStyleIcon] as const] : []),
    /* 影片不能一鍵去背 */
    ...(crossPhotoKind !== 'video' ? [['photo-cutout', '去背', 'abai.dock.photo-cutout', PhotoCutoutIcon] as const] : []),
  ] as (readonly [string, string, string, React.FC<any>])[]).filter(t => !crossSelected?.slot || t[0] === 'photo-replace');   // 空格子只能放照片
  const crossPhotoTool = (id: string) => {
    if (id === 'photo-replace') {
      if (crossPhotoKind === 'cell') { setSlotToUpload(selectedIndex); replaceInputRef.current?.click(); }
      else (crossPhotoKind === 'video' ? swapVideoInputRef : swapPhotoInputRef).current?.click();
    } else if (id === 'photo-cutout') void cutoutSelected();
    else {
      crossEdit(id === 'photo-style');
    }
  };
  /* 所有「編輯／樣式」都走這裡（照片四顆按鈕、物件下面的白色按鈕、佈局、文字、貼圖、符號）：外框先升，下一格再放內容 */
  const crossEdit = (style = false, before?: () => void) => {
    const fill = () => { before?.(); if (style) { setShapeMenu('root'); setShapeTool(''); } setPhotoStyleOpen(style); setObjectEditorRevision(v => v + 1); setActiveTab('adjust'); setCrossPanel('tools'); };
    crossRise('tools', 'adjust', 'root', fill, crossSelected?.text !== undefined, crossPhotoKind ? crossPhotoHeight(style && crossPhotoKind !== 'cell') : undefined);
  };
  const crossPhotoHeight = (style: boolean) => style ? 'calc(249px + env(safe-area-inset-bottom, 0px))' : 'max(calc(36dvh + 20px), 330px)';
  const crossHasSelection = !!(selectedFloatingId || selectedLayoutId || selectedBrushId);
  const crossToolLabel = crossSelected?.sym ? '符號' : crossSelected?.text !== undefined ? '文字' : crossSelected?.shape ? '貼圖' : crossSelected?.isVideo ? '影片' : selectedLayoutId && selectedIndex === null ? '佈局' : '圖片';
  const crossClose = () => {
    clearTimeout(crossCloseTimer.current);setCrossClosing(false);if(!crossPanelState.current.closing)stopPreviewForModeChange();
    setTextSheetId(null); setInlineEditId(null); setColorPickerActive(false);
    setActiveTab('ratio'); setCrossPanel('none');
  };
  const crossDismiss=()=>{
    if(crossClosing)return;
    if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){crossClose();return;}
    stopInertia();panRef.current=null;setCrossClosing(true);
    crossCloseTimer.current=window.setTimeout(crossClose,CROSS_SHEET_MS+100);
  };
  const crossDeselect = () => {
    crossClose(); setSelectedFloatingId(null); setSelectedLayoutId(null); setSelectedIndex(null); setSelectedBrushId(null);
  };
  /* 欄位要在按下的下一格就開始升。內容要先做好（25～130 毫秒）才升的話，手指會感覺頓一下；
     所以先讓外框開始升（這時只露出最上緣），下一格再把內容放進去，動畫是同一個、不會重來。 */
  const crossSheetHeightRef = useRef<(panel: string, tab: string, sub: string, text: boolean) => string>(null!), crossRising = useRef(false);
  const crossRise = (panel: string, tab: string, sub: string, fill: () => void, text = false, /** 照片編輯、樣式：高度固定 */ photo?: string) => {
    const foot = gridRootRef.current?.querySelector<HTMLElement>('footer[data-classic-controller]');
    if (crossRising.current) return;
    if (!foot || crossPanel !== 'none' || crossClosing || !foot.classList.contains('cross-compact') || tab === 'pages') { fill(); return; }
    const h = photo ?? crossSheetHeightRef.current(panel, tab, sub, text); crossRising.current = true; deferHeavyWork(CROSS_SHEET_MS + 120);
    Object.assign(foot.style, { height: h, minHeight: h, maxHeight: h }); 
    /* 跟等一下 React 寫的一模一樣：動畫途中外框的樣式完全沒變，升起的動畫就不會被重算、頓一下 */
    foot.className = 'cross-footer flex flex-col z-[50] no-select shrink-0 cross-expanded  '; const flags: [string, boolean][] = [['data-cross-full-scroll', !photo], ['data-cross-photo-panel', !!photo], ['data-cross-text-panel', text], ['data-cross-motion-panel', tab === 'motion']];
    foot.setAttribute('data-cross-panel', panel); foot.setAttribute('data-cross-tab', tab); foot.setAttribute('data-cross-sub', sub); for (const [name, on] of flags) if (on) foot.setAttribute(name, 'true');
    requestAnimationFrame(() => window.setTimeout(() => { crossRising.current = false; fill();
      /* 萬一沒有真的打開（例如中途被別的動作取消）：外框收回去，不能留一個空的欄位 */
      window.setTimeout(() => { if (crossPanelState.current.panel === 'none' && foot.classList.contains('cross-expanded')) { foot.classList.replace('cross-expanded', 'cross-compact'); foot.setAttribute('data-cross-panel', 'none'); for (const [name] of flags) foot.removeAttribute(name); Object.assign(foot.style, { height: crossIdleHeight, minHeight: crossIdleHeight, maxHeight: crossIdleHeight }); } }, 160);
    }, 0));
  };
  const crossOpen = (id: typeof activeTab, sub: typeof addSub = 'root') => {
    if (id === 'adjust') crossOpenNow(id, sub); else crossRise('tools', id, sub, () => crossOpenNow(id, sub));
  };
  const crossOpenNow = (id: typeof activeTab, sub: typeof addSub = 'root') => {
    clearTimeout(crossCloseTimer.current);setCrossClosing(false);
    if (id !== activeTab) stopPreviewForModeChange();
    if (id === 'motion') {
      deferHeavyWork(1500);
      setSelectedFloatingId(null); setSelectedBrushId(null); setSelectedIndex(null); setSelectedLayoutId(null);
      if (crossSelected && !crossSelected.isVideo) chooseMotionTarget(crossSelected.id);
    }
    setActiveTab(id); setCrossPanel('tools');
    if (id === 'add') setAddSub(sub);
    if (id === 'color') setColorPickerActive(true);
    if (id === 'adjust' && crossSelected?.text !== undefined && !crossSelected.sym) setTextSheetId(crossSelected.id);
  };
  const crossOpenLayers = () => { crossClose(); setCrossPanel('layers'); };
  const crossOpenMedia = () => crossRise('media', 'ratio', 'root', () => { crossClose(); setCrossPanel('media'); });
  const crossChooseLayer = (kind: 'float' | 'layout', id: string) => {
    crossClose(); setSelectedBrushId(null); setSelectedIndex(null);
    if (kind === 'float') { setSelectedFloatingId(id); setSelectedLayoutId(null); }
    else {
      const page = pages.findIndex(p => p.layouts.some(l => l.id === id));
      if (page >= 0) handleSwitchPage(page);
      setSelectedFloatingId(null); setSelectedLayoutId(id);
    }
  };
  const crossElement = (name: string) => gridRootRef.current?.querySelector<HTMLElement>(`[data-cross-ui="${name}"]`) ?? null;
  const crossClick = (name: string) => {
    if(name==='menu-background') return crossOpen('color');
    if(name==='menu-ratio') return crossOpen('ratio');
    if(name==='menu-pages') return crossOpen('pages');
    if(name==='menu-motion') return crossOpen('motion');
    if(name==='menu-preview') {setIgPreview(true);return;}
    if(name==='menu-snap-on'||name==='menu-snap-off') {
      const enabled=name==='menu-snap-on'; enableSnappingRef.current=enabled; setEnableSnapping(enabled);
      if(!enabled){layoutScaleSnapRef.current=null;setActiveGuidelines([]);}return;
    }
    if (name.startsWith('photo-')) { crossPhotoTool(name); return; }
    crossElement(name)?.click();
  };
  const crossPickerOpen=useSyncExternalStore(watchMediaPicker,isWebPickerOpen,()=>false);
  /* 相簿滑下去的時候，底部工具列跟主頁同一個時機滑回來 */
  const crossPickerExit=useSyncExternalStore(watchMediaPicker,mediaPickerExit,()=>null);
  const crossDockBack=useDockReturnReady(crossPickerOpen,crossPickerExit).ready;
  const crossScreenFree = draftReady && exportState === 'idle' && !igPreview && !composeState && !inlineEditId && !moreOpen && !exportOptionsOpen;
  const crossIsHeaderActive = !crossPickerOpen && crossScreenFree;
  const crossHasContent = pages.some(p => p.layouts.some(l => l.images.some(img => img.url !== ''))) || floatingImages.some(f => !f.slot);
  const exportNow = useRef(handleExport); exportNow.current = handleExport;
  const exportHasVideo = pages.some((_p, i) => igPageHasVideoRef.current(i)) || anyClassicMotion;
  const exportOptionsNow = useRef<() => ExportOptions>(null!);
  exportOptionsNow.current = () => {
    const pick = (key: string, title: string, now: string, list: readonly (readonly [string, string, boolean?])[]) => ({ key, title, options: list.map(([value, label, enabled]) => ({ value, label, on: value === now, enabled: enabled !== false })) });
    const size = pick('size', '圖片品質', String(imageExportWidth), [['0', '自動'], ['1080', '標準'], ['2160', '高畫質']]), image = pick('image', '圖片格式', picture.format, [['auto','自動'],['jpg','JPG'],['png','PNG'],['heic','HEIC',canExportHeic()],['dng','DNG']]);
    const quality = pick('quality', '影片畫質', String(videoExportQuality), VIDEO_RES_CHOICES);
    const fps = pick('fps', '影片幀率', String(videoExportFps), [['0', '自動'], ['24', '24'], ['30', '30'], ['50', '50'], ['60', '60']]);
    const video = pick('video', '影片格式', videoExportFormat, [['auto', '自動'], ['mp4', 'MP4', !!collageVideoMime('mp4')]]);
    // 圖片品質只選擇每頁目標寬度，0 沿用原本按素材與裝置決定的尺寸。
    const sections = [image, size, video, fps, quality];
    return { label: (exportHasVideo ? quality : size).options.find(o => o.on)?.label ?? '', sections };
  };
  useEffect(() => { if (exportPageOpen) exportPageRefresh(); }, [exportPageOpen, imageExportWidth, picture.format, videoExportFormat, videoExportFps, videoExportQuality]);
  /** 按「儲存」：App 裡打開匯出頁；電腦測試照舊直接匯出 */
  const startExport = () => {
    /* 舊的整輪測試是按網頁那顆、等網頁成品頁；匯出頁有自己的測試（crossExport） */
    if (!isNative() || (window as any).__abaiQAOldSave) { void handleExport(); return; }
    if (exportPageOpen || !crossHasContent) return; setExportPageOpen(true); setTextSheetId(null);
    void openExportPage({
      count: pages.length, ratio: previewW / previewH, options: () => exportOptionsNow.current(),
      setOption: (key, value) => { if (key === 'size') setImageExportWidth(Number(value)); else if (key === 'image') picture.change(key, value); else if (key === 'quality') setVideoExportQuality(Number(value)); else if (key === 'fps') setVideoExportFps(Number(value)); else if (key === 'video') setVideoExportFormat(value as CollageVideoFormat); },
      preview: (signal, onPage) => exportNow.current({ signal, silent: true, stillOnly: true, previewWidth: Math.min(1440, Math.round(innerWidth * devicePixelRatio)), onPage }),
      render: async () => { const r = await exportNow.current({ page: true, previewWidth: imageExportWidthRef.current || undefined }); return r && r.urls.length ? { urls: r.urls, kinds: r.kinds } : null; },
      cancel: () => { exportRunRef.current++; videoAbortRef.current = true; setVideoProg(null); setExportState('idle'); },
      template: () => templateFile(latestDraftRef.current),
      onSaved: () => { const a = archivedOutputRef.current; if (a) void markArchivedLayoutOutput(a); noteExportForReview(); },
      onClose: () => setExportPageOpen(false),
      // 未存成品時詢問保留草稿；已存成品則直接回主頁。兩種情況都不自動存相簿。
      onHome: async (savedToPhotos) => {
        if (leavingRef.current || leftRef.current) return false;
        leavingRef.current = true;
        const persist = async () => {
          const snapshot = latestDraftRef.current, id = projectIdRef.current;
          return await archiveLayoutProject(snapshot, id) && await saveDraft({ ...snapshot, projectId: id }, true);
        };
        try {
          if (!savedToPhotos) {
            const choice = onRequestExit ? await onRequestExit(persist) : 'cancel';
            if (choice === 'cancel') { leavingRef.current = false; return false; }
            if (choice === 'discard') {
              leftRef.current = true; // 停掉自動存檔，只清這次的暫存草稿，不刪既有的已儲存專案。
              try { await clearDraft(); } catch { alert('暫存草稿未能清除，已保留以免遺失資料。'); }
            }
          } else if (!await persist()) {
            leavingRef.current = false; alert('目前的拼圖未能保留，請再試一次。'); return false;
          }
          leftRef.current = true; onHome();
          // 主頁出現後再移除原生匯出覆層，避免短暫露出編輯頁。
          const deadline = performance.now() + 1800;
          while (crossHeadRef.current?.isConnected && performance.now() < deadline) await new Promise(r => setTimeout(r, 40));
          return true;
        } catch { leftRef.current = false; leavingRef.current = false; alert('目前的拼圖未能保留，請再試一次。'); return false; }
      },
      // 舊版「拼下一組」時成品已經匯出且有專案。新版尚未存相簿，先保留可續編的專案，
      // 絕不自動存相簿；專案保留失敗就留在目前編輯，不啟動新匯入。
      onNext: async () => {
        if (!onImportNew || leftRef.current || leavingRef.current) return;
        try {
          const ok = await archiveLayoutProject(latestDraftRef.current, projectIdRef.current);
          if (!ok) { alert('目前的拼圖未能保留，請再試一次。'); return; }
          if (!leftRef.current && !leavingRef.current) onImportNew();
        } catch { alert('目前的拼圖未能保留，請再試一次。'); }
      },
    }).then(ok => { if (!ok) { setExportPageOpen(false); alert('無法開啟匯出頁，請再試一次。'); } }).catch(() => { setExportPageOpen(false); alert('無法開啟匯出頁，請再試一次。'); });
  };
  const imageExportWidthRef = useRef(0); imageExportWidthRef.current = imageExportWidth;
  const crossHeadRef = useRef<HTMLElement>(null);
  const crossHeadNative = useCrossHeader(() => crossHeadRef.current, {
    show: draftReady && !igPreview && !crossPickerOpen && (exportState === 'idle' || exportPageOpen), full: !composeState,
    undo: historyState.index > 0, redo: historyState.index !== -1 && historyState.index < historyState.history.length - 1, save: crossHasContent,
    menu: [...(igPreviewSupported ? [{ id: 'menu-preview', title: '預覽' }] : []), { title: '對齊', children: [{ id: 'menu-snap-on', title: '開啟', on: enableSnapping }, { id: 'menu-snap-off', title: '關閉', on: !enableSnapping }] }],
  }, { back: '返回', undo: '復原', redo: '重做', more: '更多', save: '儲存' }, id => {
    if (id === 'back') { if (composeState) setComposeState(null); else handleLeave(); } else if (id === 'undo') undo(); else if (id === 'redo') redo(); else if (id === 'save') startExport(); else crossClick(id);
  });
  const crossIdle = crossPanel === 'none' && !crossHasSelection && !composeState;
  /* 欄位一開始降下去，工具列就從下面滑上來接（不等欄位完全收完）；選中東西時工具列不變，要做的事都在物件旁邊的白色膠囊 */
  const crossDockActive = crossDockBack && crossScreenFree && !exportPageOpen && !composeState && (crossPanel === 'none' || crossClosing);
  const crossDockGlass = useNativeGlass('crosspage-dock-v4', crossDockActive, () => [
    {kind:'capsule',el:crossElement('dock-main'),pad:5,buttons:crossPhotoTools?crossPhotoTools.map(([id,title,symbol])=>({id,title,symbol,stacked:true,enabled:id!=='photo-cutout'||!cutting})):[
      {id:'media',symbol:'abai.dock.media',accessibilityLabel:'媒體'},
      {id:'layout',symbol:'abai.dock.layout',accessibilityLabel:'佈局'},
      {id:'text',symbol:'abai.dock.text',accessibilityLabel:'文字'},
      {id:'materials',symbol:'abai.dock.materials',accessibilityLabel:'元素'},
      {id:'background',symbol:'abai.dock.background',accessibilityLabel:'顏色'},
      {id:'motion',symbol:'abai.dock.motion',accessibilityLabel:'動畫'},
      {id:'ratio',symbol:'abai.dock.ratio',accessibilityLabel:'比例'},
    ]},
  ], crossClick, [crossPhotoKind, !!crossSelected?.slot, !!cutting], 0, hiding => hiding ? (crossPanel !== 'none' ? CROSS_DOCK_EXIT : null) : crossClosing ? CROSS_DOCK_ENTER : { ...CROSS_DOCK_ENTER, delay: 0 });
  /* 有原生工具列時，網頁那排從頭到尾不露面（只負責給位置），才不會兩種材質中途交換 */
  /* 相簿開著時也一樣藏著：以前這段會露出網頁那排，相簿一關再換成原生的從下面滑上來，看起來就是工具列跳一下 */
  const crossNativeDock = crossDockGlass.native && crossScreenFree && !composeState;
  crossDockOwned.current = crossNativeDock;
  const crossSectionTitle = crossPanel === 'layers' ? '圖層' : crossPanel === 'media' ? '媒體' : activeTab==='add'&&addSub!=='root' ? (addSub==='symbol'?'符號':'貼圖') :
    ({ratio:'比例', pages:'頁面',add:'新增圖層',layout:'佈局',adjust:photoStyleOpen&&crossPhotoKind?'樣式':crossToolLabel+'編輯',color:'顏色',motion:'動畫',brush:'畫筆'} as Record<string,string>)[activeTab];

  const crossPageMode = crossPanel==='tools' && activeTab==='pages';
  const crossPageActions = (idx:number) => {
    const count=pages.length;
    return [
      ...(count<25?[{id:'left',title:'向左新增',symbol:'abai.page.add-left',section:0},{id:'right',title:'向右新增',symbol:'abai.page.add-right',section:0},{id:'duplicate',title:'複製',symbol:'plus.square.on.square',section:1}]:[]),
      {id:'move-left',title:'向左移動',symbol:'abai.page.move-left',enabled:idx>0,section:2},
      {id:'move-right',title:'向右移動',symbol:'abai.page.move-right',enabled:idx<count-1,section:2},
      ...(count>1?[{id:'delete',title:'刪除',symbol:'trash',destructive:true,section:3}]:[])
    ];
  };
  const stopCrossScroll=()=>{const f=crossScrollFrame.current;if(!f)return;crossScrollFrame.current=undefined;crossGlide.current++;if(f>0)cancelAnimationFrame(f);else void nativePlugin<any>('NativeGlass').then(p=>p?.glideTo?.({stop:true})).catch(()=>{});};
  const crossScrollTo=(idx:number,animate=true,done?:()=>void)=>{
    const viewport=containerRef.current;if(!viewport){done?.();return;}
    haltSysScroll();
    stopCrossScroll();
    const from=viewport.scrollLeft, to=Math.max(0,Math.min(viewport.scrollWidth-viewport.clientWidth,pageScrollLeft(idx,viewport.clientWidth,kRef.current)));
    if(!animate||Math.abs(to-from)<.5||window.matchMedia('(prefers-reduced-motion: reduce)').matches){viewport.scrollLeft=to;positionPageCtls();done?.();return;}
    const duration=330,mine=++crossGlide.current;let start=0;
    const tick=(now:number)=>{if(!start)start=now;const t=Math.min(1,(now-start)/duration),ease=1-Math.pow(1-t,3);viewport.scrollLeft=from+(to-from)*ease;positionPageCtls();
      if(t<1)crossScrollFrame.current=requestAnimationFrame(tick);
      else{crossScrollFrame.current=undefined;done?.();}};
    /* 系統的捲動自己走（每秒 120 格，按鈕同一格跟著）；接不到才由網頁捲。-1＝正在由系統捲 */
    if(!isNative()){crossScrollFrame.current=requestAnimationFrame(tick);return;}
    crossScrollFrame.current=-1;
    void nativePlugin<any>('NativeGlass').then(p=>p?.glideTo?.({from,to,ms:duration})).catch(()=>null).then((r:any)=>{
      if(mine!==crossGlide.current)return;
      ((globalThis as any).__abaiStage||={}).glide=r;
      if(!r?.ok){crossScrollFrame.current=requestAnimationFrame(tick);return;}
      crossScrollFrame.current=undefined;if(r.finished&&Math.abs(viewport.scrollLeft-to)>.6)viewport.scrollLeft=to;positionPageCtls();done?.();});
  };
  /* 刪頁：按下去那一格就刪掉，其他頁從原本的位置滑過來補上（220 毫秒，跟排序放手同一條曲線）。
     以前先捲開 0.33 秒、再等 0.04 秒才真的刪 → 感覺慢半拍。 */
  const crossRemovePage=(idx:number)=>{
    if(crossPageBusy.current||dragIdxRef.current!==null||pages.length<=1||idx<0||idx>=pages.length)return;
    haltSysScroll();
    const deletionID=pages[idx].id, currentID=pages[activePageIndex]?.id, viewport=containerRef.current;
    /* 兩邊都還有頁面：跟 iPhone 照片一樣，後面的頁往前補、被刪的那頁縮小淡出；最後一頁才由前一頁滑回來 */
    const target=currentID!==deletionID&&currentID?currentID:pages[idx<pages.length-1?idx+1:idx-1].id;
    stopCrossScroll();
    cancelAnimationFrame(settleFrameRef.current);
    crossPageBusy.current=true;
    const middle=idx>0&&idx<pages.length-1,still=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const go=(instant:boolean)=>{
      const ghost=middle&&!instant&&!still?crossGhost(idx):null;
      crossPageScrollPending.current={target,removed:{idx,scroll:containerRef.current?.scrollLeft??0,ids:pages.map(p=>p.id),instant,ghost}};
      handleDeletePage(idx);
    };
    let done=false;const commit=()=>{if(done)return;done=true;flushSync(()=>go(true));};crossRemoveRef.current=commit;
    const k=Math.max(.01,kRef.current),at=pages.filter((_,i)=>i!==idx).findIndex(p=>p.id===target);
    if(viewport&&!still){
      const most=Math.max(0,viewport.scrollWidth-viewport.clientWidth-previewW*k),to=Math.max(0,Math.min(most,pageScrollLeft(at,viewport.clientWidth,k)));
      if(crossStage.remove(idx,to-viewport.scrollLeft,{seam:shadeHex(WORKSPACE_BG,PAGE_SEAM_INK),back:WORKSPACE_BG},ok=>{if(done)return;if(ok)window.setTimeout(commit,1500);else{done=true;go(false);}}))return;   // 保險：原生萬一沒回報，頁面還是一定會刪掉
    }
    go(false);
  };
  /** 被刪的那一頁最後的樣子：墊在其他頁下面，縮小淡出 */
  const crossGhost=(idx:number)=>{
    const host=pagesContainerRef.current;if(!host)return null;
    const c=document.createElement('canvas'),d=Math.min(2,kRef.current||1)*Math.min(3,window.devicePixelRatio||1);
    c.width=Math.round(previewW*d);c.height=Math.round(previewH*d);
    if(!vectorScene.capture(c,{x:idx*previewW,y:0,width:previewW,height:previewH}))return null;
    Object.assign(c.style,{position:'absolute',top:'0',left:idx*previewW+'px',width:previewW+'px',height:previewH+'px',zIndex:'-1',pointerEvents:'none'});
    c.setAttribute('aria-hidden','true');c.dataset.crossGhost='1';host.appendChild(c);return c;
  };
  useLayoutEffect(()=>{
    const pending=crossPageScrollPending.current,viewport=containerRef.current;
    if(!pending||!viewport)return;
    crossPageScrollPending.current=null;
    const target=pages.findIndex(p=>p.id===pending.target);
    if(pending.removed){
      const before=pending.removed,k=Math.max(.01,kRef.current);
      const ghost=before.ghost,finish=()=>{if(ghost){ghost.width=ghost.height=1;ghost.remove();}pageSlideRef.current=0;setDragSettle(null);setCrossDirectSort(false);crossPageBusy.current=false;};
      if(target<0){finish();return;}
      viewport.scrollLeft=Math.max(0,pageScrollLeft(target,viewport.clientWidth,kRef.current));
      setActivePageIndex(target);
      /* 每一頁現在該在的位置跟剛剛螢幕上的位置差多少：先停在原處，再滑到定位 */
      const scrolled=(viewport.scrollLeft-before.scroll)/k;
      const from=pages.map((p,i)=>(before.ids.indexOf(p.id)-i)*previewW+scrolled);
      if(before.instant||window.matchMedia('(prefers-reduced-motion: reduce)').matches||from.every(x=>Math.abs(x)<.5)){finish();positionPageCtls();return;}
      const pose=(q:number)=>{pageSlideRef.current=from[from.length-1]*q;setDragSettle({page:-1,x:0,s:1,ease:true,slide:from.map(x=>x*q)});};
      if(ghost)ghost.style.left=before.idx*previewW+scrolled+'px';
      setCrossDirectSort(true);pose(1);positionPageCtls();
      /* 照片、文字跟頁面同一格就位（不等下一格） */
      const settlePhotos=()=>pagesContainerRef.current?.parentElement?.dispatchEvent(new Event('abai-preview-transform'));
      let start=0;
      const tick=(now:number)=>{
        if(!start)start=now;
        const t=Math.min(1,(now-start)/(ghost?300:220));
        if(ghost){const f=1-Math.pow(1-Math.min(1,t/.7),2);ghost.style.opacity=String(1-f);ghost.style.transform=`scale(${1-.1*f})`;}
        flushSync(()=>{if(t<1)pose(Math.pow(1-t,3));else finish();});
        settlePhotos();
        positionPageCtls();
        settleFrameRef.current=t<1?requestAnimationFrame(tick):0;
      };
      settleFrameRef.current=requestAnimationFrame(tick);
      return;
    }
    if(target<0)return;
    if(pending.anchor){const index=pages.findIndex(p=>p.id===pending.anchor);if(index>=0){viewport.scrollLeft=Math.max(0,pageScrollLeft(index,viewport.clientWidth,kRef.current)+(pending.anchorOffset||0));positionPageCtls();}}
    const r=requestAnimationFrame(()=>crossScrollTo(target,true,()=>setActivePageIndex(target)));
    return()=>cancelAnimationFrame(r);
  },[pageOrderKey]);
  const crossPageAction=(idx:number,id:string)=>{
    setCrossPageFallback(null);if(crossPageBusy.current||idx<0||idx>=pages.length)return;
    if(id==='move-left'||id==='move-right'){handleMovePage(idx,idx+(id==='move-left'?-1:1));return;}
    if(id==='delete'){crossRemovePage(idx);return;}
    if(!['left','right','duplicate'].includes(id)||pages.length>=25)return;
    const insert=idx+(id==='left'?0:1), duplicate=id==='duplicate', stride=previewW, source=pages[idx];
    const uid=(prefix:string)=>prefix+'-'+crypto.randomUUID();
    const cloneLayout=(l:LayoutItem):LayoutItem=>({...l,id:uid('layout'),t:{...l.t},images:l.images.map(cell=>({...cell,id:uid('cell')}))});
    const next:PageConfig= duplicate ? {...source,id:uid('page'),layouts:restackCopiedLayouts(source.layouts,floatingImages.flatMap((f,i)=>pageOfFloating(f,stride,pages.length)===idx?[i]:[]),floatingImages.length).map(cloneLayout)} : {id:uid('page'),bgColor:source.bgColor,layouts:[]};
    const viewport=containerRef.current;
    const oldAnchor=pages[activePageIndex]?.id;
    crossPageScrollPending.current={target:next.id,anchor:oldAnchor,anchorOffset:viewport?viewport.scrollLeft-pageScrollLeft(activePageIndex,viewport.clientWidth,kRef.current):0};
    setPages(prev=>[...prev.slice(0,insert),next,...prev.slice(insert)]);
    setFloatingImages(prev=>{
      const shifted=prev.map(f=>pageOfFloating(f,stride,pages.length)>=insert?{...f,x:f.x+stride}:f);
      if(!duplicate)return shifted;
      return [...shifted,...prev.filter(f=>pageOfFloating(f,stride,pages.length)===idx).map(f=>({...f,id:uid('float'),x:f.x+(insert-idx)*stride}))];
    });
    setBrushStrokes(prev=>{
      const own=(b:ClassicBrushStroke)=>Math.max(0,Math.min(pages.length-1,Math.floor((b.points[0]?.x??0)/stride)));
      const shift=(b:ClassicBrushStroke,dx:number)=>({...b,points:b.points.map(p=>({...p,x:p.x+dx}))});
      const shifted=prev.map(b=>own(b)>=insert?shift(b,stride):b);
      return duplicate?[...shifted,...prev.filter(b=>own(b)===idx).map(b=>({...shift(b,(insert-idx)*stride),id:uid('brush')}))]:shifted;
    });
    setActivePageIndex(insert); haptic('tick');
  };
  layerStackNowRef.current=layerStack;
  stackQA.current=()=>pages.map((p,i)=>({id:p.id,order:layerStack.filter(l=>l.kind==='layout'?p.layouts.some(x=>x.id===l.id):floatingImages.some(f=>f.id===l.id&&pageOfFloating(f,previewW,pages.length)===i)).map(l=>l.kind)}));
  crossPageActionQA.current=crossPageAction;moveInStackQA.current=moveInStack;importCrossMediaQA.current=importCrossMedia;
  const crossOpenPageMenu=(e:React.MouseEvent,idx:number)=>{
    e.stopPropagation();const anchor=e.currentTarget as HTMLElement;
    const items=crossPageActions(idx).map(a=>({...a,type:'action' as const}));
    const r=anchor.getBoundingClientRect();setCrossPageFallback({idx,x:Math.max(8,Math.min(innerWidth-233,r.left+r.width/2-112)),y:Math.max(8,Math.min(innerHeight-items.length*44-24,r.top-items.length*44-10))});
  };
  const crossPageButtonsVisible=activeTab!=='motion' && crossPanel==='none' && !sortHeld && (!crossDirectSort||!!dragSettle?.slide) && (crossIdle||pages.length>1);
  const crossNativePageReady = useCrosspageNativeControls(crossIsHeaderActive && !crossPageFallback, gridRootRef,
    id=>{const idx=pages.findIndex(p=>p.id===id);return idx<0?[]:crossPageActions(idx).map(a=>({...a,id:'page-action:'+id+':'+a.id}));},
    id=>{const [,pageID,action]=id.split(':');const idx=pages.findIndex(p=>p.id===pageID);if(idx>=0)crossPageAction(idx,action);},
    pageOrderKey, crossPageButtonsVisible, activeTab!=='motion'&&!sortHeld&&!crossDirectSort,pageDragIdx===null?sortHeld:pages[pageDragIdx]?.id??null,
    (id,phase,x)=>{const pageID=id.slice(5);const idx=pagesRef.current.findIndex(p=>p.id===pageID);
      if(phase==='begin')beginDirectPageDrag(idx,x);
      else if(phase==='move')moveDirectPageDrag(x);
      else if(phase==='end'){moveDirectPageDrag(x);endDirectPageDrag();}
      else if(phase==='cancel')endDirectPageDrag(true);
    });
  useLayoutEffect(()=>{const r=requestAnimationFrame(positionPageCtls);return()=>cancelAnimationFrame(r);},[crossIdle,crossPageMode,crossPageButtonsVisible,pages.length,pageDragIdx,pageDragShift,dragSettle,positionPageCtls]);
  const crossIdleHeight = `calc(52px + env(safe-area-inset-bottom, 0px))`;
  // The earlier editor used around 304pt. Allocate only what the active tool needs.
  const crossSheetHeight = (panel: string, tab: string, sub: string, text: boolean) => {
    const body = panel==='media'?150:panel==='layers'?225:
      tab==='ratio'?173:tab==='layout'?258:tab==='add'?(sub==='root'?224:268):
      tab==='color'?(colorSub!=='bg'?228:patternType==='none'?275:304):
      tab==='adjust'?(text?316:304):
      tab==='motion'?304:290;
    return `min(calc(${body+(panel==='media'?32:21)}px + env(safe-area-inset-bottom,0px)), calc(41dvh + 21px + env(safe-area-inset-bottom,0px)))`;
  };
  crossSheetHeightRef.current = crossSheetHeight;
  const crossPhotoPanel = crossPanel==='tools' && imageEditMode;
  // Scrollable sheets use the complete surface. Header is a floating blur overlay
  // and the safe area is scroll-content padding, never a stationary black strip.
  const crossFullScroll = crossPanel!=='none' && !crossPageMode && !crossPhotoPanel;

  // Old photo editor: 80pt slider + 96pt tools + 71pt category bar, and header.
  // Keep its exact bottom-based geometry. The category bar already reserves the home indicator.
  /* 樣式沒有最下面那排分類，只要標題＋滑桿＋一排工具 */
  const crossPhotoPanelHeight=crossPhotoHeight(photoStyleOpen&&!!crossPhotoKind&&crossPhotoKind!=='cell');
  const crossHeight = crossPhotoPanel ? crossPhotoPanelHeight : crossPageMode ? 'calc(56px + env(safe-area-inset-bottom, 0px))' : crossPanel==='none' ? crossIdleHeight
    : crossSheetHeight(crossPanel, activeTab, addSub, textEditMode);

  // Measure after the spacer commits, before the browser paints. No second animation
  // target from the previous, shorter viewport during dismissal.
  useLayoutEffect(()=>{
    const el=containerRef.current;if(!el)return;
    const style=getComputedStyle(el);
    const height=el.clientHeight-parseFloat(style.paddingTop||'0')-parseFloat(style.paddingBottom||'0');
    const width=el.clientWidth-parseFloat(style.paddingLeft||'0')-parseFloat(style.paddingRight||'0');
    if(height<=0||width<=0)return;
    if(crossPanel==='none'||crossClosing)idleViewportHeight.current=height;
    setContainerSize(v=>v.width===width&&v.height===height?v:{width,height});
  },[crossHeight,crossIdleHeight,crossClosing,crossPanel]);
  const crossToolBodyRef=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    if(crossFullScroll&&crossToolBodyRef.current)crossToolBodyRef.current.scrollTop=0;
  },[crossPanel,activeTab,addSub,colorSub,crossFullScroll]);
  const [crossSheetSettled,setCrossSheetSettled]=useState(false);
  useLayoutEffect(()=>{
    setCrossSheetSettled(false);
    if(crossPanel==='none'||crossClosing)return;
    const timer=window.setTimeout(()=>setCrossSheetSettled(true),CROSS_SHEET_MS);
    return()=>clearTimeout(timer);
  },[crossPanel,crossClosing]);
  const crossGlass=useCrosspageGlass(`${crossPanel}|${crossPageMode}|${igPreview}`);
  /** 佈局編輯頁的比例、直式／橫式：先取消選中的那一格照片，再改整組佈局的形狀 */
  const pickLayoutShape=(shape:Parameters<typeof patchLayoutShape>[0])=>{if(selectedIndex!==null)setSelectedIndex(null);patchLayoutShape(shape);};
  const nativeSheetReady=useCrosspageNativeSheet(!crossPickerOpen&&draftReady&&exportState==='idle'&&!igPreview&&!composeState&&!inlineEditId&&crossPanel!=='none'&&!crossPageMode,gridRootRef,
    [crossPanel,activeTab,layoutEditMode?selectedLayoutId+'/'+layoutRatio+'/'+layoutLandscape:'',addSub,selectedRatio,isLandscape,crossClosing,crossHeight,activeTab==='motion'?[motionPlaying,motionHold,pageVideoItems.length,pageVideoDuration]:''].join('|'),!crossClosing,
    (id,value)=>{
      if(id==='motion:play'){haptic('tick');setMotionPlaying(v=>!v);return;}
      if(id==='motion:replay'){haptic('tick');replayMotion();return;}
      if(id==='motion:hold'){if(!pageVideoItems.length&&value!==undefined)setMotionHold(holdFromUi(value));return;}
      if(id==='close')crossDismiss();
      else if(id.startsWith('material:'))setAddSub(id==='material:shape'?'shape':'symbol');
      else if(id.startsWith('ratio:'))changePageShape(id.slice(6));
      else if(id.startsWith('orientation:'))changePageShape(selectedRatio,id==='orientation:landscape');
      else if(id.startsWith('layout-ratio:'))pickLayoutShape({ratio:id.slice(13)});
      else if(id.startsWith('layout-orientation:'))pickLayoutShape({landscape:id==='layout-orientation:landscape'});
    },crossPickerOpen&&crossPanel!=='none');
  /* 每一頁的內容做成函式：平常只有打開的那一頁會畫；PanelWarmup 趁空檔把其他頁先建立一次（第一次點才不會慢） */
  const tabPanels: Record<string, () => React.ReactNode> = {};
  const tabPanel = (id: string, make: (tab: typeof activeTab, sub: typeof addSub) => React.ReactNode) => {
    if (id === 'add') { tabPanels['add:shape'] = () => make('add', 'shape'); tabPanels['add:symbol'] = () => make('add', 'symbol'); } else tabPanels[id] = () => make(id as typeof activeTab, addSub);
    return activeTab === id || id === 'layout' && layoutEditMode ? make(activeTab, addSub) : null;
  };
  return (
    <div ref={gridRootRef} data-cross-sheet-open={crossPanel!=='none'?'true':undefined} style={{'--cross-sheet-duration':`${CROSS_SHEET_MS}ms`,'--cross-sheet-ease':CROSS_SHEET_EASE} as React.CSSProperties} className={`safe-top crosspage-v3 ${nativeSheetReady?'cross-native-sheet-ready':''} flex flex-col w-full h-[100dvh] bg-black text-white relative font-sans cross-root ${crossNativePageReady?'cross-native-page-ready':''}`}>
      <style>{`
        /* 圓球跟「佈局調整」的滑桿一致：沿用原生 thumb + accent-color，不自己畫 */
        /* 顏色滑桿：回到原本那一版 —— 漸層畫在元件上、圓點用瀏覽器原生的
           （accent-color 白），也就是主人說的「橢圓的那個樣子」。 */
        /* 觸控範圍的做法（唯一一種不會動到版面的）：
           外面包一層「跟原本滑桿一樣高」的盒子，滑桿本人改成絕對定位、上下置中；
           撐大的那一圈用 ::before 鋪在盒子上。兩者都不佔任何版面空間，
           所以間距、對齊完全不變。
           置中用 top+負 margin，不用 transform：transform 會把滑桿丟到自己的
           合成層上，拖動時白點會跟著閃。

                   為什麼撐大的是 ::before、不是滑桿本人：滑桿一旦被撐高，那一整塊都會帶著
           Chromium 原生的「按下去就跳到手指的位置」，而且攔不掉（preventDefault
           對 range 的拖曳沒有作用）—— 想按下面那顆按鈕，動到的卻是上面那根滑桿。
           長在 ::before 上就沒有任何原生行為要對抗：手勢改由 utils/sliderTouch.ts
           判讀，橫向移動＝拖滑桿，放開時沒移動＝把這一下轉交給底下的元素。 */
        .slider-wrap { position: relative; touch-action: none; }
        /* touch-action 一定要寫在 .slider-wrap 上、不能只寫在 ::before：
           偽元素被點到時，瀏覽器查的是「產生它的那個元素」的 touch-action ——
           寫在 ::before 上等於沒寫，橫向拖曳會被當成捲動而中途被收走
           （拖到一半就停在那裡）。 */
        .slider-wrap::before { content: ''; position: absolute; left: -7px; right: -7px; top: 50%; height: 56px; margin-top: -28px; }
        /* 選擇器都寫成 input.xxx，特異度跟上面那條一樣、又排在後面 ——
           不然 margin 會被上面的通則洗掉，滑桿就會整條掉到軌道下面（白球偏下）。 */
        /* 左右各外擴 7px（軌道兩端已經留了同樣寬的透明，看到的線長度不變） */
        .slider-wrap > input[type=range] { position: absolute; left: -7px; width: calc(100% + 14px); top: 50%; pointer-events: none; }
        /* 滑桿本人維持原本的高度：軌道與白點都是相對「盒子的中線」畫的，
           所以高度不影響外觀，而它也就不會蓋到上下相鄰的按鈕。 */
        .slider-wrap > input.premium-slider, .slider-wrap > input.slim-slider { height: 16px; margin: -8px 0 0 0; }
        .slider-wrap > input.designer-color-slider { height: 16px; margin: -8px 0 0 0; left: 0; width: 100%; background: transparent !important; }

        /* 顏色滑桿：6px 的漸層軌道 ＋ 自己畫的白圓球。
           圓球用 margin-top 對齊軌道正中央（(6-18)/2 = -6），
           不再用瀏覽器原生那顆 —— 原生的在自訂軌道高度下會偏下，拖動時也會閃。 */
        .designer-color-slider { --thumb-w: 14px; -webkit-appearance: none; appearance: none; width: 100%; height: 6px; border-radius: 3px; outline: none; touch-action: pan-y; cursor: pointer; -webkit-tap-highlight-color: rgba(0,0,0,0); }
        .designer-color-slider::-webkit-slider-runnable-track { height: 6px; border-radius: 3px; background: var(--bar, #333); }
        .designer-color-slider::-webkit-slider-thumb { -webkit-appearance: none; width: 14px; height: 14px; border-radius: 50%; background: #fff; border: none; margin-top: -4px; cursor: pointer; box-shadow: 0 1px 4px rgba(0,0,0,0.45); }
        .designer-color-slider::-moz-range-track { height: 6px; border-radius: 3px; background: var(--bar, #333); }
        .designer-color-slider::-moz-range-thumb { width: 14px; height: 14px; border: 0; border-radius: 50%; background: #fff; cursor: pointer; }
        .no-scrollbar::-webkit-scrollbar { display: none; }
        @keyframes classic-motion-target-flash {
          0% { opacity: 0; }
          18% { opacity: 1; }
          72% { opacity: 1; }
          100% { opacity: 0; }
        }
        /* 圖片編輯那一頁的滑桿：跟「編輯」用同一組樣式，連軌道與圓點都一樣 */
        .custom-range {
          -webkit-appearance: none;
          width: calc(100% + 64px);
          height: 40px;
          background: rgba(0,0,0,0);
          outline: none;
          margin: 0 -32px;
          padding: 0;
          touch-action: none;
          -webkit-tap-highlight-color: rgba(0,0,0,0);
        }
        .custom-range:focus { outline: none; }
        /* 特效細項的並排滑桿：跟「編輯」同一份。盒子收到 18px（剛好包住 15px 的圓點），
           軌道也只畫 9px..寬-9px，圓點才走得到頭尾（並排的滑桿不能像一般滑桿那樣往外擴）。 */
        /* Dense touch geometry is shared in styles.css; do not override it. */
        .custom-range::-webkit-slider-runnable-track {
          width: 100%;
          height: 2px;
          background: linear-gradient(to right, rgba(0,0,0,0) 32px, #333 32px, #333 calc(100% - 32px), rgba(0,0,0,0) calc(100% - 32px));
          border-radius: 2px;
          cursor: pointer;
        }
        .custom-range::-webkit-slider-thumb {
          -webkit-appearance: none;
          height: 64px;
          width: 64px;
          background-color: rgba(0,0,0,0);
          background-image: radial-gradient(circle at center, #ffffff 0, #ffffff 7.5px, rgba(255,255,255,0) 8px, rgba(255,255,255,0) 100%);
          border: none;
          outline: none;
          cursor: pointer;
          margin-top: -31px;
          transition: transform 0.1s;
          box-shadow: none;
        }
        /* 細軌道 ＋ 大圓點：軌道跟「編輯」的濾鏡滑桿一樣細，圓點取畫面上最大的那一顆 */
        .slim-slider { --thumb-w: 14px; -webkit-appearance: none; appearance: none; width: 100%; height: 16px; background: transparent; outline: none; touch-action: pan-y; cursor: pointer; -webkit-tap-highlight-color: rgba(0,0,0,0); }
        .slim-slider::-webkit-slider-runnable-track { height: 2px; border-radius: 2px;
          background: linear-gradient(to right, rgba(0,0,0,0) 7px, #333 7px, #333 calc(100% - 7px), rgba(0,0,0,0) calc(100% - 7px)); }
        /* 圓點的框＝白點的兩倍（28px），白點還是正中央那 14px，行程完全不變 */
        .slim-slider::-webkit-slider-thumb { -webkit-appearance: none; width: 14px; height: 14px; border: none; border-radius: 50%; margin-top: -6px; cursor: pointer; background: #fff; }
        .slim-slider::-moz-range-track { height: 2px; background: #333; border-radius: 2px; }
        .slim-slider::-moz-range-thumb { width: 14px; height: 14px; border: 0; border-radius: 50%; background: #fff; cursor: pointer; }
        .custom-range::-webkit-slider-thumb:active { transform: scale(1.15); }
        .custom-range::-moz-range-track { height: 2px; background: #333; border-radius: 2px; }
        .custom-range::-moz-range-thumb {
          height: 15px; width: 15px; border-radius: 50%;
          background: #fff; border: none; cursor: pointer;
        }
        /* 觸控裝置上 :hover 會在點完之後殘留，導致「點一下佈局，格子就亮起來」。
           所以格子的 hover 效果只在真的有滑鼠的裝置上啟用。 */
        .cell-hover { transition: border-color .3s, background-color .3s; }
        @media (hover: hover) and (pointer: fine) {
          .cell-hover:hover { border-color: rgba(255,255,255,0.3); background-color: #111111; }
          .group:hover .cell-hover-icon { opacity: .6; transform: scale(1.1); }
          .group:hover .cell-hover-text { color: rgba(255,255,255,0.5); }
        }
        /* 捲到頂／底就停住，不要再彈回來（iOS 橡皮筋） */
        .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; overscroll-behavior: none; }
        .allow-callout {
            -webkit-touch-callout: default !important;
            -webkit-user-select: auto !important;
            -moz-user-select: auto !important;
            -ms-user-select: auto !important;
            user-select: auto !important;
            pointer-events: auto !important;
            touch-action: auto !important;
            cursor: pointer !important;
            z-index: 150 !important;
            display: block !important;
        }
      `}</style>
      {/* 構圖：跟「編輯」同一個介面，套用後 bake 回這個圖層 */}
      {composeState && crossSheetSettled && (
        <div className="cross-compose-shell" style={{'--cross-photo-height':crossPhotoPanelHeight,'--cross-workspace-top':`${containerRef.current&&gridRootRef.current?workRect(containerRef.current).top-gridRootRef.current.getBoundingClientRect().top:56}px`} as React.CSSProperties}>
        <ComposeStudio
          image={composeState.img}
          /* 影片不給梯形（見 ComposeStudio 的 hideKeystone），其餘完全一樣 */
          hideKeystone={!!composeState.vid}
          footerHeight={71}
          stageInset={16}
          stageLimit={{width:previewW*pagesScale,height:previewH*pagesScale}}
          alignCenter={{x:innerWidth/2,y:(containerRef.current?workRect(containerRef.current).top:56)+8+crossTargetTop+previewH*pagesScale/2}}
          geo={composeState.geo}
          onChange={g => setComposeState(st => (st ? { ...st, geo: g } : st))}
          onCancel={() => setComposeState(null)}
          onApply={applyComposeToLayer}
        />
        </div>
      )}

      {exportState === 'success' && finalImages.length > 0 && (
        <div data-export-screen className="absolute inset-0 z-[110] bg-black flex flex-col">
          <ExportActionLift />
          <header className="h-14 flex items-center px-5 shrink-0 z-20 bg-black/40 backdrop-blur-xl">
            <button 
              onClick={(e) => { e.stopPropagation(); handleLeave(); }}
              className="p-2 -ml-2 text-[#888] hover:text-white transition-colors active:scale-90"
            >
              <ChevronLeft size={22} />
            </button>
          </header>
          <div className="flex-1 flex flex-col items-center justify-center p-6 relative min-h-0">
            <div className="w-full flex-1 min-h-0 flex items-center">
              <div
                ref={resultStripRef}
                // overflow-anchor: none 才不會被瀏覽器的捲動錨定拉到別頁
                style={{ overflowAnchor: 'none' }}
                className="w-full flex flex-row gap-2 overflow-x-auto no-scrollbar snap-x snap-mandatory px-[max(0px,calc(50%-40vw))] md:flex-wrap md:justify-center md:overflow-visible md:px-0"
              >
                {finalImages.map((src, i) => (
                  <div key={src} className="shrink-0 snap-center flex flex-col items-center">
                    <div data-export-media className="relative rounded overflow-hidden">
                      {finalKinds[i] === 'video' ? (
                        // 這一頁有影片，所以輸出的是影片
                        <video
                          ref={closeOnLeave}
                          src={src}
                          autoPlay
                          loop
                          muted={!isNative()}
                          playsInline
                          /* 匯出結果只是「看成品」，不該有播放器那一套控制項
                             （暫停、快轉、音量、AirPlay…）。拿掉 controls＝單純自動輪播；
                             再擋掉子母畫面與長按跳出的原生選單。 */
                          controlsList="nodownload noplaybackrate noremoteplayback"
                          disablePictureInPicture
                          onContextMenu={e => e.preventDefault()}
                          className="max-w-[80vw] max-h-[52vh] md:max-w-[38vh] object-contain relative z-10 pointer-events-none"
                        />
                      ) : (
                        <img
                          ref={dropImgOnUnmount}
                          src={finalPreviews[src] || src}
                          alt={`Final Result ${i + 1}`}
                          className="max-w-[80vw] max-h-[52vh] md:max-w-[38vh] object-contain allow-callout relative z-10"
                        />
                      )}
                      <div className="absolute inset-0 pointer-events-none ring-1 ring-white/10 rounded"></div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            {/* 頁數固定放這裡，只有一個 —— 桌機是換行排開的，全部看得到就不用標 */}
            {finalImages.length > 1 && (
              <div className="h-4 mt-3 shrink-0 md:hidden">
                <span className="text-[10px] text-white/40 font-bold tracking-[0.2em] tabular-nums">
                  {resultIdx + 1} / {finalImages.length}
                </span>
              </div>
            )}
          </div>
          <div data-export-actions className="bg-black flex flex-col gap-3 px-6 pb-6 pt-2">
            {archiveFailed && <p role="status" className="text-center text-xs text-white/65">可續編草稿未儲存，仍可將成品存入相簿</p>}
            <SaveButton picture={picture} urls={finalImages} review onSaved={archivedOutputRef.current?.output === finalImages[0] && archivedOutputRef.current ?
              markArchivedLayoutOutput.bind(null, archivedOutputRef.current) : undefined} />
            <div className="flex items-center justify-center gap-4">
            <button
              onClick={(e) => {
                e.stopPropagation();
                let release: (() => void) | undefined;
                void revealBack(() => {
                  setExportState('idle');
                  release = clearFinalImages(true);
                }).finally(() => release?.());
              }}
              className="flex-1 h-14 rounded-full border border-white/20 bg-white/5 text-white font-bold tracking-widest uppercase hover:bg-white/10 active:scale-95 transition-all text-sm"
            >
              繼續編輯
            </button>
            <button 
              onClick={(e) => { e.stopPropagation(); onImportNew?.(); }}
              className="flex-1 h-14 rounded-full border border-white/20 bg-white/5 text-white font-bold tracking-widest uppercase hover:bg-white/10 active:scale-95 transition-all text-sm"
            >
              {/* 「組」而不是「張」：經典拼圖一次做的是一整疊頁面，不是一張 */}
              拼下一組
            </button>
            </div>
          </div>
        </div>
      )}

      {/* 匯出中的畫面。整批共用這一個（不是每頁各跳一次）：
          轉圈用影片那一款；有影片才顯示百分比，純圖片就只有轉圈。 */}
      {exportState === 'processing' && (
        <BusyLayer className="z-[120] bg-black flex flex-col items-center justify-center gap-4 animate-in fade-in duration-300">
          <div className="w-12 h-12 border-4 border-white/10 border-t-white rounded-full animate-spin" />
          {/* 轉圈固定在正中央，百分比和字掛在下方（存相簿那一層的轉圈位置才會完全一樣） */}
          <div style={{ position: 'absolute', left: 0, right: 0, top: 'calc(50% + 40px)' }} className="flex flex-col items-center gap-4">
            {videoProg !== null && (
              <span className="text-[11px] tracking-[0.3em] text-white/60 tabular-nums">{Math.round(videoProg * 100)}%</span>
            )}
            <span data-busy-label className="text-[11px] text-white/50 tracking-widest">{videoLabel}</span>
          </div>
          {/* 取消鍵。不做成「卡住六秒才長出來」的那顆（見 StuckEscape）——
              它一冒出來，上面的轉圈就被往上頂一截，看起來像畫面自己抖了一下；
              而且寫的是「取消，回到編輯」。做法是一開始就在、就寫「取消匯出」。

              它是**絕對定位**掛在正中央下方的，不排進上面那個直排裡。
              上一版我把它當成直排的第四個孩子（mt-8），外層又是
              justify-center —— 多這一顆等於把「轉圈＋文字」那一組整個往上頂了
              44 像素。匯出動畫的位置一變，緊接著跳出來的成品頁（它的圖是照
              自己那一層置中的、位置沒動過）看起來就變成「比剛剛那一頁低」，
              也就是主人說的「導出成果的畫面往下了」。
              改成絕對定位之後，轉圈與文字回到「完全沒有這顆鍵」時的位置，
              而這顆鍵在不在、什麼時候出現，都不會讓任何東西位移。 */}
          {/* 只有匯出影片才有取消鍵；純圖片很快就好，不需要 */}
          {videoProg !== null && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              // 號碼往前推一格＝那一輪匯出作廢，跑完也不會跳到成品頁
              exportRunRef.current++;
              videoAbortRef.current = true;
              setVideoProg(null);
              setExportState('idle');
            }}
            style={{ position: 'absolute', left: '50%', top: 'calc(50% + 110px)', transform: 'translateX(-50%)' }}
            className="px-6 h-10 rounded-full border border-white/25 text-white/80 text-[12px] font-bold tracking-[0.2em] active:scale-95 transition-transform"
          >
            取消匯出
          </button>
          )}
        </BusyLayer>
      )}

      {/* 頂部標題列 */}
      <header
        ref={crossHeadRef} data-native={crossHeadNative ? '1' : undefined}
        className={`cross-topbar relative h-14 flex items-center justify-between px-4 z-50 ${igPreview ? 'vis-off' : ''}`}
        /* IG 預覽期間只隱藏、不移出版面。display:none 會讓工作區突然增高，
           關閉預覽時 ResizeObserver 再把畫布推回去，正是回來時那一下抖動。
           用 vis-off 藏：裡面每一顆按鈕同一幀消失（不會有誰的過場拖慢一拍） */
      >
        <button
          onClick={(e) => {
            e.stopPropagation();
            if (composeState) setComposeState(null);
            else handleLeave();
          }}
          aria-label={composeState ? '退出構圖並放棄變更' : '返回主頁'}
          className="p-2 -ml-2 text-[#aaa] hover:text-white transition-colors active:scale-90"
        >
            <ChevronLeft size={22} />
          </button>
          
          {!composeState && (
          <div className="flex items-center gap-2">
            {/* 不能用 transition-all：IG 預覽把 header 設為 visibility:hidden 時，
                WebKit 會把 visibility 也當成離散過場，導致復原／重做比儲存鍵
                晚一拍才消失。只過場 opacity／transform。 */}
            <button 
              onClick={(e) => { e.stopPropagation(); undo(); }} 
              disabled={historyState.index <= 0} 
              className={`p-2 text-white transition-[opacity,transform] ${historyState.index <= 0 ? 'opacity-20 pointer-events-none' : 'opacity-100 active:scale-90'}`}
              title="復原" data-head-icon="undo"
            >
              <Icon name="undo" className="text-xl" />
            </button>
            <button 
              onClick={(e) => { e.stopPropagation(); redo(); }} 
              disabled={historyState.index >= historyState.history.length - 1 || historyState.index === -1} 
              className={`p-2 text-white transition-[opacity,transform] ${historyState.index >= historyState.history.length - 1 || historyState.index === -1 ? 'opacity-20 pointer-events-none' : 'opacity-100 active:scale-90'}`}
              title="重做" data-head-icon="redo"
            >
              <Icon name="redo" className="text-xl" />
            </button>
            
            {/* 分割線 */}
            <div className="w-px h-4 bg-white/10 mx-1 shrink-0" />

            {/* 三個點：點開才有「預覽」與「對齊」 */}
            <div className="relative" ref={moreWrapRef}>
              <button
                onClick={(e) => {
                  /* App 裡跟儲存旁 ⋯ 一樣用原生液態玻璃面板（預覽、對齊）；網頁版照舊打開下面的網頁選單 */
                  const el = e.currentTarget;
                  void openGlassMenu(el, [
                    ...(igPreviewSupported ? [{ id: 'preview', type: 'action' as const, title: '預覽' }] : []),
                    { id: 'snap', type: 'switch' as const, title: '對齊', value: enableSnappingRef.current },
                  ], (id, v) => {
                    if (id === 'preview') { setIgPreview(true); }
                    else if (id === 'snap') {
                      const next = v === 'true';
                      enableSnappingRef.current = next;
                      setEnableSnapping(next);
                      if (!next) { layoutScaleSnapRef.current = null; setActiveGuidelines([]); }
                    }
                  }, 210).then(ok => { if (!ok) setMoreOpen(o => !o); });
                }}
                // 打開時只有圖標變亮，不畫圓形底
                className={`w-9 h-9 flex items-center justify-center transition-colors active:scale-90 ${
                  moreOpen ? 'text-white' : 'text-white/70'
                }`}
                title="更多" data-head-icon="more"
              >
                <Icon name="more_horiz" className="text-xl" />
              </button>
              {moreOpen && (
                <>
                  {/* 點旁邊就收起來 */}
                  {/* 這裡的層數只跟 header 裡面的東西比：整個工作區被關在 z-0 的
                      堆疊環境裡（見下面工作區那層的註解），所以選單一定在畫布的
                      照片、佈局上面 */}
                  <div className="fixed inset-0 z-[60]" onClick={() => setMoreOpen(false)} />
                  <div role="dialog" aria-label="跨頁拼圖更多選項" className="absolute right-0 top-[calc(100%+18px)] z-[61] w-36 rounded-2xl bg-[#101010] border border-white/10 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
                    {/* 直式 2:3、9:16 IG 吃不下，這一顆就整個不出現 */}
                    {igPreviewSupported && (
                      <>
                        <button
                          onClick={() => { setMoreOpen(false); setIgPreview(true); }}
                          className="w-full h-11 px-4 flex items-center text-[12px] font-bold text-white/90 hover:bg-white/10 transition-colors"
                        >
                          <span>預覽</span>
                        </button>
                        <div className="h-px bg-white/10" />
                      </>
                    )}
                    {/* 這一列只是說明，不能點；能點的只有右邊那顆開關。
                        開關切完選單也不收起來（常常要連著開開關關比對效果）。 */}
                    <div className="w-full h-11 px-4 flex items-center text-[12px] font-bold text-white/90">
                      <span>對齊</span>
                      {/* 顏色跟操作欄那些「選中」的按鈕同一套：開＝白底黑球，
                          關＝跟未選中的按鈕一樣的淡白。按下去不做任何變色。 */}
                      <button
                        onClick={() => {
                          const next = !enableSnappingRef.current;
                          enableSnappingRef.current = next;
                          setEnableSnapping(next);
                          if (!next) {
                            layoutScaleSnapRef.current = null;
                            setActiveGuidelines([]);
                          }
                        }}
                        role="switch"
                        aria-checked={enableSnapping}
                        title={enableSnapping ? '關閉對齊' : '開啟對齊'}
                        className={`ml-auto relative shrink-0 w-[38px] h-[22px] rounded-full transition-colors duration-200 ${
                          enableSnapping ? 'bg-white' : 'bg-white/[0.14]'
                        }`}
                      >
                        <span
                          className={`absolute top-[3px] left-[3px] w-4 h-4 rounded-full transition-transform duration-200 ease-out ${
                            enableSnapping ? 'translate-x-4 bg-black' : 'translate-x-0 bg-white/45'
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
              <div className="h-7 rounded-full bg-white text-black shadow-lg flex items-center overflow-hidden">
              <button
                onClick={() => {setExportOptionsOpen(false);setMoreOpen(false);startExport();}}
                disabled={exportState === 'processing' || !crossHasContent}
                style={{ opacity: pages.some(p => p.layouts.some(l => l.images.some(img => img.url !== ''))) || floatingImages.length > 0 ? 1 : .45 }}
                className="h-full pl-4 pr-2 text-[11px] font-black whitespace-nowrap"
              >
                儲存
              </button>
              <button data-grid-export-options-toggle aria-label="跨頁拼圖匯出選項" aria-expanded={exportOptionsOpen} onClick={e=>{setMoreOpen(false);const el=e.currentTarget;void openCollageExportMenu(el,{picture,imageFormat:imageExportFormat,videoFormat:videoExportFormat,fps:videoExportFps,quality:videoExportQuality,onImage:setImageExportFormat,onVideo:setVideoExportFormat,onFps:setVideoExportFps,onQuality:setVideoExportQuality}).then(ok=>{if(!ok)setExportOptionsOpen(v=>!v);});}} className="h-full w-7 pr-1 flex items-center justify-center active:opacity-60"><Icon name="more_horiz" className="text-[16px]"/></button>
              </div>
          </div>
          )}
          {exportOptionsOpen&&<CollageExportOptions picture={picture} label="跨頁拼圖匯出設定" panelRef={exportOptionsRef} imageFormat={imageExportFormat} videoFormat={videoExportFormat} fps={videoExportFps} quality={videoExportQuality} onImage={setImageExportFormat} onVideo={setVideoExportFormat} onFps={setVideoExportFps} onQuality={setVideoExportQuality}/>}
        </header>

      {/* 隱藏的檔案輸入 */}
      <input
        type="file"
        data-allow-alpha=""
        ref={fileInputRef}
        multiple
        accept={RAW_ACCEPT_IMG}
        onChange={(e) => handleFileChange(e, true)}
        className="hidden"
      />
      <input
        type="file"
        ref={vidInputRef}
        multiple
        accept={VIDEO_ACCEPT}
        onChange={(e) => handleFileChange(e, true)}
        className="hidden"
      />
      <input
        type="file"
        data-allow-alpha=""
        ref={replaceInputRef}
        accept={RAW_ACCEPT_IMG}
        multiple
        onChange={handleReplaceFileChange}
        className="hidden"
      />
      <input type="file" data-allow-alpha="" data-swap-photo="" ref={swapPhotoInputRef} accept={RAW_ACCEPT_IMG} onChange={handleSwapMedia} className="hidden" />
      <input type="file" data-swap-video="" ref={swapVideoInputRef} accept={VIDEO_ACCEPT} onChange={handleSwapMedia} className="hidden" />

      <input type="file" data-document-picker="" data-allow-alpha="" ref={documentInputRef} multiple accept={MEDIA_ACCEPT} onChange={e=>handleFileChange(e,true)} className="hidden" />

      {/* 主要工作區版面 */}
      {/* 整個工作區的空白（含頁面上下的黑底）都能用來取消選取：
          佈局放大時幾乎蓋滿整頁，只靠頁面內的細長空白很難點到 */}
      {/* z-0 讓整個工作區自成一個堆疊環境：裡面的照片是 60、62、64⋯⋯，
          圖層一多就會爬過 header 的 z-50，把三個點叫出來的選單壓在底下。
          關進來之後，畫布上的東西再多也只在這一層裡面排前後。 */}
      {/* 這一層往下延伸到工具列／欄位後面：玻璃欄位透得到後面的畫面，升降途中也不會先切掉一截。
          裡面預覽區的下內距跟著多一樣多，排版用的高度（containerSize）完全不變；看得到的範圍用 previewRect */}
      <div
        /* 往上也延伸到螢幕最頂（標題列、狀態列後面）：放大時預覽不會被切掉，上內距跟著多一樣多，排版完全不變 */
        style={{ marginTop: `calc(-1 * ${CROSS_TOP_LIFT})`, marginBottom: `calc(-1 * ${crossClosing?crossIdleHeight:crossHeight})` }}
        className={`flex-1 flex flex-col md:flex-row overflow-hidden relative z-0 ${igPreview ? 'vis-off' : ''}`}
        /* IG 淡入時不能透出底下的原預覽圖片；visibility 不會改變任何幾何，
           因此關閉後畫布直接就在原位。 */
        onPointerDown={(e) => {
          if (activeTab === 'motion') return;
          workspacePointerDown.current = {
            x: e.clientX, y: e.clientY, time: Date.now(),
            onBlank: isBlankTarget(e.target as Element | null),
            /* 有東西被選中時，拖畫布任何一處都是在搬那個物件（見 gestureScope）。
               那種手勢鬆手時不能算「在空白處放開＝取消選取」——
               使用者只是把東西拖到別的位置，不是想取消選取。 */
            movesObject: gestureScope(e.target as Element | null) !== 'pan',
          };
        }}
        onPointerUp={(e) => {
          if (activeTab === 'motion') return;
          if (!workspacePointerDown.current) return;
          const dx = e.clientX - workspacePointerDown.current.x;
          const dy = e.clientY - workspacePointerDown.current.y;
          const startBlank = workspacePointerDown.current.onBlank;
          const movedObject = workspacePointerDown.current.movesObject;
          workspacePointerDown.current = null;
          const target = e.target as Element | null;
          /* 放開手時才結算「要不要退出選中形狀」（見 resolveShapeExit） */
          resolveShapeExit(tapped());
          if (!tapped()) {
            // 從空白處按下、也在空白處放開＝取消選取（手指滑了多少都算）。
            // 但如果這一下其實是在搬某個被選中的物件，就不算 —— 鬆手要維持選取。
            if (startBlank && !movedObject && Math.hypot(dx, dy) >= 15 && isBlankTarget(target)) {
              setSelectedFloatingId(null);
              setSelectedIndex(null);
              setSelectedLayoutId(null);
              setInlineEditId(null);
            }
            return;
          }
          if (!target) return;
          applyTapSelection(target);
        }}
      >
        {polaPhotoId && (() => {
          const pimg = floatingImages.find(f => f.id === polaPhotoId);
          return pimg ? <PolaPhotoLayer img={pimg}
            onPatch={o => patchTextLayer(pimg.id, { shapeFrameOpts: o })}
            onExit={() => { setPolaPhotoId(null); setSelectedFloatingId(null); }} /> : null;
        })()}
        {/* 左側／上方的拼圖預覽區 */}
        <div 
          className={`flex-1 flex items-start ${activeTab === 'motion' ? 'touch-pan-x' : 'touch-none'} justify-start py-2 bg-[#070707] relative overflow-x-auto overflow-y-hidden select-none no-scrollbar overscroll-x-contain`}
          /* 拖起的頁面必須位於螢幕座標分割線之上；平時不建立額外層級。 */
          style={{ zIndex: pageDragIdx !== null ? 50 : undefined, overflowAnchor: 'none',
            paddingTop: `calc(8px + ${CROSS_TOP_LIFT})`, paddingBottom: `calc(8px + ${crossClosing?crossIdleHeight:crossHeight})` }}
          ref={containerRef}
          data-grid-preview-viewport="1"
          data-sys-scroll={sysScroll ? '1' : undefined}
          data-scene-lead={isNative() && pages.length > 1 && activeTab !== 'motion' ? 456 : undefined}
          onScroll={(e) => {
            /* 分割線在縮放容器外，必須跟 scroll 事件同一幀重定位。只靠
               activePageIndex 的 React 更新會等到滑動停下才移動。 */
            positionPageCtls();
            if (sysScrollRef.current) sysScrollAt.current = performance.now();
            /* 整體 pinch 時 scrollLeft 每一幀都會改。這時更新 activePageIndex
               只會迫使 React 重算所有向量畫布；圖片本身沒變，文字／符號／
               圖形卻被重新配置 backing store，視覺上就會抖動甚至偏一格。
               手勢結束後再由既有收尾決定頁面即可。 */
            if (canvasZoomRef.current || kAnimRef.current || sheetMoving() || crossScrollFrame.current || dragIdxRef.current!==null) return;
            if (!containerRef.current || pages.length <= 1) return;
            const scrollLeft = e.currentTarget.scrollLeft;
            const initialLeftOffset = stripOffset(containerSize.width, pagesScale);
            const center = scrollLeft + containerSize.width / 2;
            let closestIdx = 0;
            let minDistance = Infinity;
            for (let i = 0; i < pages.length; i++) {
              const pageCenter = initialLeftOffset + pagesScale * (i * (previewW) + previewW / 2);
              const distance = Math.abs(center - pageCenter);
              if (distance < minDistance) {
                minDistance = distance;
                closestIdx = i;
              }
            }
            if (sysScrollRef.current && (sysPanRef.current || (window as any).__abaiSysPan)) {
              /* 手指在滑、系統正在捲：停下來再換「目前頁」。滑到一半重算整個介面，文字、分割線那一層會來不及畫 */
              clearTimeout(sysIdleTimer.current); sysIdleTimer.current = window.setTimeout(() => { sysPanRef.current = false; if (canvasZoomRef.current || dragIdxRef.current !== null) return; setActivePageIndex(Math.min(closestIdx, pagesRef.current.length - 1)); crossStageRef.current?.dirty(260, true); }, 140);
            } else if (closestIdx !== activePageIndex) {
              setActivePageIndex(closestIdx);
            }
          }}
          /* iOS WebKit 會先把 touchstart 送給格子／文字等子層。改在 capture 階段
             先決定手勢歸屬，子層仍可處理單指長按，但再也不能搶走雙指縮放。 */
          onTouchStartCapture={activeTab === 'motion' ? () => {crossSheetIdleAnchorRef.current=null;} : handleWorkspaceTouchStart}
          onTouchMoveCapture={activeTab === 'motion' ? undefined : handleWorkspaceTouchMove}
          onTouchEndCapture={activeTab === 'motion' ? undefined : handleWorkspaceTouchEnd}
          onTouchCancelCapture={activeTab === 'motion' ? undefined : handleWorkspaceTouchEnd}
          onPointerDown={(e) => {
            if (activeTab === 'motion') return;
            workspacePointerDown.current = {
              x: e.clientX, y: e.clientY, time: Date.now(),
              onBlank: isBlankTarget(e.target as Element | null),
              /* 有東西被選中的時候，拖畫布任何一處都是在搬那個物件（見 gestureScope）。
                 那種手勢鬆手時就不能算「在空白處放開＝取消選取」——
                 使用者只是把東西拖到別的位置，不是想取消選取。 */
              movesObject: gestureScope(e.target as Element | null) !== 'pan',
            };
          }}
          onPointerUp={(e) => {
            if (activeTab === 'motion') return;
            if (workspacePointerDown.current) {
              const dx = e.clientX - workspacePointerDown.current.x;
              const dy = e.clientY - workspacePointerDown.current.y;
              const target = e.target as Element | null;
              const endOnBlank = isBlankTarget(target);
              resolveShapeExit(tapped());
              if (tapped()) {
                if (target) applyTapSelection(target);
              } else if (workspacePointerDown.current.onBlank && !workspacePointerDown.current.movesObject && Math.hypot(dx, dy) >= 15 && endOnBlank) {
                // 從空白處按下、也在空白處放開：不管手指滑了多少都算「取消選取」。
                // 不然只是點得手抖一點（超過 15px）就取消不掉，選取框與四角圓球會一直留著。
                setSelectedFloatingId(null);
                setSelectedIndex(null);
                setSelectedLayoutId(null);
                setInlineEditId(null);
              }
              workspacePointerDown.current = null;
            }
          }}
        >
          {(() => {
            return (
              <div
                className="flex flex-row flex-nowrap flex-shrink-0 items-start h-full transition-opacity duration-150"
                style={{
                  // max-content ＋ flex-shrink-0：這一排的寬度＝所有小孩加起來。
                  // 外層是 flex 容器，不鎖 shrink 的話這排會被壓回容器寬度，
                  // 右邊的留白就不算進 scrollWidth，最後一頁永遠捲不到正中間。
                  width: 'max-content',
                  minWidth: '100%',
                  /* 接續未完成專案時，IndexedDB 內容、頁面比例與方向會在同一輪
                     還原。還原完成前若先畫出預設 3:4 頁面，下一幀真正比例套上
                     後整排就會向下跳一下。等草稿與實際容器尺寸都準備好才顯示，
                     並讓下方既有的淡入接手；正常新專案的顯示時機不變。 */
                  opacity: containerMeasured && draftReady ? 1 : 0,
                }}
              >
                {/* 只做縮放（以左上角為原點）—— 外層已經是縮放後的尺寸了 */}
                {/*
                  這層的尺寸就是「縮放之後真正佔的大小」，裡面那層才做 scale。
                  這樣捲動範圍跟看到的大小一致：捲 1px 畫面就走 1px，
                  不需要每一帧回頭補位移 —— 之前那種補法在真機上，捲動是
                  合成執行緒在跑、補償是主執行緒在跑，差一帧就會抖得很明顯。

                  尺寸與左邊留白改由 applyStripGeometry 直接寫（每一帧一次）：
                  進出這個模式時，版面要跟著縮放倍率一起連續變化才會絲滑，
                  交給 React 寫的話尺寸會一次跳到目標值、只有縮放在慢慢跑。
                */}
                {/* 工作區的陰影用螢幕單位。跟著整條一起縮放模糊只會讓 WebKit 的離屏畫布白白變大；媒體解析度和頁面幾何不變 */}
                <div ref={stripShellRef} className={`flex-shrink-0 relative ${pageDragIdx !== null || dragSettle ? '' : 'shadow-[0_25px_60px_rgba(0,0,0,0.8)]'}`}>
                <div
                  ref={pagesColRef}
                  data-grid-pages-column="1"
                  className="flex flex-col items-start flex-shrink-0 relative"
                  style={{
                    // 外殼是「縮放後」的尺寸，這一層要自己撐住「縮放前」的尺寸，
                    // 不然會被外殼壓小、整排頁面就排不開（捲動範圍也會不夠）
                    width: `${pages.length * previewW}px`,
                    height: `${previewH}px`,
                    transformOrigin: 'left top',
                    // 這個模式只用來排頁面：頁面上的東西一律不能碰
                    // （左右滑動仍然可以，捲動是外層容器在處理的）
                    pointerEvents: pagesMode ? 'none' : undefined,
                  }}
                >
                  <div
                    ref={pagesContainerRef}
                    // 排頁面時不裁切也不打陰影：被拖到最邊邊的那一頁才不會被黑色蓋掉
                    className={`flex flex-row flex-nowrap relative ${
                      pageDragIdx !== null || dragSettle ? '' : 'overflow-hidden'
                    }`}
                    style={{
                      /* 所有頁面內容共用一個明確的繪製邊界。Safari 對 overflow:visible
                         的 SVG／文字在尺寸或位置連續變動時，偶爾只重畫新範圍、沒有
                         清掉舊範圍，於是圖形邊緣一路留下殘影；各子層分別合成時也會
                         因小數座標取整不同而互相抖動。把整排內容設成同一個 paint
                         containment，瀏覽器每幀會以這個完整區域失效與合成。 */
                      /* 排序時頁面會離開原來的整排邊界，paint containment 會像
                         左右黑色遮罩一樣把浮起的頁面切掉，因此此模式必須關閉；
                         一般編輯仍保留 paint containment 來避免互動殘影。 */
                      /* `contain: paint` 會讓 iOS WebKit 先把整排頁面拍成一張
                         當下倍率的點陣合成層；之後捏合只是拉伸那張快照，所以
                         照片、影片、文字、符號與圖形會一起變糊。頁面本來已有
                         overflow 邊界，不需要再用 paint containment 裁切。 */
                      contain: 'none',
                      isolation: 'isolate',
                    }}
                  >
                    {pages.map((page, pageIdx) => {
                      const previewScale = Math.max(0.0001, kRef.current || 1);
                      /* 排序模式的分隔線掛在右側頁面本體上，和頁面共用同一個
                         transform／transition；不再留在靜止的 1px flex 槽裡。 */
                      const pageMove = pageContentShift(pageIdx);
                      return (
                        <React.Fragment key={page.id}>
                          {/* 頁面共用一條邊；接縫是線條，絕不是版面間距 */}

                          <div
                            id={pageIdx === 0 ? "grid-preview-container" : `grid-preview-container-${pageIdx}`}
                            data-page-id={page.id}
                            onPointerDown={(e) => {
                              handleSwitchPage(pageIdx);
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSwitchPage(pageIdx);
                            }}
                            // 這裡刻意不裁切也不自成堆疊環境：佈局才能被拖出這一頁、
                            // 並和一般圖片互相穿插圖層（裁切改由整條頁面容器負責）
                            className="relative flex-shrink-0 cursor-pointer opacity-100"
                            // 排頁面拖曳：整張頁面（含裡面的佈局）一起跟著手指走。
                            // 被拿起來的那一張微微放大＋加陰影，其他張平順讓開。
                            style={(() => {
                              // 跟頁面上的自由圖層共用同一支（含放手後的收尾），
                              // 兩邊才會一起動、一起停
                              const mv = pageMove;
                              const lifted = !!mv && mv.s !== 1;
                              return {
                                width: `${previewW}px`,
                                height: `${previewH}px`,
                                backgroundColor: page.bgColor,
                                position: 'relative' as const,
                                transform: mv
                                  ? `translateX(${mv.dx}px)${lifted ? ` scale(${mv.s})` : ''}`
                                  : undefined,
                                transformOrigin: 'center center',
                                transition: pagesMode ? 'none' : undefined,
                                /* 唯一分割線是 400000；被長按拿起的整頁必須連同
                                   背景、佈局一起越過它，視覺上才真的是被拿起。 */
                                zIndex: lifted ? 450000 : undefined,
                              };
                            })()}
                          >
                            {/* 背景紋理：疊在底色上、所有內容之下，不影響點選與拖曳 */}
                            <PatternLayer w={previewW} h={previewH} opts={pagePattern(page)} />
                            {page.layouts.map((layout) => {
                              const pageTemplates = TEMPLATE_MAP[layout.images.length] || [];
                              const pageActiveTemplate = pageTemplates[layout.templateIndex] || pageTemplates[0] || { name: '預設', rects: [] };
                              // 捲到別頁時也要保持選取狀態，才能一路把佈局拖過去
                              const isThisLayoutSelected = selectedLayoutId === layout.id;
                              // 整組佈局＝一張圖片：縮放時所有東西（格子、間距、圓角、
                              // 格內照片）等比例一起變，看起來完全一樣。
                              // 而且是用真實尺寸而不是 transform: scale()，放大才不會糊。
                              const trueScale = layout.t?.scale ?? 1;
                              // 縮放手勢中用手勢開始時的尺寸排版，差的倍率交給 transform（見 holdLayoutVisual）
                              const ls = layoutVisualBase.current.get(layout.id) ?? trueScale;
                              const visualK = trueScale / ls;
                              const lbox = layoutBox(layout, previewW, previewH);
                              const lw = lbox.w * ls;
                              const lh = lbox.h * ls;
                              const insetLayout = isInsetLayout(layout);
                              const stableSeamless = !!layout.seamless && !insetLayout;
                              const nativeInset = insetLayout && layout.images.every(c => !hasPhotoFx(c.fx));
                              /* 一般與無縫共用同一個 GPU 畫面與已上傳的原圖：切換無縫只是換
                                 著色器參數，不再拆掉一個畫面、重新解碼與上傳全部原圖。 */
                              const nativeLayout = !insetLayout;
                              const gap = layout.seamless || insetLayout ? 0 : layout.gap * ls;
                              const radius = layout.seamless || insetLayout ? 0 : layout.radius * ls;
                              const lLeft = (previewW - lw) / 2 + (layout.t?.x || 0);
                              const lTop = (previewH - lh) / 2 + (layout.t?.y || 0);
                              // 選取框／四角用「現在真正的」尺寸（縮放手勢中佈局本體是用 transform 放大縮小的）
                              const lwTrue = lbox.w * trueScale, lhTrue = lbox.h * trueScale;
                              const lLeftTrue = (previewW - lwTrue) / 2 + (layout.t?.x || 0);
                              const lTopTrue = (previewH - lhTrue) / 2 + (layout.t?.y || 0);
                              return (
                              <div
                                key={layout.id}
                                data-layout-wrapper={pageIdx}
                                data-layout-id={layout.id}
                                data-layout-content-wrapper=""
                                data-layout-z={layout.z ?? 0}
                                data-seamless={layout.seamless && !insetLayout ? 'true' : undefined}
                                className="absolute"
                                style={{
                                  /* 位置一律用 transform 擺（無縫和一般一樣）。用 left/top 時佈局常落在
                                     22.6px 這種非整數位置，瀏覽器會在「放大之前」先把它取整到整數像素，
                                     放大後誤差跟著放大：畫面放大時裡面的照片偏掉一兩個像素、邊緣露出白線，
                                     而且誤差隨倍率一直變 —— 就是縮放時照片在框裡抖。transform 不取整。 */
                                  left: 0,
                                  top: 0,
                                  width: `${lw}px`,
                                  height: `${lh}px`,
                                  /* 只有拖著頁面排序（整條頁面的裁切暫時關掉）時才需要自己裁。
                                     平常整條頁面已經裁一次了，再在同一條邊上自己裁一次，兩刀的抗鋸齒疊在一起，
                                     邊上那一排就蓋不滿、露出頁面底色 —— 照片就是因為不重複裁才沒有縫。 */
                                  clipPath: pagesMode || (pagesVisual && !!sortOriginalIndices.current) ? (() => {
                                    if (pageDragIdx === null && !dragSettle) return undefined;
                                    const left = -pageIdx * previewW, right = (pages.length - pageIdx) * previewW;
                                    const cx = lLeft + lw / 2, cy = lTop + lh / 2;
                                    const rad = -(layout.t?.rot || 0) * Math.PI / 180;
                                    /* 上下邊往外讓約 3 個裝置像素：佈局貼齊頁面時，照片本來就往外多蓋一點
                                       （見 LayoutPhotoSurface 的 grow），剛好切在頁面邊上的話那一點又被切掉，
                                       iOS 的抗鋸齒裁切線會讓頁面白底透出來 —— 排頁面縮小的過程中就會閃白線。 */
                                    const m = 3 / ((typeof devicePixelRatio === 'number' ? devicePixelRatio : 2) * Math.max(0.05, kRef.current));
                                    // 沒轉角度：上下邊跟一般圖片一樣用每一格更新的半個螢幕像素（縮放過程中也一直是半個像素）
                                    if (!(layout.t?.rot)) {
                                      const yTop = -lTop, yBot = previewH - lTop, xl = left - lLeft, xr = right - lLeft;
                                      const hv = 'var(--preview-inverse-half, 0.5px)';
                                      /* 左右也要讓半個螢幕像素：第一頁的左邊、最後一頁的右邊跟這條裁切線是同一條邊，
                                         切在剛好的位置，頁面一離開整數像素就會透出一條頁面底色 */
                                      const L = `calc(${xl}px - ${hv})`, R = `calc(${xr}px + ${hv})`, T = `calc(${yTop}px - ${hv})`, B = `calc(${yBot}px + ${hv})`;
                                      return `polygon(${L} ${T}, ${R} ${T}, ${R} ${B}, ${L} ${B})`;
                                    }
                                    return `polygon(${[[left - m, -m], [right + m, -m], [right + m, previewH + m], [left - m, previewH + m]].map(([x, y]) => {
                                      const dx = x - cx, dy = y - cy;
                                      return `${dx * Math.cos(rad) - dy * Math.sin(rad) + lw / 2}px ${dx * Math.sin(rad) + dy * Math.cos(rad) + lh / 2}px`;
                                    }).join(',')})`;
                                  })() : undefined,
                                  transition: 'none',
                                  zIndex: 59 + (layout.z ?? 0) * 2,
                                  /* native zoom 不能讓每個格子各自成為取整／合成單位。
                                     整個佈局固定在同一個合成座標系，縮放時格子、本體與
                                     共享邊界作為一塊移動，不會各自跳到相鄰像素。 */
                                  isolation: 'isolate',
                                  backfaceVisibility: stableSeamless || nativeLayout ? undefined : 'hidden',
                                  willChange: stableSeamless || nativeLayout ? undefined : 'transform',
                                  // 拖、捏、轉的期間才升成合成層（見 markLayoutMotion），平常不升
                                  ...(layoutMotion.current.has(layout.id) ? { willChange: 'transform' } : null),
                                  pointerEvents: activeTab === 'motion' ? 'none' : undefined,
                                  /* 兩指旋轉：直接轉整個外框，裡面的格子、照片、
                                     選取框、四個角、那排按鈕全部跟著轉，
                                     連點擊命中判定都是瀏覽器自己算的。 */
                                  transform: `translate(${lLeft}px, ${lTop}px)${(layout.t?.rot || 0) !== 0 ? ` rotate(${layout.t!.rot}deg)` : ''}${Math.abs(visualK - 1) > 1e-9 ? ` scale(${visualK})` : ''}`,
                                  transformOrigin: `${lw / 2}px ${lh / 2}px`,
                                }}
                                onTouchStart={isThisLayoutSelected ? handleLayoutTouchStart : undefined}
                                onTouchMove={isThisLayoutSelected ? handleLayoutTouchMove : undefined}
                                onTouchEnd={isThisLayoutSelected ? handleLayoutTouchEnd : undefined}
                                onTouchCancel={isThisLayoutSelected ? handleLayoutTouchEnd : undefined}
                              >
                              {/* 動畫：整組佈局當成一張圖片。動畫時鐘每一格直接改這一層的 transform／opacity（不重畫 React） */}
                              <div data-layout-motion={layout.id} className="absolute inset-0" style={{ transformOrigin: '50% 50%' }}>
                              {nativeLayout && (() => {
                                /* 長按互換：被拿起、被懸停的那一格直接在畫照片時變暗（跟下面格子上那層黑同一個條件）。
                                   暗掉的範圍就是照片實際畫到的範圍 —— 無縫的融合帶、圓角、邊緣抗鋸齒都一致，
                                   不會像另外疊一層黑框那樣邊上留一圈沒暗到。 */
                                const swappingL = touchDraggedIndex !== null || draggedIndex !== null || floatDragSrc !== null;
                                const wholeSel = isThisLayoutSelected && selectedIndex === null && !swappingL;
                                const dims = layout.images.map((_, i) => ((isThisLayoutSelected && !wholeSel && (dragOverIndex === i || hoveredSwapTargetIndex === i || touchDraggedIndex === i || touchDragOverIndex === i))
                                  || (swapOver?.kind === 'cell' && swapOver.idx === i && swapOver.layoutId === layout.id)) ? 0.4 : 1);
                                return <LayoutPhotoSurface cells={layout.images} rects={pageActiveTemplate.rects} width={lw} height={lh} gap={gap} radius={radius} geomScale={ls} revision={lutRevision}
                                  fusion={stableSeamless ? (layout.seamlessAmount ?? 0) : undefined} previewId={layout.id} dims={dims}/>;
                              })()}
                              {nativeInset && <svg data-inset-photo-layer="1" width={lw} height={lh}
                                className="absolute inset-0 pointer-events-none" style={{zIndex: 15, overflow: 'visible'}}>
                                {pageActiveTemplate.rects.map((raw, idx) => {
                                  const r = resolveLayoutRect(raw, lw, lh, layout.overlaySize), c = layout.images[idx];
                                  const x=r.x*lw, y=r.y*lh, w=r.w*lw, h=r.h*lh;
                                  const iw=c?.naturalWidth || 800, ih=c?.naturalHeight || 600;
                                  const place=cellPhotoPlacement(w,h,iw,ih,c||{}),s=place.scale;
                                  const clip=`inset-${layout.id}-${idx}`;
                                  return <g key={idx}>
                                    <defs><clipPath id={clip}><rect x={x} y={y} width={w} height={h}/></clipPath></defs>
                                    {c?.url ? <g clipPath={`url(#${clip})`}>
                                      <image href={c.url} x={-iw/2} y={-ih/2} width={iw} height={ih}
                                        opacity={(c.opacity ?? 100)/100} preserveAspectRatio="none"
                                        transform={`translate(${x+w/2+place.dx} ${y+h/2+place.dy}) rotate(${place.rotation}) scale(${s})`}/>
                                    </g> : <rect x={x} y={y} width={w} height={h} fill="#0c0c0c"/>}
                                    {isThisLayoutSelected && selectedIndex===idx && !selectionDragging && !chromeLayer && <rect shapeRendering="crispEdges" x={x} y={y} width={w} height={h} fill="none" stroke="white" strokeDasharray={`${4 / Math.max(0.0001, kRef.current)} ${4 / Math.max(0.0001, kRef.current)}`} style={{strokeWidth:'var(--layout-grid-stroke, 1px)'}}/>}
                                  </g>;
                                })}
                                {layout.images.some(c=>!c.url) && <path
                                  d={pageActiveTemplate.rects.map((raw,i)=> {
                                    if (layout.images[i]?.url) return '';
                                    const r=resolveLayoutRect(raw,lw,lh,layout.overlaySize);
                                    return i<2 ? (i===0?`M0 ${lh/2}H${lw}`:'') : `M${r.x*lw} ${r.y*lh}h${r.w*lw}v${r.h*lh}h${-r.w*lw}Z`;
                                  }).join(' ')} fill="none" stroke="rgba(255,255,255,0.3)" style={{strokeWidth:'var(--layout-grid-stroke, 1px)'}}/>}
                              </svg>}
                              {(() => {
                                const layoutTransition = 'none';
                                const imageTransition = 'none';

                                return pageActiveTemplate.rects.map((rawRect, idx) => {
                                  const cell = layout.images[idx];
                                  const isSelected = selectedIndex === idx && isThisLayoutSelected;
                                  // 整組佈局被選取時（第一次點擊），格子是「整體的一部分」，
                                  // 不該再各自反白／發亮
                                  // 整組選取時格子不各自反白；但真的在拖曳交換時還是要有放置回饋
                                  const swapping = touchDraggedIndex !== null || draggedIndex !== null || floatDragSrc !== null;
                                  const wholeLayoutSelected = isThisLayoutSelected && selectedIndex === null && !swapping;
                                  const isDragOver = dragOverIndex === idx && isThisLayoutSelected && !wholeLayoutSelected;

                                  // 版面整體先內縮半個間距，格子本身再各留半個 padding，
                                  // 這樣格線寬度與最外圈留白一致，而且相鄰格子精準相接、絕不重疊
                                  // （相鄰兩格算出同一個浮點邊界，仍然精準相接）。
                                  // 座標刻意不取整數：取整的話，縮放佈局的過程中每一格會在
                                  // 不同時間點跳 1px，格內的照片看起來就在亂動。
                                  const inset = gap / 2;
                                  const areaW = Math.max(1, lw - inset * 2);
                                  const areaH = Math.max(1, lh - inset * 2);
                                  const rect = resolveLayoutRect(rawRect, areaW, areaH, layout.overlaySize);
                                  const leftPx = inset + rect.x * areaW;
                                  const rightPx = inset + (rect.x + rect.w) * areaW;
                                  const topPx = inset + rect.y * areaH;
                                  const bottomPx = inset + (rect.y + rect.h) * areaH;

                                  /* 預覽縮放期間整棵 React 樹不會逐幀重繪，外層 native zoom
                                     會負責連續縮放。格子若先各自 Math.round，再交給 zoom，
                                     每一條邊會在不同倍率跨過像素格：格子會抖，公共分割線也會
                                     忽隱忽現。這裡讓相鄰格直接共享同一組浮點邊界，整塊佈局只
                                     光柵化一次；靜止與手勢期間都不再切換幾何規則。 */
                                  const l0 = leftPx, t0 = topPx;
                                  const cellWidth = Math.max(1, rightPx - leftPx);
                                  const cellHeight = Math.max(1, bottomPx - topPx);
                                  const rawW = Math.max(1, rightPx - leftPx);
                                  const rawH = Math.max(1, bottomPx - topPx);
                                  const fixX = 0;
                                  const fixY = 0;

                                  if (!cell) {
                                    return (
                                      <div
                                        key={`slot-${idx}`}
                                        className="absolute bg-neutral-900 border border-neutral-800 flex items-center justify-center text-neutral-600"
                                        style={{
                                          left: `${l0}px`,
                                          top: `${t0}px`,
                                          width: `${cellWidth}px`,
                                          height: `${cellHeight}px`,
                                          padding: `${gap / 2}px`,
                                          transition: layoutTransition,
                                          ...(rect.squareOverlay ? {zIndex: 10} : {}),
                                        }}
                                      >
                                        <div
                                          className="w-full h-full flex items-center justify-center bg-neutral-950"
                                          style={{
                                            borderRadius: `${radius}px`,
                                            ...(radius > 0 ? { WebkitMaskImage: '-webkit-radial-gradient(white, black)' } : null),
                                          }}
                                        >
                                          <button
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              handleSwitchPage(pageIdx);
                                              setSelectedLayoutId(layout.id);
                                              setSlotToUpload(idx);
                                              replaceInputRef.current?.click();
                                            }}
                                            aria-label="新增圖片"
                                            className="w-[76px] h-[44px]"
                                          />
                                        </div>
                                      </div>
                                    );
                                  }

                                  // 空格位的卡片介面
                                  if (cell.url === '') {
                                    return (
                                      <div
                                        key={cell.id}
                                        data-cell-id={idx}
                                        onPointerDown={(e) => {
                                          dragOrMoveOccurredRef.current = false;
                                          pointerStartPosRef.current = { x: e.clientX, y: e.clientY };
                                        }}
                                        onPointerMove={(e) => {
                                          if (pointerStartPosRef.current) {
                                            const dx = e.clientX - pointerStartPosRef.current.x;
                                            const dy = e.clientY - pointerStartPosRef.current.y;
                                            if (Math.hypot(dx, dy) > 8) {
                                              dragOrMoveOccurredRef.current = true;
                                            }
                                          }
                                        }}
                                        onClick={(e) => {
                                          if (dragOrMoveOccurredRef.current) {
                                            e.stopPropagation();
                                            return;
                                          }
                                          e.stopPropagation();
                                          // 觸控已經在 touchend 處理過了，別讓合成出來的 click 再做一次
                                          if (Date.now() - touchHandledAtRef.current < 600) return;
                                          handleSwitchPage(pageIdx);
                                          // 與有照片的格子一致：第一次點擊先選中整組佈局，
                                          // 再點一次才進到這一格（開啟選圖）
                                          selectCellOrLayout(layout.id, idx);
                                        }}
                                        onDragOver={(e) => {
                                          handleSwitchPage(pageIdx);
                                          handleDragOver(e, idx);
                                        }}
                                        onDragLeave={handleDragLeave}
                                        onDrop={(e) => {
                                          handleSwitchPage(pageIdx);
                                          handleDrop(e, idx);
                                        }}
                                        onTouchStart={(e) => {
                                          handleSwitchPage(pageIdx);
                                          handleCellTouchStart(e, idx, layout.id);
                                        }}
                                        onTouchMove={(e) => handleCellTouchMove(e, idx, layout.id)}
                                        onTouchEnd={(e) => handleCellTouchEnd(e, idx, layout.id)}
                                        onTouchCancel={(e) => handleCellTouchEnd(e, idx, layout.id)}
                                        className="absolute cursor-pointer group"
                                        style={{
                                          left: `${l0}px`,
                                          top: `${t0}px`,
                                          width: `${cellWidth}px`,
                                          height: `${cellHeight}px`,
                                          padding: `${gap / 2}px`,
                                          transition: layoutTransition,
                                          ...(rect.squareOverlay ? {zIndex: 10} : {}),
                                        }}
                                      >
                                        <div 
                                        className={`w-full h-full relative flex flex-col items-center justify-center rounded-lg ${nativeLayout ? '' : 'bg-[#0c0c0c]'} transition-[background-color,box-shadow] duration-300 ${
                                            isSelected && !selectionDragging
                                              ? (nativeLayout ? '' : 'bg-[#141414] shadow-[0_0_15px_rgba(255,255,255,0.05)]')
                                              : (wholeLayoutSelected ? '' : 'cell-hover')
                                          }`}
                                          style={{
                                            borderRadius: `${radius}px`,
                                            /* 新增佈局的 radius 是 0。此時建立 WebKit mask 只會把每個
                                               相鄰格子拆成獨立合成層，重繪時從中間漏出頁面白底；真正
                                               有圓角時才需要這個抗鋸齒遮罩。 */
                                            ...(!nativeLayout && radius > 0 ? { WebkitMaskImage: '-webkit-radial-gradient(white, black)' } : null),
                                          }}
                                        >
                                          <button
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              handleSwitchPage(pageIdx);
                                              setSelectedLayoutId(layout.id);
                                              setSlotToUpload(idx);
                                              replaceInputRef.current?.click();
                                            }}
                                            aria-label="新增圖片"
                                            className="w-[76px] h-[44px]"
                                          />
                                          <div
                                            data-dim-overlay="1"
                                            className="absolute inset-0 pointer-events-none"
                                            style={{
                                              borderRadius: `${radius}px`,
                                              // 空格子也要有拖放回饋，一樣只用變亮暗示，不加白框
                                              backgroundColor: 'rgba(255,255,255,0.14)',
                                              opacity: (isThisLayoutSelected && !wholeLayoutSelected && (touchDragOverIndex === idx || isDragOver || hoveredSwapTargetIndex === idx)) ||
                                                (swapOver?.kind === 'cell' && swapOver.idx === idx && swapOver.layoutId === layout.id) ? 1 : 0,
                                            }}
                                          />
                                        </div>
                                      </div>
                                    );
                                  }

                                  const w_img = cell.naturalWidth || 800;
                                  const h_img = cell.naturalHeight || 600;
                                  /* 用「沒取整」的格子大小算，照片的縮放才不會跟著
                                     格線取整一起跳（框取整、照片連續，見上面的說明）。 */
                                  // 同一條取景規則（utils/layoutCellPhoto），預覽各路徑與匯出共用。
                                  const place = cellPhotoPlacement(rawW, rawH, w_img, h_img, cell);
                                  const finalScale = place.scale;

                                  const layoutW = w_img;
                                  const layoutH = h_img;
                                  // 整組佈局用 CSS scale 縮放時，格子跟著變大變小是對的，
                                  // 但格內照片本身不該跟著縮 —— 這裡反向抵銷掉 wrapper 的縮放。
                                  const cssScale = finalScale;

                                  return (
                                    <div
                                      key={cell.id}
                                      data-cell-id={idx}
                                      onPointerDown={(e) => {
                                        dragOrMoveOccurredRef.current = false;
                                        pointerStartPosRef.current = { x: e.clientX, y: e.clientY };
                                      }}
                                      onPointerMove={(e) => {
                                        if (pointerStartPosRef.current) {
                                          const dx = e.clientX - pointerStartPosRef.current.x;
                                          const dy = e.clientY - pointerStartPosRef.current.y;
                                          if (Math.hypot(dx, dy) > 8) {
                                            dragOrMoveOccurredRef.current = true;
                                          }
                                        }
                                      }}
                                      onClick={(e) => {
                                        if (dragOrMoveOccurredRef.current) {
                                          e.stopPropagation();
                                          return;
                                        }
                                        e.stopPropagation();
                                        if (Date.now() - touchHandledAtRef.current < 600) return;
                                        handleSwitchPage(pageIdx);
                                        selectCellOrLayout(layout.id, idx);
                                      }}
                                      draggable={selectedIndex !== idx || !isThisLayoutSelected}
                                      onDragStart={(e) => {
                                        handleSwitchPage(pageIdx);
                                        handleDragStart(e, idx);
                                      }}
                                      onDragOver={(e) => {
                                        handleSwitchPage(pageIdx);
                                        handleDragOver(e, idx);
                                      }}
                                      onDragLeave={handleDragLeave}
                                      onDrop={(e) => {
                                        handleSwitchPage(pageIdx);
                                        handleDrop(e, idx);
                                      }}
                                      onDragEnd={handleDragEnd}
                                      onTouchStart={(e) => {
                                        handleSwitchPage(pageIdx);
                                        handleCellTouchStart(e, idx, layout.id);
                                      }}
                                      onTouchMove={(e) => handleCellTouchMove(e, idx, layout.id)}
                                      onTouchEnd={(e) => handleCellTouchEnd(e, idx, layout.id)}
                                      onTouchCancel={(e) => handleCellTouchEnd(e, idx, layout.id)}
                                      className="absolute cursor-grab active:cursor-grabbing select-none group"
                                      style={{
                                        left: `${l0}px`,
                                        top: `${t0}px`,
                                        width: `${cellWidth}px`,
                                        height: `${cellHeight}px`,
                                        padding: `${gap / 2}px`,
                                        transition: layoutTransition,
                                        zIndex: rect.squareOverlay ? 10 : (isThisLayoutSelected && (isDragOver || touchDragOverIndex === idx || hoveredSwapTargetIndex === idx))
                                          ? 4
                                          : (isThisLayoutSelected && (draggedIndex === idx || touchDraggedIndex === idx))
                                            ? 3
                                            : isSelected
                                              ? 2
                                              : 1,
                                      }}
                                    >
                                      <div
                                        id={`cell-container-${idx}`}
                                        onPointerDown={(e) => {
                                          handleSwitchPage(pageIdx);
                                          handleContentPointerDown(e, idx);
                                        }}
                                        onPointerMove={handleContentPointerMove}
                                        onPointerUp={handleContentPointerUp}
                                        onPointerCancel={handleContentPointerUp}
                                        className={`relative w-full h-full overflow-hidden ${
                                          isSelected ? 'z-20' : ''
                                        }`}
                                        style={{
                                          // 只裁一次圓角：在反鋸齒的照片邊緣下面墊深色底，會看到一圈暗邊
                                          backgroundColor: 'transparent',
                                          // 這一格自己設了圓角就蓋掉佈局那根共用滑桿
                                          borderRadius: !layout.seamless && cell.imgRadius
                                            ? `${cornerR(cell.imgRadius, Math.max(0, cellWidth - gap), Math.max(0, cellHeight - gap))}px`
                                            : `${Math.min(radius, Math.max(0, cellWidth - gap) / 2, Math.max(0, cellHeight - gap) / 2)}px`,
                                          touchAction: 'none',
                                        }}
                                      >
                                        {(() => {
                                          const photoStyle: React.CSSProperties = {
                                            position: 'absolute',
                                            left: '50%',
                                            top: '50%',
                                            width: `${layoutW}px`,
                                            height: `${layoutH}px`,
                                            maxWidth: 'none',
                                            maxHeight: 'none',
                                            transformOrigin: 'center center',
                                            transform: `translate(-50%, -50%) translate(${place.dx + fixX}px, ${place.dy + fixY}px) rotate(${place.rotation}deg) scale(${cssScale})`,
                                            transition: imageTransition,
                                            opacity: (cell.opacity ?? 100) / 100,
                                            pointerEvents: 'none',
                                          };
                                          /* 畫面上這張實際多大就給多清楚的那一份（見 utils/previewCopies），存檔照樣用原圖 */
                                          const pvCellSrc = previewSrc(cell.url, Math.max(layoutW, layoutH) * Math.abs(cssScale || 1) * Math.min(3, window.devicePixelRatio || 1) * previewZoom() * 1.1);
                                          return <div className="layout-photo-content" style={{display:nativeInset || nativeLayout ? 'none' : 'contents'}}>{!nativeInset&&!nativeLayout&&!stableSeamless&&(hasPhotoFx(cell.fx)
                                            ? (
                                              <CellFxImage
                                                id={cell.id}
                                                url={pvCellSrc}
                                                fx={cell.fx!}
                                                style={photoStyle}
                                                lutRevision={lutRevision}
                                                boxW={cellWidth}
                                                boxH={cellHeight}
                                              />
                                            )
                                            : <img src={pvCellSrc} alt="cell" style={photoStyle} />)}</div>;
                                        })()}

                                        {/* 圖片上方的細實線外框 */}
                                        {isSelected && !chromeLayer && !selectionDragging && draggedIndex === null && touchDraggedIndex === null && (() => {
                                          /* 跟創意拼圖選中底圖同一款：1 螢幕像素的白色虛線（4／4），
                                             整條線畫在格子內側，不加陰影。 */
                                          const ui = 1 / Math.max(0.0001, kRef.current);
                                          const cr = Math.min(radius, Math.max(0, cellWidth - gap) / 2, Math.max(0, cellHeight - gap) / 2);
                                          return (
                                            <svg className="absolute inset-0 pointer-events-none z-30" width="100%" height="100%" style={{ overflow: 'visible' }} aria-hidden>
                                              <rect x={ui / 2} y={ui / 2} width={Math.max(0, cellWidth - gap - ui)} height={Math.max(0, cellHeight - gap - ui)}
                                                rx={Math.max(0, cr - ui / 2)} fill="none" stroke="white" strokeWidth={ui} strokeDasharray={`${4 * ui} ${4 * ui}`} />
                                            </svg>
                                          );
                                        })()}

                                        {/* 拖到上方時的提示疊層（用 React state） */}
                                        {(() => {
                                          const isFloatSwapOver = swapOver?.kind === 'cell' && swapOver.idx === idx && swapOver.layoutId === layout.id;
                                          return (
                                        <div
                                          /* 長按互換時被懸停的那一格只變暗，不加白框 */
                                          className="absolute inset-0 bg-black/60 z-30 pointer-events-none border-0"
                                          style={{
                                            borderRadius: `${radius}px`,
                                            // 原生佈局改在畫照片時變暗（見 LayoutPhotoSurface 的 dims），這層只給其他佈局用
                                            opacity: !nativeLayout && ((isThisLayoutSelected && !wholeLayoutSelected && (isDragOver || hoveredSwapTargetIndex === idx || touchDraggedIndex === idx || touchDragOverIndex === idx)) || isFloatSwapOver) ? 1 : 0
                                          }}
                                        />
                                          );
                                        })()}
                                      </div>
                                      {isSelected && !selectionDragging && draggedIndex === null && touchDraggedIndex === null && (() => {
                                        /* 只提高 z-index 無法逃離頁面／布局的裁切與堆疊環境。
                                           藥丸改掛到既有 chromeLayer，內容仍留在布局內，
                                           只有互動工具能完整浮在相鄰格子與黑色遮罩上方。 */
                                        const cellToolbar = (
                                        <div className="absolute left-1/2 flex items-center z-[300] bg-white backdrop-blur-md rounded-full pointer-events-auto"
                                             style={(() => {
                                               const common = {
                                                 gap: uiPx(4),
                                                 padding: uiPx(4),
                                                 boxShadow: `0 ${uiPx(3)} ${uiPx(10)} rgba(0,0,0,0.22), 0 0 0 ${uiPx(0.5)} rgba(0,0,0,0.06)`,
                                               };
                                               return lTop + t0 + cellHeight + 46 / Math.max(0.0001, kRef.current) > previewH
                                                 ? { ...common, bottom: '100%', marginBottom: uiPx(8), transform: 'translate(-50%, 0)', transformOrigin: 'bottom center' }
                                                 : { ...common, top: '100%', marginTop: uiPx(8), transform: 'translate(-50%, 0)', transformOrigin: 'top center' };
                                             })()}
                                             onPointerDown={(e) => e.stopPropagation()}
                                             onTouchStart={(e) => e.stopPropagation()}
                                        >
                                          <button
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              handleDeleteCellImage(idx);
                                              setSelectedIndex(null);
                                            }}
                                            style={{ width: uiPx(26), height: uiPx(26) }}
                                            className="text-black hover:text-neutral-400 rounded-full transition-colors flex items-center justify-center"
                                          >
                                            <Trash2 style={uiBox(14)} />
                                          </button>
                                          <button
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              setSelectedLayoutId(layout.id);
                                              setSlotToUpload(idx);
                                              replaceInputRef.current?.click();
                                            }}
                                            style={{ width: uiPx(26), height: uiPx(26) }}
                                            className="text-black hover:text-neutral-400 rounded-full transition-colors flex items-center justify-center"
                                          >
                                            <RefreshCw style={uiBox(14)} />
                                          </button>
                                          {/* 跟浮動圖片同一顆「圖片調整」，進的是同一個編輯面板 */}
                                          <button
                                            onClick={(e) => { e.stopPropagation(); crossEdit(); }}
                                            title="圖片調整"
                                            style={{ width: uiPx(26), height: uiPx(26) }}
                                            className="text-black hover:text-neutral-400 rounded-full transition-colors flex items-center justify-center"
                                          >
                                            <Sliders style={uiBox(14)} />
                                          </button>
                                        </div>
                                        );
                                        if (!chromeLayer) return cellToolbar;
                                        const pageMove = pageContentShift(pageIdx);
                                        const pageLifted = !!pageMove && pageMove.s !== 1;
                                        return createPortal(
                                          <div
                                            className="absolute pointer-events-none"
                                            style={{
                                              left: pageIdx * (previewW),
                                              top: 0,
                                              width: previewW,
                                              height: previewH,
                                              transform: pageMove
                                                ? `translateX(${pageMove.dx}px)${pageLifted ? ` scale(${pageMove.s})` : ''}`
                                                : undefined,
                                              transformOrigin: 'center center',
                                              transition: pageMove ? (pageMove.live ? 'none' : 'transform 220ms cubic-bezier(0.2,0,0,1)') : undefined,
                                              zIndex: 200000,
                                              willChange: CHROME_OWN_LAYER,
                                            }}
                                          >
                                            <div
                                              className="absolute pointer-events-none"
                                              style={{
                                                left: lLeft,
                                                top: lTop,
                                                width: lw,
                                                height: lh,
                                                transform: (layout.t?.rot || 0) !== 0 ? `rotate(${layout.t!.rot}deg)` : undefined,
                                                transformOrigin: 'center center',
                                              }}
                                            >
                                              <div
                                                className="absolute pointer-events-none"
                                                style={{ left: l0, top: t0, width: cellWidth, height: cellHeight }}
                                              >
                                                {cellToolbar}
                                              </div>
                                            </div>
                                          </div>,
                                          chromeLayer,
                                        );
                                      })()}
                                    </div>
                                  );
                                });
                              })()}

                              {/* 空格子的分割線集中在同一個 SVG 中繪製。原本每格各畫一圈
                                  dashed border，相鄰邊會重疊成兩個獨立合成層；native zoom
                                  時兩層取整不同便會閃爍或有一層暫時消失。單一向量層共享
                                  座標，non-scaling-stroke 則讓線寬不隨預覽放大縮小。 */}
                              {!nativeInset && layout.images.some(cell => !cell || cell.url === '') && (() => {
                                const emptyRects = pageActiveTemplate.rects.flatMap((rawRect, idx) => {
                                  const cell = layout.images[idx];
                                  if (cell && cell.url !== '') return [];
                                  const inset = gap / 2;
                                  const areaW = Math.max(1, lw - inset * 2);
                                  const areaH = Math.max(1, lh - inset * 2);
                                  const rect = resolveLayoutRect(rawRect, areaW, areaH, layout.overlaySize);
                                  const x = inset + rect.x * areaW + gap / 2;
                                  const y = inset + rect.y * areaH + gap / 2;
                                  const w = Math.max(0, rect.w * areaW - gap);
                                  const h = Math.max(0, rect.h * areaH - gap);
                                  return [{ idx, x, y, w, h }];
                                });
                                /* 所有矩形作為同一個 path 的子路徑一次點陣化。即使橫線與
                                   豎線在交點相遇，也只會混合一次 alpha，不會疊成更白的點。 */
                                // 最外圍不算格線。相鄰空格共用的邊只畫一次，不是每格各畫
                                const d = emptyCellSeparators(pageActiveTemplate.rects.map(r=>resolveLayoutRect(r,lw-gap,lh-gap,layout.overlaySize)),layout.images.map(c=>!c?.url))
                                  .map(l=>`M${gap/2+l.x1*(lw-gap)} ${gap/2+l.y1*(lh-gap)}L${gap/2+l.x2*(lw-gap)} ${gap/2+l.y2*(lh-gap)}`).join(' ');
                                const selectedEmpty = emptyRects.find(r =>
                                  r.idx === selectedIndex && isThisLayoutSelected);
                                const V = Math.max(1e-4, visualK);
                                const selDash = 4 / Math.max(0.0001, kRef.current);
                                /* 虛線與「＋ 新增圖片」放在自己的一層：用反向縮放抵銷佈局縮放手勢的 transform，
                                   這一層在螢幕上的倍率永遠是 1 —— 縮放途中瀏覽器每一格都直接畫向量（不會把它當成
                                   一張點陣圖放大縮小而變糊）；大小、線寬、虛線間隔則在手勢中由 applyLiveLayoutDom
                                   每一格照當下倍率更新（不用等放開）。仍在佈局裡面，上下層關係不變。 */
                                return (
                                <div data-layout-overlay={layout.id} className="absolute pointer-events-none z-[5]"
                                  ref={el => { if (el) applyLayoutOverlay(el, lw, lh, V); }}
                                  style={{ left: 0, top: 0, width: `${lw * V}px`, height: `${lh * V}px`,
                                    transform: Math.abs(V - 1) > 1e-9 ? `scale(${1 / V})` : undefined, transformOrigin: '0 0', willChange: 'transform' }}>
                                <svg
                                  data-layout-grid-lines={layout.id}
                                  className="absolute inset-0 w-full h-full pointer-events-none"
                                  viewBox={`0 0 ${lw} ${lh}`}
                                  preserveAspectRatio="none"
                                  style={{ overflow: 'visible' }}
                                  aria-hidden
                                >
                                  <path
                                    d={d}
                                    fill="none"
                                    stroke="rgba(255,255,255,0.10)"
                                    data-grid-dash="3"
                                    strokeDasharray={`${3 / V} ${3 / V}`}
                                    style={{ strokeWidth: `calc(var(--layout-grid-stroke, 1px) / ${V})` }}
                                  />
                                  {selectedEmpty && !chromeLayer && (
                                    <rect
                                      x={selectedEmpty.x} y={selectedEmpty.y}
                                      width={selectedEmpty.w} height={selectedEmpty.h}
                                      fill="none" stroke="white"
                                      data-grid-dash={selDash}
                                      strokeDasharray={`${selDash / V} ${selDash / V}`}
                                      style={{ strokeWidth: `calc(var(--layout-grid-stroke, 1px) / ${V})` }}
                                    />
                                  )}
                                </svg>
                                {!insetLayout && <LayoutEmptyPromptLayer cells={emptyRects} width={lw} height={lh} visualK={visualK} />}
                                </div>
                                );
                              })()}

                              {/* 長按互換拖曳中不畫整組佈局的選取框（沒選佈局時長按，會暫時選起來給互換用，框不該跳出來） */}
                              {isThisLayoutSelected && selectedIndex === null && touchDraggedIndex === null && (() => {
                                const dot = 'absolute w-3.5 h-3.5 rounded-full bg-white shadow-[0_2px_5px_rgba(0,0,0,0.5)] z-[60] pointer-events-auto touch-none';
                                /* 整組佈局放大到超出畫布時，四個角跟按鈕本來會被頁面容器的
                                   overflow-hidden 切掉 —— 抓不到角、也按不到刪除。
                                   跟一般圖片一樣：外框搬到不會被裁切的那一層去畫。 */
                                const mvChrome = pageContentShift(pageIdx);
                                const liftedChrome = !!mvChrome && mvChrome.s !== 1;
                                const corner = (key: 'tl' | 'tr' | 'bl' | 'br', pos: string, cursor: string) => (
                                  <div
                                    key={key}
                                    className={`${dot} ${pos} ${cursor}`}
                                    style={{
                                      width: uiPx(14),
                                      height: uiPx(14),
                                      transform: 'translate(-50%, -50%)',
                                      boxShadow: `0 ${uiPx(2)} ${uiPx(5)} rgba(0,0,0,0.5)`,
                                    }}
                                    onPointerDown={(e) => handleLayoutCornerDown(e, key)}
                                    onPointerMove={handleLayoutCornerMove}
                                    onPointerUp={handleLayoutCornerUp}
                                    onPointerCancel={handleLayoutCornerUp}
                                  >{grabPad(key, lw * kRef.current, lh * kRef.current)}</div>
                                );
                                const layoutChrome = (
                                  /* 對齊線亮起來時，整組外框（選取框、四顆圓球、按鈕列）一起讓位
                                     —— 跟一般圖片、文字同一個規則（見 showChrome）。
                                     用 visibility 而不是拆掉：拆掉的話有 transform 的圖層
                                     偶爾不會重繪，畫面上會留下已經該消失的框。 */
                                  <div
                                    className="absolute inset-0 pointer-events-none"
                                    style={{ visibility: activeGuidelines.length > 0 || selectionDragging ? 'hidden' : 'visible' }}
                                  >
                                    {/* 框與四顆角球跟著佈局的動畫一起動（按鈕列不動），見 paintLayoutMotion */}
                                    <div data-layout-chrome-motion={layout.id} className="absolute inset-0 pointer-events-none" style={{ transformOrigin: '50% 50%' }}>
                                    {/* 選取框跟照片用同一種畫法、同一組粗細（向量線、四邊對齊螢幕像素、內緣貼著佈局的邊）。
                                        以前是 CSS outline 加陰影，畫法不同，看起來就跟照片的框不一樣 */}
                                    <svg data-layout-selection-frame={layout.id} aria-hidden className="absolute inset-0 pointer-events-none z-[55]"
                                      style={{ width: '100%', height: '100%', overflow: 'visible', filter: `drop-shadow(0 0 ${uiPx(2)} rgba(0,0,0,0.28))` }}>
                                      <rect x="0" y="0" width="100%" height="100%" fill="none" stroke="rgba(255,255,255,.95)" data-frame-hug
                                        style={{ strokeWidth: `calc(var(--layout-grid-stroke, 1px) * ${crispStroke(0.75)})` }}
                                        ref={el => snapFrame(el)} data-frame-snap={axisAligned(layout.t?.rot) ? 'on' : 'off'} />
                                    </svg>
                                    {corner('tl', 'top-0 left-0', 'cursor-nwse-resize')}
                                    {corner('tr', 'top-0 left-full', 'cursor-nesw-resize')}
                                    {corner('bl', 'top-full left-0', 'cursor-nesw-resize')}
                                    {corner('br', 'top-full left-full', 'cursor-nwse-resize')}
                                    </div>
                                    {/* 按鈕列跟一般圖片、文字同一套：掛在中心、沿「畫面的」Y 軸
                                        推到轉完外接框的外面，再反向轉回來 —— 佈局轉了，
                                        按鈕仍然是正的（只有選取框跟角球跟著轉）。 */}
                                    <div
                                      className="absolute left-1/2 top-1/2 flex items-center gap-0.5 bg-white rounded-full p-0.5 pointer-events-auto z-[60]"
                                      data-layout-pill={layout.id} data-cross-context-pill=""
                                      style={(() => {
                                        // 用「現在真正的」尺寸算（縮放手勢中 lw／lh 是手勢開始時的尺寸，藥丸會停在原地）
                                        return {
                                          transform: layoutPillTransform(lwTrue, lhTrue, layout.t?.y || 0, layout.t?.rot || 0),
                                          gap: uiPx(2),
                                          padding: uiPx(2),
                                          boxShadow: `0 ${uiPx(3)} ${uiPx(10)} rgba(0,0,0,0.22), 0 0 0 ${uiPx(0.5)} rgba(0,0,0,0.06)`,
                                        };
                                      })()}
                                      onPointerDown={(e) => e.stopPropagation()}
                                      onTouchStart={(e) => e.stopPropagation()}
                                    >
                                      {/* 上下移動走跟照片、文字同一條圖層清單 */}
                                      {(() => {
                                        const pos = stackPos('layout', layout.id);
                                        const canDown = pos > 0;
                                        const canUp = pos >= 0 && pos < layerStack.length - 1;
                                        return (
                                          <>
                                            <button
                                              onClick={(e) => { e.stopPropagation(); if (canDown) moveInStack('layout', layout.id, -1); }}
                                              disabled={!canDown}
                                              title="下移一層"
                                              style={{ width: uiPx(28), height: uiPx(28) }}
                                              className={`rounded-full flex items-center justify-center ${canDown ? 'text-black hover:bg-black/10' : 'text-black/25 cursor-default'}`}
                                            >
                                              <MoveDown style={uiBox(14)} />
                                            </button>
                                            <button
                                              onClick={(e) => { e.stopPropagation(); if (canUp) moveInStack('layout', layout.id, 1); }}
                                              disabled={!canUp}
                                              title="上移一層"
                                              style={{ width: uiPx(28), height: uiPx(28) }}
                                              className={`rounded-full flex items-center justify-center ${canUp ? 'text-black hover:bg-black/10' : 'text-black/25 cursor-default'}`}
                                            >
                                              <MoveUp style={uiBox(14)} />
                                            </button>
                                          </>
                                        );
                                      })()}
                                      <button
                                        onClick={(e) => { e.stopPropagation(); crossEdit(); }}
                                        title="佈局調整"
                                        style={{ width: uiPx(28), height: uiPx(28) }}
                                        className="rounded-full hover:bg-black/10 flex items-center justify-center text-black"
                                      >
                                        <Sliders style={uiBox(14)} />
                                      </button>
                                      <button onClick={(e) => { e.stopPropagation(); handleDeleteLayout(); }} title="刪除佈局" style={{ width: uiPx(28), height: uiPx(28) }}
                                        className="rounded-full hover:bg-black/10 flex items-center justify-center text-black">
                                        <Trash2 style={uiBox(14)} />
                                      </button>
                                    </div>
                                  </div>
                                );

                                // 拿不到外框層就照原本的方式畫在佈局身上，行為完全不變
                                if (!chromeLayer) return layoutChrome;

                                return createPortal(
                                  /* 外面這層＝那一頁（含排頁面時整頁的位移與縮放，
                                     直接呼叫同一支 pageContentShift，不會跟頁面走散） */
                                  <div
                                    className="absolute pointer-events-none"
                                    style={{
                                      left: `${pageIdx * (previewW)}px`,
                                      top: 0,
                                      width: `${previewW}px`,
                                      height: `${previewH}px`,
                                      transformOrigin: 'center center',
                                      transition: pagesMode ? 'none' : undefined,
                                      zIndex: 100000 + (layout.z ?? 0) * 2 + 1,
                                      /* 取消選取時這一整層是被拆掉的，而被 transform 提升過的相鄰圖層
                                         有時候不會把它讓出來的那塊重畫 —— 畫面上就留著一個已經不存在的
                                         選取框。讓這一層自己就是一個合成層（跟圖片那邊同一招），
                                         拆掉時整層一起消失，不會有殘影留在別人的圖層上。 */
                                      /* 靜止選中 UI 不建立點陣合成層，否則再被整個預覽
                                         放大時，框、控制點和藥丸都會拿低解析貼圖硬拉。
                                         只有頁面真的在拖曳時才短暫使用 transform。 */
                                      transform: mvChrome
                                        ? `translateX(${mvChrome.dx}px)${liftedChrome ? ` scale(${mvChrome.s})` : ''}`
                                        : undefined,
                                      willChange: mvChrome?.live ? 'transform' : undefined,
                                      backfaceVisibility: mvChrome ? 'hidden' : undefined,
                                    }}
                                  >
                                    {/* 裡面這層＝佈局自己的框。尺寸跟真正那個 wrapper 一模一樣，
                                        而且同樣掛著 data-layout-wrapper／data-layout-id ——
                                        拖角球是用 closest('[data-layout-wrapper]') 的中心當支點的，
                                        少了這兩個屬性就會抓不到支點、縮放整組失效。 */}
                                    <div
                                      data-layout-wrapper={pageIdx}
                                      data-layout-id={layout.id}
                                      data-layout-chrome-box=""
                                      className="absolute pointer-events-none"
                                      style={{
                                        /* 圖層只跟佈局的框一樣大（跟照片同一招）。以前掛在外面整頁那一層：框剛好畫在那一層的邊外，
                                           又跟著倍率變得很大、被系統切成好幾塊，從背景回來時會少掉一半或一閃一閃 */
                                        willChange: CHROME_OWN_LAYER,
                                        left: `${lLeftTrue}px`,
                                        top: `${lTopTrue}px`,
                                        width: `${lwTrue}px`,
                                        height: `${lhTrue}px`,
                                        // 佈局轉了角度時，這層也要一起轉，
                                        // 不然選取框、角球、按鈕列會留在原地不跟著轉。
                                        ...((layout.t?.rot || 0) !== 0
                                          ? {
                                              transform: `rotate(${layout.t!.rot}deg)`,
                                              transformOrigin: 'center center',
                                            }
                                          : null),
                                      }}
                                    >
                                      {layoutChrome}
                                    </div>
                                  </div>,
                                  chromeLayer,
                                );
                              })()}
                              {/* 選中佈局裡的一格照片：虛線框畫在外框層（跟整組佈局的框同一層），
                                  不再畫在格子裡面 —— 格子是內容的一部分，放大預覽時被當成一張圖拉大，線就糊了；
                                  而且線不能壓在照片內側最外圈。現在框線的內緣剛好貼著照片外緣，
                                  不管放多大都是 1 個螢幕像素、清楚的。 */}
                              {chromeLayer && isThisLayoutSelected && selectedIndex !== null && !selectionDragging && draggedIndex === null && touchDraggedIndex === null && (() => {
                                const raw = pageActiveTemplate.rects[selectedIndex];
                                if (!raw) return null;
                                const gapF = nativeInset ? 0 : gap, inset = gapF / 2, areaW = Math.max(1, lw - gapF), areaH = Math.max(1, lh - gapF);
                                const rr = resolveLayoutRect(raw, areaW, areaH, layout.overlaySize);
                                const px = inset + rr.x * areaW + gapF / 2, py = inset + rr.y * areaH + gapF / 2;
                                const pw = Math.max(0, rr.w * areaW - gapF), ph = Math.max(0, rr.h * areaH - gapF);
                                const kF = Math.max(0.0001, kRef.current);
                                const fw = pw / lw * lwTrue, fh = ph / lh * lhTrue;
                                const cr = Math.min(radius, pw / 2, ph / 2) * (lwTrue / Math.max(1e-6, lw));
                                const mvC = pageContentShift(pageIdx);
                                return createPortal(
                                  <div className="absolute pointer-events-none" style={{
                                    left: `${pageIdx * previewW}px`, top: 0, width: `${previewW}px`, height: `${previewH}px`,
                                    transformOrigin: 'center center', zIndex: 100000 + (layout.z ?? 0) * 2 + 1,
                                    transform: mvC ? `translateX(${mvC.dx}px)${mvC.s !== 1 ? ` scale(${mvC.s})` : ''}` : undefined,
                                  }}>
                                    <div className="absolute pointer-events-none" style={{ willChange: CHROME_OWN_LAYER,
                                      left: `${lLeftTrue}px`, top: `${lTopTrue}px`, width: `${lwTrue}px`, height: `${lhTrue}px`,
                                      ...((layout.t?.rot || 0) !== 0 ? { transform: `rotate(${layout.t!.rot}deg)`, transformOrigin: 'center center' } : null),
                                    }}>
                                      <svg data-cell-selection-frame aria-hidden className="absolute pointer-events-none" style={{
                                        left: `${(px / lw) * 100}%`, top: `${(py / lh) * 100}%`,
                                        width: `${(pw / lw) * 100}%`, height: `${(ph / lh) * 100}%`,
                                        overflow: 'visible',
                                      }}>
                                        <rect width="100%" height="100%" rx={cr > 0 ? cr + .5 / kF : 0} fill="none" stroke="white" data-frame-hug
                                          ref={el => snapFrame(el)} data-frame-snap={axisAligned(layout.t?.rot) ? 'on' : 'off'} data-frame-w={fw} data-frame-h={fh} data-frame-r={cr} strokeDasharray={frameDash(fw * kF, fh * kF, 4, 1 / kF, cr * kF)}
                                          style={{ strokeWidth: 'var(--layout-grid-stroke, 1px)' }} />
                                      </svg>
                                    </div>
                                  </div>,
                                  chromeLayer,
                                );
                              })()}
                              </div>
                              </div>
                              );
                            })}

                          </div>
                        </React.Fragment>
                      );
                    })}

                     {floatingImages.map((fImg, fIdx) => (
                      <FloatingImageComponent
                        motionLock={motionSettled}
                        key={fImg.id}
                        scene={vectorScene}
                        sceneMotionFrame={sceneMotionFrame}
                        image={fImg}
                        // 向量線條在場景裡動，它看不見的點擊範圍要維持固定的物件邏輯邊界
                        motionFrame={(activeTab === 'motion' || motionEaseRef.current?.out) && needsDomMotion(fImg)
                          ? easedFrame(frameForItem(fImg, fIdx, motionTime), classicObjectMotionOf(fImg.mo).in)
                          : null}
                        motionPickOnly={motionSettled}
                        motionTargetFlash={activeTab === 'motion' && motionFlash?.id === fImg.id ? motionFlash.nonce : null}
                        videoPaused={motionSettled && !motionPlaying}
                        isSelected={activeTab !== 'motion' && selectedFloatingId === fImg.id}
                        shapeSelected={shapeSelId === fImg.id}
                        onShapeTap={(cx, cy) => {
                          if (!isImgShaped((fImg as any).imgShape)) return;
                          const inside = hitFloatingShape(fImg, cx, cy);
                          // 已選中又點在圖案裡面 → 進第二段；點在圖案外面 → 退回第一段
                          if (inside && selectedFloatingId === fImg.id) setShapeSelId(fImg.id);
                          else if (!inside) setShapeSelId(null);
                          // 點在形狀外面但還在圖片身上：退回「選中圖片」，選取本身留著
                        }}
                        hasActiveGuidelines={activeGuidelines.length > 0}
                        stackIndex={fIdx}
                        // 選取框那一組改畫在不會被裁切的那一層
                        chromeLayer={chromeLayer}
                        touchMode={motionSettled ? 'pan-x' : 'none'}
                        hideToolbar={pinchFloatingId === fImg.id || (selectionDragging && selectedFloatingId === fImg.id)}
                        hideChrome={(tuningEdge || selectionDragging || pinchFloatingId === fImg.id) && selectedFloatingId === fImg.id}
                        /* 一般圖形、文字、符號在手勢前中後都使用同一份 SVG，
                           不再切換 PNG 快照。只有必須用 Canvas 畫的借用圖案保留
                           手勢旗標；它也不會影響一般向量物件的幾何或選中框。 */
                        gestureRendering={pinchFloatingId === fImg.id && (!!fImg.shape || fImg.text !== undefined)}
                        /* 手指正在拖／縮放／拉邊某一顆物件時，在它「底下或就是它」的遮罩，
                           底下的東西都不會變：沿用同一張底圖（見 ClassicVectorScene.backdrop）。 */
                        backdropFrozen={isBackdropMask(fImg.shape) && (() => {
                          const id = pinchFloatingId || ((selectionDragging || !!tuningEdge) ? selectedFloatingId : null);
                          const g = id ? floatingImages.findIndex(f => f.id === id) : -1;
                          return g >= 0 && fIdx <= g;
                        })()}
                        liveTuning={vectorTuningId === fImg.id}
                        // 排頁面拖曳時，圖層要跟著自己那一頁一起移動
                        dragShift={floatingDragShift(fImg)}
                        sortPage={pagesMode || (pagesVisual && !!sortOriginalIndices.current) ? (() => {
                          const index = sortingPageOf(fImg, previewW, pages.length);
                          return { index, width: previewW, height: previewH, totalWidth: pages.length * previewW,
                            clipLeft: 0, clipContents: pageDragIdx !== null || !!dragSettle };
                        })() : null}
                        lutRevision={lutRevision}
                        toolbarAbove={(() => {
                          // 旋轉之後外接框會變高，要用轉過的高度判斷下面還有沒有位置
                          const rad = (fImg.rotation * Math.PI) / 180;
                          const halfSpan = (fImg.width * fImg.scale * Math.abs(Math.sin(rad))
                            + fImg.height * fImg.scale * Math.abs(Math.cos(rad))) / 2;
                          const cy = fImg.y + fImg.height / 2;
                          const crossedLowerThird = cy > previewH * (2 / 3);
                          const aboveFits = cy - halfSpan - 52 >= 0;
                          return crossedLowerThird && aboveFits;
                        })()}
                        maxTextWidth={previewW}
                        canvasHeight={previewH}
                        isTextEditing={inlineEditId === fImg.id}
                        onTextEditEnd={() => setInlineEditId(prev => (prev === fImg.id ? null : prev))}
                        // 圖層上下是所有物件共用一條清單（照片、文字、佈局都算），
                        // 圖片才爬得到佈局上面
                        canLayerDown={stackPos('float', fImg.id) > 0}
                        canLayerUp={stackPos('float', fImg.id) < layerStack.length - 1}
                        onLayerAction={(action) => {
                          if (action === 'delete') {
                            setFloatingImages(prev => prev.filter(f => f.id !== fImg.id));
                            setSelectedFloatingId(null);
                            return;
                          }
                          if (action === 'edit') {
                            // 圖片與文字都進同一個「編輯」分頁，只是裡面長得不一樣
                            crossEdit(false, () => {
                              if (fImg.text === undefined) return;
                              setEditingTextId(fImg.id); setInlineEditId(null);
                              if (!fImg.sym) setTextSheetId(fImg.id);
                            });
                            return;
                          }
                          if (action === 'copy') {
                            handleDuplicateFloating(fImg.id);
                            return;
                          }
                          moveInStack('float', fImg.id, action === 'up' ? 1 : -1);
                        }}
                        isSwapTarget={swapOver?.kind === 'floating' && swapOver.id === fImg.id}
                        isSwapSource={floatDragSrc !== null && floatSwapRef.current?.id === fImg.id}
                        onSwapTouchStart={handleFloatSwapTouchStart(fImg)}
                        onSwapTouchMove={handleFloatSwapTouchMove}
                        onSwapTouchEnd={handleFloatSwapTouchEnd}
                        onSelect={() => {
                          if (activeTab === 'motion') {
                            if (!fImg.isVideo) chooseMotionTarget(fImg.id);
                            return;
                          }
                          setSelectedFloatingId(fImg.id); setSelectedLayoutId(null); setSelectedIndex(null);
                        }}
                        onChange={(updated) => {
                          setFloatingImages(prev => prev.map(item => item.id === fImg.id ? { ...item, ...updated } : item));
                        }}
                        onDelete={() => {
                          setFloatingImages(prev => prev.filter(item => item.id !== fImg.id));
                          if (selectedFloatingId === fImg.id) setSelectedFloatingId(null);
                        }}
                        pagesContainerRef={pagesContainerRef}
                        canvasKRef={kRef}
                        canvasScale={pagesScale}
                        onDragStart={() => {}}
                        onDragMove={(rawX, rawY) => {
                          const { snappedX, snappedY, fitScale, guidelines } = applySnapping(
                            fImg.id,
                            rawX,
                            rawY,
                            fImg.width,
                            fImg.height,
                            fImg.scale,
                            undefined,
                            fImg.rotation || 0,
                          );
                          queueInteraction(() => {
                            setActiveGuidelines(guidelines);
                            setFloatingImages(prev => prev.map(item => item.id === fImg.id
                              ? { ...item, x: snappedX, y: snappedY, ...(fitScale ? { scale: fitScale } : {}) }
                              : item));
                          });
                        }}
                        onDragEnd={() => {
                          flushInteractionNow();
                          setActiveGuidelines([]);
                        }}
                        onScaleStart={() => {}}
                        onGrip={(grip, taken) => crossGrip(grip, taken, fImg.id)}
                        onScaleMove={(
                          newX,
                          newY,
                          newScale,
                          corner,
                          pivotContainerX,
                          pivotContainerY,
                          K_x,
                          K_y,
                          oppositeLocalX,
                          oppositeLocalY
                        ) => {
                          let finalScale = newScale;
                          let finalGuidelines: AlignmentGuideline[] = [];

                          if (
                            corner &&
                            pivotContainerX !== undefined &&
                            pivotContainerY !== undefined &&
                            K_x !== undefined &&
                            K_y !== undefined &&
                            oppositeLocalX !== undefined &&
                            oppositeLocalY !== undefined
                          ) {
                            const pageRects = getAllPageRects();
                            /* 4px 是兩套拼圖統一的手機吸附範圍。座標在內容空間，
                               所以要除掉預覽倍率；固定支點公式仍在下面，沒有搬整張圖。 */
                            const SNAP_THRESHOLD = 4 / Math.max(0.001, kRef.current || 1);
                            
                            // 被拖的那個角未吸附的位置
                            const rawCornerX = pivotContainerX + newScale * K_x;
                            const rawCornerY = pivotContainerY + newScale * K_y;

                            let minDiffX = SNAP_THRESHOLD;
                            let bestScaleX = newScale;
                            let bestGuidelineX: number | null = null;
                            let isPageBoundarySnapX = false;

                            let minDiffY = SNAP_THRESHOLD;
                            let bestScaleY = newScale;
                            let bestGuidelineY: number | null = null;
                            let isPageBoundarySnapY = false;

                            if (snapNow()) {
                              pageRects.forEach(pageRect => {
                                // 垂直參考線（左、右）
                              // 左緣
                              const diffLeft = rawCornerX - pageRect.left;
                              if (Math.abs(diffLeft) < SNAP_THRESHOLD && Math.abs(diffLeft) < Math.abs(minDiffX)) {
                                if (Math.abs(K_x) > 1e-5) {
                                  const s = (pageRect.left - pivotContainerX) / K_x;
                                  if (s > 0) {
                                    minDiffX = diffLeft;
                                    bestScaleX = s;
                                    bestGuidelineX = pageRect.left;
                                    isPageBoundarySnapX = true;
                                  }
                                }
                              }

                              // 右緣
                              const diffRight = rawCornerX - pageRect.right;
                              if (Math.abs(diffRight) < SNAP_THRESHOLD && Math.abs(diffRight) < Math.abs(minDiffX)) {
                                if (Math.abs(K_x) > 1e-5) {
                                  const s = (pageRect.right - pivotContainerX) / K_x;
                                  if (s > 0) {
                                    minDiffX = diffRight;
                                    bestScaleX = s;
                                    bestGuidelineX = pageRect.right;
                                    isPageBoundarySnapX = true;
                                  }
                                }
                              }

                              // 水平參考線（上、下）
                              // 上緣
                              const diffTop = rawCornerY - pageRect.top;
                              if (Math.abs(diffTop) < SNAP_THRESHOLD && Math.abs(diffTop) < Math.abs(minDiffY)) {
                                if (Math.abs(K_y) > 1e-5) {
                                  const s = (pageRect.top - pivotContainerY) / K_y;
                                  if (s > 0) {
                                    minDiffY = diffTop;
                                    bestScaleY = s;
                                    bestGuidelineY = pageRect.top;
                                    isPageBoundarySnapY = true;
                                  }
                                }
                              }

                              // 下緣
                              const diffBottom = rawCornerY - pageRect.bottom;
                              if (Math.abs(diffBottom) < SNAP_THRESHOLD && Math.abs(diffBottom) < Math.abs(minDiffY)) {
                                if (Math.abs(K_y) > 1e-5) {
                                  const s = (pageRect.bottom - pivotContainerY) / K_y;
                                  if (s > 0) {
                                    minDiffY = diffBottom;
                                    bestScaleY = s;
                                    bestGuidelineY = pageRect.bottom;
                                    isPageBoundarySnapY = true;
                                  }
                                }
                              }
                            });
                            } // 第一段 enableSnapping 結束

                            // 縮放時圖片之間的邊緣吸附
                            if (snapNow()) {
                              floatingImages.forEach(other => {
                                if (other.id === fImg.id) return; // 跳過自己

                                const otherW = other.width * other.scale;
                                const otherH = other.height * other.scale;
                              const otherCenterX = other.x + other.width / 2;
                              const otherCenterY = other.y + other.height / 2;
                              const otherLeft = otherCenterX - otherW / 2;
                              const otherRight = otherCenterX + otherW / 2;
                              const otherTop = otherCenterY - otherH / 2;
                              const otherBottom = otherCenterY + otherH / 2;

                              // 檢查跟 otherLeft 的垂直對齊：拖的是 'tr' 或 'br'（右緣）時，把右緣對到 otherLeft；
                              const targetLeft = otherLeft;   // 邊緣跟對齊線完全重合
                              const diffLeft = rawCornerX - targetLeft;
                              if (Math.abs(diffLeft) < SNAP_THRESHOLD && Math.abs(diffLeft) < Math.abs(minDiffX)) {
                                if (Math.abs(K_x) > 1e-5) {
                                  const s = (targetLeft - pivotContainerX) / K_x;
                                  if (s > 0) {
                                    minDiffX = diffLeft;
                                    bestScaleX = s;
                                    bestGuidelineX = otherLeft;
                                    isPageBoundarySnapX = false; // 圖片吸附優先
                                  }
                                }
                              }

                              // 檢查跟 otherRight 的垂直對齊：拖的是 'tl' 或 'bl'（左緣）時，把左緣對到 otherRight；
                              const targetRight = otherRight;   // 邊緣跟對齊線完全重合
                              const diffRight = rawCornerX - targetRight;
                              if (Math.abs(diffRight) < SNAP_THRESHOLD && Math.abs(diffRight) < Math.abs(minDiffX)) {
                                if (Math.abs(K_x) > 1e-5) {
                                  const s = (targetRight - pivotContainerX) / K_x;
                                  if (s > 0) {
                                    minDiffX = diffRight;
                                    bestScaleX = s;
                                    bestGuidelineX = otherRight;
                                    isPageBoundarySnapX = false; // 圖片吸附優先
                                  }
                                }
                              }

                              // 檢查跟 otherTop 的水平對齊：拖的是 'bl' 或 'br'（下緣）時，把下緣對到 otherTop；
                              const targetTop = otherTop;   // 邊緣跟對齊線完全重合
                              const diffTop = rawCornerY - targetTop;
                              if (Math.abs(diffTop) < SNAP_THRESHOLD && Math.abs(diffTop) < Math.abs(minDiffY)) {
                                if (Math.abs(K_y) > 1e-5) {
                                  const s = (targetTop - pivotContainerY) / K_y;
                                  if (s > 0) {
                                    minDiffY = diffTop;
                                    bestScaleY = s;
                                    bestGuidelineY = otherTop;
                                    isPageBoundarySnapY = false; // 圖片吸附優先
                                  }
                                }
                              }

                              // 檢查跟 otherBottom 的水平對齊：拖的是 'tl' 或 'tr'（上緣）時，把上緣對到 otherBottom；
                              const targetBottom = otherBottom;   // 邊緣跟對齊線完全重合
                              const diffBottom = rawCornerY - targetBottom;
                              if (Math.abs(diffBottom) < SNAP_THRESHOLD && Math.abs(diffBottom) < Math.abs(minDiffY)) {
                                if (Math.abs(K_y) > 1e-5) {
                                  const s = (targetBottom - pivotContainerY) / K_y;
                                  if (s > 0) {
                                    minDiffY = diffBottom;
                                    bestScaleY = s;
                                    bestGuidelineY = otherBottom;
                                    isPageBoundarySnapY = false; // 圖片吸附優先
                                  }
                                }
                              }
                            });
                            } // if (enableSnapping) 結束

                            // 選吸得比較緊的那個（差距比較小的）
                            const snapX = bestGuidelineX !== null;
                            const snapY = bestGuidelineY !== null;

                            if (snapX && snapY) {
                              /* 兩個軸都吸附得到時取「比較大」的倍率（＝覆蓋，而不是縮進去）。
                                 圖層框的長寬比跟頁面通常會差零點幾 px（匯入時取整造成），
                                 取小的那個等於留一條白縫在另一邊；取大的只是多蓋出去
                                 零點幾 px，而頁面本來就會裁掉超出的部分，所以四邊都不露白。
                                 這也是「由外而內沒縫、由內而外有縫」的成因 —— 不能只看
                                 哪一軸比較近就聽誰的，方向不同結果就不同。 */
                              if (bestScaleX >= bestScaleY) {
                                finalScale = bestScaleX;
                                finalGuidelines = [{ type: 'vertical', coord: bestGuidelineX! }];
                              } else {
                                finalScale = bestScaleY;
                                finalGuidelines = [{ type: 'horizontal', coord: bestGuidelineY! }];
                              }
                              /* 再多蓋出去半個像素。剛好貼齊時邊緣會落在非整數的像素上，
                                 抗鋸齒會把最外面那一列混成半透明，看起來就是一條髮絲白邊。
                                 頁面本身會裁掉超出的部分，所以多這半個像素完全看不到，
                                 卻能保證四邊都不露白。 */
                              /* 不再多蓋出去：使用者要的是「剛好貼齊」，
                                 多蓋的那一點在右邊／下面會看得出來凸出去。 */
                            } else if (snapX) {
                              finalScale = bestScaleX;
                              finalGuidelines = [{ type: 'vertical', coord: bestGuidelineX! }];
                            } else if (snapY) {
                              finalScale = bestScaleY;
                              finalGuidelines = [{ type: 'horizontal', coord: bestGuidelineY! }];
                            }

                            // 吸附候選也不能繞過共用最小倍率。
                            finalScale = Math.max(floatingScaleFloor(fImg), Math.min(floatingScaleCeil(fImg), finalScale));
                            // 用 finalScale 算最後的 (newX, newY)，讓支點不動
                            const R = (fImg.rotation * Math.PI) / 180;
                            const oppositeOffsetRotX = oppositeLocalX * Math.cos(R) - oppositeLocalY * Math.sin(R);
                            const oppositeOffsetRotY = oppositeLocalX * Math.sin(R) + oppositeLocalY * Math.cos(R);

                            const newCx = pivotContainerX - finalScale * oppositeOffsetRotX;
                            const newCy = pivotContainerY - finalScale * oppositeOffsetRotY;

                            const finalX = newCx - fImg.width / 2;
                            const finalY = newCy - fImg.height / 2;

                            const nextGuidelines = dedupeGuidelines(finalGuidelines, fImg.x + fImg.width / 2);
                            queueInteraction(() => {
                              setActiveGuidelines(nextGuidelines);
                              setFloatingImages(prev => prev.map(item => item.id === fImg.id
                                ? { ...item, x: finalX, y: finalY, scale: finalScale }
                                : item));
                            });
                          } else {
                            queueInteraction(() => setFloatingImages(prev => prev.map(item => item.id === fImg.id
                              ? { ...item, x: newX, y: newY, scale: newScale }
                              : item)));
                          }
                        }}
                        onStretchMove={(rawNext, side, base) => {
                          const horizontal = side === 'l' || side === 'r';
                          const oldCx = base.x + base.width / 2;
                          const oldCy = base.y + base.height / 2;
                          const geometryAt = (size0: number) => {
                            const size = isFancyKind(fImg.shape) ? fancyStretchSize(scoreKindOf(fImg.shape!, (fImg as any).scoreSeed), size0, fImg.shapeTextureBaseW || base.width, fImg.shapeTextureBaseH || base.height, horizontal) : size0;
                            if (horizontal) {
                              const width = Math.max(24, size);
                              const shift = (width - base.width) / 2 * (side === 'r' ? 1 : -1);
                              const cx = oldCx + shift * Math.cos(base.rotationRad);
                              const cy = oldCy + shift * Math.sin(base.rotationRad);
                              return { width, height: base.height, x: cx - width / 2, y: cy - base.height / 2 };
                            }
                            const height = Math.max(24, size);
                            const shift = (height - base.height) / 2 * (side === 'b' ? 1 : -1);
                            const cx = oldCx - shift * Math.sin(base.rotationRad);
                            const cy = oldCy + shift * Math.cos(base.rotationRad);
                            return { width: base.width, height, x: cx - base.width / 2, y: cy - height / 2 };
                          };
                          let next = rawNext as { x: number; y: number; width: number; height: number };
                          let nextGuidelines: AlignmentGuideline[] = [];
                          if (snapNow()) {
                            const bounds = (g: typeof next) => {
                              const ext = rotExtent(g.width * fImg.scale, g.height * fImg.scale, fImg.rotation || 0);
                              const cx = g.x + g.width / 2, cy = g.y + g.height / 2;
                              return { l: cx - ext.bw / 2, r: cx + ext.bw / 2, t: cy - ext.bh / 2, b: cy + ext.bh / 2 };
                            };
                            const q = horizontal ? next.width : next.height;
                            const b0 = bounds(next), b1 = bounds(geometryAt(q + 1));
                            const moving = [
                              { axis: 'x' as const, at: b0.l, dv: b1.l - b0.l },
                              { axis: 'x' as const, at: b0.r, dv: b1.r - b0.r },
                              { axis: 'y' as const, at: b0.t, dv: b1.t - b0.t },
                              { axis: 'y' as const, at: b0.b, dv: b1.b - b0.b },
                            ].filter(v => Math.abs(v.dv) > 1e-5)
                              .sort((a, b) => Math.abs(b.dv) - Math.abs(a.dv))[0];
                            if (moving) {
                              /* 擠壓只認頁面的最外框，不跟其他物件互吸。多頁時每一頁
                                 都是自己的畫布，因此取目前物件附近頁面的四邊。 */
                              const nearby = getAllPageRects();
                              const lines = moving.axis === 'x'
                                ? nearby.flatMap(p => [p.left, p.right])
                                : nearby.flatMap(p => [p.top, p.bottom]);
                              const threshold = 4 / Math.max(0.001, kRef.current || 1);
                              const line = lines.slice().sort((a, b) => Math.abs(a - moving.at) - Math.abs(b - moving.at))[0];
                              if (line !== undefined && Math.abs(line - moving.at) < threshold) {
                                const snapQ = q + (line - moving.at) / moving.dv;
                                const minQ = NO_SHRINK_KINDS.has(fImg.shape || '') ? (horizontal ? (fImg.shapeTextureBaseW || base.width) : (fImg.shapeTextureBaseH || base.height)) : 24;
                                if (snapQ >= minQ) {
                                  next = geometryAt(snapQ);
                                  nextGuidelines = [{ type: moving.axis === 'x' ? 'vertical' : 'horizontal', coord: line }];
                                }
                              }
                            }
                          }
                          queueInteraction(() => {
                            setActiveGuidelines(nextGuidelines);
                            setFloatingImages(prev => prev.map(item => item.id === fImg.id
                              ? { ...item, ...next }
                              : item));
                          });
                        }}
                        onScaleEnd={() => {
                          flushInteractionNow();
                          setActiveGuidelines([]);
                        }}
                      />
                    ))}

                    {/* 畫筆是獨立向量圖層：一筆一個 path，因此可以選取、復原、
                        儲存與輸出；整張 SVG 橫跨全部頁面，筆畫不會在頁縫被截斷。 */}
                    {brushStrokes.map(s => (
                      <svg key={s.id}
                        className="absolute left-0 top-0 pointer-events-none overflow-visible"
                        width={pages.length * previewW} height={previewH}
                        viewBox={`0 0 ${pages.length * previewW} ${previewH}`}
                        style={{ zIndex: 60 + s.z * 2 }}>
                        <defs>
                          <filter id={`classic-crayon-${s.id}`} x="-20%" y="-20%" width="140%" height="140%">
                            <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="8" result="noise" />
                            <feDisplacementMap in="SourceGraphic" in2="noise" scale="0.55" />
                          </filter>
                          <filter id={`classic-highlight-${s.id}`} x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.15" /></filter>
                          <filter id={`classic-soft-${s.id}`} x="-30%" y="-30%" width="160%" height="160%">
                            <feGaussianBlur stdDeviation={Math.max(0, (100 - s.hardness) / 100 * s.width * .12)} />
                          </filter>
                        </defs>
                        <path data-brush-id={s.id} d={brushPath(s)} fill="none"
                          stroke={s.color} strokeWidth={s.width} strokeLinecap="round" strokeLinejoin="round"
                          strokeDasharray={s.kind === 'dash' ? `${Math.max(4, s.width * 1.4)} ${Math.max(3, s.width)}` : undefined}
                          opacity={s.kind === 'highlight' ? .36 : s.kind === 'pencil' ? .82 : 1}
                          filter={s.kind === 'crayon' ? `url(#classic-crayon-${s.id})` : s.kind === 'highlight' ? `url(#classic-highlight-${s.id})` : s.kind === 'normal' && s.hardness < 96 ? `url(#classic-soft-${s.id})` : undefined}
                        />
                      </svg>
                    ))}

                    {/*
                      唯一的頁面分割線層。它位於圖片／影片／佈局／文字／符號／
                      圖形／筆畫之上，選中框專用 chromeLayer 之下。一般狀態與
                      對齊狀態都沿用同一個 1px 螢幕線寬，避免跨過物件時因不同
                      合成表面取樣而看成另一條較細的線。
                    */}
                    {/* 接縫線條由螢幕密度的場景畫一次 */}

                    {selectedBrushId && (() => {
                      const stroke = brushStrokes.find(s => s.id === selectedBrushId);
                      if (!stroke) return null;
                      const b = brushBounds(stroke);
                      return (
                        <div data-brush-id={stroke.id} className="absolute pointer-events-none border-dashed border-white/95"
                          style={{ left: b.x, top: b.y, width: b.w, height: b.h, zIndex: 500001, borderWidth: 'var(--layout-grid-stroke, 1px)',
                            boxShadow: '0 1px 3px rgba(0,0,0,.42)' }}>
                          <div
                            data-cross-context-pill="" className="absolute left-1/2 top-full mt-2 -translate-x-1/2 h-9 px-1 rounded-full bg-white text-black flex items-center pointer-events-auto"
                            style={{ boxShadow: `0 ${uiPx(3)} ${uiPx(10)} rgba(0,0,0,0.22)` }}
                          >
                            <button className="w-8 h-8 rounded-full flex items-center justify-center" title="下移一層"
                              onClick={() => setBrushStrokes(v => v.map(x => x.id===stroke.id ? {...x,z:Math.max(0,x.z-1)} : x))}><MoveDown size={14}/></button>
                            <button className="w-8 h-8 rounded-full flex items-center justify-center" title="上移一層"
                              onClick={() => setBrushStrokes(v => v.map(x => x.id===stroke.id ? {...x,z:Math.min(layerStack.length+v.length,x.z+1)} : x))}><MoveUp size={14}/></button>
                            <button className="w-8 h-8 rounded-full flex items-center justify-center" title="刪除"
                              onClick={() => { setBrushStrokes(v=>v.filter(x=>x.id!==stroke.id)); setSelectedBrushId(null); }}><Trash2 size={14}/></button>
                          </div>
                        </div>
                      );
                    })()}

                    {/* 選取一張圖之後原本會蓋上一層 touch-action:none 的全畫布拖曳層，
                        「從任何地方都能拖」的代價是畫布完全不能左右滑。已移除 ——
                        要移動圖片直接拖那張圖即可，點空白處仍然是取消選取。 */}

                    {/* 對齊參考線共用螢幕密度的場景，不另外做一份縮放的 DOM */}
                  </div>

                </div>
                {/*
                  螢幕解析度外框層。刻意放在 pagesCol（transform: scale）外面、
                  stripShell 裡面：物件內容仍由單一矩陣平順縮放，操作 UI 則用
                  CSS zoom 直接以最後尺寸排版，不會把低倍率框線與圖示點陣放大。
                  座標仍是同一套未縮放頁面座標，所以不需要維護第二份幾何。
                */}
                <div
                  ref={setChromeLayerNode}
                  className="absolute pointer-events-none"
                  style={{
                    // 排序的第一格就藏起選取線條。清選取的 effect 比較晚才跑，
                    // 填滿頁面的照片的白色選取框不能在內容開始過渡時在頁面周圍閃一下。子元素明確設了 visibility:visible，
                    // 會蓋過繼承的 hidden，所以模式過渡期間直接拿掉整個介面繪製的子樹
                    display: pagesMode || pagesVisual ? 'none' : undefined,
                    left: 0,   // 真正的位置只由 applyStripPose 寫，這裡固定不變 React 才不會蓋掉
                    top: 0,
                    width: `${pages.length * previewW}px`,
                    height: `${previewH}px`,
                    zoom: pagesScale,
                    zIndex: 500000,
                  } as React.CSSProperties}
                />
                </div>

                {/* 加頁面的加號按鈕（最多 25 頁，也就是 addedPagesCount < 24） */}
                {addedPagesCount < 24 && (
                  <button
                    ref={addPageBtnRef}
                    data-classic-add-page="1"
                    onClick={(e) => {
                      e.stopPropagation();
                      crossPageAction(pages.length-1,'right');
                    }}
                    className="cross-page-plus flex-shrink-0 w-10 h-10 ml-[14px] cursor-pointer" data-cross-native-page="plus"
                    title="新增一頁"
                  >
                    <Plus size={20} />
                  </button>
                )}

                {/*
                  右邊的留白：剛好留到「最後一頁停在正中間」為止，多一分就會捲過頭
                  看到一大片黑。左邊的 margin 不算進捲動範圍，所以右邊要補一份
                  一樣的 stripOffset，再扣掉加號按鈕（18 + 40）已經佔掉的部分。
                  寬度跟外殼一樣由 applyStripGeometry 每一帧寫。
                */}
                <div ref={stripPadRef} className="flex-shrink-0" />
              </div>
            );
          })()}
        </div>

      </div>

      {/* 底部分頁控制區 */}
      {/* 高度所有分頁都一樣：切到圖片編輯時畫布不會突然變小。
          下限是編輯那組操作欄的實際高度（分頁列＋80＋96＋71），
          螢幕夠高就用 36dvh − 6px（分類列改成純文字、高度 44＋26，比舊的圖示列矮 6px）。 */}
      <div className="cross-footer-slot shrink-0" style={{height:crossClosing?crossIdleHeight:crossHeight}} aria-hidden="true"/>
      <div data-cross-dock-layer data-cross-dock-return={crossClosing?'true':undefined} className={`cross-dock-layer cross-compact ${crossNativeDock?'cross-dock-native':''} ${crossPanel==='none'||crossClosing?'cross-dock-shown':'cross-dock-hidden'}`}
        aria-hidden={crossPanel!=='none'} inert={crossPanel!=='none'} style={{height:crossIdleHeight,visibility:igPreview?'hidden':undefined}}>
          <div className={`cross-idle-dock ${crossNativeDock ? 'cross-native-hidden' : ''}`}>
            <div data-cross-ui="dock-main" className="cross-capsule cross-main-dock" data-cross-dock={crossPhotoKind??'main'}>
              {crossPhotoTools ? crossPhotoTools.map(([id,label,,Glyph])=><button key={id} data-cross-photo-tool={id} aria-label={label} className="cross-photo-tool" disabled={id==='photo-cutout'&&!!cutting} onClick={()=>crossPhotoTool(id)}><Glyph/><span>{label}</span></button>) : <>
              <button data-cross-ui="media" aria-label="媒體" onClick={crossOpenMedia}><ImageIcon/></button>
              <button data-cross-ui="layout" aria-label="新增佈局" onClick={()=>crossOpen('layout')}><LayoutGrid/></button>
              <button data-cross-ui="text" aria-label="新增文字" onClick={()=>crossRise('tools','adjust','root',()=>{setCrossPanel('tools');handleAddTextLayer();},true)}><Type/></button>
              <button data-cross-ui="materials" aria-label="元素" onClick={()=>crossOpen('add','shape')}><Blocks/></button>
              <button data-cross-ui="background" aria-label="顏色" onClick={()=>crossOpen('color')}><Palette/></button>
              <button data-cross-ui="motion" aria-label="動畫" onClick={()=>crossOpen('motion')}><Film/></button>
              <button data-cross-ui="ratio" aria-label="比例" onClick={()=>crossOpen('ratio')}><Crop/></button></>}
            </div>
          </div>
      </div>
      <footer
        className={`cross-footer flex flex-col z-[50] no-select shrink-0 ${crossPanel==='none'||crossPageMode?'cross-compact':'cross-expanded'}  ${crossClosing?'cross-closing':''}`}
        data-classic-controller data-cross-panel={crossPanel} data-cross-tab={activeTab} data-cross-sub={addSub} onAnimationEnd={e=>{if(e.target===e.currentTarget&&crossClosing&&e.animationName==='cross-v14-exit')crossClose();}} data-cross-photo-panel={crossPhotoPanel?'true':undefined} data-cross-full-scroll={crossFullScroll?'true':undefined} data-cross-sheet-settled={crossSheetSettled&&!crossClosing?'true':undefined} data-cross-text-panel={textEditMode&&crossFullScroll?'true':undefined} data-cross-motion-panel={activeTab==='motion'&&crossPanel==='tools'?'true':undefined}
        style={{ height:crossHeight,minHeight:crossHeight,maxHeight:crossHeight, visibility: igPreview ? 'hidden' : undefined }}
      >
        <WarmShapes/>
        {/* 欄位的底：原生玻璃就插在這一塊裡面（utils/crosspageGlass.ts）。一直都在，沒開欄位時停在畫面外 */}
        <div className="cross-glass" data-cross-glass data-native={crossGlass?'true':undefined} aria-hidden="true"><div/></div>
        {/* 與創意拼圖同款播放列：從工具列下方滑入，預覽同時平順縮小讓位。 */}
        {crossPanel==='tools' && activeTab==='motion' && (
          <div
            data-classic-motion-time={motionTime.toFixed(3)}
            data-cross-motion-bar={JSON.stringify({ playing: motionPlaying, label: '循環間隔', disabled: pageVideoItems.length > 0, ...(pageVideoItems.length
              ? { value: Number(pageVideoDuration.toFixed(1)), min: 0, max: Math.max(1, Math.ceil(pageVideoDuration)), step: .1, unit: 1 }
              : { value: holdToUi(motionHold), min: 0, max: 100, step: 1, unit: .2 }) })}
            className="cross-motion-bar flex items-center gap-2 rounded-full px-4 py-2"
            onPointerDown={e => e.stopPropagation()}
          >
            <button
              onClick={() => setMotionPlaying(v => !v)}
              data-classic-motion-play="1"
              title={motionPlaying ? '暫停' : '播放'}
              className={`h-9 w-11 shrink-0 rounded-[8px] border flex items-center justify-center transition-all active:scale-90 ${
                motionPlaying ? 'bg-transparent text-white border-white soft-frame' : 'bg-white text-black border-white'
              }`}
            >
              {motionPlaying
                ? <Pause size={15} fill="currentColor" strokeWidth={0} />
                : <Play size={15} fill="currentColor" strokeWidth={0} />}
            </button>
            <button
              onClick={replayMotion}
              data-classic-motion-replay="1"
              title="從頭播"
              className="h-9 w-11 shrink-0 rounded-[8px] border border-white/15 text-white/70 hover:bg-white/10 hover:text-white flex items-center justify-center transition-all active:scale-90"
            >
              <ReplayIcon size={15} />
            </button>
            <div className="flex-1 min-w-0">
              <CompactSlider
                loop label="循環間隔"
                /* 一般情況顯示 0～100（＝0～20 秒）；有影片時是鎖住的，直接顯示影片長度（秒） */
                value={pageVideoItems.length ? Number(pageVideoDuration.toFixed(1)) : holdToUi(motionHold)}
                min={0} max={pageVideoItems.length ? Math.max(1, Math.ceil(pageVideoDuration)) : 100}
                step={pageVideoItems.length ? .1 : 1}
                decimals={pageVideoItems.length ? 1 : 0}
                fixedDecimals={pageVideoItems.length > 0}
                disabled={pageVideoItems.length > 0}
                /* 顯示成秒數、一位小數加單位（例：4.0s） */
                format={(v: number) => `${(pageVideoItems.length ? v : holdFromUi(v)).toFixed(1)}s`}
                onChange={(v: number) => { if (!pageVideoItems.length) setMotionHold(holdFromUi(v)); }}
              />
            </div>
          </div>
        )}
        {crossPageMode && <div className="cross-page-stepper-row"><button className="cross-circle" aria-label="結束頁面排序" onClick={crossDismiss}><X size={24}/></button><div className="cross-capsule cross-page-stepper">
          <button disabled={pages.length<=1} aria-label="減少一頁" onClick={()=>crossRemovePage(pages.length-1)}><Minus size={21}/></button><span>{pages.length}</span><button disabled={pages.length>=25} aria-label="新增一頁" onClick={()=>crossPageAction(pages.length-1,'right')}><Plus size={21}/></button>
        </div><div style={{width:44}}/></div>}
        {crossPanel !== 'none' && !crossPageMode && <div key={crossPanel+activeTab} className="cross-sheet-head">
          {activeTab==='add' && addSub!=='root' ? <div className="cross-material-tabs cross-native-segment" data-cross-segment="material"><button data-cross-segment-id="material:shape" aria-pressed={addSub==='shape'} onClick={()=>setAddSub('shape')}>貼圖</button><button data-cross-segment-id="material:symbol" aria-pressed={addSub==='symbol'} onClick={()=>setAddSub('symbol')}>符號</button></div> : <strong>{crossSectionTitle}</strong>}
          <button className="cross-circle cross-sheet-close" aria-label="關閉面板" onClick={crossDismiss}><X size={29} strokeWidth={1.74}/></button>
        </div>}
        {crossPanel!=='none'&&!crossPageMode&&<div className="cross-header-edge-blur" aria-hidden="true"/>}
        {crossPanel === 'media' && <div className="cross-media-scroll"><div className="cross-media-cards">
          <button onClick={()=>fileInputRef.current?.click()}><MediaPhotoIcon/><span>圖片</span></button>
          <button onClick={()=>vidInputRef.current?.click()}><MediaVideoIcon/><span>影片</span></button>
          <button onClick={openCrossDocuments}><MediaFileIcon/><span>檔案</span></button>
        </div></div>}
        {crossPanel === 'layers' && <div className="cross-layer-list">
          {[...layerStack].reverse().map(entry => {
            const f = entry.kind==='float' ? floatingImages.find(x=>x.id===entry.id) : undefined;
            const label = f ? (f.sym ? '符號' : f.text!==undefined ? f.text || '文字' : f.shape ? '貼圖' : f.isVideo ? '影片' : '圖片') : '佈局';
            return <div key={entry.kind+entry.id} className="cross-layer-row">
              <button className="cross-layer-select" onClick={()=>crossChooseLayer(entry.kind,entry.id)}>
                {f?.src && !f.isVideo ? <img src={f.src} alt="" /> : <Layers size={19}/>}
                <span>{label}</span>
              </button>
              <button aria-label="向前一層" disabled={stackPos(entry.kind,entry.id)>=layerStack.length-1} onClick={()=>{moveInStack(entry.kind,entry.id,1);haptic('tick');}}><ArrowUp size={18}/></button>
              <button aria-label="向後一層" disabled={stackPos(entry.kind,entry.id)<=0} onClick={()=>{moveInStack(entry.kind,entry.id,-1);haptic('tick');}}><ArrowDown size={18}/></button>
            </div>;
          })}
          {layerStack.length===0 && <p className="cross-empty">尚未加入圖層</p>}
        </div>}
        {crossPanel === 'tools' && !crossPageMode && <div className="cross-tool-shell flex-1 flex flex-col min-h-0 overflow-hidden">
          {/* 分頁列表 */}
          {/* 六個分類：一開始只看得到前五個，左右滑才看到動畫頁。點第五、六個自動捲到最右，點第一、二個捲到最左 */}
          <div ref={mainToolsRef} className="hidden px-4 pt-1 border-b border-[#1a1a1a] shrink-0 overflow-x-auto overflow-y-hidden no-scrollbar overscroll-x-contain" style={{ touchAction: 'pan-x' }} data-main-tools>
            {['ratio', 'pages', 'add', 'adjust', 'color', 'motion'].map((id, tabIndex) => {
              let iconEl = null;
              let titleText = '';
              if (id === 'ratio') {
                iconEl = <Crop size={18} />;
                titleText = '版型比例';
              } else if (id === 'add') {
                iconEl = <Plus size={18} />;
                titleText = '新增內容';
              } else if (id === 'adjust') {
                iconEl = <SlidersHorizontal size={18} />;
                titleText = '編輯';
              } else if (id === 'pages') {
                iconEl = <GalleryHorizontal size={18} />;
                titleText = '頁面順序';
              } else if (id === 'color') {
                iconEl = <Palette size={18} />;
                titleText = '背景顏色';
              } else if (id === 'motion') {
                iconEl = <Film size={16} />;
                titleText = '動畫';
              }

              const isActive = activeTab === id || (id === 'add' && activeTab === 'layout');

              return (
                <button 
                  key={id} 
                  onClick={() => {
                    setCrossPanel('tools');
                    if (id !== activeTab) stopPreviewForModeChange();
                    // 進動畫頁：先把背景暖機（著色器編譯）往後推，進場動畫播完再說
                    if (id === 'motion') deferHeavyWork(1500);
                    // 進出動畫頁：在切頁的同一下就放掉選中，動畫頁第一格才不會帶著選中框
                    if ((id === 'motion') !== (activeTab === 'motion')) {
                      setSelectedFloatingId(null); setSelectedBrushId(null); setSelectedIndex(null); setSelectedLayoutId(null);
                    }
                    setActiveTab(id as any);
                    // 按主工具列的「編輯」：選中的是一般文字就打開文字編輯頁
                    if (id === 'adjust') { const sf = floatingImages.find(x => x.id === selectedFloatingId); if (sf && sf.text !== undefined && !sf.sym) setTextSheetId(sf.id); }
                    /* 已經點進「新增符號／新增圖形」的時候再點一次加號，
                       就回到新增的主頁 —— 不必特地去按左上角的返回鍵。 */
                    if (id === 'add') setAddSub('root');
                    if (id === 'color') setColorPickerActive(true);
                    const bar = mainToolsRef.current;
                    if (bar && tabIndex >= 4) bar.scrollTo({ left: bar.scrollWidth, behavior: 'smooth' });
                    else if (bar && tabIndex <= 1) bar.scrollTo({ left: 0, behavior: 'smooth' });
                  }} 
                  /* 主工具列只有圖示：選中的變白，其他是實色灰。每顆寬度是可視寬的五分之一 */
                  style={{ width: '20%' }}
                  className={`shrink-0 h-11 flex items-center justify-center transition-colors duration-150 ${
                    isActive ? 'text-white' : 'text-[#555]'
                  }`}
                  title={titleText}
                  aria-label={({ ratio: '比例', pages: '頁面', add: '新增', adjust: '編輯', color: '背景', motion: '動畫' } as Record<string, string>)[id]}
                >
                  {iconEl}
                </button>
              );
            })}
          </div>

          {/* 分頁內容 */}
          <div ref={crossToolBodyRef} style={imageEditMode || textEditMode ? undefined : { '--pt': '16px', '--pb': '16px' } as React.CSSProperties} className={`cross-tool-body flex-1 min-h-0 no-scrollbar ${imageEditMode ? '' : textEditMode ? 'px-4 py-0' : 'p-4 pb-4'} ${['ratio', 'color', 'layout', 'adjust', 'pages'].includes(activeTab) ? 'overflow-hidden' : 'overflow-y-auto overflow-x-hidden'}`}>

            {tabPanel('motion', () => {
              // 佈局當成一張圖片：同一套面板，寫回去的時候導到佈局上
              const layoutTarget = motionLayouts.find(l => l.id === motionTargetId) || null;
              const target = layoutTarget
                ? ({ id: layoutTarget.id, mo: layoutTarget.mo, x: 0, y: 0, width: 1, height: 1, scale: 1, rotation: 0 } as unknown as FloatingImage)
                : motionItems.find(f => f.id === motionTargetId) || null;
              const targetIsImage = !!target && target.text === undefined && !target?.shape;
              const rawCfg = classicObjectMotionOf(target?.mo);
              const cfg = targetIsImage && rawCfg.idle === 'spin'
                ? { ...rawCfg, idle: 'image-breathe' }
                : rawCfg;
              const patchMotion = (d: Partial<ObjectMotionConfig>) => {
                if (!target) return;
                if (layoutTarget) {
                  setPages(prev => prev.map(page => ({ ...page, layouts: page.layouts.map(l => l.id === layoutTarget.id ? { ...l, mo: { ...cfg, ...d } } : l) })));
                  return;
                }
                setFloatingImages(v => v.map(f => f.id === target.id ? { ...f, mo: { ...cfg, ...d } } : f));
              };
              const isGridTarget = !!target?.shape && GRID_SHAPE_KINDS.has(target?.shape);
              const isSpecialLineTarget = !!target?.shape && SPECIAL_LINE_KINDS.has(target?.shape);
              const isTextTarget = target?.text !== undefined && !target?.sym;
              const baseIntro = OBJECT_IN_KINDS.filter(([id]) => id !== 'bounce');
              const legacyIntroKinds = scoreCanRandom(target?.shape)
                /* 樂譜 3～6：沒有旋轉；果凍分成 l（整張一起）和 ll（先畫五線譜，再一顆一顆音符果凍出場） */
                ? baseIntro.filter(([id]) => id !== 'spin').flatMap(([id, name]): (readonly [string, string])[] => id === 'pop' ? [['pop', '果凍l'], ['score-seq', '果凍ll']] : [[id, name]]) as unknown as typeof baseIntro
                : isScatterFrame(target?.shape)
                ? baseIntro.filter(([id]) => id !== 'flip').flatMap(([id, name]): (readonly [string, string])[] => id === 'pop' ? [['pop', '果凍I'], ['pop-seq', '果凍II']] : [[id, name]]) as unknown as typeof baseIntro
                : target?.sym
                ? SYMBOL_OBJECT_IN_KINDS.filter(([id]) => id !== 'bounce')
                : isGridTarget
                  ? baseIntro.map(([id, name]) => id === 'spin' && target?.shape === 'grid-orbits' ? ['signal', '信號'] as const : id === 'spring' ? ['grid-wave', '波浪'] as const : [id, name] as const)
                  : isSpecialLineTarget
                    ? [...baseIntro.filter(([id]) => id !== 'spring'), ['draw', '畫筆'] as const]
                    : baseIntro;
              const baseIdle = OBJECT_IDLE_KINDS
                .filter(([id]) => id !== 'symbol-breathe2')
                .map(([id, name]) => id === 'breathe' ? [id, '縮放'] as const : [id, name] as const);
              // 星芒：沒有繞圈、抖動；多了呼吸、縮放II（芒忽長忽短）
              const isGlintTarget = target?.shape === 'hole' && String(target?.holeType || '').startsWith('sb-');
              const isScatterTarget = isScatterFrame(target?.shape);
              /* 散落圖形：波浪換成呼吸（每顆各自的透明度呼吸） */
              const legacyIdleKinds: readonly (readonly [string, string])[] = isScatterTarget ? baseIdle.map(([id, name]) => id === 'grid-wave' ? ['scatter-breathe', '呼吸'] as const : [id, name] as const) : isGlintTarget ? GLINT_IDLE_KINDS.map(([id, name]) => [id, name] as const) : target?.sym
                ? baseIdle.filter(([id]) => id !== 'grid-wave').flatMap<readonly [string, string]>(([id, name]) =>
                    id === 'breathe' ? [[id, '縮放I'] as const, ['symbol-breathe2', '縮放II'] as const] : [[id, name] as const])
                : isTextTarget
                  ? baseIdle.filter(([id]) => id !== 'spin').flatMap<readonly [string, string]>(([id, name]) =>
                      id === 'breathe' ? [[id, '縮放'] as const, ['symbol-breathe2', '縮放II'] as const] : [[id, name] as const])
                  : targetIsImage
                    ? baseIdle.map(([id, name]) => id === 'spin' ? ['image-breathe', '呼吸'] as const : [id, name] as const)
                    : baseIdle.map(([id, name]) => id === 'spin' && target?.shape === 'grid-orbits' ? ['signal', '信號'] as const : [id, name] as const);
              const labTarget = target?.sym ? 'symbol' : isTextTarget ? 'text' : target?.shape ? 'shape' : null;
              const introKinds0: readonly (readonly [string, string])[] = isTextTarget
                ? [['none','無'],['bounce','彈跳'],['fade','淡入l'],['lab-T-E03','淡入ll'],
                   ['rise','升起'],['drop','落下'],['pop','果凍l'],['lab-T-E07','果凍ll']] as const
                : [...(target?.sym ? legacyIntroKinds.filter(([id]) => !['spin','flip','fade'].includes(id)) : legacyIntroKinds),
                   ...(labTarget ? selectedKinds(labTarget, 'entry').filter(x => !(scoreCanRandom(target?.shape) && x.name === '旋轉')).map(x => [x.id,x.name] as const) : [])];
              const idleKinds0: readonly (readonly [string, string])[] = isTextTarget
                ? [...legacyIdleKinds.filter(([id]) => id === 'none' || id === 'float'),
                   ['grid-wave','波浪l'] as const, ['lab-T-L15','波浪ll'] as const,
                   ...legacyIdleKinds.filter(([id]) => !['none','float','grid-wave','breathe','symbol-breathe2'].includes(id)),
                   ...selectedKinds('text', 'idle').filter(x => x.code !== 'T-L15').map(x => [x.id,x.name] as const),
                   ['breathe','縮放l'],['symbol-breathe2','縮放ll']] as const
                : [...(target?.sym ? legacyIdleKinds.filter(([id]) => ['none','float','breathe','symbol-breathe2'].includes(id)) : legacyIdleKinds),
                   ...(labTarget ? selectedKinds(labTarget, 'idle').map(x => [x.id,x.name] as const) : [])];
              /* 花式排列：每一種自己的動畫清單（拿掉不要的原有動畫、加上一顆一顆分開動的新動畫，見 utils/fancyMotion） */
              const fancyLists = isFancyKind(target?.shape) ? fancyMotionLists(target?.shape, introKinds0.map(([id, name]) => ({ id, name })), idleKinds0.map(([id, name]) => ({ id, name })), (id, name) => ({ id, name })) : null;
              const introKinds: readonly (readonly [string, string])[] = fancyLists ? fancyLists.kinds.map(k => [k.id, k.name] as const) : introKinds0;
              const idleKinds: readonly (readonly [string, string])[] = fancyLists ? fancyLists.idleKinds.map(k => [k.id, k.name] as const) : idleKinds0;
              /* 面板滑桿：設定 ↔ 0～100 數字（JSX 與換動畫共用同一份） */
              const ciUi = (m: typeof cfg) => ({
                inSpeed: m.in === 'bubble' && target?.sym
                  ? Math.round((motionUiFromDuration(m.dur) - 50) * 2)
                  : m.in === 'pop-seq' && isScatterTarget
                    // 果凍II：滑桿 0～100 對應舊刻度約 3～70（預設 70 ＝ 舊的 50）
                    ? Math.round(Math.max(0, Math.min(100, (motionUiFromDuration(m.dur) - 10 / 3) * 1.5)))
                    : motionUiFromDuration(m.dur),
                amp: m.idle === 'image-breathe' && targetIsImage ? imageBreathAmpToUi(m.amp) : m.amp,
                speed: m.idle === 'image-breathe' && targetIsImage
                  ? imageBreathSpeedToUi(m.speed)
                  : m.idle === 'symbol-breathe2' && (target?.sym || isTextTarget)
                  ? Math.round(Math.max(0, Math.min(100, (m.speed * 100 - 70) / 1.1)))
                  : m.idle === 'grid-wave' && !target?.shape && !isGridTarget
                    ? Math.round(Math.max(0, Math.min(100, (m.speed * 100 - 100) / 1.5)))
                    : m.idle === 'grid-wave' ? Math.round(Math.max(0, Math.min(100, (m.speed - .2) / 1.8 * 100)))
                    : m.idle === 'glint-breathe' || m.idle === 'glint-rays' ? glintSpeedToUi(m.speed)
                    : m.idle === 'breathe' && isGlintTarget ? glintZoomSpeedToUi(m.speed)
                    : m.idle === 'glint-blink' ? blinkSpeedToUi(m.speed)
                    : hasSpeedRange(m.idle) ? rangedSpeedToUi(m.idle, m.speed)
                    : idleSpeedToUi(m.speed),
              });
              const ciFrom = (f: 'inSpeed' | 'amp' | 'speed', v: number, m: typeof cfg): Partial<typeof cfg> =>
                f === 'inSpeed' ? { dur: motionDurationFromUi(m.in === 'bubble' && target?.sym ? 50 + v / 2 : m.in === 'pop-seq' && isScatterTarget ? 10 / 3 + v * 2 / 3 : v) }
                : f === 'amp' ? { amp: m.idle === 'image-breathe' && targetIsImage ? imageBreathAmpFromUi(v) : v }
                : { speed: m.idle === 'image-breathe' && targetIsImage
                  ? imageBreathSpeedFromUi(v)
                  : m.idle === 'symbol-breathe2' && (target?.sym || isTextTarget) ? (70 + v * 1.1) / 100
                  : m.idle === 'grid-wave' && !target?.shape && !isGridTarget ? (100 + v * 1.5) / 100 : m.idle === 'grid-wave' ? .2 + v * .018
                  : m.idle === 'glint-breathe' || m.idle === 'glint-rays' ? glintSpeedFromUi(v)
                  : m.idle === 'breathe' && isGlintTarget ? glintZoomSpeedFromUi(v)
                  : m.idle === 'glint-blink' ? blinkSpeedFromUi(v) : hasSpeedRange(m.idle) ? rangedSpeedFromUi(m.idle, v) : idleSpeedFromUi(v) };
              /* 第一次選某個動畫時寫進的內容（＝那個動畫自己的預設） */
              const et = { symbol: !!target?.sym, line: isSpecialLineTarget, glint: isGlintTarget, image: targetIsImage, plainShape: !!target?.shape && !isGridTarget && !isSpecialLineTarget && !isGlintTarget && !isScatterTarget };
              const firstIntro = (id: string, fromIn: string): Partial<typeof cfg> =>
                id === 'bubble' ? { in: id, dur: motionDurationFromUi(80) }
                /* 散落圖形：果凍II 預設速度＝舊刻度 50（滑桿顯示 70）；換回其他進場時回到一般預設 */
                : id === 'pop-seq' && isScatterTarget ? { in: id, dur: motionDurationFromUi(50) }
                /* 樂譜果凍ll：預設速度滑桿 50；換回其他進場時回到一般預設 */
                : id === 'score-seq' ? { in: id, dur: motionDurationFromUi(50) }
                : fromIn === 'score-seq' ? { in: id, dur: CLASSIC_OBJECT_MOTION_DEFAULT.dur }
                : isScatterTarget && fromIn === 'pop-seq' ? { in: id, dur: CLASSIC_OBJECT_MOTION_DEFAULT.dur }
                /* 個別進場動畫自己的速度預設（與創意拼圖同一張表） */
                : entrySpeedDefaultUi(id, et) !== undefined ? { in: id, dur: motionDurationFromUi(entrySpeedDefaultUi(id, et)!) }
                : entrySpeedDefaultUi(fromIn, et) !== undefined ? { in: id, dur: CLASSIC_OBJECT_MOTION_DEFAULT.dur } : { in: id };
              const firstIdle = (id: string): Partial<typeof cfg> => ({ idle: id, ...idleDefaults(id, { symbol: !!target?.sym, text: isTextTarget, image: targetIsImage, shape: !!target?.shape, grid: isGridTarget, line: isSpecialLineTarget, glint: isGlintTarget, scatter: isScatterTarget }) });
              /* ── 共用滑桿（與創意拼圖同一套）：中間 50＝各動畫自己的預設，往兩端各自走到自己刻度的 0／100 */
              const defUi = (phase: 'in' | 'idle', id: string) =>
                ciUi({ ...CLASSIC_OBJECT_MOTION_DEFAULT, ...(phase === 'in' ? firstIntro(id, 'pop') : firstIdle(id)) } as typeof cfg);
              const shUi = (m: typeof cfg) => {
                const u = ciUi(m);
                const di = m.in !== 'none' ? defUi('in', m.in) : u, dd = m.idle !== 'none' ? defUi('idle', m.idle) : u;
                return {
                  inSpeed: m.shIn ?? (m.in === 'none' ? SHARED_MID : Math.round(toShared(u.inSpeed, di.inSpeed))),
                  amp: m.shAmp ?? (m.idle === 'none' ? SHARED_MID : Math.round(toShared(u.amp, dd.amp))),
                  speed: m.shSpeed ?? (m.idle === 'none' ? SHARED_MID : Math.round(toShared(u.speed, dd.speed))),
                };
              };
              const shFrom = (f: 'inSpeed' | 'amp' | 'speed', v: number, m: typeof cfg): Partial<typeof cfg> => {
                const def = (f === 'inSpeed' ? defUi('in', m.in) : defUi('idle', m.idle))[f];
                const key = f === 'inSpeed' ? 'dur' : f;
                const at = (u: number) => (({ ...m, ...ciFrom(f, u, m) }) as any)[key] as number;
                const val = floorActual(f, actualOnScale(fromShared(v, def), at, f === 'inSpeed'));
                return { [key]: val, ...(f === 'inSpeed' ? { shIn: v } : f === 'amp' ? { shAmp: v } : { shSpeed: v }) } as Partial<typeof cfg>;
              };
              /* 共用滑桿的位置屬於物件：選任何動畫（包括從「無」第一次選）都不改變數字，
                 只換成「新動畫在這個位置的程度」 */
              const pickIntro = (id: string) => {
                if (id === 'none') patchMotion({ in: 'none' });
                else {
                  const sh = shUi(cfg), first = firstIntro(id, cfg.in), next = { ...cfg, ...first };
                  patchMotion({ ...first, ...shFrom('inSpeed', sh.inSpeed, next) });
                }
                replayMotion();
              };
              const pickIdle = (id: string) => {
                if (id === 'none') patchMotion({ idle: 'none' });
                else {
                  const sh = shUi(cfg), first = firstIdle(id), next = { ...cfg, ...first };
                  patchMotion({ ...first, ...shFrom('amp', sh.amp, next), ...shFrom('speed', sh.speed, next) });
                }
                replayMotion();
              };
              const chip = (on: boolean) => `px-3 h-8 shrink-0 rounded-[8px] border text-[11px] font-bold tracking-wider transition-all flex items-center gap-1.5 ${on ? 'text-white border-white soft-frame' : 'border-white/10 text-white/60 soft-frame-dim'}`;
              const cell = (on: boolean) => `h-9 rounded-[8px] border text-[10px] font-bold tracking-wider transition-all ${on ? 'text-white border-white soft-frame' : 'border-white/10 text-white/60 soft-frame-dim'}`;
              return (
                <div className="max-w-md mx-auto pb-5 animate-in fade-in duration-300">
                  <div ref={el => centerActiveChip(el, motionTargetId)} data-classic-motion-targets="1" className="relative flex gap-2 overflow-x-auto no-scrollbar [&::-webkit-scrollbar]:hidden p-1 -mx-1 -mt-1" /* 四邊留空：框貼著捲動列的邊會被切掉一截 */>
                      {motionLayouts.map((l, li) => (
                        <button key={l.id} data-chip={l.id} onClick={() => chooseMotionTarget(l.id)} className={chip(motionTargetId === l.id)}>
                          <span>{`佈局${motionLayouts.length > 1 ? li + 1 : ''}`}</span>
                        </button>
                      ))}
                      {motionItems.map((f) => {
                        const media = motionItems.filter(x => x.text === undefined && !x.shape);
                        const shapes = motionItems.filter(x => !!x.shape);
                        return (
                        <button key={f.id} data-chip={f.id} onClick={() => chooseMotionTarget(f.id)}
                          className={chip(motionTargetId === f.id)}>
                          <span>{f.sym ? '符號' : f.text !== undefined ? '文字' : f.shape
                            ? `貼圖${shapes.length > 1 ? shapes.findIndex(x => x.id === f.id) + 1 : ''}`
                            : `圖片${media.length > 1 ? media.findIndex(x => x.id === f.id) + 1 : ''}`}</span>
                        </button>
                      );})}
                  </div>
                  {!target ? <p data-no-motion-items="1" className="text-[11px] text-white/40 text-center pt-8">沒有可編輯項目</p> : <>
                    <p className="text-[10px] font-bold text-[#8e8e93] uppercase tracking-widest mb-2 mt-4">進場動畫</p>
                    <div className="grid grid-cols-4 gap-2">{introKinds.map(([id,name]) => <button key={id} className={cell(cfg.in===id)} onClick={()=>pickIntro(id)}>{name}</button>)}</div>
                    <div className="grid grid-cols-2 gap-x-7 gap-y-4 mt-3">
                      <CompactSlider label="起始" value={delayToUi(cfg.delay)} min={0} max={100} step={1} onCommit={replayMotion} onChange={(v:number)=>patchMotion({delay:delayFromUi(v)})}/>
                      <CompactSlider label="速度"
                        value={shUi(cfg).inSpeed}
                        min={0} max={100} step={1} onCommit={replayMotion}
                        onChange={(v:number)=>patchMotion(shFrom('inSpeed', v, cfg))}/>
                    </div>
                    <p className="text-[10px] font-bold text-[#8e8e93] tracking-widest mb-2 mt-4">常駐動畫</p>
                    <div className="grid grid-cols-4 gap-2">{idleKinds.map(([id,name]) => <button key={id} className={cell(cfg.idle===id)} onClick={()=>pickIdle(id)}>{name}</button>)}</div>
                    {cfg.idle !== 'none' && <div className="grid grid-cols-2 gap-x-7 gap-y-4 mt-3">
                      {cfg.idle !== 'lab-T-L04' && <CompactSlider key={`${target.id}-${cfg.idle}-amp`} label="幅度"
                        value={shUi(cfg).amp}
                        min={0} max={100} step={1} onCommit={replayMotion}
                        onChange={(v:number)=>patchMotion(shFrom('amp', v, cfg))}/>}
                      <div className={cfg.idle === 'lab-T-L04' ? 'col-span-2' : undefined}>
                      <CompactSlider key={`${target.id}-${cfg.idle}-speed`} label="速度"
                        value={shUi(cfg).speed}
                        min={0} max={100}
                        step={1} onCommit={replayMotion}
                        onChange={(v:number)=>patchMotion(shFrom('speed', v, cfg))}/>
                      </div>
                    </div>}
                  </>}
                </div>
              );
            })}

            {activeTab === 'adjust' && !layoutEditMode && (() => {
              /* 佈局裡的格子也走同一套面板：把格子包成跟浮動圖片一樣的形狀，
                 面板本身完全不用改，寫回去的時候再導到格子上。 */
              const selCell = selectedFloatingId ? null
                : (selectedIndex !== null && selectedLayoutId
                    ? (activePage.layouts.find(l => l.id === selectedLayoutId)?.images[selectedIndex] || null)
                    : null);
              const layer = floatingImages.find(f => f.id === selectedFloatingId)
                || (selCell && selCell.url
                    ? ({ id: selCell.id, src: selCell.url, fx: selCell.fx } as unknown as FloatingImage)
                    : undefined);
              // 什麼都沒選：只給提示
              if (!layer) return (
                // 置中之後再稍微往上一點（pb 讓可用高度變矮，等於整段往上挪 12px）
                <div className="h-full flex items-center justify-center pb-6">
                  <p className="text-[11px] text-white/40 text-center">請選中要編輯的物件</p>
                </div>
              );

              // 選到文字：走文字那一套面板（同一個分頁、不同介面）。
              // 符號走同一顆面板的精簡模式（顏色、大小、發光）。
              if (layer.text !== undefined) {
                const panel = (
                  <TextEditorPanel
                    key={`text-editor-${layer.id}-${objectEditorRevision}`}
                    layer={layer}
                    symbol={!!layer.sym} initialTab="font" crosspageFixedFontTabs
                    onChange={patch => patchTextLayer(layer.id, withGlowInit(layer, patch))}
                    onTuningChange={active => handleVectorTuning(layer.id, active)}
                  />
                );
                return panel;
              }

              // 選到圖形：顏色／粗細／虛線
              if (layer.shape) {
                return (
                  <ShapeEditorPanel
                    key={`shape-editor-${layer.id}-${objectEditorRevision}`}
                    layer={layer}
                    onChange={patch => patchTextLayer(layer.id, withGlowInit(layer, patch))}
                    onTuningChange={active => handleVectorTuning(layer.id, active)}
                  />
                );
              }

              /* ── 選到圖片：跟「編輯」完全一樣的三段式操作欄 ───────────────
                 上：一根滑桿（5rem）／中：工具列（6rem）／下：分類列（EditBar） */
              const img = layer;
              // 影片有自己的 GPU 路（useVideoFxGl），照舊走文件
              const liveFloat = !selCell && !img.isVideo;
              const set = (patch: Partial<FloatingImage>) => {
                if (liveFloat && 'fx' in patch && Object.keys(patch).length === 1) {
                  const next = (patch as any).fx as PhotoFx;
                  /* 本來就有效果（這一層正用自己的畫布畫）就一律走即時通道，拖到 0 也是 ——
                     0 那一格這張畫布直接畫原圖，放開才寫回文件。碰到 0 時不要整份文件更新、
                     整個畫面重新 render，那就是「拖到最邊邊突然卡一下」。從無到有仍交給文件（要換畫法）。 */
                  if (hasPhotoFx(img.fx)) {
                    pendingFloatFx.current.set(img.id, next);updateCellPhoto(img.id, next);return;
                  }
                  pendingFloatFx.current.delete(img.id);
                }
                /* 造型分頁的滑桿（羽化、圓角、描邊、發光…）：拖的時候只更新這一張圖層
                   （跟向量圖形同一個即時草稿），放開才寫回文件 —— 不讓每一格整個編輯器重新 render。 */
                if (liveFloat && !('fx' in patch) && Object.keys(patch).length > 0 && Object.values(patch).every(v => typeof v === 'number')) {
                  pendingFloatShape.current.set(img.id, { ...(pendingFloatShape.current.get(img.id) || {}), ...patch });
                  publishClassicVectorDraft(img.id, patch);
                  return;
                }
                if (selCell) {
                  // 只有格子真的有的欄位才寫回去，其餘忽略
                  const cellPatch: Partial<ImageCell> = {};
                  if ('fx' in patch) cellPatch.fx = (patch as any).fx;
                  if (!Object.keys(cellPatch).length) return;
                  if(cellPatch.fx){pendingCellFx.current.set(selCell.id,cellPatch.fx);updateCellPhoto(selCell.id,cellPatch.fx);}
                  return;
                }
                setFloatingImages(prev => prev.map(f => (f.id === img.id ? { ...f, ...patch } : f)));
              };
              const photoPanel = (adjustSub: string, styleOnly: boolean) => (
                <ImageAdjustPanel
                  img={img} set={set} lutList={lutList}
                  alphaHint={floatingAlphaKnown(img)}
                  warmFxFor={!selCell && !img.isVideo ? (fid: string) => {
                    const key = `${img.id}|${fid}`;
                    if (warmedFx.has(key)) return;
                    warmedFx.add(key);
                    warmPhotoFxSurface(classicFxInput(img.id), fid);
                  } : undefined}
                  loadingLut={loadingLut} setLoadingLut={setLoadingLut}
                  lutRevision={lutRevision} setLutRevision={setLutRevision}
                  adjustSub={adjustSub as any} setAdjustSub={setAdjustSub}
                  effectCard={effectCard} setEffectCard={setEffectCard}
                  effectDetail={effectDetail} setEffectDetail={setEffectDetail}
                  shapeMenu={shapeMenu} setShapeMenu={setShapeMenu}
                  shapeTool={shapeTool} setShapeTool={setShapeTool}
                  tuneTool={tuneTool} setTuneTool={setTuneTool}
                  setTuningEdge={setTuningEdge} openComposeFor={openComposeFor}
                  composeOpen={!!composeState} onLeaveCompose={applyComposeToLayer}
                  styleMoved styleOnly={styleOnly}
                  /* 滑桿那一欄跟創意拼圖同一款：名稱、軌道、數字排成一排 */
                  inlineSlider
                  isolateFxUpdates={!!selCell||liveFloat}
                  onAdjustmentCommit={selCell?commitCellFx:liveFloat?commitFloatFx:undefined}
                />
              );
              for (const id of ['filter', 'tune', 'effect']) tabPanels['photo:' + id] = () => photoPanel(id, false);
              if (!selCell) tabPanels['photo:style'] = () => photoPanel(adjustSub, true);
              return photoPanel(adjustSub, photoStyleOpen && !selCell);
            })()}

            {tabPanel('add', (_tab, addSub) => (
              <div className="max-w-md mx-auto space-y-4 animate-in fade-in duration-300">
                {addSub === 'symbol' ? (
                  <SymbolPicker hideBack hideHeader
                        onBack={() => setAddSub('root')}
                        onPrepare={(symbol) => { prepareAddSymbolLayer(symbol); }}
                        onPick={handleAddSymbolLayer}
                      />
                ) : addSub === 'root' ? (
                  /* 六顆分兩排，各三顆。
                     第一排是「這一頁要放什麼進來」（佈局／圖片／影片），
                     第二排是「這個 App 自己生的東西」（文字／符號／圖形）——
                     跟創意拼圖那邊的分法一致。
                     全部擠在同一排的話每顆只剩七十幾寬，字都快貼到邊了。
                     兩排都用同一個 max-w，所以每顆按鈕一樣大。

                     key 是必要的：兩個分頁的最外層都是 <div>，沒有 key 的話
                     React 會把它們當成同一顆、只換 className —— 於是清單那邊的
                     <button> 被留下來直接變成這一頁的按鈕，而按鈕上掛著
                     transition-all，就從「返回鍵那個大小」一路補間到正常大小。
                     那就是返回時看到的抖動。給了 key 就是整片換掉，不會補間。 */
                  <div key="add-root" className="cross-add-root">
                    {([
                      ['媒體',ImageIcon,()=>{setCrossPanel('media');}],
                      ['文字',Type,()=>{handleAddTextLayer();}],
                      ['符號',Sticker,()=>setAddSub('symbol')],
                      ['貼圖',Shapes,()=>setAddSub('shape')],
                      ['佈局',LayoutGrid,()=>setActiveTab('layout')],
                    ] as const).map(([label,G,action])=><button key={label} aria-label={'新增'+label} onClick={action}><div><G/></div><span>{label}</span></button>)}
                  </div>
                ) : (
                  /* 點進「新增圖形」才看得到的圖案清單。
                     三排：實心、細框、線條，點一下就加到這一頁的正中間 ——
                     不會跳去編輯頁，所以可以連著加好幾個。
                     （key 的理由見上面那一頁） */
                  <div key="add-shape" className="pt-1">
                    {(shapePickRef.current = handleAddShapeLayer, null)}
                    <GridShapePicker onPick={onGridShapePick} />
                  </div>
                )}
              </div>
            ))}

            {tabPanel('layout', (activeTab) => (activeTab === 'layout' || layoutEditMode) && (
              <div data-layout-panel="1" className="w-full min-w-0 mx-auto h-full flex flex-row animate-in fade-in duration-300">
                <div
                  key={activeTab === 'layout' ? 'layout-create' : `layout-edit-${selectedLayoutId}`}
                  /* -mx-2 px-2：內容位置不變，但裁切範圍左右各多 8px —— 滑桿白點拉到兩端時
                     會超出滑桿本身 7px，不處理的話剛好被這層的 overflow 切掉半顆。 */
                  className={`w-full min-w-0 flex-1 -mx-2 px-2 ${activeTab === 'layout' ? 'edge-scroll overflow-y-auto overflow-x-hidden no-scrollbar' : 'h-full overflow-hidden'}`}
                  data-layout-editor={layoutEditMode ? 'true' : undefined}
                  style={{ overscrollBehavior: 'none' }}
                >
                  {activeTab === 'layout' ? (
                    allTemplatesFlattened.length > 0 ? (
                      <div className="grid grid-cols-4 sm:grid-cols-5 gap-2 pb-10">
                        {allTemplatesFlattened.map(({ count, idx, tmpl }) => {
                          return (
                            <button
                              key={`${count}-${idx}-${tmpl.name}`}
                              onClick={() => {
                                handleAddLayoutToPage(activePageIndex, idx, count);
                              }}
                              className="p-1.5 rounded-xl border flex flex-col items-center justify-center gap-1.5 transition-all text-center aspect-square border-transparent active:scale-[0.97] opacity-90"
                              title={`${count}張: ${tmpl.name}`}
                            >
                              <svg viewBox="0 0 100 100" className="w-full h-full text-white/60">
                                {tmpl.rects.map((rect, rIdx) => (
                                  <rect
                                    key={rIdx}
                                    x={rect.x * 100 + 4}
                                    y={rect.y * 100 + 4}
                                    width={rect.w * 100 - 8}
                                    height={rect.h * 100 - 8}
                                    rx={4}
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2.5"
                                    className="opacity-80"
                                  />
                                ))}
                              </svg>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="text-xs text-white/40 text-center py-4">
                        請先新增格子以選擇格局。
                      </div>
                    )
                  ) : !selectedLayoutId ? (
                    /* 沒選中佈局就不知道要調哪一個，滑桿整組不顯示 */
                    <div className="h-full flex items-center justify-center px-4">
                      <p className="text-[11px] font-bold tracking-[0.15em] text-white/40 text-center">
                        先點擊一下要調整的佈局
                      </p>
                    </div>
                  ) : (
                    /* 調整滑桿：靠上對齊、平順穩定、版面不抖動 */
                    <div className="w-full min-w-0 space-y-4">
                      {/* 這個佈局自己的比例。跟最左邊那一頁的「版型比例」是兩回事：
                          那邊調的是整張頁面，這裡只調選中的這一個佈局。
                          按鍵樣式跟那一頁同一套；直式／橫式不再包一層底色格子，
                          改成跟上面同一種 grid（同樣的 gap），
                          所以兩顆的左右外緣剛好對齊上面那排比例鍵。
                          佈局比例始終獨立保存，不跟著整頁比例一起改。 */}
                      {/* 跟「比例」那一頁同一種分段按鈕（App 裡是系統的分段控制項，見 useCrosspageNativeSheet）。
                          兩排加中間的空隙總高 86，跟以前一樣 → 下面的滑桿一點都不移動 */}
                      <div className="space-y-[14px]" data-layout-shape-controls="1">
                        <div className="cross-ratio-segment cross-native-segment" data-cross-segment="layout-ratio">
                          {RATIOS.map(item => (
                            <button key={item.id} data-cross-segment-id={'layout-ratio:' + item.id} aria-pressed={(layoutRatio || selectedRatio) === item.id}
                              onClick={() => pickLayoutShape({ ratio: item.id })}>
                              <div>
                                {item.id === '1:1'
                                  ? '1:1'
                                  : (activeLayout?.ratio ? layoutLandscape : isLandscape)
                                    ? `${item.id.split(':')[1]}:${item.id.split(':')[0]}`
                                    : item.name}
                              </div>
                            </button>
                          ))}
                        </div>
                        <div className="cross-ratio-segment cross-native-segment" data-cross-segment="layout-orientation">
                          {[false, true].map(wide => (
                            <button key={String(wide)} data-cross-segment-id={`layout-orientation:${wide ? 'landscape' : 'portrait'}`}
                              aria-pressed={(activeLayout?.ratio ? layoutLandscape : isLandscape) === wide}
                              onClick={() => pickLayoutShape({ landscape: wide })}>
                              <span>{wide ? '橫式' : '直式'}</span>
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* 間距滑桿 */}
                      {isInsetLayout(activeLayout) ? <div className="space-y-1.5">
                        <div className="flex justify-between text-[11px] font-bold text-white/70"><span>大小</span><span className="font-mono text-white">{Math.round((Math.max(50, activeLayout?.overlaySize ?? 80) - 50) * 2)}</span></div>
                        <LiveRange ariaLabel="大小" min={0} max={100} step={1} value={(Math.max(50, activeLayout?.overlaySize ?? 80) - 50) * 2}
                          onValue={v => patchActiveLayout(l => ({...l, overlaySize: 50 + v / 2}))} />
                      </div> : <>
                      {/* 開關那排與下面的滑桿左右往內收（大小、上下位置都不變）：貼著左右兩側很難按、很難拖 */}
                      <div className="space-y-3 px-3">
                        <div className="flex items-center justify-between text-[11px] font-bold text-white/70">
                          <span>無縫拼圖</span>
                          <button role="switch" aria-label="無縫拼圖" aria-checked={!!activeLayout?.seamless}
                            onClick={() => patchActiveLayout(l => ({...l, seamless: !l.seamless, seamlessAmount: l.seamlessAmount ?? 0}))}
                            className={`w-10 h-6 rounded-full p-1 transition-colors ${activeLayout?.seamless ? 'bg-white' : 'bg-white/20'}`}>
                            <span className={`block w-4 h-4 rounded-full transition-transform ${activeLayout?.seamless ? 'translate-x-4 bg-black' : 'bg-white'}`} />
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-5 px-3">
                        {activeLayout?.seamless && <SeamlessAmountSlider key={activeLayout.id} previewId={activeLayout.id} value={activeLayout.seamlessAmount??0}
                          onCommit={value=>patchActiveLayout(l=>({...l,seamlessAmount:value}))}/>}
                      {!activeLayout?.seamless && <>
                      {(() => {
                        const liveGeom = !!activeLayout && !isInsetLayout(activeLayout) && activeLayout.images.every(c => !!c?.url);
                        const clearCell = () => { if (selectedIndex !== null) setSelectedIndex(null); };
                        return <>
                          <LayoutGeomSlider label="間距" field="gap" min={0} max={25} value={gap} previewId={activeLayout?.id}
                            live={liveGeom} onStart={clearCell} onValue={setGap} />
                          {/* 圓角滑桿 */}
                          <LayoutGeomSlider label="圓角" field="radius" min={0} max={30} value={radius} previewId={activeLayout?.id}
                            live={liveGeom} onStart={clearCell} onValue={setRadius} />
                        </>;
                      })()}
                      </>}
                      </div>
                      </>}
                    </div>
                  )}
                </div>
              </div>
            ))}

            {activeTab === 'ratio' && (
              <div data-page-ratio-panel="1" className="w-full min-w-0 mx-auto space-y-[14px] animate-in fade-in duration-300">
                <div className="cross-ratio-segment cross-native-segment" data-cross-segment="ratio">
                  {RATIOS.map((item) => (
                    <button
                      key={item.id} data-cross-segment-id={'ratio:'+item.id} aria-pressed={selectedRatio===item.id}
                      onClick={() => changePageShape(item.id)}
                      className={`p-1 py-3 rounded-xl border text-center transition-all flex items-center justify-center ${
                        selectedRatio === item.id
                          ? 'bg-white border-white text-black font-extrabold shadow-[0_4px_16px_rgba(255,255,255,0.15)]'
                          : 'bg-white/[0.02] border-white/5 hover:border-white/15 text-white/70 hover:text-white'
                      }`}
                    >
                      <div className="text-xs font-mono tracking-wider">
                        {(() => {
                          if (item.id === '1:1') return '1:1';
                          if (isLandscape) {
                            const [w, h] = item.id.split(':');
                            return `${h}:${w}`;
                          }
                          return item.name;
                        })()}
                      </div>
                    </button>
                  ))}
                </div>

                <div className="cross-ratio-segment cross-native-segment" data-cross-segment="orientation">
                  <button
                    data-cross-segment-id="orientation:portrait" aria-pressed={!isLandscape} onClick={() => changePageShape(selectedRatio, false)}
                    className={`py-2.5 rounded-xl border text-xs font-bold transition-all flex items-center justify-center gap-2 ${
                      !isLandscape
                        ? 'bg-white border-white text-black font-extrabold shadow-[0_4px_16px_rgba(255,255,255,0.15)]'
                        : 'bg-white/[0.02] border-white/5 hover:border-white/15 text-white/70 hover:text-white'
                    }`}
                  >
                    <Smartphone size={14} className="rotate-0 shrink-0" />
                    <span>直式</span>
                  </button>
                  <button
                    data-cross-segment-id="orientation:landscape" aria-pressed={isLandscape} onClick={() => changePageShape(selectedRatio, true)}
                    className={`py-2.5 rounded-xl border text-xs font-bold transition-all flex items-center justify-center gap-2 ${
                      isLandscape
                        ? 'bg-white border-white text-black font-extrabold shadow-[0_4px_16px_rgba(255,255,255,0.15)]'
                        : 'bg-white/[0.02] border-white/5 hover:border-white/15 text-white/70 hover:text-white'
                    }`}
                  >
                    <Smartphone size={14} className="rotate-90 shrink-0" />
                    <span>橫式</span>
                  </button>
                </div>
              </div>
            )}

            {activeTab === 'color' && (colorSub === 'stripeA' || colorSub === 'stripeB') && (
              /* 條紋的兩個顏色：跟紋理顏色同一頁、同一組色票 */
              <div className="max-w-md mx-auto animate-in fade-in duration-200 h-full overflow-hidden no-scrollbar">
                <div>
                  <ColorPickerEmbedded
                    color={colorSub === 'stripeA' ? stripeA : stripeB}
                    colors={TEX_SWATCHES}
                    onChange={(c: string) => patchPattern(colorSub === 'stripeA' ? { stripeA: c } : { stripeB: c })}
                    onClose={() => setColorSub('bg')}
                    headerLeft={
                      <button
                        onClick={() => setColorSub('bg')}
                        className="flex items-center gap-1 px-2 h-7 rounded-[4px] text-[10px] font-bold text-[#888] hover:text-white hover:bg-[#1a1a1a] transition-colors"
                      >
                        <ChevronLeft size={14} />
                        <span>返回</span>
                      </button>
                    }
                  />
                </div>
              </div>
            )}

            {activeTab === 'color' && colorSub === 'pattern' && (
              /* 紋理專屬的調色頁：從紋理那一排的色塊點進來，跟創意拼圖一樣。
                 挑色器本身用的是跟底色完全同一顆元件。 */
              <div ref={colorTabRef} className="max-w-md mx-auto animate-in fade-in duration-200 h-full overflow-hidden no-scrollbar">
                {/* 返回鍵交給挑色器放在頂列，色號跟它平行 ——
                    色票那一排就整排都是色票，不會被色號擠掉一大截。 */}
                <div>
                  <ColorPickerEmbedded
                    color={patternColor}
                    colors={TEX_SWATCHES}
                    onChange={setPatternColor}
                    onClose={() => setColorSub('bg')}
                    headerLeft={
                      <button
                        onClick={() => setColorSub('bg')}
                        className="flex items-center gap-1 px-2 h-7 rounded-[4px] text-[10px] font-bold text-[#888] hover:text-white hover:bg-[#1a1a1a] transition-colors"
                      >
                        <ChevronLeft size={14} />
                        <span>返回</span>
                      </button>
                    }
                  />
                </div>
                <div className="h-2" />
              </div>
            )}

            {tabPanel('color', () => colorSub === 'bg' && (
              /* 工具欄維持共用高度；套用紋理才讓此頁捲動，不縮小預覽。 */
              <div ref={colorTabRef} data-classic-background-panel data-texture-active={patternType !== 'none'} className={`max-w-md mx-auto animate-in fade-in duration-300 no-scrollbar ${'h-full edge-scroll overflow-y-auto overflow-x-hidden overscroll-contain'}`}>
                {/* 外面包一層高度 auto 的盒子：ColorPickerEmbedded 的根是 h-full，
                     直接放在這個「有固定高度」的捲動格裡會整個撐滿，把下面的紋理
                     推到很遠。包一層之後 100% 會解析成 auto，它就只佔自己需要的高度。 */}
                <div>
                  <ColorPickerEmbedded
                    color={bgColor}
                    onChange={setBgColor}
                    onClose={() => setActiveTab('layout')}
                  />
                </div>
                {/* 紋理整組收在同一格裡：選項、顏色、兩根滑桿都在同一個框內。
                    mt-5 是為了跟上面的底色挑色器拉開一點距離。 */}
                <div className="mt-2">
                  <div className="bg-[#111] border border-[#222] rounded-[6px] overflow-hidden">
                    <div className="h-[47px] flex items-center justify-between px-3">
                      <span className="text-[10px] font-bold text-[#888]">紋理</span>
                      {/* 顏色跟紋理選項同一排：點色塊才進紋理專屬的調色頁 */}
                      <div className="flex items-center gap-2">
                        <div className="flex bg-[#0a0a0a] border border-[#222] p-0.5 rounded-[4px]">
                          {TEX_OPTIONS.map(([t, label]) => (
                            <button key={t} onClick={() => setPatternType(t)}
                              className={`px-2 h-6 text-[10px] font-bold rounded-[2px] transition-all ${patternType === t ? 'bg-[#333] text-white shadow-sm' : 'text-[#555] hover:text-[#888]'}`}>
                              {label}
                            </button>
                          ))}
                        </div>
                        {/* 顏色格常駐：關閉時也看得到（可以先挑好顏色再打開），
                            而且切換時這一列的寬度不會變，就不會閃一下。
                            條紋有兩個顏色，所以放兩塊小的。 */}
                        {isStripeLikeTex(patternType) ? (
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => setColorSub('stripeA')}
                              title="條紋顏色一"
                              className="w-6 h-6 rounded-[4px] shrink-0 border border-white/10 shadow-inner hover:border-white/40 transition-colors"
                              style={{ backgroundColor: stripeA }}
                            />
                            <button
                              onClick={() => setColorSub('stripeB')}
                              title="條紋顏色二"
                              className="w-6 h-6 rounded-[4px] shrink-0 border border-white/10 shadow-inner hover:border-white/40 transition-colors"
                              style={{ backgroundColor: stripeB }}
                            />
                          </div>
                        ) : (
                          <button
                            onClick={() => setColorSub('pattern')}
                            title="紋理顏色"
                            className="w-8 h-6 rounded-[4px] shrink-0 border border-white/10 shadow-inner hover:border-white/40 transition-colors"
                            style={{ backgroundColor: patternColor }}
                          />
                        )}
                      </div>
                    </div>
                    {isStripeLikeTex(patternType) ? (
                      /* 條紋沒有間距（一條接著一條），只有條數；右邊那一格是方向。
                         滑桿左右各留 8px，畫出來的線才會收在自己那一欄裡。 */
                      <div className="grid grid-cols-2 gap-x-7 gap-y-4 px-3 pt-2 pb-3 border-t border-[#1c1c1c] items-end">
                        <div className="px-2">
                          {patternSlider('數量', stripeN, (v: number) => patchPattern({ stripeN: v }), patternType === 'gingham' ? GINGHAM_N_MAX : STRIPE_N_MAX)}
                        </div>
                        {patternType === 'gingham' ? (
                          <div className="px-2">{patternSlider('角度', gingAngleUi(patternOpts.stripeDir), (v: number) => patchPattern({ stripeDir: gingDirOf(v) }), 100)}</div>
                        ) : <div className="flex flex-col gap-1.5">
                          <span className="text-[9px] font-bold text-[#666] tracking-tighter uppercase">方向</span>
                          <div className="flex bg-[#0a0a0a] border border-[#222] p-0.5 rounded-[4px]">
                            {STRIPE_DIRS.map(([d, label]) => (
                              <button key={d} onClick={() => patchPattern({ stripeDir: d })}
                                className={`flex-1 h-6 text-[10px] font-bold rounded-[2px] transition-all ${stripeDir === d ? 'bg-[#333] text-white shadow-sm' : 'text-[#555] hover:text-[#888]'}`}>
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>}
                      </div>
                    ) : patternType !== 'none' && (
                      <div className="grid grid-cols-2 gap-x-7 gap-y-4 px-3 pt-2 pb-3 border-t border-[#1c1c1c]">
                        {patternSlider('大小', patternSize, setPatternSize)}
                        {patternSlider('間距', patternGap, setPatternGap)}
                        <div className="col-span-2">{patternSlider('擠壓', maskTextureSquashToUi(patternOpts.squash ?? 50), (v: number) => patchPattern({ squash: maskTextureSquashFromUi(v) }))}</div>
                      </div>
                    )}
                  </div>
                  <div data-classic-texture-bottom-space className={patternType !== 'none' ? 'h-[44px]' : 'h-2'} />
                </div>
              </div>
            ))}


          </div>
        </div>}
      </footer>

      <PanelWarmup scope="跨頁" ready={draftReady && containerMeasured} jobs={[
        { id: 'text', render: () => <TextEditorPanel layer={WARM_TEXT} initialTab="font" crosspageFixedFontTabs onChange={() => {}} /> },
        ...['add:symbol', ...Object.keys(tabPanels).filter(k => k.startsWith('photo:'))].map(id => ({ id, render: () => tabPanels[id]?.() })),
      ]} />
      {/* 頁面順序模式：每一頁正下方的握把與刪除鍵（貼在畫面上，不受畫布裁切影響） */}
      <div data-cross-page-control-layer className={`cross-page-control-layer ${crossPageButtonsVisible?'cross-page-controls-in':'cross-page-controls-out'}`}>
      {pages.map((pg, ctlIdx) => {
        const dragging = pageDragIdx === ctlIdx;
        const ctl = { id: pg.id, idx: ctlIdx };
        // 拖曳的位移走 React、跟頁面內容同一次 render 寫出來：
        // 按鈕跟頁面才會「完完全全綁在一起」，不會一快一慢
        const shift = (() => {
          if (pageDragIdx !== null) {
            const off = pageDragOffset(ctl.idx);
            return { x: off.x * pagesScale, live: off.live, scale: off.live ? PAGE_DRAG_SCALE : 1 };
          }
          if (dragSettle?.slide) return { x: (dragSettle.slide[ctl.idx] ?? 0) * pagesScale, live: false, scale: 1 };
          if (dragSettle && ctl.idx === dragSettle.page) {
            return { x: dragSettle.x * pagesScale, live: true, scale: dragSettle.s };
          }
          return null;
        })();
        return (
          <div
            key={`page-ctl-${ctl.id}`}
            ref={(el) => {
              if (el) pageCtlRefs.current.set(ctl.id, el);
              else pageCtlRefs.current.delete(ctl.id);
            }}
            // 外層位置每一帧由 rAF 貼著頁框寫（捲動、進出模式的動畫）
            className="absolute left-0 top-0 z-[46]"
            style={{ visibility: 'hidden' }}
          >
            <div
              className="flex items-center gap-2"
              style={{
                transform: shift
                  ? `translate(${shift.x}px, ${(shift.scale - 1) * pagesScale * previewH / 2}px)`
                  : undefined,
                transition: pagesMode ? 'none' : undefined,
              }}
            >
            {pages.length>1 && <button
              title="拖曳調整順序" aria-label={`拖曳第 ${ctl.idx+1} 頁`}
              data-page-id={ctl.id} data-cross-active-grip={dragging?"true":"false"} data-cross-native-page={`drag:${ctl.id}`}
              onPointerDown={(e) => handlePageDragStart(e, ctl.idx)}
              className={`cross-page-grip rounded-full flex flex-col items-center justify-center gap-[3px] touch-none cursor-grab active:cursor-grabbing transition-colors shadow-lg ${
                dragging ? 'bg-white' : 'bg-white/15 hover:bg-white/25'
              }`}
            >
              <span className={`block w-3.5 h-[1.5px] rounded-full ${dragging ? 'bg-black' : 'bg-white/80'}`} />
              <span className={`block w-3.5 h-[1.5px] rounded-full ${dragging ? 'bg-black' : 'bg-white/80'}`} />
            </button>}
            <button onClick={e=>crossOpenPageMenu(e,ctl.idx)} title={`第 ${ctl.idx+1} 頁更多`} aria-label={`第 ${ctl.idx+1} 頁更多`} data-cross-native-page={ctl.id} className="cross-page-menu"><MoreHorizontal size={16}/>
            </button>
            </div>
          </div>
        );
      })}
      </div>

      {crossPageFallback && <><div className="fixed inset-0 z-[70]" onClick={()=>setCrossPageFallback(null)}/><div className="cross-page-fallback fixed z-[71]" style={{left:crossPageFallback.x,top:crossPageFallback.y}}>{crossPageActions(crossPageFallback.idx).map((a,i,rows)=><button key={a.id} data-section-start={i>0&&rows[i-1].section!==a.section?'1':undefined} disabled={a.enabled===false} className={a.destructive?'text-red-400':''} onClick={()=>crossPageAction(crossPageFallback.idx,a.id)}>{a.title}</button>)}</div></>}
      {/* IG 貼文預覽：照著 IG 動態上的版位做一次（滿版、不圓角），看發出去長怎樣 */}
      {/* IG 貼文預覽：整組抽到 components/IgPreview.tsx，兩個拼圖工具共用同一份 */}
      {igPreview && (
        <IgPreview
          shots={igShots}
          kinds={igKinds}
          canvases={igCanvases}
          frame={{ w: previewW, h: previewH }}
          pageCount={pages.length}
          pageNumberBelow
          faces={igFaces}
          hasVideo={igPageHasVideo}
          supported={igPreviewSupported}
          onClose={() => setIgPreview(false)}
        />
      )}
    </div>
  );
};
for (const [id, kind] of Object.entries(SHAPE_PATTERNS)) {
  let url = '';
  Object.defineProperty(SHAPE_IMAGES, id, {
    enumerable: true, configurable: true,
    get: () => url || (typeof document === 'undefined' ? '' : (url = shapePatternUrl(kind))),
  });
}

// 散落圖形邊框畫圖形時要用到 shapePathD
setFrameShapeD((kind, w, h) => shapePathD(kind, w, h));
setFrameShapeItem(id => { const it = ADD_SHAPE_ITEMS.find(i => i.id === id); return it ? { kind: it.kind, filled: it.filled } : null; });
const shapeSprite = (id: string, color: string, px: number, glintGlow?: number): FrameSprite | null => {
  const it = scatterItemOf(id);
  if (!it) return null;
  const q = Math.max(8, Math.min(768, Math.pow(2, Math.ceil(Math.log2(Math.max(8, px)) * 4) / 4)));
  /* 星芒的發光：散落圖形的發光 0～100 → 星芒自己的柔光範圍，0 是星芒原本的預設、100 是上限 80 */
  const isGlint = String(it.hole || '').startsWith('sb-');
  const gg = isGlint && glintGlow !== undefined ? Math.round((glintDefaultGlow(it.hole) + (80 - glintDefaultGlow(it.hole)) * Math.max(0, Math.min(100, glintGlow)) / 100) / 2) * 2 : undefined;
  const key = `${id}|${color}|${q}|${gg ?? ''}`;
  const hit = spriteCache.get(key);
  if (hit) return hit;
  const w = Math.round(q), h = Math.max(4, Math.round(q * (it.ratio || 1)));
  /* 借來的圖案（文字、符號、星芒）畫出來常常比框大（例如「<333」很寬），
     先開一張大很多的畫布，畫完再把有畫到的範圍裁出來 */
  const hole = it.kind === 'hole';
  const pad = hole ? Math.ceil(q * .9) : Math.ceil(q * .08) + 2;
  const cv = document.createElement('canvas');
  cv.width = w + pad * 2; cv.height = h + pad * 2;
  const g = cv.getContext('2d', { willReadFrequently: hole })!;
  g.translate(pad + w / 2, pad + h / 2);
  const img: any = {
    id: `scatter-${id}`, src: '', x: 0, y: 0, width: w, height: h, scale: 1, rotation: 0,
    shape: it.kind, shapeItemId: it.id, holeType: it.hole, shapeFilled: it.filled,
    shapeLineW: SHAPE_DEFAULT_LINEW(it.kind), shapeLineBase: Math.max(w, h),
    shapeTextureBaseW: w, shapeTextureBaseH: h, shapeDash: 0, shapeGlow: false, color,
    ...(gg !== undefined ? { shapeGlintGlow: gg } : {}),
    // 雙色圖形裡面那顆：主色是白的時候改用淺灰，才看得出來
    ...(DUAL_COLOR_SHAPE_KINDS.has(it.kind) ? { shapeInnerColor: /^#?f{3,6}$/i.test(color) ? '#D9D9D9' : '#FFFFFF' } : {}),
  };
  try { paintClassicSceneVector(g, img, null, 1); } catch { return null; }
  let sp: FrameSprite = { canvas: cv, w, ox: -(pad + w / 2), oy: -(pad + h / 2) };
  if (hole) {
    const d = g.getImageData(0, 0, cv.width, cv.height).data;
    let x0 = cv.width, y0 = cv.height, x1 = -1, y1 = -1;
    for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) if (d[(y * cv.width + x) * 4 + 3] > 2) {
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    // 圖片還沒載好（畫出來是空的）：先不快取，下次再畫
    if (x1 < 0) return null;
    x0 = Math.max(0, x0 - 2); y0 = Math.max(0, y0 - 2); x1 = Math.min(cv.width - 1, x1 + 2); y1 = Math.min(cv.height - 1, y1 + 2);
    const c2 = document.createElement('canvas');
    c2.width = x1 - x0 + 1; c2.height = y1 - y0 + 1;
    c2.getContext('2d')!.drawImage(cv, -x0, -y0);
    cv.width = 1;
    sp = { canvas: c2, w, ox: x0 - (pad + w / 2), oy: y0 - (pad + h / 2) };
  }
  spriteCache.set(key, sp);
  if (spriteCache.size > 300) { const k = spriteCache.keys().next().value as string; const c = spriteCache.get(k); spriteCache.delete(k); if (c) c.canvas.width = 1; }
  return sp;
};
setFrameSprite(shapeSprite);
export const scatterIconURL = (id: string) => {
  let u = scatterIconCache.get(id);
  if (u === undefined) {
    const sp = shapeSprite(id, '#FFFFFF', 40);
    u = sp ? sp.canvas.toDataURL() : '';
    scatterIconCache.set(id, u);
  }
  return u;
};
