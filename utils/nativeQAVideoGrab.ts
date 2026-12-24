/* 專業測試：手機上「拿影片的一格來畫」哪一種做法最快（12/25）。
   創意拼圖同時播三支影片時手機每格要 32 毫秒 —— 先量清楚時間花在哪，再決定怎麼改，不用猜的。
   每一種做法跑 2.5 秒：三支影片一起播，量「拿一格要多久」和「螢幕每格間隔」。 */
import { loadVideoEl, releaseVideoEl } from './videoSource';

const nextFrame = () => new Promise<number>(r => requestAnimationFrame(r));
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const pick = (a: number[], q: number) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.min(b.length - 1, Math.floor(b.length * q))] : 0; };

/** 播放中的創意拼圖：每次重畫花多久、裡面各種來源各佔多少 */
export async function paintBreakdown(ms = 2500): Promise<string> {
  const g = globalThis as any, P = CanvasRenderingContext2D.prototype as any, draw = P.drawImage, by: Record<string, { n: number; t: number }> = {};
  g.__abaiPaintCost = [];
  P.drawImage = function (...a: any[]) {
    const s = a[0], k = s instanceof HTMLVideoElement ? '影片' : s instanceof HTMLCanvasElement ? (s.width * s.height > 4e5 ? '大畫布' : '小畫布') : '其他', t = performance.now();
    try { return draw.apply(this, a); } finally { const e = by[k] ??= { n: 0, t: 0 }; e.n++; e.t += performance.now() - t; }
  };
  const s0 = performance.now(); while (performance.now() - s0 < ms) await nextFrame();
  P.drawImage = draw; const c: number[] = g.__abaiPaintCost; g.__abaiPaintCost = null;
  return `重畫 ${(c.length / ms * 1000).toFixed(0)} 次／秒，每次 中位 ${pick(c, .5).toFixed(1)}ms、p90 ${pick(c, .9).toFixed(1)}ms；其中 ${Object.entries(by).map(([k, e]) => `${k} ${(e.n / Math.max(1, c.length)).toFixed(1)} 次共 ${(e.t / Math.max(1, c.length)).toFixed(1)}ms`).join('、')}`;
}

const glKit = (w: number, h: number) => {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const gl = cv.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' }); if (!gl) return null;
  const sh = (t: number, s: string) => { const o = gl.createShader(t)!; gl.shaderSource(o, s); gl.compileShader(o); return o; }, p = gl.createProgram()!;
  gl.attachShader(p, sh(gl.VERTEX_SHADER, '#version 300 es\nout vec2 u;void main(){vec2 a=vec2(gl_VertexID&1,gl_VertexID>>1);u=vec2(a.x,1.-a.y);gl_Position=vec4(a*2.-1.,0.,1.);}'));
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float;uniform sampler2D t;in vec2 u;out vec4 o;void main(){o=vec4(texture(t,u).rgb,1.);}'));
  gl.linkProgram(p); gl.useProgram(p); const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.viewport(0, 0, w, h);
  return { cv, up: (v: TexImageSource) => { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, v); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }, end: () => { gl.deleteTexture(tex); gl.deleteProgram(p); cv.width = cv.height = 1; gl.getExtension('WEBGL_lose_context')?.loseContext(); } };
};

