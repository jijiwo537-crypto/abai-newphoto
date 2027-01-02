import { registerTrim } from './memoryPressure';
/**
 * 特效的 GLSL 後製階段。
 *
 * 編輯器原本那條管線（processPixels + applyComplexEffects）是 canvas2D／CPU 的，
 * 這一層接在它「最後面」跑：把 2D 畫布當貼圖丟進 WebGL，一層一層算完再畫回去。
 * 因此原有的效果一行都不用動，新的特效也同時吃得到預覽與導出（同一支函式）。
 *
 * 每個特效可以有好幾趟 pass：
 *   uTex = 上一趟的輸出（第一趟＝本層輸入）
 *   uSrc = 本層的原始輸入（合成時用）
 * 全部算完之後再用該特效的「強度」與本層輸入做一次插值。
 *
 * 時間軸：這是照片編輯器，輸出必須可重現，所以不餵真的時鐘 ——
 * 會動的那幾個（VHS、故障類）改用各自的「變化」參數當種子，
 * 同樣的參數永遠得到同一張圖。
 */

/**
 * 解析度基準。
 *
 * 預覽在「拖曳中」是畫在 ≤900px 的低解析度代理上、放開手是完整預覽尺寸、
 * 導出又是原圖尺寸。如果位移量直接用「一個像素」（1/w）當單位，同一個
 * 「長度 30」在這三種尺寸下會覆蓋到不同比例的畫面 —— 那就是拖曳中與放開手
 * 效果不一樣的原因，導出也會跟預覽對不起來。
 *
 * 所以 uTexel 不送真的texel，而是送「基準像素」：以 REF 為寬度基準的等比距離。
 * 這樣不管實際畫在多大的畫布上，同一組參數都得到同一個結果。
 * uRefRes 同理，給那些拿解析度當像素格線用的效果（VHS 雜訊／掃描線、CRT 光罩）。
 */
export const FX_REF = 1000;
const REF = FX_REF;
import {highlightHistogram,selectHighlights} from './highlightSelection';
import {LOWFI_LUT_GLSL,bindLowfiLut,warmLowfiLut} from './lowfiLut';
import {LowfiHaloMask,LOWFI_HALO_SEED,LOWFI_HALO_BLUR} from './lowfiHalo';
import {uniformLocation} from './uniformLocation';
import {FX_COLOUR_SHADER,colourAtlas,type FxColourInput} from './fxColourInput';
import {surfaceGl,releaseSharedGl,type GpuImage} from './fxSurfaceGl';
import {GpuHighlightHistogram} from './gpuHighlightHistogram';

/* ---------- 共用工具（著色器端） ---------- */
export const FX_GLSL_HEADER = `precision highp float;
${LOWFI_LUT_GLSL}
varying vec2 vUv;
uniform sampler2D uTex;
uniform sampler2D uSrc;
uniform sampler2D uAux;
uniform sampler2D uLowfiHalo;
uniform float uEffectAmount;
uniform float uHighlightReady;
uniform float uHighlightCut;
uniform float uHighlightTie;
uniform highp sampler2D uHighlightSelection;
uniform vec2  uRes;
uniform vec2  uTexel;   // 基準像素（與實際解析度無關）
uniform vec2  uRefRes;  // 基準解析度，只給需要像素格線的效果用
uniform vec2  uDir;
uniform float uTime;

float luma(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
mat2 rot(float a){ float s = sin(a), c = cos(a); return mat2(c, -s, s, c); }

vec3 rgb2yiq(vec3 c){
  return vec3(dot(c, vec3(0.299, 0.587, 0.114)),
              dot(c, vec3(0.596, -0.274, -0.322)),
              dot(c, vec3(0.211, -0.523, 0.312)));
}
vec3 yiq2rgb(vec3 c){
  return vec3(c.x + 0.956 * c.y + 0.621 * c.z,
              c.x - 0.272 * c.y - 0.647 * c.z,
              c.x - 1.106 * c.y + 1.703 * c.z);
}
float hash11(float p){ p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
             mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p){
  float v = 0.0, a = 0.5;
  for(int i = 0; i < 5; i++){ v += a * vnoise(p); p *= 2.02; a *= 0.5; }
  return v;
}
vec3 blendScreen(vec3 b, vec3 s){ return 1.0 - (1.0 - b) * (1.0 - s); }
`;

