/**
 * 用 GPU 套「烤好的顏色鏈 3D LUT」。
 *
 * 這一支只做一件事：把一張圖 ＋ 一顆 3D 查色表，變成畫好的畫面。
 * 顏色怎麼算是 utils/lutBake.ts 烤出來的（而那又是直接呼叫現有的 CPU 管線），
 * 所以這裡完全沒有任何顏色公式 —— 它只負責「查表」這個動作，
 * 而查表正好是顯示卡天生就在做的事：sampler3D 開 LINEAR，
 * 三線性內插由硬體免費完成，跟 CPU 版的 sampleBaked 算的是同一件事。
 *
 * 為什麼這樣就會快
 * ─────────────────────────────────────────────────────────────
 * 原本每動一次滑桿，主執行緒要把 148 萬個像素各自跑完整條顏色鏈（約 111ms）。
 * 做法：CPU 只算 33³ 或 65³ 個格點（2～18ms），
 * GPU 用一個 draw call 把整張圖查完（1～3ms），而且不佔主執行緒。
 * 圖片本身只上傳一次，之後換濾鏡＝換綁一張幾百 KB 的貼圖。
 *
 * 安全性
 * ─────────────────────────────────────────────────────────────
 * · 沒有 WebGL2 → create() 回傳 null，呼叫端自動走原本的 CPU 路徑
 * · iOS 記憶體吃緊時會把 WebGL 上下文收走 → 監聽 contextlost，
 *   標記成失效並讓呼叫端退回 CPU；contextrestored 後自己重建
 * · 圖片超過裝置的貼圖上限 → fits() 回報 false，呼叫端走 CPU
 */

const VERT = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  /* 上下顛倒：WebGL 的紋理原點在左下，畫布在左上 */
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

import { GRADE_GLSL, bindGradeUniforms, type GradeFast } from './colorGrade';
import type { LocalBase } from './localTone';

