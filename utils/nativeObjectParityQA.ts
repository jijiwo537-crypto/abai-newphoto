/* 實機比對：文字／符號／創意拼圖物件（tests/native-parity 的同一份場景與案例清單），
   手機上網頁（App 的 WebKit）畫一次、原生（共用核心＋原生畫布）畫一次，在手機上直接比。
   標準跟 Mac 比對一樣（tests/native-parity/common/deltaE.swift 的 visualCompare）：
   排版要一樣（範圍每邊 ≤1px、加權重心 ≤1px、加權面積 ≤8%、逐點原始平均 ΔE <1），顏色容許 1px 內的反鋸齒位移。
   只在專業測試裡用。 */
import { nativePlugin } from './nativeBridge';
import { lab, de2000 } from './nativeParityQA';

type QAParity = {
  parityPrepare(o: { families: string[] }): Promise<{ ok: boolean }>;
  parityPaint(o: { kind: 'text' | 'obj'; id: string; W: number; H: number; spec?: string }): Promise<{ px: string }>;
};
const BG = [0x20, 0x24, 0x2a];

function inkStats(px: Uint8ClampedArray | Uint8Array, W: number, H: number) {
  let x0 = W, y0 = H, x1 = -1, y1 = -1, n = 0, sx = 0, sy = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, d = Math.abs(px[i] - BG[0]) + Math.abs(px[i + 1] - BG[1]) + Math.abs(px[i + 2] - BG[2]);
    if (d > 60) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const w = Math.min(d, 300) / 300; n += w; sx += w * x; sy += w * y;
  }
  return { x0, x1, y0, y1, cx: n ? sx / n : 0, cy: n ? sy / n : 0, n };
}

/** 跟 deltaE.swift 的 visualCompare 同一套 */
export function visualCompare(a: Uint8Array, g: Uint8ClampedArray, W: number, H: number) {
  // 快的寫法（手機上一千多組要比）：顏色換算每個像素只做一次；兩邊 RGB 一樣的像素色差就是 0，不算
  const N = W * H;
  const same = (p: number, q: number) => a[p * 4] === g[q * 4] && a[p * 4 + 1] === g[q * 4 + 1] && a[p * 4 + 2] === g[q * 4 + 2];
  // 用到才換算、算過的記起來（大部分像素兩邊一樣，根本不用換算）
  const cache = (px: ArrayLike<number>) => { const L = new Map<number, number[]>(); return (p: number) => { let v = L.get(p); if (!v) { v = lab(px[p * 4], px[p * 4 + 1], px[p * 4 + 2]); L.set(p, v); } return v; }; };
  const la = cache(a), lg = cache(g);
  const e = new Float32Array(N); let big = 0, raw = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x;
    if (same(p, p)) continue;
    const A = la(p), G = lg(p);
    let d = de2000(A, G); raw += d;
    if (d > 1) {
      let ba = d, bg = d;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        const q = yy * W + xx;
        if (ba > 0) ba = same(p, q) ? 0 : Math.min(ba, de2000(A, lg(q)));
        if (bg > 0) { const sameB = a[q * 4] === g[p * 4] && a[q * 4 + 1] === g[p * 4 + 1] && a[q * 4 + 2] === g[p * 4 + 2]; bg = sameB ? 0 : Math.min(bg, de2000(G, la(q))); }
      }
      d = Math.max(ba, bg);
    }
    e[p] = d; if (d > 10) big++;
  }
  e.sort();
  let sum = 0; for (let i = 0; i < N; i++) sum += e[i];
  const mean = sum / Math.max(1, N), p99 = e[Math.floor(N * 0.99)] ?? 0;
  const sa = inkStats(a, W, H), sg = inkStats(g, W, H);
  let layout = '';
  if (sa.n > 0 || sg.n > 0) {
    const edge = Math.max(Math.abs(sa.x0 - sg.x0), Math.abs(sa.x1 - sg.x1), Math.abs(sa.y0 - sg.y0), Math.abs(sa.y1 - sg.y1));
    const cd = Math.hypot(sa.cx - sg.cx, sa.cy - sg.cy), area = Math.abs(sa.n - sg.n) / Math.max(1, sg.n);
    if (edge > 1 || cd > 1 || area > 0.08) layout = `排版不同（邊 ${edge}px、重心 ${cd.toFixed(2)}px、面積 ${(area * 100).toFixed(1)}%）`;
  }
  const bigFrac = big / (W * H);
  const rawMean = raw / (W * H);
  return { ok: !layout && mean < 0.3 && p99 < 3 && bigFrac < 0.002 && rawMean < 1, mean, p99, bigFrac, layout, rawMean };
}