export const FX_VS = `attribute vec2 aPos;
varying vec2 vUv;
void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;
const GLSL_HEADER = FX_GLSL_HEADER;
const VS = FX_VS;


/** 最後把算出來的結果與本層輸入按強度插值 */
export const FX_BLEND_FS = `precision highp float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform sampler2D uSrc;
uniform float uAmount;
void main(){
  vec3 a = texture2D(uSrc, vUv).rgb;
  vec3 b = texture2D(uTex, vUv).rgb;
  gl_FragColor = vec4(mix(a, b, uAmount), 1.0);
}`;
const BLEND_FS = FX_BLEND_FS;


export interface FxParamDef {
  /** 同時是 EditorParams 的鍵值 */
  id: string;
  label: string;
  icon: string;
  min: number;
  max: number;
  step?: number;
  def: number;
  /** 送進著色器時的換算：滑桿值 → uniform 值 */
  scale?: number;
  /**
   * 不給使用者調整：介面上不出現這根滑桿，值永遠就是 def。
   * 著色器那邊完全不用改（uniform 照樣送），只是它不再會變動。
   */
  hidden?: boolean;
}

export interface FxPass {
  body: string;
  /** 可分離卷積的方向 */
  dir?: [number, number];
  fromSource?: boolean;
  preserveOutput?: boolean;
}

export interface FxDef {
  /** 特效本身的「強度」鍵值，也是工具列按鈕的 id */
  id: string;
  label: string;
  icon: string;
  /** 打開這個特效時要用的強度（清單裡點下去就套這個值）。沒寫就是 100 */
  onAmount?: number;
  /** 除了強度以外的參數 */
  params: FxParamDef[];
  /**
   * 最外層那根滑桿改調這個參數，而不是「強度」。
   *
   * 用在「強度沒有意義」的特效上 —— 例如馬賽克：把馬賽克調到 50% 強度
   * 只是把原圖疊回來一半，看起來像沒對焦，真正有意義的只有格數。
   * 設了這個之後，卡片點下去強度一律是 100，使用者只會看到那一根滑桿；
   * 要關掉就點特效列最前面的「無」。
   */
  rootParam?: string;
  /** Label of that outer slider when it should not be the parameter's own
   *  name (e.g. the screen effect's scanlines are presented as 強度). */
  rootLabel?: string;
  handlesAmount?: boolean;
  passes: FxPass[];
}

const amount = (id: string, def = 0): FxParamDef =>
  ({ id, label: '強度', icon: 'percent', min: 0, max: 100, def });

// 實驗版的 F-12：平方的亮部隔離、三組方框模糊、大範圍中性的泛光，加上 25 道垂直錯開的窄亮部曝光
const spillHighlight:FxPass={fromSource:true,body:`vec3 c=texture2D(uTex,uv).rgb;float m=clamp((dot(c,vec3(1./3.))-.55)/.45,0.,1.);if(uHighlightReady>.5){vec2 selection=uHighlightReady>1.5?texture2D(uHighlightSelection,vec2(.5)).rg:vec2(uHighlightCut,uHighlightTie);float bin=floor(dot(c,vec3(.299,.587,.114))*255.+.5);m=bin>selection.x?1.:bin==selection.x?selection.y:0.;}else{m*=m;}return vec4(c*m,1.);`};
const spillBlur=(radius:number):FxPass[]=>Array.from({length:6},(_,i)=>({
 dir:(i%2?[0,1]:[1,0]) as [number,number],
 body:`vec3 sum=vec3(0.);for(int i=-${radius};i<=${radius};i++){sum+=texture2D(uTex,uv+uDir*float(i)*fxSpillDiffusion/400.).rgb;}return vec4(sum/${radius*2+1}.,1.);`,
}));
const spillWide=spillBlur(18);spillWide[5].preserveOutput=true;
export const LOWFI_FIXED = Object.freeze({softness:0,bloom:0,exposure:10,grainSize:50,halo:0,haloSize:31,haloFeather:50,haloHue:73});

/* ================================================================
   特效清單。順序：模糊動態 → 光學 → 復古質感 → 故障 → 圖形化
   ================================================================ */
export const FX_DEFS: FxDef[] = [
  {
    id:'fxLowfi',label:'低保真',icon:'grain',onAmount:50,
    params:[
      {id:'fxLowfiGrain',label:'顆粒',icon:'grain',min:0,max:100,def:50},
      {id:'fxLowfiFilter',label:'濾鏡',icon:'palette',min:0,max:100,def:80,step:1},
      {id:'fxLowfiAberration',label:'色差',icon:'filter',min:0,max:100,def:50},
      {id:'fxLowfiContrast',label:'對比',icon:'contrast',min:0,max:100,def:10,step:1},
      {id:'fxLowfiHalo',label:'光暈',icon:'flare',min:0,max:100,def:50,step:1},
    ],
    passes:[{body:`
      vec2 delta=uv-.5;float rad=dot(delta,delta);vec2 shift=delta*fxLowfiAberration*.00008*(.15+rad*3.);
      vec3 c=vec3(texture2D(uTex,uv+shift).r,texture2D(uTex,uv).g,texture2D(uTex,uv-shift).b);
      float l=luma(texture2D(uTex,uv).rgb);vec2 cell=floor(uv*vec2(1200.,1200.*uRes.y/uRes.x)/${.5+LOWFI_FIXED.grainSize*.025});
      float mono=hash21(cell+731.)-.5;vec3 noise=vec3(hash21(cell+1949.),hash21(cell+2896.),hash21(cell+3843.))-.5;
      c=mix(c,lowfiLookup(c),fxLowfiFilter/100.);
      c=((c-.5)*(1.+fxLowfiContrast*.004)+.5)*exp2(${LOWFI_FIXED.exposure*.008});
      c+=fxLowfiGrain*1.6*(.55+.45*(1.-l))*(mono*.55+noise*.85)/255.;
      // Fixed legacy halation: diffusion 10, range 100, hue 254.
      float alpha=texture2D(uLowfiHalo,uv).a;
      float darkMask=max(0.,1.-dot(texture2D(uTex,uv).rgb,vec3(.299,.587,.114)));
      float halo=min(1.,alpha*darkMask*(fxLowfiHalo/50.*3.));
      if(alpha>.005&&halo>.001){
        vec3 tint=vec3(51.,18.,161.)/255.; // Same rounded HSL(254°, 80%, 35%) as halation.
        c=blendScreen(c,floor(tint*255.*halo+.5)/255.);
      }
      return vec4(clamp(c,0.,1.),1.);`
    }],
  },
  {
    id:'fxExposureSpill',label:'柔光ll',icon:'flare',onAmount:60,params:[
      {id:'fxSpillRange',label:'範圍',icon:'tonality',min:0,max:100,def:20,step:1},
      {id:'fxSpillDiffusion',label:'擴散',icon:'flare',min:10,max:100,def:50,scale:.02,step:1},
      {id:'fxSpillHue',label:'色相',icon:'palette',min:0,max:100,def:0,step:1},
    ],handlesAmount:true,
    passes:[spillHighlight,...spillWide,spillHighlight,...spillBlur(5),{body:`
      // Zero is neutral, matching the original soft-light hue control.
      vec3 tint=fxSpillHue<.5?vec3(1.):.5+.5*cos(6.2831853*(fxSpillHue/100.+vec3(0.,.6666667,.3333333)));
      vec3 c=blendScreen(texture2D(uSrc,uv).rgb,texture2D(uAux,uv).rgb*tint*uEffectAmount*.9);
      for(int i=-12;i<=12;i++){c=blendScreen(c,texture2D(uTex,uv+vec2(0.,float(i)*3./1200.)).rgb*tint*uEffectAmount*.05);}
      return vec4(c,1.);`}],
  },
  {
    id: 'fxMotion', label: '動態模糊', icon: 'speed',
    onAmount: 40,
    params: [
      { id: 'fxMotionAngle', label: '角度', icon: 'explore', min: 0, max: 360, def: 0 , hidden: true },
      { id: 'fxMotionLength', label: '長度', icon: 'straighten', min: 0, max: 80, def: 20 },
    ],
    passes: [{
      body: `
  const int K = 20;
  vec2 d = vec2(cos(radians(fxMotionAngle)), sin(radians(fxMotionAngle))) * uTexel * fxMotionLength;
  vec3 s = vec3(0.0);
  for(int i = -K; i <= K; i++){ s += texture2D(uTex, uv + d * (float(i)/float(K))).rgb; }
  return vec4(s / float(2*K+1), 1.0);`,
    }],
  },
  {
    id: 'fxZoom', label: '放射模糊', icon: 'zoom_out_map',
    onAmount: 100,
    params: [
      { id: 'fxZoomStrength', label: '強弱', icon: 'speed', min: 0, max: 100, def: 10, scale: 0.0035 , hidden: true },
      { id: 'fxZoomCx', label: '中心 X', icon: 'swap_horiz', min: 0, max: 100, def: 50, scale: 0.01 , hidden: true },
      { id: 'fxZoomCy', label: '中心 Y', icon: 'swap_vert', min: 0, max: 100, def: 50, scale: 0.01 , hidden: true },
    ],
    passes: [{
      body: `
  const int K = 28;
  vec2 c = vec2(fxZoomCx, fxZoomCy);
  vec2 d = (c - uv) * fxZoomStrength;
  vec3 s = vec3(0.0); float w = 0.0;
  for(int i = 0; i < K; i++){
    float t = float(i) / float(K-1);
    float wi = 1.0 - t * 0.5;
    s += texture2D(uTex, uv + d * t).rgb * wi;
    w += wi;
  }
  return vec4(s / w, 1.0);`,
    }],
  },
  {
    id: 'fxSpin', label: '旋轉模糊', icon: 'autorenew',
    onAmount: 40,
    params: [
      { id: 'fxSpinAngle', label: '角度', icon: 'explore', min: 0, max: 60, def: 10 },
      { id: 'fxSpinCx', label: '中心 X', icon: 'swap_horiz', min: 0, max: 100, def: 50, scale: 0.01 , hidden: true },
      { id: 'fxSpinCy', label: '中心 Y', icon: 'swap_vert', min: 0, max: 100, def: 50, scale: 0.01 , hidden: true },
    ],
    passes: [{
      body: `
  const int K = 24;
  vec2 c  = vec2(fxSpinCx, fxSpinCy);
  vec2 ar = vec2(uRes.x / uRes.y, 1.0);
  vec2 p  = (uv - c) * ar;
  vec3 s = vec3(0.0);
  for(int i = 0; i < K; i++){
    float a = radians(fxSpinAngle) * (float(i)/float(K-1) - 0.5);
    s += texture2D(uTex, c + (rot(a) * p) / ar).rgb;
  }
  return vec4(s / float(K), 1.0);`,
    }],
  },
  {
    id: 'fxAnamorphic', label: '變形光斑', icon: 'highlight',
    onAmount: 80,
    params: [
      { id: 'fxAnaThresh', label: '範圍', icon: 'exposure', min: 0, max: 100, def: 60, scale: 0.01 },
      { id: 'fxAnaLength', label: '長度', icon: 'straighten', min: 0, max: 400, def: 150 },
      { id: 'fxAnaHue', label: '色相', icon: 'format_color_fill', min: 0, max: 360, def: 215 },
    ],
    passes: [
      { body: `
  vec3 c = texture2D(uTex, uv).rgb;
  return vec4(c * smoothstep(fxAnaThresh, fxAnaThresh + 0.18, luma(c)), 1.0);` },
      { body: `
  const int K = 40;
  vec3 s = vec3(0.0); float w = 0.0;
  for(int i = -K; i <= K; i++){
    float fi = float(i) / float(K);
    float g = exp(-abs(fi) * 3.0);
    s += texture2D(uTex, uv + vec2(fi * fxAnaLength * uTexel.x, 0.0)).rgb * g;
    w += g;
  }
  return vec4(s / w, 1.0);` },
      { body: `
  float h = fxAnaHue / 360.0;
  vec3 tint = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
  vec3 base = texture2D(uSrc, uv).rgb;
  return vec4(base + texture2D(uTex, uv).rgb * tint, 1.0);` },
    ],
  },
  {
    /* Y2K 霓虹光暈：抓高光 → 兩趟高斯模糊 → 用兩個色相調出來的雙色霓虹 screen 回原圖。
       強度（卡片本身那一根）就是混合量，其餘只留門檻與兩個色相；
       光暈半徑與飽和度沿用原設定（36 基準像素 / 1.25），寫死在著色器裡。 */
    id: 'fxY2k', label: '霓虹', icon: 'looks',
    onAmount: 100,
    params: [
      { id: 'fxY2kThresh', label: '範圍', icon: 'exposure', min: 0, max: 100, def: 55, scale: 0.01 },
      { id: 'fxY2kHueA', label: '色相 A', icon: 'format_color_fill', min: 0, max: 360, def: 190 },
      { id: 'fxY2kHueB', label: '色相 B', icon: 'gradient', min: 0, max: 360, def: 260 },
    ],
    passes: [
      // 1）只留比門檻亮的部分
      { body: `
  vec3 c = texture2D(uTex, uv).rgb;
  return vec4(c * smoothstep(fxY2kThresh, fxY2kThresh + 0.22, luma(c)), 1.0);` },
      // 2）水平模糊
      { dir: [1, 0], body: `
  const int K = 14;
  float sigma = 36.0 * 0.5;
  vec3 acc = vec3(0.0); float tw = 0.0;
  for(int i = -K; i <= K; i++){
    float fi = float(i);
    float w = exp(-(fi * fi) / (2.0 * sigma * sigma));
    acc += texture2D(uTex, uv + uDir * uTexel * fi * (36.0 / float(K))).rgb * w;
    tw += w;
  }
  return vec4(acc / tw, 1.0);` },
      // 3）垂直模糊
      { dir: [0, 1], body: `
  const int K = 14;
  float sigma = 36.0 * 0.5;
  vec3 acc = vec3(0.0); float tw = 0.0;
  for(int i = -K; i <= K; i++){
    float fi = float(i);
    float w = exp(-(fi * fi) / (2.0 * sigma * sigma));
    acc += texture2D(uTex, uv + uDir * uTexel * fi * (36.0 / float(K))).rgb * w;
    tw += w;
  }
  return vec4(acc / tw, 1.0);` },
      // 4）雙色霓虹疊回原圖
      { body: `
  vec3 base = texture2D(uSrc, uv).rgb;
  vec3 glow = texture2D(uTex, uv).rgb;
  float ha = fxY2kHueA / 360.0;
  float hb = fxY2kHueB / 360.0;
  // 色相 → RGB（飽和度 0.52、亮度 1.0，跟原本的 #7be7ff / #ff7be0 同一個調子）
  vec3 ca = mix(vec3(1.0), clamp(abs(mod(ha * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0), 0.52);
  vec3 cb = mix(vec3(1.0), clamp(abs(mod(hb * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0), 0.52);
  // 依畫面位置在兩色之間漸變，做出雙色霓虹
  vec3 tint = mix(ca, cb, smoothstep(0.2, 0.8, uv.x * 0.6 + uv.y * 0.4));
  vec3 c = blendScreen(base, glow * tint);
  c = mix(vec3(luma(c)), c, 1.25);
  return vec4(clamp(c, 0.0, 1.0), 1.0);` },
    ],
  },
  {
    id: 'fxPearl', label: '珍珠光澤', icon: 'auto_awesome',
    onAmount: 100,
    params: [
      { id: 'fxPearlFreq', label: '位移', icon: 'waves', min: 0, max: 20, def: 10 },
      { id: 'fxPearlPhase', label: '相位', icon: 'explore', min: 0, max: 360, def: 0, scale: 0.01745 , hidden: true },
      { id: 'fxPearlGate', label: '範圍', icon: 'exposure', min: 0, max: 100, def: 45, scale: 0.01 },
      { id: 'fxPearlSpatial', label: '空間變化', icon: 'scatter_plot', min: 0, max: 10, def: 2 , hidden: true },
    ],
    passes: [{
      body: `
  vec3 c = texture2D(uTex, uv).rgb;
  float l = luma(c);
  float t = l * fxPearlFreq + (uv.x + uv.y) * fxPearlSpatial + fxPearlPhase;
  vec3 iri = 0.5 + 0.5 * cos(vec3(t, t + 2.094, t + 4.189));
  float gate = smoothstep(fxPearlGate, fxPearlGate + 0.3, l);
  return vec4(clamp(blendScreen(c, iri * gate * 0.5), 0.0, 1.0), 1.0);`,
    }],
  },
  {
    id: 'fxAberration', label: '色差', icon: 'lens_blur',
    onAmount: 100,
    params: [
      { id: 'fxAbStrength', label: '強弱', icon: 'speed', min: 0, max: 40, def: 6 , hidden: true },
      { id: 'fxAbFalloff', label: '徑向指數', icon: 'trending_up', min: 0, max: 4, def: 2, step: 0.1 , hidden: true },
    ],
    passes: [{
      body: `
  const int N = 8;
  vec2 d = uv - 0.5;
  float k = fxAbStrength * 0.012 * pow(length(d), fxAbFalloff);
  vec3 sum = vec3(0.0), wsum = vec3(0.0);
  for(int i = 0; i < N; i++){
    float t = float(i) / float(N - 1);
    vec3 w = vec3(exp(-pow(t * 2.2, 2.0)),
                  exp(-pow((t - 0.5) * 2.2, 2.0)),
                  exp(-pow((t - 1.0) * 2.2, 2.0)));
    sum  += texture2D(uTex, uv - d * k * (t - 0.5) * 2.0).rgb * w;
    wsum += w;
  }
  return vec4(clamp(sum / max(wsum, 1e-4), 0.0, 1.0), 1.0);`,
    }],
  },
  {
    id: 'fxRgbShift', label: '色散', icon: 'filter_b_and_w',
    onAmount: 100,
    params: [
      { id: 'fxRgbAmount', label: '位移', icon: 'straighten', min: 0, max: 40, def: 5 },
      { id: 'fxRgbAngle', label: '方向', icon: 'explore', min: 0, max: 360, def: 0 },
    ],
    passes: [{
      body: `
  vec2 o = vec2(cos(radians(fxRgbAngle)), sin(radians(fxRgbAngle))) * fxRgbAmount * uTexel;
  return vec4(texture2D(uTex, uv + o).r,
              texture2D(uTex, uv).g,
              texture2D(uTex, uv - o).b, 1.0);`,
    }],
  },
  {
    id: 'fxMist', label: '亮角', icon: 'filter_drama',
    onAmount: 100,
    params: [
      { id: 'fxMistRange', label: '範圍', icon: 'adjust', min: 0, max: 100, def: 50, scale: 0.01 },
      { id: 'fxMistFeather', label: '柔和度', icon: 'blur_short', min: 0, max: 100, def: 55, scale: 0.01 , hidden: true },
      { id: 'fxMistWarm', label: '暖度', icon: 'wb_twilight', min: -100, max: 100, def: 0, scale: 0.01 , hidden: true },
    ],
    passes: [{
      // 跟暗角同一套：半徑做的徑向遮罩。差別在暗角是往黑色乘下去，
      // 這裡是往白色 screen 上去 —— 邊緣就變成霧白而不是壓黑。
      body: `
  vec3 c = texture2D(uTex, uv).rgb;
  float r = length((uv - 0.5) * vec2(uRes.x / uRes.y, 1.0)) * 1.42;
  float inner = fxMistRange;
  float outer = inner + max(fxMistFeather, 0.02);
  float m = smoothstep(inner, outer, r);
  vec3 mist = vec3(1.0) + vec3(0.06, 0.0, -0.06) * fxMistWarm;
  return vec4(clamp(mix(c, blendScreen(c, mist), m), 0.0, 1.0), 1.0);`,
    }],
  },
  {
    // 跟亮角同一套徑向遮罩，只是往黑色壓下去。原本特效列那顆單滑桿的
    // 暗角換成這個，參數跟亮角對齊（範圍／柔和度），再多一個形狀。
    id: 'fxVignette', label: '暗角', icon: 'vignette',
    onAmount: 100,
    params: [
      { id: 'fxVigRange', label: '範圍', icon: 'adjust', min: 0, max: 100, def: 50, scale: 0.01 },
      { id: 'fxVigFeather', label: '柔和度', icon: 'blur_short', min: 0, max: 100, def: 60, scale: 0.01 , hidden: true },
      { id: 'fxVigShape', label: '形狀', icon: 'category', min: 0, max: 100, def: 0, scale: 0.01 },
    ],
    passes: [{
      body: `
  vec3 c = texture2D(uTex, uv).rgb;
  vec2 d = (uv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
  // 形狀 0 = 圓形（歐氏距離）、100 = 方形（切比雪夫距離）
  float r = mix(length(d), max(abs(d.x), abs(d.y)), fxVigShape) * 1.42;
  float m = smoothstep(fxVigRange, fxVigRange + max(fxVigFeather, 0.02), r);
  return vec4(c * (1.0 - m), 1.0);`,
    }],
  },
  {
    id: 'fxBlocks', label: '區塊錯位', icon: 'dashboard',
    onAmount: 100,
    params: [
      { id: 'fxBlocksSize', label: '密度', icon: 'apps', min: 4, max: 80, def: 15 },
      { id: 'fxBlocksDensity', label: '比例', icon: 'broken_image', min: 0, max: 100, def: 22, scale: 0.01 },
      { id: 'fxBlocksAmount', label: '位移', icon: 'straighten', min: 0, max: 50, def: 9, scale: 0.01 },
      { id: 'fxBlocksColor', label: '錯誤', icon: 'format_paint', min: 0, max: 100, def: 40, scale: 0.01 },
      { id: 'fxBlocksSeed', label: '變化', icon: 'casino', min: 0, max: 100, def: 30 },
    ],
    passes: [{
      body: `
  float t = floor(fxBlocksSeed);
  vec2 grid = vec2(fxBlocksSize, fxBlocksSize * uRes.y / uRes.x);
  vec2 cell = floor(uv * grid);
  float broken = step(1.0 - fxBlocksDensity, hash21(cell + t * 1.37));
  vec2 off = (hash22(cell + t * 3.11) - 0.5) * fxBlocksAmount * broken;
  off.y *= 0.35;
  vec3 c = texture2D(uTex, fract(uv + off)).rgb;
  float ce = step(1.0 - fxBlocksColor * fxBlocksDensity, hash21(cell + t * 7.7));
  c = mix(c, c.gbr, ce);
  c = mix(c, 1.0 - c, step(0.985, hash21(cell + t * 5.3)) * fxBlocksColor);
  return vec4(c, 1.0);`,
    }],
  },
  {
    id: 'fxSlice', label: '掃描切片', icon: 'view_stream',
    onAmount: 100,
    params: [
      { id: 'fxSliceCount', label: '數量', icon: 'apps', min: 5, max: 120, def: 40 },
      { id: 'fxSliceAmount', label: '位移', icon: 'straighten', min: 0, max: 40, def: 6, scale: 0.01 },
      { id: 'fxSliceDensity', label: '發生比例', icon: 'pie_chart', min: 0, max: 100, def: 35, scale: 0.01 , hidden: true },
      { id: 'fxSliceRgb', label: '通道分離', icon: 'call_split', min: 0, max: 100, def: 15, scale: 0.01 , hidden: true },
      { id: 'fxSliceSeed', label: '變化', icon: 'casino', min: 0, max: 100, def: 40 },
    ],
    passes: [{
      body: `
  float t = floor(fxSliceSeed);
  float row = floor(uv.y * fxSliceCount);
  float on = step(1.0 - fxSliceDensity, hash21(vec2(row, t)));
  float sh = (hash21(vec2(row * 2.3, t)) - 0.5) * fxSliceAmount * on;
  vec2 p = vec2(fract(uv.x + sh), uv.y);
  float d = sh * fxSliceRgb;
  return vec4(texture2D(uTex, vec2(fract(p.x + d), p.y)).r,
              texture2D(uTex, p).g,
              texture2D(uTex, vec2(fract(p.x - d), p.y)).b, 1.0);`,
    }],
  },
  {
    id: 'fxVhs', label: 'VHS', icon: 'videocam',
    onAmount: 100,
    params: [
      { id: 'fxVhsChroma', label: '色度糊化', icon: 'lens', min: 0, max: 20, def: 0 , hidden: true },
      { id: 'fxVhsShift', label: '色度偏移', icon: 'swap_horiz', min: 0, max: 20, def: 0 , hidden: true },
      { id: 'fxVhsJitter', label: '抖動', icon: 'vibration', min: 0, max: 100, def: 35, scale: 0.01 },
      { id: 'fxVhsNoise', label: '雜訊', icon: 'graphic_eq', min: 0, max: 100, def: 0, scale: 0.01 , hidden: true },
      { id: 'fxVhsScan', label: '掃描線', icon: 'view_day', min: 0, max: 100, def: 0, scale: 0.01 , hidden: true },
      { id: 'fxVhsSeed', label: '變化', icon: 'casino', min: 0, max: 100, def: 20 },
    ],
    passes: [{
      body: `
  float t = fxVhsSeed;
  float band  = floor(uv.y * 90.0);
  float trig  = step(0.86, hash21(vec2(band * 1.7, floor(t * 0.6))));
  float jit   = (hash21(vec2(band, floor(t * 2.0))) - 0.5) * trig * fxVhsJitter * 0.08;
  float wob   = sin(uv.y * 11.0 + t * 0.2) * 0.0016;
  vec2 p = uv + vec2(jit + wob, 0.0);
  vec3 y = rgb2yiq(texture2D(uTex, p).rgb);
  vec2 cs = vec2(uTexel.x * fxVhsChroma, 0.0);
  vec3 ca = rgb2yiq(texture2D(uTex, p - cs * 2.0 + vec2(uTexel.x * fxVhsShift, 0.0)).rgb);
  vec3 cb = rgb2yiq(texture2D(uTex, p).rgb);
  vec3 cc = rgb2yiq(texture2D(uTex, p + cs * 2.0 - vec2(uTexel.x * fxVhsShift, 0.0)).rgb);
  vec3 c = yiq2rgb(vec3(y.x, (ca.y + cb.y + cc.y) / 3.0, (ca.z + cb.z + cc.z) / 3.0));
  float n = hash21(uv * uRefRes * 0.7 + t * 9.1);
  float bandNoise = step(0.92, hash21(vec2(band * 0.3, floor(t * 0.3))));
  c += (n - 0.5) * fxVhsNoise * (0.35 + bandNoise * 1.4);
  c *= 1.0 - fxVhsScan * 0.35 * (0.5 + 0.5 * sin(uv.y * uRefRes.y * 3.14159));
  return vec4(clamp(c, 0.0, 1.0), 1.0);`,
    }],
  },
  {
    id: 'fxCrt', label: '螢幕', icon: 'tv',
    onAmount: 100,
    /* 不能細調：只有最外層一根，調的是掃描線，名稱維持「強度」。 */
    rootParam: 'fxCrtScan',
    rootLabel: '強度',
    params: [
      { id: 'fxCrtMask', label: '光罩', icon: 'grid_on', min: 0, max: 100, def: 0, scale: 0.01 , hidden: true },
      { id: 'fxCrtScan', label: '掃描線', icon: 'view_day', min: 0, max: 100, def: 50, scale: 0.01 , hidden: true },
      { id: 'fxCrtScanSize', label: '掃描密度', icon: 'density_medium', min: 0, max: 1200, def: 520 , hidden: true },
      { id: 'fxCrtGlow', label: '磷光暈', icon: 'brightness_7', min: 0, max: 100, def: 0, scale: 0.01 , hidden: true },
      { id: 'fxCrtVig', label: '玻璃暗角', icon: 'circle', min: 0, max: 100, def: 0, scale: 0.01 , hidden: true },
    ],
    passes: [{
      body: `
  /* 不做曲面變形：不把 uv 往外拱成球面、再用 inside 把拱出畫面的部分切黑。
     曲率就算設 0，uv → cc → p 這一趟浮點來回也會讓最邊緣那一排落在 0/1 之外，
     於是邊上就多出一圈黑，看起來就是「畫面被拱成曲面」。整段拿掉，p 直接就是 uv。 */
  vec2 p = uv;
  vec3 c = texture2D(uTex, p).rgb;
  vec3 g = (texture2D(uTex, clamp(p + vec2(uTexel.x * 2.0, 0.0), 0.0, 1.0)).rgb
          + texture2D(uTex, clamp(p - vec2(uTexel.x * 2.0, 0.0), 0.0, 1.0)).rgb) * 0.5;
  c = mix(c, max(c, g), fxCrtGlow);
  float sub = mod(floor(p.x * uRefRes.x), 3.0);
  vec3 mask = vec3(sub < 0.5 ? 1.0 : 0.45, (sub > 0.5 && sub < 1.5) ? 1.0 : 0.45, sub > 1.5 ? 1.0 : 0.45);
  c *= mix(vec3(1.0), mask * 1.35, fxCrtMask);
  c *= 1.0 - fxCrtScan * 0.5 * (0.5 + 0.5 * sin(p.y * fxCrtScanSize * 3.14159));
  float r = length((p - 0.5) * vec2(uRes.x / uRes.y, 1.0));
  c *= 1.0 - smoothstep(0.3, 0.95, r) * fxCrtVig;
  return vec4(clamp(c, 0.0, 1.0), 1.0);`,
    }],
  },
  {
    id: 'fxMosaic', label: '馬賽克', icon: 'grid_view',
    onAmount: 100,
    /* 馬賽克只留「格數」一根，而且放在最外層 —— 點卡片不再進細項頁。
       hidden 是給細項頁看的：三根都藏起來，細項頁就沒東西可放、不會被打開；
       格數改由 rootParam 直接放到最外層那根滑桿上。 */
    rootParam: 'fxMosaicBlocks',
    params: [
      { id: 'fxMosaicBlocks', label: '格數', icon: 'apps', min: 5, max: 200, def: 50, hidden: true },
      { id: 'fxMosaicShape', label: '形狀', icon: 'category', min: 0, max: 100, def: 0, scale: 0.01 , hidden: true },
      { id: 'fxMosaicGap', label: '間隙', icon: 'space_bar', min: 0, max: 100, def: 0, scale: 0.01 , hidden: true },
    ],
    passes: [{
      body: `
  float n = floor(fxMosaicBlocks + 0.5);
  vec2 grid = n * vec2(1.0, uRes.y / uRes.x);
  vec2 cell = floor(uv * grid);
  vec2 f = fract(uv * grid) - 0.5;
  vec3 c = texture2D(uTex, (cell + 0.5) / grid).rgb;
  float m = mix(step(max(abs(f.x), abs(f.y)), 0.5 - fxMosaicGap * 0.5),
                1.0 - smoothstep(0.42 - fxMosaicGap * 0.4, 0.5 - fxMosaicGap * 0.4, length(f)), fxMosaicShape);
  return vec4(c * m, 1.0);`,
    }],
  },
  {
    id: 'fxGlass', label: '玻璃磚', icon: 'window',
    onAmount: 100,
    /* 最外層調格數；沒有「強度」（強度固定 100）。細項只剩折射。 */
    rootParam: 'fxGlassBlocks',
    params: [
      { id: 'fxGlassBlocks', label: '格數', icon: 'apps', min: 4, max: 60, def: 22, hidden: true },
      { id: 'fxGlassRefract', label: '折射', icon: 'lens', min: 0, max: 100, def: 100, scale: 0.01 },
      { id: 'fxGlassBevel', label: '邊緣反光', icon: 'brightness_7', min: 0, max: 100, def: 0, scale: 0.01 , hidden: true },
      { id: 'fxGlassRound', label: '圓弧度', icon: 'rounded_corner', min: 0, max: 100, def: 0, scale: 0.01 , hidden: true },
    ],
    passes: [{
      body: `
  vec2 grid = vec2(fxGlassBlocks, floor(fxGlassBlocks * uRes.y / uRes.x));
  vec2 f = fract(uv * grid) - 0.5;
  vec2 n = f * mix(2.0, smoothstep(0.0, 0.5, length(f)) / max(length(f), 1e-3) * 0.7, fxGlassRound);
  vec2 p = uv - n * fxGlassRefract * 0.06;
  vec3 c = texture2D(uTex, clamp(p, 0.0, 1.0)).rgb;
  c += smoothstep(0.34, 0.5, max(abs(f.x), abs(f.y))) * fxGlassBevel * 0.35;
  return vec4(clamp(c, 0.0, 1.0), 1.0);`,
    }],
  },
  {
    id: 'fxSharpen', label: '銳化', icon: 'deblur',
    params: [
      /* 0＝新的算法（12/26）；大於 0＝舊的（舊草稿、舊預設集存著 1，照原本的樣子顯示） */
      { id: 'fxSharpenSpread', label: '取樣距離', icon: 'straighten', min: 0, max: 6, def: 0, step: 0.5 , hidden: true },
    ],
    /* 粗細一樣跟著畫面寬度走（預覽跟存檔才會一樣，見上面 FX_REF），改的是「怎麼取附近的平均」：
       ① 舊的只看上下左右各一點，1200 萬像素時隔 4 個像素：有的細節放大 5 倍、有的完全沒放大，雜點固定放大 5 倍。
          新的把附近 24 點依遠近平均，比這個粗細小的細節都一樣放大。
       ② 只動明暗、不動顏色：不會有彩色的邊和髒點。
       ③ 小到像雜點的起伏不放大。
       ④ 邊緣的亮邊、黑邊最多超過附近最亮、最暗的六成（舊的是一倍）。 */
    passes: [{
      body: `
  if (fxSharpenSpread <= 0.0) {
    vec3 s = texture2D(uTex, uv).rgb;
    float l = luma(s), sum = 0.0, all = 0.0, lo = l, hi = l;
    vec2 d = vec2(1.0, 0.0);
    for (int i = 0; i < 24; i++) {
      d = vec2(-0.73736888 * d.x - 0.67549029 * d.y, 0.67549029 * d.x - 0.73736888 * d.y);
      float r = 1.6 * sqrt((float(i) + 0.5) / 24.0);
      float v = luma(texture2D(uTex, uv + d * r * uTexel).rgb), w = exp(-r * r / 1.125);
      sum += v * w; all += w; lo = min(lo, v); hi = max(hi, v);
    }
    float k = l - sum / all, q = k * k, room = (hi - lo) * 0.6;
    float y = clamp(l + 4.5 * k * q / (q + 0.000144), lo - room, hi + room);
    return vec4(clamp(s + (y - l), 0.0, 1.0), 1.0);
  }
  vec2 t = uTexel * fxSharpenSpread;
  vec3 c = texture2D(uTex, uv).rgb;
  vec3 n = texture2D(uTex, uv + vec2( t.x, 0.0)).rgb
         + texture2D(uTex, uv + vec2(-t.x, 0.0)).rgb
         + texture2D(uTex, uv + vec2(0.0,  t.y)).rgb
         + texture2D(uTex, uv + vec2(0.0, -t.y)).rgb;
  return vec4(clamp(c * 5.0 - n, 0.0, 1.0), 1.0);`,
    }],
  },
];

/** 全部（強度 + 各自的參數）的預設值，給 DEFAULT_PARAMS 用 */
export const FX_DEFAULTS: Record<string, number> = (() => {
  const out: Record<string, number> = {};
  for (const d of FX_DEFS) {
    out[d.id] = 0;                       // 強度預設 0 ＝ 沒開
    for (const p of d.params) out[p.id] = p.def;
  }
  return out;
})();

/** 這個特效的強度是不是 0（0 就整層跳過，不花任何時間） */
export const fxActive = (params: any, d: FxDef): boolean => (params?.[d.id] || 0) > 0;

/** 有沒有任何一個新特效開著 */
export function hasActiveFx(params: any): boolean {
  for (const d of FX_DEFS) if (fxActive(params, d)) return true;
  return false;
}

/* ================================================================
   WebGL 端
   ================================================================ */

interface Pool {
  w: number; h: number;
  src: WebGLTexture;
  texs: WebGLTexture[];
  fb: WebGLFramebuffer;
  aux?: WebGLTexture;
  narrow?: WebGLTexture;
  spillKey?: string;
  spillSeed?: WebGLTexture;
  /**
   * 上一次呼叫時最後一個特效的輸入和混合前的結果（texs 裡的編號），blendKey 一樣時才有效
   */
  blendCache?: { key: string; from: number; layerIn: number };
  /** 疊加特效的分層快取：第 j 層算完的結果（key＝來源＋前 j 層的設定） */
  layerCache?: Map<number, { key: string; tex: WebGLTexture }>;
  /** 上一次各層的設定（判斷這次是哪一層開始變了、是不是正在拖同一層） */
  lastLayerKeys?: string[];
  lastChangeAt?: number;
}

interface Ctx {
  gl: WebGLRenderingContext;
  canvas: HTMLCanvasElement;
  quad: WebGLBuffer;
  progs: Map<string, WebGLProgram>;
  maxTex: number;
  /* 貼圖與 framebuffer 留著重複用。每一幀重新配置／釋放是拖曳一開始
     會卡住的主因之一（配置 4 張全尺寸貼圖不便宜），尺寸沒變就不要動它。 */
  pool: Pool | null;
  uploadKey?: string;
  highlightKey?: string;
  highlightBins?: Float64Array;
  highlightPixels?:Uint8Array;
  gpuHistogram?:GpuHighlightHistogram|null;
  renderedKey?:string;renderedScene?:FxScene;renderedColour?:FxColourInput;
  // 只改幾何時只重新合成這張貼圖，不重跑濾鏡
  photoResult?:{key:string;texture:WebGLTexture;full?:Uint8Array;plain?:Uint8Array;amount?:number};
  lowfiHalo?:LowfiHaloMask;
  colour?:{full:WebGLTexture;plain:WebGLTexture;target:WebGLTexture;w:number;h:number;fullValue?:Uint8Array;plainValue?:Uint8Array};
  plainTex?:WebGLTexture;
  scene?: { value: FxScene; black: WebGLTexture; white: WebGLTexture; wide: boolean };
}

export type FxPlacement = { rect: number[]; uv: number[]; clip: number[];
  /** 旋轉／縮放過的物件：場景像素（左上原點）→ 照片 uv 的仿射 [a,b,c,d,e,f]，
   *  u=a·x+c·y+e、v=b·x+d·y+f（超出 0～1 夾在邊上，邊緣那一圈抗鋸齒像素才取得到顏色；
   *  照片以外的地方黑白兩張一樣、覆蓋為 0）。只給一顆物件用；有它時 rect/uv/clip 不用。 */
  affine?: number[] };
export type FxScene = { black: HTMLCanvasElement; white: HTMLCanvasElement; placements: FxPlacement[] };
const sceneContexts=new WeakMap<WebGLRenderingContext,Ctx>();
/**
 * 新特效和編輯器舊的光學效果共用最後的合成器。特效卷積核留在照片座標裡，只有這最後一步進入場景座標；
 * 中間的照片不讀回、也不在 CPU 上重新取樣
 */
function prepareFxScene(gl:WebGLRenderingContext,scene:FxScene){
 let c=sceneContexts.get(gl);
 if(!c){c={gl,canvas:gl.canvas as HTMLCanvasElement,quad:null!,progs:new Map(),pool:null,maxTex:gl.getParameter(gl.MAX_TEXTURE_SIZE)};sceneContexts.set(gl,c);}
 const program=compile(c,'__scene',SCENE_FS);if(!program)return null;
 const changed=c.scene?.value!==scene;
 if(changed){
  if(c.scene){gl.deleteTexture(c.scene.black);gl.deleteTexture(c.scene.white);}
  const wideGl=gl as any;let wide=false;
  try{wideGl.drawingBufferColorSpace='display-p3';wide=wideGl.drawingBufferColorSpace==='display-p3';}catch{}
  const upload=(canvas:HTMLCanvasElement)=>{
   const tex=makeTex(gl,canvas.width,canvas.height);gl.bindTexture(gl.TEXTURE_2D,tex);
   const pixels=canvas.getContext('2d')!.getImageData(0,0,canvas.width,canvas.height,{colorSpace:wide?'display-p3':'srgb'} as any);
   gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,0);const flipped=new Uint8ClampedArray(pixels.data.length);
   for(let y=0;y<canvas.height;y++)flipped.set(pixels.data.subarray(y*canvas.width*4,(y+1)*canvas.width*4),(canvas.height-1-y)*canvas.width*4);
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,canvas.width,canvas.height,0,gl.RGBA,gl.UNSIGNED_BYTE,flipped);return tex;
  };
  c.scene={value:scene,black:upload(scene.black),white:upload(scene.white),wide};
 }
 return {c,program,changed};
}
/** 固定的場景端點趁閒置上傳，絕不放在第一次點特效時 */
export function warmFxScene(surface:HTMLCanvasElement,scene:FxScene){
 const c=getCtx(surface);if(c)prepareFxScene(c.gl,scene);
}
export function composeFxScene(gl:WebGLRenderingContext,photo:WebGLTexture,scene:FxScene):boolean{
 const ready=prepareFxScene(gl,scene);if(!ready)return false;
 const {c,program,changed}=ready;
 gl.useProgram(program);
 for(const [unit,name,tex] of [[0,'uPhoto',photo],[1,'uBlack',c.scene!.black],[2,'uWhite',c.scene!.white]] as const){gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,tex);gl.uniform1i(uniformLocation(gl,program,name),unit);}
 gl.uniform2f(uniformLocation(gl,program,'uScene'),scene.black.width,scene.black.height);gl.uniform1f(uniformLocation(gl,program,'uWide'),c.scene!.wide?1:0);
 gl.uniform1i(uniformLocation(gl,program,'uCount'),Math.min(8,scene.placements.length));
 for(let i=0;i<Math.min(8,scene.placements.length);i++){const p=scene.placements[i];for(const [name,values] of [['uRect',p.rect],['uCrop',p.uv],['uClip',p.clip]] as const)gl.uniform4fv(uniformLocation(gl,program,`${name}[${i}]`),values);
  const a=p.affine;gl.uniform4f(uniformLocation(gl,program,`uAffU[${i}]`),a?a[0]:0,a?a[2]:0,a?a[4]:0,a?1:0);gl.uniform4f(uniformLocation(gl,program,`uAffV[${i}]`),a?a[1]:0,a?a[3]:0,a?a[5]:0,0);}
 gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,scene.black.width,scene.black.height);gl.drawArrays(gl.TRIANGLES,0,3);gl.flush();
 if(changed)gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
 return true;
}
export function disposeFxScene(gl:WebGLRenderingContext){const c=sceneContexts.get(gl);if(!c)return;if(c.scene){gl.deleteTexture(c.scene.black);gl.deleteTexture(c.scene.white);}c.progs.forEach(p=>gl.deleteProgram(p));sceneContexts.delete(gl);}
const SCENE_FS = `precision highp float;
varying vec2 vUv;uniform sampler2D uPhoto;uniform sampler2D uBlack;uniform sampler2D uWhite;
uniform vec2 uScene;uniform vec4 uRect[8];uniform vec4 uCrop[8];uniform vec4 uClip[8];uniform vec4 uAffU[8];uniform vec4 uAffV[8];uniform int uCount;uniform float uWide;
vec3 linearize(vec3 c){return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c));}
vec3 encode(vec3 c){return mix(c*12.92,1.055*pow(max(c,vec3(0.)),vec3(1./2.4))-.055,step(vec3(.0031308),c));}
void main(){vec2 point=vec2(vUv.x,1.-vUv.y)*uScene;vec2 sampleUv=vec2(0.);bool found=false;
for(int i=0;i<8;i++){if(i>=uCount)break;vec4 r=uRect[i];vec4 clip=uClip[i];
if(uAffU[i].w>.5){sampleUv=clamp(vec2(dot(uAffU[i].xy,point)+uAffU[i].z,dot(uAffV[i].xy,point)+uAffV[i].z),0.,1.);found=true;}
else if(point.x>=clip.x&&point.y>=clip.y&&point.x<=clip.x+clip.z&&point.y<=clip.y+clip.w){sampleUv=uCrop[i].xy+(point-r.xy)/r.zw*uCrop[i].zw;found=true;}}
vec4 black=texture2D(uBlack,vUv);vec3 coverage=max(vec3(0.),texture2D(uWhite,vUv).rgb-black.rgb);
vec3 photo=texture2D(uPhoto,vec2(sampleUv.x,1.-sampleUv.y)).rgb;
if(uWide>.5)photo=encode(mat3(.82259287,.03319951,.01708535,.17753395,.96678350,.07239572,0.,0.,.91030148)*linearize(photo));
gl_FragColor=vec4(clamp(black.rgb+(found?coverage*photo:vec3(0.)),0.,1.),black.a);}`;

let ctxCache: Ctx | null = null;
let ctxFailed = false;
const surfaces=new WeakMap<HTMLCanvasElement,Ctx>();
const watchedSurfaces=new WeakSet<HTMLCanvasElement>();

function getCtx(surface?:HTMLCanvasElement): Ctx | null {
  const previous=surface?surfaces.get(surface):ctxCache;
  const lost=!!previous?.gl.isContextLost();
  if(previous&&!lost)return previous;
  if(previous&&lost){
    // 使用另一個特效時，WebKit 可能收掉比較舊的 context。回傳那個已經失效的快取會讓之後的畫格默默跳過特效，
    // 所以用新的儲存重來，不等可能不會來的 restored 事件
    disposeFxScene(previous.gl);
    /* 畫面上的那張 surface 被收走 context 時，不能偷偷換成一張不在畫面上的新畫布：
       之後每一格都畫進那張看不到的畫布、還回報成功，畫面就卡在舊的那一格
       （按鈕顯示選中但沒套用）。回 null，讓呼叫端走 2D 的備用路徑。 */
    if(surface){surfaces.delete(surface);return null;}
    previous.canvas.remove();previous.canvas.width=previous.canvas.height=1;
    ctxCache=null;ctxFailed=false;
  }
  if (!surface && ctxFailed) return null;
  if (!surface && ctxCache) return ctxCache;
  try {
    const canvas = surface ? surface : document.createElement('canvas');
    if(!watchedSurfaces.has(canvas)){
      watchedSurfaces.add(canvas);
      canvas.addEventListener('webglcontextlost',e=>e.preventDefault());
      canvas.addEventListener('webglcontextrestored',()=>{const old=surface?surfaces.get(surface):ctxCache;if(old?.canvas!==canvas)return;disposeFxScene(old.gl);if(surface)surfaces.delete(surface);else{ctxCache=null;ctxFailed=false;}});
    }
    const gl = surfaceGl(canvas);
    if (!gl) { if(!surface)ctxFailed = true; return null; }
    const quad = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const context = { gl, canvas, quad, progs: new Map(), maxTex: gl.getParameter(gl.MAX_TEXTURE_SIZE), pool: null };
    if(surface){surfaces.set(surface,context);if(fxSurfaceLog)fxSurfaceLog.push(new WeakRef(surface));}else ctxCache=context;
    return context;
  } catch {
    if(!surface)ctxFailed = true;
    return null;
  }
}


/**
 * 有別的東西（顯示柔光、光暈、漏光的 HalationLayer）畫在這張畫布上了：
 * 特效「這一格已經顯示過」的捷徑不能跳過下一次繪製
 */
export function invalidateFxSurface(canvas:HTMLCanvasElement){
 const c=surfaces.get(canvas);if(!c)return;
 c.renderedKey=undefined;c.renderedScene=undefined;c.renderedColour=undefined;c.photoResult=undefined;
}

/**
 * 拍完原圖快照後放掉照片大小的儲存，保留編譯好的程式，下次編輯不必再編譯同樣的著色器
 */
export function compactFxSurface(canvas:HTMLCanvasElement){
 const c=surfaces.get(canvas);if(!c)return;const {gl,pool}=c;
 c.uploadKey=undefined;c.highlightKey=undefined;c.highlightBins=undefined;
 c.renderedKey=undefined;c.renderedScene=undefined;c.renderedColour=undefined;
 c.photoResult=undefined;
 c.highlightPixels=undefined;
 c.gpuHistogram?.dispose();c.gpuHistogram=undefined;
 c.lowfiHalo?.dispose(gl);c.lowfiHalo=undefined;
 if(c.colour){for(const t of [c.colour.full,c.colour.plain,c.colour.target])gl.deleteTexture(t);c.colour=undefined;}
 disposeFxScene(gl);
 if(c.scene){gl.deleteTexture(c.scene.black);gl.deleteTexture(c.scene.white);c.scene=undefined;}
 if(c.plainTex){gl.deleteTexture(c.plainTex);c.plainTex=undefined;}
 if(pool){gl.deleteTexture(pool.src);pool.texs.forEach(t=>gl.deleteTexture(t));if(pool.aux)gl.deleteTexture(pool.aux);if(pool.narrow)gl.deleteTexture(pool.narrow);if(pool.spillSeed)gl.deleteTexture(pool.spillSeed);gl.deleteFramebuffer(pool.fb);c.pool=null;}
 c.canvas.width=c.canvas.height=canvas.width=canvas.height=1;
}
/** 存檔算完後馬上把大尺寸的暫存貼圖還回去（存檔尺寸一張就 48～64MB）：
    留著的話接著再存一張、或切到別的畫面，iPhone 的 GPU 記憶體會不夠而讓 Safari 崩潰。
    預覽尺寸的照常留著（下一次預覽直接用）。 */
export function releaseLargeFxBuffers(surface?:HTMLCanvasElement){
 const c=getCtx(surface);if(!c)return;const {gl,pool}=c;
 if(pool&&pool.w*pool.h>LAYER_CACHE_MAX_PX){
  if(pool.src!==c.plainTex)gl.deleteTexture(pool.src);
  pool.texs.forEach(t=>gl.deleteTexture(t));
  for(const t of [pool.aux,pool.narrow,pool.spillSeed])if(t)gl.deleteTexture(t);
  if(pool.layerCache)for(const e of pool.layerCache.values())gl.deleteTexture(e.tex);
  gl.deleteFramebuffer(pool.fb);
  c.pool=null;c.uploadKey=undefined;
 }
 if(c.colour&&c.colour.w*c.colour.h>LAYER_CACHE_MAX_PX){for(const t of [c.colour.full,c.colour.plain,c.colour.target])gl.deleteTexture(t);c.colour=undefined;}
 if(c.canvas.width*c.canvas.height>LAYER_CACHE_MAX_PX){c.canvas.width=c.canvas.height=1;}
 c.renderedKey=undefined;c.renderedScene=undefined;c.renderedColour=undefined;
}

/** 回主頁／記憶體吃緊：共用的特效畫布（沒有指定 surface 的那一個）整份暫存還回去。
    下一次用到時照常重建（跟 releaseLargeFxBuffers 一樣，只是不看大小） */
function releaseSharedFx(){
 const c=ctxCache;if(!c||c.gl.isContextLost())return;const {gl,pool}=c;
 if(pool){if(pool.src!==c.plainTex)gl.deleteTexture(pool.src);pool.texs.forEach(t=>gl.deleteTexture(t));
  for(const t of [pool.aux,pool.narrow,pool.spillSeed])if(t)gl.deleteTexture(t);
  if(pool.layerCache)for(const e of pool.layerCache.values())gl.deleteTexture(e.tex);
  gl.deleteFramebuffer(pool.fb);c.pool=null;c.uploadKey=undefined;}
 if(c.colour){for(const t of [c.colour.full,c.colour.plain,c.colour.target])gl.deleteTexture(t);c.colour=undefined;}
 c.canvas.width=c.canvas.height=1;
 c.renderedKey=undefined;c.renderedScene=undefined;c.renderedColour=undefined;
}
registerTrim('shared-fx-surface',releaseSharedFx);

/* 專業測試（原生比對）用：記下這段期間開過的特效畫布，做完一起收（一次比 54 組，每組各開一張 WebGL 畫布，
   12/5 實機回主頁後還留 28 張／40MB／GPU 33MB 一路帶到後面的拼圖項目）。一般使用不會打開 */
let fxSurfaceLog:WeakRef<HTMLCanvasElement>[]|null=null;
export function startFxSurfaceLog(){fxSurfaceLog=typeof WeakRef!=='undefined'?[]:null;}
export function disposeLoggedFxSurfaces(){const l=fxSurfaceLog;fxSurfaceLog=null;if(!l)return 0;let n=0;for(const r of l){const c=r.deref();if(c&&surfaces.has(c)&&!c.isConnected){disposeFxSurface(c);n++;}}return n;}
/** 回 false＝這張畫布不歸這裡管（只調色、沒開過特效），呼叫端要自己收 */
export function disposeFxSurface(canvas:HTMLCanvasElement){
 const c=surfaces.get(canvas);if(!c)return false;const {gl,pool}=c;
 c.lowfiHalo?.dispose(gl);
 c.gpuHistogram?.dispose();
 if(c.colour)for(const t of [c.colour.full,c.colour.plain,c.colour.target])gl.deleteTexture(t);
 disposeFxScene(gl);
 if(c.scene){gl.deleteTexture(c.scene.black);gl.deleteTexture(c.scene.white);}
 if(c.plainTex)gl.deleteTexture(c.plainTex);
 if(pool){gl.deleteTexture(pool.src);pool.texs.forEach(t=>gl.deleteTexture(t));if(pool.aux)gl.deleteTexture(pool.aux);if(pool.narrow)gl.deleteTexture(pool.narrow);if(pool.spillSeed)gl.deleteTexture(pool.spillSeed);gl.deleteFramebuffer(pool.fb);}
  c.progs.forEach(p=>gl.deleteProgram(p));gl.deleteBuffer(c.quad);surfaces.delete(canvas);c.canvas.remove();c.canvas.width=c.canvas.height=canvas.width=canvas.height=1;
 // 明確釋放過的畫布絕不重用。原生的 context 也一起放掉，不等手機 Safari 不確定什麼時候才跑的回收（實驗開關見 releaseSharedGl）
 releaseSharedGl(gl);return true;
}

type Building = { p: WebGLProgram; v: WebGLShader; f: WebGLShader };
const building = new WeakMap<WebGLRenderingContext, Map<string, Building>>();
/** 把編譯、連結丟給顯示卡就走，不問結果 —— 問結果那一下主執行緒會停下來等它編完（iPhone 上一支幾十毫秒） */
function begin(c: Ctx, key: string, fs: string): Building {
  const { gl } = c, list = building.get(gl) ?? building.set(gl, new Map()).get(gl)!, had = list.get(key);
  if (had) return had;
  const mk = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const v = mk(gl.VERTEX_SHADER, VS), f = mk(gl.FRAGMENT_SHADER, fs), p = gl.createProgram()!;
  gl.attachShader(p, v); gl.attachShader(p, f);
  gl.bindAttribLocation(p, 0, 'aPos');
  gl.linkProgram(p);
  const b = { p, v, f }; list.set(key, b);
  return b;
}
function compile(c: Ctx, key: string, fs: string): WebGLProgram | null {
  const hit = c.progs.get(key);
  if (hit) return hit;
  const { gl } = c, { p, v, f } = begin(c, key, fs);
  building.get(gl)!.delete(key);
  const linked = gl.getProgramParameter(p, gl.LINK_STATUS);
  if (!linked) console.warn('[glEffects] shader failed:', gl.getShaderInfoLog(v), gl.getShaderInfoLog(f), gl.getProgramInfoLog(p));
  gl.deleteShader(v); gl.deleteShader(f);
  if (!linked) { gl.deleteProgram(p); return null; }
  c.progs.set(key, p);
  return p;
}

/** 一趟 pass 的完整片段著色器：共用工具 + 這個特效的 uniform + effect()。
    影片那條路（utils/videoGl）用的是同一支，所以照片與影片跑的是同一份著色器。 */
export function fxPassSource(d: FxDef, pass: FxPass): string {
  const uniforms = d.params.map(p => `uniform float ${p.id};`).join('\n');
  return `${GLSL_HEADER}\n${uniforms}\nvec4 effect(vec2 uv){${pass.body}\n}\nvoid main(){ gl_FragColor = effect(vUv); }`;
}

function makeTex(gl: WebGLRenderingContext, w: number, h: number): WebGLTexture {
  const previous=gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture|null;
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindTexture(gl.TEXTURE_2D,previous);
  return t;
}

/** 分層快取只在這個面積以內使用（預覽尺寸）；存檔的大尺寸不用，避免 GPU 記憶體爆掉 */
const LAYER_CACHE_MAX_PX = 4_500_000;

function getPool(c: Ctx, w: number, h: number): Pool {
  const { gl } = c;
  if (c.pool && c.pool.w === w && c.pool.h === h) return c.pool;
  if (c.pool) {
    gl.deleteFramebuffer(c.pool.fb);
    gl.deleteTexture(c.pool.src);
    if(c.pool.aux)gl.deleteTexture(c.pool.aux);
    if(c.pool.narrow)gl.deleteTexture(c.pool.narrow);
    if(c.pool.spillSeed)gl.deleteTexture(c.pool.spillSeed);
    for (const t of c.pool.texs) gl.deleteTexture(t);
    if(c.pool.layerCache)for(const e of c.pool.layerCache.values())gl.deleteTexture(e.tex);
  }
  c.pool = {
    w, h,
    src: c.plainTex || makeTex(gl, w, h),
    texs: [makeTex(gl, w, h), makeTex(gl, w, h), makeTex(gl, w, h)],
    fb: gl.createFramebuffer()!,
  };
  c.plainTex=undefined; // 直接轉移擁有權，不再多留第五張全尺寸貼圖
  return c.pool;
}

/**
 * 沒編輯和編輯過的照片都放在同一張合成畫布上。
 * WebKit 上 Canvas2D 和 WebGL 圖層對小數的 CSS 原點點陣化方式可能不同，在兩者之間切換不能改變照片的構圖。
 * 這是原解析度的原樣複製，不是降畫質的代理
 */
export function presentFxSource(ctx:CanvasRenderingContext2D,w:number,h:number,surface:HTMLCanvasElement,sourceCanvas?:HTMLCanvasElement|GpuImage):boolean{
 const c=getCtx(surface);if(!c||c.gl.isContextLost()||w>c.maxTex||h>c.maxTex||w<2||h<2)return false;
 const {gl}=c;
 try{
  if(surface.width!==w)surface.width=w;if(surface.height!==h)surface.height=h;
  const program=compile(c,'__present_source','precision highp float;varying vec2 vUv;uniform sampler2D uTex;void main(){gl_FragColor=texture2D(uTex,vUv);}');
  if(!program)return false;
  if(sourceCanvas&&'texture' in sourceCanvas){
   // 已經是這個 context 裡的貼圖（色彩階段的結果），直接畫
   gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,sourceCanvas.texture);
  }else{
   const source=c.pool?.w===w&&c.pool?.h===h?c.pool.src:(c.plainTex ||= makeTex(gl,w,h));
   gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,source);
   gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,1);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,(sourceCanvas as HTMLCanvasElement|undefined)||ctx.canvas);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,0);
  }
  c.uploadKey=undefined; // 後面的特效不能沿用前一次繪製的來源鍵
  c.renderedKey=undefined;
  c.photoResult=undefined;
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,w,h);gl.disable(gl.BLEND);gl.disable(gl.DEPTH_TEST);gl.disable(gl.DITHER);
  gl.bindBuffer(gl.ARRAY_BUFFER,c.quad);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
  const dirty = sourceCanvas && 'texture' in sourceCanvas ? sourceCanvas.dirty : undefined;
  if (dirty) { gl.enable(gl.SCISSOR_TEST); gl.scissor(dirty.x, h - dirty.y - dirty.h, dirty.w, dirty.h); }
  try { gl.useProgram(program);gl.uniform1i(uniformLocation(gl,program,'uTex'),0);gl.drawArrays(gl.TRIANGLES,0,3);gl.flush();return true; }
  finally { if (dirty) gl.disable(gl.SCISSOR_TEST); }
 }catch{return false;}
}

/** 這個特效要用到的著色器（名字、原始碼） */
const fxShaders = (d: FxDef): [string, string][] => [
  ['__copy', `${GLSL_HEADER}\nvoid main(){ gl_FragColor = vec4(texture2D(uTex, vUv).rgb, 1.0); }`],
  ['__blend', BLEND_FS], ['__residentColour', FX_COLOUR_SHADER],
  ...(d.id === 'fxLowfi' ? [['__lowfiHaloSeed', LOWFI_HALO_SEED], ['__lowfiHaloBlur', LOWFI_HALO_BLUR]] as [string, string][] : []),
  ...d.passes.map((pass, i) => [`${d.id}#${i}`, fxPassSource(d, pass)] as [string, string]),
];
/** 空檔預熱的前半：先把這個特效的著色器丟給顯示卡去編，等它編好才回來（這段時間主執行緒完全空著）。
 *  之後再叫 warmFx 就只是收結果，不會停下來等 */
export async function startFx(fxId: string, surface: HTMLCanvasElement | undefined, stale: () => boolean): Promise<void> {
  const d = FX_DEFS.find(x => x.id === fxId), c = d && getCtx(surface);
  if (!d || !c) return;
  const { gl } = c, todo = fxShaders(d).filter(([k]) => !c.progs.has(k)).map(([k, fs]) => begin(c, k, fs));
  if (!todo.length) return;
  gl.flush();
  const ext = gl.getExtension('KHR_parallel_shader_compile');
  for (let n = 0; n < 40; n++) {
    await new Promise(r => setTimeout(r, 50));
    if (stale() || gl.isContextLost()) return;
    if (ext ? todo.every(b => gl.getProgramParameter(b.p, ext.COMPLETION_STATUS_KHR) !== false) : n >= 3) return;
  }
}
/**
 * 先把某個特效的著色器編好。
 * 第一次拖滑桿才編譯＋連結會卡一下，所以展開某個特效的參數列時就先叫這支。
 */
export function warmFx(fxId: string, surface?: HTMLCanvasElement): void {
  if(fxId==='fxLowfi')void warmLowfiLut().catch(()=>{});
  const d = FX_DEFS.find(x => x.id === fxId);
  if (!d) return;
  const c = getCtx(surface);
  if (!c) return;
  try {
    const all = fxShaders(d);
    for (const [k, fs] of all) if (!c.progs.has(k)) begin(c, k, fs);   // 全部先送出去再一支一支收，才不會編一支等一支
    const progs = all.map(([k, fs]) => compile(c, k, fs)).slice(-d.passes.length);
    /* 編好、連結好還不夠：iPhone 的 WebGL（底下是 Metal）要到「第一次真的拿它畫」才建 GPU
       管線，那一下動輒幾百毫秒 —— 第一次點柔光ll 那段等待大半是它。這裡用一張 4×4 的
       私用小畫布每支畫一次，把那一步提前在空檔做掉。畫的是自己的小緩衝，畫面上什麼都不會變；
       畫完把 framebuffer／viewport／程式原樣還回去。 */
    if (surface) warmDraw(c, progs);
    // 柔光ll 第一次用到時還要建「亮部直方圖」那組 GPU 程式（選亮部用）：一併先建好
    if (fxId === 'fxExposureSpill' && c.gpuHistogram === undefined) c.gpuHistogram = GpuHighlightHistogram.create(c.gl as WebGL2RenderingContext);
  } catch { /* 預熱失敗就算了，真的要用的時候還會再編一次 */ }
}
const warmTargets = new WeakMap<WebGLRenderingContext, { tex: WebGLTexture; fb: WebGLFramebuffer }>();
function warmDraw(c: Ctx, progs: (WebGLProgram | null)[]) {
  const { gl } = c;
  let t = warmTargets.get(gl);
  if (!t) {
    const tex = gl.createTexture()!, fb = gl.createFramebuffer()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 4, 4, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    /* 建完就解開：不然它還掛在當時那個貼圖槽上，預熱畫的時候「讀自己、寫自己」，Safari 會把那一筆丟掉並報 feedback loop */
    gl.bindTexture(gl.TEXTURE_2D, null);
    t = { tex, fb }; warmTargets.set(gl, t);
  }
  const prevFb = gl.getParameter(gl.FRAMEBUFFER_BINDING), prevVp = gl.getParameter(gl.VIEWPORT) as Int32Array;
  const prevProg = gl.getParameter(gl.CURRENT_PROGRAM), prevTex = gl.getParameter(gl.TEXTURE_BINDING_2D), prevUnit = gl.getParameter(gl.ACTIVE_TEXTURE);
  try {
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
    gl.viewport(0, 0, 4, 4);
    gl.bindBuffer(gl.ARRAY_BUFFER, c.quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.activeTexture(gl.TEXTURE0);
    for (const p of progs) {
      if (!p) continue;
      gl.useProgram(p);
      // 讀自己（4×4 那張）以外的貼圖都交給驅動的預設；只是要它真的跑一次
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  } finally {
    gl.bindFramebuffer(gl.FRAMEBUFFER, prevFb); gl.viewport(prevVp[0], prevVp[1], prevVp[2], prevVp[3]);
    gl.useProgram(prevProg); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, prevTex); gl.activeTexture(prevUnit);
  }
}

/**
 * 把 2D 畫布上的內容跑過所有開著的新特效，再畫回同一張畫布。
 * 沒有任何特效開著、或這台裝置拿不到 WebGL，就原封不動什麼都不做。
 */
let histCanvas:HTMLCanvasElement|null=null;
const arrayIds=new WeakMap<object,number>();let nextArrayId=1;
const arrayId=(a:object)=>{let id=arrayIds.get(a);if(!id){id=nextArrayId++;arrayIds.set(a,id);}return id;};
export function applyGlEffects(
  ctx2d: CanvasRenderingContext2D,
  w: number,
  h: number,
  params: any,
  sourceKey?: string,
  surface?: HTMLCanvasElement,
  /** 只給像素回歸檢查用：保留原本的繪製流程 */
  auditReference = false,
  scene?: FxScene,
  colour?:FxColourInput,
  /**
   * 從這張畫布讀照片，不從 ctx2d.canvas 讀（例如拖動時色彩 GPU 自己的畫布），知道亮度直方圖的話一起給
   */
  sourceOverride?:{canvas?:HTMLCanvasElement;image?:GpuImage;bins?:Float64Array|null;
    /**
     * 結果寫進這張畫布 context 裡的這張貼圖（同樣大小），不顯示
     */
    toTexture?:WebGLTexture},
): HTMLCanvasElement | undefined {
  const active = FX_DEFS.filter(d => fxActive(params, d));
  if (!active.length || w < 2 || h < 2) return;

  const c = getCtx(surface);
  if (!c || c.gl.isContextLost()) return;
  const { gl } = c;
  // 超過這台裝置的貼圖上限就放棄（導出超大圖時可能發生），不要畫出壞掉的結果
  if (w > c.maxTex || h > c.maxTex) return;

  const outputW=scene?.black.width||w,outputH=scene?.black.height||h;
  const photoKey=sourceKey?`${sourceKey}|${w}x${h}|${JSON.stringify(params)}`:undefined;
  const renderKey=sourceKey?`${sourceKey}|${w}x${h}|${JSON.stringify(params)}|${JSON.stringify(scene?.placements)}`:undefined;
  // 分頁或選取的重畫不算改特效。保留已經畫好的完整畫質畫格，不要每個特效再跑一遍
  const toTexture=sourceOverride?.toTexture;
  if(!toTexture&&renderKey&&c.renderedKey===renderKey&&c.renderedScene===scene&&c.renderedColour===colour&&c.canvas.width===outputW&&c.canvas.height===outputH)return c.canvas;
  if(!toTexture){
    if(c.canvas.width!==outputW)c.canvas.width = outputW;
    if(c.canvas.height!==outputH)c.canvas.height = outputH;
  }
  if(scene&&!auditReference&&photoKey&&c.photoResult?.key===photoKey&&c.photoResult.full===colour?.full&&c.photoResult.plain===colour?.plain&&c.photoResult.amount===colour?.amount&&c.pool?.w===w&&c.pool.h===h){
    if(composeFxScene(gl,c.photoResult.texture,scene)){
      c.renderedKey=renderKey;c.renderedScene=scene;c.renderedColour=colour;
      return c.canvas;
    }
  }
  c.photoResult=undefined;
  gl.viewport(0, 0, w, h);

  // 貼圖與 framebuffer 都是重複使用的，尺寸沒變就不重配
  const pool = getPool(c, w, h);
  const { src: rawTex, texs, fb } = pool;
  let srcTex=rawTex;

  // 來源：把 2D 畫布上傳進來源貼圖
  const uploadKey=sourceKey ? `${w}x${h}|${sourceKey}` : undefined;
  const auditStart=import.meta.env.DEV?performance.now():0;
  let spillSelection:{cutoff:number;tie:number}|undefined;
  let spillSelectionTexture:WebGLTexture|null=null;
  const image=sourceOverride?.image;
  const spillOn=active.some(d=>d.id==='fxExposureSpill');
  /* 亮部百分位數在 GPU 上從特效讀的那張貼圖算（精確、每個像素都算），不管照片從哪裡來。完全不讀回，
     拖動中和放開後選到的亮部一樣 */
  if(spillOn&&c.gpuHistogram===undefined)c.gpuHistogram=GpuHighlightHistogram.create(gl);
  const gpuSpill=spillOn&&!!c.gpuHistogram;
  if(!colour&&spillOn&&!gpuSpill&&!image){
    // 每張照片或色彩結果快取一次。拖範圍只查 256 格，絕不讀回或分析 GPU 影像
    if(!uploadKey||c.highlightKey!==uploadKey||!c.highlightBins){
      /* 照片亮度的百分位數。呼叫端有的話直接給；沒有的話從 128px 的複本讀。
         在這裡對原解析度 getImageData 會讓每一格色彩滑桿都卡住 */
      if(sourceOverride?.bins)c.highlightBins=sourceOverride.bins;
      else{
        const k=Math.min(1,128/Math.max(w,h)),hw=Math.max(1,Math.round(w*k)),hh=Math.max(1,Math.round(h*k));
        const hc=(histCanvas ||=document.createElement('canvas'));if(hc.width!==hw)hc.width=hw;if(hc.height!==hh)hc.height=hh;
        const hx=hc.getContext('2d',{willReadFrequently:true})!;hx.imageSmoothingQuality='high';hx.drawImage(sourceOverride?.canvas||ctx2d.canvas,0,0,hw,hh);
        c.highlightBins=highlightHistogram(hx.getImageData(0,0,hw,hh).data);
      }
      c.highlightKey=uploadKey;
    }
    spillSelection=selectHighlights(c.highlightBins,params.fxSpillRange??20);
  }
  const rawUploadKey=colour?`${w}x${h}|${colour.sourceKey}`:uploadKey;
  if(image){srcTex=image.texture;c.uploadKey=undefined;}
  else if(!rawUploadKey || c.uploadKey!==rawUploadKey){
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D, srcTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sourceOverride?.canvas||ctx2d.canvas);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    c.uploadKey=rawUploadKey;
  }
  const auditUpload=import.meta.env.DEV?performance.now()-auditStart:0;
  let auditHalo=0;
  let auditHistogram=0;

  const cleanup = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); };

  gl.bindBuffer(gl.ARRAY_BUFFER, c.quad);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.disable(gl.BLEND);
  gl.disable(gl.DEPTH_TEST);

  const drawTo = (target: WebGLTexture | null) => {
    if (target) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const bind = (prog: WebGLProgram, texMain: WebGLTexture, texSrc: WebGLTexture) => {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texMain);
    gl.uniform1i(uniformLocation(gl,prog, 'uTex'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, texSrc);
    gl.uniform1i(uniformLocation(gl,prog, 'uSrc'), 1);
    gl.uniform2f(uniformLocation(gl,prog, 'uRes'), w, h);
    // 基準像素：橫向 1/REF，縱向換算成同樣的實際距離
    gl.uniform2f(uniformLocation(gl,prog, 'uTexel'), 1 / REF, (w / h) / REF);
    gl.uniform2f(uniformLocation(gl,prog, 'uRefRes'), REF, REF * h / w);
    gl.uniform1f(uniformLocation(gl,prog, 'uTime'), 0);
  };

  /* 只改最後一個特效的強度（它的主滑桿）時，那個特效算的東西都不變：強度是在最後跟特效的輸入混合時才套。
     上一次的兩張圖都還在池裡，所以只重畫那次混合，像素跟完整繪製一樣，
     不必每一格重跑所有模糊、光暈（漏光是在自己的步驟裡套強度，不適用） */
  const last=active[active.length-1];
  const blendKey=!auditReference&&rawUploadKey&&!last.handlesAmount&&last.id!=='fxExposureSpill'
    ? JSON.stringify([rawUploadKey,image?1:0,colour?[arrayId(colour.full),arrayId(colour.plain),colour.amount]:0,w,h,
        active.map(d=>[d.id,d===last?0:params[d.id],...d.params.map(p=>params[p.id]??p.def)])])
    : undefined;
  const blendHit=!!blendKey&&pool.blendCache?.key===blendKey;
  /* ── 疊加特效的分層快取 ──
     不要每改一個特效（開一個新的、拖某一個的滑桿）就整串特效從頭重算一次，
     疊越多就越慢。現在每一層算完的結果會留著（key＝來源照片＋前面每一層的設定），
     下一次只要前面幾層沒變，就直接從快取那一層接著算，前面的全部跳過。
     例：疊了 6 個特效，開第 7 個（排在後面）只要算 1 層，不是 7 層。
     拖滑桿時（同一層連續在變）不寫快取，避免每一格多複製好幾張；開／關、換一個特效時才寫。
     最多留 4 層（全解析度貼圖，顧記憶體）。
     只在預覽尺寸（≤ 約 450 萬像素）用：存檔是原尺寸（1200～1600 萬像素），一張貼圖就 48～64MB，
     再多 4 張快取會讓 iPhone 的 GPU 記憶體爆掉、Safari 直接崩潰（套著特效存檔閃退就是這個）；
     存檔本來就只算一次，快取也用不到。 */
  const layerBase=!auditReference&&rawUploadKey&&!toTexture&&w*h<=LAYER_CACHE_MAX_PX
    ? JSON.stringify([rawUploadKey,image?1:0,colour?[arrayId(colour.full),arrayId(colour.plain),colour.amount]:0,w,h]) : undefined;
  const layerKeys:string[]=[];
  if(layerBase){let acc=layerBase;for(const d of active){acc+='|'+JSON.stringify([d.id,params[d.id],...d.params.map(p=>params[p.id]??p.def)]);layerKeys.push(acc);}}
  let firstChange=0;
  if(layerBase&&pool.lastLayerKeys){while(firstChange<layerKeys.length&&layerKeys[firstChange]===pool.lastLayerKeys[firstChange])firstChange++;}
  /* 同一層連續在變（拖滑桿）：上一次也是從這一層開始變 */
  const dragging=!!layerBase&&pool.lastChangeAt===firstChange&&firstChange<layerKeys.length&&(pool.lastLayerKeys?.length===layerKeys.length);
  if(layerBase){pool.lastLayerKeys=layerKeys;pool.lastChangeAt=firstChange;}
  let resumeAt=-1;
  if(layerBase&&!blendHit&&pool.layerCache){
    for(let j=active.length-2;j>=0;j--){const e=pool.layerCache.get(j);if(e&&e.key===layerKeys[j]){resumeAt=j;break;}}
  }
  /* 從快取接著算時，後面沒有要用原始來源的特效（低保真光暈、溢光要看原圖亮部）就連顏色那一趟也省掉 */
  const needSource=active.slice(resumeAt+1).some(d=>d.id==='fxLowfi'||d.id==='fxExposureSpill');
  const skipHead=resumeAt>=0&&!needSource;
  try {
    if(colour&&!blendHit&&!skipHead){
      if(c.colour&&(c.colour.w!==w||c.colour.h!==h)){for(const t of [c.colour.full,c.colour.plain,c.colour.target])gl.deleteTexture(t);c.colour=undefined;}
      c.colour ||= {full:makeTex(gl,1089,33),plain:makeTex(gl,1089,33),target:makeTex(gl,w,h),w,h};
      const p=compile(c,'__residentColour',FX_COLOUR_SHADER);if(!p)return;
      gl.useProgram(p);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,rawTex);gl.uniform1i(uniformLocation(gl,p,'uTex'),0);
      for(const [unit,name,field] of [[4,'uFull','full'],[5,'uPlain','plain']] as const){
        gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,c.colour[field]);
        const identity=field==='full'?'fullValue':'plainValue';
        if(c.colour[identity]!==colour[field]){gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,0);gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,1089,33,gl.RGBA,gl.UNSIGNED_BYTE,colourAtlas(colour[field]));c.colour[identity]=colour[field];}
        gl.uniform1i(uniformLocation(gl,p,name),unit);
      }
      gl.uniform1f(uniformLocation(gl,p,'uMix'),colour.amount);drawTo(c.colour.target);srcTex=c.colour.target;
    }
    if(spillOn&&!blendHit&&!skipHead&&(gpuSpill||colour||(image&&!sourceOverride?.bins))){
      const histogramStart=import.meta.env.DEV?performance.now():0;
      if(c.gpuHistogram)spillSelectionTexture=c.gpuHistogram.prepare(srcTex,w,h,uploadKey,params.fxSpillRange??20,c.quad,(key,fs)=>compile(c,key,fs));
      gl.bindBuffer(gl.ARRAY_BUFFER,c.quad);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);gl.viewport(0,0,w,h);
      if(!spillSelectionTexture){
        if(!uploadKey||c.highlightKey!==uploadKey||!c.highlightBins){
          gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,srcTex,0);
          if(c.highlightPixels?.length!==w*h*4)c.highlightPixels=new Uint8Array(w*h*4);
          gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,c.highlightPixels);c.highlightBins=highlightHistogram(c.highlightPixels);
          c.highlightKey=uploadKey;
        }
        spillSelection=selectHighlights(c.highlightBins,params.fxSpillRange??20);
      }
      if(import.meta.env.DEV)auditHistogram=performance.now()-histogramStart;
    }else if(spillOn&&image&&sourceOverride?.bins)spillSelection=selectHighlights(sourceOverride.bins,params.fxSpillRange??20);
    let gpuHalo=false;
    /* 低保真的光暈遮罩一律在 GPU 上算（跟 CPU 那份同樣的 800px 亮部、同樣的盒狀模糊與進位）。
       不只拼圖底圖這樣做；編輯頁每換一次來源就把整張讀回 CPU 再算一次。 */
    if(!auditReference&&!skipHead&&active.some(d=>d.id==='fxLowfi')){
      c.lowfiHalo ||= new LowfiHaloMask();
      gpuHalo=c.lowfiHalo.prepareGpu(gl,srcTex,w,h,uploadKey,fb,(key,fs)=>compile(c,key,fs));
    }
    // 目前的畫面放在 texs[0]
    const copy = compile(c, '__copy', `${GLSL_HEADER}\nvoid main(){ gl_FragColor = vec4(texture2D(uTex, vUv).rgb, 1.0); }`);
    if (!copy) { cleanup(); return; }
    let cur = 0;   // 目前畫面所在的 index
    const saveLayer=(li:number)=>{
      // 最後一層不用存（它就是輸出）；拖曳中不存；只留最後 4 層
      if(!layerBase||li>=active.length-1||dragging||li<active.length-5)return;
      pool.layerCache ||= new Map();
      const old=pool.layerCache.get(li);
      if(old&&old.key===layerKeys[li])return;
      const tex=old?.tex||makeTex(gl,w,h);
      gl.useProgram(copy);bind(copy,texs[cur],texs[cur]);drawTo(tex);
      pool.layerCache.set(li,{key:layerKeys[li],tex});
      for(const [k,e] of pool.layerCache)if(k>=active.length-1||k<active.length-5){gl.deleteTexture(e.tex);pool.layerCache.delete(k);}
    };
    if(blendHit){
      const {from,layerIn}=pool.blendCache!;
      const blend = compile(c, '__blend', BLEND_FS);
      if (!blend) { cleanup(); return; }
      let to = 0;
      while (to === from || to === layerIn) to++;
      gl.useProgram(blend);
      bind(blend, texs[from], texs[layerIn]);
      gl.uniform1f(uniformLocation(gl,blend, 'uAmount'), Math.max(0, Math.min(1, (params[last.id] || 0) / 100)));
      drawTo(texs[to]);
      cur = to;
    }else{
    pool.blendCache=undefined;
    gl.useProgram(copy);
    if(resumeAt>=0){bind(copy, pool.layerCache!.get(resumeAt)!.tex, pool.layerCache!.get(resumeAt)!.tex);}
    else bind(copy, srcTex, srcTex);
    drawTo(texs[0]);

    for (let li=resumeAt+1; li<active.length; li++) {
      const d=active[li];
      const layerIn = cur;                       // 本層輸入（uSrc）
      let from = cur;
      let fromTexture:WebGLTexture|undefined;
      const spillKey=d.id==='fxExposureSpill' && uploadKey
        ? uploadKey+'|'+JSON.stringify([params.fxSpillRange??20,params.fxSpillDiffusion??50,active.slice(0,active.indexOf(d)).map(x=>[x.id,params[x.id],...x.params.map(p=>params[p.id]??p.def)])]) : undefined;
      if(d.id==='fxExposureSpill' && pool.spillKey!==spillKey)pool.spillKey=undefined;
      for (let i = 0; i < d.passes.length; i++) {
        if(spillKey && pool.spillKey===spillKey && pool.narrow && i<d.passes.length-1)continue;
        // 寬的和窄的泛光隔離的是完全一樣的亮部，原解析度的那一份留著，不要算兩次
        if(!auditReference&&d.id==='fxExposureSpill'&&i===7&&pool.spillSeed){fromTexture=pool.spillSeed;continue;}
        const pass = d.passes[i];
        const prog = compile(c, `${d.id}#${i}`, fxPassSource(d, pass));
        if (!prog) { cleanup(); return; }
        // 目標不能是 layerIn，也不能是來源
        let to = 0;
        while (to === from || to === layerIn) to++;
        gl.useProgram(prog);
        bind(prog, spillKey && pool.spillKey===spillKey && pool.narrow && i===d.passes.length-1
          ? pool.narrow : pass.fromSource ? texs[layerIn] : fromTexture||texs[from], texs[layerIn]);
        gl.uniform1f(uniformLocation(gl,prog,'uEffectAmount'),Math.max(0,Math.min(1,(params[d.id]||0)/100)));
        gl.uniform1f(uniformLocation(gl,prog,'uHighlightReady'),spillSelectionTexture?2:spillSelection?1:0);
        if(spillSelectionTexture){gl.activeTexture(gl.TEXTURE7);gl.bindTexture(gl.TEXTURE_2D,spillSelectionTexture);gl.uniform1i(uniformLocation(gl,prog,'uHighlightSelection'),7);}
        if(spillSelection){gl.uniform1f(uniformLocation(gl,prog,'uHighlightCut'),spillSelection.cutoff);gl.uniform1f(uniformLocation(gl,prog,'uHighlightTie'),spillSelection.tie);}
        if(pool.aux){gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,pool.aux);gl.uniform1i(uniformLocation(gl,prog,'uAux'),2);}
        if(d.id==='fxLowfi'){
          bindLowfiLut(gl,prog);
          c.lowfiHalo ||= new LowfiHaloMask();
          const haloStart=import.meta.env.DEV?performance.now():0;
          if(gpuHalo)c.lowfiHalo.bindGpu(gl,prog);else c.lowfiHalo.bind(gl,prog,sourceOverride?.canvas||ctx2d.canvas,w,h,uploadKey);
          if(import.meta.env.DEV)auditHalo+=performance.now()-haloStart;
        }
        gl.uniform2f(uniformLocation(gl,prog, 'uDir'), pass.dir ? pass.dir[0] : 1, pass.dir ? pass.dir[1] : 0);
        for (const p of d.params) {
          const raw = params[p.id];
          const v = (typeof raw === 'number' ? raw : p.def) * (p.scale ?? 1);
          gl.uniform1f(uniformLocation(gl,prog, p.id), v);
        }
        let target=texs[to];
        if(!auditReference&&d.id==='fxExposureSpill'&&i===0){pool.spillSeed ||= makeTex(gl,w,h);target=pool.spillSeed;}
        if(!auditReference&&pass.preserveOutput){
          pool.aux ||= makeTex(gl,w,h);target=pool.aux;
        }
        if(!auditReference&&spillKey && i===d.passes.length-2){pool.narrow ||= makeTex(gl,w,h);target=pool.narrow;}
        drawTo(target);
        if(pass.preserveOutput&&(auditReference||d.id!=='fxExposureSpill')){
          gl.activeTexture(gl.TEXTURE2);
          pool.aux ||= makeTex(gl,w,h);
          gl.bindTexture(gl.TEXTURE_2D,pool.aux);
          gl.copyTexSubImage2D(gl.TEXTURE_2D,0,0,0,0,0,w,h);
        }
        if(spillKey && i===d.passes.length-2){
          if(auditReference){gl.activeTexture(gl.TEXTURE3);pool.narrow ||= makeTex(gl,w,h);gl.bindTexture(gl.TEXTURE_2D,pool.narrow);gl.copyTexSubImage2D(gl.TEXTURE_2D,0,0,0,0,0,w,h);}
          pool.spillKey=spillKey;
        }
        from = to;
        fromTexture=target===texs[to]?undefined:target;
      }
      // 這些特效在最後的著色器裡已經自己套了強度，再用 amount=1 混合一次整格只是昂貴的複製
      if(d.handlesAmount&&!auditReference){cur=from;saveLayer(li);continue;}
      // 跟本層輸入按強度插值
      const blend = compile(c, '__blend', BLEND_FS);
      if (!blend) { cleanup(); return; }
      let to = 0;
      while (to === from || to === layerIn) to++;
      gl.useProgram(blend);
      bind(blend, texs[from], texs[layerIn]);
      gl.uniform1f(uniformLocation(gl,blend, 'uAmount'), d.handlesAmount ? 1 : Math.max(0, Math.min(1, (params[d.id] || 0) / 100)));
      drawTo(texs[to]);
      cur = to;
      if(d===last&&blendKey)pool.blendCache={key:blendKey,from,layerIn};
      saveLayer(li);
    }
    }

    if(toTexture){
      gl.useProgram(copy);bind(copy, texs[cur], texs[cur]);
      gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,toTexture,0);
      gl.viewport(0,0,w,h);gl.drawArrays(gl.TRIANGLES,0,3);
      return c.canvas;
    }
    // 畫到預設 framebuffer，再貼回 2D 畫布
    if(scene){
      if(!composeFxScene(gl,texs[cur],scene))return;
      if(photoKey&&!auditReference)c.photoResult={key:photoKey,texture:texs[cur],full:colour?.full,plain:colour?.plain,amount:colour?.amount};
    }else{gl.useProgram(copy);bind(copy, texs[cur], texs[cur]);drawTo(null);gl.flush();}

    if(!surface){
      ctx2d.save();ctx2d.globalCompositeOperation = 'copy';ctx2d.globalAlpha = 1;
      ctx2d.drawImage(c.canvas, 0, 0, w, h);ctx2d.restore();
    }
    if(import.meta.env.DEV)c.canvas.dataset.fxPhases=JSON.stringify({upload:auditUpload,halo:auditHalo,histogram:auditHistogram,gpuHistogram:!!c.gpuHistogram,selection:c.gpuHistogram?.diagnostic});
    c.renderedKey=renderKey;c.renderedScene=scene;c.renderedColour=colour;
    return c.canvas;
  } catch (e) {
    console.warn('[glEffects] failed:', e);
  } finally {
    cleanup();
  }
}
