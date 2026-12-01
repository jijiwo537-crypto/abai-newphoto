/* 產生 ios/App/App/ABAIFxShaders.swift：把網頁特效（utils/glEffects.ts 的 FX_DEFS）轉成 Metal。
   特效只有一份來源 —— 改了 glEffects.ts 就重跑這支（CI 會檢查產生的檔案有沒有過期）。
   轉譯方式：每個 pass 的 GLSL 內容一字不改，靠前置處理器巨集（型別、uniform、貼圖讀取）與幾支跟 GLSL 同義的小函式（mod、atan…）。
   用法：node scripts/gen-native-fx.mjs [--check] */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = path.join(root, '.qa-tmp', 'fxbundle.mjs');
fs.mkdirSync(path.dirname(tmp), { recursive: true });
const entry = path.join(root, '.qa-tmp', 'fxentry.ts');
fs.writeFileSync(entry, "export * from '../utils/glEffects';\nexport { LOWFI_LUT_GLSL } from '../utils/lowfiLut';\n");
execFileSync(path.join(root, 'node_modules/.bin/esbuild'), [entry, '--bundle', '--format=esm', '--platform=browser',
  `--outfile=${tmp}`, '--define:import.meta.env.DEV=false', '--loader:.jpg=empty', '--log-level=error']);
const m = await import(pathToFileURL(tmp).href + '?t=' + Date.now());
const defs = m.FX_DEFS;

const SKIP = new Set();
const params = [...new Set(defs.flatMap(d => [d.id, ...d.params.map(p => p.id)]))];
const COMMON = ['uEffectAmount', 'uHighlightReady', 'uHighlightCut', 'uHighlightTie', 'uTime', 'uLowfiLutReady', 'uTileBottom', 'uTileHeight'];
const COMMON2 = ['uRes', 'uTexel', 'uRefRes', 'uDir'];

/* 低保真色階圖：網頁上傳時沒有翻轉（第 0 列＝圖的上緣），原生也照原樣上傳、照原樣讀 */
const lowfiBody = m.LOWFI_LUT_GLSL.replace(/uniform[^;]*;/g, '').replace('vec3 lowfiLookup(vec3 c){', 'static float3 lowfiLookupF(float3 c, constant FxU& U, texture2d<float> uLowfiLut, sampler smp){');
const lowfiMsl = `${lowfiBody}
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
  return float4(0., 0., 0., floor(a / (2. * uRadius + 1.) * 255. + .5) / 255.); }`;
const header = `#include <metal_stdlib>
/* 不准編譯器把「乘再加」合併成 FMA：雜湊（hash21…）對最後一位很敏感，合併後顆粒雜訊會跟網頁差一格 */
#pragma METAL fp contract(off)
using namespace metal;
struct FxU {
  ${COMMON2.map(n => `float2 ${n};`).join(' ')}
  ${COMMON.map(n => `float ${n};`).join(' ')}
  ${params.map(n => `float ${n};`).join(' ')}
};
${[...COMMON, ...COMMON2, ...params].map(n => `#define ${n} U.${n}`).join('\n')}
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
${lowfiMsl}
#define WINDOW_SAMPLE(t, p) windowSample(t, smp, p, U)
#define TEXARGS texture2d<float> uTex, texture2d<float> uSrc, texture2d<float> uAux, texture2d<float> uHighlightSelection, texture2d<float> uLowfiLut, texture2d<float> uLowfiHalo, sampler smp
#define KERNEL(NAME, FN) fragment float4 NAME(VOut in [[stage_in]], texture2d<float> uTex [[texture(0)]], texture2d<float> uSrc [[texture(1)]], texture2d<float> uAux [[texture(2)]], \\
  texture2d<float> uHighlightSelection [[texture(3)]], texture2d<float> uLowfiLut [[texture(5)]], texture2d<float> uLowfiHalo [[texture(6)]], \\
  sampler smp [[sampler(0)]], constant FxU& U [[buffer(0)]]) { return FN(in.vUv, in.pos.xy, U, uTex, uSrc, uAux, uHighlightSelection, uLowfiLut, uLowfiHalo, smp); }
fragment float4 fxCopy(VOut in [[stage_in]], texture2d<float> uTex [[texture(0)]], sampler smp [[sampler(0)]]) { return float4(uTex.sample(smp, in.vUv).rgb, 1.0); }
fragment float4 fxBlend(VOut in [[stage_in]], texture2d<float> uTex [[texture(0)]], texture2d<float> uSrc [[texture(1)]], sampler smp [[sampler(0)]], constant float& amount [[buffer(0)]]) {
  return float4(mix(uSrc.sample(smp, in.vUv).rgb, uTex.sample(smp, in.vUv).rgb, amount), 1.0); }
