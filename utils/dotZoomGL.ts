/* 點陣文字的點和光全部由這裡畫（預覽、放大、存檔同一份）。放大時是整塊預覽區一張固定大小的畫布，每一格照現在的倍率重新畫點 —— 放大多少都是銳利的。
   點可能有好幾萬個，用一般畫布每格重畫會掉格；這裡把「哪些點亮著」放進顯示卡，
   直向、橫向各算一次「這個像素碰到哪幾顆點」，再照圓形算蓋住多少。 */
const VS = `#version 300 es
void main(){ gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0., 1.); }`;
/* 點是正圓：直向切 8 條，每一條算「圓在這個像素裡的寬度」（精確值），小到不足一個像素也不會忽濃忽淡。
   發光照貼圖同一套：每一個點自己往外散三層光（模糊 ×1、×2、×3），三層用「1 − Π(1 − 光)」疊起來 —— 貼著點最亮、一路漸淡；
   滑桿調的是光散多遠（跟貼圖一樣），不是整層的透明度。每一層的濃淡先算成表 prof（見 glowProfile） */
const FS = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D bits, ax, ay, px, py, prof; uniform float H, R, reach; uniform int mode; uniform ivec2 N; out vec4 o;
float bit(int x, int y){ return texelFetch(bits, ivec2(x, y), 0).r; }
float disc(float x, float y, vec2 q){
  if (bit(int(x), int(y)) < .5) return 0.;
  vec2 c = vec2(texelFetch(px, ivec2(int(x), 0), 0).r, texelFetch(py, ivec2(int(y), 0), 0).r) - q; float a = 0.;
  for (int i = 0; i < 8; i++) { float d = (float(i) + .5) / 8. - c.y, h = R * R - d * d; if (h > 0.) { h = sqrt(h); a += max(0., min(1., c.x + h) - max(0., c.x - h)); } }
  return a / 8.;
}
void main(){
  ivec2 p = ivec2(int(gl_FragCoord.x), int(H - gl_FragCoord.y)); vec2 q = vec2(p); float c = 0.;
  if (mode != 1) {
    vec4 x = texelFetch(ax, ivec2(p.x, 0), 0), y = texelFetch(ay, ivec2(p.y, 0), 0);
    if (x.y > 0. && y.y > 0.) c += disc(x.x, y.x, q);
    if (x.w > 0. && y.y > 0.) c += disc(x.z, y.x, q);
    if (x.y > 0. && y.w > 0.) c += disc(x.x, y.z, q);
    if (x.w > 0. && y.w > 0.) c += disc(x.z, y.z, q);
    c = min(c, 1.);
  }
  float g = 0.;
  if (mode != 0 && reach > 0.) {
    int ix = int(texelFetch(ax, ivec2(p.x, 1), 0).x), iy = int(texelFetch(ay, ivec2(p.y, 1), 0).x), W = textureSize(bits, 0).x, T = textureSize(bits, 0).y; vec3 s = vec3(0.);
    for (int j = max(0, iy - N.y); j <= min(T - 1, iy + N.y); j++) {
      float dy = texelFetch(py, ivec2(j, 0), 0).r - q.y - .5; if (abs(dy) >= reach) continue;
      for (int i = max(0, ix - N.x); i <= min(W - 1, ix + N.x); i++) {
        if (bit(i, j) < .5) continue;
        float t = length(vec2(texelFetch(px, ivec2(i, 0), 0).r - q.x - .5, dy)) / reach * 255.; if (t >= 255.) continue;
        int k = int(t); s += mix(texelFetch(prof, ivec2(k, 0), 0).rgb, texelFetch(prof, ivec2(k + 1, 0), 0).rgb, fract(t));
      }
    }
    s = 1. - min(s, 1.); g = 1. - s.r * s.g * s.b;
    if (g > 0.) g = clamp(g + (fract(52.9829189 * fract(dot(q, vec2(.06711056, .00583715)))) - .5) / 255., 0., 1.);
  }
  o = vec4(mode == 1 ? g : c + g * (1. - c));
}`;

/** 發光最大時，最窄那層光的大小（點直徑的幾倍）；另外兩層是它的 2、3 倍 */
export const GLOW_UNIT = 0.45;
/** 光最遠算到幾個點直徑（再外面不到 1/255） */
export const glowReach = (amount: number) => amount > 0 ? 0.5 + 3 * GLOW_UNIT * amount * 2.4 : 0;
/** 一個圓點（直徑 1）的三層光，離圓心 0～reach 的濃淡（高斯模糊過的圓，精確積分；256 格，每格 RGBA＝三層＋0）。
    最外面減掉尾巴的值，邊界剛好歸零、看不到一圈界線 */
export function glowProfile(amount: number, out = new Float32Array(1024)) {
  out.fill(0); const far = glowReach(amount); if (!far) return out;
  /* e^(−x)·I0(x)（Abramowitz & Stegun 9.8.1／9.8.2） */
  const i0 = (x: number) => { if (x < 3.75) { const t = (x / 3.75) ** 2; return Math.exp(-x) * (1 + t * (3.5156229 + t * (3.0899424 + t * (1.2067492 + t * (.2659732 + t * (.0360768 + t * .0045813)))))); }
    const t = 3.75 / x; return (.39894228 + t * (.01328592 + t * (.00225319 + t * (-.00157565 + t * (.00916281 + t * (-.02057706 + t * (.02635537 + t * (-.01647633 + t * .00392377)))))))) / Math.sqrt(x); };
  for (let l = 0; l < 3; l++) {
    const v = (GLOW_UNIT * amount * (l + 1)) ** 2, sd = Math.sqrt(v);
    for (let k = 0; k < 256; k++) {
      const r = k / 255 * far, lo = Math.max(0, r - 6 * sd), hi = Math.min(.5, r + 6 * sd); if (hi <= lo) continue;
      let a = 0; const n = 32, h = (hi - lo) / n; for (let i = 0; i < n; i++) { const t = lo + (i + .5) * h; a += t / v * Math.exp(-((r - t) ** 2) / (2 * v)) * i0(r * t / v); } out[k * 4 + l] = a * h;
    }
    const tail = out[255 * 4 + l]; for (let k = 0; k < 256; k++) out[k * 4 + l] = Math.max(0, out[k * 4 + l] - tail);
  }
  return out;
}

/** 每個像素被哪兩顆點蓋住、各蓋多少（點是邊長 2h 的方塊，中心在 at(i)，由小到大） */
export function dotAxis(out: Float32Array, n: number, count: number, at: (i: number) => number, h: number) {
  out.fill(0, 0, n * 4);
  for (let i = 0; i < count; i++) {
    const a = at(i) - h, b = at(i) + h; if (b <= 0) continue; if (a >= n) break;
    for (let p = Math.max(0, Math.floor(a)), e = Math.min(n - 1, Math.ceil(b) - 1); p <= e; p++) {
      const c = Math.min(b, p + 1) - Math.max(a, p); if (c <= 0) continue;
      const j = p * 4 + (out[p * 4 + 1] > 0 ? 2 : 0); if (j % 4 === 2 && out[j + 1] >= c) continue;
      out[j] = i; out[j + 1] = c;
    }
  }
}

/** 每個像素離哪一顆點最近（at(i) 由小到大） */
export function dotNear(out: Float32Array, n: number, count: number, at: (i: number) => number) {
  for (let p = 0, i = 0; p < n; p++) { while (i < count - 1 && at(i + 1) - (p + .5) < (p + .5) - at(i)) i++; out[p * 4] = i; }
}
/** 全部用實體像素：左上角 (ox, oy)、每個字寬高 cw/ch、點的直徑 d、發光 0～1、畫什麼（點／光／兩個疊好） */
export interface DotView { w: number; h: number; ox: number; oy: number; cw: number; ch: number; d: number; px: ArrayLike<number>; py: ArrayLike<number>; glow: number; mode: 'dots' | 'glow' | 'both' }

export class DotZoomGL {
  private gl: WebGL2RenderingContext; private pr: WebGLProgram; private tex: WebGLTexture[]; private bw = 0; private bh = 0;
  private x = new Float32Array(0); private y = new Float32Array(0); private prof = new Float32Array(1024); private lit = -1; private at: Record<string, WebGLUniformLocation | null> = {};
  /** 一張畫布能畫多大（存檔一塊一塊畫時用） */
  readonly max: number;
  static create(c: HTMLCanvasElement) {
    try { const gl = c.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false }); return gl && !gl.isContextLost() ? new DotZoomGL(gl, c) : null; } catch { return null; }
  }
  private constructor(gl: WebGL2RenderingContext, readonly canvas: HTMLCanvasElement) {
    this.gl = gl; const pr = this.pr = gl.createProgram()!; this.max = Math.min(2048, gl.getParameter(gl.MAX_TEXTURE_SIZE) || 2048);
    for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) { const sh = gl.createShader(t)!; gl.shaderSource(sh, s); gl.compileShader(sh); gl.attachShader(pr, sh); gl.deleteShader(sh); }
    gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(pr) ?? 'dot zoom');
    const names = ['bits', 'ax', 'ay', 'px', 'py', 'prof']; gl.useProgram(pr); names.forEach((n, i) => gl.uniform1i(gl.getUniformLocation(pr, n), i)); for (const n of ['H', 'R', 'reach', 'mode', 'N']) this.at[n] = gl.getUniformLocation(pr, n);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.disable(gl.BLEND);
    this.tex = names.map((_, i) => { const t = gl.createTexture()!; gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); return t; });
  }
  get lost() { return this.gl.isContextLost(); }
  bits(d: Uint8Array, W: number, H: number) {
    const gl = this.gl, b = new Uint8Array(d.length); for (let i = 0; i < d.length; i++) b[i] = d[i] ? 255 : 0;
    gl.activeTexture(gl.TEXTURE0); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, W, H, 0, gl.RED, gl.UNSIGNED_BYTE, b); this.bw = W; this.bh = H;
  }
  /** 畫在畫布左上角 w×h。grow＝畫布只變大不變小（同一張拿來畫好幾種大小時，不用一直重開） */
  draw(v: DotView, grow = false) {
    const gl = this.gl, c = this.canvas, { w, h } = v, W = this.bw, T = this.bh, r = v.d / 2, reach = v.mode === 'dots' ? 0 : glowReach(v.glow) * v.d;
    const cw = grow ? Math.max(c.width, w) : w, ch = grow ? Math.max(c.height, h) : h; if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
    if (this.x.length < w * 8) this.x = new Float32Array(w * 8); if (this.y.length < h * 8) this.y = new Float32Array(h * 8);
    const X = new Float32Array(W), Y = new Float32Array(T); let sx = 1e9, sy = 1e9;
    for (let i = 0; i < W; i++) { X[i] = v.ox + v.px[i] * v.cw; if (i) sx = Math.min(sx, X[i] - X[i - 1]); } for (let i = 0; i < T; i++) { Y[i] = v.oy + v.py[i] * v.ch; if (i) sy = Math.min(sy, Y[i] - Y[i - 1]); }
    const fx = (i: number) => X[i], fy = (i: number) => Y[i];
    dotAxis(this.x, w, W, fx, r); dotAxis(this.y, h, T, fy, r); if (reach) { dotNear(this.x.subarray(w * 4), w, W, fx); dotNear(this.y.subarray(h * 4), h, T, fy); }
    gl.viewport(0, ch - h, w, h); gl.uniform1f(this.at.H, ch); gl.uniform1f(this.at.R, r); gl.uniform1f(this.at.reach, reach); gl.uniform1i(this.at.mode, v.mode === 'dots' ? 0 : v.mode === 'glow' ? 1 : 2);
    /* 最近那顆的左右各要看幾顆才不會漏掉光（最近的一定在半個點距內） */
    const near = (step: number) => Math.min(6, Math.floor(reach / step + .5)); gl.uniform2i(this.at.N, near(sx), near(sy));
    const put = (unit: number, tw: number, th: number, d: Float32Array, one = false) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.texImage2D(gl.TEXTURE_2D, 0, one ? gl.R32F : gl.RGBA32F, tw, th, 0, one ? gl.RED : gl.RGBA, gl.FLOAT, d); };
    put(1, w, 2, this.x.subarray(0, w * 8)); put(2, h, 2, this.y.subarray(0, h * 8)); put(3, W, 1, X, true); put(4, T, 1, Y, true);
    if (reach && this.lit !== v.glow) { this.lit = v.glow; put(5, 256, 1, glowProfile(v.glow, this.prof)); }
    gl.drawArrays(gl.TRIANGLES, 0, 3); return !gl.isContextLost();
  }
  dispose() { this.tex.forEach(t => this.gl.deleteTexture(t)); this.gl.deleteProgram(this.pr); this.gl.getExtension('WEBGL_lose_context')?.loseContext(); this.canvas.width = this.canvas.height = 0; }
}