export async function videoGrabBench(urls: string[], say: (s: string) => void): Promise<string[]> {
  const vs = await Promise.all(urls.map(loadVideoEl)), W = 624, H = 1110, out: string[] = [];
  const host = document.createElement('div'); host.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#111'; document.body.appendChild(host);
  const main = document.createElement('canvas'); main.width = 1170; main.height = 1500; main.style.cssText = 'position:absolute;left:0;top:60px;width:390px;height:500px'; host.appendChild(main);
  const mg = main.getContext('2d')!, cells = vs.map(() => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; }), cg = cells.map(c => c.getContext('2d', { alpha: false })!);
  const paste = (src: (i: number) => CanvasImageSource) => { mg.fillStyle = '#1a1a1a'; mg.fillRect(0, 0, 1170, 1500); vs.forEach((_, i) => mg.drawImage(src(i), 20 + i * 380, 300, 360, 640)); };
  await sleep(1200);
  const run = async (name: string, o: { grab: (v: HTMLVideoElement, i: number) => void | Promise<void>; early?: boolean; draw?: () => void }) => {
    const cost: number[] = [], paint: number[] = [], gaps: number[] = []; let on = true; const dirty = new Set<number>(), busy = new Set<number>();
    const one = (i: number) => { if (busy.has(i)) return; const t = performance.now(), r = o.grab(vs[i], i); cost.push(performance.now() - t); if (r) { busy.add(i); void r.finally(() => busy.delete(i)); } };
    vs.forEach((v, i) => { const cb = () => { if (!on) return; if (o.early) one(i); dirty.add(i); (v as any).requestVideoFrameCallback?.(cb); }; (v as any).requestVideoFrameCallback?.(cb); });
    let p = await nextFrame().then(() => performance.now()); const e = p + 2500; let frames = 0;
    while (p < e) { await nextFrame(); const n = performance.now(); gaps.push(n - p); p = n; if (!dirty.size) continue; frames++; const t = performance.now(); if (!o.early) for (const i of dirty) one(i); dirty.clear(); o.draw?.(); paint.push(performance.now() - t); }
    on = false; await sleep(150);
    const line = `${name}：拿一格 中位 ${pick(cost, .5).toFixed(1)}ms、p90 ${pick(cost, .9).toFixed(1)}ms；整次重畫 中位 ${pick(paint, .5).toFixed(1)}ms；螢幕每格 中位 ${pick(gaps, .5).toFixed(1)}ms、p90 ${pick(gaps, .9).toFixed(1)}ms、最慢 ${pick(gaps, 1).toFixed(0)}ms（重畫 ${(frames / 2.5).toFixed(0)} 次／秒）`;
    out.push(line); say(line);
  };
  try {
    const flat = (v: HTMLVideoElement, i: number) => { cg[i].drawImage(v, 0, 0, W, H); };
    await run('① 現在的做法：下一格才拿、落到小畫布', { grab: flat, draw: () => paste(i => cells[i]) });
    await run('② 影格一到就拿、落到小畫布', { grab: flat, early: true, draw: () => paste(i => cells[i]) });
    await run('③ 直接畫進主畫布', { grab: () => {}, draw: () => paste(i => vs[i]) });
    const bmps: (ImageBitmap | null)[] = vs.map(() => null);
    await run('④ ImageBitmap 背景縮好', { grab: async (v, i) => { try { const b = await createImageBitmap(v, { resizeWidth: W, resizeHeight: H }); bmps[i]?.close(); bmps[i] = b; } catch { /* 這一格沒拿到 */ } }, draw: () => paste(i => bmps[i] ?? cells[i]) });
    bmps.forEach(b => b?.close());
    if (typeof (window as any).VideoFrame === 'function') await run('⑤ VideoFrame', { grab: (v, i) => { try { const f = new (window as any).VideoFrame(v); cg[i].drawImage(f, 0, 0, W, H); f.close(); } catch { /* 這一格沒拿到 */ } }, draw: () => paste(i => cells[i]) });
    const kits = vs.map(() => glKit(W, H));
    if (kits.every(Boolean)) {
      await run('⑥ 顯示卡上傳、再貼進主畫布', { grab: (v, i) => kits[i]!.up(v), draw: () => paste(i => kits[i]!.cv) });
      mg.clearRect(0, 0, 1170, 1500); kits.forEach((k, i) => { k!.cv.style.cssText = `position:absolute;left:${7 + i * 127}px;top:160px;width:120px;height:213px`; host.insertBefore(k!.cv, main); });
      await run('⑦ 顯示卡上傳、直接顯示（畫布挖洞）', { grab: (v, i) => kits[i]!.up(v) });
      kits.forEach(k => { k!.cv.remove(); k!.end(); });
    }
    mg.clearRect(0, 0, 1170, 1500); const back = vs.map(v => [v, v.style.cssText, v.parentNode] as const);
    vs.forEach((v, i) => { v.style.cssText = `position:absolute;left:${7 + i * 127}px;top:160px;width:120px;height:213px;object-fit:fill`; host.insertBefore(v, main); void v.play().catch(() => {}); });
    await sleep(300); await run('⑧ <video> 自己顯示在畫布底下（畫布挖洞、完全不重畫）', { grab: () => {} });
    back.forEach(([v, css, par]) => { v.style.cssText = css; par?.appendChild(v); });
  } finally { host.remove(); vs.forEach(releaseVideoEl); main.width = main.height = 1; cells.forEach(c => { c.width = c.height = 1; }); }
  return out;
}
