/* 專業測試：手機上「拿影片的一格來畫」哪一種做法最快（12/25）。
   創意拼圖同時播三支影片時手機每格要 32 毫秒 —— 先量清楚時間花在哪，再決定怎麼改，不用猜的。
   每一種做法跑 2.5 秒：三支影片一起播，量「拿一格要多久」和「螢幕每格間隔」。 */
import { loadVideoEl, releaseVideoEl } from './videoSource';
import { get2dWide } from './colorSpace';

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

const OPS = ['drawImage', 'fillRect', 'fill', 'stroke', 'clip', 'clearRect', 'fillText'];
const opName = (n: string, a: any[], g: CanvasRenderingContext2D, id: (c: any) => number) => {
  const s = a[0], m = g.getTransform(), c = g.canvas, wide = (x: any) => { try { return x.getContext('2d')?.getContextAttributes?.().colorSpace === 'display-p3' ? '廣' : ''; } catch { return ''; } };
  const src = n !== 'drawImage' ? '' : s instanceof HTMLVideoElement ? '影片' : s instanceof HTMLCanvasElement ? `畫布#${id(s)}${wide(s)} ${s.width}×${s.height}` : `圖 ${s?.width}×${s?.height}`;
  const wh = n === 'drawImage' ? (a.length >= 9 ? [a[7], a[8]] : a.length >= 5 ? [a[3], a[4]] : [s?.width, s?.height]) : n === 'fillRect' || n === 'clearRect' ? [a[2], a[3]] : [];
  return `${n} ${src} → #${id(c)}${wide(c)} ${c.width}×${c.height}${wh.length ? `，畫 ${Math.round(Math.abs(wh[0] * Math.hypot(m.a, m.b)))}×${Math.round(Math.abs(wh[1] * Math.hypot(m.c, m.d)))}` : ''}${g.globalCompositeOperation !== 'source-over' ? `，${g.globalCompositeOperation}` : ''}${g.globalAlpha !== 1 ? `，透明 ${g.globalAlpha.toFixed(2)}` : ''}${g.shadowBlur ? '，陰影' : ''}${m.b ? '，有旋轉' : ''}`;
};

/** 播放中的創意拼圖：每一步畫完都等顯示卡真的做完，量那一步花多久（平均 passes 次重畫），列出最花時間的幾步 */
export async function paintTrace(passes = 6): Promise<string[]> {
  const g = globalThis as any, P = CanvasRenderingContext2D.prototype as any, keep = OPS.map(n => P[n]), read = P.getImageData, sum: { name: string; ms: number; n: number }[] = []; let on = false, k = 0;
  const ids = new Map<any, number>(), id = (c: any) => { if (!ids.has(c)) ids.set(c, ids.size + 1); return ids.get(c)!; };
  const wait = (c: CanvasRenderingContext2D) => read.call(c, 0, 0, 1, 1);
  OPS.forEach((n, i) => { P[n] = function (...a: any[]) {
    if (!on) return keep[i].apply(this, a);
    wait(this); const t = performance.now(), r = keep[i].apply(this, a); wait(this); const ms = performance.now() - t, e = sum[k];
    if (e && e.name.startsWith(n)) { e.ms += ms; e.n++; } else if (!e) sum[k] = { name: opName(n, a, this, id), ms, n: 1 };
    k++; return r; }; });
  g.__abaiPaintCost = []; while (g.__abaiPaintCost.length < 2) await nextFrame();
  const paints = async (n: number) => { const s = g.__abaiPaintCost.length; while (g.__abaiPaintCost.length < s + n) await nextFrame(); };
  /* 重畫一定從頭開始數：每次重畫完把步數歸零 */
  const cost: number[] = []; Object.defineProperty(g, '__abaiPaintCost', { configurable: true, value: Object.assign(cost, { push: (v: number) => { k = 0; on = cost.length + 1 < passes; return Array.prototype.push.call(cost, v); } }) });
  try { await paints(passes); } finally { OPS.forEach((n, i) => { P[n] = keep[i]; }); delete g.__abaiPaintCost; g.__abaiPaintCost = null; }
  const probe = document.createElement('canvas'); probe.width = probe.height = 300; const pg = probe.getContext('2d')!; let base = 0; for (let i = 0; i < 6; i++) { pg.fillRect(0, 0, 9, 9); wait(pg); const t = performance.now(); pg.fillRect(0, 0, 1, 1); wait(pg); base += performance.now() - t; }
  const rows = sum.filter(e => e?.n).map(e => ({ name: e.name, ms: e.ms / e.n })), all = rows.reduce((t, r) => t + r.ms, 0);
  return [`一次重畫 ${rows.length} 步、每步等顯示卡做完共 ${all.toFixed(1)}ms（什麼都不畫的一步也要 ${(base / 6).toFixed(2)}ms）`, ...rows.sort((x, y) => y.ms - x.ms).slice(0, 14).map(r => `${r.ms.toFixed(1)}ms　${r.name}`)];
}

