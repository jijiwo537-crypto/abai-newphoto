/* 放大中、整體有空間特效（柔光、光暈、暗角…）時，畫面那一塊的「補清楚」在 GPU 上即時算。
 *
 * 整體特效要看整張圖，只能在拼好的那張（最多約 500 萬像素）上算；放大 3 倍時那張只剩螢幕的幾分之一解析度。
 * 以前：拖滑桿當下直接把那張放大蓋上去（比較軟），手停 0.2 秒後才用 CPU 做導向上採樣補清楚 —— 放手時畫面「變清楚一下」，肉眼看得出來。
 * 現在：同一套導向上採樣（跟 utils/fullResExport.ts 存大圖的公式一樣：每個小區域學「原圖 → 成品」的 a、b，再加殘差）
 * 每一格都在 GPU 上算，拖著時和放手後是同一個程式算出來的同一張圖，放手時畫面完全不變。
 *
 * 輸入（都放在 GPU 上，大小只在畫面／拼好那張換尺寸時才重新配置，兩指捏合中每格不重新配置）：
 *   O ＝ 整個畫面（不含整體，畫面本身的解析度）—— 畫面重畫才更新，畫布直接上傳（GPU 對 GPU、位元組不轉換）
 *   D ＝ 拼好的那張（不含整體）整張 —— 拼好那張換了才上傳一次
 *   P ＝ 拼好的那張套完整體特效後 —— 拖滑桿時每格只讀照片看得到的那一塊（約 100 萬像素）；
 *        捏合中特效沒變，第一格把整張讀一次，之後每格不用讀。
 *        直接從特效畫布自己的 GPU 讀那一塊（readGpuWindow），不把整張特效畫布畫進 2D 畫布 ——
 *        那樣 iPhone 每格都要整張讀回（約 20MB），以前實機放大後因此閃退
 * 像素直接以位元組上傳（色域跟畫面一樣，不經過瀏覽器的色彩轉換），輸出畫布的色域跟畫面一樣。 */
import { configureWebglWide } from './colorSpace';

const VS = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;

/* 列的方向：O、D 由上往下（畫布直接上傳）；P 由下往上（readPixels 讀來的），取值時翻過來。
   區域座標 q：拼好那張上 (uOff0 + q)，q 由上往下 */
const P_AT = `
uniform ivec2 uR0; uniform int uCH;
vec3 pAt(highp sampler2D t, ivec2 q){ ivec2 a = uR0 + q; return texelFetch(t, ivec2(a.x, uCH - 1 - a.y), 0).rgb; }
vec3 dAt(highp sampler2D t, ivec2 q){ return texelFetch(t, uR0 + q, 0).rgb; }`;

/* 特效畫布是 sRGB、畫面是 Display P3 時，P 先換成 P3（跟瀏覽器把 sRGB 畫進 P3 畫布同一個換法） */
const CONV = `
uniform bool uConv;
float lin(float c){ return c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4); }
float enc(float c){ return c <= 0.0031308 ? c * 12.92 : 1.055 * pow(c, 1.0 / 2.4) - 0.055; }
vec3 cv(vec3 c){
  if (!uConv) return c;
  vec3 l = vec3(lin(c.r), lin(c.g), lin(c.b));
  l = clamp(mat3(0.8224621, 0.0331941, 0.0170827, 0.1775380, 0.9668058, 0.0723974, 0.0, 0.0, 0.9105199) * l, 0.0, 1.0);
  return floor(vec3(enc(l.r), enc(l.g), enc(l.b)) * 255.0 + 0.5) / 255.0;
}`;

