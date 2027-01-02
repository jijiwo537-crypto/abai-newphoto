/* 點陣文字（密度／數量／間距／筆刷＋擦除同一頁）與「我的」頁拿掉方案：版面、對錯、復原、流暢、光暈範圍 */
import { keepShot } from './nativeQAOver';
import { SPACE_MIN, SPACE_MAX, layoutFor, CH } from './dotLayout';
import { overStat } from './nativeOver';
import { nativePlugin } from './nativeBridge';
import { closeSystemAlert } from './nativeGlass';

type Out = { ok: boolean; detail: string };
type Kit = { sleep(ms: number): Promise<unknown>; settle(): Promise<unknown>; photos(n: number, opt?: { w?: number; h?: number }): Promise<File[]>; enter(tool: string): void; backHome(): Promise<unknown> };
const frame = () => new Promise<number>(r => requestAnimationFrame(r));
const q = <T extends Element>(s: string) => document.querySelector<T>(s);
const wait = async (ok: () => unknown, ms: number, what: string) => { const t = performance.now(); while (performance.now() - t < ms) { if (ok()) return; await frame(); } throw Error(`等不到${what}`); };

export function dotSteps(k: Kit): { id: string; name: string; run: () => Promise<Out> }[] {
  const run = async (): Promise<Out> => {
    const lines: string[] = []; let ok = true; const say = (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); };
    const full = (n: string) => keepShot('dot-' + n, { left: 0, top: 0, width: innerWidth, height: innerHeight });
    const cv = () => q<HTMLCanvasElement>('canvas[data-dot-art-canvas]')!, tabs = () => [...q('[data-dot-art-toolbar]')!.querySelectorAll('button')], name = (b: Element) => (b.textContent || '').trim();
    const tab = async (n: string) => { tabs().find(b => name(b).endsWith(n))!.click(); await k.sleep(300); };
    const slider = (label?: string) => q<HTMLInputElement>(`[data-dot-art-controls] input${label ? `[aria-label="${label}"]` : ''}`)!;
    const put = (label: string | undefined, v: number) => { const r = slider(label); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(r, String(v)); r.dispatchEvent(new Event('input', { bubbles: true })); };
    const set = async (label: string | undefined, v: number) => { put(label, v); await k.sleep(650); };
    const text = () => q('[data-dot-art-text]')?.textContent || '';
    const pixels = () => { const c = cv(); return c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; };
    const diff = (a: Uint8ClampedArray, b: Uint8ClampedArray) => { if (a.length !== b.length) return 999; let m = 0; for (let i = 3; i < a.length; i += 4) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };
    const lit = (d: Uint8ClampedArray) => { let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i]; return n / 255; };
    const undo = () => q<HTMLButtonElement>('button[aria-label="復原"]')!;
    /** 用一根手指從畫布的 a 畫到 b（0～1 的位置）；回傳放手前那一刻的像素 */
    const stroke = async (a: [number, number], b: [number, number]) => {
      const c = cv(), r = c.getBoundingClientRect(), ev = (t: string, x: number, y: number) => c.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 71, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y }));
      const at = (t: number): [number, number] => [r.left + r.width * (a[0] + (b[0] - a[0]) * t), r.top + r.height * (a[1] + (b[1] - a[1]) * t)];
      ev('pointerdown', ...at(0)); for (let i = 1; i <= 24; i++) { ev('pointermove', ...at(i / 24)); await frame(); } await frame(); await frame();
      const live = pixels(); ev('pointerup', ...at(1)); await k.sleep(250); return live;
    };
    /** 拖動時每秒幾格、最久一格 */
    const drag = async (label: string | undefined, from: number, to: number) => { const t: number[] = []; for (let i = 0; i <= 60; i++) { put(label, from + (to - from) * i / 60); t.push(await frame()); } const d = t.slice(1).map((v, i) => v - t[i]); return { fps: 1000 * d.length / d.reduce((a, b) => a + b, 0), max: Math.max(...d) }; };
    const w = window as any, x: Record<string, any> = w.__abaiQAExpose = {};
    try {
      /* 「我的」頁 */
      const page = q<HTMLElement>('[data-profile-page]')!, groups = [...page.querySelectorAll<HTMLElement>('[data-profile-group]')], heads = groups.map(g => g.querySelector('h2')?.textContent || '');
      const gaps = groups.slice(1).map((g, i) => Math.round(g.getBoundingClientRect().top - groups[i].getBoundingClientRect().bottom));
      say(page.textContent!.includes('目前方案') && page.textContent!.includes('方案詳情') && groups.length === 6 && heads[1] === '方案' && heads[5] === '應用程式詳情' && groups[5].textContent!.includes('版本'), `我的：方案那兩格在、版本在最下面，${heads.join('、')}`);
      { const row = [...page.querySelectorAll<HTMLElement>('button')].find(b => b.textContent?.includes('方案詳情')); row?.click(); await k.sleep(900); const gone = !document.querySelector('[role=dialog][aria-label="方案詳情"]') && !document.querySelector('#abai-plan-title'); say(!!row && gone, '方案詳情：不開頁面，只出正中間的「敬請期待」玻璃框'); await closeSystemAlert('ok'); await k.sleep(500); } say(new Set(gaps).size === 1, `我的：每一塊之間都是 ${gaps.join('／')}`);
      await k.backHome();

      const f = await k.photos(1); (window as any).__abaiQAFiles = () => f; k.enter('dot');
      /* 線稿／陰影：頁面一出來就淡入 */
      await wait(() => q('[data-dot-kinds]'), 20000, '線稿／陰影'); { const g = await nativePlugin<any>('NativeGlass'), t = performance.now(), at: [number, number][] = []; let full1 = 0, half = false; while (performance.now() - t < 6000 && !full1) { const r = await g?.overReport({ group: 'dot-kinds' }); const a = r?.shown ? Number(r.report?.shownAlpha ?? r.report?.alpha ?? 0) : 0; at.push([performance.now() - t, a]); if (a > .3 && a < .8 && !half) { half = true; void full('淡入到一半'); } if (a >= .999) full1 = performance.now() - t; await frame(); }
        const s = overStat['dot-kinds']?.t ?? {}, from = at.find(v => v[1] > .01)?.[0] ?? 0, mid = at.filter(v => v[1] > .02 && v[1] < .98).length; say(full1 > 0 && full1 < 1200 && mid >= 3, `線稿／陰影：頁面出來後 ${from.toFixed(0)}ms 開始淡入、${full1.toFixed(0)}ms 完全出現（中間看到 ${mid} 個深淺；外掛 ${s.api}、備好 ${s.made}、露出 ${s.at}ms）`); }
      await k.settle();
      await wait(() => cv()?.width > 100 && text().length > 50, 90000, '點陣畫好'); await k.sleep(1200);
      const names = tabs().map(name); say(names.map(n => n.slice(-2)).join() === '密度,明暗,輪廓,數量,間距,發光,筆刷', `工具列：${names.join('、')}`);
      const base = pixels(), t0 = text(), w0 = cv().width, h0 = cv().height, box0 = cv().getBoundingClientRect(); /** 縮成 20×20：只看照片內容，不看點怎麼排 */ const blur = (d: Uint8ClampedArray) => { const o = new Float64Array(400), W = cv().width, H = cv().height; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = d[(y * W + x) * 4 + 3]; if (!a) continue; /* 平均分給相鄰的格子：格子的邊線剛好切在一組點上時才不會算錯 */ const u = Math.max(0, Math.min(18.999, x * 20 / W - .5)), v = Math.max(0, Math.min(18.999, y * 20 / H - .5)), i = u | 0, j = v | 0, p = u - i, q = v - j; o[j * 20 + i] += a * (1 - p) * (1 - q); o[j * 20 + i + 1] += a * p * (1 - q); o[j * 20 + i + 20] += a * (1 - p) * q; o[j * 20 + i + 21] += a * p * q; } return o; };
      await tab('密度'); const sx = slider().getBoundingClientRect(); for (const [n, l] of [['密度', '密度'], ['明暗', '明暗'], ['輪廓', '輪廓'], ['發光', '發光']] as const) { await tab(n); const row = q('[data-dot-art-controls]')!.textContent || ''; const e = q('[data-dot-label]')!, g = document.createRange(); g.selectNodeContents(e); const b = g.getBoundingClientRect(), left = b.left, right = slider().getBoundingClientRect().left - b.right; if (!row.includes(l) || Math.abs(left - right) > 2) say(false, `${n}：名稱左邊空 ${left.toFixed(1)}、右邊空 ${right.toFixed(1)}`); else lines.push(`・${n}：名稱左 ${left.toFixed(1)}／右 ${right.toFixed(1)}`); }

      /* 數量＝原本的間距（1～8、預設 2 和 4） */
      await tab('數量'); say(slider('橫向').min === '1' && slider('橫向').max === '8' && slider('橫向').value === '2' && slider('直向').value === '4', '數量：1～8，預設橫 2、直 4（原本間距那兩根）'); await full('數量');
      /* 間距 */
      await tab('間距'); const X = slider('橫向'), Y = slider('直向'); say(X.min === String(SPACE_MIN) && X.max === String(SPACE_MAX) && X.value === '1' && Y.min === String(SPACE_MIN) && Y.max === String(SPACE_MAX) && Y.value === '1' && !(q('[data-dot-art-controls]')!.textContent || '').includes('.'), '間距：兩根都是 1～3、預設 1、數字沒有小數點');
      say(diff(base, pixels()) === 0, '間距 1：進間距頁不會動到點'); await full('間距 1');
      const [bw, bh] = cv().dataset.dotArtCanvas!.split(',').map(Number), wantRatio = (vx: number, vy: number) => { const L = layoutFor(bw, bh, 2, 4, vx, vy); return L.x.span / (L.y.span * CH); };
      say(w0 > 0 && h0 > 0 && Math.abs(w0 / h0 / wantRatio(1, 1) - 1) < .01, `一開始 ${bw}×${bh} 個點`);
      for (const [vx, vy] of [[2, 2], [3, 3], [1, 3], [3, 1], [2, 1]]) {
        await set('橫向', vx); await set('直向', vy); const c = cv(), box = c.getBoundingClientRect(), st = q('[data-dot-kinds]')!.getBoundingClientRect(), want = wantRatio(vx, vy), got = box.width / box.height;
        const now = pixels(), bm = blur(base), nm = blur(now); let sa = 0, sb = 0, sab = 0, ma = 0, mb = 0; bm.forEach((v, i) => { ma += v; mb += nm[i]; }); ma /= bm.length; mb /= nm.length; bm.forEach((v, i) => { sa += (v - ma) ** 2; sb += (nm[i] - mb) ** 2; sab += (v - ma) * (nm[i] - mb); }); const like = sab / Math.sqrt(sa * sb || 1);
        say(text() === t0 && c.width === w0 && c.height === h0 && Math.abs(box.width - box0.width) < .1 && Math.abs(box.left - box0.left) < .1 && Math.abs(box.top - box0.top) < .1 && diff(base, now) > 100 && like > .97 && box.bottom <= st.top && Math.abs(got / want - 1) < .01, `橫 ${vx} 直 ${vy}：整張的位置大小完全沒動、點有重新排、照片內容一樣（相似 ${like.toFixed(3)}）、複製的文字沒變`);
        await full(`間距 橫${vx} 直${vy}`);
        /* 畫、擦：畫到一半跟放手後整張重畫的要一樣（點貼著點時也不會擦到隔壁） */
        await tab('筆刷'); const er = () => q('[data-dot-brush-toggle]')!; if (er().getAttribute('aria-label') === '擦除') (er() as HTMLElement).click(); await k.sleep(60);
        const a = pixels(), la = lit(a); let live = await stroke([.2, .3], [.8, .6]); const d1 = diff(live, pixels()), lb = lit(pixels()); (er() as HTMLElement).click(); await k.sleep(60);
        live = await stroke([.2, .3], [.8, .6]); const d2 = diff(live, pixels()), lc = lit(pixels()); undo().click(); await k.sleep(200); undo().click(); await k.sleep(250);
        say(d1 <= 40 && d2 <= 40 && lb > la && lc < lb && diff(a, pixels()) === 0, `橫 ${vx} 直 ${vy}：畫變亮 ${(lb - la).toFixed(0)}、擦變暗 ${(lb - lc).toFixed(0)}、畫到一半跟放手後最多差 ${Math.max(d1, d2)}/255、退兩步完全一樣`);
        await tab('間距');
      }
      for (let i = 0; i < 40 && !undo().disabled; i++) { undo().click(); await k.sleep(60); } await k.sleep(300);
      say(slider('橫向').value === '1' && slider('直向').value === '1' && diff(base, pixels()) === 0, '間距每一步都能復原，退到底跟一開始完全一樣');

      { put('橫向', 2.4); await frame(); const during = slider('橫向').value; window.dispatchEvent(new Event('abai-slider-release')); await k.sleep(400); say(Number(during) > 2 && slider('橫向').value === '2', `間距：拖到 ${during} 放手，圓點停在 ${slider('橫向').value}`); undo().click(); await k.sleep(300); }
      /* 筆刷頁 */
      await tab('筆刷'); const b = q<HTMLElement>('[data-dot-brush-toggle]')!, s = slider().getBoundingClientRect(), br = b.getBoundingClientRect(), svg = b.querySelector('svg')!, sr = svg.getBoundingClientRect();
      const flip = async (to: string) => { const t = performance.now(); if (b.getAttribute('aria-label') !== to) b.click(); await wait(() => b.getAttribute('aria-label') === to, 2000, to); return performance.now() - t; }; await flip('筆刷'); await k.sleep(300); const pen = b.innerHTML; await full('筆刷'); const took = await flip('擦除'), rub = b.innerHTML; await k.sleep(300); await full('擦除'); await flip('筆刷');
      say(/paint-?brush/.test(pen) && rub.includes('eraser') && b.innerHTML === pen, `左邊按鈕：筆刷 ⇄ 擦除，圖標換得對、${took.toFixed(0)}ms 換好（${pen.match(/lucide-[a-z-]+/)?.[0]}、${rub.match(/lucide-[a-z-]+/)?.[0]}）`); say(Math.abs(s.left - sx.left) < .6 && Math.abs(s.width - sx.width) < .6 && Math.abs((sr.top + sr.bottom) / 2 - (s.top + s.bottom) / 2) < 1 && br.height >= 43.5 && Math.abs((sr.left - 0) - (s.left - sr.right)) < 1 && getComputedStyle(b).color.includes('0.75'), `圖標左右空 ${sr.left.toFixed(1)}／${(s.left - sr.right).toFixed(1)}、比純白淡一點；滑桿位置跟其他頁一樣（左 ${s.left.toFixed(1)}／${sx.left.toFixed(1)}），圖標跟滑桿同一條中線，按得到的範圍 ${br.width.toFixed(0)}×${br.height.toFixed(0)}`);

      /* 發光：最外面的點往外多遠還看得到（亮度掉到邊緣的一成） */
      await tab('發光'); await set(undefined, 100); await full('發光 100'); const g = q<HTMLCanvasElement>('canvas[data-dot-art-glow]')!, gd = g.getContext('2d')!.getImageData(0, 0, g.width, g.height).data, cellPt = g.getBoundingClientRect().width / g.width, cw = cv().getBoundingClientRect().width / layoutFor(bw, bh, 2, 4).x.span;
      /** 最左邊那排點往外多遠還看得到光（亮度掉到 13/255） */
      const spill = () => { const g = q<HTMLCanvasElement>('canvas[data-dot-art-glow]')!, d = g.getContext('2d')!.getImageData(0, 0, g.width, g.height).data, pt = g.getBoundingClientRect().width / g.width, edge = cv().getBoundingClientRect().left - g.getBoundingClientRect().left; for (let x = 0; x < g.width; x++) for (let y = 0; y < g.height; y++) if (d[(y * g.width + x) * 4 + 3] > 13) return (edge - x * pt) / cw; return 0; };
      const wide = spill(); await set(undefined, 50); const mid = spill(); await full('發光 50'); await set(undefined, 100);
      say(wide > mid && wide < .6, `發光：滑桿調的是光散多遠（50 往外 ${mid.toFixed(2)}、100 往外 ${wide.toFixed(2)} 個字寬），畫布 ${g.width}×${g.height}`); void gd; void cellPt;
      { /* 圓點、三層光：跟貼圖實際用的畫法（同一個形狀疊三次陰影）比 */
        const { DotZoomGL, GLOW_UNIT } = await import('./dotZoomGL'), c = document.createElement('canvas'), gl = DotZoomGL.create(c); if (!gl) throw new Error('顯示卡畫不了'); const n = 6, S = 420, d = 24, at = Array.from({ length: n }, (_, i) => 1 + i), b = Uint8Array.from({ length: n * n }, (_, i) => (i * 7 % 5 < 3 ? 1 : 0)), px = (e: HTMLCanvasElement) => { const o = document.createElement('canvas'); o.width = o.height = S; const g = o.getContext('2d')!; g.drawImage(e, 0, 0); return g.getImageData(0, 0, S, S).data; }; gl.bits(b, n, n);
        const ours = (glow: number) => { gl.draw({ w: S, h: S, ox: 0, oy: 0, cw: 60, ch: 60, d, px: at, py: at, glow, mode: 'both' }); return px(c); }, sticker = (glow: number) => { const e = document.createElement('canvas'), k = document.createElement('canvas'); e.width = e.height = k.width = k.height = S; const q = e.getContext('2d')!, o = k.getContext('2d')!; /* 圓的邊緣用每個像素切 16×16 份數出來的面積（iPhone 畫布自己畫的圓邊緣比較粗，不能當標準） */ const im = q.createImageData(S, S); im.data.fill(255); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = Math.min(n - 1, Math.max(0, Math.round((x + .5) / 60 - 1))), j = Math.min(n - 1, Math.max(0, Math.round((y + .5) / 60 - 1))); let c = 0; if (b[j * n + i]) { const X = at[i] * 60 - x, Y = at[j] * 60 - y, r = Math.hypot(X - .5, Y - .5); if (r < d / 2 - 1) c = 256; else if (r < d / 2 + 1) for (let k = 0; k < 256; k++) if (((k % 16 + .5) / 16 - X) ** 2 + (((k >> 4) + .5) / 16 - Y) ** 2 < d * d / 4) c++; } im.data[(y * S + x) * 4 + 3] = Math.round(c * 255 / 256); } q.putImageData(im, 0, 0); if (glow) { o.shadowColor = '#fff'; for (const m of [1, 2, 3]) { o.shadowBlur = 2 * m * GLOW_UNIT * glow * d; o.drawImage(e, 0, 0); } o.shadowColor = 'transparent'; o.shadowBlur = 0; } o.drawImage(e, 0, 0); return px(k); };
        for (const [glow, name] of [[0, '圓點'], [.5, '發光 50'], [1, '發光 100']] as const) { const a = ours(glow), z = sticker(glow); let sum = 0, big = 0, n = 0; for (let i = 3; i < a.length; i += 4) { if (!a[i] && !z[i]) continue; const e = Math.abs(a[i] - z[i]); n++; sum += e; if (e > 24) big++; } say(sum / n < 4 && big / n < .01, `${name}：跟貼圖的畫法比，平均差 ${(sum / n).toFixed(2)}／255、差超過 24 的 ${(big / n * 100).toFixed(2)}%`); }
        gl.dispose();
      }
      { const t: number[] = []; for (let i = 0; i <= 60; i++) { put(undefined, i * 100 / 60); t.push(await frame()); } const v = t.slice(1).map((x, i) => x - t[i]), fps = 1000 * v.length / v.reduce((a, b) => a + b, 0); say(fps > 50, `拖發光：每秒 ${fps.toFixed(0)} 格（最久 ${Math.max(...v).toFixed(0)}ms）`); }
      /* 流暢：開著發光拖間距、不開發光拖間距 */
      await tab('間距'); const m1 = await drag('橫向', 1, 3), m2 = await drag('直向', 1, 3), m3 = await drag('橫向', 3, 1); await k.sleep(400); await tab('發光'); await set(undefined, 0); await tab('間距'); const n1 = await drag('直向', 3, 1), n2 = await drag('橫向', 1, 3);
      say(Math.min(n1.fps, n2.fps) > 50, `拖間距：每秒 ${n1.fps.toFixed(0)}／${n2.fps.toFixed(0)} 格（最久 ${Math.max(n1.max, n2.max).toFixed(0)}ms）`); say(Math.min(m1.fps, m2.fps, m3.fps) > 50, `開著發光拖間距：每秒 ${m1.fps.toFixed(0)}／${m2.fps.toFixed(0)}／${m3.fps.toFixed(0)} 格（最久 ${Math.max(m1.max, m2.max, m3.max).toFixed(0)}ms）`);
    } catch (e: any) { say(false, `出錯：${String(e?.message ?? e)}`); } finally { await k.backHome(); await k.sleep(700); if (x.homeNav) { x.homeNav('me'); await k.sleep(1000); await full('我的'); x.homeNav('home'); await k.sleep(600); } else say(false, '沒拍到「我的」'); delete w.__abaiQAExpose; }
    return { ok, detail: lines.join('；') };
  };
  return [{ id: 'dotPages', name: '點陣文字：間距只重新排點、照片不變形（1～3）、名稱置中、線稿／陰影淡入、筆刷擦除、光暈；「我的」有方案', run }];
}
