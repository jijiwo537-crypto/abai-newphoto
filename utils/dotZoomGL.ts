/* 點陣文字放大時的畫面：整塊預覽區一張固定大小的畫布，每一格照現在的倍率重新畫點 —— 放大多少都是銳利的。
   點可能有好幾萬個，用一般畫布每格重畫會掉格；這裡把「哪些點亮著」放進顯示卡，
   直向、橫向各算一次「這個像素被哪一顆點蓋住多少」，兩個相乘就是跟一般畫布一樣的邊緣。 */
const VS = `#version 300 es
void main(){ gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0., 1.); }`;
const FS = `#version 300 es
precision highp float; precision highp sampler2D;
uniform sampler2D bits, ax, ay; uniform float H; out vec4 o;
float b(float x, float y){ return texelFetch(bits, ivec2(int(x), int(y)), 0).r; }
void main(){
  ivec2 p = ivec2(int(gl_FragCoord.x), int(H - gl_FragCoord.y));
  vec4 x = texelFetch(ax, ivec2(p.x, 0), 0), y = texelFetch(ay, ivec2(p.y, 0), 0);
  float c = 0.;
  if (x.y > 0. && y.y > 0.) c += x.y * y.y * b(x.x, y.x);
  if (x.w > 0. && y.y > 0.) c += x.w * y.y * b(x.z, y.x);
  if (x.y > 0. && y.w > 0.) c += x.y * y.w * b(x.x, y.z);
  if (x.w > 0. && y.w > 0.) c += x.w * y.w * b(x.z, y.z);
  o = vec4(min(c, 1.));
}`;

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

export class DotZoomGL {
  private gl: WebGL2RenderingContext; private pr: WebGLProgram; private tex: WebGLTexture[]; private bw = 0; private bh = 0; private x = new Float32Array(0); private y = new Float32Array(0);
  static create(c: HTMLCanvasElement) {
    try { const gl = c.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false }); return gl && !gl.isContextLost() ? new DotZoomGL(gl, c) : null; } catch { return null; }
  }
  private constructor(gl: WebGL2RenderingContext, private c: HTMLCanvasElement) {
    this.gl = gl; const pr = this.pr = gl.createProgram()!;
    for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) { const sh = gl.createShader(t)!; gl.shaderSource(sh, s); gl.compileShader(sh); gl.attachShader(pr, sh); }
    gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(pr) ?? 'dot zoom');
    gl.useProgram(pr); ['bits', 'ax', 'ay'].forEach((n, i) => gl.uniform1i(gl.getUniformLocation(pr, n), i));
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.disable(gl.BLEND);
    this.tex = [0, 1, 2].map(i => { const t = gl.createTexture()!; gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); return t; });
  }
  get lost() { return this.gl.isContextLost(); }
  bits(d: Uint8Array, W: number, H: number) {
    const gl = this.gl, b = new Uint8Array(d.length); for (let i = 0; i < d.length; i++) b[i] = d[i] ? 255 : 0;
    gl.activeTexture(gl.TEXTURE0); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, W, H, 0, gl.RED, gl.UNSIGNED_BYTE, b); this.bw = W; this.bh = H;
  }
  /** 全部用實體像素：左上角 (ox, oy)、每個字寬高 cw/ch、點的邊長 sz */
  draw(w: number, h: number, ox: number, oy: number, cw: number, ch: number, sz: number, px: ArrayLike<number>, py: ArrayLike<number>) {
    const gl = this.gl; if (this.c.width !== w || this.c.height !== h) { this.c.width = w; this.c.height = h; }
    if (this.x.length < w * 4) this.x = new Float32Array(w * 4); if (this.y.length < h * 4) this.y = new Float32Array(h * 4);
    dotAxis(this.x, w, this.bw, i => ox + px[i] * cw, sz / 2); dotAxis(this.y, h, this.bh, i => oy + py[i] * ch, sz / 2);
    gl.viewport(0, 0, w, h); gl.uniform1f(gl.getUniformLocation(this.pr, 'H'), h);
    gl.activeTexture(gl.TEXTURE1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, 1, 0, gl.RGBA, gl.FLOAT, this.x.subarray(0, w * 4));
    gl.activeTexture(gl.TEXTURE2); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, h, 1, 0, gl.RGBA, gl.FLOAT, this.y.subarray(0, h * 4));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  dispose() { this.tex.forEach(t => this.gl.deleteTexture(t)); this.gl.deleteProgram(this.pr); this.gl.getExtension('WEBGL_lose_context')?.loseContext(); this.c.width = this.c.height = 0; }
}
