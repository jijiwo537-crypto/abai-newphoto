/* 創意拼圖整張畫面（照片區、遮罩、圖案、物件，預覽與存檔共用）：從 components/CollageTool.tsx 原封搬出來。
   網頁（CollageTool）跟原生（共用核心 JavaScriptCore＋原生畫布）執行同一份，兩邊畫出來一定一樣。
   元件裡的狀態由呼叫端透過 env 傳進來；這個檔不碰 React。 */
import { reframeBasePhoto } from './reframeBasePhoto';
import { isBackdropMask, type BackdropPhotoLayer } from './backdropMasks';
import { previewViewport } from './previewViewport';
import { get2dWide } from './colorSpace';
import { regionRects, photoCrop, paintPhotoRegion, drawDimmedPhoto, seamlessPhotoBase } from './creativePhotoLayout';
import { type FxPlacement } from './glEffects';
import { drawCoveredPhoto } from './coveredPhoto';
import { scenePixelEdge } from './scenePixelGrid';
import { emptyCellSeparators, SOLID_PLUS_PATH } from './photoCellChrome';
import { FX_PARAM_DEFAULTS } from './fxParamDefaults';
import { stabilityCrumb } from './stability';
import { isImgShaped } from './gridShapePaint';
import { fontEpoch } from './fonts';
import { isTextHole, holeGlyph, glyphInk, patternPathBounds } from './holeShapes';
import { paintStripesRect, isStripeLikeTex, stripeDirArg } from './pattern';
import { paintMaskTexture } from './maskTexture';
import { spacedTextureRadius } from './textureSpacing';
import { isVideoEl, videoToken, videoFrame } from './videoSource';
import { isGeoIdentity } from './compose';
import { AROUND, FULL, layoutGeometry, resolveMaskPhotoTransform } from './collageGeometry';
import { makeObjectPainter, strokeImgShapeOutline } from './collageObjectPaint';
import { makePatternPainter } from './collagePatternPaint';
import { makeMaskTopPainter } from './collageMaskTop';



/* 網頁專用的 GPU／照片特效功能（WebGL、編輯器像素管線、滑桿狀態）不直接匯入：由呼叫端傳進來（env）。
   網頁 CollageTool 傳原本那幾個（行為不變）；原生傳自己的版本（照片特效走 ABAIPipeline），共用核心就不必載入 WebGL 與編輯器 */
/** 一次畫面需要的元件狀態（CollageTool 的 renderScene 傳進來） */
export type renderCollageSceneEnv = { liveMaskScale: any; maskScaleValue: any; photoRegionRef: any; objectsRef: any; committedImageTransform: any; liveHolesRef: any; committedHoles: any; imageState: any; layout: any; canvasRatio: any; chromeSelectionRef: any; targetCanvas: any; canvasRef: any; motionTransitionUntilRef: any; regionSceneStamp: any; selectedRegionPhotoRef: any; creativeSeam: any; regionHold: any; swapPaintForced: any; regionColour: any; regionSpatial: any; activeTab: any; previewCapture: any; baseEditingWas: any; baseEditGate: any; imageStateRef: any; leavingRef: any; activePointers: any; regionPaintRef: any; regionSliderHeld: any; objComposite: any; regionPreflight: any; regionSelectionFeedbackPending: any; decodedRegionPhotos: any; objDragRef: any; objPinchRef: any; objStretchRef: any; baseDragRef: any; basePinchRef: any; viewPinchRef: any; wheelUntilRef: any; regionGpuSceneKey: any; renderScale: any; regionColourActive: any; regionSpatialActive: any; animRef: any; regionEffectCapacity: any; regionWarmStage: any; regionPlacements: any; aroundBdRef: any; renderToCanvasRef: any; regionSpatialInput: any; placeOverMain: any; sceneColourWarmKey: any; regionTouches: any; adjustSubRef: any; activeTabRef: any; swapHoverRef: any; editingTextId: any; objCompositeBaseRef: any; compactSceneValue: any; maskSliderLive: any; objCompositePrewarm: any; objWarmStage: any; objPlacement: any; vidScratchRef: any; objGpuIdsRef: any; objFxCache: any; allSliderHeld: any; allBlendToolRef: any; allBlendStamp: any; allBlendKeyRef: any; allBlendDummy: any; allBlend: any; simpleAllFxRef: any; regionSceneKey: any; regionBlend: any; regionBlendTool: any; motionFrameRef: any; forceFullPreviewRef: any; motionLockRef: any; stageRef: any; sceneTileWindow: any; isLargeNativePhotoRegion?: () => boolean; regionFrameOverlay?: boolean; baseCssWRef: any; pinchBackingCapacity: any; polaPhotoRef: any; tunePrewarmPass: any; shapeSel: any; regionPhotoEditingRef: any; motionTargetFlashRef: any; swapSource: any; interactionRef: any; backdropSceneFingerprint: any; lutRevision: any; stableScene: any; drawnScaleRef: any; lastMainDrawRef: any; pinchSnapRef: any; lastPatternPaintRef: any; hideChromeRef: any; linkMode: any; glowIdle: any; guides: any; patternSceneIdentity: any; getHoleSize: any; holeType: any; customText: any; patternBaseRef: any; bvEdit: any; fxCanvasOf: any; baseVidCoverRef: any; maskImageState: any; patternType: any; baseMaskCanvasRef: any; maskTransform: any; maskColor: any; dotColor: any; dotGap: any; dotSize: any; dotSquash: any; stripeN: any; stripeDir: any; stripeA: any; stripeB: any; maskCacheKeyRef: any; fullMaskCanvasRef: any; regionDrawables: any; objEditImage: any; seamFlats: any; exportFlats: any; seamLiveRef: any; holeBackdropCanvasRef: any; regionAllRef: any; globalInner: any; aabbOf: any; tunePrewarmId: any; backdropObjectTokens: any; backdropObjectSerial: any; backdropPrefix: any; objDragging: any; objPinching: any; objStretching: any; tuningEdge: any; holeAngle: any; isHoleFullyInsideMask: any; basePatRef: any; cutMaskCacheKeyRef: any; editCaretRef: any; editingFieldRef: any; editingTextRef: any; fxTick: any; glowBmpRef: any; glowLayerCacheRef: any; glowLayerRef: any; glowMode: any; holeBdKeyRef: any; holeGlow: any; holeGlowColor: any; holeTopCacheRef: any; linkColor: any; linkGlowScratchRef: any; linkGlowTilesRef: any; linkLightCacheRef: any; lowerMaskCanvasRef: any; maxZoomRef: any; moShapeAmpRef: any; moShapeCfgRef: any; staticObjectTilesRef: any; symbolSizeTuningRef: any; viewTRef: any; waveObjectCanvasRef: any; sliderHeld: any; CreativeSeamless: any; applyPhotoFx: any; supportsResidentPhotoEffects: any; hasPhotoFx: any; getLoadedLut: any; warmPhotoFxSurface: any; warmPhotoSceneColour: any; awaitPhotoIdle: any; warmLowfiLut: any; PhotoSceneColour: any; supportsSceneColour: any };