const FRAG = `#version 300 es
precision highp float;
precision highp sampler3D;
uniform sampler2D uImage;
uniform sampler3D uLut;
uniform sampler3D uPlainLut;
uniform float uMix;
uniform bool uMasked;
uniform sampler2D uMask;
/* 邊界修正：查色表的第一個與最後一個格點分別落在 0 與 1 的「格心」上，
   直接用 0～1 去取樣會在兩端各少半格，暗部與亮部就會偏掉。
   scale/offset 把座標壓進 [半格, 1-半格]，跟 CPU 版的格點對法完全一致。 */
uniform float uScale;
uniform float uOffset;
/* Front stage (utils/photoToneMath evaluated per pixel, see setFront):
   white balance → exposure → shoulder → encode → tone curve → curves →
   saturation. Its parameters are uniforms and two tiny 1-D tables, so a
   slider drag never re-bakes a 3D table. The 3D LUT (uBack) then holds only
   what follows: vibrance → film LUT → HSL. */
uniform bool uFront;
uniform bool uLinear;
uniform bool uHasWB;
uniform mat3 uWB;
uniform float uK;
uniform float uPeak;
uniform bool uHasTone;
uniform sampler2D uTone;
uniform bool uHasCurve;
uniform sampler2D uCurve;
uniform float uSat;
uniform float uVib;
uniform bool uHasHsl;
uniform float uHslH[8];
uniform float uHslS[8];
uniform float uHslL[8];
uniform bool uBack;
uniform float uFilmMix;
/* 局部陰影／亮部（utils/localTone，同一套公式）：保邊亮度底圖＋增益表 */
uniform bool uHasLocal;
uniform sampler2D uBase;
uniform sampler2D uGain;
in vec2 vUv;
out vec4 fragColor;

vec3 toLinear(vec3 v){return mix(v/12.92,pow((v+.055)/1.055,vec3(2.4)),step(vec3(.04045),v));}
vec3 toSrgb(vec3 v){return mix(v*12.92,1.055*pow(v,vec3(1./2.4))-.055,step(vec3(.0031308),v));}
const float KNEE=.55;
float shoulder(float x){
  if(uPeak<=1.||x<=KNEE)return x;
  float a=(uPeak-1.)/(1.-KNEE),t=(x-KNEE)/(uPeak-KNEE);
  return KNEE+(1.-KNEE)*min(1.,((1.+a)*t)/(1.+a*t));
}
float tone(float x){return texture(uTone,vec2((clamp(x,0.,1.)*1024.+.5)/1025.,.5)).r;}
/* Hue-preserving curve (DNG "RGB tone", same as photoToneMath.hueTone): the
   curve on the largest and the smallest channel, the middle one keeps its
   relative position between them — written once for all three channels. */
vec3 hueMix(vec3 c,float mx,float mn,float fmx,float fmn){
  return mx>mn?fmn+(fmx-fmn)*(c-mn)/(mx-mn):vec3(fmx);
}
vec4 curveAt(float v){return texture(uCurve,vec2((clamp(v,0.,1.)*255.+.5)/256.,.5));}

vec3 front(vec3 c){
  if(uLinear){
    c=toLinear(c);
    if(uHasWB)c=uWB*c;
    c=max(c*uK,0.);
    if(uPeak>1.){float mx=max(c.r,max(c.g,c.b)),mn=min(c.r,min(c.g,c.b));c=hueMix(c,mx,mn,shoulder(mx),shoulder(mn));}
    c=toSrgb(clamp(c,0.,1.));
  }
  if(uHasTone){c=clamp(c,0.,1.);float mx=max(c.r,max(c.g,c.b)),mn=min(c.r,min(c.g,c.b));c=hueMix(c,mx,mn,tone(mx),tone(mn));}
  if(uHasCurve){
    // master curve (alpha) first, then each channel's own curve
    c=vec3(curveAt(curveAt(c.r).a).r,curveAt(curveAt(c.g).a).g,curveAt(curveAt(c.b).a).b);
  }
  if(uSat!=1.){
    float l=dot(c,vec3(.2126,.7152,.0722)),k=uSat;
    if(k>1.){
      // largest k that keeps every channel inside 0…1 (chroma shrinks, no clipping)
      vec3 d=c-l;
      for(int i=0;i<3;i++){float di=d[i];if(di>0.&&di*k>1.-l)k=(1.-l)/di;else if(di<0.&&di*k<-l)k=l/-di;}
    }
    c=l+(c-l)*k;
  }
  return clamp(c,0.,1.);
}
/* Same formulas as utils/photoPixelCore (steps 6 and 8), in 0…1 units. */
/* 膚色權重（同 photoToneMath.skinWeight）：平滑窗，沒有硬邊 */
float skinWeight(vec3 c){
  float mx=max(c.r,max(c.g,c.b)),mn=min(c.r,min(c.g,c.b)),ch=mx-mn;
  if(mx<=0.||ch<=0.)return 0.;
  float s=ch/mx,h;
  if(mx==c.r)h=60.*((c.g-c.b)/ch);else if(mx==c.g)h=60.*((c.b-c.r)/ch+2.);else h=60.*((c.r-c.g)/ch+4.);
  if(h>180.)h-=360.;
  float hueW=smoothstep(-12.,5.,h)*(1.-smoothstep(38.,55.,h));
  float satW=smoothstep(.06,.15,s)*(1.-smoothstep(.6,.85,s));
  return hueW*satW*smoothstep(.03,.1,mx);
}
vec3 vibrance(vec3 c){
  if(uVib==0.)return c;
  float avg=(c.r+c.g+c.b)*.33333,mx=max(c.r,max(c.g,c.b)),mn=min(c.r,min(c.g,c.b));
  float s=mx==0.?0.:(mx-mn)/mx;
  float k=uVib>0.?1.+uVib*(1.-s*s)*(1.-.7*skinWeight(c)):max(0.,1.+uVib);
  return clamp(avg+(c-avg)*k,0.,1.);
}
const float HC[8]=float[8](0.,30.,60.,120.,180.,240.,270.,300.);
vec3 hslAdjust(vec3 c){
  float mx=max(c.r,max(c.g,c.b)),mn=min(c.r,min(c.g,c.b)),chroma=mx-mn;
  float tg=clamp((chroma-.03)/.09,0.,1.),gate=tg*tg*(3.-2.*tg);
  if(gate<=0.)return c;
  float hue;
  if(mx==c.r)hue=60.*mod((c.g-c.b)/chroma,6.);
  else if(mx==c.g)hue=60.*((c.b-c.r)/chroma+2.);
  else hue=60.*((c.r-c.g)/chroma+4.);
  if(hue<0.)hue+=360.;
  float lgt=(mx+mn)*.5,sat=chroma/(1.-abs(mx+mn-1.));
  int i0=7;
  for(int k=0;k<7;k++){if(hue<HC[k+1]){i0=k;break;}}
  float c0=HC[i0],c1=i0==7?360.:HC[i0+1];int i1=i0==7?0:i0+1;
  float tt=c1==c0?0.:(hue-c0)/(c1-c0),wb=tt*tt*(3.-2.*tt),wa=1.-wb;
  float dh=(uHslH[i0]*wa+uHslH[i1]*wb)*gate,ds=(uHslS[i0]*wa+uHslS[i1]*wb)*gate,dl=(uHslL[i0]*wa+uHslL[i1]*wb)*gate;
  float h2=hue+dh;if(h2<0.)h2+=360.;else if(h2>=360.)h2-=360.;
  float s2=clamp(sat*(1.+ds),0.,1.);
  float l2=clamp(dl>=0.?lgt+(1.-lgt)*dl:lgt*(1.+dl),0.,1.);
  float cc=(1.-abs(2.*l2-1.))*s2,hp=h2/60.,xx=cc*(1.-abs(mod(hp,2.)-1.));
  vec3 o=hp<1.?vec3(cc,xx,0.):hp<2.?vec3(xx,cc,0.):hp<3.?vec3(0.,cc,xx):hp<4.?vec3(0.,xx,cc):hp<5.?vec3(xx,0.,cc):vec3(cc,0.,xx);
  return clamp(o+(l2-cc*.5),0.,1.);
}

float baseAt(vec2 uv,float Y){
  ivec2 sz=textureSize(uBase,0);vec2 f=uv*vec2(sz)-.5,fl=floor(f),t=f-fl;
  ivec2 m=sz-1,p0=clamp(ivec2(fl),ivec2(0),m),p1=clamp(ivec2(fl)+1,ivec2(0),m);
  float b00=texelFetch(uBase,ivec2(p0.x,p0.y),0).r,b10=texelFetch(uBase,ivec2(p1.x,p0.y),0).r;
  float b01=texelFetch(uBase,ivec2(p0.x,p1.y),0).r,b11=texelFetch(uBase,ivec2(p1.x,p1.y),0).r;
  const float K=1./(.12*.12);
  float w00=(1.-t.x)*(1.-t.y)/(1.+(Y-b00)*(Y-b00)*K),w10=t.x*(1.-t.y)/(1.+(Y-b10)*(Y-b10)*K);
  float w01=(1.-t.x)*t.y/(1.+(Y-b01)*(Y-b01)*K),w11=t.x*t.y/(1.+(Y-b11)*(Y-b11)*K);
  float ws=w00+w10+w01+w11;
  return ws>1e-6?(w00*b00+w10*b10+w01*b01+w11*b11)/ws:(b00+b10+b01+b11)*.25;
}
vec3 localTone(vec3 c){
  float Y=dot(c,vec3(.2126,.7152,.0722));
  float B=clamp(baseAt(vUv,Y),0.,1.);
  float g=texture(uGain,vec2((B*1024.+.5)/1025.,.5)).r;
  vec3 l=toLinear(c);
  if(g>1.){
    // 亮部保護（同 utils/localTone 的 protectBright）：看最亮的色版，任何色版都不推過頂
    float M=max(c.r,max(c.g,c.b)),mL=max(l.r,max(l.g,l.b)),t=clamp((M-.75)/.25,0.,1.);
    g=1.+(g-1.)*(1.-t*t*(3.-2.*t));
    if(mL>1e-6)g=max(1.,min(g,1./mL));
  }
  return toSrgb(clamp(l*g,0.,1.));
}
/* 輸出前加一點點（±1 階）三角分佈的抖動：8 位元的平滑漸層不會出現一圈一圈的色階。
   用像素座標算，同一張圖每次畫出來都一樣。 */
float hash(uvec2 q){q=q*uvec2(1597334673u,3812015801u);uint n=(q.x^q.y)*1597334673u;return float(n)*(1./4294967296.);}
vec3 dith(vec3 c){uvec2 q=uvec2(gl_FragCoord.xy);float d=hash(q)+hash(q+uvec2(7919u,104729u))-1.;return clamp(c+d/255.,0.,1.);}
${GRADE_GLSL}
void main() {
  vec4 src = texture(uImage, vUv);
  vec3 base = clamp(src.rgb, 0.0, 1.0);
  if(uFront){
    if(uHasLocal)base=localTone(base);
    // front → vibrance → film LUT (3D, only when a film is applied) → HSL
    vec3 c=vibrance(front(base));
    vec3 o=uHasHsl?hslAdjust(c):c;
    if(uBack){
      // film strength = mix of the result without and with the film
      vec3 f=texture(uLut,c*uScale+uOffset).rgb;
      if(uHasHsl)f=hslAdjust(f);
      o=mix(o,f,uFilmMix);
    }
    o=colourGrade(o);
    fragColor=vec4(dith(o),src.a);return;
  }
  vec3 c = base * uScale + uOffset;
  vec3 colour=texture(uLut,c).rgb;
  if(uMix>=0.)colour=mix(texture(uPlainLut,c).rgb,colour,uMix);
  vec3 adjusted = dith(colour);
  if(uMasked){
    float coverage=texture(uMask,vUv).a;
    // 與原本 RGBA8 著色結果相同：先量化查表結果，再依選取範圍疊回原圖。
    adjusted=floor(adjusted*255.+.5);
    if(src.a>=1.){
      // Canvas2D 分開量化 destination-in 的前景及 source-over 留下的背景。
      vec3 foreground=floor(adjusted*coverage+.5);
      vec3 background=floor(base*255.*(1.-coverage)+.5);
      fragColor=vec4((foreground+background)/255.,1.);return;
    }
    adjusted/=255.;
    float blendAlpha=src.a*coverage;
    float alpha=blendAlpha+src.a*(1.-blendAlpha);
    vec3 rgb=alpha>0. ? (adjusted*blendAlpha+base*src.a*(1.-blendAlpha))/alpha : vec3(0.);
    fragColor=vec4(rgb,alpha);return;
  }
  fragColor = vec4(adjusted, src.a);
}`;

