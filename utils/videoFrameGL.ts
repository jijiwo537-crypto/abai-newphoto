import { retireGl } from './glRetire';
import { isNative } from './isNative';
import { LANCZOS, LANCZOS_COLUMN, LanczosRow } from './lanczosRow';

/* 影片的一格用顯示卡直接搬進畫布（12/25）。
 *
 * 為什麼：蘋果核心把 <video> 畫進 2D 畫布，每一格都要先整張轉成一般像素（1080×1920 不管畫多小都整張轉），
 * 實測一支影片一格 11～15 毫秒；網頁量到的卻是 0，因為工作是丟給別的程序做。創意拼圖放三支影片就把顯示卡塞滿，
 * 手機掉到一秒三十格。WebGL 貼圖那條路是直接拿解碼器手上那塊記憶體，一格 2～3 毫秒。
 *
 * 顏色：WebGL 那條不做影片的亮度曲線換算（BT.709 的 1.961 次方 → sRGB），這裡在著色器裡補上，跟 2D 畫布同一個樣子。
 * HDR、別的色域、方向特別的影片，換算方式不一樣 —— 不用猜的：每支影片第一次畫時兩條路各畫一次比一比，
 * 對得上才用，對不上（或開不了 WebGL）就一直用原本的 2D 做法。
 *
 * 標準是「存檔的顏色」，不是網頁的 2D 畫布：iPhone 上 HDR 轉出來的預覽檔，2D 畫布跟顯示卡都差 9 階、檔案本身卻是對的（12/25 實機）。
 * 導入時原生解出來的第一格跟存檔同一套，所以剛開始播的那一格先跟它比（guideVideo），比不出來才跟 2D 畫布比。 */
const VERT = '#version 300 es\nout vec2 u;void main(){vec2 a=vec2(gl_VertexID&1,gl_VertexID>>1);u=vec2(a.x,1.-a.y);gl_Position=vec4(a*2.-1.,0.,1.);}';
/* 縮小（1/2 使用者：影片縮很小會糊、有鋸齒）：
   以前每邊最多取 6 點平均，縮得比 12 倍還小就漏掉像素（鋸齒、播放時閃），而且平均本身就偏軟。
   現在先做一疊 1/2、1/4…的縮圖（mipmap），挑還有 2～4 倍細節的那一層，再用 Lanczos-2 取 12×12 點 ——
   專業修圖軟體縮照片用的那一種：不管縮多小都不漏像素，細節也比平均清楚。lod：用哪一層；fine 0＝沒有縮小，照原樣取一點。
   curve 0＝原樣、1＝BT.709 → sRGB、2＝反過來 */
const FRAG = `#version 300 es
precision highp float;uniform sampler2D t;uniform vec2 px;uniform float lod;uniform int fine;uniform int curve;uniform vec4 mid;in vec2 u;out vec4 o;
${LANCZOS}${LANCZOS_COLUMN}
vec3 enc(vec3 l){return mix(l*12.92,1.055*pow(l,vec3(1./2.4))-.055,step(.0031308,l));}
vec3 dec(vec3 v){return mix(v/12.92,pow((v+.055)/1.055,vec3(2.4)),step(.04045,v));}
void main(){vec3 s=vec3(0.);
if(fine==0)s=textureLod(t,u,0.).rgb;else if(mid.w>0.)s=column(t,u.y,px.y,mid).rgb;else{float n=0.;
for(int y=0;y<12;y++)for(int x=0;x<12;x++){float w=W[x]*W[y];s+=textureLod(t,u+px*(vec2(x,y)-5.5)/3.,lod).rgb*w;n+=w;}s/=n;}
s=clamp(s,0.,1.);o=vec4(curve==1?enc(pow(s,vec3(1.961))):curve==2?pow(dec(s),vec3(1./1.961)):s,1.);}`;
/** 縮幾倍時用哪一層縮圖：那一層還留著 2～4 倍的細節，剩下的交給 Lanczos */
export const shrinkLod = (ratio: number) => Math.max(0, Math.floor(Math.log2(Math.max(1, ratio)) + 1e-4) - 1);