/* 進出特效時把列序翻過來（一般貼圖第 0 列在上 ⇄ 網頁列序第 0 列在下） */
kernel void flipRows(texture2d<float, access::read> src [[texture(0)]], texture2d<float, access::write> dst [[texture(4)]], uint2 gid [[thread_position_in_grid]]) {
  if (gid.x >= dst.get_width() || gid.y >= dst.get_height()) return;
  dst.write(float4(src.read(uint2(gid.x, src.get_height() - 1 - gid.y)).rgb, 1.0), gid); }
`;
let msl = header;
const meta = [];
for (const d of defs) {
  if (SKIP.has(d.id)) { meta.push(`    // ${d.id}：還沒移植（需要低保真 LUT 與光暈遮罩）`); continue; }
  const passes = d.passes.map((p, i) => {
    const fn = `fx_${d.id}_${i}`;
    let body = p.body.replace(/texture2D\(\s*(uTex|uSrc|uAux)\s*,/g, 'WINDOW_SAMPLE($1,');
    if (d.id === 'fxBlocks') {
      const source = 'WINDOW_SAMPLE(uTex, fract(uv + off))';
      if (!body.includes(source)) throw new Error('區塊錯位環繞取樣公式已改變');
      body = body.replace(source, 'wrappedWindowSample(uTex, smp, fract(uv + off), uv.y, U)');
    }
    if (d.id === 'fxVhs') {
      // 雜訊雜湊對插值的末位敏感，直接用全圖像素中心，避免條帶位置改變隨機圖樣。
      const source = 'hash21(uv * uRefRes * 0.7 + t * 9.1)';
      if (!body.includes(source)) throw new Error('VHS 雜訊取樣公式已改變');
      body = body.replace(source, 'hash21((float2(pixel.x, pixel.y + uTileBottom) / uRes) * uRefRes * 0.7 + t * 9.1)');
    }
    msl += `\nstatic float4 ${fn}(float2 uv, float2 pixel, constant FxU& U, TEXARGS) {\n${body}\n}\nKERNEL(k_${d.id}_${i}, ${fn})\n`;
    return `.init(kernel: "k_${d.id}_${i}", dir: ${p.dir ? `(${p.dir[0]}, ${p.dir[1]})` : 'nil'}, fromSource: ${!!p.fromSource}, preserveOutput: ${!!p.preserveOutput})`;
  });
  const ps = d.params.map(p => `.init(id: "${p.id}", def: ${p.def}, scale: ${p.scale ?? 1})`);
  meta.push(`    .init(id: "${d.id}", handlesAmount: ${!!d.handlesAmount}, params: [${ps.join(', ')}],\n          passes: [${passes.join(',\n                   ')}])`);
}
const offsets = (() => { const names = [...COMMON2.flatMap(n => [n + '.x', n + '.y']), ...COMMON, ...params]; return names.map((n, i) => `"${n}": ${i}`).join(', '); })();
const out = `// 自動產生（scripts/gen-native-fx.mjs），來源：utils/glEffects.ts 的 FX_DEFS。不要手改。
import Foundation

enum ABAIFxShaders {
    struct Pass { let kernel: String; let dir: (Float, Float)?; let fromSource: Bool; let preserveOutput: Bool }
    struct Param { let id: String; let def: Double; let scale: Double }
    struct Effect { let id: String; let handlesAmount: Bool; let params: [Param]; let passes: [Pass] }
    /// 特效清單（順序＝套用順序，跟網頁一樣）
    static let effects: [Effect] = [
${meta.filter(x => !x.trimStart().startsWith('//')).join(',\n')}
    ]
    static let notPorted: [String] = []
    /// FxU 裡每個欄位的位置（以 4 位元組為單位）
    static let uniformIndex: [String: Int] = [${offsets}]
    static let uniformCount = ${COMMON2.length * 2 + COMMON.length + params.length}
    static let source = #"""
${msl}
"""#
}
`;
const file = path.join(root, 'ios/App/App/ABAIFxShaders.swift');
if (process.argv.includes('--check')) {
  const cur = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (cur !== out) { console.error('ABAIFxShaders.swift 過期了：請跑 node scripts/gen-native-fx.mjs'); process.exit(1); }
  console.log('ABAIFxShaders.swift 是最新的');
} else { fs.writeFileSync(file, out); console.log(`產生 ${file}：${defs.length - SKIP.size} 個特效`); }