const compile = (gl: WebGL2RenderingContext, type: number, src: string) => {
  const sh = gl.createShader(type)!;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
};
/** 只把編譯、連結丟出去，不問結果（問的那一下主執行緒會停下來等編完） */
const beginProgram = (gl: WebGL2RenderingContext): WebGLProgram => {
  const prog = gl.createProgram()!;
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src); gl.compileShader(sh); gl.attachShader(prog, sh); gl.deleteShader(sh);   // 掛著的時候不會真的被刪
  }
  gl.bindAttribLocation(prog, 0, 'aPos');
  gl.linkProgram(prog);
  return prog;
};
const started = new WeakMap<WebGLRenderingContext, WebGLProgram>();

/* 來源畫布這一格只有一小塊變了（例如拼圖裡只調了一張照片）：呼叫端標記那一塊，
   setSourceImage 就只重傳那一塊（texSubImage2D），不必整張重傳 —— 結果跟整張重傳逐位元相同。
   只在 GPU 上那張貼圖確定就是「同一張畫布的上一次」時才這樣做，其他情況一律整張傳 */
type DirtySourceRect = { x: number; y: number; w: number; h: number; tile?: HTMLCanvasElement };
const dirtyRects = new WeakMap<HTMLCanvasElement, DirtySourceRect>();
export function markSourceDirtyRect(canvas: HTMLCanvasElement, rect: DirtySourceRect) { dirtyRects.set(canvas, rect); }
let dirtyScratch: { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D; colorSpace: PredefinedColorSpace } | null = null;

/** 每張來源貼圖目前配置的大小（用畫布整張上傳時記下） */
const specSize = new WeakMap<WebGLTexture, string>();

export class LutGpu {
  private gl: WebGL2RenderingContext;
  private prog: WebGLProgram;
  private imgTex: WebGLTexture;
  /** 上一次整張傳上來的畫布、那時的貼圖與世代（判斷能不能只補一小塊） */
  private uploadedRect?: { x: number; y: number; w: number; h: number };
  private lastImage: HTMLCanvasElement | null = null; private lastImageTex: WebGLTexture | null = null; private lastImageGen = -1;
  private lutTex: WebGLTexture;
  private plainTex: WebGLTexture|null=null;
  private lastLut:Uint8Array|null=null;
  private lastPlain:Uint8Array|null=null;
  private uScale: WebGLUniformLocation | null;
  private uOffset: WebGLUniformLocation | null;
  private lutSize = 0;
  private srcW = 0;
  private srcH = 0;
  private maxTextureSize: number;
  private toneTex: WebGLTexture | null = null;
  private curveTex: WebGLTexture | null = null;
  private lastTone: Float32Array | null = null;
  private lastCurve: Uint8Array | null = null;
  private frontOn = false;
  private backOn = true;
  private loc = new Map<string, WebGLUniformLocation | null>();
  private u(name: string) { if (!this.loc.has(name)) this.loc.set(name, this.gl.getUniformLocation(this.prog, name)); return this.loc.get(name)!; }
  /** 上下文被系統收走時變 true，呼叫端看到就退回 CPU */
  lost = false;
  readonly canvas: HTMLCanvasElement;

