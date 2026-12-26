// 自動產生（scripts/gen-native-fx.mjs），來源：utils/glEffects.ts 的 FX_DEFS。不要手改。
import Foundation

enum ABAIFxShaders {
    struct Pass { let kernel: String; let dir: (Float, Float)?; let fromSource: Bool; let preserveOutput: Bool }
    struct Param { let id: String; let def: Double; let scale: Double }
    struct Effect { let id: String; let handlesAmount: Bool; let params: [Param]; let passes: [Pass] }
    /// 特效清單（順序＝套用順序，跟網頁一樣）
    static let effects: [Effect] = [
    .init(id: "fxLowfi", handlesAmount: false, params: [.init(id: "fxLowfiGrain", def: 50, scale: 1), .init(id: "fxLowfiFilter", def: 80, scale: 1), .init(id: "fxLowfiAberration", def: 50, scale: 1), .init(id: "fxLowfiContrast", def: 10, scale: 1), .init(id: "fxLowfiHalo", def: 50, scale: 1)],
          passes: [.init(kernel: "k_fxLowfi_0", dir: nil, fromSource: false, preserveOutput: false)]),
    .init(id: "fxExposureSpill", handlesAmount: true, params: [.init(id: "fxSpillRange", def: 20, scale: 1), .init(id: "fxSpillDiffusion", def: 50, scale: 0.02), .init(id: "fxSpillHue", def: 0, scale: 1)],
          passes: [.init(kernel: "k_fxExposureSpill_0", dir: nil, fromSource: true, preserveOutput: false),
                   .init(kernel: "k_fxExposureSpill_1", dir: (1, 0), fromSource: false, preserveOutput: false),
                   .init(kernel: "k_fxExposureSpill_2", dir: (0, 1), fromSource: false, preserveOutput: false),
                   .init(kernel: "k_fxExposureSpill_3", dir: (1, 0), fromSource: false, preserveOutput: false),
                   .init(kernel: "k_fxExposureSpill_4", dir: (0, 1), fromSource: false, preserveOutput: false),
                   .init(kernel: "k_fxExposureSpill_5", dir: (1, 0), fromSource: false, preserveOutput: false),
                   .init(kernel: "k_fxExposureSpill_6", dir: (0, 1), fromSource: false, preserveOutput: true),
                   .init(kernel: "k_fxExposureSpill_7", dir: nil, fromSource: true, preserveOutput: false),
                   .init(kernel: "k_fxExposureSpill_8", dir: (1, 0), fromSource: false, preserveOutput: false),
                   .init(kernel: "k_fxExposureSpill_9", dir: (0, 1), fromSource: false, preserveOutput: false),
                   .init(kernel: "k_fxExposureSpill_10", dir: (1, 0), fromSource: false, preserveOutput: false),
                   .init(kernel: "k_fxExposureSpill_11", dir: (0, 1), fromSource: false, preserveOutput: false),
                   .init(kernel: "k_fxExposureSpill_12", dir: (1, 0), fromSource: false, preserveOutput: false),
                   .init(kernel: "k_fxExposureSpill_13", dir: (0, 1), fromSource: false, preserveOutput: false),
                   .init(kernel: "k_fxExposureSpill_14", dir: nil, fromSource: false, preserveOutput: false)]),
    .init(id: "fxMotion", handlesAmount: false, params: [.init(id: "fxMotionAngle", def: 0, scale: 1), .init(id: "fxMotionLength", def: 20, scale: 1)],
          passes: [.init(kernel: "k_fxMotion_0", dir: nil, fromSource: false, preserveOutput: false)]),
    .init(id: "fxZoom", handlesAmount: false, params: [.init(id: "fxZoomStrength", def: 10, scale: 0.0035), .init(id: "fxZoomCx", def: 50, scale: 0.01), .init(id: "fxZoomCy", def: 50, scale: 0.01)],
          passes: [.init(kernel: "k_fxZoom_0", dir: nil, fromSource: false, preserveOutput: false)]),
    .init(id: "fxSpin", handlesAmount: false, params: [.init(id: "fxSpinAngle", def: 10, scale: 1), .init(id: "fxSpinCx", def: 50, scale: 0.01), .init(id: "fxSpinCy", def: 50, scale: 0.01)],
          passes: [.init(kernel: "k_fxSpin_0", dir: nil, fromSource: false, preserveOutput: false)]),
    .init(id: "fxAnamorphic", handlesAmount: false, params: [.init(id: "fxAnaThresh", def: 60, scale: 0.01), .init(id: "fxAnaLength", def: 150, scale: 1), .init(id: "fxAnaHue", def: 215, scale: 1)],
          passes: [.init(kernel: "k_fxAnamorphic_0", dir: nil, fromSource: false, preserveOutput: false),
                   .init(kernel: "k_fxAnamorphic_1", dir: nil, fromSource: false, preserveOutput: false),
                   .init(kernel: "k_fxAnamorphic_2", dir: nil, fromSource: false, preserveOutput: false)]),
    .init(id: "fxY2k", handlesAmount: false, params: [.init(id: "fxY2kThresh", def: 55, scale: 0.01), .init(id: "fxY2kHueA", def: 190, scale: 1), .init(id: "fxY2kHueB", def: 260, scale: 1)],
          passes: [.init(kernel: "k_fxY2k_0", dir: nil, fromSource: false, preserveOutput: false),
                   .init(kernel: "k_fxY2k_1", dir: (1, 0), fromSource: false, preserveOutput: false),
                   .init(kernel: "k_fxY2k_2", dir: (0, 1), fromSource: false, preserveOutput: false),
                   .init(kernel: "k_fxY2k_3", dir: nil, fromSource: false, preserveOutput: false)]),
    .init(id: "fxPearl", handlesAmount: false, params: [.init(id: "fxPearlFreq", def: 10, scale: 1), .init(id: "fxPearlPhase", def: 0, scale: 0.01745), .init(id: "fxPearlGate", def: 45, scale: 0.01), .init(id: "fxPearlSpatial", def: 2, scale: 1)],
          passes: [.init(kernel: "k_fxPearl_0", dir: nil, fromSource: false, preserveOutput: false)]),
    .init(id: "fxAberration", handlesAmount: false, params: [.init(id: "fxAbStrength", def: 6, scale: 1), .init(id: "fxAbFalloff", def: 2, scale: 1)],
          passes: [.init(kernel: "k_fxAberration_0", dir: nil, fromSource: false, preserveOutput: false)]),
    .init(id: "fxRgbShift", handlesAmount: false, params: [.init(id: "fxRgbAmount", def: 5, scale: 1), .init(id: "fxRgbAngle", def: 0, scale: 1)],
          passes: [.init(kernel: "k_fxRgbShift_0", dir: nil, fromSource: false, preserveOutput: false)]),
    .init(id: "fxMist", handlesAmount: false, params: [.init(id: "fxMistRange", def: 50, scale: 0.01), .init(id: "fxMistFeather", def: 55, scale: 0.01), .init(id: "fxMistWarm", def: 0, scale: 0.01)],
          passes: [.init(kernel: "k_fxMist_0", dir: nil, fromSource: false, preserveOutput: false)]),
    .init(id: "fxVignette", handlesAmount: false, params: [.init(id: "fxVigRange", def: 50, scale: 0.01), .init(id: "fxVigFeather", def: 60, scale: 0.01), .init(id: "fxVigShape", def: 0, scale: 0.01)],
          passes: [.init(kernel: "k_fxVignette_0", dir: nil, fromSource: false, preserveOutput: false)]),
    .init(id: "fxBlocks", handlesAmount: false, params: [.init(id: "fxBlocksSize", def: 15, scale: 1), .init(id: "fxBlocksDensity", def: 22, scale: 0.01), .init(id: "fxBlocksAmount", def: 9, scale: 0.01), .init(id: "fxBlocksColor", def: 40, scale: 0.01), .init(id: "fxBlocksSeed", def: 30, scale: 1)],
          passes: [.init(kernel: "k_fxBlocks_0", dir: nil, fromSource: false, preserveOutput: false)]),
    .init(id: "fxSlice", handlesAmount: false, params: [.init(id: "fxSliceCount", def: 40, scale: 1), .init(id: "fxSliceAmount", def: 6, scale: 0.01), .init(id: "fxSliceDensity", def: 35, scale: 0.01), .init(id: "fxSliceRgb", def: 15, scale: 0.01), .init(id: "fxSliceSeed", def: 40, scale: 1)],
          passes: [.init(kernel: "k_fxSlice_0", dir: nil, fromSource: false, preserveOutput: false)]),
    .init(id: "fxVhs", handlesAmount: false, params: [.init(id: "fxVhsChroma", def: 0, scale: 1), .init(id: "fxVhsShift", def: 0, scale: 1), .init(id: "fxVhsJitter", def: 35, scale: 0.01), .init(id: "fxVhsNoise", def: 0, scale: 0.01), .init(id: "fxVhsScan", def: 0, scale: 0.01), .init(id: "fxVhsSeed", def: 20, scale: 1)],
          passes: [.init(kernel: "k_fxVhs_0", dir: nil, fromSource: false, preserveOutput: false)]),
    .init(id: "fxCrt", handlesAmount: false, params: [.init(id: "fxCrtMask", def: 0, scale: 0.01), .init(id: "fxCrtScan", def: 50, scale: 0.01), .init(id: "fxCrtScanSize", def: 520, scale: 1), .init(id: "fxCrtGlow", def: 0, scale: 0.01), .init(id: "fxCrtVig", def: 0, scale: 0.01)],
          passes: [.init(kernel: "k_fxCrt_0", dir: nil, fromSource: false, preserveOutput: false)]),
    .init(id: "fxMosaic", handlesAmount: false, params: [.init(id: "fxMosaicBlocks", def: 50, scale: 1), .init(id: "fxMosaicShape", def: 0, scale: 0.01), .init(id: "fxMosaicGap", def: 0, scale: 0.01)],
          passes: [.init(kernel: "k_fxMosaic_0", dir: nil, fromSource: false, preserveOutput: false)]),
    .init(id: "fxGlass", handlesAmount: false, params: [.init(id: "fxGlassBlocks", def: 22, scale: 1), .init(id: "fxGlassRefract", def: 100, scale: 0.01), .init(id: "fxGlassBevel", def: 0, scale: 0.01), .init(id: "fxGlassRound", def: 0, scale: 0.01)],
          passes: [.init(kernel: "k_fxGlass_0", dir: nil, fromSource: false, preserveOutput: false)]),
    .init(id: "fxSharpen", handlesAmount: false, params: [.init(id: "fxSharpenSpread", def: 0, scale: 1)],
          passes: [.init(kernel: "k_fxSharpen_0", dir: nil, fromSource: false, preserveOutput: false)])
    ]
    static let notPorted: [String] = []
    /// FxU 裡每個欄位的位置（以 4 位元組為單位）
    static let uniformIndex: [String: Int] = ["uRes.x": 0, "uRes.y": 1, "uTexel.x": 2, "uTexel.y": 3, "uRefRes.x": 4, "uRefRes.y": 5, "uDir.x": 6, "uDir.y": 7, "uEffectAmount": 8, "uHighlightReady": 9, "uHighlightCut": 10, "uHighlightTie": 11, "uTime": 12, "uLowfiLutReady": 13, "uTileBottom": 14, "uTileHeight": 15, "fxLowfi": 16, "fxLowfiGrain": 17, "fxLowfiFilter": 18, "fxLowfiAberration": 19, "fxLowfiContrast": 20, "fxLowfiHalo": 21, "fxExposureSpill": 22, "fxSpillRange": 23, "fxSpillDiffusion": 24, "fxSpillHue": 25, "fxMotion": 26, "fxMotionAngle": 27, "fxMotionLength": 28, "fxZoom": 29, "fxZoomStrength": 30, "fxZoomCx": 31, "fxZoomCy": 32, "fxSpin": 33, "fxSpinAngle": 34, "fxSpinCx": 35, "fxSpinCy": 36, "fxAnamorphic": 37, "fxAnaThresh": 38, "fxAnaLength": 39, "fxAnaHue": 40, "fxY2k": 41, "fxY2kThresh": 42, "fxY2kHueA": 43, "fxY2kHueB": 44, "fxPearl": 45, "fxPearlFreq": 46, "fxPearlPhase": 47, "fxPearlGate": 48, "fxPearlSpatial": 49, "fxAberration": 50, "fxAbStrength": 51, "fxAbFalloff": 52, "fxRgbShift": 53, "fxRgbAmount": 54, "fxRgbAngle": 55, "fxMist": 56, "fxMistRange": 57, "fxMistFeather": 58, "fxMistWarm": 59, "fxVignette": 60, "fxVigRange": 61, "fxVigFeather": 62, "fxVigShape": 63, "fxBlocks": 64, "fxBlocksSize": 65, "fxBlocksDensity": 66, "fxBlocksAmount": 67, "fxBlocksColor": 68, "fxBlocksSeed": 69, "fxSlice": 70, "fxSliceCount": 71, "fxSliceAmount": 72, "fxSliceDensity": 73, "fxSliceRgb": 74, "fxSliceSeed": 75, "fxVhs": 76, "fxVhsChroma": 77, "fxVhsShift": 78, "fxVhsJitter": 79, "fxVhsNoise": 80, "fxVhsScan": 81, "fxVhsSeed": 82, "fxCrt": 83, "fxCrtMask": 84, "fxCrtScan": 85, "fxCrtScanSize": 86, "fxCrtGlow": 87, "fxCrtVig": 88, "fxMosaic": 89, "fxMosaicBlocks": 90, "fxMosaicShape": 91, "fxMosaicGap": 92, "fxGlass": 93, "fxGlassBlocks": 94, "fxGlassRefract": 95, "fxGlassBevel": 96, "fxGlassRound": 97, "fxSharpen": 98, "fxSharpenSpread": 99]
    static let uniformCount = 100
    static let source = #"""
#include <metal_stdlib>
/* 不准編譯器把「乘再加」合併成 FMA：雜湊（hash21…）對最後一位很敏感，合併後顆粒雜訊會跟網頁差一格 */
#pragma METAL fp contract(off)
using namespace metal;
struct FxU {
  float2 uRes; float2 uTexel; float2 uRefRes; float2 uDir;
  float uEffectAmount; float uHighlightReady; float uHighlightCut; float uHighlightTie; float uTime; float uLowfiLutReady; float uTileBottom; float uTileHeight;
  float fxLowfi; float fxLowfiGrain; float fxLowfiFilter; float fxLowfiAberration; float fxLowfiContrast; float fxLowfiHalo; float fxExposureSpill; float fxSpillRange; float fxSpillDiffusion; float fxSpillHue; float fxMotion; float fxMotionAngle; float fxMotionLength; float fxZoom; float fxZoomStrength; float fxZoomCx; float fxZoomCy; float fxSpin; float fxSpinAngle; float fxSpinCx; float fxSpinCy; float fxAnamorphic; float fxAnaThresh; float fxAnaLength; float fxAnaHue; float fxY2k; float fxY2kThresh; float fxY2kHueA; float fxY2kHueB; float fxPearl; float fxPearlFreq; float fxPearlPhase; float fxPearlGate; float fxPearlSpatial; float fxAberration; float fxAbStrength; float fxAbFalloff; float fxRgbShift; float fxRgbAmount; float fxRgbAngle; float fxMist; float fxMistRange; float fxMistFeather; float fxMistWarm; float fxVignette; float fxVigRange; float fxVigFeather; float fxVigShape; float fxBlocks; float fxBlocksSize; float fxBlocksDensity; float fxBlocksAmount; float fxBlocksColor; float fxBlocksSeed; float fxSlice; float fxSliceCount; float fxSliceAmount; float fxSliceDensity; float fxSliceRgb; float fxSliceSeed; float fxVhs; float fxVhsChroma; float fxVhsShift; float fxVhsJitter; float fxVhsNoise; float fxVhsScan; float fxVhsSeed; float fxCrt; float fxCrtMask; float fxCrtScan; float fxCrtScanSize; float fxCrtGlow; float fxCrtVig; float fxMosaic; float fxMosaicBlocks; float fxMosaicShape; float fxMosaicGap; float fxGlass; float fxGlassBlocks; float fxGlassRefract; float fxGlassBevel; float fxGlassRound; float fxSharpen; float fxSharpenSpread;
};
#define uEffectAmount U.uEffectAmount
#define uHighlightReady U.uHighlightReady
#define uHighlightCut U.uHighlightCut
#define uHighlightTie U.uHighlightTie
#define uTime U.uTime
#define uLowfiLutReady U.uLowfiLutReady
#define uTileBottom U.uTileBottom
#define uTileHeight U.uTileHeight
#define uRes U.uRes
#define uTexel U.uTexel
#define uRefRes U.uRefRes
#define uDir U.uDir
#define fxLowfi U.fxLowfi
#define fxLowfiGrain U.fxLowfiGrain
#define fxLowfiFilter U.fxLowfiFilter
#define fxLowfiAberration U.fxLowfiAberration
#define fxLowfiContrast U.fxLowfiContrast
#define fxLowfiHalo U.fxLowfiHalo
#define fxExposureSpill U.fxExposureSpill
#define fxSpillRange U.fxSpillRange
#define fxSpillDiffusion U.fxSpillDiffusion
#define fxSpillHue U.fxSpillHue
#define fxMotion U.fxMotion
#define fxMotionAngle U.fxMotionAngle
#define fxMotionLength U.fxMotionLength
#define fxZoom U.fxZoom
#define fxZoomStrength U.fxZoomStrength
#define fxZoomCx U.fxZoomCx
#define fxZoomCy U.fxZoomCy
#define fxSpin U.fxSpin
#define fxSpinAngle U.fxSpinAngle
#define fxSpinCx U.fxSpinCx
#define fxSpinCy U.fxSpinCy
#define fxAnamorphic U.fxAnamorphic
#define fxAnaThresh U.fxAnaThresh
#define fxAnaLength U.fxAnaLength
#define fxAnaHue U.fxAnaHue
#define fxY2k U.fxY2k
#define fxY2kThresh U.fxY2kThresh
#define fxY2kHueA U.fxY2kHueA
#define fxY2kHueB U.fxY2kHueB
#define fxPearl U.fxPearl
#define fxPearlFreq U.fxPearlFreq
#define fxPearlPhase U.fxPearlPhase
#define fxPearlGate U.fxPearlGate
#define fxPearlSpatial U.fxPearlSpatial
#define fxAberration U.fxAberration
#define fxAbStrength U.fxAbStrength
#define fxAbFalloff U.fxAbFalloff
#define fxRgbShift U.fxRgbShift
#define fxRgbAmount U.fxRgbAmount
#define fxRgbAngle U.fxRgbAngle
#define fxMist U.fxMist
#define fxMistRange U.fxMistRange
#define fxMistFeather U.fxMistFeather
#define fxMistWarm U.fxMistWarm
#define fxVignette U.fxVignette
#define fxVigRange U.fxVigRange
#define fxVigFeather U.fxVigFeather
#define fxVigShape U.fxVigShape
#define fxBlocks U.fxBlocks
#define fxBlocksSize U.fxBlocksSize
#define fxBlocksDensity U.fxBlocksDensity
#define fxBlocksAmount U.fxBlocksAmount
#define fxBlocksColor U.fxBlocksColor
#define fxBlocksSeed U.fxBlocksSeed
#define fxSlice U.fxSlice
#define fxSliceCount U.fxSliceCount
#define fxSliceAmount U.fxSliceAmount
#define fxSliceDensity U.fxSliceDensity
#define fxSliceRgb U.fxSliceRgb
#define fxSliceSeed U.fxSliceSeed
#define fxVhs U.fxVhs
#define fxVhsChroma U.fxVhsChroma
#define fxVhsShift U.fxVhsShift
#define fxVhsJitter U.fxVhsJitter
#define fxVhsNoise U.fxVhsNoise
#define fxVhsScan U.fxVhsScan
#define fxVhsSeed U.fxVhsSeed
#define fxCrt U.fxCrt
#define fxCrtMask U.fxCrtMask
#define fxCrtScan U.fxCrtScan
#define fxCrtScanSize U.fxCrtScanSize
#define fxCrtGlow U.fxCrtGlow
#define fxCrtVig U.fxCrtVig
#define fxMosaic U.fxMosaic
#define fxMosaicBlocks U.fxMosaicBlocks
#define fxMosaicShape U.fxMosaicShape
#define fxMosaicGap U.fxMosaicGap
#define fxGlass U.fxGlass
#define fxGlassBlocks U.fxGlassBlocks
#define fxGlassRefract U.fxGlassRefract
#define fxGlassBevel U.fxGlassBevel
#define fxGlassRound U.fxGlassRound
#define fxSharpen U.fxSharpen
#define fxSharpenSpread U.fxSharpenSpread
#define vec2 float2
#define vec3 float3
#define vec4 float4
#define ivec2 int2
#define ivec3 int3
#define bvec2 bool2
/* 網頁的頂點著色器（FX_VS）：一個蓋滿畫面的大三角形 (-1,-1) (3,-1) (-1,3)，vUv = aPos*.5+.5。
   y 翻過來畫（ANGLE 在 Metal 上畫 WebGL 的做法）：目標貼圖第 0 列＝畫面最下面，跟網頁同樣的列序與插值 */
struct VOut { float4 pos [[position]]; float2 vUv; };
vertex VOut fxVS(uint vid [[vertex_id]]) {
  float2 a = vid == 0 ? float2(-1., -1.) : vid == 1 ? float2(3., -1.) : float2(-1., 3.);
  VOut o; o.pos = float4(a.x, -a.y, 0., 1.); o.vUv = a * .5 + .5; return o; }
/* 跟網頁（iPhone 上 WebGL＝ANGLE 轉 Metal）同一套慣例：特效裡的貼圖都是「第 0 列＝畫面最下面」（WebGL 的列序），
   畫的時候用同一個大三角形、y 翻過來（見 fxVS），硬體算出來的 vUv 跟網頁一模一樣。所以讀貼圖直接用 uv，不必換算 */
#define texture2D(t, p) t.sample(smp, p)
/* 一律以全圖 UV 算效果；讀取條帶貼圖前才轉成區域座標。無條帶時沿用原本取樣。 */
static float4 windowSample(texture2d<float> tex, sampler smp, float2 uv, constant FxU& U) {
  if (uTileHeight > 0.0f) uv.y = (uv.y * uRes.y - uTileBottom) / uTileHeight;
  return tex.sample(smp, uv);
}
static float4 wrappedWindowSample(texture2d<float> tex, sampler smp, float2 uv, float globalY, constant FxU& U) {
  if (uTileHeight <= 0.0f) return tex.sample(smp, uv);
  float originalY = uv.y;
  uv.y -= floor(uv.y - globalY + .5f);
  // WebGL uses CLAMP_TO_EDGE after fract, not bilinear blending across the wrap.
  uv.y += clamp(originalY, .5f / uRes.y, 1.0f - .5f / uRes.y) - originalY;
  return windowSample(tex, smp, uv, U);
}
/* GLSL 的 mod：x − y·floor(x/y)（Metal 的 fmod 是往 0 截斷，負數時不同） */
static float gmod(float x, float y) { return x - y * floor(x / y); }
static float2 gmod(float2 x, float y) { return x - y * floor(x / y); }
static float3 gmod(float3 x, float y) { return x - y * floor(x / y); }
static float2 gmod(float2 x, float2 y) { return x - y * floor(x / y); }
static float3 gmod(float3 x, float3 y) { return x - y * floor(x / y); }
#define mod gmod
/* GLSL 內建、Metal 沒有的 */
static float radians(float d){ return d * 0.017453292519943295; }
static float degrees(float r){ return r * 57.29577951308232; }
static float luma(float3 c){ return dot(c, float3(0.2126, 0.7152, 0.0722)); }
/* GLSL 的 mat2(c, -s, s, c) 是按欄填：第一欄 (c, -s)、第二欄 (s, c) */
static float2x2 rot(float a){ float s = sin(a), c = cos(a); return float2x2(float2(c, -s), float2(s, c)); }
static float3 rgb2yiq(float3 c){ return float3(dot(c, float3(0.299, 0.587, 0.114)), dot(c, float3(0.596, -0.274, -0.322)), dot(c, float3(0.211, -0.523, 0.312))); }
static float3 yiq2rgb(float3 c){ return float3(c.x + 0.956 * c.y + 0.621 * c.z, c.x - 0.272 * c.y - 0.647 * c.z, c.x - 1.106 * c.y + 1.703 * c.z); }
static float hash11(float p){ p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
static float hash21(float2 p){ float3 p3 = fract(float3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
static float2 hash22(float2 p){ float3 p3 = fract(float3(p.xyx) * float3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
static float vnoise(float2 p){ float2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + float2(1.0, 0.0)), f.x), mix(hash21(i + float2(0.0, 1.0)), hash21(i + float2(1.0, 1.0)), f.x), f.y); }
static float fbm(float2 p){ float v = 0.0, a = 0.5; for(int i = 0; i < 5; i++){ v += a * vnoise(p); p *= 2.02; a *= 0.5; } return v; }
static float3 blendScreen(float3 b, float3 s){ return 1.0 - (1.0 - b) * (1.0 - s); }



static float3 lowfiLookupF(float3 c, constant FxU& U, texture2d<float> uLowfiLut, sampler smp){
 if(uLowfiLutReady<.5)return c;
 c=clamp(c,0.,1.);float b=c.b*63.;vec2 rg=c.rg*(127./1024.)+vec2(.5/1024.);
 vec2 lo=vec2(mod(floor(b),8.),floor(floor(b)/8.))/8.+rg;
 vec2 hi=vec2(mod(ceil(b),8.),floor(ceil(b)/8.))/8.+rg;
 return mix(texture2D(uLowfiLut,lo).rgb,texture2D(uLowfiLut,hi).rgb,fract(b));
}
#define lowfiLookup(c) lowfiLookupF(c, U, uLowfiLut, smp)
/* 低保真光暈遮罩（utils/lowfiHalo 的 GPU 路線）：800px 亮部 → 兩次（橫＋直）方框模糊，每次取整成 8 位元 */
fragment float4 lowfiSeed(VOut in [[stage_in]], texture2d<float> uTex [[texture(0)]], sampler smp [[sampler(0)]]) {
  float l = dot(texture2D(uTex, in.vUv).rgb, float3(.299, .587, .114)); float a = pow(max(0., (l - 160. / 255.) / (95. / 255.)), 1.5);
  return float4(0., 0., 0., floor(a * 255. + .5) / 255.); }
fragment float4 lowfiSeedStrip(VOut in [[stage_in]], texture2d<float> input [[texture(0)]],
                             sampler smp [[sampler(0)]], constant float2& rows [[buffer(0)]]) {
  float2 uv = float2(in.vUv.x, ((1.0f - in.vUv.y) * rows.x - rows.y) / float(input.get_height()));
  float l = dot(input.sample(smp, uv).rgb, float3(.299, .587, .114));
  float a = pow(max(0., (l - 160. / 255.) / (95. / 255.)), 1.5);
  return float4(0., 0., 0., floor(a * 255. + .5) / 255.); }
fragment float4 lowfiBlur(VOut in [[stage_in]], texture2d<float> uTex [[texture(0)]], sampler smp [[sampler(0)]], constant float4& sr [[buffer(0)]]) {
  float2 uStep = sr.xy; float uRadius = sr.z; float a = 0.;
  for (int i = -5; i <= 5; i++) { if (abs(float(i)) <= uRadius) a += texture2D(uTex, in.vUv + float(i) * uStep).a; }
  return float4(0., 0., 0., floor(a / (2. * uRadius + 1.) * 255. + .5) / 255.); }
#define WINDOW_SAMPLE(t, p) windowSample(t, smp, p, U)
#define TEXARGS texture2d<float> uTex, texture2d<float> uSrc, texture2d<float> uAux, texture2d<float> uHighlightSelection, texture2d<float> uLowfiLut, texture2d<float> uLowfiHalo, sampler smp
#define KERNEL(NAME, FN) fragment float4 NAME(VOut in [[stage_in]], texture2d<float> uTex [[texture(0)]], texture2d<float> uSrc [[texture(1)]], texture2d<float> uAux [[texture(2)]], \
  texture2d<float> uHighlightSelection [[texture(3)]], texture2d<float> uLowfiLut [[texture(5)]], texture2d<float> uLowfiHalo [[texture(6)]], \
  sampler smp [[sampler(0)]], constant FxU& U [[buffer(0)]]) { return FN(in.vUv, in.pos.xy, U, uTex, uSrc, uAux, uHighlightSelection, uLowfiLut, uLowfiHalo, smp); }
fragment float4 fxCopy(VOut in [[stage_in]], texture2d<float> uTex [[texture(0)]], sampler smp [[sampler(0)]]) { return float4(uTex.sample(smp, in.vUv).rgb, 1.0); }
fragment float4 fxBlend(VOut in [[stage_in]], texture2d<float> uTex [[texture(0)]], texture2d<float> uSrc [[texture(1)]], sampler smp [[sampler(0)]], constant float& amount [[buffer(0)]]) {
  return float4(mix(uSrc.sample(smp, in.vUv).rgb, uTex.sample(smp, in.vUv).rgb, amount), 1.0); }
/* 進出特效時把列序翻過來（一般貼圖第 0 列在上 ⇄ 網頁列序第 0 列在下） */
kernel void flipRows(texture2d<float, access::read> src [[texture(0)]], texture2d<float, access::write> dst [[texture(4)]], uint2 gid [[thread_position_in_grid]]) {
  if (gid.x >= dst.get_width() || gid.y >= dst.get_height()) return;
  dst.write(float4(src.read(uint2(gid.x, src.get_height() - 1 - gid.y)).rgb, 1.0), gid); }

static float4 fx_fxLowfi_0(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {

      vec2 delta=uv-.5;float rad=dot(delta,delta);vec2 shift=delta*fxLowfiAberration*.00008*(.15+rad*3.);
      vec3 c=vec3(WINDOW_SAMPLE(uTex,uv+shift).r,WINDOW_SAMPLE(uTex,uv).g,WINDOW_SAMPLE(uTex,uv-shift).b);
      float l=luma(WINDOW_SAMPLE(uTex,uv).rgb);vec2 cell=floor(uv*vec2(1200.,1200.*uRes.y/uRes.x)/1.75);
      float mono=hash21(cell+731.)-.5;vec3 noise=vec3(hash21(cell+1949.),hash21(cell+2896.),hash21(cell+3843.))-.5;
      c=mix(c,lowfiLookup(c),fxLowfiFilter/100.);
      c=((c-.5)*(1.+fxLowfiContrast*.004)+.5)*exp2(0.08);
      c+=fxLowfiGrain*1.6*(.55+.45*(1.-l))*(mono*.55+noise*.85)/255.;
      // Fixed legacy halation: diffusion 10, range 100, hue 254.
      float alpha=texture2D(uLowfiHalo,uv).a;
      float darkMask=max(0.,1.-dot(WINDOW_SAMPLE(uTex,uv).rgb,vec3(.299,.587,.114)));
      float halo=min(1.,alpha*darkMask*(fxLowfiHalo/50.*3.));
      if(alpha>.005&&halo>.001){
        vec3 tint=vec3(51.,18.,161.)/255.; // Same rounded HSL(254°, 80%, 35%) as halation.
        c=blendScreen(c,floor(tint*255.*halo+.5)/255.);
      }
      return vec4(clamp(c,0.,1.),1.);
}
KERNEL(k_fxLowfi_0, fx_fxLowfi_0)

static float4 fx_fxExposureSpill_0(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {
vec3 c=WINDOW_SAMPLE(uTex,uv).rgb;float m=clamp((dot(c,vec3(1./3.))-.55)/.45,0.,1.);if(uHighlightReady>.5){vec2 selection=uHighlightReady>1.5?texture2D(uHighlightSelection,vec2(.5)).rg:vec2(uHighlightCut,uHighlightTie);float bin=floor(dot(c,vec3(.299,.587,.114))*255.+.5);m=bin>selection.x?1.:bin==selection.x?selection.y:0.;}else{m*=m;}return vec4(c*m,1.);
}
KERNEL(k_fxExposureSpill_0, fx_fxExposureSpill_0)

static float4 fx_fxExposureSpill_1(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {
vec3 sum=vec3(0.);for(int i=-18;i<=18;i++){sum+=WINDOW_SAMPLE(uTex,uv+uDir*float(i)*fxSpillDiffusion/400.).rgb;}return vec4(sum/37.,1.);
}
KERNEL(k_fxExposureSpill_1, fx_fxExposureSpill_1)

static float4 fx_fxExposureSpill_2(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {
vec3 sum=vec3(0.);for(int i=-18;i<=18;i++){sum+=WINDOW_SAMPLE(uTex,uv+uDir*float(i)*fxSpillDiffusion/400.).rgb;}return vec4(sum/37.,1.);
}
KERNEL(k_fxExposureSpill_2, fx_fxExposureSpill_2)

static float4 fx_fxExposureSpill_3(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {
vec3 sum=vec3(0.);for(int i=-18;i<=18;i++){sum+=WINDOW_SAMPLE(uTex,uv+uDir*float(i)*fxSpillDiffusion/400.).rgb;}return vec4(sum/37.,1.);
}
KERNEL(k_fxExposureSpill_3, fx_fxExposureSpill_3)

static float4 fx_fxExposureSpill_4(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {
vec3 sum=vec3(0.);for(int i=-18;i<=18;i++){sum+=WINDOW_SAMPLE(uTex,uv+uDir*float(i)*fxSpillDiffusion/400.).rgb;}return vec4(sum/37.,1.);
}
KERNEL(k_fxExposureSpill_4, fx_fxExposureSpill_4)

static float4 fx_fxExposureSpill_5(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {
vec3 sum=vec3(0.);for(int i=-18;i<=18;i++){sum+=WINDOW_SAMPLE(uTex,uv+uDir*float(i)*fxSpillDiffusion/400.).rgb;}return vec4(sum/37.,1.);
}
KERNEL(k_fxExposureSpill_5, fx_fxExposureSpill_5)

static float4 fx_fxExposureSpill_6(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {
vec3 sum=vec3(0.);for(int i=-18;i<=18;i++){sum+=WINDOW_SAMPLE(uTex,uv+uDir*float(i)*fxSpillDiffusion/400.).rgb;}return vec4(sum/37.,1.);
}
KERNEL(k_fxExposureSpill_6, fx_fxExposureSpill_6)

static float4 fx_fxExposureSpill_7(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {
vec3 c=WINDOW_SAMPLE(uTex,uv).rgb;float m=clamp((dot(c,vec3(1./3.))-.55)/.45,0.,1.);if(uHighlightReady>.5){vec2 selection=uHighlightReady>1.5?texture2D(uHighlightSelection,vec2(.5)).rg:vec2(uHighlightCut,uHighlightTie);float bin=floor(dot(c,vec3(.299,.587,.114))*255.+.5);m=bin>selection.x?1.:bin==selection.x?selection.y:0.;}else{m*=m;}return vec4(c*m,1.);
}
KERNEL(k_fxExposureSpill_7, fx_fxExposureSpill_7)

static float4 fx_fxExposureSpill_8(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {
vec3 sum=vec3(0.);for(int i=-5;i<=5;i++){sum+=WINDOW_SAMPLE(uTex,uv+uDir*float(i)*fxSpillDiffusion/400.).rgb;}return vec4(sum/11.,1.);
}
KERNEL(k_fxExposureSpill_8, fx_fxExposureSpill_8)

static float4 fx_fxExposureSpill_9(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {
vec3 sum=vec3(0.);for(int i=-5;i<=5;i++){sum+=WINDOW_SAMPLE(uTex,uv+uDir*float(i)*fxSpillDiffusion/400.).rgb;}return vec4(sum/11.,1.);
}
KERNEL(k_fxExposureSpill_9, fx_fxExposureSpill_9)

static float4 fx_fxExposureSpill_10(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {
vec3 sum=vec3(0.);for(int i=-5;i<=5;i++){sum+=WINDOW_SAMPLE(uTex,uv+uDir*float(i)*fxSpillDiffusion/400.).rgb;}return vec4(sum/11.,1.);
}
KERNEL(k_fxExposureSpill_10, fx_fxExposureSpill_10)

static float4 fx_fxExposureSpill_11(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {
vec3 sum=vec3(0.);for(int i=-5;i<=5;i++){sum+=WINDOW_SAMPLE(uTex,uv+uDir*float(i)*fxSpillDiffusion/400.).rgb;}return vec4(sum/11.,1.);
}
KERNEL(k_fxExposureSpill_11, fx_fxExposureSpill_11)

static float4 fx_fxExposureSpill_12(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {
vec3 sum=vec3(0.);for(int i=-5;i<=5;i++){sum+=WINDOW_SAMPLE(uTex,uv+uDir*float(i)*fxSpillDiffusion/400.).rgb;}return vec4(sum/11.,1.);
}
KERNEL(k_fxExposureSpill_12, fx_fxExposureSpill_12)

static float4 fx_fxExposureSpill_13(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {
vec3 sum=vec3(0.);for(int i=-5;i<=5;i++){sum+=WINDOW_SAMPLE(uTex,uv+uDir*float(i)*fxSpillDiffusion/400.).rgb;}return vec4(sum/11.,1.);
}
KERNEL(k_fxExposureSpill_13, fx_fxExposureSpill_13)

static float4 fx_fxExposureSpill_14(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {

      // Zero is neutral, matching the original soft-light hue control.
      vec3 tint=fxSpillHue<.5?vec3(1.):.5+.5*cos(6.2831853*(fxSpillHue/100.+vec3(0.,.6666667,.3333333)));
      vec3 c=blendScreen(WINDOW_SAMPLE(uSrc,uv).rgb,WINDOW_SAMPLE(uAux,uv).rgb*tint*uEffectAmount*.9);
      for(int i=-12;i<=12;i++){c=blendScreen(c,WINDOW_SAMPLE(uTex,uv+vec2(0.,float(i)*3./1200.)).rgb*tint*uEffectAmount*.05);}
      return vec4(c,1.);
}
KERNEL(k_fxExposureSpill_14, fx_fxExposureSpill_14)

static float4 fx_fxMotion_0(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {

  const int K = 20;
  vec2 d = vec2(cos(radians(fxMotionAngle)), sin(radians(fxMotionAngle))) * uTexel * fxMotionLength;
  vec3 s = vec3(0.0);
  for(int i = -K; i <= K; i++){ s += WINDOW_SAMPLE(uTex, uv + d * (float(i)/float(K))).rgb; }
  return vec4(s / float(2*K+1), 1.0);
}
KERNEL(k_fxMotion_0, fx_fxMotion_0)

static float4 fx_fxZoom_0(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {

  const int K = 28;
  vec2 c = vec2(fxZoomCx, fxZoomCy);
  vec2 d = (c - uv) * fxZoomStrength;
  vec3 s = vec3(0.0); float w = 0.0;
  for(int i = 0; i < K; i++){
    float t = float(i) / float(K-1);
    float wi = 1.0 - t * 0.5;
    s += WINDOW_SAMPLE(uTex, uv + d * t).rgb * wi;
    w += wi;
  }
  return vec4(s / w, 1.0);
}
KERNEL(k_fxZoom_0, fx_fxZoom_0)

static float4 fx_fxSpin_0(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {

  const int K = 24;
  vec2 c  = vec2(fxSpinCx, fxSpinCy);
  vec2 ar = vec2(uRes.x / uRes.y, 1.0);
  vec2 p  = (uv - c) * ar;
  vec3 s = vec3(0.0);
  for(int i = 0; i < K; i++){
    float a = radians(fxSpinAngle) * (float(i)/float(K-1) - 0.5);
    s += WINDOW_SAMPLE(uTex, c + (rot(a) * p) / ar).rgb;
  }
  return vec4(s / float(K), 1.0);
}
KERNEL(k_fxSpin_0, fx_fxSpin_0)

static float4 fx_fxAnamorphic_0(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {

  vec3 c = WINDOW_SAMPLE(uTex, uv).rgb;
  return vec4(c * smoothstep(fxAnaThresh, fxAnaThresh + 0.18, luma(c)), 1.0);
}
KERNEL(k_fxAnamorphic_0, fx_fxAnamorphic_0)

static float4 fx_fxAnamorphic_1(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {

  const int K = 40;
  vec3 s = vec3(0.0); float w = 0.0;
  for(int i = -K; i <= K; i++){
    float fi = float(i) / float(K);
    float g = exp(-abs(fi) * 3.0);
    s += WINDOW_SAMPLE(uTex, uv + vec2(fi * fxAnaLength * uTexel.x, 0.0)).rgb * g;
    w += g;
  }
  return vec4(s / w, 1.0);
}
KERNEL(k_fxAnamorphic_1, fx_fxAnamorphic_1)

static float4 fx_fxAnamorphic_2(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {

  float h = fxAnaHue / 360.0;
  vec3 tint = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
  vec3 base = WINDOW_SAMPLE(uSrc, uv).rgb;
  return vec4(base + WINDOW_SAMPLE(uTex, uv).rgb * tint, 1.0);
}
KERNEL(k_fxAnamorphic_2, fx_fxAnamorphic_2)

static float4 fx_fxY2k_0(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {

  vec3 c = WINDOW_SAMPLE(uTex, uv).rgb;
  return vec4(c * smoothstep(fxY2kThresh, fxY2kThresh + 0.22, luma(c)), 1.0);
}
KERNEL(k_fxY2k_0, fx_fxY2k_0)

static float4 fx_fxY2k_1(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {

  const int K = 14;
  float sigma = 36.0 * 0.5;
  vec3 acc = vec3(0.0); float tw = 0.0;
  for(int i = -K; i <= K; i++){
    float fi = float(i);
    float w = exp(-(fi * fi) / (2.0 * sigma * sigma));
    acc += WINDOW_SAMPLE(uTex, uv + uDir * uTexel * fi * (36.0 / float(K))).rgb * w;
    tw += w;
  }
  return vec4(acc / tw, 1.0);
}
KERNEL(k_fxY2k_1, fx_fxY2k_1)

static float4 fx_fxY2k_2(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {

  const int K = 14;
  float sigma = 36.0 * 0.5;
  vec3 acc = vec3(0.0); float tw = 0.0;
  for(int i = -K; i <= K; i++){
    float fi = float(i);
    float w = exp(-(fi * fi) / (2.0 * sigma * sigma));
    acc += WINDOW_SAMPLE(uTex, uv + uDir * uTexel * fi * (36.0 / float(K))).rgb * w;
    tw += w;
  }
  return vec4(acc / tw, 1.0);
}
KERNEL(k_fxY2k_2, fx_fxY2k_2)

static float4 fx_fxY2k_3(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {

  vec3 base = WINDOW_SAMPLE(uSrc, uv).rgb;
  vec3 glow = WINDOW_SAMPLE(uTex, uv).rgb;
  float ha = fxY2kHueA / 360.0;
  float hb = fxY2kHueB / 360.0;
  // 色相 → RGB（飽和度 0.52、亮度 1.0，跟原本的 #7be7ff / #ff7be0 同一個調子）
  vec3 ca = mix(vec3(1.0), clamp(abs(mod(ha * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0), 0.52);
  vec3 cb = mix(vec3(1.0), clamp(abs(mod(hb * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0), 0.52);
  // 依畫面位置在兩色之間漸變，做出雙色霓虹
  vec3 tint = mix(ca, cb, smoothstep(0.2, 0.8, uv.x * 0.6 + uv.y * 0.4));
  vec3 c = blendScreen(base, glow * tint);
  c = mix(vec3(luma(c)), c, 1.25);
  return vec4(clamp(c, 0.0, 1.0), 1.0);
}
KERNEL(k_fxY2k_3, fx_fxY2k_3)

static float4 fx_fxPearl_0(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {

  vec3 c = WINDOW_SAMPLE(uTex, uv).rgb;
  float l = luma(c);
  float t = l * fxPearlFreq + (uv.x + uv.y) * fxPearlSpatial + fxPearlPhase;
  vec3 iri = 0.5 + 0.5 * cos(vec3(t, t + 2.094, t + 4.189));
  float gate = smoothstep(fxPearlGate, fxPearlGate + 0.3, l);
  return vec4(clamp(blendScreen(c, iri * gate * 0.5), 0.0, 1.0), 1.0);
}
KERNEL(k_fxPearl_0, fx_fxPearl_0)

static float4 fx_fxAberration_0(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {

  const int N = 8;
  vec2 d = uv - 0.5;
  float k = fxAbStrength * 0.012 * pow(length(d), fxAbFalloff);
  vec3 sum = vec3(0.0), wsum = vec3(0.0);
  for(int i = 0; i < N; i++){
    float t = float(i) / float(N - 1);
    vec3 w = vec3(exp(-pow(t * 2.2, 2.0)),
                  exp(-pow((t - 0.5) * 2.2, 2.0)),
                  exp(-pow((t - 1.0) * 2.2, 2.0)));
    sum  += WINDOW_SAMPLE(uTex, uv - d * k * (t - 0.5) * 2.0).rgb * w;
    wsum += w;
  }
  return vec4(clamp(sum / max(wsum, 1e-4), 0.0, 1.0), 1.0);
}
KERNEL(k_fxAberration_0, fx_fxAberration_0)

static float4 fx_fxRgbShift_0(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {

  vec2 o = vec2(cos(radians(fxRgbAngle)), sin(radians(fxRgbAngle))) * fxRgbAmount * uTexel;
  return vec4(WINDOW_SAMPLE(uTex, uv + o).r,
              WINDOW_SAMPLE(uTex, uv).g,
              WINDOW_SAMPLE(uTex, uv - o).b, 1.0);
}
KERNEL(k_fxRgbShift_0, fx_fxRgbShift_0)

static float4 fx_fxMist_0(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {

  vec3 c = WINDOW_SAMPLE(uTex, uv).rgb;
  float r = length((uv - 0.5) * vec2(uRes.x / uRes.y, 1.0)) * 1.42;
  float inner = fxMistRange;
  float outer = inner + max(fxMistFeather, 0.02);
  float m = smoothstep(inner, outer, r);
  vec3 mist = vec3(1.0) + vec3(0.06, 0.0, -0.06) * fxMistWarm;
  return vec4(clamp(mix(c, blendScreen(c, mist), m), 0.0, 1.0), 1.0);
}
KERNEL(k_fxMist_0, fx_fxMist_0)

static float4 fx_fxVignette_0(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {

  vec3 c = WINDOW_SAMPLE(uTex, uv).rgb;
  vec2 d = (uv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
  // 形狀 0 = 圓形（歐氏距離）、100 = 方形（切比雪夫距離）
  float r = mix(length(d), max(abs(d.x), abs(d.y)), fxVigShape) * 1.42;
  float m = smoothstep(fxVigRange, fxVigRange + max(fxVigFeather, 0.02), r);
  return vec4(c * (1.0 - m), 1.0);
}
KERNEL(k_fxVignette_0, fx_fxVignette_0)

static float4 fx_fxBlocks_0(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {

  float t = floor(fxBlocksSeed);
  vec2 grid = vec2(fxBlocksSize, fxBlocksSize * uRes.y / uRes.x);
  vec2 cell = floor(uv * grid);
  float broken = step(1.0 - fxBlocksDensity, hash21(cell + t * 1.37));
  vec2 off = (hash22(cell + t * 3.11) - 0.5) * fxBlocksAmount * broken;
  off.y *= 0.35;
  vec3 c = wrappedWindowSample(uTex, smp, fract(uv + off), uv.y, U).rgb;
  float ce = step(1.0 - fxBlocksColor * fxBlocksDensity, hash21(cell + t * 7.7));
  c = mix(c, c.gbr, ce);
  c = mix(c, 1.0 - c, step(0.985, hash21(cell + t * 5.3)) * fxBlocksColor);
  return vec4(c, 1.0);
}
KERNEL(k_fxBlocks_0, fx_fxBlocks_0)

static float4 fx_fxSlice_0(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {

  float t = floor(fxSliceSeed);
  float row = floor(uv.y * fxSliceCount);
  float on = step(1.0 - fxSliceDensity, hash21(vec2(row, t)));
  float sh = (hash21(vec2(row * 2.3, t)) - 0.5) * fxSliceAmount * on;
  vec2 p = vec2(fract(uv.x + sh), uv.y);
  float d = sh * fxSliceRgb;
  return vec4(WINDOW_SAMPLE(uTex, vec2(fract(p.x + d), p.y)).r,
              WINDOW_SAMPLE(uTex, p).g,
              WINDOW_SAMPLE(uTex, vec2(fract(p.x - d), p.y)).b, 1.0);
}
KERNEL(k_fxSlice_0, fx_fxSlice_0)

static float4 fx_fxVhs_0(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {

  float t = fxVhsSeed;
  float band  = floor(uv.y * 90.0);
  float trig  = step(0.86, hash21(vec2(band * 1.7, floor(t * 0.6))));
  float jit   = (hash21(vec2(band, floor(t * 2.0))) - 0.5) * trig * fxVhsJitter * 0.08;
  float wob   = sin(uv.y * 11.0 + t * 0.2) * 0.0016;
  vec2 p = uv + vec2(jit + wob, 0.0);
  vec3 y = rgb2yiq(WINDOW_SAMPLE(uTex, p).rgb);
  vec2 cs = vec2(uTexel.x * fxVhsChroma, 0.0);
  vec3 ca = rgb2yiq(WINDOW_SAMPLE(uTex, p - cs * 2.0 + vec2(uTexel.x * fxVhsShift, 0.0)).rgb);
  vec3 cb = rgb2yiq(WINDOW_SAMPLE(uTex, p).rgb);
  vec3 cc = rgb2yiq(WINDOW_SAMPLE(uTex, p + cs * 2.0 - vec2(uTexel.x * fxVhsShift, 0.0)).rgb);
  vec3 c = yiq2rgb(vec3(y.x, (ca.y + cb.y + cc.y) / 3.0, (ca.z + cb.z + cc.z) / 3.0));
  float n = hash21((float2(pixel.x, pixel.y + uTileBottom) / uRes) * uRefRes * 0.7 + t * 9.1);
  float bandNoise = step(0.92, hash21(vec2(band * 0.3, floor(t * 0.3))));
  c += (n - 0.5) * fxVhsNoise * (0.35 + bandNoise * 1.4);
  c *= 1.0 - fxVhsScan * 0.35 * (0.5 + 0.5 * sin(uv.y * uRefRes.y * 3.14159));
  return vec4(clamp(c, 0.0, 1.0), 1.0);
}
KERNEL(k_fxVhs_0, fx_fxVhs_0)

static float4 fx_fxCrt_0(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {

  /* 不做曲面變形：不把 uv 往外拱成球面、再用 inside 把拱出畫面的部分切黑。
     曲率就算設 0，uv → cc → p 這一趟浮點來回也會讓最邊緣那一排落在 0/1 之外，
     於是邊上就多出一圈黑，看起來就是「畫面被拱成曲面」。整段拿掉，p 直接就是 uv。 */
  vec2 p = uv;
  vec3 c = WINDOW_SAMPLE(uTex, p).rgb;
  vec3 g = (WINDOW_SAMPLE(uTex, clamp(p + vec2(uTexel.x * 2.0, 0.0), 0.0, 1.0)).rgb
          + WINDOW_SAMPLE(uTex, clamp(p - vec2(uTexel.x * 2.0, 0.0), 0.0, 1.0)).rgb) * 0.5;
  c = mix(c, max(c, g), fxCrtGlow);
  float sub = mod(floor(p.x * uRefRes.x), 3.0);
  vec3 mask = vec3(sub < 0.5 ? 1.0 : 0.45, (sub > 0.5 && sub < 1.5) ? 1.0 : 0.45, sub > 1.5 ? 1.0 : 0.45);
  c *= mix(vec3(1.0), mask * 1.35, fxCrtMask);
  c *= 1.0 - fxCrtScan * 0.5 * (0.5 + 0.5 * sin(p.y * fxCrtScanSize * 3.14159));
  float r = length((p - 0.5) * vec2(uRes.x / uRes.y, 1.0));
  c *= 1.0 - smoothstep(0.3, 0.95, r) * fxCrtVig;
  return vec4(clamp(c, 0.0, 1.0), 1.0);
}
KERNEL(k_fxCrt_0, fx_fxCrt_0)

static float4 fx_fxMosaic_0(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {

  float n = floor(fxMosaicBlocks + 0.5);
  vec2 grid = n * vec2(1.0, uRes.y / uRes.x);
  vec2 cell = floor(uv * grid);
  vec2 f = fract(uv * grid) - 0.5;
  vec3 c = WINDOW_SAMPLE(uTex, (cell + 0.5) / grid).rgb;
  float m = mix(step(max(abs(f.x), abs(f.y)), 0.5 - fxMosaicGap * 0.5),
                1.0 - smoothstep(0.42 - fxMosaicGap * 0.4, 0.5 - fxMosaicGap * 0.4, length(f)), fxMosaicShape);
  return vec4(c * m, 1.0);
}
KERNEL(k_fxMosaic_0, fx_fxMosaic_0)

static float4 fx_fxGlass_0(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {

  vec2 grid = vec2(fxGlassBlocks, floor(fxGlassBlocks * uRes.y / uRes.x));
  vec2 f = fract(uv * grid) - 0.5;
  vec2 n = f * mix(2.0, smoothstep(0.0, 0.5, length(f)) / max(length(f), 1e-3) * 0.7, fxGlassRound);
  vec2 p = uv - n * fxGlassRefract * 0.06;
  vec3 c = WINDOW_SAMPLE(uTex, clamp(p, 0.0, 1.0)).rgb;
  c += smoothstep(0.34, 0.5, max(abs(f.x), abs(f.y))) * fxGlassBevel * 0.35;
  return vec4(clamp(c, 0.0, 1.0), 1.0);
}
KERNEL(k_fxGlass_0, fx_fxGlass_0)

static float4 fx_fxSharpen_0(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {

  if (fxSharpenSpread <= 0.0) {
    vec3 s = WINDOW_SAMPLE(uTex, uv).rgb;
    float l = luma(s), sum = 0.0, all = 0.0, lo = l, hi = l;
    vec2 d = vec2(1.0, 0.0);
    for (int i = 0; i < 24; i++) {
      d = vec2(-0.73736888 * d.x - 0.67549029 * d.y, 0.67549029 * d.x - 0.73736888 * d.y);
      float r = 1.6 * sqrt((float(i) + 0.5) / 24.0);
      float v = luma(WINDOW_SAMPLE(uTex, uv + d * r * uTexel).rgb), w = exp(-r * r / 1.125);
      sum += v * w; all += w; lo = min(lo, v); hi = max(hi, v);
    }
    float k = l - sum / all, q = k * k, room = (hi - lo) * 0.6;
    float y = clamp(l + 4.5 * k * q / (q + 0.000144), lo - room, hi + room);
    return vec4(clamp(s + (y - l), 0.0, 1.0), 1.0);
  }
  vec2 t = uTexel * fxSharpenSpread;
  vec3 c = WINDOW_SAMPLE(uTex, uv).rgb;
  vec3 n = WINDOW_SAMPLE(uTex, uv + vec2( t.x, 0.0)).rgb
         + WINDOW_SAMPLE(uTex, uv + vec2(-t.x, 0.0)).rgb
         + WINDOW_SAMPLE(uTex, uv + vec2(0.0,  t.y)).rgb
         + WINDOW_SAMPLE(uTex, uv + vec2(0.0, -t.y)).rgb;
  return vec4(clamp(c * 5.0 - n, 0.0, 1.0), 1.0);
}
KERNEL(k_fxSharpen_0, fx_fxSharpen_0)

"""#
}
