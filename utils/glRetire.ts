/* 關掉一個 WebGL 環境，而且記憶體真的還給系統。

   12/25 查「連續存大圖，存到三十幾張被系統收掉」：JS 看得到的大塊回主頁後只剩 4MB、畫布 0MB，
   網頁程序卻每進出一次修圖頁多 65MB、每存一張多 165MB —— 多的全是顯示卡那一側的圖面（footprint 的
   Owned physical footprint (unmapped) (graphics)）。在蘋果核心單獨量「開一個 1800×1350 的環境、放三張貼圖、關掉」：
     ‧ 直接 loseContext（以前到處都這樣寫）        → 每次留 117MB，要等很久以後的回收
     ‧ 先刪貼圖、畫布縮成 1×1、馬上 loseContext     → 每次還留 9MB（合成器手上那一張畫面）
     ‧ 先刪貼圖、縮成 1×1、清一格、晚一點 loseContext → 完全不增加
   所以全 App 關 WebGL 一律走 retireGl()。

   對呼叫端來說跟以前一樣是「當場關掉」：isContextLost() 立刻回 true、畫布立刻是 1×1；
   只有真正的 loseContext 晚 60 毫秒。同時最多 MAX_WAITING 個在等（iOS 同時能開的環境有上限） */

type GL = WebGLRenderingContext | WebGL2RenderingContext;
type Kind = 'Texture' | 'Renderbuffer' | 'Framebuffer' | 'Buffer';
type Held = { kind: Kind; ref: WeakRef<object> };

/** 每個環境開過、還沒刪的東西。只留弱參照：沒人用的照樣由瀏覽器回收，不會因為記在這裡就活著 */
const held = new WeakMap<object, Set<Held>>();
const entry = new WeakMap<object, Held>();
const retired = new WeakSet<object>();
const waiting: { gl: GL; timer: ReturnType<typeof setTimeout> }[] = [];
const MAX_WAITING = 4, WAIT_MS = 60, SWEEP_AT = 512;
const KINDS: Kind[] = ['Framebuffer', 'Texture', 'Renderbuffer', 'Buffer'];

function watch(proto: any) {
  if (!proto || proto.__abaiHeld) return;
  Object.defineProperty(proto, '__abaiHeld', { value: true });
  for (const kind of KINDS) {
    const create = proto[`create${kind}`], remove = proto[`delete${kind}`];
    proto[`create${kind}`] = function (this: GL) {
      const o = create.call(this);
      if (o) {
        let set = held.get(this);
        if (!set) held.set(this, set = new Set());
        // 有些東西是靠回收、不是 delete 掉的：太多時順手把已經不在的清掉
        if (set.size >= SWEEP_AT && set.size % SWEEP_AT === 0) for (const h of set) if (!h.ref.deref()) set.delete(h);
        const h: Held = { kind, ref: new WeakRef(o) };
        set.add(h); entry.set(o, h);
      }
      return o;
    };
    proto[`delete${kind}`] = function (this: GL, o: object | null) {
      const h = o && entry.get(o);
      if (h) { held.get(this)?.delete(h); entry.delete(o!); }
      return remove.call(this, o);
    };
  }
}
if (typeof WeakRef !== 'undefined') {
  if (typeof WebGLRenderingContext !== 'undefined') watch(WebGLRenderingContext.prototype);
  if (typeof WebGL2RenderingContext !== 'undefined') watch(WebGL2RenderingContext.prototype);
}

/** 這個環境還握著幾個東西（測試用） */
export function heldCount(gl: GL) { let n = 0; for (const h of held.get(gl) || []) if (h.ref.deref()) n++; return n; }

function dropAll(gl: GL) {
  const set = held.get(gl); if (!set) return;
  // 先刪 framebuffer：貼圖還掛在上面的話，刪了名字、記憶體還在
  for (const kind of KINDS) for (const h of [...set]) {
    if (h.kind !== kind) continue;
    const o = h.ref.deref(); set.delete(h);
    if (o) { entry.delete(o); (gl as any)[`delete${kind}`](o); }
  }
}
function lose(gl: GL) {
  try { dropAll(gl); } catch { /* 已經沒了 */ }
  try { gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* 收不掉算了 */ }
}
function finishOldest() { const w = waiting.shift(); if (w) { clearTimeout(w.timer); lose(w.gl); } }

/** 關掉這個環境（可以重複呼叫）。呼叫完畫布就是 1×1、isContextLost() 就是 true */
export function retireGl(gl: GL | null | undefined) {
  if (!gl || retired.has(gl)) return;
  const canvas = gl.canvas as HTMLCanvasElement | OffscreenCanvas | undefined;
  const shrink = () => { if (canvas && (canvas.width !== 1 || canvas.height !== 1)) canvas.width = canvas.height = 1; };
  let gone = false;
  try { gone = gl.isContextLost(); } catch { gone = true; }
  retired.add(gl);
  if (gone) { try { shrink(); } catch { /* 沒關係 */ } return; }
  try {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    dropAll(gl);
    shrink();
    // 縮小之後要真的畫一格，合成器才會把手上那張大的換掉
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.flush();
  } catch { /* 照樣往下關 */ }
  try { Object.defineProperty(gl, 'isContextLost', { configurable: true, value: () => true }); } catch { /* 蓋不掉：當場關 */ lose(gl); return; }
  // 沒掛在頁面上的離屏畫布（背景執行緒）沒有合成器握著，不用等
  if (typeof HTMLCanvasElement === 'undefined' || !(canvas instanceof HTMLCanvasElement)) { lose(gl); return; }
  while (waiting.length >= MAX_WAITING) finishOldest();
  const w = { gl, timer: setTimeout(() => { const i = waiting.indexOf(w); if (i >= 0) waiting.splice(i, 1); lose(gl); }, WAIT_MS) };
  waiting.push(w);
}
