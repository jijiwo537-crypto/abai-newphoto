/* 手機測項先在電腦上空跑：真的測試程式（utils/nativeQA）＋真的網頁畫面，只有「截圖、比對」是假的原生（用瀏覽器截圖代替）。
   用來確認測項本身點得到、量得到、判定合理，不浪費手機時間。這裡沒有原生照片層，照片一律由網頁畫；
   跟手的速度、原生那一半、記憶體只有在手機上量才算數。
   用法：BASE_URL=http://127.0.0.1:4322/ CHANNEL=chrome node tests/native-parity/scene/qa-dry.cjs collageGlass frameCrisp
   SHOTS=資料夾 會把每次截圖存下來 */
const PROF = process.env.PROF;
const pw = require('playwright'), fs = require('fs'), path = require('path');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4322/', ids = process.argv.slice(2), SHOTS = process.env.SHOTS;

const fake = scenario => {
  window.__qaDry = true;
  const grabs = {}, bytes = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  const grab = async o => {
    const x = Math.max(0, o.x), y = Math.max(0, o.y), w = Math.min(innerWidth, o.x + o.w) - x, h = Math.min(innerHeight, o.y + o.h) - y;
    if (w < 4 || h < 4) throw Error('範圍太小');
    const bmp = await createImageBitmap(new Blob([bytes(await window.__shot({ x, y, width: w, height: h, key: o.key }))], { type: 'image/png' }));
    const s = o.hd ? devicePixelRatio : Math.min(1, 360 / Math.max(w, h)), W = Math.max(4, Math.round(w * s)), H = Math.max(4, Math.round(h * s));
    const c = new OffscreenCanvas(W, H), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, W, H);
    return grabs[o.key] = { w: W, h: H, px: g.getImageData(0, 0, W, H).data };
  };
  const pair = o => { const A = grabs[o.a], B = grabs[o.b]; if (!A || !B) throw Error('找不到截圖'); if (!o.keepA) delete grabs[o.a]; delete grabs[o.b]; if (A.w !== B.w || A.h !== B.h) throw Error('尺寸不同'); return [A, B]; };
  /* 下面兩支跟 ios/App/App/QAPlugin.swift 的 screenDiff／screenSharp 同一套算法 */
  const soften = (g, r) => { if (!r) return g; const o = g.px.slice(); for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) for (let c = 0; c < 3; c++) { let s = 0, n = 0;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < g.w && Y < g.h) { s += g.px[(Y * g.w + X) * 4 + c]; n++; } } o[(y * g.w + x) * 4 + c] = Math.floor(s / n); } return { ...g, px: o }; };
  const qa = {
    available: async () => ({ available: true }), scenario: async () => ({ scenario }), log: async o => { window.__say(o.msg); },
    /* 真螢幕錄影只有手機有：這裡假裝開成、什麼異常都沒有，只確認測項的點擊流程走得完 */
    recStart: async () => ({ ok: true }), recStop: async () => ({ n: 1, ms: 1, spikes: [], flashes: [], still: [] }),
    screenGrab: async o => { const g = await grab(o); let px; if (o.pixels) { let s = ''; for (let i = 0; i < g.px.length; i += 0x8000) s += String.fromCharCode.apply(null, g.px.subarray(i, i + 0x8000)); px = btoa(s); } return { w: g.w, h: g.h, waited: 0, px }; },
    screenDiff: async o => { const [A, B] = pair(o).map(g => soften(g, o.blur || 0)), bw = Math.ceil(A.w / 8), sum = [], n = []; let total = 0, pxMax = 0;
      for (let y = 0; y < A.h; y++) for (let x = 0; x < A.w; x++) { const i = (y * A.w + x) * 4, d = (Math.abs(A.px[i] - B.px[i]) + Math.abs(A.px[i + 1] - B.px[i + 1]) + Math.abs(A.px[i + 2] - B.px[i + 2])) / 3, k = (y >> 3) * bw + (x >> 3); total += d; pxMax = Math.max(pxMax, d); sum[k] = (sum[k] || 0) + d; n[k] = (n[k] || 0) + 1; }
      const b = sum.map((v, k) => v / n[k]).sort((p, q) => p - q); return { mean: total / A.w / A.h, blockMax: b[b.length - 1], p99: b[Math.min(b.length - 1, Math.floor(b.length * .99))], pxMax }; },
    screenSharp: async o => { const [A, B] = pair(o), { w, h } = A, T = 48, lum = g => { const L = new Int32Array(w * h); for (let i = 0; i < L.length; i++) L[i] = (g.px[i * 4] * 54 + g.px[i * 4 + 1] * 183 + g.px[i * 4 + 2] * 19) >> 8; return L; }, a = lum(A), b = lum(B);
      const detail = L => { const out = []; for (let ty = 1; ty < h - 1 - T; ty += T) for (let tx = 1; tx < w - 1 - T; tx += T) { let s = 0; for (let y = ty; y < ty + T; y++) for (let x = tx; x < tx + T; x++) { const i = y * w + x; s += Math.abs(4 * L[i] - L[i - 1] - L[i + 1] - L[i - w] - L[i + w]); } out.push(s / T / T); } return out; };
      const da = detail(a), db = detail(b), r = da.map((v, i) => [v, db[i]]).filter(v => Math.max(...v) > 1.2).map(v => v[0] / Math.max(.01, v[1])).sort((p, q) => p - q);
      const off = (dx, dy) => { let s = 0, n = 0; for (let y = 3; y < h - 3; y += 2) for (let x = 3; x < w - 3; x += 2) { s += Math.abs(a[y * w + x] - b[(y + dy) * w + x + dx]); n++; } return s / Math.max(1, n); };
      const zero = off(0, 0); let best = [0, 0, zero]; for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const v = off(dx, dy); if (v < best[2]) best = [dx, dy, v]; } const gain = zero > .4 ? 1 - best[2] / zero : 0;
      return { ratio: r.length ? r[r.length >> 1] : 0, tiles: r.length, all: da.length, dx: gain >= .3 ? best[0] : 0, dy: gain >= .3 ? best[1] : 0, gain, mean: zero }; },
  };
  const yes = { available: async () => ({ available: true }) };
  const plugins = { ABAIQA: qa, ABAIHaptics: { available: async () => ({ available: true }), prepare: async () => ({}), selection: async () => ({}), notify: async () => ({}), shutter: async () => ({}), impact: async () => ({}) }, NativePhotos: { ...yes, authorize: async () => ({ status: 'authorized' }) }, PhotoLibrary: { ...yes, status: async () => ({ status: 'authorized' }) } };
  window.webkit = { messageHandlers: { bridge: { postMessage() {} } } };
  window.Capacitor = {
    PluginHeaders: Object.entries(plugins).map(([name, p]) => ({ name, methods: [...Object.keys(p).map(m => ({ name: m, rtype: 'promise' })), { name: 'addListener', rtype: 'callback' }, { name: 'removeListener', rtype: 'promise' }] })),
    nativePromise: async (plugin, method, o) => { if (method === 'removeListener') return; const f = plugins[plugin]?.[method]; if (!f) throw Error('not implemented'); return f(o || {}); },
    nativeCallback: async () => '1', convertFileSrc: p => p,
  };
};