  private constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext,
                      prog: WebGLProgram, imgTex: WebGLTexture, lutTex: WebGLTexture) {
    this.canvas = canvas;
    this.gl = gl;
    this.prog = prog;
    this.imgTex = imgTex;
    this.lutTex = lutTex;
    this.uScale = gl.getUniformLocation(prog, 'uScale');
    this.uOffset = gl.getUniformLocation(prog, 'uOffset');
    this.maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    this.plainTex=gl.createTexture();gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_3D,this.plainTex);
    for(const direction of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T,gl.TEXTURE_WRAP_R])gl.texParameteri(gl.TEXTURE_3D,direction,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_3D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texImage3D(gl.TEXTURE_3D,0,gl.RGBA8,1,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([0,0,0,255]));
    gl.uniform1i(gl.getUniformLocation(prog,'uPlainLut'),2);gl.uniform1f(gl.getUniformLocation(prog,'uMix'),-1);
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = true; });
  }

  static create(): LutGpu | null {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', {
      alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true,
      antialias: false, depth: false, stencil: false,
    }) as WebGL2RenderingContext | null;
    if (!gl) return null;
    /* 建不起來（著色器編不過等）：把剛拿到的 GPU 環境交還給系統，不然它會一直佔著一個名額 */
    let g: LutGpu | null = null;
    try { g = LutGpu.build(canvas, gl, false); } finally {
      if (!g) { try { gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* 收不掉算了 */ } canvas.width = canvas.height = 1; }
    }
    return g;
  }

  /**
   * 放在另一個 WebGL2 context（畫面上的特效畫布）裡的色彩階段。它畫進自己在那裡的貼圖（見 drawImage()），
   * 那個 context 的特效直接讀：照片完全不必在 GPU context 之間複製。畫布本身的繪製不受影響
   */
  static createOn(gl: WebGL2RenderingContext): LutGpu | null {
    if (!(gl.canvas instanceof HTMLCanvasElement)) return null;
    return LutGpu.build(gl.canvas, gl, true);
  }

  /** 空檔預熱的前半：先把著色器丟給顯示卡編，編好才回來（主執行緒不用停下來等），之後 createOn 只是收結果 */
  static async start(gl: WebGLRenderingContext | null, stale: () => boolean): Promise<void> {
    if (!(gl instanceof WebGL2RenderingContext) || started.has(gl)) return;
    const p = beginProgram(gl); started.set(gl, p); gl.flush();
    const ext = gl.getExtension('KHR_parallel_shader_compile');
    for (let n = 0; n < 40; n++) {
      await new Promise(r => setTimeout(r, 50));
      if (stale() || gl.isContextLost() || started.get(gl) !== p) return;
      if (ext ? gl.getProgramParameter(p, ext.COMPLETION_STATUS_KHR) !== false : n >= 3) return;
    }
  }

  private static build(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext, shared: boolean): LutGpu | null {

    /* 軟體模擬的 GL 要擋掉。
       某些桌機瀏覽器、虛擬機、無障礙模式底下拿到的 WebGL 其實是 CPU 在算的
       （SwiftShader / llvmpipe / Mesa softpipe）。那種情況下「GPU 查表」不但沒有
       比較快，還會因為多一次貼圖上傳而變慢 —— 實測慢了將近一倍。
       這裡直接不給用，呼叫端會原封不動走回原本的 CPU 路徑。 */
    try {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const name = String(
        (dbg && gl.getParameter((dbg as any).UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || '',
      ).toLowerCase();
      // __ABAI_ALLOW_SOFT_GL：只給測試環境用（無頭模式下分析 GPU 路線的效能）
      if (/swiftshader|llvmpipe|softpipe|software|microsoft basic/.test(name) && !(globalThis as any).__ABAI_ALLOW_SOFT_GL) return null;
    } catch { /* 拿不到就當作是真的顯示卡 */ }

    const prog = started.get(gl) ?? beginProgram(gl);
    started.delete(gl);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn('[lutGpu] shader failed:', gl.getProgramInfoLog(prog)); gl.deleteProgram(prog); return null; }
    gl.useProgram(prog);

    // 一個覆蓋整個畫面的三角形，比兩個三角形的方塊少一次頂點處理
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const imgTex = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, imgTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(gl.getUniformLocation(prog, 'uImage'), 0);

    const lutTex = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_3D, lutTex);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
    gl.uniform1i(gl.getUniformLocation(prog, 'uLut'), 1);

    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const g = new LutGpu(canvas, gl, prog, imgTex, lutTex);
    g.quad = buf; g.shared = shared;
    if (shared) g.unpackDefaults();
    return g;
  }

  /** 這張圖的尺寸這台裝置吃得下嗎（吃不下就讓呼叫端走 CPU） */
  fits(w: number, h: number): boolean {
    const max = this.maxTextureSize;
    return w <= max && h <= max;
  }

  /** 上傳來源影像。同一張圖只要傳一次，之後換濾鏡、動滑桿都不必再傳。 */
  setSource(data: Uint8ClampedArray, w: number, h: number): boolean {
    if (this.lost || !this.fits(w, h)) return false;
    const gl = this.gl;
    if (this.shared) this.unpackDefaults();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.imgTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE,
      new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    specSize.set(this.imgTex, `${w}x${h}`);
    this.srcW = w; this.srcH = h; this.srcGen++;
    if (this.shared) return true;
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w; this.canvas.height = h;
    }
    return true;
  }

  /* ── 很多張照片共用這一個 context（拼圖的每一格）────────────────────
     每張照片的貼圖各自留在 GPU 上，換照片只是換綁定，不重傳；也不必每張照片各開一個 WebGL
     context（開太多會超過瀏覽器的上限，最舊的被系統收掉，要重新編譯、重傳 —— 就是卡頓）。 */
  private keyed = new Map<string, { tex: WebGLTexture; w: number; h: number }>();
  /** 這張照片的貼圖已經在上面：綁上去就好。沒有回 false */
  useKeyedSource(key: string): boolean {
    const e = this.keyed.get(key);
    if (!e || this.lost) return false;
    this.keyed.delete(key); this.keyed.set(key, e);   // 最近用過的排到最後
    if (this.imgTex !== e.tex) { this.imgTex = e.tex; this.srcW = e.w; this.srcH = e.h; this.srcGen++; }
    return true;
  }
  /** 記憶體修剪：只留目前綁著的那一張，其他照片的常駐貼圖全部放掉（之後用到會重傳，畫面不變） */
  dropIdleKeyed(): number {
    if (this.lost) return 0;
    let n = 0;
    for (const [k, e] of this.keyed) {
      if (e.tex === this.imgTex) continue;
      this.keyed.delete(k); this.gl.deleteTexture(e.tex); n++;
    }
    return n;
  }
  /** 上傳一張照片的貼圖並留著（最多 limit 張，超過丟最久沒用的） */
  setKeyedSource(data: Uint8ClampedArray, w: number, h: number, key: string, limit = 10): boolean {
    if (this.lost || !this.fits(w, h)) return false;
    const gl = this.gl;
    const old = this.keyed.get(key);
    const tex = old?.tex || gl.createTexture();
    if (!tex) return false;
    this.unpackDefaults();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE,
      new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    specSize.set(tex, `${w}x${h}`);
    this.keyed.delete(key); this.keyed.set(key, { tex, w, h });
    this.imgTex = tex; this.srcW = w; this.srcH = h; this.srcGen++;
    /* 同一張照片換了尺寸（放大縮小、版面改變）：舊尺寸那張以後用不到，馬上丟。
       以前要等擠滿 10 張才丟，實機看到創意拼圖只有 4 張照片、GPU 上卻留了 10 張（89MB）就被系統關掉 */
    const bar = key.lastIndexOf('|');
    if (bar > 0) {
      const id = key.slice(0, bar + 1);
      for (const [k, e] of this.keyed) if (k !== key && k.startsWith(id) && e.tex !== this.imgTex) { this.keyed.delete(k); gl.deleteTexture(e.tex); }
    }
    for (const [k, e] of this.keyed) {
      if (this.keyed.size <= limit) break;
      if (e.tex === this.imgTex) continue;
      this.keyed.delete(k); gl.deleteTexture(e.tex);
    }
    return true;
  }

  /** 上傳來源影像（直接從一張不透明的 sRGB 2D 畫布，GPU 對 GPU，不必先 getImageData）。
   *  不做色彩轉換、不預乘：alpha 全是 255 時跟 setSource(那張畫布的像素) 位元相同。 */
  setSourceImage(image: HTMLCanvasElement, w: number, h: number): boolean {
    this.uploadedRect = undefined;
    if (this.lost || !this.fits(w, h) || image.width !== w || image.height !== h) return false;
    const gl = this.gl;
    if (this.shared) this.unpackDefaults();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.imgTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    const dirty = dirtyRects.get(image); dirtyRects.delete(image);
    const canPatch = !!dirty && this.lastImage === image && this.lastImageTex === this.imgTex && this.lastImageGen === this.srcGen && this.srcW === w && this.srcH === h;
    try {
      let patched = false;
      if (canPatch) {
        const x = Math.max(0, Math.floor(dirty!.x)), y = Math.max(0, Math.floor(dirty!.y));
        const rw = Math.min(w, Math.ceil(dirty!.x + dirty!.w)) - x, rh = Math.min(h, Math.ceil(dirty!.y + dirty!.h)) - y;
        // Match the source canvas so copying the dirty rectangle does not
        // convert Display P3 to sRGB before the unchanged LUT sees it.
        const colorSpace = image.getContext('2d')?.getContextAttributes?.().colorSpace;
        const tile = dirty!.tile;
        if (tile && colorSpace && x === dirty!.x && y === dirty!.y &&
          rw === tile.width && rh === tile.height &&
          tile.getContext('2d')?.getContextAttributes?.().colorSpace === colorSpace) {
          gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, tile);
          this.uploadedRect = { x, y, w: rw, h: rh };
          patched = true;
        }
        if (!patched && rw > 0 && rh > 0 && colorSpace) {
          if (dirtyScratch?.colorSpace !== colorSpace) {
            const canvas = document.createElement('canvas');
            const context = canvas.getContext('2d', { colorSpace });
            dirtyScratch = context?.getContextAttributes?.().colorSpace === colorSpace
              ? { canvas, context, colorSpace } : null;
          }
          if (dirtyScratch) {
            const { canvas, context } = dirtyScratch;
            if (canvas.width !== rw) canvas.width = rw;
            if (canvas.height !== rh) canvas.height = rh;
            context.globalCompositeOperation = 'copy';
            context.imageSmoothingEnabled = false;
            context.drawImage(image, x, y, rw, rh, 0, 0, rw, rh);
            gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
            this.uploadedRect = { x, y, w: rw, h: rh };
            patched = true;
          }
        }
      }
      /* 同一張貼圖、同樣大小：只換內容（texSubImage2D），不重新配置。放大捏合中每格都上傳畫面，
         每格重新配置一張畫面大小的貼圖，iPhone 記憶體會一直堆（以前捏合閃退的原因之一） */
      if (!patched) {
        if (specSize.get(this.imgTex) === `${w}x${h}`) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, image);
        else { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image); specSize.set(this.imgTex, `${w}x${h}`); }
      }
    }
    finally { gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL); }
    this.srcW = w; this.srcH = h; this.srcGen++;
    this.lastImage = image; this.lastImageTex = this.imgTex; this.lastImageGen = this.srcGen;
    if (this.shared) return true;
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    return true;
  }

  private photoPatch?: { program: WebGLProgram; framebuffer: WebGLFramebuffer };
  patchResidentPhoto(
    source: WebGLTexture, rect: number[], uv: number[], bounds: { x: number; y: number; w: number; h: number }, wide: boolean, sampleMode = 0, warm = false,
  ): boolean {
    const gl = this.gl;
    if (this.lost || !this.lastImage || source === this.imgTex) return false;
    if (!this.photoPatch) {
      const vertex = compile(gl, gl.VERTEX_SHADER, VERT);
      const fragment = compile(gl, gl.FRAGMENT_SHADER, `#version 300 es
precision highp float;
uniform highp sampler2D photo;
uniform vec4 rect, uv;
uniform bool wide;
uniform int sampleMode;
out vec4 result;
vec3 decode(vec3 c) { return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c)); }
vec3 encode(vec3 c) { return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(vec3(.0031308),c)); }
vec4 toP3(vec4 rgba) {
  vec3 rgb = decode(rgba.rgb);
  rgba.rgb = encode(max(vec3(.822593*rgb.r+.177534*rgb.g, .033200*rgb.r+.966784*rgb.g, .017085*rgb.r+.072396*rgb.g+.910301*rgb.b),0.));
  return rgba;
}
vec4 samplingTexel(ivec2 at) {
  vec4 pixel = texelFetch(photo, at, 0);
  if (sampleMode == 6) return pixel;
  vec4 value = toP3(pixel);
  if (sampleMode == 3 || sampleMode == 5) value.rgb = floor(value.rgb*255.+.5)/255.;
  return value;
}
const float lowWeights[9] = float[9](0., .0625, .125, .25, .5, .75, .875, .9375, 1.);
vec4 sampleP3(vec2 st) {
  ivec2 extent = textureSize(photo, 0);
  vec2 at = st * vec2(extent) - .5;
  ivec2 cell = ivec2(floor(at));
  vec2 fraction = fract(at);
  if (sampleMode == 4 || sampleMode == 5) {
    ivec2 phase = ivec2(floor(fraction*8.+.5));
    fraction = vec2(lowWeights[phase.x],lowWeights[phase.y]);
  }
  ivec2 lo = clamp(cell, ivec2(0), extent-1), hi = clamp(cell+1, ivec2(0), extent-1);
  vec4 a = samplingTexel(lo);
  vec4 b = samplingTexel(ivec2(hi.x, lo.y));
  vec4 c = samplingTexel(ivec2(lo.x, hi.y));
  vec4 d = samplingTexel(hi);
  return mix(mix(a,b,fraction.x), mix(c,d,fraction.x), fraction.y);
}
void main() {
  vec2 st = uv.xy + (gl_FragCoord.xy - rect.xy) / rect.zw * uv.zw;
  st.y = 1.-st.y;
  if (wide && sampleMode == 6) result = toP3(sampleP3(st));
  else if (wide && sampleMode == 2) {
    vec2 footprint = uv.zw / rect.zw;
    vec2 offset = footprint * .25;
    result = .25 * (sampleP3(st - offset) + sampleP3(st + offset) +
      sampleP3(st + vec2(offset.x,-offset.y)) + sampleP3(st + vec2(-offset.x,offset.y)));
  } else if (wide && sampleMode != 0) result = sampleP3(st);
  else {
    vec4 rgba = texture(photo, st);
    result = wide ? toP3(rgba) : rgba;
  }
}`);
      const program = gl.createProgram(), framebuffer = gl.createFramebuffer();
      if (!vertex || !fragment || !program || !framebuffer) return false;
      gl.attachShader(program, vertex);
      gl.attachShader(program, fragment);
      gl.bindAttribLocation(program, 0, 'aPos');
      gl.linkProgram(program);
      gl.deleteShader(vertex);
      gl.deleteShader(fragment);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
      this.photoPatch = { program, framebuffer };
    }
    const { program, framebuffer } = this.photoPatch;
    const scratch = warm ? gl.createTexture() : null;
    if (warm && !scratch) return false;
    if (scratch) {
      gl.bindTexture(gl.TEXTURE_2D, scratch);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, scratch ?? this.imgTex, 0);
    gl.useProgram(program);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, source);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.uniform1i(gl.getUniformLocation(program, 'photo'), 0);
    gl.uniform4fv(gl.getUniformLocation(program, 'rect'), rect);
    gl.uniform4fv(gl.getUniformLocation(program, 'uv'), uv);
    gl.uniform1i(gl.getUniformLocation(program, 'wide'), Number(wide));
    gl.uniform1i(gl.getUniformLocation(program, 'sampleMode'), sampleMode);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.DITHER);
    gl.viewport(0, 0, warm ? 1 : this.srcW, warm ? 1 : this.srcH);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(bounds.x, bounds.y, bounds.w, bounds.h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.SCISSOR_TEST);
    if (scratch) {
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
      gl.deleteTexture(scratch);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!warm) this.uploadedRect = bounds;
    return !gl.isContextLost();
  }

  /** 在專業測試中讀回未經瀏覽器貼圖顏色轉換的原始取樣。 */
  auditPixels(stage: 'source' | 'output', rect: { x: number; y: number; w: number; h: number }): Uint8Array | null {
    const gl = this.gl, texture = stage === 'source' ? this.imgTex : this.outTex;
    if (this.lost || !texture) return null;
    const framebuffer = gl.createFramebuffer();
    if (!framebuffer) return null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    try {
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) return null;
      const bytes = new Uint8Array(rect.w * rect.h * 4);
      gl.readPixels(rect.x, rect.y, rect.w, rect.h, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
      return bytes;
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.deleteFramebuffer(framebuffer);
    }
  }

  /** 換一顆查色表（換濾鏡／動滑桿都走這裡，幾百 KB，很便宜） */
  setLut(tex: Uint8Array, size: number, immutable=false): boolean {
    if (this.lost) return false;
    const gl = this.gl;
    if (this.shared) this.unpackDefaults();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_3D, this.lutTex);
    if (size !== this.lutSize) {
      gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, size, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, tex);
      this.lutSize = size;
    } else if(!immutable||this.lastLut!==tex) {
      gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, size, size, size, gl.RGBA, gl.UNSIGNED_BYTE, tex);
    }
    gl.useProgram(this.prog);
    this.lastLut=tex;gl.uniform1f(this.u('uMix'),-1);
    // 半格內縮，跟 CPU 版的格點對法一致
    gl.uniform1f(this.uScale, (size - 1) / size);
    gl.uniform1f(this.uOffset, 0.5 / size);
    return true;
  }

  /**
   * 前段參數（null＝關閉，也就是「全部放進 3D LUT」的做法）。tone：1025 個浮點數（編碼值 0…1 → 0…1）；
   * curves：256 個 RGBA 位元組（R、G、B 通道曲線，A 是總曲線）。只有傳進不同的陣列物件才重新上傳
   */
  setFront(f: { wb: number[] | null; k: number; peak: number; tone: Float32Array | null; curves: Uint8Array | null; sat: number;
    vib?: number; hsl?: { h: Float32Array; s: Float32Array; l: Float32Array } | null; grade?: GradeFast | null;
    local?: { base: LocalBase; gain: Float32Array } | null } | null, back = true, filmMix = 1): boolean {
    if (this.lost) return false;
    const gl = this.gl;
    if (this.shared) this.unpackDefaults();
    gl.useProgram(this.prog);
    this.frontOn = !!f; this.backOn = !f || back;
    gl.uniform1i(this.u('uFront'), f ? 1 : 0);
    gl.uniform1i(this.u('uBack'), this.backOn ? 1 : 0);
    gl.uniform1f(this.u('uFilmMix'), filmMix);
    if (!f) return true;
    const linear = !!f.wb || f.k !== 1 || f.peak > 1;
    gl.uniform1i(this.u('uLinear'), linear ? 1 : 0);
    gl.uniform1i(this.u('uHasWB'), f.wb ? 1 : 0);
    if (f.wb) gl.uniformMatrix3fv(this.u('uWB'), true, f.wb);
    gl.uniform1f(this.u('uK'), f.k);
    gl.uniform1f(this.u('uPeak'), f.peak);
    gl.uniform1f(this.u('uSat'), f.sat);
    gl.uniform1f(this.u('uVib'), f.vib ?? 0);
    gl.uniform1i(this.u('uHasHsl'), f.hsl ? 1 : 0);
    if (f.hsl) { gl.uniform1fv(this.u('uHslH[0]'), f.hsl.h); gl.uniform1fv(this.u('uHslS[0]'), f.hsl.s); gl.uniform1fv(this.u('uHslL[0]'), f.hsl.l); }
    bindGradeUniforms(gl, n => this.u(n), f.grade ?? null);
    const table = (unit: number, tex: WebGLTexture | null, make: () => void) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      if (!tex) { tex = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, tex);
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); }
      else gl.bindTexture(gl.TEXTURE_2D, tex);
      make(); return tex;
    };
    gl.uniform1i(this.u('uHasTone'), f.tone ? 1 : 0);
    gl.uniform1i(this.u('uTone'), 3);
    if (f.tone && f.tone !== this.lastTone) {
      this.toneTex = table(3, this.toneTex, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, f.tone!.length, 1, 0, gl.RED, gl.FLOAT, f.tone));
      this.lastTone = f.tone;
    } else if (this.toneTex) { gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.toneTex); }
    gl.uniform1i(this.u('uHasCurve'), f.curves ? 1 : 0);
    gl.uniform1i(this.u('uCurve'), 4);
    if (f.curves && f.curves !== this.lastCurve) {
      this.curveTex = table(4, this.curveTex, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, f.curves));
      this.lastCurve = f.curves;
    } else if (this.curveTex) { gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.curveTex); }
    // 宣告了的取樣器就算沒用到也要完整
    if (!this.toneTex) this.toneTex = table(3, null, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, 2, 1, 0, gl.RED, gl.FLOAT, new Float32Array([0, 1])));
    if (!this.curveTex) this.curveTex = table(4, null, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)));
    // 局部陰影／亮部：底圖（unit 6）與增益表（unit 7），換了陣列才重新上傳
    const lo = f.local || null;
    gl.uniform1i(this.u('uHasLocal'), lo ? 1 : 0);
    gl.uniform1i(this.u('uBase'), 6); gl.uniform1i(this.u('uGain'), 7);
    if (lo && lo.base.data !== this.lastBase) {
      this.baseTex = table(6, this.baseTex, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, lo.base.w, lo.base.h, 0, gl.RED, gl.FLOAT, lo.base.data));
      this.lastBase = lo.base.data;
    } else if (this.baseTex) { gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, this.baseTex); }
    if (lo && lo.gain !== this.lastGain) {
      this.gainTex = table(7, this.gainTex, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, lo.gain.length, 1, 0, gl.RED, gl.FLOAT, lo.gain));
      this.lastGain = lo.gain;
    } else if (this.gainTex) { gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, this.gainTex); }
    if (!this.baseTex) this.baseTex = table(6, null, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, 1, 1, 0, gl.RED, gl.FLOAT, new Float32Array([0.5])));
    if (!this.gainTex) this.gainTex = table(7, null, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, 2, 1, 0, gl.RED, gl.FLOAT, new Float32Array([1, 1])));
    gl.activeTexture(gl.TEXTURE0);
    return true;
  }
  private baseTex: WebGLTexture | null = null;
  private gainTex: WebGLTexture | null = null;
  private lastBase: Float32Array | null = null;
  private lastGain: Float32Array | null = null;

  setLutMix(full:Uint8Array,plain:Uint8Array,size:number,weight:number):boolean{
    if(!this.setLut(full,size,true))return false;
    const gl=this.gl;
    if(this.lastPlain!==plain){gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_3D,this.plainTex);gl.texImage3D(gl.TEXTURE_3D,0,gl.RGBA8,size,size,size,0,gl.RGBA,gl.UNSIGNED_BYTE,plain);this.lastPlain=plain;}
    gl.uniform1f(this.u('uMix'),weight);return true;
  }

  /** 畫一張。回傳的是這個類別自己的畫布，呼叫端 drawImage 過去就好。 */
  draw(): HTMLCanvasElement | null {
    if (this.lost || !this.srcW || (!this.lutSize && !(this.frontOn && !this.backOn))) return null;
    const gl = this.gl;
    gl.viewport(0, 0, this.srcW, this.srcH);
    gl.useProgram(this.prog);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return this.canvas;
  }

  private maskTex: WebGLTexture | null = null;
  private maskKey = '';
  /** 同一個 WebGL context 內做查表和遮色片合成。幾何沒變時不重傳貼圖。 */
  drawMasked(mask: HTMLCanvasElement, key: string): HTMLCanvasElement | null {
    if (this.shared || this.lost || this.frontOn || !this.lutSize || mask.width !== this.srcW || mask.height !== this.srcH) return null;
    const gl = this.gl;
    if (!this.maskTex) this.maskTex = gl.createTexture();
    if (!this.maskTex) return null;
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, this.maskTex);
    if (this.maskKey !== key) {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mask);
      if (gl.getError() !== gl.NO_ERROR) return null;
      this.maskKey = key;
    }
    gl.useProgram(this.prog);
    gl.uniform1i(this.u('uMask'), 5);
    gl.uniform1i(this.u('uMasked'), 1);
    try {
      return this.draw();
    } finally {
      gl.uniform1i(this.u('uMasked'), 0);
      gl.uniform1i(this.u('uMask'), 0);
      gl.activeTexture(gl.TEXTURE0);
    }
  }

  private quad: WebGLBuffer | null = null;
  private shared = false;
  private outTex: WebGLTexture | null = null;
  private outFbo: WebGLFramebuffer | null = null;
  private outSize = '';
  /**
   * 共用 context 的其他使用者可能留著這些設定；這裡上傳型別陣列時假設列是緊密排列、不翻轉、不預乘的
   */
  private unpackDefaults() {
    const gl = this.gl;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }
  /**
   * 共用模式：把色彩結果畫進共用 context 裡這個階段自己的貼圖並回傳（列由下往上，
   * 跟用 UNPACK_FLIP_Y_WEBGL 上傳的畫布一樣）。著色器、輸入和 8 位元輸出跟 draw() 一樣。
   * 因為 context 是共用的，用到的所有狀態都在這裡綁定。`source` 取代上傳的照片：這個 context 的貼圖，
   * 大小和列順序要跟 setSource() 一樣（由上往下），例如 flipInto() 做出來的；取樣方式跟上傳的照片完全相同
   */
  drawImage(source?: WebGLTexture | null, scissor = false): { texture: WebGLTexture; w: number; h: number; dirty?: { x: number; y: number; w: number; h: number } } | null {
    if (!this.shared || this.lost || !this.srcW || (!this.lutSize && !(this.frontOn && !this.backOn))) return null;
    const gl = this.gl, w = this.srcW, h = this.srcH;
    const dirty = scissor && !source && this.outTex && this.outSize === `${w}x${h}` ? this.uploadedRect : undefined;
    this.uploadedRect = undefined;
    if (!this.outTex) { this.outTex = gl.createTexture(); this.outFbo = gl.createFramebuffer(); }
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.outTex);
    if (this.outSize !== `${w}x${h}`) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      // 所有使用者都只在像素中心讀
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      this.outSize = `${w}x${h}`;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.outFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.outTex, 0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, source || this.imgTex);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_3D, this.lutTex);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_3D, this.plainTex);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.toneTex);
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.curveTex);
    if (this.baseTex) { gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, this.baseTex); }
    if (this.gainTex) { gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, this.gainTex); }
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    if (dirty) {
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(dirty.x, h - dirty.y - dirty.h, dirty.w, dirty.h);
    } else gl.disable(gl.SCISSOR_TEST);
    gl.viewport(0, 0, w, h); gl.useProgram(this.prog);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { texture: this.outTex!, w, h, dirty };
  }

  /**
   * 共用模式：沒編輯的來源照片，以這個 context 裡列由下往上的貼圖存著（跟用 UNPACK_FLIP_Y 上傳的畫布一樣），
   * 就是特效要的輸入。每個來源做一次（setSource 會清掉）
   */
  private upTex: WebGLTexture | null = null;
  private upValid = '';
  private upProg: WebGLProgram | null = null;
  sourceUpTex(): { texture: WebGLTexture; w: number; h: number } | null {
    if (!this.shared || this.lost || !this.srcW) return null;
    const gl = this.gl, w = this.srcW, h = this.srcH, key = `${w}x${h}#${this.srcGen}`;
    if (this.upValid === key && this.upTex) return { texture: this.upTex, w, h };
    if (!this.upTex) this.upTex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.upTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    if (!this.flipInto(this.imgTex!, this.upTex!, w, h)) return null;
    this.upValid = key;
    return { texture: this.upTex!, w, h };
  }
  private srcGen = 0;
  /**
   * 把這個 context 裡 w×h 的貼圖複製到另一張，列的順序相反（由上往下 ⇄ 由下往上）。dst 要先配置好
   */
  private flipFbo: WebGLFramebuffer | null = null;
  flipInto(src: WebGLTexture, dst: WebGLTexture, w: number, h: number): boolean {
    if (!this.shared || this.lost) return false;
    const gl = this.gl;
    if (!this.upProg) {
      const vs = compile(gl, gl.VERTEX_SHADER, VERT), fs = compile(gl, gl.FRAGMENT_SHADER, `#version 300 es
precision highp float;uniform sampler2D uImage;in vec2 vUv;out vec4 fragColor;void main(){fragColor=texture(uImage,vUv);}`);
      if (!vs || !fs) return false;
      const pr = gl.createProgram()!; gl.attachShader(pr, vs); gl.attachShader(pr, fs); gl.bindAttribLocation(pr, 0, 'aPos'); gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return false;
      this.upProg = pr;
    }
    this.flipFbo ||= gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.flipFbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, dst, 0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.SCISSOR_TEST);
    gl.viewport(0, 0, w, h); gl.useProgram(this.upProg);
    gl.uniform1i(gl.getUniformLocation(this.upProg, 'uImage'), 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return true;
  }

  /**
   * 目前的色彩結果，最多 maxSide px（RGBA，列由下往上），從很小的畫面暫存讀出。
   * 只等這次小繪製完成、不等 2D 畫布的管線，所以每格滑桿做一次也夠便宜
   */
  private smallTex: WebGLTexture | null = null;
  private smallFbo: WebGLFramebuffer | null = null;
  private smallSize = '';
  readSmall(maxSide = 128): { data: Uint8Array; w: number; h: number } | null {
    if (this.lost || !this.srcW || (!this.lutSize && !(this.frontOn && !this.backOn))) return null;
    const gl = this.gl, k = Math.min(1, maxSide / Math.max(this.srcW, this.srcH));
    const w = Math.max(1, Math.round(this.srcW * k)), h = Math.max(1, Math.round(this.srcH * k));
    if (!this.smallTex) { this.smallTex = gl.createTexture(); this.smallFbo = gl.createFramebuffer(); }
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, this.smallTex);
    if (this.smallSize !== `${w}x${h}`) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); this.smallSize = `${w}x${h}`; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.smallFbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.smallTex, 0);
    gl.viewport(0, 0, w, h); gl.useProgram(this.prog); gl.drawArrays(gl.TRIANGLES, 0, 3);
    const data = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.srcW, this.srcH);
    return { data, w, h };
  }

  /** 需要像素資料時才叫（後面的特效合成會用到）。比 draw 慢，能不叫就不叫。 */
  readInto(out: Uint8ClampedArray): boolean {
    if (this.lost || !this.srcW) return false;
    const gl = this.gl;
    const need = this.srcW * this.srcH * 4;
    if (out.length < need) return false;
    const buf = new Uint8Array(out.buffer, out.byteOffset, need);
    gl.readPixels(0, 0, this.srcW, this.srcH, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    /* readPixels 是由下往上讀的，翻回來 */
    const rowBytes = this.srcW * 4;
    const tmp = new Uint8Array(rowBytes);
    for (let y = 0; y < (this.srcH >> 1); y++) {
      const a = y * rowBytes, b = (this.srcH - 1 - y) * rowBytes;
      tmp.set(buf.subarray(a, a + rowBytes));
      buf.copyWithin(a, b, b + rowBytes);
      buf.set(tmp, b);
    }
    return true;
  }

  dispose() {
    if (this.shared) {
      // context 屬於畫布本身，只放掉這個階段自己的儲存
      const gl = this.gl;
      for (const e of this.keyed.values()) if (e.tex !== this.imgTex) gl.deleteTexture(e.tex);
      this.keyed.clear();
      for (const t of [this.imgTex, this.lutTex, this.plainTex, this.toneTex, this.curveTex, this.baseTex, this.gainTex, this.outTex, this.smallTex, this.upTex]) if (t) gl.deleteTexture(t);
      for (const f of [this.outFbo, this.smallFbo, this.flipFbo]) if (f) gl.deleteFramebuffer(f);
      if (this.upProg) gl.deleteProgram(this.upProg);
      if (this.quad) gl.deleteBuffer(this.quad); gl.deleteProgram(this.prog);
      this.lost = true; return;
    }
    const ext = this.gl.getExtension('WEBGL_lose_context');
    try { ext?.loseContext(); } catch { /* 收不掉算了 */ }
    /* 跟 LutRenderer.dispose 一樣：畫布本身也縮成 1×1。只交還 GPU 環境時，畫布還留著原尺寸
       （實機紀錄：修圖關掉後還佔著 3265×2449、30MB，回主頁也不放） */
    this.lost = true;
    this.canvas.width = this.canvas.height = 1;
  }
}
