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
const COMMON = ['uEffectAmount', 'uHighlightReady', 'uHighlightCut', 'uHighlightTie', 'uTime', 'uLowfiLutReady'];
const COMMON2 = ['uRes', 'uTexel', 'uRefRes', 'uDir'];

/* 低保真色階圖：網頁上傳時沒有翻轉（第 0 列＝圖的上緣），讀取座標照原樣用 —— 這一段暫時換掉 texture2D 的定義 */
const lowfiBody = m.LOWFI_LUT_GLSL.replace(/uniform[^;]*;/g, '').replace('vec3 lowfiLookup(vec3 c){', 'static float3 lowfiLookupF(float3 c, constant FxU& U, texture2d<float> uLowfiLut, sampler smp){');
const lowfiMsl = `#undef texture2D
#define texture2D(t, p) t.sample(smp, p)
${lowfiBody}
#undef texture2D
#define texture2D(t, p) t.sample(smp, glUv(p))
#define lowfiLookup(c) lowfiLookupF(c, U, uLowfiLut, smp)
/* 低保真光暈遮罩（utils/lowfiHalo 的 GPU 路線）：800px 亮部 → 兩次（橫＋直）方框模糊，每次取整成 8 位元 */
kernel void lowfiSeed(texture2d<float> uTex [[texture(0)]], texture2d<float, access::write> dst [[texture(4)]], sampler smp [[sampler(0)]], uint2 gid [[thread_position_in_grid]]) {
  if (gid.x >= dst.get_width() || gid.y >= dst.get_height()) return;
  float2 vUv = float2((float(gid.x) + 0.5) / float(dst.get_width()), 1.0 - (float(gid.y) + 0.5) / float(dst.get_height()));
  float l = dot(texture2D(uTex, vUv).rgb, float3(.299, .587, .114)); float a = pow(max(0., (l - 160. / 255.) / (95. / 255.)), 1.5);
  dst.write(float4(0., 0., 0., floor(a * 255. + .5) / 255.), gid); }
kernel void lowfiBlur(texture2d<float> uTex [[texture(0)]], texture2d<float, access::write> dst [[texture(4)]], sampler smp [[sampler(0)]], constant float3& sr [[buffer(0)]], uint2 gid [[thread_position_in_grid]]) {
  if (gid.x >= dst.get_width() || gid.y >= dst.get_height()) return;
  float2 vUv = float2((float(gid.x) + 0.5) / float(dst.get_width()), 1.0 - (float(gid.y) + 0.5) / float(dst.get_height()));
  float2 uStep = sr.xy; float uRadius = sr.z; float a = 0.;
  for (int i = -5; i <= 5; i++) { if (abs(float(i)) <= uRadius) a += texture2D(uTex, vUv + float(i) * uStep).a; }
  dst.write(float4(0., 0., 0., floor(a / (2. * uRadius + 1.) * 255. + .5) / 255.), gid); }`;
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
/* GLSL 的貼圖座標：原點在左下（網頁上傳時 UNPACK_FLIP_Y）；Metal 的貼圖第 0 列在上面 */
#define texture2D(t, p) t.sample(smp, glUv(p))
static float2 glUv(float2 p) { return float2(p.x, 1.0 - p.y); }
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
#define TEXARGS texture2d<float> uTex, texture2d<float> uSrc, texture2d<float> uAux, texture2d<float> uHighlightSelection, texture2d<float> uLowfiLut, texture2d<float> uLowfiHalo, sampler smp
#define KERNEL(NAME, FN) kernel void NAME(texture2d<float> uTex [[texture(0)]], texture2d<float> uSrc [[texture(1)]], texture2d<float> uAux [[texture(2)]], \\
  texture2d<float> uHighlightSelection [[texture(3)]], texture2d<float, access::write> dst [[texture(4)]], \\
  texture2d<float> uLowfiLut [[texture(5)]], texture2d<float> uLowfiHalo [[texture(6)]], sampler smp [[sampler(0)]], \\
  constant FxU& U [[buffer(0)]], uint2 gid [[thread_position_in_grid]]) { \\
  if (gid.x >= dst.get_width() || gid.y >= dst.get_height()) return; \\
  float2 uv = float2((float(gid.x) + 0.5) / float(dst.get_width()), 1.0 - (float(gid.y) + 0.5) / float(dst.get_height())); \\
  dst.write(FN(uv, U, uTex, uSrc, uAux, uHighlightSelection, uLowfiLut, uLowfiHalo, smp), gid); }
kernel void fxCopy(texture2d<float> uTex [[texture(0)]], texture2d<float, access::write> dst [[texture(4)]], sampler smp [[sampler(0)]], uint2 gid [[thread_position_in_grid]]) {
  if (gid.x >= dst.get_width() || gid.y >= dst.get_height()) return;
  float2 t = float2((float(gid.x) + 0.5) / float(dst.get_width()), (float(gid.y) + 0.5) / float(dst.get_height()));
  dst.write(float4(uTex.sample(smp, t).rgb, 1.0), gid); }
kernel void fxBlend(texture2d<float> uTex [[texture(0)]], texture2d<float> uSrc [[texture(1)]], texture2d<float, access::write> dst [[texture(4)]], sampler smp [[sampler(0)]],
  constant float& amount [[buffer(0)]], uint2 gid [[thread_position_in_grid]]) {
  if (gid.x >= dst.get_width() || gid.y >= dst.get_height()) return;
  float2 t = float2((float(gid.x) + 0.5) / float(dst.get_width()), (float(gid.y) + 0.5) / float(dst.get_height()));
  dst.write(float4(mix(uSrc.sample(smp, t).rgb, uTex.sample(smp, t).rgb, amount), 1.0), gid); }
`;
let msl = header;
const meta = [];
for (const d of defs) {
  if (SKIP.has(d.id)) { meta.push(`    // ${d.id}：還沒移植（需要低保真 LUT 與光暈遮罩）`); continue; }
  const passes = d.passes.map((p, i) => {
    const fn = `fx_${d.id}_${i}`;
    msl += `\nstatic float4 ${fn}(float2 uv, constant FxU& U, TEXARGS) {\n${p.body}\n}\nKERNEL(k_${d.id}_${i}, ${fn})\n`;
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