/* 第一步：2×2 平均到格子上（每個通道一張：Dg、Pg、Dg²、Dg·Pg），數值用 0～255（跟 CPU 版的 eps 一致） */
const FS_STATS = `#version 300 es
precision highp float; precision highp int;
uniform highp sampler2D uD, uP; uniform ivec2 uPS;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2;
${P_AT}${CONV}
void main(){
  ivec2 g = ivec2(gl_FragCoord.xy);
  vec3 sd = vec3(0.0), sp = vec3(0.0); float n = 0.0;
  for (int yy = 0; yy < 2; yy++) for (int xx = 0; xx < 2; xx++) {
    ivec2 q = g * 2 + ivec2(xx, yy);
    if (q.x < uPS.x && q.y < uPS.y) { sd += dAt(uD, q); sp += cv(pAt(uP, q)); n += 1.0; }
  }
  vec3 d = sd / n * 255.0, pp = sp / n * 255.0;
  o0 = vec4(d.r, pp.r, d.r * d.r, d.r * pp.r);
  o1 = vec4(d.g, pp.g, d.g * d.g, d.g * pp.g);
  o2 = vec4(d.b, pp.b, d.b * d.b, d.b * pp.b);
}`;

/* 5×5 方框平均（分兩次：橫、直），邊緣夾住（跟 CPU 版 boxMean 一樣） */
const FS_BOX = `#version 300 es
precision highp float; precision highp int;
uniform highp sampler2D u0, u1, u2; uniform ivec2 uDir, uSize;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2;
void main(){
  ivec2 g = ivec2(gl_FragCoord.xy);
  vec4 a = vec4(0.0), b = vec4(0.0), c = vec4(0.0);
  for (int i = -2; i <= 2; i++) {
    ivec2 q = clamp(g + uDir * i, ivec2(0), uSize - 1);
    a += texelFetch(u0, q, 0); b += texelFetch(u1, q, 0); c += texelFetch(u2, q, 0);
  }
  o0 = a / 5.0; o1 = b / 5.0; o2 = c / 5.0;
}`;

/* 每個通道的 a、b：a ＝ cov / (var + eps)，夾在 0～4；b ＝ mP − a·mD */
const FS_AB = `#version 300 es
precision highp float; precision highp int;
#define EPS 16.0
uniform highp sampler2D u0, u1, u2;
layout(location=0) out vec4 oA; layout(location=1) out vec4 oB; layout(location=2) out vec4 oX;
vec2 ab(vec4 m){ float v = m.z - m.x * m.x, cv = m.w - m.x * m.y; float a = clamp(cv / (v + EPS), 0.0, 4.0); return vec2(a, m.y - a * m.x); }
void main(){
  ivec2 g = ivec2(gl_FragCoord.xy);
  vec2 r = ab(texelFetch(u0, g, 0)), gg = ab(texelFetch(u1, g, 0)), b = ab(texelFetch(u2, g, 0));
  oA = vec4(r.x, gg.x, b.x, 0.0); oB = vec4(r.y, gg.y, b.y, 0.0); oX = vec4(0.0);
}`;

/* 格子上的 a、b 在連續座標（區域像素單位）上雙線性取值 */
const AB_AT = `
vec3 gridAt(highp sampler2D t, vec2 p, ivec2 gs){
  vec2 f = (p + 0.5) / 2.0 - 0.5;
  ivec2 i0 = clamp(ivec2(floor(f)), ivec2(0), gs - 1), i1 = clamp(i0 + 1, ivec2(0), gs - 1);
  vec2 t2 = clamp(f - vec2(i0), 0.0, 1.0);
  vec3 a = mix(texelFetch(t, i0, 0).rgb, texelFetch(t, ivec2(i1.x, i0.y), 0).rgb, t2.x);
  vec3 b = mix(texelFetch(t, ivec2(i0.x, i1.y), 0).rgb, texelFetch(t, i1, 0).rgb, t2.x);
  return mix(a, b, t2.y);
}`;

/* 殘差（成品 −（a·原圖＋b）），在區域大小上，四捨五入、夾在 ±127，存成 +128 的 8 位元（跟 CPU 版的 Int8 一樣） */
const FS_RES = `#version 300 es
precision highp float; precision highp int;
uniform highp sampler2D uD, uP, uA, uB; uniform ivec2 uGS;
out vec4 o;
${AB_AT}${P_AT}${CONV}
void main(){
  ivec2 q = ivec2(gl_FragCoord.xy);
  vec2 p = vec2(q);
  vec3 a = gridAt(uA, p, uGS), b = gridAt(uB, p, uGS);
  vec3 d = dAt(uD, q) * 255.0, pp = cv(pAt(uP, q)) * 255.0;
  vec3 r = clamp(floor(pp - (a * d + b) + 0.5), -127.0, 127.0);
  o = vec4((r + 128.0) / 255.0, 1.0);
}`;

