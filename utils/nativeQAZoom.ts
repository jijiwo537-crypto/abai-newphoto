/* 12/28 照片縮放手感（編輯、美顏、仿色、藝術效果、點陣文字共用同一套，見 utils/photoZoom.ts）專用測試：
   縮過頭有阻力並彈回剛好放滿、放大停住「按著＝放手」、單指移動放手就停（12/29 使用者不要慣性）且不露邊、連點兩下不放大、每格時間；
   以及從主頁帶照片飛進來時馬上縮放，不能看到兩張照片。只用測試照片，不碰相簿、不存檔。 */
import { nativePlugin } from './nativeBridge';

type Out = { ok: boolean; detail: string };
type Kit = {
  sleep(ms: number): Promise<unknown>; settle(): Promise<unknown>; photos(n: number, opt?: { w?: number; h?: number }): Promise<File[]>;
  enter(tool: string): void; backHome(): Promise<unknown>;
  heldGrab(key: string, el: Element, stable?: boolean): Promise<boolean>; heldDiff(label: string, name: string, lines: string[], soft?: boolean): Promise<boolean>;
};
import { mergeGone, multiTabs, ratioLook, cardCorner, matchHistory, overResidue, artCentre, composeChips, matchToggle, overGone, stripLook, keepShot, litOnly, motionLook, dotRow, beautyPanel } from './nativeQAOver';
const NAMES: Record<string, string> = { edit: '編輯', beauty: '美顏', match: '仿色', art: '藝術效果', dot: '點陣文字' };
const frame = () => new Promise<number>(r => requestAnimationFrame(r));
const shownEl = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 100 && r.height > 100 && !e.closest('[data-prewarm]') && getComputedStyle(e).visibility !== 'hidden'; };
const content = () => Array.from(document.querySelectorAll<HTMLElement>('[data-zoom-content]')).find(shownEl) ?? null;
const camOf = (el: HTMLElement) => { const t = getComputedStyle(el).transform, m = new DOMMatrix(t === 'none' ? '' : t); return { k: m.a, x: m.e, y: m.f }; };
const photoOf = (el: HTMLElement) => { const l = Array.from(el.querySelectorAll<HTMLElement>('canvas,img')).filter(e => e.getBoundingClientRect().width > 60 && !e.closest('[data-import-hero]')); return l.sort((a, b) => b.getBoundingClientRect().width * b.getBoundingClientRect().height - a.getBoundingClientRect().width * a.getBoundingClientRect().height)[0]; };

/** 12/28：清晰度要用有紋理的照片量。原本那張幾乎全平（細節 0.9／255），量到的 85% 只是每點差 1 階的捨入，看不出真的糊不糊。
 *  在同一張照片上加細線、斜紋、小方塊、文字（合成的，不碰相簿） */
const textured = async (f: File): Promise<File> => {
  const b = await createImageBitmap(f), c = document.createElement('canvas'); c.width = b.width; c.height = b.height; const g = c.getContext('2d')!; g.drawImage(b, 0, 0); b.close();
  const u = Math.max(2, Math.round(c.width / 450)); g.globalAlpha = .55;
  for (let y = 0, j = 0; y < c.height; y += u * 24, j++) for (let x = 0, i = 0; x < c.width; x += u * 24, i++) { const n = (i * 7 + j * 13) % 4; g.fillStyle = (i + j) % 2 ? '#f4efe4' : '#1c2230';
    if (n === 0) for (let k = 0; k < 12; k++) g.fillRect(x + k * u * 2, y, u, u * 22); else if (n === 1) for (let k = 0; k < 11; k++) g.fillRect(x, y + k * u * 2, u * 22, u); else if (n === 2) for (let k = 0; k < 11; k++) g.fillRect(x + k * u * 2, y + k * u * 2, u * 3, u * 3); else { g.font = `700 ${u * 16}px sans-serif`; g.fillText('永A8', x, y + u * 17); } }
  const blob = await new Promise<Blob>((ok, no) => c.toBlob(v => v ? ok(v) : no(Error('做不出測試照片')), 'image/jpeg', .95)); c.width = c.height = 1; const file = new File([blob], 'qa-texture.jpg', { type: 'image/jpeg' });
  /* 跟從相簿選的一樣：手機上有一份檔案、記著路徑，原生才接得到 */
  try { const { rememberNativeFile } = await import('./nativeBridge'), { isNative } = await import('./isNative'); if (isNative()) { const { blobToNativeFile } = await import('./nativeImage'); rememberNativeFile(file, await blobToNativeFile(blob, 'jpg')); } } catch { /* 電腦上空跑沒有原生 */ }
  return file;
};
/** 電腦空跑時視窗沒有真的上螢幕，動畫會一直停在 0：直接跳到播完（手機上動畫會走，不會碰到） */
const thaw = (g: HTMLElement | null) => g?.getAnimations().forEach(a => { if (a.currentTime === 0) a.finish(); });
/** 假手指：網頁跟原生同時收到（真手指也是兩邊都收到） */
export function zoomFingers(np: any) {
  const on = new Map<number, Element>();
  const send = (type: 'down' | 'move' | 'up', id: number, x: number, y: number) => {
    if (np) void np.zoomTouch({ type, id, x, y }).catch(() => {});
    const t = type === 'down' ? document.elementFromPoint(x, y) ?? document.body : on.get(id) ?? document.body; if (type === 'down') on.set(id, t); else if (type === 'up') on.delete(id);
    (t.isConnected ? t : document.body).dispatchEvent(new PointerEvent(`pointer${type}`, { bubbles: true, cancelable: true, composed: true, pointerId: 50 + id, pointerType: 'touch', isPrimary: id === 1, clientX: x, clientY: y, button: 0, buttons: type === 'up' ? 0 : 1 }));
  };
  return { send, up: () => { for (const id of [...on.keys()]) send('up', id, 0, 0); } };
}

/** 12/31 使用者：進構圖時照片變黑；進人像／仿色時預覽閃一下。直接看螢幕上真正的畫面（逐格） */
/** 量流暢度時暫停「畫面變白」的監看：它每 0.1 秒截一次整個畫面、每次佔主執行緒約 40ms，會把每格時間拖長（見 QAPlugin.whiteWatch） */
const quiet = async (on: boolean) => { try { await (await nativePlugin<any>('ABAIQA'))?.whitePause?.({ on }); } catch { /* 舊版沒有 */ } };
export const screenLook = async () => {
  const qa: any = await nativePlugin<any>('ABAIQA').catch(() => null), real = !!(window as any).__abaiReal;
  const look = async (el: Element) => { if (!qa?.screenGrab) return null; const r = el.getBoundingClientRect(), w = r.width * .5, h = r.height * .5, t = performance.now(), o = await qa.screenGrab({ key: 'shotlook', x: r.left + r.width * .25, y: r.top + r.height * .25, w, h, pixels: true, real }), s = atob(o.px || ''); let sum = 0, dark = 0, n = 0; for (let i = 0; i < s.length; i += 16) { const l = (s.charCodeAt(i) * 3 + s.charCodeAt(i + 1) * 6 + s.charCodeAt(i + 2)) / 10; sum += l; if (l < 10) dark++; n++; } return { t, s, light: n ? sum / n : -1, dark: n ? dark / n : 1 }; };
  const apart = (a: string, b: string) => { if (!a || a.length !== b.length) return 99; let d = 0, n = 0; for (let i = 0; i < a.length; i += 4) { d += Math.abs(a.charCodeAt(i) - b.charCodeAt(i)) + Math.abs(a.charCodeAt(i + 1) - b.charCodeAt(i + 1)) + Math.abs(a.charCodeAt(i + 2) - b.charCodeAt(i + 2)); n += 3; } return d / n; };
  return { look, apart };
};
/** 進構圖後 2.6 秒，逐格看照片那一塊有沒有變黑 */
export const composeSeen = async (S: Awaited<ReturnType<typeof screenLook>>, say: (good: boolean, t: string) => void, sleep: (ms: number) => Promise<unknown>, name: string, go: () => void) => {
  const stage = () => Array.from(document.querySelectorAll<HTMLCanvasElement>('canvas[data-compose-canvas]')).find(e => e.getClientRects().length) ?? null;
  go(); const t0 = performance.now(), row: string[] = []; let worst = 0, seen = 0, first = 0; while (performance.now() - t0 < 2600) { const c = stage(); if (!c || c.getBoundingClientRect().width < 40) { await frame(); continue; } if (!first) first = performance.now() - t0; const o = await S.look(c); if (!o) return; seen++; worst = Math.max(worst, o.dark); if (row.length < 14) row.push(`${(o.t - t0).toFixed(0)}ms ${o.light.toFixed(0)}`); await sleep(25); }
  let ink = -1; const c = stage(); if (c) { const m = document.createElement('canvas'); m.width = m.height = 16; const g = m.getContext('2d')!; g.drawImage(c, 0, 0, 16, 16); const d = g.getImageData(0, 0, 16, 16).data; ink = 0; for (let i = 0; i < d.length; i += 4) ink += (d[i] * 3 + d[i + 1] * 6 + d[i + 2]) / 10 / 256; }
  say(seen > 3 && worst < .5, `${name}：照片一直都在（最黑的一格有 ${(worst * 100).toFixed(0)}% 是黑的；${first.toFixed(0)}ms 出現；畫布裡亮度 ${ink.toFixed(0)}；逐格亮度 ${row.join('、')}）`);
};

/** 去背圖：中間有照片、四周透明 */
const cutout = async (f: File): Promise<File> => {
  const b = await createImageBitmap(f), c = document.createElement('canvas'); c.width = b.width; c.height = b.height; const g = c.getContext('2d')!; g.beginPath(); g.ellipse(c.width / 2, c.height / 2, c.width * .47, c.height * .47, 0, 0, 7); g.clip(); g.drawImage(b, 0, 0); b.close();
  const blob = await new Promise<Blob>(r => c.toBlob(v => r(v!), 'image/png')); c.width = c.height = 1; const file = new File([blob], 'qa-cut.png', { type: 'image/png' });
  try { const { rememberNativeFile } = await import('./nativeBridge'), { isNative } = await import('./isNative'); if (isNative()) rememberNativeFile(file, await (await import('./nativeImage')).blobToNativeFile(blob, 'png')); } catch { /* 電腦上沒有原生 */ } return file;
};
/** 在仿色頁放一張參考圖，等顏色算好 */
const makeMatch = async (q: Kit) => {
  document.querySelector<HTMLButtonElement>('[data-edit-tab="match"]')?.click(); for (let i = 0; i < 100 && !Array.from(document.querySelectorAll('[data-cm-pickref]')).some(e => e.getClientRects().length); i++) await q.sleep(100); await q.sleep(1200);
  const ref = await q.photos(2, { w: 1200, h: 1600 }); (window as any).__abaiQAFiles = () => ref.slice(1); Array.from(document.querySelectorAll<HTMLButtonElement>('[data-cm-pickref]')).find(e => e.getClientRects().length)?.click();
  const row = () => Array.from(document.querySelectorAll<HTMLElement>('[data-cm-method]')).find(e => e.getClientRects().length); for (let i = 0; i < 300 && !row(); i++) await q.sleep(100); if (!row()) throw Error('仿色的方案按鈕沒出現');
  const busy = () => Array.from(document.querySelectorAll<HTMLElement>('[role="status"]')).some(e => /仿色中/.test(e.getAttribute('aria-label') || e.textContent || '') && e.getClientRects().length); await q.sleep(600); for (let i = 0; i < 300 && busy(); i++) await q.sleep(100); await q.sleep(1200);
};
/** 使用者平常會遇到的狀態：套了濾鏡＋調過曝光、開著特效、放大過、直的照片、去背圖 */
const dress = async (q: Kit, kind: string) => {
  const btn = (re: RegExp) => Array.from(document.querySelectorAll<HTMLElement>('button')).find(b => re.test((b.textContent || '').trim()) && b.getClientRects().length);
  if (kind === '濾鏡＋曝光') { btn(/^濾鏡$/)?.click(); await q.sleep(900); Array.from(document.querySelectorAll<HTMLElement>('button')).filter(b => b.getClientRects().length && /^F\d+$/.test((b.textContent || '').trim()))[2]?.click(); await q.sleep(2000); btn(/^調節$/)?.click(); await q.sleep(900); btn(/曝光/)?.click(); await q.sleep(900);
    const ex = Array.from(document.querySelectorAll<HTMLInputElement>('input[type=range]')).find(e => e.getClientRects().length); if (ex) { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(ex, '12'); for (const t of ['input', 'change']) ex.dispatchEvent(new Event(t, { bubbles: true })); } await q.sleep(1200); }
  if (kind === '柔光') { btn(/^特效$/)?.click(); await q.sleep(1000); btn(/柔光/)?.click(); await q.sleep(2500); }
  if (kind === '剛做完仿色') await makeMatch(q);
  if (kind === '放大過') { const np = await nativePlugin<any>('NativePreview').catch(() => null), hand = zoomFingers(np), el = content(); if (el) { const s = el.parentElement!.getBoundingClientRect(), cx = s.left + s.width / 2, cy = s.top + s.height / 2 - 20; hand.send('down', 1, cx - 48, cy); hand.send('down', 2, cx + 48, cy); await frame(); for (let i = 1; i <= 16; i++) { hand.send('move', 1, cx - 48 - i * 4, cy); hand.send('move', 2, cx + 48 + i * 4, cy); await frame(); } hand.up(); await q.sleep(1200); } }
};
const STATES = ['濾鏡＋曝光', '柔光', '放大過', '直的照片', '剛做完仿色'];   // 編輯頁不收去背圖
const stateFile = async (q: Kit, kind: string) => { const f = kind === '直的照片' ? await q.photos(1, { w: 3024, h: 4032 }) : await q.photos(1); f[0] = await textured(f[0]); if (kind === '去背圖') f[0] = await cutout(f[0]); return f; };