(async () => {
  if (!ids.length) { console.log('要跑哪幾項？把測項名稱寫在後面'); process.exit(2); }
  const b = await pw.chromium.launch(process.env.CHANNEL ? { channel: process.env.CHANNEL } : {}); let bad = 0, shot = 0;
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  for (const id of ids) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true }), p = await ctx.newPage(), t0 = Date.now();
    let summary = null; const done = new Promise(r => { summary = r; });
    await p.exposeFunction('__say', m => { const s = String(m); if (process.env.VERBOSE || /修圖逐一量「|✅|❌|💥|js error|出錯/.test(s)) console.log(s.slice(0, 6000)); if (/ABAIQA-SUMMARY/.test(s)) summary(s); });
    await p.exposeFunction('__shot', async ({ key, ...clip }) => { const png = await p.screenshot({ clip, scale: 'device', animations: 'allow', caret: 'initial' }); if (SHOTS) fs.writeFileSync(path.join(SHOTS, `${String(++shot).padStart(3, '0')}-${key}.png`), png); return png.toString('base64'); });
    /* PROF=字串：量到名字含這個字串的滑桿時印出主執行緒最花時間的函式（每量完一支就切一段） */
    if (PROF) { const cdp = await ctx.newCDPSession(p); await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start'); let busy = Promise.resolve();
      p.on('console', m => { const s = m.text(); if (!s.startsWith('PROFCUT')) return; busy = busy.then(async () => { const { profile: f } = await cdp.send('Profiler.stop'); await cdp.send('Profiler.start'); if (!new RegExp(PROF).test(s)) return;
        const by = {}, all = {}, node = new Map(f.nodes.map(n => [n.id, n])), par = new Map(); f.nodes.forEach(n => (n.children || []).forEach(c => par.set(c, n.id))); let tot = 0;
        const nm = n => `${n.callFrame.functionName || '(匿名)'} ${n.callFrame.url.split('/').pop().split('?')[0]}:${n.callFrame.lineNumber + 1}`;
        f.samples.forEach((id, i) => { const d = f.timeDeltas[i] / 1000, n = node.get(id); const k = nm(n); if (/^\((idle|program|root)\)/.test(k)) return; tot += d; by[k] = (by[k] || 0) + d; const seen = new Set(); for (let c = id; c != null; c = par.get(c)) { const kk = nm(node.get(c)); if (!seen.has(kk)) { seen.add(kk); all[kk] = (all[kk] || 0) + d; } } });
        const top = (o, n) => Object.entries(o).sort((x, y) => y[1] - x[1]).slice(0, n).map(([k, v]) => `    ${v.toFixed(0)}ms ${k}`).join('\n'); console.log(`${s}\n  忙碌共 ${tot.toFixed(0)}ms；自己花的：\n${top(by, 14)}\n  含裡面呼叫的：\n${top(all, 30)}`); }); }); }
    p.on('dialog', d => d.accept()); p.on('crash', () => summary('網頁當掉'));
    if (process.env.EF_ONLY) await p.addInitScript(v => { window.__efOnly = v; }, process.env.EF_ONLY);   /* editFluency 只量名字符合的 */
    /* 電腦上沒有原生照片層：明講用網頁畫，不然 App 一直等原生、「全部照片」的特效不會出現（12/25 查到） */
    await p.addInitScript(() => { const get = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { return k === 'abaiNativeCollage' ? '0' : get.call(this, k); }; });
    await p.addInitScript(fake, `pro-1-dry${Date.now() % 1e6}-nat:${id}`); await p.goto(BASE);
    const s = await Promise.race([done, new Promise(r => setTimeout(() => r('等太久（6 分鐘）'), 360000))]);
    let res = null; try { res = JSON.parse(s.slice(s.indexOf('{'))); } catch { /* 不是 JSON 就照原文 */ }
    const ok = !!res && JSON.stringify(res).includes('"ok":true') && !JSON.stringify(res).includes('"ok":false'); if (!ok) bad++;
    console.log(`${ok ? '通過' : '沒過'} ${id}（${Math.round((Date.now() - t0) / 1000)} 秒）${res ? '' : ' ' + s.slice(0, 400)}`);
    await ctx.close();
  }
  await b.close(); process.exit(bad ? 1 : 0);
})();