/* 最後：畫面解析度的每一點 ＝ a·原圖＋b＋殘差（a、b、殘差都雙線性取值）。輸出畫布跟畫面一樣大、同一個位置，只畫照片那一塊 */
const FS_OUT = `#version 300 es
precision highp float; precision highp int;
uniform highp sampler2D uO, uA, uB, uR; uniform ivec2 uGS, uPS, uMS, uW0; uniform vec2 uK, uOff;
out vec4 o;
${AB_AT}
void main(){
  ivec2 X = ivec2(int(gl_FragCoord.x), uMS.y - 1 - int(gl_FragCoord.y));
  vec2 p = (vec2(X - uW0) + 0.5) * uK - 0.5 + uOff;
  vec3 a = gridAt(uA, p, uGS), b = gridAt(uB, p, uGS);
  ivec2 i0 = clamp(ivec2(floor(p)), ivec2(0), uPS - 1), i1 = clamp(i0 + 1, ivec2(0), uPS - 1);
  vec2 t = clamp(p - vec2(i0), 0.0, 1.0);
  vec3 r0 = mix(texelFetch(uR, i0, 0).rgb, texelFetch(uR, ivec2(i1.x, i0.y), 0).rgb, t.x);
  vec3 r1 = mix(texelFetch(uR, ivec2(i0.x, i1.y), 0).rgb, texelFetch(uR, i1, 0).rgb, t.x);
  vec3 r = mix(r0, r1, t.y) * 255.0 - 128.0;
  vec3 v = a * (texelFetch(uO, X, 0).rgb * 255.0) + b + r;
  o = vec4(clamp(floor(v + 0.5), 0.0, 255.0) / 255.0, 1.0);
}`;

type Prog = { p: WebGLProgram; u: (n: string) => WebGLUniformLocation | null };
type Tex = { t: WebGLTexture; w: number; h: number };
/** 一次要畫的那一塊：畫面上 (X0,Y0,W,H)；拼好那張上的區域 (x0,y0,pw,ph)；畫面一點對到區域的比例與起點偏移 */
export type GuidedView = { X0: number; Y0: number; W: number; H: number; x0: number; y0: number; pw: number; ph: number;
  kx: number; ky: number; ox: number; oy: number; conv: boolean };

const GRID_STEP = 128;
const up = (v: number) => Math.max(GRID_STEP, Math.ceil(v / GRID_STEP) * GRID_STEP);

export class GuidedWindowGpu {
  readonly canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private progs: Record<'stats' | 'box' | 'ab' | 'res' | 'out', Prog>;
  private vao: WebGLVertexArrayObject;
  private O: Tex | null = null; private D: Tex | null = null; private P: Tex | null = null; private R: Tex | null = null;
  private S: Tex[] = []; private T: Tex[] = [];
  private fbR: WebGLFramebuffer | null = null; private fbS: WebGLFramebuffer | null = null; private fbT: WebGLFramebuffer | null = null;
  private statsKey = '';
  private view: GuidedView | null = null;
  private direct: boolean | null = null;
  lost = false;
  readonly wide: boolean;