type Kit = { cv: HTMLCanvasElement; gl: WebGL2RenderingContext; prog: WebGLProgram; tex: WebGLTexture; px: WebGLUniformLocation; lod: WebGLUniformLocation; fine: WebGLUniformLocation; curve: WebGLUniformLocation; mid: WebGLUniformLocation; row: LanczosRow | null };
let kit: Kit | null | undefined, idle = 0;
/** 這支影片走哪條：0／1／2＝顯示卡（哪一種曲線）、-1＝原本的 2D；還沒決定的記試過幾次 */
type Way = -1 | 0 | 1 | 2;
const path = new WeakMap<HTMLVideoElement, { way?: Way; tries: number }>();

const open = (): Kit | null => {
  if (kit !== undefined) return kit;
  kit = null;
  const cv = document.createElement('canvas'); cv.width = cv.height = 2;
  const gl = cv.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const p = gl.createProgram()!;
  for (const [t, s] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) { const o = gl.createShader(t)!; gl.shaderSource(o, s); gl.compileShader(o); gl.attachShader(p, o); gl.deleteShader(o); }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { retireGl(gl); return null; }
  gl.useProgram(p);
  const tex = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  /* 系統把環境收走（切到背景、記憶體吃緊）：丟掉，下一格重開 */
  cv.addEventListener('webglcontextlost', () => { if (kit?.cv === cv) kit = undefined; }, { once: true });
  const at = (n: string) => gl.getUniformLocation(p, n)!;
  return kit = { cv, gl, prog: p, tex, px: at('px'), lod: at('lod'), fine: at('fine'), curve: at('curve'), mid: at('mid'), row: LanczosRow.open(gl) };
};
/** 5 秒沒有影片在畫就整個關掉，記憶體還給系統 */
let used = 0;
const rest = () => {
  const left = used + 5000 - performance.now(); idle = 0;
  if (left > 50) { idle = window.setTimeout(rest, left); return; }
  closeVideoGl();
};
/** 沒有影片了就馬上關（最後一支收掉時由 releaseVideoEl 叫）：4K 影片一張貼圖就 32MB，不等那 5 秒。之後再畫會自己重開 */
export const closeVideoGl = () => {
  if (idle) { clearTimeout(idle); idle = 0; }
  const k = kit; if (k) { kit = undefined; k.gl.deleteTexture(k.tex); k.row?.close(); retireGl(k.gl); }
};

/** 畫好的這一塊在 kit.cv 的左上角 w×h */
const paint = (k: Kit, el: HTMLVideoElement | TexImageSource, w: number, h: number, curve: number, iw = (el as HTMLVideoElement).videoWidth, ih = (el as HTMLVideoElement).videoHeight, over = 1): boolean => {
  const { gl, cv } = k;
  if (gl.isContextLost()) { if (kit === k) kit = undefined; return false; }
  if (cv.width < w || cv.height < h) { cv.width = Math.max(cv.width, w); cv.height = Math.max(cv.height, h); }
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, el);
  const rx = iw / w * over, ry = ih / h * over, small = Math.max(rx, ry) > 1.02, lod = small ? shrinkLod(Math.min(rx, ry)) : 0;
  if (lod > 0) gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, lod > 0 ? gl.LINEAR_MIPMAP_NEAREST : gl.LINEAR);
  const mid = small && !(globalThis as any).__abaiLanczosWhole ? k.row?.run(0, 1, w, over / w, Math.max(1, ih >> lod), lod) ?? null : null;   // 先橫的；沒有就下面一次算完
  gl.useProgram(k.prog); gl.viewport(0, cv.height - h, w, h); gl.uniform2f(k.px, over / w, over / h); gl.uniform4f(k.mid, ...(mid ?? [0, 0, 0, 0] as const));
  gl.uniform1i(k.fine, small ? 1 : 0); gl.uniform1f(k.lod, lod);
  gl.uniform1i(k.curve, curve);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); if (mid) gl.bindTexture(gl.TEXTURE_2D, k.tex);
  if (!idle) idle = window.setTimeout(rest, 5000);
  used = performance.now();
  return true;
};