/** 在真正的拼圖裡一次關掉一樣東西，看螢幕每格間隔變成多少 —— 哪一樣關掉就變順，慢的就是它 */
export async function playLab(vids: HTMLVideoElement[], say: (s: string) => void, stage: () => HTMLCanvasElement | null): Promise<string[]> {
  const g = globalThis as any, P = CanvasRenderingContext2D.prototype as any, out: string[] = [], { suspendPreviewAudio, resumePreviewAudio } = await import('./videoSource'), { loopOf, bindLoop, dropLoop } = await import('./videoLoop');
  const measure = async (name: string, ms = 1600) => {
    await sleep(350); g.__abaiPaintCost = []; const gaps: number[] = [], busy: number[] = [], ch = new MessageChannel(); let from = 0; ch.port1.onmessage = () => { busy.push(performance.now() - from); };
    let p = await nextFrame().then(() => performance.now()); const e = p + ms;
    while (p < e) { await nextFrame(); const n = performance.now(); gaps.push(n - p); p = n; from = n; ch.port2.postMessage(0); }
    ch.port1.close(); const c: number[] = g.__abaiPaintCost; g.__abaiPaintCost = null;
    const line = `${name}：螢幕每格 中位 ${pick(gaps, .5).toFixed(1)}ms、p90 ${pick(gaps, .9).toFixed(1)}ms；網頁主執行緒一格忙 中位 ${pick(busy, .5).toFixed(1)}ms、p90 ${pick(busy, .9).toFixed(1)}ms；重畫 ${(c.length / ms * 1000).toFixed(0)} 次／秒`;
    out.push(line); say(line);
  };
  /** skip 回傳 true 的那幾步不畫 */
  const without = async (name: string, skip: (op: string, g: CanvasRenderingContext2D, a: any[]) => boolean) => {
    const keep = OPS.map(n => P[n]); OPS.forEach((n, i) => { P[n] = function (...a: any[]) { if (skip(n, this, a)) return; return keep[i].apply(this, a); }; });
    try { await measure(name); } finally { OPS.forEach((n, i) => { P[n] = keep[i]; }); }
  };
  await measure('原樣');
  { const was = g.__abaiVideoGL; g.__abaiVideoGL = false; await measure('影格改回原本的 2D 做法'); g.__abaiVideoGL = was; }
  g.__abaiVideoCellWide = !g.__abaiVideoCellWide; await measure(`影片格${g.__abaiVideoCellWide ? '改用廣色域' : '改回一般色域'}`); g.__abaiVideoCellWide = !g.__abaiVideoCellWide;
  await without('不拿影片的新畫面', (n, _, a) => n === 'drawImage' && a[0] instanceof HTMLVideoElement);
  await without('不畫圖案（填色、裁切）', n => n === 'fill' || n === 'stroke' || n === 'clip');
  await without('主畫布不貼任何圖', (n, c) => n === 'drawImage' && c.canvas === stage());
  await without('全部不畫', () => true);
  suspendPreviewAudio(); try { await measure('聲音關掉'); } finally { resumePreviewAudio(); }
  const rest = vids.slice(1); rest.forEach(v => v.pause()); await measure('只播一支'); vids[0]?.pause(); await measure('全部暫停'); vids.forEach(v => { void v.play().catch(() => {}); });
  if (vids.some(v => loopOf(v))) {
    const { nativeFileOf, fileSrc } = await import('./nativeBridge');
    for (const v of vids) { const l = loopOf(v), path = l && nativeFileOf(l.url); if (!l || !path) continue; bindLoop(v, null); v.src = fileSrc(path); void v.play().catch(() => {}); dropLoop(l.url); }
    await sleep(900); await measure('播原檔（不接成連續）');
  }
  return out;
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
  /* 網頁量到的「0 毫秒」只是把工作丟給顯示卡；這裡每拿一格都等它真的做完，才是真正的成本。順便比顏色跟現在的做法差多少 */
  const ref = document.createElement('canvas'); ref.width = 48; ref.height = 84; const rg = ref.getContext('2d', { willReadFrequently: true })!;
  const small = (src: CanvasImageSource) => { rg.drawImage(src, 0, 0, 48, 84); return rg.getImageData(0, 0, 48, 84).data; };
  const real = async (name: string, grab: () => CanvasImageSource | Promise<CanvasImageSource>, target = mg) => {
    const ms: number[] = [], idle: number[] = [], v = vs[0];
    for (let i = 0; i < 14; i++) { await new Promise<void>(ok => { const t = setTimeout(ok, 200); (v as any).requestVideoFrameCallback?.(() => { clearTimeout(t); ok(); }); }); await nextFrame();
      target.getImageData(0, 0, 1, 1); let t = performance.now(); target.drawImage(cells[1], 20, 300, 360, 640); target.getImageData(0, 0, 1, 1); idle.push(performance.now() - t);
      t = performance.now(); target.drawImage(await grab(), 20, 300, 360, 640); target.getImageData(0, 0, 1, 1); ms.push(performance.now() - t); }
    v.pause(); await sleep(250); const a = small(v), b = small(await grab()); let d = 0, top = 0; for (let i = 0; i < a.length; i++) { const x = Math.abs(a[i] - b[i]); d += x; if (x > top) top = x; } void v.play().catch(() => {}); await sleep(200);
    const line = `真正花的時間 ${name}：一格 中位 ${pick(ms, .5).toFixed(1)}ms、p90 ${pick(ms, .9).toFixed(1)}ms（同樣大小搬一張普通畫布 ${pick(idle, .5).toFixed(1)}ms）；顏色跟直接畫影片差 平均 ${(d / (a.length * .75)).toFixed(2)}、最大 ${top}`;
    out.push(line); say(line);
  };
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
    await real('① 影片→一般小畫布', () => { flat(vs[0], 0); return cells[0]; });
    await real('③ 影片直接進主畫布', () => vs[0]);
    if (typeof (window as any).VideoFrame === 'function') await real('⑤ VideoFrame→小畫布', () => { const f = new (window as any).VideoFrame(vs[0]); cg[0].drawImage(f, 0, 0, W, H); f.close(); return cells[0]; });
    /* App 真正用的那一支（含自動核對顏色）：每支影片都量 */
    { const { drawVideoCell, videoPathLog } = await import('./videoFrameGL'), first = vs[0]; videoPathLog.length = 0;
      for (let i = 0; i < vs.length; i++) { vs[0] = vs[i]; await real(`★ 新做法（第 ${i + 1} 支 ${vs[i].videoWidth}×${vs[i].videoHeight}）`, () => { drawVideoCell(vs[0], cells[0], cg[0], () => cg[0].drawImage(vs[0], 0, 0, W, H)); return cells[0]; }); }
      vs[0] = first; for (const l of videoPathLog) { out.push(l); say('核對 ' + l); } }
    if (kits[0]) { await real('⑥ 顯示卡貼圖', () => { kits[0]!.up(vs[0]); return kits[0]!.cv; });
      await real('⑥b 顯示卡貼圖→小畫布', () => { kits[0]!.up(vs[0]); cg[0].drawImage(kits[0]!.cv, 0, 0); return cells[0]; }); }
    if (kits.every(Boolean)) {
      await run('⑥ 顯示卡上傳、再貼進主畫布', { grab: (v, i) => kits[i]!.up(v), draw: () => paste(i => kits[i]!.cv) });
      mg.clearRect(0, 0, 1170, 1500); kits.forEach((k, i) => { k!.cv.style.cssText = `position:absolute;left:${7 + i * 127}px;top:160px;width:120px;height:213px`; host.insertBefore(k!.cv, main); });
      await run('⑦ 顯示卡上傳、直接顯示（畫布挖洞）', { grab: (v, i) => kits[i]!.up(v) });
      kits.forEach(k => { k!.cv.remove(); k!.end(); });
    }
    /* 真正的拼圖用廣色域畫布：影片格是一般色域時，每搬一次都要換算顏色 */
    const wideMain = document.createElement('canvas'); wideMain.width = 1170; wideMain.height = 1500; wideMain.style.cssText = main.style.cssText; host.appendChild(wideMain); const wg = get2dWide(wideMain)!;
    const wideCells = vs.map(() => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; }), wcg = wideCells.map(c => get2dWide(c, { alpha: false })!);
    const wpaste = (src: (i: number) => CanvasImageSource) => { wg.fillStyle = '#1a1a1a'; wg.fillRect(0, 0, 1170, 1500); vs.forEach((_, i) => wg.drawImage(src(i), 20 + i * 380, 300, 360, 640)); };
    await run('⑨ 一般色域小畫布 → 廣色域主畫布（真正的拼圖）', { grab: flat, draw: () => wpaste(i => cells[i]) });
    await run('⑩ 廣色域小畫布 → 廣色域主畫布', { grab: (v, i) => { wcg[i].drawImage(v, 0, 0, W, H); }, draw: () => wpaste(i => wideCells[i]) });
    await run('⑪ 直接畫進廣色域主畫布', { grab: () => {}, draw: () => wpaste(i => vs[i]) });
    wideMain.remove(); wideMain.width = wideMain.height = 1; wideCells.forEach(c => { c.width = c.height = 1; });
    mg.clearRect(0, 0, 1170, 1500); const back = vs.map(v => [v, v.style.cssText, v.parentNode] as const);
    vs.forEach((v, i) => { v.style.cssText = `position:absolute;left:${7 + i * 127}px;top:160px;width:120px;height:213px;object-fit:fill`; host.insertBefore(v, main); void v.play().catch(() => {}); });
    await sleep(300); await run('⑧ <video> 自己顯示在畫布底下（畫布挖洞、完全不重畫）', { grab: () => {} });
    back.forEach(([v, css, par]) => { v.style.cssText = css; par?.appendChild(v); });
  } finally { host.remove(); vs.forEach(releaseVideoEl); main.width = main.height = 1; cells.forEach(c => { c.width = c.height = 1; }); }
  return out;
}

