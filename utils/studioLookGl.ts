/* 編輯裡的人像、仿色：把「目前套的濾鏡、調節、特效」即時套在工具的畫面上（只管顯示，工具自己的像素不動）。
 *
 * 看到的 ＝ 完整成像(R) ＋ 色表(現在的像素) − 色表(算 R 當時的像素)
 *   · 只有顏色的調整（濾鏡、曝光、曲線…）：沒有 R，直接查色表，每一筆都是正確答案。
 *   · 有柔光、顆粒、暗角、遮色片這類要看整張的：R 是用存檔那一套算的完整結果。沒動過的地方就是 R 本人，
 *     正在修的地方用色表的差值馬上跟上；停手後重算 R，差值歸零。
 * 有構圖時在「構圖後」的座標上算（特效本來就是套在構圖後的照片上），用反矩陣去工具的畫布取像素。 */
import { retireGl } from './glRetire';
import type { Mat3 } from './compose';

const VS = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}`;
const FS = `#version 300 es
precision highp float;precision highp sampler3D;
uniform sampler2D uCur,uRef,uFull;uniform sampler3D uCube;uniform vec2 uOut,uSrc,uAt;uniform mat3 uInv;uniform float uN;uniform bool uHasFull,uGeo,uFlip,uStraight;out vec4 o;
vec3 cube(vec3 c){return texture(uCube,(clamp(c,0.,1.)*(uN-1.)+.5)/uN).rgb;}
void main(){vec2 p=vec2(uAt.x+gl_FragCoord.x,uAt.y-gl_FragCoord.y),s=p/uOut;
if(uGeo){vec3 q=uInv*vec3(p,1.);s=q.xy/q.z/uSrc;}
vec4 c=texture(uCur,uFlip?vec2(s.x,1.-s.y):s);vec3 v=cube(c.rgb);float a=c.a;
if(uHasFull){vec4 f=texture(uFull,p/uOut);v=f.rgb+v-cube(texture(uRef,s).rgb);a=f.a;}
v=clamp(v,0.,1.);o=vec4(uStraight?v:v*a,a);}`;

/** 這次只有這一塊換了（像素就在記憶體裡，直接傳那一塊，不用把整張畫布讀回來） */
export interface LookPatch { image: ImageData; x: number; y: number; w: number; h: number; sx: number; sy: number }
/** 哪裡是新的：整張／同樣內容的另一張顯示卡畫布／幾小塊 */
export type LookFresh = 'all' | HTMLCanvasElement | LookPatch[];
export class StudioLookGl {
  /** 測試看的：上傳、複製各花多久 */
  static stat = { put: 0, copy: 0, n: 0, kind: '', size: '' };
  readonly canvas = document.createElement('canvas');
  private tex: Record<'cur' | 'ref' | 'full' | 'cube', WebGLTexture>;
  private size: Record<string, string> = {};
  private at: Record<string, WebGLUniformLocation | null> = {};
  private n = 0;
  hasFull = false;
  private flip = false;
  private vao: WebGLVertexArrayObject | null;
  private constructor(private gl: WebGL2RenderingContext, private pr: WebGLProgram, private shared: boolean) {
    const t = () => gl.createTexture()!;
    this.tex = { cur: t(), ref: t(), full: t(), cube: t() };
    gl.useProgram(pr);
    for (const u of ['uCur', 'uRef', 'uFull', 'uCube', 'uOut', 'uSrc', 'uInv', 'uN', 'uHasFull', 'uGeo', 'uAt', 'uFlip', 'uStraight']) this.at[u] = gl.getUniformLocation(pr, u);
    gl.uniform1i(this.at.uCur, 0); gl.uniform1i(this.at.uRef, 1); gl.uniform1i(this.at.uFull, 2); gl.uniform1i(this.at.uCube, 3);
    gl.uniform1i(this.at.uStraight, shared ? 1 : 0); this.vao = gl.createVertexArray(); gl.disable(gl.BLEND); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    /* 還沒用到的格子也要有東西，不然取樣器不完整 */
    for (const k of ['cur', 'ref', 'full'] as const) this.blank(k);
  }
  /** with：借用工具自己那個顯示卡環境（仿色）。工具剛畫好的那張直接在顯示卡裡接著算，不用每一格把整張照片搬出來再搬進去（1800×1350 每次約 18ms） */
  static create(from?: HTMLCanvasElement | null): StudioLookGl | null {
    try {
      const c = from ?? document.createElement('canvas'), gl = c.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false }) as WebGL2RenderingContext | null;
      if (!gl) return null;
      const sh = (t: number, s: string) => { const x = gl.createShader(t)!; gl.shaderSource(x, s); gl.compileShader(x); return x; };
      const pr = gl.createProgram()!; gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { if (!from) retireGl(gl); return null; }
      const me = new StudioLookGl(gl, pr, !!from); (me as { canvas: HTMLCanvasElement }).canvas = c; return me;
    } catch { return null; }
  }
  get lost() { return this.gl.isContextLost(); }
  private bind(k: 'cur' | 'ref' | 'full') {
    const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + { cur: 0, ref: 1, full: 2 }[k]); gl.bindTexture(gl.TEXTURE_2D, this.tex[k]);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  private blank(k: 'cur' | 'ref' | 'full') { const gl = this.gl; this.bind(k); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); this.size[k] = '1x1'; }
  private put(k: 'cur' | 'ref' | 'full', c: HTMLCanvasElement) {
    const gl = this.gl, s = `${c.width}x${c.height}`; this.bind(k);
    if (this.size[k] === s) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, c);
    else { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); this.size[k] = s; }
  }
  setCube(rgb: Uint8ClampedArray, n: number) {
    const gl = this.gl, d = new Uint8Array(n * n * n * 4); for (let i = 0, j = 0; i < rgb.length; i += 3, j += 4) { d[j] = rgb[i]; d[j + 1] = rgb[i + 1]; d[j + 2] = rgb[i + 2]; d[j + 3] = 255; }
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_3D, this.tex.cube);
    for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_3D, p, v);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, n, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, d); this.n = n;
  }
  /** ref＝算 full 當時工具畫布的樣子。null＝只有顏色，不需要 */
  setFull(full: HTMLCanvasElement | null, ref: HTMLCanvasElement | null) {
    this.hasFull = !!full && !!ref;
    if (full && ref) { this.put('full', full); this.put('ref', ref); } else if (this.size.full !== '1x1') { this.blank('full'); this.blank('ref'); }
  }
  /** 畫好一塊就叫 out 複製走（大多就一塊；構圖後比借來的畫布大時分幾塊）。size：先告訴你成品多大、分幾塊 */
  draw(src: HTMLCanvasElement, geo: { outW: number; outH: number; inv: Mat3 } | null, fresh: LookFresh, size: (w: number, h: number, parts: number) => void, out: (c: HTMLCanvasElement, w: number, h: number, x: number, y: number) => void): boolean {
    const gl = this.gl, cv = this.canvas; if (!this.n || !src.width || !src.height || gl.isContextLost()) return false;
    const w = geo ? geo.outW : src.width, h = geo ? geo.outH : src.height, own = this.shared && fresh === cv;
    /* 借來的畫布不能改大小（工具正在用）；只有它還沒放過照片（預設的小畫布）時先撐到照片那麼大 */
    if (!this.shared) { if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } } else if (!own && cv.width < src.width && cv.height < src.height) { cv.width = src.width; cv.height = src.height; }
    const t0 = performance.now(), sized = this.size.cur === `${src.width}x${src.height}`, all = !own && (fresh === 'all' || !sized || this.flip && Array.isArray(fresh) && fresh.length > 0);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (own) { this.bind('cur'); if (sized) gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, cv.width, cv.height); else { gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 0, 0, cv.width, cv.height, 0); this.size.cur = `${cv.width}x${cv.height}`; } this.flip = true; }
    else if (all) { this.put('cur', src); this.flip = false; }
    else if (fresh instanceof HTMLCanvasElement) { this.put('cur', fresh); this.flip = false; }
    else for (const f of fresh as LookPatch[]) { this.bind('cur'); gl.pixelStorei(gl.UNPACK_ROW_LENGTH, f.image.width); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, f.sx); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, f.sy);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, f.x, f.y, f.w, f.h, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(f.image.data.buffer, f.image.data.byteOffset, f.image.data.byteLength)); for (const k of [gl.UNPACK_ROW_LENGTH, gl.UNPACK_SKIP_PIXELS, gl.UNPACK_SKIP_ROWS]) gl.pixelStorei(k, 0); }
    StudioLookGl.stat.put += performance.now() - t0; StudioLookGl.stat.n++; StudioLookGl.stat.kind = own ? '同一張顯示卡畫布' : all ? '整張' : fresh instanceof HTMLCanvasElement ? '顯示卡畫布' : '一小塊';
    gl.useProgram(this.pr); gl.bindVertexArray(this.vao); this.bind('cur'); this.bind('ref'); this.bind('full'); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_3D, this.tex.cube);
    const cw = cv.width, ch = cv.height; gl.viewport(0, 0, cw, ch);
    gl.uniform2f(this.at.uOut, w, h); gl.uniform2f(this.at.uSrc, src.width, src.height); gl.uniform1f(this.at.uN, this.n); gl.uniform1i(this.at.uFlip, this.flip ? 1 : 0);
    gl.uniform1i(this.at.uHasFull, this.hasFull ? 1 : 0); gl.uniform1i(this.at.uGeo, geo ? 1 : 0);
    if (geo) gl.uniformMatrix3fv(this.at.uInv, true, geo.inv);
    size(w, h, Math.ceil(w / cw) * Math.ceil(h / ch));
    for (let y = 0; y < h; y += ch) for (let x = 0; x < w; x += cw) { gl.uniform2f(this.at.uAt, x, y + ch); gl.drawArrays(gl.TRIANGLES, 0, 3); out(cv, Math.min(cw, w - x), Math.min(ch, h - y), x, y); }
    gl.bindVertexArray(null); return true;
  }
  dispose() {
    if (!this.shared) { retireGl(this.gl); return; }
    const gl = this.gl; if (gl.isContextLost()) return; for (const t of Object.values(this.tex)) gl.deleteTexture(t); gl.deleteVertexArray(this.vao); gl.deleteProgram(this.pr);
  }
}
