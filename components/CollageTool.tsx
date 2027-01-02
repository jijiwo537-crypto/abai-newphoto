import {usePictureOutput} from '../utils/pictureOutput';
import { qaExpose } from '../utils/qaExpose';
import type { Grip } from '../utils/objectGrip';
import type { AdjustmentInput } from '../utils/layoutLogic';
import type { CollageTemplate } from '../utils/homeTemplates';
import { aperturePhoto, releaseQueue } from '../utils/collageHandoff';
import { regionPinchAxis } from '../utils/regionPinch';
import { pinchRotation } from '../utils/pinchTransform';
import { collectRecording, videoReachesEnd } from '../utils/videoCompletion';
import {RegionLiveRange} from './RegionLiveRange';
import { shrinkSeamShared } from '../utils/seamlessPreview';
import { measureCollageRasterWeights } from '../utils/collageRasterAudit';
import { dropImgOnUnmount } from '../utils/imgRelease';
import { nativeFlag, nativeOnFlag } from '../utils/isNative';
import { lab, de2000 } from '../utils/nativeParityQA';
import { revealBack } from '../utils/pageTransition';
import { selectedKinds, selectedFrame, paintSelectedAnimation, selectedPatternOffset, selectedPatternPose, applySelectedPatternAppearance, paintSelectedPattern, selectedPatternGlow, blurKey, blurKeyOf, type SelectedFrame } from '../utils/selectedAnimations';

import { swatchEdge } from '../utils/swatch';
import { paintTextBg, paintTextShadow, layoutText, drawTextRuns, drawUnderline, needsTextLayout, textInkShift, textInkShiftX, inkExtent, drawTextRunsAnimated, textFillStyle, setRunGradient, paintOuterStroke, paintTextDepth, paintDecoLines, textEffectPad } from '../utils/textDeco';
import { BusyLayer, HeldBusy, afterBusyPainted } from './BusyLayer';
import { waveWarp, revealPathD, drawWaveBatch, type WaveJob } from '../utils/waveWarp';
import { snapHaptic, haptic } from '../utils/haptics';
import { useSelectHaptic } from '../utils/selectHaptic';
import { snapMove, snapScale, type SnapLines } from '../utils/objectSnap';
import { movingFast, watchDragSpeed } from '../utils/dragSpeed';
import { liftBlock, liftWindow, pinchRange, pinchResult, poseOf, samePose, sameShape, withoutPose, type Pose } from '../utils/objectLift';
import type { LiftPart } from '../utils/collageScene';
import { breatheSwapped, liftPhoto, prepareLift, quadOf, watchSwapFinger, type Quad, type SwapLift } from '../utils/swapLift';
import { hsvToHex, hexToHsv } from '../utils/hsv';
import { canvasToUrl, revokeUrl, revokeUrlsLater } from '../utils/blobUrl';
import { nativeImage, blobToNativeFile } from '../utils/nativeImage';
import { isNative } from '../utils/isNative';
import { stabilityLog, stabilityCrumb } from '../utils/stability';
import { exportTiled, lastTiledFailure, TILE_MAX_SIDE, type InspectTiledOriginal, type NativeExportSpatial } from '../utils/tiledExport';
import { frameBudgetOk, runMeasured } from '../utils/frameBudget';
import { isMobileDevice, MOBILE_MAX_PIXELS } from '../utils/exportLimits';
import { reframeBasePhoto } from '../utils/reframeBasePhoto';
import {MASK_SHAPE_ITEMS,isBackdropMask,maskSampleReach,maskGeometry,maskDefaults,drawBackdropMask,drawBackdropMaskBatch,disposeBackdropMasks,trimBackdropMasks,type BackdropMaskLayer,type BackdropPhotoLayer} from '../utils/backdropMasks';
import { onScreenRevive } from '../utils/screenRevive';
import {sliderHeld,SLIDER_RELEASE_EVENT} from '../utils/sliderTouch';
import {BackdropMaskControls} from './BackdropMaskControls';
import { previewViewport, type SceneWindow } from '../utils/previewViewport';
import { LinkGlowTiles } from '../utils/linkGlowTiles';
import { useKeyboardRecovery } from '../utils/useKeyboardRecovery';
import { KeyboardSafeInput } from './KeyboardSafeInput';
import {CollageExportOptions,openCollageExportMenu} from './CollageExportOptions';
import { openGlassMenu } from '../utils/nativeGlass';
import {collageVideoMime,type CollageVideoFormat,videoScaleFor,videoBitrateFor} from '../utils/collageVideoFormat';
import { idleDefaults, idleSpeedToUi, idleSpeedFromUi, glintSpeedToUi, glintSpeedFromUi, glintZoomSpeedToUi, glintZoomSpeedFromUi, blinkSpeedToUi, blinkSpeedFromUi, delayToUi, delayFromUi, dashSpeedToUi, dashSpeedFromUi, holdToUi, holdFromUi, hasSpeedRange, rangedSpeedToUi, rangedSpeedFromUi, entrySpeedDefaultUi, SHARED_MID, toShared, fromShared, actualOnScale, floorActual, PATTERN_IDLE_DEFAULTS } from '../utils/animationDefaults';
import { glintBreath, glintBlink, GLINT_IDLE_KINDS } from '../utils/objectMotion';
import { glintHasRing } from '../utils/starBursts';
import { isFrameShape, paintFrameShape, frameRangeDefault, FRAME_SLIDERS, FRAME_SCATTER, isScatterFrame, scatterAllNoGlow, POLAROID_DEFAULT_FORMAT, polaroidBox, polaroidResize, onFramePhotoReady, polaroidPhotoRect, photoCellHit, switchPhotoCell, polaroidWindowAt, polaroidWindowRect, setPhotoCell, photoCellOf, framePhotoSize } from '../utils/frameShapes';
import { isMistFrame, MIST_RANGE_DEFAULT, MIST_FEATHER_DEFAULT, MIST_ROUND_DEFAULT, MIST_TEX_SIZE_DEFAULT, MIST_TEX_GAP_DEFAULT, mistGapToUi, mistGapFromUi, mistRangeToUi, mistRangeFromUi, mistSizeToUi, mistSizeFromUi } from '../utils/mistFrame';
import { get2dWide } from '../utils/colorSpace';
import { planRatio, packRatio, mixPose, ratioBlock, ratioEase, RATIO_MS, RATIO_CURVE, type RatioPlan, type RatioPose } from '../utils/ratioStage';
import { buildTransfer, applyStrip } from '../utils/fullResExport';
import { CREATIVE_PHOTO_LIMIT, PHOTO_SWAP_HOLD_MS, PHOTO_LAYOUT_COUNTS, regionRects, photoCrop, photoTemplates, quickPhotoTemplateIndices, changePhotoTemplate, photoRegionHit, paintPhotoRegion, drawDimmedPhoto, clearPhotoDimmer, seamlessPhotoBase } from '../utils/creativePhotoLayout';
import { hasActiveFx, type FxScene, type FxPlacement } from '../utils/glEffects';
import { stampBounds, brushStepReached, type StampBounds } from '../utils/patternBrushSpacing';
import { patternEntranceRanks, type PatternDirection } from '../utils/patternEntrance';
import { PREMIUM_GLASS } from '../utils/premiumGlass';
import { exportHeic } from '../utils/heicExport';
import { CreativeSeamless } from '../utils/creativeSeamless';
import {drawCoveredPhoto} from '../utils/coveredPhoto';
import { scenePixelEdge } from '../utils/scenePixelGrid';
import { frameLine, crispStroke, snapFrame, refitFrames, STRETCH_BAR, stretchBarLong } from '../utils/selectionFrame';
import { grabPad } from './grabPad';
import { imgShapeXform as frameShapeXform } from '../utils/gridShapePaint';
import { GuidedWindowGpu, readGpuWindow } from '../utils/guidedWindowGpu';
import { holdTimeout } from '../utils/holdTimer';
import { panLimit, rubber, rubberK, settleAt, settled, settleTarget, SETTLE_MS } from '../utils/viewElastic';
import { canvasCopy, canvasDissolve, canvasFree, canvasMix, smooth } from '../utils/canvasDissolve';
import { LIFT_RISE, MotionLift } from '../utils/motionLift';
import { atRest, planOutro, settleAnim } from '../utils/motionOutro';
import { overlayTheme, veilNative, canvasPngOffMain, setCoarseCube, setWebMotion, isWebMotion, collageMorph, punchWorking, setLayerCamProvider, setLayerCamSetter, setLayerFitSetter, setLayerLiftSetter, type LiftEnd, type LiftRedraw, NativeCollageLayer, nativeCollageLayerWanted, nativeCellPath, splitPhotoOptics, nativeSeriesOk, type LayerSpatial, type LayerGlobal } from '../utils/nativeCollageLayer';
import { nativePathOf, rememberNativePath } from '../utils/nativeBridge';
import { surfaceGl } from '../utils/fxSurfaceGl';
import {emptyCellSeparators,SOLID_PLUS_PATH} from '../utils/photoCellChrome';
import {creativeSeamlessSliderValue,withCreativeSeamlessAmount,creativePatternCountForLayout} from '../utils/creativePhotoLayout';
import { createPortal, flushSync } from 'react-dom';
import { NO_SHRINK_KINDS } from '../utils/bubbleShapes';
import { isScoreKind, scoreKindOf, scoreCanRandom } from '../utils/scoreShapes';
import { texDotColorFor, texStripeColorFor } from '../utils/texColor';
import { idleClock, isFancyMotion, fancyEntryDur, fancyMotionTag, fancyGroupMotion, fancyMotionLists, fancyMotionCfg } from '../utils/fancyMotion';
import { fancyAlphaMask, applyFancyMask } from '../utils/fancyShapes';
import { centerActiveChip } from '../utils/centerChip';
import { fancyCanRandom, isFancyKind, fancyHasParams, fancyPack, fancyStretchSize, FANCY_PARAM, FANCY_SIZE_DEFAULT, FANCY_JIT_DEFAULT, fancyHasJit, fancyJitDefault } from '../utils/fancyShapes';
import { scoreRandomFeedback, SCORE_RANDOM_BTN } from '../utils/scoreFeedback';
import {DEFAULT_COLORS,CREATIVE_MASK_COLORS,STROKE_COLORS,TEXT_COLORS as NEW_TEXT_COLORS} from '../utils/colorPalettes';
import type { PhotoRegion } from '../utils/creativePhotoLayout';
import React, { useState, useRef, useEffect, useLayoutEffect, useCallback, useMemo } from 'react';
import { saveDraft as saveToolDraftImpl, saveExitDraft, saveExportProject, markEditableProjectSaved } from '../utils/toolDraft';
import { patternDefaultSize } from '../utils/patternDefaults';
import { Download, RefreshCw, Type, Circle, Heart, Star, Square, Shapes, Hexagon, Blocks, Sparkles, Asterisk, Crop, Palette, X, Plus, ChevronLeft, ArrowLeft, Paintbrush, Eraser, MousePointer, Link, Link2Off, SlidersHorizontal, MoveUp, MoveDown, Copy, Sliders, Trash2, Play, Pause, ImageIcon, Film } from 'lucide-react';
import { Icon } from './Icon';
import { SYMBOLS } from '../utils/symbols';
/* 文字編輯面板直接沿用經典拼圖那一顆 —— 用同一份程式碼，
   才是真正的「100% 一樣」（字體卡片牆、字距、粗體、描邊、發光全都在裡面）。 */
import {
  TextEditorPanel, TextEditSheet, ImageAdjustPanel, FX_PARAM_DEFAULTS, effectStrengthKey, setCardHighQuality, primeCardThumbs,
  /* 圓角／羽化／描邊／發光全部改用經典拼圖那幾支：同一份程式碼，
     連羽化的三次盒狀模糊、發光的距離場都一樣，不會再有兩套外觀。 */
  cornerR, roundRectPath, makeShapeMask, makeGlowCanvas, GLOW_BLUR_UNIT, GLOW_EXTENT,
  /* 圖片外形（形狀）：圓形／星型／愛心也共用同一份路徑與同一支算圖 */
  isImgShaped, withImgOutline, drawImgBase, IMG_SHAPES, isPointInImgShape, imgShapeBox, imgShapeInk, imgShapePan, clampImgZoom, zoomAboutShapeCenter, imgShapePathIn,
  /* 「新增圖形」整套跟經典拼圖共用：同一份清單、同一支路徑、同一顆色票元件，
     兩邊的圖形不可能長得不一樣。 */
  ADD_SHAPE_ITEMS, fillTrackSquares, TRACK_SQUARE_KINDS, isOutlineShape, shapeGlowToUi, shapeGlowFromUi, shapeTexOptions, shapeTexDisabled, strokeCapOf, shapeHasNoDash, shapePickerSections, warmGlyphIconsWhenIdle, arrowShaftUi, arrowResize, isArrowShape, strokeWithTexture, stripeCountFor, ShapeGlyph, HoleGlyph, CrossStarIcon, VortexIcon, swatchStrip, ColorPick, SmoothRange, ScatterKindsPicker, GLOW_COLORS as GLOW_SWATCH_COLORS, SOFT_COLORS,
  /* 「新增符號」也是共用的：同一份符號清單、同一頁按鈕 */
  SymbolPicker, symbolFontReady, compositeOutlineInk, releaseGridPreviewCaches, reopenGridPreviews,
  shapePathD, shapeMiterLimit, shapeGlowBlurs, shapeFeatherBlur, drawFeatheredShapeBody, strokeCompositeShape, shapeSupportsFeather, SHAPE_DEFAULT_LINEW, SHAPE_DEFAULT_RATIO, SHAPE_DEFAULT_COLOR, shapeDefaultColorFor, SHAPE_FIT, measureShapeInk, shapeSupportsStretch, SPECIAL_LINE_KINDS, WAVE_LIKE_KINDS, STITCH_LINE_KINDS, stitchKindD, stitchGapDefault, stitchWidthForGap, GapSlider, PolaroidFormatPicker, PolaroidPhotoControls, LINE_GLOW_CAP, GRID_GLOW_CAP, lineWFromUi, lineWToUi, lineEndsOf, GRID_SHAPE_KINDS, GRID_DOT_KINDS, DUAL_COLOR_SHAPE_KINDS, DOUBLE_CONTOUR_SHAPE_KINDS, COMPOSITE_SHAPE_KINDS, compositeInnerDefault,
} from './GridLayoutTool';

import { DEFAULT_FONT, SYMBOL_FONT, ensureFont, fontStack, primeCanvasFont, fontEpoch, ensureTextFonts } from '../utils/fonts';
import { drawStableText, drawGlowText, hasEmoji, shadowOnly } from '../utils/stableText';
import { trimMemory } from '../utils/memoryPressure';
import { normalizeImageFiles, processImageFile } from '../utils/imageLoader';
import { RAW_ACCEPT as RAW_ACCEPT_IMG, MEDIA_ACCEPT, isRawFile } from '../utils/fileTypes';
import { SHAPE_IMAGES } from '../utils/shapeImages';
import { installCanvasShadowSpace } from '../utils/canvasShadowSpace';
installCanvasShadowSpace();
import { countSymbolAnimationBeats, measureSymbolInk, measureSymbolStickerInk, measureSymbolUnitLayout, rasterizeSymbolAnimationLayers, rasterizeSymbolSticker, symbolBreatheScale, symbolStickerFontPx, symbolStickerOversample, symbolBox as sharedSymbolBox, clearSymbolInkCache } from '../utils/symbolGeometry';
/* 「圖案」怎麼畫（路徑、字符、去背圖）整組搬到共用模組去了 ——
   經典拼圖那邊的圖形也吃同一份，兩邊才不會各畫各的。
   這裡只是把它接回來，畫出來的東西跟搬家前一模一樣。 */
import {
  getHoleNumber, GLYPH_HOLES, GLYPH_BTN, getHoleImg, isImageHole, holeImgRatio, glintDefaultGlow,
  isTextHole, holeStretch, paintTextureInsideOutline, holeGlyph, glyphFont, glyphInk, drawTextShape as drawTextShapeRaw, drawShapePath, fillShapePath, clipShapePieces, patternPathBounds,
  isClefTex, CLEF_TEX_DEFAULTS, clefSizeToUi, clefSizeFromUi, CLEF_STRIPE_MAX, CLEF_STRIPE_MIN, clefGapToUi, clefGapFromUi, clefStripeToUi, clefStripeFromUi,
  drawHoleShape, paintDots, paintTex, SHAPE_TEX_COLOR, texOf, glowAmount, glowToUi, glowFromUi,
  HoleShapeItem, HOLE_ITEM_CROSS, HOLE_ITEM_CROSS_O, HOLE_ITEMS_EXTRA,
} from '../utils/holeShapes';
/* 構圖跟「編輯」「經典拼圖」共用同一個 ComposeStudio */
import { paintPattern, paintStripesRect, isStripeLikeTex, stripeDirArg, gingAngleUi, gingDirOf, GINGHAM_N_MAX, GINGHAM_N_DEFAULT, ginghamDefaultFor, polaGingFromUi, polaGingToUi, POLA_GING_DEFAULT, TEX_OPTIONS, TEX_SWATCHES, STRIPE_DIRS, STRIPE_A, STRIPE_B, isGridTex,
  STRIPE_N_DEFAULT, STRIPE_N_MAX } from '../utils/pattern';
import { paintMaskTexture, maskTextureSizeFromUi, maskTextureSizeToUi, maskTextureSquashFromUi, maskTextureSquashToUi } from '../utils/maskTexture';
import { spacedTextureRadius, maskTextureGapFromUi, maskTextureGapToUi } from '../utils/textureSpacing';
import { ComposeStudio } from './ComposeStudio';
import { ImportSpinner } from './BusySpinner';
/* 影片：包成一個「長得跟 <img> 一樣」的來源，畫布那邊一行都不必改。
   詳細的理由與做法寫在 utils/videoSource.ts 的檔頭。 */
import {
  isVideoFile, isVideoEl, loadVideoEl, releaseVideoEl, videoPainted, isDark, videoToken, videoTokenOf, enablePreviewAudio, suspendPreviewAudio, resumePreviewAudio, setPreviewAudioActive,
  videosIn, rewindVideos, playVideos, pauseVideos, longestDuration, videoFrame,
} from '../utils/videoSource';
import { closeOnLeave } from '../utils/videoClose';
/* IG 預覽跟經典拼圖共用同一顆元件 —— 同一份程式碼，兩邊不可能有差 */
import { IgPreview } from './IgPreview';
import { DEFAULT_GEO, GeoParams, composeCanvas, isGeoIdentity, geoFrameCanvas, geoReach } from '../utils/compose';
/* 圖片調整走跟「編輯」「經典拼圖」完全同一條像素管線 —— 同一份程式碼，
   所以濾鏡與調節的效果不可能有差。 */
import { setBlurRebuildListener } from '../utils/blurShapes';
import { PhotoFx, ADJUST_KEYS, applyPhotoFx, auditResidentCollageStage, renderResidentCollagePhoto, supportsSceneColourOnly, warmResidentCollagePhoto, markDirectSource, prebakeColours, coloursBaked, warmColourBakers, releaseColourBakers, releasePhotoFxSurface, releasePhotoFxReadbacks, releaseIdlePhotoFxWork, releasePhotoFxSurfaceOnExit, compactPhotoFxSurface, supportsResidentPhotoEffects, hasPhotoFx, loadLut, getLoadedLut, deferHeavyWork, warmEditorLuts } from '../utils/photoFx';
import {photoPreviewCapacity} from '../utils/photoPreviewResolution';
import {warmPhotoFxSurface,warmPhotoSceneColour,forgetPhotoFxSource,sourceHasAlpha} from '../utils/photoFx';
import { strokeAlphaContour } from '../utils/alphaStroke';
import {videoPoster} from '../utils/videoPoster';
import {canEncodeFrames,encodeCanvasFrames, isPlayableVideo, exportDiag,seekVideosTo, readStaticNativeVideoFrame} from '../utils/frameExactVideo';
import {awaitPhotoIdle, holdPhotoInteraction, isPhotoInteractionBusy} from '../utils/photoInteractionIdle';
import {useSmoothSlider, snapToStep} from '../utils/smoothSlider';
import {warmPhotoEffectsWhenIdle,warmMasksAfterPanelOpens} from '../utils/fxWarmup';
import {warmLowfiLut} from '../utils/lowfiLut';
import {FX_DEFS} from '../utils/glEffects';
import {PhotoSceneColour,supportsSceneColour} from '../utils/photoSceneColour';
import {PhotoAdjustmentBlend,BLEND_ADJUSTMENTS} from '../utils/photoAdjustmentBlend';
import { SaveButton } from './SaveButton';
import { PatternIcon, patternIconUrl } from './PatternIcon';
import { PanelWarmup } from './PanelWarmup';
import { PATTERN_ORDER } from '../utils/pickerOrder';
import { isBlurShape, blurShapeDefault } from '../utils/blurShapes';
import { ExportActionLift } from './ExportActionLift';
import type { RequestExit } from '../types';

import { pushHistory as pushHistoryEntry } from '../utils/history';
import { randomHoles } from '../utils/collageHoleGen';
import { markSourceDirtyRect } from '../utils/lutGpu';
import { switchLayout, occupancySlider, occupancyFromSlider, occupancyLabel, CANVAS_RATIO_BUTTONS, ratioButtonActive, nextCanvasRatio, customMaskTransform, placeBasePhoto, pickPattern, rotateAllHoles } from '../utils/collageActions';
import { AROUND, FULL, type CanvasRatio, CANVAS_RATIO_VALUES, isCanvasRatio, canvasRatioValue, cropSizeToRatio, aroundK, aroundB, maskDims, layoutGeometry, collageSizeOf, creativePreviewFit, resolveMaskPhotoTransform } from '../utils/collageGeometry';
export { creativePreviewFit, resolveMaskPhotoTransform };
import { preferredVideoFrameRate } from '../utils/videoFrameRate';
import { pinnedBytes, pinQA, releasePinnedPhotos } from '../utils/pinnedPhotos';
import { openTiered, ensureTier, tierOf, forgetTiered } from '../utils/photoTiers';
import { inkSpreads, makeObjectPainter, shapePathCache, shapePathBox, hugsShapeInk, FRAME_BITE, selectionFrameGap, measuredShapeInk, imgShapeRef, imgShapeInkOf, strokeImgShapeOutline, objectSelectionInk, lowResGlowCache, scoreWaveOf, waveSrcCache, motionSpriteCache, waveSrcVer, lowResGlowPathIds, lowResGlowSerial, releaseLowResGlow, lowResShapeGlow, easeOutBack, SPEED_SLOW, SPEED_FAST, durFromSpeed, MoCfg, MO_DEFAULT, moOf, TEXT_PLACEHOLDER } from '../utils/collageObjectPaint';
import { hashId, FLAT, GONE, easeOutCubic, easeInOut, easeOutBounce, LINK_EASES, linkEase, glowIdleAmp, inFrame, inFlipX, idleFrame, composeMo, buildCollageAnim } from '../utils/collageAnim';
import type { MoFrame } from '../utils/collageAnim';
import { makePatternPainter, drawTextShape, LINK_TYPES, linkableType, segDist, linkEdges, GLOW_BASE, hslToHex, GLOW_SWATCHES, nearestGlowSwatch } from '../utils/collagePatternPaint';
import { makeMaskTopPainter } from '../utils/collageMaskTop';
import { renderCollageScene } from '../utils/collageScene';
import { holeSizeOf, holeFullyInsideMask } from '../utils/collageHoles';
import { holeHit, objectAtIn } from '../utils/collageHit';
import { PREVIEW_TIER_CAP, MAX_FINAL_DIM, MAX_EXPORT_PIXELS, EXPORT_MIN_DIM, IG_GAP, IG_EDGE, MAX_VIDEO_SECONDS, MAX_PREVIEW_PIXELS, SUPERSAMPLE, ZOOM_COMP_PIXELS, previewPixelsAt } from '../utils/creativeLimits';
import { glowSpeedToUi, glowSpeedFromUi, GLOW_SPEED_DEFAULT, GLOW_IDLES, GLOW_IDLES_OBJ, DASH_ANIMS, patternBreathSpeedFromUi, speedFromDur, motionTargetCtxOf, sharedUi, sharedFromUi, motionSwitchPatch, startMotion, motionFromUi, motionKindLists, moEnd } from '../utils/creativeMotion';
import { warmedPatternIcons, DEFAULT_MASK_SCALE, lutIds, maskPxFor, type VidScratch, globalSettleMs, TIER_SINGLE_START, TIER_MULTI_START, TIER_OBJECT_START, whenIdle, sameHoles, objKeyOf, creativeSymbolPlacementCache, prepareCreativeSymbolPlacement, symBox, HOLE_GLOW_LEGACY_ON, CREATIVE_DUAL_INNER, creativeShapeColorFor, PARAM_GLYPH_URL, CREATIVE_MASK_DEFAULT, CREATIVE_GLOW_DEFAULT, MASK_SWATCHES, type ColorPickerProps, KOREAN_PRESETS, type CollageToolProps, texFollow, revokeOwnedLater } from '../utils/creativeLogic';
import { ReplayIcon, shapeSlider, ParamGlyph, type ParamItem, ParamStrip, ColorPickerEmbedded, CreativeShapePicker, LiveChrome, TunePrewarm, IdleOnce, CompactSlider, LayoutIcon } from './creativeParts.tsx';
import { lutObjectId, plainTextBox } from './creativeTextMeasure.tsx';
export { IN_KINDS, MASK_SWATCHES, glowSpeedToUi, glowSpeedFromUi, symbolBreathe2SpeedToUi, symbolBreathe2SpeedFromUi, GLOW_SPEED_DEFAULT, GLOW_IDLES, GLOW_IDLES_OBJ, DASH_ANIMS, IDLE_KINDS, speedFromDur, nonGridWaveSpeedToUi, nonGridWaveSpeedFromUi, type MotionTargetCtx, motionTargetCtxOf, PATTERN_MO_DEFAULT, motionPickPatch, motionDefaultUi, sharedUi, sharedFromUi, motionSwitchPatch, startMotion, motionUi, motionFromUi, motionKindLists } from '../utils/creativeLogic';
export { LINK_EASES, linkEase } from '../utils/collageAnim';
export type { MoFrame } from '../utils/collageAnim';
// 原本在這個檔、別的地方也在用的：照舊從這裡匯出
export { shapePathBox, hugsShapeInk, selectionFrameGap, durFromSpeed, MO_DEFAULT, moOf };
export type { MoCfg };

/* 若使用者極快進頁、恰好在字體完成前預算，最終字體就緒時丟掉那批 fallback
   幾何；後續點擊仍會以最終字身重新準備，不會保留錯誤外框。 */
symbolFontReady.then(() => creativeSymbolPlacementCache.clear());

export const CollageTool: React.FC<CollageToolProps> = ({ onHome, onRequestExit, initialFile, initialExtras, initialTemplate, onInitialImportSettled, onImportNew, initialState, histKey, lutList = [], sandbox = false, patternSizes = null, initialPattern = 'star', onPatternSizeTuned, onMotionChange, tunerMotion = null, simple = false }) => {
  const saveToolDraft: typeof saveToolDraftImpl = (...args) => sandbox ? Promise.resolve(true) : saveToolDraftImpl(...args);
  useKeyboardRecovery();
  /* 12/8 專業測試：整個拼圖畫面重新整理（React 重算＋套用）一次多久。拖單張調節時每格 63ms、畫只占 16ms，看剩下的是不是這個 */
  const renderT0 = performance.now();
  useLayoutEffect(() => { const g = globalThis as any; const a = (g.__abaiCollageRender ||= [] as number[]); a.push(performance.now() - renderT0); if (a.length > 400) a.splice(0, 200); });
  const [imageState, setImageState] = useState<any>(null);
  const imageStateRef = useRef<any>(null);
  imageStateRef.current = imageState;
  /* 底是影片時，它自己的濾鏡／調節／特效／構圖，以及給面板卡片用的第一格縮圖。
     刻意**不**放進 imageState：imageState 換一個物件就等於「換了一張底」——
     圖案會重灑、上一步紀錄會被清空。記著是哪一段影片（img），換底之後舊的自動不算。 */
  const [baseVidEdit, setBaseVidEdit] = useState<{ img: any; fx?: PhotoFx; geo?: GeoParams }>({ img: null });
  const [baseVidPoster, setBaseVidPoster] = useState<{ img: any; poster: string; src: string } | null>(null);
  const bvEdit = imageState?.vid && baseVidEdit.img === imageState.img ? baseVidEdit : null;
  const bvEditRef = useRef(bvEdit);
  bvEditRef.current = bvEdit;
  /** 底是影片、裁切改了比例時，鋪進原本框形的那一張（主畫布／匯出各一張） */
  const baseVidCoverRef = useRef<Record<string, { cv: HTMLCanvasElement }>>({});
  const [photoRegion, setPhotoRegion] = useState<PhotoRegion | null>(null);
  /** 「全部照片」那一格的色彩表在背景烤：只畫最新那一次 */
  const allBakeSeq = useRef(0);
  /* 簡易拼圖：開起來閒下來之後，先把背景烤色彩表的執行緒跑熱 */
  useEffect(() => () => shrinkSeamShared(), []);   // 12/15：離開工具時共用無縫 GPU 畫布縮回（不然一直佔 15MB）
  useEffect(() => { if (!simple) return; const t = window.setTimeout(() => { try { warmColourBakers(); } catch { /* 預熱失敗不影響使用 */ } }, 1500); return () => { window.clearTimeout(t); releaseColourBakers(); }; }, [simple]);
  const photoRegionRef = useRef(photoRegion);
  const committedRegionRef=useRef(photoRegion);
  if(committedRegionRef.current!==photoRegion){photoRegionRef.current=photoRegion;committedRegionRef.current=photoRegion;}
  const regionPaintRef=useRef<()=>void>(()=>{});
  const regionPaintRaf=useRef(0);
  useEffect(()=>()=>{if(regionPaintRaf.current)cancelAnimationFrame(regionPaintRaf.current);},[]);
  const decodedRegionPhotos = useRef(new Map<string, HTMLImageElement>());
  const regionDrawables=useRef(new Map<string,ImageBitmap>());
  const [layout, setLayout] = useState(initialTemplate ? FULL : 'mask-bottom');
  useEffect(()=>{
    let cancelled=false;const sources=new Set(photoRegion?.photos.map(p=>p.src).filter(Boolean));
    for(const [src,bitmap] of regionDrawables.current)if(!sources.has(src)){bitmap.close();regionDrawables.current.delete(src);}
    // 一般格子的繪製本來就留著原本的 GPU 貼圖。原生 ImageBitmap 會把每張解碼好的照片再複製一份，
    // 只有周圍版面的 CPU 備援才用得到，換照片或縮放格子都不需要
    const needsPinnedBitmap=layout===AROUND;
    if(!needsPinnedBitmap){for(const bitmap of regionDrawables.current.values())bitmap.close();regionDrawables.current.clear();}
    void(async()=>{for(const src of needsPinnedBitmap?sources:[]){
      if(regionDrawables.current.has(src))continue;
      await awaitPhotoIdle();if(cancelled)return;
      const img=decodedRegionPhotos.current.get(src);if(!img||typeof createImageBitmap!=='function')continue;
      let bitmap:ImageBitmap|null=null,surface:HTMLCanvasElement|null=null;
      try{bitmap=await createImageBitmap(img);
        await awaitPhotoIdle();if(cancelled)return;
        surface=document.createElement('canvas');surface.width=bitmap.width;surface.height=bitmap.height;
        const g=get2dWide(surface)!;g.drawImage(bitmap,0,0);
        // 延後的解碼／上傳趁閒置時做完，不要拖到第一次畫幾何。只讀一個像素，不會重新取樣原圖
        g.getImageData(0,0,1,1);bitmap.close();bitmap=null;
        const drawable=await createImageBitmap(surface);surface.width=surface.height=1;
        if(cancelled){drawable.close();return;}
        regionDrawables.current.set(src,drawable);
      }catch{/* Keep the decoded image on browsers without bitmap support. */}
      finally{bitmap?.close();if(surface)surface.width=surface.height=1;}
    }
    await awaitPhotoIdle();if(cancelled)return;
    const region=photoRegionRef.current;
    // 長按換照片用的縮圖在第一次按住前就準備好
    if(region&&region.photos.length>1)for(const p of region.photos){const img=p.src&&decodedRegionPhotos.current.get(p.src);if(img?.naturalWidth)swapThumb(p.src,img,Math.round(80*window.devicePixelRatio));}
    // 只有無縫區域會用到這張 GPU 畫布；每種多圖版面都預熱的話，每張原圖都會一直佔著 GPU
    if(region&&region.photos.length>1&&region.seamless){
      const decoded=new Map(decodedRegionPhotos.current);
      try{creativeSeam.current??=new CreativeSeamless();creativeSeam.current.warm(region,decoded);}catch{}
    }
    })();
    return ()=>{cancelled=true;};
  },[photoRegion?.photos.map(p=>p.src).join('|'),imageState,layout,!!photoRegion?.seamless]);
  useEffect(()=>()=>{for(const bitmap of regionDrawables.current.values())bitmap.close();regionDrawables.current.clear();releasePinnedPhotos();},[]);
  const creativeSeam = useRef<CreativeSeamless|null>(null);
  useEffect(()=>()=>creativeSeam.current?.dispose(),[]);
  const [photoLayoutOpen, setPhotoLayoutOpen] = useState(false);
  /** 從「更多圖片排版」直接切到別的分頁：工具欄高度這一次不做動畫（見 footer 的 transition） */
  const footerSnapRef = useRef(false);
  const [selectedRegionPhoto, setSelectedRegionPhoto] = useState<number | null>(null);
  const selectedRegionPhotoRef = useRef<number | null>(null);
  selectedRegionPhotoRef.current = selectedRegionPhoto;
  const regionUploadRef = useRef<HTMLInputElement>(null);
  const regionUploadIndex = useRef(0);
  const photoImportEpoch = useRef(0);
  const photoRegionEpoch = useRef(0);
  const loadRegion = async (region: PhotoRegion) => {
    await Promise.all([...region.photos,...(region.overflowPhotos||[])].map(photo => {
      if (!photo.src || decodedRegionPhotos.current.has(photo.src)) return Promise.resolve();
      // 只做成品用得到的解析度（見 utils/photoTiers）；之後需要更清楚時會自動換上
      return openTiered(photo.src, '', region.photos.length > 1 ? TIER_MULTI_START : TIER_SINGLE_START)
        .then(t => { decodedRegionPhotos.current.set(photo.src, t.img); });
    }));
    return {...region,multi:region.multi ?? region.photos.length>1};
  };
  const [maskScale, setMaskScale] = useState(DEFAULT_MASK_SCALE);
  const liveMaskScale=useRef<number|null>(null);
  /** 切換比例的途中：現在這一格的比例（寬÷高）；這時 liveMaskScale 也有值（＝現在的佔比），走跟拖佔比同一條即時畫法 */
  const liveRatio=useRef<number|null>(null);
  /** 拖佔比時，選中物件的框／控制點／工具列要每一格跟著重算（畫布本身不經過 React）。
      只通知那兩塊（LiveChrome）自己重畫，整個工具不重新整理 —— 不然拖滑桿會掉一半格數。 */
  const occupancyBus=useRef(new Set<()=>void>());
  /** 只有手指正按在「無縫／佔比」滑桿上才是 true：這時 GPU 那層直接疊在畫布下顯示（見 CreativeSeamless.present）。 */
  const seamLiveRef=useRef(false);
  const seamPendingAmount=useRef(0),seamAmountRaf=useRef(0);
  /* 無縫滑桿停在 0（無縫關著）時預熱 GPU 那張畫布：把每張原圖先傳上 GPU、著色器先編好，
     從 0 拉開的第一格才不必當場做（12MP 的原圖一張要上傳好幾百毫秒，就是「從 0 開始拖會卡」）。
     只在滑桿出現在畫面上時做；照片換成更清楚的那一張（swapTier）之後也要重做 —— 貼圖認的是圖片物件，
     換了一張就對不上，第一格又會重新上傳。 */
  const seamSliderShown=useRef(false);
  const warmSeamNow=()=>{
    const region=photoRegionRef.current;if(!region||region.photos.length<2||region.seamless)return;
    try{creativeSeam.current??=new CreativeSeamless();creativeSeam.current.warm(region,new Map(decodedRegionPhotos.current));}catch{/* 預熱失敗就照原本第一格再做 */}
  };
  const warmSeamIdle=()=>{
    if(!seamSliderShown.current)return;
    const ric=(window as any).requestIdleCallback as ((f:()=>void,o?:any)=>number)|undefined;
    if(ric)ric(warmSeamNow,{timeout:1500});else window.setTimeout(warmSeamNow,300);
  };
  const maskScaleValue=useRef(maskScale);maskScaleValue.current=maskScale;
  const occupancyFrame=useRef(0);
  useEffect(()=>()=>cancelAnimationFrame(occupancyFrame.current),[]);
  const [canvasRatio, setCanvasRatio] = useState<CanvasRatio>(initialTemplate?.ratio ?? '1:1');
  /** 切換比例的途中：按鈕先亮在要去的那個 */
  const [ratioPick, setRatioPick] = useState<CanvasRatio|null>(null);
  const [canvasRatioBeforeFull, setCanvasRatioBeforeFull] = useState<CanvasRatio|null>(null);
  const [holeType, setHoleType] = useState(initialPattern); 
  const [customText, setCustomText] = useState('Abai'); 
  // 開場的圖案也照每個圖案自己的起始大小（不能固定 25，不然星星切走再切回來就變成 35）
  const [holeSize, setHoleSize] = useState(() => patternDefaultSize(initialPattern, patternSizes)); 
  const [sizeJitter, setSizeJitter] = useState(0); 
  const [holeAngle, setHoleAngle] = useState(0);
  /* 連線：每個圖案拉一條極細的線到最近的鄰居。只有前六種圖案支援。
     線跟圖案走同一條路 —— 在遮罩上是挖穿的，在圖片上是遮罩色的實心線。 */
  /** 'none' 沒有線｜'solid' 連線｜'dash' 虛線。兩種線本來就是同一件事，
      只差線型，所以做成一個三態 —— 也就不可能同時打開。 */
  const [linkMode, setLinkMode] = useState<'none' | 'solid' | 'dash'>('none');
  /* 連線的顏色。null＝維持原本的樣子（在圖片上是遮罩色的實心線、
     在遮罩上是挖穿的）；指定顏色之後兩側都用那個顏色畫。 */
  const [linkColor, setLinkColor] = useState<string | null>(null);
  const linkSupported = linkableType(holeType);
  /* 動態播放中的那一格。不是 state —— 每一格都在動，走 ref 讓 renderToCanvas
     直接讀，才不會每一格都觸發一次 React 重繪。null 代表「不在播動態」。 */
  const animRef = useRef<{
    hole: (h: any, i: number) => MoFrame & { fx: number };
    /** 第 ia 顆與第 ib 顆之間那條線畫到幾成（0～1）。兩端都冒出來之後才會開始 */
    link: (ia: number, ib: number) => number;
    /** 發光在這一格的亮度倍率（0～1），只受發光自己那組常駐動畫影響 */
    glow: (h: any) => number;
    /** 同上，但這是「線」用的（故障那款線比較收斂） */
    glowLink: (h: any) => number;
    /** 圖片／文字物件的發光亮度 */
    glowObj: (o: any) => number;
    obj: (o: any, i: number) => MoFrame & { fx: number };
  } | null>(null);
  const [holeCount, setHoleCount] = useState(15);
  /* 圖案數量：滿版自己記一份（預設 0），其他排版共用另一份（預設 15）。
     切到滿版時換成滿版那份，離開滿版時換回其他排版那份；其他排版之間互切不動。 */
  const fullCountRef = useRef(0);
  const otherCountRef = useRef(15);
  /** 滿版本身沒有遮罩圖案，但數量欄不能被重設成 0；離開滿版時精準還原。 */
  const [holes, setHoles] = useState<any[]>([]); 
  /* 浮動物件：疊在拼圖最上層的圖片與文字。
     跟「挖洞」完全分開 —— 洞是把遮罩打穿，這些是貼上去的圖層。
     座標一律用「輸出畫布」的座標系（跟遮罩同一套），縮放時再乘上倍率。 */
  const [objects, setObjects] = useState<any[]>([]);
  const objectsRef = useRef<any[]>([]);
  const maskSliderLive=useRef<{id:string;patch:any}|null>(null);
  /** 貼圖調整面板開著時，閒置時就先把「這個貼圖底下的畫面」快取好（見 tuningId）：
      第一次按滑桿那一格就不用現場重畫整個場景 */
  const tunePrewarmId=useRef<string|null>(null);
  /** 預熱那一次重畫：不走靜止時的圖塊捷徑，跟拖滑桿時走同一條路，才會把快取建起來 */
  const tunePrewarmPass=useRef(false);
  // 正在拖的遮罩滑桿從 ref 畫，保留它的即時值
  objectsRef.current = maskSliderLive.current ? objects.map(o => o.id === maskSliderLive.current!.id ? { ...o, ...maskSliderLive.current!.patch } : o) : objects;
  const [selectedObj, setSelectedObj] = useState<string | null>(null);
  /** 最初匯入的底圖不是「新增圖片」物件；它有自己獨立、只負責構圖的選取狀態。 */
  const [baseSelected, setBaseSelected] = useState(false);
  /* 創意拼圖：底圖區「整張選中」——編輯頁第一次點底圖區先選中全部照片（濾鏡／調節／特效一次套在每一張上，
     寫在整張上面那一層 globalFx，跟簡易拼圖的「全部照片」同一套）；整張選中時再點某一張才是單張編輯 */
  const [regionAll, setRegionAllState] = useState(false);
  const regionAllRef = useRef(false);
  const setRegionAll = (v: boolean) => { regionAllRef.current = v; setRegionAllState(v); };
  const baseSelectedRef = useRef(false);
  baseSelectedRef.current = baseSelected;
  const [maskSelected, setMaskSelected] = useState(false);
  const maskSelectedRef = useRef(false);
  maskSelectedRef.current = maskSelected;
  const baseDragRef = useRef<any>(null);
  const basePinchRef = useRef<any>(null);
  /* 動畫目標提示：切換目標時只短暫畫虛線框，不改動正式選取狀態。 */
  const motionTargetFlashRef = useRef<{ id: string; started: number; duration: number } | null>(null);
  const [motionTargetFlashSeq, setMotionTargetFlashSeq] = useState(0);
  const selectedObjRef = useRef<string | null>(null);
  selectedObjRef.current = selectedObj;
  const objDragRef = useRef<any>(null);
  const [objDragging, setObjDragging] = useState(false);
  const objDraggingRef = useRef(false);
  /* 鬆手後先不畫選取框：畫布的最後一張是下一格 requestAnimationFrame 才重畫的
     （手勢中畫的是快速版，圖片用的是小張的），框若在這之前就出來，
     會有一兩格對不上（底下露縫）。等 renderCanvas 真的畫完，同一格再把框放出來。 */
  const chromeHoldRef = useRef(false);
  const chromeHoldTimer = useRef<number | null>(null);
  const [objStretching, setObjStretching] = useState(false);
  const objStretchRef = useRef<any>(null);
  /* ── 形狀的第二段選取 ────────────────────────────────────────────
     選中圖片之後**再點一次圖片**，才進到「選中形狀」：
       · 選取框改成沿著形狀描一圈，方框收起來
       · 在圖案裡面拖曳 ＝ 調整圖片在形狀裡的位置
       · 兩指捏 ＝ 調整圖片在形狀裡的大小
       · 點到形狀外面就退回「只選中圖片」
     單純選中圖片（第一段）時不能調位置，跟一般物件一樣是搬移。
     ref 是給指標事件那幾支用的 —— 它們不會跟著 state 重新綁定。 */
  const [shapeSel, setShapeSel] = useState<string | null>(null);
  const shapeSelRef = useRef<string | null>(null);
  /** 剛剛因為「手指按在形狀外面」而退掉的那一顆。第二根手指跟上時要復原。 */
  const shapeSelUndoRef = useRef<string | null>(null);
  /** 這一下的按壓是不是「剛從選中形狀退回選中圖片」——是的話就不要再取消選取 */
  const justLeftShapeRef = useRef(false);
  useEffect(() => { shapeSelRef.current = shapeSel; }, [shapeSel]);
  // 取消選取、或換選別的物件 → 形狀選取一起收掉
  useEffect(() => { if (shapeSel && shapeSel !== selectedObj) setShapeSel(null); }, [selectedObj, shapeSel]);
  /** 這一點是不是落在某顆圖片的形狀裡面（物件座標→形狀命中判斷） */
  const hitShapeOf = (o: any, px: number, py: number) => {
    if (!o || !o.img || !isImgShaped(o.imgShape)) return false;
    const r0 = ((o.rot || 0) * Math.PI) / 180;
    const ax = px - (o.x + o.w / 2), ay = py - (o.y + o.h / 2);
    const ux = ax * Math.cos(-r0) - ay * Math.sin(-r0) + o.w / 2;
    const uy = ax * Math.sin(-r0) + ay * Math.cos(-r0) + o.h / 2;
    const R = imgShapeRef(o);
    return isPointInImgShape(o.imgShape, R.w, R.h, ux * R.w / Math.max(1e-6, o.w), uy * R.h / Math.max(1e-6, o.h));
  };
  const objPinchRef = useRef<any>(null);
  /* 每個圖片物件跑完管線之後的成品，快取起來 —— 參數沒變就不重跑。
     key 是「物件 id + 參數指紋」，所以只有動到的那一張會重算。 */
  const objFxCache = useRef<Map<string, { key: string; cv: HTMLCanvasElement }>>(new Map());
  const regionFxSurfaces = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const regionPreviewCaps=useRef(new Map<string,number>());
  const regionStaticSnapshot=useRef<{cv:HTMLCanvasElement}|null>(null);
  const regionPhotoEditingRef=useRef(false);
  const isLargeNativePhotoRegion = () => {
    const photos = photoRegionRef.current?.photos ?? [];
    return isNative() && photos.length > 1 &&
      photos.reduce((pixels, photo) => pixels + (photo.width || 0) * (photo.height || 0), 0) >= 24_000_000;
  };
  const imageExportInProgress = useRef(false);
  useEffect(()=>{
    const keys=new Set(photoRegion?.photos.map((p,i)=>`region-fx-${i}@${p.src}`)||[]);
    for(const [key,cv] of regionFxSurfaces.current)if(!keys.has(key)){releasePhotoFxSurface(cv);cv.width=cv.height=1;regionFxSurfaces.current.delete(key);objFxCache.current.delete(key);regionPreviewCaps.current.delete(key);}
  },[photoRegion]);
  const regionBlendTool=useRef('');
  const regionBlend=useRef<PhotoAdjustmentBlend|null>(null);
  const regionWarmStage=useRef<{index:number;canvas:HTMLCanvasElement}|null>(null);
  const regionSceneKey=useRef('');
  const regionGpuSceneKey=useRef('');
  const sceneSourceTokens=useRef(new Map<string,number>());
  const sceneTokenCounter=useRef(0);
  const compactSceneValue=(_key:string,value:any)=>{
    if(typeof value==='string'&&(value.startsWith('data:')||value.startsWith('blob:'))){
      const map=sceneSourceTokens.current;
      if(!map.has(value)){if(map.size>=64)map.delete(map.keys().next().value!);map.set(value,++sceneTokenCounter.current);}
      return `source:${map.get(value)}`;
    }return value;
  };
  const regionColour=useRef<PhotoSceneColour|null>(null);
  const baseEditingWas=useRef(false),baseEditGate=useRef(true);
  /* 調色用的背景執行緒一導入照片就先開、先預熱（在背景跑，不佔畫面）：等第一次調整才開的話，
     第一下拖滑桿就排在預熱後面、而且烤色表的程式還沒熱，頭幾秒預覽一格一格的 */
  useEffect(()=>{if(!imageState||isVideoEl(imageState.img))return;const id=window.setTimeout(()=>{if(leavingRef.current||imageExportInProgress.current)return;
    regionColour.current??=new PhotoSceneColour();regionColour.current.onReady=()=>regionPaintRef.current();},1200);return()=>clearTimeout(id);},[imageState]);
  const regionColourActive=useRef(false);
  const regionSpatialActive=useRef(false);
  /* 圖片物件拖效果滑桿：場景先拍兩張（這顆物件換成全黑／全白），之後每一格只在 GPU 上把
     「黑＋(白−黑)×照片」合成出來直接顯示 —— 跟底圖照片同一招。不這樣做的話每一格都要把 GPU 算好的
     照片複製回 2D（iPhone 上是一次整張讀回）再把整個拼圖重畫一次。 */
  const objWarmStage=useRef<{id:string;canvas:HTMLCanvasElement}|null>(null);
  const objCompositeBaseRef=useRef('');
  const objCompositePrewarm=useRef<string|null>(null);
  /** GPU 合成的那張蓋在主畫布正上方：主畫布放大後只畫看得到的那一塊（以百分比定位），
   *  所以照抄它的位置與大小，不能假設它鋪滿外框。 */
  const placeOverMain=(shown:HTMLCanvasElement,main:HTMLCanvasElement)=>{
    const m=main.style,abs=m.position==='absolute';
    shown.style.cssText=`position:absolute;left:${abs?m.left:'0px'};top:${abs?m.top:'0px'};width:${abs?m.width:'100%'};height:${abs?m.height:'100%'};z-index:2;pointer-events:none`;
  };
  const objPlacement=useRef<{inv:DOMMatrix;ew:number;eh:number}|null>(null);
  const objComposite=useRef<{id:string;key:string;scale:number;scene:FxScene;shown?:HTMLCanvasElement}|null>(null);
  const sceneColourWarmKey=useRef('');
  const regionPreflight=useRef(false);
  const regionSelectionFeedbackPending=useRef(false);
  const regionPrimedSource=useRef('');
  const regionPlacements=useRef<FxPlacement[]|null>(null);
  const regionSpatialInput=useRef<HTMLCanvasElement|null>(null);
  const regionSpatial=useRef<{key:string;scale:number;scene:FxScene;input:HTMLCanvasElement;shown?:HTMLCanvasElement}|null>(null);
  const releaseRegionPresentation = () => {
    regionColour.current?.dispose();
    regionColour.current = null;
    const spatial = regionSpatial.current;
    spatial?.shown?.remove();
    for (const canvas of [spatial?.shown, spatial?.scene.black, spatial?.scene.white]) {
      if (canvas) canvas.width = canvas.height = 1;
    }
    const input = regionSpatialInput.current;
    if (input) {
      releasePhotoFxSurface(input);
      input.width = input.height = 1;
    }
    regionSpatialInput.current = null;
    regionSpatial.current = null;
    regionPrimedSource.current = '';
    sceneColourWarmKey.current = '';
  };
  useEffect(() => () => releaseRegionPresentation(), []);
  const regionSceneStamp=useRef<{key:string;renderer:any;scale:number;source:CanvasImageSource;w:number;h:number;sceneW:number;sceneH:number}|null>(null);
  regionBlend.current??=new PhotoAdjustmentBlend(()=>{
    // 預熱快取不改變看到的結果。這裡重畫整張拼圖，只會在第一次拖動前多排一堆 GPU 工作
    if(import.meta.env.DEV&&canvasRef.current)canvasRef.current.dataset.regionBlendReady=String(regionBlend.current?.isReady);
  });
  useEffect(()=>()=>regionBlend.current?.clear(),[]);
  /** 每顆物件上一次的「效果參數指紋 / 算完的時間 / 花了多久」——
      用來判斷「這顆的參數是不是正在被連續改動」（也就是手指還在滑桿上）。 */
  const fxLiveRef = useRef<Map<string, { key: string; at: number; liveUntil: number }>>(new Map());
  /** 手一停就補一張完整尺寸的 */
  const fxSettleRef = useRef<number | null>(null);
  /** 影片物件固定用的那幾張離屏畫布（每顆一組，不重複配置） */
  const vidScratchRef = useRef<Map<string, VidScratch>>(new Map());
  /** 圖片物件 GPU 效果的 2D 成品，以及目前還留著 GPU 管線的物件 */
  const objFxSnapRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const objFxPaintFrame = useRef(0);
  const objGpuIdsRef = useRef<Set<string>>(new Set());
  const releaseObjGpu = (id: string) => {
    if (!objGpuIdsRef.current.delete(id)) return;
    const base = vidScratchRef.current.get(id)?.base;
    if (base) releasePhotoFxSurface(base);
  };
  /** 這次工作階段讀進來過的每一段影片 —— 離開時要一段不漏地收掉。
      只看「現在還在畫面上的」是不夠的：刪掉的物件被上一步救得回來，
      所以它的 <video> 一直留著，那一段也要有人負責收。 */
  const bornVidsRef = useRef<Set<HTMLVideoElement>>(new Set());
  /* 圖片編輯面板拿到的那顆物件。影片要把 src 換成第一格的縮圖（卡片牆是拿
     src 去重畫的，影片的網址畫不出東西）——但**不能每次 render 都生一顆新的**：
     卡片牆看的是這顆物件的身分，身分一直換就等於整面卡片一直重做。
     同一顆物件就回同一份。 */
  const panelImgRef = useRef<{ from: any; out: any } | null>(null);
  /** 底是影片時給編輯面板的那顆「物件」（同一個 imageState 回同一顆，面板才不會每次 render 都重來） */
  const baseVideoSelRef = useRef<{ from: any; out: any } | null>(null);
  const baseVideoSel = (st: any, edit: any, poster: any) => {
    const from = [st, edit, poster];
    const prev = baseVideoSelRef.current?.from;
    if (prev && prev[0] === st && prev[1] === edit && prev[2] === poster) return baseVideoSelRef.current!.out;
    const pv = poster && poster.img === st.img ? poster : null;
    const out = { id: 'base-video', type: 'image', img: st.img, src: pv?.src || '', vid: true, poster: pv?.poster, fx: edit?.fx, geo: edit?.geo };
    baseVideoSelRef.current = { from, out };
    return out;
  };
  const panelImgOf = (o: any) => {
    if (!o || !o.vid || !o.poster) return o;
    if (panelImgRef.current && panelImgRef.current.from === o) return panelImgRef.current.out;
    const out = { ...o, src: o.poster };
    panelImgRef.current = { from: o, out };
    return out;
  };
  const [fxTick, setFxTick] = useState(0);
  /**
   * onScreenPx：這一顆在**畫布上實際佔幾個像素**（呼叫端算好傳進來）。
   *
   * 影片是一秒幾十次地重跑整條效果管線，處理的像素多一個就多一分成本。
   * 一段 1080p 的影片顯示在 268px 寬的框裡，卻照 1600px 去跑濾鏡 ——
   * 那是 36 倍用不到的像素。這裡把工作尺寸夾到「畫面上真的看得到的大小」
   * （再多給 15% 的餘裕，縮放、抗鋸齒都還夠用）。
   * 匯出走的是另一條路（isMain 為 false、倍率是匯出倍率），
   * 算出來的 onScreenPx 本來就是全解析度，所以一個像素都不會少。
   */
  const capGrowPending=useRef(false);
  const zoomCheckRef=useRef<()=>boolean>(()=>false);
  /* 縮放手勢結束：中途被擋下來的解析度升級，現在補畫一次 */
  const flushCapGrow=()=>{if(!capGrowPending.current)return;capGrowPending.current=false;window.setTimeout(()=>{if(!zoomCheckRef.current())regionPaintRef.current?.();},60);};
  const regionEffectCapacity=(photo:any,index:number,w:number,h:number,onScreenPx:number)=>{
    const transform=latestImageTransform.current,sourceSize=Math.max(w,h);
    const cell=photoRegionRef.current&&regionRects(photoRegionRef.current,Math.abs(transform.w),Math.abs(transform.h))[index];
    const scale=onScreenPx/Math.max(1,Math.abs(transform.w),Math.abs(transform.h));
    let required=onScreenPx;
    /* 裁切座標是照片的「邏輯尺寸」（原圖尺寸，見 utils/photoTiers）；需要的細節也照原圖算，
       最後才夾到手上這張的大小 */
    if(cell){const dw=Math.abs(transform.w)*cell.w,dh=Math.abs(transform.h)*cell.h,crop=photoCrop(photo,dw,dh),logical=Math.max(photo.width||w,photo.height||h);
      required=Math.min(sourceSize,logical*Math.max(dw*scale/Math.max(1,crop.sw),dh*scale/Math.max(1,crop.sh)));}
    /* 畫布本身多給了 SUPERSAMPLE 倍（給圖形邊緣抗鋸齒用的），照片不需要：照片的特效只要
       跟螢幕實際的裝置像素一樣細就好。如果照著畫布算，照片在格子裡放大或畫面放大時，
       特效要在多 3 倍的像素上算 —— 那就是「圖片放很大時拖滑桿很卡」。 */
    /* 但不能比畫布本身粗：沒調過的照片是用畫布的解析度直接畫原圖，調過的這張如果用比較小的特效圖去畫，
       一按滑桿／點濾鏡畫面就換成比較糊的版本（看起來像照片「動了一下、變模糊」）。所以特效圖照畫布本身的解析度算（不再除 SUPERSAMPLE），最大就是手上這張原圖的大小 */
    const id=`region-fx-${index}@${photo.src}`;
    /* 特效的工作尺寸＝畫面上實際需要的 1.5 倍（至少 1024）：多留的那一截讓雙指縮放時不必一直重算；
       放得比這更大時照樣會長上去（容量只增不減，存檔另外用成品需要的解析度算）。
       不設 2048 的下限 —— 6 格排版裡一格在畫面上才 500 多像素，每張編輯過的照片
       光暫存就多佔十幾 MB，反覆編輯幾張照片之後 iPhone 會因為記憶體不夠把網頁關掉 */
    /* 不再多留 1.5 倍：畫布本身已是螢幕的 SUPERSAMPLE 倍，再乘 1.5 面積就是 2.25 倍，
       連按特效、三張 RAW 時網頁畫布衝到 300MB 以上被 iOS 關掉。放大時照樣會長上去 */
    const prevCap=regionPreviewCaps.current.get(id)||0;
    /* 雙指／滾輪縮放中：已經有一份就先沿用，不在手勢中途長解析度。長一級＝每張編輯過的照片都要在更大的尺寸上
       整張重算特效，縮放就一頓一頓（「編輯過才會卡」）。手放開後補畫一次（見 capGrowPending），再換成更清楚的那一級 */
    if(prevCap>0&&zoomCheckRef.current()){
      if(photoPreviewCapacity(required,prevCap,sourceSize,1024)>prevCap)capGrowPending.current=true;
      return prevCap;
    }
    const cap=photoPreviewCapacity(required,prevCap,sourceSize,1024);
    regionPreviewCaps.current.set(id,cap);return cap;
  };
  /** 存檔＋無縫時複製出來的 2D 版特效結果（見 regionForPaint）：存完一起放掉 */
  const exportFlats = useRef<HTMLCanvasElement[]>([]);
  /** 預覽用的（同上）：每張照片一份，特效沒變就沿用 */
  const seamFlats = useRef(new Map<string, { rev: string; canvas: HTMLCanvasElement }>());
  const releaseRegionPreviewFx = () => {
    for (const [key, surface] of regionFxSurfaces.current) {
      releasePhotoFxSurface(surface);
      surface.width = surface.height = 1;
      objFxCache.current.delete(key);
    }
    regionFxSurfaces.current.clear();
    for (const [key, entry] of objFxCache.current) {
      if (!key.startsWith('region-fx-')) continue;
      entry.cv.width = entry.cv.height = 1;
      objFxCache.current.delete(key);
    }
    if (regionStaticSnapshot.current) regionStaticSnapshot.current.cv.width = regionStaticSnapshot.current.cv.height = 1;
    regionStaticSnapshot.current = null;
    for (const entry of seamFlats.current.values()) entry.canvas.width = entry.canvas.height = 1;
    seamFlats.current.clear();
  };
  useEffect(() => () => releaseRegionPreviewFx(), []);
  /** 存檔用的特效像素只用一次，存完就放掉 */
  const releaseExportFx = () => {
    for (const c of exportFlats.current) c.width = c.height = 0;
    exportFlats.current = [];
    for (const [key, entry] of objFxCache.current) if (key.startsWith('export-')) {
      if (entry.cv instanceof HTMLCanvasElement) entry.cv.width = entry.cv.height = 1;
      objFxCache.current.delete(key);
    }
  };
  const maskScratchRef = useRef<HTMLCanvasElement | null>(null);
  const objFlatRef = useRef<{ id: string; key: string; src: any; cv: HTMLCanvasElement; ready: boolean } | null>(null);
  const fxCanvasOf = useCallback((o: any, isMain = false, onScreenPx = 0, prepareNative = false): CanvasImageSource | null => {
    if (!o.img) return null;
    const warm=regionWarmStage.current;
    if(warm&&o.id?.startsWith(`region-fx-${warm.index}@`))return warm.canvas;
    const shape = {
      r: o.imgRadius || 0, f: o.feather || 0,
      sw: o.imgStrokeWidth || 0, sg: o.imgStrokeGap || 0, sc: o.imgStrokeColor || '#FFFFFF', sd: o.imgStrokeDash || 0,
      g: o.imgGlow || 0, gc: o.imgGlowColor || '#FFFFFF',
      /* 外形（圓形／星型／愛心）與圖片在形狀裡的位移。
         沒選形狀時 k 是 undefined，下面每一段都走原本那條路。 */
      k: o.imgShape as string | undefined, px: o.imgShapeX || 0, py: o.imgShapeY || 0,
      z: o.imgShapeZoom || 1,
    };
    const hasShape = shape.r || shape.f || shape.sw || shape.g || isImgShaped(shape.k);
    let exportCap=0;
    if(!isMain&&o.id?.startsWith('region-fx-')){
      const preview=objFxCache.current.get(o.id);
      /* 存檔時特效剛好算到這一格在成品裡需要的像素（格子大小 × 裁切縮放），最多到原圖；不用固定 2400 的上限，
         那會讓編輯過的照片比沒編輯的還糊 */
      const native=Math.max(o.img.naturalWidth||o.img.width,o.img.naturalHeight||o.img.height);
      const slot=Number(o.id.slice('region-fx-'.length).split('@')[0]),t=latestImageTransform.current;
      const cell=photoRegionRef.current&&regionRects(photoRegionRef.current,Math.abs(t.w),Math.abs(t.h))[slot];
      let required=native;
      if(cell&&onScreenPx>0){const dw=Math.abs(t.w)*cell.w,dh=Math.abs(t.h)*cell.h,crop=photoCrop(o,dw,dh),k=onScreenPx/Math.max(1,Math.abs(t.w),Math.abs(t.h)),logical=Math.max(o.width||native,o.height||native);
        required=Math.min(native,Math.ceil(logical*Math.max(dw*k/Math.max(1,crop.sw),dh*k/Math.max(1,crop.sh))));}
      exportCap=required;
      if(!hasShape&&preview?.key.startsWith(JSON.stringify([o.fx,shape])+'|')&&Math.max(preview.cv.width,preview.cv.height)>=required)return preview.cv;
      // 歷史紀錄和存檔不能在手勢進行到一半時，用不同尺寸的結果換掉正在用的照片工作畫布或快取鍵
      o={...o,id:`export-${o.id}`};
    }
    /* 影片裁切過的話，就算沒有效果也沒有形狀，也還是要走下面那條路
       （每一格都要先把構圖套上去）。照片的構圖是烤成一張新圖的，不受影響。 */
    const needGeo = isVideoEl(o.img) && o.geo && !isGeoIdentity(o.geo);
    /* 影片這一格要落成多大：就是它在畫布上實際佔的大小（多給 15% 餘裕）。
       一段 1080p 的影片顯示在 268px 的框裡，沒有任何理由去處理 1920px。 */
    const vidCap = isVideoEl(o.img) && onScreenPx > 0
      ? Math.max(64, Math.ceil(onScreenPx * 1.15 * (isImgShaped(shape.k) ? clampImgZoom(shape.z) : 1))) : 0;
    /* 裁切過的影片：框裡只看得到一部分，整格要照「裁切放大之後」的大小取，不然等於先縮小再放大（1/2 使用者：影片糊） */
    const frameCap = vidCap && needGeo ? Math.ceil(vidCap * geoReach(o.img.videoWidth || 1, o.img.videoHeight || 1, o.geo)) : vidCap;
    /* 什麼都沒套的時候直接用來源本人。影片的「來源本人」是那一格的畫布
       （見 utils/videoSource 的 videoFrame）——**不能**把 <video> 直接交出去，
       那會讓畫布端每一格多付十幾毫秒（那正是導入影片後掉格數的原因）。 */
    if ((!o.fx || !hasPhotoFx(o.fx)) && !hasShape && !needGeo && !(isMain&&o.id?.startsWith('region-fx-')&&regionBlendTool.current)) return videoFrame(o.img, vidCap);

    /* ── 拖圖片調整的滑桿時先用小一號的工作尺寸 ─────────────────────────
       每動一格都要把整張圖重新套一次調整。1600px 的工作尺寸在沒有 GPU 的
       裝置上實測一格 145ms —— 等於六幀才動一次，那就是主人說的「編輯圖片
       特別卡」。

       這裡只在「上一次算得很慢、而且就是剛剛」的時候才降一級：那必然是
       手指還按在滑桿上。手一停（220ms 沒有新的變化）就自動用完整尺寸重算，
       所以**停下來看到的、以及匯出的，都是完整的結果**，只有拖曳過程中的
       那幾格是小一號的。匯出走的是另一張畫布（isMain 為 false），
       永遠不會落到這條路上。 */
    const now = performance.now();
    /* 照片換成更清楚的那一張（見 utils/photoTiers）時，算好的效果要重算：鑰匙帶著來源的尺寸 */
    const baseKey = JSON.stringify([o.fx, shape, isVideoEl(o.img) ? 0 : (o.img.naturalWidth || o.img.width || 0)]);
    let lv = fxLiveRef.current.get(o.id);
    if (!lv) { lv = { key: '', at: 0, liveUntil: 0 }; fxLiveRef.current.set(o.id, lv); }
    /* 「正在連續改動」的判斷有兩個重點：
       ① 一定要看**參數本身有沒有變** —— 只看時間的話，拖物件、取消選取那些
          根本沒改到效果的動作也會被誤判成拖滑桿。
       ② 一旦判定為「拖曳中」，就用一個到期時間撐著，不要每次呼叫重新判斷 ——
          同一格畫面裡 fxCanvasOf 可能被呼叫不只一次，第二次的參數已經跟
          第一次一樣了，逐次判斷會在 640 與 1600 之間來回重算（實測 640 與
          1600 各算了 30 次，等於完全沒省到）。 */
    const regionPhoto = o.id?.startsWith('region-fx-');
    // 第一次變動也要算：從沒套過特效的照片沒有前一個鍵，不算的話第一格滑桿會用滿 1600px 去算
    if (isMain && !regionPhoto && lv.key !== baseKey && (lv.key || hasPhotoFx(o.fx))) lv.liveUntil = now + 300;
    /* 圖片物件的效果現在在 GPU 上算（見下面 gpuSurface），拖曳中直接用正式尺寸與正式取樣：
       拖滑桿時不先算 640 的近似版、停手再補 1600：那樣拖曳中看到的是糊的、放開還會跳一下。
       影片每一格都要重算，仍保留原本的做法。 */
    const objectGpu = isMain && !regionPhoto && !isVideoEl(o.img);
    const live = isMain && !regionPhoto && !objectGpu && lv.liveUntil > now;
    /* 匯出時工作尺寸放寬到 2400：成品現在最少也有 2400px 長邊（見 EXPORT_MIN_DIM），
       圖片物件如果還卡在 1600，畫上去等於被放大過 —— 那一顆就會比旁邊的
       圖形與文字糊。預覽維持 1600（拖曳中 640），手感完全沒動到。 */
    let cap = live ? 640 : (isMain ? 1600 : 2400);
    if (exportCap) cap = exportCap;
    // 底圖預覽要走預覽的路線，不走存檔的。維持一般的完整預覽密度（不用即時的 640 捷徑），
    // 畫面放大時長到畫布實際的像素大小
    if (isMain && regionPhoto) {
      // 照片格各有自己的裁切座標，預覽密度要從這一格算，不是看其他所有照片
      const slot=Number(o.id.slice('region-fx-'.length).split('@')[0]);
      // 用照片實際佔的裝置像素（含裁切縮放），不是整個九宮格區域或原始檔案大小。容量只增不減，
      // 一定大於螢幕實際需要；底圖不走即時 640 的畫質捷徑
      cap=regionEffectCapacity(o,slot,o.img.naturalWidth||o.img.width,o.img.naturalHeight||o.img.height,onScreenPx);
      /* 穩定後的快照只做到螢幕密度（容量會跟著放大長上去）。做成原圖大小的話，一張 1200 萬像素就是約 48MB，
         每張編輯過的照片都留一份，幾張下來 iOS 就會關掉網頁；存檔時特效另外依成品大小重算 */
      if(prepareNative)cap=Math.max(cap,Math.min(1600,Math.max(o.img.naturalWidth||o.img.width,o.img.naturalHeight||o.img.height)));
    }
    /* 只有影片吃這個夾子 —— 圖片的成品是算一次就留著的，多算沒有代價，
       維持原本的尺寸才不會讓任何既有的畫面變糊。 */
    if (vidCap > 0) cap = Math.min(cap, vidCap);
    /* ── 來源是影片的時候 ────────────────────────────────────────────
       參數（濾鏡、形狀、描邊…）從頭到尾不會變，但內容每一格都不一樣 ——
       鑰匙裡不多放一個「現在是第幾格」，畫面就會停在第一幀。
       暫停時 videoToken 不會變，那些快取一樣全部命中，一格都不會白算。 */
    const vTok = isVideoEl(o.img) ? videoToken(o.img) : 0;
    const isVid = vTok !== 0 || isVideoEl(o.img);
    const key = baseKey + '|' + cap + '|lutReady:' + !!getLoadedLut(o.fx?.lut) + (isVid ? '|v' + vTok : '') + (isMain && shape.f && onScreenPx > 0 ? '|m' + maskPxFor(onScreenPx) : '');
    const hit = objFxCache.current.get(o.id);
    // 原圖解析度的結果是固定的，跟畫面上佔多大無關。縮放、佔位變了只是取樣它，不重算特效
    if(hit?.cv instanceof HTMLCanvasElement&&hit.cv.dataset.regionImmutable==='1'
      &&hit.key.startsWith(baseKey+'|')&&hit.key.includes('|lutReady:'+!!getLoadedLut(o.fx?.lut))
      &&Math.max(hit.cv.width,hit.cv.height)>=cap)return hit.cv;
    // 只動幾何的重畫不能準備特效、不能碰 GPU 池（備援的混合準備也要排在這之後）。
    // 鍵裡包含所有會影響像素的參數；選取照片後的裁切、hover、切分頁都不該重建它的特效端點
    if (hit && hit.key === key) return hit.cv;
    /* ── 不對「影片＋形狀」限速到 20fps ────────
       當初加它是因為那條路一格要開三、四張離屏畫布，一秒六十次會把記憶體灌爆。
       現在那幾張都固定重複使用（vidScratchRef），而且工作尺寸夾到了螢幕上
       真正的大小（見上面的 onScreenPx）—— 一格的成本已經跟「不套形狀」同一個
       量級，限速反而變成唯一讓它看起來卡的原因（實測 12fps）。
       跟不上的時候該降的是「整張畫面一秒畫幾格」，那件事由影片那支迴圈的
       自適應保險絲統一負責，不該由單一顆物件自己偷偷少畫。 */

    /* 影片固定用同一組離屏畫布（每顆物件一組）：
         geo  —— 套完構圖（裁切／角度／翻轉）的那一格
         base —— 再套完濾鏡／調節的那張
         cv／off —— 只有套了形狀才會用到的那兩張（見下面）
       尺寸一樣就連 width 都不重設，等於整段完全不配置記憶體。 */
    let scratch: VidScratch | null = null;
    /* 圖片物件在預覽時也固定用這一組：不要每動一下滑桿就開一張新畫布（停手再開一張
       1600px 的），舊的留給垃圾回收 —— iOS 收畫布記憶體很慢，反覆套用、調整特效時
       幾十張堆在記憶體裡，分頁就被系統砍掉重開。匯出（isMain=false）照舊各自一張。 */
    if (isVid || o.id?.startsWith('region-fx-') || isMain) {
      scratch = vidScratchRef.current.get(o.id) || null;
      if (!scratch) {
        scratch = {
          geo: document.createElement('canvas'),
          base: document.createElement('canvas'),
          cv: document.createElement('canvas'),
          off: document.createElement('canvas'),
        };
        vidScratchRef.current.set(o.id, scratch);
      }
    }

    let srcEl: CanvasImageSource = videoFrame(o.img, frameCap);
    let w0 = (srcEl as any).naturalWidth || (srcEl as any).width || o.img.videoWidth;
    let h0 = (srcEl as any).naturalHeight || (srcEl as any).height || o.img.videoHeight;
    /* ── 影片的構圖（裁切／角度／翻轉／縮放）───────────────────────────
       照片是把裁切的結果烤成一張新圖；影片不行 —— 內容每一格都不一樣。
       所以影片改成「把 geo 留在物件上，每一格畫的時候才套」。
       整段就是一次 setTransform ＋ 一次 drawImage（見 utils/compose 的 geoAffine），
       畫布固定重複使用，所以一秒幾十次也不會多配置一個位元組。 */
    if (isVid && scratch && o.geo && !isGeoIdentity(o.geo)) {
      const gc = geoFrameCanvas(srcEl, w0, h0, o.geo, cap, scratch.geo);
      srcEl = gc; w0 = gc.width; h0 = gc.height;
    }
    /* 只有構圖、沒有效果也沒有形狀：套完構圖那一張就是成品了，
       不必再多跑一次 applyPhotoFx（那等於整張再複製一次）。 */
    if (srcEl !== o.img && !hasShape && (!o.fx || !hasPhotoFx(o.fx))) {
      objFxCache.current.set(o.id, { key, cv: srcEl as HTMLCanvasElement });
      return srcEl;
    }
    // 上限 1600：物件在畫面上不會比這更大，再高只是白燒記憶體
    const k = Math.min(1, cap / Math.max(w0, h0));
    const iw = Math.max(1, Math.round(w0 * k)), ih = Math.max(1, Math.round(h0 * k));
    const selectedBase=regionPhoto&&isMain&&o.id?.startsWith(`region-fx-${selectedRegionPhotoRef.current??0}@`);
    const main=canvasRef.current;
    if(selectedBase&&regionBlendTool.current&&!supportsSceneColour(o.fx)&&!supportsResidentPhotoEffects(o.fx)&&!warm&&main&&main.width*main.height<=4_000_000&&!animRef.current&&!isVid&&!objectsRef.current.some(v=>isVideoEl(v.img)||isBackdropMask(v.kind))) {
      const renderer=renderToCanvasRef.current,scale=previewScaleRef.current;
      const stamp=regionSceneStamp.current;
      if(stamp?.key!==regionSceneKey.current||stamp.scale!==scale||stamp.sceneW!==main.width||stamp.sceneH!==main.height)regionBlend.current!.clear();
      regionSceneStamp.current={key:regionSceneKey.current,renderer,scale,source:srcEl,w:iw,h:ih,sceneW:main.width,sceneH:main.height};
      regionBlend.current!.prepare(srcEl,iw,ih,o.fx||{},regionBlendTool.current,(photo,fx)=>{
        const previous=photoRegionRef.current,index=selectedRegionPhotoRef.current??0;
        const capture=document.createElement('canvas');
        if(!previous)return photo;
        try {
          regionWarmStage.current={index,canvas:photo};
          photoRegionRef.current={...previous,photos:previous.photos.map((p,i)=>i===index?{...p,fx}:p)};
          renderer(capture,scale,true);
          return capture;
        }finally{photoRegionRef.current=previous;regionWarmStage.current=null;}
      });
    }
    if (hit && hit.key === key) return hit.cv;
    /* cacheSource：o.img 是載進來就不再變的一張 <img>，同一個尺寸的來源像素
       讀一次就夠。拖滑桿時每一格省掉一次 drawImage ＋ 一次 getImageData。
       影片剛好相反 —— 它每一格都不一樣，留著只會畫出上一格。

       out：影片是一秒幾十次地重算，每次開一張新畫布的話，手機的畫布記憶體
       幾秒就被系統收走（＝閃退）。把上一次那張交回去重用，尺寸一樣就
       連 width 都不重設，等於整段完全不配置記憶體。
       沒套形狀的時候回傳的就是 base 本人 —— 那時候快取裡那張跟 scratch.base
       是同一張，交回去重用完全正確。 */
    let reuse = scratch ? scratch.base : undefined;
    if(regionPhoto){
      reuse=regionFxSurfaces.current.get(o.id);
      if(!reuse){reuse=document.createElement('canvas');regionFxSurfaces.current.set(o.id,reuse);}
    }
    /* 影片每一格都畫在同一張畫布上（videoFrame／geoFrameCanvas 重複使用），畫布本人沒換，
       GPU 那邊就會以為「同一張圖、貼圖已經在上面」而一直用第一次上傳的那格 —— 套了濾鏡的影片
       就停在那一格。換格時讓它換個編號，強迫重新上傳這一格。 */
    if (isVid) forgetPhotoFxSource(srcEl);
    const base = applyPhotoFx(srcEl, iw, ih, o.fx || {}, {
      cacheSource: !isVid, fast: live, out: reuse, gpuSurface: regionPhoto || objectGpu, sharedColour: regionPhoto,
    });
    if (objectGpu && base !== reuse) objGpuIdsRef.current.add(o.id);
    const finish = () => {
      if (!isMain) return;
      lv!.key = baseKey;
      lv!.at = performance.now();
      if (live) {
        // 手一停就補一張完整尺寸的
        if (fxSettleRef.current) window.clearTimeout(fxSettleRef.current);
        fxSettleRef.current = window.setTimeout(() => {
          const cur = fxLiveRef.current.get(o.id);
          if (cur) cur.liveUntil = 0;
          objFxCache.current.delete(o.id);
          setFxTick(t => t + 1);
        }, 240);
      }
    };
    if (!hasShape) {
      let result=base;
      if(objectGpu&&base!==reuse){
        /* GPU 算好的那張複製一份 2D 留著：之後拖動、重畫都直接用這張，不必每一格再從
           GPU 讀回（iOS 上那是一次同步讀回）。GPU 管線本身留到取消選取再收。 */
        let snap=objFxSnapRef.current.get(o.id);
        if(!snap){snap=document.createElement('canvas');objFxSnapRef.current.set(o.id,snap);}
        if(snap.width!==base.width)snap.width=base.width;if(snap.height!==base.height)snap.height=base.height;
        const sg=snap.getContext('2d')!;sg.globalCompositeOperation='copy';sg.drawImage(base,0,0);sg.globalCompositeOperation='source-over';
        result=snap;
      }
      if(regionPhoto&&isMain&&reuse&&base!==reuse&&!regionSliderHeld.current&&!regionTouches.current.size&&(!regionPhotoEditingRef.current||prepareNative)){
        // 只畫幾何只需要固定的照片像素，不需要一整個原圖大小的著色器池。複製完立刻放掉，
        // 使用者一直沒停下來讓閒置工作跑也一樣
        const snapshot=hit?.cv instanceof HTMLCanvasElement&&hit.cv.dataset.regionImmutable==='1'?hit.cv:document.createElement('canvas');
        if(snapshot.width!==base.width)snapshot.width=base.width;
        if(snapshot.height!==base.height)snapshot.height=base.height;
        snapshot.getContext('2d')!.clearRect(0,0,snapshot.width,snapshot.height);
        snapshot.getContext('2d')!.drawImage(base,0,0);snapshot.dataset.regionImmutable='1';result=snapshot;regionStaticSnapshot.current={cv:snapshot};
        // 只讓選中的那張保持預熱。其他格在這裡壓縮，前一格交給下面的選取流程放掉。每次滑桿一停就壓縮這張的話，
        // 下一次操作又要重新配置、上傳整條特效管線
        if(!selectedBase||prepareNative)compactPhotoFxSurface(reuse);
        releasePhotoFxReadbacks(srcEl);
      }
      objFxCache.current.set(o.id, { key, cv: result });
      if(result instanceof HTMLCanvasElement)result.dataset.seamRevision=key;
      // 被換掉的原圖快照要明確放掉。等 WebKit 回收的話，反覆編輯後可能留著幾十個 50MB 的照片暫存，
      // 整個分頁會被重啟
      if(regionPhoto&&hit?.cv!==result&&hit?.cv instanceof HTMLCanvasElement&&hit.cv.dataset.regionImmutable==='1')hit.cv.width=hit.cv.height=1;
      finish(); return result;
    }

    /* 這一段是經典拼圖 FloatingImageLayer 那條管線的逐段複製（同樣的函式、
       同樣的順序）：先把圖畫進一張「比框大 lw 一圈」的離屏畫布，用
       destination-in 套遮罩（有羽化才用 makeShapeMask 那張三次盒狀模糊的，
       只有圓角就直接填路徑，邊才不會被放大成階梯），描邊沿著外緣描，
       最後才用距離場算光暈墊在底下。

       經典拼圖的描邊／發光是「工作區單位」的絕對粗細（滑桿 0–20，浮動圖片
       的基準長邊是 160）。這裡沒有工作區單位，所以一律換算成「長邊的比例」：
       ×(長邊/160)，剛好等於經典拼圖預設大小那一張的觀感。 */
    const UNIT = Math.max(iw, ih) / 160;
    const lw = shape.sw * UNIT;
    const blurUnit = (shape.g / 20) * GLOW_BLUR_UNIT * UNIT;
    // 留邊固定用「最大強度」算，拖滑桿時邊界才不會每一格都變、圖看起來在抖
    const pad = Math.ceil(
      (shape.g ? GLOW_BLUR_UNIT * GLOW_EXTENT * UNIT : 0) + (shape.sw ? Math.max(20, Math.ceil((shape.sw + shape.sg + 2) / 10) * 10) * UNIT : 0) + 2,
    );
    const W = iw + pad * 2, H = ih + pad * 2;
    /* 影片：這一段每 50ms 就要重跑一次，兩張大畫布不能每次都開新的
       同一顆物件固定用同兩張，尺寸一樣就只清內容、完全不重新配置。 */
    const reuseCv = (t: HTMLCanvasElement, w2: number, h2: number) => {
      if (t.width !== w2 || t.height !== h2) { t.width = w2; t.height = h2; return; }
      const g0 = t.getContext('2d');
      if (!g0) return;
      g0.setTransform(1, 0, 0, 1, 0, 0);
      g0.globalAlpha = 1;
      g0.globalCompositeOperation = 'source-over';
      g0.clearRect(0, 0, w2, h2);
    };
    const cv = scratch ? scratch.cv : document.createElement('canvas');
    if (scratch) reuseCv(cv, W, H);
    else { cv.width = W; cv.height = H; }
    const c = cv.getContext('2d')!;

    // 描邊往外長，所以形狀那一張要比框大 lw 一圈
    const strokeGap = shape.sg * UNIT;
    const strokeExtent = lw + strokeGap;
    const swid = iw + strokeExtent * 2, shgt = ih + strokeExtent * 2;
    let shaped: CanvasImageSource = base;
    let drawW = iw, drawH = ih, drawX = (W - iw) / 2, drawY = (H - ih) / 2;
    if (shape.f || shape.r || shape.sw || isImgShaped(shape.k)) {
      const offW = Math.max(1, Math.round(swid)), offH = Math.max(1, Math.round(shgt));
      const off = scratch ? scratch.off : document.createElement('canvas');
      if (scratch) reuseCv(off, offW, offH);
      else { off.width = offW; off.height = offH; }
      const oc = off.getContext('2d')!;
      /* 效果的成品（GPU 那張）先抄成一張 2D 的留著：拖羽化、圓角、描邊這些「造型」滑桿時，
         效果本身沒有變，只是不必每一格都把 GPU 那張整張抄進 2D 畫布 —— iPhone 上那一下等於
         整張讀回，就是拖造型滑桿卡的主因。現在效果沒變就直接用這張，只重做遮罩那一步。
         只留目前這一顆（一張畫布），效果一變就重抄。 */
      let src3: CanvasImageSource = base;
      if (isMain && objectGpu && base !== srcEl && !isVid) {
        const fk = JSON.stringify(o.fx || {}) + '|' + iw + 'x' + ih + '|' + !!getLoadedLut(o.fx?.lut);
        // 拖的是效果滑桿（效果每一格都在變）：抄了也用不到，直接畫。同一份效果第二次出現才抄。
        const fl = objFlatRef.current;
        const same = !!fl && fl.id === o.id && fl.key === fk && fl.src === o.img;
        if (same && fl!.ready) src3 = fl!.cv;
        else if (same) {
          const cvf = fl!.cv;
          if (cvf.width !== iw || cvf.height !== ih) { cvf.width = iw; cvf.height = ih; }
          const gf = cvf.getContext('2d')!;
          gf.setTransform(1, 0, 0, 1, 0, 0); gf.globalCompositeOperation = 'copy'; gf.globalAlpha = 1;
          gf.drawImage(base, 0, 0, iw, ih); gf.globalCompositeOperation = 'source-over';
          fl!.ready = true; src3 = cvf;
        } else objFlatRef.current = { id: o.id, key: fk, src: o.img, cv: fl?.cv || document.createElement('canvas'), ready: false };
      }
      drawImgBase(oc, src3, strokeExtent, strokeExtent, iw, ih, o);
      if (shape.f || shape.r || isImgShaped(shape.k)) {
        oc.globalCompositeOperation = 'destination-in';
        if (shape.f) {
          /* 預覽的羽化遮罩只要跟螢幕上實際的像素一樣細就好（羽化帶本來就是一片平滑的漸層）：
             照片在畫面上通常只有幾百個實體像素，用 1600px 算等於多算好幾倍 —— 拖羽化滑桿
             每一格都要重算這張。匯出（isMain=false）照舊用全尺寸。 */
          const mk = isMain && onScreenPx > 0 ? Math.min(1, maskPxFor(onScreenPx) / Math.max(iw, ih)) : 1;
          // 預覽固定重複用同一張遮罩畫布（畫完馬上就用掉）；匯出照舊每次一張
          oc.drawImage(makeShapeMask(Math.max(4, iw * mk), Math.max(4, ih * mk), shape.r, shape.f, shape.k, false, isMain ? (maskScratchRef.current ??= document.createElement('canvas')) : undefined), strokeExtent, strokeExtent, iw, ih);
        } else {
          const R = cornerR(shape.r, iw, ih);
          withImgOutline(oc, strokeExtent, strokeExtent, iw, ih, shape.k, R, R, p => {
            oc.fillStyle = '#fff';
            p ? oc.fill(p) : oc.fill();
          });
        }
        oc.globalCompositeOperation = 'source-over';
      }
      /* 去背圖：沿著圖案外緣描（不是沿著方框） */
      if (lw > 0 && !isVid && o.img instanceof HTMLImageElement && sourceHasAlpha(o.img)) {
        strokeAlphaContour(oc, lw, strokeGap, shape.sc);
      } else if (lw > 0) {
        const sr = shape.r ? cornerR(shape.r, iw, ih) + strokeGap + lw / 2 : 0;
        withImgOutline(oc, lw / 2, lw / 2, iw + strokeGap * 2 + lw, ih + strokeGap * 2 + lw, shape.k, sr, sr, p => {
        oc.lineWidth = lw;
        oc.lineJoin = 'miter';
        oc.miterLimit = 4;
        /* 虛線：一段的長度用線寬當單位，跟經典拼圖同一條式子 */
        if (shape.sd > 0) {
          const seg = lw * (0.6 + (shape.sd / 100) * 4);
          oc.setLineDash([seg, seg * 0.85]);
          oc.lineCap = 'butt';
        } else {
          oc.setLineDash([]);
        }
        oc.strokeStyle = shape.sc;
        p ? oc.stroke(p) : oc.stroke();
        oc.setLineDash([]);
        });
      }
      shaped = off;
      drawW = off.width; drawH = off.height;
      drawX = (W - swid) / 2; drawY = (H - shgt) / 2;
    }

    if (shape.g) {
      // 光暈本身很平滑，算在有上限的小張上再放大貼回來（跟經典拼圖同一招）
      const gk = Math.min(1, 420 / Math.max(W, H));
      const glow = makeGlowCanvas(
        shaped, W * gk, H * gk, drawX * gk, drawY * gk, drawW * gk, drawH * gk,
        blurUnit * gk, shape.gc,
      );
      c.drawImage(glow, 0, 0, W, H);
    }
    c.drawImage(shaped, drawX, drawY, drawW, drawH);

    /* 留邊在兩個方向都是同樣的畫布像素，但換算成「佔框的比例」時
       長邊與短邊不一樣 —— 兩軸要各自記一份，不然非正方形的圖會被拉扁。 */
    (cv as any).__padX = pad / iw;
    (cv as any).__padY = pad / ih;
    objFxCache.current.set(o.id, { key, cv });
    finish();
    return cv;
  }, []);
  /** 圖片與遮罩的交界線（畫布座標）。四周包圍是原圖那個框的四條邊。 */
  const seamLinesRef = useRef<() => { xs: number[]; ys: number[] }>(() => ({ xs: [], ys: [] }));

  /** 旋轉之後真正佔的框（外接矩形）。0/180 度就是原本的寬高，90 度會對調。 */
  const aabbOf = (w: number, h: number, rot: number) => {
    const r = ((rot || 0) * Math.PI) / 180;
    const c = Math.abs(Math.cos(r)), s2 = Math.abs(Math.sin(r));
    return { bw: w * c + h * s2, bh: w * s2 + h * c };
  };

  /* 對齊一律看「看得見的那一塊」：選取框貼著墨水畫（愛心、星星、符號的墨水
     都比外框小），吸附與亮線卻拿整個外框算，就會出現「框明明還沒碰到邊，
     對齊線已經亮了」。這裡回傳墨水（＝選取框）相對於框心的範圍，
     已含旋轉（取旋轉後的外接）。w0/h0 可以跟物件目前的大小不同（縮放中）。 */
  const inkExtentOf = (o: any, w0: number, h0: number, rot: number) => {
    let fx0 = 0, fx1 = 1, fy0 = 0, fy1 = 1;
    if (o && o.w > 0 && o.h > 0) {
      try {
        const ink = objectSelectionInk(o, 1, 0);
        if (ink.w > 0 && ink.h >= 0) { fx0 = ink.x / o.w; fx1 = (ink.x + ink.w) / o.w; fy0 = ink.y / o.h; fy1 = (ink.y + ink.h) / o.h; }
      } catch { /* 量不到就用整個框 */ }
    }
    const r = ((rot || 0) * Math.PI) / 180, c = Math.cos(r), sn = Math.sin(r);
    let l = Infinity, rr = -Infinity, t = Infinity, b = -Infinity;
    for (const fx of [fx0, fx1]) for (const fy of [fy0, fy1]) {
      const x = (fx - .5) * w0, y = (fy - .5) * h0, X = x * c - y * sn, Y = x * sn + y * c;
      l = Math.min(l, X); rr = Math.max(rr, X); t = Math.min(t, Y); b = Math.max(b, Y);
    }
    return { l, r: rr, t, b };
  };

  /**
   * 這個位置上「現在剛好對齊」的每一條線。
   * 跟經典拼圖的 pageGuidelinesAt 同一套：吸附只挑最近的一條，
   * 但畫面上要把「當下同時對齊的每一條」都亮出來 —— 置中放大到剛好滿版時，
   * 左右（或上下）兩條會一起亮，而不是只亮一條。
   * edgeOnly：兩指縮放時中心點根本不會動，中線會整趟掛著，所以只畫邊。
   */
  /* 其他物件的對齊候選線：外接框的左右緣／上下緣，以及中心。
     排除自己，不然永遠會跟自己對齊。 */
  const objLinesRef = useRef<(id?: string) => { xs: number[]; ys: number[]; cxs: number[]; cys: number[] }>(() =>
    ({ xs: [], ys: [], cxs: [], cys: [] }));
  objLinesRef.current = (selfId?: string) => {
    const xs: number[] = [], ys: number[] = [], cxs: number[] = [], cys: number[] = [];
    /* 符號自成一群：符號只跟符號對齊，其他物件也看不到符號的邊。
       符號通常是一堆散在畫面上的小裝飾，跟照片、文字混在一起對齊，
       畫面上會到處亮線、也很難拖到想要的位置。
       （找不到自己時一律當「不是符號」——那一邊比較保守。） */
    const isSym = (z: any) => !!(z && z.type === 'text' && z.sym);
    const selfSym = isSym(objectsRef.current.find((z: any) => z && z.id === selfId));
    for (const o of objectsRef.current) {
      if (!o || o.id === selfId || !o.w || !o.h) continue;
      if (isSym(o) !== selfSym) continue;
      // 別人的邊也是「看得見的邊」（墨水、已含旋轉），不是外框
      const e = inkExtentOf(o, o.w, o.h, o.rot || 0);
      const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
      // 只收邊緣（左右／上下）。中心刻意不收 —— 見 linesAt 裡的說明。
      xs.push(cx + e.l, cx + e.r);
      ys.push(cy + e.t, cy + e.b);
    }
    return { xs, ys, cxs, cys };
  };

  /** 現在可以對齊的線（規則本身在 utils/objectSnap，原生同一套） */
  const snapLines = useCallback((selfId?: string): SnapLines | null => {
    const o = getLayoutOffsetsRef.current?.(); if (!o) return null;
    const seams = seamLinesRef.current(), others = objLinesRef.current(selfId);
    /* 底圖與遮罩各自的中心：左右／上下排版時，物件移到某一半的正中央也要有回饋 */
    return { cw: o.cw, ch: o.ch, xs: others.xs, ys: others.ys, seamXs: seams.xs, seamYs: seams.ys,
      midXs: imageState ? [o.ix + o.iw / 2, ...(o.mw > 0 ? [o.mx + o.mw / 2] : [])] : [],
      midYs: imageState ? [o.iy + o.ih / 2, ...(o.mh > 0 ? [o.my + o.mh / 2] : [])] : [] };
  }, [imageState, layout, maskScale]);

  /** 把位置吸附到畫布中線／邊界／遮罩交界，並回報要亮哪幾條線 */
  const snapHoldRef = useRef<{ id?: string; x: string | null; y: string | null } | null>(null);
  const snapToGuides = useCallback((x0: number, y0: number, w0: number, h0: number, rot = 0, edgeOnly = false, selfId?: string) => {
    const offsG = getLayoutOffsetsRef.current?.();
    if (!offsG || !w0 || !h0 || !enableSnappingRef.current || movingFast()) { snapHoldRef.current = null; return { x: x0, y: y0, guides: [] as any[] }; }
    /* 判定一律用「旋轉之後的外接框」—— 轉了 90 度還拿原本的寬高去比，
       線就會亮在離邊緣半個身子的地方。 */
    // 自己的範圍也是墨水（＝選取框），不是外框
    const ext = inkExtentOf(selfId ? objectsRef.current.find((z: any) => z && z.id === selfId) : null, w0, h0, rot);
    const cx = x0 + w0 / 2, cy = y0 + h0 / 2;
    /* 經典／創意拼圖共用 4 個螢幕像素的吸附距離。這裡先換算成
       畫布座標，因此不同手機尺寸與預覽倍率下的吸附力道仍然一致。 */
    // 預覽放大時一樣是 4 個螢幕像素（以前沒算進放大倍率，放大 3 倍時 12 個像素外就被吸走）
    const cssW = baseCssWRef.current * Math.max(1, viewTRef.current.k);
    const perCss = cssW > 0 ? offsG.cw / cssW : 3;   // 一個畫面像素等於幾個畫布單位
    const snap = Math.max(0.75, perCss * 4);
    const held = snapHoldRef.current?.id === selfId ? snapHoldRef.current : null;
    const r = snapMove(snapLines(selfId)!, cx, cy, ext, snap, held, edgeOnly);
    snapHoldRef.current = { id: selfId, ...r.hold };
    return { x: r.x - w0 / 2, y: r.y - h0 / 2, guides: r.guides as any[] };
  }, [snapLines]);

  /**
   * 兩指縮放時把「倍率」也吸一下：找一個倍率讓外接框的某一邊剛好落在
   * 畫布邊界／遮罩交界上。置中放大時左右（或上下）算出來的倍率是同一個，
   * 所以兩條邊會同時貼上去、兩條線一起亮 —— 這就是經典拼圖捏合時的手感。
   */
  const snapPinchScale = useCallback((k: number, w0: number, h0: number, cx: number, cy: number, rot: number, selfId?: string) => {
    const o = getLayoutOffsetsRef.current?.();
    if (!o || !enableSnappingRef.current || movingFast()) return { k, guides: [] as any[] };
    // 墨水（＝選取框）相對於縮放中心的範圍；縮放 k 倍時整組乘 k
    const ext = inkExtentOf(selfId ? objectsRef.current.find((z: any) => z && z.id === selfId) : null, w0, h0, rot);
    const shown = Math.max(1, baseCssWRef.current * Math.max(1, viewTRef.current.k));
    const perCss = o.cw / shown;
    const centreEps = Math.max(0.35, perCss * 0.75);
    const xs = [0, o.cw], ys = [0, o.ch];
    /* 縮放時通常只認整張畫布外緣。唯一例外是另一個物件跟目前物件
       中心完全重合：這時把那個物件的四邊加入，才能做同心等寬／等高。 */
    for (const z of objectsRef.current) {
      if (!z || z.id === selfId || !z.w || !z.h) continue;
      const zcx = z.x + z.w / 2, zcy = z.y + z.h / 2;
      if (Math.abs(zcx - cx) > centreEps || Math.abs(zcy - cy) > centreEps) continue;
      const a = inkExtentOf(z, z.w, z.h, z.rot || 0);
      xs.push(zcx + a.l, zcx + a.r);
      ys.push(zcy + a.t, zcy + a.b);
    }
    return snapScale(k, cx, cy, ext, xs, ys, perCss) as { k: number; guides: any[] };
  }, []);

  /* ── 構圖：跟「編輯」「經典拼圖」共用同一個 ComposeStudio ──────────────
     套用完把裁切結果 bake 成新的一張圖塞回這個物件，寬度不變、
     高度依新的長寬比重算，並讓中心留在原地。 */
  const [composeState, setComposeState] = useState<{ id: string; img: HTMLImageElement | HTMLVideoElement; geo: GeoParams; vid?: boolean } | null>(null);
  /* 構圖用的那張原圖（1200 萬像素約 48MB）：構圖關掉後就用不到了，馬上放掉，不等系統回收 */
  useEffect(() => { const im = composeState?.img; return im instanceof HTMLImageElement ? () => im.removeAttribute('src') : undefined; }, [composeState?.img]);
  /* 主畫布每畫完一次就檢查一次的待辦：回傳 true 就做完拿掉。
     構圖按完成之後，要等主畫布「真的已經用新圖畫好」的那一格才關掉構圖畫面 ——
     不然一關掉看到的還是舊圖，要再等一下才變成構圖的結果。 */
  const afterPaintRef = useRef<Array<() => boolean>>([]);
  /** 已經預熱過的（物件編號｜特效）：同一個物件同一個特效只預熱一次 */
  const warmedObjFx = useRef(new Set<string>());

  const openComposeFor = useCallback((id: string) => {
    if (id === 'base-video') {
      const st = imageStateRef.current;
      if (st?.vid && isVideoEl(st.img)) setComposeState({ id, img: st.img, geo: bvEditRef.current?.geo || DEFAULT_GEO, vid: true });
      return;
    }
    const regionIndex = id.startsWith('region-photo-') ? Number(id.slice(13)) : -1;
    const o = regionIndex >= 0 ? photoRegionRef.current?.photos[regionIndex] : objectsRef.current.find(z => z.id === id);
    if (!o || !o.src) return;
    /* 影片直接把那個 <video> 交給構圖介面 —— 它跟 <img> 一樣畫得上畫布。
       （另外開一張 <img> 去讀影片的網址是讀不到的，那正是經典拼圖那邊
       「一按構圖就沒反應」的原因。）
       進構圖的期間影片是停著的（見影片那支迴圈），所以你在裁的是一格
       定住的畫面，框拖起來不會一直在動。 */
    if (isVideoEl(o.img)) {
      setComposeState({ id, img: o.img, geo: o.geo || DEFAULT_GEO, vid: true });
      return;
    }
    const el = new Image();
    /* 解碼好才打開：打開的第一格就有照片 */
    el.onload = () => void (el.decode ? el.decode().catch(() => {}) : Promise.resolve()).then(() => setComposeState({ id, img: el, geo: o.geo || DEFAULT_GEO }));
    // baked 過就從原圖接續，參數還原成上次的樣子
    el.src = o.origSrc || o.src;
  }, []);

  const applyComposeToObj = useCallback(() => {
    setComposeState(st => {
      if (!st) return null;
      // 底是影片：構圖只記 geo，每一格畫的時候才套（底是用 cover 鋪滿的，比例變了也不會變形）
      if (st.id === 'base-video') {
        const v = imageStateRef.current?.vid ? imageStateRef.current.img : null;
        if (v) setBaseVidEdit(e => ({ ...(e.img === v ? e : {}), img: v, geo: isGeoIdentity(st.geo) ? undefined : st.geo }));
        objFxCache.current.delete('base-video');
        setFxTick(n => n + 1);
        return null;
      }
      const regionIndex = st.id.startsWith('region-photo-') ? Number(st.id.slice(13)) : -1;
      const o = regionIndex >= 0 ? photoRegionRef.current?.photos[regionIndex] : objectsRef.current.find(z => z.id === st.id);
      if (!o) return null;
      const srcUrl = o.origSrc || o.src;
      const finish = (newSrc: string, aspect: number) => {
        const el = new Image();
        /* 關構圖畫面：等主畫布已經用這張新圖畫好的那一格（見 afterPaintRef）；最多等 1.5 秒 */
        const closeWhenPainted = () => {
          let closed = false;
          const close = () => { if (closed) return true; closed = true; setComposeState(null); return true; };
          afterPaintRef.current.push(() => {
            const shown = regionIndex >= 0
              ? photoRegionRef.current?.photos[regionIndex]?.src === newSrc
              : objectsRef.current.find(f => f.id === st.id)?.img === el;
            return shown ? close() : false;
          });
          window.setTimeout(close, 1500);
        };
        el.onload = () => void (el.decode ? el.decode().catch(() => {}) : Promise.resolve()).then(() => {
          if (regionIndex >= 0 && photoRegionRef.current) {
            decodedRegionPhotos.current.set(newSrc, el);
            const region = photoRegionRef.current;
            const next = {...region, photos: region.photos.map((p,i)=>i===regionIndex
              ? {...p,src:newSrc,origSrc:srcUrl,geo:st.geo,width:el.naturalWidth,height:el.naturalHeight} : p)};
            photoRegionRef.current = next;
            setPhotoRegion(next);
          } else setObjects(prev => prev.map(f => {
            if (f.id !== st.id) return f;
            const nh = Math.max(8, f.w / aspect);
            return { ...f, img: el, src: newSrc, origSrc: srcUrl, geo: st.geo, y: f.y + (f.h - nh) / 2, h: nh };
          }));
          objFxCache.current.delete(st.id);
          setFxTick(n => n + 1);
          closeWhenPainted();
        });
        el.src = newSrc;
      };
      const sw = (st.img as any).naturalWidth || (st.img as any).videoWidth || st.img.width;
      const sh = (st.img as any).naturalHeight || (st.img as any).videoHeight || st.img.height;
      /* ── 影片：不烤 ─────────────────────────────────────────────────
         照片的構圖是把裁切結果烤成一張新圖再換掉 src。影片這樣做的話，
         換上去的是一張靜態圖 —— 那正是「裁切後影片就沒了」。
         改成把 geo 留在物件上，每一格畫的時候才套（見 fxCanvasOf）。
         這裡只要把框的高度改成裁切後的長寬比，並讓中心留在原地。 */
      if (isVideoEl(st.img)) {
        const q = ((st.geo.quarter % 4) + 4) % 4;
        const swap = q === 1 || q === 3;
        const bw = swap ? sh : sw, bh = swap ? sw : sh;
        const c = st.geo.crop;
        const aspect = (bw * c.w) / Math.max(1e-6, bh * c.h);
        setObjects(prev => prev.map(f => {
          if (f.id !== st.id) return f;
          const nh = Math.max(8, f.w / aspect);
          return { ...f, geo: st.geo, y: f.y + (f.h - nh) / 2, h: nh };
        }));
        objFxCache.current.delete(st.id);
        setFxTick(n => n + 1);
        setComposeState(null);
        return null;
      }
      if (isGeoIdentity(st.geo)) { finish(srcUrl, sw / sh); return st; }
      const baked = composeCanvas(st.img, sw, sh, st.geo, 2400);
      /* 一般照片存成 JPEG（品質 0.95，看不出差別）：PNG 壓一張 2400px 的大圖在 iPhone 上要半秒以上，
         那就是「按完成之後要等一下才退出」。有透明的（去背圖）才用 PNG，透明不能丟。 */
      const keepAlpha = st.img instanceof HTMLImageElement && sourceHasAlpha(st.img);
      baked.toBlob(blob => {
        if (!blob) { setComposeState(null); return; }
        const url = URL.createObjectURL(blob);
        finish(url, baked.width / baked.height);
        /* 原生照片層／原生存檔（P4）：構圖過的照片，網頁畫的是這張烤好的圖；同一張也寫成原生檔，原生直接畫它
           （旋轉、翻轉、梯形、裁切都已經在裡面，跟網頁一模一樣）。寫好之前那一格照舊網頁畫 */
        if (isNative()) void blobToNativeFile(blob, keepAlpha ? 'png' : 'jpg')
          .then(path => { rememberNativePath(url, path); regionPaintRef.current?.(); }).catch(() => { /* 照網頁畫 */ });
      }, keepAlpha ? 'image/png' : 'image/jpeg', keepAlpha ? undefined : 0.95);
      return st;
    });
  }, []);

  /** 拖曳物件時亮起來的對齊線（畫布座標） */
  const getLayoutOffsetsRef = useRef<any>(null);
  const [guides, setGuidesState] = useState<any[]>([]);
  /* 本來就沒有對齊線、又設成「沒有」：沿用同一份。以前每次放開手指都塞一個新的空清單，
     場景以為內容變了 → 整張重畫兩次，創意拼圖的上層圖也跟著重新轉檔、重新換手 */
  const setGuides = useCallback((next: any[]) => setGuidesState(prev => !prev.length && !next.length ? prev : next), []);
  /* 拖形狀滑桿的期間把選取框與工具列收起來 —— 不然圓角／羽化／描邊／發光
     的邊緣變化整個被白框壓住，根本看不出來調到哪。 */
  const [tuningEdge, setTuningEdge] = useState(false);
  /* header 的三個點：對稱與對齊都收在裡面（跟經典拼圖同一套） */
  /* 兩指縮放物件的期間把那排白色鍵收起來 —— 它掛在物件下緣，
     物件一邊變大它就一邊亂跳（經典拼圖也是這樣處理的）。 */
  const [objPinching, setObjPinching] = useState(false);
  /* 符號大小滑桿連續輸入時只畫完整字形，停止逐單元常駐動畫。
     計時器只負責判斷手指已停下，不觸發每格額外 React render。 */
  const symbolSizeTuningRef = useRef(false);
  const symbolSizeTimerRef = useRef<number | null>(null);
  useEffect(() => () => {
    if (symbolSizeTimerRef.current !== null) window.clearTimeout(symbolSizeTimerRef.current);
  }, []);
  /* 圖片編輯頁：一進去工具欄維持原高度（不要往上跳），
     等真的點出滑桿才長高，而且是帶過場動畫地長。 */
  const [objSliderOpen, setObjSliderOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  /* 三個點的選單：點畫面上任何其他地方都要收起來。
     選單自己那塊 fixed inset-0 的遮罩不夠用 —— 它被關在頂欄裡面，而頂欄有
     backdrop-blur，帶 backdrop-filter 的祖先會變成 fixed 的「包含塊」，
     所以那片遮罩其實只蓋住頂欄那 55px，點畫布是點不到它的。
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
  const [enableSnapping, setEnableSnapping] = useState(true);
  const enableSnappingRef = useRef(true);
  enableSnappingRef.current = enableSnapping;
  /* 手指移動得快的時候不吸附、不亮線，慢下來才吸（見 utils/dragSpeed，跟跨頁拼圖同一套） */
  useEffect(watchDragSpeed, []);
  const guidesRef = useRef<any[]>([]);
  const liftedPointers = useRef(new Set<number>());
  /* pointer capture 在 iOS 被系統手勢中斷時，元件偶爾收不到最後一個 cancel，
     互動旗標便會卡住，選中框看起來像永久消失。全域收尾只在已沒有手指時執行。 */
  useEffect(() => {
    /* 12/11 使用者回報「沒選圖、雙指一起放開（多半是縮小）時照片突然變成另一個大小」：放手的事件有時被照片層攔下，
       這邊 setTimeout 才把那根手指移掉 —— 中間另一根手指的最後一下移動，拿已經抬起的那根的舊位置算距離 → 倍率一下跳很多。
       抬起的那一刻就記下來，捏合不再用它 */
    const lift = (event: Event) => { if ('pointerId' in event) { liftedPointers.current.add((event as PointerEvent).pointerId); } };
    window.addEventListener('pointerup', lift, true); window.addEventListener('pointercancel', lift, true);
    const releases = releaseQueue();
    const land = (event: Event) => { releases.flush(); if ('pointerId' in event) { liftedPointers.current.delete((event as PointerEvent).pointerId); } };
    window.addEventListener('pointerdown', land, true);
    const finish = (event: Event) => releases.enqueue(() => {
      if ('pointerId' in event) liftedPointers.current.delete((event as PointerEvent).pointerId);
      if (event.type === 'blur' || event.type === 'pointercancel'
          || (event.type === 'touchend' && !(event as TouchEvent).touches.length)) {
        activePointers.current.clear();
      } else if ('pointerId' in event) {
        activePointers.current.delete((event as PointerEvent).pointerId);
      }
      if (activePointers.current.size < 2) { if (viewPinchRef.current) { pinchEndAtRef.current = performance.now(); settleWebPinchRef.current(); } viewPinchRef.current = null; flushCapGrow(); }
      if (activePointers.current.size !== 0) return;
      interactionRef.current = null;
      strokeStartHolesRef.current = null;
      lastDrawPosRef.current = null;
      objDragRef.current = null;
      objPinchRef.current = null;
      objStretchRef.current = null;
      baseDragRef.current = null;
      basePinchRef.current = null;
      objDraggingRef.current = false;
      guidesRef.current = [];
      setObjDragging(false);
      setObjPinching(false);
      setObjStretching(false);
      setGuides([]);
    });
    window.addEventListener('pointerup', finish, true);
    window.addEventListener('pointercancel', finish, true);
    window.addEventListener('touchend', finish, true);
    window.addEventListener('blur', finish);
    return () => {
      releases.cancel();
      window.removeEventListener('pointerup', finish, true);
      window.removeEventListener('pointerup', lift, true); window.removeEventListener('pointercancel', lift, true);
      window.removeEventListener('pointerdown', land, true);
      window.removeEventListener('pointercancel', finish, true);
      window.removeEventListener('touchend', finish, true);
      window.removeEventListener('blur', finish);
    };
  }, []);
  const objFileInputRef = useRef<HTMLInputElement>(null);
  const [selectedTarget, setSelectedTarget] = useState<string | null>(null);
  useSelectHaptic(selectedObj ? `o:${selectedObj}` : selectedTarget ? `t:${selectedTarget}` : selectedRegionPhoto !== null ? `r:${selectedRegionPhoto}` : maskSelected ? 'mask' : baseSelected ? 'base' : regionAll ? 'all' : null, !simple);
  const [selectedPatternSide, setSelectedPatternSide] = useState<'image' | 'mask'>('image');
  const [colorPickerTarget, setColorPickerTarget] = useState<string | null>(null); 
  const [maskImageState, setMaskImageState] = useState<any>(null);
  const maskImageLatest = useRef<any>(null); maskImageLatest.current = maskImageState;
  /** 自訂遮罩的網址要活到草稿真正寫入；過早 revoke 會讓下一次自動保存讀不到。 */
  const maskDraftUrlRef = useRef<string | null>(null);
  const [imageTransform, setImageTransform] = useState({ x: 0, y: 0, w: 0, h: 0 });
  const latestImageTransform=useRef(imageTransform);latestImageTransform.current=imageTransform;
  const [maskTransform, setMaskTransform] = useState<{x:number;y:number;w:number;h:number;frameW?:number;frameH?:number}>({ x: 0, y: 0, w: 0, h: 0 });
  const motionFrameRef = useRef<HTMLDivElement>(null);
  const motionStartRectRef = useRef<DOMRect | null>(null);
  const motionFrameAnimationRef = useRef<{ cancel: () => void } | null>(null);
  const [activeTab, setActiveTabState] = useState('setting');
  const activeTabRef = useRef(activeTab); activeTabRef.current = activeTab;
  const setActiveTab = useCallback((next: React.SetStateAction<string>) => {
    motionStartRectRef.current = motionFrameRef.current?.getBoundingClientRect() || null;
    setActiveTabState(next);
  }, []);
  useEffect(() => {
    if (selectedObj || selectedTarget) { setBaseSelected(false); setMaskSelected(false); }
  }, [selectedObj, selectedTarget]);
  useEffect(() => { if (!maskImageState) setMaskSelected(false); }, [maskImageState]);
  useEffect(() => { warmPhotoEffectsWhenIdle(); warmGlyphIconsWhenIdle(); }, []);
  /* 一般文字的選中框永遠包住文字：內容、字型、字級、粗斜體、字距或描邊一改，
     就照實際排版重新量，框心固定；被四邊擠壓過的維持原本的擠壓比例。
     兩指縮放／四邊擠壓進行中不量（手勢自己在改框），放開後才量一次。 */
  const textFitKeys = useRef(new Map<string, string>());
  const textFontWaits = useRef(new Set<string>());
  const [textFitTick, setTextFitTick] = useState(0);
  // 畫面上每一段文字（含打開草稿時就有的）都先把字體與用到的字載好
  useEffect(() => {
    ensureTextFonts(objects.filter(o => o.type === 'text' && !o.sym).map(o => ({ family: o.fontFamily || DEFAULT_FONT, text: o.text || '', bold: o.bold, italic: o.italic })));
  }, [objects]);
  /* 字型下載完成的次數：文字的框、文字的小圖都靠它作廢重畫 */
  const [fontTick,setFontTick]=useState(fontEpoch);
  useEffect(()=>{const f=()=>setFontTick(fontEpoch);window.addEventListener('abai-font-ready',f);return()=>window.removeEventListener('abai-font-ready',f);},[]);
  useLayoutEffect(() => {
    const patches = new Map<string, any>();
    for (const o of objects) {
      if (o.type !== 'text' || o.sym) continue;
      if (objPinchRef.current?.id === o.id || objStretchRef.current?.id === o.id) continue;
      // 字型下載完成也要重量一次（之前可能是用備用字型量的）
      const key = JSON.stringify([o.text, o.fontFamily, o.size, o.bold, o.italic, o.letterSpacing, o.strokeWidth, o.lineHeight, o.vertical, fontTick]);
      if (textFitKeys.current.get(o.id) === key) continue;
      // 每種文字狀態最多等一次字型，之後不管怎樣都量。fonts.check 對某些字型堆疊可能一直是 false，
      // 不這樣會一直重排這個 effect（React 的 maximum update depth）
      const waited = textFontWaits.current.has(key);
      const box = plainTextBox(o, waited);
      if (!box) { textFontWaits.current.add(key); void ensureFont(o.fontFamily || DEFAULT_FONT).finally(() => setTextFitTick(t => t + 1)); continue; }
      textFitKeys.current.set(o.id, key);
      const sx = o.textStretchBaseW ? o.w / o.textStretchBaseW : 1, sy = o.textStretchBaseH ? o.h / o.textStretchBaseH : 1;
      const w = box.w * sx, h = box.h * sy;
      if (Math.abs(w - o.w) < .5 && Math.abs(h - o.h) < .5) continue;
      patches.set(o.id, { w, h, x: o.x + (o.w - w) / 2, y: o.y + (o.h - h) / 2,
        ...(o.textStretchBaseW ? { textStretchBaseW: box.w } : null),
        ...(o.textStretchBaseH ? { textStretchBaseH: box.h } : null) });
    }
    if (patches.size) setObjects(prev => prev.map(o => patches.has(o.id) ? { ...o, ...patches.get(o.id) } : o));
  }, [objects, textFitTick, objPinching, objStretching, fontTick]);
  /* 打開圖片編輯時，趁空檔把這張圖的「拖曳中」工作尺寸先準備好（來源縮圖、
     像素快取、顏色鏈的 GPU 貼圖），第一下拖滑桿就跟首頁編輯一樣直接算。 */
  useEffect(() => {
    if (activeTab !== 'objedit' || !selectedObj) return;
    let cancelled = false;
    void awaitPhotoIdle().then(() => {
      const o = objectsRef.current.find(v => v.id === selectedObj && v.type === 'image');
      if (cancelled || !o?.img || isVideoEl(o.img)) return;
      const w0 = o.img.naturalWidth || o.img.width, h0 = o.img.naturalHeight || o.img.height;
      if (!w0 || !h0) return;
      const k = Math.min(1, 640 / Math.max(w0, h0));
      applyPhotoFx(o.img, Math.max(1, Math.round(w0 * k)), Math.max(1, Math.round(h0 * k)), { exposure: 1 }, { cacheSource: true, fast: true });
    });
    return () => { cancelled = true; };
  }, [activeTab, selectedObj]);
  /* 圖片編輯頁是自己排好三段式高度的整頁面板：外面不能再包內距，
     footer 也要夠高（5rem 滑桿 ＋ 6rem 工具列 ＋ h-11 分類列 ＋ 分頁列）。 */
  /* 簡易拼圖的編輯頁沒選照片＝整體：濾鏡／調節一次套在全部照片上。
     面板顯示的值：剛進整體時取「每一張都一樣」的那些（各張調得不一樣的那一項就從預設開始） */
  const simpleAllEditing = (simple || regionAll) && activeTab === 'objedit' && !colorPickerTarget && selectedRegionPhoto === null && !baseSelected && !selectedObj
    && !!photoRegion?.photos.some(p => p.src);
  const simpleAllFxRef = useRef<PhotoFx>({});
  const simpleAllOpenRef = useRef(false);
  const simpleAllRegionRef = useRef<PhotoRegion | null>(null);
  /* 剛進整體、或照片的設定換了（放開滑桿、復原／重做）：重新算一次面板要顯示的值 */
  /* 面板顯示的是整張拼圖上面那一層（globalFx）的值 */
  if (simpleAllEditing && (!simpleAllOpenRef.current || simpleAllRegionRef.current !== photoRegion)) {
    if (simple) simpleAllFxRef.current = { ...((photoRegionRef.current?.globalFx as PhotoFx) || {}) };
    else {
      /* 創意拼圖的整張：面板顯示「每一張都一樣」的那幾項；各張不一樣的那一項從預設開始 */
      const list = (photoRegionRef.current?.photos || []).filter(p => p.src).map(p => (p.fx || {}) as any);
      const common: any = {};
      if (list.length) for (const k of new Set<string>(list.flatMap((f: any) => Object.keys(f)))) { const v = list[0][k]; if (list.every(f => JSON.stringify(f[k]) === JSON.stringify(v))) common[k] = v; }
      simpleAllFxRef.current = common;
    }
  }
  simpleAllOpenRef.current = simpleAllEditing;
  simpleAllRegionRef.current = photoRegion;
  const objEditImage = activeTab === 'objedit' && !colorPickerTarget
    && (selectedRegionPhoto !== null || baseSelected || simpleAllEditing || !!objects.find(o => o.id === selectedObj && o.type === 'image'));
  regionPhotoEditingRef.current=objEditImage;
  const objEditText = activeTab === 'objedit' && !colorPickerTarget && objects.some(o=>o.id===selectedObj&&o.type==='text');
  useEffect(()=>{
    const index=selectedRegionPhoto??0,photo=photoRegion?.photos[index];
    // 在編輯面板裡點來點去時，絕不做原圖大小的成品。常駐的即時管線已經在顯示目前的特效；
    // 離開編輯後才準備原圖快照，不跟下一次點擊搶配置、上傳或讀回
    if(!photo||!hasPhotoFx(photo.fx)||activeTab==='motion'||objEditImage)return;
    let cancelled=false;
    // 編輯停下來之後才準備可重用的精確照片像素，不是在第一次佔位時。最後的畫面保持顯示、不動它
    void awaitPhotoIdle().then(()=>{
      if(cancelled||regionPhotoEditingRef.current||!canvasRef.current)return;
      /* 12/9 實機記憶體：原生照片層正在畫這張（連特效）就不做原圖大小的網頁快照（2560 的漏光、柔光一張張累積到網頁被系統關掉） */
      if(nativeLayerRef.current?.active&&splitPhotoOptics(photo.fx as any)){stabilityCrumb('原生接手：略過照片特效快照');return;}
      const original=decodedRegionPhotos.current.get(photo.src);if(!original)return;
      const id=`region-fx-${index}@${photo.src}`;
      const cv=fxCanvasOf({...photo,id,img:original},true,Math.max(Math.abs(imageTransform.w),Math.abs(imageTransform.h))*previewScaleRef.current,true);
      const cached=objFxCache.current.get(id);if(!cv||!cached||!('width' in cv)||typeof cv.width!=='number'||typeof cv.height!=='number')return;
      if(cv instanceof HTMLCanvasElement&&cv.dataset.regionImmutable==='1')return;
      const snapshot=document.createElement('canvas');
      if(snapshot.width!==cv.width)snapshot.width=cv.width;
      if(snapshot.height!==cv.height)snapshot.height=cv.height;
      snapshot.getContext('2d')!.clearRect(0,0,snapshot.width,snapshot.height);
      snapshot.getContext('2d')!.drawImage(cv,0,0);
      snapshot.dataset.regionImmutable='1';
      objFxCache.current.set(id,{key:cached.key,cv:snapshot});regionStaticSnapshot.current={cv:snapshot};
      // 固定快照已經有這些像素了；編譯好的程式留著，多餘的原圖大小繪製目標放掉
      releasePhotoFxReadbacks(original);
      const scratch=vidScratchRef.current.get(id);
      if(scratch){for(const item of Object.values(scratch))if(item instanceof HTMLCanvasElement&&item!==snapshot)item.width=item.height=1;vidScratchRef.current.delete(id);}
    });
    return ()=>{cancelled=true;};
  },[photoRegion,objEditImage,selectedRegionPhoto,activeTab]);
  useEffect(()=>{
    // 切分頁時保留「一張」目前照片的著色器畫布。離開編輯不是換照片，在這裡銷毀的話回來又要重新編譯
    const selectedKey=selectedRegionPhoto??(photoRegionRef.current?.photos.length?0:null);
    const currentSrc=selectedKey===null?null:photoRegionRef.current?.photos[selectedKey]?.src;
    const keep=currentSrc?`region-fx-${selectedKey}@${currentSrc}`:null;
    let cancelled=false;
    // 收掉 GPU 照片可能要整張讀回，絕不能放在只是要顯示選取框的那次點擊上
    void awaitPhotoIdle().then(()=>{if(cancelled||imageExportInProgress.current)return;for(const [key,surface] of regionFxSurfaces.current){
      if(key===keep)continue;
      const cached=objFxCache.current.get(key);
      // 用原解析度拍一次快照。之後改幾何都用這份像素，不必替每張舊照片留一條 GPU 管線
      if(cached&&!(cached.cv instanceof HTMLCanvasElement&&cached.cv.dataset.regionImmutable==='1')){const snapshot=document.createElement('canvas');snapshot.width=cached.cv.width;snapshot.height=cached.cv.height;snapshot.getContext('2d')!.drawImage(cached.cv,0,0);snapshot.dataset.regionImmutable='1';objFxCache.current.set(key,{key:cached.key,cv:snapshot});}
      releasePhotoFxSurface(surface);surface.width=surface.height=1;regionFxSurfaces.current.delete(key);
      const scratch=vidScratchRef.current.get(key);if(scratch){for(const cv of Object.values(scratch))if(cv instanceof HTMLCanvasElement)cv.width=cv.height=1;vidScratchRef.current.delete(key);}
    }});
    if(!objEditImage){
      regionColour.current?.hide();
      const resident=regionSpatial.current;
      if(resident?.shown)resident.shown.style.display='none';
      // 幾何滑桿讀 2D 快照，不重複從 WebGL 讀回 2D；著色器本身保持預熱給下一次編輯。
      // 編輯停下來時已經留好精確的可重用像素，點分頁不能同步再讀回一張好幾百萬像素的 GPU 畫面
      regionBlend.current?.clear();
      // 有照片的拼圖沒有選取時會退回第 0 張，所以不能用 selectedKey===null 判斷，
      // 否則完整的編輯暫存和原圖特效池會跟幾何繪製一起一直留著。編譯好的程式保留，用不到的像素暫存放掉
      if(resident){
        compactPhotoFxSurface(resident.input);
        resident.scene.black.width=resident.scene.black.height=1;
        resident.scene.white.width=resident.scene.white.height=1;
        resident.shown?.remove();regionSpatial.current=null;
      }
    }
    // 換照片時第一格變了不等於進入照片編輯，只換幾何時不要重新上傳、預熱所有特效
    if(selectedKey===null||!objEditImage)return()=>{cancelled=true;};
    void(async()=>{
      // 照片導入後趁閒置先預熱實際的來源和池，在打開編輯器之前。只預熱著色器的話，
      // WebKit 第一次上傳貼圖、配置暫存還是會落在第一次點特效時
      await awaitPhotoIdle();
      /* 12/9 實機：原生照片層接手時（照片、特效由原生畫），網頁這份 1600px 特效池用不到，
         放大後點照片時它跟畫布、照片加起來超過網頁程序上限被 iOS 關掉（連續三次）。原生接手就不預熱 */
      if(nativeLayerRef.current?.active){stabilityCrumb('選照片預熱：原生照片層接手，略過');return;}
      const source=currentSrc&&decodedRegionPhotos.current.get(currentSrc);
      if(!cancelled&&!imageExportInProgress.current&&source&&regionPrimedSource.current!==currentSrc&&!regionSpatial.current?.shown&&!hasPhotoFx(photoRegionRef.current?.photos[selectedKey]?.fx)&&!activePointers.current.size){
        regionSpatialInput.current??=document.createElement('canvas');
        const w=source.naturalWidth||source.width,h=source.naturalHeight||source.height,k=Math.min(1,1600/Math.max(w,h));
        stabilityCrumb(`選照片預熱 ${w}×${h}`,true);
        applyPhotoFx(source,Math.max(1,Math.round(w*k)),Math.max(1,Math.round(h*k)),{...FX_PARAM_DEFAULTS,fxMosaic:100},{cacheSource:true,gpuSurface:true,out:regionSpatialInput.current});
        applyPhotoFx(source,Math.max(1,Math.round(w*k)),Math.max(1,Math.round(h*k)),{...FX_PARAM_DEFAULTS,fxExposureSpill:100},{cacheSource:true,gpuSurface:true,out:regionSpatialInput.current});
        regionPrimedSource.current=currentSrc!;
      }
      // 每個閒置時段只預熱一組著色器。真正的觸控操作優先；編譯著色器不會改變預覽畫質
      for(const id of ['fxMosaic','softLight','halation','lightLeak',...FX_DEFS.filter(d=>d.id!=='fxMosaic').map(d=>d.id)]){
        await awaitPhotoIdle();if(cancelled||imageExportInProgress.current)return;
        regionSpatialInput.current??=document.createElement('canvas');
        stabilityCrumb(`選照片預熱特效 ${id}`);
        warmPhotoFxSurface(regionSpatialInput.current,id,regionSpatial.current?.scene);
      }
    })();
    return ()=>{cancelled=true;};
  },[objEditImage,selectedRegionPhoto,baseSelected,photoRegion?.photos[0]?.src,imageState]);
  /** 「圖案」頁的左側子分頁：挑圖案／調參數 */
  const [shapeSub, setShapeSub] = useState<'shape' | 'style'>('shape');
  const [motionSub, setMotionSub] = useState<'in' | 'idle' | 'glow' | 'dash'>('in');
  /* 文字編輯頁（從下面冒出來的那一塊）只在按「編輯」時打開：點文字本身不打開。
     記的是「為哪一段文字打開」，選到別的東西就自然收起 */
  const [textSheetId, setTextSheetId] = useState<string | null>(null);
  /* 選到一般文字時：編輯頁已經開著（換編輯對象），或現在就在「編輯」分頁 → 直接打開／切到這段文字 */
  useEffect(() => {
    const o = objectsRef.current.find(z => z.id === selectedObj);
    // 選到的不是一般文字：編輯頁收起（下次要再按編輯或在編輯分頁點文字才開）
    if (!o || o.type !== 'text' || o.sym) { if (textSheetId) setTextSheetId(null); return; }
    if (textSheetId || activeTab === 'objedit') setTextSheetId(o.id);
  }, [selectedObj]);
  const [settingSub, setSettingSub] = useState<'layout' | 'mask'>('layout');
  /** 正在畫布上直接編輯的那一段文字（null＝沒有在編輯）。
      跟經典拼圖同一種做法：疊一個排版一模一樣的 textarea 在字上面，
      原生鍵盤與游標交給它，打的內容即時寫回物件。 */
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const editingTextRef = useRef<string | null>(null);
  const editingFieldRef = useRef<HTMLTextAreaElement>(null);
  const editCaretRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (editingTextId) {
      const el = editingFieldRef.current;
      el?.focus({ preventScroll: true });
      // 接在現有文字的最後面繼續打
      if (el) { const n = el.value.length; try { el.setSelectionRange(n, n); } catch {} }
    }
  }, [editingTextId]);
  editingTextRef.current = editingTextId;
  /* 輸入框是「手指放開」那一刻才打開的，而瀏覽器在 touchend 之後還會補送
     一輪滑鼠事件（mousedown/click）到畫布上 —— 那一下會把焦點從剛冒出來的
     輸入框搶走，看起來就是鍵盤閃一下又收掉、字也打不進去。
     記下打開的時間，同一下手勢造成的失焦就不算數（見下面的 onBlur）。 */
  const textOpenAtRef = useRef(0);
  /* ── 鍵盤叫出來時的版面 ────────────────────────────────────────────
     visualViewport 的高度會在鍵盤升起時縮短，差額就是鍵盤佔掉的高度。
     只有下方工具欄往上讓（最上面那一列固定不動），
     預覽則視情況縮一點，確保整張圖還看得完整。 */
  const [kbInset, setKbInset] = useState(0);
  useEffect(() => {
    const vv: any = (window as any).visualViewport;
    if (!vv) return;
    const on = () => {
      const gap = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      // 80px 以下多半是網址列之類的，不是鍵盤
      setKbInset(gap > 80 ? gap : 0);
    };
    vv.addEventListener('resize', on);
    vv.addEventListener('scroll', on);
    on();
    return () => { vv.removeEventListener('resize', on); vv.removeEventListener('scroll', on); };
  }, []);
  /* 文字改成直接在畫布上編輯之後，工具欄裡就沒有輸入框了，
     所以鍵盤升起時**整個介面都不需要讓位**（主人指定）。
     kbInset 只留著給「打字時把隨機鈕收起來」用。 */
  const footerRef = useRef<HTMLElement>(null);
  /** 「新增」分頁：root＝三顆大按鈕，shape＝點進「新增圖形」之後的圖案清單 */
  const [addSub, setAddSub] = useState<'root' | 'shape' | 'symbol'>('root');
  // 形狀清單一打開就先編譯共用的遮罩程式，點遮罩時才不用等編譯
  // 遮罩著色器開場就在空檔暖好了；這裡只是保險，而且會等面板滑出來之後才做（見 fxWarmup）
  useEffect(()=>{if(addSub==='shape')warmMasksAfterPanelOpens();},[addSub]);
  /** 新增清單目前亮白框的選項，以及真正交給上方畫筆連續生成的選項。 */
  const [addPaletteChoice, setAddPaletteChoice] = useState<any>(null);
  /* 「新增圖形」清單上的按鈕：點下去時才讀最新的處理函式（存在 ref），
     清單本身用 memo 包起來 —— 拖動、擠壓圖形時整個工具每一格都在重畫，
     不然那幾百顆圖示也跟著每一格重建一次，擠壓就會卡。 */
  const shapePickRef = useRef<(it: any) => void>(() => {});
  const onShapePick = useCallback((it: any) => shapePickRef.current(it), []);
  const [objectBrushChoice, setObjectBrushChoice] = useState<any>(null);
  const objectBrushChoiceRef = useRef<any>(null);
  objectBrushChoiceRef.current = objectBrushChoice;
  /* 離開「新增」分頁就回到最外層：下次再進來看到的是三顆大按鈕，
     而不是上次停在的圖形／符號清單。 */
  useEffect(() => { if (activeTab !== 'add') setAddSub('root'); }, [activeTab]);
  /* 閃退紀錄：切到哪一頁、選了哪一張照片（之後的動作沒有自己的紀錄時，至少知道停在哪） */
  useEffect(() => { stabilityCrumb(`切到 ${activeTab}${selectedRegionPhoto !== null ? `｜選第 ${selectedRegionPhoto + 1} 張` : ''}`, true); }, [activeTab, selectedRegionPhoto]);
  /** 編輯頁的左側子分頁 */
  const [objSub, setObjSub] = useState<'main' | 'style'>('main');
  /* 圖片調整面板的 UI 狀態 —— 跟經典拼圖同一組，只是各自持有，
     這樣兩邊的「停在哪個子分頁」互不干擾。 */
  const [adjustSub, setAdjustSub] = useState<'shape' | 'tune' | 'filter' | 'effect'>('filter');
  const adjustSubRef = useRef(adjustSub); adjustSubRef.current = adjustSub;
  const [effectCard, setEffectCard] = useState<string | null>(null);
  const [effectDetail, setEffectDetail] = useState(false);
  useLayoutEffect(() => {
    if (selectedRegionPhoto !== null || baseSelected) { setAdjustSub('filter'); setEffectCard(null); setEffectDetail(false); }
  }, [selectedRegionPhoto, baseSelected]);
  const [shapeMenu, setShapeMenu] = useState('root');
  /* 一進編輯頁不預先選好任何工具：滑桿要點下工具鈕才浮出來 */
  const [shapeTool, setShapeTool] = useState('');
  const [tuneTool, setTuneTool] = useState('');
  /* ── 簡易拼圖「全部照片」的調節滑桿：跟單張編輯同一套做法 ─────────────────
     打開某個調節（曝光、對比…）時，閒下來就先把「全部照片都在 −100／目前的值／+100」三種整張場景畫好（原解析度）。
     手指拖的時候只是把這三張交疊（跟單張編輯一樣，見 PhotoAdjustmentBlend），不必每一格把每張照片重算一次；
     放手就照實際的值精確重畫，存出來的、停下來看到的都是精確的結果。 */
  /* 調節（−100～100）或特效的「強度」（0～100）；特效最外層調的是別的參數（例如馬賽克格數）、或打開細項時不交疊 */
  const allBlendFx = simple && simpleAllEditing && adjustSub === 'effect' && !effectDetail ? (effectStrengthKey(effectCard) || '') : '';
  /* 全部照片改成「整張圖上面一層」之後，每一格只算一次整張圖，直接精確地畫 —— 不再用交疊的近似畫面 */
  const allBlendTool = '' as string; void allBlendFx;
  const allBlendRangeRef = useRef<[number, number]>([-100, 100]);
  allBlendRangeRef.current = allBlendFx && allBlendTool === allBlendFx ? [0, 100] : [-100, 100];
  const allBlend = useRef<PhotoAdjustmentBlend | null>(null);
  const allBlendStamp = useRef<{ key: string; scale: number; w: number; h: number } | null>(null);
  const allBlendKeyRef = useRef('');
  const allBlendToolRef = useRef('');
  const allSliderHeld = useRef(false);
  const allBlendDummy = useRef<HTMLCanvasElement | null>(null);
  /* 簡易拼圖的濾鏡／特效卡片縮圖用分段高品質縮小（只有這裡，見 GridLayoutTool 的 setCardHighQuality） */
  /* 卡片縮圖跟編輯頁同一種縮小（不再另外做分段高品質縮小）。
     導入照片、畫面穩定之後就趁空檔先把每張照片的濾鏡縮圖、第一張的特效縮圖算好：點進編輯頁時縮圖已經在了 */
  void setCardHighQuality;
  useEffect(() => {
    if (!photoRegion?.photos.length) return;
    let stop: (() => void)[] = [], dead = false;
    const t = window.setTimeout(() => { void awaitPhotoIdle().then(() => {
      if (dead) return;
      photoRegion.photos.forEach((p, i) => { const im = decodedRegionPhotos.current.get(p.src); if (im?.src) stop.push(primeCardThumbs(im.src, lutList || [], 1500, i === 0)); });
    }); }, 400);
    return () => { dead = true; clearTimeout(t); stop.forEach(f => f()); stop = []; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photoRegion?.photos.map(p => p.src).join('|')]);
  allBlendToolRef.current = allBlendTool;
  allBlendKeyRef.current = allBlendTool ? JSON.stringify([imageState?.img?.src, layout, canvasRatio, imageTransform, maskScale, objects.length,
    photoRegion && { ...photoRegion, photos: photoRegion.photos.map(p => ({ ...p, fx: { ...(p.fx || {}), [allBlendTool]: 0 } })) }], compactSceneValue) : '';
  const prepareAllBlend = () => {
    const tool = allBlendToolRef.current, main = canvasRef.current;
    if (!tool || !main || allSliderHeld.current) return;
    const blend = (allBlend.current ??= new PhotoAdjustmentBlend(() => {}));
    const scale = previewScaleRef.current, key = allBlendKeyRef.current, st = allBlendStamp.current;
    if (!st || st.key !== key || st.scale !== scale || st.w !== main.width || st.h !== main.height) blend.clear();
    allBlendStamp.current = { key, scale, w: main.width, h: main.height };
    const dummy = (allBlendDummy.current ??= Object.assign(document.createElement('canvas'), { width: 2, height: 2 }));
    blend.prepare(dummy, 2, 2, { ...simpleAllFxRef.current }, tool, (photo, fx) => {
      const prev = photoRegionRef.current;
      if (!prev) return photo;
      const capture = document.createElement('canvas');
      try {
        photoRegionRef.current = { ...prev, photos: prev.photos.map(p => p.src ? { ...p, fx: { ...(p.fx || {}), [tool]: (fx as any)[tool] } } : p) };
        renderToCanvasRef.current(capture, scale, true);
      } finally { photoRegionRef.current = prev; }
      return capture;
    }, allBlendRangeRef.current);
  };
  useEffect(() => {
    if (!allBlendTool) { allBlend.current?.clear(); allBlendStamp.current = null; return; }
    prepareAllBlend();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allBlendTool, allBlendKeyRef.current]);
  useEffect(() => () => allBlend.current?.clear(), []);
  const prepareAllBlendRef = useRef(prepareAllBlend); prepareAllBlendRef.current = prepareAllBlend;
  regionBlendTool.current=activeTab==='objedit'&&(baseSelected||selectedRegionPhoto!==null)&&(adjustSub==='filter'||adjustSub==='tune'&&BLEND_ADJUSTMENTS.has(tuneTool))?(adjustSub==='filter'?'brightness':tuneTool):'';
  regionColourActive.current=activeTab!=='motion'&&activeTab!=='setting'&&(baseSelected||selectedRegionPhoto!==null);
  // 切到濾鏡、調節時，已經套上的特效留在 GPU 上。分頁只是介面狀態，不是改用原圖大小 CPU 繪製的理由
  regionSpatialActive.current=activeTab!=='motion'&&activeTab!=='setting'&&(baseSelected||selectedRegionPhoto!==null);
  useEffect(()=>{
    let cancelled=false;
    if(!regionSelectionFeedbackPending.current)return;
    void awaitPhotoIdle().then(()=>{if(cancelled || !regionSelectionFeedbackPending.current)return;regionSelectionFeedbackPending.current=false;regionPaintRef.current();});
    return()=>{cancelled=true;};
  },[selectedRegionPhoto,activeTab]);
  useEffect(()=>{
    if(!regionBlendTool.current)regionBlend.current?.clear();
    regionPaintRef.current();
  },[adjustSub,tuneTool,selectedRegionPhoto,baseSelected]);
  const [loadingLut, setLoadingLut] = useState<string | null>(null);
  const [lutRevision, setLutRevision] = useState(0);
  /* 套了濾鏡／調節／特效之後，底圖照片的「正式成品」（CPU 套一次，要好幾百毫秒）以前要等到下一次
     需要它的重畫才做 —— 通常就是放大的第一格，於是「編輯後一放大，開頭卡一下」。
     改成效果停下來、閒下來時就先做好（跟重畫時同一個尺寸），放大時直接拿來用。 */
  const regionFxWarmKey = JSON.stringify([photoRegion?.photos.map(p => [p.src, p.fx]) ?? null, lutRevision]);
  useEffect(() => {
    const pr = photoRegionRef.current;
    if (!pr || !pr.photos.some(p => p.fx && hasPhotoFx(p.fx))) return;
    const ric = (window as any).requestIdleCallback as ((f: () => void, o?: any) => number) | undefined;
    let cancelled = false, h = 0;
    const run = () => {
      if (cancelled) return;
      // 手指還在畫面上（拖滑桿、縮放）就晚一點再做
      if (activePointers.current.size || sliderHeld()) { h = window.setTimeout(run, 300); return; }
      const t = latestImageTransform.current, s0 = drawnScaleRef.current || 1;
      const onPx = Math.max(Math.abs(t.w), Math.abs(t.h)) * s0;
      pr.photos.forEach((p, i) => {
        if (cancelled || !p.fx || !hasPhotoFx(p.fx)) return;
        /* 12/9 實機記憶體：原生照片層在畫這張（連特效）就不預先算網頁版（每換一種特效多幾張原圖大小的 GPU 畫面） */
        if (nativeLayerRef.current?.active && splitPhotoOptics(p.fx as PhotoFx)) return;
        const original = decodedRegionPhotos.current.get(p.src);
        if (original) { try { fxCanvasOf({ ...p, id: `region-fx-${i}@${p.src}`, img: original }, true, onPx); } catch { /* 重畫時再做 */ } }
      });
    };
    h = window.setTimeout(() => { if (ric) ric(run, { timeout: 1500 }); else run(); }, 600);
    return () => { cancelled = true; window.clearTimeout(h); };
  }, [regionFxWarmKey]);

  useEffect(()=>{regionBlend.current?.clear();regionPaintRef.current();},[lutRevision]);
  const [maskColor, setMaskColor] = useState(CREATIVE_MASK_DEFAULT);
  const [patternType, setPatternType] = useState('none'); 
  /* 紋理顏色：沒手動挑過（null）就一律跟著遮罩顏色算（見 utils/texColor）；挑過就用挑的。
     讀回存檔時，存的值如果是舊預設或剛好等於自動算的，就當作沒挑過 */
  const [dotPick, setDotPick] = useState<string | null>(null);
  const setDotColor = (c: string) => setDotPick(c);
  const autoTex = (v: string | undefined, mc: string, f: (c: string) => string) =>
    !v || v.toUpperCase() === '#728C86' || v.toUpperCase() === STRIPE_A.toUpperCase() || v.toUpperCase() === f(mc).toUpperCase() ? null : v; 
  const [dotSize, setDotSize] = useState(maskTextureSizeFromUi(10));
  const [dotGap, setDotGap] = useState(maskTextureGapFromUi(20));
  const [dotSquash, setDotSquash] = useState(50);
  /* 條紋：兩個顏色、粗細、方向。跟點點／星星／愛心共用同一個「紋理」選單，
     但參數不一樣（沒有間距，改成粗細＋方向），所以各自存。 */
  const [stripeN, setStripeN] = useState(STRIPE_N_DEFAULT);
  const [stripeDir, setStripeDir] = useState<'h' | 'v'>('v');
  /* 第一個顏色沒挑過的時候就跟著「遮罩當下的顏色」走（存 null 代表沒挑過），
     第二個固定從純白開始。 */
  const [stripeAPick, setStripeAPick] = useState<string | null>(null);

  /* 第二個顏色也一樣：沒挑過存 null。
     條紋、格紋：第二個顏色（底色）跟著遮罩顏色走、第一個顏色預設白色 —— 紋理鋪在遮罩色塊上，底色就該是遮罩本身的顏色。 */
  const [stripeBPick, setStripeBPick] = useState<string | null>(null);
  const stripeB = stripeBPick || maskColor;
  const setStripeB = (c: string) => setStripeBPick(c);
  const stripeA = stripeAPick || '#FFFFFF';
  const dotColor = dotPick || texDotColorFor(maskColor);
  const setStripeA = (c: string) => setStripeAPick(c);
  const [saveState, setSaveState] = useState<'idle' | 'processing' | 'success'>('idle');

  /* 存好了（成品頁）：匯出是記憶體用最多的時候。先把可以重建的快取放掉 ——
     不然按「繼續編輯」回去時再長一次，iPhone 可能直接把 App 重開（又播一次開場動畫） */
  useEffect(() => { if (saveState !== 'success') return; const t = setTimeout(() => trimMemory('background'), 400); return () => clearTimeout(t); }, [saveState]);
  const [finalImage, setFinalImage] = useState<string | null>(null);
  /** 存好那一頁顯示用的小張（分塊存檔的成品太大時才有；存到相簿的永遠是 finalImage） */
  const [finalPreview, setFinalPreview] = useState<string | null>(null);
  const finalPreviewRef = useRef<string | null>(null);
  /** 成品是影片還是圖片 —— 完成頁要換成 <video>，副檔名也不一樣 */
  const [finalIsVideo, setFinalIsVideo] = useState(false);
  /* 成品是 blob 網址：換一張新的之前先回收，離開時也要回收 */
  const savedProjectRef = useRef<{id:string;output:string|null}|null>(null);
  const finalUrlRef = useRef<string | null>(null);
  /* 離開時晚一點再回收：導出紀錄的縮圖與分享用的檔案都是非同步去讀這個
     網址的，按下儲存後馬上離開的話會來不及讀完。 */
  // 計時器在 utils/blobUrl 裡跑：寫在這裡的話會抓住整個元件（所有像素），離開後 15 秒都放不掉
  useEffect(() => () => revokeUrlsLater([finalUrlRef.current, finalPreviewRef.current], 15000), []);
  const [, setForceRender] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(()=>{const canvas=canvasRef.current;return()=>{if(canvas)disposeBackdropMasks(canvas);};},[imageState?.img]);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  /* 進到顏色調整頁時捲回最上面 —— 不然會沿用剛剛那一頁捲到哪就停在哪 */
  useLayoutEffect(() => {
    if (colorPickerTarget && scrollContainerRef.current) scrollContainerRef.current.scrollTop = 0;
  }, [colorPickerTarget]);
  const textInputWrapRef = useRef<HTMLDivElement>(null);
  const patternPanelRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const replaceFileInputRef = useRef<HTMLInputElement>(null);
  const maskFileInputRef = useRef<HTMLInputElement>(null);
  const dummyCanvasRef = useRef<HTMLCanvasElement>(document.createElement('canvas'));
  const baseMaskCanvasRef = useRef<HTMLCanvasElement>(document.createElement('canvas')); 
  const fullMaskCanvasRef = useRef<HTMLCanvasElement>(document.createElement('canvas')); 
  const lowerMaskCanvasRef = useRef<HTMLCanvasElement>(document.createElement('canvas'));
  /* 常駐波浪的透明中繼層。預覽動畫每格沿用同一張，避免一秒建立數十張
     全尺寸 Canvas；匯出則使用自己的暫存層，不會與畫面互相覆寫。 */
  const waveObjectCanvasRef = useRef<HTMLCanvasElement>(document.createElement('canvas'));
  const staticObjectTilesRef = useRef(new Map<string, {
    model: any; scale: number; fx: number; font: number; page: string; tile: HTMLCanvasElement; x: number; y: number; used: unknown;
  }>());
  useEffect(() => () => {
    staticObjectTilesRef.current.forEach(v => { v.tile.width = v.tile.height = 0; });
    staticObjectTilesRef.current.clear();
  }, []);
  /** 挖穿的洞裡看到的那張底圖。跟上面幾張一樣重複使用，播動畫時才不會一直配置記憶體 */
  const holeBackdropCanvasRef = useRef<HTMLCanvasElement>(document.createElement('canvas'));
  /* 四周包圍那張「墊在遮罩底下、放大到整張畫布」的底圖。
     整個畫面就它跟畫布一樣大，而且只跟照片、構圖、比例有關 ——
     拖圖案的時候它一格都沒變，卻每一格都要把原圖重新縮一次。存起來重用。 */
  const aroundBdRef = useRef<{ key: string; img: any; cv: HTMLCanvasElement } | null>(null);
  /** 遮罩底稿的快取鑰匙：參數沒變就不重畫那兩張全尺寸畫布 */
  const maskCacheKeyRef = useRef('');
  const cutMaskCacheKeyRef = useRef('');
  /** 拿遮罩底稿做的 pattern（圖片側的圖案填色用）。底稿沒變就沿用同一顆 */
  const basePatRef = useRef<{ key: string; pat: CanvasPattern | null }>({ key: '', pat: null });
  const activePointers = useRef<Map<number, any>>(new Map());
  /** 動畫頁期間鎖住畫布上的所有互動（handlePointerDown 開頭就會擋掉） */
  const motionLockRef = useRef(false);
  const interactionRef = useRef<any>(null);
  const holesRef = useRef<any[]>([]);
  /* 拖曳／雙指縮放圖案時的即時位置。如果每一格都 setHoles，整個編輯器（一萬多行的元件）
     跟著重畫一次 —— 手機上這就是拖圖案「有點卡」的來源。現在手指在動時只改這裡、
     直接重畫畫布與選取框，放手時才交給 React（見 flushMoveNow）。 */
  const liveHolesRef = useRef<any[]|null>(null);
  const livePatternPaintRef = useRef<()=>void>(()=>{});
  const patternFrameRectRef = useRef<SVGRectElement|null>(null);
  const patternFrameGroupRef = useRef<SVGGElement|null>(null);
  /* ── 發光用的暫存畫布，一定要活在畫面之外 ──────────────────────────
     這兩個如果宣告在「畫一張」那支函式裡面當區域變數，**每畫一格
     就重新 new 一張 canvas**：整層那張是整個預覽那麼大（例如 1571×1350），
     光是配置與清空就要搬好幾 MB；一顆圖案那張也是每顆都重來。
     搬成 ref 之後，同一張畫布從頭用到尾，只有尺寸真的變了才重新配置。 */
  const glowLayerRef = useRef<HTMLCanvasElement | null>(null);
  /** 「洞裡看到的那張圖」上次是用什麼參數畫的（見 drawMaskHolesOnTop） */
  const holeBdKeyRef = useRef('');
  /** 「洞裡看到的那一層」畫好的成品（見 drawMaskHolesOnTop）。
      畫布是常駐的 —— 每次重畫都重新配置一張跟預覽一樣大的畫布，
      放大之後那是三千多萬像素（一百多 MB），手機會直接把畫布內容丟掉，
      畫面上就是「遮罩突然整片變黑」。 */
  const holeTopCacheRef = useRef<{
    key: string; c: HTMLCanvasElement; rx: number; ry: number; rw: number; rh: number;
  } | null>(null);
  /** 兩側各自「畫好的那一層光」。只要決定它長相的東西沒變就直接貼（見 glowPass） */
  const glowLayerCacheRef = useRef<Record<string, {
    key: string; c: HTMLCanvasElement; rx: number; ry: number; rw: number; rh: number;
  } | null>>({ image: null, mask: null });
  const linkGlowScratchRef = useRef<HTMLCanvasElement | null>(null);
  // 連結光跟圖案的旋轉、大小無關。在挖掉目前圖案剪影之前就快取，不要放在那個會變動的步驟之後
  const linkLightCacheRef = useRef<Record<string, { key: string; canvas: HTMLCanvasElement }>>({});
  /** 一顆圖案的光暈成品，鍵＝真正決定長相的那幾項（見 glowInto） */
  const glowBmpRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const [brushMode, setBrushMode] = useState<'off' | 'pen' | 'eraser'>('off');
  useEffect(()=>{if(activeTab==='motion'){setBrushMode('off');setObjectBrushChoice(null);}},[activeTab]);
  const [symmetryEnabled, setSymmetryEnabled] = useState(true);
  /* 圖案發光：預設關閉。開啟後每個圖案周圍散出一圈光，
     跟圖片、文字的發光同一種感覺（同一套「三段模糊疊起來」的做法）。 */
  /* 圖案發光改成一根滑桿（畫面上 0～100，0 ＝ 關閉），強度跟圖形的發光同一套：
     滑桿 v → 強度 v×3/100（glowFromUi），光暈半徑 ＝ 圖案大小 × 0.045 × (1,2,3) × 強度。
     glowMode 只是由它推出來的「有沒有開」，舊草稿存的是 glowMode，讀到「開」就當 50
     （跟改版前開啟時的光一模一樣大）。 */
  const [holeGlow, setHoleGlow] = useState(0);
  const glowMode = (holeGlow > 0 ? 'image' : 'off') as 'off' | 'both' | 'mask' | 'image';
  /* 預設就跟遮罩同色 —— 一開就是同步的，
     使用者不必先去動一次遮罩顏色才對得起來。 */
  const [holeGlowColor, setHoleGlowColor] = useState(CREATIVE_GLOW_DEFAULT);
  /** 發光自己的常駐動畫（'none' | 'twinkle' | 'blink' | 'glitch'） */
  const [glowIdle, setGlowIdle] = useState('none');
  /** 發光常駐動畫的幅度（0～100）與速度（20～180，100＝原速） */
  const [glowAmp, setGlowAmp] = useState(100);
  const [glowSpeed, setGlowSpeed] = useState(GLOW_SPEED_DEFAULT.none);
  /* 圖片物件與文字物件的發光，各自也有一組一樣的常駐動畫設定。
     三組完全獨立 —— 同時開著的時候，動畫頁上就會出現三顆分開的按鈕。 */
  const [glowMoImg, setGlowMoImg] = useState({ idle: 'none', amp: 100, speed: GLOW_SPEED_DEFAULT.none });
  const [glowMoText, setGlowMoText] = useState({ idle: 'none', amp: 100, speed: GLOW_SPEED_DEFAULT.none });
  const lastDrawPosRef = useRef<{ x: number, y: number } | null>(null);

  useLayoutEffect(() => {
    if (scrollContainerRef.current) scrollContainerRef.current.scrollTop = 0;
    if (patternPanelRef.current) patternPanelRef.current.scrollTop = 0;
  }, [activeTab, shapeSub, colorPickerTarget]);

  // 選中「自訂文字」時，自動把下方的輸入框捲進視野，並在底下留一點空隙
  useEffect(() => {
    if (activeTab !== 'shape' || shapeSub !== 'shape' || holeType !== 'text') return;
    const el = patternPanelRef.current;
    if (!el) return;
    const id = requestAnimationFrame(() => {
      const target = textInputWrapRef.current;
      if (!target) return;
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    });
    return () => cancelAnimationFrame(id);
  }, [activeTab, shapeSub, holeType]);

  /* 一格上一步 = 圖案 + 浮動物件的整組快照。
     物件的 img 是 DOM 元素，不能走 JSON —— 淺拷貝、img 維持同一個參考。 */
  type Snap = { holes: any[]; objects: any[]; env?: any };
  /* env＝除了圖案與物件以外「所有會改變畫面的設定」：排版、比例、遮罩顏色與紋理、
     自訂遮罩、圖案的各項參數、連線、動畫的種類與參數…
     這一段在元件前段，但像 moShape 那些狀態是後面才宣告的，
     所以「怎麼取 env」與「怎麼套回 env」都放在後面才填進這兩個 ref。 */
  const envSrcRef = useRef<any>({});
  const applyEnvRef = useRef<(e: any) => void>(() => {});
  /* renderToCanvas 宣告在動畫 state 之前，圖案波浪的即時幅度因此走 ref；
     拖滑桿時不重建龐大的繪圖函式，但下一格一定讀到最新數值。 */
  const moShapeAmpRef = useRef(50);
  const moShapeCfgRef = useRef<MoCfg>({
    ...MO_DEFAULT,
    dur: durFromSpeed(30),
    idle: 'pattern-breathe',
    amp: 100,
    speed: patternBreathSpeedFromUi(70),
  });
  const envKey = (e: any) => {
    try {
      return JSON.stringify(e, (k, v) => (v instanceof HTMLImageElement ? v.src.slice(0, 96) : v));
    } catch { return ''; }
  };
  const cloneSnap = (sn: Snap): Snap => ({
    holes: (sn.holes || []).map(h => ({ ...h })),
    objects: (sn.objects || []).map(o => ({ ...o, fx: o.fx ? { ...o.fx } : o.fx })),
    env: sn.env ? { ...sn.env } : { ...envSrcRef.current },
  });
  const sameSnap = (a: Snap, b: Snap) =>
    !!a && !!b && sameHoles(a.holes, b.holes) && objKeyOf(a.objects) === objKeyOf(b.objects)
    && envKey(a.env) === envKey(b.env);

  /* 歷史本身放在 ref 裡、用一個版本號觸發重繪。
     這樣「補記一格 → 馬上退回去」可以在同一個事件裡同步完成，
     不必等 setState 生效 —— 按鈕的亮暗與實際能不能退才不會對不上。 */
  const histRef = useRef<{ history: Snap[]; index: number }>({
    history: [{ holes: [], objects: [] }],
    index: 0,
  });
  const [, bumpHist] = useState(0);
  const syncHist = useCallback(() => bumpHist(n => n + 1), []);
  /** undo/redo 自己造成的狀態變動不能再被記一次 */
  const restoringRef = useRef(false);
  /* 「已經動了、但還沒記進歷史」。滑桿是拖完 400ms 才記，
     可是按鈕必須在動作發生的當下就亮起來，所以另外用這個旗標。 */
  const dirtyRef = useRef(false);
  const [dirty, setDirty] = useState(false);
  const markDirty = useCallback(() => {
    if (dirtyRef.current) return;
    dirtyRef.current = true;
    setDirty(true);
  }, []);

  /** 真的把一格寫進歷史（同步改 histRef，之後才通知重繪） */
  const commitSnap = useCallback((snap: Snap) => {
    const st = histRef.current;
    const sliced = st.history.slice(0, st.index + 1);
    const current = sliced[sliced.length - 1];
    if (current && sameSnap(current, snap)) {
      histRef.current = { history: sliced, index: sliced.length - 1 };
    } else {
      /* 上限交給 pushHistoryEntry 管：留到 500 格，而且第 0 格（最初的樣子）
         永遠不會被丟掉，所以一路按上一步一定回得到原始狀態。 */
      histRef.current = pushHistoryEntry(sliced, sliced.length - 1, snap);
    }
    dirtyRef.current = false;
    setDirty(false);
  }, []);

  const pushHistory = useCallback((newHoles: any[], newObjects?: any[]) => {
    commitSnap(cloneSnap({ holes: newHoles, objects: newObjects ?? objectsRef.current }));
    syncHist();
  }, [commitSnap, syncHist]);

  const resetHistory = useCallback((initialHoles: any[], initialObjects?: any[]) => {
    histRef.current = {
      history: [cloneSnap({ holes: initialHoles, objects: initialObjects ?? objectsRef.current })],
      index: 0,
    };
    dirtyRef.current = false;
    setDirty(false);
    syncHist();
  }, [syncHist]);

  /** 還有一格沒記進去的話先補上（按上一步之前一定要做，不然會退過頭） */
  const flushPending = useCallback(() => {
    if (!dirtyRef.current) return;
    commitSnap(cloneSnap({ holes: holesRef.current, objects: objectsRef.current }));
  }, [commitSnap]);

  const applySnap = (sn: Snap) => {
    restoringRef.current = true;
    if (sn.env) applyEnvRef.current(sn.env);
    setHoles(sn.holes.map(h => ({ ...h })));
    /* 撤銷紀錄裡可能是換下來的舊版本照片（12/8 起換下後會放掉像素）：一律換成現在最清楚的那張，不會出現空白格 */
    setObjects(sn.objects.map(o => {
      const cur = o.src && o.img && !isVideoEl(o.img) ? tierOf(o.src)?.img : undefined;
      return { ...o, ...(cur && cur !== o.img ? { img: cur } : null), fx: o.fx ? { ...o.fx } : o.fx };
    }));
    // 保留選取，除非還原後的狀態裡已經沒有它
    if (selectedObjRef.current && !sn.objects.some(o => o.id === selectedObjRef.current)) setSelectedObj(null);
    if (selectedTarget && !sn.holes.some(h => h.id === selectedTarget || h.id + '_paired' === selectedTarget)) setSelectedTarget(null);
    /* 套用 env 會連帶觸發「換排版就重灑圖案」那類 effect，
       所以要多等幾格再解鎖，中間的連鎖變動都不記進歷史。 */
    setTimeout(() => { restoringRef.current = false; dirtyRef.current = false; setDirty(false); }, 260);
  };

  /** 上一步／下一步：比例、排版、佔比會變的那一步，備好才換（不閃、沒有動畫） */
  const stepTo = (from: Snap | undefined, to: Snap) => {
    const shape = (s?: Snap) => { const e: any = s?.env; return JSON.stringify([e?.layout, e?.canvasRatio, e?.maskScale, e?.photoRegion?.templateIndex, e?.photoRegion?.photos?.length]); };
    if (shape(from) !== shape(to)) switchSmoothlyRef.current(() => applySnap(to)); else applySnap(to);
  };
  const undo = useCallback(() => {
    flushPending();                       // 先把剛做的那一步補進歷史
    const st = histRef.current;
    if (st.index <= 0) { syncHist(); return; }
    const to = st.index - 1;
    stepTo(st.history[st.index], st.history[to]);
    histRef.current = { ...st, index: to };
    syncHist();
  }, [flushPending, syncHist]);

  const redo = useCallback(() => {
    const st = histRef.current;
    if (st.index >= st.history.length - 1) return;
    const to = st.index + 1;
    stepTo(st.history[st.index], st.history[to]);
    histRef.current = { ...st, index: to };
    syncHist();
  }, [syncHist]);

  /* 按鈕的亮暗：只要「已經動了但還沒記」也算可以上一步，
     所以動作一發生按鈕就亮，不用等那 400ms。 */
  const canUndo = histRef.current.index > 0 || dirty;
  const canRedo = !dirty && histRef.current.index < histRef.current.history.length - 1;

  useEffect(() => { holesRef.current = holes; }, [holes]);

  /* 物件的新增／刪除／編輯／移動／縮放都要能上一步。
     拖曳與滑桿是連續變動，所以等「停下來 400ms」再記一格 ——
     結果就是只記到鬆手時的那一組參數，中間的過程不會塞滿歷史。 */
  const objHistoryReadyRef = useRef(false);
  useEffect(() => {
    if (!imageState) return;
    if (!objHistoryReadyRef.current) { objHistoryReadyRef.current = true; return; }
    if (restoringRef.current) return;
    /* 跟歷史目前那一格一模一樣（例如照片換成更清楚的那一張，見 utils/photoTiers：只換了畫用的那張）：
       沒有任何可以上一步的東西，按鈕不要亮 */
    const cur = histRef.current.history[histRef.current.index];
    if (cur && objKeyOf(cur.objects) === objKeyOf(objects) && sameHoles(cur.holes, holesRef.current)) {
      if (dirtyRef.current) { dirtyRef.current = false; setDirty(false); }
      return;
    }
    markDirty();                                   // 按鈕當下就要亮
    const t = setTimeout(() => {
      if (!restoringRef.current) pushHistory(holesRef.current, objectsRef.current);
    }, 400);
    return () => clearTimeout(t);
  }, [objects, imageState, pushHistory, markDirty]);

  // ---- 跳出應用再回來還在：參數自動存檔 ----
  // 照片本身由 App 那邊存進 IndexedDB（跟其他工具共用一份草稿），
  // 這裡只負責把面板上的設定存起來、以及接續時套回去。
  const restoredRef = useRef(false);
  useEffect(() => {
    /* 必須等底圖建立 baseW/baseH 後才恢復。在空畫布階段先套位置的話，
       隨後的底圖初始化又隨機生成一次圖案，保存的位置便被覆蓋。 */
    if (restoredRef.current || !initialState || !imageState) return;
    restoredRef.current = true;
    restoringRef.current = true;
    const st = initialState;
    if (st.__completeDraft === 1) {
      const maskSrc = st.maskImageState?.src;
      /* 先套純數據；自訂遮罩要等 Image 解碼完成後再放入畫布，不能把數據庫
         還原出的普通對象當成 CanvasImageSource，否則會直接造成黑屏。 */
      applyEnvRef.current({ ...st, maskImageState: null });
      if (maskSrc) {
        const restoredMask = new Image();
        restoredMask.onload = () => {
          maskDraftUrlRef.current = maskSrc;
          setMaskImageState({ img: restoredMask, src: maskSrc });
        };
        restoredMask.src = maskSrc;
      }
    }
    if (st.layout !== undefined) setLayout(st.layout);
    if (st.photoRegion?.photos?.length && st.__completeDraft !== 1) {
      const epoch = ++photoRegionEpoch.current;
      void loadRegion(st.photoRegion).then(region => {
        if (epoch === photoRegionEpoch.current) setPhotoRegion(region);
      }).catch(error => console.error('Photo region restore failed', error));
    }
    if (st.maskScale !== undefined) setMaskScale(st.maskScale);
    if (isCanvasRatio(st.canvasRatio)) setCanvasRatio(st.canvasRatio);
    setCanvasRatioBeforeFull(isCanvasRatio(st.canvasRatioBeforeFull)?st.canvasRatioBeforeFull:null);
    if (st.holeType !== undefined) setHoleType(st.holeType);
    if (st.customText !== undefined) setCustomText(st.customText);
    if (st.holeSize !== undefined) setHoleSize(st.holeSize);
    if (st.sizeJitter !== undefined) setSizeJitter(st.sizeJitter);
    if (st.holeAngle !== undefined) setHoleAngle(st.holeAngle);
    if (st.holeCount !== undefined) setHoleCount(Math.min(30, Math.max(0, st.holeCount)));
    /* 舊版並排排版的圖案是成對的（side 'both'）。現在不成對了，讀到舊作品時
       拆成一顆挖空、一顆實心兩顆獨立的圖案 —— 畫面不變。 */
    const lay0 = st.layout || layout;
    const loadedHoles = !Array.isArray(st.holes) ? null : lay0 !== AROUND && lay0 !== FULL
      ? st.holes.flatMap((h: any) => (h.side || 'both') === 'both'
        ? [{ ...h, id: h.id + '_img', side: 'image' }, { ...h, id: h.id + '_msk', side: 'mask' }] : [h])
      : st.holes;
    if (loadedHoles) setHoles(loadedHoles);
    if (st.maskColor !== undefined) setMaskColor(st.maskColor);
    if (st.patternType !== undefined) setPatternType(st.patternType);
    if (st.dotColor !== undefined) setDotPick(autoTex(st.dotColor, st.maskColor ?? maskColor, texDotColorFor));
    if (st.dotSize !== undefined) setDotSize(st.dotSize);
    if (st.dotGap !== undefined) setDotGap(st.dotGap);
    setDotSquash(st.dotSquash ?? 50);
    if (st.stripeN !== undefined) setStripeN(st.stripeN);
    if (/^(h|v|g[\d.]+)$/.test(st.stripeDir ?? '')) setStripeDir(st.stripeDir);   // g30＝格紋的角度
    if (st.stripeA !== undefined) setStripeAPick(autoTex(st.stripeA, st.maskColor ?? maskColor, texStripeColorFor));
    if (st.stripeB !== undefined) setStripeBPick(!st.stripeB || String(st.stripeB).toUpperCase() === '#FFFFFF' ? null : st.stripeB);
    if (st.symmetryEnabled !== undefined) setSymmetryEnabled(st.symmetryEnabled);
    // 'mask' 是舊版才有的選項，讀到就當「開啟」
    if (st.holeGlow !== undefined) setHoleGlow(st.holeGlow);
    else if (st.glowMode !== undefined) setHoleGlow(st.glowMode === 'off' ? 0 : HOLE_GLOW_LEGACY_ON);
    if (st.holeGlowColor !== undefined) setHoleGlowColor(st.holeGlowColor);
    if (st.glowIdle !== undefined) setGlowIdle(st.glowIdle);
    if (st.glowAmp !== undefined) setGlowAmp(st.glowAmp);
    if (st.glowSpeed !== undefined) setGlowSpeed(st.glowSpeed);
    if (st.glowMoImg) setGlowMoImg(st.glowMoImg);
    if (st.glowMoText) setGlowMoText(st.glowMoText);
    if (st.linkMode === 'none' || st.linkMode === 'solid' || st.linkMode === 'dash') setLinkMode(st.linkMode);
    if (st.linkColor !== undefined) setLinkColor(st.linkColor);
    /* 新增進來的內容（圖片／文字／圖形）。
       文字與圖形本身就是純資料，放回去就完整了；圖片少了 img（那是 DOM 元素，
       存不進去），所以先把物件放上去、再照 src 各自把照片載回來，
       載好一張就補一張 —— 不必等全部載完，畫面不會空在那裡。 */
    if (Array.isArray(st.objects) && st.objects.length) {
      setObjects(st.objects.map((o: any) => ({ ...o })));
      st.objects.forEach((o: any) => {
        if (o.type !== 'image' || !o.src) return;
        const put = (el: any) => setObjects(prev => prev.map(z => (z.id === o.id ? { ...z, img: el } : z)));
        // 影片物件：vid 這個旗標是純資料，存得進去也讀得回來
        if (o.vid) {
          loadVideoEl(o.src)
            .then(v => { bornVidsRef.current.add(v); enablePreviewAudio(v, o.src); put(v); })
            .catch(() => { /* 讀不回來就留一個空框 */ });
          return;
        }
        const im = new Image();
        im.onload = () => put(im);
        im.src = o.src;
      });
    }
    /* 不論來自自動草稿還是歷史項目，進入時都從乾淨的未選中畫面開始。 */
    setSelectedObj(null);
    setSelectedTarget(null);
    setShapeSel(null);
    /* 等同一批 state 完成後，把恢復後的內容設為歷史基線。
       之後只有真正的新編輯會讓返回鍵詢問是否保存。 */
    const settle = window.setTimeout(() => {
      resetHistory(
        loadedHoles || holesRef.current,
        Array.isArray(st.objects) ? st.objects : objectsRef.current,
      );
      restoringRef.current = false;
    }, 320);
    return () => {
      window.clearTimeout(settle);
      restoringRef.current = false;
    };
  }, [initialState, imageState, resetHistory]);

  // 自動與手動儲存共用完整快照，還原時才會套用構圖、遮罩與動畫設定。
  const buildCollageDraft = useCallback(() => {
    const { selectedObj, selectedTarget, ...env } = envSrcRef.current || {};
    const mask = env.maskImageState;
    return {
      ...env,
      photoRegion: photoRegionRef.current,
      maskImageState: mask?.src ? { src: mask.src } : null,
      __completeDraft: 1,
      simple: simple ? 1 : 0,
      holes: holesRef.current.map(h => ({ ...h })),
      objects: objectsRef.current.map(({ img, ...rest }) => rest),
      __histKey: histKey || initialState?.__histKey || null,
    };
  }, [simple, histKey, initialState]);

  useEffect(() => {
    if (!imageState) return;
    let waited = 0;
    const persistLatest = () => {
      /* 手指還在畫面上就先等：東西多時打包一次草稿會讓縮放、拖動頓一格。最多等三次，手指狀態萬一沒清掉也照樣會存 */
      if ((activePointers.current.size > 0 || regionTouches.current.size > 0) && waited < 3) { waited++; return; } waited = 0;
      /* 初次只匯入底圖不算編輯。只有歷史已前進、尚有未入歷史的變更，
         或本來就是恢復中的已編輯專案，才建立下次啟動的恢復提示。 */
      const hasEditedContent =
        Boolean(initialState) || histRef.current.index > 0 || dirtyRef.current;
      if (!hasEditedContent || leavingRef.current || restoringRef.current) return;
      const withPhoto = !collagePhotoSavedRef.current ? photoUrlRef.current : null;
      void saveToolDraft('collage', withPhoto, buildCollageDraft()).then(ok => {
        if (withPhoto && ok && photoUrlRef.current === withPhoto) collagePhotoSavedRef.current = true;
      });
    };
    /* 首次恢復的 setState 要先完成；第一份新快照從一秒後開始寫，避免預設值
       在同一輪 effect 中覆蓋剛載入的草稿。 */
    const timer = window.setInterval(persistLatest, 1000);
    return () => window.clearInterval(timer);
  }, [imageState, initialState, buildCollageDraft]);

  const parentOwnsImportCover = useRef(Boolean(onInitialImportSettled)).current;
  useEffect(() => {
    let alive = true;
    if (initialFile) {
      const e = { target: { files: [initialFile, ...(initialExtras || [])] } } as any;
      /* 照片還在準備（解碼、做合適的解析度）時，接著主頁的導入畫面一樣顯示純黑底＋圓環，
         照片畫上去之後才收掉 —— 不會先露出一片黑的空舞台 */
      setImportBusy(true);
      void Promise.resolve(handleImageUpload(e, initialTemplate ?? undefined)).catch(() => {}).then(async () => {
        /* 12/8 使用者：進來時照片要已經全部好，不要一張一張出現。等版面量好（兩格），每張換成預覽要的清楚版本（最多 6 秒）
           並解碼好，畫完整張，才收讀取中畫面 */
        await new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r())));
        const preview = previewScaleRef.current / SUPERSAMPLE;
        const swapped = await Promise.race([ensureTiersRef.current(preview, false, false, undefined, true), new Promise<boolean>(r => setTimeout(() => r(true), 6000))]).catch(() => true);
        /* 12/15 re85～88：4 張 4800 萬像素時，讀取中收掉那一刻有兩張還沒解碼進來（之後才冒出來）。
           每一格的照片都解碼好了才往下（最多 6 秒），沒到齊時下面一定重畫一次 */
        let late = false;
        { const t0 = performance.now(); const all = () => (photoRegionRef.current?.photos || []).every(p => !p.src || (decodedRegionPhotos.current.get(p.src) as HTMLImageElement | undefined)?.naturalWidth);
          while (!all() && performance.now() - t0 < 6000) { late = true; await new Promise(r => setTimeout(r, 50)); } }
        await Promise.all([...decodedRegionPhotos.current.values()].map(im => (im as HTMLImageElement)?.decode?.().catch(() => {}) ?? Promise.resolve()));
        if (swapped || late) { regionPaintRef.current?.(); await new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))); }
        stabilityCrumb(`導入：照片解碼${late ? '有晚到的（等到了）' : '一次到齊'}`, true);
        /* 12/14 re77：原生照片層接手時，網頁不會把照片升到清楚版（交給原生從原圖畫），上面幾乎立刻就好 →
           讀取中收掉時原生還在解 4800 萬像素，畫面整片黑。再等原生真的把每張畫出來（最多 5 秒，原生沒開就不等） */
        if (nativeCollageLayerWanted()) {
          const ps = (photoRegionRef.current?.photos || []).map(p => nativeCellPath(p)).filter((x): x is string => !!x);
          /* 12/15 re89 截圖：收掉那一刻星星出來了、4 張照片全黑（原生還沒畫）。第一次等可能因為網頁那一格暫時不交給原生而提早放行 →
             沒等到就再等一次；等到之後再多等原生真的上屏的兩格 */
          if (ps.length) { const t0 = performance.now(); let ok = await nativeLayerRef.current?.whenDrawn(ps, 8000);
            if (!ok && performance.now() - t0 < 7000) ok = await nativeLayerRef.current?.whenDrawn(ps, 8000 - (performance.now() - t0));
            if (ok) await new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r())));
            stabilityCrumb(`導入：原生照片${ok ? '都畫好了' : '等逾時'}（${Math.round(performance.now() - t0)}ms）`, true); }
        }
        /* 影片也一樣：畫面上每一支影片那一塊真的畫出來了（不是黑的）才收，最多再等 8 秒 */
        { const vids = () => [imageStateRef.current?.img, ...objectsRef.current.map((o: any) => o.img)].filter(isVideoEl), t0 = performance.now();
          if (vids().length) { while (!vids().every(videoPainted) && performance.now() - t0 < 8000) await new Promise<void>(r => requestAnimationFrame(() => r()));
            /* 12/26 使用者：連旁邊的色塊遮罩都慢出來。影片、色塊、圖案在同一張畫布上，網頁只是「交代」顯示晶片去畫，
               影片剛接上時晶片那邊會排隊，整張畫布就晚上螢幕。所以重畫一次、真的從那張畫布讀一小塊回來（讀得到＝晶片畫完了），
               連續兩次都有東西，再等它上屏兩格才收 */
            if (!(globalThis as any).__abaiQANoStageCheck) { let good = 0; while (good < 2 && performance.now() - t0 < 8000) { regionPaintRef.current?.(); await new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r())));
              const cv = canvasRef.current; good = cv && cv.width > 1 && (vids().every(v => isDark(v)) || !isDark(cv)) ? good + 1 : 0; } }
            await new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r())));
            stabilityCrumb(`導入：影片${vids().every(videoPainted) ? '都有畫面了' : '等逾時'}（${Math.round(performance.now() - t0)}ms）`, true); } }
        /* 先打開舞台、等它上屏，才收載入動畫：中間絕對不能有一段什麼都看不到 */
        if (!(globalThis as any).__abaiQANoStageCheck) { revealStage(); await new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))); }
        stabilityCrumb('導入：照片都準備好了，收掉讀取中', true);
      }).finally(() => {
        requestAnimationFrame(() => requestAnimationFrame(() => {
          if (!alive) return;
          setImportBusy(false);
          onInitialImportSettled?.(initialFile);
        }));
      });
    }
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFile]);

  /** 目前第一張照片的 object URL。仍被多張排版引用時不能提早回收。
      刻意**不**在元件收掉時一併回收：StrictMode 會「掛載→清理→再掛載」，
      那個清理會在照片還在用的時候就把網址收掉，草稿於是又讀不到了
      （正是這裡本來要修的那個 bug）。最後那一張留到分頁關掉為止，
      跟編輯、美顏兩個工具的做法一致。 */
  const photoUrlRef = useRef<string | null>(null);
  /** 底圖（photoUrlRef）是不是已經真的存進草稿了；沒有的話自動存檔要連底圖一起存 */
  const collagePhotoSavedRef = useRef(false);
  /* 這個工具替導入的照片／影片開的檔案網址。網址還在，瀏覽器就得一直扣著整份原始檔（一張 3～10MB）——
     以前離開工具沒有收，反覆「拼圖 → 存檔 → 回主頁 → 再導入」每一輪都留下一整批原檔，
     幾輪之後 iPhone 就把頁面殺掉（閃退）。離開時全部收掉；延後一下是讓還在讀的草稿存檔讀完 */
  const ownedUrls = useRef(new Set<string>());
  const ownUrl = (f: Blob) => { const u = URL.createObjectURL(f); ownedUrls.current.add(u); return u; };
  /* StrictMode 的「掛載→清理→再掛載」不能真的收（照片還在用，見上面 photoUrlRef 的說明）：
     清理時只排定 15 秒後檢查，那時工具又掛回來了（alive）就什麼都不做 */
  const urlsAlive = useRef(true);
  useEffect(() => {
    urlsAlive.current = true;
    const alive = urlsAlive, owned = ownedUrls.current;
    return () => { alive.current = false; revokeOwnedLater(alive, owned); };
  }, []);
  /** 現在當底的那一段影片（沒有影片就是 null）。換底、離開時要收掉。 */
  const baseVidRef = useRef<HTMLVideoElement | null>(null);

  const addMediaFilesRef = useRef<(files: File[], after?: Promise<boolean>) => Promise<void>>(async () => {});
  const [importBusy, setImportBusy] = useState(Boolean(initialFile));
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>, template?: CollageTemplate) => {
    /* 先把元素抓起來再 await —— 這支現在是非同步的，等解碼回來之後
       才去碰 e.target 會依賴「事件物件還活著」。React 19 不回收事件所以
       其實沒事，但抓起來就完全不用依賴那件事。
       （從 initialFile 那支 effect 呼叫時 e 是自己造的假物件，一樣沒問題。） */
    const inputEl = e.target as HTMLInputElement;
    const preserveLayout = Boolean(template) || inputEl === replaceFileInputRef.current;
    /* 第一個檔案當底（照片或影片都可以）。底是影片時，其餘的檔案變成浮動物件；
       底是照片時，其餘的照片照舊排進圖片排版，影片則變成浮動物件（影片不能當格子）。 */
    const allPicked = (Array.from(inputEl.files || []) as File[]).slice(0, CREATIVE_PHOTO_LIMIT);
    const baseIsVideo = !!allPicked[0] && isVideoFile(allPicked[0]);
    const extraVideos = baseIsVideo ? allPicked.slice(1) : allPicked.slice(1).filter(f => isVideoFile(f));
    const rawPicked = baseIsVideo ? allPicked.slice(0, 1) : allPicked.filter(f => !isVideoFile(f));
    if (!rawPicked.length) { inputEl.value = ''; return; }
    const epoch = ++photoImportEpoch.current;
    ++photoRegionEpoch.current;
    /* RAW／HEIC／TIFF 先解成一般 JPEG（影片與一般 JPEG 原樣放行）。
       不解的話 <img> 根本載不出來，畫面就是空白。 */
    const picked: { src: string; type: string }[] = [];
    for (const item of rawPicked) {
      if (baseIsVideo) {
        picked.push({ src: ownUrl(item), type: item.type });
        continue;
      }
      if (isNative() && isRawFile(item)) {
        try {
          // The developed JPEG already lives on disk. Reuse that URL for the
          // preview, source tiers and draft instead of making a second Blob.
          const t0 = performance.now();
          stabilityLog(`創意拼圖導入 RAW：${item.name}（${(item.size / 1048576).toFixed(1)}MB）開始沖洗`);
          const src = await processImageFile(item);
          stabilityLog(`創意拼圖導入 RAW：${item.name} 沖好，${Math.round(performance.now() - t0)}ms`);
          if (src.startsWith('blob:')) ownedUrls.current.add(src);
          picked.push({ src, type: 'image/jpeg' });
        } catch {
          picked.push({ src: ownUrl(await (await import('../utils/nativeBridge')).hydrateNativeFile(item)), type: item.type });
        }
        continue;
      }
      const [file] = await normalizeImageFiles([item]);
      picked.push({ src: ownUrl(file), type: file.type });
    }
    const url = picked[0].src;
    /* 這張照片就是草稿要存的那張（回來才接得回去）。
       saveDraft 內部是 `fetch(url)` 把位元組讀進 IndexedDB —— 那是非同步的，
       所以這個網址在讀完之前不能回收。不能 img.onload 一觸發就 revoke，
       小張的圖解碼比讀取還快，那個 fetch 就拿到 ERR_FILE_NOT_FOUND、
       被 catch 吞掉，草稿於是存不到照片。

       但也不能乾脆都不回收 —— 一次工作階段換十幾張照片的話，
       每一張的原始位元組都會被那個沒回收的網址一直扣著（一張 5MB 就是 5MB）。
       折衷：只留「現在這一張」，換下一張的時候才把上一張收掉。
       那時候上一張的草稿早就讀完了，不會再有人用到它。 */
    if (photoUrlRef.current && photoUrlRef.current !== url && !photoRegionRef.current?.photos.some(p => p.src === photoUrlRef.current)) {
      try { URL.revokeObjectURL(photoUrlRef.current); } catch { /* 收過了就算了 */ }
    }
    photoUrlRef.current = url;
    collagePhotoSavedRef.current = false;
    // 接回舊草稿或換底圖時，保留完整舊版直到下一次照片和版面一起寫入。
    if (!initialState && !imageStateRef.current) void saveToolDraft('collage', url, null, false).then(ok => { if (ok && photoUrlRef.current === url) collagePhotoSavedRef.current = true; }, () => {});
    /* 照片跟影片只差在「怎麼把來源生出來」，生出來之後的擺放完全一樣 ——
       所以擺放這一段抽出來共用，兩條路走的是同一份程式碼。
       w0 / h0 一定要傳進來：影片的原始尺寸在 videoWidth / videoHeight，
       不是 width / height（那兩個是版面用的）。 */
    const place = (src: HTMLImageElement | HTMLVideoElement, w0: number, h0: number, grouped = false) => {
      /* 工作尺寸、排版／比例／圖案數量的切換、底圖位置：utils/collageActions.placeBasePhoto（原生拼圖畫面同一份） */
      const r = placeBasePhoto({ layout, canvasRatio, canvasRatioBeforeFull, maskScale, holeCount, fullCount: fullCountRef.current, otherCount: otherCountRef.current,
        preserveLayout, simple, grouped }, w0, h0);
      // 換掉舊的那一段影片：不收的話它會一直在背景解碼，白吃記憶體與電
      if (baseVidRef.current && baseVidRef.current !== src) {
        bornVidsRef.current.delete(baseVidRef.current);
        releaseVideoEl(baseVidRef.current);
      }
      baseVidRef.current = isVideoEl(src) ? src : null;
      if (baseVidRef.current) bornVidsRef.current.add(baseVidRef.current);
      setImageState({ img: src, ...r.imageState, vid: isVideoEl(src) });
      /* 創意拼圖：一張、好幾張都預設排版那一排的第二個（右側遮罩）。簡易拼圖沒有遮罩，一律滿版。
         滿版固定 3:4，原本的比例記起來，離開滿版時還原；兩邊的圖案數量各記各的。 */
      if (r.canvasRatioBeforeFull !== canvasRatioBeforeFull) setCanvasRatioBeforeFull(r.canvasRatioBeforeFull as any);
      if (r.canvasRatio !== canvasRatio) setCanvasRatio(r.canvasRatio as any);
      fullCountRef.current = r.fullCount; otherCountRef.current = r.otherCount;
      if (r.holeCount !== holeCount) setHoleCount(r.holeCount);
      setImageTransform(r.imageTransform);
      if (!preserveLayout) setLayout(r.layout);
      setBaseSelected(false);
      setSelectedTarget(null);
    };
    /* 剩下的影片（或底是影片時剩下的全部）加成浮動物件：跟底同時開始讀（不排隊），等底那一輪畫好
       （版面尺寸換好）才放上去，物件才會在新底的正中間。這支函式等它們都放好才算導入完，
       「讀取中」才收掉 —— 12/25 使用者：以前底是影片時根本沒有等，一收掉就是一片黑 */
    let baseSettled!: (ok: boolean) => void; const baseReady = new Promise<boolean>(r => { baseSettled = r; });
    const extras = extraVideos.length ? addMediaFilesRef.current(extraVideos, baseReady).catch(() => {}) : Promise.resolve();
    const addExtras = async (base: any) => {
      const t0 = performance.now(), frame = () => new Promise<void>(r => requestAnimationFrame(() => r()));
      while (imageStateRef.current?.img !== base && performance.now() - t0 < 600) await frame();
      await frame(); baseSettled(epoch === photoImportEpoch.current); await extras;
    };
    if (baseIsVideo) {
      inputEl.value = '';
      let v: HTMLVideoElement;
      try { v = await loadVideoEl(url); }
      catch { baseSettled(false); alert('影片讀取失敗'); return; }
      if (epoch !== photoImportEpoch.current) { baseSettled(false); releaseVideoEl(v); return; }
      enablePreviewAudio(v, url);   // 編輯時聽得到這段影片的聲音（App 裡）
      place(v, v.videoWidth, v.videoHeight);
      /* 第一格：編輯面板的濾鏡／特效卡片拿它畫縮圖（影片網址畫不出卡片） */
      void videoPoster(url).then(poster => { if (poster) setBaseVidPoster({ img: v, poster, src: url }); });
      await addExtras(v);
      return;
    }
    try {
      /* 每張只做成品用得到的解析度（見 utils/photoTiers）：width/height 一律是原圖尺寸，
         排版、裁切、存檔尺寸一律照原圖算；需要更清楚時（放大、存檔）會自動從原檔換上 */
      const start = picked.length > 1 ? TIER_MULTI_START : TIER_SINGLE_START;
      const photos = await Promise.all(picked.map(({ src, type }) => openTiered(src, type, start).then(t => {
        decodedRegionPhotos.current.set(src, t.img);
        return { src, width: t.ow, height: t.oh };
      })));
      if (epoch !== photoImportEpoch.current) { baseSettled(false); return; }
      const region: PhotoRegion = { photos, arrangement: 'grid', templateIndex: 0, multi: photos.length > 1, landscape: photos[0].width > photos[0].height };
      setPhotoRegion(template ? changePhotoTemplate(region, template.count, template.layout) : region);
      (setRegionAll(false),setSelectedRegionPhoto(null));
      const img = decodedRegionPhotos.current.get(url)!;
      place(img, photos[0].width, photos[0].height, Boolean(template) || photos.length > 1);
      await addExtras(img);
    } catch (error) {
      baseSettled(false);
      console.error('Creative photo region import failed', error);
      alert('圖片讀取失敗，請重新選擇圖片');
    }
    inputEl.value = '';
  };

  const handleMaskImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      if (!imageState) return;
      if (maskDraftUrlRef.current && maskDraftUrlRef.current !== url) {
        try { URL.revokeObjectURL(maskDraftUrlRef.current); } catch { /* ignore */ }
      }
      maskDraftUrlRef.current = url;
      setMaskImageState({ img, src: url });
      // 初始擺放在 utils/collageActions（原生拼圖畫面同一份）
      setMaskTransform(customMaskTransform(layout, imageState.baseW, imageState.baseH, maskScale, canvasRatio, img.width, img.height));
      setMaskSelected(false);
      setSelectedTarget(null);
    };
    img.src = url;
    e.target.value = '';
  };

  /* 第一次選到某些圖案會閃一下：圖片類（從圖形借來的模糊圖案等）的圖要先解碼、
     字形類要等字型載入 —— 在 iPhone 上這兩件事都是非同步的，換過去的那一格畫面
     還沒有圖、字，挖空的洞整個消失，下一格才又出現。所以先把它準備好再換。
     手指一按下（pointerdown）就開始準備，通常放開時已經好了，感覺不到等待。 */
  const patternPrepRef = useRef(new Map<string, Promise<void>>());
  const latestPatternPickRef = useRef('');
  const preparePatternRef = useRef<((id: string) => Promise<void> | null) | null>(null);
  const preparePattern = (id: string): Promise<void> | null => {
    const cached = patternPrepRef.current.get(id);
    if (cached) return cached;
    const jobs: Promise<unknown>[] = [];
    if (isImageHole(id)) {
      const im = getHoleImg(id);
      if (im && !(im.complete && im.naturalWidth)) jobs.push(im.decode ? im.decode().catch(() => {}) : new Promise(r => { im.addEventListener('load', r, { once: true }); im.addEventListener('error', r, { once: true }); }));
    } else if (isTextHole(id) && id !== 'text') {
      const fonts = (document as any).fonts;
      const font = glyphFont(id, 40);
      if (fonts?.check && !fonts.check(font)) jobs.push(fonts.load(font).catch(() => {}));
    }
    if (!jobs.length) return null;
    // 最多等 600ms：字型或圖真的載不到時也不能卡住選單
    const p = Promise.race([Promise.all(jobs).then(() => {}), new Promise<void>(r => setTimeout(r, 600))]);
    patternPrepRef.current.set(id, p);
    return p;
  };
  preparePatternRef.current = preparePattern;
  const handleShapeClick = (id: string) => {
    const prep = preparePattern(id);
    latestPatternPickRef.current = id;
    if (prep) { void prep.then(() => { if (latestPatternPickRef.current === id) applyShapeClick(id); }); return; }
    applyShapeClick(id);
  };
  const applyShapeClick = (id: string) => {
    if (id === 'text') requestAnimationFrame(() => {
      const panel = patternPanelRef.current;
      panel?.scrollTo({ top: panel.scrollHeight, behavior: 'smooth' });
    });
    /* 每種圖案都有自己固定的起始大小（utils/patternDefaults.ts）。
       沒列到的如果「沿用上一個圖案的大小」，從大的切過去就一直是大的，
       來回切換看起來越變越大；現在沒列到的一律回到 25。
       四周包圍進來時大小會補 +10（見排版按鈕），換圖案也要照樣補上 ——
       不然在包圍裡換一次圖案、再離開，就會比原本小 10。 */
    const next = pickPattern(layout, id, patternSizes);   // utils/collageActions（原生拼圖畫面同一份）
    setHoleSize(next.holeSize);
    setHoleType(next.holeType);
  };

  /* record='reset' 清空歷史（換照片）｜'push' 自己記一格｜'none' 不記
     （換排版走 'none'：排版與圖案是同一個動作，交給下面那個防抖的
       env 監看器一起記成「一格」，不然一次操作會佔掉兩格上一步） */
  const generateRandomHoles = useCallback((isInitial: boolean = false, layoutOverride?: string,
                                           record: 'reset' | 'push' | 'none' = isInitial ? 'reset' : 'push',
                                           countOverride?: number, ratioOverride?:CanvasRatio) => {
    if (!imageState) return;
    /* 灑法本身在 utils/collageHoleGen（原生拼圖畫面呼叫同一份） */
    const newHoles = randomHoles({ imageState, holeSize, layout: layoutOverride || layout, maskScale, canvasRatio: ratioOverride || canvasRatio,
      count: countOverride ?? holeCount });
    setHoles(newHoles);
    if (record === 'reset') resetHistory(newHoles);
    /* 12/16 流暢度「隨機圖案」第一格 53ms（上限 50）：上一步紀錄晚一格再記，新圖案那一格只重畫一次（跟關對稱同一招） */
    else if (record === 'push') setTimeout(() => pushHistory(newHoles), 0);
  }, [imageState, holeCount, holeSize, sizeJitter, pushHistory, resetHistory, symmetryEnabled, layout, maskScale, canvasRatio]);

  /* 對稱鎖定：本來是 header 上的一顆按鈕，現在收進三個點的選單裡。
     邏輯完全沒動 —— 關掉就把 side:'both' 的圖案拆成 image/mask 兩顆，
     開回來就合併；沒改到東西就不佔一格上一步。 */
  const toggleSymmetry = useCallback(() => {
    if (layout === AROUND) return;
    setSymmetryEnabled(prev => {
      const next = !prev;
      if (!next) {
        const decoupled: any[] = [];
        holesRef.current.forEach(h => {
          const side = h.side || 'both';
          if (side === 'both') {
            decoupled.push({ ...h, id: h.id + '_img', side: 'image' });
            decoupled.push({ ...h, id: h.id + '_msk', side: 'mask' });
          } else decoupled.push(h);
        });
        /* 一定要寫回去。這裡不能拿 sameHoles 擋著 —— 它比的是「畫出來
           長什麼樣」，而拆開前後畫面本來就一樣，所以永遠成立、狀態從來
           沒被換掉，兩顆還是黏在同一筆資料上（那正是「關掉對稱還是會一起動」）。
           畫面沒變的時候只是不佔一格上一步，資料照換。 */
        const before = holesRef.current;
        holesRef.current = decoupled;
        setHoles(decoupled);
        if (!sameHoles(decoupled, before)) setTimeout(() => pushHistory(decoupled), 0);
      } else {
        const combined: any[] = [];
        const seenBaseIds = new Set<string>();
        const before = holesRef.current;
        before.forEach(h => {
          const side = h.side || 'both';
          if (side === 'mask') return;                   // 只在遮罩上、沒有對稱夥伴的：刪掉
          const baseId = h.id.replace(/_img$|_msk$/, '');
          if (seenBaseIds.has(baseId)) return;
          combined.push({ ...h, id: baseId, side: 'both' });
          seenBaseIds.add(baseId);
        });
        holesRef.current = combined;
        setHoles(combined);
        if (!sameHoles(combined, before)) setTimeout(() => pushHistory(combined), 0);
      }
      return next;
    });
  }, [layout, pushHistory]);

  /* 只有「換一張照片」才把歷史清掉。改「數量」也會重灑圖案，
     但那是一次可以上一步的操作，不該把之前做過的事一起抹掉。 */
  const histImageRef = useRef<any>(null);
  /** 「數量」滑桿按下去那一刻的數量和圖案：放手時數字沒變就把圖案放回去、不記上一步；變了就只記一格 */
  const holeCountDrag = useRef<{ start: number; holes: any[] } | null>(null);
  const holeCountNow = useRef(holeCount); holeCountNow.current = holeCount;
  const onHoleCountChange = (v: number) => {
    if (!holeCountDrag.current) holeCountDrag.current = { start: holeCountNow.current, holes: holesRef.current };
    setHoleCount(v);
  };
  const onHoleCountCommit = () => {
    /* 最後一格的重灑要先跑完（effect 在這一輪 render 之後），再判斷 */
    window.setTimeout(() => {
      const d = holeCountDrag.current; holeCountDrag.current = null;
      if (!d) return;
      if (holeCountNow.current === d.start) { setHoles(d.holes); return; }
      pushHistory(holesRef.current);
    }, 0);
  };
  useEffect(() => { 
    setSelectedTarget(null);
    const fresh = histImageRef.current !== imageState;
    histImageRef.current = imageState;
    /* 還原上一步時「數量」也會跟著回到舊值，但圖案本身已經從快照拿回來了 ——
       這時候再重灑一次就會變成一組全新的隨機圖案，上一步就等於回不去。 */
    if (restoringRef.current) {
      /* 恢復草稿的第一張底圖也不能重撒圖案；保存座標會由上面的恢復 effect 套回。 */
      if (initialState) return;
      if (!fresh) return;
    }
    /* 正在拖「數量」滑桿：每一格照樣重灑（看得到），但不記上一步；放手時只記一格（見 holeCountDrag） */
    generateRandomHoles(fresh, undefined, fresh ? 'reset' : holeCountDrag.current ? 'none' : 'push');
    /* 這裡刻意「不」放 layout：換排版時是在按鈕裡跟 setLayout 同一批更新
       一起重灑的，放進來反而會多跑一輪 —— 那多出來的一格畫面就是
       「新版面配舊座標的圖案」，看起來就是閃一下。 */
  }, [imageState, holeCount, initialState]);

  const getLayoutOffsets = useCallback(() => {
    if (!imageState) return null;
    let { baseW: bw, baseH: bh } = imageState;
    /* 拖佔比滑桿的期間用即時的佔比（畫布已經照它畫了）：選中框、工具列、命中判斷才跟畫面對得上。放開後即時值清空，回到狀態值。 */
    return layoutGeometry(layout, bw, bh, liveMaskScale.current ?? maskScale, liveRatio.current ?? canvasRatio);
  }, [imageState, layout, maskScale, canvasRatio]);
  getLayoutOffsetsRef.current = getLayoutOffsets;
  /** 拖佔比的期間，物件在畫面上的位置：跟畫布（renderToCanvas）完全同一個換算 ——
      物件中心照新舊版面的寬高比例搬過去。選中框、控制點、工具列用它才會跟著物件走。 */
  const liveObjectOf = <T extends { x: number; y: number; w: number; h: number }>(ob: T): T => {
    // 貼圖滑桿拖動中：選取框與工具列照「正在拖的值」畫（粗細、間距會改框的大小）
    const lv = maskSliderLive.current;
    if (lv && lv.id === (ob as any).id && Object.keys(lv.patch).length) ob = { ...ob, ...lv.patch };
    if (liveMaskScale.current === null || !imageState) return ob;
    const { baseW, baseH } = imageState;
    const prev = layoutGeometry(layout, baseW, baseH, maskScale, canvasRatio);
    const next = layoutGeometry(layout, baseW, baseH, liveMaskScale.current, liveRatio.current ?? canvasRatio);
    return { ...ob,
      x: Math.min(Math.max((ob.x + ob.w / 2) * next.cw / prev.cw, 0), next.cw) - ob.w / 2,
      y: Math.min(Math.max((ob.y + ob.h / 2) * next.ch / prev.ch, 0), next.ch) - ob.h / 2 };
  };
  /** 拖佔比的期間，圖案在畫面上的位置：跟畫布（renderToCanvas）同一個換算 —— 照新舊照片框（四周包圍是整張）的寬高比例搬過去 */
  const liveHoleOf = <T extends { x: number; y: number }>(h: T): T => {
    if (liveMaskScale.current === null || !imageState) return h;
    const { baseW, baseH } = imageState;
    const prev = layoutGeometry(layout, baseW, baseH, maskScale, canvasRatio);
    const next = layoutGeometry(layout, baseW, baseH, liveMaskScale.current, liveRatio.current ?? canvasRatio);
    const oldW = layout === AROUND ? prev.cw : prev.iw, oldH = layout === AROUND ? prev.ch : prev.ih;
    const newW = layout === AROUND ? next.cw : next.iw, newH = layout === AROUND ? next.ch : next.ih;
    return { ...h, x: h.x / oldW * newW, y: h.y / oldH * newH };
  };

  /** 底圖在照片框內的實際倍率；四周排版要先把原圖鋪滿中央框。 */
  const baseFrameScale = useCallback((o: any) => {
    if (!imageState || !o || layout !== AROUND) return 1;
    return Math.max(o.iw / Math.max(1, imageState.baseW), o.ih / Math.max(1, imageState.baseH));
  }, [imageState, layout]);

  /** 底圖拖曳／縮放後仍要完整鋪滿照片框，不讓邊緣露出黑底。 */
  const clampBaseTransform = useCallback((t: any, o: any) => {
    if (!imageState || !o) return t;
    const kk = baseFrameScale(o);
    let w = Math.max(1, Number(t.w) || imageState.baseW);
    let h = Math.max(1, Number(t.h) || imageState.baseH);
    let px = (Number(t.x) || 0) * kk;
    let py = (Number(t.y) || 0) * kk;
    const cover = Math.max(1, o.iw / Math.max(1, w * kk), o.ih / Math.max(1, h * kk));
    if (cover > 1.000001) {
      /* 比例切換等外部變更讓圖片暫時小於框時，以照片框中心所對應的原圖點
         為錨點補足 cover，不再只放大尺寸卻沿用舊的左上角。 */
      const focusX = (o.iw / 2 - px) / Math.max(1, w * kk);
      const focusY = (o.ih / 2 - py) / Math.max(1, h * kk);
      w *= cover; h *= cover;
      px = o.iw / 2 - focusX * w * kk;
      py = o.ih / 2 - focusY * h * kk;
    }
    const dx = Math.min(0, Math.max(o.iw - w * kk, px));
    const dy = Math.min(0, Math.max(o.ih - h * kk, py));
    return { x: dx / kk, y: dy / kk, w, h };
  }, [imageState, baseFrameScale]);

  const maskPhotoFrame = (o: any) => ({ ix: o.mx, iy: o.my, iw: o.mw, ih: o.mh });
  const currentMaskPhoto = (o: any) => resolveMaskPhotoTransform(maskTransform,
    maskImageState.img.width, maskImageState.img.height, o.mw, o.mh);
  const clampMaskPhoto = (t: any, o: any) => ({ ...t,
    x: Math.min(0, Math.max(o.iw - t.w, t.x)),
    y: Math.min(0, Math.max(o.ih - t.h, t.y)), frameW: o.iw, frameH: o.ih });

  /** 把符號／圖形清單的選項做成一顆可放在任意座標的物件。
      一般點選與畫筆共用同一份預設，避免兩種入口生成出不同大小或動畫。 */
  const makePaletteObject = useCallback((choice: any, cx: number, cy: number) => {
    const off = getLayoutOffsets();
    if (!off || !choice) return null;
    const id = Math.random().toString(36).slice(2, 9);
    if (choice.type === 'symbol') {
      const txt = choice.symbol;
      const { size, w, h } = prepareCreativeSymbolPlacement(txt, off.cw, off.ch);
      return {
        id, type: 'text' as const, text: txt, sym: txt, color: '#ffffff', size,
        fontFamily: SYMBOL_FONT, bold: false, italic: false,
        letterSpacing: 0, strokeWidth: 0, strokeColor: '#000000',
        glow: 0, glowColor: '#ffffff',  /* 符號是白色，發光同色 */
        mo: startMotion({ type: 'text', sym: txt }, { in: 'bubble', idle: 'symbol-breathe2' }),
        x: cx - w / 2, y: cy - h / 2, w, h, rot: 0,
      };
    }
    if (choice.type === 'shape') {
      const it = choice.item;
      const initialColor = creativeShapeColorFor(it.kind);
      const short = Math.min(off.cw, off.ch);
      const w = Math.max(8, Math.round(short * SHAPE_DEFAULT_RATIO(it.kind)));
      const h = it.ratio ? Math.max(4, Math.round(w * it.ratio)) : w;
      return {
        id, type: 'shape' as const, kind: it.kind, hole: it.hole, filled: it.filled, shapeItemId: it.id,
        ...(isClefTex(it.hole) ? { dotSize: CLEF_TEX_DEFAULTS.size, dotGap: CLEF_TEX_DEFAULTS.gap, stripeN: CLEF_TEX_DEFAULTS.stripeN } : null),
        ...(isBackdropMask(it.kind)?maskDefaults(it.kind):{}),
        lineBase: WAVE_LIKE_KINDS.has(it.kind)
          ? Math.max(8, Math.round(short * 0.24)) : Math.max(w, h),
        textureBaseW: w, textureBaseH: h,
        lineW: SHAPE_DEFAULT_LINEW(it.kind), dash: 0,
        color: initialColor, glow: 0, glowColor: initialColor,
        ...(DUAL_COLOR_SHAPE_KINDS.has(it.kind) ? { innerColor: CREATIVE_DUAL_INNER } : null),
        x: cx - w / 2, y: cy - h / 2, w, h, rot: it.rot || 0,
        ...(SPECIAL_LINE_KINDS.has(it.kind)
          ? { mo: startMotion({ type: 'shape', kind: it.kind }, { in: 'draw' }) }
          : null),
        // 樂譜 3～6：預設進場果凍ll、常駐波浪
        ...(scoreCanRandom(it.kind) ? { mo: startMotion({ type: 'shape', kind: it.kind }, { in: 'score-seq', idle: 'grid-wave' }) } : null),
        // 花式排列：每一種自己的預設動畫（見 utils/fancyMotion）
        ...(fancyMotionCfg(it.kind) ? { mo: startMotion({ type: 'shape', kind: it.kind }, { in: fancyMotionCfg(it.kind)!.defIn, idle: fancyMotionCfg(it.kind)!.defIdle }) } : null),
        // 樂譜 1、2（照原圖描的）：預設沒有進場動畫
        ...(isScoreKind(it.kind) && !scoreCanRandom(it.kind) ? { mo: { ...MO_DEFAULT, in: 'none' } } : null),
      };
    }
    return null;
  }, [getLayoutOffsets]);

  const stampPaletteObject = useCallback((choice: any, cx: number, cy: number) => {
    const raw = makePaletteObject(choice, cx, cy);
    if (!raw) return 0;
    /* 上方畫筆是連續蓋章工具，不應生成和單次點選一樣大的物件。
       使用單次點選的一半（50%），並以手指位置為固定中心；
       同步縮放符號字級與圖形的基準尺寸，避免框縮了、內容卻仍維持原大小。 */
    const k = .5;
    const w = raw.w * k, h = raw.h * k;
    const obj = {
      ...raw,
      brushStamp: true,
      x: cx - w / 2, y: cy - h / 2, w, h,
      ...(raw.type === 'text' ? { size: raw.size * k } : null),
      ...(raw.type === 'shape' ? {
        lineBase: Math.max(2, (raw.lineBase || Math.max(raw.w, raw.h)) * k),
        textureBaseW: Math.max(2, (raw.textureBaseW || raw.w) * k),
        textureBaseH: Math.max(2, (raw.textureBaseH || raw.h) * k),
      } : null),
    };
    const next = [...objectsRef.current, obj];
    objectsRef.current = next;
    setObjects(next);
    return Math.max(obj.w, obj.h);
  }, [makePaletteObject]);

  /**
   * 「匯入圖片」與「匯入影片」共用的那一支 —— 兩者除了「來源怎麼生出來」
   * 之外完全一樣：擺在正中央、佔畫布短邊四成、加完直接進編輯頁。
   *
   * 影片多帶兩樣東西：
   *   ‧ vid: true —— 給快取、導出、面板用的旗標（存草稿時也留得住）。
   *   ‧ poster —— 第一格的靜態縮圖。濾鏡／特效那一整面卡片牆是拿 src 去
   *     重畫的，而 <img src="blob:…mp4"> 是畫不出來的，卡片會整片空白。
   *     用第一格當它們的來源，卡片就跟圖片物件長得一模一樣。
   */
  /**
   * 把一個檔案（圖片或影片）加成一顆物件。
   * idx：這是這一批裡的第幾個 —— 相簿多選時每一顆往右下錯開一點，
   * 不然全部疊在正中央，看起來像只加進來一個。
   * after：輪到它才放（前一顆放好、底也放好）—— 讀取是同時進行的，但疊放順序一定照使用者選的順序；
   * 等到的是 false 就不放了（底讀不進來、或又換了別的照片）。
   */
  const addMediaObject = useCallback(async (f: File, idx = 0, after: Promise<boolean> = Promise.resolve(true)): Promise<boolean> => {
    const url = ownUrl(f);
    const place = (src: HTMLImageElement | HTMLVideoElement, w0: number, h0: number, poster?: string) => {
      const offs2 = getLayoutOffsetsRef.current?.();
      if (!offs2) return;
      const id = Math.random().toString(36).slice(2, 9);
      // 新增進來預設佔畫布短邊的四成，置中擺放
      const target = Math.min(offs2.cw, offs2.ch) * 0.4;
      const k = target / Math.max(w0, h0);
      const w = w0 * k, h = h0 * k;
      // 多選時每一顆往右下錯開一點，才看得出來加了幾個
      const step = Math.min(offs2.cw, offs2.ch) * 0.045 * idx;
      setObjects(prev => [...prev, {
        /* src 一定要留著：濾鏡／特效卡片的縮圖是拿它去重畫的，
           構圖也要從它重新載一張原圖。所以這條 objectURL 不能 revoke。 */
        id, type: 'image', img: src, src: url,
        ...(poster ? { vid: true, poster } : {}),
        x: Math.max(0, Math.min(Math.max(0, offs2.cw - w), offs2.cw / 2 - w / 2 + step)),
        y: Math.max(0, Math.min(Math.max(0, offs2.ch - h), offs2.ch / 2 - h / 2 + step)),
        w, h, rot: 0,
      }]);
      setSelectedObj(id);
      setSelectedTarget(null);
      setColorPickerTarget(null); setActiveTab('objedit');   // 匯入完直接進編輯頁，跟新增文字一致
    };
    if (isVideoFile(f)) {
      let v: HTMLVideoElement;
      try { v = await loadVideoEl(url); }
      catch { if (await after) alert('影片讀取失敗'); return after; }
      /* 卡片牆的縮圖＝影片第一格。App 裡這時早就好了（loadVideoEl 用的是同一張）；
         其他情況最多等 0.3 秒就先放進畫面，晚到的話編輯面板會用同一份結果補上。
         存成 blob 網址而不是 data 網址：data 網址是一條四萬字的字串，
         它會被塞進物件的指紋、快取鑰匙與歷史紀錄裡，每一次都要整條比一遍。 */
      const poster = await Promise.race([videoPoster(url), new Promise<undefined>(r => setTimeout(() => r(undefined), 300))]);
      if (!await after) { releaseVideoEl(v); return false; }
      bornVidsRef.current.add(v);
      enablePreviewAudio(v, url);   // 編輯時聽得到這段影片的聲音（App 裡）
      place(v, v.videoWidth, v.videoHeight, poster || url);
      return true;
    }
    // 只做成品用得到的解析度（見 utils/photoTiers）；物件被放大、存檔時會自動換成更清楚的
    /* 第九張起先拿 1280 的（預設大小還多一倍以上的餘裕，放大、存檔會自動換更清楚）：每張都 2048 的話 36 張就是 432MB */
    const t = await openTiered(url, f.type, objectsRef.current.filter(o => o.type === 'image' && !isVideoEl(o.img)).length + idx < 8 ? TIER_OBJECT_START : 1280).catch(() => null);
    if (!await after) return false;
    if (t) place(t.img, t.ow, t.oh);
    return true;
  }, []);

  /** 一次把一批檔案加成物件（相簿多選）。順序照使用者選的順序。
      RAW／HEIC 先解碼再加，不然加進來會是一個載不出來的空物件。 */
  const addMediaFiles = useCallback(async (files: File[], after?: Promise<boolean>) => {
    /* 照片與影片都收（順序照使用者選的）。RAW／HEIC 先解碼；影片原樣放行。 */
    if (!files.length) return;
    const list = await normalizeImageFiles(files).catch(() => files);
    let turn = after ?? Promise.resolve(true);
    list.forEach((f, i) => { turn = addMediaObject(f, i, turn); });
    await turn;
  }, [addMediaObject]);
  addMediaFilesRef.current = addMediaFiles;

  /* 換排版時畫布的形狀會整個換掉（例如遮罩從下面搬到上面、或變成四周包圍），
     但浮動物件的座標還停在舊畫布上 —— 來回切幾次就會整個跑到畫面外面不見了。
     這裡在畫布尺寸真的變了的時候，把每個物件的「中心」按比例搬到新畫布的
     同一個相對位置，再夾在畫布範圍內。大小不動，手感才不會每切一次就縮一輪。 */
  const prevCanvasRef = useRef<{ cw: number; ch: number; iw: number; ih: number; layout: string } | null>(null);
  useLayoutEffect(() => {
    const o = getLayoutOffsets();
    if (!o || !o.cw || !o.ch) return;
    const prev = prevCanvasRef.current;
    prevCanvasRef.current = { cw: o.cw, ch: o.ch, iw: o.iw, ih: o.ih, layout };
    if (!prev) return;
    const canvasChanged = prev.cw !== o.cw || prev.ch !== o.ch;
    const frameChanged = prev.iw !== o.iw || prev.ih !== o.ih || prev.layout !== layout;
    if (!canvasChanged && !frameChanged) return;
    /* 正在還原上一步：快照裡的座標本來就是「那個排版下的正確座標」，
       再映射一次等於算兩次，回不到原本的位置。 */
    if (restoringRef.current) return;
    if (canvasChanged) {
      const kx = o.cw / prev.cw, ky = o.ch / prev.ch;
      setObjects(list => {
        if (!list.length) return list;
        return list.map(ob => {
          const cx = Math.min(Math.max((ob.x + ob.w / 2) * kx, 0), o.cw);
          const cy = Math.min(Math.max((ob.y + ob.h / 2) * ky, 0), o.ch);
          return { ...ob, x: cx - ob.w / 2, y: cy - ob.h / 2 };
        });
      });
    }
    /* 同一種排版裡只改比例／佔比時，圖案保持原本大小，只把中心映射到
       新的照片區。這樣不會因為畫布變窄就被放大，也不會整片掉到裁切外。 */
    if (prev.layout === layout) {
      const oldFW = layout === AROUND ? prev.cw : prev.iw;
      const oldFH = layout === AROUND ? prev.ch : prev.ih;
      const newFW = layout === AROUND ? o.cw : o.iw;
      const newFH = layout === AROUND ? o.ch : o.ih;
      if (oldFW > 0 && oldFH > 0) {
        setHoles(list => list.map(h => ({ ...h,
          x: h.x / oldFW * newFW,
          y: h.y / oldFH * newFH,
        })));
      }
    }

    /* 底圖保留原本看向的焦點；若新照片框較大，只補到剛好鋪滿，絕不露黑邊。 */
    setImageTransform(t => reframeBasePhoto(t,prev,{...o,layout},imageState.baseW,imageState.baseH,
      !!photoRegionRef.current&&(!!photoRegionRef.current.multi||photoRegionRef.current.photos.length>1),AROUND));
  }, [getLayoutOffsets]);

  /* 圖片與遮罩的交界：並排的四種各有一條，四周包圍是原圖那個框的四條邊。 */
  seamLinesRef.current = () => {
    const o = getLayoutOffsets();
    if (!o || !imageState) return { xs: [] as number[], ys: [] as number[] };
    if (layout === FULL) return { xs: [], ys: [] };
    if (layout === 'mask-bottom') return { xs: [], ys: [o.my] };
    if (layout === 'mask-top') return { xs: [], ys: [o.iy] };
    if (layout === 'mask-right') return { xs: [o.mx], ys: [] };
    if (layout === 'mask-left') return { xs: [o.ix], ys: [] };
    if (layout === AROUND) {
      // 中間那張照片是縮過的，對齊線要貼在它真正的邊上
      return { xs: [o.ix, o.ix + o.iw], ys: [o.iy, o.iy + o.ih] };
    }
    return { xs: [], ys: [] };
  };

  /* 圖案大小：utils/collageHoles.holeSizeOf（原生共用） */
  const getHoleSize = useCallback((h: any) => holeSizeOf(h, { holeSize, sizeJitter, globalScale: imageState?.globalScale, layout }),
    [holeSize, sizeJitter, imageState?.globalScale, layout]);

  useEffect(()=>{
    if(!isTextHole(holeType))whenIdle(()=>patternPathBounds(holeType,1));
  },[holeType]);
  const lastPatternStampRef = useRef<StampBounds|null>(null);
  const brushStampBounds = (h: any) => {
      const size = getHoleSize(h);
      const ink = isTextHole(holeType) ? glyphInk(holeType, holeGlyph(holeType, customText, h), size) : patternPathBounds(holeType, size);
      const angle=h.angle ?? holeAngle,a=angle*Math.PI/180;
      const dx='x' in ink?ink.x+ink.w/2:0,dy='y' in ink?ink.y+ink.h/2:0;
      return stampBounds(h.x+dx*Math.cos(a)-dy*Math.sin(a),h.y+dx*Math.sin(a)+dy*Math.cos(a),ink.w,ink.h,angle,size);
  };
  const eraseBrushObjects = (a:{x:number;y:number},b=a) => {
    const palette=objectBrushChoiceRef.current;
    if(!palette)return;
    const next=objectsRef.current.filter(o=>{
      const matches=o.brushStamp || (palette.type==='shape'&&o.type==='shape'&&o.kind===palette.item?.kind)
        || (palette.type==='symbol'&&o.sym&&o.text===palette.symbol);
      if(!matches)return true;
      const angle=-(o.rot||0)*Math.PI/180,cx=o.x+o.w/2,cy=o.y+o.h/2;
      const local=(p:{x:number;y:number})=>({x:(p.x-cx)*Math.cos(angle)-(p.y-cy)*Math.sin(angle),y:(p.x-cx)*Math.sin(angle)+(p.y-cy)*Math.cos(angle)});
      const p=local(a),q=local(b),dx=q.x-p.x,dy=q.y-p.y;
      let lo=0,hi=1;
      for(const [v,d,half] of [[p.x,dx,o.w/2],[p.y,dy,o.h/2]]){
        if(Math.abs(d)<1e-8){if(Math.abs(v)>half)return true;}
        else {const t1=(-half-v)/d,t2=(half-v)/d;lo=Math.max(lo,Math.min(t1,t2));hi=Math.min(hi,Math.max(t1,t2));if(lo>hi)return true;}
      }
      return false;
    });
    if(next.length!==objectsRef.current.length){objectsRef.current=next;setObjects(next);}
  };

  /* 圖案是否整顆在遮罩裡：utils/collageHoles.holeFullyInsideMask（原生共用） */
  const isHoleFullyInsideMask = useCallback((h: any, s: number, maskW: number, maskH: number) =>
    holeFullyInsideMask(h, s, maskW, maskH, { layout, holeType, customText, sizeOf: getHoleSize }),
    [getHoleSize, holeType, customText, layout]);

  /* 點到哪一顆圖案：utils/collageHit.holeHit（原生共用） */
  const checkHitHole = useCallback((hx: number, hy: number, h: any, gs: number, offs: any, clickedSide?: 'image' | 'mask') =>
    holeHit(hx, hy, h, offs, clickedSide, { layout, holeType, customText, maskScale, canvasRatio, imageState, getHoleSize, isHoleFullyInsideMask }),
    [getHoleSize, holeType, customText, layout, maskScale, canvasRatio, imageState, isHoleFullyInsideMask]);

  const checkHitHoleSegment = useCallback((pA: { x: number, y: number }, pB: { x: number, y: number }, h: any, gs: number, offs: any, clickedSide?: 'image' | 'mask') => {
    const s = getHoleSize(h);
    const getDistToSegment = (px: number, py: number) => {
      const dx = pB.x - pA.x;
      const dy = pB.y - pA.y;
      const lenSq = dx * dx + dy * dy;
      if (lenSq === 0) return Math.hypot(px - pA.x, py - pA.y);
      let t = ((px - pA.x) * dx + (py - pA.y) * dy) / lenSq;
      t = Math.max(0, Math.min(1, t));
      return Math.hypot(px - (pA.x + t * dx), py - (pA.y + t * dy));
    };

    const side = h.side || 'both';
    if (layout !== AROUND && layout !== FULL && side !== 'both') clickedSide = side;   // 同 checkHitHole
    else if (clickedSide) {
      if (side !== 'both' && side !== clickedSide) {
        return false;
      }
    }

    if (isTextHole(holeType)) {
      for (let step = 0; step <= 5; step++) {
        const t = step / 5;
        const hx = pA.x + (pB.x - pA.x) * t;
        const hy = pA.y + (pB.y - pA.y) * t;
        if (checkHitHole(hx, hy, h, gs, offs, clickedSide)) return true;
      }
      return false;
    } else {
      const { mw, mh } = layoutGeometry(layout, imageState.baseW, imageState.baseH, maskScale, canvasRatio);

      if (clickedSide === 'image') {
        const dist1 = getDistToSegment(h.x + offs.ix, h.y + offs.iy);
        return dist1 <= s / 2;
      } else if (clickedSide === 'mask') {
        if (!isHoleFullyInsideMask(h, 1, mw, mh)) return false;
        const dist2 = getDistToSegment(h.x + offs.mx, h.y + offs.my);
        return dist2 <= s / 2;
      }

      const dist1 = getDistToSegment(h.x + offs.ix, h.y + offs.iy);
      const hitImg = (side === 'both' || side === 'image') && dist1 <= s / 2;

      let hitMask = false;
      if (isHoleFullyInsideMask(h, 1, mw, mh)) {
        const dist2 = getDistToSegment(h.x + offs.mx, h.y + offs.my);
        hitMask = (side === 'both' || side === 'mask') && dist2 <= s / 2;
      }

      return hitImg || hitMask;
    }
  }, [getHoleSize, holeType, checkHitHole, layout, maskScale, canvasRatio, imageState, isHoleFullyInsideMask]);

  type PhotoSource = {kind:'region';index:number} | {kind:'object';id:string} | {kind:'pola';id:string;cell:number};
  const swapThumbs=useRef(new Map<string,HTMLCanvasElement>());
  const swapThumb=(src:string,img:HTMLImageElement,size:number)=>{
    let thumb=swapThumbs.current.get(src);
    if(!thumb||thumb.width<size){
      thumb=document.createElement('canvas');thumb.width=thumb.height=size;
      const g=get2dWide(thumb),d=Math.min(img.naturalWidth,img.naturalHeight);
      if(g){g.imageSmoothingQuality='high';g.drawImage(img,(img.naturalWidth-d)/2,(img.naturalHeight-d)/2,d,d,0,0,size,size);}
      swapThumbs.current.set(src,thumb);
      if(swapThumbs.current.size>24){const [key,old]=swapThumbs.current.entries().next().value!;old.width=old.height=1;swapThumbs.current.delete(key);}
    }
    return thumb;
  };
  /* 12/14 實機：離開拼圖後這些 240×240 小縮圖畫布還留著（每進一次多 20 多張、回主頁後累積到 105 張 21MB）→ 離開時清空 */
  useEffect(()=>()=>{for(const c of swapThumbs.current.values()){c.width=c.height=0;}swapThumbs.current.clear();},[]);
  const regionHold = useRef<{ id:number;source:PhotoSource;x:number;y:number;timer:number;active:boolean;lift?:SwapLift;unprepare?:()=>void } | null>(null);
  useEffect(watchSwapFinger,[]);
  const [swapSource,setSwapSource]=useState<PhotoSource|null>(null);
  const swapHoverRef=useRef<PhotoSource|null>(null);
  const swapPaintForced=useRef(false);
  const photoGestureIds=useRef(new Set<number>());
  const photoGestureRelease=useRef<(()=>void)|null>(null);
  useEffect(()=>{
    const finish=(e:PointerEvent)=>{photoGestureIds.current.delete(e.pointerId);if(!photoGestureIds.current.size){photoGestureRelease.current?.();photoGestureRelease.current=null;}};
    const blur=()=>{photoGestureIds.current.clear();photoGestureRelease.current?.();photoGestureRelease.current=null;};
    window.addEventListener('pointerup',finish,true);window.addEventListener('pointercancel',finish,true);window.addEventListener('blur',blur);
    return ()=>{window.removeEventListener('pointerup',finish,true);window.removeEventListener('pointercancel',finish,true);window.removeEventListener('blur',blur);blur();};
  },[]);
  const regionTouches=useRef(new Map<number,{x:number;y:number}>());
  const regionEditTap=useRef<{x:number;y:number;away:boolean;moved:boolean;pickHoleId?:string|null;pickSide?:'image'|'mask'|null;pickObjId?:string|null}|null>(null);
  const regionTap=useRef<{id:number;index:number|null;x:number;y:number;moved:boolean}|null>(null);
  const emptyCellTap=useRef<{id:number;index:number;x:number;y:number;moved:boolean}|null>(null);
  const regionScenePinch=useRef(false);
  const regionGesture=useRef<{index:number;photo:any;cx:number;cy:number;distance:number;w:number;h:number;centreX:number;centreY:number}|null>(null);
  const regionLiveUntil=useRef(0);
  const regionSliderHeld=useRef(false);
  /* 任何滑桿按住中（遮罩格數／折射、圖形、文字、圖案…），場景快取都不能
     開始重建：它會在每兩格之間把整個場景（含遮罩）重畫成一塊塊快取，
     滑桿因此一頓一頓的。放開時遞增 sliderRelease 讓快取重新排程。 */
  const [sliderRelease,setSliderRelease]=useState(0);
  useEffect(()=>{const bump=()=>setSliderRelease(n=>n+1);window.addEventListener(SLIDER_RELEASE_EVENT,bump);return()=>window.removeEventListener(SLIDER_RELEASE_EVENT,bump);},[]);
  const regionThumbTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  useEffect(()=>()=>{if(regionThumbTimer.current!==null)clearTimeout(regionThumbTimer.current);},[]);
  const commitRegion=(next:PhotoRegion,live=false)=>{
    photoRegionRef.current=next;
    if(live){regionSelectionFeedbackPending.current=false;regionLiveUntil.current=performance.now()+350;deferHeavyWork(600);}
    if(!live){setPhotoRegion(next);return;}
    if(regionSliderHeld.current&&regionBlend.current?.isReady&&regionSceneStamp.current?.key===regionSceneKey.current){regionPaintRef.current();return;}
    /* 幀預算（utils/frameBudget）：上一次畫太久就多等一幀，主執行緒留時間給手指和滑桿白點 */
    if(!regionPaintRaf.current){const tick=()=>{if(!frameBudgetOk()){regionPaintRaf.current=requestAnimationFrame(tick);return;}regionPaintRaf.current=0;if(globalOverlay.current&&globalSettle.current)return;/* 整體效果那層蓋著、放手後的正式重畫已排好：這次畫在看不到的底下，跳過 */runMeasured(()=>regionPaintRef.current());};regionPaintRaf.current=requestAnimationFrame(tick);}
  };
  const finishRegionEdit=()=>{
    regionSliderHeld.current=false;
    if(allSliderHeld.current){allSliderHeld.current=false;allBlend.current?.setHeld(false);window.setTimeout(()=>prepareAllBlendRef.current(),0);}
    regionBlend.current?.setHeld(false);
    // 現在就把互動用的合成換成共用的精確管線，不要等縮圖的延遲時間到
    regionLiveUntil.current=performance.now()+350;
    if(regionThumbTimer.current!==null)clearTimeout(regionThumbTimer.current);
    /* 這次重畫只是「換回精確畫法」。這 400ms 內如果又開始拖（拖滑桿、整體特效蓋在上面那層、手放開後的重畫已經排好），
       就不要在拖動中途整張重拼一次（那一下就是「剛開始拖第 2、3 格卡一下」）—— 拖完那次正式重畫一樣是精確畫法，結果相同 */
    regionThumbTimer.current=setTimeout(()=>{regionThumbTimer.current=null;
      if(regionTouches.current.size || viewMoving() || regionSliderHeld.current||sliderHeld()||globalSettle.current||(globalOverlay.current&&!winOverlay.current)||performance.now()<regionLiveUntil.current)return;
      regionPaintRef.current();},400);
    if(regionPaintRaf.current){cancelAnimationFrame(regionPaintRaf.current);regionPaintRaf.current=0;}
    regionPaintRef.current();
    setPhotoRegion(photoRegionRef.current);
  };
  const regionCoordinates=(clientX:number,clientY:number)=>{
    const off=getLayoutOffsets(),frame=(motionFrameRef.current||canvasRef.current)?.getBoundingClientRect();
    if(!off||!frame?.width||!frame.height)return null;
    return {off,x:(clientX-frame.left)*off.cw/frame.width,y:(clientY-frame.top)*off.ch/frame.height,frame};
  };
  const regionCell=(index:number)=>{
    const region=photoRegionRef.current,off=getLayoutOffsets();if(!region||!off)return null;
    const k=baseFrameScale(off),t=imageTransform,r=regionRects(region,t.w*k,t.h*k)[index];if(!r)return null;
    return {x:off.ix+(t.x+r.x*t.w)*k,y:off.iy+(t.y+r.y*t.h)*k,w:r.w*t.w*k,h:r.h*t.h*k};
  };
  const hitRegionPhoto=(clientX:number,clientY:number)=>{
    const region=photoRegionRef.current,p=regionCoordinates(clientX,clientY);if(!region||!p)return -1;
    const {off,x,y}=p;if(x<off.ix||y<off.iy||x>off.ix+off.iw||y>off.iy+off.ih)return -1;
    const k=baseFrameScale(off),t=imageTransform;
    return photoRegionHit(regionRects(region,t.w*k,t.h*k),(x-off.ix-t.x*k)/(t.w*k),(y-off.iy-t.y*k)/(t.h*k));
  };
  /** forSwap：長按互換用。疊在照片上的圖形、文字、符號、遮罩與圖案只是裝飾，
      不能擋住底下的照片（整個外框都擋的話，照片拿不起來、也放不下去）；
      只有真正的圖片物件算數，以及「已經選中」的物件（它有自己的手勢）。 */
  const photoAt=(clientX:number,clientY:number,forSwap=false):PhotoSource|null=>{
    const p=regionCoordinates(clientX,clientY);if(!p)return null;
    for(let i=objectsRef.current.length-1;i>=0;i--){
      const o=objectsRef.current[i],r=-(o.rot||0)*Math.PI/180,dx=p.x-o.x-o.w/2,dy=p.y-o.y-o.h/2;
      if(Math.abs(dx*Math.cos(r)-dy*Math.sin(r))<=o.w/2&&Math.abs(dx*Math.sin(r)+dy*Math.cos(r))<=o.h/2){
        const photo=o.type==='image'&&o.img&&!o.vid&&!isVideoEl(o.img);
        // 拍立得（含拍貼機）的照片窗口：空的也能放進去，有照片的能拿起來
        if(o.type==='shape'&&o.kind==='frame-polaroid'){
          // 跟點選物件同一套座標（畫布本身的位置），不用外層動畫框的
          const cr=canvasRef.current?.getBoundingClientRect(),cx=cr?.width?(clientX-cr.left)*p.off.cw/cr.width:p.x,cy=cr?.height?(clientY-cr.top)*p.off.ch/cr.height:p.y;
          const q=objLocal(o,cx,cy),cell=polaroidWindowAt(o.w,o.h,(o as any).frameOpts||{},q.x,q.y);
          if(cell>=0)return {kind:'pola',id:o.id,cell};
        }
        if(forSwap&&!photo&&o.id!==selectedObjRef.current)continue;
        return photo?{kind:'object',id:o.id}:null;
      }
    }
    if(!forSwap&&holesRef.current.some(h=>checkHitHole(p.x,p.y,h,imageState?.globalScale||1,p.off,'image')))return null;
    const index=hitRegionPhoto(clientX,clientY);
    return index<0?null:{kind:'region',index};
  };
  /** 拍立得格子裡那張照片：交換時要有一張解好的 <img>（縮圖、換進格子／圖片物件都用它） */
  const polaImg=(src:string)=>{let im=decodedRegionPhotos.current.get(src);
    if(!im){im=new Image();im.decoding='async';im.onload=()=>regionPaintRef.current?.();im.src=src;decodedRegionPhotos.current.set(src,im);}return im;};
  const photoContent=(source:PhotoSource)=>{
    if(source.kind==='region')return photoRegionRef.current?.photos[source.index]||null;
    if(source.kind==='pola'){
      const o=objectsRef.current.find(z=>z.id===source.id),src=o&&photoCellOf((o as any).frameOpts||{},source.cell).imageSrc;
      if(!src)return null;
      const im=polaImg(src),sz=framePhotoSize(src);
      // 寬高一定要是照片真正的比例：縮好的那張（拍立得畫的就是它）一定已經有了；都還沒有就先不換
      const w=sz?.w||im.naturalWidth,h=sz?.h||im.naturalHeight;
      if(!w||!h)return null;
      return {src,width:w,height:h};
    }
    const o=objectsRef.current.find(o=>o.id===source.id);if(!o?.img)return null;
    const src=o.src||o.img.src;
    decodedRegionPhotos.current.set(src,o.img);
    return {src,width:o.img.naturalWidth||o.img.width,height:o.img.naturalHeight||o.img.height,fx:o.fx};
  };
  const swapPhotos=(a:PhotoSource,b:PhotoSource)=>{
    if(JSON.stringify(a)===JSON.stringify(b))return;
    const pa=photoContent(a),pb0=photoContent(b);
    // 放進「空的」拍立得格子＝搬過去；拿的是拍立得格子、放到空的版面格子也一樣
    const moveIntoEmpty=!pb0?.src&&(b.kind==='pola'||a.kind==='pola'&&b.kind==='region');
    if(!pa?.src||!pb0?.src&&!moveIntoEmpty)return;
    const pb:any=pb0?.src?pb0:{src:''};
    deferHeavyWork(600);
    // 拍立得格子：先寫好，其他照片（格子、圖片物件）照原本的方式換
    if(a.kind==='pola'||b.kind==='pola'){
      const put=(t:PhotoSource,p:any)=>{if(t.kind!=='pola')return;
        objectsRef.current=objectsRef.current.map(z=>z.id===t.id?{...z,frameOpts:setPhotoCell((z as any).frameOpts||{},t.cell,p?.src||undefined)}:z);};
      put(a,pb);put(b,pa);
      if(pa.src)polaImg(pa.src);if(pb.src)polaImg(pb.src);
    }
    const region=photoRegionRef.current;
    const regionGets=(p:any)=>p?.src?{src:p.src,width:p.width,height:p.height,fx:p.fx}:{...p,src:''};
    const photos=region?.photos.map((p,i)=>a.kind==='region'&&a.index===i?regionGets(pb):b.kind==='region'&&b.index===i?regionGets(pa):p);
    if(region&&photos){
      // 特效像素屬於照片，不屬於格子。已經算好的照片換位置時，不能同步重算原圖解析度的特效
      for(const cache of [objFxCache.current,fxLiveRef.current,regionPreviewCaps.current,regionFxSurfaces.current,vidScratchRef.current] as Map<string,any>[]){
        const ka=a.kind==='region'?`region-fx-${a.index}@${pa.src}`:a.id;
        const kb=b.kind==='region'?`region-fx-${b.index}@${pb.src}`:b.id;
        const va=cache.get(ka),vb=cache.get(kb);cache.delete(ka);cache.delete(kb);
        if(va!==undefined)cache.set(b.kind==='region'?`region-fx-${b.index}@${pa.src}`:b.id,va);
        if(vb!==undefined)cache.set(a.kind==='region'?`region-fx-${a.index}@${pb.src}`:a.id,vb);
      }
    }
    if(region&&photos)commitRegion({...region,photos});
    if(region&&!region.multi&&region.photos.length===1&&photos&&photos[0]!==region.photos[0]){
      const p=photos[0];photoUrlRef.current=p.src;
      /* 底圖換成另一張照片：只換底圖框的比例，畫布的工作尺寸（baseW／baseH）不動。
         工作尺寸一改，整張畫布的座標單位就跟著變，上面的貼圖（拍立得等）看起來會突然變大變小。
         框照新照片的比例重算、剛好鋪滿目前的照片區並置中，照片才不會被硬塞進舊比例裡壓扁。 */
      const o=getLayoutOffsets();
      if(o&&imageState){
        const r=p.width/Math.max(1,p.height);
        const kk=layout===AROUND?Math.max(o.iw/Math.max(1,imageState.baseW),o.ih/Math.max(1,imageState.baseH)):1;
        const fw=o.iw/kk,fh=o.ih/kk,tw=Math.max(fw,fh*r),th=tw/r;
        setImageTransform({x:(fw-tw)/2,y:(fh-th)/2,w:tw,h:th});
      }
      setImageState(prev=>({...prev,img:decodedRegionPhotos.current.get(p.src),originalW:p.width,originalH:p.height}));
    }
    const next=objectsRef.current.map(o=>{
      const p=a.kind==='object'&&a.id===o.id?pb:b.kind==='object'&&b.id===o.id?pa:null;
      if(!p)return o;
      // 搬進空的拍立得格子：這張圖片移進去，原本的圖片物件就不留了
      if(!p.src)return null as any;
      // 區域是裁切格，加入的圖片是自由擺放的照片。沿用舊圖的寬高的話，換上不同比例的照片會被拉長；
      // 所以保留中心和面積，比例用新照片的
      const scale=Math.sqrt(Math.abs(o.w*o.h)/Math.max(1,p.width*p.height));
      const w=p.width*scale,h=p.height*scale;
      return {...o,x:o.x+(o.w-w)/2,y:o.y+(o.h-h)/2,w,h,
        src:p.src,origSrc:p.src,img:decodedRegionPhotos.current.get(p.src),fx:p.fx,geo:undefined,
        imgShape:undefined,imgShapeX:0,imgShapeY:0,imgShapeZoom:1};
    });
    const kept=next.filter(Boolean);
    objectsRef.current=kept;setObjects(kept);
    if((a.kind==='object'&&!pb.src&&a.id===selectedObjRef.current)){selectedObjRef.current=null;setSelectedObj(null);}
  };
  /** 照片現在在螢幕上的四個角（呼吸動畫用） */
  const sourceQuad=(t:PhotoSource):Quad|null=>{
    const p=regionCoordinates(0,0);if(!p)return null;const {off,frame}=p,kx=frame.width/off.cw,ky=frame.height/off.ch,at=(cx:number,cy:number,w:number,h:number,rot=0)=>quadOf(frame.left+cx*kx,frame.top+cy*ky,w*kx,h*ky,rot);
    if(t.kind==='region'){const c=regionCell(t.index);if(!c)return null;const l=Math.max(off.ix,c.x),u=Math.max(off.iy,c.y),r=Math.min(off.ix+off.iw,c.x+c.w),b=Math.min(off.iy+off.ih,c.y+c.h);return r>l&&b>u?at((l+r)/2,(u+b)/2,r-l,b-u):null;}
    const o=objectsRef.current.find(z=>z.id===t.id);if(!o)return null;
    if(t.kind==='object')return at(o.x+o.w/2,o.y+o.h/2,o.w,o.h,o.rot||0);
    const win=polaroidWindowRect(o.w,o.h,(o as any).frameOpts||{},t.cell);if(!win)return null;
    const a=(o.rot||0)*Math.PI/180,dx=win.x+win.w/2-o.w/2,dy=win.y+win.h/2-o.h/2;
    return at(o.x+o.w/2+dx*Math.cos(a)-dy*Math.sin(a),o.y+o.h/2+dx*Math.sin(a)+dy*Math.cos(a),win.w,win.h,o.rot||0);
  };
  /** 換好之後兩張照片一起輕輕呼吸一下；疊在上面的文字、貼圖不動 */
  const breatheAfterSwap=(a:PhotoSource,b:PhotoSource)=>{
    const ids=new Set([a,b].flatMap(t=>t.kind==='region'?[]:[t.id])),low=Math.min(...[a,b].map(t=>t.kind==='region'?-1:objectsRef.current.findIndex(o=>o.id===t.id)));
    void breatheSwapped({quads:()=>[a,b].map(sourceQuad).filter((q):q is Quad=>!!q),
      holes:()=>objectsRef.current.filter((o,i)=>i>low&&!ids.has(o.id)).map(o=>sourceQuad({kind:'object',id:o.id})).filter((q):q is Quad=>!!q),
      clip:()=>{const f=regionCoordinates(0,0)?.frame,s=document.querySelector('[data-creative-stage]')?.getBoundingClientRect();if(!f||!s)return null;
        const l=Math.max(f.left,s.left),t=Math.max(f.top,s.top),r=Math.min(f.right,s.right),e=Math.min(f.bottom,s.bottom);return r>l&&e>t?new DOMRect(l,t,r-l,e-t):null;}});
  };
  const cancelRegionHold=()=>{
    if(regionHold.current){window.clearTimeout(regionHold.current.timer);regionHold.current.unprepare?.();regionHold.current.lift?.end(false);}
    regionHold.current=null;swapHoverRef.current=null;setSwapSource(null);clearPhotoDimmer();
  };
  useEffect(()=>()=>{if(regionHold.current){window.clearTimeout(regionHold.current.timer);regionHold.current.lift?.end(false);}clearPhotoDimmer();},[]);
  useEffect(()=>{if(selectedObj||selectedTarget||maskSelected)(setRegionAll(false),setSelectedRegionPhoto(null));},[selectedObj,selectedTarget,maskSelected]);
  useEffect(()=>{if(baseSelected||activeTab==='motion')setRegionAll(false);},[baseSelected,activeTab]);
  const resetRegionGesture=()=>{
    const index=selectedRegionPhotoRef.current,region=photoRegionRef.current;
    if(index===null||!region||!regionTouches.current.size){regionGesture.current=null;return;}
    const pts=[...regionTouches.current.values()],a=pts[0],b=pts[1]||a,cell=regionCell(index);
    if(!cell || cell.w<=0 || cell.h<=0){regionGesture.current=null;return;}
    regionGesture.current={centreX:cell.x+cell.w/2,centreY:cell.y+cell.h/2,index,photo:{...region.photos[index]},cx:(a.x+b.x)/2,cy:(a.y+b.y)/2,
      distance:pts.length>1?Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)):0,w:cell.w,h:cell.h};
  };
  /** 畫布座標 (x,y) 底下最上面的那個物件。wantBelow：只找「圖案之下」的（true）或「之上」的（false）。
      跟著動態的位移／縮放／旋轉一起算，跟畫面上看到的位置一致。 */
  /* 點到哪一個物件：utils/collageHit.objectAt（原生共用） */
  const objectAt=(x:number,y:number,wantBelow:boolean):any=>objectAtIn(objectsRef.current,x,y,wantBelow,animRef.current);
  const regionPointerDown=(e:React.PointerEvent)=>{
    if(motionLockRef.current||brushMode!=='off'||(e.target as Element).closest('button,input,.no-pointer-events'))return;
    // 第二根手指會把等待中的空格點擊變成手勢
    if(emptyCellTap.current&&emptyCellTap.current.id!==e.pointerId)emptyCellTap.current.moved=true;
    photoGestureIds.current.add(e.pointerId);
    photoGestureRelease.current??=holdPhotoInteraction();
    // A previous slider may still own the full-scene overlay. Its settle
    // timer would suppress live region paints for up to 280 ms or repaint
    // in the middle of the next gesture. Finish once before handing off.
    if (simple && globalSettle.current && !regionSliderHeld.current && !sliderHeld()) {
      clearTimeout(globalSettle.current);
      globalSettle.current = 0;
      globalTuneEpoch.current++;
      globalTunePending.current = null;
      hideGlobalOverlay();
      globalLast.current = null;
      if (photoRegionRef.current) commitRegion(photoRegionRef.current, true);
    }
    const second=activePointers.current.size||regionTouches.current.size||regionHold.current;
    if(second)cancelRegionHold();
    const source=photoAt(e.clientX,e.clientY);
    if(second&&regionTap.current){regionScenePinch.current=true;regionTap.current=null;selectedRegionPhotoRef.current=null;selectedObjRef.current=null;baseSelectedRef.current=false;maskSelectedRef.current=false;(setRegionAll(false),setSelectedRegionPhoto(null));setSelectedObj(null);setSelectedTarget(null);setBaseSelected(false);setMaskSelected(false);}
    const multi=source?.kind==='region'&&photoRegionRef.current?.multi;
    const leavingSelectedPhoto=!!source&&(
      selectedRegionPhotoRef.current!==null&&(source.kind!=='region'||source.index!==selectedRegionPhotoRef.current)
      ||baseSelectedRef.current&&(source.kind!=='region'||source.index!==0));
    // 手勢歸選取的物件，不歸第一根手指下面那張照片。攔截層不能把選中的物件或圖案當成點照片
    const otherSelection=!!selectedObjRef.current||!!selectedTarget||baseSelectedRef.current||maskSelectedRef.current;
    // 選中的「空」格沒有照片可以拖或縮放，不能佔住手勢，不然每次點擊都被吃掉、永遠取消不了選取
    const selectedHasPhoto=selectedRegionPhotoRef.current!==null&&!!photoRegionRef.current?.photos[selectedRegionPhotoRef.current]?.src;
    const own=regionTouches.current.size>0||(!otherSelection&&selectedHasPhoto);
    if(own){
      const p=regionCoordinates(e.clientX,e.clientY);if(!p)return;
      e.stopPropagation();e.preventDefault();try{e.currentTarget.setPointerCapture(e.pointerId);}catch{}
      if(!regionTouches.current.size){
        const index=selectedRegionPhotoRef.current;
        if(index===null||!photoRegionRef.current?.photos[index]?.src)return;
        /* 選中某一格照片時，輕點到圖案（圖片上的或遮罩上的都算）要能換成選中那顆圖案。
           拖動仍然是在調這張照片，所以只先記下來，放開時沒移動才換。 */
        let pickHoleId:string|null=null,pickSide:'image'|'mask'|null=null;
        /* 輕點到上面的物件（不管在不在這一格上）就換成選中那個物件 */
        const aboveObj=objectAt(p.x,p.y,false);
        if(!aboveObj&&(source?.kind!=='region'||source.index!==index)){
          const o=p.off,inImg=p.x>=o.ix&&p.x<=o.ix+o.iw&&p.y>=o.iy&&p.y<=o.iy+o.ih;
          const side:'image'|'mask'=layout===AROUND||!inImg?'mask':'image';
          for(let i=holesRef.current.length-1;i>=0;i--){const h=holesRef.current[i];if(checkHitHole(p.x,p.y,h,imageState?.globalScale||1,o,side)){pickHoleId=h.id;pickSide=side;break;}}
        }
        const pickObjId=aboveObj?.id??(!pickHoleId&&(source?.kind!=='region'||source.index!==index)?objectAt(p.x,p.y,true)?.id:null)??null;
        regionEditTap.current={x:e.clientX,y:e.clientY,away:source?.kind!=='region'||source.index!==index,moved:false,pickHoleId,pickSide,pickObjId};
        setSelectedObj(null);setSelectedTarget(null);setBaseSelected(false);setMaskSelected(false);
      }else if(regionEditTap.current)regionEditTap.current.moved=true;
      regionTouches.current.set(e.pointerId,{x:p.x,y:p.y});resetRegionGesture();if(regionTouches.current.size===2)notScenePinch();
    }else if(!otherSelection){
      if(!second&&leavingSelectedPhoto){
        regionScenePinch.current=false;regionTap.current={id:e.pointerId,index:null,x:e.clientX,y:e.clientY,moved:false};
      }else if(!second&&multi){
        if(!photoContent(source)?.src){
          /* 空格子：等「放開而且沒有移動」才算點一下 —— 手指只是落在空格上開始
             捏合或拖曳時不該跳出相簿。這一下也只選中這一格，不讓底下的畫布
             把它當成點底圖（不是把整張底圖框起來）。 */
          // 這裡不擋：畫布的追蹤器會留著這個指標（當成單點時忽略），所以第二根手指就算從空格開始，
          // 照樣能縮放畫面或選中的物件
          emptyCellTap.current={id:e.pointerId,index:source.index,x:e.clientX,y:e.clientY,moved:false};
          return;
        }
        regionScenePinch.current=false;regionTap.current={id:e.pointerId,index:source.index,x:e.clientX,y:e.clientY,moved:false};
      }else{selectedRegionPhotoRef.current=null;(setRegionAll(false),setSelectedRegionPhoto(null));}
    }
    const holdSource=source||photoAt(e.clientX,e.clientY,true);
    if(second||!holdSource||!photoContent(holdSource)?.src)return;
    const hold:NonNullable<typeof regionHold.current>={id:e.pointerId,source:holdSource,x:e.clientX,y:e.clientY,timer:0,active:false};
    {const src=photoContent(holdSource)!.src;hold.unprepare=prepareLift(src,()=>{const img=decodedRegionPhotos.current.get(src);return img?.naturalWidth?swapThumb(src,img,Math.round(80*window.devicePixelRatio)):null;});}
    holdTimeout(PHOTO_SWAP_HOLD_MS,()=>{
      if(regionHold.current!==hold||regionTouches.current.size+activePointers.current.size!==1)return;
      // 按著的是「已經選中的圖案」：它有自己的拖曳，不拿起底下的照片（跟已選中的物件同一套規則）
      const grab=interactionRef.current;if(grab?.type==='move_hole'&&grab.hitItself&&!grab.pickId)return;
      // 要用 holdSource：手指按在圖案、文字、外框上時 source 是空的，照片是另外找到的（以前用錯，長按沒反應還丟錯誤）
      const photo=photoContent(holdSource);if(!photo?.src)return;
      if(liftOwn.current){liftOwn.current=null;liftAwait.current=false;nativeLayerRef.current?.liftDrop();}   // 選中的貼圖原本由原生拖著：接下來手指拖的是縮圖，貼圖留在原地
      hold.active=true;objDragRef.current=null;baseDragRef.current=null;interactionRef.current=null;regionGesture.current=null;
      hold.lift=liftPhoto({x:hold.x,y:hold.y,name:photo.src});swapHoverRef.current=holdSource;setSwapSource(holdSource);haptic('press');/* 12/20：長按拿起照片要有觸感（系統照片 App、頂尖拼圖 App 都有） */
      if(!regionPaintRaf.current)regionPaintRaf.current=requestAnimationFrame(()=>{regionPaintRaf.current=0;regionPaintRef.current();});
    },id=>{hold.timer=id;});regionHold.current=hold;
  };
  const regionPointerMove=(e:React.PointerEvent)=>{
    const empty=emptyCellTap.current;
    if(empty?.id===e.pointerId){if(Math.hypot(e.clientX-empty.x,e.clientY-empty.y)>8)empty.moved=true;
      // 單獨一根只算可能的點擊；如果是雙指縮放的一部分，畫布需要它的移動
      if(activePointers.current.size<=1){e.stopPropagation();return;}}
    const tap=regionTap.current;
    if(tap?.id===e.pointerId&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>8)tap.moved=true;
    const hold=regionHold.current;
    if(hold?.id===e.pointerId){
      if(!hold.active&&Math.hypot(e.clientX-hold.x,e.clientY-hold.y)>8)cancelRegionHold();
      if(hold.active){
        e.stopPropagation();e.preventDefault();hold.lift?.move(e.clientX,e.clientY);
        const p=regionCoordinates(e.clientX,e.clientY);
        if(p&&regionTouches.current.has(e.pointerId))regionTouches.current.set(e.pointerId,{x:p.x,y:p.y});
        if(activePointers.current.has(e.pointerId))activePointers.current.set(e.pointerId,e);
        const hover=photoAt(e.clientX,e.clientY,true);
        if(JSON.stringify(hover)!==JSON.stringify(swapHoverRef.current)){
          // hover 的回饋只重畫畫布。在這裡設 React state 會讓整個編輯器重新 render、每換一個目標就多畫一次場景，
          // 在照片之間拖動會卡
          swapHoverRef.current=hover;hold.lift?.over(!!hover&&JSON.stringify(hover)!==JSON.stringify(hold.source));
          if(!regionPaintRaf.current)regionPaintRaf.current=requestAnimationFrame(()=>{regionPaintRaf.current=0;regionPaintRef.current();});
        }
        return;
      }
    }
    if(!regionTouches.current.has(e.pointerId))return;
    if(regionEditTap.current&&Math.hypot(e.clientX-regionEditTap.current.x,e.clientY-regionEditTap.current.y)>8)regionEditTap.current.moved=true;
    e.stopPropagation();e.preventDefault();const p=regionCoordinates(e.clientX,e.clientY),d=regionGesture.current,region=photoRegionRef.current;
    if(!p||!d||!region)return;
    regionTouches.current.set(e.pointerId,{x:p.x,y:p.y});const pts=[...regionTouches.current.values()],a=pts[0],b=pts[1]||a;
    const zoom=Math.max(1,Math.min(8,(d.photo.zoom||1)*(d.distance?Math.hypot(a.x-b.x,a.y-b.y)/d.distance:1)));
    const cover=Math.max(d.w/d.photo.width,d.h/d.photo.height)*zoom;
    const mx=(d.photo.width*cover/d.w-1)/2,my=(d.photo.height*cover/d.h-1)/2;
    const ratio = zoom / (d.photo.zoom || 1);
    const offsetX = regionPinchAxis(d.photo.offsetX||0,d.cx,(a.x+b.x)/2,d.centreX,d.w,ratio,mx);
    const offsetY = regionPinchAxis(d.photo.offsetY||0,d.cy,(a.y+b.y)/2,d.centreY,d.h,ratio,my);
    commitRegion({...region,photos:region.photos.map((q,i)=>i===d.index?{...q,zoom,offsetX,offsetY}:q)},true);
  };
  const regionPointerUp=(e:React.PointerEvent)=>{
    const empty=emptyCellTap.current;
    if(empty?.id===e.pointerId){
      emptyCellTap.current=null;photoGestureIds.current.delete(e.pointerId);
      if(!photoGestureIds.current.size){photoGestureRelease.current?.();photoGestureRelease.current=null;}
      // 畫布照樣收到這次放開，好丟掉它追蹤的指標
      if(!empty.moved&&e.type!=='pointercancel'&&activePointers.current.size<=1){
        selectedRegionPhotoRef.current=empty.index;setSelectedRegionPhoto(empty.index);
        selectedObjRef.current=null;baseSelectedRef.current=false;maskSelectedRef.current=false;
        setSelectedObj(null);setSelectedTarget(null);setBaseSelected(false);setMaskSelected(false);
        regionPaintRef.current();
        regionUploadIndex.current=empty.index;regionUploadRef.current?.click();
      }
      return;
    }
    photoGestureIds.current.delete(e.pointerId);
    if(!photoGestureIds.current.size){photoGestureRelease.current?.();photoGestureRelease.current=null;}
    const hold=regionHold.current,owned=regionTouches.current.has(e.pointerId);
    const tap=regionTap.current;
    if(tap?.id===e.pointerId){
      regionTap.current=null;
      /* 簡易拼圖：再點一次已選中的那張＝放掉，回到「全部照片」 */
      if(simple&&!hold?.active&&!tap.moved&&e.type!=='pointercancel'&&activePointers.current.size===1&&selectedRegionPhotoRef.current===tap.index){
        selectedRegionPhotoRef.current=null;(setRegionAll(false),setSelectedRegionPhoto(null));regionPaintRef.current();
      }else if(!simple&&!hold?.active&&!tap.moved&&e.type!=='pointercancel'&&activePointers.current.size===1&&activeTabRef.current!=='motion'
        &&!regionAllRef.current&&selectedRegionPhotoRef.current===null&&photoRegionRef.current?.photos.some(p=>p.src)){
        /* 創意拼圖：第一次點底圖區＝整張選中（全部照片）；整張選中時再點才進單張 */
        selectedObjRef.current=null;baseSelectedRef.current=false;maskSelectedRef.current=false;
        setSelectedObj(null);setSelectedTarget(null);setBaseSelected(false);setMaskSelected(false);
        setRegionAll(true);regionPaintRef.current();
      }else if(!hold?.active&&!tap.moved&&e.type!=='pointercancel'&&activePointers.current.size===1){
        regionSelectionFeedbackPending.current=true;setRegionAll(false);
        selectedRegionPhotoRef.current=tap.index;setSelectedRegionPhoto(tap.index);
        selectedObjRef.current=null;baseSelectedRef.current=false;maskSelectedRef.current=false;
        setSelectedObj(null);setSelectedTarget(null);setBaseSelected(false);setMaskSelected(false);
        // 處理好的照片像素已經有了，立刻畫外框；場景預熱不算選取回饋
        regionColour.current?.hide();if(regionSpatial.current?.shown)regionSpatial.current.shown.style.display='none';
        regionPaintRef.current();
      }
    }
    if(hold?.id===e.pointerId){
      if(hold.active){
        e.stopPropagation();e.preventDefault();const target=e.type==='pointercancel'?null:photoAt(e.clientX,e.clientY,true);
        const other=!!target&&JSON.stringify(target)!==JSON.stringify(hold.source);hold.lift?.end(other);
        if(target){const before=photoContent(hold.source)?.src;swapPhotos(hold.source,target);haptic('snap');if(other&&photoContent(hold.source)?.src!==before)breatheAfterSwap(hold.source,target);}/* 放下互換：輕脆的一下 */
        activePointers.current.delete(e.pointerId);setObjDragging(false);objDraggingRef.current=false;
        try{e.currentTarget.releasePointerCapture(e.pointerId);}catch{}
      }
      cancelRegionHold();
      if(hold.active){
        if(regionPaintRaf.current){cancelAnimationFrame(regionPaintRaf.current);regionPaintRaf.current=0;}
        regionColour.current?.hide();
        if(regionSpatial.current?.shown)regionSpatial.current.shown.style.display='none';
        swapPaintForced.current=true;
        try{regionPaintRef.current();}finally{swapPaintForced.current=false;}
      }
    }
    if(owned){e.stopPropagation();e.preventDefault();regionTouches.current.delete(e.pointerId);resetRegionGesture();
      if(!regionTouches.current.size){
        finishRegionEdit();
        const tapObj=regionEditTap.current;
        if(e.type!=='pointercancel'&&tapObj&&!tapObj.moved&&tapObj.pickObjId){
          // 點到物件：換成選中那個物件
          selectedRegionPhotoRef.current=null;(setRegionAll(false),setSelectedRegionPhoto(null));
          selectedObjRef.current=tapObj.pickObjId;setSelectedTarget(null);setSelectedObj(tapObj.pickObjId);
        }else if(simple&&e.type!=='pointercancel'&&tapObj&&!tapObj.moved&&!tapObj.away&&!tapObj.pickHoleId){
          /* 簡易拼圖：再點一次已選中的那張＝放掉，回到「全部照片」 */
          selectedRegionPhotoRef.current=null;(setRegionAll(false),setSelectedRegionPhoto(null));regionPaintRef.current();
        }else if(e.type!=='pointercancel'&&regionEditTap.current?.away&&!regionEditTap.current.moved){
          selectedRegionPhotoRef.current=null;(setRegionAll(false),setSelectedRegionPhoto(null));
          // 點到的是圖案：換成選中那顆圖案
          const pk=regionEditTap.current.pickHoleId;
          if(pk){if(regionEditTap.current.pickSide)setSelectedPatternSide(regionEditTap.current.pickSide);setSelectedTarget(pk);}
        }
        regionEditTap.current=null;
      }
      try{e.currentTarget.releasePointerCapture(e.pointerId);}catch{}}
  };

  /** 輸入中點一下那段字＝把插入點移到點的位置（輸入框本身看不見，
      所以由這裡把螢幕座標換成字串位置）。點在字外面則照常結束輸入。 */
  const placeEditCaret = (e: React.PointerEvent) => {
    const id = editingTextRef.current, field = editingFieldRef.current;
    const o = id ? objectsRef.current.find(z => z.id === id) : null;
    if (!o || o.sym || !field) return false;
    const p = regionCoordinates(e.clientX, e.clientY);
    if (!p) return false;
    const a = -(o.rot || 0) * Math.PI / 180, dx = p.x - (o.x + o.w / 2), dy = p.y - (o.y + o.h / 2);
    let lx = dx * Math.cos(a) - dy * Math.sin(a);
    const ly = dx * Math.sin(a) + dy * Math.cos(a);
    if (Math.abs(lx) > o.w / 2 + 8 || Math.abs(ly) > o.h / 2 + 8) return false;
    lx /= o.textStretchBaseW ? o.w / o.textStretchBaseW : 1;
    const g = document.createElement('canvas').getContext('2d');
    if (!g) return false;
    const text = o.text === TEXT_PLACEHOLDER ? '' : (o.text || '');
    const spacing = o.letterSpacing || 0;
    g.font = `${o.italic ? 'italic ' : ''}${o.bold ? 800 : 400} ${o.size || 40}px ${fontStack(o.fontFamily || DEFAULT_FONT)}`; primeCanvasFont(g.font);
    (g as any).letterSpacing = `${spacing}px`;
    const total = text ? g.measureText(text).width : 0, start = spacing / 2 - total / 2;
    // 游標停在字素邊界（輸入欄用 UTF-16 位移）
    let best = 0, bestD = Math.abs(lx - start), at = 0;
    for (const ch of Array.from(text) as string[]) {
      at += ch.length;
      const x = start + g.measureText(text.slice(0, at)).width - spacing / 2, d = Math.abs(lx - x);
      if (d < bestD) { bestD = d; best = at; }
    }
    e.preventDefault(); e.stopPropagation();
    textOpenAtRef.current = performance.now();   // 這次點擊不能結束編輯
    try { field.focus({ preventScroll: true }); field.setSelectionRange(best, best); } catch {}
    regionPaintRef.current();
    return true;
  };
  const handlePointerDown = (e: React.PointerEvent) => {
    if (!imageState || !canvasRef.current) return;
    if (placeEditCaret(e)) return;
    /* 手指一落下就暫停背景濾鏡／縮圖工作，不要等第一個 move 才暫停；
       否則排隊中的同步工作剛好撞上拖曳首幀，之後每一幀反而都正常。 */
    deferHeavyWork();
    // 動畫與靜態編輯共用手勢生命週期；命中位置使用當前動畫影格。
    const target = e.target as HTMLElement;
    if (!target || target.closest('.no-pointer-events')) return;
    
    // 檢查是不是已經有這個指標，避免瀏覽器的怪問題
    if (activePointers.current.has(e.pointerId)) {
      activePointers.current.delete(e.pointerId);
    }
    
    if (!activePointers.current.size) { downFreshRef.current = overlayAckRef.current === paintSeqRef.current; downAtRef.current = performance.now(); downMovedRef.current = false; jsOwnsGestureRef.current = false; fitAnsweredRef.current = false; }   // 第一根手指按下那一刻：原生手上那層的圖是不是最新的（之後按下造成的重畫不算）
    activePointers.current.set(e.pointerId, e); 
    if (activePointers.current.size === 2 && !regionScenePinch.current && !pinchIsSceneRef.current()) notScenePinch();
    try {
      target.setPointerCapture(e.pointerId);
    } catch (err) {
      // Just ignore if capture fails, some environments are strict
    }
    /* activePointers 全部都在 ref 裡使用，不需要為了「記住按下」就同步重畫
       整個編輯器。iPhone 第一次拖圖片的第一幀卡頓，正是這次無效重畫。 */
    
    const rect = (motionFrameRef.current || canvasRef.current).getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) return;
    
    /* 除掉預覽倍率：畫布可能被畫得比工作解析度更細，但挖洞的座標一律是
       工作解析度，換算時要還原回去，不然放大之後點擊位置會整個偏掉。 */
    const ps = drawnScaleRef.current;
    const geometry = getLayoutOffsets();
    const sx = (geometry?.cw || canvasRef.current.width / ps) / rect.width, sy = (geometry?.ch || canvasRef.current.height / ps) / rect.height;
    const x = (e.clientX - rect.left) * sx, y = (e.clientY - rect.top) * sy;
    const gs = imageState.globalScale || 1, offs = getLayoutOffsets();
    // 拍立得裡的照片選中時：整個畫面都是它的操作區（見 polaPhotoRef）
    if(polaPhotoRef.current){
      const o=objectsRef.current.find(z=>z.id===polaPhotoRef.current);
      if(o){
        e.stopPropagation();
        const fo=(o as any).frameOpts||{};
        if(activePointers.current.size>=2){
          const pts=[...activePointers.current.values()];
          polaGestureRef.current={mode:'pinch',id:o.id,d0:Math.max(1,Math.hypot(pts[0].clientX-pts[1].clientX,pts[0].clientY-pts[1].clientY)),z0:fo.imageZoom??1,moved:true};
        }else polaGestureRef.current={mode:'pan',id:o.id,sx:x,sy:y,ix0:fo.imageX??0,iy0:fo.imageY??0,moved:false,tol:6*sx};
        return;
      }
      setPolaPhoto(null);
    }
    // 沒選中的多圖格子只算可能的點擊，不是裁切手勢。指標留在共用追蹤器裡，第二根手指才能縮放場景
    if(activePointers.current.size===1&&(regionTap.current?.id===e.pointerId||emptyCellTap.current?.id===e.pointerId)){e.stopPropagation();return;}
    const animatedOrder = animRef.current
      ? new Map([...holesRef.current].sort((a,b)=>(a.x-b.x)||(a.y-b.y)).map((h,i)=>[h.id,i])) : null;
    const hitCurrentHole = (h: any, side?: 'image' | 'mask') => {
      const f = animRef.current?.hole(h, animatedOrder?.get(h.id) ?? 0);
      if (f && (f.k <= .002 || f.a <= .004)) return false;
      const size = getHoleSize(h);
      const visible = f ? { ...h, x: h.x + f.dx * size, y: h.y + f.dy * size,
        localScale: (h.localScale || 1) * f.k,
        angle: (h.angle ?? holeAngle) + f.rot } : h;
      return checkHitHole(x, y, visible, gs, offs, side);
    };

    /* 「選中形狀」只在手指按在那個圖案裡面時才留著 ——
       點到形狀外面（旁邊的空白角落、別的物件、空畫布都算）就退回「只選中圖片」。
       兩指的第二根不算，不然一捏就退出去了。 */
    justLeftShapeRef.current = false;
    if (activePointers.current.size === 1) shapeSelUndoRef.current = null;
    if (shapeSelRef.current && activePointers.current.size === 1) {
      const so = objectsRef.current.find(z => z.id === shapeSelRef.current);
      if (!so || !hitShapeOf(so, x, y)) {
        /* 先記下來是哪一顆：第二根手指跟上的話，這一下其實是「兩指縮放」，
           不是「點外面退出去」—— 下面那條分支會照這個值把它復原。 */
        shapeSelUndoRef.current = shapeSelRef.current;
        shapeSelRef.current = null; setShapeSel(null);
        /* 退一層就好：這一下只是「離開形狀」，不能順手把圖片也取消選取 ——
           不然點一次就從「選中形狀」直接掉到什麼都沒選。 */
        justLeftShapeRef.current = true;
      }
    }

    if (activePointers.current.size === 1) {
      // Determine clickedSide（物件與圖案誰在上面的判斷會用到，所以先算）
      let clickedSide: 'image' | 'mask' | undefined = undefined;
      if (offs) {
        const { baseW: bw, baseH: bh } = imageState;
        /* 四周包圍是特殊的：遮罩就是整張畫布，圖案可以自由跨進跨出圖片，
           沒有「左邊那塊 / 右邊那塊」的對稱關係。所以整張畫布一律當成
           同一個場（side 'mask'），命中判定與拖曳都用遮罩座標系 ——
           不然點圖片上的圖案會抓不到，抓到遮罩上的又會瞬間跳到圖片座標去。 */
        const around = layout === AROUND;
        const inOriginal = !around && x >= offs.ix && x <= offs.ix + offs.iw && y >= offs.iy && y <= offs.iy + offs.ih;
        const inMask = (around || !inOriginal)
          && x >= offs.mx && x <= offs.mx + offs.mw && y >= offs.my && y <= offs.my + offs.mh;
        if (inOriginal) clickedSide = 'image';
        else if (inMask) clickedSide = 'mask';
      }

      // 底圖或自訂遮罩照片選中後，在預覽工作區任何地方都能編輯；只有在外面原地點一下才取消選取
      if(brushMode==='off'&&offs&&(baseSelectedRef.current||maskSelectedRef.current)){
        e.stopPropagation();
        const mask=maskSelectedRef.current&&!!maskImageState?.img;
        const t=mask?currentMaskPhoto(offs):imageTransform;
        baseDragRef.current={startX:x,startY:y,x:t.x,y:t.y,t,moved:false,mask};
        /* 底圖選中時，拖動一律是在移底圖；但「沒移動的輕點」如果落在圖案上，
           就改成選中那顆圖案（不然會被底圖吃掉，圖案永遠點不到）。 */
        /* 物件也一樣：輕點到上面的物件就換成選中那個物件（不然選中底圖時物件永遠點不到）。
           順序照真正的疊放：圖案之上的物件 → 圖案 → 圖案之下的物件。 */
        let pickHole:any=null,pickObj:any=null;
        if(activePointers.current.size===1){
          pickObj=objectAt(x,y,false);
          if(!pickObj)for(let i=holesRef.current.length-1;i>=0;i--){const h=holesRef.current[i];if(hitCurrentHole(h,clickedSide)){pickHole=h;break;}}
          if(!pickObj&&!pickHole)pickObj=objectAt(x,y,true);
        }
        interactionRef.current={type:'base_drag',isClick:true,hitItself:mask?clickedSide==='mask':clickedSide==='image',pickHoleId:pickHole?.id,pickSide:clickedSide,pickObjId:pickObj?.id};
        return;
      }

      /* ── 誰在上面就先選誰 ──────────────────────────────────────────
         物件分兩種：沒有標 below 的疊在圖案「之上」，標了 below 的在「之下」。
         如果不管哪一種都比圖案優先，物件明明被圖案蓋住，點下去選到的
         還是物件。現在照真正的疊放順序判斷：
           ① 先找在圖案之上的物件
           ② 再看有沒有點到圖案
           ③ 都沒有，才找在圖案之下的物件 */
      if (brushMode === 'off') {
        const list = objectsRef.current;
        const hitObj = (wantBelow: boolean) => objectAt(x, y, wantBelow);
        const takeObj = (o: any) => {
          e.stopPropagation();
          /* 圖案已選中時，整個畫布都是它的拖曳區。
             手指剛好落在另一個物件上，不能在 pointerdown 就把手勢搶走：
             拖動仍搬目前圖案；只有原地輕點，放開時才切換成那個物件。 */
          const activeHole = selectedTarget
            ? holesRef.current.find(h => h.id === selectedTarget)
            : null;
          if (activeHole) {
            interactionRef.current = {
              type: 'move_hole', id: activeHole.id,
              startX: x, startY: y, initX: activeHole.x, initY: activeHole.y,
              isClick: true, hitItself: false, pickObjId: o.id, clickedSide,
            };
            return;
          }
          setSelectedTarget(null);
          const selId = selectedObjRef.current;
          if (selId === o.id) {
            /* 已經選中的再點一次 → 進編輯頁（跟經典拼圖同樣的手感）；這一下也可以拖。
               但正在調動態時不換頁 —— 那邊本來就是「一邊看預覽一邊調」，
               被踢去編輯頁反而要一直切回來。 */
            /* 進編輯面板一定要等到放開、而且確認沒有拖動才做。原本 pointerdown
               就切頁，等於每次開始拖都先重建下方整個面板，第一幀必然卡住。 */
            /* 文字／符號：再點一次就直接在畫布上改字。
               但要等到「放開」才真的打開輸入框 —— 在按下去的當下就開的話，
               輸入框一冒出來就自動聚焦，接著同一下的放開又落在畫布上，
               焦點馬上被搶走、輸入框就自己關掉了（經典拼圖那邊也是等放開）。
               而且只有「沒有拖動」才算點一下，拖著搬位置不該跳出鍵盤。 */
            objDragRef.current = {
              id: o.id, startX: x, startY: y, ox: o.x, oy: o.y,
              /* 只有一般文字可以點進去改字；符號的內容是固定的，
                 再點一次不進入編輯（所以也不會有剪下／複製／貼上）。 */
              moved: false, editIfTap: o.type === 'text' && !o.sym,
              openPanelIfTap: true,
              /* 圖片有形狀、而且這一下**點在圖案裡面**，放開沒拖動就進到「選中形狀」。
                 一定要判斷「在圖案裡面」：只看方框的話，點愛心旁邊那塊空白角落
                 會變成「按下去先退出、放開又立刻進去」，等於永遠退不出來。
                 跟上面改字一樣要等放開才算 —— 按下去就切，會讓「再點一次順手拖走」
                 變成在調形狀裡的位置。 */
              shapeIfTap: !!o.img && isImgShaped(o.imgShape) && hitShapeOf(o, x, y),
              /* 拍立得：選中之後再點照片窗口 → 改成選中裡面的照片 */
              polaPhotoIfTap: o.type === 'shape' && o.kind === 'frame-polaroid' ? polaCellAt(o, x, y) + 1 : 0,
            };
            liftGrab();
            /* pointerdown 只是按下，不代表已經拖動。真正超過移動門檻時，
               handlePointerMove 才會隱藏框；輕點同一物件不再閃一下。 */
            return;
          }
          const cur0 = selId ? list.find(z => z.id === selId) : null;
          if (cur0) {
            /* 已經有選中的東西，而這一下按在「別的物件」身上：
               拖 → 移動的仍然是**已選中的那個**（選中之後整個畫布都是它的操作區，
               手指剛好落在別的物件上不該就拖不動）；
               沒拖 → 才把選取換到剛剛按到的這個。 */
            objDragRef.current = {
              id: cur0.id, startX: x, startY: y, ox: cur0.x, oy: cur0.y,
              selectOnly: true, pickId: o.id, moved: false,
            };
            liftGrab();
            return;
          }
          /* 什麼都還沒選：這一下只能「點選」，不能順手拖走。
             放開時沒移動才算選中，移動了就什麼都不做。 */
          objDragRef.current = { id: o.id, startX: x, startY: y, ox: o.x, oy: o.y, selectOnly: true, moved: false };
        };

        const above = hitObj(false);
        if (above) { takeObj(above); return; }

        // 有沒有點到圖案（圖案疊在 below 物件之上）
        let holeUnder = false;
        for (let i = holesRef.current.length - 1; i >= 0; i--) {
          if (hitCurrentHole(holesRef.current[i], clickedSide)) { holeUnder = true; break; }
        }
        if (!holeUnder) {
          const below = hitObj(true);
          if (below) { takeObj(below); return; }
        }
        /* 已經選中東西時，就算沒點在它身上，拖曳畫布任何地方也是在移動它
           —— 選中之後整個畫布就是那個物件的操作區，跟經典拼圖一樣。 */
        const cur = objectsRef.current.find(z => z.id === selectedObjRef.current);
        if (cur) {
          e.stopPropagation();
          // fromBlank：這一下沒點在物件身上。放開時若完全沒移動，就當成「點旁邊」取消選取。
          objDragRef.current = { id: cur.id, startX: x, startY: y, ox: cur.x, oy: cur.y, fromBlank: true, moved: false };
          liftGrab();
          return;
        }
      }
      strokeStartHolesRef.current = holesRef.current;
      strokeStartObjectsRef.current = objectsRef.current;

      if (brushMode === 'pen' && activeTabRef.current !== 'motion') {   // 動畫頁不畫、不擦
        e.stopPropagation();
        /* 在新增符號／圖形清單按下畫筆後，畫的是當前白框選項，而不是遮罩圖案。
           第一下就生成，之後依物件實際尺寸控制間距。 */
        const palette = objectBrushChoiceRef.current;
        if (palette && offs && x >= 0 && x <= offs.cw && y >= 0 && y <= offs.ch) {
          const size = stampPaletteObject(palette, x, y);
          lastDrawPosRef.current = { x, y };
          interactionRef.current = {
            type: 'brush_object', startX: x, startY: y,
            isClick: false, hitItself: true, palette,
            minDistance: Math.max(18, size * 1.08),
          };
          return;
        }
        if (offs && clickedSide) {
          const { baseW: bw, baseH: bh } = imageState;
          let localX = -1;
          let localY = -1;
          if (clickedSide === 'image') {
            localX = x - offs.ix;
            localY = y - offs.iy;
          } else if (clickedSide === 'mask') {
            localX = x - offs.mx;
            localY = y - offs.my;
          }

          if (localX >= 0 && localY >= 0) {
            // 第一下和之後的每一筆用一樣的筆觸間距
            {
              const newHole = {
                id: Math.random().toString(36).substr(2, 9),
                x: localX,
                y: localY,
                randomFactor: Math.random() * 2 - 1,
                randomNumber: Math.floor(Math.random() * 10),
                side: layout === FULL ? 'image' : clickedSide   // 2～6 都不成對：畫在哪一側就是哪一側
              };
              const nextHoles = [...holesRef.current, newHole];
              holesRef.current = nextHoles;setHoles(nextHoles);
              lastPatternStampRef.current=brushStampBounds(newHole);
              lastDrawPosRef.current = { x: localX, y: localY };
            }
            interactionRef.current = { type: 'brush_draw', startX: x, startY: y, clickedSide };
          }
        }
        return;
      } else if (brushMode === 'eraser' && activeTabRef.current !== 'motion') {
        e.stopPropagation();
        if(objectBrushChoiceRef.current){
          eraseBrushObjects({x,y});
          interactionRef.current={type:'brush_object_erase',startX:x,startY:y,lastX:x,lastY:y,isClick:false};return;
        }
        if (offs && clickedSide) {
          const hitHoles = holesRef.current.filter(h => checkHitHole(x, y, h, gs, offs, clickedSide));
          if (hitHoles.length > 0) {
            const hitIds = new Set(hitHoles.map(h => h.id));
            setHoles(prev => prev.filter(h => !hitIds.has(h.id)));
          }
          interactionRef.current = { type: 'brush_erase', lastX: x, lastY: y, startX: x, startY: y, clickedSide };
        }
        return;
      }

      let hitHole = null;
      for (let i = holesRef.current.length - 1; i >= 0; i--) {
        const h = holesRef.current[i];
        if (hitCurrentHole(h, clickedSide)) { hitHole = h; break; }
      }

      if (hitHole) {
        e.stopPropagation();
        if (clickedSide) setSelectedPatternSide(clickedSide);
        const curSel = selectedTarget ? holesRef.current.find(h => h.id === selectedTarget) : null;
        if (selectedTarget === hitHole.id) {
          // 已經選中的圖案：這一下就可以直接拖
          interactionRef.current = { type: 'move_hole', id: hitHole.id, startX: x, startY: y, initX: hitHole.x, initY: hitHole.y, isClick: true, hitItself: true, clickedSide };
        } else if (curSel) {
          /* 已經選中一顆圖案，而手指剛好按在**別顆**圖案上：
             拖 → 搬的仍然是已選中的那顆（選中之後整個畫布都是它的操作區，
             重疊到別顆就拖不動很不合理）；沒拖 → 才把選取換到剛按到的那顆。
             跟浮動物件那邊是同一套規則。 */
          interactionRef.current = {
            type: 'move_hole', id: curSel.id, startX: x, startY: y,
            initX: curSel.x, initY: curSel.y, isClick: true, hitItself: true,
            pickId: hitHole.id, clickedSide,
          };
        } else {
          /* 還沒選中的圖案：這一下只能「點選」，不能順手拖走。
             放開時沒移動才算選中，移動了就什麼都不做 ——
             跟浮動物件（照片、文字）同一套手感，圖案也要一樣。
             要縮放（兩指）本來就已經要先選中，所以三種操作現在一致：
             都得先點一下選起來。 */
          interactionRef.current = { type: 'select_hole', id: hitHole.id, startX: x, startY: y, isClick: true, hitItself: true, clickedSide };
        }
      } else if (selectedTarget) {
        const currentHole = holesRef.current.find(h => h.id === selectedTarget);
        if (currentHole) {
          e.stopPropagation();
          interactionRef.current = { type: 'move_hole', id: selectedTarget, startX: x, startY: y, initX: currentHole.x, initY: currentHole.y, isClick: true, hitItself: false, clickedSide };
        } else {
          setSelectedTarget(null);
        }
      } else if (brushMode === 'off' && offs) {
        e.stopPropagation();
        const inPhoto = x >= offs.ix && x <= offs.ix + offs.iw
          && y >= offs.iy && y <= offs.iy + offs.ih;
        const inMaskPhoto = !!maskImageState?.img && !inPhoto
          && x >= offs.mx && x <= offs.mx + offs.mw && y >= offs.my && y <= offs.my + offs.mh;
        // 動畫頁：底圖（和遮罩那張照片）不能被選中、拖動、縮放 —— 點到它就跟點空白一樣
        const baseLocked = motionLockRef.current;
        if (baseLocked) {
          interactionRef.current = { type: 'deselect_base', isClick: true, hitItself: false };
        } else if (maskSelectedRef.current && inMaskPhoto) {
          const t = currentMaskPhoto(offs);
          baseDragRef.current = { startX: x, startY: y, x: t.x, y: t.y, t, moved: false, mask: true };
          interactionRef.current = { type: 'base_drag', isClick: true, hitItself: true };
        } else if (baseSelectedRef.current && inPhoto) {
          const t = imageTransform;
          baseDragRef.current = { startX: x, startY: y, x: t.x, y: t.y, t, moved: false };
          interactionRef.current = { type: 'base_drag', isClick: true, hitItself: true };
        } else {
          /* 第一下只負責選取底圖；若原本有別的選取，前面的分支只會先取消它，
             不會在同一下誤選到底圖。 */
          interactionRef.current = { type: inPhoto ? 'select_base' : inMaskPhoto ? 'select_mask' : 'deselect_base', isClick: true, hitItself: inPhoto || inMaskPhoto };
        }
      }
    } else if (activePointers.current.size === 2 && !regionScenePinch.current && selectedObjRef.current) {
      /* 選中物件時兩指是在縮放／旋轉那個物件 —— 不再縮放整個預覽。
         沒選中任何東西時才會落到下面那條「雙指縮放預覽」。 */
      e.stopPropagation();
      // 取雙指縮放的起點前，排隊中的拖動要先套用，不然同一格裡加進第二根手指會回到舊的姿態
      flushSync(() => flushMoveNow());
      objDragRef.current = null;
      /* 第一根手指落在形狀外面時，上面那一段已經把「選中形狀」退掉了 ——
         但第二根手指跟上就代表這其實是一個縮放手勢，不是「點外面退出去」。
         把它復原，所以在圖片外面捏也是在調「形狀裡面那張圖」的大小，
         而不是把整個物件放大。 */
      if (!shapeSelRef.current && shapeSelUndoRef.current
        && shapeSelUndoRef.current === selectedObjRef.current) {
        shapeSelRef.current = shapeSelUndoRef.current;
        setShapeSel(shapeSelUndoRef.current);
        justLeftShapeRef.current = false;
      }
      shapeSelUndoRef.current = null;
      const pts2: any[] = Array.from(activePointers.current.values());
      const oo = objectsRef.current.find(z => z.id === selectedObjRef.current);
      /* 動畫頁：不能雙指縮放、旋轉物件 */
      if (oo && activeTabRef.current !== 'motion') {
        objPinchRef.current = {
          id: oo.id,
          d0: Math.max(1, Math.hypot(pts2[0].clientX - pts2[1].clientX, pts2[0].clientY - pts2[1].clientY)),
          a0: Math.atan2(pts2[1].clientY - pts2[0].clientY, pts2[1].clientX - pts2[0].clientX) * 180 / Math.PI,
          w0: oo.w, h0: oo.h, rot0: oo.rot || 0,
          base: oo,
          cx0: oo.x + oo.w / 2, cy0: oo.y + oo.h / 2,
          /* 已經進到「選中形狀」的話，兩指捏的是**圖片在形狀裡的大小**，
             不是整個物件 —— 物件本身的大小與角度在這個狀態下不動。 */
          shapeZoom: shapeSelRef.current === oo.id && isImgShaped(oo.imgShape),
          z0: clampImgZoom(oo.imgShapeZoom),
          // 放大要以形狀的中心為基準，所以要記住捏之前的位移
          sx0: Number(oo.imgShapeX) || 0, sy0: Number(oo.imgShapeY) || 0,
          /* 第二根手指剛落下時 pointermove 仍可能帶著不到一像素的雜訊。
             在真的形成捏合／旋轉手勢前，尺寸必須逐像素維持原值，也不能
             提前跑吸附（否則靠近畫布邊時會在尚未拖動前突然放大）。 */
          gestureStarted: false,
        };
        if (!liftOwn.current && !shapeSelRef.current) liftGrab();
        setObjPinching(true);
      }
    } else if (activePointers.current.size === 2 && !regionScenePinch.current && selectedTarget) {
      e.stopPropagation();
      // 第二根手指加入時保留最新的拖動位置
      flushMoveNow();
      const pts: any[] = Array.from(activePointers.current.values());
      const p1 = { x: (pts[0].clientX - rect.left) * sx, y: (pts[0].clientY - rect.top) * sy };
      const p2 = { x: (pts[1].clientX - rect.left) * sx, y: (pts[1].clientY - rect.top) * sy };
      const hole = holesRef.current.find(h => h.id === selectedTarget);
      // 捏不是點擊：isClick 留著的話放開時會被當成「點了旁邊」而取消選取
      if (hole) interactionRef.current = { type: 'pinch_hole', id: selectedTarget, isClick: false, hitItself: true, startDist: Math.max(1, Math.hypot(p1.x - p2.x, p1.y - p2.y)) };
    } else if (activePointers.current.size === 2 && !regionScenePinch.current && !motionLockRef.current && (baseSelectedRef.current || maskSelectedRef.current)) {
      e.stopPropagation();
      const pts: any[] = Array.from(activePointers.current.values());
      const p1 = { x: (pts[0].clientX - rect.left) * sx, y: (pts[0].clientY - rect.top) * sy };
      const p2 = { x: (pts[1].clientX - rect.left) * sx, y: (pts[1].clientY - rect.top) * sy };
      const layoutOffsets = getLayoutOffsets();
      const mask = maskSelectedRef.current && !!maskImageState?.img;
      const o = layoutOffsets && (mask ? maskPhotoFrame(layoutOffsets) : layoutOffsets);
      if (o) {
        const t = baseDragRef.current?.t || (mask ? currentMaskPhoto(layoutOffsets) : imageTransform);
        movePending.current = null;
        if (mask) setMaskTransform(t); else setImageTransform(t);
        const kk = mask ? 1 : baseFrameScale(o);
        const mx = (p1.x + p2.x) / 2 - o.ix;
        const my = (p1.y + p2.y) / 2 - o.iy;
        basePinchRef.current = {
          mask,
          d0: Math.max(1, Math.hypot(p1.x - p2.x, p1.y - p2.y)),
          w0: t.w, h0: t.h,
          anchorX: (mx - t.x * kk) / Math.max(1, t.w * kk),
          anchorY: (my - t.y * kk) / Math.max(1, t.h * kk),
        };
        baseDragRef.current = null;
        interactionRef.current = { type: 'base_pinch', isClick: false, hitItself: true };
      }
    } else if (activePointers.current.size === 2) {
      // 沒選中東西 → 雙指縮放整個預覽
      e.stopPropagation();
      const intr = interactionRef.current;
      // 第一根手指剛剛畫下去的那一下要收回來，不然縮放會順手戳一個洞
      if (intr?.type?.startsWith('brush_') && strokeStartHolesRef.current) {
        holesRef.current = strokeStartHolesRef.current;
        setHoles(strokeStartHolesRef.current);
        if(strokeStartObjectsRef.current){objectsRef.current=strokeStartObjectsRef.current;setObjects(strokeStartObjectsRef.current);}
      }
      interactionRef.current = null;
      lastDrawPosRef.current = null;
      /* 第一根手指按在物件上（大遮罩幾乎一定會）就開始了「拖物件／點選」；第二根手指
         落下變成縮放預覽時要收掉 —— 不然它一直留著，整段縮放都被當成「正在編輯」，
         每一格把整個場景連遮罩重算一次（不能用縮放快照），放大縮小特別卡。
         拖曳是即時寫回的，收掉不會丟東西；放開時也不會再誤選那個物件。 */
      if (objDragRef.current) {
        flushMoveNow();
        objDragRef.current = null;
        if (objDraggingRef.current) { objDraggingRef.current = false; setObjDragging(false); }
        guidesRef.current = []; setGuides([]);
      }
      if (motionLockRef.current) { viewPinchRef.current = null; return; }
      const pts: any[] = Array.from(activePointers.current.values());
      const c = stageBox();
      const v = viewTRef.current;
      const mx = (pts[0].clientX + pts[1].clientX) / 2 - c.x;
      const my = (pts[0].clientY + pts[1].clientY) / 2 - c.y;
      viewPinchRef.current = {
        d0: Math.max(1, Math.hypot(pts[0].clientX - pts[1].clientX, pts[0].clientY - pts[1].clientY)),
        k0: v.k,
        cx: (mx - v.tx) / v.k,
        cy: (my - v.ty) / v.k,
      };
      { const own = nativeOwnsPinch(); (globalThis as any).__abaiPinchOwned = own; if (own) { hideForNative();
          /* 原生 0.2 秒內都沒回報接到（例如觸控沒進到原生）：當作沒接到，網頁露出並自己縮放 */
          window.setTimeout(() => { if (!fitAnsweredRef.current && activePointers.current.size >= 2) { const g = globalThis as any; g.__abaiFitLog = [...(g.__abaiFitLog || []).slice(-9), '沒回報']; jsOwnsGestureRef.current = true; g.__abaiPinchOwned = false; unhideNow(); } }, 200); } }
    }
  };

  const beginObjStretch = (e: React.PointerEvent, o: any, side: 't' | 'r' | 'b' | 'l', cssK: number) => {
    if (activeTabRef.current === 'motion') return;   // 動畫頁：不能擠壓
    e.stopPropagation(); e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    objDragRef.current = null;
    interactionRef.current = null;
    activePointers.current.clear();
    objStretchRef.current = { pointerId: e.pointerId, id: o.id, side, startX: e.clientX, startY: e.clientY,
      completeRings: o.kind === 'grid-orbits',
      // 花式排列：框一格一格跳（見 fancyStretchSize）
      fancyKind: o.type === 'shape' && isFancyKind(o.kind) ? scoreKindOf(o.kind, o.scoreSeed) : undefined,
      tbw: o.textureBaseW || o.w, tbh: o.textureBaseH || o.h,
      x: o.x, y: o.y, w: o.w, h: o.h, rot: (o.rot || 0) * Math.PI / 180, k: cssK,
      // 膠囊、圓角方對話框：不能擠壓到比原本（沒擠壓過的框）的寬、高還小
      minW: o.type === 'shape' && NO_SHRINK_KINDS.has(o.kind) ? (o.textureBaseW || o.w) : 24,
      minH: o.type === 'shape' && NO_SHRINK_KINDS.has(o.kind) ? (o.textureBaseH || o.h) : 24 };
    setObjStretching(true);
    /* 原生接手（每秒 120 格）：放手才寫回來；沒接到就照舊由這裡做 */
    { const d = objStretchRef.current, wide = side === 'l' || side === 'r', offs = getLayoutOffsetsRef.current?.(), seams = seamLinesRef.current();
      if (offs) liftGrab({ kind: 'side', side, cx: o.x + o.w / 2, cy: o.y + o.h / 2, w: o.w, h: o.h, rot: o.rot || 0, min: wide ? d.minW : d.minH, cell: d.fancyKind ? fancyStretchSize(d.fancyKind, 0, d.tbw, d.tbh, wide) : 0, square: d.completeRings,
        fx: 0, fy: 0, xs: [0, offs.cw, ...seams.xs], ys: [0, offs.ch, ...seams.ys], reach: 4 / Math.max(.001, cssK) }); }
    if (liftOwn.current) return;
    if (o.type === 'shape' && (!o.textureBaseW || !o.textureBaseH)) {
      setObjects(prev => prev.map(z => z.id === o.id ? { ...z, textureBaseW: o.w, textureBaseH: o.h } : z));
    }
    if (o.type === 'text' && !o.sym && (!o.textStretchBaseW || !o.textStretchBaseH)) {
      setObjects(prev => prev.map(z => z.id === o.id ? { ...z, textStretchBaseW: o.w, textStretchBaseH: o.h } : z));
    }
  };
  const moveObjStretch = (e: React.PointerEvent) => {
    const d = objStretchRef.current; if (!d || d.pointerId !== e.pointerId) return;
    e.stopPropagation(); if (liftOwn.current) return;
    const sx = (e.clientX - d.startX) / Math.max(0.001, d.k);
    const sy = (e.clientY - d.startY) / Math.max(0.001, d.k);
    const lx = sx * Math.cos(d.rot) + sy * Math.sin(d.rot);
    const ly = -sx * Math.sin(d.rot) + sy * Math.cos(d.rot);
    const horizontal = d.side === 'l' || d.side === 'r';
    const signed = horizontal ? (d.side === 'r' ? lx : -lx) : (d.side === 'b' ? ly : -ly);
    const oldCx = d.x + d.w / 2, oldCy = d.y + d.h / 2;
    const geometryAt = (size0: number) => {
      const size = d.fancyKind ? fancyStretchSize(d.fancyKind, size0, d.tbw, d.tbh, horizontal) : size0;
      if (horizontal) {
        const w = Math.max(d.minW ?? 24, size);
        const shift = (w - d.w) / 2 * (d.side === 'r' ? 1 : -1);
        const cx = oldCx + shift * Math.cos(d.rot), cy = oldCy + shift * Math.sin(d.rot);
        const h = d.completeRings ? w : d.h;
        return { w, h, x: cx - w / 2, y: cy - h / 2 };
      }
      const h = Math.max(d.minH ?? 24, size);
      const shift = (h - d.h) / 2 * (d.side === 'b' ? 1 : -1);
      const cx = oldCx - shift * Math.sin(d.rot), cy = oldCy + shift * Math.cos(d.rot);
      const w = d.completeRings ? h : d.w;
      return { w, h, x: cx - w / 2, y: cy - h / 2 };
    };
    let next: any = geometryAt(horizontal ? d.w + signed : d.h + signed);
    let nextGuides: any[] = [];
    /* 擠壓只吸附最外框與圖片／遮罩交界，不跟其他物件互吸。用「尺寸再加 1」
       算邊界的導數，再反解剛好貼線的尺寸；因此被拖的邊會吸過去，對邊支點
       完全不動，旋轉過的物件也使用同一套精確幾何。 */
    const offs = getLayoutOffsetsRef.current?.();
    if (offs && enableSnappingRef.current && !movingFast()) {
      const bounds = (g: any) => {
        const a = aabbOf(g.w, g.h, d.rot * 180 / Math.PI);
        const cx = g.x + g.w / 2, cy = g.y + g.h / 2;
        return { l: cx - a.bw / 2, r: cx + a.bw / 2, t: cy - a.bh / 2, b: cy + a.bh / 2 };
      };
      const q = horizontal ? next.w : next.h;
      const b0 = bounds(next), b1 = bounds(geometryAt(q + 1));
      const choices = [
        { axis: 'x', at: b0.l, dv: b1.l - b0.l }, { axis: 'x', at: b0.r, dv: b1.r - b0.r },
        { axis: 'y', at: b0.t, dv: b1.t - b0.t }, { axis: 'y', at: b0.b, dv: b1.b - b0.b },
      ].filter(z => Math.abs(z.dv) > 1e-5)
        .sort((a, b) => Math.abs(b.dv) - Math.abs(a.dv));
      const moving = choices[0];
      if (moving) {
        const seams = seamLinesRef.current();
        const lines = moving.axis === 'x' ? [0, offs.cw, ...seams.xs] : [0, offs.ch, ...seams.ys];
        const threshold = 4 / Math.max(0.001, d.k);
        const line = lines.slice().sort((a, b) => Math.abs(a - moving.at) - Math.abs(b - moving.at))[0];
        if (line !== undefined && Math.abs(line - moving.at) < threshold) {
          const snapQ = q + (line - moving.at) / moving.dv;
          if (snapQ >= 24) {
            next = geometryAt(snapQ);
            nextGuides = [moving.axis === 'x' ? { x: line } : { y: line }];
          }
        }
      }
    }
    // 高更新率觸控一個畫面幀可能送數筆事件；只提交該幀最後的位置，避免
    // React 排隊重畫過期的中間尺寸而造成物件與固定邊來回抖動。
    snapHaptic(guidesRef.current.length, nextGuides.length);
    guidesRef.current = nextGuides;
    queueMove(() => {
      setGuides(nextGuides);
      setObjects(prev => prev.map(o => o.id === d.id ? stretched({ ...o, w: d.w, h: d.h }, { cx: next.x + next.w / 2, cy: next.y + next.h / 2, w: next.w, h: next.h }) : o));
    });
  };
  const endObjStretch = (e: React.PointerEvent) => {
    if (objStretchRef.current?.pointerId !== e.pointerId) return;
    e.stopPropagation(); try { (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    flushMoveNow();
    objStretchRef.current = null;
    setObjStretching(false);
    guidesRef.current = [];
    setGuides([]);
  };

  /* ---- 預覽縮放 ------------------------------------------------------------
     自己實作雙指縮放平移。react-zoom-pan-pinch 靠 touch 事件、畫布上的筆刷與
     拖曳靠 pointer 事件，兩者會互搶（美顏那邊也踩過同一個坑）。
     規則：選中挖洞時雙指仍然是縮放那個洞（原本的行為）；沒選中東西時雙指才是
     縮放整個預覽。單指一律維持原本的筆刷／拖曳。                              */
  const stageRef = useRef<HTMLDivElement>(null);
  const [viewT, setViewT] = useState({ k: 1, tx: 0, ty: 0 });
  const viewTRef = useRef(viewT);
  const committedViewRef = useRef(viewT);
  /* 12/21 第六輪：鏡頭以 viewTRef 為準（捏合、滾輪每格寫它，React 狀態只是跟著它提交）。以前每次重畫都把「已提交的狀態」
     抄回 viewTRef —— 狀態比手勢晚幾格時，會把倍率蓋回中間值（258ae9f4 編輯裡的拼圖放手後倍率自己變的嫌疑）。
     直接設狀態的地方（換照片、換排版、進出拼圖）都同時寫 viewTRef，這裡不再反抄 */
  if (committedViewRef.current !== viewT) committedViewRef.current = viewT;
  /* 12/11 臨時偵錯：給 nativeCollageLayer 記錄選中哪張、各張設定（查完拿掉） */
  useLayoutEffect(() => {
    const g = globalThis as any;
    const selState = () => { const r = photoRegionRef.current, f = (x: any) => !x ? '-' : `${x.lut ?? ''}${x.lut ? '@' + (x.lutAmount ?? 100) : ''}${x.exposure ? '/曝' + x.exposure : ''}${Object.keys(x).filter(k => x[k] && !['lut', 'lutAmount', 'exposure'].includes(k)).map(k => '/' + k).join('')}` || '-';
    return { sel: selectedRegionPhotoRef.current, all: regionAllRef.current, fx: (r?.photos || []).map((p: any) => f(p.fx)), g: f(r?.globalFx) }; };
    const view = () => ({ ...viewTRef.current, solo: soloViewRef.current, cap: maxZoomRef.current });   /* 測試用：讀目前畫面縮放倍率 */
    const regionFx = () => photoRegionRef.current?.photos.map(p => JSON.stringify(p.fx ?? null));   /* 測試用：每張照片目前的調整 */
    g.__abaiSelState = selState;
    g.__abaiViewT = view;
    g.__abaiRegionFx = regionFx;
    return () => {
      if (g.__abaiSelState === selState) delete g.__abaiSelState;
      if (g.__abaiViewT === view) delete g.__abaiViewT;
      if (g.__abaiRegionFx === regionFx) delete g.__abaiRegionFx;
      if (g.__abaiViewMoving === viewMoving) delete g.__abaiViewMoving;
    };
  }, []);
  useLayoutEffect(() => {
    const g = globalThis as any;
    if (!g.__abaiQAFiles) return;
    // Let the device harness locate a visible filled cell without changing selection.
    const hitPhoto = (x: number, y: number) => {
      const source = photoAt(x, y);
      return source?.kind === 'region' && photoContent(source)?.src ? source.index : null;
    };
    g.__abaiHitPhoto = hitPhoto; g.__abaiCollageRegionOrder = () => photoRegionRef.current?.photos.map(p => p.src);
    return () => { if (g.__abaiHitPhoto === hitPhoto) delete g.__abaiHitPhoto; };
  });
  /** js＝這次兩指真的由網頁在縮放（原生沒接）；mid＝兩指現在的中點（放手彈回以它為中心） */
  const viewPinchRef = useRef<{ d0: number; k0: number; cx: number; cy: number; js?: boolean; mid?: { x: number; y: number } } | null>(null);
  /** 12/13：手指捏合放開的時間（放手後一小段不做尺寸／位置漸變，見預覽框 transition） */
  const pinchEndAtRef = useRef(0);
  /* 預覽畫布要畫多細。
     工作解析度只有 1080（為了拖曳順），螢幕上又是 CSS transform 放大 ——
     放到 6 倍等於把 1080 拉成 6480，當然糊。
     所以縮放停下來之後，照「螢幕上實際佔幾個裝置像素」重畫一次；
     算得出多少就放到多少，放不到就不讓你再放大（見 maxZoom），
     這樣任何倍率下都是 1 個畫布像素對 1 個裝置像素，不會有糊掉的區間。 */
  const [previewScale, setPreviewScale] = useState(1);
  const previewScaleRef = useRef(1);
  /** 畫布像素剛好等於螢幕裝置像素時的倍率（fitScale 每次算的時候順便記下來） */
  const deviceScaleRef = useRef(1);
  previewScaleRef.current = previewScale;
  /** 主畫布上一次真的是用哪個倍率畫的（由 renderToCanvas 寫入，見那裡的說明） */
  const drawnScaleRef = useRef(1);
  /** 主畫布上一次重畫的時間（不分是誰畫的）—— 影片那支迴圈用它避免重複畫 */
  const lastMainDrawRef = useRef(0);
  const animationOwnsPaintRef = useRef(false);
  const motionTransitionUntilRef = useRef(0);
  const [motionTransitioning, setMotionTransitioning] = useState(false);
  const previousMotionTabRef = useRef(false);
  /** 正在離開這個工具。立起來之後所有重畫迴圈下一格就收工，把主執行緒讓出來 */
  const leavingRef = useRef(false);
  /** 這一次重畫不要畫選取框／對齊線那一組。只有「離開前拍縮圖」那一下會立起來。 */
  const hideChromeRef = useRef(false);
  /** 每次重畫順手留下的「乾淨成品縮圖」（沒有選取框）。返回鍵直接拿它用。 */
  /** 上一次留縮圖的時間 —— 0.4 秒留一次就夠 */
  /** 播動畫時實際用的倍率（見 MAX_MOTION_PIXELS）。跑不動時會被保險絲往下調 */
  const motionScaleRef = useRef(1);
  /** 上面那個值的上限：畫得動的話會慢慢升回來 */
  const motionScaleCapRef = useRef(1);
  const previewTimer = useRef<number | null>(null);
  /** 畫布在 1 倍時的 CSS 尺寸（放大時直接用它 × 倍率當版面尺寸） */
  const baseCssWRef = useRef(0);
  const [baseCss, setBaseCss] = useState<{ w: number; h: number } | null>(null);
  /** 舞台（工作區）的 CSS 尺寸。動畫頁要靠它算「圖要往上讓多少給播放列」 */
  const [stageSize, setStageSize] = useState({ w: 0, h: 0 });
  /** 第一根手指落下時的挖洞狀態 —— 第二根手指跟上時要把它畫的那一下收回去 */
  const strokeStartHolesRef = useRef<any[] | null>(null);
  const strokeStartObjectsRef = useRef<any[] | null>(null);
  const stageBox = () => {
    const el = stageRef.current;
    if (!el) return { x: 0, y: 0, w: 1, h: 1 };
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  };
  const pendingViewRef = useRef<{ k: number; tx: number; ty: number } | null>(null);
  const viewFrameRef = useRef(0);
  const wheelCommitRef=useRef<ReturnType<typeof setTimeout>|null>(null);
  const wheelUntilRef=useRef(0);
  const viewMoving=React.useCallback(()=>!!viewPinchRef.current||performance.now()<wheelUntilRef.current,[]);
  zoomCheckRef.current=()=>!!viewPinchRef.current||performance.now()<wheelUntilRef.current;
  const wheelPhotoReleaseRef=useRef<(()=>void)|null>(null);
  const liveViewPaintRef = useRef<((next:{k:number;tx:number;ty:number},precise?:boolean)=>void)|null>(null);
  /** 捏合只動鏡頭（見 liveViewPaintRef）：上一次正式畫的倍率、手停下來補正式重畫的計時器 */
  const pinchCamRef = useRef<{k:number}|null>(null);
  const pinchIdleRef = useRef(0);
  const flushView = useCallback((commit = false, precise = false) => {
    if (viewFrameRef.current) cancelAnimationFrame(viewFrameRef.current);
    viewFrameRef.current = 0;
    const next = pendingViewRef.current;
    pendingViewRef.current = null;
    if (next && !commit && liveViewPaintRef.current) liveViewPaintRef.current(next, precise);
    else if (next || commit) setViewT(next || viewTRef.current);
  }, []);
  useEffect(() => () => { if (viewFrameRef.current) cancelAnimationFrame(viewFrameRef.current); }, []);
  useEffect(()=>()=>{if(wheelCommitRef.current!==null)clearTimeout(wheelCommitRef.current);if(pinchIdleRef.current)clearTimeout(pinchIdleRef.current);wheelPhotoReleaseRef.current?.();},[]);
  /* 12/22 第二十輪：不管照片是原生畫還是網頁畫（影片底、整體特效、原生還沒就緒），放大縮小都是「一張圖」：
     畫布固定 1 倍的清晰度、永遠畫整張，縮放只動鏡頭。以前網頁畫的那幾種每一格都照新倍率重排、重畫：
     按著糊、放手才清楚、位置跳一下，又慢。專業修圖／拼圖 App 縮放畫布也都不重算內容 */
  const fitDensity = () => {
    if (activeTabRef.current === 'motion') return false;
    try { if (localStorage.getItem('abaiNativeGesture') === '0') return false; } catch { /* 無痕 */ }
    return true;
  };
  /** 選取框、對齊線、空格按鈕那一層（跟照片分開，見 sizeChrome） */
  const chromeRef = useRef<HTMLDivElement>(null);
  const showFrame = (on: boolean) => { for (const el of [motionFrameRef.current, chromeRef.current]) if (el) el.style.visibility = on ? '' : 'hidden'; };
  /** 內容照幾倍畫：一張圖模式永遠是 1 倍（放大只是鏡頭） */
  const contentZoom = () => fitDensity() ? 1 : viewTRef.current.k;
  const nativeOwnsPinch = () => {
    if (jsOwnsGestureRef.current && activePointers.current.size) return false;   // 只限這一次手勢（放手後不影響下一次）   // 原生回報這次沒接到：整次手勢網頁自己來
    if (!pinchIsSceneRef.current()) return false;   // 選中東西時兩指是在調那一個，不是縮放整張
    if (activeTabRef.current === 'motion' || motionLockRef.current || !nativeLayerRef.current?.active) return false;
    if (simple ? !soloViewRef.current : !(ovFresh() && ovCamRef.current === overlayAckRef.current)) return false;   // 創意拼圖：原生手上要有網頁現在這一版那層的圖
    try { if (localStorage.getItem('abaiNativeGesture') === '0') return false; } catch { /* 無痕 */ }
    return true;
  };
  /* 創意拼圖「一張圖」：網頁那層（圖案、文字、遮罩，照片位置是透明的洞）畫好、停 0.3 秒就存成圖交給原生，疊在照片上。
     12/21 第十八輪（使用者：正常縮放，上方遮罩、圖案時不時閃一下）：以前每次捏合開始、結束都換一次手，網頁那層和原生那張有 1～3 格同時在畫面上，
     半透明的地方疊兩次＝閃一下。現在停著的時候一直由原生那張顯示，整段縮放都不換手；內容在編輯時才換回網頁，
     而且跟主題色在同一次畫面更新裡一起換（見 NativeCollageLayerPlugin 的 watchTheme）→ 任何一格都只看得到其中一層 */
  const paintSeqRef = useRef(1), paintAtRef = useRef(0), overlayAckRef = useRef(0), overlaySentRef = useRef(0), downFreshRef = useRef(false);
  /** 原生手上那張上層圖自己的版本號（內容沒變的重畫只更新 overlayAckRef，這個不變） */
  const ovGenRef = useRef(0);
  const ovSideRef = useRef<'web' | 'native'>('web'), ovSideSeqRef = useRef(0), ovSettleTimerRef = useRef(0);
  /** 第一根手指什麼時候按下、有沒有移動過（按下去造成的重畫內容沒變，先不換手：很可能是要兩指縮放） */
  const downAtRef = useRef(0), downMovedRef = useRef(false);
  /** 進出動畫頁的過場（整張由原生當一張圖移動）進行中：第幾次；0＝沒有。過場中上層圖固定由原生顯示 */
  const slideRef = useRef(0), slideTokRef = useRef(0);
  /** 離開動畫頁、動畫正在收尾（網頁顯示中）的是第幾次過場；0＝沒有 */
  const outroRef = useRef(0);
  /** 這個時間之前的重畫，只要內容簽章一樣就當作沒變（過場剛到定位的那次例行重畫） */
  const stillPaintRef = useRef(0);
  /** 剛進動畫頁：從靜止的樣子平順溶接到動畫第 0 秒（溶接完動畫的時鐘才開始走）。spent＝已經溶接多久 */
  const enterMixRef = useRef<{ from: HTMLCanvasElement; spent: number } | null>(null);
  const dropEnterMix = () => { canvasFree(enterMixRef.current?.from); enterMixRef.current = null; };
  const startEnterMix = () => { dropEnterMix(); const c = canvasRef.current && activeTabRef.current === 'motion' ? canvasCopy(canvasRef.current) : null; if (c) enterMixRef.current = { from: c, spent: 0 }; };
  /** 原生手上那張上層圖（靜止的樣子）是照哪些內容畫的、第幾版：離開動畫頁時內容沒變就直接用，不用等重拍 */
  const stillKeyRef = useRef(''), stillGenRef = useRef(0);
  const stillLookRef = useRef<(skip?: string) => string>(() => '');
  const setOverlaySide = (side: 'web' | 'native') => {
    const L = nativeLayerRef.current, cv = canvasRef.current;
    if (ovSideRef.current === side || (side === 'native' && (!L?.canHoldOverlay || !cv))) return;
    ovSideRef.current = side;
    if (side === 'web') ovCamRef.current = 0;
    /* 0.001：一樣完全看不見，但 WebKit 會一直備著這一層的畫面（剛好 0 會整個放掉，見 RenderLayerBacking::containsPaintedContent），
       換回來的那一格只要改透明度、不用整張重畫。上層物件「少一格」的主因在原生端（見 NativeCollageLayerPlugin 的 setOverlay） */
    if (cv) cv.style.opacity = side === 'native' ? '0.001' : '';
    overlayTheme(side === 'native');
    L?.overlayShow(side === 'native', ++ovSideSeqRef.current);
    { const g = globalThis as any; liftTrace(`顯示 ${side}`); g.__abaiLiftNow = () => ({ side: ovSideRef.current, seq: paintSeqRef.current, ack: overlayAckRef.current, sent: overlaySentRef.current, gen: liftRef.current?.gen, busy: liftBusy.current, own: liftOwn.current, wait: liftAwait.current, idle: liftIdle(), ptr: activePointers.current.size, not: liftWhyNot(selectedObjRef.current), paint: Math.round(performance.now() - paintAtRef.current), fails: liftFails.current.n }); g.__abaiOvSwaps = (g.__abaiOvSwaps || 0) + 1; }
  };
  /** 整張拼圖正由原生縮放（手指按著，或放手後正在彈回） */
  const nativePinching = () => nativeHiddenRef.current || (!!viewPinchRef.current && nativeOwnsPinch());
  /** 網頁那層又畫了一次（可能有新內容）→ 換回網頁顯示 */
  const overlayPainted = () => {
    if (ovSideRef.current !== 'native' || slideRef.current || liftHush.current) return;
    if (liftOwn.current?.on && liftRef.current) { if (liftStill()) overlayAckRef.current = paintSeqRef.current; else liftTrace('拖動中別的東西更新了 ' + liftLost()); return; }   // 手指正在原生那邊動：一定不收走，別的東西變了等放手再換
    if (liftStill()) { overlayAckRef.current = paintSeqRef.current; return; }
    if (performance.now() < stillPaintRef.current && stillKeyRef.current && stillKeyRef.current === stillLookRef.current()) { overlayAckRef.current = paintSeqRef.current; return; }
    if (liftRef.current) liftTrace('換回網頁：' + liftLost());   // 原生移動好的結果寫回來：手上的三層本來就是這個樣子
    if (nativePinching() || (activePointers.current.size && !downMovedRef.current && performance.now() - downAtRef.current < 120)) {
      if (!ovSettleTimerRef.current) ovSettleTimerRef.current = window.setTimeout(() => { ovSettleTimerRef.current = 0; if (paintSeqRef.current !== overlayAckRef.current) overlayPainted(); }, 120);
      return;
    }
    setOverlaySide('web');
  };
  const overlayPaintedRef = useRef(overlayPainted); overlayPaintedRef.current = overlayPainted;
  /* 12/28（使用者：移動、縮放、旋轉物件都要 120 幀，用原生畫的做法）：選中的物件自己一個原生圖層。
     選中後把畫面分三層交給原生（物件下面／物件本身／物件上面），疊起來跟整張一模一樣。手指按下時這裡只判斷「是不是在動它」，
     之後的移動、縮放、旋轉、吸附、對齊線、震動全部在原生（ABAIObjectLift），放手才把結果寫回作品 */
  const liftRef = useRef<{ id: string; gen: number; key: string; pose: Pose; drawn: Pose } | null>(null);
  const liftOwn = useRef<{ id: string; on: boolean } | null>(null), liftPartRef = useRef<LiftPart | null>(null);
  const liftBusy = useRef(false), liftHush = useRef(false), liftAwait = useRef(false), liftUntil = useRef(0), liftTimer = useRef(0), liftBigTimer = useRef(0), liftFails = useRef<{ key: string; n: number }>({ key: '', n: 0 });
  const objAlpha = (o: any) => o?.type === 'image' && !isVideoEl(o.img) && o.img instanceof HTMLImageElement && sourceHasAlpha(o.img);
  const renderSceneRef = useRef<(c: HTMLCanvasElement, s: number) => void>(() => {});
  const liftNote = (o: Record<string, unknown>) => { const g = globalThis as any; g.__abaiLift = { ...(g.__abaiLift || {}), ...o }; };
  /** 最近發生的事（專業測試看原因用） */
  const liftTrace = (t: string) => { const g = globalThis as any; g.__abaiLiftTrace = [...(g.__abaiLiftTrace || []).slice(-23), `${Math.round(performance.now()) % 100000} ${t}`]; };
  /** 跟交給原生時比，是哪裡變了 */
  const liftLost = () => { const l = liftRef.current; if (!l) return '沒有交出去'; const a = l.key, b = stillLookRef.current(l.id); if (a === b) return '內容一樣、位置不同'; let i = 0; while (i < a.length && a[i] === b[i]) i++; return `「${a.slice(Math.max(0, i - 30), i + 40)}」→「${b.slice(Math.max(0, i - 10), i + 40)}」`; };
  /** 原生手上那三層還是不是現在的樣子（手指正在原生那邊動，或剛寫回結果） */
  const liftStill = () => {
    const l = liftRef.current; if (!l) return false;
    if (!liftOwn.current) { if (performance.now() > liftUntil.current) return false; const o = objectsRef.current.find(z => z.id === l.id); if (!o || !samePose(poseOf(o), l.pose)) return false; }
    return stillLookRef.current(l.id) === l.key;
  };
  const liftWhyNot = (id: string | null): string => {
    if (!id) return '沒有選中';
    if (simple || activeTabRef.current === 'motion' || motionLockRef.current || !imageState) return '不在編輯';
    if (!nativeLayerRef.current?.canLift || !fitDensity()) return '原生層沒開';
    if (editingTextRef.current || shapeSelRef.current || polaPhotoRef.current || composeState) return '正在改內容';
    if (isVideoEl(imageState.img) || allVideosRef.current().length) return '有影片';
    if (objComposite.current?.shown && objComposite.current.shown.style.display !== 'none') return '照片特效編輯中';
    return liftBlock(objectsRef.current.find(z => z.id === id), objectsRef.current, isBackdropMask, isVideoEl);
  };
  /** 只畫一部分到自己的畫布：物件本身（可以超出頁面）或疊在它上面的東西 */
  /** 縮放時不是整張等比變大的：圖形的線條粗細、虛線、紋理固定 → 縮放途中要一直照目前大小重畫 */
  const liftVaries = (o: any) => o.type === 'shape';
  /** 會畫到框外很遠的：發光、陰影，還有字比框寬的圖案（love3） */
  const liftWide = (o: any) => inkSpreads(o) || o.kind === 'hole';
  const liftRedraw = async (d: LiftRedraw) => {
    const own = liftOwn.current, a = own?.id === d.id ? liftPaint(d.id, 'object', previewScaleRef.current, d.k, d.rot, d.stretch) : null, L = nativeLayerRef.current; if (!L) return;
    try { await L.lift({ id: d.id, live: a ? await liftFile(a.c, true) : '', liveAt: a?.at ?? [], liveK: d.grown, liveRot: d.rot, ...(d.stretch ? { liveStretch: d.stretch } : null) }); } catch { /* 這一張沒換到：手上那張先頂著，下一次再換 */ }
  };
  /** 擠壓後的樣子。第一次擠壓要記下原本的寬高（紋理、字的密度照原本的） */
  const stretched = (o: any, s: { cx: number; cy: number; w: number; h: number }) => ({ ...o, x: s.cx - s.w / 2, y: s.cy - s.h / 2, w: s.w, h: s.h,
    ...(o.type === 'shape' && (!o.textureBaseW || !o.textureBaseH) ? { textureBaseW: o.w, textureBaseH: o.h } : null), ...(o.type === 'text' && !o.sym && (!o.textStretchBaseW || !o.textStretchBaseH) ? { textStretchBaseW: o.w, textStretchBaseH: o.h } : null) });
  const liftPaint = (id: string, part: 'object' | 'above', scale: number, k = 1, rot?: number, stretch?: LiftRedraw['stretch'], shift?: [number, number]) => {
    const all = objectsRef.current, was = all.find(z => z.id === id), o = was && shift ? { ...was, x: was.x + shift[0], y: was.y + shift[1] } : was && stretch ? stretched(was, stretch) : was && (k !== 1 || rot !== undefined) ? { ...was, ...pinchResult(was, k, rot ?? (was.rot || 0), z => plainTextBox(z, true)) } : was, eg = imageState && layoutGeometry(layout, imageState.baseW * scale, imageState.baseH * scale, maskScaleValue.current, liveRatio.current ?? canvasRatio), page = getLayoutOffsets();
    if (!o || !eg || !page) return null;
    const tW = Math.max(1, eg.cw | 0), tH = Math.max(1, eg.ch | 0), win = part === 'object' ? liftWindow(o, tW / page.cw, liftWide(o)) : { x: 0, y: 0, w: tW, h: tH };
    if (win.w * win.h > 24_000_000) return null;
    const c = document.createElement('canvas'), want: LiftPart = { id, part }, keep: [SceneWindow | null, boolean, boolean] = [sceneTileWindow.current, hideChromeRef.current, forceFullPreviewRef.current];
    try { if (o !== was) objectsRef.current = all.map(z => z.id === id ? o : z); liftPartRef.current = want; sceneTileWindow.current = part === 'object' ? win : null; hideChromeRef.current = true; forceFullPreviewRef.current = true; renderSceneRef.current(c, scale); }
    finally { objectsRef.current = all; liftPartRef.current = null; [sceneTileWindow.current, hideChromeRef.current, forceFullPreviewRef.current] = keep; }
    if (!want.ok) { canvasFree(c); return null; }
    return { c, at: [win.x / tW, win.y / tH, win.w / tW, win.h / tH], page: [tW, tH] };
  };
  const liftFile = async (c: HTMLCanvasElement, free: boolean) => { try { return await blobToNativeFile(await canvasPngOffMain(c), 'png'); } finally { if (free) canvasFree(c); } };
  const liftConfig = (id: string) => {
    const o = objectsRef.current.find(z => z.id === id)!, page = getLayoutOffsets()!, cx = o.x + o.w / 2, cy = o.y + o.h / 2, range = pinchRange(o, page, objAlpha(o));
    let ink = [0, 0, 1, 1]; try { const i = objectSelectionInk(o, 1, 0); if (i.w > 0) ink = [i.x / o.w, i.y / o.h, (i.x + i.w) / o.w, (i.y + i.h) / o.h]; } catch { /* 量不到就用整個框 */ }
    const mates = objectsRef.current.filter(z => z && z.id !== id && z.w && z.h).map(z => { const a = inkExtentOf(z, z.w, z.h, z.rot || 0); return [z.x + z.w / 2, z.y + z.h / 2, a.l, a.r, a.t, a.b]; });
    return { id, cw: page.cw, ch: page.ch, cx, cy, w: o.w, h: o.h, rot: o.rot || 0, ink, lines: snapLines(id), mates, snap: !!enableSnappingRef.current, kMin: range.min, kMax: range.max,
      redraw: liftVaries(o) || o.type === 'image' && Math.max(o.w, o.h) * previewScaleRef.current < 900 };   // 照片也照現在的大小重畫：按著跟放手同一種清楚（很大的照片重畫太慢，用清楚版縮小）
  };
  const liftSoon = (ms: number) => { clearTimeout(liftTimer.current); liftTimer.current = window.setTimeout(() => void liftSync(), ms); };
  const liftIdle = () => !activePointers.current.size && !regionTouches.current.size && !objStretchRef.current && !viewPinchRef.current && !slideRef.current && !nativeHiddenRef.current && !liftOwn.current && !isWebMotion();
  /** 讓原生手上的三層＝現在的樣子。只有位置變了就只送設定；大小、角度變了多送物件那張；其他任何東西變了就三層重送 */
  const liftSync = async (): Promise<void> => {
    const L = nativeLayerRef.current, id = selectedObjRef.current, cv = canvasRef.current, el = stageRef.current;
    if (liftBusy.current || !id || !L || !cv || !el || liftWhyNot(id) || !liftIdle()) return;
    if (performance.now() - paintAtRef.current < 60) { liftSoon(40); return; }
    const key = stillLookRef.current(id), l = liftRef.current, o = objectsRef.current.find(z => z.id === id)!, pose = poseOf(o), t0 = performance.now();
    if (liftFails.current.key === key + id && liftFails.current.n > 1) return;
    const keep = !!l && l.id === id && l.key === key && overlayAckRef.current === paintSeqRef.current, redraw = !keep || !sameShape(l!.drawn, pose);
    if (keep && !redraw && l!.gen === paintSeqRef.current && samePose(l!.pose, pose)) { if (ovSideRef.current !== 'native') setOverlaySide('native'); return; }
    liftBusy.current = true; let ok = false, why = '';
    try {
      const msg: Record<string, unknown> = liftConfig(id), files: Promise<unknown>[] = [], put = (k: string, c: HTMLCanvasElement, free: boolean) => files.push(liftFile(c, free).then(p => { msg[k] = p; }));
      if (!keep) {
        const fresh = overlayAckRef.current === paintSeqRef.current, want: LiftPart = { id, part: 'prefix' };
        try { liftPartRef.current = want; liftHush.current = true; regionPaintRef.current?.(); } finally { liftPartRef.current = null; liftHush.current = false; }
        if (fresh) overlayAckRef.current = paintSeqRef.current;   // 只是多畫一次，內容沒變
        if (!want.ok || !backdropPrefix.current?.canvas.width) { why = '底下那層留不下來'; return; }
        put('below', backdropPrefix.current.canvas, false);
        const list = objectsRef.current.filter(z => !z.below); msg.above = '';
        if (list.findIndex(z => z.id === id) < list.length - 1) { const a = liftPaint(id, 'above', previewScaleRef.current); if (!a) { why = '上面那層畫不出來'; return; } put('above', a.c, true); }
      }
      if (redraw) { const a = liftPaint(id, 'object', previewScaleRef.current); if (!a) { why = '物件畫不出來'; return; } msg.objectAt = a.at; put('object', a.c, true); }
      const gen = msg.gen = paintSeqRef.current, r = cv.getBoundingClientRect(), sb = el.getBoundingClientRect(), v = viewTRef.current, drawMs = performance.now() - t0;
      if (!keep) { msg.page = [r.left, r.top, r.width, r.height]; msg.cam = [v.k, v.tx, v.ty, sb.left + sb.width / 2, sb.top + sb.height / 2]; overlaySentRef.current = 0; stillGenRef.current = 0; liftRef.current = null; }
      await Promise.all(files);
      const got = await L.lift(msg); ok = got.ok; why = got.why || '';
      if (!ok) return;
      liftRef.current = { id, gen, key, pose, drawn: redraw ? pose : l!.drawn };
      ovGenRef.current = gen; if (paintSeqRef.current === gen) { overlayAckRef.current = gen; if (liftIdle()) setOverlaySide('native'); }
      liftNote({ id, ms: Math.round(performance.now() - t0), drawMs: Math.round(drawMs), kind: keep ? redraw ? '物件' : '設定' : '三層', n: ((globalThis as any).__abaiLift?.n || 0) + 1 });
      if (redraw) { clearTimeout(liftBigTimer.current); liftBigTimer.current = window.setTimeout(() => void liftBig(id, gen), 160); }
    } catch (e: any) { why = String(e?.message ?? e); }
    finally {
      liftBusy.current = false; liftTrace(`交給原生 ${ok ? '好' : '沒成 ' + why}；第 ${liftRef.current?.gen ?? 0} 次、現在第 ${paintSeqRef.current} 次`); if (!ok) { liftNote({ why }); if (why !== 'busy') liftFails.current = { key: key + id, n: liftFails.current.key === key + id ? liftFails.current.n + 1 : 1 }; }
      if (selectedObjRef.current && (selectedObjRef.current !== id || paintSeqRef.current !== liftRef.current?.gen)) liftSoon(60);
    }
  };
  /** 放大、旋轉時用的清楚版：同一個樣子畫細一點，最長 2048 */
  const liftBig = async (id: string, gen: number): Promise<void> => {
    if (liftRef.current?.id !== id || liftRef.current.gen !== gen && !samePose(liftRef.current.pose, liftRef.current.drawn)) return;
    if (!liftIdle() || liftBusy.current) { liftBigTimer.current = window.setTimeout(() => void liftBig(id, gen), 200); return; }
    const o = objectsRef.current.find(z => z.id === id), page = getLayoutOffsets(); if (!o || !page || liftVaries(o) || liftWhyNot(id)) return;
    const k = previewScaleRef.current, now = liftWindow(o, k, liftWide(o)), more = Math.min(4, pinchRange(o, page, objAlpha(o)).max, 2048 / Math.max(1, now.w, now.h));
    if (more < 1.15) return;
    const a = liftPaint(id, 'object', k * more); if (!a) return;
    try { const big = await liftFile(a.c, true); await nativeLayerRef.current?.lift({ id, gen, big, bigAt: a.at }); } catch { /* 沒有清楚版就用原本那張 */ }
  };
  /** 手指按在（或正在拖）選中的物件：請原生接手。原生沒接就照舊由這裡移動 */
  const liftGrab = (grip?: Grip) => {
    const l = liftRef.current, L = nativeLayerRef.current; liftOwn.current = null; liftAwait.current = false;
    if (!l || !L || l.id !== selectedObjRef.current || ovSideRef.current !== 'native' || overlayAckRef.current !== paintSeqRef.current || shapeSelUndoRef.current || liftWhyNot(l.id)) { liftNote({ grab: '不接' }); return; }
    const own: { id: string; on: boolean } = { id: l.id, on: false }; liftOwn.current = own;
    void L.liftGrab(l.id, l.gen, grip).then(ok => { liftTrace(`接手 ${ok}`); if (liftOwn.current !== own) return; if (ok) own.on = true; else liftOwn.current = null; liftNote({ grab: ok ? '接了' : '原生沒接' }); });
  };
  const liftEnd = (d: LiftEnd) => {
    liftTrace(`原生放手 ${d.mode}、手指還有 ${activePointers.current.size}`);
    const l = liftRef.current; liftAwait.current = false;
    if (d.mode !== 'tap') {
      const o = objectsRef.current.find(z => z.id === d.id);
      if (o) {
        const next = d.mode === 'drag' ? { ...o, x: d.cx - o.w / 2, y: d.cy - o.h / 2 } : d.mode === 'side' ? stretched(o, d) : { ...o, ...pinchResult(o, d.k, d.rot, z => plainTextBox(z, true)) };
        if (l?.id === d.id) { l.pose = poseOf(next); liftUntil.current = performance.now() + 700; }
        objectsRef.current = objectsRef.current.map(z => z.id === d.id ? next : z);
        setObjects(prev => prev.map(z => z.id === d.id ? next : z));
      }
    }
    if (!activePointers.current.size) liftOwn.current = null;
    liftNote({ ended: d.mode, at: performance.now() }); liftSoon(140);
  };
  const liftEndRef = useRef(liftEnd); liftEndRef.current = liftEnd; const liftRedrawRef = useRef(liftRedraw); liftRedrawRef.current = liftRedraw;
  useEffect(() => { if (simple) return; setLayerLiftSetter(d => liftEndRef.current(d), d => void liftRedrawRef.current(d)); return () => { setLayerLiftSetter(null); clearTimeout(liftTimer.current); clearTimeout(liftBigTimer.current); }; }, [simple]);
  useEffect(() => { if (selectedObj && !simple) liftSoon(30); }, [selectedObj, simple]);
  /** 兩指是要縮放整張拼圖嗎：沒有選中任何照片、圖案、物件、底圖，也沒開著構圖。選中時兩指是在調那一個（網頁處理）。
      12/21 第十八輪：以前原生只看到兩根手指就縮放整張，選中照片用兩指調它的大小時，整張拼圖也跟著動 */
  const pinchIsSceneRef = useRef<() => boolean>(() => true);
  pinchIsSceneRef.current = () => {
    if (activeTabRef.current === 'motion' || motionLockRef.current || slideRef.current) return false;   // 動畫頁、進出動畫頁的過場中不縮放
    if (composeState || selectedObjRef.current || selectedTarget || baseSelectedRef.current || maskSelectedRef.current || polaPhotoRef.current) return false;
    const i = selectedRegionPhotoRef.current;
    return !(i !== null && photoRegionRef.current?.photos[i]?.src);
  };
  /** 第二根手指放上來、但這次是在調選中的東西：原生萬一已經開始縮放整張，立刻回到原樣 */
  const notScenePinch = () => { nativeLayerRef.current?.fitCancel(); if (nativeHiddenRef.current) unhideNow(); };
  /* 選取一變就告訴原生（原生要在手指放上來之前就知道能不能縮放整張） */
  const gateSentRef = useRef<boolean | null>(null), gateTimerRef = useRef(0);
  useEffect(() => {
    const push = (n: number) => { gateTimerRef.current = 0; const L = nativeLayerRef.current;
      if (!L?.active || gateSentRef.current === null || gateSentRef.current === pinchIsSceneRef.current()) return;
      void L.syncCam().catch(() => false).then(ok => { if (!ok && n < 8 && !gateTimerRef.current) gateTimerRef.current = window.setTimeout(() => push(n + 1), 120); }); };
    if (!gateTimerRef.current) push(0);
  });
  useEffect(() => () => { if (gateTimerRef.current) clearTimeout(gateTimerRef.current); if (ovSettleTimerRef.current) clearTimeout(ovSettleTimerRef.current); overlayTheme(false); }, []);
  /** 原生手上那層的圖能不能用：手指按著時看「第一根手指按下那一刻」是不是最新的；沒按著看現在 */
  const jsOwnsGestureRef = useRef(false), fitAnsweredRef = useRef(false);
  const unhideNow = () => { if (revealTimerRef.current) { clearTimeout(revealTimerRef.current); revealTimerRef.current = 0; }
    showFrame(true); nativeHiddenRef.current = false; };
  /** 原生的鏡頭已經知道「可以用哪一版上層圖」（見 NativeCollageLayer.syncCam）；同時只送一次 */
  const ovCamRef = useRef(0), ovCamBusyRef = useRef(false);
  const syncOverlayCam = (seq: number) => {
    if (ovCamBusyRef.current || activePointers.current.size) return; ovCamBusyRef.current = true;
    void (nativeLayerRef.current?.syncCam() ?? Promise.resolve(false)).catch(() => false).then(ok => { ovCamBusyRef.current = false; if (ok && overlayAckRef.current === seq && ovSideRef.current === 'native') ovCamRef.current = seq; });
  };
  const ovFresh = () => ovSideRef.current === 'native' && overlayAckRef.current > 0 && (activePointers.current.size ? downFreshRef.current : overlayAckRef.current === paintSeqRef.current);
  const nativeHiddenRef = useRef(false), revealTimerRef = useRef(0);
  const revealAfterNativeRef = useRef<(() => void) | null>(null);
  /* 縮放中藏起來的只剩網頁的外框、選取框（圖案那層本來就由原生顯示）：網頁照新的倍率排好後露出 */
  revealAfterNativeRef.current = () => {
    if (!nativeHiddenRef.current) return;
    if (revealTimerRef.current) { clearTimeout(revealTimerRef.current); revealTimerRef.current = 0; }
    requestAnimationFrame(() => requestAnimationFrame(() => {
      showFrame(true);
      nativeHiddenRef.current = false;
    }));
  };
  const hideForNative = () => {
    if (simple || !motionFrameRef.current) return;
    showFrame(false); nativeHiddenRef.current = true;
    /* 保險：原生沒接（或沒交回）就 2 秒後露出來 */
    if (revealTimerRef.current) clearTimeout(revealTimerRef.current);
    revealTimerRef.current = window.setTimeout(() => { revealTimerRef.current = 0; if (activePointers.current.size) { hideForNative(); return; } revealAfterNativeRef.current?.(); }, 2000);
  };
  /** 把網頁那層（靜止的樣子）拍成一張圖交給原生。r＝它在新版面的框 */
  const captureOverlay = async (cv: HTMLCanvasElement, r: { left: number; top: number; width: number; height: number }, v = { k: 1, tx: 0, ty: 0 }): Promise<boolean> => {
    const L = nativeLayerRef.current, el = stageRef.current; if (!L?.active || !el || !cv.width) return false;
    const seq = overlaySentRef.current = paintSeqRef.current, sb = el.getBoundingClientRect(), look = stillLookRef.current(); liftRef.current = null;
    try {
      const b = await canvasPngOffMain(cv).catch(() => new Promise<Blob | null>(res => cv.toBlob(res, 'image/png')));
      if (!b) return false;
      const path = await blobToNativeFile(b, 'png');
      const ok = await L.sendOverlay({ path, gen: seq, l: r.left, t: r.top, w: r.width, h: r.height, k: v.k, tx: v.tx, ty: v.ty, cx: sb.left + sb.width / 2, cy: sb.top + sb.height / 2 });
      if (ok) { ovGenRef.current = overlayAckRef.current = stillGenRef.current = seq; stillKeyRef.current = look; } else overlaySentRef.current = 0;
      return ok;
    } catch { overlaySentRef.current = 0; return false; }
  };
  useEffect(() => {
    if (simple) return;
    const id = window.setInterval(() => {
      const L = nativeLayerRef.current, cv = canvasRef.current, el = stageRef.current;
      if (!L?.active) { overlayAckRef.current = 0; overlaySentRef.current = 0; setOverlaySide('web'); return; }   // 原生層收掉了：那張圖也跟著沒了，之後要重送
      if (slideRef.current) return;   // 進出動畫頁的過場中：不換手、不重拍（那時量到的位置還在路上）
      if (!cv || !el || activeTabRef.current === 'motion' || motionLockRef.current) { setOverlaySide('web'); return; }
      const seq = paintSeqRef.current; const g = globalThis as any;
      g.__abaiOv = { seq, sent: overlaySentRef.current, ack: overlayAckRef.current, side: ovSideRef.current, idleMs: Math.round(performance.now() - paintAtRef.current), pos: cv.style.position || '-', w: cv.width, ptr: activePointers.current.size, encodeMs: g.__abaiOv?.encodeMs, blockMs: g.__abaiOv?.blockMs, why: g.__abaiOv?.why ?? '' };
      /* 畫布元素被 React 換新（沒有藏起來）：兩層會同時看得到 → 換回網頁 */
      if (ovSideRef.current === 'native' && !(parseFloat(cv.style.opacity || '1') < .5)) setOverlaySide('web');
      if (ovSideRef.current === 'native' && overlayAckRef.current !== seq) overlayPainted();
      const busy = activePointers.current.size > 0 || regionTouches.current.size > 0 || !!viewPinchRef.current || nativeHiddenRef.current || isWebMotion();
      if (liftBusy.current || liftOwn.current) return;
      const lifted = selectedObjRef.current, lk = liftFails.current.n > 1 && lifted ? stillLookRef.current(lifted) + lifted : '';
      if (lifted && !liftWhyNot(lifted) && !(lk && lk === liftFails.current.key)) {
        const l = liftRef.current; if (l?.id === lifted && l.gen === seq && overlayAckRef.current === seq) { if (!busy) setOverlaySide('native'); } else if (!busy && performance.now() - paintAtRef.current > 120) void liftSync();
        return;
      }
      if (overlayAckRef.current === seq && (!liftRef.current || liftRef.current.gen === seq)) {
        if (!busy) setOverlaySide('native');
        if (!busy && ovSideRef.current === 'native' && ovCamRef.current !== seq) syncOverlayCam(seq);
        return;
      }
      if (seq === overlaySentRef.current || performance.now() - paintAtRef.current < 110 || busy) return;
      const win = (cv as any).__abaiWin as { x: number; y: number; w: number; h: number; tW: number; tH: number } | undefined;
      if (!cv.width || (win && (win.x > 0 || win.y > 0 || win.w < win.tW - 1 || win.h < win.tH - 1))) { g.__abaiOv.why = '畫布只畫了一塊'; return; }   // 看實際畫到的範圍（不是 CSS 定位）
      overlaySentRef.current = seq; liftRef.current = null;
      const r = cv.getBoundingClientRect(), sb = el.getBoundingClientRect(), v = viewTRef.current, e0 = performance.now();
      const send = (b: Blob | null) => { if (!b) { g.__abaiOv.why = '轉圖失敗'; overlaySentRef.current = 0; return; }
        g.__abaiOv.encodeMs = Math.round(performance.now() - e0);
        void blobToNativeFile(b, 'png').then(path => nativeLayerRef.current?.sendOverlay({ path, gen: seq, l: r.left, t: r.top, w: r.width, h: r.height, k: v.k, tx: v.tx, ty: v.ty, cx: sb.left + sb.width / 2, cy: sb.top + sb.height / 2 }))
          .then(ok => { if (ok) ovGenRef.current = seq; g.__abaiOv.why = ok ? (seq === paintSeqRef.current ? '' : '送到時又重畫了') : '原生沒收'; if (ok && seq === paintSeqRef.current) overlayAckRef.current = seq; else if (!ok) overlaySentRef.current = 0; })
          .catch(e => { g.__abaiOv.why = '傳檔失敗 ' + String(e?.message ?? e).slice(0, 80); overlaySentRef.current = 0; });
      };
      void canvasPngOffMain(cv).then(send, () => cv.toBlob(send, 'image/png'));
      g.__abaiOv.blockMs = Math.round(performance.now() - e0);
    }, 80);
    return () => { clearInterval(id); setOverlaySide('web'); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [simple]);
  (globalThis as any).__abaiNativeFit = nativeOwnsPinch;
  const applyViewRef = useRef<((k: number, tx: number, ty: number, src?: string) => void) | null>(null);
  const flushViewRef = useRef<((commit?: boolean) => void) | null>(null);
  /** elastic：'rubber'＝兩指拉過頭時有阻力（k 已經算過阻力，這裡只管平移）、'free'＝彈回途中，不夾 */
  const applyView = useCallback((k: number, tx: number, ty: number, src = '', elastic?: 'rubber' | 'free') => {
    if (motionLockRef.current) return;
    /* 12/21 測試用：每次改鏡頭記來源（258ae9f4 實機編輯裡的拼圖放手後自己放大到 2.8 倍，查是誰改的） */
    {const g=globalThis as any;if(Array.isArray(g.__abaiViewLog)&&g.__abaiViewLog.length<200)g.__abaiViewLog.push(`${Math.round(performance.now())}${src||'?'}k${k.toFixed(2)}p${activePointers.current.size}${viewPinchRef.current?'捏':''}`);}
    const c = stageBox();
    const kk = elastic ? k : Math.max(1, Math.min(soloViewRef.current || fitDensity() ? 6 : maxZoomRef.current, k));   // 一張圖模式：跟原生手勢同一個上限（不同的話放手會縮回去）
    // 限制平移範圍，免得把圖拖出畫面找不回來
    const { x: mx, y: my } = panLimit(kk, c.w, c.h);
    const next = elastic === 'free' ? { k, tx, ty } : elastic ? { k, tx: rubber(tx, mx), ty: rubber(ty, my) }
      : { k: kk, tx: Math.max(-mx, Math.min(mx, tx)), ty: Math.max(-my, Math.min(my, ty)) };
    pendingViewRef.current = next;
    viewTRef.current = next;
    if (!viewFrameRef.current) viewFrameRef.current = requestAnimationFrame(() => flushView());
  }, [flushView]);
  applyViewRef.current = applyView; flushViewRef.current = flushView;
  /* 網頁自己接的兩指縮放放手：彈回合法範圍（跟原生 endFit 同一條曲線）。彈回途中又碰到畫面就停在那裡接著用 */
  const settleRafRef = useRef(0);
  const stopSettle = (finish = false) => {
    if (!settleRafRef.current) return;
    cancelAnimationFrame(settleRafRef.current); settleRafRef.current = 0; wheelUntilRef.current = 0;
    if (finish) { const v = viewTRef.current; applyView(v.k, v.tx, v.ty, '彈回收尾'); flushView(true); }
  };
  const settleWebPinch = () => {
    const pin = viewPinchRef.current; if (!pin?.js || !fitDensity()) return;
    const c = stageBox(), from = { ...viewTRef.current }, to = settleTarget(from, pin.mid ?? { x: 0, y: 0 }, 6, c.w, c.h);
    stopSettle();
    if (settled(from, to)) { if (from.k !== to.k || from.tx !== to.tx || from.ty !== to.ty) { applyView(to.k, to.tx, to.ty, '放手'); flushView(true); } return; }
    const t0 = performance.now(); wheelUntilRef.current = t0 + SETTLE_MS + 60;   // 彈回中還算在動（背景工作、靜止對帳都先等）
    const step = () => {
      const ms = performance.now() - t0;
      if (ms >= SETTLE_MS) { settleRafRef.current = 0; wheelUntilRef.current = 0; applyView(to.k, to.tx, to.ty, '彈回'); flushView(true); return; }
      const q = settleAt(from, to, ms); applyView(q.k, q.tx, q.ty, '彈回', 'free'); flushView();
      settleRafRef.current = requestAnimationFrame(step);
    };
    settleRafRef.current = requestAnimationFrame(step);
  };
  const settleWebPinchRef = useRef(settleWebPinch); settleWebPinchRef.current = settleWebPinch;
  useEffect(() => () => { if (settleRafRef.current) cancelAnimationFrame(settleRafRef.current); }, []);
  /* 「還能放大到幾倍而不糊」的上限 —— 由記憶體預算反推。
     算不到那麼細就不讓你再放大，所以任何倍率下都是清楚的，
     而且畫布總量永遠壓在預算內（分頁不會被系統回收）。
     這一行由 renderCanvas 算完之後寫進來（那時才知道畫布佔多少 CSS 寬）。 */
  const maxZoomRef = useRef(6);
  const stageRevealedRef = useRef(false);
  const revealStage = () => { if (stageRevealedRef.current) return; stageRevealedRef.current = true; const el = stageRef.current; if (el) el.style.opacity = ''; };
  const stageHasImage = !!imageState;
  useLayoutEffect(() => {
    if (!stageHasImage || stageRevealedRef.current) return;
    const el = stageRef.current; if (el) el.style.opacity = '0';
    const t = window.setTimeout(revealStage, 1200);   // 保險：最多藏 1.2 秒
    return () => clearTimeout(t);
  }, [stageHasImage]);   // eslint-disable-line react-hooks/exhaustive-deps
  /* 12/10 使用者回報「無法縮放到想要的大小」：上限是照網頁畫布的記憶體預算算的。
     原生單一畫面模式照片由原生用原圖直接畫到螢幕解析度，網頁畫布只剩透明的介面，不受那個預算限制 → 放大上限給到 6 倍 */
  const soloViewRef = useRef(false);
  /* 12/21 第十九輪：創意拼圖也整張由原生畫（底色、墊在遮罩底下的照片、中間的照片），網頁只畫遮罩、圖案、貼圖、文字 */
  const creativeSoloRef = useRef(false);
  const soloWmOkRef = useRef(false);
  /* 12/21 第十二輪（使用者：改成原生直接接手勢）：簡易拼圖單一畫面模式（照片全由原生畫、網頁那層透明）兩指捏合由原生自己接、
     同一格移照片；網頁照樣收同樣的觸控算出一樣的鏡頭（照常重畫變清楚）。這裡告訴原生現在的鏡頭、舞台、上限、能不能接、是不是靜止 */
  useEffect(() => {
    setLayerCamProvider(() => {
      const el = stageRef.current; if (!el) return null;
      const r = el.getBoundingClientRect(), v = viewTRef.current;
      let allowed = true; try { allowed = localStorage.getItem('abaiNativeGesture') !== '0'; } catch { /* 無痕 */ }
      const on = allowed && (simple ? soloViewRef.current : !!nativeLayerRef.current?.active);   // 動畫頁也是同一張圖（只是不能縮放，見 pinch）
      const rest = !viewPinchRef.current && !pendingViewRef.current && !viewFrameRef.current && performance.now() >= wheelUntilRef.current;
      return { on, rest, k: v.k, tx: v.tx, ty: v.ty, cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: r.width, h: r.height, maxK: 6, fit: true, ov: simple ? 0 : ovFresh() ? ovGenRef.current : -1, pinch: (gateSentRef.current = pinchIsSceneRef.current()) };
    });
    /* 原生彈回後交回的鏡頭：網頁照它正式更新（點選、拖照片的位置才對得上） */
    setLayerCamSetter((k, tx, ty) => { applyViewRef.current?.(k, tx, ty, '原生'); flushViewRef.current?.(true); revealAfterNativeRef.current?.(); });
    /* 原生明確說這次兩指沒接到：網頁那層立刻露出、這一整次手勢改由網頁自己縮放（不會白白藏著、畫面不動） */
    setLayerFitSetter((ok, why) => { const g = globalThis as any; g.__abaiFitLog = [...(g.__abaiFitLog || []).slice(-9), ok ? 'ok' : why]; (g.__abaiFitAll ||= []).push(ok ? 'ok' : why);
      fitAnsweredRef.current = true;
      /* 原生其實有接到、只是回報晚於 0.2 秒（網頁已先接手）：還給原生，不能兩邊同時縮放 */
      if (ok) {
        if (!viewPinchRef.current && activePointers.current.size + regionTouches.current.size >= 2 && !pinchIsSceneRef.current()) { notScenePinch(); return; }
        if (!simple) ovCamRef.current = overlayAckRef.current;
        if (activePointers.current.size && (jsOwnsGestureRef.current || (!simple && !nativeHiddenRef.current))) { jsOwnsGestureRef.current = false; g.__abaiPinchOwned = true; hideForNative(); } return; }
      jsOwnsGestureRef.current = true; (globalThis as any).__abaiPinchOwned = false; unhideNow(); });
    return () => { setLayerCamProvider(null); setLayerCamSetter(null); setLayerFitSetter(null); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [simple]);
  /** 這張拼圖在預算內能畫到的最大畫布倍率 */
  const maxPreviewScale = useCallback(() => {
    if (!imageState) return 1;
    // 沒有紋理時暫存畫布只有兩張（底色、挖完洞的）
    const one = previewPixelsAt(layout, imageState.baseW, imageState.baseH, maskScale, 1,
      patternType !== 'none' ? 3 : 2, canvasRatio);
    return Math.max(1, Math.sqrt(MAX_PREVIEW_PIXELS / Math.max(1, one)));
  }, [imageState, layout, maskScale, patternType, canvasRatio]);
  /* 「這張拼圖畫到多細就夠了」——照它在螢幕上實際佔幾個裝置像素反推。
     ×1.35 的超取樣與 0.25 的進位跟下面那支防抖用的是同一條算式。

     這裡不夾 Math.max(1, …)，也就是不保證「畫布永遠不小於工作解析度」。
     四周包圍時工作解析度是 原圖×(1+2×比例)，比例拉到 1/1.4 就變成 2623×1967
     ——但螢幕上只有 358 CSS px（716 個裝置像素）。等於每一格都在畫 13 倍
     用不到的像素，拉比例滑桿因此只剩 8.5fps。
     拿掉那個下限之後，畫布只會縮到「仍然比裝置像素多 1.35 倍」為止，
     肉眼看到的銳利度完全一樣（那 1.35 就是原本定的畫質標準）。
     一般排版算出來還是 1.0，所以只有真的浪費的情況會被收斂。 */
  const fitScale = useCallback((cssW: number, csW: number, k: number) => {
    if (!cssW || !csW) return 1;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    // 影片播放中用的倍率：剛好「一個畫布像素對一個螢幕裝置像素」（見影片那支迴圈）
    deviceScaleRef.current = (cssW * k * dpr) / csW;
    /* 畫布至少要有「螢幕裝置像素 × 1.35」那麼細，而且不低於工作解析度。
       （四周包圍會把工作解析度撐到兩千多、遠超過螢幕需要的，
         那個浪費現在從源頭解掉了 —— 它的畫布跟原圖一樣大，
         所以這裡不必再為它破例。） */
    const want = Math.min(maxPreviewScale(), Math.max(1, (cssW * k * dpr * SUPERSAMPLE) / csW));
    /* 進位改成「等比」而不是固定 0.25。
       固定 0.25 在倍率小的時候會多給一大截、倍率大的時候幾乎沒多給，
       實際達成的細緻度就會隨著縮放上下晃（實測 1.46／1.37／1.43／1.39）。
       改成往上取到 3% 的等比階梯之後，每一個縮放倍率拿到的細緻度
       都落在 SUPERSAMPLE ～ SUPERSAMPLE×1.03 之間，肉眼上等於不變。 */
    const STEP = 1.03;
    const snapped = Math.pow(STEP, Math.ceil(Math.log(want) / Math.log(STEP)));
    return Math.max(1, Math.min(maxPreviewScale(), snapped));
  }, [maxPreviewScale]);

  /* 縮放停下來 160ms 後照倍率重畫。拖曳中刻意不重畫 —— 每一格都重烤一張
     幾百萬像素的圖會直接卡死，而且拖曳中本來就看不出銳利度差別。 */
  useEffect(() => {
    if (!imageState || !canvasRef.current) return;
    if (previewTimer.current) window.clearTimeout(previewTimer.current);
    previewTimer.current = window.setTimeout(() => {
      const cs = collageSizeOf(layout, imageState.baseW, imageState.baseH, maskScale, canvasRatio);
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      const cssW = baseCss ? baseCss.w : baseCssWRef.current;
      if (!cssW || !cs.w) return;
      /* ×1.35 的超取樣：剛好 1:1 時圖案邊緣的抗鋸齒沒有取樣空間，多給一點
         才是「一載入就已經最清楚」，不用先放大一次才變利。
         而且無條件進位到 0.25，不會被四捨五入往下砍掉那 0.1。 */
      const snapped = fitScale(cssW, cs.w, fitDensity() ? 1 : viewT.k);   // 第十四輪：一張圖模式放大不重畫變清楚（放手前後一樣）
      setPreviewScale(prev => (Math.abs(prev - snapped) < 0.01 ? prev : snapped));
      /* 播動畫時另外壓一個上限：一秒烤 30 次，照靜態那個倍率跑會把
         手機的畫布記憶體吃光。正常倍率下這一行不會生效。 */
      const one = previewPixelsAt(layout, imageState.baseW, imageState.baseH, maskScale, 1,
        patternType !== 'none' ? 3 : 2, canvasRatio);
      /* 播動畫時用的倍率＝靜態時的倍率，一模一樣 ——
         畫質不因為「正在播」而有任何降級。跟不上的時候改成降格數（見播放迴圈），
         不是降解析度。 */
      motionScaleCapRef.current = snapped;
      motionScaleRef.current = snapped;
    }, Math.max(90, motionTransitionUntilRef.current - performance.now() + 32));
    return () => { if (previewTimer.current) window.clearTimeout(previewTimer.current); };
    /* baseCss 一定要進依賴：第一次算出基準尺寸之前這個 effect 會直接 return，
       而 viewT.k 不會再變 —— 少了它就會永遠停在 previewScale = 1，
       也就是「只有放大過才變清楚」的原因。 */
  }, [viewT.k, imageState, layout, maskScale, canvasRatio, maxPreviewScale, fitScale, baseCss]);

  useEffect(() => {
    let alive = true;
    void warmEditorLuts(lutList);
    (async () => {
      for (const l of lutList) {
        if (!alive) return;
        if (!l.url || getLoadedLut(l.id)) continue;
        await loadLut(l.id, l.url);
        // 背景卡片解碼好不算編輯場景，使用者正在縮放或拖滑桿時不要重建拼圖的 React 樹
        await awaitPhotoIdle();
        if (!alive) return;
        setLutRevision(n => n + 1);
        // 載入另一張卡片不能讓全尺寸的 GPU 場景失效
        if(photoRegionRef.current?.photos.some(p=>p.fx?.lut===l.id)||objectsRef.current.some(o=>o.fx?.lut===l.id))setFxTick(t => t + 1);
      }
    })();
    return () => { alive = false; };
  }, [lutList]);



  // 換一張圖就把縮放歸零
  const viewResetKeyRef = useRef('');
  useEffect(() => {
    const key = imageState ? `${imageState.baseW}x${imageState.baseH}` : '';
    if (key !== viewResetKeyRef.current) {
      viewResetKeyRef.current = key;
      viewTRef.current = { k: 1, tx: 0, ty: 0 }; setViewT(viewTRef.current);
      setPreviewScale(1);
      setBaseCss(null);
    }
  }, [imageState]);

  /* ── 拖曳時把 React 的更新收斂成「一格一次」 ───────────────────────
     pointermove 在手機上一秒可以送 120 次以上（iOS 的高更新率螢幕更多），
     而畫面一秒最多只畫得出 60～120 格。原本每收到一次事件就 setObjects ＋
     setGuides 一次，等於把這個很大的元件整棵重畫一百多次 —— 多出來的那些
     一格都畫不出來，純粹是白工，手感上就是「跟手但鈍鈍的」。

     改成：事件先把結果放進 pendingRef，再排一次 requestAnimationFrame，
     真正的 setState 在那一格裡只做一次。畫面結果完全一樣（畫布本來就是
     一格畫一次），但 React 的重畫次數直接被壓到「最多一格一次」。
     放手時要把還沒送出的那一筆補送掉，位置才不會停在上一格。 */
  const moveRaf = useRef<number | null>(null);
  const movePending = useRef<null | (() => void)>(null);
  const flushMove = useCallback(() => {
    moveRaf.current = null;
    const job = movePending.current;
    movePending.current = null;
    if (job) job();
  }, []);
  const queueMove = useCallback((job: () => void) => {
    movePending.current = job;
    if (moveRaf.current == null) moveRaf.current = requestAnimationFrame(flushMove);
  }, [flushMove]);
  /** 放手／取消時立刻把最後一筆送出去，不要等下一格 */
  const flushMoveNow = useCallback(() => {
    if (moveRaf.current != null) { cancelAnimationFrame(moveRaf.current); moveRaf.current = null; }
    const job = movePending.current;
    movePending.current = null;
    if (job) job();
    // 拖圖案時的位置只放在 liveHolesRef（不經過 React），放手或手勢換人時才一次交給 React
    const live = liveHolesRef.current;
    if (live) { liveHolesRef.current = null; holesRef.current = live; setHoles(live); }
  }, []);
  useEffect(() => () => { if (moveRaf.current != null) cancelAnimationFrame(moveRaf.current); }, []);

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!activePointers.current.has(e.pointerId) || !canvasRef.current || !imageState) return;
    /* 手指在動的時候不要讓背景那些重活（解濾鏡）插隊進來 ——
       解一顆濾鏡是 8ms 的同步運算，卡在拖曳中間就是掉一格。
       見 utils/photoFx.ts 的 deferHeavyWork。 */
    deferHeavyWork();
    if (!activePointers.current.size) { downFreshRef.current = overlayAckRef.current === paintSeqRef.current; downAtRef.current = performance.now(); downMovedRef.current = false; jsOwnsGestureRef.current = false; fitAnsweredRef.current = false; }
    activePointers.current.set(e.pointerId, e);
    /* 動畫頁：物件、圖案、底圖都只能點選，不能移動、縮放、旋轉。
       手指移動一律不處理（拖曳狀態保持「沒動過」），放開時就照「點一下」來選取。 */
    if (activeTabRef.current === 'motion') { e.stopPropagation(); return; }
    const rect = (motionFrameRef.current || canvasRef.current).getBoundingClientRect();
    const ps = drawnScaleRef.current;
    const geometry = getLayoutOffsets();
    const sx = (geometry?.cw || canvasRef.current.width / ps) / rect.width, sy = (geometry?.ch || canvasRef.current.height / ps) / rect.height;
    const x = (e.clientX - rect.left) * sx, y = (e.clientY - rect.top) * sy;
    const gs = imageState?.globalScale || 1;
    // 拍立得裡的照片：拖動＝移動、兩指＝縮放（畫面上任何地方都可以）
    const pg=polaGestureRef.current;
    if(pg){
      e.stopPropagation();
      const o=objectsRef.current.find(z=>z.id===pg.id);
      if(!o||pg.mode==='done')return;
      const fo={...((o as any).frameOpts||{})};
      if(pg.mode==='pan'&&activePointers.current.size>=2){
        const pts=[...activePointers.current.values()];
        polaGestureRef.current={mode:'pinch',id:o.id,d0:Math.max(1,Math.hypot(pts[0].clientX-pts[1].clientX,pts[0].clientY-pts[1].clientY)),z0:fo.imageZoom??1,moved:true};
        return;
      }
      if(pg.mode==='pinch'){
        const pts=[...activePointers.current.values()];if(pts.length<2)return;
        const d=Math.hypot(pts[0].clientX-pts[1].clientX,pts[0].clientY-pts[1].clientY);
        fo.imageZoom=Math.max(1,Math.min(4,pg.z0*d/pg.d0));
      }else{
        const dx=x-pg.sx,dy=y-pg.sy;
        if(!pg.moved&&Math.hypot(dx,dy)<pg.tol)return;
        pg.moved=true;
        const a=-(o.rot||0)*Math.PI/180,lx=dx*Math.cos(a)-dy*Math.sin(a),ly=dx*Math.sin(a)+dy*Math.cos(a);
        const r=polaroidPhotoRect(o.w,o.h,{...fo,imageX:pg.ix0,imageY:pg.iy0});if(!r)return;
        fo.imageX=r.ox>.01?Math.max(-1,Math.min(1,pg.ix0+lx/r.ox)):0;
        fo.imageY=r.oy>.01?Math.max(-1,Math.min(1,pg.iy0+ly/r.oy)):0;
      }
      objectsRef.current=objectsRef.current.map(z=>z.id===o.id?{...z,frameOpts:fo}:z);
      regionPaintRef.current?.();
      return;
    }
    // 雙指縮放預覽時完全不碰筆刷與拖曳
    if (basePinchRef.current && activePointers.current.size >= 2) {
      e.stopPropagation();
      const pts: any[] = Array.from(activePointers.current.values());
      const p1 = { x: (pts[0].clientX - rect.left) * sx, y: (pts[0].clientY - rect.top) * sy };
      const p2 = { x: (pts[1].clientX - rect.left) * sx, y: (pts[1].clientY - rect.top) * sy };
      const pin = basePinchRef.current;
      const layoutOffsets = getLayoutOffsets();
      const o = layoutOffsets && (pin.mask ? maskPhotoFrame(layoutOffsets) : layoutOffsets);
      if (!o) return;
      const kk = pin.mask ? 1 : baseFrameScale(o);
      /* 先把倍率夾到「剛好仍能鋪滿照片框」再算錨點。
         舊版先算一個過小的位置、最後才由 clamp 把尺寸放回最小值，尺寸與位置
         使用不同倍率，繼續往內捏時圖片就會被一格一格推向左邊。 */
      const requested = Math.hypot(p1.x - p2.x, p1.y - p2.y) / pin.d0;
      const minScale = Math.max(
        o.iw / Math.max(1, pin.w0 * kk),
        o.ih / Math.max(1, pin.h0 * kk),
      );
      const scale = Math.max(minScale, Math.min(8, requested));
      const w = pin.w0 * scale, h = pin.h0 * scale;
      const mx = (p1.x + p2.x) / 2 - o.ix;
      const my = (p1.y + p2.y) / 2 - o.iy;
      const t = {
        x: (mx - pin.anchorX * w * kk) / kk,
        y: (my - pin.anchorY * h * kk) / kk,
        w, h,
      };
      const next = pin.mask ? clampMaskPhoto(t, o) : clampBaseTransform(t, o);
      queueMove(() => { if (pin.mask) setMaskTransform(next); else setImageTransform(next); });
      return;
    }
    if (baseDragRef.current && activePointers.current.size === 1) {
      e.stopPropagation();
      const d = baseDragRef.current;
      const layoutOffsets = getLayoutOffsets();
      const o = layoutOffsets && (d.mask ? maskPhotoFrame(layoutOffsets) : layoutOffsets);
      if (!o) return;
      if (Math.hypot(x - d.startX, y - d.startY) > 3) {
        d.moved = true;
        if (interactionRef.current) interactionRef.current.isClick = false;
      }
      const kk = d.mask ? 1 : baseFrameScale(o);
      const t = { ...d.t,
        x: d.x + (x - d.startX) / kk,
        y: d.y + (y - d.startY) / kk,
      };
      const next = d.mask ? clampMaskPhoto(t, o) : clampBaseTransform(t, o);
      d.t = next;
      queueMove(() => { if (d.mask) setMaskTransform(next); else setImageTransform(next); });
      return;
    }
    // 兩指縮放／旋轉浮動物件
    if (objPinchRef.current && activePointers.current.size >= 2) {
      e.stopPropagation();
      const pts2: any[] = Array.from(activePointers.current.values());
      const pin = objPinchRef.current;
      const dist = Math.max(1, Math.hypot(pts2[0].clientX - pts2[1].clientX, pts2[0].clientY - pts2[1].clientY));
      const ang = Math.atan2(pts2[1].clientY - pts2[0].clientY, pts2[1].clientX - pts2[0].clientX) * 180 / Math.PI;
      const initialAngleDelta = ((ang - pin.a0 + 180) % 360 + 360) % 360 - 180;
      if (!pin.gestureStarted) {
        const distanceTravel = Math.abs(dist - pin.d0);
        if (distanceTravel < 2 && Math.abs(initialAngleDelta) < 2) return;
        pin.gestureStarted = true;
      }
      if (liftOwn.current) { liftAwait.current = true; return; }   // 原生正在縮放、旋轉它
      /* 「選中形狀」時兩指捏的是圖片在形狀裡的大小 —— 物件的大小與角度都不動。
         縮回 1 倍以下沒有意義（圖就蓋不滿形狀了），所以下限就是 1。
         倍率變小時位移要跟著夾回可拖的範圍，不然圖會被推出去露出空隙。 */
      if (pin.shapeZoom) {
        const nz = clampImgZoom(pin.z0 * (dist / pin.d0));
        queueMove(() => setObjects(prev => prev.map(o => {
          if (o.id !== pin.id) return o;
          const R = imgShapeRef(o);
          const n = zoomAboutShapeCenter(R.w, R.h, pin.z0, nz, pin.sx0, pin.sy0);
          return { ...o, imgShapeZoom: nz, imgShapeX: n.x, imgShapeY: n.y };
        })));
        return;
      }
      /* 最小、最大可以到幾倍：從手勢開始時的大小算，無論捏幾次都不能突破（規則見 utils/objectLift，原生同一份數字） */
      const { min: pinchMin, max: pinchMax } = pinchRange(pin.base, getLayoutOffsetsRef.current?.(), objAlpha(pin.base));
      let k = Math.max(pinchMin, Math.min(pinchMax, dist / pin.d0));
      const { rotation: nrot } = pinchRotation(pin.rot0, ang - pin.a0);
      /* 倍率也吸一下：讓外接框的某一邊剛好落在畫布邊界／遮罩交界上。
         置中放大時左右算出來的倍率一樣，所以兩條邊會同時貼上、兩條線一起亮。 */
      const pinchSnap = snapPinchScale(k, pin.w0, pin.h0, pin.cx0, pin.cy0, nrot, pin.id);
      k = Math.max(pinchMin, Math.min(pinchMax, pinchSnap.k));
      snapHaptic(guidesRef.current.length, pinchSnap.guides.length);
      guidesRef.current = pinchSnap.guides;
      queueMove(() => {
        const next = pinchResult(pin.base, k, nrot, z => plainTextBox(z, true));   // 每一格畫面只量一次
        setGuides(pinchSnap.guides);
        setObjects(prev => prev.map(o => o.id === pin.id ? { ...o, ...next } : o));
      });
      return;
    }
    // 拖曳浮動物件
    if (objDragRef.current && activePointers.current.size === 1) {
      e.stopPropagation();
      const d = objDragRef.current;
      if (Math.hypot(x - d.startX, y - d.startY) > 3) {
        d.moved = true;
        if (!objDraggingRef.current) {
          objDraggingRef.current = true;
          setObjDragging(true);
        }
      }
      if (liftOwn.current) { if (d.moved) liftAwait.current = true; return; }   // 原生正在移動它
      /* selectOnly 有兩種：
         · pickId 不存在＝什麼都還沒選，這一下只能點選，不搬東西
         · pickId 存在＝已經有選中的物件，只是手指剛好按在別的物件上；
           拖的話搬的是「已選中的那個」（d.id），沒拖才把選取換過去 */
      if (d.selectOnly && !d.pickId) return;
      /* 動畫頁：物件只能點選，不能移動（拖了也不搬，放開沒動才算點選） */
      if (activeTabRef.current === 'motion') return;
      /* 已經進到「選中形狀」、而且手指是**從圖案裡面**按下去的：
         拖曳是在挪動「圖片在形狀裡的位置」。從形狀外面（例如愛心旁邊那塊
         空白角落）按下去拖，還是搬動整個物件。
         判斷只做一次、記在 d.inShape 上 —— 一路拖出去也不會中途換行為。 */
      const oPan = shapeSelRef.current === d.id ? objectsRef.current.find(z => z.id === d.id) : null;
      if (oPan && oPan.img && isImgShaped(oPan.imgShape)) {
        if (d.inShape === undefined) d.inShape = hitShapeOf(oPan, d.startX, d.startY);
        if (d.inShape) {
          if (d.px0 === undefined) { d.px0 = oPan.imgShapeX || 0; d.py0 = oPan.imgShapeY || 0; }
          /* 可以拖的範圍＝圖片蓋過那個正方形之後多出來的部分，除以它換算成 -1~1。
             物件轉過角度的話，手指的方向也要跟著轉回去，不然會歪著跑。 */
          const rot = ((oPan.rot || 0) * Math.PI) / 180;
          const ddx = x - d.startX, ddy = y - d.startY;
          const lx = ddx * Math.cos(-rot) - ddy * Math.sin(-rot);
          const ly = ddx * Math.sin(-rot) + ddy * Math.cos(-rot);
          // 範圍照烤圖時的參考尺寸算（擠壓過的物件框不是圖片原本的比例），再換回物件座標。
          const R = imgShapeRef(oPan);
          const { rx, ry } = imgShapePan(R.w, R.h, oPan.imgShapeZoom);
          const ox = rx * (oPan.w || 1) / R.w, oy = ry * (oPan.h || 1) / R.h;
          const cl = (v: number) => Math.max(-1, Math.min(1, v));
          const px = ox > 0.5 ? cl(d.px0 + lx / ox) : (d.px0 || 0);
          const py = oy > 0.5 ? cl(d.py0 + ly / oy) : (d.py0 || 0);
          queueMove(() => setObjects(prev => prev.map(o =>
            o.id === d.id ? { ...o, imgShapeX: px, imgShapeY: py } : o)));
          return;
        }
      }
      let nx = d.ox + (x - d.startX), ny = d.oy + (y - d.startY);
      /* 對齊線：拖到接近畫布中線或邊界時吸附，並把那條線畫出來。
         門檻用畫布短邊的 1.2%，不管圖多大手感都一樣。 */
      const oNow = objectsRef.current.find(z => z.id === d.id);
      const r2 = snapToGuides(nx, ny, oNow?.w || 0, oNow?.h || 0, oNow?.rot || 0, false, d.id);
      nx = r2.x; ny = r2.y;
      snapHaptic(guidesRef.current.length, r2.guides.length);
      guidesRef.current = r2.guides;
      queueMove(() => {
        setGuides(r2.guides);
        setObjects(prev => prev.map(o => o.id === d.id ? { ...o, x: nx, y: ny } : o));
      });
      return;
    }
    if (viewPinchRef.current && activePointers.current.size >= 2) {
      e.stopPropagation();
      /* 12/21 第十四輪：簡易拼圖一張圖模式由原生自己接捏合（彈性、彈簧回位都在原生做完再交回鏡頭），網頁不再自己算一份 */
      if (nativeOwnsPinch()) return;
      const pts: any[] = Array.from(activePointers.current.entries()).filter(([id]) => !liftedPointers.current.has(id)).map(([, p]) => p);
      if (pts.length < 2) return;
      const pin = viewPinchRef.current;
      const c = stageBox();
      const dist = Math.max(1, Math.hypot(pts[0].clientX - pts[1].clientX, pts[0].clientY - pts[1].clientY));
      const elastic = fitDensity(), raw = pin.k0 * (dist / pin.d0);
      const k = elastic ? rubberK(raw, 6) : Math.max(1, Math.min(soloViewRef.current ? 6 : maxZoomRef.current, raw));
      const mx = (pts[0].clientX + pts[1].clientX) / 2 - c.x;
      const my = (pts[0].clientY + pts[1].clientY) / 2 - c.y;
      pin.js = true; pin.mid = { x: mx, y: my };
      applyView(k, mx - pin.cx * k, my - pin.cy * k, `捏[${pts.map((q: any) => `${q.pointerId ?? ''}@${Math.round(q.clientX)}`).join(',')}]`, elastic ? 'rubber' : undefined);
      return;
    }
    const intr = interactionRef.current;
    if (!intr) return;

    e.stopPropagation();

    if (Math.hypot(x - intr.startX, y - intr.startY) > 3) intr.isClick = false;

    if (intr.type === 'brush_draw') {
      const offs = getLayoutOffsets();
      if (offs && lastDrawPosRef.current && intr.clickedSide) {
        const { baseW: bw, baseH: bh } = imageState;
        let localX = -1;
        let localY = -1;
        if (intr.clickedSide === 'image') {
          localX = x - offs.ix;
          localY = y - offs.iy;
        } else if (intr.clickedSide === 'mask') {
          localX = x - offs.mx;
          localY = y - offs.my;
        }

        if (localX >= 0 && localY >= 0) {
          // 用場景座標的線條來判斷，包含大小變化和旋轉
          if (localX !== lastDrawPosRef.current.x || localY !== lastDrawPosRef.current.y) {
            const newHole = {
              id: Math.random().toString(36).substr(2, 9),
              x: localX,
              y: localY,
              randomFactor: Math.random() * 2 - 1,
              side: layout === FULL ? 'image' : intr.clickedSide
            };
            const bounds=brushStampBounds(newHole);
            if (!lastPatternStampRef.current || brushStepReached(lastPatternStampRef.current,bounds)) {
              const nextHoles = [...holesRef.current, newHole];
              holesRef.current = nextHoles;
              setHoles(nextHoles);
              lastDrawPosRef.current = { x: localX, y: localY };
              lastPatternStampRef.current=bounds;
            }
          }
        }
      }
    } else if (intr.type === 'brush_object') {
      const off = getLayoutOffsets();
      const last = lastDrawPosRef.current;
      if (off && last && x >= 0 && x <= off.cw && y >= 0 && y <= off.ch) {
        const dist = Math.hypot(x - last.x, y - last.y);
        if (dist >= Math.max(18, intr.minDistance || 18)) {
          const size = stampPaletteObject(intr.palette, x, y);
          intr.minDistance = Math.max(18, size * 1.08);
          lastDrawPosRef.current = { x, y };
        }
      }
    } else if (intr.type === 'brush_object_erase') {
      eraseBrushObjects({x:intr.lastX,y:intr.lastY},{x,y});intr.lastX=x;intr.lastY=y;
    } else if (intr.type === 'brush_erase') {
      const offs = getLayoutOffsets();
      if (offs && intr.clickedSide) {
        const pA = { x: intr.lastX ?? intr.startX, y: intr.lastY ?? intr.startY };
        const pB = { x, y };
        const hitHoles = holesRef.current.filter(h => checkHitHoleSegment(pA, pB, h, gs, offs, intr.clickedSide));
        if (hitHoles.length > 0) {
          const hitIds = new Set(hitHoles.map(h => h.id));
          setHoles(prev => prev.filter(h => !hitIds.has(h.id)));
        }
        intr.lastX = x;
        intr.lastY = y;
      }
    } else if (intr.type === 'move_hole') {
      const dx = x - intr.startX;
      const dy = y - intr.startY;
      // 四周包圍時圖案活動範圍是整張畫布，用原圖尺寸夾會把它擠回左上角
      const fld = layoutGeometry(layout, imageState.baseW, imageState.baseH, maskScale, canvasRatio);
      /* 並排排版：圖案可以拖過交界、在整張畫布上自由移動（座標仍是自己那一側的，
         所以範圍是「整張畫布減掉自己那一側的原點」）。 */
      const movingHole = (liveHolesRef.current ?? holesRef.current).find(h => h.id === intr.id);
      const ownSide = movingHole?.side && movingHole.side !== 'both' ? movingHole.side : intr.clickedSide || selectedPatternSide;
      const free = layout !== AROUND && layout !== FULL;
      const ox = free ? (ownSide === 'mask' ? fld.mx : fld.ix) : 0, oy = free ? (ownSide === 'mask' ? fld.my : fld.iy) : 0;
      const limX = layout === AROUND ? fld.mw : free ? fld.cw : fld.iw;
      const limY = layout === AROUND ? fld.mh : free ? fld.ch : fld.ih;
      const nx = Math.max(-ox, Math.min(limX - ox, intr.initX + dx));
      const ny = Math.max(-oy, Math.min(limY - oy, intr.initY + dy));
      queueMove(() => { liveHolesRef.current = (liveHolesRef.current ?? holesRef.current).flatMap(h => {
        if (h.id !== intr.id) return [h];
        const side = h.side && h.side !== 'both' ? h.side : intr.clickedSide || selectedPatternSide;
        const moved = { ...h, side, x: nx, y: ny, manuallyPlaced: true };
        return !h.side || h.side === 'both'
          ? [moved, { ...h, id: h.id + '_paired', side: side === 'image' ? 'mask' : 'image' }]
          : [moved];
      }); livePatternPaintRef.current(); });
    } else if (intr.type === 'pinch_hole') {
      const pts: any[] = Array.from(activePointers.current.values());
      if (pts.length < 2) return;
      const p1 = { x: (pts[0].clientX - rect.left) * sx, y: (pts[0].clientY - rect.top) * sy };
      const p2 = { x: (pts[1].clientX - rect.left) * sx, y: (pts[1].clientY - rect.top) * sy };
      const scale = Math.hypot(p1.x - p2.x, p1.y - p2.y) / intr.startDist;
      const currentScale = intr.pendingScale ?? ((liveHolesRef.current ?? holesRef.current).find(h => h.id === intr.id)?.localScale || 1);
      const nextScale = Math.max(0.2, Math.min(10, currentScale * scale));
      intr.pendingScale = nextScale;
      queueMove(() => { liveHolesRef.current = (liveHolesRef.current ?? holesRef.current).flatMap(h => {
        if (h.id !== intr.id) return [h];
        const side = h.side && h.side !== 'both' ? h.side : selectedPatternSide;
        const resized = { ...h, side, localScale: nextScale };
        return !h.side || h.side === 'both'
          ? [resized, { ...h, id: h.id + '_paired', side: side === 'image' ? 'mask' : 'image' }]
          : [resized];
      }); livePatternPaintRef.current(); });
      // 更新起始距離，縮放才能連續
      intr.startDist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    /* 動畫頁：每一次「點一下」物件或圖案（沒有拖動）都重新閃一次虛線框，同一個物件反覆點也一樣。
       不能只在「選取換了人」時才閃 —— 點已經選著的那個、或閃完之後再點同一個，就什麼都不會出現。 */
    const motionTapTarget = motionLockRef.current ? (() => {
      const d = objDragRef.current;
      if (d && !d.moved && !d.fromBlank) return (d.pickId ?? d.id) as string;
      const it = interactionRef.current;
      if (it && it.isClick) {
        if (it.type === 'move_hole' && it.pickObjId) return it.pickObjId as string;
        if (it.type === 'select_hole' || (it.type === 'move_hole' && it.hitItself)) return 'shape';
      }
      return null;
    })() : null;
    if (motionTapTarget) queueMicrotask(() => chooseMotionTarget(motionTapTarget));
    // 拍立得裡的照片：原地點一下＝什麼都不選；拖過／縮放過＝寫回狀態（可以復原）
    const pg=polaGestureRef.current;
    if(pg){
      if(pg.mode==='pan'&&!pg.moved){
        // 拍貼機：點到另一格有照片的窗口 → 換成選中那一格；其他地方＝什麼都不選
        const o=objectsRef.current.find(z=>z.id===pg.id),hit=o?polaCellAt(o,pg.sx,pg.sy):-1;
        if(o&&hit>=0&&hit!==((o as any).frameOpts?.cell??0)){polaSwitchCell(o.id,hit);regionPaintRef.current?.();}
        else{setPolaPhoto(null);setSelectedObj(null);setSelectedTarget(null);}
      }
      else if(pg.mode!=='done'){const o=objectsRef.current.find(z=>z.id===pg.id);if(o)setObjects(prev=>prev.map(z=>z.id===o.id?{...z,frameOpts:(o as any).frameOpts}:z));}
      // 兩指縮放放開一指時，剩下那一指不要接著變成拖動（等全部放開）
      polaGestureRef.current=activePointers.current.size>1?{mode:'done',id:pg.id,moved:true}:null;
    }
    flushView(true);
    // 還沒送出的那一格先補上，物件才不會停在上一格的位置
    flushMoveNow();
    if (objDragRef.current?.moved || objPinchRef.current) {
      chromeHoldRef.current = true;
      if (chromeHoldTimer.current != null) clearTimeout(chromeHoldTimer.current);
      // 保險：畫布萬一這次不重畫，最多等 400ms 也要把框放出來
      chromeHoldTimer.current = window.setTimeout(() => {
        chromeHoldTimer.current = null;
        if (chromeHoldRef.current) { chromeHoldRef.current = false; occupancyBus.current.forEach(f => f()); }
      }, 400);
    }
    // 已選中的文字／符號，點一下（沒有拖動）→ 直接在畫布上改字
    if (objDragRef.current?.editIfTap && !objDragRef.current.moved) {
      textOpenAtRef.current = performance.now();
      setEditingTextId(objDragRef.current.id);
    }
    if (objDragRef.current?.polaPhotoIfTap && !objDragRef.current.moved) {
      // 選中拍立得裡的照片（拍立得本身取消選中，照片用虛線框）
      const id = objDragRef.current.id;
      polaSwitchCell(id, objDragRef.current.polaPhotoIfTap - 1);
      objDragRef.current.openPanelIfTap = false;
      setSelectedObj(null); setSelectedTarget(null);
      queueMicrotask(() => setPolaPhoto(id));
    }
    if (objDragRef.current?.openPanelIfTap && !objDragRef.current.moved) {
      setActiveTab(t => (t === 'motion' ? t : 'objedit'));
    }
    // 已選中的圖片再點一下（沒有拖動）→ 進到「選中形狀」
    if (objDragRef.current?.shapeIfTap && !objDragRef.current.moved) {
      setShapeSel(objDragRef.current.id);
    }
    /* 點在物件以外的地方、而且完全沒有拖動 → 取消選取。
       但如果這一下才剛從「選中形狀」退出來，就停在「選中圖片」不要再往下掉。 */
    if (objDragRef.current?.fromBlank && !objDragRef.current.moved && !justLeftShapeRef.current) {
      setSelectedObj(null);
    }
    // 還沒選中的物件：只有「點下去沒移動」才算選中，拖了就當作沒發生
    if (objDragRef.current?.selectOnly && !objDragRef.current.moved) {
      // pickId＝這一下真正按到的那個物件（拖動的可能是另一個「已選中的」）
      setSelectedObj(objDragRef.current.pickId ?? objDragRef.current.id);
      setSelectedTarget(null);
    }
    if (![...activePointers.current.keys()].some(id => id !== e.pointerId)) { if (!liftAwait.current) liftOwn.current = null; else window.setTimeout(() => { if (liftAwait.current && !activePointers.current.size) { liftAwait.current = false; liftOwn.current = null; } }, 400); }
    objDragRef.current = null;
    baseDragRef.current = null;
    objDraggingRef.current = false;
    setObjDragging(false);
    if (guidesRef.current.length) { guidesRef.current = []; setGuides([]); }
    if (activePointers.current.size <= 2) { objPinchRef.current = null; setObjPinching(false); }
    if (activePointers.current.size <= 2) basePinchRef.current = null;
    try {
      const target = e.target as HTMLElement;
      if (target && target.hasPointerCapture(e.pointerId)) {
        target.releasePointerCapture(e.pointerId);
      }
    } catch (err) {}
    
    const intr = interactionRef.current;
    if (intr) {
      e.stopPropagation();
      /* 還沒選中的圖案：沒移動才算選中；拖了就當作沒發生（不選、也不動任何圖案） */
      if (intr.type === 'select_hole' && intr.isClick) setSelectedTarget(intr.id);
      if (intr.type === 'select_base' && intr.isClick) {
        setSelectedObj(null); setSelectedTarget(null); setMaskSelected(false); setBaseSelected(true);
      }
      if (intr.type === 'select_mask' && intr.isClick) {
        setSelectedObj(null); setSelectedTarget(null); setBaseSelected(false); setMaskSelected(true);
      }
      if (intr.type === 'deselect_base' && intr.isClick) { setBaseSelected(false); setMaskSelected(false); }
      if (intr.type === 'base_drag' && intr.isClick && intr.pickObjId) {
        // 選中底圖時輕點到物件：換成選中那個物件
        baseSelectedRef.current = false; maskSelectedRef.current = false; selectedObjRef.current = intr.pickObjId;
        setBaseSelected(false); setMaskSelected(false); setSelectedTarget(null);
        setSelectedObj(intr.pickObjId);
      } else if (intr.type === 'base_drag' && intr.isClick && intr.pickHoleId) {
        // 選中底圖時輕點到圖案：換成選中那顆圖案
        setBaseSelected(false); setMaskSelected(false); setSelectedObj(null);
        if (intr.pickSide) setSelectedPatternSide(intr.pickSide);
        setSelectedTarget(intr.pickHoleId);
      } else if (intr.type === 'base_drag' && intr.isClick && !intr.hitItself) { setBaseSelected(false); setMaskSelected(false); }
      // 按在別顆圖案上但沒拖動 → 把選取換到那一顆
      if (intr.type === 'move_hole' && intr.isClick && intr.pickId) setSelectedTarget(intr.pickId);
      // 已選圖案上方剛好有物件：拖動仍是圖案；只有輕點才切換到該物件。
      if (intr.type === 'move_hole' && intr.isClick && intr.pickObjId) {
        setSelectedObj(intr.pickObjId);
        setSelectedTarget(null);
      } else if (intr.isClick && !intr.hitItself && !intr.pickHoleId) {
        setSelectedTarget(null);
      }
      if (intr.type === 'brush_draw' || intr.type === 'brush_object' || intr.type === 'brush_object_erase' || intr.type === 'brush_erase' || intr.type === 'move_hole' || intr.type === 'pinch_hole') {
        if (!(intr.type === 'move_hole' && intr.isClick)) {
          pushHistory(holesRef.current, objectsRef.current);
        }
      }
    }
    activePointers.current.delete(e.pointerId);
    if (activePointers.current.size < 2) { if (viewPinchRef.current) { pinchEndAtRef.current = performance.now(); settleWebPinch(); } viewPinchRef.current = null; flushCapGrow(); }
    if (activePointers.current.size === 0) {
      regionScenePinch.current=false;
      interactionRef.current = null;
      lastDrawPosRef.current = null;
      strokeStartHolesRef.current = null;
      strokeStartObjectsRef.current = null;
    }
    setForceRender(p => p + 1);
  };

  const chromeSelectionRef = useRef({selectedTarget, selectedPatternSide, selectedObj, baseSelected});
  chromeSelectionRef.current = {selectedTarget, selectedPatternSide, selectedObj, baseSelected};
  const patternSceneIdentity = useMemo(() => ({}), [imageState, photoRegion, swapSource, selectedRegionPhoto, layout, canvasRatio, imageTransform,
    maskColor, maskImageState, maskTransform, patternType, dotColor, dotGap, dotSize, dotSquash,
    stripeN, stripeDir, stripeA, stripeB, holeType, customText, getHoleSize, holeAngle, maskScale,
    objects, shapeSel, editingTextId, guides, tuningEdge, objDragging, objPinching, objStretching,
    fxTick, linkMode, linkColor, glowMode, holeGlow, holeGlowColor, glowIdle]);
  // 提交選中的滑桿會改變 React 回呼的身分，但不影響快取的場景端點；只有真正改到場景才讓它們失效
  const regionSceneValue=[imageState,imageState?.img?.src,maskImageState?.img?.src,
    photoRegion&&{...photoRegion,photos:photoRegion.photos.map((p,i)=>i===(selectedRegionPhotoRef.current??0)?{...p,fx:{...p.fx,[regionBlendTool.current]:0}}:p)},
    swapSource,selectedRegionPhoto,layout,canvasRatio,imageTransform,maskColor,maskImageState,maskTransform,
    patternType,dotColor,dotGap,dotSize,dotSquash,stripeN,stripeDir,stripeA,stripeB,holes,holeType,customText,holeSize,sizeJitter,holeAngle,maskScale,
    objects,shapeSel,selectedObj,selectedTarget,selectedPatternSide,baseSelected,regionAll,editingTextId,guides,tuningEdge,objDragging,objPinching,objStretching,
    fxTick,linkMode,linkColor,glowMode,holeGlow,holeGlowColor,glowIdle];
  regionSceneKey.current=JSON.stringify(regionSceneValue,compactSceneValue);
  // 選取、標籤、手勢和分頁是介面，不是場景像素。算進去的話，每次切換都會讓三分之二的整張場景端點快照失效
  const gpuSceneFingerprint=useMemo(()=>JSON.stringify([
    imageState,imageState?.img?.src,maskImageState?.img?.src,
    // 選中照片的裁切是合成器的 uniform。在格子「裡面」拖動或縮放，場景的黑白覆蓋範圍不變
    photoRegion&&{...photoRegion,photos:photoRegion.photos.map((p,j)=>j===(selectedRegionPhotoRef.current??0)?{...p,fx:{},zoom:1,offsetX:0,offsetY:0}:p)},
    layout,canvasRatio,imageTransform,maskColor,maskImageState,maskTransform,patternType,dotColor,dotGap,dotSize,dotSquash,
    stripeN,stripeDir,stripeA,stripeB,holes,holeType,customText,holeSize,sizeJitter,holeAngle,maskScale,objects,
    fxTick,linkMode,linkColor,glowMode,holeGlow,holeGlowColor,glowIdle,selectedRegionPhoto,baseSelected
  ],compactSceneValue),
  [imageState,photoRegion,selectedRegionPhoto,baseSelected,layout,canvasRatio,imageTransform,maskColor,maskImageState,maskTransform,patternType,dotColor,dotGap,dotSize,dotSquash,stripeN,stripeDir,stripeA,stripeB,holes,holeType,customText,holeSize,sizeJitter,holeAngle,maskScale,objects,fxTick,linkMode,linkColor,glowMode,holeGlow,holeGlowColor,glowIdle]);
  regionGpuSceneKey.current=gpuSceneFingerprint;
  // 圖片物件那一條（objComposite）用的場景鑰匙：物件另外逐顆比（被選的那顆不含效果）
  const objCompositeBase=useMemo(()=>JSON.stringify([
    imageState,imageState?.img?.src,maskImageState?.img?.src,photoRegion,
    layout,canvasRatio,imageTransform,maskColor,maskImageState,maskTransform,patternType,dotColor,dotGap,dotSize,dotSquash,
    stripeN,stripeDir,stripeA,stripeB,holes,holeType,customText,holeSize,sizeJitter,holeAngle,maskScale,
    fxTick,linkMode,linkColor,glowMode,holeGlow,holeGlowColor,glowIdle,selectedRegionPhoto,baseSelected
  ],compactSceneValue),
  [imageState,photoRegion,selectedRegionPhoto,baseSelected,layout,canvasRatio,imageTransform,maskColor,maskImageState,maskTransform,patternType,dotColor,dotGap,dotSize,dotSquash,stripeN,stripeDir,stripeA,stripeB,holes,holeType,customText,holeSize,sizeJitter,holeAngle,maskScale,fxTick,linkMode,linkColor,glowMode,holeGlow,holeGlowColor,glowIdle]);
  objCompositeBaseRef.current=objCompositeBase;
  /* 選到圖片物件、在編輯分頁而且閒著：先把黑／白兩張場景拍好（見 objComposite），
     第一次碰滑桿才不用當場重拍兩次整個拼圖。 */
  useEffect(()=>{
    if(activeTab!=='objedit'||!selectedObj)return;
    let dead=false;
    /* 停下來 0.35 秒才備：連續加照片、連續移動時每動一下就重拍兩張場景再傳上顯示卡的話，物件越多越卡（1/1 量到每一格多 20 毫秒） */
    void new Promise(r=>setTimeout(r,350)).then(()=>dead?undefined:awaitPhotoIdle()).then(()=>{
      if(dead||leavingRef.current)return;
      const o=objectsRef.current.find(v=>v.id===selectedObj);
      if(!o||o.type!=='image'||isVideoEl(o.img))return;
      objCompositePrewarm.current=selectedObj;regionPaintRef.current?.();objCompositePrewarm.current=null;
    }).catch(()=>{});
    return()=>{dead=true;};
  },[activeTab,selectedObj,objects]);
  const backdropObjectTokens=useRef(new WeakMap<object,number>()),backdropObjectSerial=useRef(0);
  const backdropSceneFingerprint=useMemo(()=>JSON.stringify([
    imageState,photoRegion,layout,canvasRatio,imageTransform,maskColor,maskImageState,maskTransform,patternType,dotColor,dotGap,dotSize,dotSquash,
    stripeN,stripeDir,stripeA,stripeB,holes,holeType,customText,holeSize,sizeJitter,holeAngle,maskScale,
    fxTick,linkMode,linkColor,glowMode,holeGlow,holeGlowColor,glowIdle,swapSource
  ],compactSceneValue),[imageState,photoRegion,layout,canvasRatio,imageTransform,maskColor,maskImageState,maskTransform,patternType,dotColor,dotGap,dotSize,dotSquash,stripeN,stripeDir,stripeA,stripeB,holes,holeType,customText,holeSize,sizeJitter,holeAngle,maskScale,fxTick,linkMode,linkColor,glowMode,holeGlow,holeGlowColor,glowIdle,swapSource]);
  const lastPatternPaintRef = useRef<{identity:object;holes:any[];scale:number}|null>(null);
  const backdropPrefix=useRef<{key:string;canvas:HTMLCanvasElement}|null>(null);
  /** 拖／捏圖案時，圖案底下那一層的快照（見 renderToCanvas 裡的 patternGestureBase） */
  const patternBaseRef=useRef<{key:string;canvas:HTMLCanvasElement}|null>(null);
  useEffect(()=>()=>{if(backdropPrefix.current)backdropPrefix.current.canvas.width=backdropPrefix.current.canvas.height=1;},[]);
  const forceFullPreviewRef = useRef(false);
  /* ── 離開工具那一刻，大塊的畫布記憶體當場還回去 ────────────────────────
     iPhone 的 WebKit 要等垃圾回收才會真的放掉畫布的記憶體；離開時主頁同時在載入，
     兩邊疊在一起的那一下就可能超過系統上限 → 網頁被系統砍掉重開（又看到開場 logo）。
     所以這裡不等回收：畫布縮成 0、快取清掉，記憶體立刻還回去。
*/
  /* 拍立得裡的照片是非同步載入的（重開草稿、從歷史紀錄打開時）：載好那一刻，
     物件快取、底下那張快照都是「還沒有照片」的版本，全部作廢再重畫 */
  useEffect(()=>onFramePhotoReady(()=>{
    staticObjectTilesRef.current.forEach(v=>{v.tile.width=v.tile.height=0;});staticObjectTilesRef.current.clear();
    if(backdropPrefix.current){backdropPrefix.current.key='';}
    lastPatternPaintRef.current=null;
    regionPaintRef.current?.();
  }),[]);
  /* ── 拍立得裡的照片：選中後可以拖動、雙指縮放 ──────────────────────────
     選中拍立得之後，再點一下照片窗口 → 改成選中裡面的照片（虛線框，框住整張照片）。
     選中照片時，整個畫面都是它的操作區：一指拖動＝移動，兩指＝縮放；
     原地點一下（沒拖）＝取消選取（什麼都不選，不是退回選中拍立得）。 */
  const polaPhotoRef=useRef<string|null>(null);
  const [polaPhoto,setPolaPhotoState]=useState<string|null>(null);
  const setPolaPhoto=(id:string|null)=>{polaPhotoRef.current=id;setPolaPhotoState(id);regionPaintRef.current?.();};
  const polaGestureRef=useRef<any>(null);
  /** 一個點換成物件自己的座標（左上角是 0,0、沒轉之前的方向） */
  const objLocal=(o:any,x:number,y:number)=>{const a=-(o.rot||0)*Math.PI/180,dx=x-(o.x+o.w/2),dy=y-(o.y+o.h/2);
    return {x:dx*Math.cos(a)-dy*Math.sin(a)+o.w/2,y:dx*Math.sin(a)+dy*Math.cos(a)+o.h/2};};
  /** 點在哪一格有照片的窗口（拍貼機四格各自一張；其他規格只有一格），沒有就是 -1 */
  const polaCellAt=(o:any,x:number,y:number)=>{const p=objLocal(o,x,y);return photoCellHit(o.w,o.h,(o as any).frameOpts||{},p.x,p.y);};
  /** 換成選中第 i 格（目前這格存回去）：直接寫進物件 */
  const polaSwitchCell=(id:string,i:number)=>{const upd=(z:any)=>{if(z.id!==id)return z;const fo=z.frameOpts||{};return i===(fo.cell??0)?z:{...z,frameOpts:{...fo,...switchPhotoCell(fo,i)}};};
    objectsRef.current=objectsRef.current.map(upd);setObjects(prev=>prev.map(upd));};
  // 選了別的東西、換分頁時，照片的選取自動結束
  useEffect(()=>{if(selectedObj&&polaPhotoRef.current)setPolaPhoto(null);},[selectedObj]);
  useEffect(()=>{if(polaPhotoRef.current)setPolaPhoto(null);},[activeTab]);
  const mainCanvasSeen=useRef<HTMLCanvasElement|null>(null);
  useEffect(()=>{if(canvasRef.current)mainCanvasSeen.current=canvasRef.current;});
  useEffect(()=>()=>{
    const zap=(c:HTMLCanvasElement|null|undefined)=>{if(c){c.width=0;c.height=0;}};
    zap(mainCanvasSeen.current);mainCanvasSeen.current=null;
    if(backdropPrefix.current){zap(backdropPrefix.current.canvas);backdropPrefix.current=null;}
    if(aroundBdRef.current){zap(aroundBdRef.current.cv);aroundBdRef.current=null;}
    for(const r of [baseMaskCanvasRef,fullMaskCanvasRef,lowerMaskCanvasRef,waveObjectCanvasRef,holeBackdropCanvasRef,dummyCanvasRef])zap(r.current);
    zap(glowLayerRef.current);glowLayerRef.current=null;
    zap(linkGlowScratchRef.current);linkGlowScratchRef.current=null;
    zap(maskScratchRef.current);maskScratchRef.current=null;
    /* 每張照片的特效暫存也一起放：刪照片時本來就會放（見下面 objFxSnapRef 那段），整個離開時卻沒有，
       實機紀錄回主頁後還佔著拼圖照片的光學特效畫布。縮成 1×1（不是 0）：萬一還有排好的計時器拿來畫，也不會丟錯 */
    const one=(c:HTMLCanvasElement|null|undefined)=>{if(c){c.width=1;c.height=1;}};
    for(const sc of vidScratchRef.current.values()){try{releasePhotoFxSurfaceOnExit(sc.base);}catch{}one(sc.geo);one(sc.base);one(sc.cv);one(sc.off);}
    vidScratchRef.current.clear();
    for(const cv of regionFxSurfaces.current.values()){try{releasePhotoFxSurfaceOnExit(cv);}catch{}one(cv);}regionFxSurfaces.current.clear();
    for(const snap of objFxSnapRef.current.values())one(snap);objFxSnapRef.current.clear();
    for(const e of objFxCache.current.values())if(e.cv instanceof HTMLCanvasElement&&e.cv.dataset.regionImmutable==='1')one(e.cv);
    objFxCache.current.clear();
    releaseIdlePhotoFxWork();
    releaseLowResGlow();
  },[]);
  const sceneTileWindow=useRef<SceneWindow|null>(null);
  const pinchBackingCapacity=useRef<{w:number;h:number}|null>(null);
  const linkGlowTilesRef = useRef<LinkGlowTiles|null>(null);
  useEffect(()=>()=>linkGlowTilesRef.current?.dispose(),[]);
  const committedImageTransform=imageTransform,committedHoles=holes;
  const renderScene = useCallback((targetCanvas: HTMLCanvasElement, renderScale: number = 1, previewCapture=false) => {
    /* 整段在 utils/collageScene.ts（原生共用同一份） */
    /* 第十四輪：一張圖模式畫布永遠畫整張（清晰度固定 1 倍，記憶體跟 1 倍時一樣）—— 放大後才交得出整張那層給原生 */
    const fitFullNow = targetCanvas === canvasRef.current && !previewCapture && fitDensity(), keepFF = forceFullPreviewRef.current;
    if (fitFullNow) forceFullPreviewRef.current = true;
    try { return renderCollageScene({ liftPart: liftPartRef.current, liveMaskScale, liveRatio, maskScaleValue, photoRegionRef, objectsRef, committedImageTransform, liveHolesRef, committedHoles, imageState, layout, canvasRatio, chromeSelectionRef, targetCanvas, canvasRef, motionTransitionUntilRef, regionSceneStamp, selectedRegionPhotoRef, creativeSeam, regionHold, swapPaintForced, regionColour, regionSpatial, activeTab, previewCapture, baseEditingWas, baseEditGate, imageStateRef, leavingRef, activePointers, regionPaintRef, regionSliderHeld, objComposite, regionPreflight, regionSelectionFeedbackPending, decodedRegionPhotos, objDragRef, objPinchRef, objStretchRef, baseDragRef, basePinchRef, viewPinchRef, wheelUntilRef, regionGpuSceneKey, renderScale, regionColourActive, regionSpatialActive, animRef, regionEffectCapacity, regionWarmStage, regionPlacements, aroundBdRef, renderToCanvasRef, regionSpatialInput, placeOverMain, sceneColourWarmKey, regionTouches, adjustSubRef, activeTabRef, swapHoverRef, editingTextId, objCompositeBaseRef, compactSceneValue, maskSliderLive, objCompositePrewarm, objWarmStage, objPlacement, vidScratchRef, objGpuIdsRef, objFxCache, allSliderHeld, allBlendToolRef, allBlendStamp, allBlendKeyRef, allBlendDummy, allBlend, simpleAllFxRef, regionSceneKey, regionBlend, regionBlendTool, motionFrameRef, forceFullPreviewRef, motionLockRef, stageRef, sceneTileWindow, isLargeNativePhotoRegion, baseCssWRef, pinchBackingCapacity, polaPhotoRef, tunePrewarmPass, shapeSel, regionPhotoEditingRef, motionTargetFlashRef, swapSource, interactionRef, backdropSceneFingerprint, lutRevision, drawnScaleRef, lastMainDrawRef, lastPatternPaintRef, hideChromeRef, linkMode, glowIdle, guides, patternSceneIdentity, getHoleSize, holeType, customText, patternBaseRef, bvEdit, fxCanvasOf, baseVidCoverRef, maskImageState, patternType, baseMaskCanvasRef, maskTransform, maskColor, dotColor, dotGap, dotSize, dotSquash, stripeN, stripeDir, stripeA, stripeB, maskCacheKeyRef, fullMaskCanvasRef, regionDrawables, objEditImage, seamFlats, exportFlats, seamLiveRef, holeBackdropCanvasRef, regionAllRef, globalInner, aabbOf, tunePrewarmId, backdropObjectTokens, backdropObjectSerial, backdropPrefix, objDragging, objPinching, objStretching, tuningEdge, holeAngle, isHoleFullyInsideMask, basePatRef, cutMaskCacheKeyRef, editCaretRef, editingFieldRef, editingTextRef, fxTick, glowBmpRef, glowLayerCacheRef, glowLayerRef, glowMode, holeBdKeyRef, holeGlow, holeGlowColor, holeTopCacheRef, linkColor, linkGlowScratchRef, linkGlowTilesRef, linkLightCacheRef, lowerMaskCanvasRef, maxZoomRef, moShapeAmpRef, moShapeCfgRef, staticObjectTilesRef, symbolSizeTuningRef, viewTRef, waveObjectCanvasRef, sliderHeld, CreativeSeamless, applyPhotoFx, supportsResidentPhotoEffects, hasPhotoFx, getLoadedLut, warmPhotoFxSurface, warmPhotoSceneColour, awaitPhotoIdle, warmLowfiLut, PhotoSceneColour, supportsSceneColour, regionFrameOverlay: simple }); } finally {
      const mix = enterMixRef.current;
      if (mix && animRef.current && targetCanvas === canvasRef.current && !previewCapture && performance.now() >= motionTransitionUntilRef.current) canvasMix(targetCanvas, mix.from, smooth(mix.spent / 240));
 forceFullPreviewRef.current = keepFF; }
  }, [imageState, bvEdit, photoRegion, swapSource, selectedRegionPhoto, activeTab, layout, canvasRatio, imageTransform, maskColor, maskImageState, maskTransform, patternType, dotColor, dotGap, dotSize, dotSquash,
      stripeN, stripeDir, stripeA, stripeB, holes, holeType, getHoleSize, customText, holeAngle, maskScale, isHoleFullyInsideMask, objects, shapeSel, shapeSel ? selectedObj : null, editingTextId, guides, tuningEdge, objDragging, objPinching, objStretching, fxCanvasOf, fxTick, linkMode, linkColor, glowMode, holeGlow, holeGlowColor, glowIdle, patternSceneIdentity,backdropSceneFingerprint,lutRevision,fontTick,regionAll]);

  /* ── 簡易拼圖「全部照片」那一層 ────────────────────────────────────
     每張照片自己的調整照舊；整體的濾鏡／調節／特效不是把每一張各算一次，而是：
       ① 先把整張拼圖（每張照片＋自己的調整、無縫）拼成一張圖（只在照片或排版變了才重拼，見 globalComp）；
       ② 整張圖套一次整體的設定（GPU，跟單張照片同一支 applyPhotoFx）；
       ③ 結果切回每一格，當成那一格的照片畫 —— 排版、放大、選取框、快取全部照原本的路走。
     存檔也走同一條（解析度換成成品的），所以預覽跟成品一樣；點選單張、回到全部，畫面完全不變。 */
  const globalInner = useRef(false);
  const globalComp = useRef<{ key: string; canvas: HTMLCanvasElement; base?: string; sC?: number; sourceRegion?: PhotoRegion; viewKey?: string } | null>(null);
  const globalOut = useRef<HTMLCanvasElement | null>(null);
  /** 存檔照片交給原生合成時的整體設定（只有逐點顏色；P5）。有值時存檔的每一塊不在網頁套整體 */
  const nativeExportGlobal = useRef<PhotoFx | null>(null);
  /** 原生存檔接手整體設定（顏色或柔光／光暈）時為 true：網頁畫每一塊不再套整體那一層 */
  const nativeExportTakesGlobal = useRef(false);
  const globalCrops = useRef<HTMLCanvasElement[]>([]);
  const globalLast = useRef<{ key: string; G: HTMLCanvasElement } | null>(null);
  const globalBakeSeq = useRef(0), globalBakeOk = useRef(false);
  const globalOverlay = useRef<HTMLCanvasElement | null>(null), globalSettle = useRef(0), globalDrag = useRef<HTMLCanvasElement | null>(null);
  const globalDragTile = useRef<HTMLCanvasElement | null>(null);
  const globalDragState = useRef<{ comp: typeof globalComp.current; canvas: HTMLCanvasElement; region: PhotoRegion; index: number } | null>(null);
  const hideGlobalOverlay = (bake = true) => {
    /* 放大中直接蓋在畫面上的那層（見 presentWindowOverlay）：底下的畫面是「還沒套整體」的樣子，
       先把蓋著的結果畫進畫面再拿掉 —— 不然拿掉到下一次重畫之間可能露出一格沒套整體的畫面（閃一下） */
    if (bake && winOverlay.current) bakeWindowOverlay();
    if (winBakeTimer.current) { clearTimeout(winBakeTimer.current); winBakeTimer.current = 0; }
    winOverlay.current = null; mainUnderKey.current = ''; winResident.current = { key: '', G: null }; colourShownKey.current = ''; guidedState.current.pAll = false; guidedState.current.pRect = null;
    const o = globalOverlay.current; if (o) { o.style.display = 'none'; o.remove(); globalOverlay.current = null; }
    /* 沒放大就用不到 GPU 補清楚那套（貼圖加起來約一百多 MB）：當場放掉，下次放大再建 */
    if (contentZoom() <= 1 && guidedGpu.current) { guidedGpu.current.dispose(); guidedGpu.current.canvas.remove(); guidedGpu.current = null; guidedBufs.current = { raw: new Uint8Array(0) }; guidedState.current = { oGen: -1, dKey: '', pAll: false, pRect: null }; }
  };
  /** 調整「全部照片」時蓋在預覽上的那一層。做不到（還沒有拼好的那張、畫面放大中…）就回 false，照原本的方式畫 */
  /** 只調一張照片時：拼好的整張圖上那一張會變的範圍（那一格＋無縫羽化最多伸進鄰格的寬度＋邊緣 4px）。
   *  GPU 上的來源只重傳這一塊（見 utils/lutGpu markSourceDirtyRect），結果跟整張重傳逐位元相同 */
  const photoDirtyRect = (index: number, sC: number, exact = false) => {
    const region = photoRegionRef.current, t = imageTransform;
    if (!region || !imageState || !t) return null;
    const offsC = layoutGeometry(layout, imageState.baseW * sC, imageState.baseH * sC, maskScaleValue.current, liveRatio.current ?? canvasRatio);
    const rw = t.w * sC, rh = t.h * sC, rects = regionRects(region, rw, rh), r = rects[index];
    if (!r) return null;
    // 無縫羽化最寬＝最小那一格短邊的 25%（seamGeometry：.012＋.238）；沒開無縫也留著，寧可多傳一點
    const smallest = Math.min(...rects.map(q => Math.min(q.w * rw, q.h * rh)));
    const pad = (exact && !region.seamless ? 0 : smallest * 0.25) + 4;
    const x = offsC.ix + t.x * sC + r.x * rw - pad, y = offsC.iy + t.y * sC + r.y * rh - pad;
    return { x, y, w: r.w * rw + pad * 2, h: r.h * rh + pad * 2 };
  };
  /* 「不含整體那一層」的拼圖只跟每張照片自己用的濾鏡色表有關：鍵裡只放那幾張色表（第幾版），不放全域的 lutRevision。
     以前放 lutRevision：點了整體濾鏡 F9、拖的時候 F9 的色表剛載好，整張拼圖被判成要重拼一次（實機拖動中插進一格 35ms） */
  const photoLutTokens = (region: PhotoRegion) => region.photos.map(p => { const id = (p.fx as PhotoFx | undefined)?.lut; return id ? `${id}:${lutObjectId(getLoadedLut(id))}` : ''; }).join(',');
  const globalSceneKey = (region: PhotoRegion, transform: typeof imageTransform) =>
    JSON.stringify([{ ...region, globalFx: undefined }, transform, layout, liveRatio.current ?? canvasRatio, maskScaleValue.current, photoLutTokens(region)], compactSceneValue);
  const globalSceneViewKey = (transform: typeof imageTransform) =>
    JSON.stringify([transform, layout, liveRatio.current ?? canvasRatio, maskScaleValue.current, photoRegionRef.current ? photoLutTokens(photoRegionRef.current) : ''], compactSceneValue);
  const globalSceneWithoutPhotoColour = (region: PhotoRegion, index: number) =>
    globalSceneKey({ ...region, photos: region.photos.map((photo, i) => i === index ? { ...photo, fx: undefined } : photo) }, imageTransform);
  const supportsResidentGlobalTune = (region: PhotoRegion | null, gfx: PhotoFx | undefined, index: number | null) => {
    const qa = (window as Window & { __abaiGlobalTileQA?: { forceLegacy?: boolean } }).__abaiGlobalTileQA;
    if (qa?.forceLegacy || !isNative() || !simple || activeTabRef.current !== 'objedit' ||
      contentZoom() !== 1 || adjustSubRef.current !== 'tune' || !region || region.seamless || index === null || index < 0 ||
      region.photos.length < 2 || region.photos.some(photo => !photo.src) ||
      layout === AROUND || maskImageState || patternType !== 'none' || holes.length || objectsRef.current.length ||
      !gfx || gfx.lut !== 'f1' || (gfx.lutAmount ?? 100) !== 100 || !getLoadedLut(gfx.lut) ||
      Object.entries(gfx).some(([key, value]) => key !== 'lut' && key !== 'lutAmount' && !!value)) return false;
    const cells = regionRects(region, Math.abs(imageTransform.w), Math.abs(imageTransform.h));
    const cell = cells[index];
    return !!cell && !cells.some((r, i) => i !== index &&
      Math.min(cell.x + cell.w, r.x + r.w) - Math.max(cell.x, r.x) > 1e-8 &&
      Math.min(cell.y + cell.h, r.y + r.h) - Math.max(cell.y, r.y) > 1e-8);
  };
  const showGlobalOverlay = (gfx: PhotoFx, recompose = false, dirtyIndex = -1, beforeEdit?: PhotoRegion): boolean => {
    /* 原生照片層開著：整體顏色由原生的色表負責，不蓋網頁那層（回 false＝呼叫端照常重畫，原生拿到新的色表） */
    if (nativeLayerRef.current?.active) return false;
    const main = canvasRef.current, comp = globalComp.current;
    if (main?.parentElement && contentZoom() > 1 && hasPhotoFx(gfx) && colourOnlyFx(gfx)) {
      /* 放大中：畫面那一塊（不含整體）就在畫面本身（跟正式畫面同一張、同一個解析度），GPU 在上面套濾鏡，
         結果跟畫面一樣大、直接蓋在畫面同一個位置。每一格只跑一次 GPU，不再把 GPU 的結果抄回 2D 畫布
         （iPhone 上每一格抄一次 GPU 畫布，記憶體一直堆、網頁被系統收掉 —— 實機放大後四項閃退） */
      globalLiveAt.current = performance.now();
      if (winBakeTimer.current) { clearTimeout(winBakeTimer.current); winBakeTimer.current = 0; }
      if (recompose && dirtyIndex >= 0 && zoomResidentPhoto(gfx, dirtyIndex)) return true;
      winResident.current = { key: '', G: null };
      if (!ensureMainUnder(previewScaleRef.current, recompose)) return false;
      if (winBakeTimer.current) { clearTimeout(winBakeTimer.current); winBakeTimer.current = 0; }
      const out = (globalOut.current ??= document.createElement('canvas'));
      let G: HTMLCanvasElement;
      const tF0 = performance.now();
      stabilityCrumb(`拖全部照片（放大）：GPU 套 ${main.width}×${main.height}`, true);
      try { G = applyPhotoFx(main, main.width, main.height, gfx, { cacheSource: true, gpuSurface: true, out, liveStrength: true }); }
      catch { return false; }
      stabilityCrumb(`拖全部照片（放大）：蓋上 ${G.width}×${G.height}`, true);
      { const gs = ((globalThis as any).__globalCompStats ||= { render: [], fx: [] }); (gs.liveFx ||= []).push(performance.now() - tF0); }
      if (!presentWindowOverlay(G, 'colour')) return false;
      colourShownKey.current = JSON.stringify([gfx, lutRevision, mainViewKey(main, previewScaleRef.current)]);
      globalLast.current = null;
      ((globalThis as any).__sceneColourStats ||= { frames: 0, bakes: [] }).frames++;
      return true;
    }
    if (!main || !comp || !comp.sC || !main.parentElement || !hasPhotoFx(gfx)) return false;
    /* 放大中、整體有特效（光暈、暗角、模糊…要看整張圖）：一樣用拼好的那一整張（正式畫面也是用它切的，放手不會變），
       蓋在整個拼圖的範圍上。拼好的那張要是現在這個畫面的（照片、排版、放大倍率都一樣）才用 */
    const zoomed = contentZoom() !== 1;
    if (zoomed) {
      const region = photoRegionRef.current;
      if (!region) return false;
      /* 重拼（拖單張、拖無縫）：每一格都會重畫拼好的那張（或接著上一格的改），只要畫面（排版、放大倍率）一樣就行。
         注意：重拼第一格之後 comp.key 會被設成 'stale'（意思是「正式重畫要整張重拼」），不能拿來擋這裡 —— 擋了畫面就停在第一格 */
      const fresh = recompose ? comp.viewKey === globalSceneViewKey(imageTransform)
        : comp.base === globalSceneKey(region, imageTransform);
      if (!fresh) return false;
    }
    let src = comp.canvas;
    const audit = (window as typeof window & { __abaiGlobalTileQA?: {
      enabled: boolean; checked: number; mismatch: number; outputMismatch: number; outputChecked: boolean; tiles: number; scissor: boolean; clipped: number; phases?: number[][];
      resident: boolean; residentFrames: number;
      saveVisualPair?: (legacy: HTMLCanvasElement, resident: HTMLCanvasElement, x: number, y: number) => void;
      recordStage?: (stage: () => { canvas: HTMLCanvasElement; overlay: boolean }) => void; rasterWeights?: ReturnType<typeof measureCollageRasterWeights>; residentFirst?: number[]; residentDiffs: { changed: number; large: number; max: number; pixels: number; meanDE: number; withinOne: number; borderMax: number; sampleMode: number; stageError?: number[] }[];
    } }).__abaiGlobalTileQA;
    let outputReference: HTMLCanvasElement | null = null;
    const out = (globalOut.current ??= document.createElement('canvas'));
    const resident = supportsResidentGlobalTune(photoRegionRef.current, gfx, dirtyIndex);
    const partialColourKey = (resident || audit?.scissor) && recompose && dirtyIndex >= 0 && !!getLoadedLut(gfx.lut)
      && Object.entries(gfx).every(([key, value]) => key === 'lut' || key === 'lutAmount' || !value) ? JSON.stringify([gfx, lutRevision]) : undefined;
    const present = (image: HTMLCanvasElement) => {
      if (image.isConnected && image !== globalOverlay.current) return false;
      if (zoomed) {
        /* 放大中：拼好、套好整體的那整張直接蓋在整個拼圖的範圍上（只露出照片那一塊），跟手停下來後在補清楚之前的畫面同一張、同一個位置。
           不再每一格把它抄進另一張 2D 畫布（GPU 畫布每抄一次 iPhone 都要整張讀回，實機放大後四項全部閃退） */
        if (winBakeTimer.current) { clearTimeout(winBakeTimer.current); winBakeTimer.current = 0; }
        globalLiveAt.current = performance.now();
        /* 拖「全部照片」（底下的畫面沒變）：畫面解析度即時補清楚，跟放手後同一張 */
        if (!recompose && !viewPinchRef.current && performance.now() >= wheelUntilRef.current && comp.sC && presentGuidedWindow(image, comp, comp.sC, previewScaleRef.current, true)) return (globalLast.current = null, true);
        /* 拖單張（重拼）：一樣畫面解析度補清楚，跟放手後同一條（12/6 模擬器「按著 vs 放手」比對抓到：拖著時糊、放手才清楚）。
           以前試過一次變暗，原因是拿「拖之前那張拼好的」當 D，但特效結果是這一格新拼的那張算的 —— 要用這一格的 src */
        if (recompose && dirtyIndex >= 0 && src !== comp.canvas && !viewPinchRef.current && performance.now() >= wheelUntilRef.current && comp.sC &&
          presentGuidedWindow(image, { canvas: src, key: `drag:${comp.sC}` }, comp.sC, previewScaleRef.current, true, false, true)) return (globalLast.current = null, true);
        return presentWindowOverlay(image, 'spatial', comp.sC) && (globalLast.current = null, true);
      }
      if (globalOverlay.current && globalOverlay.current !== image) hideGlobalOverlay();
      placeOverMain(image, main);
      image.style.display = '';
      const stats = ((globalThis as any).__sceneColourStats ||= { frames: 0, bakes: [] });
      stats.frames++;
      if (!image.isConnected) main.parentElement?.append(image);
      globalOverlay.current = image;
      audit?.recordStage?.(() => {
        const current = globalOverlay.current;
        return current?.isConnected ? { canvas: current, overlay: true } : { canvas: main, overlay: false };
      });
      globalLast.current = null;
      return true;
    };
    if (recompose) {
      /* 拼法變了（拖無縫）：在另一張畫布上重拼（跟拼好的那張同一個解析度：換解析度的話合成器的快取整個重建，第一格反而卡兩秒），
         整體效果照樣每一格即時套上 */
      const region = photoRegionRef.current; if (!region) return false;
      const keep = region, keepForce = forceFullPreviewRef.current;
      const previous = globalDragState.current;
      /* 放大中：拼好的那張很大，每一格整張重畫太慢 —— 只重畫調的那一張照片的範圍（專業測試逐像素驗過跟整張重畫相同） */
      const canPatch = (resident || audit?.enabled || zoomed) && simple && dirtyIndex >= 0 && !region.seamless && layout !== AROUND &&
        !maskImageState && patternType === 'none' && !objectsRef.current.length;
      const canReuseDrag = canPatch && (!resident || comp.viewKey === globalSceneViewKey(imageTransform)) && previous?.comp === comp && previous.index === dirtyIndex &&
        previous.region.photos.length === keep.photos.length &&
        previous.region.photos.every((p, index) => index === dirtyIndex || p === keep.photos[index]);
      /* 放大中不拿拖之前拼好的那張直接補：那張是「還沒調過」的狀態畫的，其他照片的取樣跟調過之後重畫的不完全一樣
         （細線邊緣差幾階，放手重畫時沒動的照片也會「變一下」）。第一格整張重畫一次，之後每格只補那一格 */
      const canReuseScene = canPatch && !zoomed && comp.key !== 'stale' && (
        (beforeEdit && comp.base === globalSceneKey(beforeEdit, imageTransform)) ||
        (resident && comp.viewKey === globalSceneViewKey(imageTransform) && comp.sourceRegion && comp.sourceRegion.photos[dirtyIndex]?.src === keep.photos[dirtyIndex]?.src &&
          globalSceneWithoutPhotoColour(comp.sourceRegion, dirtyIndex) === globalSceneWithoutPhotoColour(keep, dirtyIndex))
      );
      // The current full scene is already retained and uploaded by the normal
      // preview. When it matches, patch it directly without copying it first.
      const drag = canReuseDrag ? previous.canvas : canReuseScene ? comp.canvas
        : (globalDrag.current ??= document.createElement('canvas'));
      photoRegionRef.current = { ...region, globalFx: undefined };
      globalInner.current = true; forceFullPreviewRef.current = true;
      const tR = performance.now();
      let tiled = false;
      let windowRect: SceneWindow | null = null;
      try {
        const photo = keep.photos[dirtyIndex];
        const original = photo && decodedRegionPhotos.current.get(photo.src);
        const residentEligible = resident && partialColourKey && (canReuseDrag || canReuseScene) && original &&
          photo?.fx && hasPhotoFx(photo.fx) && imageTransform && imageState && !holes.length && keep.photos.length > 1;
        if (residentEligible) {
          const cell = regionRects(keep, Math.abs(imageTransform.w), Math.abs(imageTransform.h))[dirtyIndex];
          if (cell) {
            const w = original.naturalWidth || original.width, h = original.naturalHeight || original.height;
            const cap = regionEffectCapacity(photo, dirtyIndex, w, h, Math.max(Math.abs(imageTransform.w), Math.abs(imageTransform.h)) * comp.sC);
            const scale = Math.min(1, cap / Math.max(w, h));
            const photoW = Math.max(1, Math.round(w * scale)), photoH = Math.max(1, Math.round(h * scale));
            const offs = layoutGeometry(layout, imageState.baseW * comp.sC, imageState.baseH * comp.sC, maskScaleValue.current, liveRatio.current ?? canvasRatio);
            const sx = drag.width / offs.cw, sy = drag.height / offs.ch;
            const x0 = (offs.ix + (imageTransform.x + cell.x * imageTransform.w) * comp.sC) * sx;
            const y0 = (offs.iy + (imageTransform.y + cell.y * imageTransform.h) * comp.sC) * sy;
            const dw = cell.w * imageTransform.w * comp.sC, dh = cell.h * imageTransform.h * comp.sC;
            const rect = [x0, y0, dw * sx, dh * sy];
            const x1 = Math.max(x0, offs.ix * sx), y1 = Math.max(y0, offs.iy * sy);
            const clip = [x1, y1, Math.min(x0 + rect[2], (offs.ix + offs.iw) * sx) - x1,
              Math.min(y0 + rect[3], (offs.iy + offs.ih) * sy) - y1];
            const crop = photoCrop({ ...photo, width: photoW, height: photoH }, dw, dh);
            const uv = [crop.sx / photoW, crop.sy / photoH, crop.sw / photoW, crop.sh / photoH];
            const [x, y] = clip;
            const left = Math.max(0, scenePixelEdge(x)), top = Math.max(0, scenePixelEdge(y));
            const right = Math.min(drag.width, scenePixelEdge(x + clip[2]));
            const bottom = Math.min(drag.height, scenePixelEdge(y + clip[3]));
            const colorSpace = get2dWide(drag)?.getContextAttributes?.().colorSpace;
            if (left < right && top < bottom && colorSpace) {
              const sample = audit && audit.mismatch >= 0 && audit.residentFrames % 20 === 1 && audit.residentDiffs.length < 9;
              const sampleMode = 6;
              const phases = audit?.residentFirst?.length === 0 ? [] as number[] : undefined;
              const candidate = renderResidentCollagePhoto(
                out, partialColourKey, original, photoW, photoH, photo.fx,
                rect, uv, { x: left, y: top, w: right-left, h: bottom-top }, colorSpace === 'display-p3', sampleMode, phases,
              );
              if (candidate) {
                if (audit) {
                  audit.residentFrames++;
                  if (phases) audit.residentFirst?.push(...phases);
                }
                if (sample && audit) {
                  const reference = document.createElement('canvas'), referenceOut = document.createElement('canvas');
                  const snapshot = document.createElement('canvas'), photoReference = document.createElement('canvas');
                  const bounds = { x: left, y: top, w: right - left, h: bottom - top };
                  try {
                    renderScene(reference, comp.sC, true);
                    const referenceSamples = get2dWide(reference)?.getImageData(left, top, bounds.w, bounds.h, { colorSpace }).data;
                    markDirectSource(reference);
                    const expected = applyPhotoFx(reference, drag.width, drag.height, gfx, { cacheSource: true, gpuSurface: true, out: referenceOut, liveStrength: true });
                    snapshot.width = bounds.w; snapshot.height = bounds.h;
                    const context = snapshot.getContext('2d', { willReadFrequently: true })!;
                    context.drawImage(expected, left, top, bounds.w, bounds.h, 0, 0, bounds.w, bounds.h);
                    const pixels = context.getImageData(0, 0, bounds.w, bounds.h).data;
                    let rawPhotoMean = -1, rawPhotoMax = -1;
                    if (!audit.residentDiffs.length) {
                      audit.rasterWeights = measureCollageRasterWeights(photoW, photoH, rect, uv, bounds);
                      const adjusted = applyPhotoFx(original, photoW, photoH, photo.fx,
                        { cacheSource: true, gpuSurface: true, sharedColour: true, out: photoReference });
                      const legacy = adjusted.getContext('2d')?.getImageData(0, 0, photoW, photoH).data;
                      const resident = auditResidentCollageStage(out, 'photo', { x: 0, y: 0, w: photoW, h: photoH });
                      if (legacy && resident) {
                        let sum = 0, channels = 0;
                        rawPhotoMax = 0;
                        for (let y = 0; y < photoH; y += 3) for (let x = 0; x < photoW; x += 3) {
                          const a = (y * photoW + x) * 4, b = ((photoH - 1 - y) * photoW + x) * 4;
                          for (let k = 0; k < 3; k++) {
                            const diff = Math.abs(legacy[a+k]-resident[b+k]);
                            sum += diff; channels++;
                            rawPhotoMax = Math.max(rawPhotoMax, diff);
                          }
                        }
                        rawPhotoMean = sum / channels;
                      }
                    }
                    for (const mode of [0, 1, 6]) {
                      const frame = renderResidentCollagePhoto(out, partialColourKey, original, photoW, photoH, photo.fx,
                        rect, uv, bounds, colorSpace === 'display-p3', mode);
                      if (!frame) continue;
                      if (mode === sampleMode) audit.saveVisualPair?.(expected, frame, right, Math.round((top+bottom)/2));
                      const raw = auditResidentCollageStage(out, 'global', bounds);
                      context.clearRect(0, 0, bounds.w, bounds.h);
                      context.drawImage(frame, left, top, bounds.w, bounds.h, 0, 0, bounds.w, bounds.h);
                      const actual = context.getImageData(0, 0, bounds.w, bounds.h).data;
                      let changed = 0, large = 0, max = 0, totalDE = 0, below = 0, sampled = 0, borderMax = 0;
                      let rawSum = 0, rawMax = 0;
                      for (let py = 0; py < bounds.h; py++) for (let px = 0; px < bounds.w; px++) {
                        const offset = (py * bounds.w + px) * 4;
                        const r1 = pixels[offset], g1 = pixels[offset+1], b1 = pixels[offset+2];
                        const r2 = actual[offset], g2 = actual[offset+1], b2 = actual[offset+2];
                        const diff = Math.max(Math.abs(r1-r2), Math.abs(g1-g2), Math.abs(b1-b2));
                        if (diff) changed++;
                        if (diff > 2) large++;
                        max = Math.max(max, diff);
                        if (px < 2 || bounds.w-px <= 2 || py < 2 || bounds.h-py <= 2) borderMax = Math.max(borderMax, diff);
                        if (((px + 3 * py) & 15) !== 0) continue;
                        if (raw && referenceSamples) for (let c = 0; c < 3; c++) {
                          const error = Math.abs(raw[offset+c] - referenceSamples[offset+c]);
                          rawSum += error;
                          rawMax = Math.max(rawMax, error);
                        }
                        const de = diff ? de2000(lab(r1, g1, b1), lab(r2, g2, b2)) : 0;
                        sampled++;
                        totalDE += de;
                        if (de < 1) below++;
                      }
                      audit.residentDiffs.push({ changed, large, max, pixels: bounds.w * bounds.h,
                        meanDE: Number((totalDE/sampled).toFixed(4)), withinOne: Number((below/sampled).toFixed(5)), borderMax, sampleMode: mode,
                        stageError: [rawPhotoMean, rawPhotoMax, raw && referenceSamples ? rawSum/(3*sampled) : -1, rawMax] });
                    }
                    renderResidentCollagePhoto(out, partialColourKey, original, photoW, photoH, photo.fx,
                      rect, uv, bounds, colorSpace === 'display-p3', sampleMode);
                  } finally {
                    releasePhotoFxSurface(referenceOut); releasePhotoFxReadbacks(referenceOut); forgetPhotoFxSource(reference);
                    releasePhotoFxSurface(photoReference); releasePhotoFxReadbacks(photoReference);
                    reference.width = reference.height = snapshot.width = snapshot.height = referenceOut.width = referenceOut.height = photoReference.width = photoReference.height = 1;
                  }
                }
                globalDragState.current = { comp, canvas: drag, region: keep, index: dirtyIndex };
                comp.key = 'stale';
                return present(candidate);
              }
            }
          }
        }
        if ((audit || zoomed) && (canReuseDrag || canReuseScene)) {
          const rect = photoDirtyRect(dirtyIndex, comp.sC, true);
          if (rect) {
            const x = Math.max(0, Math.floor(rect.x)), y = Math.max(0, Math.floor(rect.y));
            const w = Math.min(drag.width, Math.ceil(rect.x + rect.w)) - x;
            const h = Math.min(drag.height, Math.ceil(rect.y + rect.h)) - y;
            if (w > 0 && h > 0 && w * h < drag.width * drag.height * .8) {
              const tile = (globalDragTile.current ??= document.createElement('canvas'));
              windowRect = { x, y, w, h };
              sceneTileWindow.current = windowRect;
              try { renderScene(tile, comp.sC, true); }
              finally { sceneTileWindow.current = null; }
              const ctx = get2dWide(drag);
              if (tile.width === w && tile.height === h && ctx) {
                ctx.save();
                try {
                  ctx.setTransform(1, 0, 0, 1, 0, 0);
                  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
                  ctx.imageSmoothingEnabled = false;
                  ctx.globalCompositeOperation = 'copy';
                  ctx.drawImage(tile, x, y);
                } finally { ctx.restore(); }
                tiled = true;
                if (audit) audit.tiles++;
                // Compare the whole scene once, separately from the measured
                // slider run, including pixels outside the edited photo.
                if (audit && audit.checked === 0 && audit.mismatch >= 0 && (!audit.scissor || audit.clipped > 0)) {
                  const reference = document.createElement('canvas');
                  try {
                    renderScene(reference, comp.sC, true);
                    const A = get2dWide(reference)!.getImageData(0, 0, drag.width, drag.height).data;
                    const B = ctx.getImageData(0, 0, drag.width, drag.height).data;
                    for (let i = 0; i < A.length; i++) if (A[i] !== B[i]) audit.mismatch++;
                    audit.checked++;
                    outputReference = reference;
                  } finally { if (outputReference !== reference) reference.width = reference.height = 1; }
                }
              }
            }
          }
        }
        if (!tiled) renderScene(drag, comp.sC, true);
        globalDragState.current = { comp, canvas: drag, region: keep, index: dirtyIndex };
      } catch {
        globalDragState.current = null;
        return false;
      } finally {
        globalInner.current = false; forceFullPreviewRef.current = keepForce; photoRegionRef.current = keep;
      }
      ((globalThis as any).__globalCompStats ||= { render: [], fx: [], liveRender: [], liveFx: [] }).liveRender ||= [];
      (globalThis as any).__globalCompStats.liveRender.push(performance.now() - tR);
      forgetPhotoFxSource(drag); markDirectSource(drag); src = drag;
      // 只調了一張照片：GPU 只重傳那一張的範圍（其他地方跟上一格一模一樣）
      if (tiled && windowRect) markSourceDirtyRect(drag, { ...windowRect, tile: globalDragTile.current ?? undefined });
      else if (dirtyIndex >= 0) { const d = photoDirtyRect(dirtyIndex, comp.sC); if (d) markSourceDirtyRect(drag, d); }
      comp.key = 'stale';                                            // 下一次正式重畫一定重拼
    }
    const t1 = performance.now();
    let G: HTMLCanvasElement;
    try { G = applyPhotoFx(src, src.width, src.height, gfx, {
      cacheSource: true, gpuSurface: true, out, liveStrength: true, partialColourKey,
      onPartialColour: audit ? () => { audit.clipped++; } : undefined,
      onColourTiming: audit?.phases ? phases => { if (audit.phases!.length < 256) audit.phases!.push(phases); } : undefined,
    }); }
    catch {
      if (outputReference) outputReference.width = outputReference.height = 1;
      return false;
    }
    if (audit && outputReference) {
      // Read the displayed GPU output before running the full reference pass.
      const snapshot = document.createElement('canvas');
      const referenceOut = document.createElement('canvas');
      try {
        snapshot.width = src.width; snapshot.height = src.height;
        const context = snapshot.getContext('2d', { willReadFrequently: true })!;
        context.drawImage(G, 0, 0);
        const actual = context.getImageData(0, 0, src.width, src.height).data;
        markDirectSource(outputReference);
        const expected = applyPhotoFx(outputReference, src.width, src.height, gfx, {
          cacheSource: true, gpuSurface: true, out: referenceOut, liveStrength: true,
        });
        context.clearRect(0, 0, src.width, src.height);
        context.drawImage(expected, 0, 0);
        const pixels = context.getImageData(0, 0, src.width, src.height).data;
        for (let i = 0; i < pixels.length; i++) if (pixels[i] !== actual[i]) audit.outputMismatch++;
        audit.outputChecked = true;
      } catch { audit.outputChecked = false; }
      finally {
        releasePhotoFxSurface(referenceOut);
        releasePhotoFxReadbacks(referenceOut);
        forgetPhotoFxSource(outputReference);
        snapshot.width = snapshot.height = referenceOut.width = referenceOut.height = outputReference.width = outputReference.height = 1;
      }
    }
    { const gs = ((globalThis as any).__globalCompStats ||= { render: [], fx: [] }); (gs.liveFx ||= []).push(performance.now() - t1); }
    return present(G);
  };
  useEffect(() => {
    const audit = (window as Window & { __abaiGlobalTileQA?: { resident?: boolean; warmMs?: number[] } }).__abaiGlobalTileQA;
    const index = selectedRegionPhoto;
    if (adjustSub !== 'tune' || index === null ||
      !supportsResidentGlobalTune(photoRegionRef.current, photoRegionRef.current?.globalFx as PhotoFx | undefined, index)) return;
    let alive = true;
    void awaitPhotoIdle(250).then(() => {
      if (!alive || leavingRef.current || activeTabRef.current !== 'objedit' || selectedRegionPhotoRef.current !== index || sliderHeld()) return;
      const comp = globalComp.current, out = globalOut.current, region = photoRegionRef.current;
      const photo = region?.photos[index], original = photo && decodedRegionPhotos.current.get(photo.src);
      const transform = latestImageTransform.current;
      if (!comp?.sC || !out || !original?.naturalWidth || !photo || !transform ||
        !supportsResidentGlobalTune(region, region?.globalFx as PhotoFx | undefined, index)) return;
      const w = original.naturalWidth, h = original.naturalHeight;
      const cap = regionEffectCapacity(photo, index, w, h, Math.max(Math.abs(transform.w), Math.abs(transform.h)) * comp.sC);
      const scale = Math.min(1, cap / Math.max(w, h));
      const wide = get2dWide(comp.canvas)?.getContextAttributes?.().colorSpace === 'display-p3';
      const start = performance.now();
      if (warmResidentCollagePhoto(out, original, Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)), wide)) {
        audit?.warmMs?.push(performance.now() - start);
      }
    }).catch(() => {});
    return () => { alive = false; };
  }, [simple, activeTab, adjustSub, selectedRegionPhoto]);
  type GlobalTuneFrame = { before: PhotoRegion; next: PhotoRegion; index: number; gfx: PhotoFx };
  const globalTunePending = useRef<(GlobalTuneFrame & { sequence: number }) | null>(null);
  const globalTuneInFlight = useRef(0);
  const globalTuneSequence = useRef(0);
  const globalTunePresented = useRef(0);
  const globalTuneEpoch = useRef(0);
  const dispatchGlobalTune = () => {
    const frame = globalTunePending.current;
    if (!frame || globalTuneInFlight.current >= 2) return;
    globalTunePending.current = null;
    globalTuneInFlight.current++;
    const epoch = globalTuneEpoch.current;
    const fx = frame.next.photos[frame.index]?.fx as PhotoFx | undefined;
    const started = performance.now();
    void (async () => {
      if (fx && !coloursBaked(fx)) await prebakeColours([fx], true).catch(() => false);
      const ready = performance.now();
      const current = photoRegionRef.current;
      if (!current || epoch !== globalTuneEpoch.current || frame.sequence <= globalTunePresented.current ||
        leavingRef.current || imageExportInProgress.current || activeTabRef.current !== 'objedit' ||
        selectedRegionPhotoRef.current !== frame.index || current.globalFx !== frame.next.globalFx ||
        current.photos[frame.index]?.src !== frame.next.photos[frame.index]?.src ||
        current.photos.length !== frame.next.photos.length ||
        current.photos.some((photo, index) => index !== frame.index && photo !== frame.next.photos[index])) return;
      photoRegionRef.current = frame.next;
      try {
        if (!showGlobalOverlay(frame.gfx, true, frame.index, frame.before)) return;
        globalTunePresented.current = frame.sequence;
        const audit = (window as typeof window & {
          __abaiGlobalTileQA?: { firstDraw?: number; firstSubmitted?: number; trial?: number; workerFrames?: number; workerFirst?: number[] };
        }).__abaiGlobalTileQA;
        if (audit) {
          if (!audit.firstSubmitted) {
            const trial = audit.trial;
            audit.firstSubmitted = performance.now();
            if (audit.workerFirst) audit.workerFirst.push(ready-started, audit.firstSubmitted-ready);
            requestAnimationFrame(() => { if (audit.trial === trial) audit.firstDraw = performance.now(); });
          }
          audit.workerFrames = (audit.workerFrames ?? 0) + 1;
        }
      } finally { photoRegionRef.current = current; }
    })().catch(() => {}).finally(() => {
      globalTuneInFlight.current--;
      dispatchGlobalTune();
    });
  };
  const queueGlobalTuneFrame = (item: GlobalTuneFrame) => {
    globalTunePending.current = { ...item, sequence: ++globalTuneSequence.current };
    dispatchGlobalTune();
  };
  /* 離開工具：整體特效那幾張畫布（拼好的整張、即時重拼、效果輸出、裁切）當場清空並放掉 GPU 那份，
     不等垃圾回收 —— 以前離開後它們還留著，羽化快取那張就扣著近 200MB */
  useEffect(() => () => {
    hideGlobalOverlay(false); if (globalSettle.current) clearTimeout(globalSettle.current);
    if (guidedGpu.current) { guidedGpu.current.dispose(); guidedGpu.current.canvas.remove(); } guidedGpu.current = null;
    globalTuneEpoch.current++; globalTunePending.current = null;
    const drop = (c: HTMLCanvasElement | null | undefined) => { if (!c) return; try { releasePhotoFxSurface(c); releasePhotoFxReadbacks(c); forgetPhotoFxSource(c); } catch { /* 已經放過 */ } c.width = c.height = 0; };
    drop(globalComp.current?.canvas); globalComp.current = null;
    drop(globalOut.current); globalOut.current = null;
    drop(globalDrag.current); globalDrag.current = null;
    drop(globalDragTile.current); globalDragTile.current = null; globalDragState.current = null;
    for (const c of globalCrops.current) drop(c); globalCrops.current = [];
    drop(regionSpatialInput.current); regionSpatialInput.current = null;
    globalLast.current = null;
  }, []);
  /** 存檔：在成品畫布上原地套整體那一層。濾鏡、調節是逐像素的 —— 切成 1024 的方塊一塊一塊算（結果一樣，記憶體只要一小塊）；
      有特效（模糊、暗角…要看整張圖）才整張算一次，算完立刻把 GPU 那幾份放掉。
      cells＝照片那幾格（畫布像素）：結果只貼回這幾格 —— 底色、邊框跟預覽、原生存檔一樣不受影響（以前存出來連邊框都被套到） */
  const applyGlobalInPlace = (cv: HTMLCanvasElement, gfx: PhotoFx, cells: number[][]) => {
    const W = cv.width, H = cv.height, ctx = get2dWide(cv);
    if (!ctx || !W || !H) return;
    const colourKeys = new Set(['lut', 'lutAmount', ...ADJUST_KEYS.map(([k]) => k as string)]);
    const colourOnly = Object.entries(gfx).every(([k, v]) => colourKeys.has(k) || !v);
    const out = document.createElement('canvas');
    try {
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'copy';
      ctx.beginPath(); for (const [x0, y0, x1, y1] of cells) ctx.rect(x0, y0, x1 - x0, y1 - y0); ctx.clip();
      if (colourOnly) {
        /* 方塊用一般的 sRGB 畫布：從成品畫布畫過來時瀏覽器就順便換好色域（跟以前讀像素前做的轉換是同一個），
           然後整塊直接傳上 GPU，不必用 getImageData 把像素讀回 CPU（那是存檔最慢的一步） */
        const T = 2048, tile = document.createElement('canvas'), tg = tile.getContext('2d', { alpha: false })!;
        markDirectSource(tile);
        for (let y = 0; y < H; y += T) for (let x = 0; x < W; x += T) {
          const tw = Math.min(T, W - x), th = Math.min(T, H - y);
          if (tile.width !== tw) tile.width = tw; if (tile.height !== th) tile.height = th;
          tg.setTransform(1, 0, 0, 1, 0, 0); tg.globalCompositeOperation = 'copy'; tg.drawImage(cv, x, y, tw, th, 0, 0, tw, th);
          releasePhotoFxReadbacks(tile); forgetPhotoFxSource(tile);
          const R = applyPhotoFx(tile, tw, th, gfx, { cacheSource: true, gpuSurface: true, out });
          /* 一塊一塊貼回去要用一般的疊法：'copy' 會把「這一塊以外」整張清掉 —— 以前就是這樣，存出來只剩最後一塊、其他全黑 */
          ctx.globalCompositeOperation = 'source-over';
          ctx.clearRect(x, y, tw, th);
          ctx.drawImage(R, 0, 0, tw, th, x, y, tw, th);
        }
        releasePhotoFxReadbacks(tile); forgetPhotoFxSource(tile); tile.width = tile.height = 0;
      } else if (W * H > exportFxWorkPixels() * 1.05) {
        ctx.restore();
        applyGlobalGuided(cv, ctx, W, H, gfx, out, cells);
        return;
      } else {
        const R = applyPhotoFx(cv, W, H, gfx, { cacheSource: true, gpuSurface: true, out });
        ctx.drawImage(R, 0, 0);
        releasePhotoFxReadbacks(cv); forgetPhotoFxSource(cv);
      }
      ctx.restore();
    } finally { releasePhotoFxSurface(out); out.width = out.height = 0; }
  };
  /* 整體特效（光暈、曝光溢出這類看整張的效果）存大圖：以前直接在成品尺寸上算，特效那一步同時要三張成品大小的暫存
     （成品 2000 萬像素時光這三張就 270MB 以上），iPhone 上網頁直接被系統關掉（真機全面驗證抓到的閃退）。
     改成跟修圖存大照片同一套做法（導向上採樣，見 utils/fullResExport）：
       ① 把成品縮到工作尺寸（約 400 萬像素，跟預覽一樣是整張一起算，所以看整張的效果不會被切塊切壞）
       ② 在工作尺寸上套整體特效
       ③ 學「縮小的成品 → 套完特效」的局部關係，一條一條套回原尺寸的成品上（原尺寸的細節保留）
     暫存從三張成品大小降到三張工作尺寸＋一小段，記憶體約剩三分之一以下。透明的地方照原本的透明度。 */
  const exportFxWorkPixels = () => Number((window as any).__abaiExportFxWork) || 4_000_000;
  const applyGlobalGuided = (cv: HTMLCanvasElement, ctx: CanvasRenderingContext2D, W: number, H: number, gfx: PhotoFx, out: HTMLCanvasElement, cells: number[][]) => {
    const k = Math.sqrt(exportFxWorkPixels() / (W * H));
    const sw = Math.max(1, Math.round(W * k)), sh = Math.max(1, Math.round(H * k));
    const small = document.createElement('canvas'); small.width = sw; small.height = sh;
    const pc = document.createElement('canvas'); pc.width = sw; pc.height = sh;
    try {
      const sg = get2dWide(small, { willReadFrequently: true })!;
      sg.imageSmoothingEnabled = true; sg.imageSmoothingQuality = 'high';
      sg.drawImage(cv, 0, 0, sw, sh);
      const D = sg.getImageData(0, 0, sw, sh).data;
      const R = applyPhotoFx(small, sw, sh, gfx, { cacheSource: true, gpuSurface: true, out });
      const pg = get2dWide(pc, { willReadFrequently: true })!;
      pg.drawImage(R, 0, 0);
      releasePhotoFxReadbacks(small); forgetPhotoFxSource(small); releasePhotoFxSurface(out); out.width = out.height = 0;
      const P = pg.getImageData(0, 0, sw, sh).data;
      pc.width = pc.height = 0; small.width = small.height = 0;
      const T = buildTransfer(P, D, sw, sh);
      const STRIP = Math.max(8, Math.min(256, Math.floor(2_000_000 / W)));
      for (let y0 = 0; y0 < H; y0 += STRIP) {
        const rows = Math.min(STRIP, H - y0);
        const img = ctx.getImageData(0, y0, W, rows);
        const d = img.data, alpha = new Uint8ClampedArray(W * rows);
        for (let i = 0; i < alpha.length; i++) alpha[i] = d[i * 4 + 3];
        applyStrip(T, d, W, H, y0, rows);
        for (let i = 0; i < alpha.length; i++) d[i * 4 + 3] = alpha[i];
        for (const [x0, t, x1, b] of cells) { const top = Math.max(t, y0), end = Math.min(b, y0 + rows); if (end > top) ctx.putImageData(img, 0, y0, x0, top - y0, x1 - x0, end - top); }
      }
    } finally { pc.width = pc.height = 0; small.width = small.height = 0; }
  };
  /** 整體設定是不是只有濾鏡／調節（逐像素，切成哪一塊算結果都一樣） */
  /** 整體設定拆成「逐點顏色」和「原生照片層接得了的空間特效」（柔光／光暈／朦朧剛好一種）。還有別的特效 → spatial 為 null */
  const splitGlobalFx = (gfx: PhotoFx): { colour: PhotoFx | null; spatial: Record<string, number> | null } => {
    const colourKeys = new Set(['lut', 'lutAmount', ...ADJUST_KEYS.map(([k]) => k as string)]);
    const spatialKeys = new Set(['soft', 'softThreshold', 'softRadius', 'softColor', 'fringeIntensity', 'fringeSize', 'fringeFeather', 'fringeHue', 'blur']);
    const colour: Record<string, unknown> = {}, spatial: Record<string, number> = {}, rest: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(gfx)) {
      if (colourKeys.has(k)) colour[k] = v;
      else if (spatialKeys.has(k)) { if (typeof v === 'number') spatial[k] = v; }
      else rest[k] = v;
    }
    /* 其他特效的參數（漏光角度、動態長度…）有預設值不代表有開；只有真的會改變畫面才算「還有別的特效」（12/7 實機：柔光因此沒交給原生層） */
    const other = hasPhotoFx(rest as PhotoFx);
    const active = ['soft', 'fringeIntensity', 'blur'].filter(k => (spatial[k] ?? 0) > 0);
    const c = hasPhotoFx(colour as PhotoFx) ? colour as PhotoFx : null;
    return { colour: c, spatial: !other && active.length === 1 ? spatial : null };
  };
  /** 整體設定＝逐點顏色＋要在「拼好的整張」上直接算的特效（VHS、低保真、漏光、噪點、暗角…）→ 交給原生套在原生拼好的整張上，
      預覽（拖動中、停下來）和存檔都是同一套。柔光／光暈／朦朧走 splitGlobalFx（光暈層），這裡回 null */
  const splitGlobalWhole = (gfx: PhotoFx): { colour: PhotoFx | null; fx: Record<string, number> } | null => {
    /* splitPhotoOptics 在有一般特效時只回一般特效（含它們的子參數，名稱不一定 fx 開頭）；混了柔光等其他特效會回 null */
    const op = splitPhotoOptics(gfx);
    if (!op || !Object.keys(op.optics).length) return null;
    if (!hasActiveFx(gfx) && ['soft', 'fringeIntensity', 'blur'].some(k => (op.optics[k] ?? 0) > 0)) return null;
    return { colour: hasPhotoFx(op.colour) ? op.colour : null, fx: op.optics };
  };
  /** 整體的柔光／光暈：先從還沒調色的照片取光、再調色（跟修圖同一個順序）→ 給原生的工作複本不能先套整體顏色。朦朧照舊先調色 */
  const glowFirst = (spatial: Record<string, number>) => (spatial.soft ?? 0) > 0 || (spatial.fringeIntensity ?? 0) > 0;
  /** 原生照片層的整體特效要的工作複本：整張拼圖（不含整體那一層的照片）畫成長邊 800，套上整體顏色，讀回 sRGB 像素 */
  const spatialWorkKey = useRef('');
  /** 合成模式（原生自己合成照片進工作複本）不能用時永久改回整張 */
  const hybridBroken = useRef(false);
  const hybridPartsRef = useRef<Record<string, unknown> | null>(null);
  let spatialWorkFail = '';
  const nativeSpatialWorking = (colour: PhotoFx | null, hybrid = false): { w: number; h: number; data: Uint8ClampedArray } | null => {
    if (!imageState) { spatialWorkFail = '沒有底圖'; return null; }
    const g1 = layoutGeometry(layout, imageState.baseW, imageState.baseH, maskScaleValue.current, liveRatio.current ?? canvasRatio);
    const s = 800 / Math.max(1, g1.cw, g1.ch);
    const c = document.createElement('canvas'), flat = document.createElement('canvas');
    const keepForce = forceFullPreviewRef.current;
    try {
      forceFullPreviewRef.current = true;
      /* hybrid：照片格子挖空（原生自己把照片合成進來） */
      try {
        if (hybrid) {
          if (!punchWorking(c, () => renderSceneUnderGlobal(c, s, true))) { hybridBroken.current = true; spatialWorkFail = '合成模式沒挖到照片格子，改回整張'; return null; }
        } else renderSceneUnderGlobal(c, s, true);
      } finally { forceFullPreviewRef.current = keepForce; }
      if (!c.width || !c.height) { spatialWorkFail = `畫出來 ${c.width}×${c.height}`; return null; }
      const R = colour && !hybrid ? applyPhotoFx(c, c.width, c.height, colour, {}) : c;
      flat.width = c.width; flat.height = c.height;
      const g = flat.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(R, 0, 0);
      return { w: flat.width, h: flat.height, data: g.getImageData(0, 0, flat.width, flat.height).data };
    } catch (e) { spatialWorkFail = String((e as Error)?.message ?? e).slice(0, 120); return null; }
    finally { try { releasePhotoFxSurface(c); releasePhotoFxReadbacks(c); forgetPhotoFxSource(c); } catch { /* 已經放過 */ } c.width = c.height = flat.width = flat.height = 0; }
  };
  const colourOnlyFx = (gfx: PhotoFx) => {
    const colourKeys = new Set(['lut', 'lutAmount', ...ADJUST_KEYS.map(([k]) => k as string)]);
    return Object.entries(gfx).every(([k, v]) => colourKeys.has(k) || !v);
  };
  /* 放大中、「全部照片」有整體設定：畫面（只畫看得到的那一塊）照常畫「不含整體」的樣子，整體的結果用另一張 GPU 畫布直接蓋在上面
     （濾鏡／調節：跟畫面一樣大、同一個位置；光暈、柔光這類要看整張的：拼好整張套好的那張蓋在整個拼圖上、只露出照片那一塊）。
     縮放、平移、拖滑桿的每一格都不把 GPU 的結果抄回 2D 畫布（iPhone 上每抄一次都要整張讀回，實機放大後四項閃退就是這樣堆出來的）。
     手停下來一下（WIN_BAKE_MS）才把結果正式畫進畫面、拿掉那層：濾鏡逐像素一樣；要看整張的特效改用導向上採樣補成畫面的解析度（跟存大圖同一招），
     放大後不會停在拼好那張的解析度（糊）。 */
  const winOverlay = useRef<null | { kind: 'colour' | 'spatial' | 'guided'; G: HTMLCanvasElement; sC?: number }>(null);
  /** 放大中、整體有空間特效：畫面解析度的導向上採樣在 GPU 上即時算（utils/guidedWindowGpu）。false＝這支手機開不起來，用舊的 */
  const guidedGpu = useRef<GuidedWindowGpu | null | false>(null);
  const nativeLayerRef = useRef<NativeCollageLayer | null>(null);
  /** 12/8 重新設計（場景／參數分開）：原生照片層開著、這次只有照片顏色在變（濾鏡＋調節）→ 網頁完全不重畫，
      只把新色表交給原生（拖滑桿一格只剩「烤色表＋送參數」）。接不了（有光學特效、整體特效本身在變、無縫…）回 false，照舊整張重畫。
      放手時照舊正式重畫一次（finishRegionEdit／整體的 settle），畫面跟存檔一樣。測試開關 abaiNativeRecolour = '0' 可以關掉 */
  const recolourNative = (next: PhotoRegion): boolean => {
    const L = nativeLayerRef.current;
    const why = (w: string) => { (globalThis as any).__abaiRecolourWhy = w; return false; };
    if (!L?.active) return why('原生層沒開');
    try { if (localStorage.getItem('abaiNativeRecolour') === '0') return false; } catch { /* 無痕 */ }
    /* 網頁另外疊在上面的那幾層（單張照片的 GPU 顏色層、單張特效層、整體那一層）開著時，照片其實是那一層畫的：
       只換原生色表的話它們不會跟著變（12/8 實機：沒放大時拖單張，按著時顏色沒變）→ 照舊走網頁那條 */
    const shown = (c?: HTMLCanvasElement | null) => !!c && c.isConnected && c.style.display !== 'none';
    /* 12/9 實機：照片有單張特效時選中照片會開網頁的單張特效疊層 → 快路被擋。試過把那層收起來走快路，
       按著 vs 放手差到 70（底下那格不是完整的特效照片）→ 撤回；正解是選中時就不開那層（待做） */
    if (shown(regionColour.current?.canvas) || shown(regionSpatial.current?.shown) || shown(globalOverlay.current)) return why(`網頁疊層開著（顏色=${shown(regionColour.current?.canvas)} 特效=${shown(regionSpatial.current?.shown)} 整體=${shown(globalOverlay.current)}）`);
    /* 12/8：照片自己的特效原生也接（拆成色表＋特效參數，見 NativeCollageLayer.recolour）；有整體顏色時那邊會回 false */
    if (!next.photos.every(p => !p.fx || !hasPhotoFx(p.fx as PhotoFx) || supportsSceneColour(p.fx as PhotoFx) || !!splitPhotoOptics(p.fx as PhotoFx))) return why('照片特效接不了');
    const gfx = simple && !globalInner.current && imageState && next.globalFx && hasPhotoFx(next.globalFx as PhotoFx) ? next.globalFx as PhotoFx : null;
    let global: LayerGlobal = { colour: null, spatial: null };
    if (gfx) {
      try { if (localStorage.getItem('abaiNativeCollageGlobal') === '0') return false; } catch { /* 無痕 */ }
      if (gfx.lut && !getLoadedLut(gfx.lut)) return false;
      const split = splitGlobalFx(gfx), only = colourOnlyFx(gfx);
      const whole = !only && !split.spatial && L.isSolo && nativeSeriesOk() ? splitGlobalWhole(gfx) : null;
      if (!only && !split.spatial && !whole) return false;
      global = { colour: split.colour, spatial: split.spatial, series: whole ? whole.fx : null };
    }
    if (!L.recolour(next, global)) return false;
    photoRegionRef.current = next;
    regionSelectionFeedbackPending.current = false; regionLiveUntil.current = performance.now() + 350; deferHeavyWork(600);
    /* 之前排好的整張重畫（上一格走一般路線時排的）不用了：畫面已經是最新的 */
    if (regionPaintRaf.current) { cancelAnimationFrame(regionPaintRaf.current); regionPaintRaf.current = 0; }
    return true;
  };
  useEffect(() => () => { nativeLayerRef.current?.dispose(); nativeLayerRef.current = null; }, []);
  /* 專業測試用：切換原生照片層後要求重畫一次主畫面 */
  useEffect(() => { (window as any).__abaiCollageRepaint = () => regionPaintRef.current?.(); return () => { delete (window as any).__abaiCollageRepaint; }; }, []);
  /* 真機測試用（R13，只讀狀態、叫既有的同一批函式）：各格照片順序、某一點是哪一格、復原／重做與歷史位置 */
  useEffect(() => { (window as any).__abaiCollageQA = {
    srcs: () => (photoRegionRef.current?.photos ?? []).map(p => p.src), hit: (x: number, y: number) => hitRegionPhoto(x, y),
    undo, redo, hist: () => ({ idx: histRef.current.index, n: histRef.current.history.length }),
  }; });
  useEffect(() => () => { delete (window as any).__abaiCollageQA; }, []);
  /* 專業測試用：網頁那套整體畫法現在蓋著哪一種層（none／colour／spatial／guided），比對沒過時判斷是哪一邊少了整體顏色 */
  useEffect(() => { (window as any).__abaiWinOverlayKind = () => `${winOverlay.current?.kind ?? 'none'}${globalOverlay.current?.isConnected ? '+掛著' : ''}｜k=${viewTRef.current.k.toFixed(2)}`; return () => { delete (window as any).__abaiWinOverlayKind; }; }, []);
  /* 專業測試用：放大中蓋在畫面上的整體那層 vs 底下的畫面，8×8 平均色的平均差（只有濾鏡／調節時兩者構圖一樣、只差顏色；
     蓋著的那層被別的東西覆寫（12/6：背景分塊預備把它畫成第一張照片）時差很多）。沒蓋著回 -1 */
  useEffect(() => {
    (window as any).__abaiOverlayVsMain = () => {
      const G = globalOverlay.current, main = canvasRef.current;
      if (!G?.isConnected || !main || winOverlay.current?.kind !== 'colour') return -1;
      const grid = (c: HTMLCanvasElement) => { const t = document.createElement('canvas'); t.width = t.height = 8; const g = t.getContext('2d')!; g.drawImage(c, 0, 0, 8, 8); const d = g.getImageData(0, 0, 8, 8).data; t.width = t.height = 0; return d; };
      const a = grid(G), b = grid(main); let sum = 0, n = 0;
      for (let i = 0; i < a.length; i += 4) { if (b[i + 3] < 200) continue; sum += (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])) / 3; n++; }
      return n ? Math.round(sum / n * 10) / 10 : -1;
    };
    return () => { delete (window as any).__abaiOverlayVsMain; };
  }, []);
  /* 專業測試用：每張照片套同一組濾鏡＋調節（原生照片層第二段的比對）。withLut＝也套清單裡第一個濾鏡（先下載好） */
  /* 測試用：一次選中全部照片（＝點一下底圖區），再打開編輯頁 */
  useEffect(() => { (window as any).__abaiCollageSelectAll = () => { selectedRegionPhotoRef.current = null; selectedObjRef.current = null; setSelectedObj(null); setBaseSelected(false); setSelectedRegionPhoto(null); setRegionAll(true); setActiveTab('objedit'); }; return () => { delete (window as any).__abaiCollageSelectAll; }; }, []);
  useEffect(() => { (window as any).__abaiCollageOpenCompose = openComposeFor; return () => { delete (window as any).__abaiCollageOpenCompose; }; }, [openComposeFor]);
  useEffect(() => {
    /* 專業測試（P4）：第 i 格照片套構圖（旋轉、翻轉…），走跟按「完成」一樣的流程（烤圖＋寫原生檔）；回傳寫好原生檔了沒 */
    (window as any).__abaiCollageComposePhoto = async (i: number, geo: Partial<GeoParams>) => {
      const p = photoRegionRef.current?.photos[i]; if (!p) return false;
      const el = new Image(); el.src = p.origSrc || p.src; await el.decode();
      setComposeState({ id: `region-photo-${i}`, img: el, geo: { ...DEFAULT_GEO, ...geo } });
      await new Promise(r => setTimeout(r, 50)); applyComposeToObj();
      /* 12/8 深夜：測試自己開的原圖（4032×3024 約 47MB）烤完就放掉（以前回主頁後還留著） */
      try {
        for (let k = 0; k < 80; k++) { const q = photoRegionRef.current?.photos[i]; if (q && q.src !== p.src && nativePathOf(q.src)) return true; await new Promise(r => setTimeout(r, 100)); }
        return false;
      } finally { el.removeAttribute('src'); }
    };
    (window as any).__abaiCollageSetPhotoFx = async (fx: PhotoFx | null, withLut = false, global: PhotoFx | null | undefined = undefined) => {
      let use = fx, g = global;
      const l = lutList.find(x => x.url && x.id !== 'none');
      if (l && withLut) { await loadLut(l.id, l.url, true); setLutRevision(v => v + 1); }
      if (fx && withLut && l) use = { ...fx, lut: l.id, lutAmount: 80 };
      if (g && l && withLut) g = { ...g, lut: l.id, lutAmount: 60 };   // 整體那層也套同一個濾鏡（強度不同）
      setPhotoRegion((r: any) => r ? { ...r, photos: r.photos.map((p: any) => ({ ...p, fx: use || undefined })), ...(global !== undefined ? { globalFx: g || undefined } : {}) } : r);
    };
    /* 給專業測試（12/8 ③）：加一個文字物件（疊在照片上），驗證有物件時原生照片層照樣接手、畫面跟網頁一樣 */
    (window as any).__abaiCollageAddText = () => {
      /* 12/9：用最新的那份（這個 effect 只在濾鏡清單變時重建，直接叫會拿到剛進工具、還沒有照片時的版本 → 永遠 null、這項一直沒跑到） */
      const offs = (getLayoutOffsetsRef.current ?? getLayoutOffsets)(); if (!offs) return false;
      const size = Math.round(Math.min(offs.cw, offs.ch) * 0.09), w = size * 4, h = size * 1.3;
      setObjects(prev => [...prev, { id: 'qa-' + Math.random().toString(36).slice(2, 7), type: 'text', text: 'ABAI', color: '#ffffff', size,
        fontFamily: DEFAULT_FONT, bold: true, italic: false, letterSpacing: 0, strokeWidth: 0, strokeColor: '#000000', glow: 0, glowColor: '#ffffff',
        x: offs.cw / 2 - w / 2, y: offs.ch / 2 - h / 2, w, h, rot: 0 } as any]);
      return true;
    };
    /* 專業測試（12/22 使用者：縮放時上方的圖案、貼圖、文字、符號、圖片不能不同步）：五種都放一個，散在不同位置、有轉角度 */
    (window as any).__abaiCollageAddMany = async () => {
      const offs = (getLayoutOffsetsRef.current ?? getLayoutOffsets)(); if (!offs) return 0;
      const u = Math.min(offs.cw, offs.ch), id = () => 'qa-' + Math.random().toString(36).slice(2, 7), at = (fx: number, fy: number, w: number, h: number) => ({ x: offs.cw * fx - w / 2, y: offs.ch * fy - h / 2, w, h });
      const text = { fontFamily: DEFAULT_FONT, bold: true, italic: false, letterSpacing: 0, strokeWidth: 0, strokeColor: '#000000', glow: 0, glowColor: '#ffffff' };
      const c = document.createElement('canvas'); c.width = c.height = 240; const x = c.getContext('2d')!;
      for (let i = 0; i < 64; i++) { x.fillStyle = (i + (i >> 3)) & 1 ? '#f5d020' : '#203a90'; x.fillRect((i & 7) * 30, (i >> 3) * 30, 30, 30); }
      const src = c.toDataURL('image/png'), img = new Image(); img.src = src; await img.decode();
      setObjects(prev => [...prev,
        { id: id(), type: 'text', text: 'ABAI 文字', color: '#ffffff', size: Math.round(u * .07), ...text, ...at(.5, .44, u * .36, u * .1), rot: 0 } as any,
        { id: id(), type: 'text', text: '✦', sym: '✦', color: '#ff5a36', size: Math.round(u * .12), ...text, ...at(.36, .56, u * .13, u * .13), rot: 20 } as any,
        { id: id(), type: 'shape', kind: 'circle', filled: true, color: '#36c275', stroke: 4, ...at(.64, .57, u * .12, u * .12), rot: 0 } as any,
        { id: id(), type: 'image', img, src, ...at(.6, .36, u * .13, u * .13), rot: -15 } as any]);
      return 4;
    };
    /* 專業測試（1/1 大量素材）：真的照片走跟「匯入圖片」同一條路，再排開；符號一次加一顆（跟連點面板一樣） */
    (window as any).__abaiCollageHeavy = {
      photos: async (fs: File[]) => { for (let i = 0; i < fs.length; i++) await addMediaObject(fs[i], i % 20); return objectsRef.current.length; },
      spread: () => { const offs = (getLayoutOffsetsRef.current ?? getLayoutOffsets)(); if (!offs) return; setObjects(prev => prev.map((o, i) => ({ ...o, x: offs.cw * ((i % 6) * .15 - .03), y: offs.ch * ((Math.floor(i / 6) % 6) * .15 - .02) }))); },
      symbol: (txt: string, i: number) => { const offs = (getLayoutOffsetsRef.current ?? getLayoutOffsets)(); if (!offs) return; const { size, w, h } = prepareCreativeSymbolPlacement(txt, offs.cw, offs.ch), key = 'qa-' + Math.random().toString(36).slice(2, 9);
        setObjects(prev => [...prev, { id: key, type: 'text', text: txt, sym: txt, color: '#ffffff', size, fontFamily: SYMBOL_FONT, bold: false, italic: false, letterSpacing: 0, strokeWidth: 0, strokeColor: '#000000', glow: 0, glowColor: '#ffffff', mo: startMotion({ type: 'text', sym: txt }, { in: 'bubble', idle: 'symbol-breathe2' }), x: offs.cw * (.1 + (i % 8) * .1) - w / 2, y: offs.ch * (.1 + (Math.floor(i / 8) % 8) * .1) - h / 2, w, h, rot: 0 } as any]); setSelectedObj(key); setSelectedTarget(null); },
      /* 最後加的那一個縮成畫布寬的幾成；回傳它在畫布裡的比例位置 */
      shrink: (k: number) => { const offs = (getLayoutOffsetsRef.current ?? getLayoutOffsets)(), o: any = objectsRef.current[objectsRef.current.length - 1]; if (!offs || !o) return null; const w = offs.cw * k, h = w * o.h / o.w, x = offs.cw * .4, y = offs.ch * .4; setObjects(prev => prev.map(p => p.id === o.id ? { ...p, x, y, w, h } as any : p)); return [x / offs.cw, y / offs.ch, w / offs.cw, h / offs.ch]; },
      /* 最後加的那一個現在在螢幕的哪裡 */
      where: () => { const c = canvasRef.current, o: any = objectsRef.current[objectsRef.current.length - 1]; if (!c || !o) return null; const r = c.getBoundingClientRect(), k = (drawnScaleRef.current || 1) * r.width / c.width; return { left: r.left + o.x * k, top: r.top + o.y * k, width: o.w * k, height: o.h * k }; },
      move: (i: number, dx: number) => setObjects(prev => prev.map((o, n) => n === i ? { ...o, x: o.x + dx } : o)),
      count: () => objectsRef.current.length, ids: () => objectsRef.current.map(o => o.id), pick: (i: number | null) => { setSelectedObj(i === null ? null : objectsRef.current[i]?.id ?? null); },
      imageMB: () => { const seen = new Set<any>(); let n = 0; for (const o of objectsRef.current as any[]) if (o.img && !seen.has(o.img)) { seen.add(o.img); n += (o.img.naturalWidth || o.img.width || 0) * (o.img.naturalHeight || o.img.height || 0) * 4; } return Math.round(n / 1048576); }, pinOff: (v: boolean) => { pinQA.off = v; }, pinnedMB: () => Math.round(pinnedBytes() / 1048576),
    };
    /* 專業測試（12/28 物件自己一個原生圖層）：空心、會發光的星形 —— 線條粗細不跟著放大，縮放途中要一直重畫 */
    (window as any).__abaiCollageAddOutline = () => {
      const offs = (getLayoutOffsetsRef.current ?? getLayoutOffsets)(); if (!offs) return false; const w = Math.min(offs.cw, offs.ch) * .3;
      setObjects(prev => [...prev, { id: 'qa-' + Math.random().toString(36).slice(2, 7), type: 'shape', kind: 'star8', filled: false, lineBase: w, textureBaseW: w, textureBaseH: w, lineW: 6, dash: 0, color: '#ffd60a', glow: 40, glowColor: '#5ac8fa', opacity: 100, x: offs.cw / 2 - w / 2, y: offs.ch / 2 - w / 2, w, h: w, rot: 0 } as any]);
      return true;
    };
    /* 專業測試：圖案發光的作品（切換比例走網頁那條） */
    (window as any).__abaiCollageSetGlow = (v: number) => setHoleGlow(v);
    (window as any).__abaiCollageSetPattern = (v: string, dir?: string) => { setPatternType(v as any); if (dir) setStripeDir(dir as any); };
    (window as any).__abaiCollageSetMaskPhoto = (img: HTMLImageElement | null) => { setMaskImageState(img ? { img, src: img.src } : null); setMaskTransform({ x: 0, y: 0, w: 0, h: 0 }); };
    (window as any).__abaiCollageSetBelow = (on: boolean) => setObjects(prev => prev.map(o => ({ ...o, below: on })));
    (window as any).__abaiCollageSetLink = (on: boolean) => setLinkMode(on ? 'solid' : 'none');
    return () => { delete (window as any).__abaiCollageHeavy; delete (window as any).__abaiCollageSetGlow; delete (window as any).__abaiCollageSetLink; delete (window as any).__abaiCollageSetPattern; delete (window as any).__abaiCollageSetMaskPhoto; delete (window as any).__abaiCollageSetBelow; delete (window as any).__abaiCollageAddOutline; delete (window as any).__abaiCollageSetPhotoFx; delete (window as any).__abaiCollageAddText; delete (window as any).__abaiCollageAddMany; };
  }, [lutList]);
  const guidedBufs = useRef({ raw: new Uint8Array(0) });
  const guidedState = useRef<{ oGen: number; dKey: string; pAll: boolean; pRect: { x0: number; y0: number; pw: number; ph: number } | null }>({ oGen: -1, dKey: '', pAll: false, pRect: null });
  const guidedRect = useRef<{ X0: number; Y0: number; W: number; H: number } | null>(null);
  /** 底下那層每重畫一次加一（畫面鍵看不出來的變化，例如照片換成更清楚的版本，也要重新上傳） */
  const mainUnderGen = useRef(0);
  /** 放大中拖單張、整體只有濾鏡：畫面（不含整體）已經在 GPU 上，這次拖動的「畫面狀態」 */
  const winResident = useRef<{ key: string; G: HTMLCanvasElement | null }>({ key: '', G: null });
  const winResidentRejected = useRef(new WeakSet<object>());
  /** 放大中、只有濾鏡：現在蓋著的那層是哪個畫面＋哪組整體設定算的（一樣就不重算） */
  const colourShownKey = useRef('');
  const mainUnderKey = useRef(''), winBakeTimer = useRef(0), globalLiveAt = useRef(0), liveWarmed = useRef('');
  const WIN_BAKE_MS = 220;
  /** 畫「不含整體那一層」的畫面：單張照片那幾條 GPU 快路徑（另外疊一層畫布）畫的是沒有整體那一層的樣子，這裡不用（跟拼整張時一樣） */
  const renderSceneUnderGlobal = (target: HTMLCanvasElement, scale: number, previewCapture: boolean) => {
    const keep = { colour: regionColourActive.current, spatial: regionSpatialActive.current, blend: regionBlendTool.current };
    regionColour.current?.hide(); if (regionSpatial.current?.shown) regionSpatial.current.shown.style.display = 'none';
    regionColourActive.current = false; regionSpatialActive.current = false; regionBlendTool.current = '';
    globalInner.current = true;
    try { renderScene(target, scale, previewCapture); }
    finally {
      globalInner.current = false;
      regionColourActive.current = keep.colour; regionSpatialActive.current = keep.spatial; regionBlendTool.current = keep.blend;
    }
  };
  const mainViewKey = (main: HTMLCanvasElement, scale: number) => {
    const region = photoRegionRef.current, v = viewTRef.current;
    return region ? JSON.stringify([globalSceneKey(region, imageTransform), v.k, v.tx, v.ty, scale, main.width, main.height], compactSceneValue) : '';
  };
  /** 畫面（主畫布）現在是不是「不含整體」的樣子；不是就照常畫一次（拖滑桿只有第一格要畫，之後每格只跑 GPU） */
  const ensureMainUnder = (scale: number, force = false) => {
    const main = canvasRef.current;
    if (!main || !photoRegionRef.current) return false;
    const key = mainViewKey(main, scale);
    if (force || !key || mainUnderKey.current !== key) {
      stabilityCrumb(`放大整體：畫底下那層 ${main.width}×${main.height}`, mainUnderKey.current !== key);
      renderSceneUnderGlobal(main, scale, false);
      stabilityCrumb(`放大整體：底下那層畫好 ${main.width}×${main.height}`, true);
      mainUnderGen.current++;
      forgetPhotoFxSource(main); markDirectSource(main);
      mainUnderKey.current = force ? '' : mainViewKey(main, scale);
    }
    return true;
  };
  /** 照片那一塊（所有格子合起來的範圍）佔整個拼圖的比例（0～1）。放大中、整體有空間特效時，蓋上去的那層和正式畫面都只到這裡 */
  const globalPhotoClip = (sC: number) => {
    if (!imageState) return null;
    const offsC = layoutGeometry(layout, imageState.baseW * sC, imageState.baseH * sC, maskScaleValue.current, liveRatio.current ?? canvasRatio);
    const t = imageTransform, cw = Math.max(1e-6, offsC.cw), ch = Math.max(1e-6, offsC.ch);
    const x0 = offsC.ix + t.x * sC, y0 = offsC.iy + t.y * sC, x1 = x0 + t.w * sC, y1 = y0 + t.h * sC;
    const clamp = (v: number) => Math.max(0, Math.min(1, v));
    return { l: clamp(Math.min(x0, x1) / cw), t: clamp(Math.min(y0, y1) / ch), r: clamp(Math.max(x0, x1) / cw), b: clamp(Math.max(y0, y1) / ch) };
  };
  /** 畫面那一塊在整個拼圖裡的位置：畫布 1 像素 = 整個拼圖的 wf/main.width（主畫布的 left/top/width/height 是拼圖的百分比） */
  const mainWindowMap = (main: HTMLCanvasElement) => {
    const st = main.style, pl = (v: string) => (parseFloat(v) || 0) / 100;
    const wf = pl(st.width) || 1, hf = pl(st.height) || 1, lf = st.left.endsWith('%') ? pl(st.left) : 0, tf = st.top.endsWith('%') ? pl(st.top) : 0;
    return { wf, hf, lf, tf, fx: (f: number) => (f - lf) / wf * main.width, fy: (f: number) => (f - tf) / hf * main.height };
  };
  /** 把整體的結果直接蓋在畫面上（不抄）。濾鏡：跟畫面一樣大、同一個位置；空間特效：蓋滿整個拼圖、只露出照片那一塊 */
  const presentWindowOverlay = (G: HTMLCanvasElement, kind: 'colour' | 'spatial', sC?: number) => {
    const main = canvasRef.current;
    if (!main?.parentElement) return false;
    if (G.isConnected && G !== globalOverlay.current) return false;
    const prev = globalOverlay.current;
    if (prev && prev !== G) { prev.style.display = 'none'; prev.remove(); }
    if (kind === 'colour') placeOverMain(G, main);
    else {
      const c = sC ? globalPhotoClip(sC) : null;
      if (!c) return false;
      const pc = (v: number) => `${(v * 100).toFixed(4)}%`;
      G.style.cssText = `position:absolute;left:0px;top:0px;width:100%;height:100%;z-index:2;pointer-events:none;clip-path:inset(${pc(c.t)} ${pc(1 - c.r)} ${pc(1 - c.b)} ${pc(c.l)})`;
    }
    G.style.display = '';
    if (!G.isConnected) main.parentElement.append(G);
    globalOverlay.current = G;
    winOverlay.current = { kind, G, sC };
    ((globalThis as any).__sceneColourStats ||= { frames: 0, bakes: [] }).frames++;
    return true;
  };
  /** 放大中拖單張的調節、整體只有濾鏡：畫面（不含整體、畫面本身的解析度）第一格上傳 GPU 一次，之後每格只在 GPU 上
      重畫調的那一張（照片調節＋整體濾鏡，跟沒放大時拖單張同一套、專業測試逐像素驗過），直接蓋在畫面上。
      以前每一格整張畫面（約 650 萬像素）重畫再整張上傳 GPU，實機一格 73～117ms */
  const zoomResidentPhoto = (gfx: PhotoFx, index: number, retry = true): boolean => {
    const main = canvasRef.current, region = photoRegionRef.current;
    if (!isNative() || !simple || !main?.parentElement || !region || !imageState || region.seamless || layout === AROUND ||
      maskImageState || patternType !== 'none' || holes.length || objectsRef.current.length || region.photos.length < 2) return false;
    if (!getLoadedLut(gfx.lut) || !Object.entries(gfx).every(([key, value]) => key === 'lut' || key === 'lutAmount' || !value)) return false;
    const photo = region.photos[index];
    const original = photo?.src ? decodedRegionPhotos.current.get(photo.src) : null;
    if (!original || !photo.fx || !hasPhotoFx(photo.fx) || !supportsSceneColourOnly(photo.fx) || winResidentRejected.current.has(original)) return false;
    const t = imageTransform;
    const cells = regionRects(region, Math.abs(t.w), Math.abs(t.h)), cell = cells[index];
    if (!cell || cells.some((r, i) => i !== index &&
      Math.min(cell.x + cell.w, r.x + r.w) - Math.max(cell.x, r.x) > 1e-8 &&
      Math.min(cell.y + cell.h, r.y + r.h) - Math.max(cell.y, r.y) > 1e-8)) return false;
    const colorSpace = get2dWide(main)?.getContextAttributes?.().colorSpace;
    if (!colorSpace) return false;
    const out = (globalOut.current ??= document.createElement('canvas'));
    const key = JSON.stringify([gfx, lutRevision]);
    const scale = previewScaleRef.current, v = viewTRef.current, st = main.style;
    const viewKey = JSON.stringify([key, index, photo.src, v.k, v.tx, v.ty, scale, main.width, main.height, st.left, st.top, st.width, st.height]);
    const shownG = winResident.current.G;
    /* 蓋上去的是 GPU 那張畫布（不是 out 本身）：比對上一格真的蓋上去的那張 */
    const fresh = winResident.current.key === viewKey && !!shownG && winOverlay.current?.kind === 'colour' && winOverlay.current.G === shownG && globalOverlay.current === shownG;
    if (!fresh) {
      winResident.current = { key: '', G: null };
      stabilityCrumb(`放大拖單張：畫面上傳 ${main.width}×${main.height}`);
      if (!ensureMainUnder(scale, false)) return false;
      stabilityCrumb(`放大拖單張：整張套整體 ${main.width}×${main.height}`, true);
      try { applyPhotoFx(main, main.width, main.height, gfx, { cacheSource: true, gpuSurface: true, out, partialColourKey: key }); }
      catch { return false; }
      stabilityCrumb('放大拖單張：整張套好', true);
    }
    /* 調的那一張在畫面上的位置（畫面像素）：照片範圍以「拼圖寬高」為 1 的比例，再換成畫面那一塊的像素 */
    const o = layoutGeometry(layout, imageState.baseW, imageState.baseH, maskScaleValue.current, liveRatio.current ?? canvasRatio);
    const m = mainWindowMap(main);
    const px = main.width / Math.max(1e-6, m.wf * o.cw), py = main.height / Math.max(1e-6, m.hf * o.ch);
    const x0 = m.fx((o.ix + t.x + cell.x * t.w) / o.cw), y0 = m.fy((o.iy + t.y + cell.y * t.h) / o.ch);
    const dw = cell.w * t.w * px, dh = cell.h * t.h * py;
    const w = original.naturalWidth || original.width, h = original.naturalHeight || original.height;
    const cap = regionEffectCapacity(photo, index, w, h, Math.max(Math.abs(t.w) * px, Math.abs(t.h) * py));
    const k = Math.min(1, cap / Math.max(w, h));
    const photoW = Math.max(1, Math.round(w * k)), photoH = Math.max(1, Math.round(h * k));
    const ix0 = m.fx(o.ix / o.cw), iy0 = m.fy(o.iy / o.ch), ix1 = m.fx((o.ix + o.iw) / o.cw), iy1 = m.fy((o.iy + o.ih) / o.ch);
    const cx0 = Math.max(x0, ix0), cy0 = Math.max(y0, iy0), cx1 = Math.min(x0 + dw, ix1), cy1 = Math.min(y0 + dh, iy1);
    const left = Math.max(0, scenePixelEdge(cx0)), top = Math.max(0, scenePixelEdge(cy0));
    const right = Math.min(main.width, scenePixelEdge(cx1)), bottom = Math.min(main.height, scenePixelEdge(cy1));
    if (!(left < right && top < bottom)) return false;
    const crop = photoCrop({ ...photo, width: photoW, height: photoH }, dw, dh);
    const uv = [crop.sx / photoW, crop.sy / photoH, crop.sw / photoW, crop.sh / photoH];
    let candidate: HTMLCanvasElement | null = null;
    try {
      candidate = renderResidentCollagePhoto(out, key, original, photoW, photoH, photo.fx, [x0, y0, dw, dh], uv,
        { x: left, y: top, w: right - left, h: bottom - top }, colorSpace === 'display-p3', 6);
    } catch { candidate = null; }
    /* GPU 那邊的畫面被別的重畫換掉了（例如放手後照常重畫過）：重新上傳一次再試 */
    if (!candidate) {
      winResident.current = { key: '', G: null };
      if (fresh && retry) return zoomResidentPhoto(gfx, index, false);
      /* 剛上傳完還是不行（例如照片有透明的地方）：這張照片之後不再試，免得每格白傳一次 */
      if (!fresh) winResidentRejected.current.add(original);
      return false;
    }
    if (!presentWindowOverlay(candidate, 'colour')) { winResident.current = { key: '', G: null }; return false; }
    winResident.current = { key: viewKey, G: candidate };
    globalLast.current = null;
    return true;
  };
  /** 把蓋著的那層畫進畫面（拿掉之前用）：濾鏡 1:1 抄一次；空間特效把對應的那一塊畫上去（手停下來後會再補清楚） */
  const bakeWindowOverlay = () => {
    const w = winOverlay.current, main = canvasRef.current;
    if (!w || !main || !mainUnderKey.current) return;
    const g = get2dWide(main);
    if (!g) return;
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
    try {
      if (w.kind === 'colour') { if (w.G.width === main.width && w.G.height === main.height) { g.globalCompositeOperation = 'copy'; g.drawImage(w.G, 0, 0); } }
      else if (w.kind === 'guided') {
        /* GPU 畫布沒有留著上一格（省一份畫面大小的記憶體）：同一組輸入再畫一次，同一個工作階段馬上抄進畫面 —— 跟蓋著的那張逐像素一樣 */
        const gpu = guidedGpu.current, r = guidedRect.current;
        if (gpu && r && gpu.render()) { g.globalCompositeOperation = 'copy'; g.drawImage(gpu.canvas, r.X0, r.Y0, r.W, r.H, r.X0, r.Y0, r.W, r.H); }
      }
      else if (w.sC) {
        const c = globalPhotoClip(w.sC), m = mainWindowMap(main);
        if (c) {
          g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
          g.beginPath(); g.rect(m.fx(c.l), m.fy(c.t), m.fx(c.r) - m.fx(c.l), m.fy(c.b) - m.fy(c.t)); g.clip();
          g.drawImage(w.G, 0, 0, w.G.width, w.G.height, m.fx(0), m.fy(0), m.fx(1) - m.fx(0), m.fy(1) - m.fy(0));
        }
      }
    } finally { g.restore(); }
    mainUnderKey.current = '';
    releasePhotoFxReadbacks(main); forgetPhotoFxSource(main);
  };
  /** 放大中、整體有特效：拖著時、放手後、兩指捏合中都用同一套 GPU 導向上採樣（畫面本身的解析度，跟存大圖同一套公式），
      畫面不會「先軟、放手才變清楚」。fresh ＝ 特效結果 G 是這一格新算的；pinch ＝ 捏合手勢中。
      做不到（手機不支援、畫面太大、捏合中但畫布不能直接上傳）回 false，照舊蓋拼好的那張 */
  const presentGuidedWindow = (G: HTMLCanvasElement, comp: { canvas: HTMLCanvasElement; key: string }, sC: number, scale: number, fresh: boolean, pinch = false, compChanged = false) => {
    const main = canvasRef.current;
    if (!main?.parentElement || guidedGpu.current === false) return false;
    const c = globalPhotoClip(sC), g = get2dWide(main);
    if (!c || !g) return false;
    const m = mainWindowMap(main);
    const X0 = Math.max(0, Math.round(m.fx(c.l))), X1 = Math.min(main.width, Math.round(m.fx(c.r)));
    const Y0 = Math.max(0, Math.round(m.fy(c.t))), Y1 = Math.min(main.height, Math.round(m.fy(c.b)));
    const W = X1 - X0, H = Y1 - Y0;
    if (W < 4 || H < 4 || main.width * main.height > 16_000_000) return false;
    const cw = comp.canvas.width, ch = comp.canvas.height;
    if (G.width !== cw || G.height !== ch) return false;
    const sx = (m.lf + X0 / main.width * m.wf) * cw, sy = (m.tf + Y0 / main.height * m.hf) * ch;
    const sw = W / main.width * m.wf * cw, sh = H / main.height * m.hf * ch;
    /* 拼好的那張上對應的那一塊：用整數格切，小數那段交給 GPU 對位 */
    const pw = Math.min(cw, Math.max(2, Math.ceil(sx + sw) - Math.floor(sx))), ph = Math.min(ch, Math.max(2, Math.ceil(sy + sh) - Math.floor(sy)));
    const x0 = Math.max(0, Math.min(cw - pw, Math.floor(sx))), y0 = Math.max(0, Math.min(ch - ph, Math.floor(sy)));
    /* 特效結果：特效畫布（WebGL）就在它自己的 GPU 上讀需要的那一塊（不把整張特效畫布畫進 2D 畫布 —— iPhone 每格整張讀回，以前因此閃退） */
    /* 色表 GPU 的畫布是 WebGL2（沒標記過，surfaceGl 拿不到）；特效畫布是 WebGL1／2 */
    const fxGl = (G.getContext('webgl2') as WebGL2RenderingContext | null) || surfaceGl(G);
    const mainCs = (g.getContextAttributes?.().colorSpace ?? 'srgb') as 'srgb' | 'display-p3', mainWide = mainCs === 'display-p3';
    const fxWide = (fxGl as { drawingBufferColorSpace?: string } | null)?.drawingBufferColorSpace === 'display-p3';
    /* 特效畫布比畫面窄（sRGB 對 P3）：GPU 上換色域；反過來（不會發生）就不用這條 */
    if (fxGl && fxWide && !mainWide) return false;
    const g2 = fxGl ? null : get2dWide(G);
    if (!fxGl && !g2) return false;
    let gpu = guidedGpu.current;
    if (!gpu || gpu.lost) {
      gpu = GuidedWindowGpu.create(mainWide);
      guidedGpu.current = gpu ?? false;
      if (!gpu) return false;
      guidedState.current = { oGen: -1, dKey: '', pAll: false, pRect: null };
    }
    const st = guidedState.current;
    const direct = gpu.directUploadOk(mainCs);
    /* 捏合中每格畫面都重畫：畫布不能直接上傳（要整張讀回）就不走這條 */
    if (pinch && !direct) return false;
    if (!ensureMainUnder(scale, false)) return false;
    try {
      if (st.oGen !== mainUnderGen.current || !mainUnderKey.current) {
        if (!(direct ? gpu.setO(main, main.width, main.height) : gpu.setO(g.getImageData(0, 0, main.width, main.height).data, main.width, main.height))) return false;
        st.oGen = mainUnderGen.current;
      }
      const dKey = `${comp.key}|${cw}x${ch}`;
      if (st.dKey !== dKey || compChanged) {
        stabilityCrumb(`放大整體特效（GPU 補清楚）準備 ${main.width}×${main.height}←${cw}×${ch}${fxGl ? '' : '（2D）'}${direct ? '' : '（讀回）'}`, true);
        const cg = get2dWide(comp.canvas);
        if (!cg) return false;
        const same = (cg.getContextAttributes?.().colorSpace ?? 'srgb') === mainCs;
        if (!(direct && same ? gpu.setD(comp.canvas, cw, ch) : gpu.setD(cg.getImageData(0, 0, cw, ch, { colorSpace: mainCs } as ImageDataSettings).data, cw, ch))) return false;
        st.dKey = dKey; st.pAll = false; st.pRect = null;
      }
      if (fresh) { st.pAll = false; st.pRect = null; gpu.invalidateStats(); }
      const r = st.pRect;
      const covered = st.pAll || (!!r && r.x0 <= x0 && r.y0 <= y0 && r.x0 + r.pw >= x0 + pw && r.y0 + r.ph >= y0 + ph);
      if (!covered) {
        /* 捏合中（特效沒變、區域每格在變）：整張讀一次，之後每格不用讀；拖滑桿：只讀看得到的那一塊 */
        const [rx, ry, rw, rh] = pinch ? [0, 0, cw, ch] : [x0, y0, pw, ph];
        const n = rw * rh * 4, bufs = guidedBufs.current;
        if (bufs.raw.length < n) bufs.raw = new Uint8Array(n);
        const raw = bufs.raw.subarray(0, n);
        if (fxGl) { if (!readGpuWindow(fxGl, ch, rx, ry, rw, rh, raw)) return false; }
        else {
          const d = g2!.getImageData(rx, ry, rw, rh, { colorSpace: mainCs } as ImageDataSettings).data, row = rw * 4;
          for (let k = 0; k < rh; k++) raw.set(d.subarray((rh - 1 - k) * row, (rh - k) * row), k * row);
        }
        if (!gpu.setP(raw, cw, ch, rx, ch - ry - rh, rw, rh)) return false;
        gpu.invalidateStats();
        if (pinch) st.pAll = true; else st.pRect = { x0, y0, pw, ph };
      }
      if (!gpu.render({ X0, Y0, W, H, x0, y0, pw, ph, kx: sw / W, ky: sh / H, ox: sx - x0, oy: sy - y0, conv: !!fxGl && mainWide && !fxWide })) return false;
    } catch { st.oGen = -1; st.dKey = ''; return false; }
    const out = gpu.canvas;
    if (out.isConnected && out !== globalOverlay.current) return false;
    const prev = globalOverlay.current;
    if (prev && prev !== out) { prev.style.display = 'none'; prev.remove(); }
    /* 跟畫面同一個位置、同樣大小，只露出照片那一塊 */
    const ms = main.style, mw = main.width, mh = main.height, q = (v: number) => `${(v * 100).toFixed(5)}%`;
    out.style.cssText = `position:absolute;left:${ms.left};top:${ms.top};width:${ms.width};height:${ms.height};transform:${ms.transform || 'none'};transform-origin:${ms.transformOrigin || 'center'};` +
      `clip-path:inset(${q(Y0 / mh)} ${q((mw - X1) / mw)} ${q((mh - Y1) / mh)} ${q(X0 / mw)});z-index:2;pointer-events:none`;
    if (!out.isConnected) main.parentElement.append(out);
    globalOverlay.current = out;
    winOverlay.current = { kind: 'guided', G: out, sC };
    guidedRect.current = { X0, Y0, W, H };
    ((globalThis as any).__sceneColourStats ||= { frames: 0, bakes: [] }).frames++;
    return true;
  };
  const sharpenSpatialWindow = (main: HTMLCanvasElement, comp: HTMLCanvasElement, G: HTMLCanvasElement, sC: number) => {
    const c = globalPhotoClip(sC), g = get2dWide(main);
    if (!c || !g) return false;
    const m = mainWindowMap(main);
    const X0 = Math.max(0, Math.round(m.fx(c.l))), X1 = Math.min(main.width, Math.round(m.fx(c.r)));
    const Y0 = Math.max(0, Math.round(m.fy(c.t))), Y1 = Math.min(main.height, Math.round(m.fy(c.b)));
    const W = X1 - X0, H = Y1 - Y0;
    if (W < 4 || H < 4 || W * H > 16_000_000) return false;
    const sx = (m.lf + X0 / main.width * m.wf) * comp.width, sy = (m.tf + Y0 / main.height * m.hf) * comp.height;
    const sw = W / main.width * m.wf * comp.width, sh = H / main.height * m.hf * comp.height;
    const pw = Math.max(2, Math.round(sw)), ph = Math.max(2, Math.round(sh));
    stabilityCrumb(`放大整體特效補清楚 ${W}×${H}←${pw}×${ph}`);
    const crop = (src: HTMLCanvasElement) => {
      const cv = document.createElement('canvas'); cv.width = pw; cv.height = ph;
      const cg = get2dWide(cv, { willReadFrequently: true })!;
      cg.imageSmoothingEnabled = true; cg.imageSmoothingQuality = 'high';
      cg.drawImage(src, sx, sy, sw, sh, 0, 0, pw, ph);
      const d = cg.getImageData(0, 0, pw, ph).data;
      cv.width = cv.height = 0;
      return d;
    };
    const D = crop(comp), P = crop(G);
    const T = buildTransfer(P, D, pw, ph);
    const STRIP = Math.max(8, Math.min(256, Math.floor(1_000_000 / W)));
    for (let y0 = 0; y0 < H; y0 += STRIP) {
      const rows = Math.min(STRIP, H - y0);
      const img = g.getImageData(X0, Y0 + y0, W, rows);
      const d = img.data, alpha = new Uint8ClampedArray(W * rows);
      for (let i = 0; i < alpha.length; i++) alpha[i] = d[i * 4 + 3];
      applyStrip(T, d, W, H, y0, rows);
      for (let i = 0; i < alpha.length; i++) d[i * 4 + 3] = alpha[i];
      g.putImageData(img, X0, Y0 + y0);
    }
    return true;
  };
  /** 手停下來一下：把蓋著的那層正式畫進畫面、拿掉那層。手指還在畫面／滑桿上就再等 */
  const scheduleWindowBake = () => {
    if (winBakeTimer.current) clearTimeout(winBakeTimer.current);
    const want = winOverlay.current, key = mainUnderKey.current;
    const comp = globalComp.current, last = globalLast.current;
    winBakeTimer.current = window.setTimeout(function run() {
      winBakeTimer.current = 0;
      const main = canvasRef.current;
      if (!main || winOverlay.current !== want || !want || mainUnderKey.current !== key || !key || globalOverlay.current !== want.G) return;
      if (viewPinchRef.current || performance.now() < wheelUntilRef.current || regionSliderHeld.current || sliderHeld() || globalSettle.current || imageExportInProgress.current) {
        winBakeTimer.current = window.setTimeout(run, WIN_BAKE_MS); return;
      }
      /* 只有濾鏡：蓋著的那層跟畫進畫面逐像素一樣，就留著不畫進去 —— 畫面維持「不含整體」，下一次拖滑桿第一格不用整張重畫、重新上傳
         （實機放大後第一次拖「全部照片」第一格 164ms） */
      if (want.kind === 'colour' || want.kind === 'guided') return;
      if (want.kind === 'spatial' && want.sC && comp && globalComp.current === comp && last && globalLast.current === last && last.G === want.G) {
        let ok = false;
        try { ok = sharpenSpatialWindow(main, comp.canvas, want.G, want.sC); } catch { ok = false; }
        if (ok) { mainUnderKey.current = ''; releasePhotoFxReadbacks(main); forgetPhotoFxSource(main); hideGlobalOverlay(false); return; }
      }
      hideGlobalOverlay(true);
    }, WIN_BAKE_MS);
  };
  const hashKey = (t: string) => { let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
  const renderToCanvas = useCallback((targetCanvas: HTMLCanvasElement, renderScale: number = 1, previewCapture = false) => {
    // Layout, fonts and image decodes can request a preview outside the normal rAF.
    // Leave that raster intact while the still export owns the rendering budget.
    if (imageExportInProgress.current && (targetCanvas === canvasRef.current || previewCapture)) return;
    if (targetCanvas === canvasRef.current && !previewCapture) { paintSeqRef.current++; paintAtRef.current = performance.now(); overlayPaintedRef.current(); }
    const region = photoRegionRef.current;
    const gfx = simple && !globalInner.current && imageState && region?.globalFx && hasPhotoFx(region.globalFx as PhotoFx) ? region.globalFx as PhotoFx : null;
    /* 放大時蓋在畫面上的那層：這次不是放大＋整體的畫法（縮回原大小、整體拿掉…），畫面要整張重畫，那層直接拿掉 */
    if (winOverlay.current && targetCanvas === canvasRef.current && !previewCapture && !globalInner.current && (!gfx || contentZoom() <= 1)) hideGlobalOverlay(false);
    /* 原生照片層（12/6 總計畫 P3，預設關閉）：簡易拼圖、照片沒調整或只有濾鏡＋調節（第二段：色表交給原生），照片交給原生從原圖畫到螢幕解析度 */
    const layerMain = targetCanvas === canvasRef.current && !previewCapture && !globalInner.current;
    if (layerMain) {
      /* 第三段：整體設定只有逐點顏色（濾鏡＋調節）也可以（照片色表接整體色表，見 nativeCollageLayer 的 cubeFor） */
      /* 第三段（整體濾鏡交給原生）：12/7 模擬器網頁 vs 原生三組都過（平均差 0.44～0.48；之前的差 40 是網頁參考圖被背景分塊預備覆寫，已修）。
         跟著原生照片層一起開；測試開關 abaiNativeCollageGlobal = '0' 可以單獨關掉這一段 */
      let NATIVE_LAYER_GLOBAL = true;
      try { NATIVE_LAYER_GLOBAL = localStorage.getItem('abaiNativeCollageGlobal') !== '0'; } catch { /* 無痕 */ }
      /* 第四段（整體特效交給原生，12/7）：柔光／光暈／朦朧其中一種（可以再加濾鏡＋調節）。網頁只在拼圖內容或整體顏色變了時
         畫一張長邊 800 的整張（已套整體顏色）交給原生，原生從它算光暈層、疊在從原圖畫的照片上 —— 捏合、平移、拖特效滑桿都不用網頁整張重畫。
         先用測試開關 abaiNativeCollageSpatial = '1' 打開（模擬器比對過再預設打開） */
      let NATIVE_LAYER_SPATIAL = false;
      NATIVE_LAYER_SPATIAL = nativeOnFlag('abaiNativeCollageSpatial');
      /* P4（12/7）：無縫交給原生（原生照網頁無縫公式從原圖畫）。先用測試開關 abaiNativeCollageSeam = '1'，模擬器比對過再預設打開 */
      let NATIVE_LAYER_SEAM = false;
      try { NATIVE_LAYER_SEAM = localStorage.getItem('abaiNativeCollageSeam') !== '0'; } catch { NATIVE_LAYER_SEAM = true; }   // 12/10：預設跟著原生照片層（調無縫時原生↔網頁交接會閃、調回 0 變原圖）
      const split = gfx ? splitGlobalFx(gfx) : null;
      const lutOk = !gfx?.lut || !!getLoadedLut(gfx.lut);
      const simpleOk = simple && !maskImageState && patternType === 'none' && !objectsRef.current.some(o => o.type === 'shape' && isBackdropMask(o.kind));   // 12/8 ③：貼圖／文字／圖形疊在上面照樣網頁畫（跟創意拼圖一樣），只有會取樣底下的背景遮罩不行
      /* 整張都由原生畫的條件（單一畫面模式，見下面 soloOk）。成立時：
         ① 「全部照片」的特效由原生直接算在拼好的整張上（螢幕解析度）——拖動中、停下來、存檔同一套，不會手一停變一個樣；
         ② 照片自己有特效、「全部照片」又有設定，也接得了（原生照網頁的順序：照片自己的 → 整體的） */
      const soloAble = simpleOk && !objectsRef.current.length && (() => { try { return localStorage.getItem('abaiCollageSolo') !== '0' && localStorage.getItem('abaiSoloSpatial') !== '0'; } catch { return true; } })();
      const whole = gfx && soloAble && NATIVE_LAYER_SPATIAL && !colourOnlyFx(gfx) && !split?.spatial && nativeSeriesOk() ? splitGlobalWhole(gfx) : null;
      const gColourOnly = !gfx || (NATIVE_LAYER_GLOBAL && lutOk && (colourOnlyFx(gfx) || (NATIVE_LAYER_SPATIAL && (!!split?.spatial || !!whole))));
      /* P4：創意拼圖也可以（不是簡易拼圖時）：圖案、遮罩圖、文字／圖形都是疊在上面（或畫在別張畫布再貼回），照樣網頁畫；
         會「取樣底下畫面」的背景遮罩（毛玻璃、馬賽克…）、底是影片、四周包圍、無縫照舊整張網頁畫 */
      /* 12/25 第五十八輪（使用者：放了影片之後，縮放時每個東西都錯位、播放一格一格、拖動縮放很卡）：畫面上只要有影片就整張由網頁畫。
         影片每一格都在換，「網頁那層拍成一張圖交給原生、整段縮放由原生一起移」永遠等不到靜止，照片（原生）和影片、文字（網頁）就各走各的；
         而且影片每換一格，照片那邊也要跟著重送一次。整張同一塊畫布，縮放只動鏡頭 → 不可能錯位（影片當底本來就是這樣） */
      const creativeOk = !simple && !isVideoEl(imageState?.img) && !objectsRef.current.some(o => isVideoEl(o.img) || (o.type === 'shape' && isBackdropMask(o.kind)));
      /* 12/21 第十九輪：創意拼圖也整張由原生畫 —— 底色、墊在遮罩底下的照片、中間的照片都在原生那一層，網頁這層透明、
         只畫遮罩、圖案、貼圖、文字。沒有「網頁挖洞、等原生補照片」這回事：不會閃黑、沒有縫、手勢中也不用換人畫照片。
         開關 abaiCreativeSolo = '0' 退回第十八輪的做法。
         12/22（使用者：進出動畫頁，每個物件錯位、時機不同）：動畫頁也一樣 —— 進出時照片那一層完全不用換模式，只有上面的物件在動 */
      const creativeSolo = creativeOk && (() => { try { return localStorage.getItem('abaiCreativeSolo') !== '0'; } catch { return true; } })();
      const layerOk = gColourOnly && (simpleOk || creativeOk) && !!region && nativeCollageLayerWanted() && (!region.seamless || NATIVE_LAYER_SEAM) && (layout !== AROUND || creativeSolo) &&
        region.photos.every(p => !p.fx || !hasPhotoFx(p.fx as PhotoFx) || supportsSceneColour(p.fx as PhotoFx) || ((!gfx || soloAble) && !!splitPhotoOptics(p.fx as PhotoFx)));
      /* 給專業測試：原生層沒接手時是哪個條件擋下（12/7 實機：原生模式放大＋整體柔光拖單張仍一格 191ms） */
      if (!layerOk) (globalThis as any).__abaiLayerWhy = [!gColourOnly && `整體設定不是純顏色${gfx ? `（${Object.keys(gfx).filter(k => !!(gfx as any)[k]).join(',')}；空間=${!!split?.spatial}、開關=${NATIVE_LAYER_SPATIAL}、色表=${lutOk}）` : ''}`,
        !(simpleOk || creativeOk) && (simple ? '簡易拼圖但有圖案／遮罩／物件' : '創意拼圖有影片或背景遮罩'), !region && '沒有照片區', !nativeCollageLayerWanted() && '開關沒開',
        !!region?.seamless && !NATIVE_LAYER_SEAM && '無縫', layout === AROUND && !creativeSolo && '四周包圍',
        region && !region.photos.every(p => !p.fx || !hasPhotoFx(p.fx as PhotoFx) || supportsSceneColour(p.fx as PhotoFx) || ((!gfx || soloAble) && !!splitPhotoOptics(p.fx as PhotoFx))) && `有照片特效原生不支援（${region.photos.filter(p => p.fx && hasPhotoFx(p.fx as PhotoFx) && !supportsSceneColour(p.fx as PhotoFx) && !((!gfx || soloAble) && splitPhotoOptics(p.fx as PhotoFx))).map(p => Object.entries(p.fx as Record<string, unknown>).filter(([, v]) => !!v).map(([k, v]) => `${k}=${typeof v === 'number' ? Math.round(v) : String(v).slice(0, 12)}`).join(',')).join('／').slice(0, 300)}）`].filter(Boolean).join('、');
      else (globalThis as any).__abaiLayerWhy = '';
      /* 12/13 使用者回報「進出動畫頁閃黑、抖一下」：切頁 0.42 秒過場中場景直接跳過不畫（collageScene 開頭），
         但原生層照樣 begin/end → 收到「0 張照片」，超過 0.3 秒就把照片清掉、過場結束又畫回來。過場中原生層維持原樣 */
      if (layerOk && targetCanvas === canvasRef.current && !previewCapture && performance.now() < motionTransitionUntilRef.current) return;
      const layer = layerOk ? (nativeLayerRef.current ??=new NativeCollageLayer(() => canvasRef.current?.parentElement ?? null, () => regionPaintRef.current?.())) : nativeLayerRef.current;
      let layerSpatial: LayerSpatial | null = null;
      if (layerOk && split?.spatial && imageState && region) {
        const colourPart = glowFirst(split.spatial) ? null : split.colour, sceneKey = globalSceneKey(region, imageTransform);
        /* 拖滑桿中：沿用上一份工作複本（長邊 800、只給柔光取光用），不每格重拼一次再讀回（12/7 實機 p90 123ms）；放手那一格就換新的 */
        const freshWork = hashKey(sceneKey + '|' + JSON.stringify(colourPart) + '|' + lutRevision);
        /* 12/8：拖動中沿用舊工作複本，光暈用舊亮度算，實機按著 vs 放手差到 20（看得出來）→ 停用，每格都用最新的 */
        const holdWork = '';
        spatialWorkKey.current = holdWork || freshWork;
        /* 合成模式的鍵：不含照片自己的調節（照片由原生合成，網頁這層只有照片以外的部分） */
        const nativeCrops = !region.seamless && region.photos.every(p => !!p.src && !!nativeCellPath(p));
        const hybridRegion = { ...region, photos: region.photos.map(p => aperturePhoto(p, nativeCrops)) };
        /* 整體顏色畫面上只套在照片（邊框、底色不變）：合成模式網頁那層不套整體顏色、鍵也不含它 → 拖「全部照片」調節時這層完全不變 */
        const hybridWork = hashKey(globalSceneKey(hybridRegion, imageTransform) + '|' + lutRevision);
        /* 給專業測試：合成模式的鍵變了是哪一欄在變（12/8：拖「全部照片」時 18 格換了 14 次） */
        { const parts: Record<string, unknown> = { ...hybridRegion, photos: undefined, globalFx: undefined, transform: imageTransform, lut: lutRevision, mask: maskScaleValue.current };
          hybridRegion.photos.forEach((p, i) => { for (const [k, v] of Object.entries(p)) parts[`photo${i}.${k}`] = v; });
          const prev = hybridPartsRef.current, changed: string[] = [];
          if (prev) for (const k of new Set([...Object.keys(parts), ...Object.keys(prev)])) if (JSON.stringify(parts[k], compactSceneValue) !== JSON.stringify(prev[k], compactSceneValue)) changed.push(k);
          if (changed.length) { const g = globalThis as any; g.__abaiHybridWhy = g.__abaiHybridWhy || {}; for (const k of changed.slice(0, 3)) g.__abaiHybridWhy[k] = (g.__abaiHybridWhy[k] || 0) + 1; }
          hybridPartsRef.current = parts; }
        layerSpatial = {
          hybrid: !hybridBroken.current, hybridWork,
          work: spatialWorkKey.current,
          fx: split.spatial,
          /* 12/8：送原生那一刻才算（畫布在預覽框裡的位置是這次重畫後段才更新的；捏合只動鏡頭時不會再有下一次重畫幫忙補上，
             實機柔光的光暈因此對不準 → 按著 vs 放手差 2～3.7） */
          rect: { get l() { return mainWindowMap(targetCanvas).fx(0); }, get t() { return mainWindowMap(targetCanvas).fy(0); },
                  get r() { return mainWindowMap(targetCanvas).fx(1); }, get b() { return mainWindowMap(targetCanvas).fy(1); } },
          working: (hybrid: boolean) => nativeSpatialWorking(colourPart, hybrid),
        };
      } else if (layerOk && whole && imageState && region) {
        layerSpatial = { series: true, work: '', fx: whole.fx, working: () => null,
          rect: { get l() { return mainWindowMap(targetCanvas).fx(0); }, get t() { return mainWindowMap(targetCanvas).fy(0); },
                  get r() { return mainWindowMap(targetCanvas).fx(1); }, get b() { return mainWindowMap(targetCanvas).fy(1); } } };
      }
      /* 12/8：拖動中用 17 格粗色表，實機按著 vs 放手區塊差到 20（看得出來）→ 停用，一律 33 格 */
      setCoarseCube(false);
      const wasLayer = !!nativeLayerRef.current?.active;
      /* 12/9 單一畫面模式：只有照片＋底色的拼圖（編輯裡的拼圖、沒有文字／貼圖／圖形／遮罩／圖案、沒有整體特效）
         整張由原生畫，網頁那層只剩介面。其他情況照舊（之後逐步搬） */
      /* 12/10 使用者：套整體特效（柔光等）後縫隙、縮放卡、縮小被裁切又回來 —— 原因是有整體光暈時退回網頁畫照片。
         原生本來就會把整張照片疊好再算一次光暈（applyOptics），所以有整體特效也改成原生畫整張 */
      const soloOk = layerOk && simpleOk && !objectsRef.current.length && (!layerSpatial || (() => { try { return localStorage.getItem('abaiSoloSpatial') !== '0'; } catch { return true; } })()) && targetCanvas === canvasRef.current && (() => { try { return localStorage.getItem('abaiCollageSolo') !== '0'; } catch { return true; } })();
      if (targetCanvas === canvasRef.current) {
        soloViewRef.current = soloOk; creativeSoloRef.current = layerOk && creativeSolo;
        /* 12/21 第三輪：單一畫面模式手勢中能不能改同一層畫（網頁自己畫底色＋照片）：照片都只有顏色調整、沒有整體特效才行（光學特效網頁畫太慢） */
        soloWmOkRef.current = soloOk && !layerSpatial && !(gfx && hasPhotoFx(gfx)) && (photoRegionRef.current?.photos ?? []).every(p => !p.fx || !hasPhotoFx(p.fx as PhotoFx) || supportsSceneColourOnly(p.fx as PhotoFx));
      }
      layer?.begin(targetCanvas, layerOk, layerOk ? (split ? split.colour : gfx) : null, layerSpatial, soloOk || (layerOk && creativeSolo));
      /* 原生層剛收掉、改回網頁畫：網頁那邊的照片可能還是小張，補清楚（見 ensureTiers 原生層那條） */
      if (wasLayer && !layerOk && targetCanvas === canvasRef.current) window.setTimeout(() => { if (!leavingRef.current) void ensureTiersRef.current(previewScaleRef.current / SUPERSAMPLE, false); }, 0);
      /* 12/26 使用者：導入影片，載入動畫收掉後整塊是黑的，連旁邊的色塊都晚出來。
         舞台一開始是藏著的（避免照片一張一張冒出來），以前只有「原生畫照片」那條路會把它打開；
         有影片（或其他不走原生的）拼圖永遠等不到，只能等 1.2 秒的保險。網頁自己畫好時也要打開 */
      if (!layerOk && targetCanvas === canvasRef.current && !stageRevealedRef.current && !(globalThis as any).__abaiQANoStageCheck) requestAnimationFrame(() => {
        if (stageRevealedRef.current || nativeLayerRef.current?.active) return;
        const ps = (photoRegionRef.current?.photos || []).filter(p => p.src), vs = [imageStateRef.current?.img, ...objectsRef.current.map((o: any) => o.img)].filter(isVideoEl);
        if (ps.length + vs.length && ps.every(p => decodedRegionPhotos.current.has(p.src)) && vs.every(videoPainted)) revealStage();
      });
      if (layerOk && layer) {
        // 放大時蓋在畫面上的整體那層（網頁畫法）用不到了：原生照片已經帶整體顏色
        if (winOverlay.current) hideGlobalOverlay(false);
        /* 網頁那套整體畫法的「已經畫好」記號一起清掉：之後切回網頁畫（原生層關掉、條件不符）時要整套重來，
           不然它以為蓋著的那層還在、畫面其實沒有整體顏色（模擬器 12/6：切回網頁後平均差 40） */
        colourShownKey.current = ''; mainUnderKey.current = ''; globalLast.current = null;
        if (targetCanvas === canvasRef.current) ((globalThis as any).__sceneColourStats ||= { frames: 0, bakes: [] }).frames++;
        const tr = performance.now();
        try { return gfx ? renderSceneUnderGlobal(targetCanvas, renderScale, previewCapture) : renderScene(targetCanvas, renderScale, previewCapture); }
        finally { const te = performance.now(); layer.end(targetCanvas); { const st = ((globalThis as any).__sceneColourStats ||= { frames: 0, bakes: [] }); (st.layerDraw ||= []).push(performance.now() - tr); (st.layerEnd ||= []).push(performance.now() - te); if (st.layerEnd.length > 600) st.layerEnd.splice(0, 300); }
          { const fl = (globalThis as any).__abaiFilmLog; if (fl) fl.push({ t: performance.now(), sig: '', ev: 'draw' + (viewPinchRef.current ? 'P' : '') }); } 
          /* 12/10 使用者回報：導入照片第一秒畫面閃一下（錄影：舞台一出現是空的深色，照片解好才陸續出現）。
             照片全部解好、真的畫進畫面那一格才把舞台露出來（最多等 1.5 秒） */
          if (targetCanvas === canvasRef.current && !stageRevealedRef.current) {
            const ps = photoRegionRef.current?.photos || [];
            if (ps.length && (ps.every(p => !p.src || decodedRegionPhotos.current.has(p.src)) || layer.isSolo)) requestAnimationFrame(() => revealStage());
          } }
      }
    }
    if (!gfx || !imageState || !region) return renderScene(targetCanvas, renderScale, previewCapture);
    const mainLike = targetCanvas === canvasRef.current || previewCapture;
    /* 存檔：直接把整張拼圖畫進成品畫布（不另外拼一張、不切格子），再在原地套整體那一層。
       以前存檔時同時有好幾份成品大小的副本（拼好的那張、CPU 讀回的像素和它的快取、GPU 的來源／輸出、切片、成品），
       成品一千多萬像素時加起來將近 0.5GB —— iOS 直接把網頁收掉，就是「導出時閃退」 */
    /* 存檔照片交給原生合成、有整體設定（只有逐點顏色）：整體顏色由原生的色表套在照片上（跟預覽一樣只套照片、邊框底色不變），
       網頁這一塊照「不含整體」畫、不在整張上套（那會把挖空的照片格子變成黑的） */
    if (!mainLike && (nativeExportGlobal.current || nativeExportTakesGlobal.current)) {
      globalInner.current = true;
      try { return renderScene(targetCanvas, renderScale, false); } finally { globalInner.current = false; }
    }
    if (!mainLike) {
      globalInner.current = true;
      try { renderScene(targetCanvas, renderScale, false); } finally { globalInner.current = false; }
      /* 分塊存大圖時這張畫布只是整張的一塊（win＝這一塊在整張的位置）；邊緣跟畫照片時用同一個取整方式 */
      const win = sceneTileWindow.current, eg = layoutGeometry(layout, imageState.baseW * renderScale, imageState.baseH * renderScale, maskScaleValue.current, liveRatio.current ?? canvasRatio);
      const pw = imageTransform.w * renderScale, ph = imageTransform.h * renderScale, px = eg.ix + imageTransform.x * renderScale, py = eg.iy + imageTransform.y * renderScale;
      const X = (v: number) => Math.min(targetCanvas.width, Math.max(0, scenePixelEdge(px + v * pw, 1, -(win?.x ?? 0)))), Y = (v: number) => Math.min(targetCanvas.height, Math.max(0, scenePixelEdge(py + v * ph, 1, -(win?.y ?? 0))));
      applyGlobalInPlace(targetCanvas, gfx, regionRects(region, pw, ph).filter((_, i) => region.photos[i]?.src).map(r => [X(r.x), Y(r.y), X(r.x + r.w), Y(r.y + r.h)]));
      return;
    }
    /* 切換比例的途中：底圖的位置也用中間的樣子（跟 renderCollageScene 同一個換算） */
    const t = liveRatio.current === null ? imageTransform : reframeBasePhoto(imageTransform, { ...layoutGeometry(layout, imageState.baseW, imageState.baseH, maskScaleValue.current, canvasRatio), layout },
      { ...layoutGeometry(layout, imageState.baseW, imageState.baseH, maskScaleValue.current, liveRatio.current), layout }, imageState.baseW, imageState.baseH, !!region.multi || region.photos.length > 1, AROUND);
    const g1 = layoutGeometry(layout, imageState.baseW, imageState.baseH, maskScaleValue.current, liveRatio.current ?? canvasRatio);
        /* 預覽：照片只要跟螢幕實際的裝置像素一樣細就好，不用畫布為了圖形邊緣多給的 SUPERSAMPLE 倍（見 regionEffectCapacity）；
       不超過 4096。存檔用成品的解析度 */
    /* 而且拼的解析度一級一級（每級 √2 倍），一定不小於螢幕需要的：放大縮小時大部分的格子都不用重拼、重算，
       也不會有「先糊、鬆手才清楚」—— 跨到下一級的那一下就直接換成更清楚的那一級 */
    const need = renderScale / SUPERSAMPLE;
    /* 多留一級（√2 倍）：一般放大縮小都還在同一級裡，不必重拼；預覽拼的這張本來就只有螢幕大小，多一級成本很小 */
    /* 不再多留一級：縮放手勢中本來就不重拼（見下面 zooming），多留那一級只是讓整體效果每一格多算一倍像素
       （iPhone 上套發光類特效一格 55～87ms，拖無縫只剩 18fps） */
    const level = Math.pow(Math.SQRT2, Math.ceil(Math.log2(Math.max(1e-3, need)) * 2 - 1e-6));
    let sC = Math.min(level, 4096 / Math.max(1, g1.cw, g1.ch));
    /* 放大中拼整張（空間特效要看整張圖）：最多約 500 萬像素。以前跟著放大倍率長到 4096 見方（1260 萬像素），
       柔光一套要好幾張這麼大的圖層，實機網頁程序直接被系統收掉 */
    if (mainLike && contentZoom() > 1) sC = Math.min(sC, Math.sqrt(ZOOM_COMP_PIXELS / Math.max(1, g1.cw * g1.ch)));
    const baseKey = globalSceneKey(region, t);
    /* 放大縮小的手勢中：解析度跨級也不重拼整張（重拼＝整張再畫一次＋重套整體設定，就是「縮放超級卡」）。
       沿用現在這一張，手放開、閒下來之後才換成更清楚的那一級 */
    const zooming = !!viewPinchRef.current || performance.now() < wheelUntilRef.current;
    if (mainLike && zooming && globalComp.current?.base === baseKey && globalComp.current.sC) {
      /* 手勢中先沿用，但記下「放開要補畫成清楚的那一級」—— 沒記的話放開後一直停在縮放前的解析度（放大後看起來糊） */
      if (globalComp.current.sC !== sC) capGrowPending.current = true;
      sC = globalComp.current.sC;
    }
    /* 放大中（畫面只畫看得到的那一塊）、整體設定只有濾鏡／調節（逐像素）：不拼整張，直接在畫面那一塊上套。
       以前放大後拼的那張跟著放大倍率變大（最大 4096 見方、1600 萬像素），拖一格滑桿要把整張重算一次（本機 0.7～1 秒），
       又被 4096 夾住，放大多了反而糊。畫面那一塊永遠只有螢幕大小，而且就是畫面本身的解析度 —— 不糊、不跳。
       縮放手勢中也走這條：沿用縮放前拼好的那張的話，放大到 3 倍就是把小圖拉大 3 倍（手勢中糊、放手才清楚、還會小跳一下）。
       這條每一格只是「照常畫看得到的那一塊＋GPU 套一次濾鏡」，跟沒套濾鏡時縮放的成本差一次 GPU */
    /* 縮放手勢中不走這條：每一格畫面那一塊的大小都在變，GPU 那邊每格都要重新配置一次畫面大小的貼圖，
       iPhone 上記憶體一下子堆上去、網頁程序被系統收掉（實機：放大後的四項全部在捏合時被關）。手勢中沿用拼好的那張，放開再畫清楚 */
    const zoomMain = targetCanvas === canvasRef.current && !previewCapture && contentZoom() > 1;
    /* 縮放手勢中也走這條：畫面那一塊的畫布大小是一級一級（256 的倍數）長的，手勢中幾乎不重新配置；而且結果直接蓋上去、不抄回畫布 */
    /* 但捏合縮放的手勢中不走：每一格都在畫面那一塊上跑一次 GPU（畫面大小每格在變、每格重新上傳），
       實機「放大＋全部照片＋濾鏡」捏合時閃退（最後動作停在「畫底下那層」）。手勢中改用拼好的那張（GPU 結果沿用、只移動位置，
       實機柔光同一條路 17ms、不閃退），手放開後馬上用這條重畫成清楚的 */
    /* 捏合中也走（跟放手後同一條、逐像素一樣）：色表 GPU 的來源貼圖同尺寸只換內容、畫面畫布捏合中照 256 一級保留容量，
       每格不再重新配置畫面大小的貼圖（以前捏合閃退就是每格重配） */
    if (zoomMain && colourOnlyFx(gfx)) {
      /* 正在拖滑桿、同一個畫面、同一組整體設定、蓋著的那層還在：不用再算一次（拖滑桿時每格會被叫兩次，實機一格畫面換 2 次）。
         沒在拖的時候照舊整張重畫（照片換成更清楚的版本等，畫面鍵看不出來的變化） */
      const shownKey = JSON.stringify([gfx, lutRevision, mainViewKey(targetCanvas, renderScale)]);
      if (performance.now() - globalLiveAt.current < 400 && colourShownKey.current === shownKey && winOverlay.current?.kind === 'colour' && globalOverlay.current === winOverlay.current.G &&
        mainUnderKey.current === mainViewKey(targetCanvas, renderScale)) return;
      stabilityCrumb(`放大整體濾鏡 ${targetCanvas.width}×${targetCanvas.height}`);
      if (winBakeTimer.current) { clearTimeout(winBakeTimer.current); winBakeTimer.current = 0; }
      /* 正在拖「全部照片」的滑桿（底層的畫面沒變、只有整體設定變）：底下那層不用整張重畫 */
      ensureMainUnder(renderScale, performance.now() - globalLiveAt.current > 400);
      mainUnderKey.current = mainViewKey(targetCanvas, renderScale);
      const out = (globalOut.current ??= document.createElement('canvas'));
      stabilityCrumb(`放大整體濾鏡：GPU 套 ${targetCanvas.width}×${targetCanvas.height}`, true);
      const G = applyPhotoFx(targetCanvas, targetCanvas.width, targetCanvas.height, gfx, { cacheSource: true, gpuSurface: true, out, liveStrength: true });
      stabilityCrumb(`放大整體濾鏡：蓋上 ${G.width}×${G.height}`, true);
      if (presentWindowOverlay(G, 'colour')) { scheduleWindowBake(); colourShownKey.current = shownKey; }
      else { winOverlay.current = null; mainUnderKey.current = ''; }
      globalLast.current = null;
      return;
    }
    const key = baseKey + '|' + sC;
    const resident = mainLike && supportsResidentGlobalTune(region, gfx, selectedRegionPhotoRef.current);
    let comp = mainLike ? globalComp.current : null;
    if (!comp || comp.key !== key) {
      const canvas = (mainLike && globalComp.current?.canvas) || document.createElement('canvas');
      const keepForce = forceFullPreviewRef.current;
      globalInner.current = true; forceFullPreviewRef.current = true;
      const tRender = performance.now();
      stabilityCrumb(`整體：拼整張 sC=${sC.toFixed(2)}`, true);
      try { renderScene(canvas, sC, mainLike); } finally { globalInner.current = false; forceFullPreviewRef.current = keepForce; }
      stabilityCrumb(`整體：拼好 ${canvas.width}×${canvas.height}`, true);
      /* 專業測試量流暢度用：重拼整張花多久（整體濾鏡＋拖單張調節時，每一格都會走到這裡） */
      ((globalThis as any).__globalCompStats ||= { render: [], fx: [] }).render.push(performance.now() - tRender);
      forgetPhotoFxSource(canvas);
      /* 拼好的這張直接從畫布傳上 GPU（GPU 對 GPU），不要整張 getImageData 讀回 CPU 再傳上去 ——
         讀回那一下（一張螢幕大小的圖，手機上幾百毫秒）就是「滑桿剛開始拖時畫面卡一下」。
         上傳時不轉色域、不預乘，拿到的位元組跟讀回的一模一樣，顏色不會變 */
      markDirectSource(canvas);
      comp = { key, canvas, base: baseKey, sC, sourceRegion: mainLike ? region : undefined,
        viewKey: mainLike ? globalSceneViewKey(t) : undefined };
      if (mainLike) globalComp.current = comp;
      globalLast.current = null;
    }
    /* 放大中、整體那層正蓋在畫面上（那層就是 globalOut 的 GPU 畫布本身）時，背景的分塊預備（畫的不是主畫布）
       不能再用同一張輸出畫布：GPU 一畫，畫面上那層就被換成分塊那一小塊（12/6 模擬器：放大＋整體濾鏡，畫面整片變成第一張照片的顏色）。
       這種時候用一張暫用的輸出畫布，切完就放掉 */
    const sideOut = !zoomMain && !!globalOverlay.current?.isConnected ? document.createElement('canvas') : null;
    const out = sideOut ?? (globalOut.current ??= document.createElement('canvas'));
    /* 拼好的圖、整體設定都沒變（例如只是放大縮小）：上一次的結果和切片直接用，什麼都不重算 */
    const gKey = comp.key + '|' + JSON.stringify(gfx) + '|' + lutRevision + '|' + Number(resident);
    /* 拖滑桿：這一格的色彩表還沒烤好 → 先顯示上一格（同一張拼好的圖），交給背景執行緒烤，烤好再補畫這一格。
       主執行緒永遠不同步烤（一張要幾十毫秒，手機上滑桿就只剩 30 幀）。烤好之後的那一次重畫放行同步（萬一快取被擠掉也一定畫得出來） */
    const lastSame = !!globalLast.current && globalLast.current.key.startsWith(comp.key + '|');
    let stale = false;
    if (false && lastSame && globalLast.current!.key !== gKey && !globalBakeOk.current && !coloursBaked(gfx)) {
      stale = true;
      const seq = ++globalBakeSeq.current;
      void prebakeColours([gfx]).then(() => {
        if (seq !== globalBakeSeq.current) return;
        globalBakeOk.current = true;
        try { regionPaintRef.current?.(); } finally { globalBakeOk.current = false; }
      });
    }
    const reuse = !sideOut && (stale || globalLast.current?.key === gKey);
    const tFx = performance.now();
    const partialColourKey = resident && !!getLoadedLut(gfx.lut) &&
      Object.entries(gfx).every(([k, v]) => k === 'lut' || k === 'lutAmount' || !v) ? JSON.stringify([gfx, lutRevision]) : undefined;
    if (!reuse) stabilityCrumb(`整體：GPU 套 ${comp.canvas.width}×${comp.canvas.height}`, true);
    const G = reuse ? globalLast.current!.G : applyPhotoFx(comp.canvas, comp.canvas.width, comp.canvas.height, gfx,
      { cacheSource: true, gpuSurface: true, out, liveStrength: !!partialColourKey, partialColourKey });
    if (!reuse) stabilityCrumb(`整體：GPU 套好 ${G.width}×${G.height}`, true);
    if (!reuse) ((globalThis as any).__globalCompStats ||= { render: [], fx: [] }).fx.push(performance.now() - tFx);
    /* 拼好的圖已經在 GPU 上了：CPU 那份讀回的像素（最大幾十 MB）不要留著 */
    if (!reuse) releasePhotoFxReadbacks(comp.canvas);
    if (!stale) globalLast.current = sideOut ? null : { key: gKey, G };
    /* 第一次拖「全部照片」的濾鏡強度：即時那條（兩端色表在著色器裡混）第一次要編譯、上傳色表，實機第一格 50ms。
       點了濾鏡、閒下來時先在同一張拼好的圖上跑一次（結果不用，下一次重畫照常重算） */
    /* 放大中、整體有柔光等空間特效：一樣先預熱（實機放大後第一次拖「全部照片」第一格 177～257ms）。
       每種「特效組合＋拼好那張的大小」預熱一次 */
    const warmKey = `${comp.canvas.width}x${comp.canvas.height}|${Object.keys(gfx).filter(k => !!(gfx as any)[k] && k !== 'lutAmount').sort().join(',')}`;
    if (!reuse && liveWarmed.current !== warmKey && targetCanvas === canvasRef.current && !previewCapture && contentZoom() <= 1 && gfx.lut) {
      liveWarmed.current = warmKey;
      const warmComp = comp, warmFx = gfx;
      let tries = 0;
      const warm = (): void => void awaitPhotoIdle().then(() => {
        if (leavingRef.current || globalComp.current !== warmComp || sliderHeld() || regionSliderHeld.current) { liveWarmed.current = ''; return; }
        /* 放大中，蓋著的那層要等補清楚之後才拿掉：等一下再試（預熱會用到同一張輸出畫布） */
        if (globalOverlay.current) { if (++tries < 6) window.setTimeout(warm, 300); else liveWarmed.current = ''; return; }
        stabilityCrumb(`整體預熱 ${warmComp.canvas.width}×${warmComp.canvas.height}`, true);
        try {
          applyPhotoFx(warmComp.canvas, warmComp.canvas.width, warmComp.canvas.height, warmFx, { cacheSource: true, gpuSurface: true, out: (globalOut.current ??= document.createElement('canvas')), liveStrength: true });
          globalLast.current = null;
        } catch { /* 預熱失敗不影響功能 */ }
      }).catch(() => { liveWarmed.current = ''; });
      warm();
    }
    if (!reuse) { const q = ((globalThis as any).__sceneColourStats ||= { frames: 0, bakes: [] }); q.frames++; }
    if (zoomMain) {
      stabilityCrumb(`放大整體特效 ${G.width}×${G.height}→${targetCanvas.width}×${targetCanvas.height}`, true);
      if (winBakeTimer.current) { clearTimeout(winBakeTimer.current); winBakeTimer.current = 0; }
      /* 捏合中：畫面那一塊沒換（大小、位置一樣）就不整張重畫（照片範圍被蓋著的那層蓋住，外面不受整體設定影響） */
      /* 不在手勢中：畫面解析度的 GPU 導向上採樣（拖著時、放手後同一套），畫面不會「變清楚一下」。
         拖滑桿中（0.4 秒內）同一個畫面不整張重畫底下那層 */
      const live = performance.now() - globalLiveAt.current < 400;
      /* 捏合中也走：每格畫面重畫（跟沒套特效時一樣清楚），GPU 那邊不重新配置、特效結果不重算 */
      ensureMainUnder(renderScale, !zooming && !live);
      if (!mainUnderKey.current) mainUnderKey.current = mainViewKey(targetCanvas, renderScale);
      if (presentGuidedWindow(G, comp, sC, renderScale, !reuse, zooming)) return;
      ensureMainUnder(renderScale, !zooming);
      mainUnderKey.current = mainViewKey(targetCanvas, renderScale);
      /* 只有濾鏡、手勢中暫用拼好的那張：手一放開就用畫面本身的解析度重畫（跟沒捏合時一模一樣清楚） */
      if (zooming && colourOnlyFx(gfx)) capGrowPending.current = true;
      if (presentWindowOverlay(G, 'spatial', sC)) scheduleWindowBake();
      else { winOverlay.current = null; mainUnderKey.current = ''; }
      return;
    }
    const offsC = layoutGeometry(layout, imageState.baseW * sC, imageState.baseH * sC, maskScaleValue.current, liveRatio.current ?? canvasRatio);
    const kx = G.width / Math.max(1, offsC.cw), ky = G.height / Math.max(1, offsC.ch);
    const rects = regionRects(region, t.w * sC, t.h * sC);
    const tag = hashKey(key + '|' + JSON.stringify(gfx));
    const added: string[] = [];
    const photos = region.photos.map((p, i) => {
      const r = rects[i];
      if (!p.src || !r) return p;
      const x = (offsC.ix + (t.x * sC + r.x * t.w * sC)) * kx, y = (offsC.iy + (t.y * sC + r.y * t.h * sC)) * ky;
      const w = r.w * t.w * sC * kx, h = r.h * t.h * sC * ky;
      const cw = Math.max(1, Math.round(w)), ch = Math.max(1, Math.round(h));
      const crop = (globalCrops.current[i] ??= document.createElement('canvas'));
      if (!reuse || crop.width !== cw || crop.height !== ch) {
        if (crop.width !== cw) crop.width = cw; if (crop.height !== ch) crop.height = ch;
        const cg = crop.getContext('2d')!;
        cg.setTransform(1, 0, 0, 1, 0, 0); cg.globalCompositeOperation = 'copy'; cg.drawImage(G, x, y, w, h, 0, 0, cw, ch); cg.globalCompositeOperation = 'source-over';
      }
      const src = `global:${i}:${tag}`;
      decodedRegionPhotos.current.set(src, crop as unknown as HTMLImageElement); added.push(src);
      return { src, width: cw, height: ch };
    });
    if (sideOut) { releasePhotoFxSurface(sideOut); releasePhotoFxReadbacks(sideOut); sideOut.width = sideOut.height = 0; }
    const keep = { region: photoRegionRef.current, colour: regionColourActive.current, spatial: regionSpatialActive.current, blend: regionBlendTool.current };
    /* 單張照片那幾條 GPU 快路徑畫的是「沒有整體那一層」的樣子：有整體設定時不用 */
    regionColour.current?.hide(); if (regionSpatial.current?.shown) regionSpatial.current.shown.style.display = 'none';
    regionColourActive.current = false; regionSpatialActive.current = false; regionBlendTool.current = '';
    photoRegionRef.current = { ...region, photos, seamless: false, globalFx: undefined };
    try { return renderScene(targetCanvas, renderScale, previewCapture); }
    finally {
      photoRegionRef.current = keep.region;
      regionColourActive.current = keep.colour; regionSpatialActive.current = keep.spatial; regionBlendTool.current = keep.blend;
      for (const k of added) if (!k.endsWith(':' + tag) || !mainLike) decodedRegionPhotos.current.delete(k);
      /* 預覽那幾格的切片留著（同一個畫面重畫直接用）；舊的版本丟掉 */
      if (mainLike) for (const k of [...decodedRegionPhotos.current.keys()]) if (k.startsWith('global:') && !k.endsWith(':' + tag)) decodedRegionPhotos.current.delete(k);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [renderScene, simple, imageState, layout, canvasRatio, imageTransform, lutRevision, maskImageState, patternType]);

  /**
   * 按返回鍵要做的事：**這條路上不准有任何跟資料量有關的工作**，
   * 只有兩個常數時間的動作：① 立旗子 ＋ 暫停影片；② onHome()。
   */
  const leaveToHome = useCallback(() => {
    leavingRef.current = true;
    /* 這條路上**只准有這兩件事**，兩件都是常數時間：
         ① 立旗子 ＋ 暫停影片（純狀態改動，不碰任何像素）
         ② onHome() */
    try { pauseVideos(allVideosRef.current()); } catch { /* 停不了就算了 */ }
    onHome();
  }, [onHome]);

  const requestLeaveToHome = useCallback(async () => {
    /* 從自動暫存恢復的專案，即使本次進入後沒有再操作，內容也已經不同於
       最初匯入的原圖，仍然是一份尚未由使用者確認保存／放棄的編輯成果。
       不能用「history index 為 0、目前不 dirty」略過詢問：恢復流程會刻意
       把當下狀態設成新的歷史起點，這兩個值只代表本次工作階段沒再修改。 */
    const choice = onRequestExit ? await onRequestExit(() =>
      sandbox ? Promise.resolve(true) : saveExitDraft('collage', photoUrlRef.current, buildCollageDraft())) : 'discard';
    if (choice === 'cancel') return;
    leavingRef.current = true;
    try { pauseVideos(allVideosRef.current()); } catch { /* 停不了就算了 */ }
    onHome(choice === 'save');
  }, [onRequestExit, onHome, buildCollageDraft]);

  /** 下面那個 useLayoutEffect 已經同步畫過的那一版（哪一支 renderToCanvas、畫在幾倍） */
  const syncDrawnRef = useRef<{ fn: any; ps: number } | null>(null);
  /** 上一次「縮放／版面變了」時正式畫的那一版：只有鏡頭變就不用再畫 */
  const camDrawnRef = useRef<{ baseCss: unknown; canvas: HTMLCanvasElement; scale: number } | null>(null);

  /** 影片播放中的畫布倍率：剛好對上螢幕的實際像素（見下面影片那支迴圈的說明） */
  const playScale = () => Math.min(previewScaleRef.current, Math.max(0.25, deviceScaleRef.current * 1.02));
  const renderCanvas = useCallback(() => {
    if (!canvasRef.current || !imageState || imageExportInProgress.current) return;
    if (performance.now() < motionTransitionUntilRef.current) return;
    /* 換排版／拉比例時，底下那個 useLayoutEffect 為了不露出「果凍」的那一格，
       已經在同一次 commit 裡用完全一樣的參數同步畫過一次了。
       這裡再畫一次畫出來的是同一張 —— 拉比例滑桿時等於每一格都白畫一次
       整張全解析度（量到滑桿只有 28.7fps）。
       比對的是「那一版 renderToCanvas 的身分」：只要圖案、物件、任何一個
       設定變過，它就是新的一份，這個判斷自然不成立，該畫的一定會畫。 */
    const alreadyDrawn = syncDrawnRef.current
      && syncDrawnRef.current.fn === renderToCanvas
      && Math.abs(syncDrawnRef.current.ps - previewScaleRef.current) < 0.01;
    syncDrawnRef.current = null;
    /* 拖「全部照片」的滑桿時，整體效果那層蓋在主畫布上，而且手停下來的正式重畫已經排好（globalSettle）：
       這時 React 剛好重新整理而整張重拼一次，畫在看不到的底下、又會被那次正式重畫蓋掉 —— 只是讓拖動中某一格卡一下。跳過 */
    const coveredByGlobal = !!globalOverlay.current && !!globalSettle.current;
    /* 影片播放中，按任何按鈕（刪除、複製、換層…）引起的重畫也用播放時的倍率：以前這裡用靜止的大倍率畫一次，
       下一格影片那支迴圈又縮回來 —— 畫布和每支影片的那一格都重開兩次，按下去就慢半拍（12/25 使用者） */
    const playing = allVideosRef.current().some(v => !v.paused);
    if (!alreadyDrawn && !animationOwnsPaintRef.current && !coveredByGlobal) renderToCanvas(canvasRef.current, playing ? playScale() : previewScaleRef.current);
    if (afterPaintRef.current.length) afterPaintRef.current = afterPaintRef.current.filter(fn => { try { return !fn(); } catch { return false; } });
    if (chromeHoldRef.current && !liftAwait.current) {   // 原生還沒把結果寫回來：框不要先在舊的位置出現
      chromeHoldRef.current = false;
      if (chromeHoldTimer.current != null) { clearTimeout(chromeHoldTimer.current); chromeHoldTimer.current = null; }
      // 跟剛畫好的畫布同一格出現
      flushSync(() => occupancyBus.current.forEach(f => f()));
    }
    // 記住 1 倍時的 CSS 寬度（畫布是 max-w-full 等比縮放，換算全靠它）
    const r = (motionFrameRef.current || canvasRef.current).getBoundingClientRect();
    if (r.width > 0 && imageState) {
      /* 基準尺寸用「舞台大小 ＋ 拼圖長寬比」直接算（contain 貼合），
         不去量畫布 —— 畫布的尺寸是我們自己寫死的，量它會跟自己打架。 */
      const stEl = stageRef.current;
      const cs0 = collageSizeOf(layout, imageState.baseW, imageState.baseH, maskScale, canvasRatio);
      let cssW = 0, cssH = 0;
      if (stEl && cs0.w > 0 && cs0.h > 0) {
        const sb = stEl.getBoundingClientRect();
        const f = creativePreviewFit(sb.width, sb.height, cs0.w, cs0.h);
        cssW = cs0.w * f; cssH = cs0.h * f;
        setStageSize(prev => (Math.abs(prev.w - sb.width) < 0.5 && Math.abs(prev.h - sb.height) < 0.5)
          ? prev : { w: sb.width, h: sb.height });
        setBaseCss(prev => (prev && Math.abs(prev.w - cssW) < 0.5 && Math.abs(prev.h - cssH) < 0.5)
          ? prev : { w: cssW, h: cssH });
      }
      baseCssWRef.current = cssW || r.width;
      const cs = collageSizeOf(layout, imageState.baseW, imageState.baseH, maskScale, canvasRatio);
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      // 上限＝「畫得到的最細畫布」對應到螢幕上的倍率
      /* 除以 SUPERSAMPLE：只保證「1 個畫布像素 ≥ 1 個裝置像素」不夠，
         所以放到最大時細緻度會從 1.4 一路掉到 1.01 —— 那就是「放大之後
         畫質變了」的來源（實測 1.46→1.37→1.43→1.39→1.16→1.01）。
         改成「放到最大時也還要有 SUPERSAMPLE 倍」，
         也就是任何倍率下的細緻度都一樣，代價是最大倍率會變小。 */
      const z = (cs.w * maxPreviewScale()) / Math.max(1, (cssW || r.width) * dpr * SUPERSAMPLE);
      /* 這裡不硬給 1.5 的下限：畫布明明畫不到那麼細，卻還讓你放大到 1.5 倍 ——
         那段就是一定會糊的區間。改成「畫得到多少就只給多少」，
         任何倍率下都保證 1 個畫布像素 ≥ 1 個裝置像素。 */
      maxZoomRef.current = Math.max(1, Math.min(6, Math.floor(z * 20) / 20));
    }
  }, [imageState, renderToCanvas, previewScale, layout, maskScale, canvasRatio, maxPreviewScale]);

  // 版面目錄會把底部撐高。跟著它實際的動畫舞台大小，用跟一般預覽一樣的 contain 幾何（不另外縮放）
  useLayoutEffect(() => {
    const stage=stageRef.current;
    if(!stage||!imageState)return;
    const observer=new ResizeObserver(()=>{
      const {width,height}=stage.getBoundingClientRect();
      const cs=collageSizeOf(layout,imageState.baseW,imageState.baseH,maskScale,canvasRatio);
      const fit=creativePreviewFit(width,height,cs.w,cs.h);
      setStageSize(prev=>prev.w===width&&prev.h===height?prev:{w:width,h:height});
      setBaseCss(prev=>prev?.w===cs.w*fit&&prev.h===cs.h*fit?prev:{w:cs.w*fit,h:cs.h*fit});
      baseCssWRef.current=cs.w*fit;
    });
    observer.observe(stage);
    return ()=>observer.disconnect();
  },[imageState,layout,maskScale,canvasRatio]);

  useEffect(() => { 
    if (saveState !== 'idle') return;
    let id = requestAnimationFrame(() => renderCanvas()); 
    return () => cancelAnimationFrame(id); 
  }, [renderCanvas, saveState]);


  /* 打開「圖案」分頁之後，趁空檔把從圖形借來的那幾個圖片圖案一個一個先畫好、解碼好
     （第一次選才畫的話，在 iPhone 上會先空一格才出現 —— 看起來就是閃一下）。 */
  useEffect(() => {
    if (activeTab !== 'shape') return;
    let alive = true;
    // 用 hasOwnProperty 判斷：直接讀 SHAPE_IMAGES[k] 會當場把圖畫出來（那正是要分散到空檔做的事）
    const ids = PATTERN_ORDER.filter(k => k.startsWith('p-') && Object.prototype.hasOwnProperty.call(SHAPE_IMAGES, k));
    const next = (i: number) => {
      if (!alive || i >= ids.length) return;
      whenIdle(() => { if (!alive) return; void preparePatternRef.current?.(ids[i]); next(i + 1); });
    };
    next(0);
    return () => { alive = false; };
  }, [activeTab]);

  /* 圖片形狀的圖要先解碼好。雖然是內嵌的（不用連網），解碼還是非同步的 ——
     解完再重畫一次，第一次選到它才不會是空的。 */
  useEffect(() => {
    let alive = true;
    Object.keys(SHAPE_IMAGES).forEach(k => {
      // 從圖形借來的那幾個是第一次用到才畫的（見 GridLayoutTool 的 SHAPE_PATTERNS），沒選到就不要先畫
      // 星芒也一樣：用到才畫（每一顆都要逐像素算，開頁就全畫會卡一下）
      if ((k.startsWith('p-') || k.startsWith('sb-')) && k !== holeType) return;
      if(!warmedPatternIcons.has(k)){warmedPatternIcons.add(k);const icon=new Image();icon.src=patternIconUrl(SHAPE_IMAGES[k]);void icon.decode?.().catch(()=>{});}
      const im = getHoleImg(k);
      if (!im || (im.complete && im.naturalWidth)) return;
      im.addEventListener('load', () => { if (alive) renderCanvas(); }, { once: true });
    });
    return () => { alive = false; };
  }, [renderCanvas, holeType]);

  /* 拼圖的形狀一變（換排版、換比例），1 倍時的版面尺寸就不一樣了。
     這裡要做兩件事，而且都必須在「瀏覽器畫下一格之前」完成：
       ① 直接算出新的版面尺寸（不先設成 null 讓 max-w/max-h 自己貼合一次，
          下一格再換成算好的 —— 中間那一格是舊比例硬塞進新框）。
       ② 立刻把畫布重畫一次。畫布的 CSS 尺寸換成新比例、但裡面還是舊那張圖時，
          那一格會被拉伸成不同的長寬比 —— 那就是換排版時看到的果凍。
     用 useLayoutEffect 而不是 useEffect：後者是畫完才跑，一定會露出那一格。 */
  const sizeSnapRef = useRef(false);
  useLayoutEffect(() => {
    /* 本來就已經在原位／1 倍的話就別再設一次 —— 值一樣但物件是新的，
       React 照樣會重跑一輪。比例改成滑桿之後這一段一秒會跑幾十次，
       那兩輪白跑的 render 就是拖起來頓的一部分。 */
    { const v0 = viewTRef.current; if (v0.k !== 1 || v0.tx !== 0 || v0.ty !== 0) viewTRef.current = { k: 1, tx: 0, ty: 0 }; }
    setViewT(prev => (prev.k === 1 && prev.tx === 0 && prev.ty === 0) ? prev : { k: 1, tx: 0, ty: 0 });
    // 這一次的尺寸變化不要做過場動畫（放大狀態下換排版才不會拉一下）
    sizeSnapRef.current = true;
    const st = stageRef.current;
    if (st && imageState) {
      const cs = collageSizeOf(layout, imageState.baseW, imageState.baseH, maskScale, canvasRatio);
      const sb = st.getBoundingClientRect();
      let cssW0 = 0;
      if (cs.w > 0 && cs.h > 0 && sb.width > 32 && sb.height > 32) {
        const f = creativePreviewFit(sb.width, sb.height, cs.w, cs.h);
        cssW0 = cs.w * f;
        setBaseCss({ w: cssW0, h: cs.h * f });
      } else setBaseCss(null);
      /* 這一格要畫多細，直接照「它在螢幕上佔幾個裝置像素」算 ——
         不寫死 1（＝工作解析度）。四周包圍把工作解析度撐到兩千多之後，
         寫死 1 等於每動一格滑桿就畫一張五百萬像素、而螢幕只吃得下 70 萬。
         算出來跟防抖那支完全同一條式子，所以拖曳中與停下來畫的是同一張，
         不會有「放手才變清楚」的落差。 */
      const ps0 = cssW0 ? fitScale(cssW0, cs.w, 1) : 1;
      setPreviewScale(prev => (Math.abs(prev - ps0) < 0.01 ? prev : ps0));
      previewScaleRef.current = ps0;
      // setBaseCss commits synchronously from this layout effect. Its layout
      // effect below paints once AFTER the new CSS dimensions are installed,
      // still before presentation. Painting here too uses the old DOM size and
      // doubles the full-quality work on almost every occupancy input.
    } else setBaseCss(null);
    const t = window.setTimeout(() => { sizeSnapRef.current = false; }, 260);
    return () => window.clearTimeout(t);
    /* 相依刻意不放 renderToCanvas：它的身分只要圖案／物件／任何一個設定變了
       就會換一份，放進來等於「每動一格滑桿都同步重畫一次」，
       而那一格 rAF 那邊本來就會畫 —— 等於整張圖每格畫兩次。
       這個 effect 要處理的只有「版面形狀變了」，所以只留那幾個。 */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, maskScale, canvasRatio, imageState]);


  /* ── IG 預覽 ────────────────────────────────────────────────────
     跟經典拼圖一樣：打開時用同一條算圖管線算一張「壓低解析度的成品」，
     顯示的就是匯出會長的樣子，不另外用 DOM 重畫一次。
     創意拼圖只有一張輸出，所以頁數固定是 1。 */
  const [igPreview, setIgPreview] = useState(false);
  const [igShots, setIgShots] = useState<string[]>([]);
  const igShotUrlRef = useRef<string[]>([]);
  /** 兩篇貼文共用的那一首歌 */
  const [igMusic, setIgMusic] = useState<any>(null);
  /* 開預覽之前先把成品算好、而且等圖解碼完才打開 ——
     不然一進去會先看到轉圈、圖片再「跳」進來，就是那一下閃爍。 */
  const openIgPreview = useCallback(async () => {
    if (!imageState) return;
    try {
      const off = getLayoutOffsets();
      if (off) {
        const dpr = Math.min(3, window.devicePixelRatio || 1);
        const shown = Math.min(window.innerWidth, 520);
        const scale = Math.min(1600, Math.max(900, shown * dpr * 1.15)) / Math.max(off.cw, off.ch);
        const cv = document.createElement('canvas');
        const keep = animRef.current;
        animRef.current = null;
        renderToCanvas(cv, scale);
        animRef.current = keep;
        const url = await canvasToUrl(cv);
        cv.width = 0; cv.height = 0;
        await new Promise<void>(res => {
          const im = new Image();
          im.onload = () => res(); im.onerror = () => res();
          im.src = url;
        });
        igShotUrlRef.current.forEach(u => revokeUrl(u));
        igShotUrlRef.current = [url];
        setIgShots([url]);
      }
    } catch { /* 算不出來就照舊開，裡面那條 effect 會再算一次 */ }
    setIgPreview(true);
  }, [imageState, getLayoutOffsets, renderToCanvas]);
  useEffect(() => {
    if (!igPreview || !imageState) return;
    // openIgPreview 已經先算好一張了就不用再算 —— 重算會換掉網址，畫面會再閃一下
    if (igShotUrlRef.current.length) return;
    let alive = true;
    (async () => {
      try {
        const off = getLayoutOffsets();
        if (!off) return;
        /* 長邊照螢幕實際能顯示的裝置像素給（再乘 1.15 超取樣），上限 1600。
           不固定 900：在 3 倍螢幕上等於被拉大 1.3 倍，看起來就是糊的。 */
        const dpr = Math.min(3, window.devicePixelRatio || 1);
        const shown = Math.min(window.innerWidth, 520);
        const scale = Math.min(1600, Math.max(900, shown * dpr * 1.15)) / Math.max(off.cw, off.ch);
        const cv = document.createElement('canvas');
        // 動態正在播的話要先把它拿掉，不然預覽會抓到動畫的半途那一格
        const keep = animRef.current;
        animRef.current = null;
        renderToCanvas(cv, scale);
        animRef.current = keep;
        const url = await canvasToUrl(cv);
        cv.width = 0; cv.height = 0;
        if (!alive) { revokeUrl(url); return; }
        // 等解碼完再換，才不會有一段空白
        await new Promise<void>(res => { const im = new Image(); im.onload = () => res(); im.onerror = () => res(); im.src = url; });
        if (!alive) { revokeUrl(url); return; }
        igShotUrlRef.current.forEach(u => revokeUrl(u));
        igShotUrlRef.current = [url];
        setIgShots([url]);
      } catch { /* 算不出來就讓它顯示轉圈 */ }
    })();
    return () => {
      alive = false;
      igShotUrlRef.current.forEach(u => revokeUrl(u));
      igShotUrlRef.current = [];
      setIgShots([]);
    };
  }, [igPreview, imageState]);


  /* 3:4 必須能開啟完整預覽；不能沿用舊的 4:5 門檻而隱藏按鈕。
     四周包圍仍保留原本較寬鬆的長圖判定。 */
  const igSupported = (() => {
    const o = getLayoutOffsets();
    if (!o || !o.cw || !o.ch) return false;
    if (o.ch <= o.cw) return true;              // 正方形與橫式都沒問題
    /* 四周包圍寬鬆一點：照片四周本來就有一圈遮罩，IG 就算裁也是裁到那圈邊，
       照片本身不會被切到 —— 所以只要原圖不比 2:3 更長就給預覽。
       （這個排版的畫布跟原圖同比例，所以直接看畫布就等於看原圖。）
       其餘排版至少支援使用者選擇的直式 3:4。 */
    const limit = layout === AROUND ? 2 / 3 : 3 / 4;
    return o.cw / o.ch >= limit - 0.001;
  })();

  /* ── 動畫 ──────────────────────────────────────────────────────
     整套動畫是即時算出來的，不是先錄成影片再播：
       ① 進到「動畫」頁就自動從頭播，rAF 迴圈用目前的參數重畫主畫布本人 ——
          所以看到的畫質就是編輯畫面的畫質，也不會有壓縮痕跡。
       ② 任何改動（加物件、拖位置、換參數）下一格就反映出來。
       ③ 匯出時走同一條 renderToCanvas，影片的每一格就是預覽本人。
     時間軸由每個元素自己的「進場 → 常駐 → 離場」決定，
     連線則多一個「曲線變速」。 */
  /** 播放中／暫停中。離開動畫頁就整個停掉、畫面收回靜態。 */
  const [motionPlaying, setMotionPlaying] = useState(true);
  /** 重播用的流水號：改動畫種類時 +1，讓播放迴圈從頭跑一次 */
  const [motionSeq, setMotionSeq] = useState(0);
  /** 全部跑完之後多停幾秒再從頭（循環才不會像在抽搐） */
  const [motionHold, setMotionHold] = useState(8);
  /** 圖案這一群的動畫設定；每顆圖案再依序錯開 */
  /* 圖案是一整群：「進場耗時」給 3 秒才看得出一顆一顆冒出來，
     常駐維持上下飄（圖片與文字才是預設靜止）。 */
  const [moShape, setMoShape] = useState<MoCfg>({
    ...MO_DEFAULT,
    dur: durFromSpeed(30),
    idle: 'pattern-breathe',
    amp: 100,
    speed: patternBreathSpeedFromUi(70),
  });
  moShapeAmpRef.current = moShape.amp;
  moShapeCfgRef.current = moShape;
  /** 連線：起始、畫完要多久、以及線往前長的曲線 */
  const [moLink, setMoLink] = useState({ delay: 0, dur: durFromSpeed(80), ease: 'linear' });
  /** 動畫頁上正在調哪一個元素：'shape' | 'link' | 物件 id */
  const [moTarget, setMoTarget] = useState<string>('shape');
  const onMotionChangeRef = useRef(onMotionChange);
  onMotionChangeRef.current = onMotionChange;
  useEffect(() => { onMotionChangeRef.current?.({ objects, moShape, moTarget }); }, [objects, moShape, moTarget]);
  /** 匯出成影片時的進度（0～1）；null = 沒在匯出 */
  const [videoProg, setVideoProg] = useState<number | null>(null);
  qaExpose({ collageVideoProg: setVideoProg });
  /** 按下「取消匯出」時翻成 true，錄影迴圈下一格就會收工 */
  const videoAbortRef = useRef(false);
  /** 按下儲存後從下方延伸出來的兩顆按鈕 */
  const [exportAsk, setExportAsk] = useState(false);
  const [exportOptionsOpen,setExportOptionsOpen]=useState(false);
  const picture = usePictureOutput();
  const setImageExportFormat = picture.setFormat;
  const imageExportFormat = picture.renderFormat;
  const [videoExportFormat,setVideoExportFormat]=useState<CollageVideoFormat>('auto');
  const [videoExportFps,setVideoExportFps]=useState(0);
  /** 影片畫質＝短邊解析度（720／1080／1440／2160）；預設 1080p：清楚、存得快 */
  const [videoExportQuality,setVideoExportQuality]=useState(1080);
  const exportOptionsRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!exportOptionsOpen)return;
    const close=(e:PointerEvent)=>{if(!exportOptionsRef.current?.contains(e.target as Node)&&!(e.target as Element).closest('[data-creative-export-options-toggle]'))setExportOptionsOpen(false);};
    document.addEventListener('pointerdown',close,true);return()=>document.removeEventListener('pointerdown',close,true);
  },[exportOptionsOpen]);

  const hasLink = linkMode !== 'none' && linkableType(holeType);
  /** 切換動畫目標時只更新動畫面板與短暫虛線提示，不改正式選取狀態。 */
  const chooseMotionTarget = useCallback((requestedId: string) => {
    const noHoles = holesRef.current.length === 0, firstObj = objectsRef.current[0]?.id;
    let id = (requestedId === 'shape' && !noHoles)
      || (requestedId === 'link' && hasLink && !noHoles)
      || objectsRef.current.some(o => o.id === requestedId)
      ? requestedId : 'shape';
    // 沒有圖案：不能選「圖案」「連線」，改選第一個物件（一個都沒有才留在圖案）
    if (noHoles && (id === 'shape' || id === 'link') && firstObj) id = firstObj;
    setMoTarget(id);
    motionTargetFlashRef.current = { id, started: performance.now(), duration: 850 };
    setMotionTargetFlashSeq(n => n + 1);
  }, [hasLink]);

  useEffect(() => {
    if (activeTab !== 'motion') return;
    if (selectedObj) chooseMotionTarget(selectedObj);
    else if (selectedTarget) chooseMotionTarget('shape');
  }, [activeTab, selectedObj, selectedTarget, chooseMotionTarget]);

  /* 動畫目標若被刪除（或連線被關閉），直接安全回到圖案，不再留下失效 id
     讓面板顯示「物件已經不在了」。 */
  useEffect(() => {
    if (activeTab !== 'motion') return;
    const valid = (moTarget === 'shape' && (holes.length > 0 || objects.length === 0))
      || (moTarget === 'link' && hasLink && holes.length > 0)
      || objects.some(o => o.id === moTarget);
    if (!valid) chooseMotionTarget('shape');
  }, [activeTab, moTarget, hasLink, objects, holes.length, chooseMotionTarget]);

  /** 動畫頁仍禁止拖曳，但允許直接點預覽中的可見物件切換調整目標。 */
  const handleMotionTargetPointerDown = useCallback((e: React.PointerEvent) => {
    if (!imageState || !canvasRef.current) return;
    e.stopPropagation();
    const rect = canvasRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const ps = drawnScaleRef.current || 1;
    const x = (e.clientX - rect.left) * canvasRef.current.width / rect.width / ps;
    const y = (e.clientY - rect.top) * canvasRef.current.height / rect.height / ps;
    const animation = animRef.current;
    const list = objectsRef.current;
    const hitObject = (wantBelow: boolean) => {
      for (let i = list.length - 1; i >= 0; i--) {
        const o = list[i];
        if (!!o.below !== wantBelow) continue;
        const f: any = animation?.obj(o, i);
        if (f && (f.k <= .002 || f.a <= .004)) continue;
        const kx = Math.max(.002, Math.abs((f?.k ?? 1) * (f?.fx ?? 1)));
        const ky = Math.max(.002, Math.abs(f?.k ?? 1));
        const cx = o.x + o.w / 2 + (f?.dx ?? 0) * o.w;
        const cy = o.y + o.h / 2 + (f?.dy ?? 0) * o.h;
        const rad = -((o.rot || 0) + (f?.rot ?? 0)) * Math.PI / 180;
        const dx = x - cx, dy = y - cy;
        const lx = (dx * Math.cos(rad) - dy * Math.sin(rad)) / kx;
        const ly = (dx * Math.sin(rad) + dy * Math.cos(rad)) / ky;
        if (Math.abs(lx) <= o.w / 2 && Math.abs(ly) <= o.h / 2) return o;
      }
      return null;
    };

    /* 疊放順序與正式選取一致：上層物件 → 圖案 → 下層物件。 */
    const above = hitObject(false);
    if (above) { chooseMotionTarget(above.id); return; }
    const offs = getLayoutOffsets();
    if (offs) {
      const { baseW: bw, baseH: bh } = imageState;
      const around = layout === AROUND;
      const inOriginal = !around && x >= offs.ix && x <= offs.ix + offs.iw && y >= offs.iy && y <= offs.iy + offs.ih;
      const inMask = (around || !inOriginal)
        && x >= offs.mx && x <= offs.mx + offs.mw && y >= offs.my && y <= offs.my + offs.mh;
      const side: 'image' | 'mask' | undefined = inOriginal ? 'image' : inMask ? 'mask' : undefined;
      const gs = imageState.globalScale || 1;
      const orderedHoles = [...holesRef.current].sort((a, b) => (a.x - b.x) || (a.y - b.y));
      const holeOrder = new Map(orderedHoles.map((h, i) => [h.id, i]));
      for (let i = holesRef.current.length - 1; i >= 0; i--) {
        const h = holesRef.current[i];
        const f: any = animation?.hole(h, holeOrder.get(h.id) ?? 0);
        if (f && (f.k <= .002 || f.a <= .004)) continue;
        const baseSize = getHoleSize(h);
        const animatedHole = f ? {
          ...h,
          x: h.x + (f.dx ?? 0) * baseSize,
          y: h.y + (f.dy ?? 0) * baseSize,
          localScale: (h.localScale || 1) * (f.k ?? 1),
          angle: (h.angle !== undefined ? h.angle : holeAngle) + (f.rot ?? 0),
        } : h;
        if (checkHitHole(x, y, animatedHole, gs, offs, side)) {
          chooseMotionTarget('shape');
          return;
        }
      }
    }
    const below = hitObject(true);
    if (below) chooseMotionTarget(below.id);
  }, [imageState, getLayoutOffsets, layout, maskScale, canvasRatio, checkHitHole, getHoleSize, holeAngle, chooseMotionTarget]);

  /** 畫布現在要不要照動畫來畫（暫停時也算：停在那一格） */
  const motionOn = activeTab === 'motion' && saveState === 'idle' && !igPreview;
  animationOwnsPaintRef.current = motionOn && motionPlaying;

  /** 一圈跑多久。最晚結束的那個元素跑完，再加上停留時間。 */
  /* 線是「以顆為單位」等的：某一條線的兩端都冒出來之後，那條線才開始長。
     所以圖案還在一顆一顆冒的時候，已經成形的那幾條就可以先連起來，
     而還沒出現的圖案身上不會憑空多出一條線。 */
  const shapeEnd = moEnd(moShape);
  /* 圖案那一群的排程：每顆自己冒出來要 POP 秒，整群在 moShape.dur 之內錯開跑完。
     連線的時間軸要靠它算「第一條線最早什麼時候能開始」。 */
  const shapeTiming = useMemo(() => {
    const n = Math.max(1, holes.length);
    const POP = Math.min(0.5, moShape.dur * 0.45);
    const step = n > 1 ? Math.max(0, (moShape.dur - POP) / (n - 1)) : 0;
    /* 連線用的門檻：圖案「已經看得出來」就可以開始連，不必等它完全長好。
       用 POP 的兩成當門檻 —— 幾乎跟圖案同時，但仍然是「先有圖案才有線」。 */
    return { n, POP, step, upAt: (i: number) => moShape.in === 'none'
      ? 0 : moShape.delay + i * step + POP * 0.2 };
  }, [holes.length, moShape.in, moShape.delay, moShape.dur]);
  /* 連線的「進場耗時」＝從第一條線能開始畫算起，這麼多秒之內全部畫完。
     第一條線最早要等到第二顆圖案冒出來（一條線要有兩端）。 */
  const linkStart = shapeTiming.upAt(Math.min(1, shapeTiming.n - 1)) + Math.max(0, moLink.delay);
  const motionEnd = useMemo(() => {
    let end = moEnd(moShape);
    // 最後一條線要等最後一顆圖案冒完才開始，然後同樣畫滿一整段
    if (hasLink) end = Math.max(end, shapeEnd + Math.max(0, moLink.delay) + moLink.dur);
    objects.forEach(o => { end = Math.max(end, moEnd(moOf(o))); });
    return end;
  }, [moShape, moLink, hasLink, linkStart, shapeEnd, objects]);
  const motionTotal = Math.max(1.2, motionEnd) + Math.max(0, motionHold);
  const motionEndRef = useRef(motionEnd); motionEndRef.current = motionEnd;

  /** 給一個時間 t，算出這一格每個元素長什麼樣 */
  /* 每一格的動畫狀態：utils/collageAnim.buildCollageAnim（原生共用同一份） */
  const buildAnim = useCallback((t: number) => buildCollageAnim({ holes: holesRef.current, moShape, moLink, hasLink, glowIdle, glowAmp, glowSpeed, glowMoImg, glowMoText }, t),
    [moShape, moLink, hasLink, linkStart, glowIdle, glowAmp, glowSpeed, glowMoImg, glowMoText]);
  const buildAnimRef=useRef(buildAnim);buildAnimRef.current=buildAnim;
  const motionTotalRef=useRef(motionTotal);motionTotalRef.current=motionTotal;

  /* 播放迴圈。時鐘存在 ref 裡，所以換參數時會接著走、不跳回第一格。
     不再做人為 30fps 閘門；跟著裝置原生刷新更新，一般 iPhone 是 60fps，
     ProMotion 可到 120fps，因此預覽穩定高於要求的 50fps。 */
  const motionClockRef = useRef(0);
  /* 拖滑桿時 holes 每一格都是新陣列 → renderToCanvas 的身分跟著換 →
     播放迴圈會被拆掉重建幾十次。走 ref 就不會，rAF 從頭到尾只有一個。 */
  const renderToCanvasRef = useRef(renderToCanvas);
  // 模糊圖形在背景糊好正確的那張之後，重畫一次（擠壓時先用最接近的那張頂著）
  useEffect(() => {
    return setBlurRebuildListener(() => { if (canvasRef.current) renderToCanvasRef.current(canvasRef.current, previewScaleRef.current); });
  }, []);
  // 畫布要用的字體剛下載好（見 primeCanvasFont）：重畫一次，系統字體頂替的那一格換成正確的字體
  useEffect(() => {
    const redraw = () => { if (canvasRef.current) renderToCanvasRef.current(canvasRef.current, previewScaleRef.current); };
    window.addEventListener('abai-font-ready', redraw);
    const revive = onScreenRevive(({ lost }) => { if (lost) { regionBlend.current?.clear(); setLutRevision(n => n + 1); } redraw(); });
    return () => { window.removeEventListener('abai-font-ready', redraw); revive(); };
  }, []);
  /* 12/20 創意拼圖手勢中照片改由網頁同一層畫（見 utils/nativeCollageLayer.ts setWebMotion）：手指在畫面上真的移動
     （含捏合、拖照片、拖底圖、拖物件）時網頁不挖洞、照片跟框線圖案一起畫，全部手指放開等原生靜下來再交回原生。
     localStorage abaiWebMotion='0' 可關回原本做法。
     12/21 實機（9f4aaba2）三個修正：
     ① 放大一點（每格手指只動 0.75 點）：以前要單指移動滿 3 點才切換，前幾格捏合照舊挖洞、原生晚一格 → 黑一塊。
        兩指一動就切換並重畫一次不挖洞的整張；單指移動不到 3 點先「軟切換」（之後的重畫都不挖洞，但不多重畫一次），滿 3 點照舊重畫
     ② 快速放大放手後第 183ms：放手立刻挖洞交回，原生卻還在收放手後陸續送的新位置 → 一格對不上。
        放手後網頁繼續自己畫照片，等原生沒有待送／排隊的位置、最新一版已經畫在位置上、連續 3 格都這樣，才挖洞交回（最多等 1.5 秒）
     ③ 軟切換期間網頁根本沒重畫過（只是點一下、手指抖）：放手直接關掉，不多重畫 */
  /* 12/21 第三輪：編輯裡的拼圖（單一畫面模式）也走這條（實機：捏合原生落後 1～3 版、最多差 478 點）。
     單一畫面模式網頁那層平常透明；手勢中改成不透明、底色＋照片網頁自己畫，原生在底下照樣畫單一畫面（見 nativeCollageLayer begin 的 soloWeb） */
  /* 12/21 第十輪：使用者回報「簡易拼圖任何編輯後縮放都很奇怪（連只調無縫也會）、拖滑桿時每張照片會動一下」。
     第三輪把簡易拼圖也拉進手勢中同一層畫：編輯過的照片手勢中改由網頁畫、放手再交回原生，兩種畫法來回換 → 位置／清晰度跳。
     簡易拼圖退回手機 v134 原本做法（手勢中照樣原生畫），創意拼圖不變 */
  const webHoldRef = useRef<(on: boolean) => void>(() => {});
  /** 拖佔比、切換比例中（到原生穩定接回為止）：整張由網頁畫，底下那張原生照片要蓋住（見 veilNative）。兩指縮放不算 */
  const webHeldRef = useRef(false), veilAfterPaint = () => { if (!simple) veilNative(webHeldRef.current && ovSideRef.current === 'web'); };
  const nativeOwnsPinchRef = useRef(nativeOwnsPinch); nativeOwnsPinchRef.current = nativeOwnsPinch;
  useEffect(() => {
    if (simple) return;
    const g = globalThis as any;
    const ptrs = new Map<number, { x: number; y: number }>();
    let on = false, hard = false, wm0 = 0, settleRaf = 0, upAt = 0, calm = 0;
    /** 不是手指在畫面上、但整張拼圖每一格都在變（拖佔比）：一樣同一層畫，直到放開 */
    let held = false;
    const allowed = () => { try { return localStorage.getItem('abaiWebMotion') !== '0'; } catch { return true; } };
    const stage = () => canvasRef.current?.closest('[data-creative-stage]') as HTMLElement | null;
    const wmCount = () => +(g.__abaiLayerState?.webMotion ?? 0);
    const stopSettle = () => { if (settleRaf) cancelAnimationFrame(settleRaf); settleRaf = 0; };
    const handBack = (forced: boolean) => {
      stopSettle(); const drew = wmCount() > wm0; on = false; hard = false; webHeldRef.current = false; setWebMotion(false);
      /* 測試用：放手到交回原生多久、是不是等到逾時才強迫交回 */
      if (upAt) { (g.__abaiWmHandoff ||= []).push({ ms: Math.round(performance.now() - upAt), forced, drew }); if (g.__abaiWmHandoff.length > 40) g.__abaiWmHandoff.shift(); }
      upAt = 0;
      if (drew) regionPaintRef.current?.();
    };
    const settle = () => {
      settleRaf = requestAnimationFrame(() => {
        settleRaf = 0;
        if (ptrs.size || held || !on) return;   // 又按下去了：等下一次全部放開
        const L = nativeLayerRef.current;
        const busy = !!viewPinchRef.current || !!pendingViewRef.current || !!pinchIdleRef.current || performance.now() < wheelUntilRef.current || !(L?.quiet() ?? true);
        calm = busy ? 0 : calm + 1;
        if (calm >= 3) { handBack(false); return; }
        if (performance.now() - upAt > 1500) { handBack(true); return; }
        settle();
      });
    };
    const down = (e: PointerEvent) => { const s = stage(); if (s && e.target instanceof Node && s.contains(e.target)) { ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); stopSettle(); if (!held && webHeldRef.current) { webHeldRef.current = false; veilNative(false); } } };
    const move = (e: PointerEvent) => {
      const p = ptrs.get(e.pointerId); if (!p) return;
      if (!downMovedRef.current && ptrs.size === 1 && Math.hypot(e.clientX - p.x, e.clientY - p.y) >= 3) { downMovedRef.current = true; if (paintSeqRef.current !== overlayAckRef.current) overlayPaintedRef.current(); }
      if (hard || !allowed()) return;
      /* 整張由原生畫：手勢中也是同一張，不用換成網頁畫照片。
         12/28 使用者錄影：剛改完東西（原生手上的上層圖還沒換新）就兩指縮放，是網頁帶著縮、照片由原生在後面追 → 圖案跟照片分離。
         這種時候整張改由網頁同一層畫，縮放只動這一層 → 不可能分離 */
      if (creativeSoloRef.current && !(ptrs.size >= 2 && viewPinchRef.current && pinchIsSceneRef.current() && !nativeHiddenRef.current && !nativeOwnsPinchRef.current())) return;
      if (!nativeLayerRef.current?.active || activeTabRef.current === 'motion') return;
      /* 單一畫面模式：只有兩指捏合才換同一層畫（單指拖照片原生本來就跟得上，網頁每格重畫整張反而多花時間）；有光學／整體特效照舊原生畫（網頁畫太慢） */
      if (soloViewRef.current && (!soloWmOkRef.current || ptrs.size < 2)) return;
      const d = Math.hypot(e.clientX - p.x, e.clientY - p.y); if (!(d > 0)) return;
      if (!on) { on = true; wm0 = wmCount(); setWebMotion(true); }
      if (ptrs.size >= 2 || d >= 3) { hard = true; regionPaintRef.current?.(); }
    };
    const up = (e: PointerEvent) => {
      if (!ptrs.delete(e.pointerId) || ptrs.size || held || !on) return;
      /* 軟切換、網頁也沒自己畫過照片：沒有東西要交回 */
      if (!hard && wmCount() === wm0) { on = false; setWebMotion(false); return; }
      upAt = performance.now(); calm = 0; stopSettle(); settle();
    };
    webHoldRef.current = want => {
      if (want === held) return;
      if (want) {
        if (!allowed() || !nativeLayerRef.current?.active || activeTabRef.current === 'motion') return;
        held = true; webHeldRef.current = true; hard = true; stopSettle(); if (!on) { on = true; wm0 = wmCount(); setWebMotion(true); }
      } else { held = false; if (!on || ptrs.size) return; upAt = performance.now(); calm = 0; stopSettle(); settle(); }
    };
    window.addEventListener('pointerdown', down, true); window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', up, true);
    return () => { window.removeEventListener('pointerdown', down, true); window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', up, true); stopSettle(); if (on) setWebMotion(false); };
  }, [simple]);
  regionPaintRef.current=()=>{
    if(imageExportInProgress.current)return;
    if(canvasRef.current){lastPatternPaintRef.current=null;renderToCanvasRef.current(canvasRef.current,previewScaleRef.current);if(webHeldRef.current)veilAfterPaint();}
    if(import.meta.env.DEV&&stageRef.current)stageRef.current.dataset.photoTransforms=JSON.stringify(photoRegionRef.current?.photos.map(p=>({src:p.src,zoom:p.zoom||1,x:p.offsetX||0,y:p.offsetY||0})));
  };
  renderToCanvasRef.current = renderToCanvas; renderSceneRef.current = renderScene;
  /** 分塊存檔畫一塊：成品座標的 win 那一塊畫進 c（c 會被設成 win 的大小）。跟整張存走同一條 renderToCanvas */
  const renderTileRef = useRef((c: HTMLCanvasElement, scale: number, win: { x: number; y: number; w: number; h: number }) => {
    const prior = hideChromeRef.current;
    try { sceneTileWindow.current = win; hideChromeRef.current = true; renderToCanvasRef.current(c, scale); }
    finally { sceneTileWindow.current = null; hideChromeRef.current = prior; lastPatternPaintRef.current = null; }
  });
  /* 開發模式專用的探針（正式版沒有）：原生比對測試拿「CollageTool 自己存檔畫的那張」跟「作品狀態」，
     驗證 utils/collageSceneEnv＋renderCollageScene 畫出來逐像素相同（tests/native-parity/scene/） */
  if (import.meta.env.DEV) (window as any).__abaiCreativeProbe = {
    render: (scale: number) => { const cv = document.createElement('canvas'); renderToCanvas(cv, scale, false); return cv; },
    renderTile: (scale: number, win: { x: number; y: number; w: number; h: number }) => { const cv = document.createElement('canvas'); renderTileRef.current(cv, scale, win); return cv; },
    /* 測試用：畫布座標這一點上面是哪顆圖案、哪個物件（tests/native-parity/scene/hold.cjs） */
    hit: (x: number, y: number) => ({ hole: holesRef.current.find(h => checkHitHole(x, y, h, imageState?.globalScale || 1, getLayoutOffsets(), 'image'))?.id, obj: (objectAt(x, y, false) || objectAt(x, y, true)) as any }),
    /* 測試用：把底圖換成一個影片元件（影片原生合成的比對：每一格的畫面用 setVideoFrameOverride 餵） */
    setBaseImg: (el: any) => setImageState((st: any) => st ? { ...st, img: el } : st),
    /* 測試用：切換比例的動畫拆成的那些圖層（tests/native-parity/scene/ratio.cjs） */
    ratioPlan: (target: CanvasRatio) => { const plan = planRatioTo(target, true); return typeof plan === 'string' ? plan : { plan, sheet: packRatio(plan.sprites, (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }, get2dWide) }; }, setRatio: (r: CanvasRatio) => flushSync(() => setCanvasRatio(r)),
    /* 測試用：改照片區的設定（例如打開無縫），比對各種作品 */
    patchRegion: (patch: any) => setPhotoRegion((r: any) => r ? { ...r, ...patch } : r), setMaskPhoto: (img: HTMLImageElement) => setMaskImageState({ img, src: img.src }),
    state: () => ({ ...envSrcRef.current, holes, objects: objectsRef.current, imageState }),
    decodedRegionPhotos: decodedRegionPhotos.current,
    fxCanvasOf,
    /* 測試用：整張由原生畫的比對（tests/native-parity/scene/solo.cjs）—— 重畫主畫面、拿主畫布、問原生層狀態 */
    /* 測試用：選中的物件交給原生的三層（tests/webkit/object-lift.sh） */
    lift: { paint: liftPaint, varies: (id: string) => liftVaries(objectsRef.current.find(z => z.id === id)), block: (id: string) => liftBlock(objectsRef.current.find(z => z.id === id), objectsRef.current, isBackdropMask, isVideoEl), pinch: (id: string, k: number, rot: number) => pinchResult(objectsRef.current.find(z => z.id === id), k, rot, z => plainTextBox(z, true)), put: (list: any[]) => { objectsRef.current = list; }, below: (id: string) => { const want: LiftPart = { id, part: 'prefix' }; liftPartRef.current = want; try { regionPaintRef.current?.(); } finally { liftPartRef.current = null; } return want.ok ? backdropPrefix.current?.canvas : null; } },
    paint: () => regionPaintRef.current?.(), canvas: () => canvasRef.current, layer: () => nativeLayerRef.current, previewScale: () => previewScaleRef.current, nativePath: nativeCellPath, offsets: () => getLayoutOffsets(), fitBase: () => { const o = getLayoutOffsets(); if (o) flushSync(() => setImageTransform((t: any) => clampBaseTransform(t, o))); },
    /* QA：用原生畫面打開「現在這份作品」（跟草稿存的內容一樣：作品設定＋圖案＋物件，不含照片元素） */
    openNative: () => import('../utils/nativeCollageOpen').then(m => m.openDraftInNative({ ...envSrcRef.current, __completeDraft: 1, holes, objects: objectsRef.current.map(({ img, ...rest }: any) => rest) }, photoUrlRef.current)),
  };
  const regionShadersPrimed=useRef(false),regionPrimedIds=useRef(new Set<string>());
  const PRIME_LONG=256;
  useEffect(()=>{
    /* 等使用者真的進到編輯頁的特效才預熱：一進創意拼圖就預熱的話，進來那一刻記憶體多出一大截、主畫面卡好幾下，
       而只想排版、加圖案的人根本用不到。進編輯頁時那份場景本來就會備好，預熱只多跑幾次小圖的特效。 */
    /* 這六種都是「特效」：打開特效那一頁才預熱。只調濾鏡、調節的時候不會有背景工作跟滑桿搶顯示卡 */
    if(activeTab!=='objedit'||adjustSub!=='effect')return;
    if(!imageState||!photoRegion?.photos.length||regionShadersPrimed.current)return;
    if(isLargeNativePhotoRegion())return;
    let cancelled=false;
    void(async()=>{
      // 等實際的導入幾何和來源，不是固定的閒置時間。第一次 render 時畫布可能還是零大小的佔位
      for(let i=0;i<60;i++){
        await new Promise<void>(r=>requestAnimationFrame(()=>r()));
        if(cancelled)return;
        const cv=canvasRef.current,p=photoRegionRef.current?.photos[0];
        if(cv&&cv.width>32&&cv.height>32&&previewScaleRef.current>0&&latestImageTransform.current.w>0&&latestImageTransform.current.h>0&&p&&decodedRegionPhotos.current.has(p.src))break;
      }
      // 下載 lowfi LUT 不能卡住其他光學著色器的預檢；LUT 好了它自己的回呼會重畫一次
      void warmLowfiLut().catch(()=>{});
      await awaitPhotoIdle();
      const cv=canvasRef.current,p=photoRegionRef.current?.photos[0];
      if(cancelled||imageExportInProgress.current||!cv||cv.width<=32||!p||hasPhotoFx(p.fx)||activePointers.current.size)return;
      // 導入時就拍下沒變的場景覆蓋範圍，不要拖到第一次點特效。這時沒有套任何特效，看到的結果不變
      try{
        regionPreflight.current=true;renderToCanvasRef.current(canvasRef.current,previewScaleRef.current);
        const ready=regionSpatial.current,source=decodedRegionPhotos.current.get(p.src);
        regionPreflight.current=false;
        if(ready&&source&&!ready.shown){
          const w=source.naturalWidth||source.width,h=source.naturalHeight||source.height;
          const transform=latestImageTransform.current;
          /* 預熱只是讓顯示卡先把各特效的程式編譯好（第一次點特效才不會頓一下），跟圖多大無關：
             用長邊 PRIME_LONG 的小圖跑就夠了。不用預覽的實際大小跑六種特效，
             一進來就多佔約 90MB 的畫布記憶體、主畫面卡住將近 2 秒 —— iPhone 上一進創意拼圖就閃退的主因之一。
             真的點特效時才依實際大小配置（配置很快，慢的是編譯，那已經做好了）。 */
          const cap=regionEffectCapacity(p,0,w,h,Math.max(Math.abs(transform.w),Math.abs(transform.h))*previewScaleRef.current),k=Math.min(1,cap/Math.max(w,h),PRIME_LONG/Math.max(w,h));
          for(const id of ['soft','fringeIntensity','leakOpacity','fxMosaic','fxLowfi','fxExposureSpill']){
            // 做過的就不再做（中途離開編輯頁再回來，從還沒做的那一個接著做）
            if(regionPrimedIds.current.has(id))continue;
            await awaitPhotoIdle();if(cancelled||imageExportInProgress.current)return;
            const primed=applyPhotoFx(source,Math.max(1,Math.round(w*k)),Math.max(1,Math.round(h*k)),{...FX_PARAM_DEFAULTS,[id]:100},{cacheSource:true,gpuSurface:true,out:ready.input,scene:ready.scene});
            // WebKit 可能把真正的貼圖和著色器工作延到顯示時才做。只在導入時的預檢等它完成，互動的畫格絕不等
            if(primed instanceof HTMLCanvasElement&&primed!==ready.input)(primed.getContext('webgl2')||primed.getContext('webgl'))?.finish();
            regionPrimedIds.current.add(id);
          }
          regionShadersPrimed.current=true;
        }
      }
      finally{regionPreflight.current=false;}
    })();
    return()=>{cancelled=true;};
  },[imageState,photoRegion?.photos[0]?.src,activeTab,adjustSub]);
  useEffect(()=>{
    if(!import.meta.env.DEV)return;
    const reference=(event:Event)=>{const detail=(event as CustomEvent).detail;if(detail?.canvas instanceof HTMLCanvasElement)renderToCanvasRef.current(detail.canvas,previewScaleRef.current,!detail.export);};
    document.addEventListener('abai:qa-preview-reference',reference);
    return()=>document.removeEventListener('abai:qa-preview-reference',reference);
  },[]);
  /* 把拼圖放到鏡頭的位置。一張圖模式：版面永遠是 1 倍大，縮放只寫一個矩陣（以中心為準；transform-origin 固定左上角，
     進出動畫頁的過場也用左上角）。以前放手後把版面改成放大後的尺寸，瀏覽器會照新尺寸重新對齊像素 → 整張圖移 1～2 個像素 */
  /* 12/24 實機查到（使用者：放手時上面的貼圖、文字好像動一下）：畫布在第 442.03 個像素時，網頁顯示的那張比原生顯示的高 1 個像素。
     外面那層容器有 transform，WebKit 會把它停的位置直接取整、零頭丟掉；排版又只能切到 1/64 點，三倍螢幕的 1/3 點永遠對不準。
     → 容器和畫布框都停在「整數點」（最多移半點，看不出來）。nudgeRef＝畫布框離正中央多少；縮放以正中央為準，這一點位移也要跟著放大 */
  const nudgeRef = useRef({ x: 0, y: 0 });
  const alignFrame = (): boolean => {
    const s = stageRef.current, fr = motionFrameRef.current, wrap = fr?.parentElement; if (!s || !fr || !wrap) return false;
    const q = (v: number) => Math.round(v * 64) / 64, off = (v: number) => Math.round(v) - v;
    let S = s.getBoundingClientRect(); if (!(S.width > 0) || Math.abs(S.width - s.offsetWidth) > .6) return false;   // 整頁正在縮放的過場中：量到的不是排版位置
    const mx = parseFloat(s.style.marginLeft) || 0, my = parseFloat(s.style.marginTop) || 0, sx = off(q(S.left) - mx), sy = off(q(S.top) - my);
    if (sx !== mx || sy !== my) {
      let still = true; for (let e = s.parentElement; e && still; e = e.parentElement) { const t = getComputedStyle(e).transform; still = t === 'none' || new DOMMatrixReadOnly(t).isIdentity; }
      if (still) { s.style.marginLeft = `${sx}px`; s.style.marginRight = `${-sx}px`; s.style.marginTop = `${sy}px`; s.style.marginBottom = `${-sy}px`; S = s.getBoundingClientRect(); }
    }
    const W = new DOMMatrixReadOnly(getComputedStyle(wrap).transform), F = new DOMMatrixReadOnly(getComputedStyle(fr).transform), r = fr.getBoundingClientRect(), o = nudgeRef.current;
    if (!(r.width > 0) || Math.abs(r.width - fr.offsetWidth * F.a) > 1) return false;
    const nx = off(q(r.left - S.left - W.e - F.e) - o.x), ny = off(q(r.top - S.top - W.f - F.f) - o.y);
    if (nx === o.x && ny === o.y) return false;
    nudgeRef.current = { x: nx, y: ny }; fr.style.left = `${nx}px`; fr.style.top = `${ny}px`;
    return true;
  };
  const frameMatrix = (k: number) => { const n = nudgeRef.current;
    return baseCss && Math.abs(k - 1) > 1e-6 ? (n.x || n.y ? `translate(${n.x * (k - 1)}px, ${n.y * (k - 1)}px) ` : '') + `translate(${baseCss.w * (1 - k) / 2}px, ${baseCss.h * (1 - k) / 2}px) scale(${k})` : ''; };
  /** 選取框那層：位置、大小都用排版（不經過任何縮放、位移矩陣）。WebKit 實測：外面只要有一層小數的位移矩陣，框線就會被兩個像素平分、變糊。
      live＝縮放途中：虛線長度、像素對齊同一格就跟上 */
  const chromeBox = (w: number, h: number, tx: number, ty: number) => { const n = nudgeRef.current, m = baseCss && fitDensity() ? w / baseCss.w : 1;
    return { width: `${w}px`, height: `${h}px`, left: `calc(50% + ${tx + n.x * m - w / 2}px)`, top: `calc(50% + ${ty + n.y * m - h / 2}px)` }; };
  const sizeChrome = (w: number, h: number, tx: number, ty: number, live = false) => {
    const c = chromeRef.current; if (!c) return;
    Object.assign(c.style, chromeBox(w, h, tx, ty));
    if (live) refitFrames(c);
  };
  const placeFrame = (v: { k: number; tx: number; ty: number }, live = false) => {
    const fr = motionFrameRef.current; if (!fr || !baseCss) return;
    const fit = fitDensity(), k = fit ? 1 : v.k;
    fr.style.width = `${baseCss.w * k}px`; fr.style.height = `${baseCss.h * k}px`;
    if (fit && !motionFrameAnimationRef.current) { fr.style.transformOrigin = 'top left'; fr.style.transform = frameMatrix(v.k); }
    if (fr.parentElement) fr.parentElement.style.transform = `translate(${v.tx}px, ${v.ty}px)`;
    sizeChrome(baseCss.w * v.k, baseCss.h * v.k, v.tx, v.ty, live);
  };
  // 縮放的每一格只更新場景幾何和完整密度的畫布，放開手指才把最後的視角交給 React；畫布手勢進行時，
  // 工具面板不需要每秒重建 60 次
  liveViewPaintRef.current = baseCss && imageState ? (next, precise = false) => {
    const frame=motionFrameRef.current, canvas=canvasRef.current;
    if(!frame || !canvas)return;
    const pt0=performance.now();
    try{
    const parent=frame.parentElement;
    if(parent){parent.style.transition='none';parent.style.transform=`translate(${next.tx}px, ${next.ty}px)`;}
    frame.style.transition='none';
    /* 12/8 重新設計（場景／鏡頭分開）：原生照片層開著時，捏合中只動「鏡頭」—— 網頁那層（邊框、文字、挖好的洞）用 CSS 等比縮放，
       不重排版、不重畫；照片由原生從原圖（金字塔）畫，一樣清楚。手停 90ms 或放手才照新倍率正式重畫一次。
       跟上次正式畫的倍率差超過 1.4 倍就先正式重畫一次（網頁那層的線條不會放到看得出糊）。測試開關 abaiPinchCamera = '0' 關掉 */
    const L=nativeLayerRef.current;
    (globalThis as any).__abaiViewMoving=viewMoving;
    /* 12/9 使用者回報：網頁畫法捏合會卡（原生模式早就只動鏡頭）。網頁畫法也一樣只動 CSS 鏡頭，停手／放手才正式重畫 */
    if(fitDensity()){
      /* 12/22 第二十輪：一張圖模式不分原生、網頁畫。畫布一定是整張、固定 1 倍清晰度，縮放只寫一個矩陣（見 placeFrame）：
         不重排版、不重畫，按著和放手是同一個狀態 → 清晰度、位置都不可能不一樣 */
      const w=(canvas as any).__abaiWin as {x:number;y:number;w:number;h:number;tW:number;tH:number}|undefined;
      if(w&&(w.x>0||w.y>0||w.w<w.tW-1||w.h<w.tH-1)){   // 剛從「只畫看得到那一塊」的舊模式換過來：先補畫整張
        previewScaleRef.current=fitScale(baseCss.w,collageSizeOf(layout,imageState.baseW,imageState.baseH,maskScale,canvasRatio).w,1);
        lastPatternPaintRef.current=null;renderToCanvasRef.current(canvas,previewScaleRef.current);
      }
      placeFrame(next,true);pinchCamRef.current={k:1};L?.track();
      const g=globalThis as any;if(g.__abaiPinchQA){g.__abaiPinchCam=(g.__abaiPinchCam||0)+1;g.__abaiPinchMinDensity=Math.min(g.__abaiPinchMinDensity??9,1);}
      if(Array.isArray(g.__abaiPaintLog)){g.__abaiPaintLog.push(`${Math.round(performance.now())}鏡k${next.k.toFixed(2)}`);if(g.__abaiPaintLog.length>80)g.__abaiPaintLog.shift();}
      return;
    }
    let camOk=!precise&&!!L?.active&&!motionOn;   // 舊模式（測試開關）的網頁畫法不用 CSS 鏡頭：放大後畫布只畫看得到的一塊，縮小會露出沒畫的地方
    try{if(localStorage.getItem('abaiPinchCamera')==='0')camOk=false;}catch{/* 無痕 */}
    /* 12/21 實機（9f4aaba2 快速縮小 84ms、快速縮回 66ms）：手勢中網頁同一層畫照片時，畫布若只畫了看得到的那一塊（放大後的局部畫布），
       用 CSS 鏡頭縮小／邊捏邊移就會露出沒畫到的外圈，底下慢幾版的原生照片從那裡露出來。
       手勢中同一層畫照片時：畫布只要不是整張，這一格就先整張重畫（之後整段都只動鏡頭，外圈一定有畫）。
       「有沒有畫滿」看場景真的畫到的範圍（__abaiWin），不看畫布元素大小（元素含暫存容量，會比畫到的大） */
    const wmPinch=isWebMotion()&&!!viewPinchRef.current;
    const drawnWin=(canvas as any).__abaiWin as {x:number;y:number;w:number;h:number;tW:number;tH:number}|undefined;
    const windowedNow=!!drawnWin&&(drawnWin.x>0||drawnWin.y>0||drawnWin.w<drawnWin.tW-1||drawnWin.h<drawnWin.tH-1);
    if(wmPinch&&windowedNow){camOk=false;const g=globalThis as any;if(g.__abaiPinchQA)g.__abaiWmFullFirst=(g.__abaiWmFullFirst||0)+1;}
    /* 12/9 逐格錄影：手勢第一格以前沒有「鏡頭基準」→ 網頁整張重畫、洞立刻移動，原生晚一格 → 閃黑一格。
       第一格就以「現在畫布正式畫的倍率」當基準，一開始就只動鏡頭 */
    if(camOk&&!pinchCamRef.current){const fw=parseFloat(frame.style.width);const k0=fw>0?fw/baseCss.w:viewTRef.current.k;if(k0>0)pinchCamRef.current={k:k0};}
    const base=pinchCamRef.current, ratio=base?next.k/base.k:0;
    /* 12/8 晚：不再固定「差 1.4 倍就重畫」。網頁那層本來就照 SUPERSAMPLE（1.8 倍）超取樣畫，
       只有「CSS 放大後每個螢幕裝置像素分不到一個畫布像素」而且「重畫真的會更細」（還沒到 maxPreviewScale 上限）才重畫；
       縮小永遠更細，不用重畫。這樣 1→3 倍的捏合從 3 次網頁重畫降到 0～1 次（每次重畫＋改尺寸約 20ms，就是 p90 掉格的來源）。
       手停 90ms 照舊正式重畫回 1.8 倍超取樣。 */
    let density=0;
    if(base){const cs0=collageSizeOf(layout,imageState.baseW,imageState.baseH,maskScale,canvasRatio),dpr0=Math.min(3,window.devicePixelRatio||1);
      density=previewScaleRef.current*cs0.w/Math.max(1,baseCss.w*next.k*dpr0);
      if(previewScaleRef.current>=maxPreviewScale()-1e-3)density=Math.max(density,1);}
    /* 12/21 實機（2d9952ec 快速放大第 158ms）：手勢中網頁同一層畫照片時，放大到一半照新倍率重畫成「只畫看得到的那一塊」，
       那塊跟鏡頭差一格 → 畫面邊緣露出一條底下還沒跟上的原生照片。手勢中改成：照片最多畫到 2 倍清楚度的整張拼圖（不再切塊），
       超過 2 倍不在手勢中變清楚，放手後照舊正式重畫成最清楚 */
    if(wmPinch&&next.k>2)density=Math.max(density,1);
    /* 12/14 使用者回報「創意拼圖放大縮小很奇怪」，實機逐格（creativePinchFilm 縮到 1 倍以下 233～266ms）：
       放大後網頁畫布只畫看得到的那一塊（position:absolute 局部畫布），縮小時只動鏡頭 → 外圈沒畫過：
       網頁那層（色塊、貼圖）缺一截、底下照片露出來（以前原生照片裁在畫布那塊，變成四周一圈黑）。
       局部畫布＋縮小就照新倍率正式重畫，外圈一定畫到 */
    let partialDrawn=false;
    if(canvas.style.position==='absolute'&&ratio<1-1e-4){const cr=canvas.getBoundingClientRect(),fr=frame.getBoundingClientRect();
      partialDrawn=windowedNow||cr.left>fr.left+1||cr.top>fr.top+1||cr.right<fr.right-1||cr.bottom<fr.bottom-1;}
    /* 12/14 實機逐格（快速放大第一格）：一步放大太多（密度不夠）就走正式重畫 → 網頁先變大、原生晚一格才收到 → 照片還在 1 倍、四周黑。
       改成：這一格先動鏡頭（跟原生同一格），下一格再照同一個倍率正式重畫變清楚（位置不變，只是變清楚，兩層不會錯開） */
    const camThenSharpen=camOk&&!!base&&ratio>1&&density<1&&!!viewPinchRef.current;
    const camPath=!!(camOk&&base&&(camThenSharpen||(ratio<=1?ratio>1/3&&!(partialDrawn&&ratio<1-1e-4):density>=1)));
    /* 12/21 第三輪：測試用時間線（每次捏合更新走「只動鏡頭」還是「整張重畫」、當時同一層畫、畫布是不是局部），查單格閃一下用 */
    {const g=globalThis as any;if(Array.isArray(g.__abaiPaintLog)){g.__abaiPaintLog.push(`${Math.round(performance.now())}${camPath?'鏡':'畫'}${wmPinch?'M':''}${windowedNow?'局':''}k${next.k.toFixed(2)}`);if(g.__abaiPaintLog.length>80)g.__abaiPaintLog.shift();}}
        if(camPath){
      if (camThenSharpen) {
        const pinch = viewPinchRef.current;
        requestAnimationFrame(() => {
          // A newer full paint or gesture supersedes this request. Consume a
          // pending zoom once, instead of painting it again in its own RAF.
          if (!pinch || viewPinchRef.current !== pinch || pinchCamRef.current !== base) return;
          const pending = pendingViewRef.current;
          if (pending) flushView(false, pending.k > base.k);
          else liveViewPaintRef.current?.(viewTRef.current, true);
        });
      }
      /* 測試用：最低清晰度只算「會停在畫面上」的格子。camThenSharpen 那一格本來就是下一格立刻重畫變清楚（12/14 設計），另外記次數 */
      {const g=globalThis as any;if(g.__abaiPinchQA){if(camThenSharpen)g.__abaiPinchSharpenNext=(g.__abaiPinchSharpenNext||0)+1;else if(!(wmPinch&&next.k>2))g.__abaiPinchMinDensity=Math.min(g.__abaiPinchMinDensity??9,density);else g.__abaiPinchCapped=(g.__abaiPinchCapped||0)+1;}}
      frame.style.transformOrigin='50% 50%';frame.style.transform=Math.abs(ratio-1)<1e-4?'':`scale(${ratio})`;
      L?.track();
      if(pinchIdleRef.current)clearTimeout(pinchIdleRef.current);
      pinchIdleRef.current=window.setTimeout(()=>{pinchIdleRef.current=0;if(viewPinchRef.current||performance.now()<wheelUntilRef.current){const g=globalThis as any;if(g.__abaiPinchQA!==undefined)g.__abaiPinchIdle=(g.__abaiPinchIdle||0)+1;liveViewPaintRef.current?.(viewTRef.current,true);}},90);
      const g=globalThis as any;if(g.__abaiPinchQA)g.__abaiPinchCam=(g.__abaiPinchCam||0)+1;
      return;
    }
    if(pinchIdleRef.current){clearTimeout(pinchIdleRef.current);pinchIdleRef.current=0;}
    frame.style.transform='';frame.style.transformOrigin='top left';
    {const fl=(globalThis as any).__abaiFilmLog;if(fl)fl.push({t:performance.now(),sig:`cam${+camOk} base${+!!base} r${ratio.toFixed(2)} d${density.toFixed(2)} part${+partialDrawn} pin${+!!viewPinchRef.current}`,ev:'full'});}
    pinchCamRef.current=L?.active?{k:next.k}:null;
    frame.style.width=`${baseCss.w*next.k}px`;frame.style.height=`${baseCss.h*next.k}px`;
    const cs=collageSizeOf(layout,imageState.baseW,imageState.baseH,maskScale,canvasRatio);
    /* 12/14 實機時間線（快速縮小）：每格都正式重畫的話，網頁那層先換、原生晚 1～2 格才收到新位置 → 幾乎每格都對不上。
       改成：從「只畫看得到那一塊」開始縮小時，只重畫一次「整張拼圖」（用 1 倍的解析度，記憶體小），之後整段縮小都只動鏡頭（跟原生同一格） */
    const fullOnce=partialDrawn||wmPinch;
    const scale=fitScale(baseCss.w,cs.w,fullOnce?Math.min(next.k,wmPinch?2:1):next.k);
    previewScaleRef.current=scale;
    lastPatternPaintRef.current=null;
    /* 12/15 re79：套柔光後捏合中這一次正式重畫卡 450ms，原因要量出來：記這次重畫總時間、特效套了幾次／多久／多少像素、原生工作複本重做幾次、畫布大小 */
    const fl0=(globalThis as any).__abaiFilmLog as {t:number;sig:string;ev:string}[]|undefined, prof=fl0?((globalThis as any).__abaiFxProf={n:0,ms:0,px:0}):null, ws0=(globalThis as any).__abaiLayerState?.workSent??0, ft0=performance.now();
    try{
    if(fullOnce){const was=forceFullPreviewRef.current;forceFullPreviewRef.current=true;try{renderToCanvasRef.current(canvas,scale);}finally{forceFullPreviewRef.current=was;}}
    else renderToCanvasRef.current(canvas,scale);
    }finally{if(fl0&&prof){(globalThis as any).__abaiFxProf=undefined;fl0.push({t:performance.now(),ev:'fullDone',sig:`${Math.round(performance.now()-ft0)}ms fx${prof.n}/${Math.round(prof.ms)}ms/${(prof.px/1e6).toFixed(1)}MP work${((globalThis as any).__abaiLayerState?.workSent??0)-ws0} ${canvas.width}x${canvas.height}`});}}
    /* 12/8 專業測試：捏合每格的網頁時間（含改版面尺寸、強迫排版一次量出來） */
    }finally{const g=globalThis as any;if(g.__abaiPinchQA){void frame.offsetWidth;(g.__abaiPinchPaint||=[]).push(performance.now()-pt0);}}
  } : null;
  useLayoutEffect(()=>{
    /* 捏合結束（或倍率正式改了）：拿掉鏡頭那層 CSS 縮放，照新尺寸正式重畫 */
    if(pinchIdleRef.current){clearTimeout(pinchIdleRef.current);pinchIdleRef.current=0;}
    pinchCamRef.current=null;
    /* 12/12 深夜：進出動畫頁的縮放過場（motionFrameAnimationRef）也是寫在這個 transform 上；
       切到面板高度不同的分頁（例如版面）時預覽尺寸會變、這裡會跑，以前一把清掉 → 那一格跳到終點、下一格又接回過場（閃一下）。過場中不清 */
    if(motionFrameRef.current?.style.transform&&!motionFrameAnimationRef.current&&(motionUiOn||!fitDensity())){motionFrameRef.current.style.transform='';motionFrameRef.current.style.transformOrigin='top left';}
    if(!imageState || !baseCss || motionLockRef.current || !canvasRef.current) return;
    /* 12/11 使用者偵錯紀錄：1 倍時還往內捏，捏合中直接改過外框尺寸（停在 1.23 倍）；放手倍率仍是 1，React 認為尺寸沒變不會寫回 →
       外框留在 1.23 倍，照片突然變大。正式重畫時直接把外框尺寸、位移寫成現在的倍率 */
    if(!motionUiOn)placeFrame(viewT);
    if(!motionFrameAnimationRef.current&&(viewT.k===1||fitDensity())&&alignFrame()&&!motionUiOn)placeFrame(viewT);
    const cs=collageSizeOf(layout,imageState.baseW,imageState.baseH,maskScale,canvasRatio);
    const scale=fitScale(baseCss.w,cs.w,fitDensity()?1:viewT.k);
    /* 12/21 第十八輪：一張圖模式下放大縮小只有鏡頭在動，網頁那層的內容和解析度都沒變 → 不重畫
       （以前每次放手都整張重畫一次：上層要再換一次手、再交一次圖給原生）。只把新的鏡頭告訴原生 */
    const drawn=camDrawnRef.current,cvNow=canvasRef.current,wn=(cvNow as any).__abaiWin as {x:number;y:number;w:number;h:number;tW:number;tH:number}|undefined;
    if(fitDensity()&&drawn&&drawn.baseCss===baseCss&&drawn.canvas===cvNow&&Math.abs(drawn.scale-scale)<.001&&Math.abs(previewScaleRef.current-scale)<.001&&!isWebMotion()
      &&!(wn&&(wn.x>0||wn.y>0||wn.w<wn.tW-1||wn.h<wn.tH-1))){
      {const g=globalThis as any;g.__abaiCamOnly=(g.__abaiCamOnly||0)+1;}
      void nativeLayerRef.current?.syncCam();return;
    }
    previewScaleRef.current=scale;
    setPreviewScale(prev=>Math.abs(prev-scale)<.001?prev:scale);
    {const fl=(globalThis as any).__abaiFilmLog;if(fl)fl.push({t:performance.now(),sig:'',ev:'commit'});}
        renderToCanvasRef.current(canvasRef.current,scale);
    syncDrawnRef.current={fn:renderToCanvasRef.current,ps:scale};
    camDrawnRef.current={baseCss,canvas:canvasRef.current,scale};
  },[viewT,baseCss]);
  /* 下面的面板換了高度、但預覽大小沒變（被寬度限制住）：正中央移了 → 重新對到整數點 */
  useLayoutEffect(()=>{
    if(!baseCss||motionFrameAnimationRef.current||viewPinchRef.current||(viewTRef.current.k!==1&&!fitDensity())||!alignFrame())return;
    if(!motionUiOn)placeFrame(viewTRef.current);
    nativeLayerRef.current?.track();
  },[stageSize.w,stageSize.h]);
  useEffect(()=>{
    if(!import.meta.env.DEV) return;
    const check=(event:Event)=>{const previous=animRef.current;try{const time=(event as CustomEvent).detail?.time;if(typeof time==='number')animRef.current=buildAnimRef.current(time);lastPatternPaintRef.current=null;if(canvasRef.current)renderToCanvasRef.current(canvasRef.current,previewScaleRef.current);}finally{animRef.current=previous;}};
    const reference=(event:Event)=>{
      const c=document.createElement('canvas');
      const request=(event as CustomEvent).detail,previous=animRef.current;
      try{
        if(typeof request?.time==='number')animRef.current=buildAnimRef.current(request.time);
        renderToCanvasRef.current(c,drawnScaleRef.current);
        (typeof request==='function'?request:request?.read)?.(c);
      }finally{animRef.current=previous;c.width=c.height=1;}
    };
    window.addEventListener('qa-full-repaint',check);
    window.addEventListener('qa-render-reference',reference);
    return ()=>{window.removeEventListener('qa-full-repaint',check);window.removeEventListener('qa-render-reference',reference);};
  },[]);
  useEffect(() => {
    if (!motionTargetFlashSeq || !imageState || (motionOn && motionPlaying)) return;
    let raf = 0;
    const tick = () => {
      const flash = motionTargetFlashRef.current;
      if (!flash) return;
      if (canvasRef.current) renderToCanvasRef.current(canvasRef.current, motionScaleRef.current);
      if (performance.now() - flash.started < flash.duration) raf = requestAnimationFrame(tick);
      else {
        motionTargetFlashRef.current = null;
        if (canvasRef.current) renderToCanvasRef.current(canvasRef.current, motionScaleRef.current);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [motionTargetFlashSeq, imageState, motionOn, motionPlaying]);
  useEffect(() => {
    if (!motionOn || !motionPlaying || !imageState || videoProg !== null) return;
    let raf = 0;
    let t0 = Math.max(performance.now(), motionTransitionUntilRef.current) - motionClockRef.current * 1000;
    let last = performance.now(), waiting = false;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const now = performance.now();
      if (now < motionTransitionUntilRef.current) { last = now; waiting = true; deferHeavyWork(400); return; }
      if (waiting) { waiting = false; t0 = now - motionClockRef.current * 1000; }   // 過場真的結束的那一刻才開始計時
      /* 有一格畫很久（第一次畫很多顆星芒、要先做貼圖）時，時鐘不跟著跳過去：
         一格最多只往前走 1/30 秒，多出來的時間從起點扣掉。不然進場動畫的時間
         都花在那幾格上，畫面上只看得到頭尾兩格，像沒播出來。 */
      /* 只有真正的卡頓（超過 0.1 秒，例如第一次做貼圖）才把多出來的時間扣掉。
         舊版門檻是 1/30 秒：只要一格稍慢（失焦＋拖滑桿時很常見），時鐘就被壓慢，
         動畫看起來一格一格、而且變慢。 */
      if (now - last > 100) t0 += now - last - 1000 / 30;
      const mix = enterMixRef.current;
      if (mix) { mix.spent += Math.min(34, now - last); motionClockRef.current = 0; t0 = now; if (mix.spent >= 240) dropEnterMix(); }   // 溶接中：動畫停在第 0 秒（混合在 renderScene 畫完那一刻做，誰叫它重畫都一樣）
      last = now;
      /* 動畫播放中，背景的暖機工作（特效著色器編譯等，一支就卡主執行緒幾百毫秒）
         一律延後 —— 不然它會剛好插在進場動畫中間，物件一多就整段卡住。 */
      deferHeavyWork(400);
      try {
        motionClockRef.current = (Math.max(0, now - t0) / 1000) % motionTotalRef.current;
        animRef.current = buildAnimRef.current(motionClockRef.current);
        if (canvasRef.current) renderToCanvasRef.current(canvasRef.current, motionScaleRef.current);
      } catch (err) {
        // 單一格畫壞不該把整個工具帶走 —— 停下來、收回靜態就好
        console.error('動畫這一格畫不出來', err);
        cancelAnimationFrame(raf);
        animRef.current = null;
        setMotionPlaying(false);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  /* 迴圈透過 ref 讀 buildAnim／motionTotal：拖滑桿、移動物件時這兩個每一格都會換新，
     放進依賴的話整個迴圈每一格都被拆掉重建（掉格、時鐘重算），滑桿就一頓一頓的。 */
  }, [motionOn, motionPlaying, motionSeq, imageState, videoProg]);

  /* ── 影片自己的那支迴圈 ──────────────────────────────────────────────
     畫布不會因為影片播到下一格就自己重畫 —— 它只在「React 有東西變了」
     的時候畫。所以只要畫面上有影片，就要有人一格一格推著它。

     幾個刻意的決定：
       ‧ 動畫正在播的時候不開這一支。上面那支本來就每一格都重畫整張，
         兩支一起跑等於同一格畫兩次（實測就是掉一半的格數）。
       ‧ **影格沒有換就一個字都不畫。** 素材是 24／25／30fps，畫布卻照 30fps
         盲目重畫的話，每五格就有一格是完全一樣的畫面 —— 白燒的電。
       ‧ **播放中改用「一個畫布像素對一個裝置像素」。** 靜止畫面用 1.8 倍
         超取樣是為了邊緣的抗鋸齒，那在會動的東西上根本看不出來，
         卻要多付 1.8² ＝ 3.24 倍的像素工。停下來（或本來就沒有影片）
         時立刻補畫一張完整倍率的，所以「看著不動的那一張」是完整的細節。
       ‧ **跟不上的時候讓的是解析度，不是格數。** 這是專業剪輯軟體的做法：
         播放中沒有人在看單一格的銳利度，但只要掉到 20 格以下馬上就覺得卡。
         所以保險絲改成調 quality（播放中的畫布倍率），格數固定守在 30；
         停下來立刻補一張完整倍率的，靜止時的畫質一個像素都沒少。 */
  const allVideos = useCallback(
    () => videosIn([imageState?.img, ...objectsRef.current.map((o: any) => o.img)]),
    [imageState],
  );
  const allVideosRef = useRef(allVideos);
  allVideosRef.current = allVideos;
  /* 相依只認「有哪幾段影片」這件事：拖物件時 objects 每一格都是新陣列，
     但這串字不會變，迴圈就不會被拆掉重建。 */
  const videoRoster = [
    isVideoEl(imageState?.img) ? 'base' : '',
    ...objects.filter((o: any) => isVideoEl(o.img)).map((o: any) => o.id),
  ].filter(Boolean).join('|');

  /* 非動畫頁也必須跟著影片的新影格重畫主畫布。用影片解碼器的
     requestVideoFrameCallback 當時鐘：50fps 素材就是 50 次、30fps 素材就是
     30 次，不把低幀片硬補格，也不再用固定 30fps 閘門砍掉高幀片。這在 iOS
     特別重要，因為 rAF 與影片解碼不是同一個節拍，開頭很容易連續漏兩三格。 */
  useEffect(() => {
    if (!imageState || motionOn || videoProg !== null || !videoRoster) return;
    const vids = allVideosRef.current();
    if (!vids.length) return;
    playVideos(vids);
    let stopped = false;
    let paintRaf = 0;
    let paintQueued = false;
    let fallbackRaf = 0;
    let lastFallbackToken = '';
    const paint = () => {
      paintRaf = 0;
      paintQueued = false;
      if (stopped || document.hidden) return;
      const cv = canvasRef.current;
      if (!cv) return;
      /* 播放時只畫螢幕實際需要的像素；原本的 1.8x 超取樣會把每格成本放大
         3.24 倍，手機第一秒建立快取時尤其明顯。靜止重畫仍走完整倍率。 */
      /* 這裡不寫死 0.55 —— previewScale 永遠 ≥ 1（單位是作品的工作尺寸，不是螢幕），
         所以影片一播放畫布就只剩工作尺寸的 0.55 倍，手機上大約只有螢幕實際像素的一半，
         影片看起來就糊糊的。改成「剛好對上螢幕的裝置像素」：每個螢幕像素都有自己的
         畫布像素（最清楚的程度），只是不做靜止畫面那 1.35 倍的抗鋸齒超取樣。 */
      const liveScale = playScale(), cost = (globalThis as any).__abaiPaintCost as number[] | null | undefined, t0 = cost ? performance.now() : 0;   // cost：專業測試量每次重畫花多久
      try { renderToCanvasRef.current(cv, liveScale); cost?.push(performance.now() - t0); }
      catch (err) { console.error('影片預覽影格畫不出來', err); }
    };
    const queuePaint = () => {
      if (stopped || paintQueued) return;
      paintQueued = true;
      paintRaf = requestAnimationFrame(paint);
    };

    const callbackIds = new Map<HTMLVideoElement, number>();
    const supported = vids.filter(v => typeof (v as any).requestVideoFrameCallback === 'function');
    supported.forEach(v => {
      const next = () => {
        if (stopped) return;
        queuePaint();
        callbackIds.set(v, (v as any).requestVideoFrameCallback(next));
      };
      callbackIds.set(v, (v as any).requestVideoFrameCallback(next));
    });

    /* 舊版 iOS 的保底路徑。只在影片時間真的改變時重畫；不設 30fps 上限。 */
    if (supported.length !== vids.length) {
      const fallback = () => {
        fallbackRaf = requestAnimationFrame(fallback);
        const token = videoTokenOf(allVideosRef.current());
        if (token && token !== lastFallbackToken) {
          lastFallbackToken = token;
          queuePaint();
        }
      };
      fallbackRaf = requestAnimationFrame(fallback);
    }
    /* 先畫一次，避免等待第一個解碼回呼時保留匯入縮圖，看起來像開頭卡住。 */
    queuePaint();
    return () => {
      stopped = true;
      if (paintRaf) cancelAnimationFrame(paintRaf);
      if (fallbackRaf) cancelAnimationFrame(fallbackRaf);
      callbackIds.forEach((id, v) => {
        try { (v as any).cancelVideoFrameCallback?.(id); } catch { /* 已執行 */ }
      });
    };
  }, [imageState, motionOn, videoProg, videoRoster]);

  /* 切到背景就停掉影片：背景分頁照樣在解碼，白吃電也白吃記憶體 */
  useEffect(() => {
    const onVis = () => {
      const list = allVideosRef.current();
      if (document.hidden) pauseVideos(list);
      else playVideos(list);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  /* 刪掉的影片物件：把它的暫存畫布丟掉（每組是兩三 MB，加個十段就有感）。
     這裡**不**收影片本人 —— 上一步會把剛刪掉的那顆原封不動放回來，
     連同 img 指向的那個 <video>；先收掉的話按上一步就會變成一個空框。
     暫存畫布純粹是快取，丟了下一格自己會再開一份，所以丟得很安全。 */
  useEffect(() => () => { for (const id of [...objGpuIdsRef.current]) releaseObjGpu(id); }, []);
  // 取消選取：那張圖的 GPU 管線收掉（成品已經是 2D 了），下次再編輯時重新開
  useEffect(() => {
    for (const id of [...objGpuIdsRef.current]) if (id !== selectedObj) releaseObjGpu(id);
  }, [selectedObj]);
  useEffect(() => {
    const ids = new Set(objects.map((o: any) => o.id));
    for (const [id, snap] of objFxSnapRef.current) if (!ids.has(id.split('@')[0])) { releaseObjGpu(id); snap.width = snap.height = 1; objFxSnapRef.current.delete(id); objFxCache.current.delete(id); }
    vidScratchRef.current.forEach((scratch, id) => {
      // 底圖照片的那幾組由選取／版面自己管；@nodash、@nog 這類跟著本體走
      if (id.startsWith('region-fx-') || ids.has(id.split('@')[0])) return;
      if (!id.includes('@')) releaseObjGpu(id);   // 先收顯示卡那一套再丟畫布，反過來就找不到、永遠收不掉
      vidScratchRef.current.delete(id);
      // 真的被刪掉的物件：明確釋放（上一步要放回來時快取已清，會重新算）
      objFxCache.current.delete(id);fxLiveRef.current.delete(id);
      for (const cv of Object.values(scratch)) if (cv instanceof HTMLCanvasElement) cv.width = cv.height = 1;
    });
  }, [objects]);

  /* 編輯時的影片聲音：只有畫面上真的在用的影片出聲（刪掉的物件、換掉的底在復原紀錄裡留著元件，要靜音；復原回來再出聲） */
  useEffect(() => {
    const inUse = new Set<any>([imageState?.img, ...objects.map(o => o.img)]);
    for (const v of bornVidsRef.current) { const on = inUse.has(v); setPreviewAudioActive(v, on); if (!on) pauseVideos([v]); }   // 沒在用的也不要在背後一直解碼；復原回來時上面那支迴圈會再播
    if (isVideoEl(imageState?.img)) setPreviewAudioActive(imageState!.img as HTMLVideoElement, true);
  }, [objects, imageState]);
  /* 存好那一頁：成品影片自己有聲音，編輯畫面的影片先靜音（不然兩個聲音疊在一起）；回到編輯再打開 */
  useEffect(() => {
    if (saveState !== 'success') return;
    suspendPreviewAudio();
    return () => resumePreviewAudio();
  }, [saveState]);

  /* 離開這個工具時把影片收乾淨（解碼器不收會一直佔著記憶體） */
  useEffect(() => () => {
    /* 收解碼器（el.load()）在主執行緒上是有成本的，而這裡正好落在
       「按了返回、畫面正要切走」那一格。先讓畫面切完再收 —— 影片在
       leaveToHome 那一步就已經暫停了，晚一輪收不會有任何差別。 */
    const list = [...bornVidsRef.current];
    bornVidsRef.current.clear();
    vidScratchRef.current.clear();
    baseVidRef.current = null;
    /* 一次閒置只收一支：好幾支連著收會把主執行緒卡住一段，剛回主頁點工具就會慢 */
    const next = () => { const v = list.shift(); if (v) { releaseVideoEl(v); if (list.length) whenIdle(next); } };
    if (list.length) whenIdle(next);
  }, []);

  /* 分頁被切到背景時停掉：背景分頁的 rAF 會被節流成幾秒一格，
     但畫布記憶體還是佔著，回來時很容易就是「已經被回收」那一頁。 */
  useEffect(() => {
    const onVis = () => { if (document.hidden) setMotionPlaying(false); };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  /* 暫停時要把「停住的那一格」留在畫布上：animRef 還是那一格，
     但因為迴圈停了，任何 React 重繪都得自己重畫一次才對得上。 */
  useEffect(() => {
    if (!motionOn || motionPlaying || !imageState || !canvasRef.current || videoProg !== null) return;
    animRef.current = buildAnim(motionClockRef.current);
    renderToCanvasRef.current(canvasRef.current, motionScaleRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [motionOn, motionPlaying, imageState, videoProg, buildAnim]);

  /* 離開動畫頁要把畫面收回靜態，不然會停在動畫的某一格。
     這裡一定要「自己重畫一次」——setForceRender 只是讓元件重新 render，
     負責畫布的那個 effect 相依的是 renderCanvas 的身分，不會因此重跑，
     所以畫面會原封不動停在最後那一格。

     相依裡**不能**放 renderToCanvas：它的身分只要圖案／物件／任何一個設定
     變過就是新的一份，等於「每動一格滑桿都跑一次這個 effect」——實測拖圖片
     編輯的滑桿時，整張拼圖每一格被畫兩次（量到 31 格畫了 60 次）。
     這裡要的是「離開動畫頁的那一下」，用 ref 拿當下最新的那一支就好。 */
  useEffect(() => {
    if (motionOn || videoProg !== null) return;
    motionClockRef.current = 0;
    animRef.current = null;
    /* 正在過場（動畫收尾、整張移動）：畫面由過場那一段負責，這裡再畫一次會閃一格靜止的樣子 */
    if (canvasRef.current && imageState && !slideRef.current) renderToCanvasRef.current(canvasRef.current, previewScaleRef.current);
    setForceRender(p => p + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [motionOn, videoProg, imageState]);

  /* 播放列跟「隨機圖案」按鈕是同一個高度（見 utils/motionLift）：一起升、一起降。離開動畫頁之後還要留著，降到底才卸載 */
  const [barLinger, setBarLinger] = useState(false);
  const barMounted = activeTab === 'motion' || barLinger;
  const motionLiftRef = useRef<MotionLift>(null as any); motionLiftRef.current ??= new MotionLift();
  const shuffleHold = useCallback((el: HTMLDivElement | null) => motionLiftRef.current.hold('shuffle', el, 0), []);
  const barHold = useCallback((el: HTMLDivElement | null) => motionLiftRef.current.hold('bar', el, LIFT_RISE), []);
  useEffect(() => {
    if (activeTab === 'motion') { setBarLinger(true); return; }
    /* 平常是播放列降到底的那一刻卸載（見 liftMotionBar）；這裡只是保險 */
    const t = window.setTimeout(() => setBarLinger(false), 3600);
    return () => window.clearTimeout(t);
  }, [activeTab === 'motion']);

  /* ── 上一步／下一步：把「其他所有會改變畫面的設定」接上 ──────────
     這裡才有辦法一次拿到全部狀態（動畫那幾個是上面才宣告的）。
     取快照與套回快照都寫在這，前段的歷史邏輯只透過 ref 呼叫。 */
  envSrcRef.current = {
    layout, maskScale, canvasRatio, canvasRatioBeforeFull, photoRegion,
    maskColor, patternType, dotColor, dotSize, dotGap, dotSquash,
    stripeN, stripeDir, stripeA: stripeAPick, stripeB: stripeBPick,
    maskImageState, maskTransform, imageTransform,
    // 底是影片時它自己的濾鏡／特效／構圖（照片的底記在 photoRegion 裡）
    baseVidFx: bvEdit?.fx ?? null, baseVidGeo: bvEdit?.geo ?? null,
    holeType, customText, holeSize, sizeJitter, holeAngle, holeCount, symmetryEnabled,
    glowMode, holeGlow, holeGlowColor, glowIdle, glowAmp, glowSpeed, glowMoImg, glowMoText,
    linkMode, linkColor,
    moShape, moLink, motionHold,
    /* 選取不是作品內容：不記進復原紀錄（不然選一下東西也算一步，按復原
       會先倒回「選了什麼」，看起來像沒反應或亂跳）。跟 Figma／Procreate 一樣，
       復原只改內容，選取維持現狀；被復原掉的物件才會自動取消選取。 */
  };
  applyEnvRef.current = (e: any) => {
    if (!e) return;
    (setRegionAll(false),setSelectedRegionPhoto(null));regionTouches.current.clear();regionGesture.current=null;cancelRegionHold();
    if (e.photoRegion && e.photoRegion !== photoRegionRef.current) {
      const epoch = ++photoRegionEpoch.current;
      void loadRegion(e.photoRegion).then(region => {
        if (epoch === photoRegionEpoch.current) setPhotoRegion(region);
      }).catch(error => console.error('Photo region undo failed', error));
    }
    setBaseSelected(false);
    setLayout(e.layout); setMaskScale(e.maskScale);
    if (isCanvasRatio(e.canvasRatio)) setCanvasRatio(e.canvasRatio);
    setCanvasRatioBeforeFull(isCanvasRatio(e.canvasRatioBeforeFull)?e.canvasRatioBeforeFull:null);
    setMaskColor(e.maskColor); setPatternType(e.patternType);
    setDotPick(autoTex(e.dotColor, e.maskColor, texDotColorFor)); setDotSize(e.dotSize); setDotGap(e.dotGap); setDotSquash(e.dotSquash ?? 50);
    if (e.stripeN !== undefined) setStripeN(e.stripeN);
    if (/^(h|v|g[\d.]+)$/.test(e.stripeDir ?? '')) setStripeDir(e.stripeDir);   // g30＝格紋的角度（以前上一步不會還原）
    if (e.stripeA !== undefined) setStripeAPick(autoTex(e.stripeA, e.maskColor, texStripeColorFor));
    if (e.stripeB !== undefined) setStripeBPick(!e.stripeB || String(e.stripeB).toUpperCase() === '#FFFFFF' ? null : e.stripeB);
    setMaskImageState(e.maskImageState ?? null);
    setMaskTransform(e.maskTransform); setImageTransform(e.imageTransform);
    // 底是影片時，它的濾鏡／特效／構圖也一起回到那一步
    {const st = imageStateRef.current; if (st?.vid) setBaseVidEdit({ img: st.img, fx: e.baseVidFx ?? undefined, geo: e.baseVidGeo ?? undefined });}
    setHoleType(e.holeType); setCustomText(e.customText);
    setHoleSize(e.holeSize); setSizeJitter(e.sizeJitter);
    setHoleAngle(e.holeAngle); setHoleCount(Math.min(30, Math.max(0, e.holeCount)));
    setSymmetryEnabled(e.symmetryEnabled);
    setHoleGlow(e.holeGlow !== undefined ? e.holeGlow : e.glowMode && e.glowMode !== 'off' ? HOLE_GLOW_LEGACY_ON : 0); setHoleGlowColor(e.holeGlowColor || GLOW_BASE);
    setGlowIdle(e.glowIdle || 'none');
    setGlowAmp(e.glowAmp ?? 100); setGlowSpeed(e.glowSpeed ?? 100);
    setGlowMoImg(e.glowMoImg || { idle: 'none', amp: 100, speed: 100 });
    setGlowMoText(e.glowMoText || { idle: 'none', amp: 100, speed: 100 });
    setLinkMode(e.linkMode); setLinkColor(e.linkColor ?? null);
    setMoShape(e.moShape); setMoLink(e.moLink); setMotionHold(e.motionHold);
  };

  /* 只要上面那組設定有變就記一格。等停下來 400ms 才記 ——
     滑桿拖動時是連續變化，這樣就只會記到「鬆手時」的那一個值。 */
  const envHistoryReadyRef = useRef(false);
  const envSigRef = useRef('');
  useEffect(() => {
    if (!imageState) return;
    const sig = envKey(envSrcRef.current);
    if (sig === envSigRef.current) return;
    envSigRef.current = sig;
    if (!envHistoryReadyRef.current) { envHistoryReadyRef.current = true; return; }
    if (restoringRef.current) return;
    markDirty();                                   // 按鈕當下就要亮
    const t = window.setTimeout(() => {
      if (!restoringRef.current) pushHistory(holesRef.current, objectsRef.current);
    }, 400);
    return () => window.clearTimeout(t);
  }, [
    imageState, pushHistory, markDirty, bvEdit,
    layout, maskScale, canvasRatio, canvasRatioBeforeFull, photoRegion, maskColor, patternType, dotColor, dotSize, dotGap, dotSquash,
    maskImageState, maskTransform, imageTransform,
    holeType, customText, holeSize, sizeJitter, holeAngle, holeCount, symmetryEnabled,
    glowMode, holeGlow, holeGlowColor, glowIdle, glowAmp, glowSpeed, glowMoImg, glowMoText,
    linkMode, linkColor, moShape, moLink, motionHold,
  ]);

  /** 從頭播一次。換動畫種類時自動叫它 —— 不然改完要自己等一圈才看得到。 */
  const replayMotion = useCallback(() => {
    motionClockRef.current = 0;
    setMotionPlaying(true);
    setMotionSeq(n => n + 1);
  }, []);

  /** 網頁那層靜止時的樣子由哪些內容決定（動畫的參數不算）：離開動畫頁時跟進來時一樣，就直接用原生手上那張 */
  stillLookRef.current = (skip?: string) => { try { return JSON.stringify([objects.map(({ mo: _mo, ...o }: any) => o.id === skip ? withoutPose(o) : o), holes, layout, canvasRatio, imageTransform, maskColor, maskTransform, maskScale, patternType, dotColor, dotGap, dotSize, dotSquash,
    stripeN, stripeDir, stripeA, stripeB, holeType, customText, holeAngle, linkMode, linkColor, glowMode, holeGlow, holeGlowColor, glowIdle, patternSceneIdentity, backdropSceneFingerprint, lutRevision, fontTick, [moShape.idle, moShape.amp],
    maskImageState && { ...maskImageState, img: undefined }, photoRegion && { ...photoRegion, photos: photoRegion.photos.map(p => p.src) }], compactSceneValue); } catch { return ''; } };
  /* 12/22（使用者：進出動畫頁的時候，預覽畫面每個物件會錯位、時機不同）
     原因：這 0.42 秒以前是兩個系統各自動 —— 遮罩、圖案、文字是網頁那層的動畫，照片是原生每格重畫。切頁那一刻網頁正忙著換面板，
     網頁的動畫晚幾格才開始、照片已經先走；而且上層圖在原生和網頁之間換手、過場走到一半又拍了一張位置不對的。
     現在：整張（底色＋照片＋上層圖）在原生同一個圖層裡，只移動那一層（跟兩指縮放同一套）→ 不可能錯開；網頁那層在過場中不顯示。
     進：上層圖本來就由原生顯示，直接移過去，到定位才換回網頁開始播。
     出：進來時那張上層圖還能用就直接換上；內容改過（或剛編輯完馬上切頁）就先停在原位拍一張，拍好才一起動 */
  /* 右下角「隨機圖案」按鈕：進出動畫頁時跟照片同一刻、同一條曲線移動。
     12/24 真螢幕錄影：離開時按鈕一切頁就往下滑，照片要先等上層圖備好，晚 0.16 秒才動 → 按鈕先壓在照片上、再滑開，看起來閃一下 */
  const barTimerRef = useRef(0); useEffect(() => () => clearTimeout(barTimerRef.current), []);
  const liftMotionBar = (up: boolean, why: string, late = 0) => {
    const ms = motionLiftRef.current.go(up, late); if (!ms) return;
    clearTimeout(barTimerRef.current); if (!up) barTimerRef.current = window.setTimeout(() => { if (activeTabRef.current !== 'motion') setBarLinger(false); }, ms + 20);
    { const g = globalThis as any; (g.__abaiLifts ||= []).push(`${up ? '進' : '出'}：${why}`); }
  };
  /** 離開動畫頁：把動畫快速播到結尾（見 utils/motionOutro），最後停在 still（靜止的樣子） */
  const playOut = (cv: HTMLCanvasElement, still: HTMLCanvasElement, from: number, alive: () => boolean): Promise<void> => new Promise(done => {
    const plan = planOutro(from, motionEndRef.current), g = globalThis as any, log: number[] = g.__abaiOutro = [];
    const paint = (p: number) => {
      const f = plan.at(p), until = motionTransitionUntilRef.current, full = forceFullPreviewRef.current;
      if (f.still < 1) {
        animRef.current = settleAnim(buildAnimRef.current(f.t) as any, f.settle) as any; motionTransitionUntilRef.current = 0; forceFullPreviewRef.current = true;
        try { renderToCanvasRef.current(cv, previewScaleRef.current); } finally { animRef.current = null; motionTransitionUntilRef.current = until; forceFullPreviewRef.current = full; }
      }
      if (f.still > 0) { if (cv.width !== still.width || cv.height !== still.height) { cv.width = still.width; cv.height = still.height; } canvasMix(cv, still, 1 - f.still); }
      log.push(p);
    };
    let spent = 0, last = performance.now(); deferHeavyWork(plan.ms + 200); paint(0);
    const step = () => {
      if (!alive()) { done(); return; }
      const now = performance.now(); spent += Math.min(34, now - last); last = now;
      paint(Math.min(1, spent / plan.ms));
      if (spent >= plan.ms) done(); else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  /* 12/28（使用者：切換比例、排版時圖片一直閃，要有流暢的過渡而不是硬切）：
     按下去先由原生蓋住（畫面看起來沒變），新版面在底下排好、照片和上層圖都換好，再由原生整張連續變形過去（ABAICollageMorph.swift）。
     連續按：從畫面上這一刻的樣子接著變。碰到畫面、切頁就立刻收掉，露出底下已經好的那一版 */
  const switchRef = useRef<{ tok: number; one: boolean; ready: boolean; ride?: boolean } | null>(null), switchWait = useRef<(() => void) | null>(null);
  /** 正在走的比例動畫（原生）：從哪裡、到哪裡、什麼時候開始的 */
  const ratioWay = useRef<{ target: CanvasRatio; from: RatioPose; to: RatioPose; t0: number; ms: number } | null>(null);
  const pictureBox = () => { const r = motionFrameRef.current?.getBoundingClientRect(); return r && r.width > 0 && imageStateRef.current ? { rect: [r.left, r.top, r.width, r.height] } : null; };
  const frames = (n: number) => new Promise<void>(done => { const f = () => { if (n-- > 0) requestAnimationFrame(f); else done(); }; f(); });
  /** 新版面排好、不再重畫了（圖案重新產生會多畫一次） */
  const paintsSettled = async (alive: () => boolean) => {
    const t0 = performance.now(); let seq = -1, same = 0;
    while (alive() && same < 2 && performance.now() - t0 < 500) { await frames(1); same = seq === paintSeqRef.current ? same + 1 : 0; seq = paintSeqRef.current; }
  };
  const endSwitch = (tok: number) => {
    if (switchRef.current?.tok !== tok) return;
    const one = switchRef.current.one; switchRef.current = null;
    if (one && slideRef.current === tok) slideRef.current = 0;
    if (chromeRef.current) chromeRef.current.style.visibility = '';
    if (one && !simple && paintSeqRef.current !== overlayAckRef.current) overlayPaintedRef.current();
  };
  const dropSwitch = () => {
    endRatioRef.current(); ratioWay.current = null;
    const w = switchRef.current; if (!w) return;
    const L = nativeLayerRef.current, first = switchWait.current; switchWait.current = null; first?.();
    if (w.one) { if (L) L.pinned = false; if (!w.ready) { if (!simple) setOverlaySide('web'); regionPaintRef.current?.(); } }
    endSwitch(w.tok);
    void (w.one && !w.ready ? frames(3) : Promise.resolve()).then(() => collageMorph({ do: 'drop', id: w.tok }));
  };
  useEffect(() => () => { if (switchRef.current) { switchRef.current = null; void collageMorph({ do: 'drop' }); } }, []);
  const switchSmoothly = (change: () => void, ride?: (tok: number, stage: number[]) => Promise<any>) => {
    endRatioRef.current(); if (!ride) ratioWay.current = null;
    const L = nativeLayerRef.current, cv = canvasRef.current, el = stageRef.current, was = switchRef.current, from = pictureBox(), note = (o: object) => { const g = globalThis as any; (g.__abaiSwitch ||= []).push(o); if (g.__abaiSwitch.length > 40) g.__abaiSwitch.shift(); };
    if (!el || !cv || !from || activeTabRef.current === 'motion' || motionLockRef.current || viewPinchRef.current || (slideRef.current && !was?.one)) { dropSwitch(); change(); return; }
    if (switchWait.current) { const first = switchWait.current; switchWait.current = null; flushSync(first); }
    const sb = el.getBoundingClientRect(), stage = [sb.left, sb.top, sb.width, sb.height], tok = ++slideTokRef.current, t0 = performance.now();
    const alive = () => switchRef.current?.tok === tok;
    const one = !!was?.ride && !!ride || !!L?.canMorph && (simple ? soloViewRef.current && !isWebMotion() : creativeSoloRef.current && !isWebMotion() && ovSideRef.current === 'native');
    switchRef.current = { tok, one, ready: false, ride: one && !!ride };
    if (!one) {
      /* 網頁自己畫整張（有影片、背景遮罩…）或原生手上還沒有最新的樣子：停在現在的畫面，新的好了就換 */
      let ran = false; const run = () => { if (!ran) { ran = true; change(); } }; switchWait.current = run;
      void Promise.race([collageMorph({ do: 'hold', id: tok, stage, whole: true }), new Promise<null>(done => setTimeout(() => done(null), 200))]).then(async r => {
        if (!alive()) { run(); return; }
        switchWait.current = null; run();
        if (!r?.ok) { endSwitch(tok); void collageMorph({ do: 'drop', id: tok }); note({ kind: '直接切' }); return; }
        await paintsSettled(alive);
        const lim = performance.now() + 500; while (alive() && nativeLayerRef.current && !nativeLayerRef.current.quiet() && performance.now() < lim) await frames(1);
        await frames(2); if (!alive()) return;
        note({ kind: '備好才換', wait: Math.round(performance.now() - t0) }); void collageMorph({ do: 'drop', id: tok }); endSwitch(tok);
      });
      return;
    }
    slideRef.current = tok; L!.pinned = true;   // 原生停在現在這一版、上層圖也不換手，直到蓋好
    if (chromeRef.current) chromeRef.current.style.visibility = 'hidden';
    let ran = false; const run = () => { if (!ran) { ran = true; change(); } };
    const still = () => collageMorph({ do: 'hold', id: tok, stage, ...from }), hold = ride ? null : still();
    if (ride) switchWait.current = run; else run();   // 比例動畫：開始動了才換底下的新版面（換版面很花時間，先換會讓動畫晚開始）
    void (async () => {
      let went: any = null, ok = false;
      if (ride) {
        went = await ride(tok, stage).catch(() => null); if (!alive()) return;
        ok = !!went?.ok || !!(await still())?.ok; if (!alive()) return;   // 原生說不行：停在現在的畫面，備好直接換
        switchWait.current = null; flushSync(run);
      } else ok = !!(await hold)?.ok;
      if (!alive()) return;
      await paintsSettled(alive); if (!alive()) return;
      L!.pinned = false; regionPaintRef.current?.();   // 蓋好了：新版面送給原生
      let good = ok;
      if (!simple) { const r = motionFrameRef.current?.getBoundingClientRect(); good = !!r && await captureOverlay(cv, r, viewTRef.current) && ok; if (!alive()) return; }
      if (!good) { if (!simple) setOverlaySide('web'); await frames(3); if (alive()) { endSwitch(tok); void collageMorph({ do: 'drop', id: tok }); } note({ kind: '直接切', why: ok ? '上層圖沒交成' : '沒蓋住' }); return; }
      const lim = performance.now() + 700; while (alive() && !L!.quiet() && performance.now() < lim) await frames(1);
      await frames(2); if (!alive()) return;
      switchRef.current!.ready = true;
      if (!went?.ok) note({ kind: '備好才換', wait: Math.round(performance.now() - t0), why: went?.why });
      if (went?.ok) note({ kind: '比例', by: '原生', ms: Math.round(went.ms), wait: Math.round(performance.now() - t0), start: Math.round(went.startMs), prep: Math.round(went.prep), nodes: went.nodes });
      await collageMorph({ do: 'drop', id: tok, after: !!went?.ok }); if (alive()) { endSwitch(tok); ratioWay.current = null; }
    })();
  };
  /* 12/29（使用者：排版、比例切換的過渡看起來像疊畫；排版不要動畫，只有比例要）：
     比例＝每一格都用中間的比例真的重畫一次，照片、色塊、圖案各自走到新位置，畫面上永遠只有一張（跟拖佔比同一條路，不是新舊兩張疊著淡）。
     途中再按別的比例就從現在的樣子接著走；碰到畫面或別的按鈕就直接到定位。 */
  type RatioBox = { w: number; h: number; k: number; tx: number; ty: number };
  const ratioRun = useRef<{ target: CanvasRatio; from: RatioBox; to: RatioBox; now: RatioBox; t0: number; raf: number; cost: number[]; n: number; began: number; turns: number } | null>(null);
  const endRatioRef = useRef(() => {});
  const placeRatio = (b: RatioBox, ratio: number) => {
    const frame = motionFrameRef.current; if (!frame || !imageState) return false;
    liveRatio.current = ratio; viewTRef.current = { k: 1, tx: 0, ty: 0 };
    const w = b.w * b.k, h = b.h * b.k;
    if (frame.parentElement) { frame.parentElement.style.transition = 'none'; frame.parentElement.style.transform = `translate(${b.tx}px, ${b.ty}px)`; }
    /* 排版位置只會落在整數點上（一次跳 3 個像素），慢下來的那段看起來會抖 → 動畫中排版大小固定是終點，中間的樣子用位移＋縮放走，位置是連續的 */
    const end = ratioRun.current?.to, W = end ? end.w : w, H = end ? end.h : h;
    /* 自己一層：跟背景畫在同一層的話，縮放後的邊不滿一點，WebKit 擦舊畫面時會漏掉最底下那一排，畫面上留一條細線（12/29 真螢幕檢查抓到） */
    frame.style.willChange = end ? 'transform' : '';
    frame.style.transition = 'none'; frame.style.width = `${W}px`; frame.style.height = `${H}px`;
    frame.style.transform = Math.abs(W - w) < .01 && Math.abs(H - h) < .01 ? '' : `translate(${(W - w) / 2}px, ${(H - h) / 2}px) scale(${w / W}, ${h / H})`;
    sizeChrome(w, h, b.tx, b.ty);
    return true;
  };
  const paintRatio = (b: RatioBox, ratio: number) => {
    const canvas = canvasRef.current; if (!canvas || !imageState || !placeRatio(b, ratio)) return;
    const cs = collageSizeOf(layout, imageState.baseW, imageState.baseH, maskScale, ratio);
    baseCssWRef.current = b.w; previewScaleRef.current = fitScale(b.w, cs.w, 1); lastPatternPaintRef.current = null;
    renderToCanvasRef.current(canvas, previewScaleRef.current); veilAfterPaint();
    const rect = document.querySelector('[data-base-selection-rect]') as SVGRectElement | null;
    if (rect) {
      const g = layoutGeometry(layout, imageState.baseW, imageState.baseH, maskScale, ratio);
      rect.ownerSVGElement?.setAttribute('viewBox', `0 0 ${g.cw} ${g.ch}`);
      for (const [n, v] of [['x', g.ix], ['y', g.iy], ['width', g.iw], ['height', g.ih]] as const) rect.setAttribute(n, String(v));
    }
    flushSync(() => occupancyBus.current.forEach(f => f()));
  };
  endRatioRef.current = () => {
    const a = ratioRun.current; if (!a) return;
    ratioRun.current = null; cancelAnimationFrame(a.raf); window.removeEventListener('pointerdown', ratioTouch, true); window.removeEventListener('click', ratioTouch, true);
    placeRatio(a.to, canvasRatioValue(a.target));   // 框先到定位（半路停下來時，畫面更新不一定會重寫這些值）
    liveRatio.current = null; liveMaskScale.current = null; seamLiveRef.current = false;
    const same = a.target === canvasRatio;
    flushSync(() => { setRatioPick(null); setViewT(v => v.k === 1 && !v.tx && !v.ty ? v : { k: 1, tx: 0, ty: 0 }); if (!same) setCanvasRatio(a.target); });
    if (same) regionPaintRef.current?.();
    webHoldRef.current(false);
    const g = globalThis as any; (g.__abaiSwitch ||= []).push({ kind: '比例', ms: Math.round(performance.now() - a.began), frames: a.n, turns: a.turns, cost: Math.max(0, ...a.cost) }); if (g.__abaiSwitch.length > 40) g.__abaiSwitch.shift();
  };
  const ratioTouchFn = useRef((e: Event) => { if (!(e.target instanceof Element && e.target.closest('[data-photo-ratio-control]'))) endRatioRef.current(); }), ratioTouch = ratioTouchFn.current;
  useEffect(() => () => { const a = ratioRun.current; ratioRun.current = null; if (a) cancelAnimationFrame(a.raf); window.removeEventListener('pointerdown', ratioTouch, true); window.removeEventListener('click', ratioTouch, true); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  /* 12/29（使用者：不能改成純原生嗎）：整張拆成一件一件交給原生圖層一起動（utils/ratioStage、ABAICollageRatio.swift），
     網頁只在開始前算一次位置、畫一次圖案；動的時候網頁在底下換新版面，畫面完全不經過它。
     還拆不開的作品（影片、毛玻璃、連線、發光…）照舊由下面那條每格重畫 */
  const ratioWhy = (): string => {
    const L = nativeLayerRef.current;
    if (simple || !imageState || !imageTransform || !baseCss || !motionFrameRef.current || activeTabRef.current === 'motion' || motionLockRef.current || viewPinchRef.current) return '不在編輯';
    if (!ratioWay.current && !(L?.canMorph && creativeSoloRef.current && !isWebMotion() && ovSideRef.current === 'native' && (!slideRef.current || switchRef.current))) return '畫面不在原生';
    if (objects.some(o => o.type === 'shape' && isBackdropMask(o.kind))) return '有毛玻璃、馬賽克';
    if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(maskColor)) return '色塊顏色';
    const fx = photoRegion?.globalFx;
    return ratioBlock({ layout, patternType, linkMode, glowMode, holes, region: photoRegion ? { ...photoRegion, globalFx: fx && !splitPhotoOptics(fx as any) && supportsSceneColour(fx as any) ? undefined : fx } as any : null, video: isVideoEl(imageState.img) || !!maskImageState?.img && isVideoEl(maskImageState.img) || !!allVideosRef.current().length });
  };
  const planRatioTo = (target: CanvasRatio, test = false): RatioPlan | string => {
    const why = ratioWhy(); if (why && !(test && why === '畫面不在原生')) return why;
    const { baseW, baseH } = imageState!, stage = stageRef.current!.getBoundingClientRect(), g = layoutGeometry(layout, baseW, baseH, maskScale, canvasRatio), to = layoutGeometry(layout, baseW, baseH, maskScale, target);
    const place = (w: number, h: number, v = { k: 1, tx: 0, ty: 0 }): [number, number, number, number] => [(stage.width - w * v.k) / 2 + v.tx, (stage.height - h * v.k) / 2 + v.ty, w * v.k, h * v.k];
    const fit = creativePreviewFit(stage.width, stage.height, to.cw, to.ch), shown = objects.filter(o => o.w && o.h);
    const now: RatioPose = { box: place(baseCss!.w, baseCss!.h), g, image: { x: imageTransform!.x, y: imageTransform!.y, w: imageTransform!.w, h: imageTransform!.h }, holes: Object.fromEntries(holes.map(h => [h.id, [h.x, h.y]])), objects: Object.fromEntries(shown.map(o => [o.id, [o.x + o.w / 2, o.y + o.h / 2]])) };
    const w = ratioWay.current, seen = w ? mixPose(w.from, w.to, ratioEase((performance.now() - w.t0) / w.ms)) : { ...now, box: place(baseCss!.w, baseCss!.h, viewTRef.current) };
    const boxB = place(to.cw * fit, to.ch * fit), dpr = window.devicePixelRatio || 1;
    return planRatio({ layout, region: photoRegion as any, baseW, baseH, gs: imageState!.globalScale || 1, now, seen, to, boxB, origin: [stage.left, stage.top], dpr,
      maskColor, maskPhoto: maskImageState?.img ? { img: maskImageState.img, w: maskImageState.img.width, h: maskImageState.img.height, t: maskTransform } : undefined, patternType, dotColor, dotGap, dotSize, dotSquash, stripeN, stripeDir, stripeA, stripeB, holes, holeType, customText, holeAngle, link: linkMode === 'none' ? undefined : { dash: linkMode === 'dash', color: linkColor || null }, glow: holeGlow > 0 && holes.length ? { amount: holeGlow, color: holeGlowColor } : undefined, sizeOf: getHoleSize, inside: (h, mw, mh) => isHoleFullyInsideMask(h, 1, mw, mh),
      /* 物件大小不跟著比例變，只是整張顯示的倍率不同：照走完那一刻的倍率畫 */
      objects: shown.map(o => ({ id: o.id, below: !!o.below, paint: (scale, shift) => { const a = liftPaint(o.id, 'object', scale, 1, undefined, undefined, shift); return a && { c: a.c, at: [a.at[0] * a.page[0] / scale, a.at[1] * a.page[1] / scale, a.at[2] * a.page[0] / scale, a.at[3] * a.page[1] / scale] }; } })) });
  };
  const rideRatio = (target: CanvasRatio): boolean => {
    const t0 = performance.now(), plan = planRatioTo(target), sheet = typeof plan === 'string' ? null : packRatio(plan.sprites, (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }, get2dWide);
    const g = globalThis as any; g.__abaiRatioWhy = typeof plan === 'string' ? plan : sheet ? '' : '圖案太大張';
    if (typeof plan === 'string' || !sheet) { if (ratioWay.current) { flushSync(() => setRatioPick(target)); switchSmoothly(() => { setRatioPick(null); setViewT(v => v.k === 1 && !v.tx && !v.ty ? v : { k: 1, tx: 0, ty: 0 }); setCanvasRatio(target); }); ratioWay.current = null; return true; } return false; }
    flushSync(() => setRatioPick(target));
    switchSmoothly(() => { setRatioPick(null); setViewT(v => v.k === 1 && !v.tx && !v.ty ? v : { k: 1, tx: 0, ty: 0 }); setCanvasRatio(target); }, async (id, stage) => {
      const file = plan.sprites.length ? await liftFile(sheet.canvas, true) : ''; if (switchRef.current?.tok !== id) return null;
      const way = { target, from: plan.start, to: plan.end, t0: performance.now(), ms: RATIO_MS };
      const r = await collageMorph({ do: 'go', id, stage, nodes: plan.nodes, sheet: file, at: sheet.at, ms: RATIO_MS, more: plan.more, curve: RATIO_CURVE }); if (!r?.ok) { g.__abaiRatioWhy = r?.why ?? '原生沒回應'; ratioWay.current = null; return r; }
      way.t0 = performance.now() - Math.max(0, RATIO_MS - r.ms); if (switchRef.current?.tok === id) ratioWay.current = way;
      return { ...r, startMs: performance.now() - t0, nodes: plan.sprites.length };
    });
    return true;
  };
  const ratioSmoothly = (target: CanvasRatio) => {
    const stage = stageRef.current, was = ratioRun.current;
    if (target === (was?.target ?? ratioWay.current?.target ?? canvasRatio)) return;
    if (!was && rideRatio(target)) return;
    if (!stage || !imageState || !baseCss || !canvasRef.current || activeTabRef.current === 'motion' || motionLockRef.current || viewPinchRef.current || (!was && slideRef.current && !switchRef.current)) { dropSwitch(); setCanvasRatio(target); return; }
    if (!was) dropSwitch();
    const b = stage.getBoundingClientRect(), cs = collageSizeOf(layout, imageState.baseW, imageState.baseH, maskScale, target), fit = creativePreviewFit(b.width, b.height, cs.w, cs.h);
    const from = was?.now ?? { w: baseCss.w, h: baseCss.h, ...viewTRef.current }, to = { w: cs.w * fit, h: cs.h * fit, k: 1, tx: 0, ty: 0 };
    flushSync(() => setRatioPick(target));
    const run = ratioRun.current = { target, from, to, now: from, t0: 0, raf: 0, cost: was?.cost ?? [], n: was?.n ?? 0, began: was?.began ?? performance.now(), turns: was ? was.turns + 1 : 0 };
    if (was) cancelAnimationFrame(was.raf); else {
      seamLiveRef.current = true; webHoldRef.current(true); liveMaskScale.current = maskScale; liveRatio.current = canvasRatioValue(canvasRatio);
      window.addEventListener('pointerdown', ratioTouch, true); window.addEventListener('click', ratioTouch, true);
    }
    /* 起步要柔、到定位也要柔（臨界阻尼）；第一格先照現在的樣子畫一次，換成同一層畫的那一下在這裡付掉，畫好才開始算時間 */
    const ease = (u: number) => (1 - (1 + 6.5 * u) * Math.exp(-6.5 * u)) / (1 - 7.5 * Math.exp(-6.5)), mix = (x: number, y: number, e: number) => x + (y - x) * e;
    const tick = (now: number) => {
      if (ratioRun.current !== run) return;
      if (!run.t0 && run.n) run.t0 = now - 1000 / 60;   // 途中改按別的：不停頓，馬上接著走
      const u = run.t0 ? Math.min(1, (now - run.t0) / 400) : 0, e = ease(u);
      if (u >= 1) { paintRatio(to, canvasRatioValue(target)); run.n++; endRatioRef.current(); return; }
      run.now = { w: mix(from.w, to.w, e), h: mix(from.h, to.h, e), k: mix(from.k, 1, e), tx: mix(from.tx, 0, e), ty: mix(from.ty, 0, e) };
      const s0 = performance.now(); paintRatio(run.now, run.now.w / run.now.h); run.n++; run.cost.push(Math.round(performance.now() - s0));
      /* 東西太多、每格要畫很久：一頓一頓的比直接換更難看 → 直接到定位（第一格含上傳，不算） */
      if (run.cost.length >= 4 && run.cost.slice(-3).every(v => v > 45)) { endRatioRef.current(); return; }
      if (!run.t0) run.t0 = performance.now();
      run.raf = requestAnimationFrame(tick);
    };
    run.raf = requestAnimationFrame(tick);
  };
  const switchSmoothlyRef = useRef(switchSmoothly); switchSmoothlyRef.current = switchSmoothly;
  const slideOnePiece = (entering: boolean, clock: number): boolean => {
    const L = nativeLayerRef.current, cv = canvasRef.current, frame = motionFrameRef.current, first = motionStartRectRef.current;
    if (simple || !creativeSoloRef.current || !L?.canSlide || !cv || !frame || !first || !(first.width > 0) || !(first.height > 0)) return false;
    const slideRef0 = slideRef.current, token = slideRef.current = ++slideTokRef.current, look = stillLookRef.current(), ack = overlayAckRef.current;
    /* 原生手上那張就是現在的樣子：網頁沒再重畫過，或（過場走到一半又切頁）重畫過但內容一樣 */
    const same = !!look && stillKeyRef.current === look && ack > 0 && ack === stillGenRef.current;
    /* 離開的動畫還在收尾就又進來：畫面本來就停在動畫頁的位置，不用移動、不用換手，直接從現在的樣子接回動畫 */
    const back = entering && outroRef.current === slideRef0 && outroRef.current > 0 && ovSideRef.current === 'web';
    const ready = back || (entering ? ovSideRef.current === 'native' && (ack === paintSeqRef.current || same) : ovSideRef.current === 'native' || same);
    if (entering && ready && !back) { stillKeyRef.current = look; stillGenRef.current = ack; }
    motionFrameAnimationRef.current?.cancel();
    if (previewTimer.current) window.clearTimeout(previewTimer.current);
    /* 離開時畫面上是動畫播到一半的樣子（網頁顯示中）：先留一份，等一下平順變回靜止再一起滑 */
    const mixing = !!enterMixRef.current; dropEnterMix(); outroRef.current = 0;
    const was = (back || !entering) && ovSideRef.current === 'web' ? canvasCopy(cv) : null, playing = !entering && !!was && !mixing && !atRest(buildAnimRef.current(clock) as any, motionEndRef.current, holesRef.current, objectsRef.current, moShapeCfgRef.current.idle);
    if (entering) {
      viewPinchRef.current = null; viewTRef.current = { k: 1, tx: 0, ty: 0 }; setViewT(viewTRef.current);
      motionClockRef.current = 0; setMotionPlaying(true); setMotionSeq(n => n + 1);
    }
    const chrome = chromeRef.current; if (chrome) chrome.style.visibility = 'hidden';   // 空格按鈕、輔助線：到定位才出現（不然它先跳到終點）
    motionTransitionUntilRef.current = 0;   // 這一次要真的畫（照新版面），之後到定位前都不重畫
    forceFullPreviewRef.current = true;
    const done = L.slide({ l: first.left, t: first.top, w: first.width, h: first.height }, back ? 17 : 420, [0.42, 0, 0.58, 1], () => renderToCanvasRef.current(cv, previewScaleRef.current), late => { if (slideRef.current === token) liftMotionBar(entering, '一起', late); }, back);
    forceFullPreviewRef.current = false;
    motionTransitionUntilRef.current = performance.now() + 2400; setMotionTransitioning(true);
    const unpin = () => { L.pinned = false; frame.style.transform = ''; };
    motionFrameAnimationRef.current = { cancel: () => { unpin(); motionFrameAnimationRef.current = null; } };   // 過場中：尺寸改變的那個 effect 不要清掉下面釘住用的 transform
    if (back) { if (was) canvasMix(cv, was, 0); canvasFree(was); liftMotionBar(true, '一起'); }
    else if (ready && !was) setOverlaySide('native');
    else {
      const r = frame.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) { L.pinned = true; frame.style.transform = `translate(${first.left - r.left}px,${first.top - r.top}px) scale(${first.width / r.width},${first.height / r.height})`; }   // 拍好之前停在原位
      const still = was ? canvasCopy(cv) : null, alive = () => slideRef.current === token && canvasRef.current === cv;
      const shot = ready ? Promise.resolve(true) : captureOverlay(still ?? cv, r);   // 拍的是靜止的樣子，不能拍到溶接到一半的
      if (was) outroRef.current = token;
      const settle = was && still ? playing ? playOut(cv, still, clock, alive) : canvasDissolve(cv, was, still, 160, alive) : Promise.resolve();
      void Promise.all([shot, settle]).then(([ok]) => { canvasFree(was); canvasFree(still); if (slideRef.current !== token) return; outroRef.current = 0; if (ok) setOverlaySide('native'); else L.fitCancel(); unpin(); });
    }
    void done.then(why => {
      { const g = globalThis as any; (g.__abaiSlides ||= []).push(`${entering ? '進' : '出'}${back ? '（接回）' : ready ? '' : '（先拍）'}${why ? '：' + why : ''}`); }
      if (slideRef.current !== token) return;
      liftMotionBar(entering, '補');
      slideRef.current = 0; motionTransitionUntilRef.current = 0; setMotionTransitioning(false);
      motionFrameAnimationRef.current?.cancel(); if (chromeRef.current) chromeRef.current.style.visibility = '';
      if (canvasRef.current && !back) {
        /* 內容沒變、只是到定位後照規矩重畫一次：原生手上那張還是最新的，不用換手也不用重拍 */
        const keep = !entering && ovSideRef.current === 'native' && !!stillKeyRef.current && stillKeyRef.current === stillLookRef.current(); if (keep) stillPaintRef.current = performance.now() + 60;
        renderToCanvasRef.current(canvasRef.current, previewScaleRef.current);
        if (keep) stillGenRef.current = overlayAckRef.current;
      }
      if (entering) startEnterMix();
    });
    return true;
  };
  /* 一進動畫頁就從頭播並回到最小預覽；播放中仍可選取與操作物件。 */
  useLayoutEffect(() => {
    const entering = activeTab === 'motion';
    const changed = previousMotionTabRef.current !== entering;
    previousMotionTabRef.current = entering;
    motionLockRef.current = entering;
    if (!changed) return;
    // 進入、離開動畫頁都把目前選中的東西放掉（不然面板跟畫面還停在上一頁選的那個）
    selectedObjRef.current = null; baseSelectedRef.current = false; maskSelectedRef.current = false;
    selectedRegionPhotoRef.current = null;
    setSelectedObj(null); setSelectedTarget(null); setBaseSelected(false); setMaskSelected(false);
    (setRegionAll(false),setSelectedRegionPhoto(null));
    /* 12/12：離開動畫頁的第一格要畫「靜止」的樣子。以前這裡還帶著動畫最後一格的狀態（animRef），
       等下一個 effect 才清掉重畫，所以離開時預覽會先停在動畫那一格、再跳回靜止的樣子 */
    dropSwitch();
    const clock = motionClockRef.current;
    if (!entering) { motionClockRef.current = 0; animRef.current = null; }
    alignFrame();   // 先對好新版面的位置再量終點，到定位後才不會又移一下
    if (slideOnePiece(entering, clock)) return;
    liftMotionBar(entering, '網頁');
    dropEnterMix();
    const was = !entering && canvasRef.current ? canvasCopy(canvasRef.current) : null;
    // FLIP 過渡一開始一定要是完整的場景，不能是 viewport 的圖塊
    forceFullPreviewRef.current=true;
    if(canvasRef.current)renderToCanvasRef.current(canvasRef.current,previewScaleRef.current);
    forceFullPreviewRef.current=false;
    if (entering) startEnterMix();
    if (was) {   // 離開：動畫播到一半的樣子平順變回靜止（過場這段時間場景不重畫，不會打架）
      const cv = canvasRef.current, still = cv && canvasCopy(cv);
      if (cv && still) void canvasDissolve(cv, was, still, 200, () => canvasRef.current === cv && performance.now() < motionTransitionUntilRef.current && activeTabRef.current !== 'motion').then(() => { canvasFree(was); canvasFree(still); });
      else canvasFree(was);
    }
    const frame = motionFrameRef.current;
    const first = motionStartRectRef.current;
    motionFrameAnimationRef.current?.cancel();
    if (frame && first && first.width > 0 && first.height > 0) {
      /* 每一格重新量「現在真正的終點」，畫面從出發的框往它內插。
         不在一開始量一次終點、用固定的 transform 動畫 —— 從「更多圖片排版」切過來時，
         工具欄還在從 48dvh 縮回 34dvh（300ms），預覽的版面一路在變大，固定的縮放再乘上去，
         畫面就先放大過頭再縮回來（像打了兩個關鍵幀）。改成每格對準當下的終點，
         版面怎麼變都只會是一段順的過場。 */
      const bez = (t: number) => {
        // cubic-bezier(0.42, 0, 0.58, 1)：解 x(u)=t 再取 y(u)
        let u = t;
        for (let i = 0; i < 6; i++) {
          const x = 3 * (1 - u) * (1 - u) * u * .42 + 3 * (1 - u) * u * u * .58 + u * u * u - t;
          const dx = 3 * (1 - u) * (1 - u) * .42 + 6 * (1 - u) * u * (.58 - .42) + 3 * u * u * (1 - .58);
          if (Math.abs(dx) < 1e-6) break;
          u = Math.min(1, Math.max(0, u - x / dx));
        }
        return 3 * (1 - u) * u * u + u * u * u;
      };
      let t0 = performance.now();
      let raf = 0, dx = 0, dy = 0, stopped = false;
      // 版面尺寸一變（工具欄還在縮、底圖尺寸重算），在同一格畫面裡就把 transform 重新對準 ——
      // ResizeObserver 在排版之後、繪製之前執行，所以新尺寸跟對應的縮放一定落在同一格
      let observer: ResizeObserver | null = null;
      const clear = () => { stopped = true; cancelAnimationFrame(raf); observer?.disconnect(); frame.style.transform = ''; motionFrameAnimationRef.current = null; nativeLayerRef.current?.track(); };
      const apply = () => {
        if (stopped) return false;
        const p = Math.max(0, Math.min(1, (performance.now() - t0) / 420));
        // 目前（不含我們這層 transform）的框：位置扣掉自己加的位移（transform-origin 在左上，縮放不動左上角），大小用版面尺寸
        const r = frame.getBoundingClientRect();
        const nl = r.left - dx, nt = r.top - dy, nw = frame.offsetWidth, nh = frame.offsetHeight;
        if (p >= 1 || nw <= 0 || nh <= 0) { clear(); return false; }
        const e = bez(p);
        const l = first.left + (nl - first.left) * e, t = first.top + (nt - first.top) * e;
        const w = first.width + (nw - first.width) * e, h = first.height + (nh - first.height) * e;
        dx = l - nl; dy = t - nt;
        frame.style.transform = `translate(${dx}px,${dy}px) scale(${w / nw},${h / nh})`;
        /* 12/13：原生照片層同一格就跟上（跟捏合同一套）：以前原生每格自己量位置、慢一格 → 底圖跟遮罩時機不同、露黑、抖 */
        nativeLayerRef.current?.track();
        return true;
      };
      const step = () => { if (apply()) raf = requestAnimationFrame(step); };
      /* 平常（版面一次就定位）：用 Web Animations 交給合成器跑 —— 主執行緒在這 420ms 裡
         要換面板、重畫 React，JS 每格算 transform 會被拖慢掉格；合成器動畫不受影響，穩定 60fps 以上。
         只有版面還在變（例如工具欄正從 48dvh 縮回 34dvh）時，才退回每格重新對準終點的 JS 版本。 */
      const r0 = frame.getBoundingClientRect(), w0 = frame.offsetWidth, h0 = frame.offsetHeight;
      const pr0 = frame.offsetParent?.getBoundingClientRect();
      const L0 = (pr0?.left ?? 0) + frame.offsetLeft, T0 = (pr0?.top ?? 0) + frame.offsetTop;
      let waapi: Animation | null = null;
      /* 12/13：有原生照片層時不交給合成器（Web Animations）：合成器動畫原生拿不到每一格的位置，底圖會慢一格、跟遮罩不同步、露黑。
         改走下面每格算 transform 的版本，同一格裡網頁和原生一起移動 */
      const nativeShown = !!(nativeLayerRef.current as any)?.shown;
      /* 12/13 第二版：原生支援的話，原生跟網頁各自用系統動畫跑同一段（同一個開始時間、同一條曲線）。
         iOS 的網頁合成器動畫本來就是系統動畫，兩邊在同一個時鐘上 → 每一格位置一致，不靠 JS 每格量 */
      let syncNative = false;
      if (nativeShown && typeof frame.animate === 'function' && w0 > 0 && h0 > 0) {
        const sx = first.width / w0, sy = first.height / h0, ox = first.left - r0.left, oy = first.top - r0.top;
        const startT = `translate(${ox}px,${oy}px) scale(${sx},${sy})`;
        const startPerf = performance.now() + 50;   // 留 3 格：切面板那一格主執行緒很忙，原生也要時間收到
        syncNative = !!nativeLayerRef.current?.animateFrom({ a: sx, d: sy, tx: r0.left + ox - sx * r0.left, ty: r0.top + oy - sy * r0.top }, startPerf, 420, [0.42, 0, 0.58, 1]);
        if (syncNative) {
          t0 = startPerf;   // 12/14：中途交回 JS 時跟原生／網頁動畫同一個起點（以前差 50ms，交接那格會跳）
          frame.style.willChange = 'transform';
          frame.style.transform = startT;   // 開始前停在起點；結束時 fill 停在終點，再一起清掉
          const wa = frame.animate([{ transform: startT }, { transform: 'translate(0px,0px) scale(1,1)' }], { duration: 420, easing: 'cubic-bezier(0.42,0,0.58,1)', fill: 'forwards' });
          wa.startTime = startPerf;
          waapi = wa;
          wa.onfinish = () => { frame.style.transform = ''; frame.style.willChange = ''; wa.cancel(); observer?.disconnect(); motionFrameAnimationRef.current = null; };
        }
      }
      if (!syncNative && !nativeShown && typeof frame.animate === 'function' && w0 > 0 && h0 > 0) {
        frame.style.willChange = 'transform';
        const startT = `translate(${first.left - r0.left}px,${first.top - r0.top}px) scale(${first.width / w0},${first.height / h0})`;
        waapi = frame.animate([
          { transform: startT },
          { transform: 'translate(0px,0px) scale(1,1)' },
        ], { duration: 420, easing: 'cubic-bezier(0.42,0,0.58,1)' });
        /* 先停在起點，等第一格真的畫出來才開始計時：切面板那一格主執行緒很忙，
           直接開跑的話前面一段會在還沒畫出來時就「播完」，看起來像跳了一下 */
        waapi.pause();
        /* 12/13：iPhone WebKit 上「暫停中」的動畫不會套到畫面上：那兩格以前直接看到終點、接著跳回起點才開始播
           （實機逐格：18／29ms 在終點、49ms 回到起點）。暫停期間用樣式把它釘在起點，開始播時再交給動畫 */
        frame.style.transform = startT;
        requestAnimationFrame(() => requestAnimationFrame(() => { if (waapi) { waapi.play(); frame.style.transform = ''; } }));
        waapi.onfinish = () => { frame.style.willChange = ''; observer?.disconnect(); motionFrameAnimationRef.current = null; };
      }
      const handoff = () => {
        // 版面在動畫中又變了：從 WAAPI 交回 JS（同一個起點與時間軸，看起來是同一段）
        if (!waapi) { apply(); return; }
        // 量版面位置要避開自己這層動畫的 transform：看父層的框＋自己的 offset
        if (frame.offsetWidth === w0 && frame.offsetHeight === h0) {
          const pr = frame.offsetParent?.getBoundingClientRect();
          const l = (pr?.left ?? 0) + frame.offsetLeft, t = (pr?.top ?? 0) + frame.offsetTop;
          if (Math.abs(l - L0) < .5 && Math.abs(t - T0) < .5) return;
        }
        waapi.cancel(); waapi = null; frame.style.willChange = '';
        /* 12/14：先把網頁放到這一刻的位置，再停原生動畫（原生停掉時直接用這個位置，不會先跳到終點） */
        if (syncNative) { syncNative = false; frame.style.transform = ''; if (apply()) raf = requestAnimationFrame(step); nativeLayerRef.current?.cancelAnim(); return; }
        step();
      };
      if (typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(handoff);
        observer.observe(frame);
        const stage = frame.parentElement?.parentElement;
        if (stage) observer.observe(stage);
      }
      if (!waapi) step();
      motionFrameAnimationRef.current = { cancel: () => { waapi?.cancel(); waapi = null; frame.style.willChange = ''; if (syncNative) { syncNative = false; nativeLayerRef.current?.cancelAnim(); } clear(); } };
    }
    motionTransitionUntilRef.current = performance.now() + 420;
    setMotionTransitioning(true);
    if (previewTimer.current) window.clearTimeout(previewTimer.current);
    const finish = window.setTimeout(() => {
      motionTransitionUntilRef.current = 0;
      setMotionTransitioning(false);
      if (canvasRef.current) renderToCanvasRef.current(canvasRef.current, previewScaleRef.current);
    }, 440);
    if (!entering) return () => window.clearTimeout(finish);
    viewPinchRef.current = null;
    viewTRef.current = { k: 1, tx: 0, ty: 0 }; setViewT(viewTRef.current);
    setBaseSelected(false);
    setSelectedTarget(null);
    setSelectedObj(null);
    motionClockRef.current = 0;
    setMotionPlaying(true);
    setMotionSeq(n => n + 1);
    return () => window.clearTimeout(finish);
  }, [activeTab === 'motion']);

  /* 第二篇貼文的動畫：直接在一張 canvas 上「當場播」。
     不先用 MediaRecorder 錄成影片再放 —— 錄影是即時的，一圈幾秒就要等幾秒，
     所以會停在那邊很久、然後突然閃一下才開始播。現在開啟預覽就立刻在動。 */
  const igCanvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!igPreview || !imageState) return;
    const off = getLayoutOffsets();
    if (!off) return;
    /* 算圖倍率照「這張畫布在螢幕上實際佔幾個裝置像素」來給，而不是寫死 720 ——
       寫死的話在 3 倍螢幕上等於把 720 拉成 1170，當然糊。
       另外多 1.15 倍的超取樣，邊緣才不會有鋸齒。 */
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const longSide = Math.max(off.cw, off.ch);
    let scale = Math.max(0.35, 720 / longSide);
    const fitScale = () => {
      const cv = igCanvasRef.current;
      if (!cv) return;
      const r = cv.getBoundingClientRect();
      const shownLong = Math.max(r.width, r.height);
      if (shownLong < 8) return;
      const want = Math.min(1600, shownLong * dpr * 1.15) / longSide;
      const next = Math.max(0.35, Math.round(want * 20) / 20);
      if (Math.abs(next - scale) > 0.02) scale = next;
    };
    let raf = 0, fitTick = 0;
    const t0 = performance.now();
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const now = performance.now();
      const cv = igCanvasRef.current;
      if (!cv) return;
      try {
        // 版面可能還在安頓（比例、字型），前兩秒每 10 格重新對一次尺寸
        if (fitTick++ % 10 === 0 && fitTick < 60) fitScale();
        animRef.current = buildAnim(((now - t0) / 1000) % motionTotal);
        renderToCanvasRef.current(cv, scale);
      } catch (e) {
        console.error('預覽的動畫畫不出來', e);
        cancelAnimationFrame(raf);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); animRef.current = null; };
  }, [igPreview, imageState, getLayoutOffsets, buildAnim, motionTotal]);

  /** 改某個物件的動態設定 */
  const patchMo = useCallback((id: string, d: Partial<MoCfg>) => {
    setObjects(prev => prev.map(o => o.id === id ? { ...o, mo: { ...moOf(o), ...d } } : o));
  }, []);
  /* 動畫預設值網站：外部直接指定某個目標的動畫設定（App 本身不傳這個 prop） */
  const tunerReplayRef = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!tunerMotion) return;
    if (tunerMotion.target === 'shape') setMoShape(m => ({ ...m, ...tunerMotion.mo }));
    else patchMo(tunerMotion.target, tunerMotion.mo);
    if (tunerMotion.hold !== undefined) setMotionHold(tunerMotion.hold);
    if (tunerMotion.replay !== undefined && tunerMotion.replay !== tunerReplayRef.current) {
      const first = tunerReplayRef.current === undefined;
      tunerReplayRef.current = tunerMotion.replay;
      if (!first) setTimeout(() => replayMotion(), 0);
    }
  }, [tunerMotion, patchMo, replayMotion]);

  /* ── 匯出成影片 ────────────────────────────────────────────────
     跟預覽同一條算圖管線，只是畫在一張離屏畫布上。解析度直接吃
     MOTION_MAX_DIM（不再是 720），碼率也拉到 40Mbps —— 之前預覽糊
     就是因為先壓成 720p 的影片再放大來看。 */
  const exportVideo = useCallback(async () => {
    const off = getLayoutOffsets();
    if (!off || !imageState || videoProg !== null) return;
    setVideoProg(0);
    setSelectedTarget(null);
    setSelectedObj(null);
    // 等一格，讓「取消選取」先進畫面，選取框才不會被錄進去
    await new Promise(r => requestAnimationFrame(() => r(null)));
    const cv = document.createElement('canvas');
    let exportStream:MediaStream|null=null;
    try {
      /* renderScale 是「相對於工作區大小」的倍率，不是像素數 ——
         不能寫成 min(1, 720/長邊)：長邊本來就小於 720 的話等於 scale=1，
         影片就只剩工作區那點解析度，放大來看當然糊。
         現在走的是「跟存成圖片完全同一條算式」，只是多一個 MOTION_MAX_DIM
         的上限（編碼器與記憶體的現實），所以影片的清晰度就是成品本人。 */
      /* 經典拼圖的影片輸出只有一套座標：先以實際頁面大小決定輸出倍率，
         每一幀再用同一倍率合成。創意拼圖不從 originalW/baseW 反推倍率；
         圖片經過裁切或編輯後，兩者不一定還是同一個座標系，動畫的 dx/dy
         便會被額外放大而嚴重跑位。這裡直接以 renderToCanvas 真正使用的
         工作區 off.cw/off.ch 為基準，預覽與輸出從頭到尾只剩一套座標。 */
      const vids = allVideos();
      const hasVid = vids.length > 0;
      /* 解析度＝匯出設定選的畫質（短邊 720／1080／1440／2160），見 videoScaleFor */
      const logicalW = Math.max(1, off.cw);
      const logicalH = Math.max(1, off.ch);
      let scale = videoScaleFor(videoExportQuality, logicalW, logicalH);
      /* 固定到 1/1000，避免浮點尾數令 canvas 在逐幀重畫時偶爾差一個像素。 */
      scale = Math.max(0.001, Math.floor(scale * 1000) / 1000);
      /* 影片編碼器要求寬高都是偶數：720／2K 換算出來常是 719、1439 這種奇數（1080、4K 剛好是整數倍才沒事），
         那正是「選 720／2K 匯出成品是空的」的原因。寬度往下取到偶數，畫面比例幾乎不變 */
      { const w = Math.floor(logicalW * scale); if (w % 2) scale = Math.max(0.001, (w - 1 + 0.5) / logicalW); }
      // 錄到的第一格就要是影片的第一格，所以先全部倒帶再開始
      if (hasVid) { await rewindVideos(vids); playVideos(vids); }
      animRef.current = buildAnim(0);
      renderToCanvas(cv, scale);          // 先畫第一格，不然開頭會錄到黑畫面
      // 錄兩圈：轉成 GIF 或用播放器 loop 時，接縫處才確定是連續的
      /* 有影片素材的話，長度要蓋得住整段素材 —— 只錄動畫那兩圈的話，
         一段 10 秒的影片會被剪成兩三秒。取兩者較長的那個，並留一個上限
         （MAX_VIDEO_SECONDS），素材再長也不會一按下去就回不來。 */
      const qa = (window as typeof window & {
        __abaiNativeCompositionQA?: { mode: 'native' | 'baseline' | 'product' | 'product-baseline' | 'product-jpeg' | 'product-repeat'; used: boolean; capture?: boolean; oneCycle?: boolean };
      }).__abaiNativeCompositionQA;
      const shortAudit = qa?.mode === 'native' || qa?.mode === 'baseline';
      /* 專業測試（影片動畫）：只錄剛好一個動畫循環（模擬器上整段 8 秒以上的網頁逐格要十分鐘以上） */
      const span = qa?.oneCycle ? motionTotal : shortAudit || qa?.capture ? Math.min(qa?.capture ? 2 : 3, longestDuration(vids)) : hasVid
        ? Math.min(MAX_VIDEO_SECONDS, Math.max(motionTotal * 2, longestDuration(vids)))
        : motionTotal * 2;
      videoAbortRef.current = false;
      let blob: Blob | null = null;
      /* 逐格輸出（見 utils/frameExactVideo）：每一格先把影片停在那個時間點、畫好才交給
         編碼器，時間戳是算出來的 —— 合成再慢都不會掉格，存下來的就是順的。
         沒有 WebCodecs 的裝置才走下面的即時錄影。 */
      if (canEncodeFrames()) {
        const fps = videoExportFps || preferredVideoFrameRate(vids);
        const frames = Math.max(1, Math.round(span * fps));
        const bitrate = videoBitrateFor(cv.width, cv.height, fps);
        // Only a static full-bleed video is eligible for the production path.
        const baseEdit = bvEditRef.current;
        /* 原生合成用「五張參考圖＋公式」：畫面上影片以外的東西（圖案挖洞、光暈、連線、格紋／條紋、文字、圖形）
           只要「每一格都一樣」就能一起算（比對測試 tests/native-parity/scene/video-split.cjs 涵蓋這幾種，全部一致）。
           有動畫就不行：把每一格的動畫狀態在幾個時間點取樣，全部一樣才算靜態 */
        const animStatic = (() => {
          try {
            const hs = liveHolesRef.current ?? holesRef.current, os = objectsRef.current;
            const sig = (t: number) => { const a: any = buildAnim(t); return JSON.stringify({
              h: hs.map((h: any, i: number) => a.hole(h, i)), g: hs.map((h: any) => [a.glow(h), a.glowLink(h)]),
              l: hs.slice(1).map((_: any, i: number) => a.link(i, i + 1)), o: os.map((o: any, i: number) => a.obj(o, i)) }); };
            const s0 = sig(0);
            return [0.17, 0.5, 1, motionTotal / 3, motionTotal / 2, motionTotal, span].every(t => sig(t) === s0);
          } catch { return false; }
        })();
        /* 動畫作品（12/7，使用者決定原生也要支援「呼吸」等動畫）：逐格輸出時第 n 格用 buildAnim((n/fps) % 動畫長度)，
           動畫長度正好是整數格時，一個循環的每一格各畫「影片全黑／全白」兩張交給原生，之後每一格影片都由原生合成。
           影片長度至少是動畫的兩倍（span），所以網頁畫的次數不會比逐格輸出多；不是整數格就照舊逐格 */
        const cycleFrames = motionTotal * fps;
        /* 12/7 CI：動畫長度很少剛好整數格（例如 9.73 秒），以前這種就整次退回網頁 —— 實際上大部分動畫作品都沒走原生。
           不是整數格時改成整段影片每一格都各畫一組（第 i 格＝buildAnim((i/fps) % 動畫長度)，跟逐格輸出同一個時間），
           只在整段不超過三個循環時這樣做（影片很長時畫太多張，照舊逐格） */
        const exactCycle = Math.abs(cycleFrames - Math.round(cycleFrames)) < 1e-3;
        const animCycle = animStatic || shortAudit || Math.round(cycleFrames) < 1 ? 0
          /* 12/7 晚實機：動畫每一格要網頁畫兩次（影片全黑／全白）再交原生，比網頁直接逐格存還貴。
             沒有重複循環（整段每格各畫一組）時，967 格要 366 秒，網頁逐格只要 37～68 秒 → 不走原生。
             只有動畫正好整數格循環、而且至少重複兩次（畫一份用兩次以上）才走原生 */
          : exactCycle && Math.round(cycleFrames) * 2 <= frames ? Math.round(cycleFrames) : 0;
        const canCompose = isNative() && imageState.img === vids[0]
          && !photoRegionRef.current && !maskImageState && (animStatic || animCycle > 0)
          && !objectsRef.current.some(o => isVideoEl(o.img) || (o.type === 'shape' && isBackdropMask(o.kind)))
          && !hasPhotoFx(baseEdit?.fx)
          && (!baseEdit?.geo || isGeoIdentity(baseEdit.geo))
          && videoExportFormat !== 'mov';
        /* 正式存檔也走原生合成（以前只有測試模式才走）。實機 A/B：967 格 27.6→19.2 秒、SSIM 0.9996、保留聲音；
           HLG（iPhone 預設的 HDR 影片）在 A/B 也驗過（SSIM 0.9967）：原生跟原本的逐格匯出用同一支原生讀取器，
           讀的時候就由系統把 HDR 轉成一般亮度，所以兩條路拿到的畫面一樣。任何一步失敗就照原本的逐格匯出 */
        const auditEligible = !qa || qa?.mode === 'product' || qa?.mode === 'product-jpeg';
        /* 實機驗收用：影片作品沒走原生合成時，把是哪一個條件擋下來寫進穩定性紀錄 */
        if (isNative() && hasVid && !canCompose) {
          const why = [vids.length !== 1 && `${vids.length} 段影片`, imageState.img !== vids[0] && '底不是影片',
            !!photoRegionRef.current && '有照片區', !!maskImageState && '自訂遮罩圖', !animStatic && !animCycle && '有動畫（沒有整數格循環或重複不到兩次，網頁逐格比較快）',
            objectsRef.current.some(o => isVideoEl(o.img)) && '影片物件', objectsRef.current.some(o => o.type === 'shape' && isBackdropMask(o.kind)) && '毛玻璃類遮罩',
            hasPhotoFx(baseEdit?.fx) && '底圖特效', !!baseEdit?.geo && !isGeoIdentity(baseEdit.geo) && '構圖', videoExportFormat === 'mov' && 'MOV 格式'].filter(Boolean).join('、');
          stabilityLog(`ℹ️ 影片沒走原生合成：${why || '其他'}`);
          (globalThis as any).__abaiVideoFallback = `條件：${why || '其他'}`;
        }
        if (vids.length === 1 && (qa?.mode === 'native' || (auditEligible && canCompose))) {
          try {
            const { encodeNativeComposition } = await import('../utils/nativeVideo');
            const candidate = await encodeNativeComposition({
              video: vids[0], canvas: cv, fps, frames, bitrate,
              sdrOnly: false,
              legacyJPEG: qa?.mode === 'product-jpeg',
              /* 靜態作品：參考圖用跟逐格匯出同一個動畫狀態（第 0 秒）畫，每一格都一樣 */
              /* 有動畫時（12/7 CI「原生影片合成失敗」）：第 0 秒蓋住、之後動畫才露出的影片地方，原生不知道該取影片哪一點。
                 參考圖改成動畫元素全部藏起來（GONE）畫 —— 底下整張影片都露出來，每一點對應影片哪裡都知道；
                 每一格真正蓋在上面的東西由「全黑／全白」那兩張負責 */
              /* 12/7 實機：創意拼圖同時有「蓋在影片上的圖案」（第 0 組：全部拿掉，影片整張露出）
                 和「色塊上當窗戶的洞」（第 1 組：洞放大到 12 倍、不動）。只用一組一定漏一種，兩組合併。
                 12/7 晚：1.6 倍在實機第 0 格還是漏 13 萬點 —— 洞的進場動畫第 0 秒還在半路（位置偏移），1.6 倍蓋不到。
                 窗戶裡露出的影片跟洞在哪無關，所以放到蓋滿整張：洞在任何時間、任何位置露出的那一點都量得到 */
              referenceVariants: animStatic ? 1 : 2,
              renderReference: (variant = 0) => {
                const a0: any = qa?.mode === 'native' ? null : buildAnim(0);
                animRef.current = !a0 || animStatic ? a0 : { ...a0, hole: () => variant === 1 ? { k: 12, dx: 0, dy: 0, rot: 0, a: 1 } : GONE, obj: () => GONE, glow: () => GONE, glowLink: () => GONE, link: () => 0 };
                renderToCanvas(cv, scale);
              },
              /* 測試強制走原生（比對用）時，沒循環就整段每格一組（正式存檔不會走到這裡，見 animCycle） */
              cycle: animStatic ? undefined : { frames: animCycle || frames, render: i => { animRef.current = buildAnim((i / fps) % motionTotal); renderToCanvas(cv, scale); } },
              onProgress: f => setVideoProg(Math.min(0.99, f)),
              aborted: () => videoAbortRef.current,
            });
            if (candidate && !videoAbortRef.current && await isPlayableVideo(candidate)) blob = candidate;
          } catch { /* Continue with the frame-exact exporter. */ }
          if (qa) qa.used = !!blob;
          if (!blob && !videoAbortRef.current) setVideoProg(0);
        }
        try {
          if (!blob && !videoAbortRef.current) blob = await encodeCanvasFrames({
            canvas: cv, fps, frames, bitrate,
            type: videoExportFormat === 'mov' ? 'video/quicktime' : 'video/mp4',
            repeatStaticFrames: canCompose && animStatic && (!qa || qa.mode === 'product-repeat') && cv.width * cv.height <= 2_100_000
              && vids[0].videoWidth * vids[0].videoHeight <= 2_100_000,
            draw: async (_i, t, allowRepeat) => {
              const sampleTime = t + .5 / fps;
              const same = allowRepeat ? await readStaticNativeVideoFrame(vids[0], sampleTime, true) : null;
              if (same) return true;
              if (same === null && hasVid) await seekVideosTo(vids, sampleTime);
              animRef.current = shortAudit ? null : buildAnim(t % motionTotal);
              renderToCanvas(cv, scale);
            },
            onProgress: f => setVideoProg(Math.min(0.99, f)),
            aborted: () => videoAbortRef.current,
            audioSources: hasVid ? vids : undefined,   // 原聲：App 裡原生編碼時混進成品
          });
        } catch { blob = null; }
        if (hasVid) playVideos(vids);
        if (!blob && !videoAbortRef.current && hasVid) { await rewindVideos(vids); playVideos(vids); }
        animRef.current = buildAnim(0);
        renderToCanvas(cv, scale);
      }
      if (!blob && !videoAbortRef.current) {
        /* 退到即時錄影（逐格輸出失敗或不支援）：長邊壓回 1280。
           即時錄影要在時間內畫完每一格、編碼器和畫布同時佔記憶體，太大會掉格，iPhone 上甚至可能被系統關掉 */
        scale = Math.min(scale, Math.max(0.001, Math.floor(1280 / Math.max(logicalW, logicalH) * 1000) / 1000));
        renderToCanvas(cv, scale);
        const mime = collageVideoMime(videoExportFormat);
        if(!mime)throw Error('此裝置不支援所選的影片格式');
        /* 動態成品至少 50fps；高幀率影片素材則保留其來源幀率。 */
        const stream = (cv as any).captureStream(videoExportFps || preferredVideoFrameRate(vids));
        exportStream=stream;
        const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: videoBitrateFor(cv.width, cv.height, videoExportFps || preferredVideoFrameRate(vids)) });
        const finishRecording = collectRecording(rec, mime);
        rec.start();
        await new Promise<void>(resolve => {
          const t0 = performance.now();
          const frame = () => {
            const el = (performance.now() - t0) / 1000;
            animRef.current = buildAnim(el % motionTotal);
            renderToCanvas(cv, scale);
            setVideoProg(Math.min(0.99, el / span));
            if (el >= span || videoAbortRef.current) return resolve();
            requestAnimationFrame(frame);
          };
          requestAnimationFrame(frame);
        });
        if (rec.state !== 'inactive') rec.stop();
        if (!videoAbortRef.current) blob = await finishRecording();
      }
      if (!blob) return;
      // 取消：錄到一半的東西直接丟掉，什麼都不改
      if (videoAbortRef.current) return;
      if(!blob.size)throw Error('影片編碼沒有產生資料');
      /* 交給成品頁之前先確認真的播得出來：播不出來就明確報錯，不要顯示一個空白的成功畫面 */
      if(!(await videoReachesEnd(blob, span)))throw Error('影片輸出失敗，請換一個畫質或稍後再試');
      revokeUrl(finalUrlRef.current);
      revokeUrl(finalPreviewRef.current); finalPreviewRef.current = null; setFinalPreview(null);
      const url = URL.createObjectURL(blob);
      finalUrlRef.current = url;
      setFinalIsVideo(true);
      setFinalImage(url);
      if (!sandbox) await saveExportProject('collage',photoUrlRef.current,buildCollageDraft(),id=>{ savedProjectRef.current={id,output:url}; });
      setSaveState('success');
    } catch (e) {
      console.error('動態影片做不出來', e);exportDiag(`creative video failed: ${String((e as any)?.message ?? e)}`);
      setSaveState('idle'); alert('影片儲存失敗，請更換格式後重試');
    } finally {
      exportStream?.getTracks().forEach(track=>track.stop());
      cv.width = 0; cv.height = 0;
      releaseExportFx();
      animRef.current = null;
      setVideoProg(null);
    }
  }, [getLayoutOffsets, imageState, videoProg, buildAnim, motionTotal, renderToCanvas, layout, maskScale, maskImageState, patternType, allVideos,videoExportFormat,videoExportFps,videoExportQuality]);
  /* ── 照片解析度分級（見 utils/photoTiers）─────────────────────────────
     每張照片只留「成品＋預覽目前需要」的解析度。這裡算出每張照片現在需要多少，
     不夠的就從原檔做一張更清楚的換上去：
       ‧ 成品需要多少：跟存檔同一條算式算出成品倍率，照片在成品裡實際佔多大（含格子裡的放大）；
       ‧ 預覽需要多少：目前畫面的倍率（含雙指放大）換成螢幕的實際像素；
     兩者取大。存檔前一定會先等它補齊，所以存出來的成品照樣是完整的清晰度。 */
  /* 分塊存檔（見 utils/tiledExport）：在 App 裡，成品一塊一塊畫、交給原生拼起來，
     不再受網頁單張畫布 4096／1600 萬像素的限制 —— 照片原本多清楚就存多清楚（長邊最多 8192、最多 4000 萬像素）。
     只有「每一塊各畫各的、結果跟整張畫一模一樣」的作品才走：
       ‧ 不含影片；‧ 整體那一層只有逐點的調色（光暈、暗角這類看整張的效果要整張算）；
       ‧ 背景遮罩取樣周圍的距離在每塊多畫的邊（margin）以內。
     其他情況、或分塊時任何一步不行，都照原本整張的方式存 */
  const TILED_MAX_DIM = 8192, TILED_MAX_PIXELS = 40_000_000, TILE_MARGIN_MAX = 512;
  const EDITED_PHOTO_TILE_SIDE = 1536;
  const tiledPlan = (scale: number): { margin: number } | null => {
    if (!isNative()) return null;
    const st = imageStateRef.current, region = photoRegionRef.current;
    if (!st || isVideoEl(st.img) || objectsRef.current.some(o => isVideoEl(o.img))) return null;
    const gfx = simple && region?.globalFx && hasPhotoFx(region.globalFx as PhotoFx) ? region.globalFx as PhotoFx : null;
    if (gfx) {
      const colourKeys = new Set(['lut', 'lutAmount', ...ADJUST_KEYS.map(([k]) => k as string)]);
      /* 整體柔光類（12/7）：原生整體特效開關打開、而且照片都能交給原生時，存檔由原生從整張工作複本算光暈（同預覽），可以分塊。
         原生失敗時不走網頁分塊（光暈跨塊會斷），改走整張存（見存檔流程） */
      const spatialNative = nativeOnFlag('abaiNativeCollageSpatial');
      const colourOnly = Object.entries(gfx).every(([k, v]) => colourKeys.has(k) || !v);
      /* 12/9 ④：整體一般特效（VHS…）由原生在拼好的整張上套，網頁分塊不畫它 → 照片都能交給原生時也可以分塊 */
      if (!colourOnly && !(spatialNative && !!splitGlobalFx(gfx).spatial && !!nativePhotoExportSrcs()) && !(!!splitGlobalWhole(gfx) && !!nativePhotoExportSrcs())) return null;
    }
    const reach = objectsRef.current.reduce((r, o) => o.type === 'shape' && isBackdropMask(o.kind) ? Math.max(r, maskSampleReach(o.kind, o.w, o.h, o) * scale) : r, 0);
    const margin = Math.ceil(Math.max(64, reach + 8));
    return margin <= TILE_MARGIN_MAX ? { margin } : null;
  };
  /** 成品倍率：tiled 時不吃網頁單張畫布的上限，改成分塊存檔的上限 */
  const exportFactor = (tiled: boolean) => {
    const st = imageStateRef.current;
    if (!st || !st.baseW) return 1;
    const rawSize = collageSizeOf(layout, st.originalW, st.originalH, maskScale, canvasRatio);
    const rawLong = Math.max(rawSize.w, rawSize.h);
    const maxDim = tiled ? TILED_MAX_DIM : MAX_FINAL_DIM, maxPx = tiled ? TILED_MAX_PIXELS : MAX_EXPORT_PIXELS;
    let f = rawLong > 0 && rawLong < EXPORT_MIN_DIM ? EXPORT_MIN_DIM / rawLong : 1.0;
    if (rawLong * f > maxDim) f = maxDim / rawLong;
    const area = rawSize.w * f * rawSize.h * f;
    if (area > maxPx) f *= Math.sqrt(maxPx / area);
    return f;
  };
  /* 編輯中背景補的照片解析度照「整張存」的成品算（不為了分塊存檔把照片都留成大張，編輯時記憶體不變）；
     按儲存時才把照片補到分塊成品需要的程度（見 handleSave） */
  const exportScaleNow = () => {
    const st = imageStateRef.current;
    if (!st || !st.baseW) return 1;
    return Math.floor(st.originalW * exportFactor(false)) / st.baseW;
  };
  /** 每張照片（用原始檔的網址當代號）在倍率 scale 下需要的長邊 */
  const tierNeeds = (scale: number) => {
    const need = new Map<string, number>();
    const add = (src: string | undefined, v: number) => { if (src && v > 0 && Number.isFinite(v)) need.set(src, Math.max(need.get(src) || 0, v)); };
    const st = imageStateRef.current, region = photoRegionRef.current, T = latestImageTransform.current;
    if (st && region && T) {
      const off = getLayoutOffsetsRef.current?.();
      const kk = layout === AROUND && off ? Math.max(off.iw / Math.max(1, st.baseW), off.ih / Math.max(1, st.baseH)) : 1;
      const tw = Math.abs(T.w) * kk, th = Math.abs(T.h) * kk;
      const multi = region.multi || region.photos.length > 1;
      const rects = multi ? regionRects(region, Math.abs(T.w), Math.abs(T.h)) : null;
      region.photos.forEach((p, i) => {
        if (!p.src) return;
        if (!multi) { add(p.src, Math.max(tw, th) * scale); return; }
        const cell = rects![i]; if (!cell) return;
        const dw = tw * cell.w * scale, dh = th * cell.h * scale, crop = photoCrop(p, dw, dh), logical = Math.max(p.width || 0, p.height || 0);
        add(p.src, logical * Math.max(dw / Math.max(1e-6, crop.sw), dh / Math.max(1e-6, crop.sh)));
      });
    }
    for (const o of objectsRef.current) if (o.type === 'image' && o.src && o.img && !isVideoEl(o.img))
      add(o.src, Math.max(Math.abs(o.w || 0), Math.abs(o.h || 0)) * scale * Math.max(1, o.imgShapeZoom || 1));
    return need;
  };
  /** 換上更清楚的那一張：只換「畫用的那張」，排版、裁切、復原紀錄都不動 */
  const swapTier = (src: string, img: HTMLImageElement) => {
    let changed = false;
    const old = decodedRegionPhotos.current.get(src);
    if (old && old !== img) {
      decodedRegionPhotos.current.set(src, img);
      if (photoRegionRef.current?.photos.some(p => p.src === src)) warmSeamIdle();
      const bm = regionDrawables.current.get(src); if (bm) { bm.close(); regionDrawables.current.delete(src); }
      forgetPhotoFxSource(old);
      changed = true;
    }
    if (objectsRef.current.some(o => o.src === src && o.img && o.img !== img && !isVideoEl(o.img))) {
      setObjects(list => list.map(o => o.src === src && o.img && o.img !== img && !isVideoEl(o.img) ? { ...o, img } : o));
      changed = true;
    }
    if (changed) setFxTick(n => n + 1);
  };
  /** 把 scale 倍率需要的細節補齊（wait＝等全部做完，存檔前用） */
  const ensureTiers = async (scale: number, wait: boolean, serial = false, skip?: Set<string>, awaitPreview = false): Promise<boolean> => {
    const jobs: Promise<void>[] = [];let swapped = false;const waitList: [string, number][] = [];
    /* 第十六輪（使用者：移動、縮放時模糊，放手才清楚）：創意拼圖手勢中照片改由網頁同一層畫（setWebMotion），
       網頁手上卻只留小張 → 拖著糊、放手換回原生才清楚。網頁也要有「螢幕上看到的那麼細」的一張，
       另外多留 2 倍給手勢中放大。全部照片加起來最多 64MB，超過就不留放大的餘裕、最長邊 2048 */
    const moveNeed = new Map<string, number>();
    if (!wait && !awaitPreview && !simple && nativeLayerRef.current?.active) {
      /* 整張由原生畫時：網頁只有拖佔比、剛改完就縮放那幾下自己畫照片 → 留「螢幕上看到的那麼細」就好，不多留放大的餘裕 */
      const lean = creativeSoloRef.current;
      const own = [...tierNeeds(previewScaleRef.current / SUPERSAMPLE)].filter(([src]) => photoRegionRef.current?.photos.some(p => p.src === src));
      const cap = PREVIEW_TIER_CAP / 1.12, roomy = own.map(([src, v]) => [src, Math.min(cap, v * 2)] as [string, number]);
      const bytes = roomy.reduce((n, [src, v]) => { const im = tierOf(src)?.img, a = im?.naturalWidth ? Math.min(im.naturalWidth, im.naturalHeight) / Math.max(im.naturalWidth, im.naturalHeight) : 1; return n + (v * 1.25) ** 2 * a * 4; }, 0);
      for (const [src, v] of !lean && bytes <= 64 * 1048576 ? roomy : own.map(([s, v]) => [s, Math.min(v, 2048 / 1.12)] as [string, number])) moveNeed.set(src, v);
    }
    for (const [src, required] of tierNeeds(scale)) {
      if (skip?.has(src)) continue;   // 存檔時照片交給原生從原圖畫（P5）：網頁不用補到成品解析度
      const t = tierOf(src);
      if (!t) continue;
      // 復原到比較舊的那一步時物件身上可能是舊的那張：現有最清楚的那張已經夠的話直接換回來
      if (t.tier >= required * 0.98) { if (objectsRef.current.some(o => o.src === src && o.img && o.img !== t.img && !isVideoEl(o.img))) { swapTier(src, t.img); swapped = true; } continue; }
      /* 存檔前（wait）：不要全部同時做。每一張都要先解開一張大圖、再開一張同樣大的畫布縮小，
         六張一起就是好幾百 MB 同時在記憶體裡 —— 儲存時閃退就是這個（見下面最多兩張同時做） */
      if (wait) { waitList.push([src, required]); continue; }
      /* 12/8：原生照片層正在畫這張（照片格子裡的），網頁不用持有大張（同一張照片不佔兩份記憶體；原生模式網頁程序被關的主因）。
         原生層關掉（改回網頁畫）時下面會再補 */
      if (nativeLayerRef.current?.active && photoRegionRef.current?.photos.some(p => p.src === src)) {
        const mv = moveNeed.get(src);
        if (mv && t.tier < mv * 0.98) jobs.push(ensureTier(src, mv).then(img => { if (img && !leavingRef.current) { swapTier(src, img); swapped = true; } }));
        continue;
      }
      /* 預覽最清楚只到長邊 4096（使用者 12/7 同意）：4800 萬像素放大時換成 6144 那一下網頁程序會當。存檔（wait）不受限 */
      const previewNeed = Math.min(required, PREVIEW_TIER_CAP / 1.12);
      if (t.tier >= previewNeed * 0.98) continue;
      jobs.push(ensureTier(src, previewNeed).then(img => { if (img && !leavingRef.current) { swapTier(src, img); swapped = true; } }));
    }
    /* 存檔前：最多同時做兩張（六張一起會爆記憶體，一張一張又太慢；兩張是尖峰只多一點、速度快將近一倍的平衡） */
    if (wait && waitList.length) {
      let next = 0;
      /* 換上去之前一定要解碼完：iPhone 上沒解碼完的圖畫進畫布是一片全透明，那張照片在成品裡就不見了
         （無縫拼圖會露出旁邊照片延伸過來的部分，看起來像被切開、兩張疊在一起） */
      const lane = async () => { while (next < waitList.length) { const [src, required] = waitList[next++]; const img = await ensureTier(src, required); if (img) { try { await img.decode?.(); } catch { /* 解碼失敗就照舊 */ } } if (img && !leavingRef.current) { swapTier(src, img); swapped = true; } } };
      if (serial) await lane();
      else await Promise.all([lane(), lane()]);
    }
    /* 導入時（12/8）：讀取中畫面要等每張都換成預覽要的清楚版本才收，照片一次全部出現，不是先糊再一張一張變清楚 */
    if (awaitPreview && jobs.length) await Promise.all(jobs);
    return swapped;
  };
  const ensureTiersRef = useRef(ensureTiers); ensureTiersRef.current = ensureTiers;
  /* 版面、格子、物件大小、畫面放大有變：停下來、閒下來之後檢查一次（做新的那張要一點時間，不在手指還在動的時候做） */
  useEffect(() => {
    if (!imageState) return;
    let cancelled = false;
    const t = window.setTimeout(() => {
      void awaitPhotoIdle().then(() => {
        if (cancelled || leavingRef.current || imageExportInProgress.current) return;
        // 預覽畫布比螢幕多畫 SUPERSAMPLE 倍（給圖形邊緣用的），照片只要跟螢幕的實際像素一樣細
        const preview = previewScaleRef.current / SUPERSAMPLE;
        void ensureTiersRef.current(Math.max(exportScaleNow(), preview), false);
      });
    }, 350);
    return () => { cancelled = true; clearTimeout(t); };
  }, [imageState, photoRegion, objects, layout, maskScale, canvasRatio, imageTransform, previewScale, viewT]);   // eslint-disable-line react-hooks/exhaustive-deps
  /* 離開拼圖：照片分級自己開的圖、共用卡片縮圖快取裡解開的原圖，一起當場放掉（12/8 晚實機：不放會一路累積） */
  /* 12/8 深夜：拼圖自己開的照片元素（構圖完成換上的新圖、物件照片、照片區快取）離開時一定放掉解碼像素：
     元件卸載後它們要等回收才會放，網頁程序不一定回收（實機回主頁後還留 11～47MB）。只動 <img>，影片不動 */
  useLayoutEffect(() => { reopenGridPreviews(); }, []);   // 12/13：上一個工具關掉時停用了卡片原圖，這次重新開放
  useEffect(() => () => {
    forgetTiered(); releaseGridPreviewCaches(true); trimBackdropMasks();
    const drop = (im: unknown) => { if (im instanceof HTMLImageElement) im.removeAttribute('src'); };
    try { for (const im of decodedRegionPhotos.current.values()) drop(im); decodedRegionPhotos.current.clear(); } catch { /* 放不掉就算了 */ }
    try { for (const o of objectsRef.current) drop((o as any).img); } catch { /* 放不掉就算了 */ }
    drop(maskImageLatest.current?.img);   // 當遮罩用的那張照片（原尺寸，一張約 47MB）
  }, []);
  const isLargeEditedPhotoExport = (area: number) =>
    area > 8_000_000 && !!photoRegionRef.current?.photos.some(photo => hasPhotoFx(photo.fx as PhotoFx | undefined));
  useLayoutEffect(() => {
    if (saveState !== 'processing' || !imageExportInProgress.current || !imageState) return;
    /* 以前只有「大張、要分塊」的成品才先放掉預覽用的畫布。實機看到編輯裡的拼圖（5 張＋無縫＋整體特效，
       成品 770 萬像素、不分塊）每次都在按儲存那一刻被系統關掉：預覽的無縫羽化、拼好的整張、整體特效暫存
       （約 120MB）跟成品同時在記憶體裡。有照片格就一律先放掉，存完回來第一格重建（被成品頁蓋住，看不到） */
    if (!photoRegionRef.current?.photos.length) {
      const raw = collageSizeOf(layout, imageState.originalW, imageState.originalH, maskScale, canvasRatio);
      const factor = exportFactor(false);
      if (!isLargeEditedPhotoExport(raw.w * raw.h * factor * factor) || !tiledPlan(exportScaleNow())) return;
    }

    // The opaque progress layer mounts in this commit. Drop derived preview
    // surfaces before the next paint and before starting full-resolution work.
    releaseRegionPresentation();
    regionBlend.current?.clear();
    regionSceneStamp.current = null;
    creativeSeam.current?.dispose();
    creativeSeam.current = null;
    releaseRegionPreviewFx();
  }, [saveState]); // eslint-disable-line react-hooks/exhaustive-deps
  /** P5：存檔時照片能不能整批交給原生從原圖畫（跟原生照片層同一套條件，另外不接整體設定）。可以就回傳照片的 src（補解析度時跳過） */
  const nativePhotoExportSrcs = (): Set<string> | null => {
    const region = photoRegionRef.current;
    /* 無縫（P4，12/7）：跟預覽同一個測試開關 abaiNativeCollageSeam */
    let seamOk = true; try { seamOk = localStorage.getItem('abaiNativeCollageSeam') !== '0'; } catch { /* 無痕 */ }
    if (!isNative() || !nativeCollageLayerWanted() || !region?.photos.length || (region.seamless && !seamOk) || layout === AROUND || !imageState) return null;
    const gfx = region.globalFx && hasPhotoFx(region.globalFx as PhotoFx) ? region.globalFx as PhotoFx : null;
    /* 整體設定只有逐點顏色（濾鏡＋調節、濾鏡已下載）才接；照片自己有特效也接（整體顏色分開送、最後才套） */
    /* 12/7 B 階段：整體柔光／光暈／朦朧（剛好一種，可再加濾鏡＋調節）也接 —— 跟預覽同一個開關 abaiNativeCollageSpatial */
    const spatialOk = nativeOnFlag('abaiNativeCollageSpatial');
    const why = (w: string) => { (window as any).__abaiNativePhotoExportWhy = w; return null; };
    if (gfx && (!simple || (gfx.lut && !getLoadedLut(gfx.lut)) || !(colourOnlyFx(gfx) || (spatialOk && !!splitGlobalFx(gfx).spatial) || !!splitGlobalWhole(gfx))))
      return why(`整體設定接不了（簡易=${simple}、濾鏡載好=${!gfx.lut || !!getLoadedLut(gfx.lut)}、開關=${spatialOk}、拆分=${JSON.stringify(splitGlobalFx(gfx).spatial)}、鍵=${Object.keys(gfx).filter(k => (gfx as any)[k]).join(',')}）`);
    const simpleOk = simple && !maskImageState && patternType === 'none' && !objectsRef.current.some(o => o.type === 'shape' && isBackdropMask(o.kind));   // 12/8 ③：貼圖／文字／圖形疊在上面照樣網頁畫（跟創意拼圖一樣），只有會取樣底下的背景遮罩不行
    const creativeOk = !simple && !isVideoEl(imageState.img) && !objectsRef.current.some(o => o.type === 'shape' && isBackdropMask(o.kind));
    if (!simpleOk && !creativeOk) return why('版面有遮色片／圖案／物件');
    /* 構圖過的照片：原生畫網頁烤好的那張（寫成原生檔了才接） */
    const ok = region.photos.every(p => !!p.src && !!nativeCellPath(p) &&
      (!p.fx || !hasPhotoFx(p.fx as PhotoFx) || supportsSceneColour(p.fx as PhotoFx) || !!splitPhotoOptics(p.fx as PhotoFx)));
    /* 12/8：照片自己的特效（光學／漏光等逐點／一般特效）跟預覽同一條件交給原生合成（takeExportCell 帶 optics） */
    return ok ? new Set(region.photos.map(p => p.src)) : why('有照片沒有原生檔或特效接不了');
  };
  const handleSave = () => {
    if (!imageState || imageExportInProgress.current) return;
    imageExportInProgress.current = true;
    const audit = (window as Window & { __abaiRawExportAudit?: {
      format: 'png' | 'jpg' | 'heic';
      inspectOriginal: InspectTiledOriginal;
    } }).__abaiRawExportAudit;
    const finalAudit = (window as Window & { __abaiGlobalTileQA?: {
      inspectExport?: (url: string) => Promise<void>;
    } }).__abaiGlobalTileQA;
    const saveFormat = audit?.format ?? imageExportFormat;
    const mark = (step: string) => { if (audit) stabilityLog(`RAW 壓測匯出：${step}`); };
    mark('按下儲存');
    // 按儲存：文字編輯頁一起關掉（存完回來不會還開著）
    setTextSheetId(null); setEditingTextId(null); selectedObjRef.current = null; setSelectedObj(null);
    setSelectedTarget(null);
    setFinalIsVideo(false);
    setSaveState('processing');
    
    setTimeout(async () => {
      try {
        /* 「儲存中」那一層確定畫到螢幕上才開始算 */
        await afterBusyPainted();
        mark('顯示等待畫面');
        // 照片的細節先補到成品需要的程度（見 utils/photoTiers），存出來才跟原圖一樣清楚
        /* 有換上新的那張的話等兩格：物件身上的照片是 React 的狀態，要等它真的換好，下面才畫得到新的 */
        /* 存檔多要 25%：照片要再縮一次才畫進成品，來源只比成品大一點點的話，兩次縮小會讓細節略軟
           （實測少約 6% 的銳利度）。多留這一截，成品就跟用大張原圖畫的一樣清楚 */
        const { originalW, originalH, baseW, baseH } = imageState;
        /* 分塊存檔（見 tiledPlan）：成品可以比網頁單張畫布的上限大。記憶體不夠時面積往下收，收到不比整張存大就不用分塊 */
        let tiled: { margin: number; scale: number; W: number; H: number; maxTileSide: number } | null = null;
        let tiledWhy = '';
        delete (window as any).__abaiNativePhotoExportWhy;   // 沒有原因＝沒擋（測試用 ?? 判斷，不能設成空字串）
        try {
          const small = exportFactor(false);
          let big = exportFactor(true);
          const raw = collageSizeOf(layout, originalW, originalH, maskScale, canvasRatio);
          // Each large effect can hold an extra full-resolution surface. Keep
          // the export resolution and bound the individual composition canvas.
          const largePhotoEffect = isLargeEditedPhotoExport(raw.w * raw.h * small * small);
          if (!(largePhotoEffect || big > small * 1.01)) tiledWhy = `成品不大（整張倍率 ${small.toFixed(3)}、分塊倍率 ${big.toFixed(3)}、${Math.round(raw.w * small)}×${Math.round(raw.h * small)}）`;
          if (largePhotoEffect || big > small * 1.01) {
            const api = await nativeImage();
            const avail = api ? (await api.memory()).available : 0;
            /* 照片補到成品解析度（解開後約 成品像素×4×2）＋每塊的畫布和暫存（約 1600 萬像素×4×4），留 2 倍餘裕 */
            if (avail > 0) {
              const fitPx = (avail / 2 - 16_000_000 * 4 * 4) / 8;
              const area = raw.w * big * raw.h * big;
              if (fitPx < area) big *= Math.sqrt(Math.max(0, fitPx) / area);
              tiledWhy = `可用記憶體 ${Math.round(avail / 1048576)}MB、整張倍率 ${small.toFixed(3)}、分塊倍率 ${big.toFixed(3)}`;
            }
            if (largePhotoEffect || big > small * 1.01) {
              if (largePhotoEffect) big = Math.max(small, big);
              const scale = Math.floor(originalW * big) / baseW;
              const plan = tiledPlan(scale);
              if (plan) {
                const g = layoutGeometry(layout, baseW * scale, baseH * scale, maskScale, canvasRatio);
                tiled = { margin: plan.margin, scale, W: Math.max(1, g.cw | 0), H: Math.max(1, g.ch | 0), maxTileSide: largePhotoEffect ? EDITED_PHOTO_TILE_SIDE : TILE_MAX_SIDE };
              }
            }
          }
          /* 12/7：照片交給原生合成（P5）只寫在分塊這條路，成品不大時從來沒走到（實機一直是「沒用分塊（成品不大）」）。
             照片能交給原生時，成品不大也走同一條路（整張當一塊），存檔才會跟預覽同一套原生算法 */
          if (!tiled && nativePhotoExportSrcs()) {
            const scale = Math.floor(originalW * small) / baseW, plan = tiledPlan(scale);
            if (plan) {
              const g = layoutGeometry(layout, baseW * scale, baseH * scale, maskScale, canvasRatio);
              tiled = { margin: plan.margin, scale, W: Math.max(1, g.cw | 0), H: Math.max(1, g.ch | 0), maxTileSide: TILE_MAX_SIDE };
            } else tiledWhy += '；照片可交給原生但分塊規劃不成立';
          }
        } catch (e) { tiled = null; tiledWhy = `判斷分塊時出錯：${String((e as Error)?.message ?? e).slice(0, 100)}`; }
        const memoryBound = tiled?.maxTileSide === EDITED_PHOTO_TILE_SIDE;
        /* P5：分塊存檔、照片格子都能交給原生（跟原生照片層同一套條件；沒有整體設定）→ 照片由原生從原圖畫進成品，
           網頁不補照片解析度（3 張 4800 萬像素存檔時網頁要補到長邊 6144、讀回 143MB，閃退的就是這一段）。
           畫的時候只要有一格網頁沒辦法交出去，整次改走原本的存法（先補齊照片再存），不會存出糊的照片 */
        if (!tiled) (window as any).__abaiNativePhotoExportWhy = `這次存檔沒用分塊（${tiledWhy || '成品不大'}）${(window as any).__abaiNativePhotoExportWhy ? '；' + (window as any).__abaiNativePhotoExportWhy : ''}`;
        const nativePhotoSrcs = tiled ? nativePhotoExportSrcs() : null;
        mark('開始補齊照片');
        if (await ensureTiersRef.current((tiled ? tiled.scale : exportScaleNow()) * 1.25, true, memoryBound, nativePhotoSrcs ?? undefined)) await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        mark('照片已補齊');
        if (tiled) {
          animRef.current = null;
          const t = tiled;
          let firstTile = true;
          const run = (nativePhotos: boolean) => exportTiled(t.W, t.H, t.margin, (c, win) => {
            if (firstTile) mark('開始繪製第一塊');
            renderTileRef.current(c, t.scale, win);
            if (firstTile) mark('第一塊已繪製');
            firstTile = false;
          }, saveFormat === 'jpg' ? 'jpeg' : saveFormat, saveFormat === 'jpg' ? 1 : 0.97, t.maxTileSide, audit?.inspectOriginal, nativePhotos, nativePhotos ? nativeExportGlobal.current : null, nativePhotos ? nativeExportSpatial : null, nativePhotos ? nativeExportSeries : null);
          const rg = photoRegionRef.current?.globalFx;
          const rgFx = nativePhotoSrcs && simple && rg && hasPhotoFx(rg as PhotoFx) ? rg as PhotoFx : null;
          /* 整體有柔光／光暈：顏色那一段照舊接在照片色表後面，光暈那一段交給原生從整張的小工作複本算（同預覽） */
          const rgSeries = rgFx && !colourOnlyFx(rgFx) ? splitGlobalWhole(rgFx) : null;
          const rgSplit = rgFx && !colourOnlyFx(rgFx) && !rgSeries ? splitGlobalFx(rgFx) : null;
          let nativeExportSpatial: NativeExportSpatial | null = null;
          let nativeExportSeries: Record<string, number> | null = null;
          if (rgSplit?.spatial) {
            const wk = nativeSpatialWorking(glowFirst(rgSplit.spatial) ? null : rgSplit.colour);
            if (wk) {
              const bytes = new Uint8Array(wk.data.buffer, wk.data.byteOffset, wk.data.byteLength); let bin = '';
              for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
              nativeExportSpatial = { fx: rgSplit.spatial, w: wk.w, h: wk.h, data: btoa(bin) };
            }
          }
          nativeExportGlobal.current = rgSeries ? rgSeries.colour : rgSplit ? rgSplit.colour : rgFx;
          nativeExportSeries = rgSeries ? rgSeries.fx : null;
          nativeExportTakesGlobal.current = !!rgFx;
          /* 光暈那一段的工作複本做不出來：不能只交顏色（成品會少了光暈），整次改走原本的存法 */
          const spatialMissing = !!rgSplit?.spatial && !nativeExportSpatial;
          if (spatialMissing) { stabilityLog('⚠️ 整體特效的工作複本做不出來，存檔改走原本的存法'); (window as any).__abaiNativePhotoExportWhy = `整體特效的工作複本做不出來（${spatialWorkFail}）`; }
          let res: Awaited<ReturnType<typeof run>>;
          try { res = spatialMissing ? null : await run(!!nativePhotoSrcs); } finally { nativeExportGlobal.current = null; nativeExportTakesGlobal.current = false; }
          if (nativePhotoSrcs) {
            (window as any).__abaiNativePhotoExport = res ? 'ok' : lastTiledFailure;
            if (res) stabilityLog(`ℹ️ 存檔照片交給原生合成（${nativePhotoSrcs.size} 張）`);
            else {
              stabilityLog(`⚠️ 存檔照片交給原生沒成功，改走原本的存法：${lastTiledFailure}`);
              releaseExportFx();
              if (await ensureTiersRef.current(t.scale * 1.25, true, memoryBound)) await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
              firstTile = true;
              /* 整體柔光類：網頁分塊算不對（光暈跨塊會斷），直接改走下面的整張存 */
              res = rgSplit?.spatial || rgSeries ? null : await run(false);   // 12/9 ④：整體一般特效同理（VHS 跨塊會斷），改走整張存
            }
          }
          releaseExportFx();
          if (res) {
            stabilityLog(`ℹ️ 創意拼圖分塊存檔：${t.W}×${t.H}（${(t.W * t.H / 1e6).toFixed(1)}MP）`);
            revokeUrl(finalUrlRef.current);
            revokeUrl(finalPreviewRef.current); finalPreviewRef.current = res.preview; setFinalPreview(res.preview);
            finalUrlRef.current = res.url;
            if (finalAudit?.inspectExport) await finalAudit.inspectExport(res.url).catch(() => {});
            setFinalImage(res.url);
            if (!sandbox) await saveExportProject('collage',photoUrlRef.current,buildCollageDraft(),id=>{ savedProjectRef.current={id,output:res.url}; });
      setSaveState('success');
            return;
          }
          stabilityLog(`創意拼圖分塊存檔沒成功，改用整張存（${t.W}×${t.H}）：${lastTiledFailure}`);
          // 照片可能補得比整張存需要的大：不影響畫質，下面照原本的方式存
        }
        
        // 1. 用原解析度算拼圖的總尺寸
        const rawSize = collageSizeOf(layout, originalW, originalH, maskScale, canvasRatio);

        /* 兩道保險，缺一不可：
             ① 最長邊 ≤ 4096（Safari Mobile 的單邊上限）
             ② 總像素 ≤ MAX_EXPORT_PIXELS（真正會爆的是面積不是邊長）
           而且量的是「拼完之後的畫布」不是原圖 —— 拿原圖量的話，
           四周包圍那種畫布是原圖的 1.67 倍寬高，會整個超出去。 */
        const rawLong = Math.max(rawSize.w, rawSize.h);
        /* 先拉到底線解析度（見 EXPORT_MIN_DIM），再吃上面那兩道上限 ——
           順序不能反，不然小圖永遠碰不到底線。 */
        let finalScale = rawLong > 0 && rawLong < EXPORT_MIN_DIM ? EXPORT_MIN_DIM / rawLong : 1.0;
        if (rawLong * finalScale > MAX_FINAL_DIM) finalScale = MAX_FINAL_DIM / rawLong;
        const area = rawSize.w * finalScale * rawSize.h * finalScale;
        if (area > MAX_EXPORT_PIXELS) finalScale *= Math.sqrt(MAX_EXPORT_PIXELS / area);

        /* 記憶體保險：存檔前問 iPhone 還剩多少記憶體。成品畫布加上合成的暫存大約要「成品像素 × 4 位元組 × 6」，
           剩的不到它的 2 倍就把成品解析度降一點（最多降到 6 成），不硬撐到被系統關掉（閃退） */
        try {
          const api = await nativeImage();
          if (api) {
            const { available } = await api.memory();
            const need = rawSize.w * finalScale * rawSize.h * finalScale * 4 * 6;
            /* 下限：有任何一張原圖長邊達 4000 就不低於 4096，全部都不到 4000 就不低於 2560（原本就比下限小的維持原樣） */
            const photosLong = Math.max(0, ...(photoRegionRef.current?.photos || []).map(ph => Math.max(ph.width || 0, ph.height || 0)));
            const floorLong = photosLong >= 4000 ? 4096 : 2560, curLong = rawLong * finalScale;
            const minK = curLong > floorLong ? floorLong / curLong : 1;
            if (available > 0 && available < need * 2 && minK < 1) {
              const k = Math.max(minK, Math.sqrt(available / (need * 2)));
              finalScale *= k;
            }
          }
        } catch { /* 網頁版沒有這支 */ }
        const exportW = Math.floor(originalW * finalScale);
        const exportScale = exportW / baseW;

        const exportCanvas = document.createElement('canvas');
        /* 存成圖片時一律用「靜態的那一張」：所有元素都在自己的原位、
           原尺寸。不然會存到動畫半途，位置跟編輯時看到的對不上。 */
        animRef.current = null;
        renderToCanvasRef.current(exportCanvas, exportScale);
        releaseExportFx();
        // 用所選格式編碼，再持有 blob 網址，避免 dataURL 額外的字串記憶體。
        const url = saveFormat==='heic'?await exportHeic(exportCanvas):await canvasToUrl(exportCanvas,saveFormat==='jpg'?'image/jpeg':'image/png',1);
        // 兩條路都轉不出來（見 canvasToUrl）——當成失敗收掉，不要停在「正在存檔」
        if (!url) throw new Error('導出的圖轉不出來');
        revokeUrl(finalUrlRef.current);
        revokeUrl(finalPreviewRef.current); finalPreviewRef.current = null; setFinalPreview(null);
        finalUrlRef.current = url;
        if (finalAudit?.inspectExport) await finalAudit.inspectExport(url).catch(() => {});
        setFinalImage(url);
        if (!sandbox) await saveExportProject('collage',photoUrlRef.current,buildCollageDraft(),id=>{ savedProjectRef.current={id,output:url}; });
      setSaveState('success');
        
        // 明確清掉
        exportCanvas.width = 0; exportCanvas.height = 0;
      } catch (e) {
        console.error("Failed to save collage", e);
        setSaveState('idle');
      } finally {
        releaseExportFx();
        imageExportInProgress.current = false;
      }
    }, 150);
  };

  /* ── 動畫頁的讓位 ────────────────────────────────────────────
     播放列浮在畫面下緣，會壓到預覽圖。進動畫頁時把圖往上讓開：
       ① 上方還有空白 → 純粹往上移（圖不變小，最自然）
       ② 空白不夠 → 剩下的差額用「從頂部往內縮」補（頂部位置不動）
     兩段都是 CSS transform，所以是流暢的過場，不會重新排版也不會重畫。 */
  /* 播放列自己離工具欄頂部 12px（bottom-3）。圖片離播放列也要一樣是 12px，
     所以要讓開的高度 ＝ 12（下） ＋ 播放列高度 ＋ 12（上）。 */
  const MOTION_CLEAR = 12 + 54 + 12;
  const motionUiOn = activeTab === 'motion' && !!imageState;
  const { mLift, mScale } = (() => {
    if (!motionUiOn || !baseCss || !stageSize.h) return { mLift: 0, mScale: 1 };
    const Hc = baseCss.h; // 動畫目的地只依 1 倍畫布計算，與出發倍率無關。
    /* 圖是以「舞台中心」為準置中的（外面那層有 p-4，但上下對稱所以中心不變），
       所以圖的下緣＝舞台中心 ＋ Hc/2，而播放列的上緣＝舞台底部 − MOTION_CLEAR。 */
    const overlap = Hc / 2 - stageSize.h / 2 + MOTION_CLEAR;
    if (overlap <= 0) return { mLift: 0, mScale: 1 };
    const free = Math.max(0, (stageSize.h - 32 - Hc) / 2);   // 圖上方還剩多少空白（扣掉 p-4）
    const lift = Math.min(overlap, free);
    const remain = overlap - lift;
    return { mLift: lift, mScale: remain > 0 ? Math.max(0.5, (Hc - remain) / Hc) : 1 };
  })();
  const MOTION_EASE = 'cubic-bezier(0.22, 0.61, 0.36, 1)';
  // 一個幾何終點：不要同時對寬高與子層 scale 做插值（兩者相乘會造成二段加速）。
  const displayScale = motionUiOn ? mScale : viewT.k;
  const oneImage = fitDensity();
  const displayY = motionUiOn ? Math.round(-mLift - (baseCss?.h || 0) * (1 - mScale) / 2) : viewT.ty;

  const selectedPattern = holes.find(h => h.id === selectedTarget);
  /** 圖案選取虛線框的幾何。React 畫框與拖曳中直接改框（livePatternPaintRef）共用同一份算法，放手時不會跳一下 */
  const patternFrame = (h: any, off: NonNullable<ReturnType<typeof getLayoutOffsets>>) => {
    const size=getHoleSize(h);
    const px=off.cw/Math.max(1,(baseCss?.w || off.cw)*displayScale);
    const ink=isTextHole(holeType) ? glyphInk(holeType,holeGlyph(holeType,customText,h),size) : null;
    const box=ink ? {x:-ink.w/2,y:-ink.h/2,w:ink.w,h:ink.h} : patternPathBounds(holeType,size);
    const side=!h.side || h.side==='both' ? selectedPatternSide : h.side;
    const mask=side==='mask', pad=ink ? 8*(imageState?.globalScale || 1) : 4*px;
    // clip：只有四周包圍要把框剪在遮罩那一圈裡；並排排版的圖案可以跨過交界，框要整個看得到
    return {box,pad,mask,clip:mask&&layout===AROUND,angle:h.angle ?? holeAngle,x:h.x+(mask?off.mx:off.ix),y:h.y+(mask?off.my:off.iy)};
  };
  /** 畫布座標裡，一個螢幕點等於多少（選取框換算螢幕長度用） */
  const framePx = (off: { cw: number }) => off.cw / Math.max(1, (baseCss?.w || off.cw) * displayScale);
  livePatternPaintRef.current = () => {
    if (canvasRef.current) renderToCanvasRef.current(canvasRef.current, previewScaleRef.current);
    const rect = patternFrameRectRef.current, live = liveHolesRef.current, off = getLayoutOffsets();
    const h = live && off ? live.find(z => z.id === chromeSelectionRef.current.selectedTarget) : null;
    if (!rect || !h || !off) return;
    const f = patternFrame(h, off);
    rect.setAttribute('x', String(f.box.x-f.pad)); rect.setAttribute('y', String(f.box.y-f.pad));
    rect.setAttribute('width', String(f.box.w+f.pad*2)); rect.setAttribute('height', String(f.box.h+f.pad*2));
    { const u = framePx(off), l = frameLine((f.box.w+f.pad*2)/u, (f.box.h+f.pad*2)/u, { rot: f.angle }); rect.setAttribute('stroke-dasharray', l.strokeDasharray!); rect.dataset.frameSnap = l['data-frame-snap']; }
    rect.setAttribute('transform', `translate(${f.x} ${f.y}) rotate(${f.angle})`);
    snapFrame(rect);
    const g = patternFrameGroupRef.current;
    if (g) { if (f.clip) g.setAttribute('mask', 'url(#creative-pattern-selection-clip)'); else g.removeAttribute('mask'); }
  };
  const displayAngle = selectedPattern?.angle ?? holeAngle;
  const displayHoleSize = selectedPattern
    ? Math.max(0, Math.min(100, ((25 + holeSize * 1.25) * (selectedPattern.localScale || 1) - 25) / 1.25))
    : holeSize;
  const patchSelectedPattern = (patch: Record<string, number>) => {
    setHoles(prev => prev.flatMap(h => {
      if (h.id !== selectedTarget) return [h];
      if (h.side && h.side !== 'both') return [{...h,...patch}];
      const side=selectedPatternSide === 'mask' ? 'mask' : 'image';
      return [{...h,...patch,side}, {...h,id:h.id+'_paired',side:side==='mask'?'image':'mask'}];
    }));
  };
  const handleHoleSizeChange = (val: number) => {
    if (!selectedPattern) { setHoleSize(val); onPatternSizeTuned?.(holeType, val); return; }
    const localScale = (25 + val * 1.25) / (25 + holeSize * 1.25);
    patchSelectedPattern({ localScale });
  };

  const handleAngleChange = (val: number) => {
    if (selectedPattern) {
      patchSelectedPattern({ angle: val });
      return;
    }
    setHoles(prev => rotateAllHoles(prev, holeAngle, val));   // utils/collageActions（原生拼圖畫面同一份）
    setHoleAngle(val);
  };

  const ratioControls = <div className="flex flex-col min-w-0" data-photo-ratio-control>
    <span className="text-[10px] font-bold text-[#888] mb-2 tracking-widest">比例</span>
    <div className="h-9 grid grid-cols-5 gap-1 bg-[#111] border border-[#222] p-1 rounded-[6px]">
      {CANVAS_RATIO_BUTTONS.map(([label,portrait,landscape])=><button key={label} onClick={()=>ratioSmoothly(nextCanvasRatio(ratioRun.current?.target??ratioWay.current?.target??canvasRatio,portrait,landscape,!!photoRegion?.landscape) as CanvasRatio)} className={`min-w-0 rounded-[3px] text-[9px] font-bold tabular-nums ${ratioButtonActive(ratioPick??canvasRatio,portrait,landscape)?'bg-white text-black':'text-[#777]'}`}>{label}</button>)}
    </div>
  </div>;
  const layoutThumbnail=(rects:any[],active=false,large=false) => large?<svg viewBox="0 0 100 100" className="w-full h-full text-white/60">
    {rects.map((r,i)=><rect key={i} x={r.x*100+4} y={r.y*100+4} width={r.w*100-8} height={r.h*100-8} rx={4} fill={r.squareOverlay||r.overlayAspect?'#111':'currentColor'} fillOpacity={r.squareOverlay||r.overlayAspect?1:.1} stroke="currentColor" strokeWidth="2.5"/>)}
  </svg>:<svg viewBox="0 0 24 24" className={`w-5 h-5 mx-auto transition-[color,transform] ${active?'scale-110':''}`} fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round">
    {rects.map((r,i)=><rect key={i} x={2+r.x*20} y={2+r.y*20} width={r.w*20} height={r.h*20} fill={r.squareOverlay||r.overlayAspect?'#111':undefined}/>)}
  </svg>;
  const applyPhotoTemplate=(count:number,index:number)=>switchSmoothly(()=>{
    if(photoRegionRef.current)commitRegion(changePhotoTemplate(photoRegionRef.current,count,index));
    (setRegionAll(false),setSelectedRegionPhoto(null));setBaseSelected(false);
  });
  const photoLayoutTimerRef=useRef<number | undefined>(undefined);
  useEffect(()=>()=>window.clearTimeout(photoLayoutTimerRef.current),[]);
  const changePhotoLayoutOpen=(open:boolean)=>{
    // 幾何過渡期間保持完整的場景：每個動畫畫格都不清畫布、不做中間合成、不重新編碼照片
    window.clearTimeout(photoLayoutTimerRef.current);
    motionTransitionUntilRef.current=0;
    forceFullPreviewRef.current=true;
    if(canvasRef.current)renderToCanvasRef.current(canvasRef.current,previewScaleRef.current);
    forceFullPreviewRef.current=false;
    const deadline=performance.now()+340;
    motionTransitionUntilRef.current=deadline;
    setPhotoLayoutOpen(open);
    photoLayoutTimerRef.current=window.setTimeout(()=>{
      if(motionTransitionUntilRef.current!==deadline)return;
      motionTransitionUntilRef.current=0;
      if(canvasRef.current)renderToCanvasRef.current(canvasRef.current,previewScaleRef.current);
    },350);
  };
  const photoLayoutControls=photoRegion && <div className="flex flex-col min-w-0" data-photo-layout-control>
    <span className="text-[10px] font-bold text-[#888] mb-2 tracking-widest">圖片排版</span>
    <div className="h-9 grid grid-cols-5 gap-1 bg-[#111] border border-[#222] p-1 rounded-[6px]">
      {quickPhotoTemplateIndices(photoRegion.photos.length).map(i=>{const t=photoTemplates(photoRegion.photos.length)[i];return <button key={i} disabled={!t}
        aria-label={t?.name||'無排版'} data-photo-template={i} onClick={()=>applyPhotoTemplate(photoRegion.photos.length,i)}
        className={`rounded-[3px] flex items-center justify-center focus:outline-none active:scale-95 transition-[color,transform] ${photoRegion.templateIndex===i?'text-white':'text-[#444]'} disabled:opacity-20`}>{t?layoutThumbnail(t.rects,photoRegion.templateIndex===i):null}</button>;})}
      <button aria-label="所有圖片佈局" aria-expanded={photoLayoutOpen} onClick={()=>changePhotoLayoutOpen(true)} className="text-[#444] flex items-center justify-center focus:outline-none active:scale-95 transition-[color,transform]"><svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor"><circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/></svg></button>
    </div>
  </div>;
  const seamlessControls=(photoRegion && photoRegion.photos.length>1 && seamlessPhotoBase(photoRegion) && <div className="space-y-3" data-creative-seamless>
                    <span className="text-[10px] font-bold text-[#888]">無縫拼圖</span>
                    {/* 停在 0（無縫關著）時 GPU 那張畫布本來不會預熱：從 0 拉開的第一格要當場把每張原圖傳上 GPU、
                        編譯著色器，就是「從 0 開始拖會卡一下」。滑桿一出現在畫面上，就趁空檔先預熱一次
                        （只在打開這一頁時才做，不會每種版面都一直佔著 GPU）。 */}
                    <IdleOnce k={photoRegion.photos.map(p=>p.src).join('|')} run={warmSeamNow} visible={seamSliderShown}/>
                    {/* 只有軌道左右往內收（標題、上下位置不變）：貼滿整排太長，兩端也難拖 */}
                    <div className="px-3">
                      <RegionLiveRange value={creativeSeamlessSliderValue(photoRegion)} onStart={()=>{seamLiveRef.current=true;}}
                        /* 拖動中只換融合量：已經直接顯示的那層 GPU 畫面自己重畫就好（跟跨頁拼圖一樣），
                           不重畫整張主畫布的所有物件、遮罩。剛從「關」拉到「開」的那一下、或那層還沒出現時才整張重畫 */
                        onChange={v=>{const cur=photoRegionRef.current!,next=withCreativeSeamlessAmount(cur,v);
                          /* 12/10 使用者回報「第一次調無縫閃一下、調到 0 全部變原圖」：原生單一畫面開著時無縫也由原生畫，
                             不走網頁 GPU 那層（蓋在原生上、交接時閃），每格直接交給原生 */
                          if(nativeLayerRef.current?.isSolo){commitRegion(next,true);return;}   // 12/22：以前問的是「正在畫的那張」，滑桿這時沒有在畫 → 永遠是否，還是走了網頁那層
                          /* 有整體效果（編輯的拼圖「全部照片」）：每一格重拼＋GPU 套一次效果，直接蓋在預覽上（效果全程即時，不切格子、不整張重畫兩次）。
                             手停下來才正式重畫一次，結果一模一樣 */
                          const gfx=simple&&cur.globalFx&&hasPhotoFx(cur.globalFx as PhotoFx)?cur.globalFx as PhotoFx:null;
                          if(gfx&&cur.seamless&&next.seamless){photoRegionRef.current=next;
                            if(!seamAmountRaf.current){const tick=()=>{if(!frameBudgetOk()){seamAmountRaf.current=requestAnimationFrame(tick);return;}seamAmountRaf.current=0;runMeasured(()=>{if(!showGlobalOverlay(gfx,true))regionPaintRef.current();});};seamAmountRaf.current=requestAnimationFrame(tick);}
                            if(globalSettle.current)clearTimeout(globalSettle.current);
                            globalSettle.current=window.setTimeout(()=>{globalSettle.current=0;hideGlobalOverlay();globalLast.current=null;commitRegion(photoRegionRef.current!,true);},280);
                            return;}
                          if(cur.seamless&&next.seamless&&creativeSeam.current){photoRegionRef.current=next;seamPendingAmount.current=next.seamlessAmount||0;
                            if(!seamAmountRaf.current)seamAmountRaf.current=requestAnimationFrame(()=>{seamAmountRaf.current=0;
                              /* 另一側遮罩底下也有一份照片（畫在主畫布上）時，要整張重畫它才會跟著即時變 */
                              if(creativeSeam.current?.secondPiece||!creativeSeam.current?.updateLiveAmount(seamPendingAmount.current))regionPaintRef.current();});
                            return;}
                          commitRegion(next,true);}}
                        onCommit={()=>{seamLiveRef.current=false;finishRegionEdit();}}/>
                    </div>
                  </div>);
  const uploadRegionPhotos=async(e:React.ChangeEvent<HTMLInputElement>)=>{
    const files=Array.from(e.target.files||[]) as File[];e.target.value='';if(!files.length)return;
    const old=photoRegionRef.current;if(!old)return;
    const empty=old.photos.map((p,i)=>!p.src?i:-1).filter(i=>i>=0);
    const first=regionUploadIndex.current;const slots=[first,...empty.filter(i=>i!==first)];
    try{
      const normalized=await normalizeImageFiles(files.slice(0,slots.length));
      const photos=await Promise.all(normalized.map(f=>{
        const src=ownUrl(f);
        return openTiered(src,f.type,TIER_MULTI_START).then(t=>{decodedRegionPhotos.current.set(src,t.img);return {src,width:t.ow,height:t.oh};})
          .catch(()=>{URL.revokeObjectURL(src);throw Error('圖片無法讀取');});
      }));
      // 解碼期間使用者選了別的版面的話，不要蓋掉
      if(photoRegionRef.current!==old)return;
      commitRegion({...old,photos:old.photos.map((p,i)=>slots.includes(i)?photos[slots.indexOf(i)]||p:p)});
    }catch(error){console.error(error);alert('圖片讀取失敗，請重新選擇圖片');}
  };

  /* 每一頁的內容做成函式：平常只有打開的那一頁會畫；PanelWarmup 趁空檔把其他頁先建立一次（第一次點才不會慢） */
  const tabPanels: Record<string, () => React.ReactNode> = {};
  const photoTabs = (el: React.ReactElement) => { for (const id of ['filter', 'tune', 'effect']) tabPanels['photo:' + id] = () => React.cloneElement(el as any, { adjustSub: id }); return el; };
  const tabPanel = (id: string, make: () => React.ReactNode) => { tabPanels[id] = make; return activeTab === id ? make() : null; };
  return (
    <div onPointerDownCapture={()=>deferHeavyWork(600)} onClickCapture={()=>deferHeavyWork(600)} className={`safe-top flex flex-col h-[100dvh] w-full bg-[#0A0A0A] text-white font-sans overflow-hidden ${parentOwnsImportCover ? '' : 'animate-in fade-in duration-300'}`}>
      {importBusy && !parentOwnsImportCover && createPortal(
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black" data-creative-import-loading="1">
          <ImportSpinner belowStatusBar />
        </div>, document.body)}
      <style>{`
        .no-select {
            -webkit-user-select: none !important;
            -moz-user-select: none !important;
            -ms-user-select: none !important;
            user-select: none !important;
        }
        .no-callout {
            -webkit-touch-callout: none !important;
            -webkit-user-select: none !important;
            -moz-user-select: none !important;
            -ms-user-select: none !important;
            user-select: none !important;
        }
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
        .interactive-area {
            touch-action: none;
        }
        .main-canvas-container {
            position: relative;
            width: 100%;
            height: 100%;
            display: flex;
            align-items: center;
            justify-content: center;
        }
        .no-scrollbar::-webkit-scrollbar { display: none; }
        /* 捲到頂／底就停住，不要再彈回來（iOS 橡皮筋） */
        .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; overscroll-behavior: none; }
        /* 圖片編輯那一頁的滑桿：跟「編輯」「經典拼圖」用同一組樣式，連軌道與圓點都一樣。
           這一份是從 GridLayoutTool 逐字複製過來的 —— 那顆面板是共用元件，
           樣式卻寫在各自的 <style> 裡，少這一份就會退回瀏覽器原生滑桿。 */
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
        .custom-range::-webkit-slider-thumb:active { transform: scale(1.15); }
        .custom-range::-moz-range-track { height: 2px; background: #333; border-radius: 2px; }
        .custom-range::-moz-range-thumb {
          height: 15px; width: 15px; border-radius: 50%;
          background: #fff; border: none; cursor: pointer;
        }
        /* 跟 styles.css 那一份保持一致：軌道 6px、圓角到底（比較寬的那種） */
        /* 觸控範圍只靠「圓點本身變寬」來加大：圓點的框拉寬成兩倍，
           但白點是用漸層畫在正中央的 14px —— 看起來一模一樣，
           手指落在白點左右一段距離內都抓得到。元件的高度、外距一律不動，
           所以版面（上下間距、跟旁邊按鈕的對齊）完全不受影響。 */
        .premium-slider { --thumb-w: 14px; -webkit-appearance: none; appearance: none; width: 100%; height: 16px; background: transparent; outline: none; touch-action: pan-y; cursor: pointer; -webkit-tap-highlight-color: rgba(0,0,0,0); }
        .premium-slider::-webkit-slider-runnable-track { height: 2px; border-radius: 2px;
          background: linear-gradient(to right, rgba(0,0,0,0) 7px, #333 7px, #333 calc(100% - 7px), rgba(0,0,0,0) calc(100% - 7px)); }
        /* 圓點的框＝白點的兩倍（28px），白點還是畫在正中央的 14px。
           框寬 28 = 2×外擴(7) + 白點(14)，所以白點的行程一點都沒變：
           拉到底時白點邊緣照樣貼齊軌道兩端，只是左右各多 7px 抓得到。 */
        .premium-slider::-webkit-slider-thumb { -webkit-appearance: none; width: 14px; height: 14px; border: none; border-radius: 50%; margin-top: -6px; cursor: pointer; background: #fff; }
        .premium-slider::-moz-range-track { height: 2px; background: #333; border-radius: 2px; }
        .premium-slider::-moz-range-thumb { width: 14px; height: 14px; border: 0; border-radius: 50%; background: #fff; cursor: pointer; }
        /* 細軌道 ＋ 大圓點：軌道跟「編輯」的濾鏡滑桿一樣細，圓點取畫面上最大的那一顆 */
        .slim-slider { --thumb-w: 14px; -webkit-appearance: none; appearance: none; width: 100%; height: 16px; background: transparent; outline: none; touch-action: pan-y; cursor: pointer; -webkit-tap-highlight-color: rgba(0,0,0,0); }
        .slim-slider::-webkit-slider-runnable-track { height: 2px; background: #333; border-radius: 2px; }
        /* 同上：框拉寬到 32px，白點還是畫在正中央的 16px */
        .slim-slider::-webkit-slider-thumb { -webkit-appearance: none; width: 14px; height: 14px; border-radius: 50%; background: #fff; border: none; margin-top: -6px; cursor: pointer; }
        .slim-slider::-moz-range-track { height: 2px; background: #333; border-radius: 2px; }
        .slim-slider::-moz-range-thumb { width: 14px; height: 14px; border: 0; border-radius: 50%; background: #fff; cursor: pointer; }

        /* 圓球跟經典拼圖的顏色滑桿一致：沿用原生 thumb + accent-color，不自己畫 */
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
      `}</style>

      {/* 匯出影片的進度。用同一條算圖管線一格一格畫，所以會花一點時間。 */}
      {saveState !== 'success' && videoProg !== null && (
        <BusyLayer className="z-[116] bg-black flex flex-col items-center justify-center gap-4">
          <div className="w-12 h-12 border-4 border-white/10 border-t-white rounded-full animate-spin" />
          {/* 轉圈固定在正中央，進度、字、取消鍵掛在下方 */}
          <div style={{ position: 'absolute', left: 0, right: 0, top: 'calc(50% + 40px)' }} className="flex flex-col items-center gap-4">
          <span className="text-[11px] tracking-[0.3em] text-white/60 tabular-nums">{Math.round(videoProg * 100)}%</span>
          <span data-busy-label className="text-[11px] text-white/50 tracking-widest">正在匯出影片</span>
          <button
            onClick={() => { videoAbortRef.current = true; }}
            className="mt-2 px-6 h-10 rounded-full border border-white/20 bg-white/5 text-white text-[11px] font-bold tracking-widest hover:bg-white/10 active:scale-95 transition-all"
          >
            取消匯出
          </button>
          </div>
        </BusyLayer>
      )}

      {/* IG 貼文預覽：跟經典拼圖共用 components/IgPreview.tsx。
          創意拼圖是兩篇 —— 上面圖片版、下面影片版。
          跟真的 IG 動態牆一樣「一篇接一篇往下捲」，滑多少算多少，
          不是一頁一頁地吸過去（所以沒有 scroll-snap）。
          歌是共用的（走 igMusic），帳號、數字、按讚各自獨立（走 slot）。 */}
      {igPreview && (
        <div
          className="fixed inset-0 z-[120] bg-black overflow-y-auto animate-in fade-in duration-200"
          /* none 而不是 contain：contain 只擋住「傳給外層」，自己還是會橡皮筋。
             已經在第一篇的最上面時再往上拉，畫面不該有任何位移。 */
          style={{ overscrollBehavior: 'none', scrollbarWidth: 'none', paddingTop: IG_EDGE, paddingBottom: IG_EDGE }}
        >
          {(['pic', 'vid'] as const).map((kind, i) => (
            /* 貼文與貼文之間、以及頭尾，統一都是同一個間距 */
            <div key={kind} className="w-full" style={{ marginTop: i === 0 ? 0 : IG_GAP }}>
              <IgPreview
                shots={igShots}
                frame={(() => { const o = getLayoutOffsets(); return o ? { w: o.cw, h: o.ch } : { w: 1, h: 1 }; })()}
                pageCount={1}
                /* 頭像與「說讚」那排的小頭像：用剛算好的成品那張，一定拿得到、
                   也一定是這張拼圖裡的畫面（原始照片那顆 Image 的 blob 網址
                   在某些流程下已經被回收，直接拿會變成破圖） */
                faces={igShots}
                supported={igSupported}
                slot={kind}
                embedded
                flow
                /* 影片版直接放一張正在跑動畫的畫布 —— 開啟當下就在動 */
                mediaNode={kind === 'vid'
                  ? (
                    <canvas
                      /* 掛上去的當下就先畫第一格，畫布才不會有一瞬間是空白的 */
                      ref={el => {
                        igCanvasRef.current = el;
                        if (!el || !imageState) return;
                        try {
                          const o2 = getLayoutOffsets();
                          if (!o2) return;
                          animRef.current = buildAnim(0);
                          renderToCanvas(el, Math.max(0.35, 720 / Math.max(o2.cw, o2.ch)));
                          animRef.current = null;
                        } catch { /* 等 rAF 那一格再畫 */ }
                      }}
                      className="max-w-full max-h-full object-contain block"
                    />
                  )
                  : undefined}
                /* 影片那篇也不給音量鍵：預覽本來就沒有聲音，多一顆只會擋到畫面 */
                hasVideo={(_i: number) => false}
                music={igMusic}
                onMusicChange={setIgMusic}
                onClose={() => setIgPreview(false)}
              />
            </div>
          ))}

        </div>
      )}

      {/* 構圖：跟「編輯」同一個介面，套用後 bake 回這個物件 */}
      {composeState && (
        <ComposeStudio
          /* 這個工具的標題列是 z-100，構圖必須疊在它上面 ——
             不然照片上緣會被那條列擋掉（正是「進構圖時上面被裁到」）。
             105 剛好在標題列之上、又在導出／成品那幾層（110 以上）之下。 */
          zIndex={105}
          image={composeState.img}
          /* 影片不給梯形（見 ComposeStudio 的 hideKeystone），其餘完全一樣 */
          hideKeystone={!!composeState.vid}
          geo={composeState.geo}
          onChange={g => setComposeState(st => (st ? { ...st, geo: g } : st))}
          onCancel={() => setComposeState(null)}
          onApply={applyComposeToObj}
        />
      )}

      {saveState === 'success' && finalImage && (
        <div data-export-screen className="absolute inset-0 z-[110] bg-black flex flex-col">
          <ExportActionLift />
          <header className="h-14 flex items-center px-5 shrink-0 z-20 bg-black/40 backdrop-blur-xl">
            <button 
              onClick={(e) => { e.stopPropagation(); leaveToHome(); }}
              className="p-2 -ml-2 text-[#888] hover:text-white transition-colors active:scale-90"
            >
              <ChevronLeft size={22} />
            </button>
          </header>
          <div className="flex-1 flex flex-col items-center justify-center p-6 relative">
            <div data-export-media className="relative rounded overflow-hidden max-h-[60vh] max-w-full mb-4">
              {finalIsVideo ? (
                <video
                  ref={closeOnLeave}
                  src={finalImage}
                  autoPlay loop muted={!isNative()} playsInline
                  /* 匯出結果只是「看成品」，不該有播放器那一套控制項
                     （暫停、快轉、進度條、AirPlay…）。拿掉 controls＝單純自動輪播；
                     再擋掉子母畫面與長按跳出的原生選單。 */
                  controlsList="nodownload noplaybackrate noremoteplayback"
                  disablePictureInPicture
                  onContextMenu={e => e.preventDefault()}
                  className="max-w-full max-h-[60vh] object-contain relative z-10 pointer-events-none"
                />
              ) : (
                <img 
                  ref={dropImgOnUnmount}
                  src={finalPreview || finalImage} 
                  alt="Final Result" 
                  className="max-w-full max-h-[60vh] object-contain allow-callout relative z-10" 
                />
              )}
              <div className="absolute inset-0 pointer-events-none ring-1 ring-white/10 rounded"></div>
            </div>
          </div>
          <div data-export-actions className="bg-black flex flex-col gap-3 px-6 pb-6 pt-2">
            <SaveButton picture={picture} onSaved={savedProjectRef.current?.output === finalImage && savedProjectRef.current ? markEditableProjectSaved.bind(null,savedProjectRef.current.id) : undefined} urls={finalImage ? [finalImage] : []} review />
            <div className="flex items-center justify-center gap-4">
            <button 
              onClick={(e) => { e.stopPropagation(); void revealBack(() => setSaveState('idle')); }}
              className="flex-1 h-14 rounded-full border border-white/20 bg-white/5 text-white font-bold tracking-widest uppercase hover:bg-white/10 active:scale-95 transition-all text-sm"
            >
              繼續編輯
            </button>
            <button 
              onClick={(e) => { e.stopPropagation(); onImportNew(); }}
              className="flex-1 h-14 rounded-full border border-white/20 bg-white/5 text-white font-bold tracking-widest uppercase hover:bg-white/10 active:scale-95 transition-all text-sm"
            >
              拼下一張
            </button>
            </div>
          </div>
        </div>
      )}

      {saveState === 'processing' && (
        /* 這一層是蓋住返回鍵的，所以它**一定**要有出口。
           一定要有：導出萬一在某一步卡住（見 canvasToUrl 那支的看門狗），
           畫面就永遠停在這裡，連退回主頁都做不到。
           現在等超過六秒還沒好就多出一顆返回鍵（見 StuckEscape）—— 正常的導出
           兩三秒就結束，根本看不到它。 */
        /* 「儲存中」從按下去到存進相簿是同一個元素，動畫一路播完（見 HeldBusy） */
        <HeldBusy label={'儲存中'} />
      )}

      {/* 返回、筆刷、復原、重做、更多、儲存；不加豎分隔線。 */}
      {saveState !== 'success' && (
      <header className="relative h-14 border-b border-[#1a1a1a] flex items-center justify-between px-4 z-[100] bg-black/90">
        <button
          onClick={(e) => {
            e.stopPropagation();
            if (composeState) setComposeState(null);
            else requestLeaveToHome();
          }}
          aria-label={composeState ? '退出構圖並放棄變更' : '返回主頁'}
          className="p-2 -ml-2 text-[#aaa] hover:text-white transition-colors active:scale-90"
          title={composeState ? '返回圖片編輯' : '返回主頁'}
        >
          <ChevronLeft size={22} />
        </button>

        {imageState && !composeState && (
          <div className="flex items-center gap-2">
            {/* 畫筆／橡皮擦：創意拼圖獨有，留在外面 */}
            {activeTab !== 'motion' && !simple && <button
              onClick={(e) => {
                e.stopPropagation();
                const paletteReady = activeTab === 'add' && (
                  (addSub === 'symbol' && addPaletteChoice?.type === 'symbol')
                  || (addSub === 'shape' && addPaletteChoice?.type === 'shape')
                );
                if (paletteReady) {
                  const same = objectBrushChoice
                    && objectBrushChoice.type === addPaletteChoice.type
                    && (addPaletteChoice.type === 'symbol'
                      ? objectBrushChoice.symbol === addPaletteChoice.symbol
                      : objectBrushChoice.item?.id === addPaletteChoice.item?.id);
                  if (brushMode === 'pen' && same) {
                    setBrushMode('eraser');
                  } else if (brushMode === 'eraser' && same) {
                    setBrushMode('off');setObjectBrushChoice(null);
                  } else {
                    setObjectBrushChoice(addPaletteChoice);
                    setBrushMode('pen');
                    setSelectedObj(null); setSelectedTarget(null); setBaseSelected(false);
                  }
                  return;
                }
                setObjectBrushChoice(null);
                setBrushMode(prev => {
                  if (prev === 'off') return 'pen';
                  if (prev === 'pen') return 'eraser';
                  return 'off';
                });
              }}
              data-creative-brush-toggle
              className={`p-1.5 bg-transparent transition-colors active:scale-90 flex items-center justify-center ${
                brushMode === 'pen' || brushMode === 'eraser'
                  ? 'text-white'
                  : 'text-[#888] hover:text-white'
              }`}
              title={brushMode === 'pen' ? '畫筆模式（再按切換為橡皮擦）' : brushMode === 'eraser' ? '橡皮擦模式（再按關閉）' : '開啟畫筆'}
            >
              {brushMode === 'eraser' ? <Eraser size={18} /> : brushMode === 'pen' ? <Paintbrush size={18} /> : <MousePointer size={18} />}
            </button>}

            <div aria-hidden="true" className="w-px h-4 mx-1 shrink-0" />

            <button
              onClick={(e) => { e.stopPropagation(); undo(); }}
              disabled={!canUndo}
              className={`p-2 text-white transition-all ${!canUndo ? 'opacity-20 pointer-events-none' : 'opacity-100 active:scale-90'}`}
              title="復原"
            >
              <Icon name="undo" className="text-xl" />
            </button>
            <button
              onClick={(e) => { e.stopPropagation(); redo(); }}
              disabled={!canRedo}
              className={`p-2 text-white transition-all ${!canRedo ? 'opacity-20 pointer-events-none' : 'opacity-100 active:scale-90'}`}
              title="重做"
            >
              <Icon name="redo" className="text-xl" />
            </button>

            <div aria-hidden="true" className="w-px h-4 mx-1 shrink-0" />
            {/* 三個點：預覽與對齊。 */}
            {/* 簡易拼圖不放這顆 ⋯，但留一樣寬的空位：復原／重做的位置跟創意拼圖一樣 */}
            {simple && <div aria-hidden className="w-9 h-9 shrink-0" />}
            {!simple && <div className="relative" ref={moreWrapRef}>
              <button
                onClick={(e) => {
                  setExportOptionsOpen(false);setExportAsk(false);
                  /* App 裡跟儲存旁 ⋯ 一樣用原生液態玻璃面板（預覽、對齊）；網頁版照舊打開下面的網頁選單 */
                  const el = e.currentTarget;
                  void openGlassMenu(el, [
                    ...(igSupported ? [{ id: 'preview', type: 'action' as const, title: '預覽' }] : []),
                    ...(simple ? [] : [{ id: 'snap', type: 'switch' as const, title: '對齊', value: enableSnapping }]),
                  ], (id, v) => {
                    if (id === 'preview') openIgPreview();
                    else if (id === 'snap') setEnableSnapping(() => { const on = v === 'true'; if (!on) { guidesRef.current = []; setGuides([]); } return on; });
                  }, 210).then(ok => { if (!ok) setMoreOpen(o => !o); });
                }}
                className={`w-9 h-9 flex items-center justify-center transition-colors active:scale-90 ${moreOpen ? 'text-white' : 'text-white/70'}`}
                title="更多"
              >
                <Icon name="more_horiz" className="text-xl" />
              </button>
              {moreOpen && (
                <>
                  <div className="fixed inset-0 z-[60]" onClick={() => setMoreOpen(false)} />
                  <div role="dialog" aria-label="創意拼圖更多選項" className="absolute right-0 top-[calc(100%+18px)] z-[61] w-36 rounded-2xl bg-[#101010] border border-white/10 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
                    {/* 最上面是 IG 預覽，跟經典拼圖同一顆（比例 IG 吃不下時整個不出現） */}
                    {igSupported && (
                      <>
                        <button
                          onClick={() => { setMoreOpen(false); openIgPreview(); }}
                          className="w-full h-11 px-4 flex items-center text-[12px] font-bold text-white/90 hover:bg-white/10 transition-colors"
                        >
                          <span>預覽</span>
                        </button>
                        {!simple && <div className="h-px bg-white/10" />}
                      </>
                    )}
                    {!simple && <div className="w-full h-11 px-4 flex items-center text-[12px] font-bold text-white/90">
                      <span>對齊</span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setEnableSnapping(v => {
                            if (v) { guidesRef.current = []; setGuides([]); }
                            return !v;
                          });
                        }}
                        role="switch"
                        aria-checked={enableSnapping}
                        title={enableSnapping ? '關閉對齊' : '開啟對齊'}
                        className={`ml-auto relative shrink-0 w-[38px] h-[22px] rounded-full transition-colors duration-200 ${
                          enableSnapping ? 'bg-white' : 'bg-[#454547]'
                        }`}
                      >
                        <span className={`absolute top-[3px] left-[3px] w-4 h-4 rounded-full transition-transform duration-200 ease-out ${
                          enableSnapping ? 'translate-x-4 bg-black' : 'translate-x-0 bg-white/45'
                        }`} />
                      </button>
                    </div>}
                  </div>
                </>
              )}
            </div>}

            {/* 儲存：點一下，兩顆選項從它正下方延伸出來（不論有沒有設動畫都有影片） */}
            <div className="relative shrink-0">
              <div className="h-7 rounded-full bg-white text-black shadow-lg flex items-center overflow-hidden">
                <button onClick={(e)=>{e.stopPropagation();setExportOptionsOpen(false);setMoreOpen(false);
                  /* 簡易拼圖沒有動畫：儲存就是存圖片，不用再問圖片還是影片 */
                  if(simple){setExportAsk(false);handleSave();return;}
                  setExportAsk(v=>!v);}} className="h-full pl-4 pr-2 text-[11px] font-black whitespace-nowrap">儲存</button>
                <button data-creative-export-options-toggle aria-label="創意拼圖匯出選項" aria-expanded={exportOptionsOpen} onClick={e=>{setExportAsk(false);setMoreOpen(false);const el=e.currentTarget;void openCollageExportMenu(el,{imageOnly:simple,picture,imageFormat:imageExportFormat,videoFormat:videoExportFormat,fps:videoExportFps,quality:videoExportQuality,onImage:setImageExportFormat,onVideo:setVideoExportFormat,onFps:setVideoExportFps,onQuality:setVideoExportQuality}).then(ok=>{if(!ok)setExportOptionsOpen(v=>!v);});}} className="h-full w-7 pr-1 flex items-center justify-center active:opacity-60"><Icon name="more_horiz" className="text-[16px]"/></button>
              </div>
              {/* 展開／收合都走同一組 transition，所以兩個方向都是順的。
                  刻意不用 scale：這兩顆裡面是線條圖示（SVG），整塊被縮放時
                  每一格的線寬都要重新取樣，看起來就是圖示在抖。
                  只用淡入＋往下滑，圖示從頭到尾都是 1:1，不會抖。 */}
              <div
                className="absolute right-0 top-[calc(100%+18px)] z-[60] flex flex-col gap-1 origin-top-right transition-[opacity,transform] duration-200 ease-out"
                style={{
                  opacity: exportAsk ? 1 : 0,
                  transform: exportAsk ? 'translateY(0)' : 'translateY(-6px)',
                  pointerEvents: exportAsk ? 'auto' : 'none',
                }}
              >
                {([
                  ['圖片', <ImageIcon key="i" size={13} />, () => handleSave()],
                  ['影片', <Film key="v" size={13} />, () => exportVideo()],
                ] as const).map(([name, icon, run], i) => (
                  <button
                    key={name}
                    onClick={(e) => { e.stopPropagation(); setExportAsk(false); (run as () => void)(); }}
                    /* 只讓底色與按下去的縮放有過場：transition-all ＋ 延遲會連
                       「按下去」的回饋都被拖慢，看起來也像卡了一下 */
                    className="pl-3 pr-4 h-9 rounded-full bg-[#141414] border border-white/15 text-white text-[11px] font-bold tracking-widest whitespace-nowrap shadow-[0_6px_20px_rgba(0,0,0,0.6)] active:scale-95 hover:bg-[#1d1d1d] transition-colors duration-200 flex items-center gap-2"
                  >
                    <span className="w-[13px] h-[13px] shrink-0 flex items-center justify-center transform-gpu">
                      {icon}
                    </span>
                    儲存{name}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
        {exportOptionsOpen&&<CollageExportOptions picture={picture} imageOnly={simple} label="創意拼圖匯出設定" panelRef={exportOptionsRef} imageFormat={imageExportFormat} videoFormat={videoExportFormat} fps={videoExportFps} quality={videoExportQuality} onImage={setImageExportFormat} onVideo={setVideoExportFormat} onFps={setVideoExportFps} onQuality={setVideoExportQuality}/>}
        {/* 多選最多九張照片，全部加入同一個圖片排版區域。 */}
        <input type="file" accept={MEDIA_ACCEPT} multiple data-max={CREATIVE_PHOTO_LIMIT} data-pick-hint={`選 1～${CREATIVE_PHOTO_LIMIT} 張照片`} className="hidden" ref={fileInputRef} onChange={handleImageUpload} />
        {/* 更換圖片：一樣可以多選 1～9 張（第一張當底，其餘排進圖片排版） */}
        <input type="file" accept={MEDIA_ACCEPT} multiple data-max={CREATIVE_PHOTO_LIMIT} data-pick-hint={`選 1～${CREATIVE_PHOTO_LIMIT} 張照片`} className="hidden" ref={replaceFileInputRef} onChange={handleImageUpload} />
        <input type="file" accept={RAW_ACCEPT_IMG} multiple aria-label="填入圖片排版" className="hidden" ref={regionUploadRef} onChange={uploadRegionPhotos} />
        <input type="file" accept="image/*" aria-label="上傳遮罩圖片" className="hidden" ref={maskFileInputRef} onChange={handleMaskImageUpload} />
      </header>
      )}
      
      <main 
        className="flex-1 flex items-center justify-center relative p-4 interactive-area overflow-hidden no-callout no-select"
        onPointerDown={(e) => { setSelectedTarget(null); setBaseSelected(false); setMaskSelected(false); setExportAsk(false);
          /* 簡易拼圖：點照片外面的空白＝放掉選中的照片，回到「全部照片」 */
          if (simple && e.target === e.currentTarget && selectedRegionPhotoRef.current !== null) { selectedRegionPhotoRef.current = null; (setRegionAll(false),setSelectedRegionPhoto(null)); regionPaintRef.current(); } }}
      >
        {/* 12/11 臨時偵錯按鈕（查完拿掉） */}
        {imageState && (
          <div
            ref={stageRef}
            data-creative-stage="1"
            data-photo-count={photoRegion?.photos.length || 1}
            data-brush-objects={import.meta.env.DEV?JSON.stringify(objects.filter(o=>o.brushStamp).map(({id,x,y,w,h,type})=>({id,x,y,w,h,type}))):undefined}
            data-photo-arrangement={photoRegion?.arrangement || 'grid'}
            data-photo-template-index={photoRegion?.templateIndex}
            data-photo-transforms={import.meta.env.DEV?JSON.stringify(photoRegion?.photos.map(p=>({src:p.src,zoom:p.zoom||1,x:p.offsetX||0,y:p.offsetY||0}))):undefined}
            data-photo-effects={import.meta.env.DEV?JSON.stringify(photoRegion?.photos.map(p=>p.fx||{})):undefined}
            data-photo-seamless={import.meta.env.DEV?JSON.stringify({on:!!photoRegion?.seamless,amount:photoRegion?.seamlessAmount||0}):undefined}
            data-pattern-stamps={import.meta.env.DEV?JSON.stringify(holes.map(h=>({...h,size:getHoleSize(h)}))):undefined}
            data-pattern-count={import.meta.env.DEV?holeCount:undefined}
            data-photo-objects={import.meta.env.DEV?JSON.stringify(objects.filter(o=>o.type==='image').map(({id,src,x,y,w,h,vid})=>({id,src,x,y,w,h,vid}))):undefined}
            data-scene-geometry={import.meta.env.DEV?JSON.stringify(getLayoutOffsets()):undefined}
            data-selected-region-photo={selectedRegionPhoto??''}
            data-selected-object={import.meta.env.DEV?selectedObj??'':undefined}
            data-scene-objects={import.meta.env.DEV?JSON.stringify(objects.map(({id,x,y,w,h,type})=>({id,x,y,w,h,type}))):undefined}
            data-canvas-ratio={canvasRatio}
            className="absolute inset-0 overflow-hidden"
            style={{
              touchAction: 'none',
              /* 工具欄讓上來之後，圖片如果會被擋到就整個縮一點、並往上移半個讓位量
                 （縮放的原點在正中央，所以中心往上移一半就剛好置中在剩下的空間裡）。
                 本來就擋不到的話 kbFit 會是 1、位移也是 0，完全不動。 */
              transform: undefined,
              transformOrigin: '50% 50%',
              transition: 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
            /* 手勢掛在整個工作區上，不是只有畫布：選中物件之後，
               畫布外面那片黑底也能拖、也能兩指縮放。挖洞／筆刷本來就會
               檢查座標落在哪一塊，落在黑底上就自然什麼都不做。 */
            onPointerDown={handlePointerDown}
            onPointerDownCapture={(e) => { dropSwitch(); stopSettle(true); regionPointerDown(e); }}
            onPointerMoveCapture={regionPointerMove}
            onPointerUpCapture={regionPointerUp}
            onPointerCancelCapture={regionPointerUp}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={(e) => {
              deferHeavyWork();wheelUntilRef.current=performance.now()+160;
              wheelPhotoReleaseRef.current??=holdPhotoInteraction();
              if(wheelCommitRef.current!==null)clearTimeout(wheelCommitRef.current);
              wheelCommitRef.current=setTimeout(()=>{wheelCommitRef.current=null;wheelUntilRef.current=0;flushView(true);flushCapGrow();wheelPhotoReleaseRef.current?.();wheelPhotoReleaseRef.current=null;},160);
              const c = stageBox();
              const v = viewTRef.current;
              // 觸控板會用螢幕更新率送出很小的位移。每次固定跳 18% 的話，動一點點也會讓暫存大小大幅變動；改成照距離算，
              // 上下限不變
              const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?c.h:1);
              const k = Math.max(1, Math.min(6, v.k * Math.exp(Math.max(-.1655,Math.min(.1655,-delta*.002)))));
              const ax = e.clientX - c.x, ay = e.clientY - c.y;
              applyView(k, ax - ((ax - v.tx) / v.k) * k, ay - ((ay - v.ty) / v.k) * k, `滾${e.isTrusted ? '真' : '假'}`);
            }}
          >
            <div
              className="w-full h-full flex items-center justify-center p-4"
              /* 這一層只平移，縮放在裡面那層（見 placeFrame） */
              style={{
                transform: `translate(${motionUiOn ? 0 : viewT.tx}px, ${displayY}px)`,
                transition: (motionUiOn || previousMotionTabRef.current || motionTransitioning || viewPinchRef.current || oneImage || soloViewRef.current || creativeSoloRef.current || performance.now() - pinchEndAtRef.current < 400) ? 'none' : 'transform 90ms linear',
              }}
            >
              {/* 畫布外面包一層「位置基準」，影片才有東西可以對齊。
                  這一層的尺寸要**跟畫布一模一樣**，不能只寫 max-width:100%：
                  放大之後畫布會超過 100%，外框卻被夾住，裡面的百分比就會
                  對到一個比畫布小的框 —— 影片於是愈放大偏得愈多。
                  所以這裡照抄畫布那一組尺寸規則。 */}
              <div ref={motionFrameRef} data-collage-edge={!motionUiOn && !motionTransitioning ? (simple ? 'frame' : 'masked') : undefined} style={{
                position: 'relative', lineHeight: 0, flexShrink: 0,
                transformOrigin: 'top left',
                // 在一直改大小的整個畫面大的畫布上加模糊陰影，WebKit 每個縮放畫格都要再點陣化一層大圖。這只是介面裝飾，
                // 不是圖片或光暈內容
                boxShadow: 'none',
                transition: (motionUiOn || previousMotionTabRef.current || motionTransitioning) ? 'none'
                  /* 12/13 實機逐格：捏合放手那一刻畫布換解析度，這個尺寸漸變從舊尺寸重播 → 預覽先縮小再長回來（「彈一下」、邊緣像被裁）。
                     手指捏合（含放手後 0.4 秒）一律不做尺寸漸變，只留給電腦滾輪 */
                  : (viewPinchRef.current || viewT.k === 1 || sizeSnapRef.current || oneImage || soloViewRef.current || creativeSoloRef.current || performance.now() - pinchEndAtRef.current < 400) ? 'none' : 'width 90ms linear, height 90ms linear',   /* 12/10：原生畫整張時不做尺寸動畫（放手時原生照片跟著動畫先縮一下再變回來） */
                transform: oneImage && !motionUiOn ? frameMatrix(viewT.k) || undefined : undefined,
                ...(baseCss
                  ? { width: baseCss.w * (oneImage && !motionUiOn ? 1 : displayScale), height: baseCss.h * (oneImage && !motionUiOn ? 1 : displayScale) }
                  : { maxWidth: '100%', maxHeight: '100%' }),
              }}>
              <canvas 
                ref={canvasRef} 
                data-mask-photo-transform={import.meta.env.DEV && maskImageState ? JSON.stringify(maskTransform) : undefined}
                className={`block pointer-events-auto ${baseCss ? '' : 'max-w-full max-h-full'}`}
                style={{ 
                  touchAction: 'none',
                  /* 畫布要壓在影片上面（影片是絕對定位、預設會蓋過來） */
                  position: 'relative', zIndex: 1,
                  // 1 倍時交給 max-w/max-h 自己貼合；放大之後直接寫死尺寸，
                  // 畫布就是實打實地被排版成那麼大，不經過任何貼圖拉伸
                  ...(baseCss ? { width: '100%', height: '100%' } : null),
                  /* 動畫頁的讓位：從頂部往上收，所以頂部位置不動。
                     用 transform 而不是改版面尺寸 —— 改尺寸會重新算圖、會頓，
                     transform 是純合成，整段都很順。 */
                  transformOrigin: 'top center',
                  transform: 'none',
                  /* 尺寸過場只在「正在縮放」時才有意義。換排版時畫布形狀會整個換掉，
                     這時候讓寬高做動畫就會看到那種果凍般的伸縮（桌機用滾輪縮放特別明顯）。 */
                  transition: 'none',
                  cursor: brushMode === 'pen' ? 'crosshair' : brushMode === 'eraser' ? 'pointer' : 'default' 
                }}
              />
              </div>
            </div>
            {/* 12/22 第二十輪：下面這些是介面、不是圖片 → 自己一層，照螢幕上的實際大小和位置排版，不在會縮放、位移的那層裡（放大後線一樣細、一樣清楚） */}
            {baseCss && <div ref={chromeRef} data-collage-chrome className="absolute pointer-events-none" style={{ zIndex: 0, lineHeight: 0,
              ...chromeBox(baseCss.w * displayScale, baseCss.h * displayScale, motionUiOn ? 0 : viewT.tx, displayY) }}>
              {/* 選中框是純介面，不再烘進畫布。SVG 疊在所有畫布內容之上，
                  overflow:visible 讓線條即使跨到旁邊的黑色遮罩或畫布外側也完整顯示；
                  vector-effect 則確保預覽放大縮小後仍維持相同粗細。 */}
              {enableSnapping && !!guides.length && !hideChromeRef.current && (()=>{
                const off=getLayoutOffsets();if(!off)return null;
                const half=.8*off.cw/Math.max(1,(baseCss?.w||off.cw)*displayScale);
                const clamp=(v:number,max:number)=>Math.min(max-half,Math.max(half,v));
                return <svg data-creative-alignment-guides viewBox={`0 0 ${off.cw} ${off.ch}`} className="absolute inset-0 w-full h-full pointer-events-none" style={{zIndex:7}}>
                  {guides.map((g,i)=><line key={i} className="creative-alignment-dash" x1={g.x===undefined?0:clamp(g.x,off.cw)} x2={g.x===undefined?off.cw:clamp(g.x,off.cw)} y1={g.x===undefined?clamp(g.y,off.ch):0} y2={g.x===undefined?clamp(g.y,off.ch):off.ch} stroke="white" strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeDasharray="6 5"/>)}
                </svg>;
              })()}
              {photoRegion?.multi && (()=>{
                const off=getLayoutOffsets();if(!off)return null;
                const k=baseFrameScale(off),t=imageTransform,rects=regionRects(photoRegion,t.w*k,t.h*k);
                return <div className="absolute inset-0 pointer-events-none" style={{zIndex:5,overflow:'hidden'}} data-region-cell-overlay>
                  {rects.map((r,i)=>{
                    const cell=regionCell(i)!;
                    const left=Math.max(off.ix,cell.x),top=Math.max(off.iy,cell.y),right=Math.min(off.ix+off.iw,cell.x+cell.w),bottom=Math.min(off.iy+off.ih,cell.y+cell.h);
                    if(right<=left||bottom<=top)return null;
                    return <div key={i} data-photo-cell={i} className="absolute flex items-center justify-center" style={{left:`${left/off.cw*100}%`,top:`${top/off.ch*100}%`,width:`${(right-left)/off.cw*100}%`,height:`${(bottom-top)/off.ch*100}%`}}>
                      {!photoRegion.photos[i].src && <button aria-label="新增圖片" className="pointer-events-none absolute inset-0"
                        /* 手指不落在這顆按鈕上：它以前整格攔下觸控，手指剛好在空格裡
                           就沒辦法兩指縮放畫面或物件。點一下改由畫布的空格判定處理
                           （放開且沒移動才選中並打開相簿）；按鈕只留給鍵盤／輔助功能。 */
                        onClick={e=>{e.stopPropagation();
                          selectedRegionPhotoRef.current=i;setSelectedRegionPhoto(i);
                          selectedObjRef.current=null;baseSelectedRef.current=false;maskSelectedRef.current=false;
                          setSelectedObj(null);setSelectedTarget(null);setBaseSelected(false);setMaskSelected(false);
                          regionPaintRef.current();
                          regionUploadIndex.current=i;regionUploadRef.current?.click();}}/>}
                    </div>;
                  })}
                </div>;
              })()}
              {photoRegion && (selectedRegionPhoto !== null ? photoRegion.multi : !simple && regionAll) && activeTab !== 'motion' && !composeState && (()=>{
                /* 簡易拼圖單張的選中框：跟其他選中框一樣疊在畫布上面（向量線、non-scaling-stroke），
                   不管放大多少倍四邊都一樣粗；取消選取時跟著 React 立刻整圈消失，不靠畫布重畫 */
                const off=getLayoutOffsets(),sel=selectedRegionPhoto,cell=!off?null:sel===null?{x:off.ix,y:off.iy,w:off.iw,h:off.ih}:regionCell(sel);if(!off||!cell)return null;
                const x0=Math.max(off.ix,cell.x),y0=Math.max(off.iy,cell.y),x1=Math.min(off.ix+off.iw,cell.x+cell.w),y1=Math.min(off.iy+off.ih,cell.y+cell.h);
                if(x1<=x0||y1<=y0)return null;
                /* 疊放版面：比它上層、有照片的格子要蓋住框（跟原本畫在畫布裡的規則一樣） */
                const css=off.cw/Math.max(1,(baseCss?.w||off.cw)*displayScale),inset=.5*css;
                /* 線寬 1 個螢幕點、虛線 4／4，跟原本畫布裡的樣子一致；整條線內縮半個線寬，留在格子裡。
                   只是緊貼在旁邊的格子不算蓋住：線對齊像素時最多會往外半個像素，被它切掉的那一邊就會比較細。
                   真的疊在上面、又跟這一格同邊的，往外多蓋 2 點，那一邊的線才會整條藏起來 */
                const covers=photoRegion.photos.flatMap((ph,i)=>{
                  const c=sel!==null&&i>sel&&ph.src?regionCell(i):null;if(!c)return [];
                  const cx1=c.x+c.w,cy1=c.y+c.h;
                  if(Math.min(cx1,x1)-Math.max(c.x,x0)<=css||Math.min(cy1,y1)-Math.max(c.y,y0)<=css)return [];
                  const l=c.x<=x0+css?c.x-2*css:c.x,t=c.y<=y0+css?c.y-2*css:c.y;
                  return [{x:l,y:t,w:(cx1>=x1-css?cx1+2*css:cx1)-l,h:(cy1>=y1-css?cy1+2*css:cy1)-t}];
                });
                return <svg data-region-selection-frame aria-hidden="true" viewBox={`0 0 ${off.cw} ${off.ch}`} preserveAspectRatio="none"
                  className="absolute inset-0 pointer-events-none" style={{width:'100%',height:'100%',zIndex:6,overflow:'visible'}}>
                  {covers.length>0&&<defs><mask id="simple-region-frame-cover" maskUnits="userSpaceOnUse" x={-4*css} y={-4*css} width={off.cw+8*css} height={off.ch+8*css}>
                    <rect x={-4*css} y={-4*css} width={off.cw+8*css} height={off.ch+8*css} fill="white"/>
                    {covers.map((c,i)=><rect key={i} x={c.x} y={c.y} width={c.w} height={c.h} fill="black"/>)}
                  </mask></defs>}
                  <rect x={x0+inset} y={y0+inset} width={Math.max(0,x1-x0-2*inset)} height={Math.max(0,y1-y0-2*inset)}
                    mask={covers.length?'url(#simple-region-frame-cover)':undefined}
                    fill="none" stroke="#fff" ref={el=>snapFrame(el)} {...frameLine((x1-x0)/css-1,(y1-y0)/css-1)}/>
                </svg>;
              })()}
              <LiveChrome bus={occupancyBus.current} render={() => activeTab !== 'motion' && selectedPattern && !animRef.current && !composeState && (() => {
                const off=getLayoutOffsets(); if(!off) return null;
                /* 拖佔比的期間：圖案位置跟畫布用同一個換算（見 liveHoleOf），框才會跟著圖案走 */
                const {box,pad,x,y,clip,angle}=patternFrame(liveHoleOf(selectedPattern),off);
                return <svg aria-hidden="true" viewBox={`0 0 ${off.cw} ${off.ch}`} className="absolute inset-0 pointer-events-none"
                  style={{width:'100%',height:'100%',zIndex:6,overflow:'visible'}}>
                  <defs><mask id="creative-pattern-selection-clip" maskUnits="userSpaceOnUse" x="0" y="0" width={off.cw} height={off.ch}>
                    <rect x={off.mx} y={off.my} width={off.mw} height={off.mh} fill="white" />
                    <rect x={off.ix} y={off.iy} width={off.iw} height={off.ih} fill="black" />
                  </mask></defs>
                  <g ref={patternFrameGroupRef} mask={clip?'url(#creative-pattern-selection-clip)':undefined}>
                    <rect x={box.x-pad} y={box.y-pad} width={box.w+pad*2} height={box.h+pad*2}
                      transform={`translate(${x} ${y}) rotate(${angle})`} fill="none" stroke="white"
                      ref={el=>{patternFrameRectRef.current=el;snapFrame(el);}} {...frameLine((box.w+pad*2)/framePx(off),(box.h+pad*2)/framePx(off),{rot:angle})} />
                  </g>
                </svg>;
              })()} />
              <LiveChrome bus={occupancyBus.current} render={() => activeTab !== 'motion' && !composeState && (() => {
                const off = getLayoutOffsets();
                if (!off) return null;
                const o0 = selectedObj && !objDragging && !objPinching && !objStretching && !tuningEdge && !chromeHoldRef.current
                  ? objects.find(z => z.id === selectedObj) : null;
                const o = o0 ? liveObjectOf(o0) : o0;
                const shaped = !!(o && shapeSel === o.id && isImgShaped(o.imgShape));
                const pola = !motionLockRef.current && polaPhoto ? objects.find(z => z.id === polaPhoto) : null;
                if (!baseSelected && !maskSelected && !o && !pola) return null;
                const logicalPerCssPx = off.cw / Math.max(1, (baseCss?.w || off.cw) * displayScale);
                const ink = o && !shaped
                  ? objectSelectionInk(o, 1, selectionFrameGap(o) * logicalPerCssPx)
                  : null;
                const stroke = o
                  ? (o.type === 'shape' ? (o.kind === 'line' ? 0.32 : 0.55) : o.sym ? 0.5 : 0.75)
                  : 0.9;
                return (
                  <svg
                    aria-hidden="true"
                    viewBox={`0 0 ${off.cw} ${off.ch}`}
                    preserveAspectRatio="none"
                    className="absolute inset-0 pointer-events-none"
                    style={{ width: '100%', height: '100%', zIndex: 6, overflow: 'visible',
                      transformOrigin: 'top center',
                      transform: 'none' }}
                  >
                    {/* 造型照片的外框、拍立得裡照片的框：以前畫進畫布，放大預覽就跟著變糊、變粗 */}
                    {o && shaped && (() => {
                      const i = imgShapeInkOf(o, o.w, o.h), g = 2 * logicalPerCssPx, x = i.x - g, y = i.y - g, w = i.w + g * 2, h = i.h + g * 2;
                      const t = frameShapeXform(o.imgShape!, 1000, 1000);
                      return <path data-shape-photo-frame d={shapePathD(o.imgShape as any, t.S, t.S)} fill="none" stroke="white" strokeWidth={crispStroke(stroke)} vectorEffect="non-scaling-stroke"
                        transform={`translate(${o.x} ${o.y}) rotate(${o.rot || 0} ${o.w / 2} ${o.h / 2}) translate(${x} ${y}) scale(${w / 1000} ${h / 1000}) translate(${t.tx} ${t.ty})`}
                        style={{ filter: 'drop-shadow(0 0 1.5px rgba(0,0,0,.32))' }} />;
                    })()}
                    {pola && (() => {
                      const p = polaroidPhotoRect(pola.w, pola.h, (pola as any).frameOpts || {}); if (!p) return null;
                      return <rect data-polaroid-photo-frame x={pola.x + p.win.x} y={pola.y + p.win.y} width={p.win.w} height={p.win.h} fill="none" stroke="white"
                        ref={el=>snapFrame(el)} {...frameLine(p.win.w / logicalPerCssPx, p.win.h / logicalPerCssPx, { rot: pola.rot })}
                        transform={`rotate(${pola.rot || 0} ${pola.x + pola.w / 2} ${pola.y + pola.h / 2})`} />;
                    })()}
                    {maskSelected && maskImageState && (
                      <>
                        <defs><clipPath id="creative-mask-photo-selection-clip">
                          <path fillRule="evenodd" clipRule="evenodd" d={`M${off.mx-logicalPerCssPx},${off.my-logicalPerCssPx}h${off.mw+2*logicalPerCssPx}v${off.mh+2*logicalPerCssPx}h${-off.mw-2*logicalPerCssPx}z M${off.ix},${off.iy}h${off.iw}v${off.ih}h${-off.iw}z`} />
                        </clipPath></defs>
                        <rect data-mask-photo-selection x={off.mx+.5*logicalPerCssPx} y={off.my+.5*logicalPerCssPx} width={Math.max(0,off.mw-logicalPerCssPx)} height={Math.max(0,off.mh-logicalPerCssPx)}
                          clipPath="url(#creative-mask-photo-selection-clip)" fill="none" stroke="white"
                          ref={el=>snapFrame(el)} {...frameLine(off.mw/logicalPerCssPx-1,off.mh/logicalPerCssPx-1)} />
                      </>
                    )}
                    {baseSelected && (
                      <rect data-base-selection-rect
                        x={off.ix} y={off.iy} width={off.iw} height={off.ih}
                        fill="none" stroke="#fff" ref={el=>snapFrame(el)} {...frameLine(off.iw/logicalPerCssPx,off.ih/logicalPerCssPx)}
                      />
                    )}
                    {o && ink && (
                      <rect
                        x={o.x + ink.x} y={o.y + ink.y} width={ink.w} height={ink.h}
                        fill="none" stroke="#fff"
                        ref={el=>snapFrame(el)} {...frameLine(ink.w/logicalPerCssPx,ink.h/logicalPerCssPx,{rot:o.rot,width:o.kind==='frame-polaroid'?1:stroke,dashed:o.kind==='frame-polaroid'})}
                        /* 拍立得：選取框是虛線（跟圖案的選取框同款） */
                        transform={`rotate(${o.rot || 0} ${o.x + o.w / 2} ${o.y + o.h / 2})`}
                        style={{ filter: 'drop-shadow(0 0 1.5px rgba(0,0,0,.32))' }}
                      />
                    )}
                  </svg>
                );
              })()} />
            </div>}
          </div>
        )}

        {/* 直接在畫布上打字：疊一個排版一模一樣的 textarea 在那段字上面。
            位置與大小是用畫布的螢幕矩形換算的（跟下面那排工具列同一套算法），
            角度、字體、字級、字距、顏色全部照抄，所以打字時看到的就是成品。 */}
        {imageState && editingTextId && !composeState && (() => {
          const o = objects.find(z => z.id === editingTextId);
          const cvsEl = canvasRef.current;
          if (!o || o.type !== 'text' || !cvsEl) return null;
          const r = (motionFrameRef.current || cvsEl).getBoundingClientRect();
          const stEl = stageRef.current;
          const sr = stEl ? stEl.getBoundingClientRect() : { left: 0, top: 0 } as DOMRect;
          const ps = drawnScaleRef.current;
          const k = r.width / Math.max(1, getLayoutOffsets()?.cw || cvsEl.width / ps);   // 畫布內部單位 → CSS
          /* 符號的框是「剛好包住墨水」的，常常比 em 方框小一大截 ——
             輸入框照那個框開的話字會被裁掉。所以符號的輸入框至少要有
             一個字級的高度與寬度，並且以框心為中心攤開。一般文字不變。 */
          /* 輸入框要跟畫布上的字一模一樣：同字型、同字級，被四邊擠壓過的文字
             也用同一個擠壓比例顯示，不能退回預設的未變形樣子。框本身用未擠壓的
             自然尺寸排字，再用 transform 套上擠壓。 */
          const stretchX = !o.sym && o.textStretchBaseW ? o.w / o.textStretchBaseW : 1;
          const stretchY = !o.sym && o.textStretchBaseH ? o.h / o.textStretchBaseH : 1;
          const boxW = o.sym ? Math.max(o.w, (o.size || 40) * 1.2) : o.w / stretchX;
          const boxH = o.sym ? Math.max(o.h, (o.size || 40) * 1.6) : o.h / stretchY;
          const left = r.left - sr.left + (o.x + o.w / 2 - boxW / 2) * k;
          const top = r.top - sr.top + (o.y + o.h / 2 - boxH / 2) * k;
          // Safari 會自動放大字太小的原生輸入欄。原生字級至少 16px，再以不變的視覺中心縮放輸入欄
          const inputScale = Math.min(1, ((o.size || 40) * k) / 16);
          /* 收工時如果整段被刪光了就把東西放回去，不然會留下一個看不見的空框：
             一般文字放回預設的「輸入文字」，符號放回它自己那一顆。 */
          const done = () => {
            const back = !o.text ? (o.sym || TEXT_PLACEHOLDER) : o.text;
            setObjects(prev => prev.map(z => {
              if (z.id !== o.id) return z;
              const n = { ...z, text: back };
              /* 符號改過內容之後要重新量框：框是照「真正畫出來的那一塊」定的，
                 內容變了還沿用舊的框，選取框就會對不上（框心固定不動）。 */
              if (z.sym) {
                const nb = symBox(back, z.fontFamily || DEFAULT_FONT, z.size || 40);
                n.x = z.x + z.w / 2 - nb.w / 2;
                n.y = z.y + z.h / 2 - nb.h / 2;
                n.w = nb.w; n.h = nb.h;
              }
              return n;
            }));
            setEditingTextId(null);
          };
          const field = (
            <textarea
              ref={editingFieldRef}
              /* 預設那四個字只是佔位，點進來打字時不該真的要自己刪掉；
                 符號則是實際內容，要原封不動讓人改。 */
              value={(!o.sym && o.text === TEXT_PLACEHOLDER) ? '' : (o.text || '')}
              wrap="off"
              /* 不放 placeholder：空的時候會浮一行灰字出來，
                 在畫布上看起來就像那段文字自己變成灰的 */
              onChange={e => {
                const v = e.target.value;
                const nt = (!o.sym && v === '') ? TEXT_PLACEHOLDER : v;
                setObjects(prev => prev.map(z => z.id === o.id ? { ...z, text: nt } : z));
              }}
              onBlur={e => {
                /* 剛打開的那一瞬間被搶走焦點的，是同一下手勢補送的滑鼠事件，
                   不是使用者真的點去別的地方 —— 把焦點搶回來就好。 */
                if (performance.now() - textOpenAtRef.current < 500) {
                  const el = e.currentTarget;
                  requestAnimationFrame(() => { try { el.focus({ preventScroll: true }); } catch {} });
                  return;
                }
                done();
              }}
              onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); done(); } }}
              onPointerDown={e => e.stopPropagation()}
              onTouchStart={e => { if (e.touches.length < 2) e.stopPropagation(); }}
              onTouchMove={e => { if (e.touches.length < 2) e.stopPropagation(); }}
              onSelect={() => regionPaintRef.current()}
              style={!o.sym ? {
                /* 一般文字：輸入框是看不見的小格子，固定在畫面頂端（鍵盤永遠蓋不到）。
                   字與游標都由畫布照原本的樣子畫；字再大、打得再長，iOS 都不需要
                   捲動畫面去追游標 —— 整個介面不會再跟著每一個按鍵抖動。
                   16px 字級避免 iOS 聚焦時自動放大頁面。 */
                position: 'fixed', left: 0, top: 'calc(env(safe-area-inset-top, 0px) + 4px)',
                width: 2, height: 2, opacity: 0, fontSize: 16, padding: 0, margin: 0,
                border: 'none', outline: 'none', resize: 'none', overflow: 'hidden',
                background: 'transparent', color: 'transparent', caretColor: 'transparent',
                whiteSpace: 'pre', zIndex: 55,
              } : {
                position: 'absolute',
                left: left - boxW * k * (1 / inputScale - 1) / 2,
                top: top - boxH * k * (1 / inputScale - 1) / 2,
                width: boxW * k / inputScale, height: boxH * k / inputScale,
                transform: `rotate(${o.rot || 0}deg) scale(${inputScale * stretchX}, ${inputScale * stretchY})`,
                transformOrigin: '50% 50%',
                margin: 0, padding: 0, border: 'none', outline: 'none', resize: 'none',
                background: 'transparent', overflow: 'hidden',
                fontFamily: fontStack(o.fontFamily || DEFAULT_FONT),
                fontWeight: o.bold ? 800 : 400,
                fontStyle: o.italic ? 'italic' : 'normal',
                fontSize: (o.size || 40) * k / inputScale,
                letterSpacing: `${(o.letterSpacing || 0) * k / inputScale}px`,
                lineHeight: `${boxH * k / inputScale}px`,
                // 文字本身由畫布顯示（跟沒在編輯時同樣的像素），這個輸入欄只提供游標和鍵盤
                color: o.sym ? (o.color || '#FFFFFF') : 'transparent',
                WebkitTextFillColor: o.sym ? undefined : 'transparent',
                caretColor: '#FFFFFF',
                textAlign: 'center',
                whiteSpace: 'pre',
                zIndex: 55,
              }}
            />
          );
          // 用 portal：在有 transform 的舞台裡放 fixed 元素，位置會相對那個 transform，而不是螢幕
          return o.sym ? field : createPortal(<>{field}
            <div ref={editCaretRef} aria-hidden style={{position:'fixed',left:0,top:0,width:2,height:0,borderRadius:1,background:'#FFFFFF',
              pointerEvents:'none',zIndex:56,transformOrigin:'1px 0',display:'none',animation:'abai-caret-blink 1s steps(1) infinite'}}/>
            <style>{'@keyframes abai-caret-blink{0%,55%{opacity:1}56%,100%{opacity:0}}'}</style>
          </>, document.body);
        })()}

        {/* 選中的圖片／文字下方浮出的工具列 —— 跟經典拼圖同一組動作。
            位置是用畫布的螢幕矩形換算的（畫布內部座標 → CSS 座標）。 */}
        {/* 構圖那一頁是全螢幕的，這排白色鍵不能浮在它上面 */}
        {/* 對齊線亮著、或正在拖形狀滑桿時，這排鍵也要一起讓開 */}
        <LiveChrome bus={occupancyBus.current} render={() => activeTab !== 'motion' && imageState && selectedObj && !objDragging && !composeState && !tuningEdge && !objPinching && !chromeHoldRef.current && (() => {
          const o0 = objects.find(z => z.id === selectedObj);
          const o = o0 ? liveObjectOf(o0) : o0;
          const cvsEl = canvasRef.current;
          if (!o || !cvsEl) return null;
          const r = (motionFrameRef.current || cvsEl).getBoundingClientRect();
          const stEl = stageRef.current;
          const sr = stEl ? stEl.getBoundingClientRect() : { left: 0, top: 0 };
          const ps = drawnScaleRef.current;
          const k = r.width / Math.max(1, getLayoutOffsets()?.cw || cvsEl.width / ps);   // 畫布內部單位 → CSS
          /* ── 這排鍵要貼著「畫面上真的看得到的那個選取框」 ──────────────────
             不能拿 o.x / o.y / o.w / o.h 直接算，那是物件的「原始方框」。
             但畫出來的框有兩件事會讓它跟原始方框不一樣：
               ① 選了外形（圓形／星星／愛心）或裁切過，框會縮到剛好包住實際的圖
                  （imgShapeInk）—— 愛心上面那片空白不算在內。
               ② 物件轉過角度時框跟著轉，最低的點是轉完之後的那個角。
             兩者都會讓這排鍵離框好一段，看起來就是「它還停在原本的位置」。
             這裡照畫選取框那一段同一份幾何重算：框的中心在哪、轉完之後最低點在哪。 */
          const shapeMode = shapeSel === o.id && isImgShaped(o.imgShape);
          // shapeMode 描的是整個外形（見畫選取框那一段），其他時候是 ink
          const frameGap = selectionFrameGap(o) / Math.max(k, 0.0001);
          const ink = shapeMode
            ? { x: 0, y: 0, w: o.w, h: o.h }
            : objectSelectionInk(o, 1, frameGap);
          const bx0 = -o.w / 2 + ink.x, by0 = -o.h / 2 + ink.y;
          const rad = ((o.rot || 0) * Math.PI) / 180;
          const cosR = Math.cos(rad), sinR = Math.sin(rad);
          let lowest = -Infinity, highest = Infinity;
          for (const [px, py] of [
            [bx0, by0], [bx0 + ink.w, by0], [bx0 + ink.w, by0 + ink.h], [bx0, by0 + ink.h],
          ]) {
            const ry = px * sinR + py * cosR;
            if (ry > lowest) lowest = ry;
            if (ry < highest) highest = ry;
          }
          const mx = bx0 + ink.w / 2, my = by0 + ink.h / 2;    // 框的中心（物件座標）
          const ox = o.x + o.w / 2, oy = o.y + o.h / 2;        // 物件中心（畫布座標）
          const cx = r.left - sr.left + (ox + (mx * cosR - my * sinR)) * k;
          const cy = r.top - sr.top + (oy + (mx * sinR + my * cosR)) * k;
          const bottom = r.top - sr.top + (oy + lowest) * k;
          const top = r.top - sr.top + (oy + highest) * k;
          const stH = stEl ? stEl.getBoundingClientRect().height : 0;
          const crossedLowerThird = !!stH && cy > stH * (2 / 3);
          const aboveFits = top - 42 >= 0;
          const above = crossedLowerThird && aboveFits;
          let by = above ? top - 42 : bottom + 10;
          if (!above && stH) by = Math.min(by, stH - 44);
          const act = (fn: () => void) => (ev: React.SyntheticEvent) => { ev.stopPropagation(); ev.preventDefault(); fn(); };
          /* 比原本多一層：陣列最底下再往下按一次，就整個掉到「所有圖案之下」（below）。
             從 below 往上按就先回到圖案之上的最底層，再往上才是換順序。
             圖片與文字走的是同一套，沒有差別。 */
          const move = (dir: number) => setObjects(prev => {
            const i = prev.findIndex(z => z.id === o.id);
            if (i < 0) return prev;
            const cur = prev[i];
            const n = prev.slice();
            if (dir < 0) {
              if (i === 0) {
                if (cur.below) return prev;               // 已經是最底層了
                n[0] = { ...cur, below: true }; return n;
              }
              const [x0] = n.splice(i, 1); n.splice(i - 1, 0, x0); return n;
            }
            if (cur.below) { n[i] = { ...cur, below: false }; return n; }
            if (i >= prev.length - 1) return prev;
            const [x1] = n.splice(i, 1); n.splice(i + 1, 0, x1); return n;
          });
          const dup = () => {
            const id = Math.random().toString(36).slice(2, 9);
            setObjects(prev => [...prev, { ...o, id, x: o.x + o.w * 0.08, y: o.y + o.h * 0.08 }]);
            setSelectedObj(id);
          };
          /* 正在輸入文字時，四邊擠壓的小白點先收起來：打字時手指很容易碰到它們，
             一碰就把文字變形，框也就包不住字了。 */
          const canStretch = !shapeMode && !o.sym && !isVideoEl(o.img) && editingTextId !== o.id
            && (o.type !== 'shape' || shapeSupportsStretch(o.kind, o.filled, o.hole));
          return (<>
            {canStretch && (
              <div className="absolute z-[69] pointer-events-none"
                style={{ left: cx, top: cy, width: ink.w * k, height: ink.h * k,
                  transform: `translate(-50%, -50%) rotate(${o.rot || 0}deg)`, touchAction: 'none' }}>
                {([
                  ['t','left-1/2 top-0','translate(-50%,-50%)','w-6 h-2 cursor-ns-resize'],
                  ['r','right-0 top-1/2','translate(50%,-50%)','w-2 h-6 cursor-ew-resize'],
                  ['b','left-1/2 bottom-0','translate(-50%,50%)','w-6 h-2 cursor-ns-resize'],
                  ['l','left-0 top-1/2','translate(-50%,-50%)','w-2 h-6 cursor-ew-resize'],
                ] as const).filter(([side]) => !(o.type === 'shape' && WAVE_LIKE_KINDS.has(o.kind)) || side === 'l' || side === 'r').map(([side,pos,tx,size]) => (
                  <div key={side} data-stretch-handle className={`absolute ${pos} ${size} pointer-events-auto flex items-center justify-center touch-none no-pointer-events`}
                    style={{ transform: tx }} onPointerDown={(e) => beginObjStretch(e, o, side, k)}
                    onPointerMove={moveObjStretch} onPointerUp={endObjStretch} onPointerCancel={endObjStretch}>
                    {grabPad(side, ink.w * k, ink.h * k)}
                    {/* 四邊擠壓的控制點：順著那一邊的細長小長條（跟跨頁拼圖同一個大小） */}
                    <span data-stretch-bar={side} style={{ opacity: objStretching ? 0 : 1, ...(side === 't' || side === 'b' ? { width: stretchBarLong(ink.w * k), height: STRETCH_BAR.thick } : { width: STRETCH_BAR.thick, height: stretchBarLong(ink.h * k) }) }} className={`rounded-full block bg-white ${o.type === 'image' ? 'shadow-[0_1px_3px_rgba(0,0,0,0.5)]' : ''} ${objStretching ? 'invisible' : ''}`} />
                  </div>
                ))}
              </div>
            )}
            {!objStretching && <div
              className="absolute z-[70] flex items-center gap-0.5 bg-white rounded-full p-0.5 pointer-events-auto"
              style={{
                left: cx,
                top: by,
                transform: 'translateX(-50%)',
                touchAction: 'none',
                boxShadow: '0 3px 10px rgba(0,0,0,0.22), 0 0 0 0.5px rgba(0,0,0,0.06)',
              }}
              onPointerDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
            >
              {[
                { t: '下移一層', on: act(() => move(-1)), el: <MoveDown size={14} />, off: objects[0]?.id === o.id && !!o.below },
                { t: '上移一層', on: act(() => move(1)), el: <MoveUp size={14} />, off: objects[objects.length - 1]?.id === o.id && !o.below },
                { t: '複製', on: act(dup), el: <Copy size={14} />, off: false },
                { t: o.type === 'text' ? (o.sym ? '編輯符號' : '編輯文字') : o.type === 'shape' ? '圖形調整' : '圖片調整', on: act(() => { setColorPickerTarget(null); setActiveTab('objedit'); if (o.type === 'text' && !o.sym) setTextSheetId(o.id); }), el: <Sliders size={14} />, off: false },
                { t: '刪除', on: act(() => { setObjects(prev => prev.filter(z => z.id !== o.id)); setSelectedObj(null); }), el: <Trash2 size={14} />, off: false },
              ].map(b => (
                /* 鬆手才觸發。不綁在 onPointerDown，不然手指一碰到就動作 ——
                   碰錯了也來不及滑開取消，而且複製／刪除這種不好還原的動作
                   按下去就發生了。改成 onClick：一定要「在同一顆按鈕上按下並放開」
                   才算數，中途滑走就取消，跟系統按鈕的手感一致。
                   外層那個 div 已經擋掉 pointerdown 的冒泡，所以按下去不會被
                   畫布當成拖曳。 */
                <button key={b.t} title={b.t} disabled={b.off}
                  onClick={b.off ? undefined : b.on}
                  className={`w-7 h-7 rounded-full flex items-center justify-center ${b.off ? 'text-black/25 cursor-default' : 'text-black hover:bg-black/10'}`}>
                  {b.el}
                </button>
              ))}
            </div>}
          </>);
        })()} />

        {/* 簡易拼圖沒有圖案：不放「隨機圖案」 */}
        {imageState && !simple && (
          <div
            ref={shuffleHold}
            data-motion-shuffle className="absolute right-2 z-[60]"
            /* 動畫頁時往上讓開播放列，並跟著圖片一起平滑移動。
               鍵盤叫出來時整顆淡掉（打字時不需要它，而且會擋到）。 */
            style={{
              bottom: 0,
              opacity: kbInset ? 0 : 1,
              pointerEvents: kbInset ? 'none' : undefined,
              transition: 'opacity 220ms ease-out',
            }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button 
              onClick={(e) => {
                e.stopPropagation();
                const icon=e.currentTarget.querySelector('svg');
                icon?.getAnimations().forEach(a=>a.cancel());
                if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches)icon?.animate([
                  {transform:'rotate(0deg) scale(1)'},
                  {transform:'rotate(150deg) scale(.9)',offset:.4},
                  {transform:'rotate(360deg) scale(1)'},
                ],{duration:680,easing:'cubic-bezier(.22,1,.36,1)'});
                generateRandomHoles();
              }} 
              aria-label="隨機圖案"
              className="p-3 bg-transparent border-0 text-white active:scale-90 transition-transform flex items-center justify-center select-none touch-none"
              title="隨機圖形"
            >
              {/* 影子跟圖示同一個形狀：不糊開、只往下偏一點點，看起來就是圖示自己的影子，不是一團黑霧 */}
              <RefreshCw size={24} strokeWidth={1.5} className="drop-shadow-[0_1px_0.5px_rgba(0,0,0,0.5)]" />
            </button>
          </div>
        )}

        {/* 動畫頁的播放列：浮在預覽畫布下緣（工具欄上方），
            把工具欄的空間整條讓出來給參數。
            播放中會自己淡掉（跟影片播放器一樣），才不會一直壓在圖上；
            點一下畫面就回來，暫停時則一直留著。 */}
        {barMounted && imageState && !colorPickerTarget && (
          <div
            ref={barHold} data-motion-bar
            className="absolute left-3 right-3 bottom-3 z-30 flex items-center gap-2 rounded-2xl bg-black/55 backdrop-blur-md border border-white/10 px-3 py-2 shadow-[0_8px_24px_rgba(0,0,0,0.5)]"
            style={{
              /* 位置由 motionLiftRef 控制：跟「隨機圖案」按鈕、預覽畫面同一刻、同一條曲線 */
              pointerEvents: activeTab === 'motion' ? 'auto' : 'none',
            }}
            onPointerDown={e => e.stopPropagation()}
          >
            <button
              onClick={() => setMotionPlaying(v => !v)}
              title={motionPlaying ? '暫停' : '播放'}
              /* 實心／空心跟著「按鈕上的圖標」走：
                 顯示播放圖標（＝現在是暫停中）時是實心，顯示暫停圖標時是空心白框。 */
              className={`h-9 w-11 shrink-0 rounded-[8px] border flex items-center justify-center transition-all active:scale-90 ${
                motionPlaying
                  ? 'bg-transparent text-white border-white soft-frame'
                  : 'bg-white text-black border-white'}`}
            >
              {/* 播放中顯示暫停圖標（按下去＝暫停），暫停中顯示播放圖標 */}
              {motionPlaying
                ? <Pause size={15} fill="currentColor" strokeWidth={0} />
                : <Play size={15} fill="currentColor" strokeWidth={0} />}
            </button>
            <button
              onClick={replayMotion}
              title="從頭播"
              className="h-9 w-11 shrink-0 rounded-[8px] border border-white/15 text-white/70 hover:bg-white/10 hover:text-white flex items-center justify-center transition-all active:scale-90"
            >
              <ReplayIcon size={15} />
            </button>
            <div className="flex-1 min-w-0">
              <CompactSlider loop label="循環間隔" value={holdToUi(motionHold)} min={0} max={100} step={1}
                format={(v: number) => `${holdFromUi(v).toFixed(1)}s`}
                onChange={(v: number) => setMotionHold(holdFromUi(v))} />
            </div>
          </div>
        )}

      </main>

      <input
        type="file"
        data-allow-alpha=""
        ref={objFileInputRef}
        accept={MEDIA_ACCEPT}
        multiple
        className="hidden"
        onChange={(e) => {
          const fs = Array.from(e.target.files || []) as File[];
          if (fs.length) addMediaFiles(fs);
          e.target.value = '';
        }}
      />

      {/* 影片那顆選擇器已經拿掉：創意拼圖不收影片了 */}

      <footer ref={footerRef} className={`bg-[#0a0a0a] border-t border-[#1a1a1a] transition-[transform,height] duration-300 ease-out flex flex-col z-[50] no-select ${imageState ? 'translate-y-0' : 'translate-y-full absolute bottom-0 w-full'}`} /* 高度是固定的：不做成「圖片編輯頁點出滑桿才長高」，
                    工具欄一長高，上面的舞台就矮一截，預覽圖跟著往上跳一下
                    （實測 287px → 300px，畫面位移 6.5px）。
                    一律用最高的那個值，進哪一頁、開不開滑桿，預覽都不會動。
                    分類列改成純文字（44＋26，見 EditBar）後比舊的圖示列矮 6px，整條一起少 6px，省下來的給預覽。 */
                 style={{
          height: photoLayoutOpen ? 'max(48dvh, 390px)' : 'max(calc(34dvh - 6px), 294px)',
          flexShrink: 0,
          /* 鍵盤升起時整條往上移，剛好讓輸入框的下緣貼著鍵盤上緣。
             用 transform 而不是改高度：transform 走合成執行緒，
             升起與收回都是滑順的動畫，不會硬切。 */
          transform: undefined,
          /* 從「更多圖片排版」直接切到別的分頁時，高度這一次直接到位：工具欄的內容整個換掉了，
             高度若再花 300ms 慢慢縮，上面預覽的終點就一路在變 —— 切到動畫頁的預覽過場會先放大再縮小。
             高度一次到位，預覽只有一段直接滑到終點的過場。 */
          transition: footerSnapRef.current ? 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)' : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1), height 300ms ease-out',
        }}>
        {!colorPickerTarget && (
          <div className="flex px-4 pt-1 border-b border-[#1a1a1a]" data-main-tools>
            {(simple ? ['setting', 'objedit'] : ['setting', 'shape', 'add', 'objedit', 'motion']).map(id => (
              <button 
                key={id} 
                data-creative-tab={id}
                onClick={() => {
                  if(photoLayoutOpen&&id!==activeTab){footerSnapRef.current=true;requestAnimationFrame(()=>requestAnimationFrame(()=>{footerSnapRef.current=false;}));}
                  if(photoLayoutOpen)changePhotoLayoutOpen(false);
                  /* 進出動畫頁：在切頁的同一下就把選中放掉。動畫頁第一格是在切頁當下畫的
                     （之後有 0.4 秒的過場不重畫），等到 effect 才放掉的話那一格會帶著選中框。 */
                  // 進動畫頁：先把背景暖機（著色器編譯）往後推，進場動畫播完再說
                  if (id === 'motion') deferHeavyWork(1500);
                  if ((id === 'motion') !== (activeTab === 'motion')) {
                    selectedObjRef.current = null; baseSelectedRef.current = false; maskSelectedRef.current = false;
                    selectedRegionPhotoRef.current = null;
                    setSelectedObj(null); setSelectedTarget(null); setBaseSelected(false); setMaskSelected(false);
                    (setRegionAll(false),setSelectedRegionPhoto(null));
                  }
                  setActiveTab(id);
                  // 按主工具列的「編輯」：選中的是一般文字就打開文字編輯頁
                  if (id === 'objedit') { const so = objectsRef.current.find(z => z.id === selectedObjRef.current); if (so?.type === 'text' && !so.sym) setTextSheetId(so.id); }
                  /* 已經點進「新增符號／新增圖形」的時候再點一次加號，
                     就回到新增的主頁 —— 不必特地去按左上角的返回鍵。 */
                  if (id === 'add') setAddSub('root');
                }} 
                /* 亮起來不做淡入：顏色的漸變在 iPhone 上是主執行緒在跑，切頁之後那幾格只要在重畫預覽，
                   淡入就會停在半路 —— 看起來就是「圖示慢一拍才亮」 */
                /* 主工具列只有圖示：選中的變白，其他是實色灰 */
                aria-label={({ setting: '版面', shape: '圖案', add: '新增', objedit: '編輯', motion: '動畫' } as Record<string, string>)[id]}
                className={`flex-1 h-11 flex items-center justify-center ${
                  activeTab === id ? 'text-white' : 'text-[#555]'
                }`}
              >
                {id === 'setting' ? <Crop size={18} /> : id === 'add' ? <Plus size={18} /> : id === 'objedit' ? <SlidersHorizontal size={18} /> : id === 'motion' ? <Film size={17} /> : <Star size={18} />}
              </button>
            ))}
          </div>
        )}
        
        {/* 圖案頁使用左側分類＋獨立捲動內容，不額外加入浮動按鈕的 pb-20。 */}
        {/* 圖片編輯那一頁是「滑桿 5rem ＋ 工具列 6rem ＋ 分類列 h-11」的三段式，
            自己就把整個高度切好了。再包一層 p-5 會整個縮一圈、上面那根滑桿
            還會被擠出可視範圍 —— 所以這一頁完全不加內距，跟經典拼圖一樣。 */}
        {/* overscrollBehavior 用 none 而不是 contain：contain 只擋住「把捲動傳給外層」，
            自己還是會橡皮筋 —— 已經到頂了再往上拉，畫面不該有任何位移。
            動畫頁底部另外留 pb-12，最後一根滑桿才不會貼在最下緣。 */}
        <div ref={scrollContainerRef} style={{ overscrollBehavior: 'none', ...(activeTab === 'objedit' && !colorPickerTarget && !objEditText && !photoLayoutOpen && !objEditImage ? { '--pt': '20px', '--pb': '20px' } : {}) } as React.CSSProperties} className={`relative flex-1 min-h-0 ${objEditText ? 'overflow-hidden px-5 py-0' : photoLayoutOpen || objEditImage ? 'overflow-hidden' : `${activeTab === 'shape' && !colorPickerTarget ? 'px-5 py-0' : 'p-5'} ${activeTab === 'motion' && !colorPickerTarget ? 'pb-12' : (activeTab === 'shape' && !colorPickerTarget ? '' : colorPickerTarget || activeTab === 'objedit' ? 'pb-5' : 'pb-20')} custom-scrollbar ${
          (activeTab === 'setting' && !colorPickerTarget) ||
          (activeTab === 'add' && !colorPickerTarget) ||
          (activeTab === 'objedit' && !colorPickerTarget) ||
          (activeTab === 'motion' && !colorPickerTarget)
            ? 'overflow-y-auto overflow-x-hidden [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]' 
            : 'overflow-hidden'
        }`}`}>
          {photoLayoutOpen&&photoRegion&&<div role="dialog" aria-label="所有圖片佈局" data-photo-layout-options className="absolute inset-0 z-[61] bg-[#0A0A0A] flex flex-col animate-in fade-in duration-200">
            <div className="h-10 shrink-0 flex items-center gap-2 px-5">
              <button aria-label="返回圖片排版" onClick={()=>changePhotoLayoutOpen(false)} className="w-9 h-9 -ml-2 flex items-center justify-center text-white/60 active:scale-90"><Icon name="arrow_back" className="text-[20px]"/></button>
              <span className="text-[10px] font-bold text-[#888] tracking-widest">圖片排版</span>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-none px-5 pb-5"><div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
              {PHOTO_LAYOUT_COUNTS.flatMap(count=>photoTemplates(count).map((t,i)=>{const selected=photoRegion.photos.length===count&&photoRegion.templateIndex===i;return <button key={`${count}-${i}`} aria-label={`${count}張 ${t.name}`} aria-pressed={selected} title={`${count}張: ${t.name}`} data-layout-count={count} data-layout-index={i} onClick={()=>applyPhotoTemplate(count,i)} className={`p-1.5 rounded-xl border flex items-center justify-center transition-colors aspect-square ${selected?'bg-white/[0.07] border-white/60 text-white':'bg-white/[0.02] border-white/5 text-white/60 hover:border-white/15 hover:bg-white/[0.04]'} active:bg-white/10`}>{layoutThumbnail(t.rects,false,true)}</button>;}))}
            </div></div>
          </div>}
          {colorPickerTarget ? (
            <ColorPickerEmbedded 
              color={colorPickerTarget === 'mask' ? maskColor
                : colorPickerTarget === 'holeGlow' ? holeGlowColor
                : colorPickerTarget === 'linkColor' ? (linkColor || maskColor)
                : colorPickerTarget === 'shapeObj'
                  ? ((objects.find(o => o.id === selectedObj)?.color) || SHAPE_DEFAULT_COLOR)
                : colorPickerTarget === 'shapeInner'
                  ? ((objects.find(o => o.id === selectedObj)?.innerColor) || '#FFFFFF')
                : colorPickerTarget === 'shapeDot'
                  ? ((objects.find(o => o.id === selectedObj)?.dotColor) || SHAPE_TEX_COLOR)
                : colorPickerTarget === 'shapeStripeA'
                  ? ((objects.find(o => o.id === selectedObj)?.stripeA) || STRIPE_A)
                : colorPickerTarget === 'shapeStripeB'
                  ? ((objects.find(o => o.id === selectedObj)?.stripeB) || '#FFFFFF')
                : colorPickerTarget === 'shapeStroke'
                  ? ((objects.find(o => o.id === selectedObj)?.strokeColor) || '#000000')
                : colorPickerTarget === 'shapeGlow'
                  ? ((objects.find(o => o.id === selectedObj)?.glowColor)
                    || (objects.find(o => o.id === selectedObj)?.color) || SHAPE_DEFAULT_COLOR)
                : colorPickerTarget === 'textStroke'
                  ? ((objects.find(o => o.id === selectedObj)?.strokeColor) || '#000000')
                : colorPickerTarget === 'textGlow'
                  ? ((objects.find(o => o.id === selectedObj)?.glowColor) || '#FFFFFF')
                : colorPickerTarget === 'stripeA' ? stripeA
                : colorPickerTarget === 'stripeB' ? stripeB
                : dotColor} 
              onChange={c => { if(colorPickerTarget==='mask') {
                  /* 遮罩的紋理顏色跟著遮罩顏色走（見 utils/texColor）：目前的紋理顏色如果還是預設、或是上一次自動算出來的，
                     就一起換；手動挑過的不動 */
                  setMaskColor(c);
                  /* 圖案的光就是遮罩的光暈 —— 換遮罩顏色時發光一起換成同一個色。
                     反過來不成立：單獨挑發光顏色時，遮罩的顏色不會被動到。 */
                  setHoleGlowColor(c);
                }
                else if(colorPickerTarget==='holeGlow') setHoleGlowColor(c);
                else if(colorPickerTarget==='shapeInner')
                  setObjects(prev => prev.map(o => o.id === selectedObj ? { ...o, innerColor:c } : o));
                else if(colorPickerTarget==='linkColor') setLinkColor(c);
                else if(colorPickerTarget==='shapeObj')
                  // 換圖形顏色時發光也跟著同色（單獨挑發光顏色則不會反向影響）
                  setObjects(prev => prev.map(o => o.id === selectedObj ? { ...o, ...texFollow(o, { color: c, glowColor: c }) } : o));
                else if(colorPickerTarget==='shapeDot')
                  setObjects(prev => prev.map(o => o.id === selectedObj ? { ...o, dotColor: c, texColorManual: true } : o));
                else if(colorPickerTarget==='shapeStripeA')
                  setObjects(prev => prev.map(o => o.id === selectedObj ? { ...o, stripeA: c, texColorManual: true } : o));
                else if(colorPickerTarget==='shapeStripeB')
                  setObjects(prev => prev.map(o => o.id === selectedObj ? { ...o, stripeB: c } : o));
                else if(colorPickerTarget==='shapeStroke')
                  setObjects(prev => prev.map(o => o.id === selectedObj ? { ...o, strokeColor: c } : o));
                else if(colorPickerTarget==='shapeGlow')
                  setObjects(prev => prev.map(o => o.id === selectedObj ? { ...o, glowColor: c } : o));
                else if(colorPickerTarget==='textStroke')
                  setObjects(prev => prev.map(o => o.id === selectedObj ? { ...o, strokeColor: c } : o));
                else if(colorPickerTarget==='textGlow')
                  setObjects(prev => prev.map(o => o.id === selectedObj ? { ...o, glowColor: c } : o));
                else if(colorPickerTarget==='stripeA') setStripeA(c);
                else if(colorPickerTarget==='stripeB') setStripeB(c);
                else setDotColor(c); }}
              /* 紋理與條紋的顏色一律用遮罩那一組色票 —— 全 App 一致 */
              swatches={colorPickerTarget === 'holeGlow' || colorPickerTarget === 'linkColor'
                || colorPickerTarget === 'shapeGlow' ? DEFAULT_COLORS
                : colorPickerTarget === 'mask' ? MASK_SWATCHES
                : colorPickerTarget === 'textStroke' || colorPickerTarget === 'shapeStroke' ? STROKE_COLORS : DEFAULT_COLORS}
              onClose={() => setColorPickerTarget(null)}
              title={colorPickerTarget === 'mask' ? '遮罩顏色'
                : colorPickerTarget === 'holeGlow' ? '發光顏色'
                : colorPickerTarget === 'linkColor' ? '連線顏色'
                : colorPickerTarget === 'shapeObj' ? '圖形顏色'
                : colorPickerTarget === 'shapeInner' ? '圖案顏色'
                : colorPickerTarget === 'shapeDot' ? '點點顏色'
                : colorPickerTarget === 'shapeStripeA' ? '條紋顏色一'
                : colorPickerTarget === 'shapeStripeB' ? '條紋顏色二'
                : colorPickerTarget === 'shapeStroke' ? '描邊顏色'
                : colorPickerTarget === 'shapeGlow' ? '發光顏色'
                : colorPickerTarget === 'textStroke' ? '描邊顏色'
                : colorPickerTarget === 'textGlow' ? '發光顏色'
                : colorPickerTarget === 'stripeA' ? '條紋顏色一'
                : colorPickerTarget === 'stripeB' ? '條紋顏色二' : '紋理顏色'}
            />
          ) : (
            <>
              {/* 簡易拼圖的版面頁：圖片排版、比例、無縫拼圖（跟創意拼圖同一組控制） */}
              {activeTab === 'setting' && simple && <div className="max-w-md mx-auto space-y-4 pb-4 animate-in fade-in duration-300" data-simple-collage-setting>
                <div className="grid grid-cols-2 gap-3 items-start">
                  {photoLayoutControls}
                  {ratioControls}
                </div>
                {seamlessControls}
              </div>}
              {activeTab === 'setting' && !simple && <div className="max-w-md mx-auto space-y-4 pb-4 animate-in fade-in duration-300">


                
                <div className="grid grid-cols-2 gap-3 items-start">
                  <div className="flex flex-col min-w-0">
                    <div className="text-[10px] font-bold text-[#888] mb-2 uppercase tracking-widest">
                      <span>排版</span>
                    </div>
                    <div className="h-9 flex items-center justify-between gap-1.5 bg-[#111] border border-[#222] px-1.5 rounded-[6px] w-full">
                      {[FULL, 'mask-right', 'mask-left', 'mask-bottom', 'mask-top', AROUND].map(t => (
                        <button key={t} onClick={() => {
                          /* 邏輯在 utils/collageActions.switchLayout（原生拼圖畫面呼叫同一份） */
                          const r = switchLayout({ layout, target: t, canvasRatio, canvasRatioBeforeFull, holeCount, holeSize, maskScale,
                            fullCount: fullCountRef.current, otherCount: otherCountRef.current });
                          const same = r.unchanged && r.canvasRatio === canvasRatio, apply = () => {
                          if (r.canvasRatioBeforeFull !== canvasRatioBeforeFull) setCanvasRatioBeforeFull(r.canvasRatioBeforeFull as any);
                          if (r.canvasRatio !== canvasRatio) setCanvasRatio(r.canvasRatio as any);
                          if (r.unchanged) return;
                          fullCountRef.current = r.fullCount; otherCountRef.current = r.otherCount;
                          setHoleCount(r.holeCount);
                          // 排版、比例、圖案在同一批更新裡一起換，中間不會露出半舊半新的那一格
                          setLayout(r.layout);
                          if (r.maskScale !== maskScale) setMaskScale(r.maskScale);
                          if (r.holeSize !== holeSize) setHoleSize(r.holeSize);
                          setSelectedTarget(null);
                          // 數量變了由現有的 effect 重新產生一次；數量沒變（包含到達上限）就在這裡重新產生
                          if (r.regenerate) generateRandomHoles(true, r.regenerate.layout, 'none', r.regenerate.count, r.regenerate.canvasRatio as any);
                          };
                          if (same) apply(); else switchSmoothly(apply);
                        }} className="focus:outline-none" aria-label={t === FULL ? '滿版' : `遮罩排版 ${t}`} title={t === FULL ? '滿版' : undefined}>
                          <LayoutIcon type={t} active={layout === t} />
                        </button>
                      ))}
                    </div>
                  </div>

                  {photoRegion?.multi ? photoLayoutControls : ratioControls}
                </div>

                  {/* 這個比例滑桿實際控制遮罩佔圖片多少，所以叫「佔比」。
                      並排的四種：滑桿 0 = 1/1（遮罩跟原圖一樣大）、100 = 1/5
                      （最細的一條），分母 = 1 + 值×0.04，所以 50 就是 1/3。
                      四周包圍：1/N 是「單邊邊框寬度佔圖片的比例」，滑到最後
                      （比別人長的那一段尾巴）就是邊框 0 —— 圖片剛好滿版。 */}
                  <div className={photoRegion?.multi ? 'grid grid-cols-2 gap-3' : ''}>
                  {photoRegion?.multi && ratioControls}
                  {(() => {
                    /* 換算與文字在 utils/collageActions（原生拼圖畫面同一份） */
                    const { label, max, value } = occupancySlider(layout, maskScale);
                    const apply = (v: number) => {
                      webHoldRef.current(true);   // 12/28：整張（照片、遮罩、圖案）同一層畫，滑多快都不會分開
                      liveMaskScale.current=occupancyFromSlider(layout, v);
                      const output=document.querySelector('[data-creative-occupancy-value]');
                      if(output)output.textContent=occupancyLabel(layout, liveMaskScale.current);
                      paint();
                    };
                    const paint = () => {
                      if(occupancyFrame.current)return;
                      occupancyFrame.current=requestAnimationFrame(()=>{
                        occupancyFrame.current=0;
                        const frame=motionFrameRef.current,canvas=canvasRef.current,stage=stageRef.current;
                        if(!frame||!canvas||!stage||!imageState||liveMaskScale.current===null)return;
                        const cs=collageSizeOf(layout,imageState.baseW,imageState.baseH,liveMaskScale.current,canvasRatio),b=stage.getBoundingClientRect();
                        const fit=creativePreviewFit(b.width,b.height,cs.w,cs.h),scale=fitScale(cs.w*fit,cs.w,1);
                        viewTRef.current={k:1,tx:0,ty:0};
                        if(frame.parentElement){frame.parentElement.style.transition='none';frame.parentElement.style.transform='translate(0px,0px)';}
                        frame.style.transition='none';frame.style.transform='';frame.style.width=`${cs.w*fit}px`;frame.style.height=`${cs.h*fit}px`;sizeChrome(cs.w*fit,cs.h*fit,0,0);
                        baseCssWRef.current=cs.w*fit;previewScaleRef.current=scale;lastPatternPaintRef.current=null;
                        renderToCanvasRef.current(canvas,scale); veilAfterPaint();
                        /* 底圖的虛線選中框：拖佔比時就跟著變（這段刻意不經過 React，框也直接改） */
                        const rect=document.querySelector('[data-base-selection-rect]') as SVGRectElement|null;
                        if(rect){
                          const g=layoutGeometry(layout,imageState.baseW,imageState.baseH,liveMaskScale.current,canvasRatio);
                          rect.ownerSVGElement?.setAttribute('viewBox',`0 0 ${g.cw} ${g.ch}`);
                          rect.setAttribute('x',String(g.ix));rect.setAttribute('y',String(g.iy));
                          rect.setAttribute('width',String(g.iw));rect.setAttribute('height',String(g.ih));
                        }
                        /* 選中的物件：框、四個控制點、下方工具列都是畫面元素，位置要重算一次才會跟著物件走。
                           只在有選中物件時才做，每一格最多一次（這段本身就在 requestAnimationFrame 裡） */
                        /* flushSync：框在「這一格」就畫好，跟上面剛畫好的畫布同一格出現。
                           不加的話 React 會排到下一格才畫，滑桿拖得快時框就慢圖案一拍 */
                        flushSync(()=>occupancyBus.current.forEach(f=>f()));
                      });
                    };
                    // 放開：回到單一畫布那條路（GPU 層收掉），數值沒變也要重畫這一次
                    const commit=()=>{seamLiveRef.current=false;cancelAnimationFrame(occupancyFrame.current);occupancyFrame.current=0;const next=liveMaskScale.current;liveMaskScale.current=null;if(next!==null&&next!==maskScale)setMaskScale(next);else regionPaintRef.current();webHoldRef.current(false);};
                    return (
                      <div data-creative-occupancy className={`flex flex-col w-full ${layout === FULL ? 'opacity-35 pointer-events-none' : ''}`}>
                        <div className="flex items-baseline justify-between text-[10px] font-bold text-[#888] mb-2 uppercase tracking-widest">
                          <span>佔比</span>
                          <span data-creative-occupancy-value className="text-white font-sans tabular-nums tracking-normal normal-case">{label}</span>
                        </div>
                        {/* 滑桿就是滑桿：不套外框、不墊底色方塊，只留一條軌道 */}
                        <div className="h-9 flex items-center px-1 w-full">
                          {/* 比例是最重的一根滑桿（每動一格整張拼圖要重畫），
                              所以也走「一格畫面最多送一次」（見 useRafOnChange）。 */}
                          <RegionLiveRange
                            min={0} max={max} step={1}
                            value={value}
                            onStart={()=>{
                              seamLiveRef.current=true;dropSwitch();webHoldRef.current(true);
                              /* 手指一碰就先用現在的大小畫一次（照片上傳、換成同一層畫的那一下在這裡付掉），開始拖的第一格就跟後面一樣快 */
                              if(viewTRef.current.k===1&&liveMaskScale.current===null){liveMaskScale.current=maskScale;paint();}
                            }}
                            onChange={apply}
                            onCommit={commit}
                            label="佔比"
                          />
                        </div>
                      </div>
                    );
                  })()}
                  </div>
                  {seamlessControls}
                {/* 遮罩的三項（自訂遮罩、顏色、紋理）接在排版與比例下面 ——
                    它們講的都是「這張版面長什麼樣」，本來就該在同一頁。
                    -mt-1 是為了讓它跟上面那排的間距，跟這三項彼此之間一樣。 */}
                <div className="grid grid-cols-2 gap-3 !mt-3">

                {/* 滿版又沒有圖案時，「圖案顏色」沒東西可調 → 藏起來，更換圖片佔整行 */}
                <div className={`min-w-0 h-[47px] flex items-center justify-between gap-2 bg-[#111] px-2.5 border border-[#222] rounded-[6px] ${layout === FULL && holeCount === 0 ? 'col-span-2' : ''}`}>
                  <span className="text-[10px] font-bold text-[#888]">更換圖片</span>
                  <button onClick={(e) => {
                      e.stopPropagation();
                      replaceFileInputRef.current?.click();
                    }} className="px-2 h-6 text-[9px] bg-white text-black font-bold rounded-[4px] hover:bg-gray-200 transition-colors tracking-wider whitespace-nowrap">上傳</button>
                </div>

                {/* 滿版沒有遮罩色塊，但圖案還在，而且圖案就是用這裡的顏色／自訂圖片填的，所以照樣可以調 */}
                <div className={`min-w-0 h-[47px] ${layout === FULL && holeCount === 0 ? 'hidden' : 'flex'} items-center justify-between gap-1.5 bg-[#111] px-2.5 border border-[#222] rounded-[6px]`}>
                  <span className="text-[10px] font-bold text-[#888] shrink-0">{layout === FULL ? '遮罩顏色' : '自訂遮罩'}</span>
                  <div className="flex items-center gap-1.5 min-w-0">
                    {layout !== FULL && <div className="flex items-center gap-1">
                      <button onClick={(e) => { e.stopPropagation(); maskFileInputRef.current?.click(); }} className="px-2 h-6 text-[9px] bg-white text-black font-bold rounded-[4px] hover:bg-gray-200 transition-colors tracking-wider whitespace-nowrap">
                        上傳
                      </button>
                    </div>}
                    {maskImageState && layout !== FULL ? <button className="w-7 h-6 shrink-0 rounded-[4px] border border-white/10 flex items-center justify-center" aria-label="還原素色" onClick={() => setMaskImageState(null)}><ReplayIcon size={12} /></button>
                      : <button className="w-7 h-6 shrink-0 rounded-[4px] shadow-inner border border-white/10 hover:ring-1 hover:ring-white/30 transition-shadow"
                      aria-label="遮罩顏色" onClick={() => setColorPickerTarget('mask')} style={{ backgroundColor: maskColor }} />}
                  </div>
                </div>
                {/* 紋理整組收在同一格：選項、顏色、兩根滑桿全部在同一個框裡
                    （跟經典拼圖那一頁排法一致）。 */}
                <div data-creative-texture hidden={!!maskImageState || layout === FULL} className="bg-[#111] border border-[#222] rounded-[6px] overflow-hidden col-span-2 order-3 w-full">
                  <div className="h-[47px] flex items-center justify-between px-3">
                    <span className="text-[10px] font-bold text-[#888] shrink-0 whitespace-nowrap mr-2">紋理</span>
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="flex bg-[#0a0a0a] border border-[#222] p-0.5 rounded-[4px] min-w-0 overflow-x-auto no-scrollbar [&>button]:shrink-0 [&>button]:whitespace-nowrap">
                        {TEX_OPTIONS.map(([t, label]) => (
                          <button key={t} onClick={() => { setPatternType(t as any); if (t === 'gingham' && patternType !== 'gingham') setStripeN(GINGHAM_N_DEFAULT);
                            /* 開紋理時紋理顏色還是固定的預設值：照遮罩顏色自動算（見 utils/texColor） */ }} className={`px-2 h-6 text-[10px] font-bold rounded-[2px] transition-all ${patternType === t ? 'bg-[#333] text-white shadow-sm' : 'text-[#555] hover:text-[#888]'}`}>{label}</button>
                        ))}
                      </div>
                      {/* 顏色格常駐：關閉時也看得到，切換時這一列的寬度不變、不會閃。
                          條紋有兩個顏色，所以放兩塊小的；其他三種是一塊大的。 */}
                      {isStripeLikeTex(patternType) ? (
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => setColorPickerTarget('stripeA')}
                            title="條紋顏色一"
                            className="w-6 h-6 rounded-[4px] shrink-0 border border-white/10 shadow-inner hover:border-white/40 transition-colors"
                            style={{ backgroundColor: stripeA }}
                          />
                          <button
                            onClick={() => setColorPickerTarget('stripeB')}
                            title="條紋顏色二"
                            className="w-6 h-6 rounded-[4px] shrink-0 border border-white/10 shadow-inner hover:border-white/40 transition-colors"
                            style={{ backgroundColor: stripeB }}
                          />
                        </div>
                      ) : (
                        <button
                          onClick={() => setColorPickerTarget('dot')}
                          title="紋理顏色"
                          className="w-8 h-6 rounded-[4px] shrink-0 border border-white/10 shadow-inner hover:border-white/40 transition-colors"
                          style={{ backgroundColor: dotColor }}
                        />
                      )}
                    </div>
                  </div>
                  {isStripeLikeTex(patternType) ? (
                    /* 條紋沒有間距（一條接著一條），只有條數；右邊那一格是方向 */
                    <div className="grid grid-cols-2 gap-x-7 gap-y-4 px-3 pt-2 pb-3 border-t border-[#1c1c1c] items-end">
                      {/* 左右各留 8px：滑桿為了好按，本人比外框寬 14px（見 styles.css
                          的 .slider-wrap），不留這一點的話畫出來的線會比自己那一欄長，
                          右邊還會伸進「方向」那一欄的間隙裡。 */}
                      <div className="px-2">
                        <CompactSlider wide label="數量" value={stripeN} min={0} max={patternType === 'gingham' ? GINGHAM_N_MAX : STRIPE_N_MAX} step={1} onChange={setStripeN} />
                      </div>
                      {/* 格紋沒有方向，這一格換成角度（直接換掉整格，文字跟按鈕同時換，不會一個先消失） */}
                      {patternType === 'gingham' ? (
                        <CompactSlider wide label="角度" value={gingAngleUi(stripeDir)} min={0} max={100} step={1} onChange={(v: number) => setStripeDir(gingDirOf(v) as any)} />
                      ) : <div className="flex flex-col">
                        <div className="text-[10px] font-bold text-[#888] mb-2 uppercase tracking-widest">方向</div>
                        <div className="flex bg-[#0a0a0a] border border-[#222] p-0.5 rounded-[4px]">
                          {STRIPE_DIRS.map(([d, label]) => (
                            <button key={d} onClick={() => setStripeDir(d)}
                              className={`flex-1 h-6 text-[10px] font-bold rounded-[2px] transition-all ${stripeDir === d ? 'bg-[#333] text-white shadow-sm' : 'text-[#555] hover:text-[#888]'}`}>
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>}
                    </div>
                  ) : patternType !== 'none' && (
                    <div className="grid grid-cols-2 gap-x-7 gap-y-4 px-3 pt-2 pb-3 border-t border-[#1c1c1c]">
                      <CompactSlider wide label="大小" value={maskTextureSizeToUi(dotSize)} min={0} max={100} step={1} onChange={(v:number)=>setDotSize(maskTextureSizeFromUi(v))} />
                      <CompactSlider wide label="間距" value={maskTextureGapToUi(dotGap)} min={0} max={100} step={1} onChange={(v:number)=>setDotGap(maskTextureGapFromUi(v))} />
                      <div className="col-span-2" data-mask-texture-squash>
                        <CompactSlider wide label="擠壓" value={maskTextureSquashToUi(dotSquash)} min={0} max={100} onChange={(v:number)=>setDotSquash(maskTextureSquashFromUi(v))} />
                      </div>
                    </div>
                  )}
                </div>
                </div>
              </div>}
              {tabPanel('add', () => {
                const sel = objects.find(o => o.id === selectedObj) || null;
                const patch = (d: any) => setObjects(prev => prev.map(o => o.id === sel.id ? { ...o, ...d } : o));
                const addText = () => {
                  const offs2 = getLayoutOffsets();
                  if (!offs2) return;
                  /* 預設字身在開場已暖好；先同步認領再建立物件，第一幀就使用
                     最終字體與最終度量，不會生成後才像換字體一樣跳一下。 */
                  ensureFont(DEFAULT_FONT);
                  const id = Math.random().toString(36).slice(2, 9);
                  const size = Math.round(Math.min(offs2.cw, offs2.ch) * 0.09);
                  const w = size * 4, h = size * 1.3;
                  setObjects(prev => [...prev, {
                    id, type: 'text', text: TEXT_PLACEHOLDER, color: '#ffffff', size,
                    fontFamily: DEFAULT_FONT, bold: false, italic: false,
                    letterSpacing: 0, strokeWidth: 0, strokeColor: '#000000',
                    glow: 0, glowColor: '#ffffff',
                    x: offs2.cw / 2 - w / 2, y: offs2.ch / 2 - h / 2, w, h, rot: 0,
                  }]);
                  setSelectedObj(id);
                  setSelectedTarget(null);
                  setColorPickerTarget(null); setActiveTab('objedit');   // 新增完直接進編輯頁，跟經典拼圖一樣
                };
                /**
                 * 新增一顆符號。
                 *
                 * 符號就是文字物件，所以拖曳、縮放旋轉、圖層順序、選中之後再點
                 * 一次直接改字，全部跟文字共用同一套；差別只在 sym 有值，編輯頁
                 * 會換成符號那一組（顏色、大小、發光）。
                 * 字級照長度回推：符號長短差很多（最長的接近一百個字），字級寫死
                 * 的話長的會直接戳出畫面 —— 用「大約佔畫面七成寬」回推，挑哪一顆
                 * 加進來的份量都差不多。
                 * 刻意不跳去編輯頁、也不進入打字狀態，可以連著加好幾顆。
                 */
                const prepareAddSymbol = (txt: string) => {
                  const offs2 = getLayoutOffsets();
                  if (!offs2) return null;
                  return {
                    offs: offs2,
                    geometry: prepareCreativeSymbolPlacement(txt, offs2.cw, offs2.ch),
                  };
                };
                const addSymbol = (txt: string) => {
                  const prepared = prepareAddSymbol(txt);
                  if (!prepared) return;
                  const { offs: offs2, geometry } = prepared;
                  const { size, w, h } = geometry;
                  const id = Math.random().toString(36).slice(2, 9);
                  /* 字體在模組載入時預熱；這裡不再等待 Promise、清空所有符號快取，
                     或重掃清單。選中的物件會在同一次 click 立刻加入。 */
                  setObjects(prev => [...prev, {
                    id, type: 'text', text: txt, sym: txt, color: '#ffffff', size,
                    fontFamily: SYMBOL_FONT, bold: false, italic: false,
                    letterSpacing: 0, strokeWidth: 0, strokeColor: '#000000',
                    glow: 0, glowColor: '#ffffff',
                    /* 新增符號即使用符號專屬預設：泡泡進場、縮放 II 常駐。 */
                    mo: startMotion({ type: 'text', sym: txt }, { in: 'bubble', idle: 'symbol-breathe2' }),
                    x: offs2.cw / 2 - w / 2, y: offs2.ch / 2 - h / 2, w, h, rot: 0,
                  }]);
                  setSelectedObj(id);
                  setSelectedTarget(null);
                };
                /**
                 * 新增一個圖形。大小、粗細、顏色都用經典拼圖那邊同一組預設值，
                 * 所以兩個工具加出來的圖形長得一模一樣。
                 * 刻意留在這一頁、不跳去編輯頁 —— 常常是要連著加好幾個。
                 */
                const addShape = (it: any) => {
                  const offs2 = getLayoutOffsets();
                  if (!offs2) return;
                  const short = Math.min(offs2.cw, offs2.ch);
                  // 邊框：一放進來就跟底圖一樣大（滿版排版時底圖就是整張畫布）
                  const frame = isFrameShape(it.kind);
                  // 拍立得：不是整張的框，而是一張實物比例的卡片，放在畫面正中間（不能被拉扁）
                  const pola = it.kind === 'frame-polaroid' ? polaroidBox(offs2.cw, offs2.ch, POLAROID_DEFAULT_FORMAT) : null;
                  const w = pola ? pola.w : frame ? Math.round(offs2.iw) : Math.max(8, Math.round(short * SHAPE_DEFAULT_RATIO(it.kind)));
                  const h = pola ? pola.h : frame ? Math.round(offs2.ih) : it.ratio ? Math.max(4, Math.round(w * it.ratio)) : w;
                  const id = Math.random().toString(36).slice(2, 9);
                  const initialColor = creativeShapeColorFor(it.kind);
                  setObjects(prev => [...prev, {
                    id, type: 'shape',
                    kind: it.kind, hole: it.hole, filled: it.filled, shapeItemId: it.id,
                    ...(isClefTex(it.hole) ? { dotSize: CLEF_TEX_DEFAULTS.size, dotGap: CLEF_TEX_DEFAULTS.gap, stripeN: CLEF_TEX_DEFAULTS.stripeN } : {}),
                    /* 框線的粗細以「新增時的長邊」為準，之後拉大拉小都不變 */
                    lineBase: WAVE_LIKE_KINDS.has(it.kind)
          ? Math.max(8, Math.round(short * 0.24)) : Math.max(w, h),
                    textureBaseW: w, textureBaseH: h,
                    lineW: SHAPE_DEFAULT_LINEW(it.kind), dash: 0,
                    color: initialColor,
                    glow: 0, glowColor: initialColor,
                    ...(DUAL_COLOR_SHAPE_KINDS.has(it.kind) ? { innerColor: CREATIVE_DUAL_INNER } : {}),
                    x: frame && !pola ? offs2.ix + offs2.iw / 2 - w / 2 : offs2.cw / 2 - w / 2,
                    y: frame && !pola ? offs2.iy + offs2.ih / 2 - h / 2 : offs2.ch / 2 - h / 2,
                    w, h, rot: it.rot || 0,
                    ...(SPECIAL_LINE_KINDS.has(it.kind) ? { mo: startMotion({ type: 'shape', kind: it.kind }, { in: 'draw' }) } : {}),
                    // 樂譜 3～6：預設進場果凍ll、常駐波浪
                    ...(scoreCanRandom(it.kind) ? { mo: startMotion({ type: 'shape', kind: it.kind }, { in: 'score-seq', idle: 'grid-wave' }) } : {}),
                    // 花式排列：每一種自己的預設動畫（見 utils/fancyMotion）
                    ...(fancyMotionCfg(it.kind) ? { mo: startMotion({ type: 'shape', kind: it.kind }, { in: fancyMotionCfg(it.kind)!.defIn, idle: fancyMotionCfg(it.kind)!.defIdle }) } : {}),
                    // 樂譜 1、2（照原圖描的）：預設沒有進場動畫
                    ...(isScoreKind(it.kind) && !scoreCanRandom(it.kind) ? { mo: { ...MO_DEFAULT, in: 'none' } } : {}),
                    // 星芒：常駐動畫預設是縮放；有光環的預設旋轉
                    ...(it.kind === 'hole' && String(it.hole || '').startsWith('sb-')
                      ? (() => { const idle = glintHasRing(it.hole) ? 'spin' : 'breathe';
                          return { mo: startMotion({ type: 'shape', kind: it.kind, hole: it.hole }, { in: MO_DEFAULT.in, idle }) }; })() : {}),
                    // 邊框：沒有預設動畫（不進場、不常駐）；拍立得預設常駐搖擺
                    ...(frame ? { mo: pola ? startMotion({ type: 'shape', kind: it.kind }, { idle: 'wobble' }) : { ...MO_DEFAULT, in: 'none', idle: 'none' }, frameRange: frameRangeDefault(it.kind), frameFeather: MIST_FEATHER_DEFAULT, frameRound: MIST_ROUND_DEFAULT,
                      // 拍立得的紋理預設：大小 10、間距 15（滑桿上的數字）
                      dotSize: pola ? mistSizeFromUi(10) : MIST_TEX_SIZE_DEFAULT, dotGap: pola ? mistGapFromUi(15) : MIST_TEX_GAP_DEFAULT } : {}),
                  }]);
                  setSelectedObj(id);
                  setSelectedTarget(null);
                };
                return (
                  <div className="max-w-md mx-auto space-y-4 animate-in fade-in duration-300">
                    {/* 按鈕與圖標尺寸跟經典拼圖的加號頁完全一致；
                        只差沒有「新增佈局」——創意拼圖的版面是排版＋遮罩決定的。 */}
                    {addSub === 'symbol' ? (
                      /* 這一頁的外框左右各留 20 點；符號清單往外撐 4 點，變成跟跨頁拼圖、排序網站一樣的左右各 16 點，
                         一排放得下的寬度才會一模一樣（不然同一個順序在這裡換行的位置會不同） */
                      <div className="-mx-1">
                      <SymbolPicker
                        onBack={() => setAddSub('root')}
                        onPrepare={(symbol) => { prepareAddSymbol(symbol); }}
                        selected={addPaletteChoice?.type === 'symbol' ? addPaletteChoice.symbol : null}
                        onPick={(symbol) => {
                          const choice = { type: 'symbol', symbol };
                          setAddPaletteChoice(choice);
                          if (brushMode === 'pen' && objectBrushChoice) setObjectBrushChoice(choice);
                          addSymbol(symbol);
                        }}
                      />
                      </div>
                    ) : addSub === 'root' ? (
                    /* key 是必要的：兩個分頁的最外層都是 <div>，沒有 key 的話
                       React 會當成同一顆、只換 className —— 清單那邊的 <button>
                       就被留下來直接變成這一頁的按鈕，而按鈕掛著 transition-all，
                       於是從「返回鍵那個大小」一路補間過來，看起來就是抖一下。 */
                    /* 分兩排：上排是「從相簿拿東西進來」（圖片／影片），
                       下排是「這個 App 自己生的東西」（文字／符號／圖形）。
                       五顆擠成一排會讓每一顆只剩七十幾像素，而且兩種性質的
                       東西混在一起也不好找。字都加 whitespace-nowrap，
                       格子再窄也不會被拆成兩行、變得比隔壁高一截。 */
                    <div key="add-root" className="flex flex-col gap-2 mt-5">
                    {/* 「匯入影片」拿掉之後剩四顆，就排成一排 ——
                        本來拆兩排是因為有五顆。 */}
                    <div className="flex justify-center gap-2">
                      <button
                        onClick={() => objFileInputRef.current?.click()}
                        className="flex flex-col items-center justify-center py-4 px-1 bg-white/[0.012] border border-white/10 hover:border-white/30 hover:bg-white/10 rounded-2xl transition-all gap-2 active:scale-95 flex-1 max-w-[130px]"
                      >
                        <Icon name="add_photo_alternate" className="text-[24px] text-white/80" />
                        <span className="text-[11px] font-bold tracking-widest text-white/90 whitespace-nowrap">匯入圖片</span>
                      </button>
                      <button
                        onClick={addText}
                        className="flex flex-col items-center justify-center py-4 px-1 bg-white/[0.012] border border-white/10 hover:border-white/30 hover:bg-white/10 rounded-2xl transition-all gap-2 active:scale-95 flex-1 max-w-[130px]"
                      >
                        <Type size={24} strokeWidth={1.5} className="text-white opacity-80" />
                        <span className="text-[11px] font-bold tracking-widest text-white/90 whitespace-nowrap">新增文字</span>
                      </button>
                      {/* 新增符號：內容之後再補，先把位置與外觀定下來 */}
                      <button
                        onClick={() => setAddSub('symbol')}
                        className="flex flex-col items-center justify-center py-4 px-1 bg-white/[0.012] border border-white/10 hover:border-white/30 hover:bg-white/10 rounded-2xl transition-all gap-2 active:scale-95 flex-1 max-w-[130px]"
                      >
                        {/* 圖示不能用 Material 的 emoji_symbols：專案裡那份是**子集**，
                            只打包了真的有用到的 73 顆，emoji_symbols 不在裡面 ——
                            用了會直接把「emoji_symbols」這串英文字印在按鈕上、
                            還會撐爆格子蓋到隔壁兩顆。改用跟旁邊「新增文字」「新增圖形」
                            同一套的 lucide 線條圖示。 */}
                        <span className="text-white opacity-80 h-6 flex items-center" data-add-symbol-icon="vortex" style={{transform:'translateX(-1.125px)'}}><VortexIcon size={18} /></span>
                        <span className="text-[11px] font-bold tracking-widest text-white/90 whitespace-nowrap">新增符號</span>
                      </button>
                      <button
                        onClick={() => setAddSub('shape')}
                        className="flex flex-col items-center justify-center py-4 px-1 bg-white/[0.012] border border-white/10 hover:border-white/30 hover:bg-white/10 rounded-2xl transition-all gap-2 active:scale-95 flex-1 max-w-[130px]"
                      >
                        <Blocks size={24} strokeWidth={1.5} className="text-white opacity-80 translate-x-px" />
                        <span className="text-[11px] font-bold tracking-widest text-white/90 whitespace-nowrap">新增貼圖</span>
                      </button>
                    </div>
                    </div>
                    ) : (
                      /* 點進「新增圖形」才看得到的圖案清單，跟經典拼圖同一份：
                         三排（實心／邊框／線條），點一下就加到版面正中間。
                         （key 的理由見上面那一頁） */
                      <div key="add-shape" className="pt-1">
                        <div className="flex items-center gap-2 mb-3">
                          <button
                            onClick={() => setAddSub('root')}
                            aria-label="返回"
                            title="返回"
                            className="shrink-0 w-9 h-9 -ml-2 flex items-center justify-center text-white/60 hover:text-white active:scale-90 transition-[color,transform]"
                          >
                            <Icon name="arrow_back" className="text-[20px]" />
                          </button>
                          <span className="text-[10px] font-bold text-[#888] uppercase tracking-widest">新增貼圖</span>
                        </div>
                        {(shapePickRef.current = (it: any) => {
                          const choice = { type: 'shape', item: it };
                          setAddPaletteChoice(choice);
                          if (brushMode === 'pen' && objectBrushChoice) setObjectBrushChoice(choice);
                          addShape(it);
                        }, null)}
                        <CreativeShapePicker selectedId={addPaletteChoice?.type === 'shape' ? addPaletteChoice.item?.id : undefined} onPick={onShapePick} />
                      </div>
                    )}
                  </div>
                );
              })}
              {tabPanel('objedit', () => {
                const editRegionIndex = selectedRegionPhoto ?? (baseSelected ? 0 : null);
                // 即時編輯在手勢或延遲提交之前都由 ref 負責。
                // 分頁或特效卡片 render 時不能把前一份 React 快照回灌到 ImageAdjustPanel、蓋掉比較新的特效
                const regionPhoto = editRegionIndex !== null ? photoRegionRef.current?.photos[editRegionIndex] : null;
                const regionEditing = !!regionPhoto?.src;
                /* 簡易拼圖的整體：面板拿第一張當縮圖，改的時候把「這一次改了哪幾項」套到每一張 */
                const allPhoto = !regionEditing && simpleAllEditing ? photoRegionRef.current?.photos.find(p => p.src) : null;
                const allEditing = !!allPhoto;
                /* 底是影片：選中底的時候編輯的就是那段影片本人（濾鏡、調節、特效、構圖）。
                   設定記在 baseVidEdit 上（不放進 imageState，見那裡的註解），每一格畫的時候才套（見 renderToCanvas 的 baseVidEdited）。 */
                const baseVideoEditing = !regionEditing && baseSelected && !!imageState?.vid && isVideoEl(imageState?.img);
                const sel = regionEditing ? {...regionPhoto,id:`region-photo-${editRegionIndex}`,type:'image',img:decodedRegionPhotos.current.get(regionPhoto.src)}
                  : allEditing ? {...allPhoto,fx:simpleAllFxRef.current,id:'region-photo-all',type:'image',img:decodedRegionPhotos.current.get(allPhoto!.src)}
                  : baseVideoEditing ? baseVideoSel(imageState, bvEdit, baseVidPoster)
                  : objects.find(o => o.id === selectedObj) || null;
                const patch = (d0: any, input?: AdjustmentInput) => {
                  let d = sel?.type === 'shape' ? texFollow(sel, d0) : d0;
                  // 特效卡片照原本點的那一張排隊套用；滑桿可能在面板重畫前就送到，
                  // 所以只把「這次改的那一項」疊到目前那張原本的設定上
                  const tuning = simple && (regionEditing || allEditing) ? input : undefined;
                  const liveEditIdx = tuning?.deferred ? editRegionIndex :
                    selectedRegionPhotoRef.current ?? (baseSelected ? 0 : null);
                  const liveRegionPhoto = liveEditIdx !== null ? photoRegionRef.current?.photos[liveEditIdx] : null;
                  const liveRegionEditing = !!liveRegionPhoto?.src;
                  const liveAllEditing = tuning ? liveEditIdx === null : !liveRegionEditing && allEditing;
                  if (tuning) {
                    if (!liveAllEditing && !liveRegionEditing) return;
                    if (tuning.deferred && regionEditing && liveRegionPhoto?.src !== regionPhoto?.src) return;
                    if (tuning.deferred === false && liveEditIdx !== editRegionIndex) {
                      const base = liveAllEditing ? photoRegionRef.current?.globalFx : liveRegionPhoto?.fx;
                      d = { ...d, fx: { ...base, ...tuning.delta } };
                    }
                  }
                  if (baseVideoEditing) {
                    const keep: any = {};
                    if ('fx' in d) keep.fx = d.fx;
                    if ('geo' in d) keep.geo = d.geo;
                    const v = imageState.img;
                    if (Object.keys(keep).length) setBaseVidEdit(e => ({ ...(e.img === v ? e : {}), ...keep, img: v }));
                    return;
                  }
                  if (liveAllEditing && photoRegionRef.current) {
                    /* 全部照片：改的是整張拼圖上面那一層（見 renderToCanvas 的 globalFx），不動每一張自己的調整。
                       每一格只要把已經拼好的整張圖套一次（GPU）；色彩表先交給背景執行緒烤，主執行緒不卡 */
                    if (!('fx' in d)) return;
                    const next: any = { ...(d.fx || {}) };
                    for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
                    if (!simple) {
                      /* 創意拼圖的整張：這一次改了哪幾項，就把那幾項寫進每一張自己的設定（其他項各自保留） */
                      const prev: any = simpleAllFxRef.current || {};
                      const changed = [...new Set([...Object.keys(prev), ...Object.keys(next)])].filter(k => JSON.stringify(prev[k]) !== JSON.stringify(next[k]));
                      simpleAllFxRef.current = next;
                      if (!changed.length) return;
                      clearPhotoDimmer();
                      const cur = photoRegionRef.current;
                      const allNext = { ...cur, photos: cur.photos.map(p => {
                        if (!p.src) return p;
                        const fx: any = { ...(p.fx || {}) };
                        for (const k of changed) { if (next[k] === undefined) delete fx[k]; else fx[k] = next[k]; }
                        return { ...p, fx };
                      }) };
                      if (!recolourNative(allNext)) commitRegion(allNext, true);
                      return;
                    }
                    simpleAllFxRef.current = next;
                    clearPhotoDimmer();
                    photoRegionRef.current = { ...photoRegionRef.current, globalFx: next };
                    /* 把整張拼圖當成「一張照片」來調：拼好的那張不動，每一格只在 GPU 上套一次效果，直接蓋在預覽上
                       （跟編輯單張照片同一種成本）。手停下來才正式重畫一次（切回每一格），畫面就跟存檔完全一樣 */
                    // Native colour updates already present the final result, as in
                    // single-photo tuning. Keep settlement for any prior web overlay.
                    if (recolourNative(photoRegionRef.current!)) {
                      if (!globalOverlay.current && !globalSettle.current) return;
                    } else if (!showGlobalOverlay(next)) commitRegion(photoRegionRef.current!, true);
                    if (globalSettle.current) clearTimeout(globalSettle.current);
                    globalSettle.current = window.setTimeout(() => { globalSettle.current = 0; hideGlobalOverlay(); globalLast.current = null; commitRegion(photoRegionRef.current!, true); }, globalSettleMs());
                  } else if (liveRegionEditing && photoRegionRef.current) {
                    clearPhotoDimmer();
                    const beforeEdit = photoRegionRef.current;
                    const nextRegion = {...beforeEdit,photos:beforeEdit.photos.map((p,i)=>i===liveEditIdx ? {...p,...d} : p)};
                    /* 原生照片層開著、只改顏色：網頁不重畫，只換原生色表（見 recolourNative） */
                    if ('fx' in d && Object.keys(d).length === 1 && recolourNative(nextRegion)) return;
                    /* 編輯裡的拼圖、「全部照片」已經套了整體那一層：調單張時正式路線每一格要
                       整張重拼 → 重套整體 → 切回每一塊 → 整個畫面重畫，而且會被節流，拖 60 格畫面只換 10 次（一頓一頓）。
                       改成跟拖「無縫」同一條即時路：重拼、GPU 套整體那一層、直接蓋在預覽上（少了切塊和整個畫面重畫）。
                       手停下來 280ms 才正式重畫一次（含復原紀錄），畫面跟存檔完全一樣 */
                    const gfx = simple && 'fx' in d && nextRegion.globalFx && hasPhotoFx(nextRegion.globalFx as PhotoFx) ? nextRegion.globalFx as PhotoFx : null;
                    if (gfx) {
                      photoRegionRef.current = nextRegion;
                      if (['brightness', 'exposure', 'contrast'].includes(tuneTool) &&
                        supportsResidentGlobalTune(nextRegion, gfx, liveEditIdx) &&
                        supportsSceneColour(nextRegion.photos[liveEditIdx]?.fx as PhotoFx)) {
                        queueGlobalTuneFrame({ before: beforeEdit, next: nextRegion, index: liveEditIdx, gfx });
                        if (globalSettle.current) clearTimeout(globalSettle.current);
                        globalSettle.current = window.setTimeout(() => {
                          globalSettle.current = 0; globalTuneEpoch.current++; globalTunePending.current = null;
                          hideGlobalOverlay(); globalLast.current = null; commitRegion(photoRegionRef.current!, true);
                        }, globalSettleMs());
                        return;
                      }
                      if (showGlobalOverlay(gfx, true, liveEditIdx, beforeEdit)) {
                        if (globalSettle.current) clearTimeout(globalSettle.current);
                        globalSettle.current = window.setTimeout(() => { globalSettle.current = 0; hideGlobalOverlay(); globalLast.current = null; commitRegion(photoRegionRef.current!, true); }, globalSettleMs());
                        return;
                      }
                    }
                    commitRegion(nextRegion,!!d.fx);
                  } else if (maskSliderLive.current?.id === sel?.id) {
                    /* 貼圖的滑桿拖動中：只改畫布要用的那份、直接重畫，不重新整理整個工具（放開時才寫回狀態，見 shapeLive） */
                    maskSliderLive.current!.patch = { ...maskSliderLive.current!.patch, ...d };
                    objectsRef.current = objectsRef.current.map(o => o.id === sel.id ? { ...o, ...d } : o);
                    regionPaintRef.current?.();
                    occupancyBus.current.forEach(f => f()); // 選取框跟著即時變（只重畫那兩小塊疊層）
                  } else setObjects(prev => prev.map(o => o.id === sel.id ? { ...o, ...d } : o));
                };
                /** 貼圖滑桿的按上／放開：按上時開即時通道，放開時一次寫回狀態（放開那一格才重新整理工具） */
                const shapeLive = (active: boolean) => {
                  if (!sel || sel.type !== 'shape') return;
                  if (active) { maskSliderLive.current = { id: sel.id, patch: {} }; return; }
                  const held = maskSliderLive.current; maskSliderLive.current = null;
                  if (held && Object.keys(held.patch).length) setObjects(prev => prev.map(o => o.id === held.id ? { ...o, ...held.patch } : o));
                };
                // 圖片物件（不是影片、不是底圖格子）的效果滑桿走即時通道
                const liveObjFx = !regionEditing && !allEditing && sel?.type === 'image' && !isVideoEl(sel.img);
                const commitObjFxLive = () => {
                  const held = maskSliderLive.current; maskSliderLive.current = null;
                  if (held && Object.keys(held.patch).length) setObjects(prev => prev.map(o => o.id === held.id ? { ...o, ...held.patch } : o));
                };
                const move = (dir: number) => setObjects(prev => {
                  const i = prev.findIndex(o => o.id === sel.id);
                  const j = i + dir;
                  if (i < 0 || j < 0 || j >= prev.length) return prev;
                  const n = prev.slice(); const [x] = n.splice(i, 1); n.splice(j, 0, x); return n;
                });
                if (!sel) return (
                  // 位置與字樣跟經典拼圖同一份
                  <div className="h-full flex items-center justify-center pb-6">
                    <p className="text-[11px] text-white/40 text-center">請先選中圖片或文字</p>
                  </div>
                );
                if (sel.type === 'shape') {
                  if(isBackdropMask(sel.kind)){
                    /* 拖遮罩滑桿時不經過 React：每一格只改 objectsRef 再直接重畫畫布
                       （renderToCanvas 讀的就是 objectsRef），放開才寫回 state。
                       如果每一格都 setObjects → 整個創意拼圖（上千個元素）重新 render，
                       折射、格數滑桿才會一頓一頓。 */
                    const live=(d:any)=>{
                      if(!maskSliderLive.current){patch(d);return;}
                      maskSliderLive.current.patch={...maskSliderLive.current.patch,...d};
                      objectsRef.current=objectsRef.current.map(o=>o.id===sel.id?{...o,...d}:o);
                      regionPaintRef.current?.();
                    };
                    const interaction=(active:boolean)=>{
                      if(active){maskSliderLive.current={id:sel.id,patch:{}};return;}
                      const held=maskSliderLive.current;maskSliderLive.current=null;
                      if(held&&Object.keys(held.patch).length)setObjects(prev=>prev.map(o=>o.id===held.id?{...o,...held.patch}:o));
                    };
                    return <BackdropMaskControls kind={sel.kind} settings={sel} onChange={live} onInteraction={interaction}/>;
                  }
                  const isLine = SPECIAL_LINE_KINDS.has(sel.kind || '');
                  const isGrid = GRID_SHAPE_KINDS.has(sel.kind);
                  const hasWidth = isLine || isGrid || !sel.filled;
                  const hasDash = !sel.filled && (!isLine || sel.kind === 'line') && sel.kind !== 'grid-plus' && !shapeHasNoDash(sel.kind);
                  const outlineShape = isOutlineShape(sel.kind, sel.filled === false ? false : !!sel.filled);
                  const texChoices = shapeTexOptions(sel.kind, sel.filled === false ? false : !!sel.filled);
                  const isDoubleContour = DOUBLE_CONTOUR_SHAPE_KINDS.has(sel.kind || '');
                  /* 星芒是一束光，描邊、紋理都不合理，不給調 */
                  const isGlint = sel.kind === 'hole' && String(sel.hole || '').startsWith('sb-');
                  // 霧白邊框也沒有描邊、紋理、發光
                  const noDecor = isGlint || isFrameShape(sel.kind);
                  /* 圖形調整：欄位與經典拼圖那顆 ShapeEditorPanel 一致。
                     圖層上下不放這裡 —— 選中時畫面上那排工具列本來就有。 */
                  return (
                    <div className="max-w-md mx-auto h-full animate-in fade-in duration-300">
                      <TunePrewarm id={sel.id} target={tunePrewarmId} pass={tunePrewarmPass} paint={regionPaintRef} />
                      {/* 模糊圖形的面板很短，整頁固定不捲動 */}
                      <div className={`edge-scroll ${isBlurShape(sel.kind) ? 'overflow-hidden' : 'overflow-y-auto'} overflow-x-hidden no-scrollbar px-2`}>
                        {/* 底下留一段（跟經典拼圖的圖形編輯一樣的 pb-14）——
                            捲到最底時最後那一格不會貼著邊，也比較好按。 */}
                        <div className="flex flex-col gap-3.5 pb-14">
                          {/* 最上面就是圖形自己的顏色，色票直接攤開（不再放「顏色」標題） */}
                          {swatchStrip(sel.color || SHAPE_DEFAULT_COLOR, SOFT_COLORS, (c: string) => patch({ color: c, glowColor: c }), true)}
                          {(DUAL_COLOR_SHAPE_KINDS.has(sel.kind || '') || /^(square|circle)-(star|heart)-cutout$/.test(sel.kind || '')) && (
                            <div className="flex items-center gap-3 px-2">
                              <div className="flex-1 min-w-0">{shapeSlider('圖案大小', sel.innerSize ?? compositeInnerDefault(sel.kind || ''), 10, 90,
                                (v: number) => patch({ innerSize: v }), shapeLive)}</div>
                              {DUAL_COLOR_SHAPE_KINDS.has(sel.kind || '') && <button
                                title="圖案顏色" className="w-8 h-6 rounded-[4px] shrink-0 border border-white/10"
                                style={{backgroundColor:sel.innerColor || '#FFFFFF'}}
                                onClick={()=>setColorPickerTarget('shapeInner')} />}
                            </div>
                          )}
                          {hasWidth && <div className={`grid ${hasDash || STITCH_LINE_KINDS.has(sel.kind) ? 'grid-cols-2' : 'grid-cols-1'} gap-5 px-2`}>
                            {isGrid ? shapeSlider(GRID_DOT_KINDS.has(sel.kind) ? '大小' : '粗細', Math.round(((sel.lineW ?? 6) - 6) / 12 * 100), 0, 100,
                              (v: number) => patch({ lineW: 6 + v * .12 }), shapeLive)
                              : isLine
                                /* 線條：最細只到原本的 10（太細看不見），滑桿照樣 0～100 */
                                ? shapeSlider('粗細', lineWToUi(sel.lineW ?? 4), 0, 100, (v: number) => patch({ lineW: lineWFromUi(v) }), shapeLive)
                                : shapeSlider('粗細', Math.round((sel.lineW ?? 6) * 10), 1, 100, (v: number) => patch({ lineW: v / 10 }), shapeLive)}
                            {hasDash && shapeSlider('虛線', sel.dash || 0, 0, 100, (v: number) => patch({ dash: v }), shapeLive)}
                            {STITCH_LINE_KINDS.has(sel.kind) && <GapSlider value={(sel as any).lineGap ?? stitchGapDefault(sel.kind)}
                              onValue={(v: number) => {
                                // 元素數量不變，框的寬度跟著間距變，中心不動
                                const g0 = (sel as any).lineGap ?? stitchGapDefault(sel.kind);
                                const nw = stitchWidthForGap(sel.kind, sel.w, sel.h, g0, v);
                                patch({ lineGap: v, w: nw, x: sel.x + (sel.w - nw) / 2,
                                  ...((sel as any).textureBaseW ? { textureBaseW: (sel as any).textureBaseW * nw / sel.w } : {}) });
                              }} onInteraction={shapeLive} />}
                          </div>}
                          {/* 發光、描邊各自跟自己的顏色並排；顏色是兩段式的
                              （點一下才攤開色票），所以從 0 拉到 1 的瞬間
                              不會有欄位突然冒出來閃一下。 */}
                          {!isBlurShape(sel.kind) && !noDecor && <div className="flex items-center gap-3 px-2 order-1 w-full">
                            <div className="flex-1 min-w-0">
                              {/* 滑桿 100 ＝ 發光強度 3（glowToUi）；已放好的圖形外觀不變 */}
                              {/* 邊框類的上限是實心的六成（shapeGlowFromUi） */}
                              {/* 線條類：發光上限是原本的 40%；網格類：原本的 10%（滑桿照樣 0～100，
                                  所以網格能調得細十倍）。數字照存的值精確換算（換算是線性的），放開時不會跳一格。
                                  已經放好、超過新上限的舊貼圖外觀不變，滑桿先停在 100 */}
                              {(() => {
                                const glowFlag = outlineShape || isLine;
                                // 樂譜：發光上限是一般圖形的一成（滑桿照樣 0～100）
                                // 花式排列：發光上限是一般圖形的兩成（滑桿照樣 0～100）
                                const glowCap = isLine ? LINE_GLOW_CAP : isGrid ? GRID_GLOW_CAP : isScoreKind(sel.kind) ? 0.1 : isFancyKind(sel.kind) ? 0.1 : 1;
                                const perUi = shapeGlowFromUi(1, glowFlag) * glowCap;
                                const ui = glowCap < 1 ? Math.min(100, Math.round(glowAmount(sel.glow) * 100 / perUi)) : shapeGlowToUi(sel.glow, glowFlag);
                                return shapeSlider('發光', ui, 0, 100, (v: number) => {
                                  const g = shapeGlowFromUi(v * glowCap, glowFlag);
                                  patch(v > 0 && !sel.glowInit
                                    /* 第一次拉起來：發光顏色預設用這個圖形自己的顏色 */
                                    ? { glow: g, glowColor: sel.color || SHAPE_DEFAULT_COLOR, glowInit: true }
                                    : { glow: g });
                                }, shapeLive);
                              })()}
                            </div>
                            <ColorPick compact label="顏色" value={sel.glowColor || sel.color || SHAPE_DEFAULT_COLOR}
                              colors={GLOW_SWATCH_COLORS} onPick={(c: string) => patch({ glowColor: c })}
                              onOpen={() => setColorPickerTarget('shapeGlow')} />
                          </div>}
                          {/* 霧白邊框：範圍（全白往內多少）與羽化（淡出那段多寬）並排，下面一排是圓角 */}
                          {/* 拍立得：選規格（真實比例，框跟著換成那個比例、中心不動）、導入照片與調整、透明度 */}
                          {sel.kind === 'frame-polaroid' && <div className="px-2 order-1 w-full space-y-4">
                            <PolaroidFormatPicker value={(sel as any).frameOpts?.fmt} onPick={fmt => {
                              const r = polaroidResize(sel.w, sel.h, fmt);
                              patch({ frameOpts: { ...(sel as any).frameOpts, fmt }, w: r.w, h: r.h,
                                x: sel.x + (sel.w - r.w) / 2, y: sel.y + (sel.h - r.h) / 2, textureBaseW: r.w, textureBaseH: r.h } as any);
                            }} />
                            <PolaroidPhotoControls opts={(sel as any).frameOpts} onChange={d => patch({ frameOpts: { ...(sel as any).frameOpts, ...d } } as any)} />
                          </div>}
                          {isFrameShape(sel.kind) && !isMistFrame(sel.kind) && !isScatterFrame(sel.kind) && sel.kind !== 'frame-polaroid' && <div className="px-2 order-1 w-full grid grid-cols-2 gap-x-6">
                            {shapeSlider('範圍', Math.round((sel as any).frameRange ?? frameRangeDefault(sel.kind)), 0, 100,
                              (v: number) => patch({ frameRange: v } as any), shapeLive)}
                            {(FRAME_SLIDERS[sel.kind!] || []).filter(sl => sl.key !== 'glow').map(sl => <React.Fragment key={sl.key}>
                              {shapeSlider(sl.label, Math.round((sel as any).frameOpts?.[sl.key] ?? sl.def), 0, 100,
                                (v: number) => patch({ frameOpts: { ...(sel as any).frameOpts, [sl.key]: Math.round(v) } } as any), shapeLive)}
                            </React.Fragment>)}
                          </div>}
                          {/* 發光自己一整排（長的滑桿） */}
                          {isScatterFrame(sel.kind) && (() => {
                            const fo = (sel as any).frameOpts || {};
                            const ICONS: Record<string, React.ReactNode> = { gap: <ParamGlyph k="gap" />, size: <ParamGlyph k="size" />, sizeVar: <ParamGlyph k="sizeVar" />, angleVar: <Icon name="rotate_right" className="text-[17px]" /> };
                            const opt = (sl: { key: string; label: string; def: number }): ParamItem => ({ key: sl.key, label: sl.label, icon: ICONS[sl.key], def: sl.def,
                              value: Math.round(fo[sl.key] ?? sl.def), min: 0, max: 100,
                              onChange: (v: number) => patch({ frameOpts: { ...(sel as any).frameOpts, [sl.key]: Math.round(v) } } as any) });
                            const items: ParamItem[] = [
                              { key: 'range', label: '範圍', icon: <ParamGlyph k="range" />, def: Math.round(frameRangeDefault(sel.kind)), min: 0, max: 100,
                                value: Math.round((sel as any).frameRange ?? frameRangeDefault(sel.kind)), onChange: (v: number) => patch({ frameRange: v } as any) },
                              /* 「角度」拿掉（固定 0），「角度變化」就叫角度 */
                              ...(FRAME_SLIDERS[sel.kind!] || []).filter(sl => sl.key !== 'glow' && sl.key !== 'angle')
                                .map(sl => opt(sl.key === 'angleVar' ? { ...sl, label: '角度' } : sl)),
                              { key: 'glow', label: '發光', icon: <ParamGlyph k="glow" />, def: 0, min: 0, max: 100, value: Math.round(fo.glow ?? 0),
                                disabled: scatterAllNoGlow(fo.kinds), onChange: (v: number) => patch({ frameOpts: { ...(sel as any).frameOpts, glow: Math.round(v) } } as any) },
                            ];
                            return <div className="order-1 w-full -mb-2"><ParamStrip key={sel.id} items={items} onActive={shapeLive} /></div>;
                          })()}
                          {isScatterFrame(sel.kind) && <div className="px-2 order-1 w-full">
                            <ScatterKindsPicker value={(sel as any).frameOpts?.kinds}
                              onChange={kinds => patch({ frameOpts: { ...(sel as any).frameOpts, kinds } } as any)}
                              onShuffle={() => patch({ frameOpts: { ...(sel as any).frameOpts, seed: Math.floor(Math.random() * 1e6) } } as any)} />
                          </div>}
                          {isMistFrame(sel.kind) && <div className="px-2 order-1 w-full grid grid-cols-2 gap-x-6">
                            {shapeSlider('範圍', mistRangeToUi((sel as any).frameRange ?? MIST_RANGE_DEFAULT), 0, 100,
                              (v: number) => patch({ frameRange: mistRangeFromUi(v) } as any), shapeLive)}
                            {shapeSlider('羽化', Math.round((sel as any).frameFeather ?? MIST_FEATHER_DEFAULT), 0, 100,
                              (v: number) => patch({ frameFeather: v } as any), shapeLive)}
                          </div>}
                          {isMistFrame(sel.kind) && <div className={`px-2 order-1 w-full grid ${sel.kind === 'mist-frame-tb' ? 'grid-cols-1' : 'grid-cols-2'} gap-x-6`}>
                            {/* 上下版只有上下兩條霧，沒有轉角，所以不給圓角；透明度自己佔一整排 */}
                            {sel.kind !== 'mist-frame-tb' && shapeSlider('圓角', Math.round((sel as any).frameRound ?? MIST_ROUND_DEFAULT), 0, 100,
                              (v: number) => patch({ frameRound: v } as any), shapeLive)}
                            {shapeSlider('透明度', Math.round(sel.opacity ?? 100), 0, 100,
                              (v: number) => patch({ opacity: v }), shapeLive)}
                          </div>}
                          {/* 星芒只有這一個「發光」：排序工具裡叫「柔光範圍」，同一個數（0～80）。
                              一般圖形那種陰影式的發光不給星芒用 */}
                          {isGlint && <div className="px-2 order-1 w-full">
                            {shapeSlider('發光', Math.round(sel.glintGlow ?? glintDefaultGlow(sel.hole)), 0, 80,
                              (v: number) => patch({ glintGlow: v }), shapeLive)}
                          </div>}
                          {/* 樂譜：點一下就照樂理重新排一組音符（五線譜、譜號不變） */}
                          {(fancyCanRandom(sel.kind) || fancyHasParams(sel.kind)) && (() => {
                            /* 花式排列：色票（最上面）→ 隨機排列按鈕 → 數量 → 其他滑桿 */
                            const kind = sel.kind as string, P = FANCY_PARAM[kind], ob: any = sel;
                            const box = kind === 'fancy-boxrandom', hasJit = fancyHasJit(kind);   // 魔法棒也有「隨機大小」
                            const cnt = ob.fancyCount ?? P?.count[2], gp = ob.fancyGap ?? P?.gap, sd = ob.fancySeed ?? 0;
                            const jit = ob.fancyJit ?? fancyJitDefault(kind), sz = ob.fancySize ?? FANCY_SIZE_DEFAULT;
                            const set = (q: { seed?: number; count?: number; jit?: number; size?: number }) => {
                              const seed = q.seed ?? sd, count = q.count ?? cnt, j2 = q.jit ?? jit, s2 = q.size ?? sz;
                              patch({ fancySeed: seed, fancyCount: count, fancyGap: gp, ...(hasJit ? { fancyJit: j2, fancySize: s2 } : {}),
                                scoreSeed: P ? fancyPack(seed, count, gp, hasJit ? { jit: j2, size: s2 } : undefined) : seed } as any);
                            };
                            return <div className="px-2 w-full space-y-4" style={{ order: 0 }}>
                              {fancyCanRandom(kind) && <button onClick={(e) => { scoreRandomFeedback(e.currentTarget); set({ seed: 1 + Math.floor(Math.random() * (P ? 999998 : 1e9)) }); }}
                                className={SCORE_RANDOM_BTN}>隨機排列</button>}
                              {P && shapeSlider('數量', cnt, P.count[0], P.count[1], (v: number) => set({ count: Math.round(v) }), shapeLive)}
                              {box && shapeSlider('大小', sz, 0, 100, (v: number) => set({ size: Math.round(v) }), shapeLive)}
                              {hasJit && shapeSlider('隨機大小', jit, 0, 100, (v: number) => set({ jit: Math.round(v) }), shapeLive)}
                            </div>;
                          })()}
                          {scoreCanRandom(sel.kind) && <div className="px-2 order-1 w-full">
                            <button onClick={(e) => { scoreRandomFeedback(e.currentTarget); patch({ scoreSeed: 1 + Math.floor(Math.random() * 1e9) }); }}
                              className={SCORE_RANDOM_BTN}>
                              隨機音符
                            </button>
                          </div>}
                          {/* 樂譜不給描邊 */}
                          {!isDoubleContour && !isGrid && !noDecor && !isBlurShape(sel.kind) && !isScoreKind(sel.kind) && <div className="flex items-center gap-3 px-2 order-2 w-full">
                            <div className="flex-1 min-w-0">
                              {shapeSlider('描邊', Math.round(Math.min(strokeCapOf(sel.kind), sel.strokeW ?? 0) / strokeCapOf(sel.kind) * 100), 0, 100,
                                (v: number) => patch({ strokeW: v / 100 * strokeCapOf(sel.kind) }), shapeLive)}
                            </div>
                            <ColorPick compact label="顏色" value={sel.strokeColor || '#000000'}
                              onPick={(c: string) => patch({ strokeColor: c })}
                              onOpen={() => setColorPickerTarget('shapeStroke')} />
                          </div>}
                          {isDoubleContour && (
                            <div className="px-2 order-2 w-full">
                              {shapeSlider('外框粗細', sel.outlineWidth ?? 0, 0, 100,
                                (v: number) => patch({ outlineWidth: v }), shapeLive)}
                            </div>
                          )}
                          {/* 紋理整組收在同一格：種類、顏色、滑桿全部在同一個框裡
                              （跟經典拼圖的「背景紋理」同一種排法）。顏色常駐。
                              點點是一個顏色＋大小／間距；條紋是兩個顏色＋粗細／方向。 */}
                          {!isLine && !isGlint && !GRID_SHAPE_KINDS.has(sel.kind) && !isBlurShape(sel.kind) && texChoices.length > 0 && !shapeTexDisabled(sel.kind, sel.filled === false ? false : !!sel.filled, sel.hole) && (() => {
                            const tex0 = texOf(sel);
                            const tex = texChoices.some(([id]) => id === tex0) ? tex0 : 'none';
                            return (
                          <div className="bg-[#111] border border-[#222] rounded-[6px] overflow-hidden order-3">
                            <div className="h-[47px] flex items-center justify-between px-3">
                              <span className="text-[10px] font-bold text-[#888] shrink-0 whitespace-nowrap mr-2">紋理</span>
                              <div className="flex items-center gap-2 min-w-0">
                                <div className="flex bg-[#0a0a0a] border border-[#222] p-0.5 rounded-[4px] min-w-0 overflow-x-auto no-scrollbar [&>button]:shrink-0 [&>button]:whitespace-nowrap">
                                  {texChoices.map(([id, label]) => (
                                    <button
                                      key={id}
                                      onClick={() => patch({ tex: id, dots: id === 'dot', ...(id === 'gingham' && tex !== 'gingham' ? { stripeN: ginghamDefaultFor(sel.kind) } : {}),
                                        // 樂譜：格紋預設 25、條紋 30，點點／星星／愛心的間距預設 0
                                        ...(isScoreKind(sel.kind) && tex !== id ? (id === 'gingham' ? { stripeN: 25 } : id === 'stripe' ? { stripeN: 30 } : ['dot', 'star', 'heart'].includes(id) ? { dotGap: 0 } : {}) : {}) } as any)}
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
                                      onClick={() => setColorPickerTarget('shapeStripeA')}
                                      title="條紋顏色一"
                                      className="w-6 h-6 rounded-[4px] shrink-0 border border-white/10 shadow-inner hover:border-white/40 transition-colors"
                                      style={{ backgroundColor: sel.stripeA || STRIPE_A }}
                                    />
                                    <button
                                      onClick={() => setColorPickerTarget('shapeStripeB')}
                                      title="條紋顏色二"
                                      className="w-6 h-6 rounded-[4px] shrink-0 border border-white/10 shadow-inner hover:border-white/40 transition-colors"
                                      style={{ backgroundColor: sel.stripeB || '#FFFFFF' }}
                                    />
                                  </div>
                                ) : (
                                  <button
                                    onClick={() => setColorPickerTarget('shapeDot')}
                                    title="紋理顏色"
                                    className="w-8 h-6 rounded-[4px] shrink-0 border border-white/10 shadow-inner hover:border-white/40 transition-colors"
                                    style={{ backgroundColor: sel.dotColor || SHAPE_TEX_COLOR }}
                                  />
                                )}
                              </div>
                            </div>
                            {isStripeLikeTex(tex) ? (
                              /* 條紋沒有間距可以調（一條接著一條），只有條數。
                                 右邊那一格放直式／橫式，跟滑桿並排。 */
                              <div className="grid grid-cols-2 gap-x-7 gap-y-4 px-3 pt-2 pb-3 border-t border-[#1c1c1c] items-end">
                                {/* 左右各留 8px，畫出來的線才會收在自己那一欄裡 */}
                                <div className="px-2">
                                  {isClefTex(sel.hole)
                                    ? shapeSlider('數量', clefStripeToUi(sel.stripeN ?? CLEF_TEX_DEFAULTS.stripeN), 0, CLEF_STRIPE_MAX - CLEF_STRIPE_MIN, (v: number) => patch({ stripeN: clefStripeFromUi(v) }), shapeLive)
                                    : sel.kind === 'frame-polaroid' && tex === 'gingham'
                                      /* 拍立得格紋：最少 10 格，滑桿照樣 0～100 */
                                      ? shapeSlider('數量', polaGingToUi(sel.stripeN ?? POLA_GING_DEFAULT), 0, 100, (v: number) => patch({ stripeN: polaGingFromUi(v) }), shapeLive)
                                      : shapeSlider('數量', sel.stripeN ?? STRIPE_N_DEFAULT, 0, tex === 'gingham' ? GINGHAM_N_MAX : STRIPE_N_MAX, (v: number) => patch({ stripeN: v }), shapeLive)}
                                </div>
                                {tex === 'gingham' ? (
                                  <div className="px-2">{shapeSlider('角度', gingAngleUi(sel.stripeDir), 0, 100, (v: number) => patch({ stripeDir: gingDirOf(v) } as any), shapeLive)}</div>
                                ) : <div className="space-y-1.5">
                                  <span className="text-[11px] font-bold text-white/70">方向</span>
                                  <div className="flex bg-[#0a0a0a] border border-[#222] p-0.5 rounded-[4px]">
                                    {STRIPE_DIRS.map(([d, label]) => (
                                      <button
                                        key={d}
                                        onClick={() => patch({ stripeDir: d })}
                                        className={`flex-1 h-6 text-[10px] font-bold rounded-[2px] transition-all ${
                                          (sel.stripeDir === 'h' ? 'h' : 'v') === d ? 'bg-[#333] text-white shadow-sm' : 'text-[#555] hover:text-[#888]'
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
                                {isClefTex(sel.hole)
                                  ? shapeSlider('大小', clefSizeToUi(sel.dotSize ?? CLEF_TEX_DEFAULTS.size), 0, 100, (v: number) => patch({ dotSize: clefSizeFromUi(v) }), shapeLive)
                                  : isFrameShape(sel.kind)
                                  ? shapeSlider('大小', mistSizeToUi(sel.dotSize ?? MIST_TEX_SIZE_DEFAULT), 0, 100, (v: number) => patch({ dotSize: mistSizeFromUi(v) }), shapeLive)
                                  : shapeSlider('大小', sel.dotSize ?? 50, 0, 100, (v: number) => patch({ dotSize: v }), shapeLive)}
                                {isClefTex(sel.hole)
                                  ? shapeSlider('間距', clefGapToUi(sel.dotGap ?? CLEF_TEX_DEFAULTS.gap), 0, 100, (v: number) => patch({ dotGap: clefGapFromUi(v) }), shapeLive)
                                  : isFrameShape(sel.kind)
                                  ? shapeSlider('間距', mistGapToUi(sel.dotGap ?? MIST_TEX_GAP_DEFAULT), 0, 100, (v: number) => patch({ dotGap: mistGapFromUi(v) }), shapeLive)
                                  : shapeSlider('間距', sel.dotGap ?? 20, 0, 100, (v: number) => patch({ dotGap: v }), shapeLive)}
                                {isGridTex(tex) && <div className="col-span-2">{shapeSlider('擠壓',maskTextureSquashToUi(sel.dotSquash??50),0,100,(v:number)=>patch({dotSquash:maskTextureSquashFromUi(v)}), shapeLive)}</div>}
                              </div>
                            )}
                          </div>
                            );
                          })()}
                          {shapeSupportsFeather(sel.kind, sel.filled, sel.hole) && (
                            <div className="px-2 order-5 w-full">
                              {shapeSlider('羽化', sel.shapeFeather || 0, 0, 100,
                                (v: number) => patch({ shapeFeather: v }), shapeLive)}
                            </div>
                          )}
                          {isBlurShape(sel.kind) && (
                            <div className="px-2 order-1 w-full">
                              {shapeSlider('模糊', sel.shapeFeather ?? blurShapeDefault(sel.kind), 0, 100,
                                (v: number) => patch({ shapeFeather: v }), shapeLive)}
                            </div>
                          )}
                          {/* 箭身長度放在發光上面（order-0 排在發光的 order-1 前面） */}
                          {isArrowShape(sel.kind) && (
                            <div className="px-2 order-0 w-full">
                              {shapeSlider('箭身長度', arrowShaftUi(sel.w, sel.h, sel.kind, sel.textureBaseW || sel.w, sel.textureBaseH || sel.h), 0, 400,
                                (v: number) => setObjects(prev => prev.map(o => {
                                  if (o.id !== sel.id) return o;
                                  const r = arrowResize(o.w, o.h, v, o.kind, o.textureBaseW || o.w, o.textureBaseH || o.h);
                                  return { ...o, w: r.w, x: o.x + (o.w - r.w) / 2, textureBaseW: r.baseW, textureBaseH: o.textureBaseH || o.h };
                                })), shapeLive)}
                            </div>
                          )}
                          {/* 粗細與虛線只有空心／線條才有，放在最後面 */}
                        </div>
                      </div>
                    </div>
                  );
                }
                return (
                  sel.type === 'text' ? (() => { const textPanel = (
                    <div className="max-w-md mx-auto h-full animate-in fade-in duration-300">
                      <TextEditorPanel
                        symbol={!!sel.sym}
                        /* 符號：描邊／發光的顏色點進獨立的顏色頁；一般文字在冒出來的編輯頁裡用自己的顏色頁 */
                        onPickColor={sel.sym ? (which: 'stroke' | 'glow') =>
                          setColorPickerTarget(which === 'stroke' ? 'textStroke' : 'textGlow') : undefined}
                        layer={{
                          text: sel.text, sym: sel.sym, color: sel.color, fontFamily: sel.fontFamily,
                          fontSize: sel.size, bold: sel.bold, italic: sel.italic,
                          letterSpacing: sel.letterSpacing, strokeWidth: sel.strokeWidth,
                          strokeColor: sel.strokeColor, glow: sel.glow, glowColor: sel.glowColor,
                          shadowAmt: sel.shadowAmt, shadowColor: sel.shadowColor, shadowBlur: sel.shadowBlur, shadowDist: sel.shadowDist, shadowAngle: sel.shadowAngle,
                          bgOn: sel.bgOn, bgColor: sel.bgColor, bgAlpha: sel.bgAlpha, underline: sel.underline,
                          textAlign: sel.textAlign, vertical: sel.vertical, vAlign: sel.vAlign, lineHeight: sel.lineHeight, opacity: sel.opacity,
                          color2: sel.color2, stroke2Width: sel.stroke2Width, stroke2Color: sel.stroke2Color, depth: sel.depth, depthColor: sel.depthColor, deco: sel.deco,
                        } as any}
                        onChange={(d: any) => {
                          if (d.fontFamily) ensureFont(d.fontFamily);
                          /* 第一次把發光拉起來：預設用這段文字（符號）自己的顏色，
                             一個物件只做這一次，之後手動挑過的顏色不會被蓋掉。 */
                          if (d.glow !== undefined && d.glow > 0 && !sel.glowInit) {
                            // 第一次打開發光：文字、符號都用自己的顏色（跟經典拼圖同一套）
                            d = { ...d, glowColor: sel.color || '#ffffff', glowInit: true };
                          }
                          /* 換顏色：發光跟著變成同一色（之後一樣能單獨挑發光的顏色） */
                          if (d.color && d.glowColor === undefined) d = { ...d, glowColor: d.color };
                          if (d.fontSize !== undefined) {
                            if (sel.sym) {
                              symbolSizeTuningRef.current = true;
                              if (symbolSizeTimerRef.current !== null) window.clearTimeout(symbolSizeTimerRef.current);
                              symbolSizeTimerRef.current = window.setTimeout(() => {
                                symbolSizeTuningRef.current = false;
                                symbolSizeTimerRef.current = null;
                                setFxTick(n => n + 1);
                              }, 140);
                            }
                            patch({ ...d, size: d.fontSize }); return;
                          }
                          patch(d);
                        }}
                      />
                    </div>
                  );
                  // 一般文字：編輯頁從下面冒出來（打字中先收起來，不擋鍵盤）；符號照舊放在原本的面板
                  if (sel.sym) return textPanel;
                  if (editingTextId === sel.id) return null;
                  if (!textSheetId) return (
                    <div className="h-full flex items-center justify-center pb-6">
                      <button onClick={() => setTextSheetId(sel.id)}
                        className="h-10 px-6 rounded-full border border-white/20 text-[13px] font-bold tracking-wider text-white active:scale-95 transition-transform">編輯文字</button>
                    </div>
                  );
                  // 同一個面板（key 固定）：編輯頁開著時換選另一段文字，只是換編輯對象，不會重新滑入
                  return <TextEditSheet key="text-sheet" onDone={() => { setTextSheetId(null); selectedObjRef.current = null; setSelectedObj(null); setSelectedTarget(null); }}>{textPanel}</TextEditSheet>;
                  })() : (
                  <div className="h-full">
                    {/* 圖片調整直接用經典拼圖那顆元件 —— 同一份程式碼，
                        所以按鈕佈局、樣式、外觀都是逐像素相同。
                        形狀那一組（圓角／羽化／描邊／發光）也接上了，
                        畫布端會把它們畫進每個圖片物件的快取裡。 */}
                    {photoTabs(<ImageAdjustPanel
                      key={baseVideoEditing ? 'base-video' : undefined}
                      /* 打開特效頁：在這個物件實際算特效的那張 GPU 畫布（scratch.base，見 fxCanvasOf）上預熱 */
                      warmFxFor={sel?.type === 'image' && sel?.img && !isVideoEl(sel.img) && !regionEditing && !allEditing && !baseVideoEditing ? (fid: string) => {
                        const key = `${sel.id}|${fid}`;
                        if (warmedObjFx.current.has(key)) return;
                        warmedObjFx.current.add(key);
                        let sc = vidScratchRef.current.get(sel.id) || null;
                        if (!sc) {
                          sc = { geo: document.createElement('canvas'), base: document.createElement('canvas'), cv: document.createElement('canvas'), off: document.createElement('canvas') };
                          vidScratchRef.current.set(sel.id, sc);
                        }
                        warmPhotoFxSurface(sc.base, fid);
                      } : undefined}
                      /* 畫面上那張已經解碼好：直接判斷是不是去背圖，面板第一格就對（不會先閃出濾鏡頁） */
                      alphaHint={sel?.type === 'image' && sel?.img instanceof HTMLImageElement && !isVideoEl(sel.img)
                        ? (sel.img.complete && sel.img.naturalWidth ? sourceHasAlpha(sel.img) : null) : false}
                      /* 影片物件：卡片牆（濾鏡／特效）是拿 src 去重畫縮圖的，
                         而 <img src="blob:…mp4"> 畫不出東西 —— 卡片會整面空白。
                         換成匯入時烤好的第一格，卡片就跟圖片物件長得一模一樣。
                         真正畫到畫布上的還是 sel.img（那段影片本人），這裡換掉的
                         只有面板看的那條網址。 */
                      img={panelImgOf(sel)}
                      hideShape={regionEditing || allEditing || baseVideoEditing}
                      /* 一次選了全部照片：構圖只能對單張做，不放這一顆，剩下三個平均分 */
                      hideCompose={allEditing}
                      onlyFilterTune={simple}
                      isolateFxUpdates={regionEditing||allEditing||liveObjFx}
                      onAdjustmentStart={regionEditing ? ()=>{regionSliderHeld.current=true;regionBlend.current?.setHeld(true);} : allEditing ? ()=>{allSliderHeld.current=true;allBlend.current?.setHeld(true);} : liveObjFx ? ()=>{maskSliderLive.current={id:sel.id,patch:{}};} : undefined}
                      onAdjustmentCommit={regionEditing || allEditing ? finishRegionEdit : liveObjFx ? commitObjFxLive : undefined}
                      set={(d: any, input) => {
                        /* 圖片物件拖效果滑桿：跟遮罩滑桿同一招 —— 只改 objectsRef、直接重畫畫布，
                           放開才寫回 state（整個創意拼圖不必每一格重新 render）。
                           拖到 0（變回沒有效果）或從 0 拖出來也一樣走這條：不然那一格要整個
                           創意拼圖重新 render，就是「拖到最邊邊會卡一下」。 */
                        const held=maskSliderLive.current;
                        /* 造型分頁的滑桿（羽化、圓角、描邊、發光…）也走同一條：拖的時候只改
                           objectsRef、直接重畫，放開才寫回 state。不要每一格都讓整個創意拼圖重新
                           render、整張重畫好幾次。 */
                        const liveKeys=Object.keys(d).length>0&&Object.entries(d).every(([k,v])=>k==='fx'||typeof v==='number');
                        if(liveObjFx&&held?.id===sel.id&&liveKeys){
                          held.patch={...held.patch,...d};
                          objectsRef.current=objectsRef.current.map(o=>o.id===sel.id?{...o,...d}:o);
                          // 一格畫面只重畫一次（一次拖動可能送好幾個 input）
                          if(!objFxPaintFrame.current)objFxPaintFrame.current=requestAnimationFrame(()=>{objFxPaintFrame.current=0;regionPaintRef.current?.();});
                          /* 描邊粗細／間距會改選中框的大小：只叫選中框那一小塊即時重畫（liveObjectOf 會讀到正在拖的值） */
                          if('imgStrokeWidth' in d||'imgStrokeGap' in d)occupancyBus.current.forEach(f=>f());
                          return;
                        }
                        patch(d, input);
                      }} lutList={lutList}
                      loadingLut={loadingLut} setLoadingLut={setLoadingLut}
                      lutRevision={lutRevision} setLutRevision={setLutRevision}
                      adjustSub={adjustSub} setAdjustSub={setAdjustSub}
                      effectCard={effectCard} setEffectCard={setEffectCard}
                      effectDetail={effectDetail} setEffectDetail={setEffectDetail}
                      shapeMenu={shapeMenu} setShapeMenu={setShapeMenu}
                      shapeTool={shapeTool} setShapeTool={setShapeTool}
                      tuneTool={tuneTool} setTuneTool={setTuneTool}
                      setTuningEdge={setTuningEdge}
                      openComposeFor={openComposeFor}
                      composeOpen={!!composeState} onLeaveCompose={applyComposeToObj}
                      deferSlider
                      inlineSlider
                      onSliderOpenChange={setObjSliderOpen}
                    />)}
                  </div>
                  )
                );
              })}
              {tabPanel('motion', () => {
                /* 動畫頁。最上面是常駐的播放列（往下捲也不會跑掉），
                   下面挑要調哪個元素，再下面就是那個元素的參數。
                   所有改動都是即時的，換動畫種類還會自動重播一次。 */
                /* 現在畫面上「真的有發光」的是哪幾種。只有一種時就叫「發光」，
                   超過一種才需要標明是圖案／圖片／文字。 */
                // 舊版把發光獨立成一頁，現在併回本體那一頁；殘留的舊選取要導回去
                if (moTarget.startsWith('glow')) setTimeout(() => setMoTarget('shape'), 0);
                const selObj = objects.find(o => o.id === moTarget) || null;
                const cur: MoCfg = moTarget === 'shape'
                  ? (moShape.idle === 'grid-wave' ? { ...moShape, idle: 'pattern-breathe' } : moShape)
                  : selObj ? moOf(selObj) : MO_DEFAULT;
                const setCur = (d: Partial<MoCfg>) => {
                  if (moTarget === 'shape') setMoShape(m => ({ ...m, ...d }));
                  else if (selObj) patchMo(selObj.id, d);
                };
                // 換動畫種類 → 從頭播一次，不用自己等一圈
                const pickKind = (d: Partial<MoCfg>) => {
                  setCur(motionSwitchPatch(d, motionTargetCtxOf(selObj), cur));
                  replayMotion();
                };
                /* 發光的常駐動畫不再自成一頁 —— 直接接在「本體」那一頁的最下面：
                   圖案的接在圖案頁、圖片／文字的接在那個物件自己的頁。 */
                const glowPanel = (which: 'hole' | 'img' | 'text') => {
                  const gv = which === 'img' ? glowMoImg
                    : which === 'text' ? glowMoText
                    : { idle: glowIdle, amp: glowAmp, speed: glowSpeed };
                  const gset = (d: Partial<{ idle: string; amp: number; speed: number }>) => {
                    if (which === 'img') setGlowMoImg(v => ({ ...v, ...d }));
                    else if (which === 'text') setGlowMoText(v => ({ ...v, ...d }));
                    else {
                      if (d.idle !== undefined) setGlowIdle(d.idle);
                      if (d.amp !== undefined) setGlowAmp(d.amp);
                      if (d.speed !== undefined) setGlowSpeed(d.speed);
                    }
                  };
                  return (
                    <>
                      <div className="flex justify-between text-[10px] font-bold text-[#888] mt-6 mb-2 uppercase tracking-widest">
                        <span>發光動畫</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {(which === 'hole' ? GLOW_IDLES : GLOW_IDLES_OBJ).map(g => (
                          <button key={g.id}
                            onClick={() => { gset({ idle: g.id, speed: GLOW_SPEED_DEFAULT[g.id] ?? 180 }); replayMotion(); }}
                            className={cell(gv.idle === g.id)}>
                            {g.name}
                          </button>
                        ))}
                      </div>
                      {gv.idle !== 'none' && (
                        <div className="grid grid-cols-2 gap-x-7 gap-y-4 mt-4">
                          <CompactSlider label="幅度" value={gv.amp} min={0} max={100} step={1}
                            onCommit={replayMotion}
                            onChange={(v: number) => gset({ amp: v })} />
                          {/* 滑桿一律顯示 0～100，內部再換算成倍率 */}
                          <CompactSlider label="速度" value={glowSpeedToUi(gv.speed)} min={0} max={100} step={1}
                            onCommit={replayMotion}
                            onChange={(v: number) => gset({ speed: glowSpeedFromUi(v) })} />
                        </div>
                      )}
                    </>
                  );
                };
                /** 這一頁的本體有沒有在發光？沒有就不顯示發光那一段 */
                const glowHere = moTarget === 'shape'
                  ? (glowMode !== 'off' && holes.length > 0)
                  : selObj ? (selObj.type === 'text' ? !!selObj.glow : !!selObj.imgGlow)
                  : false;
                const glowWhich: 'hole' | 'img' | 'text' = moTarget === 'shape' ? 'hole'
                  : selObj?.type === 'text' ? 'text' : 'img';

                /* 選中只亮字和框，按鈕本身不變色 */
                const chip = (on: boolean) =>
                  `px-3 h-8 shrink-0 rounded-[8px] border text-[11px] font-bold tracking-wider transition-all ${
                    on ? 'text-white border-white soft-frame'
                       : 'border-[#1a1a1a] text-[#555] soft-frame-off'}`;
                const cell = (on: boolean) =>
                  `h-9 rounded-[8px] border text-[10px] font-bold tracking-wider transition-all ${
                    on ? 'text-white border-white soft-frame'
                       : 'border-[#1a1a1a] text-[#555] soft-frame-off'}`;
                const label = (t: string) =>
                  <p className="text-[10px] font-bold text-[#666] uppercase tracking-widest mb-2 mt-4">{t}</p>;
                const isSymbolTarget = !!selObj?.sym;
                const isTextTarget = selObj?.type === 'text' && !selObj.sym;
                const isImageTarget = selObj?.type === 'image';
                const isSpecialLineTarget = !!selObj && selObj.type === 'shape' && SPECIAL_LINE_KINDS.has(selObj.kind);
                const isGridTarget = !!selObj && selObj.type === 'shape' && GRID_SHAPE_KINDS.has(selObj.kind);
                const isGlintTarget = !!selObj && selObj.type === 'shape' && selObj.kind === 'hole' && String(selObj.hole || '').startsWith('sb-');
                const isScatterTarget = !!selObj && selObj.type === 'shape' && isScatterFrame(selObj.kind);
                const { kinds, idleKinds } = motionKindLists(motionTargetCtxOf(selObj));
                const moHasDash = !!selObj && selObj.type === 'image' && (selObj.imgStrokeWidth || 0) > 0 && (selObj.imgStrokeDash || 0) > 0;
                const moSubNow = ['in', 'idle', ...(glowHere ? ['glow'] : []), ...(moHasDash ? ['dash'] : [])].includes(motionSub) ? motionSub : 'in';
                const moSub = (_subs: unknown) => moSubNow;
                return (
                  <div className="max-w-md mx-auto pb-4 animate-in fade-in duration-300">
                    {/* 要調哪一個元素（播放列不在這裡 —— 它跟分頁列一樣在捲動區外面） */}
                    <div ref={el => centerActiveChip(el, moTarget)} className="relative flex gap-2 overflow-x-auto no-scrollbar [&::-webkit-scrollbar]:hidden p-1 -mx-1 -mt-1" /* 四邊留空：框貼著捲動列的邊會被切掉一截 */>
                      {/* 沒有圖案時不顯示「圖案」和「連線」 */}
                      {holes.length > 0 && <button data-chip="shape" onClick={() => chooseMotionTarget('shape')} className={chip(moTarget === 'shape')}>圖案</button>}
                      {holes.length > 0 && hasLink && <button data-chip="link" onClick={() => chooseMotionTarget('link')} className={chip(moTarget === 'link')}>
                        {linkMode === 'dash' ? '虛線' : '連線'}
                      </button>}
                      {(() => {
                        /* 貼圖有兩顆以上就編號（貼圖1、貼圖2…），只有一顆就單純叫「貼圖」 */
                        const shapeIds = objects.filter(z => z.type === 'shape').map(z => z.id);
                        const imageIds = objects.filter(z => z.type === 'image').map(z => z.id);
                        const shapeNo = (id: string) =>
                          shapeIds.length > 1 ? `貼圖${shapeIds.indexOf(id) + 1}` : '貼圖';
                        const imageNo = (id: string) =>
                          imageIds.length > 1 ? `圖片${imageIds.indexOf(id) + 1}` : '圖片';
                        return objects.map(o => (
                        <button key={o.id} data-chip={o.id}
                          onClick={() => chooseMotionTarget(o.id)}
                          className={chip(moTarget === o.id)}>
                          {/* 符號直接標「符號」：它的內容常常是組合附加符號或冷門字，
                              切前六個字很容易剛好切在一半、或整顆在這裡根本畫不出來 ——
                              那樣這顆鈕看起來就是空的，等於選不到，也就沒辦法給它動畫。 */}
                          {o.type === 'text' ? (o.sym ? '符號' : (o.text || '文字').slice(0, 6))
                            : o.type === 'shape' ? shapeNo(o.id)
                            : imageNo(o.id)}
                        </button>
                      ));
                      })()}
                    </div>

                    {moTarget === 'link' ? (
                      <>
                        <div className="grid grid-cols-2 gap-x-7 gap-y-4 mt-4">
                          <CompactSlider label="起始" value={delayToUi(moLink.delay)} min={0} max={100} step={1}
                            onCommit={replayMotion}
                            onChange={(v: number) => setMoLink(m => ({ ...m, delay: delayFromUi(v) }))} />
                          {/* 面板上調速度（越大越快），內部照樣存秒數 */}
                          <CompactSlider label="速度" value={speedFromDur(moLink.dur)} min={0} max={100} step={1}
                            onCommit={replayMotion}
                            onChange={(v: number) => setMoLink(m => ({ ...m, dur: durFromSpeed(v) }))} />
                        </div>
                        <div className="grid grid-cols-2 gap-2 mt-3">
                          {LINK_EASES.map(e => (
                            <button key={e.id}
                              onClick={() => { setMoLink(m => ({ ...m, ease: e.id })); replayMotion(); }}
                              className={cell(moLink.ease === e.id)}>
                              {e.name}
                            </button>
                          ))}
                        </div>
                      </>
                    ) : (
                      <>
                        {label('進場動畫')}
                        <div className="grid grid-cols-4 gap-2">
                          {kinds.map(k => selObj?.kind === 'grid-orbits' && k.id === 'spin' ? { id: 'signal', name: '信號' } : k).map(k => (
                            <button key={k.id} onClick={() => pickKind({ in: k.id })} className={cell(cur.in === k.id)}>
                              {k.name}
                            </button>
                          ))}
                        </div>
                        {moTarget==='shape'&&<><p className="text-[10px] font-bold text-[#666] mt-3 mb-2">進場方向</p><div className="grid grid-cols-5 gap-1.5">
                          {([['random','隨機'],['left-right','左至右'],['right-left','右至左'],['top-bottom','上至下'],['bottom-top','下至上']] as const).map(([direction,name])=><button key={direction} aria-pressed={(cur.direction||'left-right')===direction} className={cell((cur.direction||'left-right')===direction)} onClick={()=>{setCur({direction});replayMotion();}}>{name}</button>)}
                        </div></>}
                        <div className="grid grid-cols-2 gap-x-7 gap-y-4 mt-3">
                          <CompactSlider label="起始" value={delayToUi(cur.delay)} min={0} max={100} step={1}
                            onCommit={replayMotion}
                            onChange={(v: number) => setCur(motionFromUi('delay', v, cur, motionTargetCtxOf(selObj)))} />
                          <CompactSlider label="速度"
                            value={sharedUi(cur, motionTargetCtxOf(selObj)).inSpeed}
                            min={0} max={100} step={1}
                            onCommit={replayMotion}
                            onChange={(v: number) => setCur(sharedFromUi('inSpeed', v, cur, motionTargetCtxOf(selObj)))} />
                        </div>

                        {label('常駐動畫')}
                        <div className="grid grid-cols-4 gap-2">
                          {idleKinds.map(k => selObj?.kind === 'grid-orbits' && k.id === 'spin' ? { id: 'signal', name: '信號' } : k).map(k => (
                            <button key={k.id} onClick={() => pickKind({ idle: k.id })} className={cell(cur.idle === k.id)}>
                              {k.name}
                            </button>
                          ))}
                        </div>
                        {cur.idle !== 'none' && (
                          <div className="grid grid-cols-2 gap-x-7 gap-y-4 mt-3">
                            {cur.idle !== 'lab-P-L02' && cur.idle !== 'lab-T-L04' && <CompactSlider key={`${moTarget}-${selObj?.id || 'pattern'}-${cur.idle}-amp`} label="幅度"
                              value={sharedUi(cur, motionTargetCtxOf(selObj)).amp}
                              min={0} max={100} step={1}
                              onChange={(v: number) => setCur(sharedFromUi('amp', v, cur, motionTargetCtxOf(selObj)))} />}
                            <div className={cur.idle === 'lab-P-L02' || cur.idle === 'lab-T-L04' ? 'col-span-2' : undefined}>
                            <CompactSlider key={`${moTarget}-${selObj?.id || 'pattern'}-${cur.idle}-speed`} label="速度"
                              value={sharedUi(cur, motionTargetCtxOf(selObj)).speed}
                              min={0} max={100}
                              step={1}
                              onChange={(v: number) => setCur(sharedFromUi('speed', v, cur, motionTargetCtxOf(selObj)))} />
                            </div>
                          </div>
                        )}

                        {/* 這個本體正在發光的話，發光的常駐動畫就接在這一頁最下面 */}
                        {glowHere && glowPanel(glowWhich)}

                        {/* 這張圖片有虛線描邊的話，虛線自己的常駐動畫再接在下面。
                            沒有虛線（或沒有描邊）就整段不出現，不佔版面。 */}
                        {selObj && selObj.type === 'image'
                          && (selObj.imgStrokeWidth || 0) > 0 && (selObj.imgStrokeDash || 0) > 0 && (() => {
                          const dk = selObj.dashAnim || 'none';
                          const dsp = selObj.dashSpeed ?? 100;
                          const setDash = (d: any) => {
                            setObjects(prev => prev.map(o => o.id === selObj.id ? { ...o, ...d } : o));
                          };
                          return (
                            <>
                              <div className="flex justify-between text-[10px] font-bold text-[#888] mt-6 mb-2 uppercase tracking-widest">
                                <span>虛線動畫</span>
                              </div>
                              <div className="grid grid-cols-2 gap-2">
                                {DASH_ANIMS.map(d => (
                                  <button key={d.id}
                                    onClick={() => { setDash({ dashAnim: d.id }); replayMotion(); }}
                                    className={cell(dk === d.id)}>
                                    {d.name}
                                  </button>
                                ))}
                              </div>
                              {dk !== 'none' && (
                                <div className="grid grid-cols-2 gap-x-7 gap-y-4 mt-4">
                                  <CompactSlider label="速度" value={dashSpeedToUi(dsp)} min={0} max={100} step={1}
                                    onChange={(v: number) => setDash({ dashSpeed: dashSpeedFromUi(v) })} />
                                </div>
                              )}
                            </>
                          );
                        })()}
                      </>
                    )}
                  </div>
                );
              })}
              {tabPanel('shape', () => <div className="max-w-md mx-auto h-full min-h-0 flex flex-row animate-in fade-in duration-300">
                <div className="flex flex-col shrink-0 w-11 -ml-5 border-r border-white/10 select-none">
                  <button onClick={() => setShapeSub('shape')} title="圖案" aria-label="圖案"
                    className={`w-full flex-1 flex items-center justify-center outline-none ${shapeSub === 'shape' ? 'text-white' : 'text-[#5a5a5a]'}`}>
                    <Star size={18} className={`transition-transform duration-150 will-change-transform ${shapeSub === 'shape' ? 'scale-110' : 'scale-100'}`} />
                  </button>
                  <div className="w-full h-[1px] bg-white/10 shrink-0" />
                  <button onClick={() => setShapeSub('style')} title="參數" aria-label="參數"
                    className={`w-full flex-1 flex items-center justify-center outline-none ${shapeSub === 'style' ? 'text-white' : 'text-[#5a5a5a]'}`}>
                    <SlidersHorizontal size={18} className={`transition-transform duration-150 will-change-transform ${shapeSub === 'style' ? 'scale-110' : 'scale-100'}`} />
                  </button>
                </div>
                <div ref={patternPanelRef} data-pattern-panel className="flex-1 min-h-0 min-w-0 no-scrollbar pl-3 pr-2 h-full py-5 overflow-y-auto overflow-x-hidden [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
                {shapeSub === 'shape' && <div className="pt-0.5 pb-2">
                <div className="grid grid-cols-5 gap-2 mb-3">
                  {PATTERN_ORDER.map(s => (
                    <button key={s} data-pattern-choice={s} aria-label={`圖案 ${s}`} onPointerDown={() => { preparePattern(s); }} onClick={() => handleShapeClick(s)} className={`h-11 min-w-0 overflow-hidden flex items-center justify-center rounded-[8px] border transition-colors ${holeType === s ? 'bg-[#222] text-white border-white shadow-[0_0_15px_rgba(255,255,255,0.1)]' : 'border-[#1a1a1a] text-[#555] hover:bg-[#111] hover:text-[#888]'}`}>
                      <PatternIcon s={s} />
                    </button>
                  ))}
                </div>
                {holeType === 'text' && (
                  <div ref={textInputWrapRef} className="pb-1">
                    <KeyboardSafeInput
                      type="text" 
                      maxLength={15} 
                      value={customText} 
                      onChange={e => setCustomText(e.target.value)} 
                      placeholder="輸入文字..." 
                      className="w-full p-2.5 bg-[#111] border border-transparent rounded-[8px] text-center text-sm font-bold focus:outline-none focus:border-white transition-colors text-white placeholder:text-[#333]" 
                    />
                    <div className="h-2" />
                  </div>
                )}
                </div>}
                {shapeSub === 'style' && <div className="pt-1 pb-2">
                  {/* 上下那一排的間距比左右大：滑桿撐大的觸控區有 56px 高，
                      原本 gap-4 排出來的行距只有 55px，兩排的觸控區剛好貼在一起，
                      拖上面那根的時候很容易碰到下面那根。gap-y-6 之後行距 63px，
                      中間留 7px 誰都不管的空白。左右維持 gap-4，寬度完全沒變。 */}
                  <div className="grid grid-cols-2 gap-x-7 gap-y-6">
                    <CompactSlider wide label="大小" value={Math.round(displayHoleSize)} min={0} max={100} onChange={handleHoleSizeChange} />
                    <CompactSlider wide label="數量" value={holeCount} min={0} max={30} onChange={onHoleCountChange} onCommit={onHoleCountCommit} step={1} />
                    <CompactSlider wide label="變化" value={sizeJitter} min={0} max={50} onChange={setSizeJitter} />
                    <CompactSlider wide label="角度" value={displayAngle} min={0} max={360} onChange={handleAngleChange} step={1} />
                  </div>
                  {/* 連線：每個圖案拉一條極細的線到最近的鄰居。
                      版型跟上面那幾根滑桿一致 —— 左上是名稱，下面才是選項。
                      每一種圖案都支援（見上面 LINK_TYPES 的說明）。 */}
                  {/* 連線：按鈕與顏色並排成一列；顏色常駐（關閉時也看得到，
                      可以先挑好顏色再打開）。發光同一種排法，各佔一列。 */}
                  {/* 連線與發光都改成跟「紋理」同一種排法：
                      一格之內就把「名稱＋所有選項＋顏色」全部放完，
                      顏色點下去一樣是進獨立的調色頁。 */}
                  {/* 發光：跟上面那幾根一樣，名稱在滑桿上方、不加外框；0 ＝ 關閉。
                      強度跟圖形的發光同一套。右邊是發光顏色。 */}
                  <div className="flex items-end gap-4 mt-6">
                    <div className="flex-1 min-w-0">
                      <CompactSlider wide label="發光" value={holeGlow} min={0} max={100} step={1} onChange={(v: number) => setHoleGlow(Math.round(v))} />
                    </div>
                    <button
                      onClick={() => setColorPickerTarget('holeGlow')}
                      title="發光顏色"
                      className="w-8 h-6 rounded-[4px] shrink-0 border border-white/10 shadow-inner hover:border-white/40 transition-colors -mb-1"
                      style={{ backgroundColor: holeGlowColor }}
                    />
                  </div>
                  <div className="h-[47px] flex items-center justify-between bg-[#111] px-3 border border-[#222] rounded-[6px] mt-6">
                    <span className="text-[10px] font-bold text-[#888]">連線</span>
                    <div className="flex items-center gap-2">
                      <div className="flex bg-[#0a0a0a] border border-[#222] p-0.5 rounded-[4px]">
                        {([['none', '關閉'], ['solid', '實線'], ['dash', '虛線']] as const).map(([mode, name]) => (
                          <button
                            key={mode}
                            onClick={() => linkSupported && setLinkMode(mode)}
                            disabled={!linkSupported}
                            title={linkSupported ? `圖案之間的連線：${name}` : '這個圖案不支援連線'}
                            className={`px-2.5 h-6 text-[10px] font-bold rounded-[2px] transition-all ${
                              !linkSupported
                                ? 'text-[#2c2c2c] cursor-default'
                                : linkMode === mode
                                  ? 'bg-[#333] text-white shadow-sm'
                                  : 'text-[#555] hover:text-[#888]'
                            }`}
                          >
                            {name}
                          </button>
                        ))}
                      </div>
                      {/* 顏色格常駐（關閉時也在）：可以先挑好顏色再打開，
                          而且切換時整列的寬度不會變，就不會閃一下 */}
                      <button
                        onClick={() => setColorPickerTarget('linkColor')}
                        title="連線顏色"
                        className="w-8 h-6 rounded-[4px] shrink-0 border border-white/10 shadow-inner hover:border-white/40 transition-colors"
                        /* 還沒挑過顏色時就顯示遮罩色 —— 線在圖片上本來就是那個顏色 */
                        style={{ backgroundColor: linkColor || maskColor }}
                      />
                    </div>
                  </div>

                </div>}
                </div>
              </div>)}
            </>
          )}
        </div>
      </footer>
      <PanelWarmup scope="創意" ready={!!imageState && !!baseCss} jobs={(simple ? [] : ['shape']).filter(id => id !== activeTab).concat(Object.keys(tabPanels).filter(k => k.startsWith('photo:'))).map(id => ({ id, render: () => tabPanels[id]?.() }))} />
    </div>
  );
}