const N = 40;
let probe: CanvasRenderingContext2D | null = null;
const look = (src: CanvasImageSource, w: number, h: number) => {
  probe ??= Object.assign(document.createElement('canvas'), { width: N, height: N }).getContext('2d', { willReadFrequently: true });
  probe!.drawImage(src, 0, 0, w, h, 0, 0, N, N); return probe!.getImageData(0, 0, N, N).data;
};
/** 測試用：影片用的顯示卡環境還開著嗎 */
export const videoGlOpen = () => !!kit;
/** 測試用：這支影片走哪條、量到差多少 */
export const videoPathOf = (el: HTMLVideoElement) => path.get(el)?.way;
export const videoPathLog: string[] = [];

/** cell：剛剛用 2D 畫好這一格的畫布。兩條路同一格比一比，決定這支影片以後走哪條 */
const decide = (k: Kit, el: HTMLVideoElement, cell: HTMLCanvasElement, s: { way?: Way; tries: number }) => {
  const w = cell.width, h = cell.height, want = look(cell, w, h), seen: string[] = [];
  let sum = 0; for (let i = 0; i < want.length; i += 4) sum += want[i] + want[i + 1] + want[i + 2];
  if (sum / (N * N * 3) < 6) return;   // 幾乎全黑：比不出來，等下一格
  for (const c of [1, 0] as const) {
    if (!paint(k, el, w, h, c) || k.gl.getError()) { s.way = -1; return; }   // 每格都問有沒有錯要等顯示卡回覆，只在這裡問
    const got = look(k.cv, w, h); let d = 0, far = 0;
    for (let i = 0; i < want.length; i++) { const x = Math.abs(want[i] - got[i]); d += x; if (x > 12) far++; }
    const mean = d / (N * N * 3); seen.push(`${c ? '換算' : '原樣'} ${mean.toFixed(2)}／${far}`);
    if (mean < 1.2 && far < N * N * .06) { s.way = c; break; }
  }
  if (s.way === undefined && ++s.tries >= 4) s.way = -1;   // 播放中剛好差一格也會對不上，多試幾次才放棄
  videoPathLog.push(`${el.videoWidth}×${el.videoHeight}→${w}×${h} ${s.way === undefined ? '再試' : s.way < 0 ? '用原本的' : '用顯示卡'}（${seen.join('、')}）`); if (videoPathLog.length > 40) videoPathLog.shift();
};

/** 存檔用的第一格（原生解的）縮成一小張留著當顏色標準 */
const guides = new WeakMap<HTMLVideoElement, Uint8ClampedArray>();
export const guideVideo = (el: HTMLVideoElement, first: HTMLImageElement) => { if (first.naturalWidth) guides.set(el, look(first, first.naturalWidth, first.naturalHeight)); };
/** 三種換算哪一種最像存檔。影片可能已經走了一兩格，不要求完全一樣，但要明顯贏過其他兩種才算數 */
export const pickWay = (gaps: number[]): Way | undefined => { const o = gaps.map((d, i) => [d, i]).sort((a, b) => a[0] - b[0]); return o[0][0] < 4 && o[1][0] - o[0][0] > 1.5 ? o[0][1] as Way : undefined; };
const byGuide = (k: Kit, el: HTMLVideoElement, want: Uint8ClampedArray, w: number, h: number): Way | undefined => {
  const gaps = ([0, 1, 2] as const).map(c => { if (!paint(k, el, w, h, c) || k.gl.getError()) return 255; const got = look(k.cv, w, h); let d = 0; for (let i = 0; i < want.length; i++) d += Math.abs(want[i] - got[i]); return d / (N * N * 3); });
  const way = pickWay(gaps);
  videoPathLog.push(`${el.videoWidth}×${el.videoHeight}→${w}×${h} ${way === undefined ? '跟存檔第一格比不出來' : '用顯示卡、照存檔的顏色'}（${gaps.map((d, i) => `${['原樣', '換算', '反換算'][i]} ${d.toFixed(2)}`).join('、')}）`); return way;
};