/** 同一支影片的第一格：畫面上看到的（2D 畫布）、顯示卡貼圖原樣、原生解出來的（存檔用的那一套），三份顏色差多少 */
export async function videoColourAudit(urls: string[], say: (s: string) => void): Promise<{ line: string; diff: number | null }[]> {
  const { nativeFirstFrame } = await import('./videoFirstFrame'), out: { line: string; diff: number | null }[] = [], X = 6, Y = 10;
  const grid = (src: CanvasImageSource) => { const c = document.createElement('canvas'); c.width = X * 8; c.height = Y * 8; const g = c.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, X * 8, Y * 8);
    const d = g.getImageData(0, 0, X * 8, Y * 8).data, o: number[] = []; for (let y = 0; y < Y; y++) for (let x = 0; x < X; x++) for (let k = 0; k < 3; k++) { let t = 0; for (let j = 2; j < 6; j++) for (let i = 2; i < 6; i++) t += d[((y * 8 + j) * X * 8 + x * 8 + i) * 4 + k]; o.push(Math.round(t / 16)); } return o; };
  for (const [n, url] of urls.entries()) {
    const v = await loadVideoEl(url);
    try {
      await sleep(500); v.pause(); await new Promise<void>(ok => { v.addEventListener('seeked', () => ok(), { once: true }); setTimeout(ok, 1500); v.currentTime = 0; }); await sleep(400);
      const seen = grid(v), kit = glKit(X * 32, Y * 32); let raw: number[] = []; if (kit) { kit.up(v); raw = grid(kit.cv); kit.end(); }
      const f = await nativeFirstFrame(url); let save: number[] | null = null; if (f) { const im = new Image(); im.src = f.url; await im.decode(); save = grid(im); }
      const gap = (a: number[], b: number[]) => a.reduce((t, x, i) => t + Math.abs(x - b[i]), 0) / a.length, diff = save ? gap(seen, save) : null;
      if (diff !== null && diff > 2) say(`第 ${n + 1} 支當下：播放器走到 ${v.currentTime.toFixed(3)} 秒、${v.paused ? '停著' : '還在播'}${v.seeking ? '、還在跳' : ''}`);
      const line = `第 ${n + 1} 支 ${v.videoWidth}×${v.videoHeight}：畫面上看到的跟存檔用的顏色差 ${diff === null ? '（這裡沒有原生）' : diff.toFixed(2)}`;
      say(line); say(`色格 ${n + 1} 看到 ${seen.join(',')}`); if (raw.length) say(`色格 ${n + 1} 原樣 ${raw.join(',')}`); if (save) say(`色格 ${n + 1} 存檔 ${save.join(',')}`);
      out.push({ line, diff });
    } finally { releaseVideoEl(v); }
  }
  return out;
}