  private constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext, wide: boolean) {
    this.canvas = canvas; this.gl = gl; this.wide = wide;
    const mk = (fs: string): Prog => {
      const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader'); return s; };
      const p = gl.createProgram()!; gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
      gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link');
      const cache = new Map<string, WebGLUniformLocation | null>();
      return { p, u: n => { if (!cache.has(n)) cache.set(n, gl.getUniformLocation(p, n)); return cache.get(n)!; } };
    };
    this.progs = { stats: mk(FS_STATS), box: mk(FS_BOX), ab: mk(FS_AB), res: mk(FS_RES), out: mk(FS_OUT) };
    this.vao = gl.createVertexArray()!; gl.bindVertexArray(this.vao);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; });
  }

  /** 開不起來（沒有 WebGL2 或不能畫進浮點貼圖）回傳 null，呼叫端照舊用原本那條 */
  static create(wideWanted: boolean): GuidedWindowGpu | null {
    try {
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1;
      const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false });
      if (!gl || !gl.getExtension('EXT_color_buffer_float')) return null;
      let wide = false;
      if (wideWanted) { const cs = configureWebglWide(gl); wide = cs.colorSpace === 'display-p3'; if (!wide) return null; }
      return new GuidedWindowGpu(canvas, gl, wide);
    } catch { return null; }
  }

  private newTex(w: number, h: number, float: boolean): Tex {
    const gl = this.gl, t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.texStorage2D(gl.TEXTURE_2D, 1, float ? gl.RGBA32F : gl.RGBA8, w, h);
    return { t, w, h };
  }
  private drop(x: Tex | null) { if (x) this.gl.deleteTexture(x.t); }
  private fb(texs: Tex[]) {
    const gl = this.gl, f = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    texs.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t.t, 0));
    gl.drawBuffers(texs.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('fbo');
    return f;
  }
  private unpack() {
    const gl = this.gl;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  }
  /** 尺寸一樣就沿用，不一樣才重新配置 */
  private sized(cur: Tex | null, w: number, h: number) {
    if (cur && cur.w === w && cur.h === h) return cur;
    this.drop(cur); this.statsKey = ''; return this.newTex(w, h, false);
  }

  /** 畫布能不能「直接上傳、位元組不變」（跟 getImageData 讀出來的一模一樣）：一個色域這樣的小畫布實測一次 */
  directUploadOk(colorSpace: 'srgb' | 'display-p3'): boolean {
    if (this.direct !== null) return this.direct;
    this.direct = false;
    try {
      const c = document.createElement('canvas'); c.width = 4; c.height = 2;
      const g = c.getContext('2d', { colorSpace, willReadFrequently: true }) as CanvasRenderingContext2D | null;
      if (!g || (g.getContextAttributes?.().colorSpace ?? 'srgb') !== colorSpace) return false;
      ['#ff2010', '#10e040', '#2030ff', '#c8a064', '#000000', '#ffffff', '#7f3fbf', '#40c0c0'].forEach((col, i) => { g.fillStyle = col; g.fillRect(i % 4, i >> 2, 1, 1); });
      const want = g.getImageData(0, 0, 4, 2).data;
      const gl = this.gl, t = this.newTex(4, 2, false);
      this.unpack(); gl.bindTexture(gl.TEXTURE_2D, t.t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, c);
      const f = this.fb([t]); const got = new Uint8Array(32);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.pixelStorei(gl.PACK_ALIGNMENT, 1); gl.readPixels(0, 0, 4, 2, gl.RGBA, gl.UNSIGNED_BYTE, got);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(f); this.drop(t);
      let ok = true; for (let i = 0; i < 32; i++) if (Math.abs(got[i] - want[i]) > 0) ok = false;
      this.direct = ok;
    } catch { this.direct = false; }
    return this.direct;
  }

  /** 整個畫面（不含整體）。src 是畫布就直接上傳（要先確認 directUploadOk），不然給讀好的位元組 */
  setO(src: HTMLCanvasElement | Uint8ClampedArray, w: number, h: number): boolean {
    if (this.lost) return false;
    try {
      const gl = this.gl; this.O = this.sized(this.O, w, h); this.unpack();
      gl.bindTexture(gl.TEXTURE_2D, this.O.t);
      if (src instanceof HTMLCanvasElement) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, src);
      else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, src);
      if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
      return !gl.isContextLost();
    } catch { return false; }
  }
  /** 拼好的那張（不含整體）整張 */
  setD(src: HTMLCanvasElement | Uint8ClampedArray, w: number, h: number): boolean {
    if (this.lost) return false;
    try {
      const gl = this.gl; this.D = this.sized(this.D, w, h); this.statsKey = ''; this.unpack();
      gl.bindTexture(gl.TEXTURE_2D, this.D.t);
      if (src instanceof HTMLCanvasElement) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, src);
      else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, src);
      return !gl.isContextLost();
    } catch { return false; }
  }
  /** 特效結果的一塊（readPixels 讀來、由下往上）：放在整張 P（cw×ch）由下往上的 (x, yb) */
  setP(data: Uint8Array, cw: number, ch: number, x: number, yb: number, w: number, h: number): boolean {
    if (this.lost) return false;
    try {
      const gl = this.gl; this.P = this.sized(this.P, cw, ch); this.statsKey = ''; this.unpack();
      gl.bindTexture(gl.TEXTURE_2D, this.P.t);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x, yb, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
      return !gl.isContextLost();
    } catch { return false; }
  }

  private bindTex(prog: Prog, name: string, unit: number, t: Tex | null) {
    const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t ? t.t : null); gl.uniform1i(prog.u(name), unit);
  }
  private run(fb: WebGLFramebuffer | null, x: number, y: number, w: number, h: number) {
    const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(x, y, w, h); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  private box(src: Tex[], fb: WebGLFramebuffer, dir: [number, number], gw: number, gh: number) {
    const gl = this.gl, b = this.progs.box; gl.useProgram(b.p);
    src.forEach((t, i) => this.bindTex(b, 'u' + i, i, t));
    gl.uniform2i(b.u('uDir'), dir[0], dir[1]); gl.uniform2i(b.u('uSize'), gw, gh);
    this.run(fb, 0, 0, gw, gh);
  }
  /** 格子、殘差的貼圖：只長不縮（以 128 為一級），捏合中區域大小每格在變也不重新配置 */
  private ensureWork(pw: number, ph: number) {
    const gw = Math.max(1, Math.ceil(pw / 2)), gh = Math.max(1, Math.ceil(ph / 2));
    const gl = this.gl;
    if (!this.R || this.R.w < pw || this.R.h < ph) {
      this.drop(this.R); if (this.fbR) gl.deleteFramebuffer(this.fbR);
      this.R = this.newTex(up(pw), up(ph), false); this.fbR = this.fb([this.R]);
    }
    if (!this.S.length || this.S[0].w < gw || this.S[0].h < gh) {
      [...this.S, ...this.T].forEach(t => this.drop(t)); if (this.fbS) gl.deleteFramebuffer(this.fbS); if (this.fbT) gl.deleteFramebuffer(this.fbT);
      const W = up(gw), H = up(gh);
      this.S = [0, 1, 2].map(() => this.newTex(W, H, true)); this.T = [0, 1, 2].map(() => this.newTex(W, H, true));
      this.fbS = this.fb(this.S); this.fbT = this.fb(this.T);
    }
    return { gw, gh };
  }

  /** 畫一格：v 給了就照它（區域、P 換了才重算 a、b、殘差），沒給就用上一次的再畫一次（烤進畫面用） */
  render(v?: GuidedView): boolean {
    if (this.lost || !this.O || !this.D || !this.P) return false;
    const view = v ?? this.view; if (!view) return false;
    const gl = this.gl;
    try {
      gl.bindVertexArray(this.vao); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
      const { gw, gh } = this.ensureWork(view.pw, view.ph);
      const sk = [view.x0, view.y0, view.pw, view.ph, view.conv].join(',');
      if (sk !== this.statsKey) {
        const common = (pr: Prog) => { gl.uniform2i(pr.u('uR0'), view.x0, view.y0); gl.uniform1i(pr.u('uCH'), this.P!.h); gl.uniform1i(pr.u('uConv'), view.conv ? 1 : 0); };
        const st = this.progs.stats; gl.useProgram(st.p); common(st);
        this.bindTex(st, 'uD', 0, this.D); this.bindTex(st, 'uP', 1, this.P); gl.uniform2i(st.u('uPS'), view.pw, view.ph);
        this.run(this.fbS, 0, 0, gw, gh);
        this.box(this.S, this.fbT!, [1, 0], gw, gh); this.box(this.T, this.fbS!, [0, 1], gw, gh);
        const ab = this.progs.ab; gl.useProgram(ab.p);
        this.S.forEach((t, i) => this.bindTex(ab, 'u' + i, i, t));
        this.run(this.fbT, 0, 0, gw, gh);                                   // T[0]=a, T[1]=b
        this.box(this.T, this.fbS!, [1, 0], gw, gh); this.box(this.S, this.fbT!, [0, 1], gw, gh);   // 平滑後 T[0]=a, T[1]=b
        const rs = this.progs.res; gl.useProgram(rs.p); common(rs);
        this.bindTex(rs, 'uD', 0, this.D); this.bindTex(rs, 'uP', 1, this.P); this.bindTex(rs, 'uA', 2, this.T[0]); this.bindTex(rs, 'uB', 3, this.T[1]);
        gl.uniform2i(rs.u('uGS'), gw, gh);
        this.run(this.fbR, 0, 0, view.pw, view.ph);
        this.statsKey = sk;
      }
      const o = this.progs.out; gl.useProgram(o.p);
      this.bindTex(o, 'uO', 0, this.O); this.bindTex(o, 'uA', 1, this.T[0]); this.bindTex(o, 'uB', 2, this.T[1]); this.bindTex(o, 'uR', 3, this.R);
      gl.uniform2i(o.u('uGS'), gw, gh); gl.uniform2i(o.u('uPS'), view.pw, view.ph); gl.uniform2i(o.u('uMS'), this.O.w, this.O.h);
      gl.uniform2i(o.u('uW0'), view.X0, view.Y0);
      gl.uniform2f(o.u('uK'), view.kx, view.ky); gl.uniform2f(o.u('uOff'), view.ox, view.oy);
      this.run(null, view.X0, this.O.h - view.Y0 - view.H, view.W, view.H);
      this.view = view;
      return !gl.isContextLost();
    } catch { return false; }
  }
  /** P 換了（特效重算）：下一次 render 要重算 a、b、殘差 */
  invalidateStats() { this.statsKey = ''; }

  dispose() {
    try {
      const gl = this.gl;
      [this.O, this.D, this.P, this.R, ...this.S, ...this.T].forEach(t => this.drop(t));
      for (const f of [this.fbR, this.fbS, this.fbT]) if (f) gl.deleteFramebuffer(f);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    } catch { /* 已經沒了 */ }
    this.O = this.D = this.P = this.R = null; this.S = []; this.T = [];
    this.canvas.width = this.canvas.height = 1; this.lost = true;
  }
}