export function renderCollageScene(env: renderCollageSceneEnv) {
  const { liveMaskScale, maskScaleValue, photoRegionRef, objectsRef, committedImageTransform, liveHolesRef, committedHoles, imageState, layout, canvasRatio, chromeSelectionRef, targetCanvas, canvasRef, motionTransitionUntilRef, regionSceneStamp, selectedRegionPhotoRef, creativeSeam, regionHold, swapPaintForced, regionColour, regionSpatial, activeTab, previewCapture, baseEditingWas, baseEditGate, imageStateRef, leavingRef, activePointers, regionPaintRef, regionSliderHeld, objComposite, regionPreflight, regionSelectionFeedbackPending, decodedRegionPhotos, objDragRef, objPinchRef, objStretchRef, baseDragRef, basePinchRef, viewPinchRef, wheelUntilRef, regionGpuSceneKey, renderScale, regionColourActive, regionSpatialActive, animRef, regionEffectCapacity, regionWarmStage, regionPlacements, aroundBdRef, renderToCanvasRef, regionSpatialInput, placeOverMain, sceneColourWarmKey, regionTouches, adjustSubRef, activeTabRef, swapHoverRef, editingTextId, objCompositeBaseRef, compactSceneValue, maskSliderLive, objCompositePrewarm, objWarmStage, objPlacement, vidScratchRef, objGpuIdsRef, objFxCache, allSliderHeld, allBlendToolRef, allBlendStamp, allBlendKeyRef, allBlendDummy, allBlend, simpleAllFxRef, regionSceneKey, regionBlend, regionBlendTool, motionFrameRef, forceFullPreviewRef, motionLockRef, stageRef, sceneTileWindow, isLargeNativePhotoRegion, baseCssWRef, pinchBackingCapacity, polaPhotoRef, tunePrewarmPass, shapeSel, regionPhotoEditingRef, motionTargetFlashRef, swapSource, interactionRef, backdropSceneFingerprint, lutRevision, stableScene, drawnScaleRef, lastMainDrawRef, pinchSnapRef, lastPatternPaintRef, hideChromeRef, linkMode, glowIdle, guides, patternSceneIdentity, getHoleSize, holeType, customText, patternBaseRef, bvEdit, fxCanvasOf, baseVidCoverRef, maskImageState, patternType, baseMaskCanvasRef, maskTransform, maskColor, dotColor, dotGap, dotSize, dotSquash, stripeN, stripeDir, stripeA, stripeB, maskCacheKeyRef, fullMaskCanvasRef, regionDrawables, objEditImage, seamFlats, exportFlats, seamLiveRef, holeBackdropCanvasRef, regionAllRef, globalInner, aabbOf, tunePrewarmId, backdropObjectTokens, backdropObjectSerial, backdropPrefix, objDragging, objPinching, objStretching, tuningEdge, holeAngle, isHoleFullyInsideMask, basePatRef, cutMaskCacheKeyRef, editCaretRef, editingFieldRef, editingTextRef, fxTick, glowBmpRef, glowLayerCacheRef, glowLayerRef, glowMode, holeBdKeyRef, holeGlow, holeGlowColor, holeTopCacheRef, linkColor, linkGlowScratchRef, linkGlowTilesRef, linkLightCacheRef, lowerMaskCanvasRef, maxZoomRef, moShapeAmpRef, moShapeCfgRef, staticObjectTilesRef, symbolSizeTuningRef, viewTRef, waveObjectCanvasRef, sliderHeld, CreativeSeamless, applyPhotoFx, supportsResidentPhotoEffects, hasPhotoFx, getLoadedLut, warmPhotoFxSurface, warmPhotoSceneColour, awaitPhotoIdle, warmLowfiLut, PhotoSceneColour, supportsSceneColour, regionFrameOverlay } = env;
    const maskScale=liveMaskScale.current??maskScaleValue.current;
    const photoRegion=photoRegionRef.current;
    let objects=objectsRef.current;
    let imageTransform=committedImageTransform,holes=liveHolesRef.current??committedHoles;
    if(liveMaskScale.current!==null&&imageState){
      const {baseW,baseH}=imageState;
      const prev=layoutGeometry(layout,baseW,baseH,maskScaleValue.current,canvasRatio);
      const next=layoutGeometry(layout,baseW,baseH,maskScale,canvasRatio);
      imageTransform=reframeBasePhoto(imageTransform,{...prev,layout},{...next,layout},baseW,baseH,
        !!photoRegion&&(!!photoRegion.multi||photoRegion.photos.length>1),AROUND);
      objects=objects.map(ob=>({...ob,x:Math.min(Math.max((ob.x+ob.w/2)*next.cw/prev.cw,0),next.cw)-ob.w/2,y:Math.min(Math.max((ob.y+ob.h/2)*next.ch/prev.ch,0),next.ch)-ob.h/2}));
      const oldW=layout===AROUND?prev.cw:prev.iw,oldH=layout===AROUND?prev.ch:prev.ih;
      const newW=layout===AROUND?next.cw:next.iw,newH=layout===AROUND?next.ch:next.ih;
      holes=holes.map(h=>({...h,x:h.x/oldW*newW,y:h.y/oldH*newH}));
    }
    const debugPaintStart = performance.now();
    /* 12/16：分段計時正式版也記（測試找第一格慢在哪一段；每格只多十幾次讀時鐘） */
    const debugSections:Record<string,number>={};let debugPrevious=debugPaintStart;(globalThis as any).__abaiSceneSect=debugSections;
    const debugSection=(name:string)=>{const now=performance.now();debugSections[name]=now-debugPrevious;debugPrevious=now;};
    const {selectedTarget, selectedPatternSide, selectedObj, baseSelected} = chromeSelectionRef.current;
    if (!imageState) return;
    // 所有繪製路線共用這道檢查，包含暫停和選取的 effect。改畫布大小會立刻清空它，所以過渡動畫進行中絕不改大小
    if (targetCanvas === canvasRef.current && performance.now() < motionTransitionUntilRef.current) return;
    const stamp=regionSceneStamp.current,index=selectedRegionPhotoRef.current??0,photo=photoRegion?.photos[index];
    // 依賴背景的材質是非線性的，黑白兩個照片端點組不回來；有遮罩時用共用的即時場景
    const hasBackdrop=objectsRef.current.some(o=>isBackdropMask(o.kind));
    if(targetCanvas===canvasRef.current){creativeSeam.current?.beginFrame();targetCanvas.dataset.creativePhotoComposition='single-canvas';}
    if(targetCanvas===canvasRef.current&&(regionHold.current?.active||swapPaintForced.current)){
      regionColour.current?.hide();
      if(regionSpatial.current?.shown)regionSpatial.current.shown.style.display='none';
    }
    const basePhotoEditing=activeTab==='objedit'&&!selectedObj&&(baseSelected||selectedRegionPhotoRef.current!==null);
    /* 剛進編輯頁的那一格：先照一般的畫法畫（跟進來前一模一樣），讓編輯頁的面板馬上出來；
       顯示卡那邊要備的場景（整張重畫三次再上傳）等面板畫出來之後的下一格才做。
       不要全部擠在按下去的那一格，不然按「編輯」要等好一下才換頁。 */
    if(targetCanvas===canvasRef.current&&!previewCapture){
      if(basePhotoEditing&&!baseEditingWas.current){
        baseEditGate.current=false;
        /* 等面板畫出來、分頁圖示亮好（0.4 秒）才備，通常在手指碰到滑桿之前就備好了。
           真的開始拖滑桿時不等（見下面的 editGateOpen），第一格就備好 */
        const gateFor=imageStateRef.current;
        const open=()=>{if(imageStateRef.current!==gateFor||baseEditGate.current||leavingRef.current)return;
          // 手指正按著（點子分頁、按住滑桿）就等它放開；拖滑桿的話上面那行已經直接開了
          if(activePointers.current.size||sliderHeld()){setTimeout(open,80);return;}
          baseEditGate.current=true;regionPaintRef.current();};
        requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(open,400)));
      }
      baseEditingWas.current=basePhotoEditing;
    }
    if(basePhotoEditing&&!baseEditGate.current&&(sliderHeld()||regionSliderHeld.current))baseEditGate.current=true;
    const editGateOpen=baseEditGate.current||!basePhotoEditing;
    // 圖片物件那張 GPU 合成（objComposite）只在它自己那條路上顯示；其他畫法一律先收起來
    if(targetCanvas===canvasRef.current&&!previewCapture&&objComposite.current?.shown&&(selectedObj!==objComposite.current.id||activeTab!=='objedit'))objComposite.current.shown.style.display='none';
    // 常駐的照片編輯畫布裡是舊的完整場景，離開編輯後絕不能蓋住之後即時畫的物件或光暈
    if(targetCanvas===canvasRef.current&&!basePhotoEditing&&!regionPreflight.current){
      regionColour.current?.hide();
      if(regionSpatial.current?.shown)regionSpatial.current.shown.style.display='none';
    }
    if(targetCanvas===canvasRef.current&&!previewCapture&&!hasBackdrop&&!regionHold.current?.active&&!swapPaintForced.current&&!regionSelectionFeedbackPending.current&&(basePhotoEditing&&editGateOpen||regionPreflight.current)){
      const original=photo&&decodedRegionPhotos.current.get(photo.src);
      const sceneGeometryGesture=!!objDragRef.current||!!objPinchRef.current||!!objStretchRef.current||!!baseDragRef.current||!!basePinchRef.current||!!viewPinchRef.current||performance.now()<wheelUntilRef.current;
      /* 只剩顏色（例如特效拖回 0）而顏色那一條的場景還沒更新（照片在格子裡平移／縮放過）：
         繼續用已經備好的這一條把顏色畫進場景。一碰到 0 就整個場景重拍三次的話（實測兩三秒），
         離開 0 又把場景整張讀回重傳 —— 那就是「拖到最邊邊突然很卡」。 */
      const colourSignature=regionGpuSceneKey.current+'|crop:'+JSON.stringify([photo?.zoom,photo?.offsetX,photo?.offsetY]);
      const colourStale=!regionColour.current?.ready||regionColour.current.signature!==colourSignature||regionColour.current.width!==targetCanvas.width||regionColour.current.height!==targetCanvas.height||regionColour.current.scale!==renderScale;
      const spatialFresh=!!regionSpatial.current&&regionSpatial.current.key===regionGpuSceneKey.current&&regionSpatial.current.scale===renderScale&&regionSpatial.current.scene.black.width===targetCanvas.width&&regionSpatial.current.scene.black.height===targetCanvas.height;
      const colourOnSpatial=!!photo&&supportsSceneColour(photo.fx)&&colourStale&&spatialFresh&&regionColourActive.current;
      // Soft light in a large photo group can use the existing per-photo
      // render without allocating full-scene black/white endpoints and textures.
      const photoOnlySoft = !!photo?.fx?.soft && !!isLargeNativePhotoRegion?.();
      if (photoOnlySoft && regionColour.current) {
        regionColour.current.dispose();
        regionColour.current = null;
      }
      /* 12/8 ②＋記憶體：原生照片層會接手這張（連照片特效一起原生畫）就不建網頁的單張特效層 ——
         以前兩邊各算一份：網頁那層蓋在上面擋住拖調整的快路，而且每換一種特效多佔一組 GPU 畫面（實機測試一路累積到網頁被系統關掉） */
      const nativeTakes=!!photo&&!regionPreflight.current&&!!(globalThis as any).__abaiPhotoCellWillTake?.(targetCanvas,photo);
      if(nativeTakes&&regionSpatial.current?.shown)regionSpatial.current.shown.style.display='none';
      if(!nativeTakes&&!photoOnlySoft&&(regionSpatialActive.current||regionPreflight.current)&&original&&(supportsResidentPhotoEffects(photo?.fx)||regionPreflight.current||colourOnSpatial)&&!sceneGeometryGesture&&!photoRegion?.seamless&&!animRef.current&&targetCanvas.width*targetCanvas.height<=4_000_000&&!objectsRef.current.some(v=>isVideoEl(v.img))){
        const key=regionGpuSceneKey.current;
        let resident=regionSpatial.current;
        if(!resident||resident.key!==key||resident.scale!==renderScale||resident.scene.black.width!==targetCanvas.width||resident.scene.black.height!==targetCanvas.height){
          if(import.meta.env.DEV){targetCanvas.dataset.spatialRebuilds=String(Number(targetCanvas.dataset.spatialRebuilds||0)+1);targetCanvas.dataset.sceneRebuildReason=JSON.stringify({key:resident?.key!==key,scale:[resident?.scale,renderScale],size:[resident?.scene.black.width,resident?.scene.black.height,targetCanvas.width,targetCanvas.height]});}
          // 變的是場景幾何，不是固定的照片或它的著色器。保留原本的 GPU context；一直重建的話，
          // 編輯幾次後就會用完 WebKit 的 context 和畫布記憶體額度
          resident?.shown?.remove();
          if(resident){resident.scene.black.width=resident.scene.black.height=resident.scene.white.width=resident.scene.white.height=1;}
          const w=original.naturalWidth||original.width,h=original.naturalHeight||original.height;
          const cap=regionEffectCapacity(photo,index,w,h,Math.max(Math.abs(imageTransform.w),Math.abs(imageTransform.h))*renderScale),k=Math.min(1,cap/Math.max(w,h));
          const iw=Math.max(1,Math.round(w*k)),ih=Math.max(1,Math.round(h*k));
          const scenes:HTMLCanvasElement[]=[];let placements:FxPlacement[]=[];
          try{for(const fill of ['black','white']){
            const source=document.createElement('canvas');source.width=iw;source.height=ih;
            const g=source.getContext('2d')!;g.drawImage(original,0,0,iw,ih);g.globalCompositeOperation='source-in';g.fillStyle=fill;g.fillRect(0,0,iw,ih);
            regionWarmStage.current={index,canvas:source};regionPlacements.current=[];aroundBdRef.current=null;
            const capture=document.createElement('canvas');renderToCanvasRef.current(capture,renderScale,true);scenes.push(capture);
            placements=regionPlacements.current;source.width=source.height=1;
          }}finally{regionWarmStage.current=null;regionPlacements.current=null;aroundBdRef.current=null;}
          regionSpatialInput.current??=document.createElement('canvas');
          resident={key,scale:renderScale,scene:{black:scenes[0],white:scenes[1],placements},input:resident?.input||regionSpatialInput.current};regionSpatial.current=resident;
        }
        if(resident.scene.placements.length>0&&resident.scene.placements.length<=8){
          // 同一個場景只改 UV uniform。換掉場景物件的話，每動一下都要重新上傳兩張完整畫布
          for(const placement of resident.scene.placements)if(photoRegion?.multi||photoRegion!.photos.length>1){
            const crop=photoCrop(photo!,Math.abs(placement.rect[2]),Math.abs(placement.rect[3]));
            placement.uv=[crop.sx/photo!.width,crop.sy/photo!.height,crop.sw/photo!.width,crop.sh/photo!.height];
          }
          const w=original.naturalWidth||original.width,h=original.naturalHeight||original.height;
          const cap=regionEffectCapacity(photo,index,w,h,Math.max(Math.abs(imageTransform.w),Math.abs(imageTransform.h))*renderScale),k=Math.min(1,cap/Math.max(w,h));
          const shown=applyPhotoFx(original,Math.max(1,Math.round(w*k)),Math.max(1,Math.round(h*k)),photo!.fx||{},{cacheSource:true,gpuSurface:true,out:resident.input,scene:resident.scene,sceneColour:colourOnSpatial&&!supportsResidentPhotoEffects(photo?.fx)});
          if(shown!==resident.input&&shown.width===targetCanvas.width&&shown.height===targetCanvas.height){
            if(resident.shown&&resident.shown!==shown)resident.shown.remove();
            placeOverMain(shown,targetCanvas);
            shown.dataset.baseSpatialPresentation='1';targetCanvas.parentElement?.append(shown);resident.shown=shown;
            regionColour.current?.hide();
            // 拖到 0 時會改用同一個 context 只畫顏色（colourOnSpatial）：閒著時先備好，那一格才不會卡
            const warmKey=`${key}|${renderScale}|${targetCanvas.width}x${targetCanvas.height}|${photo!.src}|${Math.round(w*k)}`;
            if(sceneColourWarmKey.current!==warmKey&&supportsResidentPhotoEffects(photo?.fx)){
              sceneColourWarmKey.current=warmKey;const warmed=resident,fx0=photo!.fx||{},ww=Math.max(1,Math.round(w*k)),wh=Math.max(1,Math.round(h*k));
              void awaitPhotoIdle().then(()=>{if(regionSpatial.current!==warmed||leavingRef.current)return;try{warmPhotoSceneColour(warmed.input,original,ww,wh,fx0,warmed.scene);}catch{/* 預熱失敗不影響任何功能 */}}).catch(()=>{});
            }
            if(import.meta.env.DEV){targetCanvas.dataset.regionFxBackend='resident-spatial-scene-gpu';targetCanvas.dataset.paintCount=String(Number(targetCanvas.dataset.paintCount||0)+1);targetCanvas.dataset.paintMs=String(performance.now()-debugPaintStart);}
            return;
          }
        }
      }
      if(regionSpatial.current?.shown)regionSpatial.current.shown.style.display='none';
      /* 12/10 使用者回報：單張照片換濾鏡沒反應、強度調不動。原生畫照片時網頁還用這條舊的顏色畫法畫在最上層擋住原生、而且不再更新 → 原生接手時這條不畫，顏色交給原生色表 */
      /* 照片自己有特效（VHS 等）時照舊用這條：原生要每格重算整張特效才跟得上顏色（實測拖曝光 1.8 秒不動） */
      const colourOnlyFx=!photo?.fx||Object.entries(photo.fx).every(([k,v])=>!v||k==='lut'||k==='lutAmount'||['brightness','exposure','contrast','highlights','shadows','whites','blacks','temp','tint','sat','vib'].includes(k));
      const nativeColour=nativeTakes&&colourOnlyFx;
      if(nativeColour)regionColour.current?.hide();
      if(!nativeColour&&regionColourActive.current&&original&&supportsSceneColour(photo?.fx)&&!sceneGeometryGesture&&!regionTouches.current.size&&!animRef.current&&targetCanvas.width*targetCanvas.height<=((viewTRef.current?.k||1)>1?8_400_000:4_000_000)&&!objectsRef.current.some(v=>isVideoEl(v.img))){
        regionColour.current??=new PhotoSceneColour();const colour=regionColour.current;colour.onReady=()=>regionPaintRef.current();
        // 顏色端點裡是實際裁切後的照片，不只是覆蓋範圍。跟空間合成不同，照片拖動或縮放後就不能沿用之前拍的像素
        const signature=regionGpuSceneKey.current+'|crop:'+JSON.stringify([photo?.zoom,photo?.offsetX,photo?.offsetY]);
        if(!colour.ready||colour.signature!==signature||colour.width!==targetCanvas.width||colour.height!==targetCanvas.height||colour.scale!==renderScale){
          if(import.meta.env.DEV){targetCanvas.dataset.colourRebuilds=String(Number(targetCanvas.dataset.colourRebuilds||0)+1);targetCanvas.dataset.sceneRebuildReason=JSON.stringify({key:colour.signature!==signature,scale:[colour.scale,renderScale],size:[colour.width,colour.height,targetCanvas.width,targetCanvas.height]});}
          const w=original.naturalWidth||original.width,h=original.naturalHeight||original.height;
          const cap=regionEffectCapacity(photo,index,w,h,Math.max(Math.abs(imageTransform.w),Math.abs(imageTransform.h))*renderScale);
          const k=Math.min(1,cap/Math.max(w,h)),iw=Math.max(1,Math.round(w*k)),ih=Math.max(1,Math.round(h*k));
          const scenes:HTMLCanvasElement[]=[];let placements:FxPlacement[]=[];
          try{
            for(const fill of [null,'black','white']){
              const source=document.createElement('canvas');source.width=iw;source.height=ih;
              const g=source.getContext('2d')!;g.drawImage(original,0,0,iw,ih);
              if(fill){g.globalCompositeOperation='source-in';g.fillStyle=fill;g.fillRect(0,0,iw,ih);}
              regionWarmStage.current={index,canvas:source};
              regionPlacements.current=[];
              const capture=document.createElement('canvas');renderToCanvasRef.current(capture,renderScale,true);scenes.push(capture);
              placements=regionPlacements.current;
              source.width=source.height=1;
            }
            colour.prepare(targetCanvas,signature,renderScale,scenes);
            // 空間特效也要用這組精確端點，進入編輯時拍一次，不要拖到第一次點特效
            const previous=regionSpatial.current;
            /* 特效那一條的場景還是同一個（只有照片的裁切變了）就留著：換一份新的會讓它
               下一格把兩張場景整張讀回、重新上傳。 */
            const keepSpatial=!!previous&&previous.key===regionGpuSceneKey.current&&previous.scale===renderScale&&previous.scene.black.width===targetCanvas.width&&previous.scene.black.height===targetCanvas.height;
            if(!keepSpatial){
            previous?.shown?.remove();
            if(previous){previous.scene.black.width=previous.scene.black.height=previous.scene.white.width=previous.scene.white.height=1;}
            regionSpatialInput.current??=document.createElement('canvas');
            // 空間覆蓋範圍不含裁切座標（那些是 UV uniform）。這裡如果留著只給顏色用的裁切後綴，
            // 第一次點特效就會丟掉已經預熱好的場景
            regionSpatial.current={key:regionGpuSceneKey.current,scale:renderScale,scene:{black:scenes[1],white:scenes[2],placements},input:regionSpatialInput.current};
            }
            const prepared=regionSpatial.current;
            /* 這幾個是「特效」用的預熱：等使用者打開特效那一頁才做。一備好就做的話，常常剛好撞上
               第一下拖濾鏡／調節滑桿（柔光ll 第一次要編十幾段顯示卡程式），預覽就卡住一下 */
            void (async()=>{while(adjustSubRef.current!=='effect'||activeTabRef.current!=='objedit'){await new Promise(r=>setTimeout(r,300));if(regionSpatial.current!==prepared||leavingRef.current)return;}})().then(()=>awaitPhotoIdle()).then(async()=>{
              if(regionSpatial.current!==prepared||leavingRef.current||!regionColourActive.current)return;
              /* 大照片（App 裡幾張加起來 2400 萬像素以上，例如三張 RAW）：預熱只是讓第一次點特效快一點，
                 但它在畫面外配置的 GPU 貼圖要好幾百 MB，正好撞上使用者點的第一個特效（實機：三張 RAW 一點柔光網頁就被系統收掉）。不預熱 */
              if(isLargeNativePhotoRegion?.())return;
              stabilityCrumb(`照片特效預熱 ${iw}×${ih}`,true);
              warmPhotoFxSurface(prepared.input,'fxMosaic',prepared.scene);
              // 只編譯的預檢抓不到第一次真正上傳貼圖、配置池的成本，所以在畫面外預熱實際的來源和合成器；
              // 這裡不會對使用者的照片套任何特效。只有在這張空間畫布「從沒」顯示過時才在畫面外配置、上傳；
              // 已經看得到的特效畫布絕不能被延後的預熱重畫
              if(!prepared.shown&&supportsSceneColour(photoRegionRef.current?.photos[index]?.fx))
                applyPhotoFx(original,iw,ih,{...FX_PARAM_DEFAULTS,...photo?.fx,fxMosaic:100},{cacheSource:true,gpuSurface:true,out:prepared.input,scene:prepared.scene});
              // 這兩組還要上傳 LUT、分析照片的亮部，各自排在不同的閒置時段預熱
              for(const id of ['fxLowfi','fxExposureSpill']){
                if(id==='fxLowfi')await warmLowfiLut();
                await awaitPhotoIdle();
                if(regionSpatial.current!==prepared||leavingRef.current||!regionColourActive.current)return;
                warmPhotoFxSurface(prepared.input,id,prepared.scene);
              }
            }).catch(()=>{/* Optional preflight must never interrupt editing. */});
            colour.canvas.dataset.photoFxSize=JSON.stringify([iw,ih]);
          }finally{regionWarmStage.current=null;regionPlacements.current=null;for(const cv of scenes)if(cv!==regionSpatial.current?.scene.black&&cv!==regionSpatial.current?.scene.white)cv.width=cv.height=1;}
        }
        if(colour.ready&&colour.signature===signature&&colour.draw(photo!.fx||{})){
          if(import.meta.env.DEV){targetCanvas.dataset.regionFxSize=colour.canvas.dataset.photoFxSize;targetCanvas.dataset.regionFxBackend='resident-scene-gpu';targetCanvas.dataset.regionFxMs='0';targetCanvas.dataset.paintCount=String(Number(targetCanvas.dataset.paintCount||0)+1);targetCanvas.dataset.paintMs=String(performance.now()-debugPaintStart);}
          return;
        }
      }
      regionColour.current?.hide();
    }
    {
      const composite=objComposite.current;
      const sel=targetCanvas===canvasRef.current&&!previewCapture&&!hasBackdrop&&activeTab==='objedit'&&selectedObj?objectsRef.current.find(v=>v.id===selectedObj):null;
      const plain=!!sel&&sel.type==='image'&&!!sel.img&&!isVideoEl(sel.img)&&!sel.imgRadius&&!sel.feather&&!sel.imgStrokeWidth&&!sel.imgGlow&&!isImgShaped(sel.imgShape)
        &&!animRef.current&&!isVideoEl(imageState.img)&&!objectsRef.current.some(v=>isVideoEl(v.img))&&!swapHoverRef.current&&!editingTextId
        &&!objDragRef.current&&!objPinchRef.current&&!objStretchRef.current&&!baseDragRef.current&&!basePinchRef.current&&!viewPinchRef.current&&performance.now()>=wheelUntilRef.current
        &&targetCanvas.width*targetCanvas.height<=4_000_000&&(!sel.fx||supportsSceneColour(sel.fx)||supportsResidentPhotoEffects(sel.fx));
      const key=plain?objCompositeBaseRef.current+'|'+JSON.stringify(objectsRef.current.map(v=>v.id===sel.id?{...v,fx:0}:v),compactSceneValue):'';
      /* 造型分頁的滑桿（羽化、圓角…）拖到 0 時物件會變回「plain」：那不是效果滑桿，
         不要為了它臨時拍黑白兩張整個場景（實測那一格卡 270ms）。 */
      const fxSliderLive=maskSliderLive.current?.id===sel?.id&&!Object.keys(maskSliderLive.current?.patch||{}).some(k=>k!=='fx');
      const engaged=plain&&(fxSliderLive||objCompositePrewarm.current===sel.id||(composite?.id===sel.id&&composite.key===key&&composite.scale===renderScale));
      let shownNow=false;
      if(engaged){
        let c=composite;
        if(!c||c.id!==sel.id||c.key!==key||c.scale!==renderScale||c.scene.black.width!==targetCanvas.width||c.scene.black.height!==targetCanvas.height){
          c?.shown?.remove();
          if(c){c.scene.black.width=c.scene.black.height=c.scene.white.width=c.scene.white.height=1;}
          c=null;objComposite.current=null;
          const w0=sel.img.naturalWidth||sel.img.width,h0=sel.img.naturalHeight||sel.img.height,k=Math.min(1,1600/Math.max(w0,h0));
          const iw=Math.max(1,Math.round(w0*k)),ih=Math.max(1,Math.round(h0*k));
          const scenes:HTMLCanvasElement[]=[];let placement:{inv:DOMMatrix;ew:number;eh:number}|null=null;
          try{for(const fill of ['black','white']){
            const solid=document.createElement('canvas');solid.width=iw;solid.height=ih;
            const g=solid.getContext('2d')!;g.drawImage(sel.img,0,0,iw,ih);g.globalCompositeOperation='source-in';g.fillStyle=fill;g.fillRect(0,0,iw,ih);
            objWarmStage.current={id:sel.id,canvas:solid};objPlacement.current=null;
            const capture=document.createElement('canvas');renderToCanvasRef.current(capture,renderScale,true);scenes.push(capture);
            placement=objPlacement.current;solid.width=solid.height=1;
          }}finally{objWarmStage.current=null;objPlacement.current=null;}
          if(placement&&scenes.every(cv=>cv.width===targetCanvas.width&&cv.height===targetCanvas.height)){
            const {inv,ew,eh}=placement;
            c={id:sel.id,key,scale:renderScale,scene:{black:scenes[0],white:scenes[1],placements:[{rect:[0,0,0,0],uv:[0,0,0,0],clip:[0,0,0,0],
              affine:[inv.a/ew,inv.b/eh,inv.c/ew,inv.d/eh,(inv.e+ew/2)/ew,(inv.f+eh/2)/eh]}]}};
            objComposite.current=c;
          }else for(const cv of scenes)cv.width=cv.height=1;
        }
        if(c){
          let scratch=vidScratchRef.current.get(sel.id);
          if(!scratch){scratch={geo:document.createElement('canvas'),base:document.createElement('canvas'),cv:document.createElement('canvas'),off:document.createElement('canvas')};vidScratchRef.current.set(sel.id,scratch);}
          const w0=sel.img.naturalWidth||sel.img.width,h0=sel.img.naturalHeight||sel.img.height,k=Math.min(1,1600/Math.max(w0,h0));
          const fx=sel.fx||{};
          const shown=applyPhotoFx(sel.img,Math.max(1,Math.round(w0*k)),Math.max(1,Math.round(h0*k)),fx,{cacheSource:true,gpuSurface:true,out:scratch.base,scene:c.scene,
            sceneColour:!supportsResidentPhotoEffects(fx)});
          if(shown!==scratch.base&&shown.width===targetCanvas.width&&shown.height===targetCanvas.height){
            objGpuIdsRef.current.add(sel.id);
            if(c.shown&&c.shown!==shown)c.shown.remove();
            placeOverMain(shown,targetCanvas);
            if(shown.parentElement!==targetCanvas.parentElement)targetCanvas.parentElement?.append(shown);
            c.shown=shown;shownNow=true;
            // 拖到 0 時改用同一個 out 的「只有顏色」那條：閒著時先備好（只畫進內部貼圖）
            if(!(c as any).colourWarm&&supportsResidentPhotoEffects(fx)){(c as any).colourWarm=true;const warmed=c,iw=Math.max(1,Math.round(w0*k)),ih=Math.max(1,Math.round(h0*k)),img=sel.img,out=scratch.base;
              void awaitPhotoIdle().then(()=>{if(objComposite.current!==warmed||leavingRef.current)return;try{warmPhotoSceneColour(out,img,iw,ih,fx,warmed.scene);}catch{/* 預熱失敗不影響任何功能 */}}).catch(()=>{});}
            // 這顆物件的 2D 快取跟目前的效果對不上了：之後回到一般畫法時要重算
            objFxCache.current.delete(sel.id);
            if(import.meta.env.DEV){targetCanvas.dataset.objFxBackend='object-scene-gpu';targetCanvas.dataset.paintCount=String(Number(targetCanvas.dataset.paintCount||0)+1);}
            return;
          }
        }
      }
      if(!shownNow&&composite?.shown)composite.shown.style.display='none';
      // 換選別的、離開編輯：黑白兩張場景（各一整張畫布）不要留著佔記憶體
      if(!shownNow&&composite&&targetCanvas===canvasRef.current&&!previewCapture&&(!sel||sel.id!==composite.id||activeTab!=='objedit')){
        composite.scene.black.width=composite.scene.black.height=composite.scene.white.width=composite.scene.white.height=1;composite.shown?.remove();objComposite.current=null;
      }
    }
    if(hasBackdrop){regionColour.current?.hide();if(regionSpatial.current?.shown)regionSpatial.current.shown.style.display='none';}
    /* 簡易拼圖「全部照片」拖調節滑桿：三張整張場景交疊（見 allBlend） */
    if(targetCanvas===canvasRef.current&&allSliderHeld.current&&!previewCapture&&!animRef.current&&!viewPinchRef.current&&allBlendToolRef.current){
      const st=allBlendStamp.current;
      if(st&&st.key===allBlendKeyRef.current&&st.scale===renderScale&&st.w===targetCanvas.width&&st.h===targetCanvas.height&&allBlendDummy.current){
        const scene=allBlend.current?.paint(allBlendDummy.current,2,2,{...simpleAllFxRef.current},allBlendToolRef.current);
        if(scene){const g=get2dWide(targetCanvas)!;g.setTransform(1,0,0,1,0,0);g.globalAlpha=1;g.globalCompositeOperation='copy';g.drawImage(scene,0,0);g.globalCompositeOperation='source-over';return;}
      }
    }
    if(!hasBackdrop&&targetCanvas===canvasRef.current&&regionSliderHeld.current&&!previewCapture&&!animRef.current&&!viewPinchRef.current&&stamp?.key===regionSceneKey.current&&stamp.scale===renderScale&&stamp.sceneW===targetCanvas.width&&stamp.sceneH===targetCanvas.height&&photo){
      const scene=regionBlend.current?.paint(stamp.source,stamp.w,stamp.h,photo.fx||{},regionBlendTool.current);
      if(scene){
        const g=get2dWide(targetCanvas)!;g.setTransform(1,0,0,1,0,0);g.globalAlpha=1;g.globalCompositeOperation='copy';g.drawImage(scene,0,0);g.globalCompositeOperation='source-over';
        if(import.meta.env.DEV){targetCanvas.dataset.regionFxSize=JSON.stringify([stamp.w,stamp.h]);targetCanvas.dataset.regionFxBackend='full-resolution-scene-blend';targetCanvas.dataset.regionFxMs='0';targetCanvas.dataset.paintCount=String(Number(targetCanvas.dataset.paintCount||0)+1);targetCanvas.dataset.paintMs=String(performance.now()-debugPaintStart);}
        return;
      }
    }
    const { baseW, baseH, globalScale: gs } = imageState;
    /* alpha:true —— 拼圖的畫布本來就會被底圖與遮罩鋪滿，
       所以留不留 alpha 看起來一樣；留著是為了遮罩以外那圈不要被填成黑色。 */
    const ctx = get2dWide(targetCanvas, { alpha: true });
    if (!ctx) return;

    const s = renderScale;
    /* 1 個 CSS 像素等於幾個畫布像素。
       選取的虛線一律用它換算 —— 畫布是「預覽放多大就多畫多少像素」，
       線寬若照畫布像素寫死，放大預覽時看起來就會跟著變粗。 */
    const isMain = targetCanvas === canvasRef.current || previewCapture;
    const uiRect = (isMain ? motionFrameRef.current || targetCanvas : targetCanvas).getBoundingClientRect();
    const sw = baseW * s;
    const sh = baseH * s;
    const sgs = gs * s;

    const offs = layoutGeometry(layout, sw, sh, maskScale, canvasRatio);
    const uiPx = uiRect.width > 0 ? offs.cw / uiRect.width : 1;
    const maskW = offs.mw;
    const maskH = offs.mh;
    const iw = offs.iw;
    const ih = offs.ih;
    /* 中間那一格比整張畫布小，照片要**等比例縮小**塞進去 ——
       如果拿原尺寸直接畫、再用小框裁掉，看到的就只有左上角那一塊
       （主人說的「向左上裁切」）。這個倍率就是縮小的比例。 */
    const kIn = layout === AROUND
      ? Math.max(iw / Math.max(1, sw), ih / Math.max(1, sh)) : 1;
    /* 尺寸一定要用整數比對。
       canvas.width 的 setter 會把小數截掉，而 offs.cw 幾乎都是小數
       （實測 1402.1706749406885）。拿小數去比「尺寸有沒有變」永遠不相等，
       於是每畫一格都會走進去指派一次 —— 而指派 canvas.width 就算值一樣，
       瀏覽器也會把整塊點陣丟掉重新配置。一張 1402×1401 是 7.5MB，
       滑桿一秒動幾十格就是每秒幾百 MB 的畫布記憶體來回，
       iOS 的畫布記憶體一碰到上限就把整頁收掉 —— 那就是閃退。
       截成整數之後畫出來的尺寸不變（setter 本來就是這樣截的）。 */
    const tW = Math.max(1, offs.cw | 0), tH = Math.max(1, offs.ch | 0);
    // 點陣尺寸是整數，場景尺寸是連續的。每一層都用同一次換算，預覽跨過暫存大小的級距時，
    // 每張照片才不會各自帶著變動的小數 CSS 拉伸
    const rasterX=isMain?tW/offs.cw:1;
    const rasterY=isMain?tH/offs.ch:1;
    // 靜態圖層用整個場景的座標，但只點陣化看得到的範圍。動畫和存檔還是用原本的整格繪製
    const canWindow = isMain && !forceFullPreviewRef.current && !animRef.current
      && !motionLockRef.current && stageRef.current && uiRect.width > 0;
    const vp = sceneTileWindow.current || (canWindow ? previewViewport(tW,tH,uiRect,stageRef.current!.getBoundingClientRect()) : {x:0,y:0,w:tW,h:tH});
    const windowed = vp.x!==0 || vp.y!==0 || vp.w!==tW || vp.h!==tH;
    // 縮放時沿用容量，不改實體像素和 CSS 的對應。多出來的暫存像素會清掉，場景不會漏出去
    /* 放大中（只畫看得到的那一塊）手放開之後也維持手勢中的暫存大小：畫布內容完全一樣，
       但點陣大小一變，瀏覽器把它縮到螢幕上的取整方式就不同 —— 整張圖偏約 1 個裝置像素、
       銳利度也變一點，就是「縮放、移動後鬆手，圖片又小小變一下」。容量只在回到整頁、沒有手勢時才放掉 */
    const bucketed=isMain&&!previewCapture&&canWindow&&baseCssWRef.current>0&&(!!viewPinchRef.current||performance.now()<wheelUntilRef.current||windowed);
    let backingW=bucketed?Math.ceil(vp.w/256)*256:vp.w,backingH=bucketed?Math.ceil(vp.h/256)*256:vp.h;
    if(targetCanvas===canvasRef.current){
      if(bucketed){
        const capacity=pinchBackingCapacity.current;
        backingW=Math.max(backingW,capacity?.w||0);backingH=Math.max(backingH,capacity?.h||0);
        pinchBackingCapacity.current={w:backingW,h:backingH};
      }else pinchBackingCapacity.current=null;
    }
    if (isMain) {
      Object.assign(targetCanvas.style,windowed||bucketed
        ? {position:'absolute',left:`${vp.x/tW*100}%`,top:`${vp.y/tH*100}%`,width:`${backingW/tW*100}%`,height:`${backingH/tH*100}%`}
        : {position:'relative',left:'0px',top:'0px',width:'100%',height:'100%'});
      /* 12/21：記下這張畫布「真的畫到」的範圍（場景像素）。畫布元素可能比畫到的大（暫存容量），只看元素大小會以為蓋滿了 */
      (targetCanvas as any).__abaiWin = {x:vp.x,y:vp.y,w:vp.w,h:vp.h,tW,tH};
    }
    // Changing either dimension resets the full bitmap and its context. Only
    // reused preview buffers need an explicit clear of the transparent padding.
    const resizeWidth = targetCanvas.width !== backingW;
    const resizeHeight = targetCanvas.height !== backingH;
    if (resizeWidth) targetCanvas.width = backingW;
    if (resizeHeight) targetCanvas.height = backingH;
    if (bucketed && !resizeWidth && !resizeHeight) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, backingW, backingH);
    }
    /* 指派寬高會順便把 context 狀態全部重置；現在尺寸沒變就不指派了，
       所以 transform／透明度／合成模式要自己歸位，免得上一格的狀態殘留。 */
    const frameContext=ctx;
    frameContext.save();
    try {
    ctx.setTransform(rasterX, 0, 0, rasterY, -vp.x, -vp.y);
    // 保留的暫存容量是透明的儲存空間，不是多出來的頁面。把連續的頁面裁切對到精確的整數點陣邊界
    ctx.beginPath();ctx.rect(0,0,offs.cw,offs.ch);ctx.clip();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    // 一般的物件選取是畫布上方的 SVG 疊層，場景像素一樣，所以選著遮罩或形狀縮放時還是用固定的圖塊；
    // 只有形狀外框的選取（描進畫布裡）才需要即時繪製
    const sceneIsStatic=!polaPhotoRef.current&&!tunePrewarmPass.current&&liveMaskScale.current===null&&!(selectedObj&&shapeSel)&&!selectedTarget&&!baseSelected&&!regionAllRef.current&&selectedRegionPhotoRef.current===null&&!regionPhotoEditingRef.current&&!animRef.current&&!motionTargetFlashRef.current&&!editingTextId&&!swapSource&&!regionSliderHeld.current&&!regionHold.current?.active
      &&!objDragRef.current&&!objPinchRef.current&&!objStretchRef.current&&!baseDragRef.current&&!basePinchRef.current&&!interactionRef.current
      &&!isVideoEl(imageState.img)&&!objects.some(o=>isVideoEl(o.img));
    // 不點陣化來源、不上傳著色器、不逐物件取整、換縮放也不重建。每個像素都用同一份固定的上層座標對應
    const liveSceneKey = sceneIsStatic && targetCanvas === canvasRef.current && !previewCapture
      ? JSON.stringify([backdropSceneFingerprint, objects, photoRegion, lutRevision, fontEpoch], compactSceneValue)
      : '';
    /* 原生照片層接手照片時不貼預存圖塊（圖塊裡有照片，會蓋掉原生畫的） */
    const photoLayerOn=!!(globalThis as any).__abaiPhotoLayerOn?.(targetCanvas);
    if(targetCanvas===canvasRef.current&&!previewCapture&&sceneIsStatic&&!photoLayerOn&&stableScene.current.paint(ctx,liveSceneKey,offs.cw,offs.ch)){
      regionColour.current?.hide();if(regionSpatial.current?.shown)regionSpatial.current.shown.style.display='none';
      drawnScaleRef.current=s;lastMainDrawRef.current=performance.now();
      if(import.meta.env.DEV){targetCanvas.dataset.sceneSnapshot='tiles';targetCanvas.dataset.paintCount=String(Number(targetCanvas.dataset.paintCount||0)+1);targetCanvas.dataset.paintMs=String(performance.now()-debugPaintStart);targetCanvas.dataset.viewport=JSON.stringify(vp);targetCanvas.dataset.fullSize=JSON.stringify([tW,tH]);}
      return;
    }
    /* 放大縮小預覽不改變任何內容：遮罩的結果、照片、圖形都一樣，只是看的倍率
       不同。完整的預備畫面（上面的 tiles）還沒做好時（剛改過東西的那幾秒），
       不要每一幀都把整個場景連遮罩重新算一次。改用「最近一次在靜止時畫好
       的整張成品」直接縮放貼上，手勢期間零計算；手放開後才照新倍率畫清楚一次。 */
    const viewMovingNow=!!viewPinchRef.current||performance.now()<wheelUntilRef.current;
    const pinchSnap=pinchSnapRef.current;
    if(targetCanvas===canvasRef.current&&!previewCapture&&sceneIsStatic&&viewMovingNow&&!photoLayerOn&&pinchSnap&&pinchSnap.key===liveSceneKey){
      /* 12/9：原生照片層開著時不貼舊畫面（舊畫面的洞在舊位置、原生照片還沒跟上 → 手勢開頭閃一格） */
      ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='low';
      ctx.drawImage(pinchSnap.canvas,0,0,pinchSnap.canvas.width,pinchSnap.canvas.height,0,0,offs.cw,offs.ch);
      regionColour.current?.hide();if(regionSpatial.current?.shown)regionSpatial.current.shown.style.display='none';
      drawnScaleRef.current=s;lastMainDrawRef.current=performance.now();
      if(import.meta.env.DEV){targetCanvas.dataset.sceneSnapshot='pinch-snapshot';targetCanvas.dataset.paintCount=String(Number(targetCanvas.dataset.paintCount||0)+1);targetCanvas.dataset.paintMs=String(performance.now()-debugPaintStart);}
      return;
    }
    /* 剛加入的物件（點色票、導入）疊在圖塊已經有的場景上面。畫好圖塊、只畫新物件就好；
       為了一個新形狀把所有照片和特效即時重畫，就是點了之後明顯延遲的原因。像素跟使用者原本看到的圖塊畫面一致 */
    let tilePrefix:any[]|null=null;
    // 磚塊解析度不夠這個倍率（放很大）時不用它：會糊，改畫即時的
    const tilesSharp=(()=>{ctx.save();ctx.setTransform(rasterX,0,0,rasterY,0,0);const ok=stableScene.current.sharpFor(ctx,offs.cw,offs.ch);ctx.restore();return ok;})();
    if(targetCanvas===canvasRef.current&&!previewCapture&&sceneIsStatic&&!photoLayerOn&&stableScene.current.key&&objects.length&&tilesSharp){
      for(let k=1;k<=Math.min(3,objects.length);k++){
        const tail=objects.slice(objects.length-k);
        if(tail.some(o=>o.below||isVideoEl(o.img)))break;
        if(JSON.stringify([backdropSceneFingerprint,objects.slice(0,objects.length-k),photoRegion,lutRevision,fontEpoch],compactSceneValue)===stableScene.current.key){tilePrefix=tail;break;}
      }
    }
    if(targetCanvas===canvasRef.current&&import.meta.env.DEV)targetCanvas.dataset.sceneSnapshot=tilePrefix?'tiles+objects':'live';

    const priorPatternPaint = lastPatternPaintRef.current;
    debugSection('geometry');
    const canRetain = isMain && !tilePrefix && !previewCapture && !windowed && !animRef.current && !motionTargetFlashRef.current && !hideChromeRef.current
      && linkMode === 'none' && glowIdle === 'none' && !guides.length
      && !isVideoEl(imageState.img) && !objects.some(o => isVideoEl(o.img)||isBackdropMask(o.kind));
    let dirtyPatternRect: {x:number;y:number;w:number;h:number}|null = null;
    if (canRetain && priorPatternPaint?.identity === patternSceneIdentity && priorPatternPaint.scale === s) {
      const previousById = new Map<string, { id: string; x: number; y: number; side?: string }>(priorPatternPaint.holes.map(h => [h.id, h]));
      const changed = holes.flatMap((h,i) => previousById.has(h.id) && h !== previousById.get(h.id) ? [i] : []);
      const added = holes.filter(h => !previousById.has(h.id));
      const retained = priorPatternPaint.holes.every(h => holes.some(next => next.id === h.id));
      if (retained && changed.length === 1 && (added.length === 0 ||
          (added.length === 1 && added[0].id === holes[changed[0]].id + '_paired'))) {
        const i=changed[0], next=holes[i], old=previousById.get(next.id);
        if(old?.id===next.id){
          const rects=[old,next,...added].flatMap(h=>{
            const size=getHoleSize(h)*s;
            const radius=(isTextHole(holeType) ? Math.max(size,glyphInk(holeType,holeGlyph(holeType,customText,h),size).r) : size)*1.5+32*sgs;
            const side=h.side || 'both';
            return [side!=='mask'?{x:h.x*s+offs.ix,y:h.y*s+offs.iy}:null,
              side!=='image'?{x:h.x*s+offs.mx,y:h.y*s+offs.my}:null].filter(Boolean)
              .map(p=>({x:p!.x-radius,y:p!.y-radius,right:p!.x+radius,bottom:p!.y+radius}));
          });
          const x=Math.max(0,Math.floor(Math.min(...rects.map(r=>r.x))));
          const y=Math.max(0,Math.floor(Math.min(...rects.map(r=>r.y))));
          const right=Math.min(tW,Math.ceil(Math.max(...rects.map(r=>r.right))));
          const bottom=Math.min(tH,Math.ceil(Math.max(...rects.map(r=>r.bottom))));
          if(right>x && bottom>y) dirtyPatternRect={x,y,w:right-x,h:bottom-y};
        }
      }
    }
    ctx.save();
    /* 局部重畫的裁切框要對齊實際像素。直接用場景座標裁的話（底下還有 rasterX 的小數縮放），
       框的邊緣落在半個像素上 → 每拖一格就在舊框的邊上留一條淡淡的線，拖過的地方一圈圈殘影。 */
    if(dirtyPatternRect){const r=dirtyPatternRect;
      const x0=Math.floor(r.x*rasterX-vp.x),y0=Math.floor(r.y*rasterY-vp.y),x1=Math.ceil((r.x+r.w)*rasterX-vp.x),y1=Math.ceil((r.y+r.h)*rasterY-vp.y);
      ctx.setTransform(1,0,0,1,0,0);ctx.beginPath();ctx.rect(x0,y0,x1-x0,y1-y0);ctx.clip();ctx.setTransform(rasterX,0,0,rasterY,-vp.x,-vp.y);}
    /* ── 拖／捏圖案時，圖案底下那一層（底色、照片、遮罩底下那張）完全不會變 ──────────
       放大預覽之後畫布有幾百萬像素，而圖案一放大，局部重畫的範圍就變成整張；
       每一格都把底色鋪三次、照片畫兩次，手機就卡。手勢開始後的第一格把這一層
       拍下來，之後每一格只貼一次。手勢一結束就丟掉，下一次重新拍。 */
    const intrType = interactionRef.current?.type;
    const patternGestureBase = isMain && !previewCapture && targetCanvas === canvasRef.current
      && (intrType === 'move_hole' || intrType === 'pinch_hole') && layout !== AROUND
      && !animRef.current && !photoRegion?.seamless && !regionColourActive.current && !regionSpatialActive.current
      && !isVideoEl(imageState.img) && selectedRegionPhotoRef.current === null && !baseSelected && !swapSource;
    const patternBaseKey = patternGestureBase
      ? `${backdropSceneFingerprint}|${JSON.stringify(photoRegion, compactSceneValue)}|${s}|${vp.x},${vp.y},${vp.w},${vp.h}|${targetCanvas.width}x${targetCanvas.height}|${rasterX},${rasterY}` : '';
    const patternBaseHit = patternGestureBase && patternBaseRef.current?.key === patternBaseKey ? patternBaseRef.current : null;
    if (!patternGestureBase && patternBaseRef.current && isMain) { patternBaseRef.current.canvas.width = 0; patternBaseRef.current = null; }
    if (patternBaseHit) {
      // 快照本身就有不透明的底色，一般疊上去就好（'copy' 在顯示卡畫布上會走很慢的那條路）
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(patternBaseHit.canvas, 0, 0); ctx.restore();
    } else {
    /* 12/9 單一畫面模式：底色由原生鋪（網頁這層透明，只畫選取框等介面） */
    if ((globalThis as any).__abaiLayerSolo?.(targetCanvas)) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, targetCanvas.width, targetCanvas.height); ctx.restore(); }
    else {
    ctx.fillStyle = '#0A0A0A'; ctx.fillRect(0, 0, offs.cw, offs.ch);
    ctx.fillStyle = '#1A1A1A'; ctx.fillRect(offs.ix, offs.iy, iw, ih); ctx.fillRect(offs.mx, offs.my, maskW, maskH);
    }
    }
    /** 照片＋遮罩底下那張畫完之後（還沒畫遮罩與圖案），拍下來給同一個手勢之後的每一格用 */
    const snapPatternBase = () => {
      if (!patternGestureBase || patternBaseHit || dirtyPatternRect) return;
      const c = patternBaseRef.current?.canvas || document.createElement('canvas');
      if (c.width !== targetCanvas.width) c.width = targetCanvas.width;
      if (c.height !== targetCanvas.height) c.height = targetCanvas.height;
      const g = get2dWide(c); if (!g) return;
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'copy'; g.drawImage(targetCanvas, 0, 0); g.globalCompositeOperation = 'source-over';
      patternBaseRef.current = { key: patternBaseKey, canvas: c };
    };

    /* 中間那塊交給底下的 <video> 時，畫布這一層要把它挖成透明。
       上面剛用 #1A1A1A 鋪過底色，所以一定要挖，不然影片被蓋住。
       只有主畫布會這樣 —— 匯出、縮圖那些離屏畫布（isMain 為 false）
       照樣把影片畫進去，成品一個像素都不會少。 */
    /* 底圖是影片的話，先落到一張普通畫布上再用（見 utils/videoSource 的 videoFrame）。
       這一格底圖會被畫好幾次（中央那張、遮罩底下那張、洞裡看到的那張），
       但落格只會做一次 —— 之後每一次都是「畫布對畫布」的純記憶體搬移。
       不是影片就原樣回傳，圖片那條路完全沒有變。 */
    const basePx = Math.ceil(Math.max(
      offs.cw, offs.ch,
      Math.abs((imageTransform.w || 0) * s), Math.abs((imageTransform.h || 0) * s),
    ));
    /* 底是影片而且套了濾鏡／調節／特效／構圖：每一格走跟影片物件同一條效果管線（fxCanvasOf），
       工作尺寸夾在畫面實際大小。沒套就照舊直接用那一格。 */
    const bv = bvEdit;
    const baseVidEdited = !!bv && ((bv.fx && hasPhotoFx(bv.fx)) || (bv.geo && !isGeoIdentity(bv.geo)));
    let baseImg: any = (baseVidEdited
      && fxCanvasOf({ id: 'base-video', img: imageState.img, fx: bv!.fx, geo: bv!.geo }, isMain, basePx))
      || videoFrame(imageState.img, basePx);
    /* 裁切改了比例（例如 3:4 的影片裁成 1:1）：底的框還是原本的形狀，直接畫上去會被拉長。
       跟照片當底一樣用「鋪滿」—— 裁切後那一格以中心等比裁進原本的框。
       畫布固定重複使用；一次畫面大小的畫布對畫布複製，不到一毫秒。 */
    if (baseVidEdited && bv!.geo && !isGeoIdentity(bv!.geo) && baseImg instanceof HTMLCanvasElement && imageTransform.w && imageTransform.h) {
      const ta = Math.abs(imageTransform.w) / Math.abs(imageTransform.h), bw = baseImg.width, bh = baseImg.height;
      if (bw > 1 && bh > 1 && Math.abs(bw / bh - ta) > 0.004 * ta) {
        const slot = isMain ? 'main' : 'export';
        let rec = baseVidCoverRef.current[slot];
        if (!rec) rec = baseVidCoverRef.current[slot] = { cv: document.createElement('canvas') };
        const sw = bw / bh > ta ? bh * ta : bw, sh = bw / bh > ta ? bh : bw / ta;
        const ow = Math.max(1, Math.round(sw)), oh = Math.max(1, Math.round(sh));
        if (rec.cv.width !== ow || rec.cv.height !== oh) { rec.cv.width = ow; rec.cv.height = oh; }
        const g = rec.cv.getContext('2d');
        if (g) { g.globalCompositeOperation = 'copy'; g.drawImage(baseImg, (bw - sw) / 2, (bh - sh) / 2, sw, sh, 0, 0, ow, oh); g.globalCompositeOperation = 'source-over'; }
        baseImg = rec.cv;
      }
    }
    /* 快取的號碼牌一定要看**原本那個 <video>**，不是上面那張畫布 ——
       畫布本身沒有「現在第幾格」這回事，拿它去問會永遠拿到 0，
       底圖那幾層就會定格在第一幀。 */
    /* 影片暫停時換濾鏡／裁切，號碼牌不會變 —— 把這段影片自己的編輯也算進去，
       不然那幾層快取會繼續拿舊的那張。 */
    const baseVidTok = baseVidEdited
      ? `${videoToken(imageState.img)}~${JSON.stringify([bv!.fx || null, bv!.geo || null])}~${!!getLoadedLut(bv!.fx?.lut)}`
      : videoToken(imageState.img);
    /* 主畫布這一趟真的用了哪個倍率，記下來。
       所有「畫面座標 ↔ 畫布座標」的換算都要用這個，不能用 previewScale ——
       影片播放中會刻意畫得小一號（見影片那支迴圈），兩者就不一樣了，
       用錯的話點擊位置、拖曳、那排白色鍵全部會偏掉。 */
    if (targetCanvas === canvasRef.current) {
      drawnScaleRef.current = renderScale;
      /* 主畫布這一格是什麼時候畫的。影片那支迴圈拿它當節拍器：
         拖物件、拉滑桿的時候 React 本來就在每一格重畫，那些重畫同樣會
         把影片的新影格帶上去 —— 迴圈再畫一次就是同一格畫兩遍。
         （實測拖曳中兩邊加起來一秒送出九十次，難怪手感是黏的。） */
      lastMainDrawRef.current = performance.now();
    }
    /* 遮罩底稿只是一片純色時（沒有自訂遮罩圖、也沒有點點），根本不需要
       一張跟畫面一樣大的畫布去裝它。
       四周包圍時「遮罩」就是整個畫面，拉比例滑桿時每動一格就得把那張
       幾百萬像素的畫布丟掉重開 —— 量到每秒 434MB 的畫布記憶體在來回，
       那就是滑桿一幀一幀的原因。
       純色用 8×8 的小塊平鋪出來完全一樣（pattern 是 repeat），
       遮罩層那邊也改成直接 fillRect，畫出來的每個像素都不變。 */
    /* 滿版沒有遮罩區（長寬都是 0），自訂遮罩圖與紋理鋪不上去；
       圖案一律用「圖案顏色」那一格的純色填 */
    const hasMaskImg = layout !== FULL && !!(maskImageState && maskImageState.img);
    const plainMask = !hasMaskImg && (patternType === 'none' || layout === FULL);
    const bCanvas = isMain ? baseMaskCanvasRef.current : document.createElement('canvas');
    /* 遮罩底稿（底色＋遮罩圖＋點點）只跟這幾個參數有關，圖案與動畫都不會動到它。
       播動畫時一秒要走 30 次，每次都重填兩張全尺寸畫布是純粹的浪費 ——
       這裡用一把鑰匙擋掉：參數沒變就直接沿用上一格畫好的那張。
       這是省成本，不是降畫質：畫出來的內容一模一樣。 */
    const TILE = 8;
    /* 一樣要截成整數（見上面 targetCanvas 那一段）。maskW／maskH 是小數時，
       下面的 maskHit 拿 `bCanvas.width === bW` 去比永遠不相等 ——
       快取等於完全失效，每一格都把整片遮罩重畫一次、還重配一次點陣。 */
    /* 底稿只有「有自訂遮罩圖」時才需要整片那麼大。
       沒有遮罩圖的話它就是一片純色 —— 8×8 的小塊平鋪出來完全一樣
       （用到它的兩個地方：貼進 fCanvas 當底、以及 createPattern(...,'repeat')，
       純色下兩者的每一個像素都不變）。
       這樣拖「比例」滑桿時就少一張跟著長寬變的全尺寸畫布。 */
    const bW = hasMaskImg ? Math.max(1, maskW | 0) : TILE;
    const bH = hasMaskImg ? Math.max(1, maskH | 0) : TILE;
    /* 遮罩本身的長寬一定要進這把鑰匙。底稿現在可能只有 8×8（純色的情況），
       光看 bW/bH 是看不出「遮罩變大變小了」的 —— 少了這兩個，拖比例滑桿時
       紋理就不會跟著重新鋪滿。 */
    const maskPhoto = hasMaskImg ? resolveMaskPhotoTransform(maskTransform,
      maskImageState.img.width, maskImageState.img.height, maskW / s, maskH / s) : null;
    const maskKey = isMain ? JSON.stringify([
      bW, bH, maskW | 0, maskH | 0,
      maskColor, patternType, dotColor, dotGap, dotSize, dotSquash, sgs,
      stripeN, stripeDir, stripeA, stripeB,
      maskImageState && maskImageState.img ? (maskImageState.img.src || '1') : '',
      maskPhoto?.x, maskPhoto?.y, maskPhoto?.w, maskPhoto?.h,
    ]) : '';
    const maskHit = isMain && maskKey === maskCacheKeyRef.current
      && bCanvas.width === bW && bCanvas.height === bH;
    /* 尺寸沒變就不要指派 —— 指派等於整塊點陣丟掉重開。
       條紋的數量滑桿把 stripeN 放進了 maskKey，所以拖它的時候 maskHit 一定是
       false、每一格都會走到這裡；尺寸其實一格都沒變過。 */
    if (bCanvas.width !== bW || bCanvas.height !== bH) { bCanvas.width = bW; bCanvas.height = bH; }
    const bCtx = get2dWide(bCanvas)!;
    if (!maskHit) {
    // 沿用同一塊時要自己清空與歸位（重配尺寸本來會順便做這兩件事）
    bCtx.setTransform(1, 0, 0, 1, 0, 0);
    bCtx.globalAlpha = 1;
    bCtx.globalCompositeOperation = 'source-over';
    bCtx.clearRect(0, 0, bW, bH);
    bCtx.fillStyle = maskColor;
    bCtx.fillRect(0, 0, bW, bH);
    if (maskImageState && maskImageState.img) {
      const mImg = maskImageState.img;
      bCtx.drawImage(mImg, maskPhoto!.x * s, maskPhoto!.y * s, maskPhoto!.w * s, maskPhoto!.h * s);
    }
    }

    /* 沒有點點紋理的時候，「含紋理的遮罩」就等於「底色遮罩」本身 ——
       不必再開一張同樣大的畫布。一張全尺寸畫布動輒幾十 MB，
       省下來的預算直接換成更高的預覽解析度（圖案的鋸齒就是這樣來的）。 */
    const needPattern = patternType !== 'none';
    const fCanvas = !needPattern ? bCanvas
      : (isMain ? fullMaskCanvasRef.current : document.createElement('canvas'));
    const fW = Math.max(1, maskW | 0), fH = Math.max(1, maskH | 0);
    /* 「只長不縮」：這張只被 lmx.drawImage(fCanvas, 0, 0) 讀走，而那一步是
       'copy'、之後又只取左上角 maskW×maskH 那一塊，所以畫布比需要的大不影響
       任何一個看得到的像素。拖「比例」滑桿時尺寸就不用一格一格重配。
       （它沒有被 createPattern 用到，所以不會有「平鋪到多餘區域」的問題。） */
    if (needPattern && (fCanvas.width < fW || fCanvas.height < fH)) {
      fCanvas.width = Math.max(fCanvas.width, fW);
      fCanvas.height = Math.max(fCanvas.height, fH);
    }
    const fCtx = get2dWide(fCanvas)!;
    if (needPattern && !maskHit) {
      fCtx.setTransform(1, 0, 0, 1, 0, 0);
      fCtx.globalAlpha = 1;
      fCtx.globalCompositeOperation = 'source-over';
      fCtx.clearRect(0, 0, fCanvas.width, fCanvas.height);
      // 沒有遮罩圖時底稿只是 8×8 的純色，不能拉大貼上去 —— 直接填色，結果一樣
      if (hasMaskImg) fCtx.drawImage(bCanvas, 0, 0);
      else { fCtx.fillStyle = maskColor; fCtx.fillRect(0, 0, fW, fH); }
    }

    if (isStripeLikeTex(patternType) && !maskHit) {
      /* 條紋鋪滿整片遮罩。跟點點那幾種一樣畫在 fCanvas 上，
         所以「圖案挖穿遮罩」那一段完全不用改。 */
      fCtx.save();
      fCtx.beginPath(); fCtx.rect(0, 0, maskW, maskH); fCtx.clip();
      paintStripesRect(fCtx, maskW, maskH, stripeN, stripeDirArg(patternType, stripeDir), stripeA, stripeB);
      fCtx.restore();
    } else if (patternType !== 'none' && !maskHit) {
      fCtx.fillStyle = dotColor; 
      // 根據 UI 值 (0~100) 映射到實際大小 (5~20) 與實際間距 (40~140)
      const actualDotSize = (5 + (dotSize / 100) * 15) * sgs;
      const actualDotGap = (40 + dotGap) * sgs;
      
      paintMaskTexture(fCtx, patternType, maskW, maskH,
        spacedTextureRadius(actualDotSize / 2, actualDotGap, sgs, maskW, maskH, patternType), actualDotGap, dotSquash);
    }
    if (isMain) maskCacheKeyRef.current = maskKey;

    const regionDecoded = new Map<string, HTMLImageElement>(decodedRegionPhotos.current);
    // ImageBitmap 會把解碼好的原圖像素釘住；
    // HTMLImageElement 在第一次縮放、記憶體被回收後可以從壓縮檔重新解碼，不涉及改尺寸、降畫質或每次縮放重讀。
    // 無縫 GPU 合成器自己釘住原圖貼圖，直接匯入帶色彩描述檔的原圖：WebKit 可能丟掉 P3 bitmap 的描述檔。
    // 一般和羽化的照片格子共用常駐的原圖貼圖；調接縫強度不能把每個 GPU 來源換成 ImageBitmap，
    // 第一次操作時又重新上傳一次原圖
    if(isMain&&!photoRegion?.seamless&&(layout===AROUND||hasBackdrop||animRef.current||regionHold.current?.active))for(const [src,bitmap] of regionDrawables.current)regionDecoded.set(src,bitmap as unknown as HTMLImageElement);
    const regionForPaint = photoRegion ? {...photoRegion,photos:photoRegion.photos.map((p,i)=>{
      const original = decodedRegionPhotos.current.get(p.src);
      // 端點快照連「沒編輯過」的照片也要換。不然黑白兩組端點都是原圖、覆蓋範圍是零，
      // 常駐的合成器就默默顯示沒變的圖
      const capturingPhoto=regionWarmStage.current?.index===i;
      if (!original || (!capturingPhoto&&(!p.fx || !hasPhotoFx(p.fx)) && !(isMain&&objEditImage&&regionBlendTool.current&&i===(selectedRegionPhotoRef.current??0)))) return p;
      const onPx=Math.max(Math.abs(imageTransform.w),Math.abs(imageTransform.h))*s;
      /* 12/8：原生照片層會把這一格挖空、從原圖自己套色表畫 —— 網頁先不算這張照片的調節（實機每格白做 6ms）。
         真的要畫時（原生沒收下這一格）才當場算：paintPhotoRegion 先問原生，沒收才叫 lazyImg */
      if(!capturingPhoto&&!photoRegion.seamless&&!hasBackdrop&&!regionPlacements.current&&layout!==AROUND&&photoRegion.photos.length>1&&
        (globalThis as any).__abaiPhotoCellWillTake?.(targetCanvas,p)){
        let made:HTMLCanvasElement|HTMLImageElement|null|undefined;
        return {...p,lazyImg:()=>made===undefined?(made=fxCanvasOf({...p,id:`region-fx-${i}@${p.src}`,img:original}, isMain,onPx) as any):made};
      }
      if(isMain){const w=[capturingPhoto&&'擷取',photoRegion.seamless&&'無縫',hasBackdrop&&'背景',!!regionPlacements.current&&'排版',layout===AROUND&&'包圍',photoRegion.photos.length<=1&&'單張',(globalThis as any).__abaiPhotoCellWillTakeWhy?.(targetCanvas,p)].filter(Boolean).join('+')||'?';const q=((globalThis as any).__abaiEagerWhy||={});q[w]=(q[w]||0)+1;}
      const fxStarted = performance.now();
      const processed = fxCanvasOf({...p,id:`region-fx-${i}@${p.src}`,img:original}, isMain,onPx);
      /* 專業測試量流暢度用：每張照片的調節（拼整張時）花多久、走哪條路（GPU／CPU） */
      { const q=((globalThis as any).__regionFxStats||=[] as any[]);q.push({ms:performance.now()-fxStarted,backend:(processed as HTMLCanvasElement|null)?.dataset?.colorBackend||'?',w:(processed as any)?.width||0});if(q.length>400)q.splice(0,200); }
      if (import.meta.env.DEV && isMain && processed) {
        targetCanvas.dataset.regionBlendReady=String(regionBlend.current?.isReady);
        targetCanvas.dataset.regionFxSize=JSON.stringify([(processed as HTMLCanvasElement).width,(processed as HTMLCanvasElement).height]);
        targetCanvas.dataset.regionFxMs=String(performance.now()-fxStarted);
        targetCanvas.dataset.regionFxBackend=(processed as HTMLCanvasElement).dataset?.colorBackend || '';
      }
      if (!processed) return p;
      /* 存檔＋無縫：無縫合成器（另一個 GPU 程式）要讀這張特效結果。結果如果還是 WebGL 畫布，
         等它讀的時候內容可能已經失效、或透明度被當成預乘過的 —— 存出來那張照片的特效就會變得灰灰的、不對
         （預覽沒事，只有存檔會）。先複製成一張普通的 2D 畫布再交出去 */
      /* 無縫：無縫合成器（另一個 GPU 程式）要讀這張特效結果。結果是 WebGL 畫布的話，它的內容只在剛畫完的那一刻保證有效
         （下一格就可能被清掉、或還是上一次的）—— 無縫合成器晚一點才讀到，就是「預覽、存檔的那張照片特效時對時錯」。
         當下就複製成一張普通的 2D 畫布交出去（同一份特效只複製一次）。預覽、存檔都一樣 */
      if (photoRegion.seamless && processed instanceof HTMLCanvasElement && !processed.getContext('2d')) {
        const rev = processed.dataset.seamRevision || '';
        const id = `region-fx-${i}@${p.src}`;
        const cached = isMain ? seamFlats.current.get(id) : undefined;
        /* 存檔：分塊存時每一塊都會走到這裡。同一張特效結果只複製一次，後面幾塊沿用（不然塊越多、照片的複本越多，記憶體一路疊上去） */
        const exportHit = !isMain ? (exportFlats.current as HTMLCanvasElement[]).find(c => (c as any).__seamSrc === processed && c.width === processed.width && c.height === processed.height) : undefined;
        let flat: HTMLCanvasElement;
        if (exportHit) flat = exportHit;
        else if (cached && cached.rev === rev && rev && cached.canvas.width === processed.width && cached.canvas.height === processed.height) flat = cached.canvas;
        else {
          flat = cached?.canvas || document.createElement('canvas');
          if (flat.width !== processed.width) flat.width = processed.width; if (flat.height !== processed.height) flat.height = processed.height;
          const fg = flat.getContext('2d')!; fg.globalCompositeOperation = 'copy'; fg.drawImage(processed, 0, 0); fg.globalCompositeOperation = 'source-over';
          flat.dataset.seamRevision = rev || ('flat' + Math.random());
          if (isMain) seamFlats.current.set(id, { rev, canvas: flat }); else { (flat as any).__seamSrc = processed; exportFlats.current.push(flat); }
        }
        const src=`region-processed-${i}@${p.src}@${JSON.stringify(p.fx)}@flat${flat.width}x${flat.height}@${flat.dataset.seamRevision}`;
        regionDecoded.set(src, flat as unknown as HTMLImageElement);
        return {...p,src,width:flat.width,height:flat.height};
      }
      // 重用的特效畫布內容會變：就算畫布是同一個，羽化快取也要看得到參數的版本變化
      const src=`region-processed-${i}@${p.src}@${JSON.stringify(p.fx)}@${(processed as HTMLCanvasElement).width}x${(processed as HTMLCanvasElement).height}`;
      regionDecoded.set(src, processed as HTMLImageElement);
      // 裁切座標要用處理後畫布的尺寸，不是原圖解碼的尺寸（共用的特效繪製可能限制大小）
      // origSrc：原生照片層從原圖畫（套色表），要知道原圖是哪一張
      return {...p,src,origSrc:p.origSrc||p.src,width:(processed as any).naturalWidth || (processed as any).width,
        height:(processed as any).naturalHeight || (processed as any).height};
    })} : null;
    // 原圖貼圖不受預覽縮放影響，這個只有照片的背景在 GPU 上重建，不要每格上傳放大後的 2D 畫面。
    // 複雜、向量或圖案的場景照樣走一般合成器，邊緣絕不點陣化成較低密度的快照
    const maskPhotosReady=!photoRegion||(photoRegion.photos.every(p=>p.src&&decodedRegionPhotos.current.has(p.src))&&regionRects(photoRegion,iw,ih).length===photoRegion.photos.length);
    const directMaskPhotos:BackdropPhotoLayer[]|null=isMain&&!previewCapture&&hasBackdrop&&maskPhotosReady&&layout!==AROUND&&(layout===FULL||patternType==='none'&&!maskImageState)&&!holes.length&&!animRef.current&&!regionHold.current?.active&&!swapSource&&!baseSelected&&selectedRegionPhotoRef.current===null&&!photoRegion?.seamless&&objects.every(o=>!o.below&&o.type==='shape'&&isBackdropMask(o.kind)&&o.kind!=='mask-frost-feather')?[]:null;
    const drawBase = (g: CanvasRenderingContext2D, img: any, x: number, y: number, w: number, h: number, allowDim = false, clip?:number[]) => {
      if(directMaskPhotos&&img===baseImg){
        const m=g.getTransform(),transform=(r:number[])=>[m.a*r[0]+m.e,m.d*r[1]+m.f,m.a*r[2],m.d*r[3]],multi=photoRegion&&(photoRegion.multi||photoRegion.photos.length>1);
        const cells=multi?regionRects(regionForPaint!,w,h):[{x:0,y:0,w:1,h:1}];
        cells.forEach((cell,j)=>{const p=regionForPaint?.photos[j],source=p?regionDecoded.get(p.src):img;if(!source)return;
          const r=[x+cell.x*w,y+cell.y*h,cell.w*w,cell.h*h],bounds=clip||[x,y,w,h],left=Math.max(r[0],bounds[0]),top=Math.max(r[1],bounds[1]),crop=multi&&p?photoCrop(p,r[2],r[3]):null;
          directMaskPhotos.push({source,key:p?.src||imageState.src||'base',rect:transform(r),uv:crop&&p?[crop.sx/p.width,crop.sy/p.height,crop.sw/p.width,crop.sh/p.height]:[0,0,1,1],clip:transform([left,top,Math.max(0,Math.min(r[0]+r[2],bounds[0]+bounds[2])-left),Math.max(0,Math.min(r[1]+r[3],bounds[1]+bounds[3])-top)])});
        });
      }
      if(regionPlacements.current&&img===baseImg){
        const m=g.getTransform(),transform=(r:number[])=>[m.a*r[0]+m.e,m.d*r[1]+m.f,m.a*r[2],m.d*r[3]];
        const cell=photoRegion&&(photoRegion.multi||photoRegion.photos.length>1)?regionRects(regionForPaint!,w,h)[index]:{x:0,y:0,w:1,h:1};
        if(cell){const r=[x+cell.x*w,y+cell.y*h,cell.w*w,cell.h*h],p=regionForPaint?.photos[index];
          const crop=p&&photoRegion&&(photoRegion.multi||photoRegion.photos.length>1)?photoCrop(p,r[2],r[3]):null;
          const bounds=clip||[0,0,g.canvas.width,g.canvas.height],left=Math.max(r[0],bounds[0]),top=Math.max(r[1],bounds[1]);
          regionPlacements.current.push({rect:transform(r),uv:crop&&p?[crop.sx/p.width,crop.sy/p.height,crop.sw/p.width,crop.sh/p.height]:[0,0,1,1],clip:transform([left,top,Math.max(0,Math.min(r[0]+r[2],bounds[0]+bounds[2])-left),Math.max(0,Math.min(r[1]+r[3],bounds[1]+bounds[3])-top)])});
        }
      }
      if (img === baseImg && photoRegion && (photoRegion.multi || photoRegion.photos.length>1)) {
        const hover=swapHoverRef.current;
        const dim=isMain && allowDim && hover?.kind==='region' ? hover.index : -1;
        creativeSeam.current ||= new CreativeSeamless();
        /* 原生照片層接手無縫（P4，12/7）：這一塊挖空、無縫交給原生從原圖畫；疊在上面的內嵌照片照樣一格一格交出去 */
        if(regionForPaint!.seamless&&dim<0&&(globalThis as any).__abaiPhotoSeamSink?.(g,regionForPaint,x,y,w,h,clip)){
          if(g===ctx&&targetCanvas===canvasRef.current)creativeSeam.current.hide();
          const base=seamlessPhotoBase(regionForPaint!);
          if(base&&base!==regionForPaint)paintPhotoRegion(g,regionForPaint!,regionDecoded,x,y,w,h,dim,regionForPaint!.photos.slice(2).map((_,i)=>i+2));
          return;
        }
        /* 有遮罩時也走 GPU：照片先畫進主畫布、遮罩再取主畫布當底，看到的就是正確的照片。
             只有「拖曳中疊在畫布底下的那一層」不能用（遮罩取不到照片），所以有遮罩時不開那層。
             有遮罩時不退回逐格在原圖尺寸重新羽化的 2D 路，那樣每動一下就重算每一格，非常卡。 */
          if(photoRegion.seamless&&g===ctx&&targetCanvas===canvasRef.current&&!previewCapture&&layout!==AROUND&&!animRef.current&&!regionHold.current?.active&&dim<0){
          const m=g.getTransform(),bounds=clip||[0,0,tW,tH];
          // 拖滑桿（無縫、佔比…）的那幾格：GPU 那層直接疊在畫布底下顯示，不複製進 2D 畫布
          try{if(creativeSeam.current.present(g,regionForPaint!,regionDecoded,x,y,w,h,[bounds[0]*m.a+m.e,bounds[1]*m.d+m.f,bounds[2]*m.a,bounds[3]*m.d],[vp.w,vp.h],seamLiveRef.current&&!hasBackdrop)){
            const base=seamlessPhotoBase(regionForPaint!);
            if(base&&base!==regionForPaint)paintPhotoRegion(g,regionForPaint!,regionDecoded,x,y,w,h,dim,regionForPaint!.photos.slice(2).map((_,i)=>i+2));
            return;
          }}
          catch{creativeSeam.current.hide();}
        }else if(g===ctx&&targetCanvas===canvasRef.current&&!previewCapture)creativeSeam.current.hide();
        /* ↑ 這一格不走「直接顯示的 GPU 層」（動畫中、切排版的過渡、長按中…）：照片整塊畫進主畫布，
           上一次拖滑桿留下的那一層一定要收掉。iPhone 上那一層最後畫的是遮罩底下那份照片，
           主畫布在動畫中變透明時就從下面透出來 —— 看起來像下方多了一張一樣的圖。 */
        if(!creativeSeam.current.paint(g,regionForPaint!,regionDecoded,x,y,w,h,dim,isMain))
          paintPhotoRegion(g, regionForPaint!, regionDecoded, x, y, w, h, dim);
      } else {
        const single = img === baseImg && regionForPaint?.photos.length === 1
          ? regionDecoded.get(regionForPaint.photos[0].src) || img : img;
        if(isMain&&allowDim&&swapHoverRef.current?.kind==='region'&&swapHoverRef.current.index===0)drawDimmedPhoto(g,single,0,0,single.naturalWidth||single.width,single.naturalHeight||single.height,x,y,w,h);
        else {
          /* 原生照片層接手單張底圖（P4）：整張照片的位置＋裁切範圍交給原生，這一塊挖空 */
          const onlyPhoto=img===baseImg&&regionForPaint?.photos.length===1?regionForPaint.photos[0]:null;
          if(onlyPhoto&&(globalThis as any).__abaiPhotoCellSink?.(g,onlyPhoto,{sx:0,sy:0,sw:onlyPhoto.width,sh:onlyPhoto.height},x,y,w,h,clip))return;
          drawCoveredPhoto(g,single,0,0,single.naturalWidth||single.width,single.naturalHeight||single.height,x,y,w,h,clip);
        }
      }
    };
    const drawImg = (img: any, t: any, ox: number, oy: number, w: number, h: number, kk = 1, allowDim = false) => {
      if (!img || !t) return;
      ctx.save();
      ctx.beginPath();
      const matrix=ctx.getTransform();
      /* 影片當底也一樣把視窗吸到實體像素格（照片那邊早就這樣做）：
         不然放大縮小預覽時邊緣落在半個像素上，貼齊的那一邊就一下有白線、一下沒有 */
      if(isMain&&!hasBackdrop&&!animRef.current&&!regionHold.current?.active&&(photoRegion||isVideoEl(imageState?.img))&&layout!==AROUND&&img===baseImg&&matrix.b===0&&matrix.c===0&&matrix.a>0&&matrix.d>0){
        // GPU 視窗吃的是像素中心，不是反鋸齒的小數畫布裁切。主畫布上的透明視窗也用同一套整數歸屬，
        // 不改來源裁切或邏輯幾何
        const left=scenePixelEdge(ox,matrix.a,matrix.e),top=scenePixelEdge(oy,matrix.d,matrix.f);
        const right=scenePixelEdge(ox+w,matrix.a,matrix.e),bottom=scenePixelEdge(oy+h,matrix.d,matrix.f);
        ctx.setTransform(1,0,0,1,0,0);ctx.rect(left,top,right-left,bottom-top);ctx.setTransform(matrix);
      }else ctx.rect(ox, oy, w, h);
      ctx.clip();
      // kk：整個構圖等比例縮放（四周包圍縮中間那張照片時用）
      drawBase(ctx, img, ox + t.x * s * kk, oy + t.y * s * kk, t.w * s * kk, t.h * s * kk, allowDim, [ox,oy,w,h]);
      ctx.restore();
    };

    /* 四周包圍時「墊在遮罩底下那張圖」要以畫布中心等比放大到整張畫布 ——
       它跟中央那張是同一個構圖，只是被推到鏡頭外面，從洞裡看出去才對得起來。 */
    /** 四周包圍的底圖，畫成一張跟畫布一樣大的畫布（同樣的內容底下挖洞也要用） */
    let bdOnce: HTMLCanvasElement | null | undefined;
    const aroundBackdrop = (): HTMLCanvasElement | null => {
      if (bdOnce !== undefined) return bdOnce;   // 同一次繪製裡只算一次
      bdOnce = aroundBackdropBuild();
      return bdOnce;
    };
    const aroundBackdropBuild = (): HTMLCanvasElement | null => {
      const img = baseImg as any, t = imageTransform;
      if (!img || !t) return null;
      const W = Math.max(1, Math.round(offs.cw)), H = Math.max(1, Math.round(offs.ch));
      /* 這張其實**跟比例無關**。原式是「把中央那張縮好的照片，以畫布中心
         再放大 maskW/iw 倍」，把 kIn = iw/sw 代進去之後，兩個倍率剛好互相抵掉：
           位置 = t.x·s·(maskW/sw)   大小 = t.w·s·(maskW/sw)
         也就是「原本那張構圖照原尺寸鋪在畫布上」，跟比例一點關係都沒有。
         所以鑰匙裡不能放 kIn / iw / offs.ix —— 放了就變成每動一格滑桿都要
         把 2400×1800 的原圖重新縮一次（拖比例時因此每一格多背一次全畫布縮圖）。 */
      const m = Math.max(maskW / Math.max(1, sw), maskH / Math.max(1, sh));
      /* 底是影片的話還要加上「現在是第幾格」——不加的話這張底圖會一直
         沿用第一幀，畫面上就是「四周包圍的底定格了，只有洞在動」。 */
      const key = `${W}|${H}|${s}|${m.toFixed(6)}|${t.x}|${t.y}|${t.w}|${t.h}|${baseVidTok}|${JSON.stringify(photoRegion)}|${isMain?JSON.stringify(swapHoverRef.current):''}`;
      const hit = isMain ? aroundBdRef.current : null;
      if (hit && hit.key === key && hit.img === img) return hit.cv;
      const cv = isMain ? holeBackdropCanvasRef.current : document.createElement('canvas');
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      const g = cv.getContext('2d');
      if (!g) return null;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = 1;
      // copy：畫的同時把其餘部分清掉，省一次 clearRect
      g.globalCompositeOperation = 'copy';
      drawBase(g, img, t.x * s * m, t.y * s * m, t.w * s * m, t.h * s * m);
      g.globalCompositeOperation = 'source-over';
      if (isMain) aroundBdRef.current = { key, img, cv };
      return cv;
    };
    const drawBackdropAround = () => {
      const bd = aroundBackdrop();
      if (!bd) return;
      ctx.save();
      ctx.beginPath(); ctx.rect(0, 0, offs.cw, offs.ch); ctx.clip();
      ctx.drawImage(bd, 0, 0);
      ctx.restore();
    };
    /* 空格子的「＋ 新增圖片」與空格之間的虛線，屬於照片那一層：畫在畫布裡、
       照片之後、所有物件與圖案之前，所以任何東西擺上去都會蓋過它。
       不能疊在整張畫布上方當另一層，不然連圖形、文字都壓在它底下。
       大小以「未縮放預覽」的螢幕像素為準（放大預覽時一起變大）。
       只畫在螢幕上的預覽（含預備好的畫面），匯出不會有。 */
    const drawEmptyCellPrompts = () => {
      if (!isMain || !photoRegion?.multi) return;
      const empty = photoRegion.photos.map(p => !p.src);
      if (!empty.some(Boolean)) return;
      const t = imageTransform, K = s * kIn, rects = regionRects(photoRegion, t.w * K, t.h * K);
      const X = (f: number) => offs.ix + (t.x + f * t.w) * K, Y = (f: number) => offs.iy + (t.y + f * t.h) * K;
      const px = offs.cw / Math.max(1, baseCssWRef.current || uiRect.width || offs.cw);
      ctx.save();
      ctx.beginPath(); ctx.rect(offs.ix, offs.iy, iw, ih); ctx.clip();
      ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = px * .7; ctx.setLineDash([px * 3, px * 3]);
      for (const l of emptyCellSeparators(rects, empty)) { ctx.beginPath(); ctx.moveTo(X(l.x1), Y(l.y1)); ctx.lineTo(X(l.x2), Y(l.y2)); ctx.stroke(); }
      ctx.setLineDash([]);
      const plus = new Path2D(SOLID_PLUS_PATH);
      rects.forEach((r, i) => {
        if (!empty[i]) return;
        const w = r.w * t.w * K, h = r.h * t.h * K, u = px * Math.min(1, w / (70 * px), h / (50 * px));
        ctx.save();
        ctx.translate(X(r.x + r.w / 2), Y(r.y + r.h / 2)); ctx.scale(u, u);
        ctx.globalAlpha = .6; ctx.fillStyle = '#fff';
        ctx.save(); ctx.translate(-8, -19); ctx.fill(plus); ctx.restore();
        ctx.font = '500 8px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
        ctx.fillText('新增圖片', 0, 12);
        ctx.restore();
      });
      ctx.restore();
    };
    const drawCentreImage = () => {
      drawImg(baseImg as any, imageTransform, offs.ix, offs.iy, iw, ih, kIn, true);
      drawEmptyCellPrompts();
      // 底圖的外框屬於底圖層，在物件和圖案下面
      const index = selectedRegionPhotoRef.current;
      /* 創意拼圖的整張選中：沿整個照片區畫一圈虛線（跟單張的外框同一種樣式） */
      if (isMain && regionAllRef.current && index === null && photoRegion && activeTab !== 'motion' && !hideChromeRef.current && !animRef.current && !globalInner.current) {
        ctx.save();ctx.beginPath();ctx.rect(offs.ix,offs.iy,iw,ih);ctx.clip();
        ctx.strokeStyle='white';ctx.lineWidth=uiPx;ctx.setLineDash([4*uiPx,4*uiPx]);
        ctx.strokeRect(offs.ix+uiPx/2,offs.iy+uiPx/2,Math.max(0,iw-uiPx),Math.max(0,ih-uiPx));
        ctx.restore();
        return;
      }
      /* 簡易拼圖：單張的選中框改由畫布上面那層 SVG 畫（CollageTool 的 data-region-selection-frame），
         不再烘進畫布 —— 烘進去的線會跟著畫布的像素被縮放（四邊粗細不一），取消選取也要等整張重畫才會消失 */
      if (regionFrameOverlay) return;
      if (!isMain || !photoRegion?.multi || index === null || activeTab === 'motion' || hideChromeRef.current || animRef.current || globalInner.current) return;
      const t=imageTransform,rects=regionRects(photoRegion,t.w*s*kIn,t.h*s*kIn),r=rects[index];
      if (!r) return;
      ctx.save();ctx.beginPath();ctx.rect(offs.ix,offs.iy,iw,ih);ctx.clip();
      // 疊放版面裡較上層的照片格也要蓋住這個底圖外框
      rects.forEach((cell,i)=>{if(i>index&&photoRegion.photos[i].src){
        ctx.beginPath();ctx.rect(offs.ix,offs.iy,iw,ih);
        ctx.rect(offs.ix+(t.x+cell.x*t.w)*s*kIn,offs.iy+(t.y+cell.y*t.h)*s*kIn,cell.w*t.w*s*kIn,cell.h*t.h*s*kIn);
        ctx.clip('evenodd');
      }});
      ctx.strokeStyle='white';ctx.lineWidth=uiPx;ctx.setLineDash([4*uiPx,4*uiPx]);
      // 整條線都留在格子裡，包含被裁掉的外緣
      ctx.strokeRect(offs.ix+(t.x+r.x*t.w)*s*kIn+uiPx/2,offs.iy+(t.y+r.y*t.h)*s*kIn+uiPx/2,Math.max(0,r.w*t.w*s*kIn-uiPx),Math.max(0,r.h*t.h*s*kIn-uiPx));
      ctx.restore();
    };
    const drawBackdrop = () => (layout === AROUND
      ? drawBackdropAround()
      : drawImg(baseImg as any, imageTransform, offs.mx, offs.my, maskW, maskH));

    /* ── 連線 ────────────────────────────────────────────────────
       線跟圖案走完全同一條路：在遮罩上是挖穿的、在圖片上是遮罩色的實心線，
       所以四個繪製階段都各補一次。每條線的進度是「兩端都冒完才開始長」，
       動態影片會拿它做出「從一個圖案的中心慢慢連出去」的效果。 */
    /* ×0.95：比原本細一點點。虛線的節奏是照 LINK_W 算的（3:4），
       所以線的粗細一動，虛線的比例會跟著等比走，不會粗線配細碎的點。 */
    /* 這一段在 utils/collagePatternPaint.ts（原生共用同一份） */
    const { LINK_W, holeOrder, hA, linksFor, strokeLinks, seamSplit, maskPlacements, drawImageSideHoles, lmc, drawMaskLayer, drawHolesOverImage } = makePatternPainter({ offs, holes, animRef, getHoleSize, moShapeCfgRef, maskW, moShapeAmpRef, glowMode, holeGlowColor, patternType, maskImageState, stripeA, stripeB, maskColor, glowLayerRef, holeType, customText, holeGlow, glowBmpRef, linkMode, s, isMain, viewTRef, maxZoomRef, linkColor, glowLayerCacheRef, linkGlowTilesRef, linkLightCacheRef, linkGlowScratchRef, maskHit, basePatRef, maskKey, ctx, bCanvas, layout, maskH, iw, ih, isHoleFullyInsideMask, plainMask, holeAngle, lowerMaskCanvasRef, directMaskPhotos, vp, windowed, hasBackdrop, regionHold, cutMaskCacheKeyRef, dirtyPatternRect, fCanvas });

    /* 浮動物件（圖片／文字）。順序就是陣列順序（後面的蓋前面的）；
       標了 below 的那些會被畫在「所有圖案之下」，見下面兩次呼叫。 */
    /* 物件繪製在 utils/collageObjectPaint.ts（原生共用同一份） */
    const { drawObjects } = makeObjectPainter({ objects, isMain, waveObjectCanvasRef, vp, targetCanvas, ctx, animRef, swapHoverRef, aabbOf, s, backdropObjectTokens, backdropObjectSerial, imageState, backdropSceneFingerprint, photoRegion, compactSceneValue, maskScale, imageTransform, holes, objWarmStage, fxCanvasOf, objPlacement, polaPhotoRef, previewCapture, hideChromeRef, objPinchRef, editingFieldRef, editCaretRef, editingTextRef, objDragging, objPinching, symbolSizeTuningRef, motionTargetFlashRef, objStretching, tuningEdge, uiPx, shapeSel, fxTick, selectedObj, editingTextId, staticObjectTilesRef, directMaskPhotos });

    /* 標了 below 的物件插在「底圖鋪好之後、所有圖案之前」——
       所以圖片側的圖案會蓋在它上面，遮罩側則是被遮罩蓋住、只從洞裡透出來。
       兩種排版的插入點不同，但相對於圖案的層級是一致的。 */
    const belowObjs = objects.filter(o => o.below);
    /* ── 置底物件實際蓋到的那一塊（畫布座標，含旋轉後的外接框）───────────
       補畫遮罩圖案那一層本來是「整片有洞的區域」那麼大，可能好幾百萬像素，
       每一格都要整層貼一次 —— 那就是「物件沉到圖案底下之後拖起來很卡」。
       其實只有「被物件蓋住的那一小塊」需要補畫，所以把那一層縮到這個範圍。 */
    const belowBox = (() => {
      if (!belowObjs.length) return null;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      belowObjs.forEach(o => {
        const { bw: ow, bh: oh } = aabbOf(o.w || 0, o.h || 0, o.rot || 0);
        const cx = (o.x + (o.w || 0) / 2) * s, cy = (o.y + (o.h || 0) / 2) * s;
        // 描邊與發光會長到框外面，多留一點餘裕
        const pad = Math.max(ow, oh) * s * 0.25 + 24 * s;
        x0 = Math.min(x0, cx - ow * s / 2 - pad); y0 = Math.min(y0, cy - oh * s / 2 - pad);
        x1 = Math.max(x1, cx + ow * s / 2 + pad); y1 = Math.max(y1, cy + oh * s / 2 + pad);
      });
      return Number.isFinite(x0) ? { x0, y0, x1, y1 } : null;
    })();
    const aboveObjs = objects.filter(o => !o.below);
    /* 四周包圍時，遮罩側的圖案是「在遮罩上挖穿、看到墊在底下那張放大的圖」，
       而遮罩是在物件之前就畫好的 —— 所以那些洞會被 below 的物件蓋住，
       跟圖片側的圖案不同層。這裡在物件之上再把「洞裡看到的那張圖」補畫一次，
       兩側的圖案就都在物件上面了。只有真的有 below 物件時才做（省一張畫布）。 */
    /* 這一段在 utils/collageMaskTop.ts（原生共用同一份） */
    const { drawMaskHolesOnTop } = makeMaskTopPainter({ baseImg, imageTransform, linksFor, animRef, layout, maskScale, s, offs, belowBox, maskW, maskH, baseVidTok, photoRegion, isMain, swapHoverRef, holeType, customText, holeAngle, linkMode, linkColor, LINK_W, holes, hA, getHoleSize, holeOrder, holeTopCacheRef, ctx, rasterX, rasterY, vp, aroundBackdrop, holeBackdropCanvasRef, holeBdKeyRef, drawBase, aroundBdRef, maskPlacements, seamSplit, strokeLinks });

    // 前綴的鍵跟著 viewport 走；畫面本身在縮放時每一格的鍵都不同，做它只是多複製一次
    const viewMoving=!!viewPinchRef.current||performance.now()<wheelUntilRef.current;
    const maskPrefix=isMain&&!previewCapture&&!viewMoving&&!directMaskPhotos&&hasBackdrop&&objects.some(o=>o.id===selectedObj&&isBackdropMask(o.kind))&&!animRef.current&&!editingTextId&&!shapeSel&&!isVideoEl(imageState.img)&&!objects.some(v=>isVideoEl(v.img));
    /* 拖曳／兩指縮放／擠壓一個物件時，它底下的整個畫面（照片、遮罩、圖案、
       更底層的物件）每一幀都一模一樣。把那一段快取成一張，之後每一幀只貼回
       快取、再畫這個物件與它上面的東西 —— 不再每一幀重畫整個場景。 */
    /* 拖貼圖的調整滑桿（粗細、發光、紋理…）也是同一回事：只有那一個貼圖在變，它底下的整個畫面
       每一格都一樣。實測真正的 WebKit 上，不管哪種貼圖、哪根滑桿，每格都要 20～45ms ——
       那是每一格重畫整個場景的固定成本，不是貼圖本身。 */
    const tuneTarget=maskSliderLive.current?.id??tunePrewarmId.current;
    const tuningId=isMain&&tuneTarget&&objects.find(o=>o.id===tuneTarget)?.type==='shape'?tuneTarget:null;
    const movingId=isMain?((objDragRef.current?.moved&&objDragRef.current.id)||(objPinchRef.current?.gestureStarted&&objPinchRef.current.id)||objStretchRef.current?.id||tuningId||null):null;
    const movingIndex=movingId?aboveObjs.findIndex(o=>o.id===movingId):-1;
    const liftPrefix=!maskPrefix&&isMain&&!previewCapture&&!directMaskPhotos&&movingIndex>=0&&!animRef.current&&!editingTextId&&!shapeSel&&!isVideoEl(imageState.img)&&!objects.some(v=>isVideoEl(v.img));
    /* 長按換照片時，手指懸停的那張照片要變暗：底層每一格都可能不同，不能沿用快取
       （貼圖的調整面板開著時會走這條快取，懸停在底圖上就不會變暗） */
    const prefixCacheable=!tilePrefix&&(maskPrefix||liftPrefix)&&!regionHold.current?.active&&!swapHoverRef.current;
    debugSection('prepare');
    const prefixEnd=maskPrefix?aboveObjs.findIndex(o=>o.id===selectedObj&&isBackdropMask(o.kind)):liftPrefix?movingIndex:-1;
    const prefixAbove=prefixEnd>0?aboveObjs.slice(0,prefixEnd):[];
    // 即時滑桿和格子裡的裁切手勢會先更新 ref 再更新 React state，所以要算進照片實際的版本，
    // 不能只看最後一次提交的 render
    const livePhotoKey=JSON.stringify(photoRegion,compactSceneValue);
    const prefixKey=prefixCacheable?`${backdropSceneFingerprint}|${livePhotoKey}|${[...belowObjs,...prefixAbove].map(item=>{const tokens=backdropObjectTokens.current;if(!tokens.has(item))tokens.set(item,++backdropObjectSerial.current);return tokens.get(item);}).join(',')}|${s}|${vp.x},${vp.y}|${targetCanvas.width}x${targetCanvas.height}`:'';
    const cachedPrefix=prefixCacheable&&backdropPrefix.current?.key===prefixKey?backdropPrefix.current:null;
    if(cachedPrefix){
      ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.globalCompositeOperation='copy';ctx.drawImage(cachedPrefix.canvas,0,0);ctx.restore();
    }else if(tilePrefix){
      ctx.save();ctx.setTransform(rasterX,0,0,rasterY,-vp.x,-vp.y);ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
      stableScene.current.paint(ctx,stableScene.current.key,offs.cw,offs.ch);ctx.restore();
      regionColour.current?.hide();creativeSeam.current?.hide();if(regionSpatial.current?.shown)regionSpatial.current.shown.style.display='none';
    }else if (layout === FULL) {
      /* 滿版本身沒有遮罩區，但仍保留「圖案」層。圖案直接使用圖片側既有
         的同一支繪製器覆在底圖上，數量、位置、動畫、發光與其他排版一致；
         只是不再建立或顯示任何遮罩色塊。 */
      if (!patternBaseHit) { drawCentreImage(); snapPatternBase(); }
      drawObjects(belowObjs);
      drawImageSideHoles();
    } else if (layout === AROUND) {
      drawBackdrop();
      drawMaskLayer();
      drawCentreImage();
      drawObjects(belowObjs);
      if (belowObjs.length) drawMaskHolesOnTop();
      drawHolesOverImage();
      drawImageSideHoles();
    } else {
      /* below 的物件是「遮罩色塊之上、所有圖案之下」：
         先鋪底圖與遮罩色塊 → 畫物件 → 再把兩側的圖案補回最上層。
         物件如果畫在 drawMaskLayer 之前，會整個沉到遮罩色塊底下、
         在遮罩那一半完全看不見 —— 那是不對的。 */
      if (!patternBaseHit) { drawCentreImage(); debugSection('centre'); drawBackdrop(); debugSection('backdrop'); snapPatternBase(); }
      debugSection('photographs');
      drawMaskLayer();
      debugSection('mask-patterns');
      drawObjects(belowObjs);
      if (belowObjs.length) drawMaskHolesOnTop();
      drawImageSideHoles();
      debugSection('image-patterns');
    }

    debugSection('layers');
    if(prefixCacheable&&!cachedPrefix){
      drawObjects(prefixAbove);
      const prefix=backdropPrefix.current?.canvas||document.createElement('canvas');
      if(prefix.width!==targetCanvas.width)prefix.width=targetCanvas.width;if(prefix.height!==targetCanvas.height)prefix.height=targetCanvas.height;
      const g=get2dWide(prefix)!;g.setTransform(1,0,0,1,0,0);g.globalCompositeOperation='copy';g.drawImage(targetCanvas,0,0);g.globalCompositeOperation='source-over';
      backdropPrefix.current={key:prefixKey,canvas:prefix};
    }

    drawObjects(tilePrefix||aboveObjs.slice(prefixAbove.length));

    /* ── 歷史紀錄的縮圖，就在這一行拍 ────────────────────────────────
       這裡是「成品都畫完了、選取框還沒畫上去」的唯一一個時間點 ——
       在這裡拍，縮圖天生就是乾淨的，離開時不用為了抹掉選取框再重畫一次。

       為什麼要這樣做：返回鍵按下去要**立刻**退出，任何同步工作都不能留在
       那條路上。不要按下去才現拍（重畫一次 ＋ 編一張 JPEG ＋ 大圖再編一次），
       所以底圖愈大等愈久。現在畫面每畫一次就順手留一張，返回鍵那一下
       手上已經有圖了，一格都不用再算。
       0.4 秒才留一次，播影片時多出來的成本可以忽略（實測一次約 2 毫秒）。 */
    // 留一張整張成品給「預覽縮放手勢」用（見上面 pinchSnap）。只在重的場景、而且畫的是完整一頁
    // （沒有放大裁窗）的靜止畫面時才留：遮罩，以及無縫拼圖 —— 無縫每畫一格都要跑一次 GPU 合成再讀回，
    // 縮放手勢期間每一格重畫就是「開了無縫之後放大縮小很卡」。手放開後照新倍率畫清楚一次。
    const heavyForPinch=hasBackdrop||!!(photoRegion?.seamless&&photoRegion.photos.length>1);
    if(targetCanvas===canvasRef.current&&!previewCapture&&!windowed&&sceneIsStatic&&heavyForPinch&&!viewMovingNow&&targetCanvas.width>1){
      const snap=pinchSnapRef.current?.canvas||document.createElement('canvas');
      if(snap.width!==targetCanvas.width)snap.width=targetCanvas.width;if(snap.height!==targetCanvas.height)snap.height=targetCanvas.height;
      const sg=get2dWide(snap);
      if(sg){sg.setTransform(1,0,0,1,0,0);sg.globalCompositeOperation='copy';sg.drawImage(targetCanvas,0,0);sg.globalCompositeOperation='source-over';pinchSnapRef.current={key:liveSceneKey,canvas:snap};}
    }else if(!heavyForPinch&&pinchSnapRef.current&&targetCanvas===canvasRef.current){pinchSnapRef.current.canvas.width=pinchSnapRef.current.canvas.height=1;pinchSnapRef.current=null;}

    // 對齊輔助是場景上方有動畫的 SVG，虛線的相位在動時絕不能重畫原圖或羽化畫布

    /* 有造型的圖片仍沿著造型本身描框；一般矩形框與底圖虛線框改由畫布上方
       的獨立 SVG overlay 顯示。overlay 不受畫布裁切，因此靠著黑色遮罩或
       畫布邊緣時也不會被吃掉。這裡只留下不能用矩形取代的造型外框。 */
    if (isMain && !motionLockRef.current && selectedObj && !hideChromeRef.current && !objDragging && !objPinching
        && !objStretching && !tuningEdge && !animRef.current) {
      const o = objects.find(z => z.id === selectedObj);
      if (o && shapeSel === o.id && isImgShaped(o.imgShape)) {
        ctx.save();
        ctx.translate((o.x + o.w / 2) * s, (o.y + o.h / 2) * s);
        ctx.rotate((o.rot || 0) * Math.PI / 180);
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = (o.type === 'shape' ? (o.kind === 'line' ? 0.32 : 0.55) : o.sym ? 0.5 : 0.75) * uiPx;
        ctx.shadowColor = 'rgba(0, 0, 0, 0.22)';
        ctx.shadowBlur = 2 * uiPx;
        ctx.setLineDash([]);
        strokeImgShapeOutline(ctx, o, o.w * s, o.h * s, 2 * uiPx);
        ctx.restore();
      }
    }

    /* 動畫目標選到「圖案」時，每一顆圖案都短暫顯示同一種淡入淡出的虛線框。
       直接沿用正式選取框的兩側座標，遮罩／圖片並排或四周包圍時都不會跑位。 */
    const groupFlash = motionTargetFlashRef.current;
    const groupFlashProgress = groupFlash?.id === 'shape'
      ? (performance.now() - groupFlash.started) / groupFlash.duration : 2;
    if (isMain && !hideChromeRef.current && groupFlashProgress >= 0 && groupFlashProgress < 1) {
      ctx.save();
      ctx.globalAlpha = Math.sin(Math.PI * groupFlashProgress) * 0.92;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 0.9 * uiPx;
      ctx.shadowColor = 'rgba(0, 0, 0, 0.28)';
      ctx.shadowBlur = 3 * uiPx;
      ctx.setLineDash([4.8 * uiPx, 4.8 * uiPx]);
      const frameOne = (h: any, x: number, y: number,side:'image'|'mask') => {
        const A = hA(h);
        // 是否顯示看靜止時的作品；淡入淡出的動畫不會讓外框消失
        const restSize=getHoleSize(h)*s;
        const restBox=isTextHole(holeType)?(()=>{const b=glyphInk(holeType,holeGlyph(holeType,customText,h),restSize);return {x:-b.w/2,y:-b.h/2,w:b.w,h:b.h};})():patternPathBounds(holeType,restSize);
        const angle=(h.angle??holeAngle)*Math.PI/180,cs=Math.cos(angle),sn=Math.sin(angle);
        const ox=side==='image'?offs.ix:offs.mx,oy=side==='image'?offs.iy:offs.my;
        const corners=[[restBox.x,restBox.y],[restBox.x+restBox.w,restBox.y],[restBox.x,restBox.y+restBox.h],[restBox.x+restBox.w,restBox.y+restBox.h]].map(([px,py])=>({x:h.x*s+ox+px*cs-py*sn,y:h.y*s+oy+px*sn+py*cs}));
        const left=Math.min(...corners.map(p=>p.x)),right=Math.max(...corners.map(p=>p.x)),top=Math.min(...corners.map(p=>p.y)),bottom=Math.max(...corners.map(p=>p.y));
        const rw=side==='image'?iw:maskW,rh=side==='image'?ih:maskH;
        if(rw<=0||rh<=0||right<=ox||left>=ox+rw||bottom<=oy||top>=oy+rh)return;
        if(side==='mask'&&layout===AROUND&&left>=offs.ix&&right<=offs.ix+iw&&top>=offs.iy&&bottom<=offs.iy+ih)return;
        const sz = restSize * (A.k>.002?A.k:1);
        const currentAngle = (h.angle !== undefined ? h.angle : holeAngle) + A.rot;
        ctx.save();
        ctx.beginPath();
        if(side==='image')ctx.rect(offs.ix,offs.iy,iw,ih);
        else {ctx.rect(offs.mx,offs.my,maskW,maskH);if(layout===AROUND)ctx.rect(offs.ix,offs.iy,iw,ih);}
        ctx.clip(side==='mask'&&layout===AROUND?'evenodd':'nonzero');
        ctx.translate(x, y);
        ctx.rotate(currentAngle * Math.PI / 180);
        if (isTextHole(holeType)) {
          const ink = glyphInk(holeType, holeGlyph(holeType, customText, h), sz);
          ctx.strokeRect(-(ink.w + 16 * sgs) / 2, -(ink.h + 16 * sgs) / 2,
            ink.w + 16 * sgs, ink.h + 16 * sgs);
        } else {
          const box = patternPathBounds(holeType, sz), pad = 4 * uiPx;
          ctx.strokeRect(box.x-pad, box.y-pad, box.w+2*pad, box.h+2*pad);
        }
        ctx.restore();
      };
      holes.forEach(h => {
        const A = hA(h);
        const side = h.side || 'both';
        if (side === 'both' || side === 'image') frameOne(h, A.x * s + offs.ix, A.y * s + offs.iy,'image');
        if ((side === 'both' || side === 'mask') && (layout===AROUND || isHoleFullyInsideMask(h, s, maskW, maskH))) {
          frameOne(h, A.x * s + offs.mx, A.y * s + offs.my,'mask');
        }
      });
      ctx.restore();
    }

    /* 選取框只畫在螢幕上那張。畫布可能被畫得更細，所以尺寸與座標都要乘上 s，
       不然放大重畫之後虛線框會停在原本的小尺寸、對不上那個洞。

       條件不能多一個 interactionRef.current，也就是不能只在「手指還按著」時才畫。
       圖案改成要先點選才能操作之後，選中這件事是發生在**放開**的那一刻 ——
       那時候 interactionRef 已經清掉了，於是框子一放手就不見，
       等於根本看不到自己選了哪一顆。選取是一個會留著的狀態，框就該一直在。

       改用 animRef 擋掉動畫頁：那邊本來就鎖住所有互動，
       虛線框留在畫面上只會被錄進預覽裡。 */
    if (isMain && !motionLockRef.current && !hideChromeRef.current && selectedTarget && animRef.current) {
      const selectedHole = holes.find(hx => hx.id === selectedTarget);
      if (selectedHole) {
        const h = selectedHole;
        const A = hA(h);
        const sz = getHoleSize(h) * A.k * s;
        const currentAngle = (h.angle !== undefined ? h.angle : holeAngle) + A.rot;
        const hSide = !h.side || h.side === 'both' ? selectedPatternSide : h.side;

        ctx.save(); 
        ctx.strokeStyle = '#FFFFFF'; 
        // 與經典拼圖圖片選中框相同的 0.75px；虛線語意維持不變。
        ctx.lineWidth = 0.9 * uiPx;
        ctx.shadowColor = 'rgba(0, 0, 0, 0.28)';
        ctx.shadowBlur = 3 * uiPx;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
        ctx.setLineDash([4.8 * uiPx, 4.8 * uiPx]);

        // 左側選取框 (帶旋轉, 只有在 image 側時顯示)
        if (hSide === 'both' || hSide === 'image') {
          ctx.save();
          ctx.translate(A.x * s + offs.ix, A.y * s + offs.iy);
          ctx.rotate(currentAngle * Math.PI / 180);
          if (isTextHole(holeType)) {
            const renderStr = holeGlyph(holeType, customText, h);
            /* 框的大小跟著「看得見的那一塊」走。不能量 sans-serif 的
               前進寬度、高度直接拿字級 —— 跟真正畫出來的字對不起來，
               所以有些圖案框不到。 */
            const ink = glyphInk(holeType, renderStr, sz);
            const tw = ink.w + 16 * sgs, th = ink.h + 16 * sgs;
            ctx.strokeRect(-tw / 2, -th / 2, tw, th);
          } else {
            const box = patternPathBounds(holeType, sz), pad = 4 * uiPx;
            ctx.strokeRect(box.x-pad, box.y-pad, box.w+2*pad, box.h+2*pad);
          }
          ctx.restore();
        }

        // 右側選取框 (帶旋轉, 只有在 mask 側且完全在裡面時才顯示)
        if ((hSide === 'both' || hSide === 'mask') && isHoleFullyInsideMask(h, 1, maskW, maskH)) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(offs.mx, offs.my, maskW, maskH);
          ctx.clip();
          ctx.beginPath();
          ctx.rect(0, 0, offs.cw, offs.ch);
          ctx.rect(offs.ix, offs.iy, iw, ih);
          ctx.clip('evenodd');
          ctx.translate(A.x * s + offs.mx, A.y * s + offs.my);
          ctx.rotate(currentAngle * Math.PI / 180);
          if (isTextHole(holeType)) {
            const renderStr = holeGlyph(holeType, customText, h);
            /* 框的大小跟著「看得見的那一塊」走。不能量 sans-serif 的
               前進寬度、高度直接拿字級 —— 跟真正畫出來的字對不起來，
               所以有些圖案框不到。 */
            const ink = glyphInk(holeType, renderStr, sz);
            const tw = ink.w + 16 * sgs, th = ink.h + 16 * sgs;
            ctx.strokeRect(-tw / 2, -th / 2, tw, th);
          } else {
            const box = patternPathBounds(holeType, sz), pad = 4 * uiPx;
            ctx.strokeRect(box.x-pad, box.y-pad, box.w+2*pad, box.h+2*pad);
          }
          ctx.restore();
        }

        ctx.restore();
      }
    }
    
    ctx.restore();
    if(isMain) lastPatternPaintRef.current=canRetain?{identity:patternSceneIdentity,holes,scale:s}:null;
    debugSection('chrome');
    if(import.meta.env.DEV&&performance.now()-debugPaintStart>30)targetCanvas.dataset.slowPaintSections=JSON.stringify(debugSections);
    if(import.meta.env.DEV && isMain){
      targetCanvas.dataset.paintCount=String(Number(targetCanvas.dataset.paintCount || 0)+1);
      targetCanvas.dataset.paintMs=String(performance.now()-debugPaintStart);
      targetCanvas.dataset.dirtyRatio=String(dirtyPatternRect ? dirtyPatternRect.w*dirtyPatternRect.h/(tW*tH) : 1);
      targetCanvas.dataset.viewport=JSON.stringify(vp);
      targetCanvas.dataset.fullSize=JSON.stringify([tW,tH]);
    }
    if (!isMain) {
      bCanvas.width = 0; if (fCanvas !== bCanvas) fCanvas.width = 0; lmc.width = 0;
    }
    } finally { frameContext.restore(); }
    // 常駐的照片在遮罩和物件之前就已經畫進這個場景。最後的 CSS 縮放只要對一張 DOM 畫布套濾鏡
    if(targetCanvas===canvasRef.current)creativeSeam.current?.flush();
    /* editingTextId 一定要在這裡：正在畫布上打字的那一段字是「不畫」的
       （交給疊在上面的 textarea），可是這串相依沒有它的話，開始編輯與結束
       編輯都不會重畫 —— 開始時畫布上還留著上一版的字，跟輸入框疊成兩份；
       結束時畫布上那一份還是被跳過的，字就整個不見了。 */

}