/** 兩張同大小的小圖差多少：all＝整張平均；colour＝去掉差最多的 15% 再平均。
    測試影片裡有一塊會走的白方塊（約佔 3%，前後兩個位置 6%）：停在別的一格只有那一塊不同（all 大、colour 小）；顏色換算錯是整張都偏（兩個都大）。
    12/26：第五十九、六十輪的 7.41、6.40 就是把「不是同一格」當成「顏色錯」 */
export const splitGap = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  const d: number[] = []; for (let i = 0; i + 3 < a.length; i += 4) d.push((Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])) / 3);
  d.sort((x, y) => x - y); const mean = (l: number[]) => l.reduce((t, x) => t + x, 0) / Math.max(1, l.length);
  return { all: mean(d), colour: mean(d.slice(0, Math.ceil(d.length * .85))) };
};

/** HDR 影片：第一格馬上出現、轉好才接著播、換過去那一下不黑不跳色、預覽跟存檔同一個顏色 */
export async function hdrVideoCheck(url: string, say: (s: string) => void): Promise<{ ok: boolean; line: string }[]> {
  const [{ videoFrame }, { loopOf, setRawTime }, { nativeFirstFrame }, { videoPathOf, videoPathLog }] = await Promise.all([import('./videoSource'), import('./videoLoop'), import('./videoFirstFrame'), import('./videoFrameGL')]);
  const out: { ok: boolean; line: string }[] = [], add = (ok: boolean, line: string) => { out.push({ ok, line }); say(`${ok ? '✓' : '✗'} ${line}`); };
  const c = document.createElement('canvas'); c.width = 24; c.height = 40; const g = c.getContext('2d', { willReadFrequently: true })!;
  const grid = (src: CanvasImageSource) => { g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, 24, 40); return g.getImageData(0, 0, 24, 40).data; };
  const gap = (a: Uint8ClampedArray, b: Uint8ClampedArray) => { let d = 0; for (let i = 0; i < a.length; i += 4) d += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); return d / (a.length * .75); };
  const light = (a: Uint8ClampedArray) => { let d = 0; for (let i = 0; i < a.length; i += 4) d += a[i] + a[i + 1] + a[i + 2]; return d / (a.length * .75); };
  const t0 = performance.now(), v = await loadVideoEl(url), ready = performance.now() - t0;
  try {
    const first = new Uint8ClampedArray(grid(videoFrame(v, 1100))), f = await nativeFirstFrame(url), im = f ? new Image() : null; if (im) { im.src = f!.url; await im.decode(); }
    const saved = im ? new Uint8ClampedArray(grid(im)) : null;
    add(ready < 1500 && light(first) > 14, `${Math.round(ready)}ms 看到第一格（亮度 ${light(first).toFixed(0)}）`);
    let swap = 0, dark = 0, jump = 0, play = 0;
    while (performance.now() - t0 < 25000) {
      await new Promise(r => requestAnimationFrame(r)); const n = performance.now() - t0, a = grid(videoFrame(v, 1100));
      if (light(a) < 14) dark++;
      if (!swap && loopOf(v)) swap = n;
      if (!play) { if (v.currentTime > .1 && loopOf(v)) play = n; else jump = Math.max(jump, gap(a, first)); }
      if (play && n - play > 600) break;
    }
    add(swap > 0 && play > 0 && play < 8000, `預覽檔 ${Math.round(swap)}ms 換好、${Math.round(play)}ms 開始播（影片 ${(v.duration || 0).toFixed(1)} 秒）`);
    add(dark === 0 && jump < 4, `換過去的過程：黑的 ${dark} 格、開始播之前顏色最多差 ${jump.toFixed(1)}`);
    v.pause(); await new Promise<void>(ok => { const go = () => { v.removeEventListener('seeked', go); ok(); }; v.addEventListener('seeked', go); setTimeout(go, 1500); setRawTime(v, 0); });
    /** 停住、跳回第一格之後，等到畫面真的是第一格（最多 2.5 秒）：回報顏色差多少、等了多久 */
    const still = async (el: HTMLVideoElement) => { const t = performance.now(); let px = new Uint8ClampedArray(grid(videoFrame(el, 1100))), s = saved ? splitGap(px, saved) : { all: 0, colour: 0 };
      while (saved && s.all >= 2 && performance.now() - t < 2500) { await sleep(40); px = new Uint8ClampedArray(grid(videoFrame(el, 1100))); s = splitGap(px, saved); }
      return { px, ...s, ms: Math.round(performance.now() - t) }; };
    const st = await still(v), b = st.px;
    if (saved && st.all >= 2) {   // 停在舊畫面：記下播放器的狀態、哪一招能讓它換上去
      const d = () => splitGap(new Uint8ClampedArray(grid(videoFrame(v, 1100))), saved).all.toFixed(2), line = [`在 ${v.currentTime.toFixed(4)} 秒、${v.paused ? '停著' : '在播'}${v.seeking ? '、還在跳' : ''}、readyState ${v.readyState}`];
      for (const [name, t] of [['推到 0.002', .002], ['推到 0.02', .02], ['跳到 0.5', .5], ['再跳回 0', 0]] as const) { setRawTime(v, t); await sleep(900); line.push(`${name}：差 ${d()}`); }
      say(`停在舊畫面：${line.join('；')}`);
    }
    if (saved) { add(st.colour < 2, `預覽（播放中的影片）跟存檔的顏色差 ${st.colour.toFixed(2)}（以前直接播原檔差 7 左右）`); add(st.all < 2, `停住跳回第一格，${st.ms}ms 後畫面就是第一格（整張差 ${st.all.toFixed(2)}，要 <2）`); }
    say(`影格走哪條：${videoPathOf(v)}；${(await import('./videoFrameGL')).videoPathLog.slice(-2).join('；')}`);
    if (saved) { const at = [0, 7, 14, 21].flatMap(x => [3, 13, 23, 33].map(y => (y * 24 + x) * 4)), rgb = (a: Uint8ClampedArray) => at.map(i => `${a[i]},${a[i + 1]},${a[i + 2]}`).join(' '); say(`色點 播放 ${rgb(b)}`); say(`色點 存檔 ${rgb(saved)}`); }
    /* 差在哪一段：預覽檔本身（原生讀出來）對原檔，還是網頁播放時 */
    const l = loopOf(v), copy = l && saved ? await nativeFirstFrame(l.url) : null; if (copy && saved) { const ci = new Image(); ci.src = copy.url; await ci.decode(); const p = new Uint8ClampedArray(grid(ci)); say(`預覽檔本身對存檔差 ${gap(p, saved).toFixed(2)}、播放畫面對預覽檔差 ${gap(b, p).toFixed(2)}`); }
    /* 12/26：手機忙、開播 0.6 秒後才第一次畫（趕不上跟第一格比）→ 顏色也要跟存檔一樣。第五十五輪就是這樣整支偏了 8.8 階 */
    if (saved) { const w = await loadVideoEl(url);
      try {
        const t1 = performance.now(); while (performance.now() - t1 < 15000 && !(loopOf(w) && w.currentTime > .6)) await sleep(30);
        videoFrame(w, 1100); const late = w.currentTime; await new Promise(r => requestAnimationFrame(r)); videoFrame(w, 1100);
        w.pause(); await new Promise<void>(ok => { const go = () => { w.removeEventListener('seeked', go); ok(); }; w.addEventListener('seeked', go); setTimeout(go, 1500); setRawTime(w, 0); });
        const e = await still(w), video = videoPathLog.slice(-1)[0] ?? '';
        add(late > .5 && e.colour < 2, `開播 ${late.toFixed(1)} 秒才第一次畫，顏色跟存檔差 ${e.colour.toFixed(2)}（要 <2；${video}）`); add(e.all < 2, `晚開始的那支停住跳回第一格，${e.ms}ms 後畫面就是第一格（整張差 ${e.all.toFixed(2)}，要 <2）`);
      } finally { releaseVideoEl(w); } }
  } finally { releaseVideoEl(v); }
  return out;
}