/** 從一張 WebGL 畫布（特效畫布）自己的 context 只讀回 (x,y,w,h) 那一塊（列由下往上，跟 GPU 一樣），用呼叫端給的暫存，不產生新的大塊記憶體。
    狀態（讀取的 framebuffer、PACK 設定）讀完照原樣放回，不影響特效之後的繪製 */
export function readGpuWindow(gl: WebGLRenderingContext, canvasH: number, x: number, y: number, w: number, h: number,
                              raw: Uint8Array): boolean {
  const gl2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext ? gl : null;
  const target = gl2 ? gl2.READ_FRAMEBUFFER : gl.FRAMEBUFFER;
  const prevFb = gl.getParameter(gl2 ? gl2.READ_FRAMEBUFFER_BINDING : gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
  const prevPack = gl2 ? gl2.getParameter(gl2.PIXEL_PACK_BUFFER_BINDING) as WebGLBuffer | null : null;
  const prevAlign = gl.getParameter(gl.PACK_ALIGNMENT) as number;
  try {
    if (gl2 && prevPack) gl2.bindBuffer(gl2.PIXEL_PACK_BUFFER, null);
    gl.bindFramebuffer(target, null); gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
    while (gl.getError() !== gl.NO_ERROR) { /* 先清掉之前留下的錯誤旗標，下面才看得出是不是這次讀失敗 */ }
    gl.readPixels(x, canvasH - y - h, w, h, gl.RGBA, gl.UNSIGNED_BYTE, raw);
    if (gl.getError() !== gl.NO_ERROR) return false;
  } finally {
    gl.bindFramebuffer(target, prevFb); gl.pixelStorei(gl.PACK_ALIGNMENT, prevAlign);
    if (gl2 && prevPack) gl2.bindBuffer(gl2.PIXEL_PACK_BUFFER, prevPack);
  }
  return !gl.isContextLost();
}