export function zoomSteps(q: Kit): { id: string; name: string; run: () => Promise<Out> }[] {
  const one = (tool: string) => async (): Promise<Out> => {
    const lines: string[] = []; let ok = true; const say = (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); };
    const np: any = tool === 'edit' ? await nativePlugin<any>('NativePreview').catch(() => null) : tool === 'beauty' || tool === 'match' ? await nativePlugin<any>('ABAIToolZoom').catch(() => null) : null, qa: any = await nativePlugin<any>('ABAIQA').catch(() => null), tz = () => (window as any).__abaiToolZoom;
    const hand = zoomFingers(np);
    try {
      const f = await q.photos(1); if (tool === 'edit' || tool === 'match' || tool === 'beauty') f[0] = await textured(f[0]); (window as any).__abaiQAFiles = () => f;
      q.enter(tool); if (tool === 'dot') await q.sleep(9000); else await q.settle();
      for (let w = 0; w < 150 && !(content() && photoOf(content()!)); w++) await q.sleep(100);
      await q.sleep(2500); try { await qa?.whitePause?.({ on: true }); } catch { /* 舊版沒有 */ }
      const el = content(); if (!el) throw Error('找不到縮放層'); const stage = el.parentElement!, s = stage.getBoundingClientRect(), cx = s.left + s.width / 2, cy = s.top + s.height / 2 - 20;
      const native = () => !!np && (tool === 'edit' ? !!(window as any).__abaiEditNativeState?.shown && !!(window as any).__abaiEditNativeState?.zoomOK : !!tz()?.armed);
      const w0 = performance.now(); for (let w = 0; np && w < 200 && !native(); w++) await q.sleep(100); const waited = performance.now() - w0;
      const isNative = native(), es = (window as any).__abaiEditNativeState; if (np && tool !== 'edit') say(isNative, `照片已備好給原生畫（多等了 ${(waited / 1000).toFixed(1)} 秒、送了 ${tz()?.stat.sends} 次${tz()?.stat.why ? `、${tz().stat.why}` : ''}）`);
      if (np && tool === 'edit') say(isNative, `編輯頁的手指由原生直接接（原生在畫 ${!!es?.shown}、可以接手指 ${!!es?.zoomOK}、照片長邊 ${es?.nativeSide ?? '？'}／${es?.maxSide ?? '？'}${es?.lastError ? `、${es.lastError}` : ''}；多等了 ${(waited / 1000).toFixed(1)} 秒${isNative ? '' : `；狀態 ${JSON.stringify(es)}`}）`);
      if (np) say(waited < 1500, `進來 2.5 秒後原生就準備好了（再等 ${waited.toFixed(0)} 毫秒，要 <1500）`);
      const k = async () => isNative ? (await np.zoomStat({})).k as number : camOf(el).k;
      const gaps: number[] = []; let last = 0; const tick = async () => { const n = await frame(), now = performance.now(); if (last) gaps.push(now - last); last = now; return n; };
      const pinch = async (r0: number, r1: number, n: number, each?: () => void, mx = 0, my = 0) => { last = 0; hand.send('down', 1, cx - r0, cy); hand.send('down', 2, cx + r0, cy); await tick(); for (let i = 1; i <= n; i++) { const r = r0 + (r1 - r0) * i / n, u = i / n; hand.send('move', 1, cx - r + mx * u, cy + my * u); hand.send('move', 2, cx + r + mx * u, cy + my * u); await tick(); each?.(); } };
      if (np) await np.zoomStat({ reset: true });
      /* ① 縮過頭 */
      let low = 9; await pinch(120, 10, 26, () => { low = Math.min(low, camOf(el).k); }); if (isNative) low = (await np.zoomStat({})).k; hand.up(); await q.sleep(900);
      { const c = camOf(el); say(low < .95 && low >= .64, `縮到最小有阻力（最小 ${low.toFixed(2)} 倍，要在 0.64～0.95）`); say(Math.abs(c.k - 1) < 1e-6 && Math.abs(c.x) < .01 && Math.abs(c.y) < .01, `放手彈回剛好放滿（${c.k.toFixed(3)} 倍、位移 ${c.x.toFixed(1)},${c.y.toFixed(1)}）`); }
      /* ② 放大後停住，按著 vs 放手 */
      await pinch(48, 118, 30); hand.up(); await q.sleep(1200);
      /* 已經停在合法的位置：再捏一下、捏回原來的大小按住 —— 放手不會再移動，兩張要一模一樣 */
      await pinch(118, 128, 6); for (let i = 5; i >= 0; i--) { const r = 118 + 10 * i / 6; hand.send('move', 1, cx - r, cy); hand.send('move', 2, cx + r, cy); await tick(); }
      await q.sleep(500); if (np && tool !== 'edit') say(!!tz()?.stat.punched && !!(await np.zoomStat({})).shown, '按著時看到的是原生那張'); const held = await k(), key = `zoom-${tool}-${Date.now() % 100000}`;
      const got = await q.heldGrab(`${key}-held`, stage, true); hand.up(); await q.sleep(1600);
      const after = camOf(el).k; say(held > 1.8 && Math.abs(after - held) < .01, `放大到 ${held.toFixed(2)} 倍，放手後 ${after.toFixed(2)} 倍（要一樣）`);
      if (got && await q.heldGrab(`${key}-settled`, stage, true)) { if (!await q.heldDiff(`${NAMES[tool]} 放大：按著 vs 放手`, key, lines, true)) ok = false; } else lines.push('（截不到圖，沒比對）');
      if (tool === 'dot') { const c = document.querySelector<HTMLCanvasElement>('[data-dot-art-sharp]'), d = window.devicePixelRatio; say(!!c && getComputedStyle(c).visibility === 'visible' && Math.abs(c.width - Math.round(stage.clientWidth * d)) <= 1, '放大時的點照螢幕實體像素重新畫（不是拉大）'); }
      /* ③ 單指移動、放手就停，不露邊（美顏單指是筆刷，不做） */
      if (tool !== 'beauty') {
        const c0 = camOf(el); last = 0; hand.send('down', 1, cx, cy); for (let i = 1; i <= 14; i++) { hand.send('move', 1, cx - i * 7, cy - i * 5); await tick(); } await q.sleep(60); const where = async () => { if (!isNative) return camOf(el); const v = await np.zoomStat({}); if (tool !== 'edit') return { k: v.k as number, x: v.tx as number, y: v.ty as number }; return { k: v.k as number, x: s.width / 2 * (1 - v.k) + v.tx, y: s.height / 2 * (1 - v.k) + v.ty }; }, h0 = await where(); for (let i = 15; i <= 17; i++) { hand.send('move', 1, cx - i * 7, cy - i * 5); await tick(); } const h1 = await where(); hand.up();
        const drag = Math.abs(h0.x - c0.x); await q.sleep(1200); const c1 = camOf(el), over = Math.hypot(c1.x - c0.x, c1.y - c0.y) - Math.hypot(119, 85), after = isNative ? Math.hypot(c1.x - h1.x, c1.y - h1.y) : 0, r = photoOf(el)!.getBoundingClientRect();
        say(drag > 80, `單指移動跟手（手指 98 點，照片走 ${drag.toFixed(0)} 點）`); /* 網頁畫的頁面讀到的位置會慢一格，所以直接比「總共走多遠」：有慣性的話一定超過手指 */ say(over < .5 && after < 9, `還在動的時候放手，照片馬上停（總共比手指多走 ${Math.max(0, over).toFixed(1)} 點，要 0）`);
        const gapX = r.width >= s.width ? Math.max(r.left - s.left, s.right - r.right) : 0, gapY = r.height >= s.height ? Math.max(r.top - s.top, s.bottom - r.bottom) : 0; say(gapX < 1.5 && gapY < 1.5, `停下來沒有露出空邊（左右 ${gapX.toFixed(1)}、上下 ${gapY.toFixed(1)}）`);
        /* ④ 連點兩下 */
        const tap = async () => { for (let i = 0; i < 2; i++) { hand.send('down', 1, cx + 30, cy + 20); await q.sleep(40); hand.up(); await q.sleep(90); } await q.sleep(1100); };
        const z0 = camOf(el).k; await tap(); const a = camOf(el).k; say(Math.abs(a - z0) < .01, `放大 ${z0.toFixed(2)} 倍時連點兩下 → ${a.toFixed(2)}（不變）`);
        if (a > 1.01) { for (let i = 0; i < 3 && camOf(el).k > 1.001; i++) { hand.send('down', 1, cx - 130, cy); hand.send('down', 2, cx + 130, cy); for (let j = 1; j <= 14; j++) { hand.send('move', 1, cx - 130 + j * 8, cy); hand.send('move', 2, cx + 130 - j * 8, cy); await tick(); } hand.up(); await q.sleep(700); } }
        const b0 = camOf(el).k; await tap(); const b = camOf(el).k; say(Math.abs(b0 - 1) < .001 && Math.abs(b - 1) < .001, `原本大小時連點兩下：${b0.toFixed(2)} → ${b.toFixed(2)}（不能放大）`);
      }
      /* ⑤ 每格時間 */
      if (isNative) { const st = await np.zoomStat({}), late = (st.late ?? 0) / Math.max(1, st.ticks ?? 0);
        say((st.refused ?? 0) === 0 && (st.timeout ?? 0) === 0 && (st.missed ?? 0) <= 2 && !st.shown, `原生接手沒有失敗（開始 ${st.starts}、交回 ${st.handBack ?? 0}、退回 ${st.refused ?? 0}、逾時 ${st.timeout ?? 0}、漏畫 ${st.missed ?? 0}）`);
        say(late <= .05, `每格 8.3 毫秒（120 格）：${st.ticks} 格裡慢 ${st.late ?? 0} 格、最長 ${(st.gapMax ?? 0).toFixed(1)}ms（慢的要 ≤ 5%）`);
        if (tool !== 'edit') { /* 照片一改，原生手上那張馬上作廢；備好新的才再接 —— 不能拿舊照片出來 */
          const t = tz(), n = t.stat.sends, cv = photoOf(el) as HTMLCanvasElement, x = cv.getContext('2d')!, was = x.getImageData(0, 0, 1, 1); x.putImageData(was, 0, 0); const stale = t.armed; for (let i = 0; i < 40 && !t.armed; i++) await q.sleep(100);
          say(!stale && t.armed && t.stat.sends === n + 1, `照片改過：舊的那張馬上不用、重新送了一次（送 ${n} → ${t.stat.sends}）；原生佔 ${(st.mb ?? 0).toFixed(0)}MB`); }
      } else { const g = [...gaps].sort((a, b) => a - b), slow = g.filter(v => v > 25).length; say(slow <= g.length * .08, `每格時間：中間值 ${(g[g.length >> 1] ?? 0).toFixed(1)}ms、超過 25ms 的 ${slow}/${g.length} 格（要 ≤ 8%）`); }
    } catch (e: any) { ok = false; lines.push(`✗ 出錯：${String(e?.message ?? e)}`); }
    finally { hand.up(); try { await qa?.whitePause?.({ on: false }); } catch { /* 舊版沒有 */ } await q.backHome(); }
    return { ok, detail: lines.join('；') };
  };
  /** 照片剛飛進來就縮放：替身跟照片要一起動、很快收掉 */
  const hero = async (): Promise<Out> => {
    const lines: string[] = []; let ok = true; const say = (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); };
    const { beginImportHero } = await import('./importHero');
    for (const tool of ['edit', 'beauty', 'match']) {
      const np: any = tool === 'edit' ? await nativePlugin<any>('NativePreview').catch(() => null) : null, hand = zoomFingers(np);
      try {
        const f = await q.photos(1); (window as any).__abaiQAFiles = () => f; const url = URL.createObjectURL(f[0]), im = new Image(); im.src = url; await im.decode();
        const ghost = () => document.querySelector<HTMLElement>('div[data-import-hero]');
        beginImportHero(tool, new DOMRect(20, 500, 120, 120), url, im.naturalWidth / im.naturalHeight); q.enter(tool);
        let docked = false, w = 0; for (; w < 700; w++) { await frame(); const g = ghost(); if (w > 60) thaw(g); if (g && g.closest('[data-zoom-content]')) { docked = true; break; } if (!g) break; }
        if (!docked) { say(!ghost(), `${NAMES[tool]}：照片直接交接，沒有替身留著`); }
        else {
          const el = ghost()!.closest<HTMLElement>('[data-zoom-content]')!, s = el.parentElement!.getBoundingClientRect(), cx = s.left + s.width / 2, cy = s.top + s.height / 2; let apart = 0, frames = 0, gone = -1; const t0 = performance.now();
          hand.send('down', 1, cx - 60, cy); hand.send('down', 2, cx + 60, cy);
          for (let i = 1; i <= 150; i++) { if (i > 40) thaw(ghost()); const u = Math.sin(Math.min(1, i / 30) * Math.PI / 2), r = 60 + 50 * u; hand.send('move', 1, cx - r, cy + 20 * u); hand.send('move', 2, cx + r, cy + 20 * u); await frame(); await Promise.resolve();
            const g = ghost(), p = photoOf(el); if (!g) { gone = performance.now() - t0; break; }
            if (p && getComputedStyle(p).visibility !== 'hidden') { const a = g.getBoundingClientRect(), b = p.getBoundingClientRect(); frames++; if (b.width > 60) apart = Math.max(apart, Math.abs(a.left + a.width / 2 - b.left - b.width / 2), Math.abs(a.width - b.width)); } }
          const kk = camOf(el).k; hand.up(); for (let i = 0; i < 15; i++) { await q.sleep(100); thaw(ghost()); } await q.sleep(200);
          say(kk > 1.3, `${NAMES[tool]}：一進來就能縮放（${kk.toFixed(2)} 倍）`); say(apart < 2.5, `${NAMES[tool]}：替身跟照片一起動（最多差 ${apart.toFixed(1)} 點，看了 ${frames} 格）`); say(!ghost(), `${NAMES[tool]}：只剩一張照片（${gone < 0 ? '手指放開後' : `縮放開始 ${Math.round(gone)}ms 後`}收掉）`);
        }
        URL.revokeObjectURL(url); im.removeAttribute('src');
      } catch (e: any) { ok = false; lines.push(`✗ ${NAMES[tool]} 出錯：${String(e?.message ?? e)}`); }
      finally { hand.up(); await q.sleep(1200); document.querySelectorAll<HTMLElement>('div[data-import-hero]').forEach(thaw); await q.backHome(); await q.sleep(500); }
    }
    return { ok, detail: lines.join('；') };
  };
  /** 12/29 使用者：「放到比較大的時候，四周有一圈東西在上面，過一陣子又消失」。純灰照片蓋滿舞台時，每個像素都該是同一個灰 */
  const ring = async (): Promise<Out> => {
    const lines: string[] = []; let ok = true; const say = (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); };
    const np: any = await nativePlugin<any>('NativePreview').catch(() => null), qa: any = await nativePlugin<any>('ABAIQA').catch(() => null), hand = zoomFingers(np); if (!qa?.screenGrab) return { ok: false, detail: '這台沒有截圖接口' };
    try {
      const c = document.createElement('canvas'); c.width = 1500; c.height = 2000; const g = c.getContext('2d')!; g.fillStyle = '#a0a0a0'; g.fillRect(0, 0, 1500, 2000); const blob = await new Promise<Blob>(r => c.toBlob(b => r(b!), 'image/jpeg', .95)), f = new File([blob], 'qa-gray.jpg', { type: 'image/jpeg' });
      try { const { rememberNativeFile } = await import('./nativeBridge'), { blobToNativeFile } = await import('./nativeImage'); rememberNativeFile(f, await blobToNativeFile(blob, 'jpg')); } catch { /* 電腦上空跑 */ }
      (window as any).__abaiQAFiles = () => [f]; q.enter('edit'); await q.settle(); for (let w = 0; w < 150 && !(content() && photoOf(content()!)); w++) await q.sleep(100); await q.sleep(2500);
      const native = () => !!np && !!(window as any).__abaiEditNativeState?.zoomOK; for (let w = 0; w < 50 && !native(); w++) await q.sleep(100); say(native(), '手指由原生直接接');
      const s = content()!.parentElement!.getBoundingClientRect(), cx = s.left + s.width / 2, cy = s.top + s.height / 2;
      const btns = Array.from(document.querySelectorAll<HTMLElement>('button,[role=button],svg,input')).map(e => e.getBoundingClientRect()).filter(b => b.width > 4 && b.width < 200 && b.bottom > s.top && b.top < s.bottom); /* 本來就浮在預覽上的按鈕不算 */ const odd = async (key: string) => { const r = await qa.screenGrab({ key, x: s.left, y: s.top, w: s.width, h: s.height, hd: true, pixels: true }), a = Uint8Array.from(atob(r.px), v => v.charCodeAt(0)), W = r.w as number, H = r.h as number, z = W / s.width, at = (x: number, y: number) => a[(Math.min(H - 1, y) * W + Math.min(W - 1, x)) * 4 + 1], base = at(W >> 1, H >> 1);
        let edge = 0, inner = 0, ne = 0, ni = 0, most = 0; for (let y = 3; y < H - 3; y += 2) for (let x = 3; x < W - 3; x += 2) { const px = s.left + x / z, py = s.top + y / z; if (btns.some(b => px > b.left - 10 && px < b.right + 10 && py > b.top - 10 && py < b.bottom + 10)) continue; const d = Math.abs(at(x, y) - base), near = Math.min(x, y, W - 1 - x, H - 1 - y) < 16 * z; if (near) { ne++; if (d > 3) edge++; } else { ni++; if (d > 3) inner++; } most = Math.max(most, d); }
        const row = [0, 4, 8, 12, 15, 18, 24].map(p => at(Math.round(p * z) + 1, H >> 1)), col = [0, 4, 8, 12, 15, 18, 24].map(p => at(W >> 1, H - 2 - Math.round(p * z))); return { edge: edge / ne * 100, inner: inner / ni * 100, most, base, row, col }; };
      const show = (o: Awaited<ReturnType<typeof odd>>) => `最外圈 16 點有 ${o.edge.toFixed(1)}%、裡面有 ${o.inner.toFixed(1)}% 的像素不是照片的灰（${o.base}），最多差 ${o.most}；左邊往裡 ${o.row.join(',')}、下面往裡 ${o.col.join(',')}`;
      for (const [name, to] of [['放大一點', 110], ['放到很大', 185]] as [string, number][]) {
        hand.send('down', 1, cx - 45, cy); hand.send('down', 2, cx + 45, cy); await frame(); for (let i = 1; i <= 24; i++) { const r = 45 + (to - 45) * i / 24; hand.send('move', 1, cx - r, cy); hand.send('move', 2, cx + r, cy); await frame(); }
        await q.sleep(150); const held = await odd('ring-held'); hand.up(); await q.sleep(1500); const after = await odd('ring-after'); say(held.edge < .5, `${name}、還按著：${show(held)}`); say(after.edge < .5 && Math.abs(after.edge - held.edge) < .5, `${name}、放手停好：${show(after)}`);
        hand.send('down', 1, cx - 185, cy); hand.send('down', 2, cx + 185, cy); await frame(); for (let i = 1; i <= 24; i++) { const r = 185 - 160 * i / 24; hand.send('move', 1, cx - r, cy); hand.send('move', 2, cx + r, cy); await frame(); } hand.up(); await q.sleep(1300);
      }
    } catch (e: any) { ok = false; lines.push(`✗ 出錯：${String(e?.message ?? e)}`); } finally { hand.up(); await q.backHome(); }
    return { ok, detail: lines.join('；') };
  };
  /** 12/30 使用者：編輯裡的人像、仿色縮放時照片忽大忽小（編輯頁自己那張沒放大的照片從後面露出來） */
  const embed = async (): Promise<Out> => {
    const lines: string[] = []; let ok = true; const say = (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); };
    const np: any = await nativePlugin<any>('ABAIToolZoom').catch(() => null), qa: any = await nativePlugin<any>('ABAIQA').catch(() => null), hand = zoomFingers(np), tz = () => (window as any).__abaiToolZoom;
    try {
      const f = await q.photos(1); f[0] = await textured(f[0]); (window as any).__abaiQAFiles = () => f; q.enter('edit'); await q.settle(); await q.sleep(2500); try { await qa?.whitePause?.({ on: true }); } catch { /* 舊版沒有 */ }
      for (const tool of ['beauty', 'match', 'beauty', 'match'] as const) {
        const name = tool === 'beauty' ? '人像' : '仿色', host = () => document.querySelector<HTMLElement>(`[data-studio-host="${tool}"]`); document.querySelector<HTMLButtonElement>(`[data-edit-tab="${tool}"]`)?.click();
        const layer = () => { const e = host()?.querySelector<HTMLElement>('[data-zoom-content]'); return e && shownEl(e) && photoOf(e) ? e : null; }; for (let w = 0; w < 150 && !layer(); w++) await q.sleep(100); await q.sleep(1200);
        const el = layer(); if (!el) { say(false, `${name}：沒有出現`); continue; } const stage = el.parentElement!, s = stage.getBoundingClientRect(), cx = s.left + s.width / 2, cy = s.top + s.height / 2 - 20;
        if (np) { for (let w = 0; w < 30 && !tz()?.armed; w++) await q.sleep(100); say(!!tz()?.armed, `${name}：切過來就備好給原生畫${tz()?.stat.why ? `（${tz().stat.why}）` : ''}`); await np.zoomStat({ reset: true }); }
        const seen = (c: HTMLElement) => c.checkVisibility?.({ opacityProperty: true, visibilityProperty: true } as any) ?? getComputedStyle(c).visibility !== 'hidden';
        const behind = () => Array.from(document.querySelectorAll<HTMLElement>('canvas,img')).filter(c => { const r = c.getBoundingClientRect(); return r.width > 100 && r.height > 100 && r.bottom > s.top && r.top < s.bottom && !host()!.contains(c) && seen(c); }).length;
        let punched = 0, most = 0, would = 0, off = 0, back = 0, was = 0; const r0 = 48, r1 = 118; hand.send('down', 1, cx - r0, cy); hand.send('down', 2, cx + r0, cy); await frame();
        for (let i = 1; i <= 30; i++) { const r = r0 + (r1 - r0) * i / 30; hand.send('move', 1, cx - r, cy); hand.send('move', 2, cx + r, cy); await frame(); await Promise.resolve(); const web = camOf(el).k; if (web < was - 1e-3) back++; was = web;
          if (tz()?.stat.punched) { punched++; most = Math.max(most, behind()); if (!would) { const u = document.querySelectorAll('[data-abai-punch-under]'); u.forEach(e => e.removeAttribute('data-abai-punch-under')); would = behind(); u.forEach(e => e.setAttribute('data-abai-punch-under', '')); } } }
        await q.sleep(400); if (np) { const st = await np.zoomStat({}); off = Math.abs(st.k - camOf(el).k); say(punched > 10 && !!st.shown && !(st.refused ?? 0), `${name}：縮放中由原生畫（${punched}／30 格）`); say(most === 0, `${name}：後面沒有別的照片露出來（沒藏的話會露出 ${would} 張）`); say(off < .02, `${name}：原生跟網頁的倍率一樣（差 ${off.toFixed(3)}）`); }
        say(back === 0 && was > 1.8, `${name}：一路變大到 ${was.toFixed(2)} 倍，沒有忽大忽小（往回 ${back} 次）`);
        const key = `embed-${tool}-${Date.now() % 100000}`, got = await q.heldGrab(`${key}-held`, stage, true), k0 = camOf(el).k; hand.up(); await q.sleep(1500); say(Math.abs(camOf(el).k - k0) < .01, `${name}：放手後大小不變`);
        if (got && await q.heldGrab(`${key}-settled`, stage, true)) { if (!await q.heldDiff(`${name}（編輯裡）：按著 vs 放手`, key, lines, true)) ok = false; }
        if (document.querySelector('[data-abai-punch-under]')) say(false, `${name}：放手後還有東西被藏著`);
        for (let i = 0; i < 3 && camOf(el).k > 1.001; i++) { hand.send('down', 1, cx - 130, cy); hand.send('down', 2, cx + 130, cy); for (let j = 1; j <= 14; j++) { hand.send('move', 1, cx - 130 + j * 8, cy); hand.send('move', 2, cx + 130 - j * 8, cy); await frame(); } hand.up(); await q.sleep(800); }
      }
    } catch (e: any) { ok = false; lines.push(`✗ 出錯：${String(e?.message ?? e)}`); } finally { hand.up(); try { await qa?.whitePause?.({ on: false }); } catch { /* 舊版沒有 */ } await q.backHome(); }
    return { ok, detail: lines.join('；') };
  };
  /** 12/31 使用者：曲線也要高幀率。跟曝光滑桿同一把尺量：每格改一次，數原生真的畫出幾版 */
  const curve = async (): Promise<Out> => {
    const lines: string[] = []; let ok = true; const say = (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); }, st = () => (window as any).__abaiEditNativeState, native = !!await nativePlugin<any>('NativePreview').catch(() => null);
    const btn = (re: RegExp) => Array.from(document.querySelectorAll<HTMLElement>('button')).find(b => re.test((b.textContent || '').trim()) && b.getClientRects().length);
    try {
      const f = await q.photos(1); f[0] = await textured(f[0]); (window as any).__abaiQAFiles = () => f; q.enter('edit'); await q.settle(); await q.sleep(2500);
      const run = async (name: string, step: (i: number) => void, least: number) => {
        let on = true, last = 0, n = 0, long = 0; const seen: number[] = [], t0 = performance.now(), d0 = st()?.drawn ?? 0; let was = d0, changes = 0;
        while (on) { const t = await frame(); if (last) { n++; long = Math.max(long, t - last); } last = t; const d = st()?.drawn ?? 0; if (d !== was) { changes += d - was; was = d; seen.push(t); } step(n); on = performance.now() - t0 < 2000; }
        const s = (performance.now() - t0) / 1000, fps = n / s, draws = changes / s; say(!native || !!st()?.shown, `${name}：一直由原生畫`); say(fps >= least && (!native || draws >= least * .85), `${name}：畫面每秒 ${fps.toFixed(0)} 格、照片每秒換 ${draws.toFixed(0)} 次（要 ≥${least}）、最長一格 ${long.toFixed(0)}ms`); };
      const cap = await (async () => { const a: number[] = []; let l = await frame(); for (let i = 0; i < 40; i++) { const t = await frame(); a.push(t - l); l = t; } a.sort((x, y) => x - y); return a[20] < 12 ? 120 : 60; })();
      btn(/^調節$/)?.click(); await q.sleep(1000); btn(/曝光/)?.click(); await q.sleep(1200);
      const ex = Array.from(document.querySelectorAll<HTMLInputElement>('input[type=range]')).find(e => e.getClientRects().length), set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      if (ex) { const v0 = +ex.value; ex.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await run('曝光滑桿（對照）', i => { set.call(ex, String(v0 + 30 * Math.sin(i / 20))); ex.dispatchEvent(new Event('input', { bubbles: true })); }, 0); set.call(ex, String(v0)); ex.dispatchEvent(new Event('input', { bubbles: true })); ex.dispatchEvent(new Event('change', { bubbles: true })); ex.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); await q.sleep(900); }
      btn(/曲線/)?.click(); await q.sleep(1500); const svg = document.getElementById('curvesSvg'); if (!svg) throw Error('曲線沒有出現');
      const w = window as any, P = await nativePlugin<any>('NativePreview').catch(() => null), box = () => document.getElementById('curvesSvg')!;
      const ev = (t: string, dx: number, dy: number) => { const b = box().getBoundingClientRect(); box().dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, clientX: b.left + b.width / 2 + dx, clientY: b.top + b.height / 2 + dy })); };
      const grab = async (key: string) => { const el = content(); return !!el && q.heldGrab(key, el.parentElement!, true); };
      const drag = async (name: string, pics = true) => { if (!P?.curvePlay) return; w.__abaiCurveQA = true; ev('mousedown', 0, 0); await q.sleep(400); say(box().dataset.native === '1', `${name}：按下去由原生接手`); if (box().dataset.native !== '1') { ev('mouseup', 0, 0); await q.sleep(600); return; }
        await quiet(true); const s = await P.curvePlay({ seconds: 2 }); await quiet(false); const hz = s.ticks / s.seconds, n = s.draws / s.seconds, key = `curve-${Date.now() % 1e5}`; say(hz >= 110 && s.gapMax < 25, `${name}：曲線每秒 ${hz.toFixed(0)} 格（要 ≥110）、最長一格 ${s.gapMax.toFixed(1)}ms`); say(n >= 100, `${name}：照片每秒換 ${n.toFixed(0)} 次（要 ≥100）；算一次顏色平均 ${(s.bakeSum / s.bakes).toFixed(1)}ms、最久 ${s.bakeMax.toFixed(1)}ms、等畫布最久 ${s.waitMax?.toFixed(1)}ms、平均等 ${(s.waitSum / s.draws).toFixed(1)}ms、顯示卡平均 ${(s.gpuSum / s.gpuN).toFixed(1)}ms 最久 ${s.gpuMax?.toFixed(1)}ms、畫一次最久 ${s.drawMax?.toFixed(1)}ms、間隔分布 8ms×${s.g8 ?? 0}／12ms×${s.g12 ?? 0}／16ms×${s.g16 ?? 0}／25ms×${s.g25 ?? 0}／33ms以上×${s.g33 ?? 0}、最晚才輪到 ${s.lateMax?.toFixed(1)}ms、網頁送來 ${s.applies ?? 0} 次最久 ${(s.applyMax ?? 0).toFixed(1)}ms`);
        await q.sleep(400); if (pics) await grab(`${key}-held`); w.__abaiCurveCube = w.__abaiEditCube = ''; ev('mouseup', 0, -30); await q.sleep(1300); say(!box().dataset.native, `${name}：放手後換回網頁的曲線`);
        const a = atob(w.__abaiCurveCube || ''), b = atob(w.__abaiEditCube || ''); let most = 0, bad = 0; /* 跟上一次停在同一個位置：網頁不必重算、不會再送一次 */ if (b.length) for (let i = 0; i < a.length; i++) { const d = Math.abs(a.charCodeAt(i) - b.charCodeAt(i)); if (d) bad++; most = Math.max(most, d); } if (pics) say(a.length === 143748 && (a.length === b.length || !b.length) && most <= 1, `${name}：原生算的顏色跟網頁正式那一版比：${bad} 個數字不同、最多差 ${most}（色表 ${a.length}／${b.length}）`);
        if (pics && await grab(`${key}-settled`) && !await q.heldDiff(`${name}：按著 vs 放手`, key, lines, true)) ok = false; };
      await drag('第一次拖（不拍照）', false); await drag('第二次拖（不拍照）', false); await drag('第三次拖（不拍照）', false); await drag('拖曲線'); await drag('拍過照再拖', false);
      if (P?.curvePlay) { /* 換手那一下看不出來：網頁畫的跟原生畫的曲線、圓點比 */ const key = `curveLook-${Date.now() % 1e5}`, el = box().parentElement!; w.__abaiCurveQA = 'off'; ev('mousedown', 0, -30); await q.sleep(900); const a = await q.heldGrab(`${key}-held`, el, true); ev('mouseup', 0, -30); await q.sleep(900); w.__abaiCurveQA = true; ev('mousedown', 0, -30); await q.sleep(900); const on = box().dataset.native === '1', b = await q.heldGrab(`${key}-settled`, el, true); ev('mouseup', 0, -30); await q.sleep(900); if (a && b && !await q.heldDiff(`曲線和圓點：網頁畫的 vs 原生畫的${on ? '' : '（原生沒接）'}`, key, lines, true)) ok = false; }
      for (let i = 0; i < 6; i++) { ev('mousedown', 0, -30); await q.sleep(i % 2 ? 20 : 120); ev('mouseup', 0, -30); await q.sleep(i % 2 ? 500 : 420); } await q.sleep(900); say(!box().dataset.native, '連點 6 下：沒有卡在原生');
      btn(/^濾鏡$/)?.click(); await q.sleep(1200); { const card = Array.from(document.querySelectorAll<HTMLElement>('button')).filter(b => b.getClientRects().length && /^F\d+$/.test((b.textContent || '').trim()))[2]; card?.click(); await q.sleep(2500); say(!!card, `套了濾鏡 ${card?.textContent?.trim() ?? '（找不到）'}`); } btn(/^調節$/)?.click(); await q.sleep(900); btn(/曲線/)?.click(); await q.sleep(1800); await drag('套了濾鏡再拖曲線'); await q.sleep(4000); await drag('套了濾鏡、等 4 秒再拖'); w.__abaiCurveQA = false;
      btn(/^特效$/)?.click(); await q.sleep(1200); btn(/柔光/)?.click(); await q.sleep(2500); btn(/^調節$/)?.click(); await q.sleep(900); btn(/曲線/)?.click(); await q.sleep(1500);
      { let n = 0, last = 0, long = 0; const b = svg.isConnected ? svg.getBoundingClientRect() : document.getElementById('curvesSvg')!.getBoundingClientRect(), s2 = document.getElementById('curvesSvg')!, x = b.left + b.width / 2, y = b.top + b.height / 2 - 30, ev = (t: string, px: number, py: number) => s2.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, clientX: px, clientY: py })); ev('mousedown', x, y); await q.sleep(150); const cost = (window as any).__globalCompStats?.editorRender as number[] | undefined, c0 = cost?.length ?? 0; const t0 = performance.now(); while (performance.now() - t0 < 2000) { const t = await frame(); if (last) { n++; long = Math.max(long, t - last); } last = t; ev('mousemove', x + 14 * Math.sin(n / 25), y - 30 * Math.sin(n / 18)); } ev('mouseup', x, y); say(n / 2 >= 55, `開著柔光時拖曲線（網頁畫）：每秒 ${(n / 2).toFixed(0)} 格（要 ≥55）、最長一格 ${long.toFixed(0)}ms；網頁畫一次 ${((): string => { const c = (cost ?? []).slice(c0); return c.length ? `平均 ${(c.reduce((a, b) => a + b, 0) / c.length).toFixed(1)}ms、最久 ${Math.max(...c).toFixed(1)}ms、${c.length} 次` : '沒有紀錄'; })()}`); }
    } catch (e: any) { ok = false; lines.push(`✗ 出錯：${String(e?.message ?? e)}`); } finally { (window as any).__abaiCurveQA = false; await q.backHome(); }
    return { ok, detail: lines.join('；') };
  };
  /** 12/31 使用者：相簿去背檔太多時，打開不支援去背的功能，照片一直卡住出不來。用假的相簿（前 450 張都是去背圖） */
  const gallery = async (): Promise<Out> => {
    const lines: string[] = []; let ok = true; const say = (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); }, w = window as any;
    const G = await import('./nativeGallery'), old = G.cachedFirstPage('images'); let path = '';
    try { const c = document.createElement('canvas'); c.width = c.height = 64; c.getContext('2d')!.fillRect(0, 0, 64, 64); const blob = await new Promise<Blob>(r => c.toBlob(b => r(b!), 'image/jpeg')); path = await (await import('./nativeImage')).blobToNativeFile(blob, 'jpg'); } catch { /* 電腦上沒有原生 */ }
    const scene = async (name: string, clear: number, total: number, cached: number, within: number) => {
      const items = Array.from({ length: total }, (_, i) => ({ id: `qa-${name}-${i}`, w: 100, h: 100, video: false, duration: 0, maybeAlpha: true })); let asked = 0, before = -1, turn: Promise<unknown> = Promise.resolve();
      w.__abaiQAGallery = { access: async () => ({ status: 'authorized' }), request: async () => ({ status: 'authorized' }), albums: async () => ({ albums: [] }), assets: async (o: any) => { await q.sleep(20); return { total, items: items.slice(o.offset, o.offset + Math.max(o.limit, cached && !o.offset ? cached : 0)) }; },
        alphaFlags: (o: any) => { asked += o.ids.length; const p = turn.then(() => q.sleep(o.ids.length * 4)).then(() => ({ flags: Object.fromEntries(o.ids.map((id: string) => [id, +id.split('-').pop()! < clear])) })); turn = p; return p; }, thumbs: async (o: any) => ({ items: path ? o.ids.map((id: string) => ({ id, path })) : [] }), rawIds: async () => ({ raw: [] }), export: async () => ({ items: [] }), manageLimited: async () => {}, openSettings: async () => {}, addListener: async () => ({ remove: async () => {} }) };
      if (cached) G.rememberFirstPage('images', { total, items: items.slice(0, cached) }); const t0 = performance.now(), job = G.openGallery({ limit: 1, filter: 'images', noAlpha: true }), cells = () => document.querySelectorAll('[data-abai-gallery] [data-asset]').length; let first = 0;
      while (performance.now() - t0 < within) { await q.sleep(30); if (cells()) { first = performance.now() - t0; before = asked; break; } } const box = document.querySelector<HTMLElement>('[data-abai-gallery]'); await q.sleep(2500); const got = cells();
      say(first > 0 && got >= Math.min(18, total - clear), `${name}：${first ? `${(first / 1000).toFixed(1)} 秒出現第一張` : '一直沒有出現'}（要 <${within / 1000} 秒）、停一下後有 ${got} 張；第一張出現前查了 ${before} 張`); if (clear === 0) say(before <= 60, `${name}：前面的先查先出現，不用等整頁查完`);
      const x = Array.from(box?.querySelectorAll('button') ?? []).find(b => /取消|關閉|返回/.test(b.getAttribute('aria-label') || b.textContent || '')); x?.click(); await Promise.race([job, q.sleep(4000)]); await q.sleep(600); say(!document.querySelector('[data-abai-gallery]'), `${name}：關得掉`); };
    try { await scene('都是一般PNG', 0, 600, 0, 900); await scene('前450張是去背圖', 450, 600, 0, 5000); await scene('上次留下的第一頁全是去背圖', 150, 300, 150, 4000); } catch (e: any) { ok = false; lines.push(`✗ 出錯：${String(e?.message ?? e)}`); } finally { delete w.__abaiQAGallery; if (old) G.rememberFirstPage('images', old); else G.rememberFirstPage('images', { total: -1, items: [] }); }
    return { ok, detail: lines.join('；') };
  };
  /** 12/31 使用者：去背圖的濾鏡、特效縮圖透出上一張照片 */
  const ghost = async (): Promise<Out> => {
    const [{ createRoot }, { createElement }, { CardSourceThumb }] = await Promise.all([import('react-dom/client'), import('react'), import('../components/GridLayoutTool')]);
    const pic = async (clear: boolean) => { const c = document.createElement('canvas'); c.width = 300; c.height = 360; const g = c.getContext('2d')!; g.fillStyle = clear ? '#fff' : '#d02020'; if (clear) g.fillRect(120, 0, 60, 360); else g.fillRect(0, 0, 300, 360); return URL.createObjectURL(await new Promise<Blob>(r => c.toBlob(b => r(b!), 'image/png'))); };
    const a = await pic(false), b = await pic(true), host = document.createElement('div'); host.style.cssText = 'position:fixed;left:0;top:0;width:64px;height:76px;opacity:.01'; document.body.appendChild(host); const root = createRoot(host);
    const corner = () => { const c = host.querySelector('canvas'); if (!c) return -1; return c.getContext('2d')!.getImageData(6, 20, 1, 1).data[3]; }, mid = () => { const c = host.querySelector('canvas')!; return c.getContext('2d')!.getImageData(c.width >> 1, 20, 1, 1).data[3]; };
    try { root.render(createElement(CardSourceThumb, { src: a })); await q.sleep(900); const x = corner(); root.render(createElement(CardSourceThumb, { src: b })); await q.sleep(900); const y = corner(), m = mid(); root.render(createElement(CardSourceThumb, { src: a })); await q.sleep(300); root.render(createElement(CardSourceThumb, { src: b })); await q.sleep(300); const z = corner(); const good = x === 255 && y === 0 && z === 0 && m === 255;
      return { ok: good, detail: `${good ? '✓' : '✗'} 一般照片換成去背圖：透明的地方是空的（換之前 ${x}、換之後 ${y}、再換一次 ${z}，要 255、0、0；圖案本身 ${m}）` }; } finally { root.unmount(); host.remove(); URL.revokeObjectURL(a); URL.revokeObjectURL(b); }
  };
  const composeBlack = async (): Promise<Out> => {
    const lines: string[] = []; let ok = true; const say = (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); }, S = await screenLook();
    const see = (name: string, go: () => void) => composeSeen(S, say, q.sleep, name, go);
    const tap = (re: RegExp) => Array.from(document.querySelectorAll<HTMLElement>('button')).find(b => re.test((b.textContent || '').trim()) && b.getClientRects().length)?.click();
    const leave = async () => { document.querySelector<HTMLElement>('[data-compose-head] button')?.click(); await q.sleep(1200); };
    try { const f = await q.photos(2); f[0] = await textured(f[0]); (window as any).__abaiQAFiles = () => f.slice(0, 1); q.enter('edit'); await q.settle(); await q.sleep(2500); const W = window as any;
      for (let i = 0; i < 3; i++) { await see(`編輯第 ${i + 1} 次進構圖`, () => tap(/^構圖$/)); await leave(); }
      tap(/^構圖$/); await q.sleep(900); W.__abaiEditQA?.changeDraftGeo?.({ ...W.__abaiEditQA.draftGeo(), quarter: 1 }); await q.sleep(600); Array.from(document.querySelectorAll<HTMLElement>('[data-compose-head] button')).pop()?.click(); await q.sleep(2000); await see('編輯：已經轉過 90 度再進構圖', () => tap(/^構圖$/)); await leave();
      document.querySelector<HTMLButtonElement>('[data-edit-tab="beauty"]')?.click(); await q.sleep(3000); await see('編輯：從人像進構圖', () => tap(/^構圖$/)); await leave(); await q.backHome();
      for (const kind of STATES) { const one = await stateFile(q, kind); (window as any).__abaiQAFiles = () => one; q.enter('edit'); await q.settle(); await q.sleep(3000); await dress(q, kind); for (let i = 0; i < 2; i++) { await see(`編輯（${kind}）第 ${i + 1} 次進構圖`, () => tap(/^構圖$/)); await leave(); } await q.backHome(); }
      /* 剛匯入、照片還沒畫好就點構圖 */
      for (let i = 0; i < 3; i++) { const one = await stateFile(q, '直的照片'); (window as any).__abaiQAFiles = () => one; q.enter('edit'); const btn = () => Array.from(document.querySelectorAll<HTMLElement>('[data-edit-tab="compose"]')).find(b => b.getClientRects().length); for (let w = 0; w < 400 && !btn(); w++) await frame(); await q.sleep(i * 250); await see(`編輯（匯入後 ${i * 250}ms 就點）進構圖`, () => btn()?.click()); await leave(); await q.backHome(); }
      { const why = (window as any).__abaiComposeSaves as string[] | undefined; lines.push(`（保護機制救回 ${why?.length ?? 0} 次${why?.length ? `：${[...new Set(why)].join('、')}` : ''}）`); }
      (window as any).__abaiQAFiles = () => f; q.enter('collage'); await q.settle(); await q.sleep(3500); const open = (window as any).__abaiCollageOpenCompose; if (!open) say(false, '創意拼圖：找不到測試入口'); else for (let i = 0; i < 3; i++) { await see(`創意拼圖第 ${i + 1} 次進構圖`, () => open('region-photo-0')); await leave(); } await q.backHome();
    } catch (e: any) { ok = false; lines.push(`✗ 出錯：${String(e?.message ?? e)}`); } finally { await q.backHome(); }
    /* 每進一次構圖以前會留一張 5.6MB 的底圖，連進 20 幾次就 145MB，網頁程序會被系統關掉 */
    { await q.sleep(1500); const list = (((window as any).__qaCanvases?.() ?? []) as string[]).map(x => parseFloat(x.split(' ')[1]) || 0), mb = list.reduce((a, b) => a + b, 0); say(mb < 40, `進出構圖 ${STATES.length * 2 + 11} 次後回主頁，留著的畫布共 ${mb.toFixed(0)}MB、${list.length} 張（要小於 40MB）`); }
    return { ok, detail: lines.join('；') };
  };
  const studioFlash = async (): Promise<Out> => {
    const lines: string[] = []; let ok = true; const say = (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); }, S = await screenLook();
    try { for (const kind of ['一般', ...STATES.filter(k => k !== '放大過')]) { const f = await stateFile(q, kind); (window as any).__abaiQAFiles = () => f; q.enter('edit'); await q.settle(); await q.sleep(4000); await dress(q, kind);
      const box = content()?.parentElement?.getBoundingClientRect(); if (!box) throw Error('找不到預覽'); const el = { getBoundingClientRect: () => box } as Element;
      for (const [tab, name] of [['beauty', '濾鏡→人像'], ['filter', '人像→濾鏡'], ['match', '濾鏡→仿色'], ['filter', '仿色→濾鏡'], ['beauty', '濾鏡→人像（第二次）'], ['match', '人像→仿色'], ['beauty', '仿色→人像'], ['adjust', '人像→調節'], ['match', '調節→仿色']] as const) {
        const was = await S.look(el); if (!was) break; let bare = 0, late = 0; if (tab === 'beauty' || tab === 'match') { const b0 = performance.now(), look = () => { const p = document.querySelector<HTMLElement>(`[data-studio-host="${tab}"] :is([data-beauty-controls], .color-match-panel)`); if (!p || getComputedStyle(p).visibility !== 'visible') { bare++; late = performance.now() - b0; } if (performance.now() - b0 < 900) requestAnimationFrame(look); }; setTimeout(() => requestAnimationFrame(look), 0); } const t0 = performance.now(), row: string[] = [], got: { t: number; s: string; light: number; dark: number }[] = []; let hidden = ''; document.querySelector<HTMLButtonElement>(`[data-edit-tab="${tab}"]`)?.click();
        while (performance.now() - t0 < 2200) { const o = await S.look(el); if (o) got.push(o); if (!hidden && document.querySelector('[data-abai-punch-under],[data-abai-punch-hide]')) hidden = `${(performance.now() - t0).toFixed(0)}ms 有東西被藏`; await q.sleep(12); }
        const end = got[got.length - 1].s; let worst = 0, at = 0; for (const o of got) { const d = Math.min(S.apart(o.s, end), S.apart(o.s, was.s)); if (d > worst) { worst = d; at = o.t - t0; } if (d > 1 && row.length < 8) row.push(`${(o.t - t0).toFixed(0)}ms 差${d.toFixed(1)}亮${o.light.toFixed(0)}`); }
        say(bare <= 1, `${kind}・${name}：下方工具列一直都在（不見 ${bare} 格${bare ? `，最晚 ${late.toFixed(0)}ms` : ''}）`); say(worst < 2.5, `${kind}・${name}：中間沒有閃（看了 ${got.length} 格，最不像的一格差 ${worst.toFixed(1)}，在 ${at.toFixed(0)}ms；切換前後差 ${S.apart(was.s, end).toFixed(1)}${hidden ? `；${hidden}` : ''}${row.length ? `；${row.join('、')}` : ''}）`); if (kind === '濾鏡＋曝光' || kind === '柔光') say(S.apart(was.s, end) < 2.5, `${kind}・${name}：濾鏡和特效都在，換頁前後照片一樣（差 ${S.apart(was.s, end).toFixed(1)}）`); await q.sleep(500); }
      await q.backHome(); }
    } catch (e: any) { ok = false; lines.push(`✗ 出錯：${String(e?.message ?? e)}`); } finally { await q.backHome(); }
    return { ok, detail: lines.join('；') };
  };
  /** 12/31 使用者：動畫頁選中只亮字和框、點陣文字的玻璃與對齊、主頁美顏的液化與滑桿欄位 */
  const partN = async (): Promise<Out> => {
    const lines: string[] = []; let ok = true; const say = (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); }, load = async (tool: string) => { const f = await stateFile(q, '直的照片'); (window as any).__abaiQAFiles = () => f; q.enter(tool); if (tool === 'dot') await q.sleep(9000); else await q.settle(); await q.sleep(2500); };
    try { await load('collage'); await motionLook(say, q.sleep); await q.backHome(); await load('dot'); await stripLook(say, q.sleep, 'dot-kinds', '點陣文字', true); await dotRow(say, q.sleep); await q.backHome(); await overGone(say, q.sleep, 'dot-kinds', '點陣文字'); await load('beauty'); await beautyPanel(say, q.sleep); }
    catch (e: any) { ok = false; lines.push(`✗ 出錯：${String(e?.message ?? e)}`); } finally { await q.backHome(); }
    return { ok, detail: lines.join('；') };
  };
  /** 12/31 使用者：套了濾鏡再進人像、仿色要帶著濾鏡。這裡量：動作時跟得上、放手後不變、交回去不會套兩次、前後對比照舊 */
  const studioLook = async (): Promise<Out> => {
    const lines: string[] = []; let ok = true; const say = (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); }, S = await screenLook(), G = (await import('./studioLookGl')).StudioLookGl, cost = () => { const c = G.stat, t = `上傳平均 ${(c.put / c.n).toFixed(1)}ms（${c.kind}、${c.size}）、複製 ${(c.copy / c.n).toFixed(1)}ms、畫了 ${c.n} 次`; G.stat = { put: 0, copy: 0, n: 0, kind: '', size: '' }; return t; }, tab = async (t: string) => { document.querySelector<HTMLElement>(`[data-edit-tab="${t}"]`)?.click(); await q.sleep(2600); };
    try { for (const kind of ['沒套東西', '濾鏡＋曝光', '柔光']) { const f = await stateFile(q, kind); (window as any).__abaiQAFiles = () => f; q.enter('edit'); await q.settle(); await q.sleep(4000); await dress(q, kind);
      const box = content()!.parentElement!.getBoundingClientRect(), el = { getBoundingClientRect: () => box } as Element, frame = () => new Promise<number>(r => requestAnimationFrame(r)), layer = (h: string) => document.querySelector<HTMLCanvasElement>(`[data-studio-host="${h}"] canvas[data-studio-look]`)!, on = (h: string) => { const c = layer(h); return !!c && c.width > 1 && getComputedStyle(c).visibility === 'visible'; };
      const pre = (await S.look(el))!, nick = kind === '柔光' ? 'soft' : 'film'; await keepShot(`look-${nick}-pre`, box);
      if (kind === '沒套東西') { await makeMatch(q); const c = document.querySelector<HTMLCanvasElement>('[data-studio-host="match"] canvas[data-studio-look]')!; say(c.width <= 1 || getComputedStyle(c).visibility !== 'visible' || c.width === 300, `沒套東西：多的那一層不出現`);
        const e = Array.from(document.querySelectorAll<HTMLInputElement>('[data-studio-host="match"] input[type=range]')).find(x => x.getClientRects().length)!, set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!; await quiet(true); let n = 0; const t0 = performance.now(); while (performance.now() - t0 < 1500) { await frame(); n++; set.call(e, String(75 + Math.round(60 * Math.sin(n / 15)))); e.dispatchEvent(new Event('input', { bubbles: true })); } await quiet(false); set.call(e, '90'); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); await q.sleep(1800); const a = (await S.look(el))!; await tab('filter'); await q.sleep(1500); const b = (await S.look(el))!;
        say(n / 1.5 >= 50, `沒套東西・仿色滑桿：每秒 ${(n / 1.5).toFixed(0)} 格（顯示卡：${(window as any).__abaiMatchGlWhy || '正常'}）`); say(S.apart(a.s, b.s) < 2.5, `沒套東西・仿色做完回濾鏡（差 ${S.apart(a.s, b.s).toFixed(1)}）`); await q.backHome(); continue; }
      await tab('beauty'); { const e = (await S.look(el))!; await keepShot(`look-${nick}-in`, box); say(S.apart(pre.s, e.s) < 2.5, `${kind}・進人像前後照片一樣（差 ${S.apart(pre.s, e.s).toFixed(1)}）`); } say(on('beauty'), `${kind}・人像：帶著濾鏡的那一層在`);
      Array.from(document.querySelectorAll<HTMLElement>('[data-studio-host="beauty"] [data-beauty-toolbar] button')).find(b => /液化/.test(b.textContent || ''))?.click(); await q.sleep(700);
      { const cv = document.querySelector<HTMLCanvasElement>('[data-studio-host="beauty"] canvas.beauty-paint:not([data-studio-look])')!, r = cv.getBoundingClientRect(), a = (await S.look(el))!, x = r.left + r.width * .5, y = r.top + r.height * .45, ev = (t: string, dx: number) => cv.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x + dx, clientY: y, button: 0, buttons: 1 }));
        cost(); await quiet(true); ev('pointerdown', 0); let n = 0, last = 0, long = 0; const t0 = performance.now(); while (performance.now() - t0 < 1500) { const t = await frame(); if (last) { n++; long = Math.max(long, t - last); } last = t; ev('pointermove', 40 * Math.sin(n / 30)); } await quiet(false); const held = (await S.look(el))!; ev('pointerup', 0); await q.sleep(1800); const end = (await S.look(el))!;
        say(n / 1.5 >= 50, `${kind}・人像推臉：每秒 ${(n / 1.5).toFixed(0)} 格（要 ≥50）、最長一格 ${long.toFixed(0)}ms；${cost()}`); say(S.apart(held.s, end.s) < 2, `${kind}・人像按著 vs 放手：差 ${S.apart(held.s, end.s).toFixed(1)}`); void a; }
      { const now = (await S.look(el))!, b = document.querySelector<HTMLElement>('[data-studio-host="beauty"] [title="按住看原圖"]')!; b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 8 })); await q.sleep(600); const orig = (await S.look(el))!, off = !on('beauty'); await keepShot(`look-${nick}-orig`, box); b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 8 })); await q.sleep(900); const back = (await S.look(el))!; say(off && S.apart(orig.s, now.s) > 2 && S.apart(back.s, now.s) < 1, `${kind}・前後對比：按住是原圖（差 ${S.apart(orig.s, now.s).toFixed(1)}）、放開回到帶濾鏡的（差 ${S.apart(back.s, now.s).toFixed(1)}）`); }
      { const now = (await S.look(el))!; await keepShot(`look-${kind === '柔光' ? 'soft' : 'film'}-a`, box); await tab('filter'); await q.sleep(1500); const e = (await S.look(el))!; await keepShot(`look-${kind === '柔光' ? 'soft' : 'film'}-b`, box); say(S.apart(now.s, e.s) < 2.5, `${kind}・人像做完回濾鏡：沒有套兩次、也沒有少套（差 ${S.apart(now.s, e.s).toFixed(1)}）`); say(!on('beauty') && layer('beauty').width <= 1, `${kind}・離開後那一層的記憶體還回去了`); }
      await makeMatch(q); say(on('match'), `${kind}・仿色：帶著濾鏡的那一層在`);
      { const e = Array.from(document.querySelectorAll<HTMLInputElement>('[data-studio-host="match"] input[type=range]')).find(x => x.getClientRects().length)!, set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!; cost(); await quiet(true); let n = 0, last = 0, long = 0; const t0 = performance.now(); e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); while (performance.now() - t0 < 1500) { const t = await frame(); if (last) { n++; long = Math.max(long, t - last); } last = t; set.call(e, String(75 + Math.round(60 * Math.sin(n / 15)))); e.dispatchEvent(new Event('input', { bubbles: true })); } await quiet(false); set.call(e, '90'); e.dispatchEvent(new Event('input', { bubbles: true })); await q.sleep(250); const held = (await S.look(el))!; e.dispatchEvent(new Event('change', { bubbles: true })); e.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); await q.sleep(1800); const end = (await S.look(el))!;
        say(n / 1.5 >= 50, `${kind}・仿色滑桿：每秒 ${(n / 1.5).toFixed(0)} 格（要 ≥50）、最長一格 ${long.toFixed(0)}ms；${cost()}；顯示卡：${(window as any).__abaiMatchGlWhy || '正常'}`); say(S.apart(held.s, end.s) < 2, `${kind}・仿色按著 vs 放手：差 ${S.apart(held.s, end.s).toFixed(1)}`); await keepShot(`look-${nick}-ma`, box); await tab('filter'); await q.sleep(1500); const f2 = (await S.look(el))!; await keepShot(`look-${nick}-mb`, box); say(S.apart(end.s, f2.s) < 2.5, `${kind}・仿色做完回濾鏡：畫面一樣（差 ${S.apart(end.s, f2.s).toFixed(1)}）`); }
      await q.backHome(); }
    } catch (e: any) { ok = false; lines.push(`✗ 出錯：${String(e?.message ?? e)}`); } finally { await q.backHome(); }
    return { ok, detail: lines.join('；') };
  };
  /** 使用者：進編輯的仿色，照片比例會變怪。各種比例、有沒有套濾鏡，從點下去到選好參考圖，每一格都量「看得到的那張」的長寬比 */
  const matchRatio = async (): Promise<Out> => {
    const lines: string[] = []; let ok = true; const say = (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); };
    const shown = () => Array.from(document.querySelectorAll<HTMLCanvasElement>('[data-studio-host="match"] [data-color-match-zoom] canvas, [data-studio-host="beauty"] [data-zoom-content] canvas')).filter(c => { const r = c.getBoundingClientRect(), s = getComputedStyle(c), h = getComputedStyle(c.closest('[data-studio-host]')!); return r.width > 2 && r.height > 2 && c.width > 2 && s.visibility === 'visible' && s.opacity !== '0' && h.visibility === 'visible' && h.opacity !== '0'; });
    try { for (const [w, h, film] of [[3000, 3000, true], [3024, 4032, true], [2160, 3840, true], [3840, 2160, true], [4200, 1400, true], [1400, 4200, true], [3024, 4032, false], [3840, 2160, false]] as const) {
      const f = await q.photos(1, { w, h }), name = `${w}×${h}${film ? '＋濾鏡' : ''}`; (window as any).__abaiQAFiles = () => f; q.enter('edit'); await q.settle(); await q.sleep(2500); if (film) await dress(q, '濾鏡＋曝光');
      for (const page of ['match', 'beauty'] as const) {
        let on = true, worst = 0, at = 0, who = '', n = 0; const t0 = performance.now(), want = w / h;
        const watch = (async () => { while (on) { await new Promise(r => requestAnimationFrame(r)); for (const c of shown()) { n++; const r = c.getBoundingClientRect(), box = r.width / r.height, px = c.width / c.height, real = getComputedStyle(c).objectFit === 'contain' ? px : box, d = Math.abs(real / want - 1); if (d > worst) { worst = d; at = performance.now() - t0; who = `${c.hasAttribute('data-studio-look') ? '帶濾鏡的那張' : '工具的照片'} ${r.width.toFixed(0)}×${r.height.toFixed(0)}`; } } } })();
        if (page === 'match') await makeMatch(q); else { document.querySelector<HTMLElement>('[data-edit-tab="beauty"]')?.click(); await q.sleep(3000); }
        await q.sleep(1200); on = false; await watch; if (worst > .01 && page === 'match') { const s = document.querySelector('[data-studio-host="match"] [data-color-match-stage]')?.getBoundingClientRect(); if (s) await keepShot(`ratio-${w}x${h}`, s); }
        if (n <= 20) { const host = document.querySelector<HTMLElement>(`[data-studio-host="${page}"]`), hs = host && getComputedStyle(host), cs = Array.from(host?.querySelectorAll('canvas') ?? []).map(c => { const r = c.getBoundingClientRect(), t = getComputedStyle(c); return `${c.width}×${c.height}→${r.width.toFixed(0)}×${r.height.toFixed(0)} ${t.visibility}/${t.opacity}${c.closest('[data-zoom-content]') ? '＊' : ''}`; }); lines.push(`（${page} 看不到照片時：頁 ${hs ? `${hs.visibility}/${hs.opacity}/${hs.display}` : '沒有'}；畫布 ${cs.join('、')}；狀態 ${JSON.stringify((window as any).__abaiStudioWait ?? {}, (_k, v) => typeof v === 'string' ? v.slice(0, 7) + '…' + v.slice(-14) : v)}）`.replace(/；/g, '，')); await keepShot(`ratio-empty-${page}`, { left: 0, top: 0, width: innerWidth, height: innerHeight }); }
        say(n > 20 && worst < .01, `${name}・${page === 'match' ? '仿色' : '人像'}：比例最多差 ${(worst * 100).toFixed(1)}%${worst > .01 ? `（${who}，在 ${at.toFixed(0)}ms）` : ''}，看了 ${n} 次`);
      } await q.backHome(); } lines.push(`（擋下舊照片晚到的通知 ${(window as any).__abaiStudioLate ?? 0} 次）`); }
    catch (e: any) { ok = false; lines.push(`✗ 出錯：${String(e?.message ?? e)}`); } finally { await q.backHome(); }
    return { ok, detail: lines.join('；') };
  };
  /* 1/1 使用者：仿色參考圖的選中框缺一塊、構圖比例按鈕的白框上下粗細不同。量：框有沒有被裁掉、四邊對不對得到整數像素；各留一張圖 */
  const frameLook = async (): Promise<Out> => {
    const live0 = (s: string) => Array.from(document.querySelectorAll<HTMLElement>(s));
    const lines: string[] = []; let ok = true; const say = (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); };
    const tap = (re: RegExp) => Array.from(document.querySelectorAll<HTMLElement>('button')).find(b => re.test((b.textContent || '').trim()) && b.getClientRects().length)?.click();
    try { const f = await stateFile(q, '直的照片'), ref = await q.photos(2, { w: 1200, h: 1600 }); (window as any).__abaiQAFiles = () => f; q.enter('edit'); await q.settle(); await q.sleep(3000);
    tap(/^構圖$/); await q.sleep(1200);
    for (const label of ['自由', '1:1', '原始']) { tap(new RegExp(`^${label}$`)); await q.sleep(700); const moving = live0('[data-compose-controls] [data-compose-chip]').flatMap(e => e.getAnimations({ subtree: true })); if (moving.length) { lines.push(`（換色的漸變還有 ${moving.length} 個沒跑完，直接跳到終點）`); moving.forEach(m => m.finish()); } ratioLook(say, `編輯（${label}）`); const r = document.querySelector('[data-compose-controls]')?.getBoundingClientRect(); if (r) await keepShot(`ratio-${label.replace(':', '')}`, { left: 0, top: r.top, width: innerWidth, height: r.height }); }
    document.querySelector<HTMLElement>('[data-compose-head] button')?.click(); await q.sleep(900);
    document.querySelector<HTMLButtonElement>('[data-edit-tab="match"]')?.click(); await q.sleep(3000); (window as any).__abaiQAFiles = () => ref.slice(1);
    const live = (s: string) => Array.from(document.querySelectorAll<HTMLElement>(s)).filter(e => e.getClientRects().length); live('[data-cm-pickref]')[0]?.click();
    let on: HTMLElement | undefined; for (let i = 0; i < 150 && !(on = live('[data-cm-ref][aria-pressed="true"]')[0]); i++) await q.sleep(100); await q.sleep(2500);
    const wrap = on?.parentElement, ring = wrap && getComputedStyle(wrap, '::after'), a = wrap?.getBoundingClientRect(), row = on?.closest('[data-cm-refs]')?.getBoundingClientRect(), cut = (() => { for (let e: HTMLElement | null | undefined = wrap; e && !e.hasAttribute('data-cm-refs'); e = e.parentElement) { const c = getComputedStyle(e); if (c.clipPath !== 'none' || c.overflow !== 'visible') return true; } return false; })();
    say(!!ring && /svg/.test(ring.backgroundImage) && Math.abs(parseFloat(ring.width) - 68) < .1 && Math.abs(parseFloat(ring.height) - 80) < .1 && !cut, `仿色參考圖：選中框完整（${ring ? `${ring.width}×${ring.height}` : '沒有框'}${cut ? '、被外層裁掉' : '、沒有被裁'}）`);
    say(!!a && !!row && a.top - 2 >= row.top && a.bottom + 2 <= row.bottom && a.left - 2 >= row.left, '仿色參考圖：框的四邊都在這一排的範圍裡');
    if (row) await keepShot('ref-ring', { left: 0, top: row.top, width: innerWidth, height: row.height });
    } catch (e: any) { ok = false; lines.push(`✗ 出錯：${String(e?.message ?? e)}`); } finally { await q.backHome(); }
    return { ok, detail: lines.join('；') };
  };
  /* 1/2 使用者：「選中框還是怪怪的，尤其下邊」「動畫頁按鈕的選中框也很奇怪」「不要用猜的，用看的」：每一頁的白框都直接量螢幕像素 */
  const ringLook = async (): Promise<Out> => {
    const { ringPage } = await import('./nativeQARings'), lines: string[] = []; let ok = true; const say = (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); }, note = (t: string) => void lines.push(t);
    const live = (s: string) => Array.from(document.querySelectorAll<HTMLElement>(s)).filter(e => e.getClientRects().length), tap = (re: RegExp) => live('button').find(b => re.test((b.textContent || '').trim()))?.click(), g = window as any;
    const part = async (name: string, f: () => Promise<void>) => { try { await f(); } catch (e: any) { say(false, `${name} 出錯：${String(e?.message ?? e)}`); } finally { await q.backHome(); } };
    await part('編輯', async () => {
      const f = await q.photos(1, { w: 1200, h: 1600 }); g.__abaiQAFiles = () => f; q.enter('edit'); await q.settle(); await q.sleep(3000);
      for (const t of live('[data-edit-tab]').map(e => e.dataset.editTab!).filter(t => !['compose', 'match', 'beauty'].includes(t))) { document.querySelector<HTMLElement>(`[data-edit-tab="${t}"]`)?.click(); await q.sleep(1600); if (['filter', 'filters', 'effect', 'effects', 'fx', 'template'].includes(t)) { live('.look-card')[2]?.closest('button')?.click(); await q.sleep(1200); } await ringPage(say, note, `編輯・${t}`, `edit-${t}`, 4); }
      tap(/^構圖$/); await q.sleep(1300); for (const a of ['自由', '原始', '1:1', '4:5', '9:16', '16:9']) { const b = live('[data-compose-chip]').find(e => e.textContent?.trim() === a); if (!b) continue; b.click(); await q.sleep(600); await ringPage(say, note, '構圖', `compose-${a.replace(':', '')}`, 2); }
      document.querySelector<HTMLElement>('[data-compose-head] button')?.click(); await q.sleep(900);
      document.querySelector<HTMLElement>('[data-edit-tab="beauty"]')?.click(); await q.sleep(3000); await ringPage(say, note, '人像', 'beauty', 4);
      tap(/^修容$/); await q.sleep(900); for (const i of [1, 4]) { const c = live('[data-beauty-swatches] button')[i]; if (!c) continue; c.click(); await q.sleep(500); await ringPage(say, note, '人像色塊', `swatch-${i}`, 2); }
    });
    await part('創意拼圖', async () => {
      const f = await q.photos(3); g.__abaiQAFiles = () => f; q.enter('collage'); await q.settle(); await q.sleep(3000); g.__abaiCollageAddText?.(); await q.sleep(700); g.__abaiCollageHeavy?.symbol('✿', 0); await q.sleep(900);
      for (const t of ['setting', 'shape', 'add', 'objedit', 'motion']) { document.querySelector<HTMLElement>(`[data-creative-tab="${t}"]`)?.click(); await q.sleep(1500); await ringPage(say, note, `創意・${t}`, `creative-${t}`, 8);
        if (t === 'motion') for (const i of [1, 2]) { const c = live('[data-chip]'); if (!c[i]) break; c[i].click(); await q.sleep(900); await ringPage(say, note, `創意・動畫第 ${i + 1} 個`, `creative-motion${i}`, 6); } }
    });
    await part('跨頁拼圖', async () => {
      const f = await q.photos(3); g.__abaiQAFiles = () => f; q.enter('layout'); await q.settle(); await q.sleep(2500); const api = () => g.__abaiLayoutQA; api()?.addText?.(); await q.sleep(500); api()?.addSymbol?.('✿'); await q.sleep(600);
      for (const t of ['layout', 'materials', 'background', 'ratio', 'motion']) { api()?.deselect?.(); await q.sleep(300); document.querySelector<HTMLElement>(`[data-cross-ui="${t}"]`)?.click(); await q.sleep(1600); await ringPage(say, note, `跨頁・${t}`, `cross-${t}`, 8); document.querySelector<HTMLElement>('.cross-sheet-close')?.click(); await q.sleep(900); }
    });
    for (const [tool, name] of [['dot', '點陣文字'], ['art', '藝術效果']] as const) await part(name, async () => { const f = await q.photos(1, { w: 1200, h: 1600 }); g.__abaiQAFiles = () => f; q.enter(tool); await q.sleep(tool === 'dot' ? 9000 : 5000); await ringPage(say, note, name, `tool-${tool}`, 8); });
    return { ok, detail: lines.join('；') };
  };
  /* 1/2 使用者同意：「自動」存最高品質 HEIC、有透明的才存 PNG。量格式、大小、尺寸、跟原圖差多少 */
  const autoFormat = async (): Promise<Out> => {
    const lines: string[] = []; let ok = true; const say = (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); };
    try {
      const { finishPictures, releasePictures } = await import('./pictureOutput'), { nativePathOf } = await import('./nativeBridge'), { Capacitor } = await import('@capacitor/core'), src = (await q.photos(1, { w: 2400, h: 3200 }))[0], bmp = await createImageBitmap(src);
      const px = (im: CanvasImageSource) => { const c = document.createElement('canvas'); c.width = 600; c.height = 800; const g = c.getContext('2d')!; g.drawImage(im, 0, 0, 2400, 3200, 0, 0, 2400, 3200); const d = g.getImageData(0, 0, 600, 800).data; c.width = c.height = 0; return d; };
      for (const clear of [false, true]) {
        const c = document.createElement('canvas'); c.width = 2400; c.height = 3200; const g = c.getContext('2d')!; g.drawImage(bmp, 0, 0, 2400, 3200); { const h = g.createLinearGradient(0, 0, 2400, 0); h.addColorStop(0, '#5b8fd0'); h.addColorStop(1, '#f2c9a0'); g.fillStyle = h; g.fillRect(0, 0, 2400, 400); } if (clear) g.clearRect(300, 2900, 1, 1);
        const want = px(c), png = new File([await new Promise<Blob>(d => c.toBlob(b => d(b!), 'image/png'))], 'a.png', { type: 'image/png' }); c.width = c.height = 0;
        const t0 = performance.now(), [out] = await finishPictures([png], { format: 'auto', width: 0 }, true), ms = performance.now() - t0, path = nativePathOf(out); if (!path) { say(false, '沒有轉出檔案（電腦上沒有原生，不算）'); continue; }
        const url = Capacitor.convertFileSrc(path), size = (await (await fetch(url)).blob()).size, im = new Image(); im.src = url; await im.decode(); const got = px(im); let sum = 0, far = 0; for (let i = 0; i < got.length; i++) { const d = Math.abs(got[i] - want[i]); sum += d; if (d > 6) far++; }
        say(out.type === (clear ? 'image/png' : 'image/heic') && /\.(png|heic)$/.test(out.name), `${clear ? '有一個透明點' : '不透明'}：存成 ${out.type}（${ms.toFixed(0)} 毫秒）`); say(im.naturalWidth === 2400 && im.naturalHeight === 3200 && sum / got.length < 1 && far / got.length < .001, `${clear ? '透明' : '不透明'}：尺寸不變、平均差 ${(sum / got.length).toFixed(2)}／255、差超過 6 級的 ${(far / got.length * 100).toFixed(3)}%；檔案 ${(png.size / 1048576).toFixed(1)} → ${(size / 1048576).toFixed(1)}MB`); im.removeAttribute('src'); await releasePictures([out]);
      } bmp.close();
    } catch (e: any) { say(false, `出錯：${String(e?.message ?? e)}`); } return { ok, detail: lines.join('；') };
  };
  const glassButtons = async (): Promise<Out> => {
    const lines: string[] = []; let ok = true; const say = (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); };
    const tap = (re: RegExp) => Array.from(document.querySelectorAll<HTMLElement>('button')).find(b => re.test((b.textContent || '').trim()) && b.getClientRects().length)?.click(), head = async () => { document.querySelector<HTMLElement>('[data-compose-head] button')?.click(); await q.sleep(900); };
    const load = async (tool: string) => { const f = await stateFile(q, '直的照片'); (window as any).__abaiQAFiles = () => f; q.enter(tool); await q.settle(); await q.sleep(3000); };
    try {
      await load('edit'); tap(/^構圖$/); await q.sleep(1200); ratioLook(say, '編輯'); await composeChips(say, q.sleep, '編輯', true); await overResidue(say, '編輯', () => document.querySelector<HTMLElement>('[data-compose-head] button')?.click()); await q.sleep(600); tap(/^濾鏡$/); await q.sleep(2500); await cardCorner(say, 'button:has([data-filter-thumb])', '編輯的濾鏡'); tap(/^特效$/); await q.sleep(2500); await cardCorner(say, 'button[data-fx-tool]', '編輯的特效'); await mergeGone(say, q.sleep); await overGone(say, q.sleep, 'compose-over', '編輯的構圖');
      document.querySelector<HTMLButtonElement>('[data-edit-tab="beauty"]')?.click(); await q.sleep(2500); tap(/液化$/); await q.sleep(900); { const e = document.querySelector<HTMLElement>('[data-beauty-lq-modes] button'); say(!!e && getComputedStyle(e).opacity === '1' && !document.querySelector('[data-beauty-lq-modes][data-native-over]'), '人像的液化：是原本的按鈕'); litOnly(say, Array.from(document.querySelectorAll<HTMLElement>('[data-beauty-lq-modes] button')), '人像的液化', true); } tap(/^調節$/); await q.sleep(500);
      await makeMatch(q); if (await stripLook(say, q.sleep, 'match-methods-edit', '編輯裡的仿色', true)) { /* 量完接著連切 */ } await matchToggle(say, q.sleep, 'match-methods-edit', '編輯裡的仿色'); await matchHistory(say, q.sleep); tap(/^調節$/); await overGone(say, q.sleep, 'match-methods-edit', '編輯裡的仿色'); await q.backHome();
      await load('match'); await makeMatch(q); await stripLook(say, q.sleep, 'match-methods', '主頁的仿色', true); await matchToggle(say, q.sleep, 'match-methods', '主頁的仿色'); await q.backHome(); await overGone(say, q.sleep, 'match-methods', '主頁的仿色');
      await load('collage'); (window as any).__abaiCollageSelectAll?.(); await q.sleep(1200); multiTabs(say, false, '創意拼圖選到全部照片'); (window as any).__abaiCollageOpenCompose?.('region-photo-0'); await q.sleep(1500); ratioLook(say, '創意拼圖'); await composeChips(say, q.sleep, '創意拼圖'); await overResidue(say, '創意拼圖', () => document.querySelector<HTMLElement>('[data-compose-head] button')?.click()); await q.sleep(600); await overGone(say, q.sleep, 'compose-over', '創意拼圖的構圖');
    } catch (e: any) { ok = false; lines.push(`✗ 出錯：${String(e?.message ?? e)}`); } finally { await q.backHome(); }
    return { ok, detail: lines.join('；') };
  };
  /** 仿色：退得乾淨、導入參考圖不閃、加載的字清楚 */
  const matchUndo = async (): Promise<Out> => {
    const lines: string[] = []; let ok = true; const say = (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); };
    const vis = (s: string) => Array.from(document.querySelectorAll<HTMLElement>(s)).filter(e => e.getClientRects().length && getComputedStyle(e).visibility === 'visible'), tab = async (t: string, ms = 2500) => { document.querySelector<HTMLElement>(`[data-edit-tab="${t}"]`)?.click() ?? vis('button').find(b => (b.textContent || '').trim() === t)?.click(); await q.sleep(ms); };
    /** 仿色頁現在這張照片：縮成 24×24 比顏色 */
    const look = () => { const c = vis('[data-studio-host="match"] [data-color-match-zoom] canvas:not([data-studio-look])')[0] as HTMLCanvasElement | undefined; if (!c || c.width < 3) return null; const o = document.createElement('canvas'); o.width = o.height = 24; const g = o.getContext('2d')!; g.drawImage(c, 0, 0, 24, 24); return g.getImageData(0, 0, 24, 24).data; };
    const far = (a: Uint8ClampedArray | null, b: Uint8ClampedArray | null) => { if (!a || !b) return 999; let s = 0; for (let i = 0; i < a.length; i++) if (i % 4 !== 3) s += Math.abs(a[i] - b[i]); return s / (a.length * .75); };
    const hist = (n: number) => vis('[data-match-hist]')[0]?.querySelectorAll('button')[n] as HTMLButtonElement | undefined, all = async (n: number) => { let c = 0; for (; c < 12 && hist(n) && !hist(n)!.disabled; c++) { hist(n)!.click(); await q.sleep(1500); } return c; };
    try {
      const f = await q.photos(1); (window as any).__abaiQAFiles = () => f; q.enter('edit'); await q.settle(); await q.sleep(2500); await tab('match', 4000); const base = look();
      /* 導入：從第一次開始轉圈到算完，每一格都要在轉，而且是同一個 */
      let on = true, first = 0, gaps = 0, hole = 0, swaps = 0, n = 0, node: Element | null = null, style = ''; const spin = () => vis('[role="status"]').find(e => /仿色中/.test(e.getAttribute('aria-label') || ''));
      const watch = (async () => { while (on) { await new Promise(r => requestAnimationFrame(r)); const s = spin(), p = s?.querySelector('[data-loading-text]') ?? null; n++; if (s && p) { if (!first) first = n; if (n === first + 40) void keepShot('match-busy', { left: 0, top: 0, width: innerWidth, height: innerHeight }); if (hole) { gaps++; hole = 0; } if (node && node !== p) swaps++; node = p; const c = getComputedStyle(p); style = `${c.fontFamily.split(',')[0]}｜${c.color}｜${c.textShadow}｜${getComputedStyle(p.parentElement!).filter}`; } else if (first) hole++; } })();
      await makeMatch(q); on = false; await watch; const done = look();
      say(first > 0 && gaps === 0 && swaps === 0, `導入參考圖：從頭到尾同一個加載動畫（中斷 ${gaps} 次、換掉 ${swaps} 次，看了 ${n} 格）`); say(/Inter/.test(style) && /0\.95/.test(style) && /none｜none$/.test(style), `加載的字：${style}`); say(far(base, done) > 3, `仿色有效果（差 ${far(base, done).toFixed(1)}）`);
      await all(0); say(far(base, look()) < 1, `還在仿色頁：退到底是原本的照片（差 ${far(base, look()).toFixed(2)}）`); await all(1); say(far(done, look()) < 1, `重做到底：仿色回來（差 ${far(done, look()).toFixed(2)}）`);
      for (let i = 0; i < 5; i++) { hist(0)?.click(); await new Promise(r => requestAnimationFrame(r)); hist(1)?.click(); await new Promise(r => requestAnimationFrame(r)); } for (let i = 0; i < 8 && hist(0) && !hist(0)!.disabled; i++) { hist(0)!.click(); await new Promise(r => requestAnimationFrame(r)); } await q.sleep(1500); say(far(base, look()) < 1 && !spin(), `快速來回按返回、重做後退到底：沒有殘留（差 ${far(base, look()).toFixed(2)}）`); await all(1);
      /* 離開仿色再回來（已經算編輯器的一步） */
      await tab('調節'); await tab('match', 3000); const c1 = await all(0); await q.sleep(1500); say(c1 > 0 && far(base, look()) < 1.5, `切去別頁再回仿色：退 ${c1} 步到底是原本的照片（差 ${far(base, look()).toFixed(2)}）`); await all(1); await q.sleep(1500); say(far(done, look()) < 3, `再重做：仿色回來（差 ${far(done, look()).toFixed(2)}）`);
      /* 在別頁退掉，再點進仿色 */
      await tab('調節'); for (let i = 0; i < 12; i++) { const u = vis('button[aria-label="復原"]').find(b => !(b as HTMLButtonElement).disabled); if (!u) break; u.click(); await q.sleep(900); } await tab('match', 4000); say(far(base, look()) < 1.5, `在別頁退到底再進仿色：是原本的照片（差 ${far(base, look()).toFixed(2)}）`);
    } catch (e: any) { ok = false; lines.push(`✗ 出錯：${String(e?.message ?? e)}`); } finally { await q.backHome(); }
    return { ok, detail: lines.join('；') };
  };
  const artText = async (): Promise<Out> => { const lines: string[] = []; let ok = true; const say = (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); };
    try { const f = await q.photos(1); (window as any).__abaiQAFiles = () => f; q.enter('art'); await q.settle(); await q.sleep(3500); await artCentre(say, q.sleep); } catch (e: any) { ok = false; lines.push(`✗ 出錯：${String(e?.message ?? e)}`); } finally { await q.backHome(); } return { ok, detail: lines.join('；') }; };
  return [{ id: 'matchUndo', name: '仿色：返回到底沒有殘留、導入參考圖不閃、加載的字清楚', run: matchUndo }, { id: 'matchRatio', name: '編輯：進仿色、人像時照片比例不變（各種比例、有沒有套濾鏡）', run: matchRatio }, { id: 'studioLook', name: '套了濾鏡、特效再進人像或仿色：照片帶著它們，動作跟得上', run: studioLook }, { id: 'partN', name: '動畫頁按鈕、點陣文字玻璃與對齊、美顏液化與滑桿欄位', run: partN }, { id: 'artText', name: '藝術效果：每一排按鈕的文字都在按鈕正中間', run: artText }, { id: 'glassButtons', name: '構圖、仿色、液化的按鈕是原生玻璃：位置大小不變、置中、按得到、不殘留；仿色快速切方案滑桿不亂跳', run: glassButtons }, { id: 'frameLook', name: '構圖比例按鈕的白框四邊一樣粗；仿色參考圖的選中框完整', run: frameLook }, { id: 'autoFormat', name: '「自動」格式：不透明存最高品質 HEIC、有透明存 PNG，畫面跟原圖一樣', run: autoFormat }, { id: 'ringLook', name: '全部頁面的白色選中框：直接看螢幕像素，四邊一樣粗、四角一樣、沒有被切掉', run: ringLook }, { id: 'composeBlack', name: '編輯、創意拼圖：進構圖時照片一直都在，不會變黑', run: composeBlack }, { id: 'studioFlash', name: '編輯：切換人像、仿色和其他分頁時預覽圖不會閃', run: studioFlash }, { id: 'curve120', name: '編輯：拖曲線跟拖滑桿一樣順（原生畫，每秒 120 格），按著跟放手一樣', run: curve }, { id: 'galleryAlpha', name: '相簿很多去背檔：不支援去背的功能打開相簿，一般照片很快出現、不會卡住', run: gallery }, { id: 'cardGhost', name: '去背圖的濾鏡、特效縮圖不會透出上一張照片', run: ghost }, { id: 'zoomEmbed', name: '編輯裡的人像、仿色：縮放時照片不會忽大忽小、後面沒有另一張照片露出來、來回切換也一樣', run: embed }, { id: 'zoomRing', name: '編輯：放大到很大時，照片四周沒有多出一圈東西（按著、放手都一樣）', run: ring }, ...Object.keys(NAMES).map(t => ({ id: `zoomFeel-${t}`, name: `照片縮放手感：${NAMES[t]}`, run: one(t) })), { id: 'zoomHero', name: '照片一飛進來就縮放：不能看到兩張照片（編輯、美顏、仿色）', run: hero }];
}