/** 模擬「影片回報有畫面了、畫出來卻是黑的」：第一次有人拿 <video> 去畫之後的 ms 毫秒內，畫出來的都是黑的 */
/** onlyGl：只有顯示卡那條交出黑的、2D 畫布有畫面（iPhone 的 HDR 影片就是走顯示卡） */
export function blackVideoAtStart(ms: number, onlyGl = false): (() => void) & { count: () => number } {
  const P = CanvasRenderingContext2D.prototype as any, G = WebGL2RenderingContext.prototype as any, draw = P.drawImage, tex = G.texImage2D;
  const ink = Object.assign(document.createElement('canvas'), { width: 2, height: 2 }); { const g = ink.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, 2, 2); }
  let from = 0, n = 0; const black = (x: any) => { if (!(x instanceof HTMLVideoElement)) return false; from ||= performance.now(); if (performance.now() - from > ms) return false; n++; return true; };
  P.drawImage = function (src: any, ...a: number[]) { if (onlyGl || !black(src)) return draw.call(this, src, ...a); const d = a.length === 2 ? [a[0], a[1], src.videoWidth, src.videoHeight] : a.length === 4 ? a : a.slice(4); return draw.call(this, ink, d[0], d[1], d[2], d[3]); };
  G.texImage2D = function (...a: any[]) { const i = a.length - 1; if (black(a[i])) a[i] = ink; return tex.apply(this, a); };
  return Object.assign(() => { P.drawImage = draw; G.texImage2D = tex; }, { count: () => n });
}
/** 讓每支影片都走「HDR 預覽檔」那條（顯示卡直接搬、不跟 2D 比對）—— 使用者 iPhone 拍的影片就是這條 */
export async function asPreviewCopies(): Promise<() => void> {
  const { markPreviewCopy } = await import('./videoFrameGL'), had = (window as any).__abaiVideoGL; (window as any).__abaiVideoGL = true;
  const mark = () => document.querySelectorAll('video').forEach(v => { if (!(v as any).__qaCopy) { (v as any).__qaCopy = true; markPreviewCopy(v, true); } });
  const mo = new MutationObserver(mark); mo.observe(document.documentElement, { childList: true, subtree: true });
  return () => { mo.disconnect(); (window as any).__abaiVideoGL = had; };
}
/** 模擬播放器播到一半沒資料（系統收走解碼器、換檔）：每秒有 0.3 秒 readyState 掉到 1、這段時間畫 <video> 什麼都畫不出來 */
export function starveVideo(): (() => void) & { count: () => number } {
  const M = HTMLMediaElement.prototype, own = Object.getOwnPropertyDescriptor(M, 'readyState')!, P = CanvasRenderingContext2D.prototype as any, draw = P.drawImage; let n = 0;
  const out = () => performance.now() % 1000 < 300;
  Object.defineProperty(M, 'readyState', { configurable: true, get() { const r = own.get!.call(this); if (r < 2 || !(this.currentTime > .1) || !out()) return r; n++; return 1; } });
  P.drawImage = function (src: any, ...a: number[]) { if (src instanceof HTMLVideoElement && src.currentTime > .1 && out()) return; return draw.call(this, src, ...a); };
  return Object.assign(() => { Object.defineProperty(M, 'readyState', own); P.drawImage = draw; }, { count: () => n });
}
/** 從按下去開始一格一格看創意拼圖的主畫布：載入動畫收掉之後，影片那一塊有沒有黑過；看到影片播起來 1.5 秒為止 */
export async function importBlackWatch(t0: number) {
  const c = document.createElement('canvas'); c.width = c.height = 12; const g = c.getContext('2d', { willReadFrequently: true })!;
  const stage = () => [...document.querySelectorAll<HTMLCanvasElement>('[data-creative-stage] canvas')].filter(x => x.width > 200 && x.getBoundingClientRect().width > 50).sort((x, y) => y.width * y.height - x.width * x.height)[0] ?? null;
  const words = new Set<string>(); let lift = 0, seen = 0, play = 0, black = 0, frames = 0, early = 0, heard = 0, asked = 0;
  const { previewAudioState } = await import('./videoSource');
  /* 聲音：每 0.05 秒問一次原生「現在有沒有在出聲」。問之前、答之後都還蓋著載入動畫才算「搶先」 */
  const covered = () => !!document.querySelector('[data-import-spinner]');
  const listen = async () => { const was = covered(), st = await previewAudioState().catch(() => []); if (st.some(x => x.playing)) { heard ||= Math.round(performance.now() - t0); if (was && covered()) early++; } };
  while (performance.now() - t0 < 30000) {
    await new Promise(r => requestAnimationFrame(r)); const n = Math.round(performance.now() - t0);
    if (n - asked > 50) { asked = n; void listen(); }
    if (document.querySelector('[data-import-spinner]')) { const w = document.querySelector('[data-import-spinner] [data-loading-text]')?.childNodes[1]?.textContent; if (w) words.add(w); lift = 0; continue; }
    const s = stage(); if (!s) continue;
    lift ||= n; frames++;
    /* 預設排版遮罩在右邊：看左邊這一塊，整塊都是影片 */
    g.fillStyle = '#000'; g.fillRect(0, 0, 12, 12); g.drawImage(s, s.width * .08, s.height * .3, s.width * .25, s.height * .4, 0, 0, 12, 12);
    const d = g.getImageData(0, 0, 12, 12).data; let dim = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] <= 90) dim++;
    /* 八成以上的點是黑的就算黑。12/26 重現使用者看到的樣子：影片整塊黑、上面的圖案（藍星星）還在 ——
       以前看平均亮度，被星星拉高就漏掉了。舞台底色 #1A1A1A 肉眼一樣是黑的，也算 */
    if (dim >= 115) black++; else seen ||= n;
    const v = document.querySelector<HTMLVideoElement>('[data-abai-video-stage] video');
    if (v && !v.paused && v.currentTime > .1) play ||= n;
    if (play && n - play > 3500) break;
  }
  return { lift, seen, play, played: play > 0, black, frames, early, heard, words: [...words] };
}

/** 成品右下角有沒有印上日期：4×4 小塊裡，成品比畫面明顯亮（扣掉整塊本來就有的亮度差之後 ≥12）的有幾塊；左下角沒有字，當對照。
    以前比「整個角落平均亮多少」，照片一換、整張亮度差零點幾就會誤判（12/26 RAW 那張：字有印，平均卻只亮 1.2） */
export const dateMarks = (made: ArrayLike<number>, seen: ArrayLike<number>, W: number, H: number): { right: number; left: number } => {
  const count = (x0: number, x1: number) => { const v: number[] = [];
    for (let y = Math.floor(H * .86); y + 4 <= H; y += 4) for (let x = x0; x + 4 <= x1; x += 4) { let d = 0; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const p = ((y + j) * W + x + i) * 4; d += made[p] - seen[p]; } v.push(d / 16); }
    const mid = [...v].sort((p, q) => p - q)[v.length >> 1] ?? 0; return v.filter(d => d - mid >= 12).length; };
  return { right: count(Math.floor(W * .7), W), left: count(0, Math.floor(W * .3)) };
};
