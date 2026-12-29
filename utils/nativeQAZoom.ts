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

export function zoomSteps(q: Kit): { id: string; name: string; run: () => Promise<Out> }[] {
  const one = (tool: string) => async (): Promise<Out> => {
    const lines: string[] = []; let ok = true; const say = (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); };
    const np: any = tool === 'edit' ? await nativePlugin<any>('NativePreview').catch(() => null) : tool === 'beauty' || tool === 'match' ? await nativePlugin<any>('ABAIToolZoom').catch(() => null) : null, qa: any = await nativePlugin<any>('ABAIQA').catch(() => null), tz = () => (window as any).__abaiToolZoom;
    const hand = zoomFingers(np);
    try {
      const f = await q.photos(1); if (tool === 'edit' || tool === 'match') f[0] = await textured(f[0]); (window as any).__abaiQAFiles = () => f;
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
  return [{ id: 'zoomRing', name: '編輯：放大到很大時，照片四周沒有多出一圈東西（按著、放手都一樣）', run: ring }, ...Object.keys(NAMES).map(t => ({ id: `zoomFeel-${t}`, name: `照片縮放手感：${NAMES[t]}`, run: one(t) })), { id: 'zoomHero', name: '照片一飛進來就縮放：不能看到兩張照片（編輯、美顏、仿色）', run: hero }];
}