/* HDR 影片播的是我們自己轉的預覽檔（BT.709），換算方式每一支都一樣。跟第一格比只有剛開始播的 0.25 秒內比得準，手機忙的時候第一次畫常常已經超過，
   以前就退回去跟 2D 畫布比 —— 可是 2D 畫布對這種檔案本來就偏 8 階，整支影片就一直偏（第五十九輪實機，時好時壞）。
   所以沒趕上時照「這支手機上次量到的」，還沒量過就用 BT.709 → sRGB（實機每次量到的都是這個） */
const copies = new WeakSet<HTMLVideoElement>();
let copyWay: 0 | 1 | 2 = 1;
/** 這支影片現在播的是不是自己轉的預覽檔（退回播原檔要取消） */
export const markPreviewCopy = (el: HTMLVideoElement, on: boolean) => { if (on) copies.add(el); else copies.delete(el); path.delete(el); };

/** 顯示卡那條一直交出黑的、2D 卻有畫面：這支影片以後都走 2D */
export const distrustGl = (el: HTMLVideoElement) => { path.set(el, { way: -1, tries: 0 }); };

/** 把影片現在這一格畫滿 cell（呼叫端已經設好尺寸）。draw2d：原本的做法 */
export const drawVideoCell = (el: HTMLVideoElement, cell: HTMLCanvasElement, g: CanvasRenderingContext2D, draw2d: () => void, over = 1): boolean => {
  const on = (globalThis as any).__abaiVideoGL ?? isNative();
  let s = path.get(el); if (!s) path.set(el, s = { tries: 0 });
  const k = on && s.way !== -1 ? open() : null;
  if (!k) { draw2d(); return false; }
  const guide = s.way === undefined ? guides.get(el) : undefined;
  if (guide && !el.seeking) { guides.delete(el); if (el.currentTime < .25) try { s.way = byGuide(k, el, guide, cell.width, cell.height); } catch { s.way = -1; } }
  if (copies.has(el)) { if (s.way === undefined) { s.way = copyWay; videoPathLog.push(`${el.videoWidth}×${el.videoHeight}→${cell.width}×${cell.height} 用顯示卡、預覽檔固定換算 ${copyWay}（第 ${el.currentTime.toFixed(2)} 秒才第一次畫）`); } else if (guide && s.way >= 0) copyWay = s.way as 0 | 1 | 2; }
  if (s.way === undefined) { draw2d(); if (!el.paused && !el.seeking) try { decide(k, el, cell, s); } catch { s.way = -1; } return false; }
  let ok = false; try { ok = paint(k, el, cell.width, cell.height, s.way, undefined, undefined, over); } catch { s.way = -1; }
  if (!ok) { draw2d(); return false; }
  g.drawImage(k.cv, 0, 0, cell.width, cell.height, 0, 0, cell.width, cell.height);
  return true;
};

/* 一張現成的圖（存影片時原生讀出來的那一格、套好濾鏡的影片畫布）縮到 w×h：跟預覽同一套 Lanczos，不換算顏色。
   沒有縮小、或沒有顯示卡就回 false，呼叫端照舊用 2D */
export const shrinkInto = (src: TexImageSource, sw: number, sh: number, cv: HTMLCanvasElement, g: CanvasRenderingContext2D, w: number, h: number): boolean => {
  if (!((globalThis as any).__abaiVideoGL ?? isNative()) || Math.max(sw / w, sh / h) <= 1.02) return false;
  const k = open(); if (!k) return false;
  try { if (!paint(k, src, w, h, 0, sw, sh)) return false; g.drawImage(k.cv, 0, 0, w, h, 0, 0, w, h); return true; } catch { return false; }
};
/** 剛剛畫好的那一塊直接讀成像素（一列接一列、最下面那列在前）：縮放時送給原生用 */
export const readVideoGl = (w: number, h: number): Uint8Array | null => {
  const k = kit; if (!k || k.gl.isContextLost()) return null; const out = new Uint8Array(w * h * 4);
  k.gl.pixelStorei(k.gl.PACK_ALIGNMENT, 1); k.gl.readPixels(0, k.cv.height - h, w, h, k.gl.RGBA, k.gl.UNSIGNED_BYTE, out); return out;
};