const b64ToBytes = (s: string) => { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
const webPixels = (cv: HTMLCanvasElement, W: number, H: number) =>
  (cv.getContext('2d') as any).getImageData(0, 0, W, H, { colorSpace: 'srgb' }).data as Uint8ClampedArray;

/** 跑全部：回傳 ok＋一行摘要（各組通過數＋最差的幾組），每組結果用 onLine 逐行記 */
export async function runObjectParity(onLine: (line: string) => void): Promise<{ ok: boolean; detail: string }> {
  const qa = await nativePlugin<QAParity>('ABAIQA');
  if (!qa) return { ok: false, detail: '沒有 QA 外掛' };
  const T = await import('../tests/native-parity/text/scenes');
  const O = await import('../tests/native-parity/objects/scene');
  const Cs = await import('../tests/native-parity/objects/cases');
  const F = await import('./fonts'), SY = await import('./symbols');
  const G = await import('../components/GridLayoutTool'), C = await import('../components/CollageTool');
  // 字型：跟 Mac 參考圖一樣，用到的字（含每個符號）所在的分包先下載，網頁才不會先用系統字型畫
  await F.ensureFont(F.DEFAULT_FONT);
  const chars = ['拼圖 ABAI', '第一行', '第二行長一點', 'A', '右對齊', '直排文字', 'ABAI 拼圖 Ag', '你好，世界！', 'Hello world', '安安 ♡ 123', 'Ég ýá Ñ ß 😀',
    'Ag 中', 'SPACING 字距', 'Stroke 描邊', 'Shadow 陰影', 'GRADIENT 漸層', 'Stable 文字', 'Glow 發光', 'Rotate 旋轉', '第一行 First line', '第二行比較長 second', '三', ...SY.SYMBOLS].join('');
  for (const fam of [F.DEFAULT_FONT, 'Inter', F.SYMBOL_FONT, 'Anton', 'Playfair Display', 'Noto Sans TC']) for (const w of [400, 800]) for (const it of ['', 'italic '])
    await document.fonts.load(`${it}${w} 44px "${fam}"`, chars).catch(() => {});
  await document.fonts.ready;
  await qa.parityPrepare({ families: [F.DEFAULT_FONT, F.SYMBOL_FONT, 'Anton', 'Noto Sans TC'] });

  const groups: Record<string, { n: number; ok: number }> = {}, fails: { id: string; mean: number; why: string }[] = [];
  // 每 50 組回報一次進度：通過的組不會留紀錄，太久沒新紀錄的話專業測試會以為 App 卡住而重開
  let done = 0;
  // 各段花的時間（手機上原生核心沒有 JIT，看原生畫一張要多久）
  const time = { web: 0, native: 0, compare: 0 };
  const check = async (group: string, id: string, W: number, H: number, web: HTMLCanvasElement, nat: { kind: 'text' | 'obj'; spec?: string }) => {
    if (++done % 50 === 0) onLine(`進度：已比 ${done} 組（平均每組 網頁畫 ${(time.web / done).toFixed(0)}ms、原生畫＋傳回 ${(time.native / done).toFixed(0)}ms、比對 ${(time.compare / done).toFixed(0)}ms）`);
    const g = (groups[group] ||= { n: 0, ok: 0 }); g.n++;
    let r: ReturnType<typeof visualCompare> | null = null, err = '';
    try {
      let t = performance.now();
      const px = b64ToBytes((await qa.parityPaint({ kind: nat.kind, id, W, H, spec: nat.spec })).px);
      time.native += performance.now() - t; t = performance.now();
      r = visualCompare(px, webPixels(web, W, H), W, H);
      time.compare += performance.now() - t;
    } catch (e: any) { err = String(e?.message ?? e); }
    // 這一組的網頁畫布用完就放掉（一千多組都留著的話，網頁會被 iOS 關掉）
    web.width = web.height = 0;
    if (r?.ok) { g.ok++; return; }
    const why = r ? `ΔE 平均 ${r.mean.toFixed(3)}、99% ${r.p99.toFixed(2)}、明顯不同 ${(r.bigFrac * 100).toFixed(2)}% ${r.layout}` : `原生失敗：${err}`;
    fails.push({ id, mean: r?.mean ?? 99, why: r ? `ΔE${r.mean.toFixed(2)}/${r.p99.toFixed(1)}${r.layout ? ' ' + r.layout.replace(/排版不同（|）/g, '') : ''}` : `原生失敗 ${err.slice(0, 60)}` });
    onLine(`✗ ${id}：${why}`);
  };
  // 文字／符號場景
  for (const sc of T.scenes()) {
    const cv = document.createElement('canvas');
    { const t = performance.now(); try { T.paintScene(sc.id, sc.W, sc.H, cv); } catch { continue; } time.web += performance.now() - t; }
    await check(`文字:${sc.id.split('|')[0]}`, sc.id, sc.W, sc.H, cv, { kind: 'text' });
  }
  // 物件（文字屬性、每個符號、每個圖形、每種動畫的時間點）
  for (const c of Cs.objectSpecs(F, SY, G, C)) {
    let cv: HTMLCanvasElement;
    { const t = performance.now(); try { cv = O.paintObjectScene(c.spec, document.createElement('canvas')); } catch { continue; } time.web += performance.now() - t; }   // 網頁本身畫不出來的略過（跟 Mac 一樣）
    await check(`物件:${c.id.split('|')[0]}`, c.id, c.spec.W, c.spec.H, cv, { kind: 'obj', spec: JSON.stringify(c.spec) });
  }
  const total = Object.values(groups).reduce((s, g) => s + g.n, 0), passed = Object.values(groups).reduce((s, g) => s + g.ok, 0);
  const sum = Object.entries(groups).map(([k, g]) => `${k} ${g.ok}/${g.n}`).join('、');
  // 報告會整份貼給 Claude：最差的 40 組連原因一起列（ΔE 平均／99%、邊、重心、面積）
  const worst = fails.sort((a, b) => b.mean - a.mean).slice(0, 40).map(f => `${f.id}［${f.why}］`).join('；');
  return { ok: passed === total, detail: `${passed}/${total} 組通過（${sum}）；平均每組 網頁畫 ${(time.web / Math.max(1, done)).toFixed(0)}ms、原生畫＋傳回 ${(time.native / Math.max(1, done)).toFixed(0)}ms、比對 ${(time.compare / Math.max(1, done)).toFixed(0)}ms${worst ? `；最差 ${Math.min(40, fails.length)} 組：${worst}` : ''}` };
}
