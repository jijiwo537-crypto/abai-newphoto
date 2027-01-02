/* 12/28 跨頁拼圖新介面（V18）專用實機測試：複製頁的上下順序、25 頁捲動、面板捲動與開關、從「檔案」逐張匯入、換比例與欄位升降的動畫。
   只用測試照片，不碰相簿、不存檔。手指的觸控與原生分段按鈕要另外用手確認（網頁送不出真的手指）。 */
import { startFrameProbe } from './nativeQAFrameProbe';
import { nativePlugin, nativePathOf } from './nativeBridge';
import { nativeImageSize } from './nativeImage';
import { screenLook, composeSeen } from './nativeQAZoom';
import { composeChips, overResidue, overGone, toolCells, keepShot } from './nativeQAOver';
import { workRect } from './crosspageGlass';
/** 出事時把畫面縮成寬 48 點，附在結果裡（RGB、base64） */
const tinyShot = (p: { w: number; h: number; a: Uint8Array }) => { const W = 48, H = Math.round(p.h * W / p.w); let o = ''; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (Math.floor((y + .5) * p.h / H) * p.w + Math.floor((x + .5) * p.w / W)) * 4; o += String.fromCharCode(p.a[i], p.a[i + 1], p.a[i + 2]); } return `IMG${W}x${H}:${btoa(o)}:`; };

/** 測試中有沒有真的手指碰到螢幕（測試自己送的觸控 isTrusted 是 false）。只記錄、附在結果裡，不改判定 */
function realTouches() { const seen: string[] = [], hear = (e: Event) => { if (!e.isTrusted) return; const t = (e as TouchEvent).touches?.[0]; seen.push(`${Math.round(performance.now())}ms(${Math.round(t?.clientX ?? 0)},${Math.round(t?.clientY ?? 0)})×${(e as TouchEvent).touches?.length ?? 1}`); }; addEventListener('touchstart', hear, { capture: true, passive: true });
  /* 哪些按鈕被按了（含原生按鈕轉過來的） */
  const label = (n: Element | null) => { const b = n?.closest?.('button,[role=button],label,[data-cross-ui]') ?? n; return b ? `${b.tagName.toLowerCase()}「${(b.getAttribute('aria-label') || b.getAttribute('title') || b.getAttribute('data-cross-ui') || (b.textContent ?? '').trim()).slice(0, 14)}」` : '無'; };
  const presses: string[] = [], press = (e: Event) => { presses.push(`${Math.round(performance.now())}ms ${e.isTrusted ? '真' : '假'} ${label(e.target as Element)}`); if (presses.length > 40) presses.shift(); };
  addEventListener('click', press, true);
  /** 這幾個點最上面是什麼、照片有沒有被別的東西蓋住 */
  const over = (points: [number, number][]) => points.map(([x, y]) => { const n = document.elementFromPoint(x, y); return n && !n.closest('[data-grid-preview-viewport]') ? `${label(n)}/${n.tagName}.${String((n as HTMLElement).className ?? '').slice(0, 60)}/${[...Array(5)].reduce((o: any) => ({ n: o.n?.parentElement, t: [...o.t, (o.n?.parentElement?.id || Object.keys(o.n?.parentElement?.dataset ?? {}).join('+') || '')] }), { n, t: [] }).t.join('<')}` : ''; }).filter(Boolean);
  return { over, presses: () => `按過：${presses.slice(-14).join('、')}`, text: () => `真的手指碰到 ${seen.length} 次${seen.length ? `：${seen.slice(-6).join('、')}` : ''}${((window as any).__abaiMenus ?? []).length ? `、開過選單 ${(window as any).__abaiMenus.slice(-4).join('、')}` : ''}`, stop: () => { removeEventListener('touchstart', hear, true); removeEventListener('click', press, true); } }; }

type Out = { ok: boolean; detail: string };
type Kit = {
  touchHeader?: boolean;
  sleep(ms: number): Promise<unknown>; settle(): Promise<unknown>; memMB(): Promise<number | string>;
  photos(n: number, opt?: { w?: number; h?: number }): Promise<File[]>; enterLayout(): void;
  tapAt(x: number, y: number): Promise<unknown>;
  backHomeQA?(): Promise<unknown>;
  recBegin(q: any): Promise<boolean>; recEnd(q: any, label: string): Promise<any>;
};
const all = <T extends HTMLElement>(q: string) => Array.from(document.querySelectorAll<T>(q));
const one = <T extends HTMLElement>(q: string) => document.querySelector<T>(q);
const frame = () => new Promise<number>(r => requestAnimationFrame(r));

/** 兩根假手指縮放整個預覽：網頁跟原生同時收到（原生看不到網頁送的觸控，所以分開餵） */
function zoomHand(sg: any, native: boolean) {
  const v = workRect(one('[data-grid-preview-viewport]')!), cx = v.left + v.width / 2, cy = v.top + v.height / 2, target = document.elementFromPoint(cx, cy) as HTMLElement, R = 70;
  const t = (id: number, x: number) => new Touch({ identifier: id, target, clientX: x, clientY: cy, pageX: x, pageY: cy, radiusX: 2, radiusY: 2, force: 1 } as TouchInit), fire = (type: string, xs: number[], c: number) => { const e = xs.map((x, i) => t(i + 1, x)); target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: e, targetTouches: e, changedTouches: [e[c] ?? t(c + 1, cx)] })); };
  return {
    down: async () => { if (native) await sg.qaFingers({ pts: [[cx - R, cy], [cx + R, cy]] }); fire('touchstart', [cx - R], 0); fire('touchstart', [cx - R, cx + R], 1); await frame(); },
    move: (z: number) => { if (native) void sg.qaFingers({ pts: [[cx - R * z, cy], [cx + R * z, cy]] }); fire('touchmove', [cx - R * z, cx + R * z], 0); },
    up: async () => { if (native) await sg.qaFingers({ pts: [] }); fire('touchend', [cx - R], 1); fire('touchend', [], 0); },
  };
}
/** 對齊線只在手指慢的時候出現（跨頁、創意拼圖共用的測法）。move 送一次手指位置；pos 讀物件現在的中心 */
export async function snapSpeedCheck(o: { say: (ok: boolean, t: string) => void; move: (x: number, y: number) => void; pos: () => { x: number; y: number } | null; guides: () => number; home: { x: number; y: number }; line: number; frame: () => Promise<any>; sleep: (ms: number) => Promise<any>; snaps?: () => number; clear?: () => void; slack?: number }) {
  const { say, move, pos, guides, home, line, frame, sleep } = o, y = home.y + 31;   // 往下移開，先離開上下的對齊線
  /* 原生自己移動物件時，位置和震動次數要問原生（問一次晚一格，所以容許多一格的移動量；真正差多少由 collageLift120 在原生量） */
  const slack = o.slack ?? 24, snaps = o.snaps ?? (() => (((window as any).__abaiHapticLog || []) as { kind: string }[]).filter(v => v.kind === 'snap').length), clear = o.clear ?? (() => { (window as any).__abaiHapticLog = []; });
  const dx0 = home.x - (pos()?.x ?? home.x); let x = home.x;
  const go = async (to: number, perFrame: number, each?: () => void) => { while (Math.abs(to - x) > .01) { x += Math.sign(to - x) * Math.min(perFrame, Math.abs(to - x)); move(x, y); await frame(); each?.(); } };
  move(x, y - 15); await frame(); move(x, y); await frame(); await go(line - 110 + dx0, 6); await sleep(250); clear();
  let shown = 0, off = 0, n = 0;
  for (let k = 0; k < 4; k++) await go(line + (k % 2 ? -110 : 110) + dx0, 22, () => { n++; if (guides()) shown++; const p = pos(); if (p) off = Math.max(off, Math.abs(p.x - (x - dx0))); });
  say(shown === 0 && snaps() === 0, `快速來回穿過中線 ${n} 格：對齊線亮了 ${shown} 格、震了 ${snaps()} 次（都要 0）`);
  if (pos()) say(off <= slack, `快速移動時物件緊跟手指（最多差 ${off.toFixed(1)} 點，要在一格的移動量內）`);
  await sleep(300); clear(); let slow = 0; await go(line + dx0, 1.2, () => { if (guides()) slow++; }); await frame();
  say(slow > 0 && guides() > 0 && snaps() > 0, `慢慢靠近中線：線有亮（${slow} 格）、有震 ${snaps()} 次`);
  await go(line - 100 + dx0, 6); await sleep(250); clear();
  await go(line - 2 + dx0, 24); const during = guides(), t0 = performance.now(); while (!guides() && performance.now() - t0 < 600) await frame();
  const took = performance.now() - t0, p = pos(); say(!during && guides() > 0 && took < 260 && (!p || Math.abs(p.x - line) < 1), `快速移到中線旁停住：${took.toFixed(0)} 毫秒後吸過去（要 <260）${p ? `，離中線 ${Math.abs(p.x - line).toFixed(1)} 點` : ''}`);
  return { x, y };
}
/** 長按互換的小圖（創意、跨頁共用的測法）：拿起、移到別張上面、沒換放開、換成功；每一格多快、放開後有沒有殘留、呼吸動的是不是新照片 */
export async function swapLiftCheck(o: { say: (ok: boolean, t: string) => void; send: (type: 'down' | 'move' | 'up', x: number, y: number) => void; a: { x: number; y: number }; b: { x: number; y: number }; off: { x: number; y: number }; order: () => string; box: () => DOMRect; sleep: (ms: number) => Promise<unknown> }) {
  const { say, send, a, b, off, order, box, sleep } = o, g = window as any, up = () => g.__abaiSwapLift;
  const api = await nativePlugin<any>('ABAISwapThumb').catch(() => null), native = !!api?.stats, qa = await nativePlugin<any>('ABAIQA').catch(() => null);
  const glide = async (p: { x: number; y: number }, q: { x: number; y: number }, n = 24) => { for (let i = 1; i <= n; i++) { send('move', p.x + (q.x - p.x) * i / n, p.y + (q.y - p.y) * i / n); await frame(); } };
  const speed = async (label: string, swap: boolean) => { await sleep(420); if (!native) { say(!document.querySelector('[data-swap-lift]'), `${label}：小圖收掉了（這台沒有原生，網頁畫）`); return; }
    const s = await api.stats(), rate = s.ticks / Math.max(1, s.ms) * 1000, max = Math.min(120, s.maxHz || 60);
    say(!s.showing && up()?.by?.startsWith('native') && up()?.done === swap, `${label}：原生畫、${s.showing ? '還留在畫面上' : '收掉了'}`);
    /* 省電模式系統會壓到 60：看得到就照實寫，不算錯 */
    const slow = (s.hitches as number[][] | undefined)?.map(h => `${h[0].toFixed(0)}ms處${h[1].toFixed(0)}`).join('、'); if (slow) say(true, `${label}：慢的格 ${slow}；共 ${Number(s.ms).toFixed(0)}ms；主執行緒 ${(s.work || []).join('、') || '沒有記錄到'}`);
    const saver = !!s.lowPower, want = saver ? 60 : max; say(rate > want * .85 && s.slowest < 1000 / want * 3.2, `${label}：每秒 ${rate.toFixed(0)} 格（螢幕上限 ${max}${saver ? '、省電模式' : ''}）、最久一格 ${Number(s.slowest).toFixed(0)} 毫秒、彈到 ${Number(s.peak).toFixed(2)} 倍`); };
  const shot = async (key: string) => { const q = box(); return qa?.screenGrab?.({ key, x: q.left, y: q.top, w: q.width, h: q.height, pixels: true }); }, px = (r: any) => Uint8Array.from(atob(r.px), v => v.charCodeAt(0));
  const apart = (p: any, q: any) => { const m = px(p), n = px(q); let bad = 0; for (let i = 0; i < m.length; i += 4) if (Math.abs(m[i] - n[i]) + Math.abs(m[i + 1] - n[i + 1]) + Math.abs(m[i + 2] - n[i + 2]) > 60) bad++; return bad / (m.length / 4) * 100; };
  const { isNative } = await import('./native'); if (isNative()) say(native, '手機上小圖一定要由原生畫');
  /* 白屏監看每 0.1 秒截一次整個畫面、佔住主執行緒：量到的 18～25 毫秒是它造成的（12/28 查到，不是 App 慢）→ 量的時候暫停 */
  await qa?.whitePause?.({ on: true });
  try {
  const before = order(), rest = await shot('lift-rest');
  send('down', a.x, a.y); await sleep(620); say(up()?.done === null, '長按拿起來'); await glide(a, b); await sleep(120); const over = !!up()?.over; await glide(b, off); await sleep(120); say(over && !up()?.over, `移到別張上面會變小變透明（${over ? '有' : '沒有'}），離開就恢復（${up()?.over ? '沒有' : '有'}）`);
  send('up', off.x, off.y); await speed('沒換放開', false); say(order() === before, '沒換：照片沒動'); const back = await shot('lift-back'); if (rest && back) { const d = apart(rest, back); say(d < .3, `沒換放開後畫面跟原來一樣（差 ${d.toFixed(2)}%）`); }
  g.__abaiBreathed = null; send('down', a.x, a.y); await sleep(620); await glide(a, b); await sleep(150); send('up', b.x, b.y); const t0 = performance.now(); while (!g.__abaiBreathed && performance.now() - t0 < 900) await frame();
  const wait = performance.now() - t0; await sleep(110); const mid = await shot('lift-mid'); await speed('換成功', true); await sleep(500); const end = await shot('lift-end'); say(order() !== before, '換成功：兩張照片對調');
  if (native) { say(g.__abaiBreathed?.shown === 2, `換好的兩張一起呼吸（${g.__abaiBreathed?.shown ?? 0} 張、放手後 ${wait.toFixed(0)} 毫秒開始）`); }
  if (mid && end && rest) { const now = apart(mid, end), old = apart(rest, end); say(old > 3 && now < old * .5, `動的是換好的新照片，不是舊照片閃回來（途中跟結果差 ${now.toFixed(1)}%、舊畫面差 ${old.toFixed(1)}%）`); }
  } finally { await qa?.whitePause?.({ on: false }); }
}
export function crosspageSteps(k: Kit): { id: string; name: string; run(): Promise<Out>; limitSec: number }[] {
  const api = () => (window as any).__abaiLayoutQA;
  const start = async (n: number) => {
    const files = await k.photos(n); (window as any).__abaiQAFiles = () => files;
    k.enterLayout(); await k.settle(); await k.sleep(1500);
    if (!api()) throw new Error('沒有進到跨頁拼圖');
  };
  const wait = async (ok: () => boolean, ms = 6000) => { const end = Date.now() + ms; while (!ok()) { if (Date.now() > end) return false; await k.sleep(80); } return true; };
  /* 選中照片時下排是替換、編輯、樣式、去背；要開別的欄位得先取消選取（使用者也是點空白處） */
  const open = async (ui: string) => { if (!one(`[data-cross-ui="${ui}"]`) && one('[data-cross-photo-tool]')) { api().deselect(); await k.sleep(250); } one(`[data-cross-ui="${ui}"]`)?.click(); return wait(() => !!one('footer[data-cross-sheet-settled="true"]')); };
  const close = async () => { one('.cross-sheet-close')?.click(); const ok = await wait(() => !one('footer.cross-expanded')); await k.sleep(500); return ok; };
  const report = () => { const lines: string[] = []; let ok = true; return { say: (pass: boolean, text: string) => { if (!pass) ok = false; lines.push(`${pass ? '✓' : '✗'} ${text}`); }, note: (t: string) => lines.push(t), out: (): Out => ({ ok, detail: lines.join('；') }) }; };

  /** 用原生的測試手指移動、縮放、旋轉選中的東西（照片、文字、佈局共用） */
  const liftRig = (r: ReturnType<typeof report>, qa: any, sg: any) => {
      const v = workRect(one('[data-grid-preview-viewport]')!), grab = async (key: string) => { const s = await qa.screenGrab({ key, x: v.left, y: v.top, w: v.width, h: v.height - 4, hd: true, pixels: true, real: !!(window as any).__abaiReal }); return { real: !!s.real, w: s.w as number, h: s.h as number, a: Uint8Array.from(atob(s.px), c => c.charCodeAt(0)) }; };
      const apart = (p: any, q: any) => { let sum = 0, bad = 0, n = 0, bx = [1e9, 1e9, 0, 0]; const at = (o: any, x: number, y: number, c: number) => { let t = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) t += o.a[((y + j) * o.w + x + i) * 4 + c]; return t / 9; }; for (let y = 3; y < p.h - 3; y += 3) for (let x = 3; x < p.w - 3; x += 3) { let d = 0; for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(at(p, x, y, c) - at(q, x, y, c))); sum += d; n++; if (d > 20) { bad++; bx = [Math.min(bx[0], x), Math.min(bx[1], y), Math.max(bx[2], x), Math.max(bx[3], y)]; } } return { mean: sum / n, bad: bad / n * 100, where: bad ? `在 ${bx.map(z => (z / p.w * v.width).toFixed(0)).join(',')}` : '' }; };
      const cx = v.left + v.width / 2, cy = v.top + v.height * .45, target = () => (document.elementFromPoint(cx, cy) ?? document.body) as HTMLElement;
      const hand = (at?: number[]) => { const el = at ? (document.elementFromPoint(at[0], at[1]) ?? document.body) as HTMLElement : target(), t = (id: number, [x, y]: number[]) => new Touch({ identifier: id, target: el, clientX: x, clientY: y, pageX: x, pageY: y, radiusX: 2, radiusY: 2, force: 1 } as TouchInit), fire = (type: string, pts: number[][], c = 0) => { const e = pts.map((p, i) => t(i + 1, p)); el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: e, targetTouches: e, changedTouches: [e[c] ?? t(1, [cx, cy])] })); };
        return { down: async (pts: number[][]) => { await sg.qaFingers({ pts }); for (let i = 1; i <= pts.length; i++) fire('touchstart', pts.slice(0, i), i - 1); await wait(() => api().stage().holding, 600); }, move: (pts: number[][]) => fire('touchmove', pts), start: (pts: number[][]) => fire('touchstart', pts, pts.length - 1), lift: (pts: number[][]) => fire('touchend', pts), up: async () => { await sg.qaFingers({ off: true }); fire('touchend', []); } }; };
      const pick = async (id: string) => { api().deselect(); await k.sleep(200); const q = one(`[data-floating-id="${id}"], [data-layout-content-wrapper][data-layout-id="${id}"]`)!.getBoundingClientRect(); await k.tapAt(q.left + q.width * .15, q.top + q.height * .5); const t0 = performance.now(); const up = await wait(() => api().stage().liftReady(), 6000); await k.sleep(260); return up ? performance.now() - t0 - 260 : -1; };
      const one2 = async (name: string, id: string) => { let mixed = 0;   // 兩個手勢裡原生各合成了幾格（放手後重新準備會從頭算，所以當場記）
        const ready = await pick(id); if (ready < 0) { r.say(false, `${name}：原生沒準備好（${api().stage().liftWhy}）`); return; } const info = (window as any).__abaiStage?.lift; r.note(`${name}：選中後 ${ready.toFixed(0)} 毫秒準備好（畫 ${info?.paint?.toFixed(0)}、${info?.px}、${info?.mb?.toFixed(0)}MB）`);
        const get = () => [...api().floats(), ...api().layouts()].find((f: any) => f.id === id);
        for (const [what, from, to] of [['移動', [[cx, cy]], [[cx + 46, cy + 61]]], ['縮放旋轉', [[cx - 60, cy], [cx + 60, cy]], [[cx - 88, cy - 34], [cx + 88, cy + 34]]]] as [string, number[][], number[][]][]) {
          if (what !== '移動') await pick(id); await wait(() => api().stage().liftReady(), 5000); const before = { ...get() }, h = hand(), t0 = performance.now(); await h.down(from); if (!api().stage().holding) { r.say(false, `${name}${what}：原生沒接手（${api().stage().liftWhy}；選中 ${!!one('[data-frame-hug]')}、按在 ${target().tagName}.${String(target().className).slice(0, 60)}）`); await h.up(); await k.sleep(600); continue; } const took = performance.now() - t0;
          const _m = (h.move(from.map(([x, y]) => [x + 14, y])), 0), d = await sg.drive({ from, to, ms: 900 }), n = (await sg.stats({ shot: true })).lift, held = (await k.sleep(150), await grab('lift-held')), inside = n.shot && !held.real ? await (async () => { await sg.stats({ stand: true }); await k.sleep(80); try { return await grab('lift-inside'); } finally { await sg.stats({ stand: false }); } })() : null;   // 停手幾格後畫面才跟系統同一次更新，太早截會拍到整片黑
          (window as any).__abaiLastLift = { ...n, dashes: all('[data-layout-overlay] path').length, want: (() => { const c = api().stage().host.lift(); return typeof c === 'string' ? c : c.config.redraw; })() }; await h.up(); const gone = await (async () => { const e = performance.now() + 2500; while (performance.now() < e) { if (!(await sg.stats()).lift?.shown) return true; await frame(); } return false; })(); await k.sleep(60); const now = get(); api().stage(); 
          api().deselect(); await k.sleep(450); const settled = await grab('lift-settled');   // 取消選取：選取框、白色膠囊不算
          const off = Math.hypot(now.x + now.width / 2 - n.cx, now.y + now.height / 2 - n.cy), size = Math.abs(now.width * now.scale - n.w), a = apart(held, settled), hz = d.ticks / d.ms * 1000, max = Math.min(120, d.maxHz);
          if (n.shot) r.say(!n.gpuErr && n.shot.some((v: number) => v > 12), `${name}${what}：合成圖層自己畫出來的平均色 ${n.shot.map((v: number) => v.toFixed(0)).join('.')}、顯示卡出錯 ${n.gpuErr} 次`);
          if (n.shot) r.say(n.onScreen > 60, `${name}${what}：系統回報真的顯示到螢幕 ${n.onScreen} 格`);
          mixed = Math.max(mixed, n.mixed ?? 0); const keep = async (key: string, tag: string) => { try { await qa.screenDiff({ a: key, b: 'lift-settled', name: `${name}${what}-${tag}`, keepB: true }); } catch { /* 沒有圖可存 */ } };
          if (inside) { const b = apart(inside, settled); if (b.mean >= 1.6 || b.bad >= 1.2) await keep('lift-inside', '內容'); r.say(b.mean < 1.6 && b.bad < 1.2, `${name}${what}：合成的內容放在同一個位置，跟放手後平均差 ${b.mean.toFixed(2)}、明顯不同 ${b.bad.toFixed(2)}%${b.where}`); if (a.mean >= 1.6) r.note(`（${name}${what}：下面那行是系統截圖，不是真螢幕；要用錄影或眼睛確認）`); }
          r.say(d.lowPower || hz > max * .93 && d.slowest < 26, `${name}${what}：每秒 ${hz.toFixed(0)} 格（上限 ${max}）、最久一格 ${d.slowest?.toFixed(0)} 毫秒、接手 ${took.toFixed(0)} 毫秒${d.slowest > 12 ? `（在第 ${d.slowAt} 格；等畫布 ${d.wait?.toFixed(1)}、畫 ${d.draw?.toFixed(1)} 毫秒、切換 ${d.turns} 次）` : ''}`);
          if (n.mix ?? n.shot) r.say(d.lowPower || d.screenGap > 0 && d.screenGap < 26, `${name}${what}：螢幕上實際相鄰兩格最久隔 ${Number(d.screenGap).toFixed(0)} 毫秒（畫布晚到、延一格畫 ${d.late} 次；交出到上屏 ${Number(d.delay).toFixed(0)} 毫秒；現身到第一格上屏 ${Number(d.firstShown).toFixed(0)} 毫秒）`);
          r.say(gone && off < .3 && size < .3 && Math.hypot(now.x - before.x, now.y - before.y) + Math.abs(now.scale - before.scale) * 100 > 5, `${name}${what}：放手後寫回作品，位置差 ${off.toFixed(2)}、大小差 ${size.toFixed(2)}${api().stage().lost.length ? `（沒寫回：${api().stage().lost.join('、')}）` : ''}`); if (a.mean >= 1.6 || a.bad >= 1.2) await keep('lift-held', '畫面'); r.say(a.mean < 1.6 && a.bad < 1.2, `${name}${what}：放手前後畫面平均差 ${a.mean.toFixed(2)}、明顯不同 ${a.bad.toFixed(2)}%${a.where}`); await k.sleep(300); }
        return mixed; };
      return { grab, apart, hand, pick, one2, cx, cy };
  };

  return [
    { id: 'crossPageCopy', limitSec: 90, name: '跨頁新介面：複製、插入、移動、刪除頁面，物件與上下順序都對', run: async () => {
      const r = report(); await start(1);
      await open('layout'); const tmpl = all<HTMLButtonElement>('[data-layout-panel] button').filter(b => /^\d+張:/.test(b.title));
      tmpl[1]?.click(); await k.sleep(800); await close();
      const id = one('[data-layout-content-wrapper]')?.dataset.layoutId;
      if (!id) return { ok: false, detail: '✗ 加不進佈局' };
      for (let i = 0; i < 3; i++) { api().raiseLayout(id); await k.sleep(150); }
      const stack = () => api().stack() as { id: string; order: string[] }[];
      const base = stack()[0].order.join('>');
      r.say(base === 'float>layout', `準備：佈局移到照片上面（${base}）`);
      api().pageAction(0, 'duplicate'); await k.sleep(1200);
      let s = stack(); r.say(s.length === 2 && s[1].order.join('>') === base, `複製頁的上下順序 ${s[1]?.order.join('>') ?? '沒有'}（要 ${base}）`);
      const f = api().floats() as { x: number; y: number }[], w = api().previewW;
      r.say(f.length === 2 && Math.abs(f[1].x - f[0].x - w) < .01 && Math.abs(f[1].y - f[0].y) < .01, '複製的照片剛好在下一頁同一個位置');
      const copied = s[1].id; api().pageAction(0, 'left'); await k.sleep(1200); s = stack();
      r.say(s.length === 3 && !s[0].order.length && s[1].order.join('>') === base && s[2].id === copied, '在最前面插入空白頁，後面兩頁內容不變');
      api().pageAction(2, 'move-left'); await k.sleep(1200); s = stack();
      r.say(s[1].id === copied && s.every((p, i) => i === 0 ? !p.order.length : p.order.join('>') === base), '往左移一頁，內容跟著走');
      api().pageAction(1, 'delete'); await wait(() => stack().length === 2, 4000); await k.sleep(500); s = stack();
      r.say(s.length === 2 && !s.some(p => p.id === copied) && s[1].order.join('>') === base && api().floats().length === 1, '刪除那一頁，只少那一頁的東西');
      api().pageAction(0, 'delete'); await wait(() => stack().length === 1, 4000); await k.sleep(300);
      api().pageAction(0, 'right'); await k.sleep(800); r.say(stack().length === 2, '刪完還能再新增（沒有鎖住）');
      return r.out();
    } },
    { id: 'crossManyPages', limitSec: 150, name: '跨頁新介面：25 頁來回捲動的流暢度與記憶體', run: async () => {
      const r = report(); await start(2); const m0 = await k.memMB();
      const view = one('[data-grid-preview-viewport]')!;
      let lately = ''; const run = async () => { const gaps: number[] = []; let last = await frame(); const max = view.scrollWidth - view.clientWidth, n = 240;
        for (let i = 1; i <= n; i++) { view.scrollLeft = max * (1 - Math.cos(i / n * Math.PI * 2)) / 2; const t = await frame(); gaps.push(t - last); last = t; }
        const slow = gaps.map((v, i) => [i, v]).filter(v => v[1] > 22); lately = `慢的格（第幾格:毫秒）${slow.slice(0, 24).map(v => `${v[0]}:${v[1].toFixed(0)}`).join(' ') || '沒有'}，共 ${slow.length}`;
        gaps.sort((a, b) => a - b); return { p95: gaps[Math.floor(n * .95)], max: gaps[n - 1], fps: 1000 / (gaps.reduce((a, b) => a + b, 0) / n) }; };
      while (api().pages() < 25) { const c = api().pages(); api().pageAction(c - 1, 'right'); if (!await wait(() => api().pages() === c + 1, 3000)) break; await k.sleep(380); }
      r.say(api().pages() === 25, `頁數 ${api().pages()}（要 25）`);
      api().pageAction(24, 'right'); await k.sleep(500); r.say(api().pages() === 25, '到 25 頁就不能再加');
      /* 測試工具每 0.1 秒截一次整個畫面，那一格會慢：量流暢度時先停 */
      const qa = await nativePlugin<any>('ABAIQA').catch(() => null); await k.sleep(1000); await qa?.whitePause?.({ on: true }); await run(); const a = await run(); await qa?.whitePause?.({ on: false });
      r.say(a.p95 <= 26 && a.max <= 60, `捲動 ${a.fps.toFixed(0)} 格／秒，九成五 ${a.p95.toFixed(1)}ms、最慢 ${a.max.toFixed(1)}ms（要 ≤26、≤60）`); r.note(lately);
      const m1 = await k.memMB(); r.note(`可用記憶體 ${m0} → ${m1}MB`);
      if (typeof m0 === 'number' && typeof m1 === 'number') r.say(m0 - m1 < 250, '25 頁多用不到 250MB');
      return r.out();
    } },
    { id: 'crossPanels', limitSec: 150, name: '跨頁新介面：每個面板開關後預覽回原位、可以捲到底、文字兩排不重疊', run: async () => {
      const r = report(); await start(1);
      const page = () => { const b = all('[data-page-id]').find(e => !e.closest('[data-cross-page-control-layer]')) ?? one('[data-floating-id]')!; const q = b.getBoundingClientRect(); return [q.left, q.top, q.width, q.height]; };
      const before = page();
      for (const ui of ['media', 'layout', 'materials', 'background', 'ratio', 'motion']) {
        const opened = await open(ui);
        const box = all('footer .cross-tool-body, footer .cross-media-scroll')[0], foot = one('footer.cross-expanded')?.getBoundingClientRect();
        let end = true; if (box && box.scrollHeight > box.clientHeight + 3) { box.scrollTop = box.scrollHeight; await k.sleep(150); end = box.scrollTop + box.clientHeight >= box.scrollHeight - 2; box.scrollTop = 0; await k.sleep(150); end = end && box.scrollTop === 0; }
        const shown = page(), covered = foot ? shown[1] + shown[3] > foot.top + 1 && ui !== 'motion' : true;
        const closed = await close(), after = page(), off = Math.max(...after.map((v, i) => Math.abs(v - before[i])));
        r.say(opened && closed && end && !covered && off < 1, `${ui}：${opened && closed ? '開關正常' : '打不開或關不掉'}${end ? '' : '、捲不到底'}${covered ? '、面板蓋到預覽' : ''}、回位差 ${off.toFixed(1)} 點`);
      }
      const opened = await open('text'); await wait(() => !!one('[data-font-categories]')); await k.sleep(600);
      const tabs = one('[data-text-tabs]')?.getBoundingClientRect(), cat = one('[data-font-categories]')?.getBoundingClientRect(), body = one('[data-text-editor-scroll]'), head = one('.cross-sheet-head')?.getBoundingClientRect();
      if (!opened || !tabs || !cat || !body || !head) r.say(false, '文字面板打不開');
      else {
        const b = body.getBoundingClientRect();
        r.say(tabs.top >= head.bottom - 1 && cat.top >= tabs.bottom - 1 && b.top >= cat.bottom - 1, `文字：標題、分類、語言、字體由上到下不重疊（${[head.bottom, tabs.top, tabs.bottom, cat.top, cat.bottom, b.top].map(v => v.toFixed(0)).join('／')}）`);
        body.scrollTop = 200; await k.sleep(200);
        const t2 = one('[data-text-tabs]')!.getBoundingClientRect(), c2 = one('[data-font-categories]')!.getBoundingClientRect();
        r.say(body.scrollTop > 100 && Math.abs(t2.top - tabs.top) < 1 && Math.abs(c2.top - cat.top) < 1, `字體捲了 ${body.scrollTop.toFixed(0)} 點，兩排分類沒有動`);
      }
      await close();
      return r.out();
    } },
    { id: 'crossMotion', limitSec: 150, name: '跨頁新介面：換比例、直橫式、欄位升降的動畫連續，原生按鈕不換材質，預覽夠清楚', run: async () => {
      const r = report(); await start(2);
      api().pageAction(0, 'right'); await wait(() => api().pages() === 2); await k.sleep(800);
      /* 這台網頁畫面實際一秒更新幾次 */
      const gaps: number[] = []; let last = await frame(); for (let i = 0; i < 120; i++) { const t = await frame(); gaps.push(t - last); last = t; }
      gaps.sort((a, b) => a - b); r.note(`網頁動畫更新 ${(1000 / gaps[60]).toFixed(0)} 次／秒`);
      type F = { t: number; p: DOMRect; btn?: DOMRect; more?: DOMRect; plus?: DOMRect };
      const pageOf = () => all('[data-page-id]').find(e => !e.closest('[data-cross-page-control-layer]') && !e.dataset.crossNativePage)!;
      const grab = (): F => { const e = pageOf(), id = e.dataset.pageId; return { t: performance.now(), p: e.getBoundingClientRect(),
        btn: one(`[data-cross-native-page="drag:${id}"]`)?.getBoundingClientRect(), more: one(`[data-cross-native-page="${id}"]`)?.getBoundingClientRect(), plus: one('[data-cross-native-page="plus"]')?.getBoundingClientRect() }; };
      const film = async (go: () => void, ms: number) => { const f = [grab()]; go(); const end = performance.now() + ms; while (performance.now() < end) { await frame(); f.push(grab()); } return f; };
      await open('ratio'); await k.sleep(400);
      const seg = (id: string) => () => one(`[data-cross-segment-id="${id}"]`)?.click(), st0 = api().stage(); if (st0) st0.qaWeb = true;   // 這裡量網頁那一版（影片、玻璃、混合模式的作品還在用）；原生的在 crossRatioRide
      for (const id of ['ratio:1:1', 'ratio:9:16', 'orientation:landscape', 'orientation:portrait', 'ratio:4:5']) {
        const f = await film(seg(id), 900), a = f[0].p, z = f[f.length - 1].p;
        const go = Math.abs(z.width - a.width) + Math.abs(z.height - a.height), q = f.map(x => (Math.abs(x.p.width - a.width) + Math.abs(x.p.height - a.height)) / Math.max(1, go));
        let back = 0, first = 0; for (let i = 1; i < q.length; i++) { back = Math.max(back, q[i - 1] - q[i]); if (!first && q[i] > .002) first = q[i]; }
        const moved = f.filter((_, i) => q[i] > .002 && q[i] < .998), took = moved.length ? moved[moved.length - 1].t - moved[0].t : 0;
        /* 兩顆按鈕：每一格都要在頁面正下方、左右對稱、跟頁面底的距離不變 */
        const gap0 = f[0].btn ? f[0].btn.top - f[0].p.bottom : 0; let side = 0, below = 0;
        for (const x of f) if (x.btn && x.more) { const mid = (Math.min(x.btn.left, x.more.left) + Math.max(x.btn.right, x.more.right)) / 2; side = Math.max(side, Math.abs(mid - (x.p.left + x.p.width / 2))); below = Math.max(below, Math.abs(x.btn.top - x.p.bottom - gap0)); }
        r.say(go < 2 || moved.length >= 8 && back < .01 && first < .35 && took < 420, `${id}：過渡 ${took.toFixed(0)}ms、中間 ${moved.length} 格、第一格走 ${(first * 100).toFixed(0)}%、倒退 ${(back * 100).toFixed(1)}%`);
        r.say(!!f[0].btn && !!f[0].more && side < 1.5 && below < 1.5, `${id}：按鈕偏離頁面中心最多 ${side.toFixed(1)} 點、離頁面底的距離變動 ${below.toFixed(1)} 點（要 <1.5）`);
      }
      const b = grab(); r.say(!!b.btn && !!b.plus && b.btn.width <= b.plus.width * .75, `頁面按鈕 ${b.btn?.width.toFixed(0)} 點、加號 ${b.plus?.width.toFixed(0)} 點`);
      await close();
      /* 預覽清晰度：照片的點陣至少是螢幕的 1.5 倍（原圖不夠大除外） */
      await k.sleep(1500); const dpr = Math.min(3, devicePixelRatio || 1); let low = 9, seenPhotos = 0;
      for (const im of all<any>('svg[data-classic-photo] image')) { const box = im.getBoundingClientRect(), href = im.getAttribute('href'); if (!href || box.width < 4 || im.getAttribute('opacity') === '0') continue;
        const e = new Image(); e.src = href; await e.decode().catch(() => {}); if (!e.naturalWidth) continue; seenPhotos++; low = Math.min(low, Math.max(e.naturalWidth, e.naturalHeight) / (Math.max(box.width, box.height) * dpr)); e.removeAttribute('src'); }
      r.say(seenPhotos > 0 && low >= 1.5, `照片預覽：${seenPhotos} 張，最低有螢幕的 ${low.toFixed(2)} 倍像素（要 ≥1.5）`);
      /* 佈局裡的照片：換比例的每一格都要看得到照片（舊的還蓋著、或新的已經畫好），不能黑一下 */
      await open('layout'); all<HTMLButtonElement>('[data-layout-panel] button').filter(b => /^\d+張:/.test(b.title))[1]?.click(); await k.sleep(800); await close();
      const id = one('[data-layout-content-wrapper]')?.dataset.layoutId;
      if (!id) r.say(false, '加不進佈局'); else {
        if (!api().filledTestLayout(id) && !api().cellUrls(id).some(Boolean)) await api().fillTestLayout(id, (window as any).__abaiQAFiles()); await k.sleep(2500); await open('ratio'); await k.sleep(400);
        let dark = 0, n = 0; const look = () => { const e = one('[data-layout-content-wrapper]'); n++; if (!e || !e.querySelector('canvas[data-layout-ghost]') && e.querySelector<HTMLElement>('[data-layout-photo-clip]')?.dataset.photosReady !== 'true') dark++; };
        for (const to of ['ratio:1:1', 'orientation:landscape', 'ratio:9:16', 'orientation:portrait']) { const end = performance.now() + 900; seg(to)(); await frame(); while (performance.now() < end) { look(); await frame(); } }
        r.say(n > 60 && dark === 0, `佈局換比例 ${n} 格，照片沒畫出來 ${dark} 格`); await k.sleep(1200);
        r.say(!one('canvas[data-layout-ghost]'), '過渡用的暫存畫面都收掉了'); await close();
      }
      if (st0) st0.qaWeb = false;
      /* 欄位升降：全程不能露出網頁版的替身按鈕（一露出就是材質忽然切換），工具列收起時也不能換手 */
      const native = !!one('.cross-idle-dock.cross-native-hidden');
      const seen = (q: string) => all(q).some(e => e.getClientRects().length > 0 && getComputedStyle(e).visibility === 'visible' && Number(getComputedStyle(e).opacity) > 0);
      for (const ui of ['ratio', 'materials', 'text']) {
        let swap = 0, n = 0; const edge = () => one('footer.cross-expanded')?.getBoundingClientRect().top ?? innerHeight; let at = edge(); const t0 = performance.now(); one(`[data-cross-ui="${ui}"]`)?.click(); let ready = 0, still = innerHeight;
        while (performance.now() - t0 < 900) { await frame(); n++; if (native && (seen('footer .cross-native-segment') || seen('.cross-sheet-close'))) swap++; still = edge(); if (Math.abs(still - at) > .5) { ready = performance.now() - t0; at = still; } }
        const t1 = performance.now(); one('.cross-sheet-close')?.click(); let gone = 0, dock = 0; at = edge();
        while (performance.now() - t1 < 900) { await frame(); n++; if (native && (seen('footer .cross-native-segment') || seen('.cross-sheet-close'))) swap++; if (native && seen('.cross-idle-dock')) dock++; still = edge(); if (at < innerHeight - .5 && Math.abs(still - at) > .5) { gone = performance.now() - t1; at = still; } }
        r.say(!swap && !dock && ready > 0 && ready < 450 && gone > 0 && gone < 420 && !one('footer.cross-expanded'), `${ui}：升 ${ready.toFixed(0)}ms、降 ${gone.toFixed(0)}ms（從點下去算到停住），${n} 格裡露出替身 ${swap + dock} 格${native ? '' : '（這台沒有原生按鈕，只驗時間）'}`);
      }
      return r.out();
    } },
    { id: 'crossDocImport', limitSec: 240, name: '跨頁新介面：一次匯入 25 張大圖，逐張處理、記憶體不爆', run: async () => {
      const r = report(); await start(1);
      const big = await k.photos(5, { w: 4032, h: 3024 }), files = Array.from({ length: 25 }, (_, i) => big[i % big.length]);
      const m0 = await k.memMB(); let low = Number(m0), on = true;
      const watch = (async () => { while (on) { const m = await k.memMB(); if (typeof m === 'number' && m > 0) low = Math.min(low, m); await k.sleep(400); } })();
      const n0 = api().floats().length, t0 = performance.now(); await api().importMedia(files); await k.sleep(1500); on = false; await watch;
      r.say(api().floats().length === n0 + 25, `匯入 ${api().floats().length - n0} 張（要 25），花 ${((performance.now() - t0) / 1000).toFixed(1)} 秒`);
      r.say(low > 300, `過程中可用記憶體最低 ${low}MB（開始 ${m0}MB，要 >300）`);
      return r.out();
    } },
    { id: 'crossTidy', limitSec: 90, name: '跨頁新介面：刪頁馬上反應且滑動連續、選中物件不多一列工具、欄位浮在底部、關閉時底色不跳', run: async () => {
      const r = report(); await start(2);
      const pagesNow = () => all('[data-page-id]').filter(e => !e.closest('[data-cross-page-control-layer]') && !e.dataset.crossNativePage);
      const view = one('[data-grid-preview-viewport]')!;
      const go = async (i: number) => { const q = pagesNow()[i].getBoundingClientRect(); view.scrollLeft += q.left - (innerWidth - q.width) / 2; await k.sleep(400); };
      { const q = pagesNow()[0].getBoundingClientRect(), off = q.left + q.width / 2 - innerWidth / 2; r.say(Math.abs(off) < 1.5, `剛進來第一頁離正中間 ${off.toFixed(1)} 點`); }
      const st0 = api().stage(); if (st0) st0.qaWeb = true;   // 這裡量網頁那一版；原生的在 crossDelete120
      /* 刪頁：中間、最後、最前面，各記每一格。留下來的頁不能先跳一下，只能一路往定位滑，照片要跟頁面同一格動 */
      for (let i = 0; i < 4; i++) { const c = api().pages(); api().pageAction(i ? c - 1 : 0, i ? 'right' : 'duplicate'); await wait(() => api().pages() === c + 1); await k.sleep(600); }
      for (const [name, idx, at] of [['刪正在看的中間頁', 1, 1], ['刪最後一頁', 3, 3], ['刪前面的頁', 0, 1]] as [string, number, number][]) {
        await go(at); const n = api().pages();
        const look = () => { const m = new Map<string, number>(); for (const e of pagesNow()) m.set(e.dataset.pageId!, e.getBoundingClientRect().left); return m; };
        const pic = () => { const e = one<any>('svg[data-classic-photo] > g > g > image'), p = pagesNow()[0]; return e && p ? e.getBoundingClientRect().left - p.getBoundingClientRect().left : NaN; };
        const before = look(), t0 = performance.now(); api().pageAction(idx, 'delete');
        let gone = 0; const film: { t: number; m: Map<string, number>; pic: number }[] = [];
        while (performance.now() - t0 < 800) { await frame(); await new Promise<void>(z => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); z(); }; c.port2.postMessage(0); });
          if (!gone && pagesNow().length === n - 1) gone = performance.now() - t0; film.push({ t: performance.now() - t0, m: look(), pic: pic() }); }
        const shown = film.filter(f => f.m.size === n - 1), last = shown[shown.length - 1]; let jump = 0, back = 0, took = 0;
        for (const [id, a] of before) { const z = last?.m.get(id); if (z === undefined) continue; const d = Math.sign(z - a); let prev = a;
          for (const f of shown) { const x = f.m.get(id)!; back = Math.max(back, (prev - x) * d); if (Math.abs(x - z) > 1) took = Math.max(took, f.t); prev = x; }
          jump = Math.max(jump, Math.abs(shown[0].m.get(id)! - a) / Math.max(1, Math.abs(z - a)) * (Math.abs(z - a) > 2 ? 1 : 0)); }
        const pics = shown.map(f => f.pic).filter(Number.isFinite), drift = pics.length ? Math.max(...pics) - Math.min(...pics) : 0;
        r.say(gone > 0 && gone < 120 && took < 420 && back < 1 && jump < .5, `${name}：按下到消失 ${gone.toFixed(0)}ms（舊版要先等約 370ms），其他頁 ${took.toFixed(0)}ms 內到定位、第一格走 ${(jump * 100).toFixed(0)}%、倒退 ${back.toFixed(1)} 點`);
        r.say(drift < 1, `${name}：照片跟頁面最多差 ${drift.toFixed(1)} 點`);
      }
      if (st0) st0.qaWeb = false; r.say(!one('[data-cross-ghost]'), '刪頁後沒有留下殘影');
      /* 選中物件：底部還是同一條工具列，不會再多一列；白色膠囊有編輯與刪除 */
      const dock = () => one('.cross-idle-dock')?.getBoundingClientRect(), d0 = dock();
      api().addText(); await k.sleep(900); if (one('footer.cross-expanded')) await close();
      const d1 = dock(), pill = one('[data-cross-context-pill]');
      r.say(!!d0 && !!d1 && Math.abs(d0.top - d1.top) < 1 && Math.abs(d0.width - d1.width) < 1 && !one('.cross-selected-dock') && !!pill?.querySelector('[title="編輯文字"]'), `選中文字：底部工具列位置差 ${d0 && d1 ? Math.abs(d0.top - d1.top).toFixed(1) : '—'} 點、白色膠囊${pill ? '在' : '不在'}`);
      /* 欄位：玻璃離左右 8 點、底部不超過 8 點；比例兩排拉開；預覽區一直延伸到螢幕最底，開關前後那一條不換底色 */
      const strip = () => { const c = getComputedStyle(one('.cross-footer-slot')!).backgroundColor; return /, 0\)$/.test(c) && Math.abs(view.getBoundingClientRect().bottom - innerHeight) < 1 ? getComputedStyle(view).backgroundColor : c; }, s0 = strip(), work = getComputedStyle(view).backgroundColor;
      for (const ui of ['media', 'layout', 'materials', 'background', 'motion', 'ratio']) {
        await open(ui); await k.sleep(80); const f = one('footer.cross-expanded'), q = f?.querySelector('.cross-glass')?.getBoundingClientRect(), c = f && getComputedStyle(f);
        const flush = !!q && Math.abs(q.left - 8) < .6 && Math.abs(innerWidth - 8 - q.right) < .6 && q.bottom > innerHeight + 30, line = !!c && ['Left', 'Right', 'Bottom'].some(x => parseFloat((c as any)[`border${x}Width`]) > 0);
        const s1 = strip(); let row = '';
        if (ui === 'ratio') { const [a, b] = all('.cross-ratio-segment').map(e => e.getBoundingClientRect()), gap = a && b ? b.top - a.bottom : 0; if (Math.abs(gap - 14) > .6) {   /* 使用者後來要收近：14（crossPlusGlue 也是量這個） */
           r.say(false, `比例兩排只隔 ${gap.toFixed(0)} 點`); } row = `、兩排隔 ${gap.toFixed(0)} 點`; }
        const cl = one('.cross-sheet-close'), native = !!one('.cross-native-sheet-ready'), cr = cl?.getBoundingClientRect(), tr = one('.cross-sheet-head strong, .cross-sheet-head .cross-native-segment')?.getBoundingClientRect();
        r.say(!!cr && !!q && !!tr && Math.abs(cr.width - 44) < .6 && Math.abs(cr.top - q.top - 15) < .8 && Math.abs(q.right - cr.right - 16) < .8 && Math.abs(tr.top + tr.height / 2 - cr.top - 22) < 1, `${ui}：叉叉 ${cr?.width.toFixed(0)} 點、離上 ${cr && q && (cr.top - q.top).toFixed(1)}、離右 ${cr && q && (q.right - cr.right).toFixed(1)}，跟標題中線差 ${cr && tr && (tr.top + tr.height / 2 - cr.top - cr.height / 2).toFixed(1)}`);
        if (native && cr && q && ui === 'media' && (await nativePlugin<any>('ABAICrossStage').catch(() => null))?.qaGrip && (await nativePlugin<any>('ABAIQA').catch(() => null))?.pace && !/Macintosh/.test(navigator.userAgent)) { await k.sleep(400); const qa = await nativePlugin<any>('ABAIQA').catch(() => null), g = await qa?.screenGrab?.({ key: 'close', x: cr.left - 6, y: cr.top - 6, w: 56, h: 56, hd: true, pixels: true, real: true }); if (g) {
          const a = Uint8Array.from(atob(g.px), (c: string) => c.charCodeAt(0)), D = g.w / 56, at = (x: number, y: number) => { const i = (Math.round((y + 6) * D) * g.w + Math.round((x + 6) * D)) * 4; return Math.round((a[i] + a[i + 1] + a[i + 2]) / 3); }, peak = (x: number, y0: number, y1: number) => Math.max(...Array.from({ length: 13 }, (_, i) => at(x, y0 + (y1 - y0) * i / 12)));
          let l = 99, rr = -1; for (let x = 8; x < 36; x += .33) for (let y = 8; y < 36; y += .33) if (at(x, y) > 140) { l = Math.min(l, x); rr = Math.max(rr, x); }
          const face = at(22, 8), side = at(3, 22), top = peak(22, -.6, 1.4), bottom = peak(22, 42.6, 44.6), out = at(-3, 22);
          r.say(Math.abs(side - 26) < 3 && Math.abs(face - 26) < 5 && top > 65 && top < 115 && bottom > 65 && bottom < 115 && Math.abs(rr - l - 16.5) < 1.2, `叉叉：底色 ${side}／${face}（參考 26）、上緣 ${top}、下緣 ${bottom}（參考 95／91）、叉叉寬 ${(rr - l).toFixed(1)}（參考 16.7）、外面面板 ${out}（參考 0）`); } }
        await close(); r.say(flush && !line && s1 === s0 && strip() === s0 && s0 === work, `${ui}：${flush ? '兩側各留 8 點、直直往下伸到螢幕外' : `位置不對（左 ${q?.left.toFixed(1)}、右 ${q && (innerWidth - q.right).toFixed(1)}、下 ${q && (innerHeight - q.bottom).toFixed(1)}）`}${line ? '、還有框線' : ''}${row}、底色 ${s0 === s1 && s0 === work ? '不變' : `${work}／${s0}／${s1}`}${cl && native ? '、關閉鈕是原生的' : ''}`);
      }
      /* 最高的比例：頁面下方兩顆按鈕要整顆在底部工具列上面 */
      await open('ratio'); one('[data-cross-segment-id="ratio:9:16"]')?.click(); await k.sleep(700); await close(); await k.sleep(400);
      const more = all('[data-cross-native-page]').filter(e => e.dataset.crossNativePage !== 'plus').map(e => e.getBoundingClientRect().bottom), dk = dock();
      r.say(more.length > 0 && !!dk && Math.max(...more) <= dk.top, `9:16：按鈕底 ${Math.max(...more).toFixed(0)}、工具列頂 ${dk?.top.toFixed(0)}`);
      return r.out();
    } },
    { id: 'crossDelete120', limitSec: 120, name: '跨頁拼圖刪頁：由原生每秒 120 格直接動，後面的頁往前補，換手看不出來，跨頁的照片跟著自己那一頁', run: async () => {
      const r = report(), qa = await nativePlugin<any>('ABAIQA').catch(() => null), sg = await nativePlugin<any>('ABAICrossStage').catch(() => null); if (!qa?.screenGrab || !sg?.stats) return { ok: false, detail: '這台沒有截圖接口' };
      await start(3); for (let n = 2; n <= 6; n++) { api().pageAction(n - 2, 'right'); await wait(() => api().pages() === n); await k.sleep(700); }
      const view = one('[data-grid-preview-viewport]')!, W = api().previewW, H = api().previewH; view.scrollLeft = 0; api().placeFloats([{ i: 0, x: W * .1, y: H * .06, width: W * .5, height: W * .4 }, { i: 1, x: W * 2.62, y: H * .4, width: W * .6, height: W * .45 }, { i: 2, x: W * 4.2, y: H * .7, width: W * .5, height: W * .4 }]); await k.sleep(600); await close(); api().deselect(); await k.sleep(900);
      const v = workRect(view), st = () => api().stage(), rows = () => all('[data-page-id]').filter((e, i, l) => l.findIndex(o => o.dataset.pageId === e.dataset.pageId) === i).map(e => ({ id: e.dataset.pageId!, x: e.getBoundingClientRect().left })).sort((a, b) => a.x - b.x), stride = one('[data-page-id]')!.getBoundingClientRect().width;
      const grab = async (key: string) => { const s = await qa.screenGrab({ key, x: v.left, y: v.top, w: v.width, h: one('[data-page-id]')!.getBoundingClientRect().bottom - v.top, hd: true, pixels: true }); return { w: s.w as number, h: s.h as number, a: Uint8Array.from(atob(s.px), c => c.charCodeAt(0)) }; };
      const apart = (p: any, q: any) => { let sum = 0, bad = 0, n = 0; const at = (o: any, x: number, y: number, c: number) => { let t = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) t += o.a[((y + j) * o.w + x + i) * 4 + c]; return t / 9; }; for (let y = 3; y < p.h - 3; y += 3) for (let x = 3; x < p.w - 3; x += 3) { let d = 0; for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(at(p, x, y, c) - at(q, x, y, c))); sum += d; n++; if (d > 20) bad++; } return { mean: sum / n, bad: bad / n * 100 }; };
      await qa.whitePause?.({ on: true }); try {
        for (const [name, idx, look] of [['刪正在看的中間頁', 1, 1], ['刪正在看的第一頁', 0, 0], ['刪最後一頁', 3, 3], ['刪左邊那一頁', 0, 1]] as [string, number, number][]) {
          view.scrollLeft += rows()[look].x + stride / 2 - (v.left + v.width / 2); await k.sleep(900); if (!await wait(() => st().ready(), 9000)) { r.say(false, `${name}：圖沒準備好（${st().why}）`); break; } await k.sleep(300);
          const was = rows(), photos = api().floats().filter((f: any) => f.text === undefined).map((f: any) => ({ id: f.id, page: Math.floor((f.x + f.width / 2) / W), x: f.x })); let open2 = () => {}; st().qaHold = new Promise<void>(res => { open2 = res; });
          /* 全程盯著每一顆按鈕：留下的頁和加號要是同一顆、大小不變；重做或縮小再放大＝看到閃一下 */
          const f0 = (await sg.stats()).follow, dead = was[idx].id, keep = Object.keys(f0.now).filter(id => f0.now[id] > .99 && id !== dead && id !== 'drag:' + dead), low: Record<string, number> = {}; let watching = true, looks = 0;
          const eye = (async () => { while (watching) { const n = (await sg.stats()).follow.now; looks++; for (const id of keep) low[id] = Math.min(low[id] ?? 1, n[id] ?? 0); await frame(); } })();
          const t0 = performance.now(); api().pageAction(idx, 'delete'); const took = await wait(() => st().sorting === 2, 900); const began = performance.now() - t0; if (!took) { r.say(false, `${name}：原生沒接手（${st().sortWhy}）`); open2(); st().qaHold = null; await k.sleep(900); continue; }
          await wait(() => api().pages() === was.length - 1, 1500); const all2 = performance.now() - t0; await k.sleep(500); const s = await sg.stats(), held = await grab('del-held'), now = rows(), slip = now[0].x - (s.sort?.x ?? 0); open2(); st().qaHold = null; await k.sleep(500); const after = await grab('del-after'), gone = !(await sg.stats()).showing, a = apart(held, after), hz = s.ticks / s.ms * 1000, max = Math.min(120, s.maxHz);
          const want = was.map(p => p.id).filter((_, i) => i !== idx), moved = photos.every((f: any) => { const g = api().floats().find((o: any) => o.id === f.id); return f.page === idx ? !g : !!g && Math.abs(g.x - f.x + (f.page > idx ? W : 0)) < .01; });
          r.say(s.lowPower || hz > max * .9 && s.slowest < 13, `${name}：按下 ${began.toFixed(0)} 毫秒內開始、${all2.toFixed(0)} 毫秒停好、每秒 ${hz.toFixed(0)} 格（上限 ${max}）、最久一格 ${s.slowest.toFixed(0)} 毫秒`);
          watching = false; await eye; const f1 = (await sg.stats()).follow, blink = keep.filter(id => (low[id] ?? 0) < .99 || !f1.ids.includes(id)); r.say(keep.length > 0 && !blink.length && f1.made === f0.made && !f1.ids.includes(dead), `${name}：留下的 ${keep.length} 顆按鈕（含加號${keep.includes('plus') ? '' : '不在畫面附近'}）看了 ${looks} 次，閃了 ${blink.length} 顆、重做 ${f1.made - f0.made} 顆${blink.length ? `（${blink.map(b => `${b.slice(0, 9)} 最小 ${(low[b] ?? 0).toFixed(2)}`).join('、')}）` : ''}`);
          r.say(gone && now.map(p => p.id).join() === want.join() && moved, `${name}：留下的頁與照片都對`); r.say(a.mean < 1.6 && a.bad < 1.2 && Math.abs(slip) < .4, `${name}：換手前後畫面平均差 ${a.mean.toFixed(2)}、明顯不同 ${a.bad.toFixed(2)}%、左右差 ${slip.toFixed(2)} 點`);
          if (name === '刪正在看的中間頁') { const mid = now.findIndex(p => Math.abs(p.x + stride / 2 - v.left - v.width / 2) < 2); r.say(now[mid]?.id === was[idx + 1].id, `中間頁刪掉後，補上來的是後面那一頁${mid < 0 ? '（沒有停在正中間）' : ''}`); }
          if (api().pages() < 4) { const n = api().pages(); api().pageAction(n - 1, 'right'); await wait(() => api().pages() === n + 1); await k.sleep(700); }
        }
      } finally { st().qaHold = null; await qa.whitePause?.({ on: false }); }
      return r.out();
    } },
    { id: 'crossPan120', limitSec: 150, name: '跨頁拼圖左右滑：系統捲動每秒 120 格；分割線、下方按鈕、加號跟頁面同一格走；甩很快也不會空一塊', run: async () => {
      const r = report(), sg = await nativePlugin<any>('ABAICrossStage').catch(() => null), g = window as any; if (!sg?.qaPan) return { ok: false, detail: '這台沒有測試接口' };
      await start(3); for (let n = 2; n <= 8; n++) { api().pageAction(n - 2, 'right'); await wait(() => api().pages() === n); await k.sleep(650); }
      const view = one('[data-grid-preview-viewport]')!, W = api().previewW, H = api().previewH; api().placeFloats([0, 1, 2].map(i => ({ i, x: W * (i * 2 + .2), y: H * .1, width: W * .6, height: W * .4 }))); api().addText({ y: H * .6, height: 60 }); await k.sleep(700); await close(); api().deselect(); view.scrollLeft = 0; await k.sleep(900);
      const allow = (e: Element | null) => { let n = e; while (n) { if (!/pan-x|auto|manipulation/.test(getComputedStyle(n).touchAction)) return `${n.tagName}.${String((n as any).className).slice(0, 30)}`; if (n === view) return ''; n = n.parentElement; } return '不在預覽裡'; };
      const q = one('[data-floating-id]')!.getBoundingClientRect(), v = view.getBoundingClientRect(), no = [allow(document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2)), allow(document.elementFromPoint(v.left + v.width / 2, v.top + 10))].filter(Boolean); r.say(!no.length, `沒選東西時，照片上、空白處都交給系統滑${no.length ? `（擋住的：${no.join('、')}）` : ''}`);
      const f0 = (await sg.stats()).follow; { const c = one('canvas[data-classic-scene]')?.getBoundingClientRect(), w = view.getBoundingClientRect(); if (c) r.note(`停著時左邊多畫 ${(w.left - c.left).toFixed(2)}、右邊 ${(c.right - w.right).toFixed(2)} 點，預覽 ${w.width}×${w.height}`); } r.say(!!f0?.system, `原生找到系統的捲動區塊${f0?.system ? '' : `（${f0?.why}）`}`); const qa = await nativePlugin<any>('ABAIQA').catch(() => null); g.__abaiSysPan = true; const most = view.scrollWidth - view.clientWidth; await qa?.whitePause?.({ on: true });   // 白屏監看每 0.1 秒截一次畫面，會把滑動卡住（實測）
      try { for (const [name, to, ms] of [['慢慢滑一頁', W, 900], ['用力甩（手指做得到的極限，每秒約一萬點）', most, most * 3 / 10], ['再甩回來', 0, most * 3 / 10], ['（參考）比手指快兩倍', most, most * 3 / 22]] as [string, number, number][]) {
        const cv = one('canvas[data-classic-scene]')?.getBoundingClientRect(), vw = view.getBoundingClientRect(); /* 出發時真的多畫了多少，直接量 */ g.__abaiScenePaints = [[0, view.scrollLeft - (cv ? vw.left - cv.left : 292), view.scrollLeft + view.clientWidth + (cv ? cv.right - vw.right : 292)]]; const d = await sg.qaPan({ to, ms }), paints = g.__abaiScenePaints as number[][]; g.__abaiScenePaints = null; if (!d?.ok) { r.say(false, `${name}：沒有捲動區塊`); continue; }
        const rows = d.rows as number[][], hz = (rows.length - 1) / (rows[rows.length - 1][0] - rows[0][0]) * 1000, max = Math.min(120, d.maxHz), off = Math.max(...rows.map(x => x[2]));
        /* 每一格：網頁那時（畫完再加一格送出去的時間）畫好的範圍有沒有蓋住螢幕 */
        let bare = 0, bareN = 0, fast = 0, late = ''; rows.forEach(([t, x], i) => { if (i) fast = Math.max(fast, Math.abs(x - rows[i - 1][1]) / (t - rows[i - 1][0]) * 1000); let p = paints[0]; for (const c of paints) if (c[0] + 12 <= t) p = c; const miss = Math.max(0, p[1] - x, x + view.clientWidth - p[2], 0), real = Math.min(miss, Math.max(0, x < 0 || x > most ? 0 : miss)); if (real > .5) { bareN++; bare = Math.max(bare, real); if (bareN === 1) late = `，第 ${(t - rows[0][0]).toFixed(0)} 毫秒、那時每秒 ${i ? (Math.abs(x - rows[i - 1][1]) / (t - rows[i - 1][0]) * 1000).toFixed(0) : 0} 點、上次畫好在 ${(t - p[0]).toFixed(0)} 毫秒前、畫圖間隔 ${paints.slice(1).map((c, n) => n ? (c[0] - paints[n][0]).toFixed(0) : '起').join(' ')}`; } });
        r.say(hz > max * .93 && d.slowest < 13, `${name}：每秒 ${hz.toFixed(0)} 格（上限 ${max}）、最久一格 ${d.slowest.toFixed(0)} 毫秒、最快每秒 ${fast.toFixed(0)} 點${d.late?.length ? `；慢的格：${d.late.slice(0, 14).join('、')}；自己最久 ${d.tick.toFixed(1)}` : ''}`); r.say(off < .35, `${name}：按鈕、加號跟頁面最多差 ${off.toFixed(2)} 點`); r.say(!bareN || name.startsWith('（參考）'), `${name}：文字、分割線來不及畫的 ${bareN} 格（最多空 ${bare.toFixed(0)} 點；網頁畫了 ${paints.length - 1} 次${late}）`); await k.sleep(600);
        r.say(Math.abs(view.scrollLeft - to) <= 1, `${name}：停下來網頁也在同一個位置（差 ${Math.abs(view.scrollLeft - to).toFixed(1)}）`); }
      } finally { g.__abaiSysPan = false; g.__abaiScenePaints = null; await qa?.whitePause?.({ on: false }); }
      await k.sleep(500); const p2 = (await sg.stats()).follow; r.say(p2.made === f0.made, `滑動全程沒有重做任何按鈕（重做 ${p2.made - f0.made} 顆）`); r.say(await wait(() => api().stage().ready(), 6000), '停下來後，縮放、排頁用的圖也準備好');
      return r.out();
    } },
    { id: 'crossShuffle', limitSec: 200, name: '跨頁拼圖亂玩：拖完馬上點、馬上抓別的、先後放手、甩、捲、縮放、排頁，任何時候都不會卡住、蓋住、彈回', run: async () => {
      const r = report(), sg = await nativePlugin<any>('ABAICrossStage').catch(() => null); if (!sg?.qaFingers) return { ok: false, detail: '這台沒有測試接口' };
      await start(2); api().pageAction(1, 'right'); await k.sleep(700); const view = one('[data-grid-preview-viewport]')!, W = api().previewW, H = api().previewH; view.scrollLeft = 0;
      api().placeFloats([{ i: 0, x: W * .1, y: H * .1, width: W * .42, height: W * .3 }, { i: 1, x: W * .45, y: H * .6, width: W * .45, height: W * .32 }]); api().styleFloat(1, { imgShadow: 50 }); await k.sleep(400); api().addText({ y: H * .4, height: 60 }); await k.sleep(700); await close(); api().deselect(); await k.sleep(600);
      const st = () => api().stage(), ids = api().floats().map((f: any) => f.id) as string[], base = await sg.stats(), lost0 = st().lost.length, stuck0 = st().stuck; let seed = 20261229; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647, pickOf = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
      const done: string[] = [], hits: string[] = [];
      /* 每一下真的點到什麼：點到白色膠囊的按鈕（例如刪除）就不是在測拖動，先取消選取再點 */
      const tap = async (x: number, y: number) => { const on = () => (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>('[data-cross-context-pill]'); if (on()) { hits.push((document.elementFromPoint(x, y) as HTMLElement).closest('button')?.title || '膠囊'); api().deselect(); await k.sleep(120); } await k.tapAt(x, y); };
      const mid = (id: string) => { const e = one(`[data-floating-id="${id}"]`); if (!e) throw new Error(`物件不見了：第 ${ids.indexOf(id) + 1} 個（作品裡${api().floats().some((f: any) => f.id === id) ? '還在' : '也沒有'}、作品有 ${api().floats().map((f: any) => f.text ?? '照片').join('、')}）；做過 ${done.join('→')}；避開膠囊 ${hits.join('、') || '0 次'}`); const q = e.getBoundingClientRect(); return [q.left + q.width * .3, q.top + q.height * .5]; }, spots = api().floats().map((f: any) => ({ ...f }));
      const touch = (pts: number[][]) => { const el = (document.elementFromPoint(pts[0][0], pts[0][1]) ?? document.body) as HTMLElement, mk = (p: number[], i: number) => new Touch({ identifier: 11 + i, target: el, clientX: p[0], clientY: p[1], pageX: p[0], pageY: p[1], radiusX: 2, radiusY: 2, force: 1 } as TouchInit); let now = pts;
        const fire = (type: string, on: number[][], ch: number) => { const e = on.map(mk), last = mk(now[ch] ?? pts[0], ch); el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: e, targetTouches: e, changedTouches: [last] })); };
        return { down: () => { void sg.qaFingers({ pts }); for (let i = 1; i <= pts.length; i++) fire('touchstart', pts.slice(0, i), i - 1); }, move: (p: number[][]) => { void sg.qaFingers({ pts: p }); now = p; fire('touchmove', p, 0); }, lift: () => { now = now.slice(0, 1); void sg.qaFingers({ pts: now }); fire('touchend', now, 1); }, up: () => { void sg.qaFingers({ off: true }); fire('touchend', [], 0); } }; };
      let bad = '', moved = 0, tried = 0, off = 0, covered = 0; const misses: string[] = [];
      const acts: Record<string, () => Promise<void>> = {
        拖: async () => { const id = pickOf(ids), [x, y] = mid(id), h = touch([[x, y]]), dx = (rnd() - .5) * 70, dy = (rnd() - .5) * 70, n = 3 + Math.floor(rnd() * 12); h.down(); await k.sleep(rnd() * 90); for (let i = 1; i <= n; i++) { h.move([[x + dx * i / n, y + dy * i / n]]); await frame(); } h.up(); },
        點: async () => { const [x, y] = mid(pickOf(ids)); await tap(x, y); },
        選中後拖: async () => { const want = pickOf(ids), [x, y] = mid(want), v = view.getBoundingClientRect(); if (x < v.left + 14 || x > v.right - 14 || y < v.top + 14 || y > v.bottom - 14) { off++; return; }
          /* 被別的物件蓋住時會選到上面那個：以真的選中的那一個為準，它一定要跟著手指走 */
          const hitAt = document.elementFromPoint(x, y) as HTMLElement | null, was = api().selected(), hitName = `${hitAt?.tagName}.${String((hitAt as any)?.className?.baseVal ?? hitAt?.className ?? '').slice(0, 50)}${hitAt?.closest('[data-floating-id]') ? `（第 ${ids.indexOf(hitAt.closest<HTMLElement>('[data-floating-id]')!.dataset.floatingId!) + 1} 個）` : '（不在物件裡）'}`; /* 頁面放大到蓋滿整個畫面時沒有空白處可點：選著別的東西再點＝先取消選取（設計好的），不算沒選中 */
          const vr = workRect(view), full = !!was && was !== want && Array.from(document.querySelectorAll('[data-page-id]')).some(e => { const q = e.getBoundingClientRect(); return q.left <= vr.left + 6 && q.right >= vr.right - 6 && q.top <= vr.top + 6 && q.bottom >= vr.bottom - 6; }); if (full) { await tap(x, y); await k.sleep(400); if (api().selected()) misses.push(`第 ${done.length} 個：頁面蓋滿畫面時點別的東西，應該先取消選取`), tried++; else covered++; return; }
          await tap(x, y); const got = await wait(() => !!api().selected(), 900), id = api().selected() as string, ready = await wait(() => st().liftReady(), 900), why0 = st().liftWhy, all = api().floats().map((f: any) => ({ ...f })), a = all.find((f: any) => f.id === id); /* 上一個動作（甩）還沒寫回時量到的是舊位置：真的點下去那一刻物件已經不在這裡＝點到空白，取消選取是對的 */
          { const q = one(`[data-floating-id="${want}"]`)!.getBoundingClientRect(); if ((!got || !ready || !a) && (x < q.left || x > q.right || y < q.top || y > q.bottom)) { off++; return; } }
          if (!got || !a) { tried++; misses.push(`第 ${done.length} 個：點了沒選中（點到 ${(document.elementFromPoint(x, y) as HTMLElement | null)?.closest('[data-floating-id]') ? '物件' : (document.elementFromPoint(x, y) as HTMLElement | null)?.className?.toString().slice(0, 40)}、前面 ${done.slice(-3).join('→')}）`); return; }
          const h = touch([[x, y]]), d = rnd() < .5 ? 42 : -42; h.down(); await k.sleep(40 + rnd() * 60); for (let i = 1; i <= 8; i++) { h.move([[x + d * i / 8, y + 20 * i / 8]]); await frame(); } h.up(); if (rnd() < .6) { await k.sleep(rnd() * 60); const g = touch([[x + d, y + 20]]); g.down(); await k.sleep(rnd() * 50); g.up(); } await k.sleep(420); const b = api().floats().find((f: any) => f.id === id); tried++; if (b && Math.hypot(b.x - a.x, b.y - a.y) > 8) moved++; else { const n = (f: any) => ids.indexOf(f) + 1, m = api().floats().filter((f: any) => { const o = all.find((q: any) => q.id === f.id); return o && Math.hypot(o.x - f.x, o.y - f.y) > 2; }).map((f: any) => n(f.id)), s = await sg.stats(); misses.push(`第 ${done.length} 個：要拖第 ${n(id)} 個（想點第 ${n(want)} 個）、手勢前原生${ready ? '好了' : `沒好（${why0}）`}、現在「${st().liftWhy}」、動了第 ${m.join('、') || '0'} 個、選中第 ${n(api().selected())} 個、點之前選第 ${n(was)} 個、點到 ${hitName}、走了 ${b ? Math.hypot(b.x - a.x, b.y - a.y).toFixed(1) : '沒了'}、抓 ${st().holding}、原生 ${JSON.stringify(s.lift ?? {}).slice(0, 160)}、前面 ${done.slice(-4).join('→')}`); } },
        甩: async () => { const [x, y] = mid(pickOf(ids)), h = touch([[x, y]]); h.down(); h.move([[x + 18, y - 14]]); h.move([[x + 30, y - 22]]); h.up(); },
        兩指先後放: async () => { const [x, y] = mid(pickOf(ids)), h = touch([[x - 24, y], [x + 24, y]]); h.down(); await k.sleep(rnd() * 80); for (let i = 1; i <= 8; i++) { const e = i * (rnd() < .5 ? 2 : 1); h.move([[x - 24 - e, y - i], [x + 24 + e, y + i]]); await frame(); } h.lift(); await k.sleep(rnd() * 90); h.up(); },
        捲: async () => { view.scrollLeft += (rnd() - .5) * 160; await k.sleep(60); },
        縮放預覽: async () => { api().deselect(); await k.sleep(90); const q = view.getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + 26, h = touch([[x - 40, y], [x + 40, y]]); h.down(); for (let i = 1; i <= 8; i++) { h.move([[x - 40 - i * 2, y], [x + 40 + i * 2, y]]); await frame(); } for (let i = 7; i >= 0; i--) { h.move([[x - 40 - i * 2, y], [x + 40 + i * 2, y]]); await frame(); } h.up(); },
        系統滑: async () => { api().deselect(); await k.sleep(60); const w = window as any; w.__abaiSysPan = true; const go = sg.qaPan({ to: rnd() * (view.scrollWidth - view.clientWidth), ms: 160 + rnd() * 300 }); if (rnd() < .5) await k.sleep(rnd() * 120); else await go; w.__abaiSysPan = false; },
        取消選取: async () => { api().deselect(); }, 復原: async () => { if (done[done.length - 2] !== '選中後拖') return; one('[aria-label="復原"], [title="復原"], [aria-label="上一步"]')?.click(); },
      };
      const names = Object.keys(acts);
      for (let n = 0; n < 72 && !bad; n++) {
        const name = pickOf(names); done.push(name); await acts[name](); await k.sleep(rnd() < .5 ? rnd() * 60 : rnd() * 260);
        if (n % 6 === 5) {
          await k.sleep(1500); const s = await sg.stats(), l = s.lift, S = st(), left = [l?.shown && '拿著的那一層還蓋著', s.showing && '整排那一層還蓋著', S.holding && '以為還抓著', S.asking && '一直在等接手', S.sorting && '一直在排頁', s.rescued > (base.rescued ?? 0) && '靠保險才收掉', S.lost.length > lost0 && `動作沒寫回（${S.lost.slice(lost0).join('、')}）`, S.stuck > stuck0 && '靠保險才放開'].filter(Boolean);
          if (left.length) { bad = left.join('、'); break; }
          const id = pickOf(ids), [x, y] = mid(id); api().deselect(); await k.sleep(420); if (x > 12 && x < innerWidth - 12 && document.elementFromPoint(x, y)?.closest('[data-grid-preview-viewport]')) { await k.tapAt(x, y); if (!await wait(() => !!one('[data-frame-hug]') || !!one('[data-cross-context-pill]'), 1200)) { bad = '點了沒有選中框'; break; } }
          /* placeFloats 只留下有列出來的物件：三個都要列，不然文字會被測試自己刪掉 */ api().placeFloats(api().floats().map((g: any, i: number) => { const f = spots.find((v: any) => v.id === g.id)!; return { i, x: f.x, y: f.y, width: f.width, height: f.height }; })); await k.sleep(300);
        }
      }
      await sg.qaFingers({ off: true }); r.say(!bad, bad ? `第 ${done.length} 個動作後出問題：${bad}（最後幾個：${done.slice(-8).join('→')}）` : `隨機做了 ${done.length} 個動作，每次停下來都收乾淨、點了都有選中框（避開膠囊 ${hits.length} 次：${[...new Set(hits)].join('、')}）`); r.say(moved === tried, `選中後拖 ${tried} 次，${moved} 次都停在放手的位置（另有 ${off} 次物件在畫面外或已經被甩開、不算；${covered} 次頁面蓋滿畫面，照設計先取消選取）${misses.length ? `；${misses.slice(0, 5).join('；')}` : ''}`);
      return r.out();
    } },
    { id: 'crossMenu', limitSec: 120, name: '跨頁「⋯」選單：四段有分隔線、刪除在最下面、角落貼齊按鈕展開、放不下就換邊', run: async () => {
      const r = report(); await start(2);
      const qa = await nativePlugin<any>('ABAIQA').catch(() => null), view = one('[data-grid-preview-viewport]')!;
      const ids = () => Array.from(new Set(all('[data-page-id]').map(e => e.dataset.pageId!)));
      const more = (id: string) => one(`[data-cross-native-page="${id}"]`)!;
      const look = async (label: string, id: string, pick?: string) => {
        const m = await qa.pageMenu({ id, pick }).catch((e: any) => ({ error: String(e?.message ?? e) }));
        if (m.error || !m.opened || m.shown === 0) { r.say(false, `${label}：選單沒有真的出現 ${m.error ?? ''} ${JSON.stringify({ shown: m.shown, enabled: m.enabled, windows: m.windows, tree: m.tree }).slice(0, 700)}`); return; }
        const [bl, , br, bb] = m.button as number[], [ml, mt, mr, mb] = m.menu as number[], w = mr - ml, W = innerWidth;
        const fitR = bl + w + 8 <= W, fitL = br - w - 8 >= 0, where = `按鈕 ${bl.toFixed(0)}～${br.toFixed(0)}（底 ${bb.toFixed(0)}）、選單 ${ml.toFixed(0)}～${mr.toFixed(0)}（${mt.toFixed(0)}～${mb.toFixed(0)}）`;
        if (fitR || fitL) { const gap = fitR ? ml - bl : mr - br; r.say(Math.abs(gap) <= 6, `${label}：${fitR ? '往右開、左緣' : '往左開、右緣'}差 ${gap.toFixed(1)} 點，${where}`); }
        else r.say(ml >= 0 && mr <= W && ml < bl && mr > br, `${label}：兩邊都放不下，留在畫面內蓋住按鈕，${where}`);
        /* 系統選單裡的捲動框比看得到的高很多，量它的底沒有意義：用每一列真正的位置，往外加半列就是看得到的上下緣 */
        const ys = m.ys as number[], half = ys.length > 1 ? Math.min(...ys.slice(1).map((y, i) => y - ys[i])) / 2 : 22, vt = ys[0] - half, vb = ys[ys.length - 1] + half, bt = (m.button as number[])[1];
        const near = Math.min(Math.abs(vb - bb), Math.abs(vt - bb), Math.abs(vb - bt), Math.abs(vt - bt)); r.say(vt >= 0 && vb <= innerHeight && near <= 26, `${label}：從按鈕的位置展開（選單 ${vt.toFixed(0)}～${vb.toFixed(0)}、按鈕 ${bt.toFixed(0)}～${bb.toFixed(0)}，最近 ${near.toFixed(0)} 點）`);
        const rows = (m.rows as string[]).join('、'); r.say(rows.endsWith('刪除') || ids().length === 1 || pick === '刪除', `${label}：由上到下 ${rows}`);
        r.say((m.sections as number[]).join() === (ids().length > 1 || pick === '刪除' ? '2,1,2,1' : '2,1,2'), `${label}：分成 ${(m.sections as number[]).join('＋')} 項`);
      };
      if (!qa?.pageMenu) return { ok: false, detail: '這台沒有選單接口' };
      await look('只有一頁', ids()[0]);
      api().pageAction(0, 'right'); await wait(() => api().pages() === 2); await k.sleep(900);
      /* 縮成兩頁並排，左右兩顆的空位不同；直接捲動也會讓同一顆換邊 */
      const spots: [string, number][] = [['按鈕在左邊', .25], ['按鈕在右邊', .8]];
      for (const [label, f] of spots) { for (const id of ids()) { const q = more(id).getBoundingClientRect(); view.scrollLeft += q.left + q.width / 2 - innerWidth * f; await k.sleep(500);
        const c = more(id).getBoundingClientRect(), x = c.left + c.width / 2; if (Math.abs(x - innerWidth * f) < 60) { await look(label, id); break; } } }
      const n = api().pages(), last = ids()[n - 1]; view.scrollLeft = view.scrollWidth; await k.sleep(600); await look('選「刪除」', last, '刪除');
      r.say(await wait(() => api().pages() === n - 1, 3000) && !ids().includes(last), '選單裡按刪除，真的刪掉那一頁');
      return r.out();
    } },
    { id: 'crossSeam', limitSec: 200, name: '跨頁拼圖：兩張照片貼在一起，放大縮小途中不能閃出白縫（左右、上下、誰在上面、差零點幾）；沒貼住的地方不能多出東西；四邊是細長條', run: async () => {
      const r = report(), c = document.createElement('canvas'); c.width = 900; c.height = 900; const g2 = c.getContext('2d')!, files: File[] = [];
      for (const col of ['#101010', '#d02070']) { g2.fillStyle = col; g2.fillRect(0, 0, 900, 900); files.push(new File([await new Promise<Blob>(ok => c.toBlob(b => ok(b!), 'image/jpeg', .95))], `seam${files.length}.jpg`, { type: 'image/jpeg' })); }
      (window as any).__abaiQAFiles = () => files; k.enterLayout(); await k.settle(); await k.sleep(1500); if (!api()) throw new Error('沒有進到跨頁拼圖');
      const qa = await nativePlugin<any>('ABAIQA').catch(() => null); if (!qa?.screenGrab) return { ok: false, detail: '這台沒有截圖接口' };
      const rec = await k.recBegin(qa); let real = 0, grabs = 0;
      const W = api().previewW as number, H = api().previewH as number, box = Math.min(W, H) * .3;
      const page = () => one('[data-page-id]')!.getBoundingClientRect();
      /* 兩指縮放：手指停在每一個倍率上時截一張（跟真的捏合同一條路） */
      const p0 = page(), cx = p0.left + p0.width / 2, cy = p0.top + p0.height / 2, target = (document.elementFromPoint(cx, cy) as HTMLElement | null) ?? one('[data-page-id]')!;
      const t = (id: number, x: number) => new Touch({ identifier: id, target, clientX: x, clientY: cy, pageX: x, pageY: cy, radiusX: 2, radiusY: 2, force: 1 } as TouchInit);
      const fire = (type: string, xs: number[], ch: number[]) => { const a = xs.map((x, i) => t(i + 1, x)); target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: a, targetTouches: a, changedTouches: ch.map(i => a[i] ?? t(i + 1, cx)) })); };
      type Case = { label: string; up: boolean; top: 0 | 1; gap: number; long?: boolean };
      const cases: Case[] = [{ label: '左右貼齊、右邊在上', up: false, top: 1, gap: 0 }, { label: '左右貼齊、左邊在上', up: false, top: 0, gap: 0 }, { label: '左右差 0.25、右邊在上', up: false, top: 1, gap: .25 }, { label: '上下貼齊、下面在上層', up: true, top: 1, gap: 0 }, { label: '上下差 0.25', up: true, top: 0, gap: .25 }, { label: '左邊比較長', up: false, top: 1, gap: 0, long: true }];
      try {
        r.say((api().floats() as unknown[]).length === 2, '匯入兩張測試照片');
        for (const q of cases) {
          /* 先擺好第 0 張在左／上、第 1 張在右／下，再決定誰疊在上面 */
          const floats = api().floats() as { id: string }[], iDark = floats.findIndex(f => f.id === ((window as any).__seamDark ??= floats[0].id)), iPink = 1 - iDark;
          const x = W / 2 + .137, y = H / 2 + .211, A = q.up ? { x: x - box / 2, y: y - box } : { x: x - box, y: y - box / 2 }, B = q.up ? { x: x - box / 2, y: y + q.gap } : { x: x + q.gap, y: y - box / 2 };
          const a = { i: iDark, ...A, width: box, height: q.long ? box * 1.4 : box }, b = { i: iPink, ...B, width: box, height: box };
          api().placeFloats(q.top ? [a, b] : [b, a]); await k.sleep(500);
          fire('touchstart', [cx - 60], [0]); fire('touchstart', [cx - 60, cx + 60], [1]); await frame();
          let worst = 0, bad = 0, n = 0, spill = 0, at = '', lo = 9, hi = 0;
          for (let i = 0; i < 26; i++) {
            const z = 1 + .9 * Math.sin(i / 26 * Math.PI * 2) * (Math.sin(i / 26 * Math.PI * 2) > 0 ? 1 : .35), d = 60 * z; fire('touchmove', [cx - d, cx + d], [0, 1]); await frame(); await frame();
            const p = page(), s = p.width / W; lo = Math.min(lo, p.width / p0.width); hi = Math.max(hi, p.width / p0.width); const sx = p.left + (q.up ? x : x + q.gap / 2) * s, sy = p.top + (q.up ? y + q.gap / 2 : y) * s;
            const rect = q.up ? { x: sx - 4, y: sy - 8, w: 8, h: 16 } : { x: sx - 8, y: sy - 4, w: 16, h: 8 }; if (rect.x < 0 || rect.y < 60 || rect.x + rect.w > innerWidth || rect.y + rect.h > innerHeight - 120) continue;
            const read = async (key: string, o: typeof rect) => { const g = await qa.screenGrab({ key, ...o, hd: true, pixels: true, real: true }); grabs++; if (g.real) real++; return { w: g.w as number, h: g.h as number, a: Uint8Array.from(atob(g.px), v => v.charCodeAt(0)) }; };
            const g = await read('seam', rect); let m = 0;
            for (let yy = 1; yy < g.h - 1; yy++) for (let xx = 1; xx < g.w - 1; xx++) { const o = (yy * g.w + xx) * 4; m = Math.max(m, g.a[o + 1]); }   // 兩張照片的綠都很低，白底透出來綠就會變高
            n++; if (m > worst) { worst = m; at = `${z.toFixed(2)} 倍`; } if (m > 70) bad++;
            /* 左邊那張比較長：沒被右邊蓋住的那一段，照片外面要還是白的 */
            if (q.long) { const e = await read('spill', { x: p.left + x * s - 6, y: p.top + (y - box / 2 + box * 1.2) * s, w: 12, h: 6 }), L = (xx: number) => e.a[(Math.floor(e.h / 2) * e.w + xx) * 4 + 1]; let edge = 0; while (edge < e.w && L(edge) < 128) edge++; spill = Math.max(spill, edge / e.w * 12 - 6); }
          }
          fire('touchend', [cx - 60], [1]); fire('touchend', [], [0]); await k.sleep(700);
          r.say(n > 14 && hi / lo > 1.5 && !bad, `${q.label}：看了 ${n} 個倍率（${lo.toFixed(2)}～${hi.toFixed(2)} 倍），透出白底 ${bad} 次（最亮 ${worst}，在 ${at}；照片本身約 32）`);
          if (q.long) r.say(spill < .7, `沒貼住的那一段：照片邊緣多出 ${spill.toFixed(2)} 點（要不到 0.7）`);
        }
        /* 四邊的細長條：上下是橫的、左右是直的 */
        const e = one('[data-floating-id]')!.getBoundingClientRect(); await k.tapAt(e.left + e.width * .3, e.top + e.height * .3); await k.sleep(700);
        const bars = all('[data-stretch-bar]').filter(b => { for (let e: Element | null = b; e; e = e.parentElement) { const s = getComputedStyle(e); if (s.visibility === 'hidden' || +s.opacity < .05) return false; } return true; }).map(b => { const q = b.getBoundingClientRect(); return { side: b.dataset.stretchBar!, w: q.width, h: q.height}; });
        r.say(bars.length === 4 && bars.every(b => /[tb]/.test(b.side) ? b.w > b.h * 1.4 : b.h > b.w * 1.4), `四邊長條：${bars.map(b => `${b.side} ${b.w.toFixed(0)}×${b.h.toFixed(0)}`).join('、') || '沒有'}`);
        r.note(`真螢幕畫面 ${real}／${grabs} 張`); if (rec && !(window as any).__qaDry) r.say(real === grabs, '全部都是真螢幕的畫面');
      } finally { delete (window as any).__seamDark; if (rec) await k.recEnd(qa, 'crossseam'); }
      return r.out();
    } },
    { id: 'crossPanelZoom', limitSec: 120, name: '跨頁拼圖：開著欄位兩指放大再縮小，頁面一直在欄位上方置中，放手不會往下掉；空佈局只有一個置中的大加號', run: async () => {
      const r = report(); await start(1); const view = one('[data-grid-preview-viewport]')!, page = () => one('[data-page-id]')!.getBoundingClientRect();
      const off = () => { const v = workRect(view), s = one('footer.cross-expanded')?.getBoundingClientRect(), p = page(), floor = Math.min(v.bottom, s?.top ?? v.bottom); return p.top + p.height / 2 - (v.top + floor) / 2; };
      const pinch = async (to: number[]) => { const v = workRect(view), cx = v.left + v.width / 2, cy = v.top + v.height / 2, target = document.elementFromPoint(cx, cy) as HTMLElement, out: number[] = [];
        const t = (id: number, x: number) => new Touch({ identifier: id, target, clientX: x, clientY: cy, pageX: x, pageY: cy, radiusX: 2, radiusY: 2, force: 1 } as TouchInit);
        const fire = (type: string, xs: number[], c: number) => { const a = xs.map((x, i) => t(i + 1, x)); target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: a, targetTouches: a, changedTouches: [a[c] ?? t(c + 1, cx)] })); };
        fire('touchstart', [cx - 80], 0); fire('touchstart', [cx - 80, cx + 80], 1); await frame(); let z = 1;
        for (const goal of to) { const z0 = z; for (let i = 1; i <= 24; i++) { z = z0 + (goal - z0) * i / 24; fire('touchmove', [cx - 80 * z, cx + 80 * z], 0); await frame(); out.push(off()); } }
        const last = page().top; fire('touchend', [cx - 80], 1); fire('touchend', [], 0); for (let i = 0; i < 50; i++) { await frame(); out.push(off()); } return { out, drop: page().top - last }; };
      for (const ui of ['background', 'layout']) {
        if (!await open(ui)) { r.say(false, `${ui} 欄位沒打開`); continue; } await k.sleep(500); r.say(Math.abs(off()) < 3, `${ui}：剛打開離置中 ${off().toFixed(1)} 點`);
        for (const [label, to] of [['放大再縮小', [1.8, .55]], ['再縮小一次', [.7]], ['再放大一點', [1.3]]] as [string, number[]][]) { const q = await pinch(to), end = off(), worst = Math.max(...q.out.map(Math.abs)); r.say(worst < 3 && Math.abs(end) < 3, `${ui}：${label}，途中最多偏 ${worst.toFixed(1)} 點、停好偏 ${end.toFixed(1)} 點、頁高 ${page().height.toFixed(0)}`); }
        await close(); }
      await open('layout'); all<HTMLButtonElement>('[data-layout-panel] button').filter(b => /^\d+張:/.test(b.title))[2]?.click(); await k.sleep(900); await close();
      const hints = all<any>('[data-layout-empty-prompt]') as unknown as SVGGElement[], page1 = page();
      const cells = hints.map(h => { const q = h.querySelector('[data-layout-empty-plus]')!.getBoundingClientRect(), m = (h.ownerSVGElement!.getScreenCTM()!), c = new DOMPoint(+h.dataset.cx!, +h.dataset.cy!).matrixTransform(m); return { d: Math.hypot(q.left + q.width / 2 - c.x, q.top + q.height / 2 - c.y), size: q.width, cell: Math.min(+h.dataset.w!, +h.dataset.h!) * m.a }; });
      r.say(cells.length > 0 && cells.every(c => c.d < .6 && c.size < c.cell * .6) && !hints.some(h => h.textContent!.trim()), `空格加號 ${cells.length} 個：${cells.map(c => `大小 ${c.size.toFixed(0)}（格子短邊 ${c.cell.toFixed(0)}）、離中心 ${c.d.toFixed(1)}`).join('；')}，沒有文字；頁寬 ${page1.width.toFixed(0)}`);
      return r.out();
    } },
    { id: 'crossFastNoSnap', limitSec: 90, name: '跨頁拼圖拖動照片：快速移動時不亮對齊線、不吸附；慢下來或停住才吸', run: async () => {
      const r = report(); await start(1); const pg = one('[data-page-id]')!.getBoundingClientRect();
      const el = () => one('[data-floating-id]')!, box = () => { const q = el().getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2 }; };
      const at = box(); await k.tapAt(at.x, at.y); await k.sleep(500);
      const target = document.elementFromPoint(at.x, at.y) as HTMLElement, fire = (type: string, x: number, y: number, down = true) => { const t = new Touch({ identifier: 5, target, clientX: x, clientY: y, pageX: x, pageY: y, radiusX: 2, radiusY: 2, force: 1 } as TouchInit); target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: down ? [t] : [], targetTouches: down ? [t] : [], changedTouches: [t] })); };
      fire('touchstart', at.x, at.y); await frame();
      const end = await snapSpeedCheck({ say: r.say, move: (x, y) => fire('touchmove', x, y), pos: box, guides: () => api().guideCount(), home: at, line: pg.left + pg.width / 2, frame, sleep: k.sleep });
      fire('touchend', end.x, end.y, false); await k.sleep(300); r.say(!api().guideCount(), '放手後對齊線收掉');
      return r.out();
    } },
    { id: 'crossSeamGuide', limitSec: 150, name: '跨頁拼圖：對齊線碰到兩頁的分割線時整條移到旁邊；物件中心對齊分割線時虛線在分割線正中間、疊在上面（原生、網頁一樣）；照片照樣吸在原本的位置', run: async () => {
      const r = report(), qa = await nativePlugin<any>('ABAIQA').catch(() => null), sg = await nativePlugin<any>('ABAICrossStage').catch(() => null); if (!qa?.screenGrab || !sg?.qaFingers) return { ok: false, detail: '這台沒有截圖接口' };
      await start(2); if (api().pages() < 2) api().pageAction(0, 'right'); await wait(() => all('[data-page-id]').length > 1); await k.sleep(900); const W = api().previewW, H = api().previewH, view = one('[data-grid-preview-viewport]')!, w = W * .4, h = W * .3, y = H * .5; if (all('[data-page-id]').length < 2) return { ok: false, detail: '✗ 沒有兩頁' };
      const { pick } = liftRig(r, qa, sg), d = window.devicePixelRatio || 3, seamX = () => all('[data-page-id]')[1].getBoundingClientRect().left, per = () => all('[data-page-id]')[1].getBoundingClientRect().width / W;
      /** 分割線附近 40 點寬、放照片以外的一段：哪幾行像素是藍色虛線、哪幾行是分割線 */
      const strip = async () => { const top = one('[data-page-id]')!.getBoundingClientRect().top + 12, x = Math.round(seamX()) - 20, s = await qa.screenGrab({ key: 'seam-guide', x, y: top, w: 40, h: 120, hd: true, pixels: true }), a = Uint8Array.from(atob(s.px), c => c.charCodeAt(0)), blue: number[] = [];
        for (let i = 0; i < s.w; i++) { let n = 0; for (let j = 0; j < s.h; j++) { const p = (j * s.w + i) * 4; if (a[p + 2] > 150 && a[p + 2] - a[p] > 70) n++; } if (n > s.h * .25) blue.push(i); } return { blue, seam: (seamX() - x) * s.w / 40, px: s.w / 40 }; };
      /* 起點離吸附位置 14 個螢幕點：兩頁時畫面會縮小，用作品單位算的話手指可能走不到 3 點，會被當成點一下（防誤觸） */
      const outcome: Record<string, number[]> = {}, far = 14 / per(); r.note(`畫面倍率 ${per().toFixed(3)}、起點差 ${far.toFixed(1)}`);
      try {
        for (const [name, from, to] of [['左頁的照片', W - w - far, W - w], ['右頁的照片', W + far, W], ['騎在線上的照片', W - w / 2 - far, W - w / 2]] as [string, number, number][]) for (const by of ['原生', '網頁']) {
          api().deselect(); api().placeFloats([{ i: 0, x: from, y, width: w, height: h }, { i: 1, x: W * .1, y: H * .75, width: W * .2, height: W * .1 }]); await k.sleep(500); view.scrollLeft += seamX() - innerWidth / 2; await k.sleep(700);
          const id = api().floats()[0].id as string, el = () => one(`[data-floating-id="${id}"]`)!; if (await pick(id) < 0 && by === '原生') { r.say(false, `${name}：原生沒準備好（${api().stage().liftWhy}）`); continue; }
          const q = el().getBoundingClientRect(), x0 = q.left + q.width / 2, y0 = q.top + q.height / 2, tg = (document.elementFromPoint(x0, y0) ?? document.body) as HTMLElement, fire = (type: string, x: number, down = true) => { const t = new Touch({ identifier: 5, target: tg, clientX: x, clientY: y0, pageX: x, pageY: y0, radiusX: 2, radiusY: 2, force: 1 } as TouchInit); tg.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: down ? [t] : [], targetTouches: down ? [t] : [], changedTouches: [t] })); };
          const native = by === '原生', go = (to - from) * per(); if (native) await sg.qaFingers({ pts: [[x0, y0]] }); fire('touchstart', x0); if (native) await wait(() => api().stage().holding, 600); const holding = api().stage().holding;
          for (let i = 1; i <= 24; i++) { const x = x0 + go * i / 24; if (native) await sg.qaFingers({ pts: [[x, y0]] }); fire('touchmove', x); await frame(); await k.sleep(12); } await k.sleep(300);
          const lift = native ? (await sg.stats()).lift : null, s = await strip(); if (native) await sg.qaFingers({ off: true }); fire('touchend', x0 + go, false); await k.sleep(700);
          const n = s.blue.length, lo = s.blue[0] ?? 0, hi = (s.blue[n - 1] ?? 0) + 1, mid = name === '騎在線上的照片', side = name === '右頁的照片' ? 1 : -1, half = Math.max(1, Math.round(1.3 * d)) / d / 2 * s.px, clear = side > 0 ? lo - (s.seam + half) : (s.seam - half) - hi, x1 = api().floats()[0].x;
          r.say(holding === native && n >= 4 && n <= 6 && hi - lo === n && (mid ? Math.abs((lo + hi) / 2 - s.seam) <= 1 : clear > -.6 && clear < 3.5), `${name}（${by}）：虛線 ${n} 像素寬、${mid ? `中心離分割線中心 ${((lo + hi) / 2 - s.seam).toFixed(1)} 像素` : `在分割線${lo > s.seam ? '右' : '左'}邊、離分割線 ${clear.toFixed(1)} 像素`}${holding === native ? '' : `（接手的不對：${api().stage().liftWhy}）`}`);
          r.say(Math.abs(x1 - to) < .35, `${name}（${by}）：照片吸在原本的位置（差 ${(x1 - to).toFixed(2)}${lift && Math.abs(x1 - to) >= .35 ? `；原生 ${JSON.stringify(lift)}、沒寫回 ${api().stage().lost.join('、') || '無'}、保險 ${api().stage().stuck}` : ''}）`);
          r.say(!api().stage().lost.length, `${name}（${by}）：慢慢拖到一半沒有被長按互換搶走${api().stage().lost.length ? `（${api().stage().lost.join('、')}）` : ''}`);
          const o = outcome[name]; if (o && n) r.say(Math.abs(o[0] - (lo - s.seam)) <= 1.2, `${name}：原生跟網頁畫在同一個地方（差 ${(o[0] - (lo - s.seam)).toFixed(1)} 像素）`); else outcome[name] = [lo - s.seam];
        }
      } finally { await sg.qaFingers({ off: true }); }
      return r.out();
    } },
    { id: 'crossSortLook', limitSec: 150, name: '跨頁拼圖長按排頁面：空佈局的加號一直看得到；貼齊頁面的佈局拿起、拖動、放手途中四邊都不能透出頁面底色', run: async () => {
      const r = report(); await start(1); api().placeFloats([]); await k.sleep(300);
      const qa = await nativePlugin<any>('ABAIQA').catch(() => null); if (!qa?.screenGrab) return { ok: false, detail: '這台沒有截圖接口' };
      const view = one('[data-grid-preview-viewport]')!; api().pageAction(0, 'right'); await wait(() => api().pages() === 2); await k.sleep(900);
      for (const end of [0, 1]) { view.scrollLeft = end ? view.scrollWidth : 0; await k.sleep(700); await open('layout'); all<HTMLButtonElement>('[data-layout-panel] button').filter(b => /^\d+張:/.test(b.title))[2]?.click(); await k.sleep(800); await close(); }
      r.say(all('[data-layout-empty-prompt]').length === 4, `兩頁各加一個空佈局（${all('[data-layout-empty-prompt]').length} 格）`);
      const pages = () => all('[data-page-id]'), seen = () => all<any>('[data-layout-empty-plus]').filter((e: Element) => { for (let n: Element | null = e; n; n = n.parentElement) { const s = getComputedStyle(n); if (s.visibility === 'hidden' || s.display === 'none' || +s.opacity < .05) return false; } return true; }).length;
      let worst = 0, at = '', looks = 0, gone = 0; const bad: string[] = [];
      let inside = 0, dark = 0, byNative = 0; const odd: string[] = [], sg = await nativePlugin<any>('ABAICrossStage').catch(() => null), why: string[] = [];
      /* 截圖拍到的是「螢幕上那一格」，比網頁剛寫的位置晚 1～2 格：記下最近幾格的位置，這幾格之間頁面還在走的，就不拿來判「頁面裡面」 */
      let live = true; const past: { t: number; q: DOMRect[] }[] = []; const watch = () => { if (!live) return; past.push({ t: performance.now(), q: pages().map(e => e.getBoundingClientRect()) }); if (past.length > 12) past.shift(); requestAnimationFrame(watch); }; watch();
      /* 整張畫面一次拍下來，沿著每一頁的四條邊逐點看：邊上往內、往外各 3 個螢幕像素都不能有頁面底色 */
      const look = async (label: string) => { if (seen() !== 4) gone++;
        /* 由原生播的時候，網頁的頁面停在原地不動：要用原生真正畫的位置（每一頁挪了多少、抓著的那頁放大多少、同時捲了多少）去量，不然會量到頁面外面 */
        const t0 = performance.now(), off = async () => { if (api().stage().sorting !== 2) return null; const o = (await sg?.stats?.().catch(() => null)) as any; return api().stage().sorting === 2 && o?.sort?.off?.length ? o.sort as { off: number[]; from: number; scroll: number; scale: number } : null; }, o0 = await off();
        const place = (e: Element, i: number, s: Awaited<ReturnType<typeof off>>) => { const b = e.getBoundingClientRect(); if (!s) return b; const z = b.width / (e as HTMLElement).offsetWidth, k = i === s.from ? s.scale : 1; return new DOMRect(b.left + s.off[i] * z - s.scroll - b.width * (k - 1) / 2, b.top - b.height * (k - 1) / 2, b.width * k, b.height * k); };
        const boxes = pages().map((e: Element, i: number) => ({ i, q: place(e, i, o0), on: !!e.querySelector('[data-layout-content-wrapper]') })), D = devicePixelRatio; if (o0) byNative++;
        const g = await qa.screenGrab({ key: `look-${label}`, x: 0, y: 0, w: innerWidth, h: innerHeight, hd: true, pixels: true }), a = Uint8Array.from(atob(g.px), v => v.charCodeAt(0));
        /* 截圖跟量位置不是同一格：這段時間頁面又走了超過 1 點，邊上量到的可能是旁邊的按鈕，只有明顯的白（頁面底色）才算 */
        const o1 = await off(), swapped = !o0 !== !o1, slid = swapped ? 9 : Math.max(...pages().map((e: Element, i: number) => { const n = place(e, i, o1), o = boxes[i]?.q; return o ? Math.max(Math.abs(n.left - o.left), Math.abs(n.right - o.right), Math.abs(n.top - o.top), Math.abs(n.bottom - o.bottom)) : 0; }), ...(o0 ? [] : past.filter(h => h.t > t0 - 60).flatMap(h => h.q.map((n, i) => { const o = boxes[i]?.q; return o ? Math.max(Math.abs(n.left - o.left), Math.abs(n.right - o.right)) : 9; })))), limit = slid > 1 ? 120 : 45;
        const G = (x: number, y: number) => x < 0 || y < 0 || x >= g.w || y >= g.h ? -1 : a[(y * g.w + x) * 4 + 1];
        for (const { i, q, on } of boxes) { if (!on) continue;
          for (const side of ['左', '右', '上', '下']) { const across = side === '左' || side === '右', at0 = side === '左' ? q.left : side === '右' ? q.right : side === '上' ? q.top : q.bottom, sign = side === '左' || side === '上' ? 1 : -1; let m = -1;
            for (let t = .04; t <= .961; t += .02) { const other = (across ? q.top + q.height * t : q.left + q.width * t);
              /* 底部中間有頁面按鈕、上下層頁面疊在一起的地方不算 */
              if (boxes.some(o => o.i !== i && (across ? at0 : other) > o.q.left - 2 && (across ? at0 : other) < o.q.right + 2)) continue;
              for (let d = -3; d <= 3; d++) { const v = across ? G(Math.round(at0 * D) + d, Math.round(other * D)) : G(Math.round(other * D), Math.round(at0 * D) + d); if (v > m) m = v; }
              const deep = across ? G(Math.round(at0 * D) + sign * 24, Math.round(other * D)) : G(Math.round(other * D), Math.round(at0 * D) + sign * 24); if (deep >= 0 && limit === 45) { inside++; if (deep > 45 || deep < 12) { dark++; if (odd.length < 8) odd.push(`${label} ${i + 1}${side} ${t.toFixed(2)}＝${deep}${o0 ? '（原生在畫）' : '（網頁在畫）'}`); } } }
            if (m < 0) continue; looks++; if (m >= 45 && m < limit) continue; if (m >= 45) bad.push(`${label} ${i + 1}${side} ${m}`); if (m > worst) { worst = m; at = `${label}、第 ${i + 1} 頁${side}邊`; } } } };
      view.scrollLeft = 0; await k.sleep(800); await look('放著'); const rest = worst;
      /* 原生要真的有手指按著才接（qaGrip 假裝一根）；不假裝的那一輪就是備援的網頁版。兩種都看 */
      for (const mine of sg?.qaGrip ? [true, false] : [false]) for (const [idx, dx] of [[0, 90], [1, -70]] as [number, number][]) {
        const by = mine ? '原生' : '網頁', grip = async (o: any) => { if (mine) await sg.qaGrip(o); };
        view.scrollLeft = idx ? view.scrollWidth * .35 : 0; await k.sleep(700); if (mine && !await wait(() => api().stage().ready(), 9000)) why.push('圖沒準備好'); const x0 = innerWidth / 2;
        await grip({ phase: 'begin', x: x0 }); api().pageSort('begin', x0, idx); await frame(); await look(`${by}剛拿起`); await k.sleep(400); if (mine && api().stage().sorting !== 2) why.push(api().stage().sortWhy || '沒說原因'); await look(`${by}拿著不動`);
        for (let i = 1; i <= 6; i++) { const x = x0 + dx * i / 6 + .37; await grip({ x: x - dx / 6, to: x, ms: 16 }); api().pageSort('move', x); await frame(); await frame(); await look(`${by}拖了 ${(dx * i / 6).toFixed(0)}`); }
        await grip({ phase: 'end' }); api().pageSort('end', 0); for (let i = 0; i < 5; i++) { await k.sleep(45); await look(`${by}放手途中`); } await k.sleep(900); await look(`${by}放手後`);
      } live = false;
      r.say(inside > 200 && !dark, `真的看得到格子：頁面裡面看了 ${inside} 點、不是格子的 ${dark} 點${odd.length ? `（${odd.join('、')}）` : ''}`); r.say(!sg?.stats || byNative > 8 && !why.length, `由原生在畫時看了 ${byNative} 次${why.length ? `（原生沒接：${why.join('、')}）` : ''}`); r.say(!gone, `加號不見的時候 ${gone} 次`); r.say(worst < 45, `四邊看了 ${looks} 次，最亮 ${worst}（放著時 ${rest}；格子約 18、頁面底色 255）${worst >= 45 ? `，在${at}；超過的 ${bad.length} 次：${bad.slice(0, 24).join('、')}` : ''}`);
      return r.out();
    } },
    { id: 'crossSortInk', limitSec: 120, name: '跨頁拼圖長按排頁面：放手到停好，文字、符號、貼圖一直黏在自己那一頁上，不會抖一下', run: async () => {
      const r = report(); await start(1); api().placeFloats([]); await k.sleep(300); api().pageAction(0, 'right'); await wait(() => api().pages() === 2); await k.sleep(900);
      const view = one('[data-grid-preview-viewport]')!; view.scrollLeft = 0; await k.sleep(500);
      const row = [['文字', .2, { text: '文字測試', fontSize: 26 }], ['符號', .5, { text: '✦', sym: 'star', fontSize: 40 }], ['貼圖', .8, { text: undefined, shape: 'heart', shapeFilled: true, width: 60, height: 60 }]] as [string, number, any][];
      for (const [, at, init] of row) { const f0 = api().floats().length; api().addText({ color: '#ff0000', ...init }); await wait(() => api().floats().length > f0); const f = api().floats()[f0]; api().styleFloat(f0, { y: one('[data-page-id]')!.offsetHeight * at - f.height / 2, fontSize: init.fontSize, text: init.text }); await close(); }
      api().deselect(); await k.sleep(700); r.say(api().floats().length === 3, '放好文字、符號、貼圖各一個');
      const scratch = document.createElement('canvas'), g = scratch.getContext('2d', { willReadFrequently: true })!;
      /* 只看紅色的墨水：每一個的重心相對於頁面中心、除以頁面現在的倍率 → 黏在頁面上的話數字完全不變 */
      const ink = () => { const page = all('[data-page-id]').sort((x, y) => (+y.style.zIndex || 0) - (+x.style.zIndex || 0)); const host = page.find(e => e.dataset.pageId === home)!; const q = host.getBoundingClientRect(), S = q.width / host.offsetWidth, D = devicePixelRatio, v = view.getBoundingClientRect(); inside = q.left > v.left - 20 && q.right < v.right + 20;   // 頁面有一半在畫面外時墨水本來就只畫一部分，不能拿來比
        scratch.width = Math.ceil(q.width * D); scratch.height = Math.ceil(q.height * D);
        for (const c of all<any>('canvas[data-classic-scene]')) { const b = c.getBoundingClientRect(); g.drawImage(c, (b.left - q.left) * D, (b.top - q.top) * D, b.width * D, b.height * D); }
        const px = g.getImageData(0, 0, scratch.width, scratch.height).data; return row.map(([, at]) => { let n = 0, sx = 0, sy = 0; const y0 = Math.max(0, Math.floor((at - .14) * scratch.height)), y1 = Math.min(scratch.height, Math.ceil((at + .14) * scratch.height));
          for (let y = y0; y < y1; y++) for (let x = 0; x < scratch.width; x++) { const i = (y * scratch.width + x) * 4; if (px[i] > 120 && px[i + 1] < 90) { const v = px[i + 3]; n += v; sx += v * x; sy += v * y; } } return n ? { x: (sx / n / D - q.width / 2) / S, y: (sy / n / D - q.height / 2) / S } : null; }); };
      let inside = true; const home = all('[data-page-id]')[0].dataset.pageId!, rest = ink(); if (rest.some(v => !v)) return { ok: false, detail: `讀不到墨水：${JSON.stringify(rest)}` };
      for (const [name, dx, slow] of [['換到第二頁', 1, 0], ['換回第一頁', -1, 0], ['沒換、放回原位', .3, 0], ['手機忙的時候放手', .3, 45]] as [string, number, number][]) {
        const idx = all('[data-page-id]').findIndex(e => e.dataset.pageId === home), w = one('[data-page-id]')!.getBoundingClientRect().width, x0 = innerWidth / 2; api().pageSort('begin', x0, idx); await frame();
        for (let i = 1; i <= 8; i++) { api().pageSort('move', x0 + w * dx * i / 8); await frame(); } await k.sleep(260); api().pageSort('end', 0);
        const off = row.map(() => 0), when = row.map(() => 0), at = row.map(() => ''), t0 = performance.now(); let n = 0, lost = 0, rest3 = 0; while (performance.now() - t0 < 900) { await frame(); if (slow && performance.now() - t0 < 320) { const e = performance.now() + slow; while (performance.now() < e); } const now = ink(); if (!inside) { view.scrollLeft += one(`[data-page-id="${home}"]`)!.getBoundingClientRect().left + w / 2 - innerWidth / 2; rest3 = 3; continue; } if (rest3 > 0) { rest3--; continue; } n++;   /* 測試自己捲過之後，等畫布照新位置重畫再量 */
          now.forEach((v, i) => { if (!v) { lost++; return; } const d = Math.hypot(v.x - rest[i]!.x, v.y - rest[i]!.y); if (d > off[i]) { off[i] = d; when[i] = performance.now() - t0; at[i] = `${v.x.toFixed(1)},${v.y.toFixed(1)}／原本 ${rest[i]!.x.toFixed(1)},${rest[i]!.y.toFixed(1)}`; } }); }
        r.say(n > 5 && off.every(v => v < .5) && !lost, `${name}：看了 ${n} 格，${row.map(([label], i) => `${label}最多離開頁面 ${off[i].toFixed(2)} 點${off[i] >= .5 ? `（放手後 ${when[i].toFixed(0)} 毫秒，${at[i]}）` : ''}`).join('、')}（要 <0.5）${lost ? `；有 ${lost} 次看不到` : ''}`);
      }
      return r.out();
    } },
    { id: 'crossPickOne', limitSec: 150, name: '跨頁拼圖：同一時間只會選中一個物件；選中框的控制點、工具列永遠在頁面上面，不會被頁面蓋掉', run: async () => {
      const r = report(); await start(4); const files = await k.photos(4), qa = await nativePlugin<any>('ABAIQA').catch(() => null);
      await open('layout'); all<HTMLButtonElement>('[data-layout-panel] button').filter(b => /^\d+張:/.test(b.title))[2]?.click(); await k.sleep(1000); await close(); await k.sleep(400);
      const id = one('[data-layout-content-wrapper]')?.dataset.layoutId; if (!id) return { ok: false, detail: '加不進佈局' }; await api().fillTestLayout(id, files); await wait(() => api().filledTestLayout(id)); await k.sleep(1200);
      const pills = () => all('[data-cross-context-pill]').length, boxes = () => all('[data-layout-chrome-box]').length, floats = () => all('.floating-image-chrome').filter(e => e.childElementCount > 0).length;
      const cell = () => { const e = one(`[data-layout-id="${id}"] [data-cell-id="0"]`)!, q = e.getBoundingClientRect(), x = q.left + q.width * .3, y = q.top + q.height * .3; return { x, y, target: (document.elementFromPoint(x, y) as HTMLElement | null) ?? e }; };
      const send = (type: string, p: { x: number; y: number; target: HTMLElement }) => { const on = type === 'touchend' || type === 'touchcancel' ? [] : [new Touch({ identifier: 5, target: p.target, clientX: p.x, clientY: p.y, pageX: p.x, pageY: p.y, radiusX: 2, radiusY: 2, force: 1 } as TouchInit)], t = new Touch({ identifier: 5, target: p.target, clientX: p.x, clientY: p.y, pageX: p.x, pageY: p.y } as TouchInit); p.target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: on, targetTouches: on, changedTouches: [t] })); };
      api().deselect(); await k.sleep(200); api().addText({ y: 6, height: 40 }); await k.sleep(700); await close(); await k.sleep(400); r.say(pills() === 1, `選著文字：工具列 ${pills()} 條`);
      /* 選著文字時長按佈局裡的照片，再被系統打斷（來電、切背景、第二根手指） */
      let most = 0; const watch = async (ms: number) => { const e = performance.now() + ms; while (performance.now() < e) { most = Math.max(most, pills()); await frame(); } };
      for (const end of ['touchcancel', 'touchend']) { most = 0; const p = cell(); send('touchstart', p); await watch(620); send(end, p); await watch(700); r.say(most <= 1 && pills() === 1 && boxes() === 0, `選著文字長按照片、${end === 'touchend' ? '放手' : '被打斷'}：途中最多 ${most} 條工具列；結束後工具列 ${pills()} 條、選著${boxes() ? '佈局' : '文字'}`); }
      api().deselect(); await k.sleep(300);
      const tap = async () => { const p = cell(); send('touchstart', p); await k.sleep(40); send('touchend', p); await k.sleep(450); };
      const dots = async (label: string) => { if (!qa?.screenGrab) return; let hidden = 0, seen = 0; const page = one('[data-page-id]')!.getBoundingClientRect(), v = workRect(one('[data-grid-preview-viewport]')!), D = devicePixelRatio;
        const s = await qa.screenGrab({ key: `dots-${label}`, x: 0, y: 0, w: innerWidth, h: innerHeight, hd: true, pixels: true }), a = Uint8Array.from(atob(s.px), c => c.charCodeAt(0));
        for (const d of all('[data-layout-chrome-box] .rounded-full.z-\\[60\\].w-3\\.5')) { const q = d.getBoundingClientRect(), cx = q.left + q.width / 2, cy = q.top + q.height / 2, x = cx + Math.sign(page.left + page.width / 2 - cx) * q.width * .22, y = cy + Math.sign(page.top + page.height / 2 - cy) * q.height * .22; if (x < 1 || x > innerWidth - 1 || y < v.top || y > v.bottom) continue; seen++; const i = (Math.round(y * D) * s.w + Math.round(x * D)) * 4; if (Math.min(a[i], a[i + 1], a[i + 2]) < 225) hidden++; }
        return { hidden, seen }; };
      if (!qa?.screenGrab) { r.note('這台沒有截圖接口，控制點只能在手機上看'); return r.out(); }
      const round = async (name: string) => { let bad = 0, seen = 0; const where: string[] = []; const look = async (label: string) => { const d = await dots(label); if (!d) return; seen += d.seen; bad += d.hidden; if (d.hidden) where.push(`${label} ${d.hidden}`); };
        await tap(); await look('剛選中'); await open('ratio'); await k.sleep(300); await look('開欄位'); await close(); await look('收欄位');
        api().deselect(); await k.sleep(200); await tap(); await look('再選一次'); const p = cell(); send('touchstart', p); await k.sleep(620); send('touchcancel', p); await k.sleep(500); await look('長按被打斷');
        api().pageAction(0, 'right'); await k.sleep(1100); const x = innerWidth / 2; api().pageSort('begin', x, 0); await k.sleep(200); api().pageSort('move', x + 40); await k.sleep(200); api().pageSort('end', 0); await k.sleep(700); await tap(); await look('排過頁面'); api().deselect(); await k.sleep(200);
        return { name, bad, seen, where }; };
      const good = await round('現在'); r.say(good.seen >= 8 && !good.bad, `控制點靠頁面裡的那半邊：看了 ${good.seen} 顆、被蓋住 ${good.bad} 顆${good.where.length ? `（${good.where.join('、')}）` : ''}`);
      return r.out();
    } },
    { id: 'crossEnter', limitSec: 90, name: '剛進跨頁拼圖：頁面一出現就在最後的位置與大小，不會再動一下', run: async () => {
      const r = report(), files = await k.photos(2); (window as any).__abaiQAFiles = () => files; k.enterLayout();
      const seen: { t: number; q: DOMRect; pos: string; o: number }[] = [], t0 = performance.now(); let first = 0;
      const shown = (e: Element) => { let o = 1; for (let n: Element | null = e; n; n = n.parentElement) { const c = getComputedStyle(n); if (c.visibility === 'hidden' || c.display === 'none') return 0; o *= +c.opacity; } return o; };
      while (performance.now() - t0 < 9000 && (!first || performance.now() - first < 3000)) { await frame(); const p = one('[data-page-id]'); if (!p) continue; const o = shown(p); if (o < .02) continue; first ||= performance.now(); const q = p.getBoundingClientRect(); seen.push({ t: performance.now() - first, q, pos: [q.left, q.top, q.width, q.height].map(v => v.toFixed(1)).join(','), o }); }
      if (!seen.length) return { ok: false, detail: '頁面一直沒出現' };
      const last = seen[seen.length - 1].q, off = (q: DOMRect) => Math.max(Math.abs(q.left - last.left), Math.abs(q.top - last.top), Math.abs(q.width - last.width), Math.abs(q.height - last.height)), worst = Math.max(...seen.map(s => off(s.q)));
      const steps = seen.filter((s, i) => !i || s.pos !== seen[i - 1].pos); r.say(worst < .5, `出現後看了 ${seen.length} 格，離最後位置最多 ${worst.toFixed(2)} 點（要 <0.5）；經過 ${steps.slice(0, 10).map(s => `${s.t.toFixed(0)}ms(${s.o.toFixed(2)}) ${s.pos}`).join(' → ')}`);
      return r.out();
    } },
    { id: 'crossZoomCenter', limitSec: 120, name: '跨頁拼圖：兩指放大縮小時頁面中心從頭到尾不動，不會突然往上衝', run: async () => {
      const r = report(); await start(1); const view = one('[data-grid-preview-viewport]')!, page = () => one('[data-page-id]')!.getBoundingClientRect();
      for (const ratio of ['3:4', '9:16', '1:1']) {
        await open('ratio'); const b = one(`[data-cross-segment-id="ratio:${ratio}"]`); if (!b) { r.say(false, `找不到 ${ratio}`); await close(); continue; } b.click(); await k.sleep(900); await close(); api().deselect(); await k.sleep(700);
        const v = workRect(view), cx = v.left + v.width / 2, cy = v.top + v.height / 2, target = document.elementFromPoint(cx, cy) as HTMLElement, p0 = page(), mid = p0.top + p0.height / 2; let off = 0, at = 0, small = 1e9, big = 0;
        const t = (id: number, x: number) => new Touch({ identifier: id, target, clientX: x, clientY: cy, pageX: x, pageY: cy, radiusX: 2, radiusY: 2, force: 1 } as TouchInit);
        const fire = (type: string, xs: number[], c: number) => { const e = xs.map((x, i) => t(i + 1, x)); target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: e, targetTouches: e, changedTouches: [e[c] ?? t(c + 1, cx)] })); };
        const look = () => { const p = page(), d = Math.abs(p.top + p.height / 2 - mid); small = Math.min(small, p.height); big = Math.max(big, p.height); if (d > off) { off = d; at = p.height; } };
        fire('touchstart', [cx - 70], 0); fire('touchstart', [cx - 70, cx + 70], 1); await frame(); let z = 1;
        for (const goal of [.6, 1.9, .8, 1.2]) { const z0 = z; for (let i = 1; i <= 40; i++) { z = z0 + (goal - z0) * i / 40; fire('touchmove', [cx - 70 * z, cx + 70 * z], 0); await frame(); look(); } }
        fire('touchend', [cx - 70], 1); fire('touchend', [], 0); for (let i = 0; i < 50; i++) { await frame(); look(); }
        r.say(off < .7 && big > small * 1.8, `${ratio}：頁高 ${small.toFixed(0)}～${big.toFixed(0)}，中心最多移動 ${off.toFixed(2)} 點${off >= .7 ? `（頁高 ${at.toFixed(0)} 時）` : ''}（要 <0.7）`);
        const back = page().height / p0.height; if (Math.abs(back - 1) > .02) { fire('touchstart', [cx - 70], 0); fire('touchstart', [cx - 70, cx + 70], 1); await frame(); for (let i = 1; i <= 24; i++) { const q = 1 + (1 / back - 1) * i / 24; fire('touchmove', [cx - 70 * q, cx + 70 * q], 0); await frame(); } fire('touchend', [cx - 70], 1); fire('touchend', [], 0); await k.sleep(400); }
      }
      return r.out();
    } },
    { id: 'crossPhotoTrail', limitSec: 150, name: '跨頁拼圖：移動、擠壓照片經過的地方很乾淨（不留細線），選中框緊貼照片外側、沒有縫', run: async () => {
      const r = report(), qa = await nativePlugin<any>('ABAIQA').catch(() => null); if (!qa?.screenGrab) return { ok: false, detail: '這台沒有截圖接口' };
      const solid = (color: string) => new Promise<File>(done => { const c = document.createElement('canvas'); c.width = 900; c.height = 700; const g = c.getContext('2d')!; g.fillStyle = color; g.fillRect(0, 0, 900, 700); c.toBlob(b => done(new File([b!], `qa-${color}.png`, { type: 'image/png' })), 'image/png'); });
      await start(1); const files = [await solid('#c81414'), await solid('#14a01e')]; api().placeFloats([]); await k.sleep(200); await api().importMedia(files); await wait(() => api().floats().length === 2); await k.sleep(500);
      const W = api().previewW, H = api().previewH; api().placeFloats([{ i: 0, x: W * .3, y: H * .3, width: W * .4, height: W * .31 }]); api().deselect(); await k.sleep(700);
      const el = () => one('[data-floating-id]')!, rect = () => el().getBoundingClientRect(), D = devicePixelRatio;
      const grab = async (key: string, q: { x: number; y: number; w: number; h: number }) => { const s = await qa.screenGrab({ key, ...q, hd: true, pixels: true }); return { w: s.w as number, h: s.h as number, a: Uint8Array.from(atob(s.px), c => c.charCodeAt(0)) }; };
      const at = rect(); await k.tapAt(at.left + at.width / 2, at.top + at.height / 2); await k.sleep(600);
      const move = async (dx: number, dy: number, n: number) => { const q = rect(), x0 = q.left + q.width / 2, y0 = q.top + q.height / 2, target = document.elementFromPoint(x0, y0) as HTMLElement; const fire = (type: string, x: number, y: number, down = true) => { const t = new Touch({ identifier: 5, target, clientX: x, clientY: y, pageX: x, pageY: y, radiusX: 2, radiusY: 2, force: 1 } as TouchInit); target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: down ? [t] : [], targetTouches: down ? [t] : [], changedTouches: [t] })); };
        fire('touchstart', x0, y0); await frame(); for (let i = 1; i <= n; i++) { fire('touchmove', x0 + dx * i / n, y0 + dy * i / n); await frame(); } fire('touchend', x0 + dx, y0 + dy, false); await k.sleep(120); };
      const squeeze = async (side: string, dx: number, dy: number, n: number) => { const bar = one(`[data-stretch-bar="${side}"]`)?.parentElement; if (!bar) return false; const q = bar.getBoundingClientRect(), x0 = q.left + q.width / 2, y0 = q.top + q.height / 2; const fire = (type: string, x: number, y: number) => (one(`[data-stretch-bar="${side}"]`)?.parentElement ?? bar).dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y }));
        fire('pointerdown', x0, y0); await frame(); for (let i = 1; i <= n; i++) { fire('pointermove', x0 + dx * i / n, y0 + dy * i / n); await frame(); } fire('pointerup', x0 + dx, y0 + dy); await k.sleep(120); return true; };
      /* 頁面是白的：照片（連框、控制點各留 34 點）以外只要不是白的，就是沒擦乾淨 */
      const spots: string[] = [];
      const dirty = async (key: string) => { const q = rect(); api().deselect(); await k.sleep(350); const p = one('[data-page-id]')!.getBoundingClientRect(), x = p.left + 3, y = p.top + 3, g = await grab(key, { x, y, w: p.width - 6, h: p.height - 6 }), sx = g.w / (p.width - 6), M = 34; let n = 0, x0 = 1e9, x1 = 0, y0 = 1e9, y1 = 0; for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) { const X = x + i / sx, Y = y + j / sx; if (X > q.left - M && X < q.right + M && Y > q.top - M - 26 && Y < q.bottom + M) continue; const o = (j * g.w + i) * 4; if (Math.min(g.a[o], g.a[o + 1], g.a[o + 2]) < 244) { n++; x0 = Math.min(x0, i); x1 = Math.max(x1, i); y0 = Math.min(y0, j); y1 = Math.max(y1, j); } } if (n) spots.push(`${key} ${(x0 / sx).toFixed(0)}～${(x1 / sx).toFixed(0)}, ${(y0 / sx).toFixed(0)}～${(y1 / sx).toFixed(0)}`); await k.tapAt(q.left + q.width / 2, q.top + q.height / 2); await k.sleep(400); return n; };
      const run = async (key: string) => { const p = one('[data-page-id]')!.getBoundingClientRect(), out: number[] = [], lift = p.height * .22; await move(-31.7, -lift * .97, 47); await move(23.3, lift * 1.9, 71); out.push(await dirty(key + '-move')); const ok = await squeeze('b', 0, -rect().height * .55, 53) && await squeeze('r', -rect().width * .5, 0, 53); await move(17.9, -lift * .93, 61); out.push(await dirty(key + '-squeeze')); await squeeze('b', 0, rect().height * .9, 31); await squeeze('r', rect().width * .8, 0, 31); return { out, ok }; };
      const css = document.createElement('style'); css.textContent = '[data-photo-guard]{display:none}'; const prove = !!(window as any).__abaiProveTrail; if (prove) document.head.append(css); const before = prove ? await run('old').finally(() => css.remove()) : null;   // 故意關掉防殘影會讓螢幕上真的出現一條一條（12/29 使用者看到了），平常不做
      api().deselect(); await k.sleep(200); api().placeFloats([{ i: 0, x: W * .3, y: H * .3, width: W * .4, height: W * .31 }]); await k.sleep(300); const host = one('[data-page-id]')!.parentElement!; host.style.opacity = '.999'; await frame(); await frame(); host.style.opacity = ''; await k.sleep(200); { const q = rect(); await k.tapAt(q.left + q.width / 2, q.top + q.height / 2); await k.sleep(500); }
      const now = await run('new'); if (before) r.note(`拿掉修正時：移動留下 ${before.out[0]}、擠壓留下 ${before.out[1]} 個像素（用來證明這個測試抓得到）`);
      r.say(now.ok && now.out.every(v => v === 0), `現在：移動留下 ${now.out[0]}、擠壓後留下 ${now.out[1]} 個像素（要 0）${spots.length ? `，位置 ${spots.join('；')}` : ''}${now.ok ? '' : '；找不到擠壓的把手'}`);
      /* 選中框：後面墊一張綠的，框是白的、照片是紅的 → 紅和白之間不能有綠 */
      api().deselect(); await api().importMedia([files[1]]); await wait(() => api().floats().length === 2); let gaps = 0, over = 0, seen = 0; const where: string[] = []; let sides = 0; const where2: string[] = [], worst = [0, 0, 0];
      for (const [i, f] of [.31, .3137, .3289, .3411, .3563].entries()) { api().placeFloats([{ i: 1, x: 0, y: 0, width: W, height: H }, { i: 0, x: W * f, y: H * (f + .013), width: W * (.36 + f / 9), height: W * (.27 + f / 7) }].map(v => i ? { ...v, i: v.i === 1 ? 0 : 1 } : v)); await k.sleep(250); const e = all('[data-floating-id]').sort((a, b) => a.getBoundingClientRect().width - b.getBoundingClientRect().width)[0], q0 = e.getBoundingClientRect(); if (!one('[data-cross-photo-tool]')) { await k.tapAt(q0.left + q0.width / 2, q0.top + q0.height / 2); } await k.sleep(500);
        /* 12/28：系統快照拍網頁那層會糊開半個像素（紅、白都被攤到隔壁），拿來判 1 個像素的縫不準 → 改用座標算：框的內緣、照片邊緣各在第幾個實體像素 */
        { const line = all<HTMLElement>('[data-frame-hug]').find(v => v.getBoundingClientRect().width > 20) as unknown as SVGRectElement | undefined, svg = line?.ownerSVGElement, m = line?.getCTM(), ph = e.getBoundingClientRect(); if (!line || !svg || !m) { where2.push(`第 ${i + 1} 個找不到框`); } else {
          /* 位置拿真正畫的那個（getBBox）：有 CSS 縮放時 WebKit 的 getComputedStyle(x) 會多除一次倍率 */ const cs = getComputedStyle(line), bb = line.getBBox(), b = svg.getBoundingClientRect(), z = b.width / parseFloat(getComputedStyle(svg).width), w = parseFloat(cs.strokeWidth) * (line.getAttribute('vector-effect') ? 1 : z) * D, x = bb.x, y = bb.y, /* 系統畫 <svg> 前會先把左上角對到整數像素 */ fx = (v: number) => Math.round(b.left * D) + (m.a * v + m.e) * z * D, fy = (v: number) => Math.round(b.top * D) + (m.d * v + m.f) * z * D;
          for (const [name, mid, edge, out] of [['左', fx(x), ph.left * D, -1], ['右', fx(x + bb.width), ph.right * D, 1], ['上', fy(y), ph.top * D, -1], ['下', fy(y + bb.height), ph.bottom * D, 1]] as [string, number, number, number][]) { const inner = mid - out * w / 2, over2 = (edge - inner) * out, whole = Math.abs(inner - Math.round(inner)); sides++; worst[0] = Math.max(worst[0], -over2); worst[1] = Math.max(worst[1], over2); worst[2] = Math.max(worst[2], whole); if (over2 < -.12 || over2 > 1.01 || whole > .02) where2.push(`第 ${i + 1} 個${name}邊 蓋 ${over2.toFixed(2)}（照片 ${edge.toFixed(2)}、框內緣 ${inner.toFixed(2)}、線粗 ${w.toFixed(2)}、倍率 ${z.toFixed(4)}）`); } } }
        /* 截圖範圍一定要從整數像素開始、整數像素大小：差半格的話整張會被糊開半個像素，看起來就像有縫 */
        const q = e.getBoundingClientRect(), bx = Math.round((q.left - 8) * D) / D, by = Math.round((q.top - 8) * D) / D, g = await grab('hug' + i, { x: bx, y: by, w: Math.round((q.width + 16) * D) / D, h: Math.round((q.height + 16) * D) / D }), X = (x: number) => Math.round((x - bx) * D), Y = (y: number) => Math.round((y - by) * D);
        const px = (x: number, y: number) => { const o = (Math.min(g.h - 1, Math.max(0, y)) * g.w + Math.min(g.w - 1, Math.max(0, x))) * 4; return [g.a[o], g.a[o + 1], g.a[o + 2]]; }, red = (c: number[]) => c[0] > 150 && c[1] < 60, white = (c: number[]) => Math.min(...c) > 170;
        for (const [name, x, y, dx, dy] of [['左', X(q.left) + 12, Y(q.top + q.height * .27), -1, 0], ['右', X(q.right) - 12, Y(q.top + q.height * .27), 1, 0], ['上', X(q.left + q.width * .27), Y(q.top) + 12, 0, -1], ['下', X(q.left + q.width * .27), Y(q.bottom) - 12, 0, 1]] as [string, number, number, number, number][]) { let n = 0, gap = 0; while (n < 40 && red(px(x + dx * n, y + dy * n))) n++; while (gap < 20 && !white(px(x + dx * (n + gap), y + dy * (n + gap)))) gap++; seen++; if (gap) { gaps++; where.push(`第 ${i + 1} 個${name}邊隔 ${gap} 像素 ${Array.from({ length: 6 }, (_, j) => px(x + dx * (n - 2 + j), y + dy * (n - 2 + j)).join(',')).join(' ')}`); } const cover = 12 - n; if (cover > 1) { over++; where.push(`第 ${i + 1} 個${name}邊蓋到照片 ${cover} 像素`); } } }
      r.say(sides === 20 && !where2.length, `選中框貼著照片：看了 ${sides} 條邊，露縫最多 ${worst[0].toFixed(2)}、蓋到照片最多 ${worst[1].toFixed(2)} 個螢幕像素（要 ≤0.12、≤1）、線離整數像素最多 ${worst[2].toFixed(2)}${where2.length ? `（${where2.slice(0, 6).join('、')}）` : ''}`);
      r.note(`系統快照（網頁那層會糊半個像素，只供參考）：有縫 ${gaps} 條、蓋超過 1 像素 ${over} 條${where.length ? `，${where[0]}` : ''}`);
      return r.out();
    } },
    { id: 'crossPinchTrail', limitSec: 420, name: '跨頁拼圖：兩指放大縮小（照片、五種樣式、旋轉、佈局、格子裡的照片）途中和放手後都很乾淨，不留一條一條的殘影', run: async () => {
      /* 12/29：使用者看到放大縮小時周圍有殘影；crossPhotoTrail 只測移動和擠壓、只有一般照片。
         做法：縮放完的畫面 vs 強制整頁重畫後的畫面，不一樣的地方＝沒擦乾淨 */
      const r = report(), qa = await nativePlugin<any>('ABAIQA').catch(() => null), sg = await nativePlugin<any>('ABAICrossStage').catch(() => null); if (!qa?.screenGrab || !sg?.stats) return { ok: false, detail: '這台沒有截圖接口' };
      const paint = (color: string) => { const c = document.createElement('canvas'); c.width = 900; c.height = 700; const x2 = c.getContext('2d')!; x2.fillStyle = color; x2.fillRect(0, 0, 900, 700); return new Promise<File>(d => c.toBlob(b => d(new File([b!], `qa-${color}.png`, { type: 'image/png' })), 'image/png')); };
      const f = await paint('#c81414'); await start(1); api().placeFloats([]); await k.sleep(200); await api().importMedia([f]); await wait(() => api().floats().length === 1); await k.sleep(500); const W = api().previewW, H = api().previewH, { hand, pick } = liftRig(r, qa, sg);
      const page = () => one('[data-page-id]')!, grab = async (key: string) => { const p = page().getBoundingClientRect(), D = devicePixelRatio, x = Math.round((p.left - 14) * D) / D, y = Math.round((p.top - 14) * D) / D, w = Math.round((p.width + 28) * D) / D, h = Math.round((p.height + 28) * D) / D, g = await qa.screenGrab({ key, x, y, w, h, hd: true, pixels: true }); return { a: Uint8Array.from(atob(g.px), v => v.charCodeAt(0)), w: g.w as number, h: g.h as number, z: g.w / w }; };
      const fresh = async () => { const host = page().parentElement!; host.style.opacity = '.999'; await frame(); await frame(); host.style.opacity = ''; await frame(); await frame(); await k.sleep(120); };
      const clean = (g: { a: Uint8Array; w: number; h: number }, x: number, y: number) => { const at = (i: number, j: number) => (Math.min(g.h - 1, Math.max(0, j)) * g.w + Math.min(g.w - 1, Math.max(0, i))) * 4, o = at(x, y); for (const [i, j] of [[-4, 0], [4, 0], [0, -4], [0, 4], [-2, 0], [2, 0], [0, -2], [0, 2]]) { const q = at(x + i, y + j); if (Math.abs(g.a[q] - g.a[o]) > 7 || Math.abs(g.a[q + 1] - g.a[o + 1]) > 7 || Math.abs(g.a[q + 2] - g.a[o + 2]) > 7) return false; } return true; }, bluish = (g: { a: Uint8Array; w: number; h: number }, x: number, y: number) => { for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const o = (Math.min(g.h - 1, Math.max(0, y + j)) * g.w + Math.min(g.w - 1, Math.max(0, x + i))) * 4; if (g.a[o + 2] - g.a[o] > 12) return true; } return false; };
      const dirt = async (key: string) => { const p = await grab(key + '-a'); await fresh(); const q = await grab(key + '-b'); let n = 0, most = 0; const cols = new Map<number, number>(), rows = new Map<number, number>(); for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const o = (y * p.w + x) * 4, d = Math.max(Math.abs(p.a[o] - q.a[o]), Math.abs(p.a[o + 1] - q.a[o + 1]), Math.abs(p.a[o + 2] - q.a[o + 2])); if (d <= 8 || !clean(q, x, y) || bluish(p, x, y) || bluish(q, x, y)) continue; /* 藍色＝正在跑動的對齊虛線，照片都不用藍色 */ n++; most = Math.max(most, d); cols.set(x, (cols.get(x) ?? 0) + 1); rows.set(y, (rows.get(y) ?? 0) + 1); }
        const top = (m: Map<number, number>) => [...m].filter(v => v[1] > 12).sort((a, b) => b[1] - a[1]).slice(0, 6).map(v => (v[0] / p.z).toFixed(1)).join('、'); return { n, most, at: n ? `直的在 ${top(cols) || '—'}；橫的在 ${top(rows) || '—'}` : '' }; };
      /** 兩指縮放：放大 → 縮小 → 放大 → 縮小。native＝原生也收到手指 */
      const pinch = async (el: () => Element, native: boolean, rot: number) => { const q = el().getBoundingClientRect(), cx = q.left + q.width / 2, cy = q.top + q.height / 2, t = document.elementFromPoint(cx, cy) ?? el(), at = (s2: number, a: number) => { const e = 52 * s2, C = Math.cos(a) * e, S = Math.sin(a) * e; return [[cx - C, cy - S], [cx + C, cy + S]]; }, tt = (i: number, p: number[]) => new Touch({ identifier: i, target: t, clientX: p[0], clientY: p[1], pageX: p[0], pageY: p[1], radiusX: 2, radiusY: 2, force: 1 } as TouchInit);
        const fire = (type: string, p: number[][], c = 0) => { const e = p.map((v, n) => tt(n + 1, v)); t.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: e, targetTouches: e, changedTouches: [e[c] ?? tt(1, [cx, cy])] })); }, h = native ? hand([cx, cy]) : null, p0 = at(1, 0); if (h) await h.down(p0); else { fire('touchstart', p0.slice(0, 1)); fire('touchstart', p0, 1); await frame(); }
        const held = api().stage().holding as boolean; let last = 1; const spots: string[] = []; for (const to of [1.55, .62, 1.2, .45]) { for (let i = 1; i <= 37; i++) { const p = at(last + (to - last) * i / 37, rot * (last + (to - last) * i / 37 - 1)); if (h) { await sg.qaFingers({ pts: p }); h.move(p); } else fire('touchmove', p); await frame(); } last = to; if (!held) { await k.sleep(200); const d = await dirt('pt-held'); if (d.n) spots.push(`按著 ${to} 倍：${d.n} 個（差 ${d.most}；${d.at}）`); } }
        if (h) await h.up(); else fire('touchend', []); return { held, spots }; };
      const judge = async (name: string, id: string, el: () => Element, native: boolean, rot = 0) => {
        if (await pick(id) < 0 && native) { r.say(false, `${name}：原生沒準備好（${api().stage().liftWhy}）`); return; } const w0 = el().getBoundingClientRect().width, v = await pinch(el, native, rot); await k.sleep(60); api().deselect(); await k.sleep(500); const w1 = el().getBoundingClientRect().width, d = await dirt('pt-end');
        r.say(v.held === native && !v.spots.length && d.n === 0 && Math.abs(w1 / w0 - 1) > .1, `${name}（${v.held ? '原生' : '網頁'}畫，寬 ${w0.toFixed(0)}→${w1.toFixed(0)}）：放手後留下 ${d.n} 個像素${d.n ? `（差 ${d.most}；${d.at}）` : ''}${v.spots.length ? `；${v.spots.join('；')}` : ''}`); };
      const none = { imgRadius: 0, imgShadow: 0, feather: 0, imgStrokeWidth: 0, imgGlow: 0, fx: undefined };
      for (const native of [false, true]) for (const [name, st, rot] of [['一般照片', {}, 0], ['轉角度', {}, .5], ['圓角', { imgRadius: 24 }, 0], ['陰影', { imgShadow: 70 }, 0], ['羽化＋陰影', { feather: 40, imgShadow: 60 }, 0], ['圓角＋描邊＋發光', { imgRadius: 30, imgStrokeWidth: 4, imgGlow: 12 }, 0], ['濾鏡調節＋圓角', { imgRadius: 20, fx: { brightness: 20, contrast: 15 } }, 0]] as [string, any, number][]) {
        api().deselect(); api().placeFloats([{ i: 0, x: W * .3, y: H * .36, width: W * .4, height: W * .31 }]); api().styleFloat(0, { ...none, ...st }); await k.sleep(700); const id = api().floats()[0].id as string; await judge(name, id, () => one(`[data-floating-id="${id}"]`)!, native, rot); }
      /* 動得很快的當下：邊縮放邊截圖，比最近 0.15 秒內出現過的最大範圍還外面、又偏紅的＝殘影 */
      for (const native of [false, true]) { api().deselect(); api().placeFloats([{ i: 0, x: W * .3, y: H * .36, width: W * .4, height: W * .31 }]); api().styleFloat(0, none); await k.sleep(700); const id = api().floats()[0].id as string, el = one(`[data-floating-id="${id}"]`)!; if (await pick(id) < 0 && native) { r.say(false, '動的當下：原生沒準備好'); continue; }
        const q = el.getBoundingClientRect(), cx = q.left + q.width / 2, cy = q.top + q.height / 2, h = hand([cx, cy]), at = (z: number) => [[cx - 52 * z, cy], [cx + 52 * z, cy]]; if (native) await h.down(at(1)); else { h.start(at(1).slice(0, 1)); h.start(at(1)); await frame(); } const held = api().stage().holding as boolean, past: [number, number][] = []; let on = true, z = 1; const t0 = performance.now();
        const move = (async () => { while (on) { z = 1 + .55 * Math.sin((performance.now() - t0) / 130); past.push([performance.now(), z]); if (native) void sg.qaFingers({ pts: at(z) }); h.move(at(z)); await frame(); } })(); let worst = 0, seen = 0, where = ''; const p = page().getBoundingClientRect();
        for (let i = 0; i < 24; i++) { await k.sleep(37); const a0 = performance.now(), g = await grab('pt-fast'), a1 = performance.now(), from0 = past.filter(v => v[0] <= a0 - 150).length - 1, big = Math.max(...past.slice(Math.max(0, from0)).filter(v => v[0] <= a1 + 1).map(v => v[1])), /* 截圖跟計算會卡住主執行緒：把那之前最後一個位置也算進來 */ sx = g.w / (p.width + 28), L = (cx - q.width / 2 * big - p.left + 14 - 3) * sx, R2 = (cx + q.width / 2 * big - p.left + 14 + 3) * sx, T = (cy - q.height / 2 * big - p.top + 14 - 3) * sx, B = (cy + q.height / 2 * big - p.top + 14 + 3) * sx; let n = 0; const cols = new Set<number>(); for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) { if (x >= L && x <= R2 && y >= T && y <= B) continue; const o = (y * g.w + x) * 4; if (g.a[o] - g.a[o + 1] > 14) { n++; cols.add(Math.round(x / sx)); } } seen++; if (n > worst) { worst = n; where = [...cols].slice(0, 8).join('、'); } }
        on = false; await move; await h.up(); await k.sleep(400); r.say(held === native && worst === 0, `快速來回縮放的當下（${held ? '原生' : '網頁'}畫）：看了 ${seen} 張，照片外最多 ${worst} 個殘影像素${worst ? `（在 ${where}）` : ''}`); }
      api().deselect(); api().placeFloats([]); await open('layout'); all<HTMLButtonElement>('[data-layout-panel] button').filter(b => /^\d+張:/.test(b.title))[1]?.click(); await k.sleep(900); await close(); const lid = one('[data-layout-content-wrapper]')?.dataset.layoutId;
      if (!lid) r.say(false, '加不進佈局'); else { const files = [f, await paint('#14a01e'), await paint('#c8a014')]; await api().importMedia(files.slice(0, Math.max(0, files.length - api().floats().length))); await k.sleep(1200); await api().fillTestLayout(lid, files); await k.sleep(1000); api().placeFloats([]);
        for (const native of [false, true]) { api().deselect(); api().poseLayout(lid, { x: 3, y: -7, scale: .6, rot: 0 }); await k.sleep(600); await judge('整組佈局', lid, () => one(`[data-layout-content-wrapper][data-layout-id="${lid}"]`)!, native); } }
      await sg.qaFingers({ off: true }); return r.out();
    } },
    { id: 'crossPinchLines', limitSec: 420, name: '跨頁拼圖：原生放大縮小照片、佈局時，按著的畫面跟放手後比，沒有多出任何一條細線', run: async () => {
      /* 舊的比對先把 9 個像素平均再看，一個像素寬的細線會被抹掉 → 這裡逐像素找「自己不一樣、兩旁都一樣」的直線、橫線 */
      const r = report(), qa = await nativePlugin<any>('ABAIQA').catch(() => null), sg = await nativePlugin<any>('ABAICrossStage').catch(() => null); if (!qa?.screenGrab || !sg?.drive) return { ok: false, detail: '這台沒有截圖接口' };
      await start(3); const W = api().previewW, H = api().previewH, { grab, hand, pick, cx, cy } = liftRig(r, qa, sg), v = one('[data-grid-preview-viewport]')!.getBoundingClientRect();
      const lines = (p: any, q: any) => { const { w, h } = p, d = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) { const o = i * 4; d[i] = Math.min(255, Math.max(Math.abs(p.a[o] - q.a[o]), Math.abs(p.a[o + 1] - q.a[o + 1]), Math.abs(p.a[o + 2] - q.a[o + 2]))); }
        const z = w / v.width, found: string[] = [], S = 4; const px = (x: number, y: number) => (y * w + x) * 4, even = (a: number, b: number) => Math.max(Math.abs(q.a[a] - q.a[b]), Math.abs(q.a[a + 1] - q.a[b + 1]), Math.abs(q.a[a + 2] - q.a[b + 2])) < 8; /* 放手後那裡是平的、按著時卻多一條＝細線；照片本來就有的邊不算（系統快照會把網頁那層糊半個像素） */ const scan = (n: number, m: number, at: (i: number, j: number) => number, flat: (i: number, j: number) => boolean, tag: string) => { for (let i = S; i < n - S; i++) { let run = 0, best = 0, end = 0, sum = 0, peak = 0; for (let j = 0; j < m; j++) { const c = at(i, j); if (c > 10 && at(i - S, j) < 6 && at(i + S, j) < 6 && flat(i, j)) { run++; sum += c; if (run > best) { best = run; end = j; peak = sum / run; } } else { run = 0; sum = 0; } } if (best > 24 * z) found.push(`${tag}${(i / z).toFixed(1)}（長 ${(best / z).toFixed(0)}、到 ${(end / z).toFixed(0)}、差 ${peak.toFixed(0)}）`); } };
        scan(w, h, (i, j) => d[j * w + i], (i, j) => even(px(i, j), px(i - S, j)) && even(px(i, j), px(i + S, j)), '直'); scan(h, w, (i, j) => d[i * w + j], (i, j) => even(px(j, i), px(j, i - S)) && even(px(j, i), px(j, i + S)), '橫'); return found; };
      const three = async (name: string, id: string, reset: () => void, el: () => Element) => { for (const [s2, rot] of [[1.7, 0], [.5, 0], [1.31, 0], [1.2, .35]]) {
        api().deselect(); reset(); await k.sleep(600); if (await pick(id) < 0) { r.say(false, `${name}：原生沒準備好（${api().stage().liftWhy}）`); return; }
        const e0 = 58, from = [[cx - e0, cy], [cx + e0, cy]], C = Math.cos(rot) * e0 * s2, S = Math.sin(rot) * e0 * s2, to = [[cx - C, cy - S], [cx + C, cy + S]], h = hand(); await h.down(from); if (!api().stage().holding) { r.say(false, `${name}：原生沒接（${api().stage().liftWhy}）`); await h.up(); await k.sleep(500); continue; }
        h.move(from.map(([x, y]) => [x + 9, y])); await sg.drive({ from, to, ms: 500 }); await k.sleep(250); const held = await grab('ln-held'); await h.up(); await k.sleep(500); const b = el().getBoundingClientRect(); api().deselect(); await k.sleep(600); const f = lines(held, await grab('ln-end'));
        r.say(!f.length, `${name} ${s2} 倍${rot ? '＋轉角度' : ''}：多出 ${f.length} 條細線${f.length ? `：${f.slice(0, 6).join('、')}；物件左上右下 ${[b.left - v.left, b.top - v.top, b.right - v.left, b.bottom - v.top].map(n => n.toFixed(1)).join(',')}` : ''}`); } };
      { const w = 300, h = 300, base = new Uint8Array(w * h * 4).fill(200), bad = base.slice(); for (let y = 40; y < 260; y++) bad[(y * w + 150) * 4] = 184; r.say(lines({ w, h, a: bad }, { w, h, a: base }).length === 1, '自我驗證：畫一條只差 16 階、一個像素寬的淡線，抓得到'); }
      await qa.whitePause?.({ on: true }); try {
        const spots = [{ i: 0, x: W * .06, y: H * .08, width: W * .5, height: W * .4 }, { i: 1, x: W * .27, y: H * .33, width: W * .46, height: W * .4 }, { i: 2, x: W * .5, y: H * .52, width: W * .45, height: W * .4 }], none = { feather: 0, imgShadow: 0, imgRadius: 0, imgStrokeWidth: 0, imgGlow: 0, fx: undefined };
        for (const [name, st] of [['照片', {}], ['陰影', { imgShadow: 70 }], ['羽化＋陰影', { feather: 40, imgShadow: 60 }], ['圓角＋描邊＋發光', { imgRadius: 30, imgStrokeWidth: 4, imgGlow: 12 }]] as [string, any][]) { api().placeFloats(spots); const id = api().floats()[1].id as string; await three(name, id, () => { api().placeFloats(spots); api().styleFloat(1, { ...none, ...st }); }, () => one(`[data-floating-id="${id}"]`)!); }
        api().deselect(); api().styleFloat(1, none); const files = (window as any).__abaiQAFiles(); await open('layout'); all<HTMLButtonElement>('[data-layout-panel] button').filter(b => /^\d+張:/.test(b.title))[1]?.click(); await k.sleep(900); await close(); const lid = one('[data-layout-content-wrapper]')?.dataset.layoutId;
        if (!lid) r.say(false, '加不進佈局'); else { await api().fillTestLayout(lid, files); await k.sleep(1200); await three('佈局', lid, () => { api().placeFloats(spots.slice(0, 1)); api().poseLayout(lid, { x: 3, y: -7, scale: .6, rot: 0 }); }, () => one(`[data-layout-content-wrapper][data-layout-id="${lid}"]`)!); }
      } finally { await qa.whitePause?.({ on: false }); await sg.qaFingers({ off: true }); }
      return r.out();
    } },
    { id: 'crossKeepPick', limitSec: 120, name: '跨頁拼圖：選著東西時長按旁邊、拖動它（從佈局、空白處開始拖），都不會取消選取；快速點空白才會', run: async () => {
      const r = report(); await start(1); await open('layout'); all<HTMLButtonElement>('[data-layout-panel] button').filter(b => /^\d+張:/.test(b.title))[2]?.click(); await k.sleep(900); await close(); await k.sleep(300);
      const W = api().previewW, H = api().previewH; api().placeFloats([{ i: 0, x: W * .3, y: H * .3, width: W * .34, height: W * .3 }]); api().deselect(); await k.sleep(500);
      const picked = () => !!one('[data-cross-photo-tool="photo-style"]') && all('[data-layout-chrome-box]').length === 0, mid = () => { const q = one('[data-floating-id]')!.getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2 }; };
      const p = one('[data-page-id]')!.getBoundingClientRect(), spots = { 照片旁邊的佈局: { x: p.left + p.width * .82, y: p.top + p.height * .78 }, 頁面外面的空白: { x: innerWidth / 2, y: p.bottom + 26 }, 照片上: mid() };
      const press = async (at: { x: number; y: number }, ms: number, path: [number, number][] = []) => { const target = (document.elementFromPoint(at.x, at.y) ?? document.body) as HTMLElement; const fire = (kind: 'start' | 'move' | 'end', x: number, y: number) => { const t = new Touch({ identifier: 7, target, clientX: x, clientY: y, pageX: x, pageY: y, radiusX: 2, radiusY: 2, force: 1 } as TouchInit), on = kind === 'end' ? [] : [t];
          target.dispatchEvent(new PointerEvent(kind === 'start' ? 'pointerdown' : kind === 'move' ? 'pointermove' : 'pointerup', { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y })); target.dispatchEvent(new TouchEvent('touch' + kind, { bubbles: true, cancelable: true, touches: on, targetTouches: on, changedTouches: [t] })); };
        fire('start', at.x, at.y); let [x, y] = [at.x, at.y]; for (const [dx, dy] of path) { x = at.x + dx; y = at.y + dy; fire('move', x, y); await frame(); } await k.sleep(ms); fire('end', x, y); await k.sleep(420); };
      const pick = async () => { if (picked()) return; api().deselect(); await k.sleep(200); await press(mid(), 40); }; await pick(); r.say(picked(), '點照片：選中照片');
      for (const [name, at] of Object.entries(spots)) { await pick(); await press(at, 750); r.say(picked(), `長按${name}：還選著照片`); await pick(); const q = name === '照片上' ? mid() : at; await press(q, 60, Array.from({ length: 16 }, (_, i) => [i * 3, i * 2] as [number, number])); r.say(picked(), `從${name}拖動：還選著照片`);
        await pick(); const q2 = name === '照片上' ? mid() : at; await press(q2, 30, [...Array.from({ length: 10 }, (_, i) => [i * 3, 0] as [number, number]), ...Array.from({ length: 10 }, (_, i) => [27 - i * 3, 0] as [number, number])]); r.say(picked(), `從${name}拖出去又拖回來：還選著照片`); }
      await pick(); await press(spots.頁面外面的空白, 40); r.say(!picked(), '快速點空白：取消選取'); /* 小照片：點在四角圓點、四邊長條上（感應範圍比看到的大），都還選著 */
      api().placeFloats([{ i: 0, x: W * .4, y: H * .4, width: 74, height: 64 }]); await k.sleep(400); await pick(); await k.sleep(400); const lostAt: string[] = []; let knobs = 0;
      const all4 = () => [...all('[data-stretch-handle]'), ...all('.cursor-nwse-resize'), ...all('.cursor-nesw-resize')].filter(e => e.getBoundingClientRect().width > 0);
      for (let n = 0; n < all4().length && n < 8; n++) { const q = all4()[n].getBoundingClientRect(); knobs++; await press({ x: q.left + q.width / 2, y: q.top + q.height / 2 }, 50); if (!picked()) { lostAt.push(`第 ${n + 1} 個把手`); await pick(); await k.sleep(300); } }
      r.say(knobs >= 8 && !lostAt.length, `小照片：點 ${knobs} 個把手（要 8），取消選取 ${lostAt.length} 次${lostAt.length ? `：${lostAt.join('、')}` : ''}`);
      return r.out();
    } },
    { id: 'crossStyleMove', limitSec: 150, name: '跨頁拼圖：套了樣式的照片移動、縮放時不重畫、一樣順；羽化拖起來連續變化，不會一格一格跳', run: async () => {
      /* 測試工具每 0.1 秒截一次整個畫面（查有沒有變白），那一格會慢：量流暢度時先停 */
      const qa = await nativePlugin<any>('ABAIQA').catch(() => null); await qa?.whitePause?.({ on: true }); try {
      const r = report(), g = window as any; await start(1); const W = api().previewW, H = api().previewH, box = { i: 0, x: W * .25, y: H * .3, width: W * .5, height: W * .42 }, view = one('[data-grid-preview-viewport]')!.getBoundingClientRect(), cx = view.left + view.width / 2, cy = view.top + view.height * .4;
      const styles: [string, any][] = [['沒有樣式', {}], ['陰影', { imgShadow: 70 }], ['羽化＋陰影', { feather: 40, imgShadow: 60 }], ['圓角＋描邊＋發光', { imgRadius: 30, imgStrokeWidth: 4, imgGlow: 12 }], ['濾鏡調節＋圓角', { imgRadius: 20, fx: { brightness: 20, contrast: 15 } }]];
      const p95 = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) * .95)]; let base = 0;
      for (const [name, st] of styles) { api().placeFloats([box]); api().deselect(); await k.sleep(200); api().styleFloat(0, { feather: 0, imgShadow: 0, imgRadius: 0, imgStrokeWidth: 0, imgGlow: 0, fx: undefined, ...st }); await k.sleep(900); const q = one('[data-floating-id]')!.getBoundingClientRect(); await k.tapAt(q.left + q.width / 2, q.top + q.height / 2); await k.sleep(700);
        const target = (document.elementFromPoint(cx, cy) ?? document.body) as HTMLElement, t = (id: number, x: number, y: number) => new Touch({ identifier: id, target, clientX: x, clientY: y, pageX: x, pageY: y, radiusX: 2, radiusY: 2, force: 1 } as TouchInit), fire = (type: string, pts: [number, number][], c = 0) => { const e = pts.map(([x, y], i) => t(i + 1, x, y)); target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: e, targetTouches: e, changedTouches: [e[c] ?? t(1, cx, cy)] })); };
        const gaps: number[] = [], busy: string[] = []; let last = 0; const probe = startFrameProbe(); probe.begin(); const step = async () => { const now = await frame(), w = probe.end() as Record<string, any>; if (last) { gaps.push(now - last); if (now - last > 20 && busy.length < 8) busy.push(`${gaps.length - 1}（${Object.entries(w).filter(([, q]) => q).map(([q, z]) => `${q} ${typeof z === 'object' ? `${z.count}次${(+z.ms).toFixed(0)}ms` : z}`).join('、') || '沒有繪圖'}；${api().stage().holding ? '原生拿著' : api().stage().liftWhy || '網頁'}）`); } last = now; probe.begin(); };
        fire('touchstart', [[cx - 60, cy]]); fire('touchstart', [[cx - 60, cy], [cx + 60, cy]], 1); await step(); g.__abaiStyledDraws = 0; for (let i = 1; i <= 90; i++) { const z = 1 + .75 * Math.sin(i / 90 * Math.PI * 2) * (i < 45 ? .55 : .45); fire('touchmove', [[cx - 60 * z, cy], [cx + 60 * z, cy]]); await step(); } const zoomDraws = g.__abaiStyledDraws; fire('touchend', [[cx - 60, cy]]); fire('touchend', []); await k.sleep(500);
        last = 0; fire('touchstart', [[cx, cy]]); await step(); g.__abaiStyledDraws = 0; for (let i = 1; i <= 70; i++) { fire('touchmove', [[cx + 50 * Math.sin(i / 11), cy + 40 * Math.sin(i / 17)]]); await step(); } const dragDraws = g.__abaiStyledDraws; fire('touchend', []); probe.end(); probe.close(); await k.sleep(300);
        const v = p95(gaps); if (!base) base = v; r.say(zoomDraws === 0 && dragDraws === 0, `${name}：縮放 90 格重畫 ${zoomDraws} 次、移動 70 格重畫 ${dragDraws} 次（都要 0）`); r.say(v < Math.max(20, base * 1.25), `${name}：95% 的格在 ${v.toFixed(1)} 毫秒內（沒樣式 ${base.toFixed(1)}）`); if (v >= Math.max(20, base * 1.25)) r.note(`（${name}慢的格：${gaps.map((q, i) => [i, q]).filter(q => q[1] > 20).slice(0, 24).map(q => `${q[0]}:${q[1].toFixed(0)}`).join(' ')}；前 90 格是縮放、後 70 格是移動；那幾格在做：${busy.join('、')}）`); }
      const { previewMask } = await import('./layoutImageShape'), sum = (f: number) => { const m = previewMask(1.2, 0, f), a = m.getContext('2d')!.getImageData(0, 0, m.width, m.height).data; let n = 0; for (let i = 3; i < a.length; i += 4) n += a[i]; return n / (a.length / 4) / 255; };
      let same = 0, jump = 0, prev = sum(0); for (let f = .5; f <= 100; f += .5) { const v = sum(f); if (Math.abs(v - prev) < 1e-5) same++; jump = Math.max(jump, Math.abs(v - prev)); prev = v; } r.say(same <= 2 && jump < .012, `羽化 200 段：跟前一段一模一樣 ${same} 段（要 ≤2）、一次最多變 ${(jump * 100).toFixed(2)}%`);
      return r.out(); } finally { await qa?.whitePause?.({ on: false }); }
    } },
    { id: 'crossZoomJitter', limitSec: 240, name: '跨頁拼圖：放大縮小預覽時，每個物件跟頁面一起縮放，不各自抖動（量真的畫面上的邊，精準到十分之一像素）', run: async () => {
      const r = report(), qa = await nativePlugin<any>('ABAIQA').catch(() => null), sg = await nativePlugin<any>('ABAICrossStage').catch(() => null); if (!qa?.screenGrab || !sg?.stats) return { ok: false, detail: '這台沒有截圖接口' };
      const solid = () => new Promise<File>(done => { const c = document.createElement('canvas'); c.width = c.height = 1200; const g = c.getContext('2d')!; g.fillStyle = '#101010'; g.fillRect(0, 0, 1200, 1200); c.toBlob(b => done(new File([b!], 'qa-ink.png', { type: 'image/png' })), 'image/png'); });
      await start(1); const f = await solid(); api().placeFloats([]); await k.sleep(200); await api().importMedia([f, f, f]); await wait(() => api().floats().length === 3); await k.sleep(600); const W = api().previewW, H = api().previewH;
      const list = [{ i: 0, x: W * .0913, y: H * .1137, width: W * .2371, height: W * .2371 }, { i: 1, x: W * .4117, y: H * .1137, width: W * .1973, height: W * .2371 }, { i: 2, x: W * .6931, y: H * .1137, width: W * .2219, height: W * .2371 }]; api().placeFloats(list); await k.sleep(300); api().styleFloat(2, { imgRadius: 6 }); api().deselect();
      const page = () => one('[data-page-id]')!.getBoundingClientRect();
      const pass = async (native: boolean) => { await k.sleep(600); const up = await wait(() => api().stage().ready(), 9000); if (native && !up) { r.say(false, `原生的圖沒準備好（${api().stage().why}）`); return; }
        const hand = zoomHand(sg, native), err: number[][] = list.map(() => []); await hand.down(); await k.sleep(120); if (native) r.say(api().stage().showing > 0, `交給原生顯示（${api().stage().why || '接了'}）`);
        for (let i = 1; i <= 34; i++) { hand.move(1 - i * .0031); await k.sleep(native ? 90 : 40); await frame(); let L0: number, z: number, top: number; if (native) { const q = (await sg.stats()).pose; L0 = q.x; z = q.z; top = q.y; } else { const p = page(); L0 = p.left; z = p.width / W; top = p.top; }
          const s = await qa.screenGrab({ key: 'jit', x: 0, y: Math.round(top + (list[0].y + list[0].height * .5) * z) - 4, w: innerWidth, h: 12, hd: true, pixels: true }), a = Uint8Array.from(atob(s.px), c => c.charCodeAt(0)), sx = s.w / innerWidth, mid = Math.floor(s.h / 2) * s.w, ink = (x: number) => Math.max(0, Math.min(1, (255 - a[(mid + x) * 4]) / 239));
          list.forEach((o, n) => { const L = (L0 + o.x * z) * sx, R = (L0 + (o.x + o.width) * z) * sx, m = Math.round((L + R) / 2); let l = 0; for (let x = Math.floor(L) - 6; x < m; x++) l += ink(x); err[n].push(m - l - L); }); }
        await hand.up(); await k.sleep(900);
        /* 整體的偏差（量的那一格跟畫面差一格）先扣掉，剩下的才是各動各的 */
        const all3 = err[0].map((_, i) => (err[0][i] + err[1][i] + err[2][i]) / 3), rms = (e: number[]) => { const m = e.reduce((x, y) => x + y, 0) / e.length; return { rms: Math.sqrt(e.reduce((x, y) => x + (y - m) ** 2, 0) / e.length), range: Math.max(...e) - Math.min(...e) }; };
        const own = err.map(e => rms(e.map((v, i) => v - all3[i]))), sum = rms(all3), text = own.map((v, n) => `第 ${n + 1} 張 ${v.range.toFixed(2)}`).join('、');
        if (native) r.say(own.every(v => v.range < .3) && sum.range < .4, `原生：各自抖 ${text} 像素（要 <0.3）；整體 ${sum.range.toFixed(2)}`); else r.note(`網頁自己縮放（以前）：各自抖 ${text} 像素；整體 ${sum.range.toFixed(2)}`); };
      await pass(false); await pass(true); return r.out();
    } },
    { id: 'crossStageZoom', limitSec: 200, name: '跨頁拼圖：整個預覽由原生縮放，一秒 120 格；開始、結束那一格看不出換手，頁面下方按鈕一起動', run: async () => {
      const r = report(), qa = await nativePlugin<any>('ABAIQA').catch(() => null), sg = await nativePlugin<any>('ABAICrossStage').catch(() => null); if (!qa?.screenGrab || !sg?.stats) return { ok: false, detail: '這台沒有截圖接口' };
      await start(3); const W = api().previewW, H = api().previewH; api().placeFloats([{ i: 0, x: W * .1, y: H * .1, width: W * .5, height: W * .4 }, { i: 1, x: W * .4, y: H * .45, width: W * .5, height: W * .5 }, { i: 2, x: W * 1.1, y: H * .3, width: W * .7, height: W * .6 }]); api().styleFloat(1, { imgShadow: 70, imgRadius: 30, imgStrokeWidth: 3 }); api().addText({ y: 20, height: 60 }); await k.sleep(700); await close(); api().addPage(); await k.sleep(1200); api().deselect(); await k.sleep(60);
      const t0 = performance.now(), up = await wait(() => api().stage().ready(), 12000), info = (window as any).__abaiStage, tell = (v: any) => v ? `${v.size} 畫 ${v.paint.toFixed(0)}、全部 ${v.all.toFixed(0)}、原生 ${v.native.toFixed(0)} 毫秒、${v.mb.toFixed(0)}MB` : '沒有'; r.say(up, `停手後 ${(performance.now() - t0).toFixed(0)} 毫秒準備好（整頁 ${tell(info?.page)}；特寫 ${tell(info?.close)}${api().stage().why}）`); if (!up) return r.out();
      const v = workRect(one('[data-grid-preview-viewport]')!), grab = async (key: string) => { const s = await qa.screenGrab({ key, x: v.left, y: v.top, w: v.width, h: v.height - 4, hd: true, pixels: true }); return { w: s.w as number, h: s.h as number, a: Uint8Array.from(atob(s.px), c => c.charCodeAt(0)) }; };
      const apart = (p: any, q: any) => { let sum = 0, bad = 0, n = 0, bx = [1e9, 1e9, 0, 0]; const at = (o: any, x: number, y: number, c: number) => { let t = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) t += o.a[((y + j) * o.w + x + i) * 4 + c]; return t / 9; }; for (let y = 3; y < p.h - 3; y += 3) for (let x = 3; x < p.w - 3; x += 3) { let d = 0; for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(at(p, x, y, c) - at(q, x, y, c))); sum += d; n++; if (d > 16) { bad++; bx = [Math.min(bx[0], x), Math.min(bx[1], y), Math.max(bx[2], x), Math.max(bx[3], y)]; } } return { mean: sum / n, bad: bad / n * 100, where: bad ? `，在 ${bx.map(v => (v / p.w * v0).toFixed(0)).join(',')}` : '' }; }, v0 = innerWidth;
      await qa.whitePause?.({ on: true }); try {
        for (const goals of [[1.6, .75, 1.25], [.5, .3, 1.1]]) { await wait(() => api().stage().ready(), 9000); const before = await grab('stage-before'), hand = zoomHand(sg, true); await hand.down(); await k.sleep(200); const on = await grab('stage-on'), d = apart(before, on); r.say(api().stage().showing > 0 && d.mean < 1.2 && d.bad < .8, `接手那一格：跟原來差 ${d.mean.toFixed(2)}、明顯不同 ${d.bad.toFixed(2)}%${d.where}（${api().stage().why || '接了'}）`);
          let z = 1; for (const g of goals) { const a = z; for (let i = 1; i <= 45; i++) { z = a + (g - a) * i / 45; hand.move(z); await frame(); } } await hand.up(); const done = await wait(() => !api().stage().showing, 3000); await k.sleep(34); const s = await sg.stats(); if (!s.pose) { r.say(false, `原生那一層不見了（${api().stage().why}；圖 ${s.pages} 頁、可用記憶體 ${await k.memMB()}MB）`); break; } await k.sleep(500); const after = await grab('stage-after');
          const p = one('[data-page-id]')!.getBoundingClientRect(), off = Math.max(Math.abs(p.left - s.pose.x), Math.abs(p.top - s.pose.y), Math.abs(p.width - W * s.pose.z)); r.say(done && !(await sg.stats()).showing && off < .5, `放手後：網頁跟原生停在同一個位置（差 ${off.toFixed(2)} 點）、那一層收掉了`);
          r.note(`圖 ${s.pages} 頁共 ${s.mb.toFixed(0)}MB`); r.say(s.mb < 170, `圖佔的記憶體 ${s.mb.toFixed(0)}MB（要 <170）`); await wait(() => api().stage().ready(), 9000);
          const h2 = zoomHand(sg, true); await h2.down(); await k.sleep(200); const e = apart(after, await grab('stage-again')); r.say(e.mean < 1.2 && e.bad < .8, `放手後的畫面跟原生那層一樣（差 ${e.mean.toFixed(2)}、${e.bad.toFixed(2)}%）`); await h2.up(); await k.sleep(900); }
        /* 分割線：縮放途中跟停著時一樣是深色（曾經變白） */
        { await wait(() => api().stage().ready(), 9000); const h = zoomHand(sg, true); await h.down(); for (let i = 1; i <= 20; i++) { h.move(1 - i * .02); await frame(); } await k.sleep(250); const p = (await sg.stats()).pose, g = await grab('stage-seam'), x = Math.round((p.x + W * p.z - v.left) * g.w / v.width), y = Math.round((p.y + H * p.z * .5 - v.top) * g.w / v.width); let dark = 255; for (let i = -3; i <= 3; i++) { const o = (y * g.w + x + i) * 4; dark = Math.min(dark, Math.max(g.a[o], g.a[o + 1], g.a[o + 2])); } r.say(dark < 40, `縮放途中分割線的顏色 ${dark}（0＝黑、255＝白，要 <40）`); await h.up(); await k.sleep(900); }
        /* 頁面按鈕：重建過（新增頁面、開關欄位）之後縮放，也要一直在原生那一層上面 */
        { api().pageAction(0, 'right'); await k.sleep(1500); await open('ratio'); await close(); await wait(() => api().stage().ready(), 9000); const h = zoomHand(sg, true); await h.down(); for (let i = 1; i <= 10; i++) { h.move(1 - i * .01); await frame(); } await k.sleep(120); const st2 = await sg.stats(), g = st2.buttons, on = st2.showing; r.say(on && !!g && g.above && g.buttons >= 3, `縮放途中頁面按鈕：${g ? `${g.buttons} 顆、${g.above ? '在最上面' : '被蓋住'}` : '讀不到'}`); await h.up(); await k.sleep(900); }
        /* 剛取消選取就馬上縮放：畫面沒變，原生一樣要接得到 */
        { await wait(() => api().stage().ready(), 9000); const q = one('[data-floating-id]')!.getBoundingClientRect(); await k.tapAt(q.left + q.width / 2, q.top + q.height / 2); await k.sleep(1500); api().deselect(); await k.sleep(60); const h = zoomHand(sg, true); await h.down(); await k.sleep(60); r.say(api().stage().showing > 0, `取消選取後 60 毫秒就縮放：原生${api().stage().showing > 0 ? '有接到' : '沒接到（' + api().stage().why + '）'}`); await h.up(); await k.sleep(900); }
        /* 流暢度：這一次不截圖（截圖會讓主執行緒停 0.2 秒以上） */
        for (let n = 0; n < 2; n++) { await wait(() => api().stage().ready(), 9000); const h = zoomHand(sg, true); await h.down(); let z = 1; for (const g of [2.8, .4, 1]) { const a = z; for (let i = 1; i <= 50; i++) { z = a + (g - a) * i / 50; h.move(z); await frame(); } } await h.up(); await wait(() => !api().stage().showing, 3000); const s = await sg.stats(), max = Math.min(120, s.maxHz), rate = s.ticks / s.ms * 1000;
          r.say(s.lowPower || rate > max * .93 && s.slowest < 26, `第 ${n + 1} 次來回縮放：每秒 ${rate.toFixed(0)} 格（上限 ${max}${s.lowPower ? '、省電模式' : ''}）、最久一格 ${s.slowest.toFixed(0)} 毫秒、每格算 ${s.work.toFixed(1)} 毫秒${s.hitches.length ? `；慢的格 ${s.hitches.slice(0, 12).map((v: number[]) => `${v[0].toFixed(0)}ms處${v[1].toFixed(0)}`).join('、')}` : ''}`); await k.sleep(700); }
      } finally { await qa.whitePause?.({ on: false }); await sg.qaFingers({ off: true }); }
      return r.out();
    } },
    { id: 'crossZoomLayout', limitSec: 160, name: '跨頁拼圖：放滿照片的佈局（一大兩小、無縫、中間有小方塊）放大、縮小時不會多出一塊、沒有黑線', run: async () => {
      const r = report(), qa = await nativePlugin<any>('ABAIQA').catch(() => null), sg = await nativePlugin<any>('ABAICrossStage').catch(() => null); if (!qa?.screenGrab || !sg?.stats) return { ok: false, detail: '這台沒有截圖接口' };
      const v = { left: 0, top: 0, width: 0, height: 0 };
      const grab = async (key: string) => { const s = await qa.screenGrab({ key, x: v.left, y: v.top, w: v.width, h: v.height - 4, hd: true, pixels: true }); return { w: s.w as number, h: s.h as number, a: Uint8Array.from(atob(s.px), c => c.charCodeAt(0)) }; };
      /* 3×3 平均再比；另外找「整排都不一樣」的橫線、直線（多出一塊、黑線都會變成一整排） */
      const apart = (p: any, q: any) => { const at = (o: any, x: number, y: number, c: number) => { let t = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) t += o.a[((y + j) * o.w + x + i) * 4 + c]; return t / 9; }; let sum = 0, n = 0, bad = 0; const rows = new Map<number, number>(), cols = new Map<number, number>();
        /* 一整條：至少 3 個取樣點厚（6 個像素＝2 點）才算「多出一塊」；一兩個像素的邊緣是系統快照把網頁那層糊開半個像素 */
        const thick = (m: Map<number, number>, full: number) => { let most = 0; for (const y of m.keys()) most = Math.max(most, Math.min(m.get(y) ?? 0, m.get(y + 2) ?? 0, m.get(y + 4) ?? 0)); return most / full; }; for (let y = 2; y < p.h - 2; y += 2) for (let x = 2; x < p.w - 2; x += 2) { let d = 0; for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(at(p, x, y, c) - at(q, x, y, c))); sum += d; n++; if (d > 22) { bad++; rows.set(y, (rows.get(y) ?? 0) + 1); cols.set(x, (cols.get(x) ?? 0) + 1); } } const row = thick(rows, p.w / 2), col = thick(cols, p.h / 2); return { mean: sum / n, bad: bad / n * 100, line: Math.max(row, col) * 100, where: [...rows.keys()].length ? `，高 ${(Math.min(...rows.keys()) / p.w * v.width).toFixed(0)}～${(Math.max(...rows.keys()) / p.w * v.width).toFixed(0)}` : '' }; };
      const touched = realTouches(); await qa.whitePause?.({ on: true });
      try { for (const pick of [0, 1, 2]) {
        await start(3); const files = (window as any).__abaiQAFiles(), box = workRect(one('[data-grid-preview-viewport]')!); Object.assign(v, { left: box.left, top: box.top, width: box.width, height: box.height }); await open('layout'); const b = all<HTMLButtonElement>('[data-layout-panel] button').filter(b => /^3張:/.test(b.title))[pick]; if (!b) { r.note(`第 ${pick + 1} 種三格佈局沒有`); continue; } b.click(); await k.sleep(900); await close(); const id = [...all<HTMLElement>('[data-layout-content-wrapper]')].pop()?.dataset.layoutId; if (!id) { r.say(false, '加不進佈局'); break; }
        await api().importMedia(files.slice(0, files.length - api().floats().length)); await k.sleep(1500); await api().fillTestLayout(id, files); await k.sleep(1200); if (pick === 1) { api().patchLayout(id, { seamless: true }); await k.sleep(900); } api().deselect(); await k.sleep(900);
        for (const z of [1.8, .55, 1.31, .82]) {
          await wait(() => api().stage().ready(), 9000); const h = zoomHand(sg, true), now = one('[data-page-id]')!.getBoundingClientRect().width / api().previewW, g = z / now; await h.down(); for (let i = 1; i <= 16; i++) { h.move(1 + (g - 1) * i / 16); await frame(); } const t0 = performance.now(); await h.up(); await wait(() => !api().stage().showing, 3000); await k.sleep(1100); await wait(() => api().stage().ready(), 9000); const readyMs = performance.now() - t0;
          const rest = await grab('zl-rest'), h2 = zoomHand(sg, true); await h2.down(); await k.sleep(200); const on = api().stage().showing > 0, held = await grab('zl-on'), d = apart(rest, held); await h2.up(); await k.sleep(700); const at = one('[data-page-id]')!.getBoundingClientRect().width / api().previewW;
          r.say(on && d.mean < 1.5 && d.bad < .9 && d.line < 12, `${b.title.replace('3張: ', '')}${pick === 1 ? '（無縫）' : ''} ${at.toFixed(2)} 倍：換手差 ${d.mean.toFixed(2)}、明顯不同 ${d.bad.toFixed(2)}%、最長一條 ${d.line.toFixed(0)}%${d.where}、放手後 ${readyMs.toFixed(0)} 毫秒準備好${on ? '' : `（原生沒接：${api().stage().why}；${(((window as any).__abaiStageLog ?? []) as [number, string][]).filter(v => v[0] > t0).slice(-16).map(v => `${v[0] - Math.round(t0)} ${v[1]}`).join(' | ')}）`}${d.mean > 20 ? `；${tinyShot(rest)}${tinyShot(held)}顯示卡重啟 ${(window as any).__abaiSeamLost ?? 0} 次；佈局 ${JSON.stringify(api().layouts())}；現在 ${Math.round(performance.now())}ms、${touched.text()}；${touched.presses()}；蓋著 ${touched.over([[v.left + v.width * .3, v.top + v.height * .3], [v.left + v.width * .5, v.top + v.height * .5], [v.left + v.width * .5, v.top + v.height * .75]]).join('；') || '沒有'}` : ''}`);
        }
        { const w = one('[data-page-id]')!.getBoundingClientRect().width / api().previewW, h = zoomHand(sg, true); await wait(() => api().stage().ready(), 9000); await h.down(); for (let i = 1; i <= 10; i++) { h.move(1 + (1 / w - 1) * i / 10); await frame(); } await h.up(); await k.sleep(900); }
      } } finally { touched.stop(); await qa.whitePause?.({ on: false }); await sg.qaFingers({ off: true }); }
      r.note(touched.text()); return r.out();
    } },
    { id: 'crossZoomStress', limitSec: 420, name: '跨頁拼圖：放滿照片的佈局（一般、無縫）連續放大縮小很多次，照片不能有任何一刻消失', run: async () => {
      /* 12/29：crossZoomLayout 有一次抓到無縫佈局縮放後整片照片不見約 3 秒、自己回來。偶發的要多做幾次、放手後一路盯著看 */
      const r = report(), g = window as any, qa = await nativePlugin<any>('ABAIQA').catch(() => null), sg = await nativePlugin<any>('ABAICrossStage').catch(() => null); if (!qa?.screenGrab || !sg?.stats) return { ok: false, detail: '這台沒有截圖接口' };
      const v = workRect(one('[data-grid-preview-viewport]') ?? document.body); let looks = 0, last: any = null; const touched = realTouches();
      /** 出事時把那張畫面縮成寬 48 點附在結果裡（RGB、base64） */
      const tiny = () => tinyShot({ w: last.w, h: last.h, a: Uint8Array.from(atob(last.px), c => c.charCodeAt(0)) }), shape = () => JSON.stringify(api().layouts());
      try { for (const seam of [true, false]) {
        await start(3); Object.assign(v, workRect(one('[data-grid-preview-viewport]')!)); await open('layout'); all<HTMLButtonElement>('[data-layout-panel] button').filter(b => /^3張:/.test(b.title))[1]?.click(); await k.sleep(900); await close(); const id = [...all<HTMLElement>('[data-layout-content-wrapper]')].pop()?.dataset.layoutId; if (!id) { r.say(false, '加不進佈局'); break; }
        const files = g.__abaiQAFiles(); await api().importMedia(files.slice(0, files.length - api().floats().length)); await k.sleep(1500); await api().fillTestLayout(id, files); await k.sleep(1200); if (seam) { api().patchLayout(id, { seamless: true }); await k.sleep(900); } api().deselect(); await k.sleep(1200);
        /** 三個格子中間各取一小塊的平均顏色（佈局座標 → 現在螢幕上的位置） */
        const spots = [[.5, .75], [.25, .25], [.75, .25]], see = async () => { const q = one(`[data-layout-content-wrapper][data-layout-id="${id}"]`)!.getBoundingClientRect(), vw = { l: v.left, t: v.top, r: v.left + v.width, b: v.top + v.height - 4 }, s2 = await qa.screenGrab({ key: 'st', x: vw.l, y: vw.t, w: vw.r - vw.l, h: vw.b - vw.t, pixels: true }), a = Uint8Array.from(atob(s2.px), c => c.charCodeAt(0)), z = s2.w / (vw.r - vw.l); looks++; last = s2;
          return spots.map(([x, y]) => { const X = q.left + q.width * x, Y = q.top + q.height * y; if (X < vw.l + 12 || X > vw.r - 12 || Y < vw.t + 12 || Y > vw.b - 12) return null; const m = [0, 0, 0]; let n = 0; for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) { const o = (Math.round((Y - vw.t) * z + j) * s2.w + Math.round((X - vw.l) * z + i)) * 4; for (let c = 0; c < 3; c++) m[c] += a[o + c]; n++; } return m.map(c => c / n); }); };
        const q0 = one(`[data-layout-content-wrapper][data-layout-id="${id}"]`)!.getBoundingClientRect(), cover = touched.over(spots.map(([x, y]) => [q0.left + q0.width * x, q0.top + q0.height * y] as [number, number]));
        r.say(!cover.length, `${seam ? '無縫' : '一般'}：開始前照片上面沒有別的東西${cover.length ? `，卻蓋著 ${cover.join('；')}；${touched.presses()}` : ''}`);
        const base = await see(), was = shape(), first = tiny(), gone: string[] = []; g.__abaiFilmLog = [];
        for (const [turn, z] of [1.8, .55, 1.31, .82, 2.2, .6, 1.31, .9, 1.7, .5, 1.31, .82].entries()) { const now = one('[data-page-id]')!.getBoundingClientRect().width / api().previewW, f = z / now, h = zoomHand(sg, true); await wait(() => api().stage().ready(), 4000); await h.down(); for (let i = 1; i <= 16; i++) { h.move(1 + (f - 1) * i / 16); await frame(); } const t0 = performance.now(); await h.up(); await wait(() => !api().stage().showing, 3000);
          const bad: string[] = []; while (performance.now() - t0 < 2600) { const t = performance.now(), m = await see(); m.forEach((c, i) => { const b = base[i]; if (c && b && Math.max(...c.map((x, j) => Math.abs(x - b[j]))) > 45) bad.push(`${Math.round(t - t0)}ms 第 ${i + 1} 格 ${c.map(x => Math.round(x)).join(',')}（原本 ${b.map(x => Math.round(x)).join(',')}）`); }); await k.sleep(60); }
          if (bad.length) { const log = (g.__abaiFilmLog as any[]).filter(e => e.t > t0 - 600).slice(-14).map(e => `${Math.round(e.t - t0)} ${e.ev}${((e.px || 0) / 1e6).toFixed(1)}M ${e.sig ?? ''}`).join(' | '), cv = all<HTMLCanvasElement>('[data-layout-photo-clip] canvas').map(c => `${c.width}x${c.height}${c.style.display === 'none' ? '藏' : ''}${c.style.visibility === 'hidden' ? '隱' : ''}`).join('、'); gone.push(`第 ${turn + 1} 次（${z} 倍）看到 ${bad.length} 次：${bad.slice(0, 3).join('；')}…${bad[bad.length - 1]}；畫布 ${cv}；畫了 ${log}；顯示卡重啟 ${g.__abaiSeamLost ?? 0} 次；現在 ${Math.round(performance.now())}ms、${touched.text()}；${touched.presses()}；佈局${shape() === was ? '沒變' : `變了 ${was} → ${shape()}`}；${gone.length ? '' : first}${tiny()}`); } }
        r.say(!gone.length, `${seam ? '無縫' : '一般'}佈局連續縮放 12 次：照片不見 ${gone.length} 次${gone.length ? `：${gone.slice(0, 3).join(' ／／ ')}` : ''}`);
      } } finally { touched.stop(); delete g.__abaiFilmLog; await sg.qaFingers({ off: true }); }
      r.note(`總共看了 ${looks} 張、${touched.text()}`); return r.out();
    } },
    /* 1/1 使用者錄影：一頁疊三十幾張照片之後縮放掉到 20～30 格；連點符號也卡。這裡量「很多東西」時每一步花多久 */
    { id: 'crossHeavy', limitSec: 420, name: '跨頁拼圖：一頁 36 張照片＋60 個符號，縮放、拖動、連續新增、復原都要順，記憶體不疊高', run: async () => {
      const r = report(), m0 = await k.memMB(); await start(36); const W = api().previewW, H = api().previewH, host = () => api().stage().host;
      api().placeFloats(Array.from({ length: 36 }, (_, i) => ({ i, x: (i % 6) * W * .14 - W * .05, y: Math.floor(i / 6) * H * .14 - H * .04, width: W * .34, height: W * (i % 2 ? .45 : .26) }))); await k.sleep(1500); api().deselect(); await k.sleep(600);
      const cost = (n: number, f: () => void) => { const t: number[] = []; for (let i = 0; i < n; i++) { const a = performance.now(); f(); t.push(performance.now() - a); } t.sort((a, b) => a - b); return t[n >> 1]; };
      let script = 0;   // 每一格網頁自己算了多久（不含系統畫）
      const pinch = async () => { const gaps: number[] = [], work: number[] = []; let last = await frame(), z = 1; for (const g of [2.2, .6, 1]) { const a = z; for (let i = 1; i <= 30; i++) { z = a + (g - a) * i / 30; const w = performance.now(); api().zoomStep(z); work.push(performance.now() - w); const t = await frame(); gaps.push(t - last); last = t; } } script = work.reduce((a, b) => a + b, 0) / work.length; await k.sleep(700); gaps.sort((a, b) => a - b); return gaps; };
      const tell = (g: number[]) => `平均 ${(g.reduce((a, b) => a + b, 0) / g.length).toFixed(1)}、九成五 ${g[Math.floor(g.length * .95)].toFixed(0)}、最久 ${g[g.length - 1].toFixed(0)} 毫秒`;
      const look = async (name: string) => {
        const scenes = all<HTMLCanvasElement>('[data-classic-scene]'), mb = scenes.reduce((a, c) => a + c.width * c.height * 4, 0) / 1048576; r.note(`${name}：向量畫布 ${scenes.length} 張共 ${mb.toFixed(0)}MB、照片層 ${all('[data-classic-photo]').length}`);
        const small = cost(5, () => { const c = host().capture(0, 0, W, H, 160 / W); c?.getContext('2d')!.getImageData(0, 0, 1, 1); }), big = cost(3, () => { const c = host().capture(0, 0, W, H, 2 * devicePixelRatio); c?.getContext('2d')!.getImageData(0, 0, 1, 1); });
        r.note(`${name}：小圖核對 ${small.toFixed(1)}、整頁 ${big.toFixed(1)} 毫秒；網頁縮放 ${tell(await pinch())}、每格程式 ${script.toFixed(1)} 毫秒`);
      };
      r.say(all('[data-classic-photo]').length === 36 && api().floats().every((f: any) => f.id), `真的有 36 張照片在畫面上（${all('[data-classic-photo]').length}）`); await look('36 張照片');
      { const gaps: number[] = []; let last = await frame(); const g = window as any, when: number[] = []; g.__abaiSceneCost = []; for (let i = 0; i < 60; i++) { const a = performance.now(), had = g.__abaiSceneCost.length; api().addSymbol('✦✿❀★♡'[i % 5]); while (g.__abaiSceneCost.length === had && performance.now() - a < 200) await new Promise<void>(d => { const c = new MessageChannel(); c.port1.onmessage = () => d(); c.port2.postMessage(0); }); when.push(performance.now() - a); const t = await frame(); gaps.push(t - last); last = t; } { const c: number[][] = g.__abaiSceneCost, mid = (l: number[]) => [...l].sort((a, b) => a - b)[l.length >> 1]?.toFixed(1), part = (l: number[][]) => [0, 1, 2, 3].map(j => mid(l.map(v => v[j]))).join('／'); g.__abaiSceneCost = undefined; r.note(`加一個到畫好：前 ${mid(when.slice(0, 15))}、後 ${mid(when.slice(-15))} 毫秒；重畫 ${c.length} 次，準備／照片／排畫布／符號：前 ${part(c.slice(0, 15))}、後 ${part(c.slice(-15))}`); } const few = gaps.slice(5, 15).reduce((a, b) => a + b, 0) / 10, many = gaps.slice(-10).reduce((a, b) => a + b, 0) / 10; gaps.sort((a, b) => a - b); r.say(gaps[gaps.length - 1] < 130 && many < few * 1.6 + 4, `連續加 60 個符號：${tell(gaps)}（剛開始 ${few.toFixed(1)}、最後 ${many.toFixed(1)}；最久要 130 以下，而且不能越加越慢）`); const all96 = await wait(() => api().floats().length === 96, 1000); r.say(all96, `連續加完一個都沒少（${api().floats().length}，要 96）`); }
      await k.sleep(1500); api().deselect(); await k.sleep(600); await look('再加 60 個符號');
      { const gaps: number[] = [], t0 = api().floats()[3].x; let last = await frame(); for (let i = 0; i < 40; i++) { api().styleFloat(3, { x: t0 + i }); const t = await frame(); gaps.push(t - last); last = t; } gaps.sort((a, b) => a - b); r.say(gaps[gaps.length - 1] < 70, `96 個物件時拖一張（網頁自己動）：${tell(gaps)}（不能有一格超過 70）`); }
      /* 匯出：96 個物件都在、跟畫面同一張 */
      { const t0 = performance.now(), e = await api().exportStill(), sec = (performance.now() - t0) / 1000, im = new Image(); im.src = e?.urls?.[0] ?? ''; await im.decode().catch(() => {});
        const px = (q: CanvasImageSource) => { const c = document.createElement('canvas'); c.width = 240; c.height = Math.round(240 * H / W); const g = c.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high'; g.drawImage(q, 0, 0, c.width, c.height); return g.getImageData(0, 0, c.width, c.height).data; };
        const a = px(im), b = px(host().capture(0, 0, W, H, 2)); let sum = 0, big = 0, n = 0; for (let i = 0; i < a.length; i += 4) { if (b[i + 3] < 250) continue; n++; const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])); sum += d; if (d > 48) big++; }
        r.say(im.naturalWidth > 1000 && n > 5000 && sum / n < 6 && big / n < .02 && sec < 60, `96 個物件匯出：${im.naturalWidth}×${im.naturalHeight}、${sec.toFixed(1)} 秒，跟畫面同一張（比了 ${n} 點、平均差 ${(sum / n).toFixed(1)}／255、明顯不同 ${(big / n * 100).toFixed(2)}%）`); (e?.urls ?? []).forEach((u: string) => URL.revokeObjectURL(u));
        const D = await import('./collageDraft'); let kept = 0; for (let i = 0; i < 40 && kept !== 96; i++) { await k.sleep(500); const d: any = await D.loadDraft().catch(() => null); kept = (d?.floatingImages ?? []).length; } r.say(kept === 96, `草稿裡有 ${kept} 個物件（要 96）`); }
      /* 照片、符號一層一層交錯：每一段要自己一張畫布，只能開到有東西的那一塊；畫出來不能少一塊 */
      { const order = Array.from({ length: 12 }, (_, i) => [{ i, x: (i % 4) * W * .2, y: Math.floor(i / 4) * H * .28, width: W * .3, height: W * .3 }, { i: 40 + i, x: (i % 4) * W * .2 + W * .1, y: Math.floor(i / 4) * H * .28 + H * .08, width: W * .2, height: W * .2 }]).flat();
        api().placeFloats(order); await k.sleep(1200); const ids = api().floats().filter((f: any) => f.text !== undefined).map((f: any) => f.id), D = 2;
        const check = async (z: number) => { api().zoomStep(z); await frame(); await frame();
          const scenes = all<HTMLCanvasElement>('[data-classic-scene]'), full = one('[data-grid-preview-viewport]')!.getBoundingClientRect(), one1 = full.width * full.height * (devicePixelRatio * 1.5) ** 2 * 4 / 1048576, mb = scenes.reduce((a, c) => a + c.width * c.height * 4, 0) / 1048576, col = one('[data-page-id]')!.parentElement!.getBoundingClientRect();
          const seen = document.createElement('canvas'); seen.width = Math.round(W * D); seen.height = Math.round(H * D); const g = seen.getContext('2d')!; for (const c of scenes) { const b = c.getBoundingClientRect(); g.drawImage(c, (b.left - col.left) / z * D, (b.top - col.top) / z * D, b.width / z * D, b.height / z * D); }
          const want = host().piece(ids, false, 0, 0, W, H, D) as HTMLCanvasElement, A = g.getImageData(0, 0, seen.width, seen.height).data, B = want.getContext('2d')!.getImageData(0, 0, seen.width, seen.height).data; let ink = 0, miss = 0;
          for (let y = 0; y < seen.height; y += 2) { const sy = col.top + y / D * z; if (sy < full.top || sy > full.bottom) continue; for (let x = 0; x < seen.width; x += 2) { const sx = col.left + x / D * z; if (sx < full.left || sx > full.right) continue; const o = (y * seen.width + x) * 4 + 3; if (B[o] > 200) { ink++; if (A[o] < 100) miss++; } } }
          r.say(scenes.length >= 12 && mb < one1 * 4, `交錯 12 層、放大 ${z} 倍：畫布 ${scenes.length} 張共 ${mb.toFixed(0)}MB（一張全螢幕約 ${one1.toFixed(0)}MB，要少於 4 張份）`); r.say(ink > 50 && miss <= ink * .004, `交錯、放大 ${z} 倍：符號該有的地方都有畫（${ink} 點少 ${miss} 點）`); };
        for (const z of [1, 2.2, .6, 1]) await check(z); r.note(`交錯 12 層：網頁縮放 ${tell(await pinch())}`); }
      r.note(`記憶體 ${m0} → ${await k.memMB()}`); return r.out();
    } },
    { id: 'crossLift', limitSec: 240, name: '跨頁拼圖：照片（含陰影、羽化、描邊發光）、文字、圖形的移動、縮放、旋轉由原生每秒 120 格直接動，放手那一格看不出換手', run: async () => {
      const r = report(), qa = await nativePlugin<any>('ABAIQA').catch(() => null), sg = await nativePlugin<any>('ABAICrossStage').catch(() => null); if (!qa?.screenGrab || !sg?.drive) return { ok: false, detail: '這台沒有截圖接口' };
      await start(3); const W = api().previewW, H = api().previewH, spots = [{ i: 0, x: W * .06, y: H * .08, width: W * .5, height: W * .4 }, { i: 1, x: W * .27, y: H * .33, width: W * .46, height: W * .4 }, { i: 2, x: W * .5, y: H * .52, width: W * .45, height: W * .4 }]; api().placeFloats(spots); await k.sleep(600);
      const { hand, pick, one2, cx, cy } = liftRig(r, qa, sg);
      await qa.whitePause?.({ on: true }); try {
        const id = api().floats()[1].id as string;
        for (const [name, st] of [['照片', {}], ['陰影照片', { imgShadow: 70 }], ['羽化陰影照片', { feather: 40, imgShadow: 60 }], ['圓角描邊發光照片', { feather: 0, imgShadow: 0, imgRadius: 30, imgStrokeWidth: 4, imgGlow: 12 }]] as [string, any][]) { api().placeFloats(spots); api().styleFloat(1, st); await k.sleep(700); await one2(name, api().floats()[1]?.id ?? id); }
        /* 真的手指一定有先後放開：兩指縮放放開一根、再放開另一根；拖到一半多放一根再一根一根放開。之後一定還能馬上移動，選中框要在 */
        api().placeFloats(spots); await k.sleep(1400); const pid = api().floats()[1].id as string, get2 = () => api().floats().find((f: any) => f.id === pid);
        for (const [name, steps] of [['兩指縮放後先放一根', [[[cx - 50, cy], [cx + 50, cy]], [[cx + 60, cy + 8]]]], ['拖到一半多放一根', [[[cx, cy]], [[cx + 30, cy], [cx + 90, cy + 40]], [[cx + 96, cy + 44]]]]] as [string, number[][][]][]) {
          await pick(pid); const h = hand(); await h.down(steps[0]); const got = api().stage().holding, why = api().stage().liftWhy;
          for (const [j, pts] of steps.entries()) { if (j) { await sg.qaFingers({ pts }); (pts.length > steps[j - 1].length ? h.start : h.lift)(pts); await k.sleep(60); } for (let i = 1; i <= 8; i++) { const now = pts.map(([x, y], n) => [x + (n ? 1 : -1) * i * 2, y + i * 2]); await sg.qaFingers({ pts: now }); h.move(now); await frame(); } }
          await h.up(); await k.sleep(700); const s1 = (await sg.stats()).lift, free = !api().stage().holding && !s1?.shown, framed = !!one('[data-frame-hug]'), stuck = api().stage().stuck;
          await wait(() => api().stage().liftReady(), 5000); const x0 = get2().x, h2 = hand(); await h2.down([[cx, cy]]); for (let i = 1; i <= 10; i++) { const p = [[cx + i * 4, cy]]; await sg.qaFingers({ pts: p }); h2.move(p); await frame(); } await h2.up(); await k.sleep(500);
          r.say(got && free && framed && !stuck && Math.abs(get2().x - x0) > 15, `${name}：${got ? '' : `原生沒接（${why}）、`}放開後${free ? '有收乾淨' : '卡在原生手上'}、選中框${framed ? '在' : '不見'}、接著拖動走了 ${(get2().x - x0).toFixed(0)}${stuck ? `、保險跳了 ${stuck} 次` : ''}`);
        }
        api().addText({ y: H * .12, height: 60 }); await k.sleep(700); await close(); await one2('文字', api().floats().slice(-1)[0].id);
      } finally { await qa.whitePause?.({ on: false }); await sg.qaFingers({ off: true }); }
      return r.out();
    } },
    { id: 'crossMixLift', limitSec: 300, name: '跨頁拼圖：毛玻璃、馬賽克、玻璃磚、負片、混合模式的照片，還有上面蓋著玻璃的照片，移動、縮放、旋轉由原生每秒 120 格重新合成，放手看不出換手', run: async () => {
      const r = report(), qa = await nativePlugin<any>('ABAIQA').catch(() => null), sg = await nativePlugin<any>('ABAICrossStage').catch(() => null); if (!qa?.screenGrab || !sg?.drive) return { ok: false, detail: '這台沒有截圖接口' };
      await start(3); const W = api().previewW, H = api().previewH, spots = [{ i: 0, x: W * .06, y: H * .1, width: W * .6, height: W * .5 }, { i: 1, x: W * .2, y: H * .3, width: W * .5, height: W * .46 }, { i: 2, x: W * .56, y: H * .56, width: W * .4, height: W * .36 }]; api().placeFloats(spots); await k.sleep(600);
      const { one2 } = liftRig(r, qa, sg), src = [0, 1, 2].map(i => api().photo(i).src as string), plain = { shape: undefined, maskShape: undefined, maskAmount: undefined, maskCells: undefined, imgBlend: undefined, imgShadow: 0, opacity: 100 };
      await qa.whitePause?.({ on: true }); try {
        const id = api().floats()[1].id as string;
        /* mine＝拖的那個、over＝蓋在它上面的那個 */
        for (const [name, mine, over] of [['毛玻璃', { src: '', shape: 'mask-frost' }], ['馬賽克', { src: '', shape: 'mask-mosaic' }], ['半透明玻璃磚', { src: '', shape: 'mask-bricks', opacity: 70 }], ['負片，上面還有毛玻璃', { src: '', shape: 'mask-negative' }, { src: '', shape: 'mask-frost' }], ['色彩增值照片（帶影子）', { imgBlend: 'multiply', imgShadow: 60 }], ['覆蓋照片，上面有馬賽克', { imgBlend: 'overlay' }, { src: '', shape: 'mask-mosaic' }], ['普通照片，上面有毛玻璃', {}, { src: '', shape: 'mask-frost' }], ['普通照片，上面有混合照片', {}, { imgBlend: 'difference' }]] as [string, any, any?][]) {
          api().placeFloats(spots); for (const i of [1, 2]) api().styleFloat(i, { ...plain, src: src[i], ...(i === 1 ? mine : over) }); await k.sleep(800); const mixed = await one2(name, id) ?? 0;
          const n = (await sg.stats()).lift; r.say(mixed > 60 && n?.missed <= 1, `${name}：原生合成了 ${mixed} 格、漏掉 ${n?.missed ?? 0} 格`);
        }
      } finally { await qa.whitePause?.({ on: false }); await sg.qaFingers({ off: true }); }
      return r.out();
    } },
    { id: 'crossLayoutLift', limitSec: 240, name: '跨頁拼圖：整組佈局（放了照片、空的、上面疊著照片）的移動、縮放、旋轉由原生每秒 120 格直接動，放手看不出換手，空格的虛線不變粗', run: async () => {
      const r = report(), qa = await nativePlugin<any>('ABAIQA').catch(() => null), sg = await nativePlugin<any>('ABAICrossStage').catch(() => null); if (!qa?.screenGrab || !sg?.drive) return { ok: false, detail: '這台沒有截圖接口' };
      await start(3); await open('layout'); all<HTMLButtonElement>('[data-layout-panel] button').filter(b => /^\d+張:/.test(b.title))[1]?.click(); await k.sleep(900); await close();
      const id = one('[data-layout-content-wrapper]')?.dataset.layoutId; if (!id) return { ok: false, detail: '✗ 加不進佈局' }; api().poseLayout(id, { x: 6, y: -10, scale: .62, rot: 0 }); await k.sleep(500);
      const { one2 } = liftRig(r, qa, sg), W = api().previewW, H = api().previewH; await qa.whitePause?.({ on: true });
      try {
        const files = (window as any).__abaiQAFiles(); api().deselect(); await api().importMedia(files.slice(0, files.length - api().floats().length)); await k.sleep(1500); await api().fillTestLayout(id, files); await k.sleep(1200); api().poseLayout(id, { x: 0, y: 0, scale: .6, rot: 0 }); await k.sleep(500); await one2('放了照片的佈局', id);
        api().deselect(); await api().importMedia(files.slice(0, 2)); await wait(() => api().floats().length === 2); await k.sleep(1500); api().poseLayout(id, { x: 0, y: 0, scale: .6, rot: 0 }); api().placeFloats([{ i: 0, x: W * .05, y: H * .05, width: W * .4, height: W * .3 }, { i: 1, x: W * .55, y: H * .6, width: W * .4, height: W * .3 }]); await k.sleep(700); await one2('上下都有照片的佈局', id);
        api().deselect(); api().placeFloats([]); api().patchLayout(id, (l: any) => ({ ...l, images: l.images.map((c: any) => ({ ...c, url: '', file: undefined, naturalWidth: 0, naturalHeight: 0 })) })); api().poseLayout(id, { x: 6, y: -10, scale: .62, rot: 0 }); await k.sleep(700);
        const tell = () => `格 ${all('[data-cell-id]').length}／虛線 ${all('[data-layout-overlay] path').length}`; const w2 = window as any, keep = w2.__abaiQAFiles, n0 = api().stage().redraws; w2.__abaiQAFiles = () => []; /* 點空格＝新增圖片，測試照片會自動補進去，就不是空佈局了 */ try { await one2('空佈局', id); } finally { w2.__abaiQAFiles = keep; } r.note(`測完：${tell()}`); const lf = (window as any).__abaiLastLift; r.say(api().stage().redraws > n0, `（虛線 ${lf?.dashes} 條、要重畫 ${lf?.want}、原生重畫 ${lf?.redraws}、最多差 ${lf?.stale}）空佈局縮放途中照新的大小重畫了 ${api().stage().redraws - n0} 次（虛線、加號粗細不變）`);
      } finally { await qa.whitePause?.({ on: false }); await sg.qaFingers({ off: true }); }
      return r.out();
    } },
    { id: 'crossGrip', limitSec: 240, name: '跨頁拼圖：拉照片四角縮放、拉四邊擠壓（照片、圓角陰影照片、圖形、文字）、拉佈局四角，由原生每秒 120 格直接動，對面那邊不動，放手看不出換手', run: async () => {
      const r = report(), qa = await nativePlugin<any>('ABAIQA').catch(() => null), sg = await nativePlugin<any>('ABAICrossStage').catch(() => null); if (!qa?.screenGrab || !sg?.drive) return { ok: false, detail: '這台沒有截圖接口' };
      await start(3); const W = api().previewW, H = api().previewH, spots = [{ i: 0, x: W * .06, y: H * .06, width: W * .4, height: W * .3 }, { i: 1, x: W * .25, y: H * .35, width: W * .44, height: W * .4 }, { i: 2, x: W * .6, y: H * .7, width: W * .34, height: W * .3 }]; api().placeFloats(spots); await k.sleep(600);
      const { grab, apart, pick } = liftRig(r, qa, sg), real = Element.prototype.setPointerCapture, realOff = Element.prototype.releasePointerCapture; Element.prototype.setPointerCapture = function () {}; Element.prototype.releasePointerCapture = function () {};   // 測試的手指不是真的，系統不給抓
      const get = (id: string) => [...api().floats(), ...api().layouts()].find((f: any) => f.id === id), handle = (id: string, which: string) => { const q = one(`[data-floating-id="${id}"], [data-layout-content-wrapper][data-layout-id="${id}"]`)!.getBoundingClientRect(), list = (which.length > 1 ? all('.cursor-nwse-resize, .cursor-nesw-resize') : all('[data-stretch-handle]')).filter(e => e.getBoundingClientRect().width > 0), to = { x: /l/.test(which) ? q.left : /r/.test(which) ? q.right : (q.left + q.right) / 2, y: /t/.test(which) ? q.top : /b/.test(which) ? q.bottom : (q.top + q.bottom) / 2 };
        return list.map(e => { const b = e.getBoundingClientRect(); return { e, x: b.left + b.width / 2, y: b.top + b.height / 2 }; }).sort((a, b) => Math.hypot(a.x - to.x, a.y - to.y) - Math.hypot(b.x - to.x, b.y - to.y))[0]; };
      const pull = async (name: string, id: string, which: string, dx: number, dy: number) => {
        if (await pick(id) < 0) { r.say(false, `${name}：原生沒準備好（${api().stage().liftWhy}）`); return; } const h = handle(id, which); if (!h) { r.say(false, `${name}：找不到把手`); return; } const before = { ...get(id) }, n0 = api().stage().redraws;
        const fire = (type: string, x: number, y: number) => h.e.dispatchEvent(new PointerEvent(type, { pointerId: 77, pointerType: 'touch', bubbles: true, cancelable: true, clientX: x, clientY: y, buttons: type === 'pointerup' ? 0 : 1, isPrimary: true }));
        await sg.qaFingers({ pts: [[h.x, h.y]] }); fire('pointerdown', h.x, h.y); if (!await wait(() => api().stage().holding, 600)) { r.say(false, `${name}：原生沒接手（${api().stage().liftWhy}）`); fire('pointerup', h.x, h.y); await sg.qaFingers({ off: true }); return; }
        const d = await sg.drive({ from: [[h.x, h.y]], to: [[h.x + dx, h.y + dy]], ms: 900 }); await k.sleep(160); const n = (await sg.stats()).lift, held = await grab('grip-held'); await sg.qaFingers({ off: true }); fire('pointerup', h.x + dx, h.y + dy); const gone = await (async () => { const e = performance.now() + 2500; while (performance.now() < e) { if (!(await sg.stats()).lift?.shown) return true; await frame(); } return false; })(); await k.sleep(80);
        const now = get(id); api().deselect(); await k.sleep(450); const a = apart(held, await grab('grip-settled')), hz = d.ticks / d.ms * 1000, max = Math.min(120, d.maxHz), side = (o: any, s: string) => { const w = o.width * o.scale / 2, t = o.height * o.scale / 2, x = o.x + o.width / 2, y = o.y + o.height / 2; return s === 'l' ? x - w : s === 'r' ? x + w : s === 't' ? y - t : y + t; }, other: Record<string, string> = { l: 'r', r: 'l', t: 'b', b: 't' };
        r.say(d.lowPower || hz > max * .93 && d.slowest < 26, `${name}：每秒 ${hz.toFixed(0)} 格（上限 ${max}）、最久一格 ${d.slowest?.toFixed(0)} 毫秒、途中重畫 ${api().stage().redraws - n0} 次`);
        const still = Math.max(...[...which].map(s => Math.abs(side(now, other[s]) - side(before, other[s])))), grew = Math.max(...[...which].map(s => Math.abs(side(now, s) - side(before, s)))), off = Math.abs(now.width * now.scale - n.w) + Math.abs(now.height * now.scale - n.h) + Math.hypot(now.x + now.width / 2 - n.cx, now.y + now.height / 2 - n.cy);
        r.say(gone && still < .05 && grew > 12 && off < .3, `${name}：對面不動（差 ${still.toFixed(2)}）、拉的那邊走 ${grew.toFixed(0)}、寫回作品差 ${off.toFixed(2)}${gone ? '' : '、原生那層沒收掉'}`); r.say(a.mean < 1.6 && a.bad < 1.2, `${name}：放手前後畫面平均差 ${a.mean.toFixed(2)}、明顯不同 ${a.bad.toFixed(2)}%${a.where}`); await k.sleep(300); };
      await qa.whitePause?.({ on: true }); try {
        const id = () => api().floats()[1].id as string; await pull('照片右下角', id(), 'br', 40, 36); await pull('照片左上角', id(), 'tl', -26, -24); await pull('照片右邊', id(), 'r', 40, 0); await pull('照片上邊', id(), 't', 0, 36);
        api().placeFloats(spots); api().styleFloat(1, { imgRadius: 30, imgShadow: 60, imgStrokeWidth: 4 }); await k.sleep(800); await pull('圓角描邊陰影照片右邊', id(), 'r', 38, 0);
        api().styleFloat(1, { imgRadius: 0, imgShadow: 0, imgStrokeWidth: 0 }); await k.sleep(300);
        api().placeFloats(spots.slice(0, 1)); api().addText({ y: H * .45, height: 60 }); await k.sleep(700); await close(); await pull('文字右邊', api().floats().slice(-1)[0].id, 'r', 30, 0);
        api().deselect(); await open('layout'); all<HTMLButtonElement>('[data-layout-panel] button').filter(b => /^\d+張:/.test(b.title))[1]?.click(); await k.sleep(900); await close(); const lid = one('[data-layout-content-wrapper]')?.dataset.layoutId; if (!lid) r.say(false, '加不進佈局'); else { api().placeFloats([]); api().poseLayout(lid, { x: 0, y: 0, scale: .6, rot: 0 }); await k.sleep(600); await pull('佈局右下角', lid, 'br', 36, 40); }
      } finally { Element.prototype.setPointerCapture = real; Element.prototype.releasePointerCapture = realOff; await qa.whitePause?.({ on: false }); await sg.qaFingers({ off: true }); }
      return r.out();
    } },
    /* 1/2 使用者：「我明明只是要擠壓變形圖片，卻變成同時觸發移動」。原因：畫面上有影片、或原生還沒備好時，走網頁那段，它漏乘物件自己的倍率。
       crossGrip 沒抓到，是因為它只測原生、而且倍率都是 1 */
    { id: 'crossHandleOnly', limitSec: 200, name: '跨頁拼圖：拉長條只擠壓、拉圓點只縮放，對面那邊釘住不移動（縮小過、轉過角度的照片、愛心、六角形、文字、佈局；原生和網頁兩條路；中途多碰一根手指）', run: async () => {
      const r = report(), qa = await nativePlugin<any>('ABAIQA').catch(() => null), sg = await nativePlugin<any>('ABAICrossStage').catch(() => null); if (!sg?.drive) return { ok: false, detail: '這台沒有測試手指' };
      await start(2); const W = api().previewW, H = api().previewH, { pick } = liftRig(r, qa, sg), real = Element.prototype.setPointerCapture, realOff = Element.prototype.releasePointerCapture, stage = api().stage(), own = stage.grab;
      const bars = () => { const m: Record<string, { e: HTMLElement; x: number; y: number }> = {}; for (const e of all<HTMLElement>('[data-grab-pad]')) { const b = e.parentElement!.getBoundingClientRect(); if (b.width > 0) m[e.dataset.grabPad!] = { e: e.parentElement!, x: b.left + b.width / 2, y: b.top + b.height / 2 }; } return m; };
      const other: Record<string, string> = { l: 'r', r: 'l', t: 'b', b: 't', tl: 'br', br: 'tl', tr: 'bl', bl: 'tr' };
      const pull = async (name: string, id: string, which: string, far: number, web: boolean, extra = false) => {
        if (await pick(id) < 0 && !web) { r.say(false, `${name}：原生沒準備好（${stage.liftWhy}）`); return; }
        const was = bars(), h = was[which], o = was[other[which]]; if (!h || !o) { r.say(false, `${name}：找不到把手 ${which}（有 ${Object.keys(was).join('、')}）`); return; }
        const L = Math.hypot(h.x - o.x, h.y - o.y) || 1, dx = (h.x - o.x) / L * far, dy = (h.y - o.y) / L * far, fire = (type: string, x: number, y: number, n = 77, first = true) => h.e.dispatchEvent(new PointerEvent(type, { pointerId: n, pointerType: 'touch', bubbles: true, cancelable: true, clientX: x, clientY: y, buttons: type === 'pointerup' ? 0 : 1, isPrimary: first }));
        const el = h.e, touch = (type: string, pts: number[][], c = 0) => { const e = pts.map((p, i) => new Touch({ identifier: i + 1, target: el, clientX: p[0], clientY: p[1], pageX: p[0], pageY: p[1] })); el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: e, targetTouches: e, changedTouches: e[c] ? [e[c]] : [] })); };
        if (web) stage.grab = () => false; else await sg.qaFingers({ pts: [[h.x, h.y]] });
        try {
          fire('pointerdown', h.x, h.y); touch('touchstart', [[h.x, h.y]]); if (!web && !await wait(() => stage.holding, 600)) { r.say(false, `${name}：原生沒接手（${stage.liftWhy}）`); fire('pointerup', h.x, h.y); touch('touchend', []); return; }
          const aside = [h.x - 90, h.y + 110];
          if (web) for (let i = 1; i <= 24; i++) { const at = [h.x + dx * i / 24, h.y + dy * i / 24]; if (extra && i === 8) touch('touchstart', [at, aside], 1); fire('pointermove', at[0], at[1]); touch('touchmove', extra && i >= 8 ? [at, [aside[0] - i * 3, aside[1] + i * 2]] : [at]); await frame(); }
          else await sg.drive({ from: [[h.x, h.y]], to: [[h.x + dx, h.y + dy]], ms: 500 });
          await k.sleep(200); if (!web) await sg.qaFingers({ off: true }); fire('pointerup', h.x + dx, h.y + dy); touch('touchend', []); await k.sleep(700);
        } finally { stage.grab = own; }
        if (!bars()[which]) { await pick(id); } const now = bars(), a = now[which], b = now[other[which]]; if (!a || !b) { r.say(false, `${name}：放手後找不到把手`); return; }
        const still = Math.hypot(b.x - o.x, b.y - o.y), off = Math.hypot(a.x - h.x - dx, a.y - h.y - dy);
        r.say(still < 1.2 && off < 2.5, `${name}${web ? '（網頁）' : '（原生）'}${extra ? '＋第二根手指' : ''} 拉 ${which}：對面動了 ${still.toFixed(2)} 點（要 <1.2）、拉的這邊離手指 ${off.toFixed(2)} 點`);
      };
      Element.prototype.setPointerCapture = function () {}; Element.prototype.releasePointerCapture = function () {};
      try {
        const put = async (patch: any) => { api().deselect(); api().placeFloats([]); await k.sleep(200); await api().importMedia((window as any).__abaiQAFiles().slice(0, 1)); if (!await wait(() => api().floats().length === 1)) throw Error('測試照片放不進來'); await k.sleep(900); api().deselect(); api().placeFloats([{ i: 0, x: W * .5 - 150, y: H * .45 - 120, width: 300, height: 240 }]); api().styleFloat(0, { scale: .4, ...patch }); await k.sleep(700); return api().floats()[0].id as string; };
        for (const web of [true, false]) {
          let id = await put({}); for (const w of ['b', 't', 'r', 'l']) await pull('縮小 0.4 倍的照片', id, w, w === 'b' || w === 'r' ? 31 : -23, web);
          id = await put({}); for (const w of ['br', 'tl', 'tr', 'bl']) await pull('縮小 0.4 倍的照片', id, w, 27, web);
          id = await put({ rotation: 27, scale: .45 }); await pull('轉 27 度的照片', id, 'b', 29, web); await pull('轉 27 度的照片', id, 'l', 26, web); await pull('轉 27 度的照片', id, 'tr', 24, web);
          for (const [name, shape] of [['經典愛心', 'heart-classic'], ['六角形', 'hexagon'], ['星形', 'star']]) { api().deselect(); api().placeFloats([]); api().addText({ text: undefined, shape, shapeFilled: true, x: W * .3, y: H * .3, width: 130, height: 130, scale: .8, rotation: 0 } as any); await k.sleep(900); id = api().floats()[0].id; for (const w of ['r', 't', 'b', 'l']) await pull(name, id, w, 26, web); }
          api().deselect(); api().placeFloats([]); api().addText({ text: '擠壓測試', fontSize: 30, x: W * .3, y: H * .4, scale: 1.3 } as any); await k.sleep(700); await close(); id = api().floats()[0].id; await pull('放大 1.3 倍的文字', id, 'r', 28, web); await pull('放大 1.3 倍的文字', id, 'l', 24, web);
        }
        let id = await put({}); await pull('縮小 0.4 倍的照片', id, 'b', 31, true, true); await pull('縮小 0.4 倍的照片', id, 'br', 27, true, true);
      } finally { stage.grab = own; Element.prototype.setPointerCapture = real; Element.prototype.releasePointerCapture = realOff; await sg.qaFingers({ off: true }); }
      return r.out();
    } },
    { id: 'crossGrabSharp', limitSec: 150, name: '跨頁拼圖：四角圓點、四邊長條好不好按到（中間仍拖得動）；擠壓過的字邊緣跟直接畫的一樣清楚；佈局、動畫、貼圖、符號按鈕的邊框看得到、選中只有框變亮', run: async () => {
      const r = report(); await start(2); const W = api().previewW, H = api().previewH;
      /* 照片：每個控制點往外、往裡都按得到，中間不會被吃掉 */
      /* 按到白點、長條本身也算：它們跟感應範圍在同一個控制點裡 */
      const at = (x: number, y: number) => { const e = document.elementFromPoint(x, y); return e?.closest<HTMLElement>('[data-grab-pad]')?.dataset.grabPad ?? e?.parentElement?.querySelector<HTMLElement>(':scope > [data-grab-pad]')?.dataset.grabPad ?? ''; };
      const probe = async (name: string, box: { x: number; y: number; width: number; height: number } | null, corners: boolean) => {
        if (box) api().placeFloats([{ i: 0, ...box }]); await k.sleep(500); const id = api().floats().slice(-1)[0].id, el = () => one(`[data-floating-id="${id}"]`)!.getBoundingClientRect(); if (box) { const q = el(); await k.tapAt(q.left + q.width / 2, q.top + q.height / 2); await k.sleep(500); }
        const pads = all('[data-grab-pad]').filter(e => getComputedStyle(e).visibility !== 'hidden' && e.getBoundingClientRect().width > 0), miss: string[] = [], sizes: string[] = [];
        for (const e of pads) { const key = e.dataset.grabPad!, q = e.getBoundingClientRect(), p = e.parentElement!.getBoundingClientRect(), cx = p.left + p.width / 2, cy = p.top + p.height / 2; sizes.push(`${key} ${q.width.toFixed(0)}×${q.height.toFixed(0)}`);
          const dx = /l/.test(key) ? -1 : /r/.test(key) ? 1 : 0, dy = /t/.test(key) ? -1 : /b/.test(key) ? 1 : 0; for (const d of [16, -3]) { const x = cx + dx * d, y = cy + dy * d; if (x > 1 && x < innerWidth - 1 && at(x, y) !== key) miss.push(`${key}${d > 0 ? '外' : '裡'}＝${at(x, y) || document.elementFromPoint(x, y)?.className?.toString().slice(0, 30)}`); } }
        const want = corners ? 8 : 4, q = el(), free = at(q.left + q.width / 2, q.top + q.height / 2); r.say(pads.length === want && !miss.length && !free, `${name}：${pads.length} 個控制點，往外 16 點、往裡 3 點都按得到${miss.length ? `（沒按到 ${miss.join('、')}）` : ''}、正中間${free ? '被吃掉' : '仍是拖動'}（${sizes.slice(0, 5).join('、')}）`); };
      await probe('照片', { x: W * .22, y: H * .25, width: W * .5, height: W * .4 }, true); await probe('小照片', { x: W * .4, y: H * .4, width: 56, height: 50 }, true);
      api().deselect(); api().placeFloats([]); api().addText({ y: H * .45, height: 60 }); await k.sleep(900); await close(); await k.sleep(400); await probe('文字', null, false);
      /* 字的邊緣：從點陣貼上去的，跟直接用向量畫的比「半透明的邊緣像素」有多少。糊掉會多出一倍以上 */
      const { drawStableText } = await import('./stableText');
      const soft = (sx: number, sy: number, stable: boolean) => { const c = document.createElement('canvas'); c.width = Math.ceil(90 * sx); c.height = Math.ceil(44 * sy); const g = c.getContext('2d', { willReadFrequently: true })!; g.setTransform(sx, 0, 0, sy, c.width / 2, c.height / 2); g.font = '800 30px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#111'; const used = !stable || drawStableText(g, 'fill', 'EFH', 0, 0); if (!stable) g.fillText('EFH', 0, 0);
        const a = g.getImageData(0, 0, c.width, c.height).data; let edge = 0; for (let i = 3; i < a.length; i += 4) if (a[i] > 12 && a[i] < 243) edge++; c.width = c.height = 1; return { edge, used }; };
      for (const [sx, sy] of [[3, 3], [3, 30], [3, 45], [30, 3], [12, 40]]) { const a = soft(sx, sy, true), b = soft(sx, sy, false), n = (a.edge + 200) / (b.edge + 200); r.say(n < 1.6, `字橫 ${sx} 倍、直 ${sy} 倍：邊緣的半透明像素是直接畫的 ${n.toFixed(2)} 倍（${a.edge}／${b.edge}${a.used ? '' : '，直接畫'}）`); }
      api().deselect();
      const rim = (e: Element) => { const m = getComputedStyle(e).borderTopColor.match(/[\d.]+/g)!.map(Number); return m[3] ?? 1; }, look = (name: string) => { const b = all<HTMLButtonElement>('.cross-tool-body button').filter(e => e.getBoundingClientRect().width > 30 && parseFloat(getComputedStyle(e).borderTopWidth) > 0), v = b.map(rim); r.say(b.length > 3 && Math.min(...v) > .12 && Math.max(...v.filter(q => q < 1)) < .2, `${name}：${b.length} 顆按鈕，沒選中的邊框 ${v.length ? Math.min(...v).toFixed(2) : '？'}（0.10 太淡、0.24 太亮）`); return b; };
      await open('layout'); await k.sleep(600); { const b = all<HTMLButtonElement>('[data-layout-panel] button').filter(e => /^\d+張:/.test(e.title)); r.say(b.length > 10 && b.every(e => rim(e) === 0) && b.every(e => [...e.querySelectorAll('rect')].every(q => getComputedStyle(q).fill === 'none')), `佈局：${b.length} 顆按鈕沒有外框、格子裡沒有填灰`); } await close(); await open('materials'); await k.sleep(600); look('貼圖'); all<HTMLButtonElement>('.cross-material-tabs button').find(b => /符號/.test(b.textContent ?? ''))?.click(); await k.sleep(900); look('符號'); await close();
      await open('motion'); await k.sleep(900); const b = look('動畫'), on = b.filter(e => rim(e) === 1); r.say(on.length > 1 && on.every(e => getComputedStyle(e).backgroundColor === 'rgba(0, 0, 0, 0)' && getComputedStyle(e).boxShadow.replace(/rgba\(0, 0, 0, 0\) 0px 0px 0px 0px,? ?/g, '').replace('none', '') === ''), `動畫：選中的 ${on.length} 顆只有外框變亮、沒有灰底`);
      { const p = one('[data-classic-motion-replay] svg'), q = p?.querySelector('path') as SVGPathElement | null, m = q?.transform.baseVal.consolidate()?.matrix, z = q?.getBBox(); r.say(!!z && !!m && Math.hypot(z.x + z.width / 2 + m.e - 12, z.y + z.height / 2 + m.f - 12) < .1, `重播圖標在正中間（差 ${z && m ? (Math.hypot(z.x + z.width / 2 + m.e - 12, z.y + z.height / 2 + m.f - 12) * 15 / 24).toFixed(2) : '？'} 點）`); }
      await close(); return r.out(); } },
    { id: 'webKillCrosspage', limitSec: 120, name: '跨頁拼圖開著欄位時網頁被系統收掉：重新開始的那一刻，頁面的＋、欄位的✕、底下那排原生按鈕全部收掉，首頁自己要才出現', run: async () => {
      const qa = await nativePlugin<any>('ABAIQA').catch(() => null); if (!qa?.killReport) return { ok: false, detail: '這版 App 沒有關閉網頁程序的測試指令' };
      await start(2); await open('ratio'); await k.sleep(5000);   // 等自動存草稿
      localStorage.setItem('abaiQA-r29', JSON.stringify({ t: Date.now(), loads: 0, cross: true }));
      const r = await qa.killWeb(); if (r?.ok) await k.sleep(30000);   // 會在這裡被關掉，由重新載入後的開場接著驗收
      localStorage.removeItem('abaiQA-r29'); return { ok: false, detail: `網頁程序沒有被關掉：${r?.why || '30 秒內沒有反應'}` };
    } },
    { id: 'crossRevive', limitSec: 120, name: '跨頁拼圖：從背景回來時畫面內容被系統清掉，佈局、照片要馬上補回來；佈局的選取框跟照片的框同一種畫法、四邊完整', run: async () => {
      const r = report(); await start(3); await open('layout'); all<HTMLButtonElement>('[data-layout-panel] button').filter(b => /^\d+張:/.test(b.title))[1]?.click(); await k.sleep(900); await close();
      const id = one('[data-layout-content-wrapper]')?.dataset.layoutId; if (!id) return { ok: false, detail: '✗ 加不進佈局' };
      const files = (window as any).__abaiQAFiles(); await api().importMedia(files.slice(0, files.length - api().floats().length)); await k.sleep(1500); await api().fillTestLayout(id, files); await k.sleep(1500);
      const shown = () => all<HTMLCanvasElement>('[data-layout-photo-clip] canvas').filter(c => c.width > 1 && c.style.display !== 'none' && c.style.visibility !== 'hidden');
      const ink = () => shown().map(c => { const t = document.createElement('canvas'); t.width = t.height = 24; const g = t.getContext('2d', { willReadFrequently: true })!; g.drawImage(c, 0, 0, 24, 24); const d = g.getImageData(0, 0, 24, 24).data; let a = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 8) a++; t.width = t.height = 1; return a; }).reduce((a, b) => a + b, 0);
      const before = ink(), { reviveScreen } = await import('./screenRevive');
      {
        for (const c of shown()) { const g = c.getContext('2d'); if (g) { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.restore(); } }
        const gone = ink(); reviveScreen(true); const t0 = performance.now(); while (ink() < before * .98 && performance.now() - t0 < 3000) await k.sleep(16);
        r.say(before > 100 && gone === 0 && ink() >= before * .98, `佈局內容清掉後（${before}→${gone}）通知「從背景回來」${Math.round(performance.now() - t0)} 毫秒補回 ${ink()}`);
      }
      api().selectLayout?.(id); if (!one('[data-layout-selection-frame]')) { const q = one('[data-layout-content-wrapper]')!.getBoundingClientRect(); await k.tapAt(q.left + q.width * .2, q.bottom - 24); } await k.sleep(600);
      { const f = one('[data-layout-selection-frame]'), line = f?.querySelector('rect'), box = one('[data-layout-content-wrapper]')!.getBoundingClientRect(), q = line?.getBoundingClientRect();
        if (f && q) r.say(f.tagName.toLowerCase() === 'svg' && Math.abs(q.left - box.left) < 1.1 && Math.abs(q.right - box.right) < 1.1 && Math.abs(q.top - box.top) < 1.1 && Math.abs(q.bottom - box.bottom) < 1.1, `佈局選取框是一條完整的線，四邊都貼著佈局（差 ${[q.left - box.left, q.top - box.top, q.right - box.right, q.bottom - box.bottom].map(v => v.toFixed(1)).join('／')}）`);
        else r.say(!!one('[data-cell-selection-frame]'), '選到的是格子（整組的框由單元測試檢查）'); }
      return r.out(); } },
    { id: 'crossComposeBlack', limitSec: 150, name: '跨頁拼圖：進構圖時照片一直都在，不會變黑', run: async () => {
      const r = report(), S = await screenLook(); await start(1); await k.sleep(1500); const f = one('[data-floating-id]')!.getBoundingClientRect(); await k.tapAt(f.left + f.width / 2, f.top + f.height / 2); await k.sleep(600);
      one<HTMLButtonElement>('[data-cross-photo-tool="photo-edit"]')?.click(); await k.sleep(1300);
      for (let i = 0; i < 3; i++) { await composeSeen(S, r.say, k.sleep, `第 ${i + 1} 次進構圖`, () => one<HTMLButtonElement>('footer [data-edit-tab="compose"]')?.click()); all<HTMLButtonElement>('[data-compose-head] button')[0]?.click(); await k.sleep(1300); one<HTMLButtonElement>('footer [data-edit-tab="tune"]')?.click(); await k.sleep(600); }
      one<HTMLButtonElement>('footer [data-edit-tab="compose"]')?.click(); await k.sleep(1500); await composeChips(r.say, k.sleep, '跨頁拼圖', true); await overResidue(r.say, '跨頁拼圖', () => all<HTMLButtonElement>('[data-compose-head] button')[0]?.click()); await k.sleep(1000); await overGone(r.say, k.sleep, 'compose-over', '跨頁拼圖的構圖');
      return r.out();
    } },
    { id: 'editRowCentre', limitSec: 120, name: '跨頁拼圖照片編輯：濾鏡、調節、特效、樣式的滑桿都在正中間、一樣長、沒有變短；禁止圖標會回到原始；數字沒有底塊；構圖的按鈕夠暗、按了有震動、角度沒有聲音', run: async () => {
      const r = report(); await start(2); api().placeFloats([{ i: 0, x: api().previewW * .25, y: api().previewH * .3, width: 180, height: 140 }]); await k.sleep(500); await close(); { const q = one('[data-floating-id]')!.getBoundingClientRect(); await k.tapAt(q.left + q.width / 2, q.top + q.height / 2); await k.sleep(700); }
      const row = (name: string) => { const e = all('[data-adjust-slider]').find(e => e.getClientRects().length), q = e?.querySelector('input')?.getBoundingClientRect(), n = e?.querySelector<HTMLElement>('[data-adjust-number]'); if (!q || !n) { r.say(false, `${name}：找不到滑桿`); return; }
        r.say(Math.abs(q.left + q.width / 2 - innerWidth / 2) < .6 && q.width >= innerWidth - 148.5 && getComputedStyle(n).backgroundColor === 'rgba(0, 0, 0, 0)', `${name}：滑桿中心離螢幕中心 ${(q.left + q.width / 2 - innerWidth / 2).toFixed(1)} 點、長 ${q.width.toFixed(0)}（以前濾鏡 ${(innerWidth - 172).toFixed(0)}、調節 ${(innerWidth - 148).toFixed(0)}）、數字${getComputedStyle(n).backgroundColor === 'rgba(0, 0, 0, 0)' ? '沒有底塊' : '還有底塊'}`); };
      const tab = async (id: string) => { one<HTMLButtonElement>(`footer [data-edit-tab="${id}"]`)?.click(); await k.sleep(900); }, reset = () => all<HTMLButtonElement>('[data-reset-look]').find(e => e.getClientRects().length);
      one<HTMLButtonElement>('[data-cross-photo-tool="photo-edit"]')?.click(); await k.sleep(1300); await tab('filter');
      r.say(!all('[data-lut-card="none"]').length, '濾鏡：沒有「原始」那一格'); all<HTMLButtonElement>('[data-lut-card]')[0]?.click(); await k.sleep(1600); row('濾鏡'); reset()?.click(); await k.sleep(900); r.say(!all('[data-lut-card][aria-pressed="true"]').length && !reset(), '濾鏡：按禁止圖標回到原始');
      await tab('tune'); row('調節'); await tab('effect'); all<HTMLButtonElement>('button[data-fx-card="softLight"]').find(e => e.getClientRects().length)?.click(); await k.sleep(1600); row('特效'); reset()?.click(); await k.sleep(900); r.say(!all('button[data-fx-card][aria-pressed="true"]').length && !reset(), '特效：按禁止圖標回到原始');
      await tab('compose'); await k.sleep(700); const log = () => ((globalThis as any).__abaiHapticLog ?? []) as { kind: string; t: number }[], native = !!(window as any).Capacitor?.isNativePlatform?.();
      { const t = all<HTMLButtonElement>('[data-tool-tab]').filter(e => e.getClientRects().length), y = t.map(e => [e.children[0], e.children[1]].map(c => c.getBoundingClientRect())); r.say(t.length === 4 && y.every(([a, b]) => Math.abs(a.top + a.height / 2 - y[0][0].top - y[0][0].height / 2) < .6 && Math.abs(b.top - y[0][1].top) < .6), `構圖四個分頁的圖和字在同一條線（字的上緣 ${y.map(([, b]) => b.top.toFixed(1)).join('、')}）`); }
      for (const [i, name] of [[1, '角度'], [2, '翻轉'], [3, '梯形']] as const) { all<HTMLButtonElement>('[data-tool-tab]')[i]?.click(); await k.sleep(500); const b = all<HTMLButtonElement>('[data-compose-pair]'), lum = b.filter(e => e.dataset.composeChip === 'off').map(e => +(getComputedStyle(e).color.match(/[\d.]+/g)?.[3] ?? 1)); const t0 = performance.now(); b[0]?.click(); await k.sleep(200); const felt = log().filter(e => e.t >= t0 - 1).map(e => e.kind);
        r.say(b.length === 2 && Math.max(...lum) < .5 && (!native || felt.join() === 'turn'), `構圖${name}：兩顆按鈕亮度 ${Math.max(...lum).toFixed(2)}（以前 0.68）${native ? `、按一下的震動 ${felt.join('、') || '沒有'}` : ''}`); await k.sleep(300); }
      all<HTMLButtonElement>('[data-compose-head] button')[0]?.click(); await k.sleep(1200); await close(); await k.sleep(500);
      one<HTMLButtonElement>('[data-cross-photo-tool="photo-style"]')?.click(); await k.sleep(1300); all<HTMLButtonElement>('button').find(b => b.getClientRects().length && /圓角$/.test(b.innerText.trim()))?.click(); await k.sleep(800); row('樣式（圓角）'); await close(); return r.out(); } },
    { id: 'sliderJelly', limitSec: 90, name: '滑桿按住：全部保持白色不透明、只放大 1.15 倍；一直是正圓、一直跟著數值的位置、放手後換回網頁的鈕', run: async () => {
      const r = report(); await start(2); const qa = await nativePlugin<any>('ABAIQA').catch(() => null); if (!qa?.knob) return { ok: true, detail: '電腦上沒有液態玻璃，這項只在手機上測' };
      const { knobCentre } = await import('./sliderKnob'); api().placeFloats([{ i: 0, x: api().previewW * .25, y: api().previewH * .3, width: 180, height: 140 }]); await k.sleep(500); await close(); { const q = one('[data-floating-id]')!.getBoundingClientRect(); await k.tapAt(q.left + q.width / 2, q.top + q.height / 2); await k.sleep(700); }
      one<HTMLButtonElement>('[data-cross-photo-tool="photo-edit"]')?.click(); await k.sleep(1300); one<HTMLButtonElement>('footer [data-edit-tab="tune"]')?.click(); await k.sleep(1000);
      const el = all<HTMLInputElement>('[data-adjust-slider] input').find(e => e.getClientRects().length), pad = el?.closest<HTMLElement>('.slider-wrap'); if (!el || !pad) return { ok: false, detail: '✗ 找不到調節滑桿' };
      await qa.knob({ reset: true }); const c = knobCentre(el), fire = (type: string, x: number) => (type === 'pointerdown' ? pad : window).dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 31, isPrimary: true, clientX: x, clientY: c.y }));
      fire('pointerdown', c.x); await k.sleep(450); r.say(el.dataset.held === 'native', `按住：原生接手（${el.dataset.held || '沒有'}）`); const held = await qa.knob({});
      r.say(held.alpha === 1 && held.lift > .15 && held.lift < .19, `按住：保持白色（不透明度 ${held.alpha}）、放大最多 ${(1 + (held.lift || 0)).toFixed(2)} 倍（停在 1.15，以前 1.30）`);
      const t0 = performance.now(); let far = 0, n = 0; for (;;) { const t = performance.now() - t0; if (t > 280) break; fire('pointermove', c.x + 95 * t / 280); await new Promise(q => requestAnimationFrame(q)); n++; } await k.sleep(60); { const q = await qa.knob({}), w = knobCentre(el); far = Math.hypot((q.x ?? 1e3) - w.x, (q.y ?? 1e3) - w.y); }
      await k.sleep(500); const s = await qa.knob({}); r.say(far < .6, `拖完：原生的鈕跟數值的位置差 ${far.toFixed(2)} 點（${n} 格）`); r.say(!s.wide && !s.narrow, `從按下、拖動到停下來都是正圓（變形 ${((s.wide || 0) * 100).toFixed(1)}%）`);
      fire('pointerup', c.x + 95); await k.sleep(1100); const e = await qa.knob({}); r.say(!el.dataset.held && e.x === undefined, `放手：換回網頁的鈕、原生那顆收掉`);
      for (let i = 0; i < 12; i++) { fire('pointerdown', c.x + 95); await k.sleep(30); fire('pointerup', c.x + 95); await k.sleep(i % 2 ? 40 : 400); } await k.sleep(1200); const z = await qa.knob({}); r.say(!el.dataset.held && z.x === undefined, '連按 12 下：沒有殘留的鈕');
      { const { sliderHeld } = await import('./sliderTouch'), q = el.getBoundingClientRect(), v0 = el.value; for (const f of [.15, .85]) { fire('pointerdown', q.left + q.width * f); await k.sleep(40); fire('pointerup', q.left + q.width * f); await k.sleep(1300); } const y = await qa.knob({}); r.say(!el.dataset.held && y.x === undefined && !sliderHeld() && el.value !== v0, `點一下線：值會跳過去（${v0}→${el.value}）、沒有殘留、背景工作知道手指已經放開`); }
      /* 1/1 人像頁冒出一顆白點：按著時滑桿被別的畫面蓋住，原生那顆要當場收掉 */
      { fire('pointerdown', c.x + 95); await k.sleep(300); const was = el.dataset.held, lid = document.createElement('div'); lid.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:#000'; document.body.append(lid); await k.sleep(300); const g = await qa.knob({}); lid.remove(); fire('pointerup', c.x + 95); await k.sleep(300); r.say(was === 'native' && g.x === undefined && !el.dataset.held, '按著時被別的頁面蓋住：白點當場收掉，不留在新頁面上'); }
      await close();
      if (qa.loopSlider) { await open('motion'); await k.sleep(1200); await qa.knob({ reset: true }); const a = await qa.loopSlider({ t: .8 }), g = await qa.knob({}); r.say(a.found && g.alpha === 1 && g.lift > .15 && g.lift < .19 && Math.abs(a.fill - a.knob) < .6 && a.line > 3.6 && a.line < 3.7 && a.w === 19, `跨頁循環間隔：按著保持白色、放大 ${(1 + (g.lift || 0)).toFixed(2)} 倍；走過的地方變白（白到 ${a.fill?.toFixed(1)}、鈕在 ${a.knob?.toFixed(1)}）、線 ${a.line?.toFixed(2)}、鈕寬 ${a.w}`); await close(); }
      return r.out(); } },
    { id: 'sliderLook', limitSec: 90, name: '全部滑桿：同一種鈕、底下那條線是原本的粗細（一般 2、顏色 6）、走過的地方不變白（循環間隔除外）、看得到的線跟外層同寬（沒有移動）；佈局編輯的比例、直橫式跟比例頁同一種', run: async () => {
      const r = report(); await start(2); await open('layout'); all<HTMLButtonElement>('[data-layout-panel] button').filter(b => /^\d+張:/.test(b.title))[1]?.click(); await k.sleep(900); await close();
      const look = (name: string) => { const list = all<HTMLInputElement>('input[type=range]').filter(e => e.getClientRects().length), bad: string[] = [];
        for (const e of list) { const line = getComputedStyle(e, '::-webkit-slider-runnable-track').height, w = e.closest('.slider-wrap')?.getBoundingClientRect(), q = e.getBoundingClientRect(), thumb = getComputedStyle(e).getPropertyValue('--thumb-w').trim(), loop = e.classList.contains('loop-slider'), cs = getComputedStyle(e), thick = cs.getPropertyValue('--line').trim(), want = loop ? '3.6667px' : e.classList.contains('designer-color-slider') ? '6px' : '2px', plain = thick === want && (loop || e.classList.contains('designer-color-slider') || !/gradient/.test(cs.getPropertyValue('--line-bg')));
          const inset = e.classList.contains('dense') ? 9 : e.classList.contains('beauty-range') ? -7 : 0; if (thumb !== (loop ? '19px' : '13.5px') || cs.getPropertyValue('--thumb-h').trim() !== (loop ? '15px' : '13.5px') || !plain || w && (Math.abs(q.left - w.left - inset) > .6 || Math.abs(w.right - q.right - inset) > .6)) bad.push(`${e.getAttribute('aria-label') || e.className.split(' ')[0]}（鈕 ${thumb}、線 ${thick || line}${plain ? '' : '，不對'}）`); }
        if (list.length) r.say(!bad.length, `${name} ${list.length} 根${bad.length ? `：不對的 ${bad.slice(0, 4).join('、')}` : ''}`); return list; };
      await open('motion'); await k.sleep(900); const m = look('動畫頁')[0]; if (m) { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!, old = m.value; set.call(m, String(+m.min + (+m.max - +m.min) * .8)); look('換了數值的動畫頁'); set.call(m, old); } await close();
      await open('background'); await k.sleep(600); look('顏色頁'); await close();
      const id = one('[data-layout-content-wrapper]')!.dataset.layoutId!; api().selectLayout?.(id); if (!one('[data-layout-chrome-box]')) { const q = one('[data-layout-content-wrapper]')!.getBoundingClientRect(); await k.tapAt(q.left + q.width * .2, q.bottom - 24); await k.sleep(500); }
      one<HTMLButtonElement>('[title="佈局調整"]')?.click(); await k.sleep(1200); look('佈局編輯');
      const seg = all('[data-layout-shape-controls] .cross-native-segment').map(e => e.getBoundingClientRect()); r.say(seg.length === 2 && seg.every(q => Math.abs(q.height - 36) < .6), `佈局編輯的比例、直橫式是比例頁那種分段按鈕（${seg.map(q => `${q.width.toFixed(0)}×${q.height.toFixed(0)}`).join('、')}）`);
      const to = async (q: string, name: string) => { one<HTMLButtonElement>(`[data-cross-segment-id="${q}"]`)?.click(); await k.sleep(700); r.say(one(`[data-cross-segment-id="${q}"]`)?.getAttribute('aria-pressed') === 'true', `按「${name}」有換過去`); };
      await to('layout-ratio:1:1', '1:1'); await to('layout-orientation:landscape', '橫式'); return r.out(); } },
    { id: 'crossParts', limitSec: 120, name: '跨頁拼圖：選中的東西（照片、文字、空佈局、放了照片的佈局）拆成下面、本身、上面三張，疊回去跟原本一模一樣；縮放途中重畫也一樣', run: async () => {
      const r = report(); await start(3); await open('layout'); all<HTMLButtonElement>('[data-layout-panel] button').filter(b => /^\d+張:/.test(b.title))[1]?.click(); await k.sleep(900); await close();
      const id = one('[data-layout-content-wrapper]')?.dataset.layoutId; if (!id) return { ok: false, detail: '✗ 加不進佈局' }; const W = api().previewW, H = api().previewH, host = api().stage().host, D = 2;
      const px = (c: HTMLCanvasElement) => c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data, check = (name: string, own: string) => {
        const full = api().stagePicture(0, D) as HTMLCanvasElement | null, parts = (['below', 'object', 'above'] as const).map(side => host.part(own, side, 0, 0, W, H, D) as HTMLCanvasElement | null); if (!full || !parts[0] || !parts[1]) { r.say(false, `${name}：畫不出來`); return; }
        const sum = document.createElement('canvas'); sum.width = full.width; sum.height = full.height; const c = sum.getContext('2d')!; for (const q of parts) if (q) c.drawImage(q, 0, 0, sum.width, sum.height);
        const a = px(full), b = px(sum); let bad = 0, most = 0, ink = 0; for (let i = 0; i < a.length; i += 4) { const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])); most = Math.max(most, d); if (d > 6) bad++; } const o = px(parts[1]!); for (let i = 3; i < o.length; i += 4) if (o[i] > 8) ink++;
        r.say(bad / (a.length / 4) < .0004 && ink > 50, `${name}：疊回去不同的像素 ${(bad / (a.length / 4) * 100).toFixed(3)}%（最多差 ${most}）、本身有 ${ink} 個像素`); for (const q of [full, sum, ...parts]) if (q) q.width = q.height = 1; };
      api().placeFloats([{ i: 0, x: W * .05, y: H * .05, width: W * .4, height: W * .3 }, { i: 1, x: W * .5, y: H * .5, width: W * .4, height: W * .3 }]); api().poseLayout(id, { x: 6, y: -10, scale: .62, rot: 0 }); await k.sleep(700); check('空佈局', id); check('照片', api().floats()[0].id); api().poseLayout(id, { x: 6, y: -10, scale: .62, rot: 17 }); await k.sleep(500); check('轉了角度的空佈局', id);
      for (let i = 0; i < 1; i++) { api().raiseLayout(id); await k.sleep(300); } check('夾在兩張照片中間的佈局', id);
      /* 擠壓途中請網頁照新的寬高重畫：當場畫的那張要跟停下來之後畫的一樣 */
      { const f = api().floats()[0]; api().styleFloat(0, { imgRadius: 24, imgStrokeWidth: 3 }); await k.sleep(700); const s = { cx: f.x + f.width / 2 + 12, cy: f.y + f.height / 2, w: f.width + 24, h: f.height, sx: 1 + 24 / f.width, sy: 1 }, z = px(host.part(f.id, 'object', 0, 0, W, H, D)); host.resize(f.id, 1, 0, s); const a = px(host.part(f.id, 'object', 0, 0, W, H, D)); await k.sleep(700); const b = px(host.part(f.id, 'object', 0, 0, W, H, D)); let bad = 0, moved = 0; for (let i = 0; i < a.length; i += 4) { if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 3] - b[i + 3]) > 12) bad++; if (Math.abs(a[i + 3] - z[i + 3]) > 12) moved++; }
        r.say(moved > 200 && bad < 60, `擠壓途中重畫：有換成新的寬高（${moved} 個像素變了）、跟停下來後不同 ${bad} 個像素`); }
      const files = (window as any).__abaiQAFiles(); await api().importMedia(files.slice(0, files.length - api().floats().length)); await k.sleep(1500); await api().fillTestLayout(id, files); await k.sleep(1200); api().poseLayout(id, { x: -4, y: 9, scale: .7, rot: 11 }); await k.sleep(600); check('放了照片的佈局', id);
      return r.out();
    } },
    { id: 'crossCellParts', limitSec: 150, name: '跨頁拼圖：格子裡的照片拆成下面、照片、形狀、上面，疊回去跟原本一樣；移動、放大後寫回去也一樣（一般、間距圓角、無縫融合、轉角度、中間有小方塊）', run: async () => {
      const r = report(); await start(3); await open('layout'); all<HTMLButtonElement>('[data-layout-panel] button').filter(b => /^\d+張:/.test(b.title))[1]?.click(); await k.sleep(900); await close();
      const id = one('[data-layout-content-wrapper]')?.dataset.layoutId; if (!id) return { ok: false, detail: '✗ 加不進佈局' }; const W = api().previewW, H = api().previewH, D = 2, host = () => api().stage().host;
      const files = (window as any).__abaiQAFiles(); await api().importMedia(files.slice(0, files.length - api().floats().length)); await k.sleep(1500); await api().fillTestLayout(id, files); await k.sleep(1200);
      const px = (c: HTMLCanvasElement) => c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
      /* 原生怎麼疊：下面、照片（照形狀裁）、上面 */
      const stack = (own: string, dx = 0, dy = 0, z = 1, about = [0, 0], base = 1) => { const [below, photo, shape, above] = (['below', 'object', 'mask', 'above'] as const).map(side => host().part(own, side, 0, 0, W, H, D) as HTMLCanvasElement | null); if (!below || !photo || !shape) return null; void base;
        const mid = document.createElement('canvas'); mid.width = below.width; mid.height = below.height; const m = mid.getContext('2d')!; m.imageSmoothingQuality = 'high'; m.setTransform(z, 0, 0, z, (about[0] * (1 - z) + dx) * D, (about[1] * (1 - z) + dy) * D); m.drawImage(photo, 0, 0); m.setTransform(1, 0, 0, 1, 0, 0); m.globalCompositeOperation = 'destination-in'; m.drawImage(shape, 0, 0);
        const g = below.getContext('2d')!; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.drawImage(mid, 0, 0); if (above) g.drawImage(above, 0, 0); return below; };
      const apart = (a: Uint8ClampedArray, b: Uint8ClampedArray) => { let bad = 0, most = 0, sum = 0; const w = Math.round(W * D), bx = [1e9, 1e9, 0, 0]; for (let i = 0; i < a.length; i += 4) { const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])); most = Math.max(most, d); sum += d; if (d > 12) { bad++; const x = i / 4 % w / D, y = Math.floor(i / 4 / w) / D; bx[0] = Math.min(bx[0], x); bx[1] = Math.min(bx[1], y); bx[2] = Math.max(bx[2], x); bx[3] = Math.max(bx[3], y); } } return { where: bad ? `，在 ${bx.map(v => v.toFixed(0)).join(',')}` : '', bad: bad / (a.length / 4) * 100, most, mean: sum / (a.length / 4) }; };
      const check = async (name: string, i = 0) => {
        api().selectCell(id, i); await k.sleep(700); const own = `cell|${id}|${i}`, v = host().lift(); if (typeof v === 'string') { r.say(false, `${name}：不能交給原生（${v}）`); return; }
        const still = () => { const c = document.createElement('canvas'); void c; return api().stagePicture(0, D) as HTMLCanvasElement; }, full = still(), fullPx = full && px(full), sum = stack(own); if (!full || !sum) { r.say(false, `${name}：畫不出來`); return; } const a = apart(fullPx, px(sum)); if (a.bad >= .25) { const w = full.width, y = Math.round(H * D * .4), sp = px(sum), line = (q: Uint8ClampedArray, x0: number) => Array.from({ length: 6 }, (_, n) => q[(y * w + x0 + n) * 4]).join(','), L = Math.round(+(a.where.match(/在 (\d+)/)?.[1] ?? 0) * D) - 2; r.note(`左邊：畫面 ${line(fullPx, L)}｜疊的 ${line(sp, L)}`); } r.say(a.bad < .25 && a.mean < .6, `${name}：疊回去平均差 ${a.mean.toFixed(2)}、明顯不同 ${a.bad.toFixed(3)}%（最多差 ${a.most}${a.where}）`);
        /* 拖 14、9 點再放手：原生停在哪裡，網頁就要畫在哪裡 */
        const q = v.config.cell!, back = api().cells(id)[i], rot = q.rot * Math.PI / 180, lim = (x: number, y: number, k2: number) => { const lx0 = (x - q.x) * Math.cos(rot) + (y - q.y) * Math.sin(rot), ly0 = -(x - q.x) * Math.sin(rot) + (y - q.y) * Math.cos(rot), mx = Math.max(0, (q.pw * k2 - q.w) / 2), my = Math.max(0, (q.ph * k2 - q.h) / 2), lx = Math.min(mx, Math.max(-mx, lx0)), ly = Math.min(my, Math.max(-my, ly0)); return [q.x + lx * Math.cos(rot) - ly * Math.sin(rot), q.y + lx * Math.sin(rot) + ly * Math.cos(rot)]; };
        for (const [what, dx, dy, k2] of [['拖動', 14, 9, 1], ['放大', 0, 0, 1.25]] as [string, number, number, number][]) {
          const v2 = host().lift() as any, [lx, ly] = lim(v2.config.cx + dx, v2.config.cy + dy, k2), whole = (v: number) => k2 === 1 ? Math.trunc(v * D + Math.sign(v) * 1e-6) / D : v, cx = v2.config.cx + whole(lx - v2.config.cx), cy = v2.config.cy + whole(ly - v2.config.cy), moved = stack(own, cx - v2.config.cx, cy - v2.config.cy, k2, [v2.config.cx, v2.config.cy]); if (!moved) { r.say(false, `${name}${what}：畫不出來`); return; } const want = px(moved);
          const ok = host().dropped({ mode: k2 === 1 ? 'drag' : 'pinch', cx, cy, k: k2, rot: v2.config.rot, w: v2.config.w * k2, h: v2.config.h * k2 }, own), t0 = performance.now(), done = await wait(() => host().painted(own), 900), ms = performance.now() - t0; await k.sleep(50); const now = apart(want, px(still())), v3 = host().lift() as any;
          r.say(ok !== false && done && now.bad < 1.2 && now.mean < 1.6 && Math.hypot(v3.config.cx - cx, v3.config.cy - cy) < .1 && Math.abs(v3.config.w - v2.config.w * k2) < .1, `${name}${what}：放手後跟原生停的樣子平均差 ${now.mean.toFixed(2)}、明顯不同 ${now.bad.toFixed(3)}%${now.where}、位置差 ${Math.hypot(v3.config.cx - cx, v3.config.cy - cy).toFixed(2)}，網頁 ${ms.toFixed(0)} 毫秒畫好`);
        }
        api().poseCell(id, i, back); await k.sleep(300);
      };
      const zoomed = { zoom: 1.6, offsetX: .05, offsetY: -.04 }; api().poseCell(id, 0, zoomed); api().poseCell(id, 1, zoomed);
      const pose = async (t: any, patch: any) => { api().poseLayout(id, t); api().patchLayout(id, patch); await k.sleep(600); }, flat = { x: 4, y: -6, scale: .8, rot: 0 };
      await pose(flat, { gap: 0, radius: 0 }); await check('一般佈局'); await check('一般佈局第二格', 1); await pose(flat, { gap: 14, radius: 22 }); await check('間距圓角'); await pose({ ...flat, rot: 13 }, { gap: 10, radius: 0 }); await check('轉了角度'); await pose(flat, { gap: 0, radius: 0, ratio: '1:1' }); await check('佈局自己的比例');
      api().poseCell(id, 0, { rotation: 90 }); await pose(flat, { ratio: '' }); await check('轉了 90 度的照片'); api().poseCell(id, 0, { rotation: 0 });
      for (const n of [0, 60]) { await pose(flat, { seamless: true, seamlessAmount: n }); await check(`無縫融合 ${n}`); await check(`無縫融合 ${n} 第二格`, 1); } await pose(flat, { seamless: false });
      /* 中間疊著小方塊的佈局：底下那格被小方塊蓋住的地方不能跟著動 */
const { TEMPLATE_MAP } = await import('./layoutTemplates'), at = TEMPLATE_MAP[4].findIndex((t: any) => t.rects.some((q: any) => q.squareOverlay)); api().patchLayout(id, (l: any) => ({ images: [0, 1, 2, 3].map(i => ({ ...l.images[i % l.images.length], id: `${l.images[0].id}-${i}`, zoom: 1.4, offsetX: 0, offsetY: 0 })), templateIndex: at })); await k.sleep(1200); await check('中間有小方塊：底下那格'); await check('中間有小方塊：小方塊', 3);
      return r.out();
    } },
    { id: 'crossCellLift', limitSec: 300, name: '跨頁拼圖：佈局格子裡的照片移動、縮放由原生每秒 120 格直接動，永遠蓋滿格子，間距、圓角、無縫融合都不變，放手看不出換手', run: async () => {
      const r = report(), qa = await nativePlugin<any>('ABAIQA').catch(() => null), sg = await nativePlugin<any>('ABAICrossStage').catch(() => null); if (!qa?.screenGrab || !sg?.drive) return { ok: false, detail: '這台沒有截圖接口' };
      await start(3); await open('layout'); all<HTMLButtonElement>('[data-layout-panel] button').filter(b => /^\d+張:/.test(b.title))[1]?.click(); await k.sleep(900); await close();
      const id = one('[data-layout-content-wrapper]')?.dataset.layoutId; if (!id) return { ok: false, detail: '✗ 加不進佈局' }; const files = (window as any).__abaiQAFiles(); await api().importMedia(files.slice(0, files.length - api().floats().length)); await k.sleep(1500); await api().fillTestLayout(id, files); await k.sleep(1200);
      const log = (from: number) => (((window as any).__abaiStageLog ?? []) as [number, string][]).filter(v => v[0] > from - 1500).slice(-14).map(v => `${v[0] - Math.round(from)} ${v[1]}`).join(' | ');
      const { grab, apart, hand } = liftRig(r, qa, sg); await qa.whitePause?.({ on: true });
      try {
        for (const [name, patch, i] of [['一般佈局', { gap: 0, radius: 0, seamless: false }, 0], ['間距圓角', { gap: 14, radius: 22, seamless: false }, 1], ['無縫融合', { gap: 0, radius: 0, seamless: true, seamlessAmount: 60 }, 0]] as [string, any, number][]) {
          api().deselect(); api().patchLayout(id, patch); api().poseLayout(id, { x: 0, y: 0, scale: .85, rot: 0 }); api().poseCell(id, i, { zoom: 1.5, offsetX: 0, offsetY: 0 }); await k.sleep(900);
          for (const what of ['移動', '放大']) {
            const sizes = () => all<HTMLCanvasElement>(`[data-layout-content-wrapper][data-layout-id="${id}"] canvas`).map(c => `${c.width}×${c.height}${c.style.display === 'none' || c.style.visibility === 'hidden' || c.style.opacity === '0' ? '藏' : ''}`).join(','), was = sizes(); api().selectCell(id, i); const t1 = performance.now(); if (!await wait(() => api().stage().liftReady(), 6000)) { r.say(false, `${name}${what}：原生沒準備好（${api().stage().liftWhy}）`); continue; } const ready = performance.now() - t1; await k.sleep(900);   /* 剛重新選取時手上的圖可能還是上一次的，停 0.35 秒會重新準備；真人是先點選、再放兩根手指 */
            const v = api().stage().host.lift(), cell = one(`[data-layout-content-wrapper][data-layout-id="${id}"] [data-cell-id="${i}"]`) ?? one(`[data-layout-content-wrapper][data-layout-id="${id}"]`)!, q = cell.getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + q.height / 2, from = what === '移動' ? [[x, y]] : [[x - 40, y], [x + 40, y]], to = what === '移動' ? [[x + 26, y + 18]] : [[x - 66, y - 6], [x + 66, y + 6]], before = api().cells(id)[i], h = hand([x, y]), t0 = performance.now();
            await h.down(from); if (!api().stage().holding) { r.say(false, `${name}${what}：原生沒接手（${api().stage().liftWhy}；選取前畫布 ${was}、選取後 ${sizes()}；${log(t1)}）`); await h.up(); await k.sleep(600); continue; } const took = performance.now() - t0;
            h.move(from.map(([a, b]) => [a + 14, b])); const d = await sg.drive({ from, to, ms: 900 }), n = (await sg.stats()).lift, held = await grab('cell-held'); await h.up(); await wait(() => !api().stage().holding, 1500); await k.sleep(250); const now = api().cells(id)[i], v2 = api().stage().host.lift(); api().deselect(); await k.sleep(600); const settled = await grab('cell-settled'), a = apart(held, settled), hz = d.ticks / d.ms * 1000, max = Math.min(120, d.maxHz);
            r.say(d.lowPower || hz > max * .93 && d.slowest < 26, `${name}${what}：每秒 ${hz.toFixed(0)} 格（上限 ${max}）、畫面真的動了 ${d.steps} 次、最久一格 ${d.slowest?.toFixed(0)} 毫秒、準備 ${ready.toFixed(0)} 毫秒、接手 ${took.toFixed(0)} 毫秒`);
            r.say(typeof v !== 'string' && typeof v2 !== 'string' && Math.hypot(v2.config.cx - n.cx, v2.config.cy - n.cy) < .3 && (what === '移動' ? Math.hypot(now.offsetX - before.offsetX, now.offsetY - before.offsetY) > .02 : now.zoom > before.zoom * 1.3), `${name}${what}：寫回作品（位移 ${now.offsetX.toFixed(3)}、${now.offsetY.toFixed(3)}，放大 ${now.zoom.toFixed(2)}）`); r.say(a.mean < 1.6 && a.bad < 1.2, `${name}${what}：放手前後畫面平均差 ${a.mean.toFixed(2)}、明顯不同 ${a.bad.toFixed(2)}%${a.where}`); await k.sleep(300);
          }
        }
      } finally { await qa.whitePause?.({ on: false }); await sg.qaFingers({ off: true }); }
      return r.out();
    } },
    { id: 'crossLayoutSheet', limitSec: 150, name: '跨頁拼圖：原生縮放用的圖裡，佈局的照片直接從原圖畫（縮到很小再放大一樣清楚），位置、顏色跟畫面上的一樣', run: async () => {
      const r = report(); await start(2); await open('layout'); all<HTMLButtonElement>('[data-layout-panel] button').filter(b => /^\d+張:/.test(b.title))[1]?.click(); await k.sleep(900); await close();
      const id = one('[data-layout-content-wrapper]')?.dataset.layoutId; if (!id) return { ok: false, detail: '✗ 加不進佈局' }; const files = (window as any).__abaiQAFiles(); await api().importMedia(files.slice(0, files.length - api().floats().length)); await k.sleep(1500); await api().fillTestLayout(id, files); await k.sleep(1200); api().deselect();
      const W = api().previewW, H = api().previewH, D = Math.max(1, window.devicePixelRatio || 1), host = api().stage().host, px = (c: HTMLCanvasElement) => { const a = c.getContext('2d')!.getImageData(0, 0, c.width, c.height), o = { w: c.width, h: c.height, a: a.data }; c.width = c.height = 1; return o; };
      const gap = (p: any, q: any) => { let sum = 0, n = 0, bad = 0, most = 0; const at = (o: any, x: number, y: number, c: number) => { let t = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) t += o.a[((y + j) * o.w + x + i) * 4 + c]; return t / 9; }; for (let y = 2; y < p.h - 2; y += 3) for (let x = 2; x < p.w - 2; x += 3) { let d = 0; for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(at(p, x, y, c) - at(q, x, y, c))); sum += d; n++; most = Math.max(most, d); if (d > 20) bad++; } return { mean: sum / n, bad: bad / n * 100, most }; };
      const fine = (o: any) => { let s = 0, n = 0; for (let y = 1; y < o.h - 1; y += 2) for (let x = 1; x < o.w - 1; x += 2) { const i = (y * o.w + x) * 4 + 1; s += Math.abs(4 * o.a[i] - o.a[i - 4] - o.a[i + 4] - o.a[i - o.w * 4] - o.a[i + o.w * 4]); n++; } return s / n; };
      for (const [name, patch, pose] of [['沒間距', { gap: 0, radius: 0, seamless: false }, { x: 0, y: 0, scale: 1, rot: 0 }], ['間距圓角縮小', { gap: 14, radius: 22, seamless: false }, { x: 9, y: -14, scale: .7, rot: 0 }], ['轉 12 度', { gap: 14, radius: 22, seamless: false }, { x: 0, y: 0, scale: .7, rot: 12 }], ['無縫融合', { gap: 0, radius: 0, seamless: true, seamlessAmount: 60 }, { x: 0, y: 0, scale: .85, rot: 0 }]] as [string, any, any][]) {
        api().patchLayout(id, patch); api().poseLayout(id, pose); await k.sleep(1600);
        const t0 = performance.now(), a = host.capture(0, 0, W, H, D), ms = performance.now() - t0, b = host.capture(0, 0, W, H, D, true); if (!a || !b) { r.say(false, `${name}：畫不出來`); continue; }
        const d = gap(px(a), px(b)); r.say(d.mean < 1.2 && d.bad < .4, `${name}：跟畫面上的平均差 ${d.mean.toFixed(2)}、明顯不同 ${d.bad.toFixed(2)}%、最大 ${d.most.toFixed(0)}（畫了 ${ms.toFixed(0)} 毫秒）`);
      }
      api().patchLayout(id, { gap: 0, radius: 0, seamless: false }); api().poseLayout(id, { x: 0, y: 0, scale: 1, rot: 0 }); await k.sleep(1600); const one1 = host.capture(0, 0, W, H, D * 2), big = one1 && px(one1), s1 = big ? fine(big) : 0;
      const z = async (to: number) => { const sg = await nativePlugin<any>('ABAICrossStage').catch(() => null), h = zoomHand(sg, !!sg); await h.down(); for (let i = 1; i <= 14; i++) { h.move(1 + (to - 1) * i / 14); await frame(); } await h.up(); await k.sleep(2200); };
      if (typeof Touch === 'undefined') { r.note('電腦上沒有手指事件，縮小再放大那一段略過'); return r.out(); }
      await z(.55); const small = host.capture(0, 0, W, H, D * 2), t = small && px(small), s2 = t ? fine(t) : 0, d = big && t ? gap(big, t) : { mean: 99, bad: 99, most: 0 }, old = host.capture(0, 0, W, H, D * 2, true), s3 = old ? fine(px(old)) : 0;
      r.say(s1 > 0 && s2 / s1 > .97 && d.mean < 1.2 && d.bad < .4, `縮小後再畫兩倍大的圖：清楚度 ${(s2 / s1 * 100).toFixed(0)}%（抄畫面上那張只有 ${(s3 / s1 * 100).toFixed(0)}%）、平均差 ${d.mean.toFixed(2)}、明顯不同 ${d.bad.toFixed(2)}%`);
      return r.out();
    } },
    { id: 'crossGlide120', limitSec: 120, name: '跨頁拼圖新增、移動頁面後自動捲過去：系統捲動每秒 120 格，按鈕、加號同一格跟著；捲到一半做別的事不會卡住或跳位', run: async () => {
      const r = report(), sg = await nativePlugin<any>('ABAICrossStage').catch(() => null), qa = await nativePlugin<any>('ABAIQA').catch(() => null), g = window as any; if (!sg?.stats) return { ok: false, detail: '這台沒有測試接口' };
      await start(2); await close(); api().deselect(); await k.sleep(500); const view = one('[data-grid-preview-viewport]')!, W = api().previewW; await qa?.whitePause?.({ on: true });
      try {
        for (const [name, go, n] of [['右邊加一頁', () => api().pageAction(0, 'right'), 2], ['再加一頁', () => api().pageAction(1, 'right'), 3], ['複製一頁', () => api().pageAction(2, 'duplicate'), 4], ['第四頁往左移', () => api().pageAction(3, 'move-left'), 4]] as [string, () => void, number][]) {
          await k.sleep(500); g.__abaiStage && (g.__abaiStage.glide = null); const x0 = view.scrollLeft; go(); await wait(() => api().pages() === n && !!g.__abaiStage?.glide, 2500); await k.sleep(200); const d = g.__abaiStage?.glide, f = (await sg.stats()).follow; if (!d) { r.say(Math.abs(view.scrollLeft - x0) < 1, `${name}：沒有捲（本來就在位置上）`); continue; }
          const hz = d.ticks / .33; r.say(!!d.ok && d.finished && hz > 120 * .9 && d.slowest < 13, `${name}：${d.ok ? `每秒 ${hz.toFixed(0)} 格、最久一格 ${Number(d.slowest).toFixed(0)} 毫秒${d.finished ? '' : '、沒走完'}` : '原生沒接手（網頁自己捲）'}`); r.say(!!f?.system && Math.abs(view.scrollLeft - x0) > W * .3, `${name}：捲了 ${(view.scrollLeft - x0).toFixed(0)} 點`);
        }
        /* 剛開始捲就刪頁：不能兩邊搶著捲 */
        const n = api().pages(); api().pageAction(n - 1, 'right'); await wait(() => api().pages() === n + 1); await k.sleep(90); api().pageAction(n, 'delete'); const ok = await wait(() => api().pages() === n, 4000); await k.sleep(900); const x = view.scrollLeft; await k.sleep(300);
        r.say(ok && Math.abs(view.scrollLeft - x) < .6 && x <= view.scrollWidth - view.clientWidth + 1, `捲到一半刪頁：${ok ? '刪好' : '沒刪掉'}、停在 ${x.toFixed(0)}（最多 ${view.scrollWidth - view.clientWidth}）`); r.say(await wait(() => api().stage().ready(), 6000), '之後縮放用的圖也準備好');
      } finally { await qa?.whitePause?.({ on: false }); }
      return r.out();
    } },
    { id: 'crossSort120', limitSec: 180, name: '跨頁拼圖長按排頁面：抓著的頁面、讓位、靠邊自動捲、放手歸位都由原生每秒 120 格直接動；跨兩頁的照片不會被切開；換手看不出來', run: async () => {
      const r = report(), qa = await nativePlugin<any>('ABAIQA').catch(() => null), sg = await nativePlugin<any>('ABAICrossStage').catch(() => null); if (!qa?.screenGrab || !sg?.qaGrip) return { ok: false, detail: '這台沒有截圖接口' };
      await start(3); for (let n = 2; n <= 6; n++) { api().pageAction(n - 2, 'right'); await wait(() => api().pages() === n); await k.sleep(700); }
      const view = one('[data-grid-preview-viewport]')!; view.scrollLeft = 0; const W = api().previewW, H = api().previewH; api().placeFloats([{ i: 0, x: W * .1, y: H * .06, width: W * .5, height: W * .4 }, { i: 1, x: W * .62, y: H * .4, width: W * .6, height: W * .45 }, { i: 2, x: W * 1.3, y: H * .7, width: W * .5, height: W * .4 }]); api().styleFloat(1, { imgShadow: 60 }); api().addText({ y: H * .3, height: 60 }); await k.sleep(600); await close(); api().deselect(); await k.sleep(1200);
      const v = workRect(view), grab = async (key: string) => { const s = await qa.screenGrab({ key, x: v.left, y: v.top, w: v.width, h: one('[data-page-id]')!.getBoundingClientRect().bottom - v.top, hd: true, pixels: true }); return { w: s.w as number, h: s.h as number, a: Uint8Array.from(atob(s.px), c => c.charCodeAt(0)) }; };
      const apart = (p: any, q: any) => { let sum = 0, bad = 0, n = 0, bx = [1e9, 1e9, 0, 0]; const at = (o: any, x: number, y: number, c: number) => { let t = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) t += o.a[((y + j) * o.w + x + i) * 4 + c]; return t / 9; }; for (let y = 3; y < p.h - 3; y += 3) for (let x = 3; x < p.w - 3; x += 3) { let d = 0; for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(at(p, x, y, c) - at(q, x, y, c))); sum += d; n++; if (d > 20) { bad++; bx = [Math.min(bx[0], x), Math.min(bx[1], y), Math.max(bx[2], x), Math.max(bx[3], y)]; } } return { mean: sum / n, bad: bad / n * 100, where: bad ? `在 ${bx.map(z => (z / p.w * v.width).toFixed(0)).join(',')}` : '' }; };
      /* 差太多時才算：整張移幾個像素最像（0,0＝沒有移位），還有差在哪一段 */
      const shifts = (p: any, q: any) => { const m = (ox: number, oy: number, x0 = 6, x1 = p.w - 6) => { let s2 = 0, n = 0; for (let y = 6; y < p.h - 6; y += 5) for (let x = x0; x < x1; x += 3) { s2 += Math.abs(p.a[(y * p.w + x) * 4 + 1] - q.a[((y + oy) * p.w + x + ox) * 4 + 1]); n++; } return s2 / n; }; const l: [number, number, number][] = []; for (const ox of [-2, -1, 0, 1, 2]) for (const oy of [-1, 0, 1]) l.push([m(ox, oy), ox, oy]); l.sort((a, b) => a[0] - b[0]); const box = [1e9, 1e9, 0, 0], cp = [0, 0, 0], cq = [0, 0, 0]; let c2 = 0; for (let y = 3; y < p.h - 3; y += 3) for (let x = Math.floor(p.w * 5 / 6); x < p.w - 3; x += 3) { const i = (y * p.w + x) * 4; if (Math.abs(p.a[i + 1] - q.a[i + 1]) > 20) { box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y); c2++; for (let c = 0; c < 3; c++) { cp[c] += p.a[i + c]; cq[c] += q.a[i + c]; } } } const mean = (a: number[]) => a.map(z => Math.round(z / Math.max(1, c2))).join('/'); return `右邊不同的範圍 ${box.map(z => (z / p.w * v.width).toFixed(0)).join(',')}、原生 ${mean(cp)}、網頁 ${mean(cq)}、${c2} 點；最像的位移 ${l[0][1]},${l[0][2]}（差 ${l[0][0].toFixed(2)}，沒移 ${m(0, 0).toFixed(2)}）、由左到右 ${[0, 1, 2, 3, 4, 5].map(i => m(0, 0, 6 + Math.floor((p.w - 12) * i / 6), 6 + Math.floor((p.w - 12) * (i + 1) / 6)).toFixed(1)).join(' ')}`; };
      const ids = () => all('[data-page-id]').filter((e, i, l) => l.findIndex(o => o.dataset.pageId === e.dataset.pageId) === i).map(e => ({ id: e.dataset.pageId!, x: e.getBoundingClientRect().left })).sort((a, b) => a.x - b.x).map(e => e.id), st = () => api().stage(), stride = one('[data-page-id]')!.getBoundingClientRect().width, mid = v.left + v.width / 2;
      await qa.whitePause?.({ on: true }); try {
        for (const [name, idx, dx, ms, to] of [['抓起來又放回', 0, 0, 300, 0], ['往後換一頁', 0, stride * .6, 650, 1], ['往前換回來', 1, -stride * .6, 650, 0], ['拉到邊邊自動捲到最後', 0, 9999, 3600, 5]] as [string, number, number, number, number][]) { const x0 = dx > 999 || !dx ? mid : dx > 0 ? mid - 95 : mid + 95;
          if (!await wait(() => st().ready(), 9000)) { r.say(false, `${name}：圖沒準備好（${st().why}）`); break; } await k.sleep(300); const was = ids(), cross = api().floats()[1], before = await grab('sort-before'), gripDx = (() => { const p = one(`[data-page-id="${was[idx]}"]`)!.getBoundingClientRect(), g = one(`[data-cross-native-page="drag:${was[idx]}"]`)!.getBoundingClientRect(); return g.left + g.width / 2 - p.left - p.width / 2; })(), end = dx > 999 ? innerWidth - 6 : x0 + dx;
          let open2 = () => {}; st().qaHold = new Promise<void>(res => { open2 = res; }); await sg.qaGrip({ phase: 'begin', x: x0 }); const t0 = performance.now(); api().pageSort('begin', x0, idx); if (!await wait(() => st().sorting === 2, 900)) { r.say(false, `${name}：原生沒接手（${st().sortWhy}）`); open2(); st().qaHold = null; await sg.qaGrip({ phase: 'end' }); api().pageSort('end', 0); await k.sleep(900); continue; }
          const took = performance.now() - t0; await k.sleep(200); if (dx) { await sg.qaGrip({ x: x0, to: end, ms: dx > 999 ? 500 : ms }); await k.sleep(ms + 80); } if (dx && dx < 999) { const s0 = (await sg.stats()).sort, W0 = stride, want = s0.x + (idx + .5) * W0 + s0.off[idx] * W0 / W; r.say(s0.grip.length === 2 && Math.abs(s0.grip[0] - want - gripDx) < 1.5, `${name}：握把跟著頁面走（握把 ${s0.grip[0]?.toFixed(0) ?? '找不到'}、應該在 ${(want + gripDx).toFixed(0)}），加號與其他按鈕都藏起來`); } if (!dx) await k.sleep(ms); await sg.qaGrip({ phase: 'end' }); api().pageSort('end', 0); await wait(() => st().sorting === 0, 900); await k.sleep(900); const s = await sg.stats(), held = await grab('sort-held'), slip = one('[data-page-id]')!.getBoundingClientRect().left - (s.sort?.x ?? 0); open2(); st().qaHold = null; await k.sleep(400); const after = await grab('sort-after'), gone = !(await sg.stats()).showing, now = ids(), want = [...was]; want.splice(to, 0, want.splice(idx, 1)[0]);
          const hz = s.ticks / s.ms * 1000, max = Math.min(120, s.maxHz), a = apart(held, after), moved = api().floats().find((f: any) => f.id === cross.id), slot = now.indexOf(was[Math.floor((cross.x + cross.width / 2) / W)]);
          r.say(s.lowPower || hz > max * .93 && s.slowest < 26, `${name}：每秒 ${hz.toFixed(0)} 格（上限 ${max}）、最久一格 ${s.slowest.toFixed(0)} 毫秒${s.hitches.length ? `（${s.hitches.slice(0, 6).map((v: number[]) => `${v[0].toFixed(0)}:${v[1].toFixed(0)}`).join(' ')}）` : ''}、每格算 ${s.work.toFixed(1)} 毫秒、接手 ${took.toFixed(0)} 毫秒`);
          r.say(gone && now.join() === want.join() && Math.abs(moved.x - (cross.x + (slot - Math.floor((cross.x + cross.width / 2) / W)) * W)) < .01, `${name}：順序 ${now.map(id => was.indexOf(id) + 1).join('、')}，跨頁的照片跟著自己那一頁`); r.say(a.mean < 1.6 && a.bad < 1.2, `${name}：收掉前後畫面平均差 ${a.mean.toFixed(2)}、明顯不同 ${a.bad.toFixed(2)}%${a.where}；左右差 ${slip.toFixed(2)} 點${a.mean < 1.6 && a.bad < 1.2 ? '' : `；${shifts(held, after)}`}`);
          if (!dx) { const b = apart(before, held); r.say(b.mean < 1.6 && b.bad < 1.2, `${name}：跟抓起來之前平均差 ${b.mean.toFixed(2)}、明顯不同 ${b.bad.toFixed(2)}%${b.where}`); }
        }
      } finally { await qa.whitePause?.({ on: false }); st().qaHold = null; }
      return r.out();
    } },
    { id: 'crossStagePicture', limitSec: 120, name: '跨頁拼圖：交給原生移動的那張圖，跟畫面上看到的一樣（佈局、樣式照片、混合、文字、貼圖）', run: async () => {
      const r = report(); await start(2); const files = await k.photos(4), qa = await nativePlugin<any>('ABAIQA').catch(() => null); if (!qa?.screenGrab) return { ok: false, detail: '這台沒有截圖接口' };
      const W = api().previewW as number, H = api().previewH as number, D = devicePixelRatio;
      const compare = async (label: string) => { api().deselect(); await k.sleep(900); const e = one('[data-page-id]')!, q = e.getBoundingClientRect(), g = await qa.screenGrab({ key: `stage-${label}`, x: q.left, y: q.top, w: q.width, h: q.height, hd: true, pixels: true }), a = Uint8ClampedArray.from(atob(g.px), c => c.charCodeAt(0));
        const t0 = performance.now(), c = api().stagePicture(0, g.w / W) as HTMLCanvasElement | null; if (!c) { r.say(false, `${label}：畫不出來`); return; } const ms = performance.now() - t0, b = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let sum = 0, bad = 0, n = 0, bx = [1e9, 1e9, 0, 0];
        /* 3×3 平均再比：兩邊的圖片縮放取樣不同，單一像素的細紋不算 */
        const at = (p: Uint8ClampedArray, w: number, x: number, y: number, ch: number) => { let v = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) v += p[((y + j) * w + x + i) * 4 + ch]; return v / 9; };
        for (let y = 4; y < Math.min(g.h, c.height) - 4; y += 2) for (let x = 4; x < Math.min(g.w, c.width) - 4; x += 2) { let d = 0; for (let ch = 0; ch < 3; ch++) d = Math.max(d, Math.abs(at(a, g.w, x, y, ch) - at(b, c.width, x, y, ch))); sum += d; n++; if (d > 20) { bad++; bx = [Math.min(bx[0], x), Math.min(bx[1], y), Math.max(bx[2], x), Math.max(bx[3], y)]; } }
        /* 沒過時：把原生那張整張挪一點再比，看是不是只差在位置（頁面在畫面上沒落在整數像素） */
        if (sum / n >= 1.5 || bad / n >= .004) { const tries: string[] = []; for (const [sx, sy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]]) { let no = 0, m = 0, tot = 0; for (let y = 6; y < Math.min(g.h, c.height) - 6; y += 3) for (let x = 6; x < Math.min(g.w, c.width) - 6; x += 3) { let d = 0; for (let ch = 0; ch < 3; ch++) d = Math.max(d, Math.abs(at(a, g.w, x, y, ch) - at(b, c.width, x + sx, y + sy, ch))); tot += d; m++; if (d > 20) no++; } tries.push(`挪 ${sx},${sy}：${(tot / m).toFixed(2)}／${(no / m * 100).toFixed(2)}%`); }
          const zone: string[] = []; for (let gy = 0; gy < 8; gy++) for (let gx = 0; gx < 6; gx++) { let no = 0; for (let y = Math.max(4, Math.floor(gy * g.h / 8)); y < Math.min(g.h - 4, (gy + 1) * g.h / 8); y += 2) for (let x = Math.max(4, Math.floor(gx * g.w / 6)); x < Math.min(g.w - 4, (gx + 1) * g.w / 6); x += 2) { let d = 0; for (let ch = 0; ch < 3; ch++) d = Math.max(d, Math.abs(at(a, g.w, x, y, ch) - at(b, c.width, x, y, ch))); if (d > 20) no++; } if (no > 20) zone.push(`${gx},${gy}:${no}`); }
          r.note(`（${label}：頁面在螢幕像素 ${[q.left, q.top, q.width, q.height].map(v => (v * D).toFixed(2)).join(',')}、截圖 ${g.w}×${g.h}；${tries.join('、')}；不同的地方（6×8 格）${zone.join(' ')}）`); }
        r.say(sum / n < 1.5 && bad / n < .004, `${label}：平均差 ${(sum / n).toFixed(2)}、明顯不同 ${(bad / n * 100).toFixed(2)}%${bad ? `（在 ${bx.map(v => (v / g.w * W).toFixed(0)).join(',')}）` : ''}（畫一頁 ${ms.toFixed(0)} 毫秒、${c.width}×${c.height}）`); Object.assign(c.style, { position: 'fixed', left: `${q.left}px`, top: `${q.top}px`, width: `${q.width}px`, height: `${q.height}px`, zIndex: '99999999' }); document.body.append(c); await frame(); await frame(); await qa.screenGrab({ key: `stage-cap-${label}`, x: q.left, y: q.top, w: q.width, h: q.height, hd: true }); c.remove(); if (sum / n >= 1.5 || bad / n >= .004) await qa.screenDiff({ a: `stage-${label}`, b: `stage-cap-${label}`, name: `交給原生的圖-${label}` }).catch(() => null); const big = performance.now(), c3 = api().stagePicture(0, D * 3) as HTMLCanvasElement; c3?.getContext('2d')!.getImageData(0, 0, 1, 1); r.note(`${label}：三倍 ${c3?.width}×${c3?.height} 畫 ${(performance.now() - big).toFixed(0)} 毫秒`); for (const v of [c, c3]) if (v) v.width = v.height = 1; };
      api().placeFloats([{ i: 0, x: W * .08, y: H * .1, width: W * .5, height: W * .4 }, { i: 1, x: W * .35, y: H * .4, width: W * .5, height: W * .5 }]); await compare('兩張照片');
      api().styleFloat(1, { imgShadow: 70, imgRadius: 25, imgStrokeWidth: 4, imgGlow: 10 }); await compare('陰影圓角描邊發光'); api().styleFloat(1, { imgBlend: 'multiply', feather: 40, imgShadow: 0, imgStrokeWidth: 0, imgGlow: 0, rotation: 20 }); await compare('混合羽化旋轉'); api().styleFloat(1, { imgBlend: undefined, feather: 0, opacity: 60 }); await compare('半透明');
      api().addText({ y: 20, height: 60 }); await k.sleep(600); await close(); await compare('加文字');
      await open('layout'); all<HTMLButtonElement>('[data-layout-panel] button').filter(b => /^\d+張:/.test(b.title))[2]?.click(); await k.sleep(900); await close(); const id = one('[data-layout-content-wrapper]')?.dataset.layoutId; await compare('空佈局'); if (id) { api().placeFloats([]); await k.sleep(200); }
      return r.out();
    } },
    { id: 'crossOpenSmooth', limitSec: 120, name: '跨頁拼圖：每一種欄位從按下到升完都不卡（手機畫面、網頁各自逐格量）', run: async () => {
      const r = report(), qa = await nativePlugin<any>('ABAIQA').catch(() => null); if (!qa?.pace) return { ok: false, detail: '這台沒有量的接口' };
      await start(4); api().deselect(); await k.sleep(1500); await qa.whitePause?.({ on: true });
      for (const round of [1, 2]) for (const ui of ['media', 'layout', 'materials', 'background', 'motion', 'ratio']) {
        await k.sleep(900); await qa.pace({}); await k.sleep(120); const gaps: number[][] = [], t0 = performance.now(); let last = t0, on = true; const watch = (async () => { while (on) { await frame(); const n = performance.now(); gaps.push([last - t0, n - last]); last = n; } })();
        const c0 = performance.now(); one(`[data-cross-ui="${ui}"]`)?.click(); const sync = performance.now() - c0; await Promise.resolve(); const made = performance.now() - c0; void one('footer')?.getBoundingClientRect(); void document.body.offsetHeight; const laid = performance.now() - c0; await k.sleep(620); on = false; await watch; const rows = (await qa.pace({ off: true })).rows as number[][], from = 120;
        const move = rows.findIndex((v, i) => i > 0 && v[0] > from - 10 && Math.abs(v[1] - rows[i - 1][1]) > .5), slow = rows.slice(1).map((v, i) => [v[2] - from, v[2] - rows[i][2]]).filter(v => v[0] > 0 && v[1] > 13), worst = Math.max(0, ...slow.map(v => v[1]));
        const run = move < 0 ? [] : rows.slice(move, move + 40), steps = run.slice(1).map((v, i) => run[i][1] - v[1]), web = gaps.filter(v => v[1] > 25);
        const back = steps.filter(v => v < -.5).length, stall = steps.slice(1, 20).filter((v, i) => v < steps[i] * .45 && steps[i] > 5 && (steps[i + 2] ?? 0) > v * 1.6).length; r.say(!back && worst < 21 && move > 0 && rows[move][0] - from < 60, `${ui}（第 ${round} 次）：按下後 ${move < 0 ? '—' : (rows[move][0] - from).toFixed(0)} 毫秒開始升、每格走 ${steps.slice(0, 12).map(v => v.toFixed(0)).join(' ')}${back ? `、往回跳 ${back} 格` : ''}${stall ? `、頓 ${stall} 格` : ''}；畫面最久一格 ${worst.toFixed(0)}${slow.length ? `（${slow.slice(0, 5).map(v => `${v[0].toFixed(0)}:${v[1].toFixed(0)}`).join(' ')}）` : ''}；網頁：按下 ${sync.toFixed(0)}、做好 ${made.toFixed(0)}、排好 ${laid.toFixed(0)}、最久一格 ${Math.max(0, ...gaps.map(v => v[1])).toFixed(0)}${web.length ? `（${web.slice(0, 5).map(v => `${v[0].toFixed(0)}:${v[1].toFixed(0)}`).join(' ')}）` : ''}`);
        await close();
      }
      await qa.whitePause?.({ on: false });
      return r.out();
    } },
    { id: 'crossMediaPick', limitSec: 120, name: '跨頁媒體頁：點圖片、影片、檔案時欄位不會自己收掉；檔案選擇器馬上出來；選完後底部工具列不會跳', run: async () => {
      const r = report(), qa = await nativePlugin<any>('ABAIQA').catch(() => null); await start(1); const { isNative } = await import('./native');
      const foot = () => one('footer.cross-expanded'), dock = () => one('.cross-idle-dock')!, webDock = () => isNative() && !dock().classList.contains('cross-native-hidden');
      const watch = async (ms: number) => { const top = foot()?.getBoundingClientRect().top ?? -1; let gone = 0, moved = 0, web = 0, n = 0; const e = performance.now() + ms; while (performance.now() < e) { await frame(); n++; const f = foot(); if (!f) gone++; else moved = Math.max(moved, Math.abs(f.getBoundingClientRect().top - top)); if (webDock()) web++; } return { n, gone, moved, web }; };
      await open('media'); await k.sleep(600);
      if (isNative()) for (const [i, name] of ['圖片', '影片'].entries()) { (window as any).__abaiQAFiles = () => null;   /* 這裡要真的打開相簿 */ all('.cross-media-cards button')[i].click(); const up = await wait(() => !!one('[data-gallery-sheet]')); if (!up) { r.say(false, `${name}：相簿沒打開`); continue; } const a = await watch(700); one('[data-gallery-sheet] button[aria-label="返回"]')!.click(); const b = await watch(900); r.say(!one('[data-gallery-sheet]') && !a.gone && !b.gone && a.moved < .6 && b.moved < .6 && !a.web && !b.web, `${name}：開相簿到關掉共 ${a.n + b.n} 格，欄位不見 ${a.gone + b.gone} 格、移動 ${Math.max(a.moved, b.moved).toFixed(1)} 點`); }
      if (qa?.presented) { const card = all('.cross-media-cards button')[2], times: number[] = []; for (let i = 0; i < 2; i++) { const t0 = performance.now(); card.click(); let st: any = {}; while (performance.now() - t0 < 4000 && !st.name) { st = await qa.presented({}); } times.push(performance.now() - t0); const a = await watch(700); await qa.presented({ cancel: true }); const b = await watch(700); r.say(!!st.name && times[i] < 180 && !a.gone && !b.gone && Math.max(a.moved, b.moved) < .6, `檔案第 ${i + 1} 次：點下去 ${times[i].toFixed(0)} 毫秒後開始升起（要 <180），欄位不見 ${a.gone + b.gone} 格`); } }
      (window as any).__abaiQAFiles = () => [];
      const n = api().floats().length, w = watch(1600); await api().importMedia(await k.photos(1)); const c = await w; r.say(api().floats().length === n + 1 && !c.gone && c.moved < .6, `匯入後照片有進來、欄位還在原位（移動 ${c.moved.toFixed(1)} 點）`); await close(); await k.sleep(500);
      if (isNative()) { const q = one('[data-floating-id]')!.getBoundingClientRect(); await k.tapAt(q.left + q.width / 2, q.top + q.height / 2); await k.sleep(600); (window as any).__abaiQAFiles = () => null; one('[data-cross-photo-tool="photo-replace"]')?.click(); const up = await wait(() => !!one('[data-gallery-sheet]')); if (!up) r.say(false, '替換：相簿沒打開'); else { const a = await watch(700); one('[data-gallery-sheet] button[aria-label="返回"]')!.click(); const b = await watch(1000); r.say(!a.web && !b.web, `替換照片：相簿開關全程，底部只有原生那一排（露出網頁那排 ${a.web + b.web} 格）`); } }
      return r.out();
    } },
    { id: 'crossMediaFade', limitSec: 90, name: '跨頁欄位：媒體頁不能上下滑、沒有淡出；其他頁上方的淡出沒有斷層', run: async () => {
      const r = report(); await start(1); await open('media'); await k.sleep(300);
      const qa = await nativePlugin<any>('ABAIQA').catch(() => null), look = (key: string) => { const q = one('footer.cross-expanded')!.getBoundingClientRect(); return qa?.screenGrab?.({ key: `panel-${key}`, x: 0, y: q.top - 20, w: innerWidth, h: innerHeight - q.top + 20, hd: true, real: true }); };
      await look('media');
      const m = one('.cross-media-scroll')!, c = getComputedStyle(m); m.scrollTop = 50; r.say(m.scrollTop === 0 && c.overflowY === 'hidden' && c.touchAction === 'none', `媒體頁不能上下滑（硬捲之後停在 ${m.scrollTop}）`); r.say((c.maskImage || (c as any).webkitMaskImage) === 'none', '媒體頁上方沒有淡出、模糊');
      const cards = all('.cross-media-cards button'), sheet = one('footer.cross-expanded')!.getBoundingClientRect(); r.say(cards.length === 3 && m.scrollHeight <= m.clientHeight + 1, `三個按鈕全部放得下（內容 ${m.scrollHeight}、看得到 ${m.clientHeight}）`);
      const mids = cards.map(b => { const q = b.getBoundingClientRect(), i = b.querySelector('svg')!.getBoundingClientRect(), t = b.querySelector('span')!.getBoundingClientRect(); return { up: i.top - q.top, down: q.bottom - t.bottom, x: Math.abs(i.left + i.width / 2 - q.left - q.width / 2), bottom: q.bottom }; }); r.say(mids.every(v => v.x < .6 && Math.abs(v.up - v.down) < 3 && v.bottom < sheet.bottom), `圖標與字在卡片正中間（${mids.map(v => `上 ${v.up.toFixed(1)} 下 ${v.down.toFixed(1)} 左右差 ${v.x.toFixed(1)}`).join('、')}）`);
      const { PROJECT_FOLDER_PATH } = await import('../components/CrossMediaIcons'); r.say(cards[2]?.querySelector('path')?.getAttribute('d') === PROJECT_FOLDER_PATH, '檔案的圖標跟主頁的專案是同一條線'); await close();
      for (const ui of ['layout', 'materials', 'background']) { await open(ui); await k.sleep(250); const e = one('.cross-tool-body')!, mask = getComputedStyle(e).maskImage || (getComputedStyle(e) as any).webkitMaskImage, stops = [...mask.matchAll(/rgba?\(0, 0, 0(?:, ([\d.]+))?\) ([\d.]+)px/g)].map(v => [+v[2], v[1] === undefined ? 1 : +v[1]]);
        let jump = 0, bend = 0; const slope = stops.slice(1).map((v, i) => (v[1] - stops[i][1]) / Math.max(.01, v[0] - stops[i][0])); slope.forEach((v, i) => { jump = Math.max(jump, v); if (i) bend = Math.max(bend, Math.abs(v - slope[i - 1])); });
        r.say(stops.length >= 10 && jump < .06 && bend < .015 && slope[0] < .012 && slope[slope.length - 1] < .012 && parseFloat(getComputedStyle(e).paddingTop) >= stops[stops.length - 1][0] - .5, `${ui}：淡出 ${stops.length} 段，每點最多變 ${(jump * 100).toFixed(1)}%、頭尾 ${(slope[0] * 100).toFixed(1)}%／${(slope[slope.length - 1] * 100).toFixed(1)}%；停著時不蓋到第一排`); const list = one('.cross-tool-body .edge-scroll, .cross-tool-body [data-layout-panel]') ?? e; e.scrollTop = list.scrollTop = 34; await k.sleep(150); await look(ui); await close(); }
      return r.out();
    } },
    { id: 'crossRatioRide', limitSec: 200, name: '跨頁拼圖切換比例、直式橫式（原生圖層）：按下就動、一直往前走、按鈕跟著頁面、停的位置跟新版面一樣、連按接著走、半路碰畫面馬上讓開', run: async () => {
      const r = report(), qa = await nativePlugin<any>('ABAIQA').catch(() => null), sg = await nativePlugin<any>('ABAICrossStage').catch(() => null), g = window as any; if (!sg?.ride) return { ok: false, detail: '這台沒有原生圖層' };
      await start(4); api().pageAction(0, 'right'); await wait(() => api().pages() === 2); await k.sleep(900); await open('ratio'); await k.sleep(1500);
      const stat = (reset = false): Promise<any> => sg.ride({ do: 'stat', reset }), press = (id: string) => one(`[data-cross-segment-id="${id}"]`)?.click(), page = () => all('[data-page-id]').find(e => !e.closest('[data-cross-page-control-layer]') && !e.dataset.crossNativePage)!;
      /* 整排（所有頁）在螢幕上的位置：第一頁的左上角、整排的寬高 */
      const strip = () => { const ps = all('[data-page-id]').filter(e => !e.closest('[data-cross-page-control-layer]') && !e.dataset.crossNativePage).map(e => e.getBoundingClientRect()); return [ps[0].left, ps[0].top, ps[ps.length - 1].right - ps[0].left, ps[0].height]; };
      const starts: number[] = [], runs: { from: number; to: number; label: string }[] = []; g.__abaiCrossRide = []; await stat(true); const rec = await k.recBegin(qa);
      const one1 = async (label: string, id: string) => { const was = strip(), n = g.__abaiCrossRide.length, seen: { at: number; s: number[]; b: Record<string, number[]> }[] = [], from = Date.now(); let blind = 0; press(id); const t0 = performance.now(); let layers = 0;
        while (performance.now() - t0 < 2500 && g.__abaiCrossRide.length === n) { const s = await stat(); if (s?.blind) blind++; if (s?.riding && s.strip?.length === 4) seen.push({ at: s.at, s: s.strip, b: s.buttons ?? {} }); layers = Math.max(layers, s?.layers ?? 0); await k.sleep(5); }
        await k.sleep(500); runs.push({ from, to: Date.now() - 100, label }); const now = strip(), log = g.__abaiCrossRide[n], d = now.map((v, i) => Math.abs(v - was[i])), total = Math.max(...d); if (total < 2) return; const x = d.indexOf(total), dir = Math.sign(now[x] - was[x]);
        let back = 0, wide = 0; for (let i = 1; i < seen.length; i++) if ((seen[i].s[x] - seen[i - 1].s[x]) * dir < -.6) back++;
        /* 按鈕：離頁面底的距離、離那一頁中心的距離，整段都不變 */
        const gapOf = (v: typeof seen[0]) => { const id0 = page().dataset.pageId!, a = v.b[`drag:${id0}`], b = v.b[id0]; return a && b ? [(a[0] + b[0]) / 2 - v.s[0] - v.s[2] / 4, a[1] - v.s[1] - v.s[3]] : null; }, gs = seen.map(gapOf).filter(Boolean) as number[][];
        for (const j of [0, 1]) if (gs.length) wide = Math.max(wide, Math.max(...gs.map(v => v[j])) - Math.min(...gs.map(v => v[j])));
        const end = seen.filter(s => s.at >= .9999).pop(), left = await stat(); if (log?.start) starts.push(log.start);
        r.say(log?.by === '原生' && log.start < 260 && log.wait < 1600 && seen.length > 8 && blind <= 6 && !back && gs.length > 5 && wide < 1.5 && !left?.active && !left?.rescued && (!end || end.s.every((v, i) => Math.abs(v - now[i]) < .7)), `${label}：${log?.by ?? `不是原生（${g.__abaiCrossRideWhy || log?.why || '不明'}）`}、按下 ${log?.start ?? '?'}ms 開始動（換版面 ${log?.change ?? '?'}、畫圖 ${log?.paint ?? '?'}、送過去 ${log?.send ?? '?'}）、${layers} 個圖層、看了 ${seen.length} 次（還沒畫第一格 ${blind} 次）往回 ${back} 次、按鈕跟頁面的距離變動 ${wide.toFixed(2)} 點、${end ? `停的位置差 ${Math.max(...end.s.map((v, i) => Math.abs(v - now[i]))).toFixed(2)} 點` : '沒看到停的那刻'}、${log?.wait ?? '?'}ms 收完${left?.active ? '、還蓋著' : ''}${left?.rescued ? '、沒人收自己收掉' : ''}`); };
      for (const id of ['ratio:1:1', 'ratio:9:16', 'orientation:landscape', 'ratio:4:5', 'orientation:portrait', 'ratio:3:4']) await one1(`照片 ${id}`, id);
      /* 佈局：貼滿的（一整張）、有間距圓角的（一格一格）、空的（虛線和加號） */
      await close(); api().placeFloats([]); await open('layout'); all<HTMLButtonElement>('[data-layout-panel] button').filter(b => /^\d+張:/.test(b.title))[2]?.click(); await k.sleep(900); await close(); await open('ratio'); await k.sleep(900); await one1('空佈局', 'ratio:1:1'); await one1('空佈局', 'ratio:4:5');
      const lay = one('[data-layout-content-wrapper]')?.dataset.layoutId; if (!lay) r.say(false, '加不進佈局'); else { const files = await k.photos(4); await api().importMedia(files); await wait(() => api().floats().length === files.length); await k.sleep(1500); await api().fillTestLayout(lay, files); await wait(() => api().filledTestLayout(lay)); await k.sleep(1800); await one1('貼滿的佈局', 'ratio:9:16'); await one1('貼滿的佈局', 'orientation:landscape'); await one1('貼滿的佈局', 'orientation:portrait'); }
      if (rec) { const v = await k.recEnd(qa, '換比例'), sp = (v?.spikes ?? []) as any[], still = ((v?.flashes ?? []) as any[]).filter(f => { const at = (v.wall ?? 0) + f.ms; return !runs.some(q => at >= q.from && at <= q.to); });
        r.say(!!v?.n && !sp.length && !still.length, `真螢幕錄影 ${v?.n ?? 0} 格：單格異常 ${sp.length} 格${sp.slice(0, 5).map(x => `、第 ${x.i} 格 ${x.ms}ms`).join('')}、停著時閃 ${still.length} 塊`); } else r.note('真螢幕錄影沒開成，閃爍沒有檢查到');
      starts.sort((a, b) => a - b); r.note(`按下到開始動：中間值 ${starts[starts.length >> 1] ?? '?'}ms、最久 ${starts[starts.length - 1] ?? '?'}ms`);
      /* 連按：從現在的樣子接著走，相鄰兩次看到的位置不會跳 */
      await stat(true); let watch = true, looks = 0, leap = 0, prev: number[] | null = null, prevT = 0; void (async () => { while (watch) { const s = await stat(), t = performance.now(), q = s?.riding ? (s.strip as number[] | undefined) ?? null : null; if (q) looks++; if (q && prev && t - prevT < 40) leap = Math.max(leap, ...q.map((v, i) => Math.abs(v - prev![i]))); if (q || !s?.riding) { prev = q; prevT = t; } await k.sleep(4); } })();
      for (const [id, ms] of [['ratio:1:1', 180], ['ratio:9:16', 220], ['ratio:4:5', 60], ['orientation:landscape', 260], ['orientation:portrait', 200], ['ratio:2:3', 90], ['ratio:9:16', 0]] as [string, number][]) { press(id); await k.sleep(ms); }
      await k.sleep(1800); watch = false; const c = await stat(), q0 = page().getBoundingClientRect(); r.say((c?.turns ?? 0) >= 1 && looks > 10 && leap < 90 && !c?.active && !c?.rescued && Math.abs(q0.width / q0.height - 9 / 16) < .01, `連按 7 下：原生走 ${c?.rides ?? 0} 趟、半路接著走 ${c?.turns ?? 0} 次、看了 ${looks} 次相鄰最多差 ${leap.toFixed(0)} 點、最後是 ${(q0.width / q0.height).toFixed(3)}（要 0.563）${c?.active ? '、還蓋著' : ''}`);
      /* 半路碰畫面：馬上露出真正的畫面，而且已經是新的比例 */
      press('ratio:1:1'); await wait(() => api().stage()?.riding); await k.sleep(200); const v0 = workRect(one('[data-grid-preview-viewport]')!); one('[data-grid-preview-viewport]')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 91, pointerType: 'touch', clientX: v0.left + 4, clientY: v0.top + 4 })); const cut = strip(); await k.sleep(60); const after = await stat(); await k.sleep(700); r.say(!after?.active && !api().stage()?.riding && strip().every((v, i) => Math.abs(v - cut[i]) < .6) && Math.abs(page().getBoundingClientRect().width / page().getBoundingClientRect().height - 1) < .01, `半路碰畫面：${after?.active ? '還蓋著' : '馬上讓開'}，已經停在新的比例`);
      /* 停好後照常交回原生移動 */
      await wait(() => api().stage()?.ready(), 6000); r.say(!!api().stage()?.ready(), `停好後滑動、縮放的原生畫面備好了${api().stage()?.why ? `（${api().stage().why}）` : ''}`);
      return r.out();
    } },
    { id: 'crossRatioEdge', limitSec: 150, name: '跨頁拼圖切換比例、直式橫式：貼齊頁面的佈局途中和停好後，邊上都不能閃出頁面底色', run: async () => {
      const r = report(); await start(1); api().placeFloats([]); await k.sleep(300);
      const qa = await nativePlugin<any>('ABAIQA').catch(() => null); if (!qa?.screenGrab) return { ok: false, detail: '這台沒有截圖接口' };
      const seg = async (id: string) => { await open('ratio'); await k.sleep(200); one(`[data-cross-segment-id="${id}"]`)?.click(); };
      await seg('ratio:9:16'); await k.sleep(900); await close();
      await open('layout'); all<HTMLButtonElement>('[data-layout-panel] button').filter(b => /^\d+張:/.test(b.title))[2]?.click(); await k.sleep(900); await close(); await open('ratio'); await k.sleep(600);
      const box = () => one('[data-layout-content-wrapper]')!.getBoundingClientRect(), view = workRect(one('[data-grid-preview-viewport]')!);
      /* 只加了空佈局（深色），所以從佈局中間直直一條、由上看到下，工作區、佈局都是暗的：任何一點變亮就是頁面白底漏出來 */
      let looks = 0, cells = 0, leaks = 0, worst = 0, linger = 0, from = 0; const sg = await nativePlugin<any>('ABAICrossStage').catch(() => null), phase = async () => { const s = await sg?.ride?.({ do: 'stat' }).catch(() => null); return !s ? '不明' : !s.active ? '網頁' : s.riding ? '動畫' : '蓋住'; }, phases: Record<string, [number, number]> = {}; const where: string[] = [], blind: string[] = [];
      const look = async (label: string, side: boolean) => { const q = box(), foot = Math.floor(one('footer.cross-expanded')!.getBoundingClientRect().top), x = Math.round(q.left + q.width * .3), y = Math.round(q.top + q.height * .2);   // 取整數：截圖範圍有小數會重新取樣、混色
        const was = side ? '' : await phase();
        const g = side ? await qa.screenGrab({ key: 'edge', x: 0, y, w: innerWidth, h: 6, hd: true, pixels: true }) : await qa.screenGrab({ key: 'edge', x, y: view.top, w: 6, h: foot - view.top - 2, hd: true, pixels: true });
        const a = Uint8Array.from(atob(g.px), v => v.charCodeAt(0)), n = side ? g.w : g.h, V = (i: number) => a[(side ? i : i * g.w) * 4 + 1]; looks++; let m = 0, at = 0, seen = 0, first = -1, last = 0;
        for (let i = 0; i < n; i++) { const v = V(i); if (v >= 17) { if (first < 0) first = i; last = i; } if (v >= 17 && v <= 45) seen++; }
        /* 只看兩頭各 8 個螢幕像素（中間的格線本來就比較亮） */
        for (let i = Math.max(0, first); i <= last; i++) if (i - first < 8 || last - i < 8) { const v = V(i); if (v > m) { m = v; at = i; } }
        const ph = side ? '停好（橫）' : `${was}→${await phase()}`, tally = phases[ph] ||= [0, 0]; tally[1]++; if (seen > n * .12) tally[0]++;
        if (seen > n * .12) cells++; else if (blind.length < 8) { blind.push(`${ph} ${label} ${(performance.now() - from).toFixed(0)}ms 暗的 ${first}～${last}／${n}、佈局 ${Math.round(q.top)}～${Math.round(q.bottom)}`); if (blind.length <= 3) { const o = { x: 0, y: view.top, w: innerWidth, h: foot - view.top - 2 }; await qa.screenGrab({ key: 'blindA', ...o }); await qa.screenGrab({ key: 'blindB', ...o }); await qa.screenDiff({ a: 'blindA', b: 'blindB', name: `比例看不到佈局${blind.length}` }); } } if (m > worst) worst = m; if (m >= 30) { leaks++; if (where.length < 6) where.push(`${label} ${side ? '橫' : '直'}第 ${at} 點亮度 ${m}`); } };
      /* 手機熱的時候截圖比較慢，一輪拍不到規定的張數：再拍一輪，不是降低張數（最多三輪） */
      const covered = () => { const a = phases['蓋住→蓋住'] ?? [0, 0]; return a[1]; };
      for (let lap = 0; lap < 3 && (!lap || looks - covered() <= 24); lap++) for (const id of ['ratio:1:1', 'ratio:2:3', 'ratio:9:16', 'ratio:4:5', 'orientation:landscape', 'orientation:portrait', 'ratio:3:4', 'ratio:9:16']) {
        one(`[data-cross-segment-id="${id}"]`)?.click(); const t0 = from = performance.now(); while (performance.now() - t0 < 620) { await look(id + ' 途中', false); await frame(); }
        await k.sleep(300); if (one('canvas[data-layout-ghost]')) linger++; await look(id + ' 停好', false);
        const page = one('[data-page-id]')!.getBoundingClientRect(), q = box(); if (Math.abs(q.left - page.left) < .4 && Math.abs(q.right - page.right) < .4) await look(id + ' 停好', true);
      }
      /* 「蓋住」＝動畫開始前蓋著的系統快照：系統截圖拍不到這種快照（12/30 實機 8 次都是空的），所以這裡不算它有看到、也不算它沒看到；
         真螢幕有沒有變暗由錄螢幕的 crossRatioRide 判定，那一項沒跑就不能說比例動畫驗完了 */
      const held = phases['蓋住→蓋住'] ?? [0, 0], open2 = looks - held[1]; if (held[1] > held[0]) r.note(`（動畫開始前蓋著的那一下，系統截圖拍不到 ${held[1] - held[0]} 次：要看 crossRatioRide 的錄影）`);
      r.say(open2 > 24 && cells - held[0] > open2 * .9, `看了 ${open2} 次，${cells - held[0]} 次真的看得到佈局（${Object.entries(phases).map(([k, v]) => `${k} ${v[0]}/${v[1]}`).join('、')}）${blind.length ? '（看不到的：' + blind.join('、') + '）' : ''}`); r.say(!leaks, `邊上漏出頁面底色 ${leaks} 次，最亮 ${worst}（要 <30，格子本身約 18～24）${where.length ? '：' + where.join('；') : ''}`);
      r.say(!linger, `停下來 0.3 秒後舊畫面還沒收掉 ${linger} 次`);
      return r.out();
    } },
    { id: 'crossSwapLift', limitSec: 120, name: '跨頁拼圖長按互換：小圖彈起、跟手、放開都是最高幀率；沒換跟有換動作不同，換好的兩張輕輕動一下', run: async () => {
      const r = report(); await start(4); const files = await k.photos(4);
      await open('layout'); all<HTMLButtonElement>('[data-layout-panel] button').filter(b => /^\d+張:/.test(b.title))[2]?.click(); await k.sleep(1000); await close(); await k.sleep(400);
      const host = one('[data-layout-content-wrapper]'), id = host?.dataset.layoutId; if (!host || !id) return { ok: false, detail: '加不進佈局' };
      await api().fillTestLayout(id, files); await wait(() => api().filledTestLayout(id)); await k.sleep(1500);
      const mid = (i: number) => { const q = one(`[data-layout-id="${id}"] [data-cell-id="${i}"]`)!.getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2 }; };
      const a = mid(0), b = mid(1), target = (document.elementFromPoint(a.x, a.y) as HTMLElement | null) ?? host, view = workRect(one('[data-grid-preview-viewport]')!);
      const send = (type: 'down' | 'move' | 'up', x: number, y: number) => { const t = new Touch({ identifier: 9, target, clientX: x, clientY: y, pageX: x, pageY: y, radiusX: 2, radiusY: 2, force: 1 } as TouchInit), on = type !== 'up' ? [t] : []; target.dispatchEvent(new TouchEvent(type === 'down' ? 'touchstart' : type === 'up' ? 'touchend' : 'touchmove', { bubbles: true, cancelable: true, touches: on, targetTouches: on, changedTouches: [t] })); };
      await swapLiftCheck({ say: r.say, send, a, b, off: { x: innerWidth / 2, y: view.top + 12 }, order: () => (api().cellUrls(id) as string[]).join(), box: () => one(`[data-layout-id="${id}"]`)!.getBoundingClientRect(), sleep: k.sleep });
      return r.out();
    } },
    { id: 'pickHaptic', limitSec: 120, name: '跨頁拼圖選中物件：手指點選輕震一下，新增、取消、重複點都不亂震', run: async () => {
      const r = report(), g = window as any; await start(1);
      const kinds = () => ((g.__abaiHapticLog || []) as { kind: string }[]).map(x => x.kind), clear = () => { g.__abaiHapticLog = []; };
      const pic = () => { for (const e of all('[data-floating-id]')) { const q = e.getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + q.height / 2; if (e === document.elementFromPoint(x, y)?.closest('[data-floating-id]')) return { x, y }; } return null; };
      const pill = () => !!one('[data-cross-context-pill]'), view = workRect(one('[data-grid-preview-viewport]')!);
      const p = pic(); if (!p) return { ok: false, detail: '畫布上沒有照片可以點' };
      for (const round of ['第一次點照片', '取消後再點一次']) {
        clear(); await k.tapAt(p.x, p.y); await k.sleep(500); r.say(pill() && kinds().filter(v => v === 'select').length === 1 && kinds().length === 1, `${round}：${kinds().join('、') || '沒震'}（要剛好一下）`);
        clear(); await k.tapAt(p.x, p.y); await k.sleep(400); r.say(!kinds().includes('select'), `已經選中再點：${kinds().join('、') || '沒震'}`);
        clear(); await k.tapAt(view.left + 6, view.top + 6); await k.sleep(500); r.say(!pill() && !kinds().includes('select'), `點空白取消：${kinds().join('、') || '沒震'}`);
      }
      clear(); api().pageAction(0, 'duplicate'); await k.sleep(900); r.say(!kinds().includes('select'), `複製頁面不算選中：${kinds().join('、') || '沒震'}`);
      return r.out();
    } },
    { id: 'crossGlass', limitSec: 200, name: '跨頁拼圖：欄位是浮著的深色毛玻璃（透得到後面、上面兩角圓、兩側直到螢幕底、邊緣反光）、進場只露出一點加號的邊、看不到加號圖標、動畫頁預覽放大且控制列照原本的外觀', run: async () => {
      const r = report(); await start(2); await k.sleep(600);
      const qa = await nativePlugin<any>('ABAIQA').catch(() => null); if (!qa?.screenGrab) return { ok: false, detail: '這台沒有截圖接口' };
      const native = !!(await nativePlugin<any>('NativeGlass').catch(() => null))?.crosspageGlass, view = one('[data-grid-preview-viewport]')!, page = () => one('[data-page-id]')!.getBoundingClientRect();
      const grab = async (key: string, x: number, y: number, w: number, h: number) => { const g = await qa.screenGrab({ key, x, y, w, h, hd: true, pixels: true, real: true }); return { w: g.w as number, h: g.h as number, a: Uint8Array.from(atob(g.px), c => c.charCodeAt(0)) }; };
      const lum = (g: { w: number; h: number; a: Uint8Array }, y0 = 0, y1 = g.h) => { let n = 0, v = 0; for (let y = Math.floor(y0); y < y1; y++) for (let x = 0; x < g.w; x++) { const i = (y * g.w + x) * 4; v += (g.a[i] + g.a[i + 1] + g.a[i + 2]) / 3; n++; } return n ? v / n : 0; };
      /* 進場大小 */
      const plus = one('[data-classic-add-page]')!.getBoundingClientRect(), p0 = page(), shown = innerWidth - plus.left;
      r.say(Math.abs(p0.left + p0.width / 2 - innerWidth / 2) < 1, `第一頁置中（差 ${(p0.left + p0.width / 2 - innerWidth / 2).toFixed(1)} 點）`);
      r.say(shown > 7 && shown < 12.5 && Math.abs(plus.left - p0.right - 14) < .6, `加號離頁面 ${(plus.left - p0.right).toFixed(1)} 點（要 14）、露出 ${shown.toFixed(1)}／${plus.width.toFixed(0)} 點`);
      const strip = await grab('plus', plus.left + 1, plus.top + 8, innerWidth - plus.left - 1, plus.height - 16); let white = 0; for (let i = 0; i < strip.a.length; i += 4) if (Math.min(strip.a[i], strip.a[i + 1], strip.a[i + 2]) > 170) white++;
      r.say(white < 4, `露出的部分看不到加號圖標（亮的像素 ${white} 個）`);
      const rec = await k.recBegin(qa);
      try {
        const api2 = native ? await nativePlugin<any>('NativeGlass') : null, sized = async (label: string) => { if (!api2) return; const want = one('.cross-glass')!.getBoundingClientRect(), g = await api2.crosspageGlass({ extra: 37, alpha: .6, top: 34, bottom: 0 }); r.say(Math.abs(g.was - want.height) < 1 && Math.abs(g.bottom - want.bottom) < 1, `${label}：玻璃高 ${Number(g.was).toFixed(0)}（要 ${want.height.toFixed(0)}）、底在 ${Number(g.bottom).toFixed(0)}（螢幕 ${innerHeight}）`); };
        if (native) { const g = (window as any).__abaiCrossGlass; r.say(!!g?.attached, `原生玻璃已放好（${JSON.stringify(g ?? null)}）`); }
        /* 每一種欄位：左右離螢幕 8 點、兩側一路直到螢幕最底，玻璃外面是工作區底色 */
        for (const ui of ['media', 'layout', 'materials', 'background', 'ratio', 'motion', 'layers']) {
          if (!one(`[data-cross-ui="${ui}"]`)) { r.note(`${ui}：沒有這顆`); continue; }
          if (!await open(ui)) { r.say(false, `${ui} 沒打開`); continue; } await k.sleep(450);
          const f = one('footer.cross-expanded')!.getBoundingClientRect(), whole = await grab(`look-${ui}`, 0, f.top - 80, innerWidth, innerHeight - f.top + 80), sc = whole.h / (innerHeight - f.top + 80);
          const at = (x: number, y: number) => { const X = Math.min(whole.w - 1, Math.round(x * sc)), Y = Math.min(whole.h - 1, Math.round((y - f.top + 80) * sc)), i = (Y * whole.w + X) * 4; return (whole.a[i] + whole.a[i + 1] + whole.a[i + 2]) / 3; };
          const y = f.top + f.height / 2, gutter = Math.max(at(3, y), at(innerWidth - 3, y)), corner = Math.max(at(10, f.top + 2), at(innerWidth - 10, f.top + 2)); let rim = 0; for (let d = -1.5; d <= 2; d += .34) rim = Math.max(rim, at(innerWidth / 2, f.top + d));
          const inside = at(innerWidth / 2 + 90, f.top + 12);
          await sized(ui);
          const box = one('.cross-glass')!.getBoundingClientRect(), base = at(innerWidth / 2, innerHeight - 2), sides = (ui === 'motion' ? [11] : [11, 14, 20]).flatMap(x => [at(x, innerHeight - 2), at(innerWidth - x, innerHeight - 2)]);   // 動畫欄左下有內容，只看最外側
          r.say(box.bottom > innerHeight + 30 && sides.every(v => Math.abs(v - base) < 9), `${ui}：最底一排中間 ${base.toFixed(0)}、兩側 ${sides.map(v => v.toFixed(0)).join('／')}（不往內收，要一樣）`);
          r.say(gutter < 14 && corner < 24, `${ui}：兩側留白亮度 ${gutter.toFixed(0)}、左右上角外 ${corner.toFixed(0)}`); r.say(rim > inside + 4 && rim < 200, `${ui}：上緣反光 ${rim.toFixed(0)}、裡面 ${inside.toFixed(0)}`);
          if (ui === 'motion') { const b = one('.cross-motion-bar')!.getBoundingClientRect(), q = page(), top = q.top - workRect(view).top, low = b.top - q.bottom;
            r.say(top > 3 && low > 3 && (top < 7 && low < 7 || q.width > innerWidth - 40), `動畫頁：頁面上面留 ${top.toFixed(1)}、下面離控制列 ${low.toFixed(1)} 點（原本 20），頁面 ${q.width.toFixed(0)}×${q.height.toFixed(0)}`);
            const bar = await grab('bar', b.left, b.top, b.width, b.height); let ink = 0; for (let i = 0; i < bar.a.length; i += 4) if (Math.min(bar.a[i], bar.a[i + 1], bar.a[i + 2]) > 200) ink++; if (native) r.say(ink > 200, `控制列畫得出來（亮的像素 ${ink}）`);
            if (native) r.say(getComputedStyle(one('.cross-motion-bar')!).visibility === 'hidden', '控制列由原生顯示，網頁那份藏著'); }
          if (!await close()) r.say(false, `${ui} 關不掉`);
        }
        /* 把頁面放大到伸進欄位後面：玻璃要透得出後面（白頁底下亮一點、沒有頁面的地方近黑），而且字還看得清楚 */
        await open('ratio'); await k.sleep(400); const f = one('footer.cross-expanded')!.getBoundingClientRect(), dark = lum(await grab('dark', 60, f.top + 6, 40, 8)), deep = lum(await grab('deep', innerWidth / 2 - 20, innerHeight - 6, 40, 4)), gap = f.top - page().bottom; await k.sleep(800); { const f2 = one('footer.cross-expanded')!.getBoundingClientRect(); r.note(`欄位打開 0.4 秒時：亮度 ${dark.toFixed(0)}、頁面底離欄位 ${gap.toFixed(1)} 點；再等 0.8 秒：亮度 ${lum(await grab('dark2', 60, f2.top + 6, 40, 8)).toFixed(0)}、離 ${(f2.top - page().bottom).toFixed(1)} 點、欄位移動 ${(f2.top - f.top).toFixed(1)} 點`); }
        const v = workRect(view), cx = innerWidth / 2, cy = (v.top + f.top) / 2, target = document.elementFromPoint(cx, cy) as HTMLElement, touch = (id: number, x: number) => new Touch({ identifier: id, target, clientX: x, clientY: cy, pageX: x, pageY: cy, radiusX: 2, radiusY: 2, force: 1 } as TouchInit);
        const fire = (type: string, xs: number[], c: number) => { const a = xs.map((x, i) => touch(i + 1, x)); target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: a, targetTouches: a, changedTouches: [touch(c + 1, xs[c] ?? cx)] } as TouchEventInit)); };
        fire('touchstart', [cx - 50], 0); fire('touchstart', [cx - 50, cx + 50], 1); await frame(); for (let i = 1; i <= 24; i++) { const z = 1 + i / 24 * 1.6; fire('touchmove', [cx - 50 * z, cx + 50 * z], 0); await frame(); } await k.sleep(150);
        const q = page(), lit = await grab('lit', 60, f.top + 6, 40, 8), through = lum(lit), edge = Math.min(f.bottom - 60, q.bottom); await grab('look-zoomed', 0, f.top - 80, innerWidth, innerHeight - f.top + 80);
        /* 再放大到白頁蓋過整個螢幕底：玻璃外面（最左 3 點）是亮的白頁，玻璃裡面從左緣到中間一樣暗，才是真的沒有往內收 */
        for (let i = 1; i <= 24; i++) { const z = 2.6 + i / 24 * 1.2; fire('touchmove', [cx - 50 * z, cx + 50 * z], 0); await frame(); } await k.sleep(150);
        const wide = page(); if (wide.bottom > innerHeight && wide.left < 0) { const g = await grab('foot-zoomed', 0, innerHeight - 8, 60, 6), v = (x: number) => { const i = (Math.floor(g.h / 2) * g.w + Math.round(x * g.w / 60)) * 4; return (g.a[i] + g.a[i + 1] + g.a[i + 2]) / 3; }; const xs = [11, 14, 20, 30].map(v); r.say(v(3) > 120 && xs.every(q => q < 90 && Math.abs(q - xs[3]) < 25), `白頁蓋滿時螢幕最底：玻璃外 ${v(3).toFixed(0)}、玻璃裡由左往右 ${xs.map(q => q.toFixed(0)).join('／')}（左緣到底都是直的）`);
          const col = await grab('col', 24, f.top - 10, 12, innerHeight - f.top + 10), step = col.h / 12; r.note(`由上到下亮度 ${Array.from({ length: 12 }, (_, n) => { const i = (Math.floor((n + .5) * step) * col.w + (col.w >> 1)) * 4; return ((col.a[i] + col.a[i + 1] + col.a[i + 2]) / 3).toFixed(0); }).join('、')}`); }
        else r.note(`頁面放大後底部 ${wide.bottom.toFixed(0)}，沒蓋滿螢幕底，這項沒量`);
        fire('touchend', [cx - 130], 1); fire('touchend', [], 0); await k.sleep(700);
        r.say(q.bottom > f.top + 40, `頁面伸進欄位後面 ${(q.bottom - f.top).toFixed(0)} 點（到 ${edge.toFixed(0)}）`);
        /* 深不深看最底那一排（沒有反光）。上緣 6～14 點內是系統玻璃的反光區，會隨手機狀態變（同一份程式 12/28 量過 14～30），只要求後面有白頁時明顯更亮 */
        r.say(deep < 24 && dark < 36 && through > dark + 5 && through < 70, `玻璃：底部 ${deep.toFixed(0)}、上緣後面沒東西 ${dark.toFixed(0)}、後面是白頁 ${through.toFixed(0)}（要透得出來、又夠深）`);
        await close();
        /* 文字、照片編輯欄位也是同一片玻璃：外面留白是黑的、裡面沒有另外一塊實心底色 */
        for (const [name, enter] of [['照片', async () => { const f = one('[data-floating-id]')!.getBoundingClientRect(); await k.tapAt(f.left + f.width / 2, f.top + f.height / 2); await k.sleep(400); all<HTMLButtonElement>('[data-cross-context-pill] button').find(b => /編輯|調整|調節/.test(`${b.title}${b.getAttribute('aria-label') ?? ''}`))?.click(); }], ['文字', async () => { api().deselect(); await k.sleep(300); one('[data-cross-ui="text"]')?.click(); }]] as [string, () => Promise<void>][]) {
          await enter(); if (!await wait(() => !!one('footer.cross-expanded'), 3000)) { r.say(false, `${name}：沒有打開欄位`); continue; } await k.sleep(700); (document.activeElement as HTMLElement | null)?.blur?.(); await k.sleep(500);
          const f = one('footer.cross-expanded')!, q = f.getBoundingClientRect(), g = await grab(`look-${name === '文字' ? 'text' : 'photo'}`, 0, q.top - 40, innerWidth, innerHeight - q.top + 40), sc = g.h / (innerHeight - q.top + 40), px = (x: number, y: number) => { const i = (Math.min(g.h - 1, Math.round((y - q.top + 40) * sc)) * g.w + Math.min(g.w - 1, Math.round(x * sc))) * 4; return (g.a[i] + g.a[i + 1] + g.a[i + 2]) / 3; };
          const out = Math.max(px(3, q.top + q.height / 2), px(innerWidth - 3, q.top + q.height / 2)), solid = all('footer.cross-expanded>*:not(.cross-glass), .cross-tool-shell>*, .cross-tool-body>*').filter(e => e.getBoundingClientRect().width > innerWidth - 60 && e.getBoundingClientRect().height > q.height * .6 && !/, 0\)$|transparent/.test(getComputedStyle(e).backgroundColor)).length;
          r.say(out < 14 && !solid, `${name}欄位：外面留白 ${out.toFixed(0)}、整片實心底色 ${solid} 塊`); await close();
        }
      } finally { if (rec) await k.recEnd(qa, '玻璃').catch(() => null); }
      return r.out(); } },
    /* 12/30 使用者：選中物件開關欄位後選取框變很大、開欄位一格一格、加號跟頁面不同步、動畫頁虛線框少兩邊、照片編輯的字太暗、構圖上面露出底下 */
    { id: 'crossSheetGlide', limitSec: 150, name: '跨頁拼圖：每種欄位開關後選取框與白色按鈕大小不變、頁面和加號整路同步又順、動畫頁虛線框四邊和四個角都完整、照片編輯的按鈕夠亮、構圖緊貼標題列、升降每秒 120 格', run: async () => {
      const r = report(); await start(1); await k.sleep(1500);
      const page = () => one('[data-page-id]')!.getBoundingClientRect(), plus = () => one('[data-classic-add-page]')!.getBoundingClientRect(), vis = (q: string) => all(q).filter(e => e.getClientRects().length).map(e => e.getBoundingClientRect());
      const size = () => [...vis('[data-cross-context-pill]'), ...vis('[data-stretch-bar]')].map(q => [q.width, q.height]).flat();
      const pick = async () => { const f = one('[data-floating-id]')!.getBoundingClientRect(); await k.tapAt(f.left + f.width / 2, f.top + f.height / 2); await k.sleep(500); };
      const shut = () => all<HTMLButtonElement>('.cross-sheet-close').find(e => e.getClientRects().length)?.click();
      const ride = async (label: string, go: () => void) => { const w: number[] = [], gap: number[] = [], t: number[] = []; const t0 = performance.now(); go(); while (performance.now() - t0 < 700) { t.push(await frame()); const p = page(), b = plus(); w.push(p.width); gap.push(b.left - p.right); }
        const dir = Math.sign(w[w.length - 1] - w[0]); let back = 0; for (let i = 1; i < w.length; i++) if ((w[i] - w[i - 1]) * dir < -.6) back++; const far = Math.max(...gap) - Math.min(...gap), ms = t.slice(1).map((v, i) => v - t[i]).sort((a, b) => a - b);
        r.say(!back && (far < 1.2 || /motion/.test(label)), `${label}：頁寬 ${w[0].toFixed(0)}→${w[w.length - 1].toFixed(0)}、往回 ${back} 次、加號跟頁面的距離最多差 ${far.toFixed(1)} 點`); r.note(`${label} 網頁最長一格 ${(ms[ms.length - 1] ?? 0).toFixed(0)}ms（頁面與加號由系統自己動，不受影響）`); };
      const flat = (e: Element) => { const c = getComputedStyle(e), m = c.color.match(/[\d.]+/g)!.map(Number); return (m[3] ?? 1) * Number(c.opacity); };
      await pick(); const was = size(); r.say(was.length >= 4, `選中照片：量到 ${was.length / 2} 個操作元件`);
      const same = (label: string) => { const now = size(), d = now.length === was.length ? Math.max(...now.map((v, i) => Math.abs(v - was[i]))) : 99; r.say(d < .6, `${label}關閉後：選取框、白色按鈕大小差 ${d.toFixed(2)} 點`); };
      for (const id of ['photo-edit', 'photo-style']) { const b = one<HTMLButtonElement>(`[data-cross-photo-tool="${id}"]`); if (!b) { r.say(false, `沒有 ${id}`); continue; } await ride(`${id} 開`, () => b.click()); await ride(`${id} 關`, shut); await k.sleep(300); same(id); }
      const edit = () => all<HTMLButtonElement>('[data-cross-context-pill] button').find(b => /編輯|調整|調節/.test(`${b.title}${b.getAttribute('aria-label') ?? ''}`)); await ride('白色按鈕的編輯 開', () => edit()?.click()); await ride('白色按鈕的編輯 關', shut); await k.sleep(300); same('白色按鈕的編輯');
      one<HTMLButtonElement>('[data-cross-photo-tool="photo-edit"]')?.click(); await k.sleep(900); one<HTMLButtonElement>('footer [data-edit-tab="tune"]')?.click(); await k.sleep(500);
      const dim = all('footer [data-tool-label="off"]').map(flat), icon = all('footer [data-tool-glyph="off"]').map(e => Number(getComputedStyle(e).opacity)); r.say(dim.length > 2 && Math.min(...dim) > .42 && Math.max(...dim) < .6 && Math.min(...icon) > .6 && Math.max(...icon) < .8 && getComputedStyle(one('footer [data-tool-disc="off"]')!).backgroundColor === 'rgb(31, 31, 32)', `調節：沒選中的文字亮度 ${Math.min(...dim).toFixed(2)}、圖示 ${Math.min(...icon).toFixed(2)}`);
      one<HTMLButtonElement>('footer [data-edit-tab="compose"]')?.click(); await k.sleep(1200); const top = one('.cross-compose-shell>div')?.getBoundingClientRect(), head = one('[aria-label="退出構圖並放棄變更"]'), hb = head?.closest('header')?.getBoundingClientRect(), hr = head?.getBoundingClientRect();
      /* 原生按鈕列接手時，返回是原生那一顆（構圖時只剩它） */ const bar = await (await nativePlugin<any>('NativeGlass').catch(() => null))?.header?.({ read: true }).catch(() => null), reach = bar?.shown ? bar.backTouch && Object.keys(bar.items).join() === 'back' : !!hr && !!document.elementFromPoint(hr.left + hr.width / 2, hr.top + hr.height / 2)?.closest('[aria-label="退出構圖並放棄變更"]');
      r.say(!!top && !!hb && Math.abs(top.top - hb.bottom) < 1 && reach, `構圖緊貼標題列（差 ${top && hb ? (top.top - hb.bottom).toFixed(1) : '？'} 點）、返回鍵沒有被蓋住`);
      const chips = all('[data-compose-chip="off"]').map(flat); r.say(chips.length > 3 && Math.min(...chips) > .6 && Math.max(...chips) < .8, `構圖的比例按鈕：沒選中的文字亮度 ${Math.min(...chips).toFixed(2)}`);
      { const sh = one('[data-compose-chip="on"] [data-chip-shape]'), on = { backgroundColor: getComputedStyle(sh!.querySelector('path')!).fill, borderTopColor: getComputedStyle(sh!.querySelector('[data-chip-ring]')!).stroke }, tabs = all('.cross-compose-shell [data-tool-tab="off"]').map(flat), shell = getComputedStyle(one('.cross-compose-shell>div')!), foot = getComputedStyle(one('.cross-expanded')!, '::after');
        r.say(on.backgroundColor === 'rgb(22, 22, 22)' && on.borderTopColor === 'rgb(255, 255, 255)', `選中的比例只有外框變亮（底 ${on.backgroundColor}、框 ${on.borderTopColor}）`); r.say(tabs.length >= 3 && tabs.every(v => Math.abs(v - .2) < .01), `最底下那四顆照原本的亮度（${tabs.map(v => v.toFixed(2)).join('、')}）`);
        r.say(shell.backgroundColor === 'rgb(0, 0, 0)' && shell.backgroundImage === 'none' && foot.backgroundColor === 'rgb(0, 0, 0)' && foot.content !== 'none', `構圖上下同一個底色（上 ${shell.backgroundColor}、下 ${foot.backgroundColor}）`); }
      const q0 = await nativePlugin<any>('ABAIQA').catch(() => null), photo = async (key: string) => { try { for (const k2 of [key, key + '-b']) await q0?.screenGrab?.({ key: k2, x: 0, y: 0, w: innerWidth, h: innerHeight, hd: true, real: true }); await q0?.screenDiff?.({ a: key, b: key + '-b', name: key }); } catch { /* 只是留圖 */ } }; await photo('look-compose');
      one<HTMLButtonElement>('footer [data-edit-tab="filter"]')?.click(); await k.sleep(700); shut(); await k.sleep(900); api().deselect(); await k.sleep(400);
      for (const id of ['media', 'layout', 'text', 'materials', 'background', 'ratio', 'motion']) { const b = one<HTMLButtonElement>(`[data-cross-ui="${id}"]`); if (!b) { r.note(`沒有 ${id}`); continue; } await ride(`${id} 開`, () => b.click()); (document.activeElement as HTMLElement | null)?.blur?.(); await ride(`${id} 關`, shut); await k.sleep(300); api().deselect(); await k.sleep(300); }
      /* 照片跟頁面一樣寬：以前左右兩邊會被頁面裁掉 */
      const pg = page(), k0 = pg.width / one('[data-page-id]')!.offsetWidth, W = pg.width / k0; api().placeFloats([{ i: 0, x: 0, y: 60, width: W, height: W * .7 }]); await k.sleep(400); await open('motion'); await k.sleep(900); const f = one('[data-floating-id]')!.getBoundingClientRect(); await k.tapAt(f.left + f.width / 2, f.top + f.height / 2); await k.sleep(200);
      const line = one('[data-motion-target-flash]'), q = line?.getBoundingClientRect(); let cut = false; for (let e = line?.parentElement; e && !e.matches('[data-grid-preview-viewport]'); e = e.parentElement) { const c = getComputedStyle(e), b = e.getBoundingClientRect(); if (c.overflow !== 'visible' && q && (b.left > q.left + 1 || b.right < q.right - 1)) cut = true; }
      r.say(!!q && !cut && q.left < f.left && q.right > f.right, `動畫頁虛線框：左右各超出照片 ${q ? `${(f.left - q.left).toFixed(1)}／${(q.right - f.right).toFixed(1)}` : '？'} 點、${cut ? '被頁面裁掉' : '沒有被裁掉'}`);
      const sides = Array.from(line?.querySelectorAll('line') ?? []); r.say(sides.length === 4 && sides.every(l => (Number(l.getAttribute('pathLength')) - 5) % 9 === 0), `虛線框四個角都是整段線（${sides.length} 邊）`); await k.sleep(200); await photo('look-motion');
      /* 手機：頁面真的用幾格在動、加號有沒有跟頁面走在同一刻 */
      const ng = await nativePlugin<any>('NativeGlass').catch(() => null);
      if (ng?.sheetFast && q0) { shut(); await k.sleep(900); api().deselect(); await k.sleep(400);
        for (const [label, go] of [['文字欄位 開', () => one('[data-cross-ui="text"]')?.click()], ['文字欄位 關', shut], ['背景欄位 開', () => one('[data-cross-ui="background"]')?.click()], ['背景欄位 關', shut]] as [string, () => void][]) {
          await ng.sheetFast({ reset: true }); go(); await k.sleep(300); (document.activeElement as HTMLElement | null)?.blur?.(); await k.sleep(700); const q = await ng.sheetFast({ read: true }), v = (q.samples ?? []) as number[][];
          const far = (n: number) => v.map(x => x[n]).reduce((a, b) => Math.abs(b) > Math.abs(a) ? b : a, 0), F = far(1), S = far(2);
          /* 幾格：只看相隔一格（<10 毫秒）的兩次取樣，頁面有沒有每次都動（每秒 60 的話只有一半會動）。取樣自己漏掉的那幾次不算在頁面頭上 */
          const run = v.filter(x => Math.abs(x[1]) > .3), pairs = run.slice(1).map((x, n) => [x[0] - run[n][0], Math.abs(x[1] - run[n][1])]).filter(x => x[0] < .01), alive = pairs.length ? pairs.filter(x => x[1] > 1e-4).length / pairs.length : 0;
          /* 同步：兩邊走同一條曲線、同一個起點時，「加號離終點／頁面離終點」從頭到尾是同一個比例。第一次取樣加號才剛接上，另外列出來 */
          const body = v.slice(2).filter(x => Math.abs(x[2]) > Math.abs(S) * .15 && Math.abs(x[1]) > .3), rs = body.map(x => x[2] / x[1]).sort((a, b) => a - b), ratio = rs[Math.floor(rs.length / 2)] ?? 0;
          const off = v.length > 8 && rs.length > 4 ? Math.max(...v.slice(2).map(x => Math.abs(x[1] * ratio - x[2]))) : 99, head = v.slice(0, 2).map(x => Math.abs(x[1] * ratio - x[2]).toFixed(1)).join('／');
          r.say(q.late >= 0 && pairs.length > 10 && alive > .95 && off < 1, `${label}：相隔一格的 ${pairs.length} 次取樣裡頁面有 ${(alive * 100).toFixed(0)}% 在動（每秒 120 要接近 100%、60 只會有一半；看了 ${v.length} 次、移動 ${F.toFixed(1)}；找到頁面動畫時已播 ${Number(q.late).toFixed(0)} 毫秒；系統本來就用 120，需要改的 ${q.found} 個）、加號移動 ${S.toFixed(1)} 點、跟頁面最多差 ${off.toFixed(2)} 點（剛接上那兩格 ${head}）`); r.note(`iOS ${q.ios}｜${(q.tree ?? []).slice(0, 2).join(' ◆ ')}`); } await photo('look-end'); }
      return r.out(); } },
    /* 12/31 使用者錄影：開關欄位時加號抖（打開時一路偏左、動畫完才彈回；收起時比頁面早兩格）；比例欄位兩排太開；圓形按鈕偏上 */
    { id: 'crossPlusGlue', limitSec: 170, name: '跨頁拼圖：不管預覽多大，開關欄位時加號整路黏著頁面；比例欄位兩排的間距跟佈局編輯一樣、下排不動；照片編輯與樣式的圓形按鈕置中', run: async () => {
      const r = report(); await start(1); await k.sleep(1200); const ng = await nativePlugin<any>('NativeGlass').catch(() => null), shut = () => all<HTMLButtonElement>('.cross-sheet-close').find(e => e.getClientRects().length)?.click(), page = () => one('[data-page-id]')!.getBoundingClientRect();
      const pinch = async (to: number) => { const h = zoomHand(null, false), z = to / page().width; await h.down(); for (let i = 1; i <= 20; i++) { h.move(1 + (z - 1) * i / 20); await frame(); } await h.up(); await k.sleep(900); };
      const centre = () => { const q = one('[data-classic-add-page]')!.getBoundingClientRect(); return q.left + q.width / 2; };
      if (!ng?.sheetFast) r.note('電腦上沒有原生，加號那幾項略過'); else for (const width of [0, innerWidth - 1, innerWidth * .8, innerWidth * 1.5]) {
        if (width) await pinch(width); const size = page().width.toFixed(0);
        for (const [label, go] of [['佈局 開', () => one('[data-cross-ui="layout"]')?.click()], ['佈局 關', shut], ['比例 開', () => one('[data-cross-ui="ratio"]')?.click()], ['比例 關', shut]] as [string, () => void][]) {
          const w0 = page().width; await ng.sheetFast({ reset: true }); go(); await k.sleep(1000); const q = await ng.sheetFast({ read: true }), v = (q.samples ?? []) as number[][], pre = ((q.pre ?? []) as number[]).filter(x => Math.abs(x) > .1), end = centre(), off = v.length ? Math.max(...v.map(x => Math.abs(x[3] - end))) : 99, still = pre.length ? Math.max(...pre) - Math.min(...pre) : 0;
          if (Math.abs(page().width - w0) < 1) { r.note(`預覽寬 ${size}・${label}：頁面大小沒變，不用跟`); continue; }
          const S = v.map(x => x[2]).reduce((a, b) => Math.abs(b) > Math.abs(a) ? b : a, 0), rs = v.filter(x => Math.abs(x[2]) > Math.abs(S) * .15 && Math.abs(x[4]) > .005).map(x => x[2] / x[4]).sort((a, b) => a - b), ratio = rs[Math.floor(rs.length / 2)] ?? 0, apart = v.length ? Math.max(...v.map(x => Math.abs(x[4] * ratio - x[2]))) : 99;
          r.say(off < .7 && still < .5 && apart < 1 && v.length > 8, `預覽寬 ${size}・${label}：加號的終點整路正確（最多差 ${off.toFixed(2)}）、頁面還沒動時加號不動（${still.toFixed(2)}，等了 ${pre.length} 格）、從第一格起跟頁面最多差 ${apart.toFixed(2)} 點`); if (apart >= 1 && v.length) { const w = v.reduce((b, x, n) => Math.abs(x[4] * ratio - x[2]) > Math.abs(v[b][4] * ratio - v[b][2]) ? n : b, 0); r.note(`（第 ${w}/${v.length} 格，比例 ${ratio.toFixed(1)}，找到時已播 ${Number(q.late).toFixed(0)} 毫秒：${v.slice(Math.max(0, w - 3), w + 4).map(x => x.map(n => n.toFixed(3)).join(' ')).join('｜')}）`); } await k.sleep(200); } }
      await pinch(innerWidth - 24); api().deselect(); await k.sleep(300);
      const rows = (a: string, b: string) => { const p = one(`[data-cross-segment="${a}"]`)!.getBoundingClientRect(), q = one(`[data-cross-segment="${b}"]`)!.getBoundingClientRect(), f = one('footer.cross-expanded')!.getBoundingClientRect(); return { gap: q.top - p.bottom, bottom: innerHeight - q.bottom, top: p.top - f.top, h: f.height }; };
      await open('ratio'); await k.sleep(700); const a = rows('ratio', 'orientation'); r.say(Math.abs(a.gap - 14) < .6, `比例欄位：兩排間距 ${a.gap.toFixed(1)}（跟佈局編輯一樣 14）、上排離欄位頂 ${a.top.toFixed(1)}、下排離螢幕底 ${a.bottom.toFixed(1)}、欄位高 ${a.h.toFixed(0)}`); await keepShot('ratio-rows', { left: 0, top: innerHeight - a.h - 40, width: innerWidth, height: a.h + 40 }); await close();
      const pick = async () => { const f = one('[data-floating-id]')!.getBoundingClientRect(); await k.tapAt(f.left + f.width / 2, f.top + f.height / 2); await k.sleep(500); };
      await pick(); one<HTMLButtonElement>('[data-cross-photo-tool="photo-edit"]')?.click(); await k.sleep(900); one<HTMLButtonElement>('footer [data-edit-tab="tune"]')?.click(); await k.sleep(500); await toolCells((g, t) => r.say(g, t), '跨頁拼圖・照片調節', 'cell-cross'); await close();
      await pick(); one<HTMLButtonElement>('[data-cross-photo-tool="photo-style"]')?.click(); await k.sleep(900); await toolCells((g, t) => r.say(g, t), '跨頁拼圖・樣式', 'cell-style'); all<HTMLButtonElement>('[data-cross-image-editor] button').find(x => x.textContent?.trim() === '陰影')?.click(); await k.sleep(500); await toolCells((g, t) => r.say(g, t), '跨頁拼圖・樣式的陰影'); await close();
      return r.out(); } },
    /* 12/31 使用者錄影：頂部改成系統液態玻璃、拿掉黑色遮罩；儲存打開原生匯出頁 */
    { id: 'crossHeader', limitSec: 120, name: '跨頁拼圖頂部：原生玻璃按鈕的位置、圖示、選單與開關；沒有黑色遮罩、放大時預覽到螢幕最頂；空白處手指穿得過去；構圖只留返回；離開不殘留', run: async () => {
      const r = report(); await start(1); await k.sleep(1200); const ng = await nativePlugin<any>('NativeGlass').catch(() => null), head = one('.cross-topbar')!, page = () => one('[data-page-id]')!.getBoundingClientRect();
      const css = getComputedStyle(head); r.say(css.backgroundColor === 'rgba(0, 0, 0, 0)' && parseFloat(css.borderBottomWidth) === 0 && !(css.backdropFilter && css.backdropFilter !== 'none'), '標題列沒有底色、沒有分隔線、沒有霧');
      const safe = head.getBoundingClientRect().top, p0 = page(), work = workRect(one('[data-grid-preview-viewport]')!); r.say(Math.abs(work.top - safe - 56) < .6, `排版用的範圍還是從標題列下面開始（${(work.top - safe).toFixed(1)}）`); r.say(Math.abs(one('[data-grid-preview-viewport]')!.getBoundingClientRect().top) < .6, '工作區延伸到螢幕最頂');
      const read = () => ng.header({ read: true }); let h = ng?.header ? await read() : null; if (!h?.liquid) { r.note('沒有液態玻璃，原生按鈕略過'); return r.out(); }
      const I = () => h.items as Record<string, { x: number; y: number; w: number; h: number; on: boolean }>, order = ['back', 'undo', 'redo', 'more', 'save'];
      r.say(h.shown && getComputedStyle(head).opacity === '0' && order.every(n => I()[n]) && order.every((n, i) => !i || I()[n].x >= I()[order[i - 1]].x + I()[order[i - 1]].w - 1), `順序：返回、復原、重做、三個點、儲存（${order.map(n => I()[n] ? `${n} ${I()[n].x.toFixed(0)}~${(I()[n].x + I()[n].w).toFixed(0)}` : `缺 ${n}`).join('、')}）`);
      const mids = order.map(n => I()[n].y + I()[n].h / 2 - safe); r.say(Math.max(...mids) - Math.min(...mids) < 1 && Math.abs(mids[0] - 22) <= 1, `五顆同一條中線，離安全區 ${mids[0].toFixed(1)}`);
      r.say(Math.abs(I().back.x - 16) < 1.5 && Math.abs(innerWidth - I().save.x - I().save.w - 16) < 1.5, `左右離螢幕邊一樣（玻璃 ${I().back.x.toFixed(0)}／${(innerWidth - I().save.x - I().save.w).toFixed(0)}）`);
      if (innerWidth === 390 && h.menu.some((m: any) => m.title === '對齊')) {
        const centers = order.map(n => I()[n].x + I()[n].w / 2);
        r.say(Math.abs(centers[0] - 38) <= 1 && Math.abs(centers[4] - 343) <= 1 && Math.abs((centers[2] - centers[1]) - (centers[3] - centers[2])) <= 4 && Math.abs(centers[1] - 166) <= 1 && Math.abs(centers[2] - 218) <= 1 && Math.abs(centers[3] - 270) <= 1, `同機頂排水平中心（點）：${centers.join('、')}`);
      }
      r.say(!h.midTouch && h.backTouch, `按鈕接得到手指（${h.backTouch}）、中間空白處不擋（${h.midTouch}）`);
      const want = h.menu.map((m: any) => m.title).join('、'); r.say(want === '預覽、對齊' && h.menu.at(-1).kids.length === 2 && h.menu.at(-1).kids.filter((x: any) => x.on).length === 1, `三個點：${want}；對齊裡面 ${h.menu.at(-1).kids.map((x: any) => x.title + (x.on ? '✓' : '')).join('／')}`);
      const was = h.menu.at(-1).kids[0].on; await ng.header({ press: was ? 'menu-snap-off' : 'menu-snap-on' }); await k.sleep(400); h = await read(); r.say(h.menu.at(-1).kids[0].on === !was, '切換對齊：勾勾跟著換'); await ng.header({ press: was ? 'menu-snap-on' : 'menu-snap-off' });
      await keepShot('head-idle', { left: 0, top: 0, width: innerWidth, height: 200 });
      const idleBoxes = order.map(n => ['x','y','w','h'].map(k => (h.items[n] as any)[k]));
      await ng.header({ press: 'menu-open' }); await k.sleep(800); const opened = await read();
      r.say(opened.menuBounds?.[0] >= I().back.x + I().back.w + 12 && opened.menuBounds?.[0] + opened.menuBounds?.[2] <= I().save.x - 8 && opened.menuBounds?.[2] <= 182 && opened.menuBounds?.[3] <= 96, '展開欄位固定在膠囊位置、最多 182×96 pt，不覆蓋返回或儲存');
      await keepShot('head-open', { left: 0, top: 0, width: innerWidth, height: 210 });
      await ng.header({ press: 'menu-align' }); await k.sleep(500);
      const submenu = await read(); r.say(submenu.alignExpanded && submenu.menuBounds[3] === 144, '對齊展開開啟／關閉子選單');
      await keepShot('head-align', { left: 0, top: 0, width: innerWidth, height: 240 });
      await ng.header({ press: 'menu-align' }); await k.sleep(350);
      await ng.header({ press: 'menu-close' }); await k.sleep(700); h = await read();
      r.say(opened.menuVisible === true && h.menuVisible === false && h.shown && order.every(n => I()[n]) && order.every((n, i) => ['x','y','w','h'].every((k, j) => Math.abs((h.items[n] as any)[k] - idleBoxes[i][j]) < 0.5)), `系統選單確實開啟並收回（${opened.menuVisible} → ${h.menuVisible}），五顆按鈕都還在`);
      api().addPage(); await k.sleep(1500); h = await read(); r.say(I().undo.on && api().pages() === 2, '加一頁：復原亮起來'); await ng.header({ press: 'undo' }); await k.sleep(1200); h = await read(); r.say(api().pages() === 1 && I().redo.on, '按復原：回到一頁、重做亮起來');
      const w1 = page(); r.say(Math.abs(w1.top - p0.top) < .6 && Math.abs(w1.width - p0.width) < .6, '頁面位置、大小跟剛進來一樣');
      /* 放大：頁面真的蓋到標題列、狀態列那一塊 */
      const z = zoomHand(null, false); await z.down(); for (let i = 1; i <= 24; i++) { z.move(1 + 1.6 * i / 24); await frame(); } await z.up(); await k.sleep(900); const big = page(), hit = document.elementFromPoint(innerWidth * .36, safe + 20) as HTMLElement | null;
      r.say(big.top < 0 && !!hit?.closest('[data-grid-preview-viewport]'), `放大後頁面頂 ${big.top.toFixed(0)}，標題列空白處摸到的是預覽`);
      const qa = await nativePlugin<any>('ABAIQA').catch(() => null); if (qa?.screenGrab) { const s = await qa.screenGrab({ key: 'head-gap', x: 80, y: 2, w: 50, h: safe + 50, hd: true, pixels: true }), a = atob(s.px); const lum = (y: number) => { let v = 0; for (let x = 0; x < s.w; x++) { const i = (y * s.w + x) * 4; v += a.charCodeAt(i) + a.charCodeAt(i + 1) + a.charCodeAt(i + 2); } return v / s.w / 3; }, rows = Array.from({ length: s.h }, (_, y) => lum(y)), low = Math.min(...rows); r.say(low > 250, `白頁面放大後，標題列一路到螢幕最頂都是原本的白，沒有遮罩、漸層（最暗的一排 ${low.toFixed(0)}）`); }
      await keepShot('head-zoom', { left: 0, top: 0, width: innerWidth, height: 300 }); api().deselect(); await k.sleep(200);
      const list: number[] = []; const m0 = Number(await k.memMB()); for (let i = 0; i < 6; i++) { const q = zoomHand(null, false); await q.down(); for (let j = 1; j <= 12; j++) { q.move(i % 2 ? 1 + j / 12 : 1 - j / 24); list.push(await frame()); } await q.up(); await k.sleep(200); } const m1 = Number(await k.memMB()); r.say(!(m0 - m1 > 60), `來回縮放六次：可用記憶體 ${m0}→${m1} MB`);
      await k.backHomeQA?.(); if (k.backHomeQA) { await k.sleep(600); h = await read(); r.say(!h.shown, '回主頁：頂部按鈕沒有殘留'); }
      return r.out(); } },
    /* 1/2 使用者：「複製範本給別人時看不到媒體，圖片、影片以外的都在，原本放圖片、影片的地方變成完全相同大小的空格子」 */
    { id: 'crossTemplate', limitSec: 150, name: '複製範本：檔案裡沒有照片；別人打開後文字、底色都在，照片的地方是一樣大的空格子；放進照片剛好裝滿；沒放的匯出時不畫；原作不受影響', run: async () => {
      const r = report(), box = (f: any) => ['x', 'y', 'width', 'height', 'scale', 'rotation'].map(n => +Number(f[n]).toFixed(3)).join();
      await start(3); await k.sleep(800); api().addPage(); await k.sleep(1000); const W = api().previewW, H = api().previewH;
      api().placeFloats([{ i: 0, x: W * .08, y: H * .06, width: W * .5, height: W * .375 }, { i: 1, x: W * .75, y: H * .4, width: W * .5, height: W * .4 }, { i: 2, x: W * 1.3, y: H * .1, width: W * .3, height: W * .5 }]); await k.sleep(400);
      api().styleFloat(0, { rotation: 12, imgRadius: 20, imgStrokeWidth: 4, imgStrokeColor: '#ff5577', fx: { contrast: 25 } }); api().addText({ text: '範本文字', x: W * .2, y: H * .7 }); await k.sleep(900); { const mo = { in: 'fade', dur: .8, delay: 0, idle: 'float', amp: 60, speed: 50 }; for (let i = 0; i < 4; i++) api().styleFloat(i, { mo: { ...mo, idle: i === 3 ? 'wobble' : 'float' } }); api().paintPage(0, '#ffd6e0'); api().paintPage(1, '#2a6f5b'); } await k.sleep(400); api().deselect(); await k.sleep(400);
      const looks = () => JSON.stringify([api().pageColors(), api().floats().map((_: any, i: number) => api().photo(i).mo)]), look0 = looks();
      const before = api().floats(), had = before.map((_: any, i: number) => api().photo(i)), full = { left: 0, top: 0, width: innerWidth, height: innerHeight }; await keepShot('template-a', full);
      const t0 = performance.now(), text: string = await api().template(), ms = performance.now() - t0; r.say(!/blob:|data:|file:|_capacitor_file_|idb:|\.jpe?g|\.heic/i.test(text) && text.length < 30000, `範本 ${(text.length / 1024).toFixed(1)}KB、做了 ${ms.toFixed(0)} 毫秒，裡面沒有照片、檔名、路徑`);
      r.say(had.every((f: any, i: number) => api().photo(i).src === f.src), '做範本不會動到原作');
      if (!k.backHomeQA) { r.note('沒有回主頁的工具'); return r.out(); }
      await k.backHomeQA(); await k.sleep(800); window.dispatchEvent(new CustomEvent('abai:open-template', { detail: text }));
      r.say(await wait(() => !!api() && api().floats().length === before.length, 12000), '主頁收到範本：自動打開成一份新的拼圖'); await k.settle(); await k.sleep(1500);
      const after = api().floats(), now = after.map((_: any, i: number) => api().photo(i));
      r.say(api().pages() === 2 && after.every((f: any, i: number) => box(f) === box(before[i])), `每一個的位置、大小、角度跟原作一模一樣（${after.length} 個）`);
      r.say(looks() === look0, `背景色、每個物件的動畫跟原作一樣（${api().pageColors().join('、')}）`);
      { const im = new Image(), c = document.createElement('canvas'); im.src = now[0].src; await im.decode(); c.width = c.height = 1; const g = c.getContext('2d')!; g.drawImage(im, 4, 4, 1, 1, 0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; r.say(d[0] === 18 && d[1] === 18 && d[2] === 18, `空格子的底色跟空佈局格一樣（${d[0]},${d[1]},${d[2]}）`); }
      r.say(now.slice(0, 3).every((f: any) => f.slot && f.src) && !now[3].slot && now[3].text === '範本文字', '照片都變成空格子，文字還在'); r.say(now[0].imgRadius === 20 && now[0].imgStrokeWidth === 4 && !now[0].fx && now[0].slotFx?.contrast === 25, '圓角、外框留著；濾鏡先收著'); await keepShot('template-b', full);
      /* 點空格子：下排只有「替換」 */
      const pick = async (i: number) => { api().deselect(); await k.sleep(300); const id = after[i].id, q = one(`[data-floating-id="${id}"]`)!.getBoundingClientRect(); await k.tapAt(q.left + q.width * .5, q.top + q.height * .5); await k.sleep(700); return api().selected() === id; };
      const hit = await pick(0); r.say(hit, '點空格子選得到'); await keepShot('template-pick', full); if (hit) r.say(all('[data-cross-photo-tool]').map(x => x.dataset.crossPhotoTool).join() === 'photo-replace', `選中空格子，下排：${all('[data-cross-photo-tool]').map(x => x.dataset.crossPhotoTool).join()}`);
      if (hit) { const [f] = await k.photos(1, { w: 900, h: 1500 }), input = one<HTMLInputElement>('[data-swap-photo]')!, dt = new DataTransfer(); dt.items.add(f); input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
        await wait(() => !api().photo(0).slot, 9000); await k.sleep(700); const n = api().photo(0), im = new Image(); im.src = n.src; await im.decode();
        r.say(!n.slot && box(n) === box(before[0]) && Math.abs(im.naturalWidth / im.naturalHeight / (n.width / n.height) - 1) < .01 && !!n.geo && !!n.origSrc, `放進直的照片：格子大小不變，照片裁成 ${im.naturalWidth}×${im.naturalHeight}（沒有被拉扁），之後能進構圖改`); r.say(n.fx?.contrast === 25 && !n.slotFx, '原作的濾鏡套到新照片上'); im.removeAttribute('src'); api().deselect(); await k.sleep(400); await keepShot('template-c', full); }
      /* 沒放照片的格子不畫：成品那個位置是頁面底色 */
      const out = await api().exportStill(), urls: string[] = out?.urls ?? out ?? []; if (urls[1]) { const im = new Image(); im.src = urls[1]; await im.decode(); const c = document.createElement('canvas'); c.width = c.height = 1; const g = c.getContext('2d')!, s = im.naturalWidth / W; g.drawImage(im, (W * .45) * s, (H * .1 + W * .25) * s, 2, 2, 0, 0, 1, 1); const p = [...g.getImageData(0, 0, 1, 1).data]; r.say(Math.abs(p[0] - 42) < 4 && Math.abs(p[1] - 111) < 4 && Math.abs(p[2] - 91) < 4, `沒放照片的格子匯出時不畫，看到的是這一頁的背景色（那裡是 ${p.slice(0, 3)}）`); im.removeAttribute('src'); } else r.say(false, '匯出沒有第二頁');
      await k.backHomeQA(); await k.sleep(500); return r.out(); } },
    /* 1/2 使用者：「複製範本打開後的全流程我想看一遍」：從按複製範本到別人存進相簿，全部走真的；每一步留一張圖。
       打開檔案那一步由 iOS 送進來（電腦端用 devicectl --payload-url 送，等最多 60 秒），送不進來就用同一段文字接著走並記下來 */
    { id: 'crossTemplateFlow', limitSec: 240, name: '範本全流程：匯出頁按複製範本 → 別人從檔案打開 → 空格子放照片、放影片 → 存進相簿（自動格式真的是 HEIC）', run: async () => {
      const r = report(), g = window as any, x: Record<string, any> = g.__abaiQAExpose = {}, old = g.__abaiQAOldSave, full = { left: 0, top: 0, width: innerWidth, height: innerHeight }; g.__abaiQAOldSave = false;
      const ng = await nativePlugin<any>('NativeGlass').catch(() => null), qa = await nativePlugin<any>('ABAIQA').catch(() => null); if (!ng?.exportPage || !k.backHomeQA) { r.note('電腦上沒有原生匯出頁'); return r.out(); }
      const E = (o: any) => ng.exportPage(o), until = async (ok: (q: any) => boolean, ms: number) => { const t = performance.now(); let q = await E({ do: 'read' }); while (!ok(q) && performance.now() - t < ms) { await k.sleep(80); q = await E({ do: 'read' }); } return q; };
      try {
        await start(3); await k.sleep(800); api().addPage(); await k.sleep(1000); const W = api().previewW, H = api().previewH;
        api().placeFloats([{ i: 0, x: W * .1, y: H * .08, width: W * .8, height: W * .5 }, { i: 1, x: W * .1, y: H * .5, width: W * .38, height: W * .5 }, { i: 2, x: W * 1.15, y: H * .15, width: W * .7, height: W * .7 }]); await k.sleep(400);
        api().styleFloat(0, { imgRadius: 24 }); api().styleFloat(1, { rotation: -6, imgStrokeWidth: 6, imgStrokeColor: '#ffffff' }); api().addText({ text: 'SUMMER', x: W * .55, y: H * .62 }); await k.sleep(900); api().deselect(); await k.sleep(500); const before = api().floats(), box = (f: any) => ['x', 'y', 'width', 'height', 'scale', 'rotation'].map(n => +Number(f[n]).toFixed(3)).join(); await keepShot('flow-1', full);
        await ng.header({ press: 'save' }); await until(v => v.open && v.y < .5 && v.images?.every(Boolean), 12000); await k.sleep(300); await keepShot('flow-2', full);
        await E({ do: 'press', id: 'template' }); await until(() => !!x.template, 6000); const text = String(x.template ?? ''); r.say(/abai-layout-template/.test(text), `做出範本 ${(text.length / 1024).toFixed(1)}KB`); await E({ do: 'press', id: 'close' }); await k.sleep(1500);
        await k.backHomeQA(); await k.sleep(900); await keepShot('flow-3', full);
        const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem'); await Filesystem.writeFile({ path: 'qa-template.abaitemplate', data: text, directory: Directory.Documents, encoding: Encoding.UTF8 }); const { uri } = await Filesystem.getUri({ path: 'qa-template.abaitemplate', directory: Directory.Documents }); await Filesystem.writeFile({ path: 'qa-template-url.txt', data: uri, directory: Directory.Documents, encoding: Encoding.UTF8 });
        const opened = () => !!api() && api().floats().length === before.length, real = await wait(opened, 60000); if (real) r.say(true, 'iOS 把檔案交給 ABAI：自動打開成一份新的拼圖'); else r.note('⚠ 這一輪電腦沒有送檔案進來：「iOS 交檔案」這一步沒測到，改用同一段文字接著走'); if (!real) { window.dispatchEvent(new CustomEvent('abai:open-template', { detail: text })); await wait(opened, 12000); }
        await Filesystem.deleteFile({ path: 'qa-template.abaitemplate', directory: Directory.Documents }).catch(() => {}); await Filesystem.deleteFile({ path: 'qa-template-url.txt', directory: Directory.Documents }).catch(() => {});
        await k.settle(); await k.sleep(1800); const now = api().floats(); r.say(now.every((f: any, i: number) => box(f) === box(before[i])), '版面跟原作一模一樣'); await keepShot('flow-4', full);
        const pick = async (i: number) => { api().deselect(); await k.sleep(300); const q = one(`[data-floating-id="${now[i].id}"]`)!.getBoundingClientRect(); await k.tapAt(q.left + q.width * .5, q.top + q.height * .5); await k.sleep(700); return api().selected() === now[i].id; };
        const put = async (i: number, f: File) => { const input = one<HTMLInputElement>('[data-swap-photo]')!; Object.defineProperty(input, 'files', { value: [f], configurable: true }); input.dispatchEvent(new Event('change', { bubbles: true })); delete (input as any).files; const ok = await wait(() => !api().photo(i).slot, 15000); await k.sleep(900); return ok; };
        r.say(await pick(0), '點空格子選得到'); await keepShot('flow-5', full); const [p1] = await k.photos(1, { w: 900, h: 1500 }); r.say(await put(0, p1), '第一格放進照片'); { const titles = async () => ((await qa?.glassTitles?.({ group: 'crosspage-dock-v4' }).catch(() => null))?.titles ?? []) as string[]; await wait(() => all('[data-cross-photo-tool]').length === 4, 2000); await k.sleep(300); const t = await titles(); r.say(t.length === 4, `放好之後下排變回照片工具（原生按鈕：${t.join('、') || '讀不到'}）`); } await keepShot('flow-6', full);
        const clip = await qa?.hdrClip?.({ seconds: 2 }).catch(() => null); if (!clip?.path) r.say(false, '沒有測試影片'); else {
          const { nativeVideoFile } = await import('./nativeBridge') as any; r.say(await pick(1), '第二格選得到'); const ok = await put(1, nativeVideoFile({ path: clip.path, name: 'qa.mp4', type: 'video/mp4' })); await k.sleep(1500); const n = api().photo(1), v = one<HTMLVideoElement>(`[data-floating-id="${now[1].id}"] video`), t = v?.currentTime ?? 0; await k.sleep(500);
          r.say(ok && !!n.isVideo && box(n) === box(before[1]), '第二格放進影片：格子大小、角度不變'); r.say(!!v && !v.paused && v.currentTime !== t, '影片在格子裡播'); api().deselect(); await k.sleep(500); await keepShot('flow-7', full); }
        /* 影片拿掉再存：這裡要驗的是照片的自動格式 */
        r.say(await pick(1), '影片選得到'); const [p2] = await k.photos(1, { w: 1200, h: 900 }); const inp = one<HTMLInputElement>('[data-swap-photo]')!; Object.defineProperty(inp, 'files', { value: [p2], configurable: true }); inp.dispatchEvent(new Event('change', { bubbles: true })); delete (inp as any).files; r.say(await wait(() => !api().photo(1).isVideo, 12000), '影片換回照片'); api().deselect(); await k.sleep(800);
        x.exportMade = null; await ng.header({ press: 'save' }); await until(v => v.open && v.y < .5 && v.images?.every(Boolean), 12000); await E({ do: 'choose', key: 'image', value: 'auto' }); await k.sleep(400); await E({ do: 'press', id: 'camera' }); await k.sleep(80); const q = await until(v => v.dests[0].state !== 'busy', 60000); await keepShot('flow-8', full);
        const ids: string[] = (x.exportMade?.ids ?? []).filter((v: string) => v !== '-'), kinds = (await nativePlugin<any>('PhotoLibrary').then(p => p?.qaAssetKind?.({ ids })).catch(() => null))?.list ?? []; r.say(q.dests[0].state === 'done' && ids.length === 2, `存進相簿 ${ids.length} 張（合成測試圖）`); r.say(kinds.length === ids.length && kinds.every((v: any) => /heic/i.test(v.uti)), `相簿裡真正的檔案：${kinds.map((v: any) => `${v.uti} ${v.w}×${v.h}`).join('、') || '讀不到'}`); r.note(`本次新增的相簿編號：${ids.join('、')}`);
        await E({ do: 'press', id: 'close' }); await k.sleep(1200); await k.backHomeQA(); await k.sleep(500);
      } finally { g.__abaiQAOldSave = old; delete g.__abaiQAExpose; }
      return r.out(); } },
    /* 1/2 使用者：「放很多東西時縮放要跟最順暢的時候一樣」。改完東西後隔不同時間就縮放：由原生還是網頁接手、每一格多久 */
    /* 1/2 使用者：動畫頁縮放也要原生。進出動畫頁時整頁縮小、放大由系統合成器帶（utils/sheetMove、ABAISheetClock），這裡量東西很多、正在播動畫時是不是也一樣順 */
    { id: 'crossGlideMotion', limitSec: 240, name: '跨頁拼圖：進出動畫頁的縮放由系統每秒 120 格帶著走，36 張照片＋60 個符號、有影片時跟少量照片一樣順，快速反覆進出不跳', run: async () => {
      const r = report(), ng = await nativePlugin<any>('NativeGlass').catch(() => null), qa = await nativePlugin<any>('ABAIQA').catch(() => null), page = () => one('[data-page-id]')!.getBoundingClientRect();
      const shut = () => all<HTMLButtonElement>('.cross-sheet-close').find(e => e.getClientRects().length)?.click(), into = () => one('[data-cross-ui="motion"]')?.click();
      const glide = () => document.getAnimations().find(a => { const e = a.effect as KeyframeEffect | null, q = e?.target; return !!q?.querySelector?.('[data-page-id]') && e!.getKeyframes().some(f => /scale/.test(String(f.transform ?? ''))); });
      const ride = async (label: string, go: () => void) => { await qa?.whitePause?.({ on: true }); await ng?.sheetFast?.({ reset: true }); const from = page().width, w: number[] = [], gaps: number[] = [], t0 = performance.now(); let begin = -1, seen = false, last = t0; go();
        while (performance.now() - t0 < 1100) { const now = await frame(); gaps.push(now - last); last = now; const a = glide(); if (a) { seen = true; if (begin < 0 && a.startTime !== null) begin = Number(a.startTime) - t0; } w.push(page().width); }
        const q = await ng?.sheetFast?.({ read: true }).catch(() => null); await qa?.whitePause?.({ on: false });
        const dir = Math.sign(w[w.length - 1] - from); let back = 0; for (let i = 1; i < w.length; i++) if ((w[i] - w[i - 1]) * dir < -.6) back++;
        const raw = ((q?.samples ?? []) as number[][]).filter(x => Math.abs(x[1]) > .3), moved = raw.slice(1).map((x, n) => Math.abs(x[1] - raw[n][1]) > 1e-4), lead = Math.max(0, moved.indexOf(true)), rest = moved.findIndex((m, n) => n > lead && !m && !moved[n + 1] && !moved[n + 2]), tail = rest < 0 ? moved.length : rest, hop = Math.max(0, ...raw.slice(tail + 2).map((x, n) => Math.max(Math.abs(x[5] - raw[tail + 1 + n][5]), Math.abs(x[6] - raw[tail + 1 + n][6])))), v = raw.slice(lead, tail + 1), pairs = v.slice(1).map((x, n) => [x[0] - v[n][0], Math.abs(x[1] - v[n][1])]).filter(x => x[0] < .01), alive = pairs.length ? pairs.filter(x => x[1] > 1e-4).length / pairs.length : 0, hole = Math.max(0, ...v.slice(1).map((x, n) => (x[0] - v[n][0]) * 1000));
        r.say(seen && !back && Math.abs(w[w.length - 1] - from) > 1 && (!ng?.sheetFast || pairs.length > 10 && alive > .95 && hop < .5), `${label}：${seen ? '系統帶著走' : '沒有交給系統'}、頁寬 ${from.toFixed(0)}→${w[w.length - 1].toFixed(0)}、往回 ${back} 次、相隔一格的 ${pairs.length} 次取樣有 ${(alive * 100).toFixed(0)}% 在動`);
        r.note(`${label}：動起來之前停著 ${raw.length && v.length ? ((v[0][0] - raw[0][0]) * 1000).toFixed(0) : '？'} 毫秒、停好之後最多再動 ${hop.toFixed(3)} 點、網頁每格 ${gaps.slice(0, 12).map(v => v.toFixed(0)).join('/')}；逐格 ${moved.map(m => m ? '動' : '停').join('').slice(0, 70)}`); r.note(`${label}：按下後 ${begin < 0 ? '？' : begin.toFixed(0)} 毫秒開始動、取樣最長空檔 ${hole.toFixed(0)} 毫秒、網頁最長一格 ${Math.max(...gaps).toFixed(0)} 毫秒`); return { begin, end: w[w.length - 1] }; };
      const both = async (label: string) => { api().deselect(); await k.sleep(500); const home = page().width, a = await ride(`${label} 進`, into); await k.sleep(1500); const gaps: number[] = []; let last = await frame(); for (let i = 0; i < 90; i++) { const n = await frame(); gaps.push(n - last); last = n; } gaps.sort((x, y) => x - y); r.note(`${label} 動畫播放中：網頁平均 ${(gaps.reduce((x, y) => x + y, 0) / gaps.length).toFixed(1)}、九成五 ${gaps[85].toFixed(0)} 毫秒`);
        const b = await ride(`${label} 出`, shut); await k.sleep(500); r.say(Math.abs(page().width - home) < .5, `${label}：出來後大小跟原本一樣（差 ${Math.abs(page().width - home).toFixed(2)} 點）`); return [a.begin, b.begin]; };
      await start(12); await k.sleep(1500); const W = api().previewW, H = api().previewH; await both('空蕩的頁'); const few = await both('12 張照片');
      api().placeFloats(Array.from({ length: 36 }, (_, i) => ({ i, x: W * (.02 + .16 * (i % 6)), y: H * (.02 + .16 * Math.floor(i / 6)), width: W * .15, height: W * .11 }))); await k.sleep(1200);
      for (let i = 0; i < 60; i++) { api().addSymbol('✦✿❀★♡'[i % 5]); if (i % 6 === 5) await frame(); } await k.sleep(1500); const n = api().floats().length; r.say(n === 96, `畫面上 ${n} 個物件`);
      const many = await both('96 個物件');
        { api().deselect(); await k.sleep(600); const cost: Record<string, [number, number]> = {}, undo: (() => void)[] = []; let deep = 0;
        const spy = (o: any, n: string) => { const f = o[n]; if (typeof f !== 'function') return; o[n] = function (this: any, ...a: any[]) { if (deep) return f.apply(this, a); deep++; const t = performance.now(); try { return f.apply(this, a); } finally { deep--; const c = cost[n] ??= [0, 0]; c[0] += performance.now() - t; c[1]++; } }; undo.push(() => { o[n] = f; }); };
        for (const n of ['drawImage', 'fill', 'stroke', 'fillText', 'clearRect', 'getImageData', 'measureText']) spy(CanvasRenderingContext2D.prototype, n); for (const n of ['getBoundingClientRect', 'animate']) spy(Element.prototype, n); spy(window, 'getComputedStyle');
        const t0 = performance.now(); into(); const click = performance.now() - t0, step: string[] = []; for (let i = 0; i < 5; i++) { const a = performance.now(); await frame(); step.push((performance.now() - a).toFixed(0)); } undo.forEach(f => f()); r.note(`96 個進場花在哪：按下處理 ${click.toFixed(0)}、之後每格 ${step.join('/')} 毫秒；${Object.entries(cost).sort((a, b) => b[1][0] - a[1][0]).map(([n, c]) => `${n} ${c[0].toFixed(0)} 毫秒（${c[1]} 次）`).join('、')}`); await k.sleep(1200); shut(); await k.sleep(1500); } r.say(many.every((v, i) => v >= 0 && v < Math.max(90, few[i] + 60)), `按下到開始動：少量 ${few.map(v => v.toFixed(0)).join('／')}、96 個 ${many.map(v => v.toFixed(0)).join('／')} 毫秒`);
      { api().deselect(); await k.sleep(300); const home = page(); for (const ms of [90, 200, 330, 120, 420, 60, 260, 150]) { if (one('footer.cross-compact')) into(); else shut(); await k.sleep(ms); } for (let i = 0; i < 4 && !one('[data-cross-ui="motion"]')?.getClientRects().length; i++) { shut(); await k.sleep(900); } await k.sleep(900); const now = page(); r.say(Math.abs(now.width - home.width) < .5 && Math.abs(now.left - home.left) < 1 && Math.abs(now.top - home.top) < 1, `快速反覆進出後回到原位（寬差 ${Math.abs(now.width - home.width).toFixed(2)}、位置差 ${Math.hypot(now.left - home.left, now.top - home.top).toFixed(2)} 點）`); }
      const clip = await qa?.hdrClip?.({ seconds: 3 }).catch(() => null); if (!clip?.path) r.note('沒有測試影片'); else { const { nativeVideoFile } = await import('./nativeBridge') as any, had = api().floats().length; await api().importMedia([nativeVideoFile({ path: clip.path, name: 'qa.mp4', type: 'video/mp4' })]); r.say(await wait(() => api().floats().length > had, 10000), '加一段影片'); await k.sleep(2500); await both('96 個物件＋影片'); }
      return r.out(); } },
    { id: 'crossFilmSmall', limitSec: 240, name: '跨頁拼圖：影片縮很小也清楚、沒有鋸齒（預覽、放大預覽、有濾鏡、存檔都看）', run: async () => {
      const r = report(), g = window as any, qa = await nativePlugin<any>('ABAIQA').catch(() => null), F = await import('./nativeQAFilm'); if (!qa) { r.note('電腦上略過'); return r.out(); }
      const x: Record<string, any> = g.__abaiQAExpose = {}, old = g.__abaiQAOldSave; g.__abaiQAOldSave = false;
      try {
        await start(1); await k.sleep(1000); const had = api().floats().length; await api().importMedia([await F.stripeClip(qa)]); r.say(await wait(() => api().floats().length > had, 10000), '條紋影片放進頁面'); await k.sleep(2000); api().deselect(); await k.sleep(400);
        const W = api().previewW, H = api().previewH, vi = api().floats().length - 1, box = () => one(`[data-floating-id="${api().photo(vi).id}"]`)!.getBoundingClientRect(), put = async (w: number, more: any = {}) => { api().styleFloat(vi, { x: W * .3, y: H * .3, width: W * w, height: W * w * 9 / 16, scale: 1, rotation: 0, ...more }); await k.sleep(900); };
        api().styleFloat(0, { opacity: 0 });
        for (const w of [.5, .28, .16, .09]) {
          await put(w); const s = await F.grabStripes(qa, box()); const crisp = one<HTMLCanvasElement>(`[data-floating-id="${api().photo(vi).id}"] [data-film-crisp]`); let was = '', prev = 0; if (crisp) { crisp.style.visibility = 'hidden'; await k.sleep(150); { const q = await F.grabStripes(qa, box()); prev = q.jag; was = F.tellStripes(q); } crisp.style.visibility = ''; await k.sleep(100); }
          /* 寬 50% 時細條紋跟螢幕像素差不多細，任何縮法都會留一點；要比以前好 */ r.say(F.goodStripes(s) || w === .5 && s.jag < prev * .85, `預覽，影片寬 ${(w * 100).toFixed(0)}%：${F.tellStripes(s)}；以前的顯示方式 ${was || '？'}`);
        }
        /* 1/2 先橫後直（快）跟一次算完（以前）要是同一張圖：停住同一格，兩種各畫一次逐點比 */
        { const L = await import('./filmFeed'), v = one<HTMLVideoElement>(`[data-floating-id="${api().photo(vi).id}"] video`)!; const grab = async (whole: boolean) => { g.__abaiLanczosWhole = whole; L.refilm(v); await k.sleep(200); const b = box(), y = await qa.screenGrab({ key: 'two', x: b.left, y: b.top, w: b.width, h: b.height, hd: true, pixels: true, real: true }); return Uint8Array.from(atob(y.px), c => c.charCodeAt(0)); };
          try { for (const w of [.9, .28, .09]) { await put(w); v.pause(); await k.sleep(400); const p = await grab(false), q = await grab(true); let most = 0, far = 0; for (let i = 0; i < p.length; i++) if (i % 4 < 3) { const d = Math.abs(p[i] - q[i]); most = Math.max(most, d); if (d > 2) far++; } r.say(p.length > 400 && p.length === q.length && far / p.length < .001, `影片寬 ${w * 100}%：兩種算法畫出來一樣（最多差 ${most} 階、差超過 2 階的 ${(far / p.length * 100).toFixed(3)}%）`); } } finally { delete g.__abaiLanczosWhole; await v.play().catch(() => {}); } }
        await put(.16, { fx: { brightness: 8 } }); await k.sleep(1500); { const s = await F.grabStripes(qa, box()); r.say(F.goodStripes(s), `有濾鏡，影片寬 16%：${F.tellStripes(s)}`); }
        await put(.16, { fx: undefined, rotation: 20 }); r.say(await wait(() => one(`[data-floating-id="${api().photo(vi).id}"] video`) !== null, 2000), '轉了角度照樣播');
        /* 存檔 */
        await put(.2, { rotation: 0 }); const ng = await nativePlugin<any>('NativeGlass').catch(() => null), E = (o: any) => ng.exportPage(o), until = async (ok: (q: any) => boolean, ms: number) => { const t = performance.now(); let q = await E({ do: 'read' }); while (!ok(q) && performance.now() - t < ms) { await k.sleep(80); q = await E({ do: 'read' }); } return q; };
        await ng.header({ press: 'save' }); await until(v => v.open && v.y < .5 && v.images?.every(Boolean), 15000); const t0 = performance.now(); await E({ do: 'press', id: 'camera' }); await until(v => v.dests[0].state !== 'busy' && performance.now() - t0 > 300, 120000);
        const f = x.exportMade?.files?.[0], s = f ? await F.fileStripes(f, [.3, .3, .2, W * .2 * 9 / 16 / H], k.sleep) : null; r.say(!!s && F.goodStripes(s), `成品影片：${s ? F.tellStripes(s) : '沒拿到'}（${((performance.now() - t0) / 1000).toFixed(1)} 秒）`); await E({ do: 'press', id: 'close' }); await k.sleep(2000);
      } finally { g.__abaiQAOldSave = old; delete g.__abaiQAExpose; }
      return r.out(); } },
    { id: 'crossLiveFilm', limitSec: 280, name: '跨頁拼圖：縮放預覽時影片照播（96 個物件、外形、轉角度、半透明、濾鏡、上面有東西、上面有玻璃、兩支影片），接手前後不跳', run: async () => {
      const r = report(), g = window as any, nat = (g.Capacitor?.Plugins?.ABAICrossStage) as any, qa = await nativePlugin<any>('ABAIQA').catch(() => null), F = await import('./nativeQAFilm'), L = await import('./filmFeed'); if (!qa || !nat) { r.note('電腦上略過'); return r.out(); }
      const echo = (e: TouchEvent) => { void nat.qaFingers({ pts: Array.from(e.touches).map(t => [t.clientX, t.clientY]) }); }, m0 = Number(await k.memMB());
      const shot = async () => { const q = one('[data-page-id]')!.parentElement!.getBoundingClientRect(), c = one('[data-page-id]')!.getBoundingClientRect(), y = await qa.screenGrab({ key: 'live', x: c.left, y: c.top, w: Math.min(c.width, q.right - c.left), h: c.height, hd: true, pixels: true, real: true }); return { a: Uint8Array.from(atob(y.px), v => v.charCodeAt(0)), w: y.w as number, h: y.h as number }; };
      const gap = (p: any, q: any) => { let s = 0, bad = 0, n = 0; if (p.a.length !== q.a.length) return { mean: 255, bad: 100 }; for (let i = 0; i < p.a.length; i += 4) { const d = Math.max(Math.abs(p.a[i] - q.a[i]), Math.abs(p.a[i + 1] - q.a[i + 1]), Math.abs(p.a[i + 2] - q.a[i + 2])); s += d; n++; if (d > 40) bad++; } return { mean: s / n, bad: bad / n * 100 }; };
      const films = () => Array.from(document.querySelectorAll<HTMLVideoElement>('[data-floating-id] video'));
      const hands = async (go: () => Promise<void>) => { await qa.whitePause?.({ on: true }); for (const t of ['touchstart', 'touchmove'] as const) window.addEventListener(t, echo, { capture: true, passive: true }); try { await go(); } finally { for (const t of ['touchstart', 'touchmove'] as const) window.removeEventListener(t, echo, { capture: true } as any); await nat.qaFingers({ pts: [], off: true }); await qa.whitePause?.({ on: false }); } };
      const ready = async () => { api().deselect(); await k.sleep(400); await wait(() => api().stage().ready(), 12000); await k.sleep(200); };
      /* ① 停在同一格：網頁的樣子 vs 原生接手後的樣子 */
      let base0 = 0; const same = async (label: string, by?: number) => {
        films().forEach(v => v.pause()); await k.sleep(900); await ready(); const a = await shot(); let b: any, c: any, on = false;
        await hands(async () => { const z = zoomHand(null, false); await z.down(); for (let i = 0; i < 25; i++) { z.move(1 + (i % 2) * .0005); await frame(); } z.move(1); await k.sleep(350); on = !!api().stage().showing; b = await shot(); await z.up(); await k.sleep(900); c = await shot(); });
        const d0 = gap(a, b), d1 = gap(b, c), d = d1.bad < d0.bad ? d1 : d0, e = gap(a, c);   // 放手後倍率可能差一點點：原生要跟前、後其中一個一樣
        base0 = by === undefined ? d.bad : base0; r.say(on && d.mean < 2.5 && (by === undefined ? d.bad < .8 : d.bad - by < .3), `${label}：${by === undefined ? '' : `影片自己多 ${(d.bad - by).toFixed(2)}%、`}接手後跟網頁差 ${d.mean.toFixed(2)}／${d.bad.toFixed(2)}%${on ? '' : `，原生沒接（${api().stage().why}）`}；放手後 ${e.mean.toFixed(2)}／${e.bad.toFixed(2)}%`); if (!(d.bad < .8)) await keepShot(`live-${label}`, one('[data-page-id]')!.getBoundingClientRect() as any);
        films().forEach(v => { void v.play().catch(() => {}); }); await k.sleep(500);
      };
      /* ② 邊播邊縮放 */
      const ride = async (label: string, lo = 12) => {
        await ready(); const list: number[] = []; let native = 0, st: any, paused = false; const t = films().map(v => v.currentTime), s0 = { ...L.filmStats }; L.filmStats.slowest = 0; let t0 = 0, ms = 0;
        await hands(async () => { const z = zoomHand(null, false); await z.down(); t0 = performance.now(); let last = await frame(); for (let i = 1; i <= 90; i++) { z.move(i <= 45 ? 1 + i / 45 : 2 - (i - 45) / 36); const now = await frame(); list.push(now - last); last = now; if (api().stage().showing) native++; if (films().some(v => v.paused)) paused = true; } ms = performance.now() - t0; await z.up(); await k.sleep(700); st = await nat.stats({}); });
        const per = Object.values((st?.films ?? {}) as Record<string, number>).map(n => n / ms * 1000), moved = films().every((v, i) => v.currentTime !== t[i]);
        r.say(native >= 84 && !paused && moved && st.slowest < 12 && per.length > 0 && Math.min(...per) >= lo, `${label}：原生 ${native}/90 格（最久 ${Number(st.slowest).toFixed(1)} 毫秒）、影片${paused ? '停住了' : '沒停過'}，每秒換 ${per.map(v => v.toFixed(0)).join('、')} 格；送一格最久 ${L.filmStats.slowest.toFixed(0)} 毫秒、原生轉一格 ${Number(st.filmMs).toFixed(1)}、跳過 ${L.filmStats.skipped - s0.skipped}、失敗 ${L.filmStats.failed - s0.failed}${api().stage().why ? `（${api().stage().why}）` : ''}`);
      };
      await start(6); await k.sleep(1200); const W = api().previewW, H = api().previewH, had = api().floats().length; await api().importMedia([await F.stripeClip(qa, 6)]); r.say(await wait(() => api().floats().length > had, 10000), '加一段影片'); await k.sleep(2000);
      const V = () => api().floats().findIndex((_: any, i: number) => !!one(`[data-floating-id="${api().photo(i)?.id}"] video`)), base = { x: W * .12, y: H * .2, width: W * .7, height: W * .7 * 9 / 16, scale: 1, rotation: 0, opacity: 100, imgShape: undefined, imgRadius: 0, feather: 0, fx: undefined, imgShadow: 0, imgBlend: undefined };
      const set = async (more: any) => { api().styleFloat(V(), { ...base, ...more }); await k.sleep(900); };
      { const vi = V(); api().styleFloat(vi, { ...base, opacity: 0 }); await k.sleep(600); await same('對照：影片看不見'); } await set({}); await same('一支影片'); await ride('少量物件', 22);
      await set({ rotation: 25, imgRadius: 30 }); await same('轉 25 度＋圓角'); await set({ imgShape: 'circle', opacity: 70 }); await same('圓形＋半透明'); await ride('圓形＋半透明', 20);
      await set({ imgShadow: 80, imgShadowDist: 40, opacity: 60 }); await same('陰影＋半透明'); await ride('陰影＋半透明', 8);
      await set({ fx: { brightness: 20, contrast: 15 } }); await k.sleep(1500); await same('有濾鏡'); await ride('有濾鏡', 20);
      await set({}); for (let i = 0; i < 80; i++) { api().addSymbol('✦✿❀★♡'[i % 5]); if (i % 6 === 5) await frame(); } await k.sleep(1500); r.note(`畫面上 ${api().floats().length} 個物件`); await set({ opacity: 0 }); await same('對照：很多符號、影片看不見'); await set({}); await same('很多符號疊在影片上', base0); await ride('很多物件', 22);
      api().addText({ text: undefined, shape: 'mask-frost', x: W * .3, y: H * .22, width: W * .3, height: W * .3, scale: 1, rotation: 0 } as any); await k.sleep(1500); r.say(!!api().stage().host.view()?.films?.some((f: any) => f.mixed), '毛玻璃蓋在影片上：整塊一起重畫'); await same('上面有毛玻璃'); await ride('上面有毛玻璃', 6);
      await api().importMedia([await F.stripeClip(qa, 4)]); await k.sleep(2500); await ride('兩支影片＋玻璃＋很多物件', 6);
      await k.sleep(3000); const m1 = Number(await k.memMB()); r.say(!(m0 - m1 > 220), `可用記憶體 ${m0}→${m1} MB`); return r.out(); } },
    { id: 'crossZoomBusy', limitSec: 240, name: '跨頁拼圖：36 張照片＋60 個符號，剛改完東西馬上縮放也要跟空白頁一樣順', run: async () => {
      const r = report(), g = window as any, tell = (v: number[]) => { const q = [...v].sort((x, y) => x - y); return `平均 ${(q.reduce((x, y) => x + y, 0) / q.length).toFixed(1)}、九成五 ${q[Math.floor(q.length * .95)].toFixed(0)}、最久 ${q[q.length - 1].toFixed(0)} 毫秒`; };
      /* 網頁收到的手指位置原封不動也告訴原生，兩邊才是同一個手勢；原生自己記每一格多久 */
      const nat = (g.Capacitor?.Plugins?.ABAICrossStage) as any, echo = (e: TouchEvent) => { void nat?.qaFingers({ pts: Array.from(e.touches).map(t => [t.clientX, t.clientY]) }); };
      const qa = await nativePlugin<any>('ABAIQA').catch(() => null);   // 白屏監看每 0.1 秒截一次整個螢幕，量的那一秒先停
      const pinch = async () => { await qa?.whitePause?.({ on: true });
        for (const t of ['touchstart', 'touchmove'] as const) window.addEventListener(t, echo, { capture: true, passive: true });
        try { const z = zoomHand(null, false), list: number[] = []; await z.down(); let native = 0, last = await frame(), st: any = null; for (let i = 1; i <= 40; i++) { z.move(i <= 20 ? 1 + i / 20 : 2 - (i - 20) / 16); const now = await frame(); list.push(now - last); last = now; if (api().stage().showing) native++; } await z.up(); await k.sleep(700); st = await nat?.stats({}); return { list, native, why: api().stage().why, hz: st?.ms ? st.ticks / st.ms * 1000 : 0, slow: st?.slowest ?? 0, late: (st?.hitches ?? []).filter((h: number[]) => h[1] > 17).map((h: number[]) => h.map(v => v.toFixed(0)).join(':')) as string[] }; }
        finally { for (const t of ['touchstart', 'touchmove'] as const) window.removeEventListener(t, echo, { capture: true } as any); await nat?.qaFingers({ pts: [], off: true }); await qa?.whitePause?.({ on: false }); }
      }, native = (e: { native: number; why: string; hz: number; slow: number; late: string[] }) => `原生 ${e.native}/40 格${e.why ? `（${e.why}）` : ''}、原生最久 ${e.slow.toFixed(1)} 毫秒${e.late.length ? `（第幾毫秒:多久 ${e.late.join('、')}）` : ''}`;
      await start(20); await k.sleep(1500); { await wait(() => api().stage().ready(), 8000); const e = await pinch(); r.note(`少量照片（對照）：${native(e)}，網頁 ${tell(e.list)}`); await k.sleep(900); }
      const W = api().previewW, H = api().previewH; api().placeFloats(Array.from({ length: 36 }, (_, i) => ({ i, x: W * (.02 + .16 * (i % 6)), y: H * (.02 + .16 * Math.floor(i / 6)), width: W * .15, height: W * .11 }))); await k.sleep(1200);
      for (let i = 0; i < 60; i++) { api().addSymbol('✦✿❀★♡'[i % 5]); if (i % 6 === 5) await frame(); } await k.sleep(1500); api().deselect(); const n = api().floats().length; r.say(n === 96, `畫面上 ${n} 個物件`);
      const t0 = performance.now(), up = await wait(() => api().stage().ready(), 15000); r.note(`第一次準備好：${up ? (performance.now() - t0).toFixed(0) + ' 毫秒' : '15 秒還沒好'}`);
      for (const ms of [100, 300, 600, 1000, 2000]) { api().styleFloat(3, { x: W * (.3 + ms / 9000) }); await k.sleep(ms); const was = api().stage().ready(), e = await pinch(); r.say(e.native >= (ms < 300 ? 28 : 38) && e.slow < 12, `改完 ${ms} 毫秒就縮放：${was ? '圖已備好' : '圖還沒好'}、${native(e)}，網頁 ${tell(e.list)}`); await k.sleep(1200); await wait(() => api().stage().ready(), 12000); }
      { const t: number[] = []; for (let i = 0; i < 4; i++) { api().styleFloat(3, { x: W * (.31 + i / 90) }); const a = performance.now(); await k.sleep(60); await wait(() => api().stage().ready(), 12000); t.push(performance.now() - a); await k.sleep(300); } r.note(`改一下到圖備好：${t.map(v => v.toFixed(0)).join('、')} 毫秒`); }
      { api().styleFloat(3, { x: W * .4 }); await k.sleep(60); await wait(() => api().stage().ready(), 12000); await k.sleep(150); const patched = [...api().stage().sent.values()].filter((v: any) => v.patched).length, m = await nat?.qaSame({ mark: true }); await k.sleep(5200); await wait(() => api().stage().ready(), 12000); const c = await nat?.qaSame({}), list = (c?.list ?? []) as { id: string; most: number; over: number }[];
        r.say(patched > 0 && list.length > 0 && list.every(v => v.most <= 8 && v.over < 400), `只補一塊 vs 停下來整張重畫：補了 ${patched} 頁、手上 ${m?.count} 張、比了 ${list.length} 張，最多差 ${Math.max(0, ...list.map(v => v.most))}／255、差超過 2 的 ${list.reduce((a, v) => a + v.over, 0)} 點`); }
      /* 畫面上有影片 */
      const clip = await qa?.hdrClip?.({ seconds: 3 }).catch(() => null); if (!clip?.path) r.note('沒有測試影片'); else {
        const { nativeVideoFile } = await import('./nativeBridge') as any, had = api().floats().length; await api().importMedia([nativeVideoFile({ path: clip.path, name: 'qa.mp4', type: 'video/mp4' })]); r.say(await wait(() => api().floats().length > had, 10000), '加一段影片'); await k.sleep(2500); api().deselect(); await k.sleep(2500);
        const films = () => Array.from(document.querySelectorAll<HTMLVideoElement>('[data-floating-id] video'));
        for (const ms of [300, 1500]) { api().styleFloat(3, { x: W * (.3 + ms / 9000) }); await k.sleep(ms); const e = await pinch(); r.say(e.native >= (ms < 1000 ? 30 : 38), `有影片、改完 ${ms} 毫秒就縮放：${native(e)}，網頁 ${tell(e.list)}`); await k.sleep(900); const v = films(), t = v.map(f => f.currentTime); await k.sleep(400); r.say(v.length > 0 && v.every((f, i) => !f.paused && f.currentTime !== t[i]), `放手後影片接著播（${v.length} 支）`); }
      }
      r.note(`最後一張圖：${JSON.stringify(g.__abaiStage ?? {}).slice(0, 700)}`); return r.out(); } },
    { id: 'crossExport', limitSec: 240, name: '跨頁拼圖匯出頁：滑上來就有預覽、選項順序與版面、品質真的影響成品、存相簿只存一次、放大看、做到一半關掉、關掉後回到原本的編輯；記憶體', run: async () => {
      const r = report(), g = window as any, x: Record<string, any> = g.__abaiQAExpose = {}, old = g.__abaiQAOldSave; g.__abaiQAOldSave = false;
      try {
        await start(2); await k.sleep(1000); api().addPage(); await k.sleep(1200); const W = api().previewW, H = api().previewH; api().placeFloats([{ i: 0, x: W * .1, y: H * .1, width: W * .8, height: W * .6 }, { i: 1, x: W * 1.15, y: H * .3, width: W * .7, height: W * .5 }]); await k.sleep(600);
        const ng = await nativePlugin<any>('NativeGlass').catch(() => null); if (!ng?.exportPage) { r.note('電腦上沒有原生匯出頁'); return r.out(); }
        const E = (o: any) => ng.exportPage(o), read = () => E({ do: 'read' }), until = async (ok: (q: any) => boolean, ms: number) => { const t = performance.now(); let q = await read(); while (!ok(q) && performance.now() - t < ms) { await k.sleep(60); q = await read(); } return q; };
        const pages = api().pages(), m0 = Number(await k.memMB()), t0 = performance.now(); await ng.header({ press: 'save' }); let q = await until(v => v.open, 4000); const tOpen = performance.now() - t0; r.say(q.open && tOpen < 900, `按儲存到開始滑上來 ${tOpen.toFixed(0)} 毫秒`);
        q = await until(v => v.y < .5 && v.images?.every(Boolean), 12000); r.say(q.images.length === pages && q.images.every(Boolean), `${pages} 頁的預覽都出來了（${(performance.now() - t0).toFixed(0)} 毫秒）`);
        r.say(q.backgroundPinned === true, '匯出頁固定覆蓋編輯器，底色唯一、兩個滑動列透明');
        r.say(!x.exportMade && q.dests.every((d: any) => d.state === 'idle'), '只打開匯出頁並載入預覽：尚未產生匯出成品，也未自動存入相簿');
        r.say(q.dests.map((d: any) => d.title).join('、') === '相機膠卷、Instagram、Threads、TikTok、複製範本、更多' && q.dests.every((d: any) => d.icon), `順序：${q.dests.map((d: any) => d.title).join('、')}`);
        const D = q.dests.map((d: any) => d.box), S = q.strip, Q = q.quality;
        r.say(D.every((b: number[], i: number) => Math.abs(b[1] - D[0][1]) < .5 && (!i || Math.abs(b[0] - D[i - 1][0] - 88) < .5)) && D[0][0] === 31 && D[0][1] + D[0][3] < innerHeight - 8, `匯出選項一排、間距一樣、離螢幕底 ${(innerHeight - D[0][1] - D[0][3]).toFixed(0)}`);
        r.say(Math.abs(S[2] / S[3] - W / H) < .01 && !q.expand && Q[1] + Q[3] <= S[1] && Q[0] >= q.title[0] + q.title[2] && Q[3] === 44 && Q[2] === 44 && q.qualityTitle === '' && q.close[0] === 16,
          `預覽 ${S[2].toFixed(0)}×${S[3].toFixed(0)}，右上僅設定圖標、左上返回、不擋標題，圖片上沒有全螢幕鈕`);
        r.say(q.pageGap === 8, '預覽頁間距縮為 8 pt');
        r.say(!q.dotsHidden && q.dotCount === pages && q.dotPage === q.page && q.dots[1] >= S[1] + S[3] - .5 && q.dots[1] + q.dots[3] < D[0][1], '多頁圓點在圖片下方，不擋成品和目的地');
        r.say(q.footerTitles.join('、') === '繼續編輯、拼下一組' && q.footer[0][1] >= D[0][1] + D[0][3] && q.footer[0][2] === q.footer[1][2], '舊版兩顆底部按鈕保留，圓形匯出選項在上方');
        r.say(q.sections.map((s: any) => s.title).join() === "圖片格式,圖片品質,影片格式,影片幀率,影片畫質" && q.sections.every((s: any) => s.kids.filter((o: any) => o.on).length === 1), `品質：${q.sections.map((s: any) => `${s.title}（${s.kids.map((o: any) => o.title + (o.on ? '✓' : '')).join('／')}）`).join('、')}`);
        await keepShot('export-page', { left: 0, top: 0, width: innerWidth, height: innerHeight });
        await E({ do: 'press', id: 'quality' }); await k.sleep(700);
        const qualityOpen = await read(); await keepShot('export-settings', {left: 0, top: 0, width: innerWidth, height: innerHeight}); await E({ do: 'press', id: 'dismissQuality' }); const shutAt = performance.now(); await until(v => !v.qualityVisible, 3000); const shutMs = performance.now() - shutAt; await k.sleep(300); const shut = await read();
        r.say(qualityOpen.qualityVisible, '品質選單打得開'); r.say(!shut.qualityVisible && shutMs < 1500, `品質選單收得起來（${shutMs.toFixed(0)} 毫秒）`); r.say(JSON.stringify(shut.quality) === JSON.stringify(q.quality), `收起後齒輪回到原位（${JSON.stringify(q.quality)} → 開 ${JSON.stringify(qualityOpen.quality)} → 收 ${JSON.stringify(shut.quality)}）`);
        await E({ do: 'press', id: 'nextDot' }); await k.sleep(750); q = await read();
        r.say(q.dotPage === 1 && q.page === 1 && q.dotDiameters[1] === 6.5 && q.dotDiameters[0] === 6.25, '切換圓點後預覽與指示到第二頁，當前圓點最大、較遠圓點縮小');
        await E({ do: 'press', id: 'expand' }); await k.sleep(700); q = await read(); r.say(q.viewer, '放大看'); await keepShot('export-zoom', { left: 0, top: 0, width: innerWidth, height: innerHeight }); await E({ do: 'press', id: 'shrink' }); await k.sleep(700); q = await read(); r.say(!q.viewer && q.page === 1 && q.dotPage === 1, '縮回來仍是第二頁');
        /* 品質：改成標準、JPG，成品真的是 1080 寬的 JPG */
        await E({ do: 'choose', key: 'size', value: '1080' }); await E({ do: 'choose', key: 'image', value: 'jpg' }); await k.sleep(400); q = await read(); r.say(q.label === "標準" && q.sections[1].kids.some((o:any)=>o.title==="標準" && o.on), `選標準：按鈕上的字變成「${q.label.trim()}」`);
        await E({ do: 'press', id: 'camera' }); await k.sleep(80); const mid = await read(); q = await until(v => v.dests[0].state === 'done' || v.dests[0].state === 'idle', 60000); r.say(mid.dests[0].state === 'busy' && q.dests[0].state === 'done', `存到相機膠卷：${mid.dests[0].state} → ${q.dests[0].state}`);
        const made = x.exportMade, sizes: string[] = []; for (const f of made?.files ?? []) { const path = nativePathOf(f);
          if (path) {
            const info = await nativeImageSize(path);
            sizes.push(`${info?.width}×${info?.height} ${f.type}`);
          } else {
            const b = await createImageBitmap(f);
            sizes.push(`${b.width}×${b.height} ${f.type}`); b.close();
          } } r.say(sizes.length === pages && sizes.every(s => /^1080×/.test(s) && /jpeg/.test(s)) && made.ids.length === pages, `成品 ${sizes.join('、')}；相簿新增 ${made?.ids.length} 張合成測試圖`);
        await keepShot('export-done', { left: 0, top: innerHeight - 210, width: innerWidth, height: 210 });
        await k.sleep(300); await E({ do: 'press', id: 'camera' }); await k.sleep(900); r.say(x.exportMade === made && made.ids.length === pages, '同一份再按一次：不會重複存'); const tip = await ng.tip({ read: true }).catch(() => null); r.say(!/存過|已存到相簿/.test(tip?.text ?? ''), '儲存成功、重複儲存均不再顯示提示');
        await E({ do: 'press', id: 'template' }); await until(v => v.dests.find((d: any) => d.id === 'template')?.state === 'idle' && !!x.template, 6000); r.say(/abai-layout-template/.test(x.template ?? '') && !/blob:|_capacitor_file_/.test(x.template), `按「複製範本」：做出 ${((x.template?.length ?? 0) / 1024).toFixed(1)}KB 的範本，沒有照片`);
        const apps = await Promise.all(['instagram', 'barcelona'].map(async s => `${s} ${(await E({ do: 'installed', scheme: s })).ok ? '有裝' : '沒裝'}`)); r.note(apps.join('、'));
        /* 做到一半關掉 */
        await E({ do: 'choose', key: 'size', value: '0' }); await k.sleep(300); await E({ do: 'press', id: 'camera' }); await k.sleep(60); await E({ do: 'press', id: 'close' }); await k.sleep(2500); q = await read(); r.say(!q.open && !one('[data-export-screen]') && !!one('[data-cross-ui="layout"]') && api().pages() === pages, '做到一半關掉：回到原本的編輯、沒有留下匯出畫面'); r.say(x.exportMade === made, '關掉之後沒有偷偷存相簿');
        await ng.header({ press: 'save' }); q = await until(v => v.open && v.y < .5 && v.images?.every(Boolean), 12000); r.say(q.open && q.images.every(Boolean), '再打開一次正常'); await E({ do: 'press', id: 'continue' }); await k.sleep(1000);
        r.say(!(await read()).open && api().pages() === pages, '繼續編輯：回到原作品');
        // 以空的合成測試選擇器驗證「拼下一組」；不打開使用者相簿、不選照片、不帶入新草稿。
        await ng.header({ press: 'save' }); q = await until(v => v.open && v.y < .5 && v.images?.every(Boolean), 12000);
        const oldPick = g.__abaiQAFiles; let nextPicked = false;
        g.__abaiQAFiles = () => { nextPicked = true; return []; };
        try {
          await E({ do: 'press', id: 'next' });
          r.say(await wait(() => nextPicked, 10000) && !(await read()).open && api().pages() === pages, '拼下一組：接回原本的匯入入口，取消時原作品仍在');
        } finally { g.__abaiQAFiles = oldPick; }
        await k.sleep(1500);
        await E({ do: 'read' }); const m1 = Number(await k.memMB()); r.say(!(m0 - m1 > 120), `開關兩次、匯出一次後可用記憶體 ${m0}→${m1} MB`); const h = await ng.header({ read: true }); r.say(h.shown, '頂部按鈕還在');
        await ng.header({ press: 'save' }); q = await until(v => v.open && v.y < .5 && v.images?.every(Boolean), 12000);
        const oldAnswer = g.__abaiQAExitAnswer;
        try {
          g.__abaiQAExitAnswer = 'cancel';
          await E({ do: 'press', id: 'home' }); await k.sleep(850);
          r.say((await read()).open && !!one('[data-cross-ui="layout"]'), '未儲存成品：返回詢問草稿，取消仍留在匯出頁');
          g.__abaiQAExitAnswer = 'save';
          await E({ do: 'press', id: 'home' });
          const left = await wait(() => !one('[data-cross-ui="layout"]'), 10000), goneAt = performance.now();
          /* 主頁先出現、再收匯出頁（故意的，才不會閃出編輯頁）：差幾十毫秒，限 1 秒內要收乾淨 */
          let pageOpen = true, headOn = true; while (left && (pageOpen || headOn) && performance.now() - goneAt < 1000) { pageOpen = !!(await read()).open; headOn = !!(await ng.header({ read: true })).shown; if (pageOpen || headOn) await k.sleep(30); }
          r.say(left && !pageOpen && !headOn, `未儲存成品：選擇儲存草稿後回主頁${left ? '' : '（10 秒還沒回到主頁）'}，匯出頁${pageOpen ? '還在' : '收掉'}、編輯頂欄${headOn ? '還在' : '收掉'}（${(performance.now() - goneAt).toFixed(0)} 毫秒）`);
        } finally { g.__abaiQAExitAnswer = oldAnswer; }
      } finally { g.__abaiQAOldSave = old; delete g.__abaiQAExpose; }
      return r.out(); } },
    // 鏡像與 ReplayKit 可能互斥。這一項須明確點名，絕不混入無人操作的回歸。
    ...(k.touchHeader ? [{ id: 'touchHeader', limitSec: 255, name: '鏡像實點三點、對齊、預覽、儲存、匯出品質與分頁', run: async () => {
      const r = report(), g = window as any, old = g.__abaiQAOldSave;
      g.__abaiQAOldSave = false;
      try {
        await start(2); await k.sleep(1000); api().addPage(); await k.sleep(1200);
        const W = api().previewW, H = api().previewH;
        api().placeFloats([0, 1].map(i => ({ i, x: W * i, y: 0, width: W, height: H })));
        await k.sleep(400); api().deselect(); await k.sleep(600);
        const ng = await nativePlugin<any>('NativeGlass'), header = () => ng!.header({ read: true }), output = () => ng!.exportPage({ do: 'read' });
        const until = async (read: () => Promise<any>, match: (v: any) => boolean, ms: number) => {
          const end = performance.now() + ms;
          do { if (match(await read())) return true; await k.sleep(120); } while (performance.now() < end);
          return false;
        };
        const before = (await header()).menu.at(-1).kids[0].on;
        await keepShot('touch-header', { left: 0, top: 0, width: innerWidth, height: 140 });
        const toggled = await until(header, h => h.menu.at(-1).kids[0].on !== before, 70000);
        r.say(toggled, '實點對齊，吸附設定已反轉');
        if (!toggled) return r.out();
        const preview = await wait(() => !!one('[data-ig-viewport]'), 40000);
        r.say(preview && !(await header()).shown, '實點預覽，貼文預覽已出現、頂排隱藏');
        if (preview) r.say(await until(header, h => h.shown && !one('[data-ig-viewport]'), 25000), '離開預覽，回到編輯');
        await ng!.header({ press: before ? 'menu-snap-on' : 'menu-snap-off' });
        const opened = await until(output, v => v.open && v.images.every(Boolean), 35000);
        r.say(opened, '實點儲存，兩頁均有畫面');
        if (opened) {
          r.say(await until(output, v => v.qualityVisible, 22000), '實點匯出品質選單');
          r.say(await until(output, v => v.page === 1 && v.dotPage === 1, 25000), '實點換頁，圓點同步');
          r.say(await until(output, v => v.viewer, 15000), '實點照片放大');
          r.say(await until(output, v => !v.open, 12000), '關閉匯出');
        }
        return r.out();
      } finally { g.__abaiQAOldSave = old; }
    } }] : []),
    { id: 'crossMenuFilm', limitSec: 90, name: '跨頁拼圖三個點（真螢幕錄影）：整條玻璃流成選單、收起來流回去；開關五次按鈕不殘留；另外拍一張相機提示的玻璃條（後面是測試圖）', run: async () => {
      const r = report(); await start(1); await k.sleep(1000); const ng = await nativePlugin<any>('NativeGlass').catch(() => null), qa = await nativePlugin<any>('ABAIQA').catch(() => null); if (!ng?.header || !qa?.screenGrab) { r.note('電腦上沒有原生'); return r.out(); }
      const W = api().previewW, H = api().previewH; api().placeFloats([{ i: 0, x: 0, y: 0, width: W, height: H }]); await k.sleep(400); api().deselect(); await k.sleep(600);
      const rec = await k.recBegin(qa), area = { left: 0, top: 0, width: innerWidth, height: 320 }, look = async () => { const s = await qa.screenGrab({ key: 'menu', x: innerWidth * .4, y: 95, w: innerWidth * .55, h: 120, pixels: true, real: true }); return { real: !!s.real, a: Uint8Array.from(atob(s.px), c => c.charCodeAt(0)) }; };
      const gap = (p: Uint8Array, q: Uint8Array) => { let d = 0; for (let i = 0; i < p.length; i += 4) d += Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]); return d / (p.length * .75); };
      const read = () => ng.header({ read: true });
      const a = await look(); await ng.header({ press: 'menu-open' });
      await k.sleep(650);
      const b = await look(), opened = await read(); await keepShot('menu-real', area, true);
      await ng.header({ press: 'menu-close' });
      await k.sleep(750);
      const c = await look(), closed = await read();
      r.say(rec && a.real && b.real && c.real && opened.menuVisible && !closed.menuVisible && gap(a.a, b.a) > 8 && gap(a.a, c.a) < 1.5,
        `真螢幕 ${a.real && b.real && c.real}，系統選單開關 ${opened.menuVisible} → ${closed.menuVisible}，展開差 ${gap(a.a, b.a).toFixed(1)}，收回差 ${gap(a.a, c.a).toFixed(1)}`);
      let opens = 0;
      for (let i = 0; i < 5; i++) {
        await ng.header({ press: 'menu-open' }); await k.sleep(180);
        if ((await read()).menuVisible) opens++;
        await ng.header({ press: 'menu-close' }); await k.sleep(220);
      }
      await k.sleep(800); const d = await look(), h = await read();
      r.say(opens === 5 && d.real && !h.menuVisible && h.shown && Object.keys(h.items).length === 5 && gap(a.a, d.a) < 1.5, `快速開關：真的展開 ${opens}/5 次，畫面還原差 ${gap(a.a, d.a).toFixed(1)}`);
      const p = one('[data-page-id]')!.getBoundingClientRect(); await ng.tip({ text: '沒拍到，再拍一次', x: innerWidth / 2, y: p.top + 29, ms: 2000 }); await k.sleep(700); await keepShot('camera-pill', { left: p.left, top: p.top, width: p.width, height: 150 }, true); await k.sleep(1800);
      if (rec) await k.recEnd(qa, 'menu').catch(() => null); return r.out(); } },
    { id: 'crossExportVideo', limitSec: 240, name: '跨頁拼圖匯出頁有影片時：選項換成影片畫質、選 720p 成品真的是 720p、存完在匯出頁播得出來、進度有走、記憶體', run: async () => {
      const r = report(), g = window as any, x: Record<string, any> = g.__abaiQAExpose = {}, old = g.__abaiQAOldSave; g.__abaiQAOldSave = false;
      try {
        await start(1); await k.sleep(1000); const ng = await nativePlugin<any>('NativeGlass').catch(() => null), qa = await nativePlugin<any>('ABAIQA').catch(() => null), clipMade = await qa?.hdrClip?.({ seconds: 3 }).catch(() => null); if (!ng?.exportPage || !clipMade?.path) { r.note('電腦上沒有原生匯出頁'); return r.out(); }
        const { nativeVideoFile } = await import('./nativeBridge') as any, had = api().floats().length; await api().importMedia([nativeVideoFile({ path: clipMade.path, name: 'qa.mp4', type: 'video/mp4' })]); r.say(await wait(() => api().floats().length > had, 10000), '測試影片放進頁面'); await k.sleep(1500);
        const E = (o: any) => ng.exportPage(o), read = () => E({ do: 'read' }), until = async (ok: (q: any) => boolean, ms: number) => { const t = performance.now(); let q = await read(); while (!ok(q) && performance.now() - t < ms) { await k.sleep(80); q = await read(); } return q; };
        const m0 = Number(await k.memMB()); await ng.header({ press: 'save' }); let q = await until(v => v.open && v.y < .5 && v.images?.every(Boolean), 15000); r.say(q.images?.every(Boolean), '影片頁先看得到畫面'); r.say(q.sections.some((s: any) => s.title === '影片畫質' && s.kids.some((o: any) => o.title === '1080p' && o.on)), `品質按鈕：${q.label.trim()}；選單 ${q.sections.map((s: any) => s.title).join('、')}`);
        r.say(q.dotsHidden && q.dotCount === 1 && q.quality[1] + q.quality[3] <= q.strip[1], '單頁影片不顯示圓點，品質鈕不擋影片');
        await E({ do: 'choose', key: 'quality', value: '720' }); await k.sleep(400); q = await read(); r.say(/720p/.test(q.label), `選 720p：${q.label.trim()}`);
        const t0 = performance.now(); await E({ do: 'press', id: 'camera' }); q = await until(v => v.dests[0].state !== 'busy' && performance.now() - t0 > 300, 120000); const made = x.exportMade; r.say(q.dests[0].state === 'done' && made?.kinds.includes('video') && made.ids.length === made.files.length, `影片做好並存進相簿（${((performance.now() - t0) / 1000).toFixed(1)} 秒）`);
        const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'metadata'; const u = URL.createObjectURL(made.files[0]); v.src = u; await new Promise(ok => { v.onloadedmetadata = ok; v.onerror = ok; setTimeout(ok, 6000); }); r.say(Math.min(v.videoWidth, v.videoHeight) === 720, `成品 ${v.videoWidth}×${v.videoHeight}`); v.removeAttribute('src'); v.load(); URL.revokeObjectURL(u);
        await k.sleep(800); q = await read(); r.say(q.films[0], '匯出頁上換成會播的成品'); await keepShot('export-video', { left: 0, top: 0, width: innerWidth, height: innerHeight }); await E({ do: 'press', id: 'close' }); await k.sleep(2500); const m1 = Number(await k.memMB()); r.say(!(m0 - m1 > 150), `可用記憶體 ${m0}→${m1} MB`);
      } finally { g.__abaiQAOldSave = old; delete g.__abaiQAExpose; }
      return r.out(); } },
    { id: 'crossPhotoDock', limitSec: 150, name: '跨頁拼圖選中照片：下排換成替換、編輯、樣式、去背；編輯裡沒有造型；替換保留位置與樣式；去背主體不位移', run: async () => {
      const r = report(); await start(2); await k.sleep(600); const g = window as any;
      const dock = () => one('[data-cross-ui="dock-main"]')!, ids = () => all('[data-cross-photo-tool]').map(b => b.dataset.crossPhotoTool!), tool = (id: string) => one(`[data-cross-photo-tool="photo-${id}"]`)!;
      const pick = async (i: number) => { const f = one(`[data-floating-id="${api().photo(i).id}"]`)!.getBoundingClientRect(); await k.tapAt(f.left + f.width / 2, f.top + f.height / 2); await wait(() => ids().length > 0, 2000); };
      const before = dock().getBoundingClientRect(); r.say(ids().length === 0, '沒選照片：還是原本的工具列');
      const [a, b] = [0, 1]; api().placeFloats([{ i: 0, x: 40, y: 40, width: 120, height: 90 }, { i: 1, x: 40, y: 200, width: 120, height: 90 }]); await k.sleep(500);
      await pick(a); await k.sleep(400); const after = dock().getBoundingClientRect(), text = all('[data-cross-photo-tool]').map(x => x.textContent).join('、');
      r.say(ids().join() === 'photo-replace,photo-edit,photo-style,photo-cutout', `選中照片：${text}`);
      r.say(Math.abs(before.top - after.top) < 1 && Math.abs(before.width - after.width) < 1 && Math.abs(before.height - after.height) < 1, `工具列位置、大小不變（差 ${Math.abs(before.top - after.top).toFixed(1)}、${Math.abs(before.width - after.width).toFixed(1)}）`);
      const inside = all('[data-cross-photo-tool]').every(x => { const q = x.getBoundingClientRect(); return q.left >= after.left - 1 && q.right <= after.right + 1 && q.bottom <= after.bottom + 1 && x.scrollWidth <= x.clientWidth + 1; }); r.say(inside, '四顆按鈕和文字都在工具列裡面、沒有被切到');
      const sheet = () => wait(() => !!one('footer[data-cross-sheet-settled="true"] [data-cross-image-editor]'), 4000), mode = () => one('[data-cross-image-editor]')?.dataset.crossImageEditor;
      const words = () => one('[data-cross-image-editor]')?.textContent ?? '';
      tool('edit').click(); await sheet(); r.say(mode() === 'edit' && !/造型/.test(words()) && /濾鏡/.test(words()) && /調節/.test(words()) && /構圖/.test(words()), '編輯：有濾鏡、調節、構圖，沒有造型'); await close();
      await pick(a); tool('style').click(); await sheet(); const missing = ['形狀', '圓角', '羽化', '描邊', '發光', '陰影', '混合'].filter(t => !words().includes(t)), extra = words().includes('透明度');
      r.say(mode() === 'style' && !missing.length && !extra && !/濾鏡|構圖/.test(words()), `樣式：${missing.length ? `少了 ${missing.join('、')}` : extra ? '透明度應該已經拿掉（混合裡就能調）' : '造型原本的功能加上陰影、混合都在，透明度已拿掉'}`);
      const f = one('footer.cross-expanded')!.getBoundingClientRect(), last = all('[data-cross-image-editor] button').map(x => x.getBoundingClientRect()).filter(q => q.width > 0).reduce((m, q) => Math.max(m, q.bottom), 0);
      r.say(last < innerHeight - 4 && innerHeight - last < 80, `樣式欄位高 ${f.height.toFixed(0)} 點，按鈕離螢幕底 ${(innerHeight - last).toFixed(0)} 點`);
      const qa = await nativePlugin<any>('ABAIQA').catch(() => null), snap = async (key: string) => { await k.sleep(350); await qa?.screenGrab?.({ key, x: 0, y: 0, w: innerWidth, h: innerHeight, hd: true, real: true }).catch?.(() => null); };
      await snap('photo-style');
      const card = (t: string) => all<HTMLButtonElement>('[data-cross-image-editor] button').find(x => x.textContent?.trim() === t);
      card('陰影')?.click(); await k.sleep(400); r.say(['強度', '模糊', '距離', '方向', '顏色'].every(t => words().includes(t)), '陰影：強度、模糊、距離、方向、顏色'); await snap('photo-shadow');
      one('[data-cross-image-editor] [data-shape-back]')?.click(); await k.sleep(400);
      card('混合')?.click(); await k.sleep(500); const cards = all<HTMLButtonElement>('[data-blend-card]'); r.say(cards.length === 16, `混合：${cards.length} 種`); await snap('photo-blend');
      cards.find(x => x.dataset.blendCard === 'multiply')?.click(); await k.sleep(400); r.say(api().photo(a).imgBlend === 'multiply', `點「色彩增值」有套上（${api().photo(a).imgBlend}）`); await snap('photo-blend-on');
      cards[0]?.click(); await k.sleep(300); r.say(!api().photo(a).imgBlend || api().photo(a).imgBlend === 'normal', '點「正常」就還原');
      await close(); await snap('photo-dock');
      /* 替換：先給樣式，再換一張比例不同的照片 */
      api().styleFloat(a, { rotation: 20, imgShadow: 40, opacity: 80 }); await k.sleep(300); await pick(a); const o = api().photo(a), files = await k.photos(1, { w: 900, h: 1500 });
      const input = one<HTMLInputElement>('[data-swap-photo]')!, dt = new DataTransfer(); dt.items.add(files[0]); input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
      await wait(() => api().photo(a).src !== o.src, 8000); const n = api().photo(a);
      r.say(n.src !== o.src && Math.abs(n.width / n.height - .6) < .01 && Math.abs(n.width * n.height - o.width * o.height) < 2 && Math.abs(n.x + n.width / 2 - o.x - o.width / 2) < .01 && Math.abs(n.y + n.height / 2 - o.y - o.height / 2) < .01, `替換：比例換成新照片的（${(n.width / n.height).toFixed(2)}）、面積與中心不變`);
      r.say(n.id === o.id && n.rotation === 20 && n.imgShadow === 40 && n.opacity === 80, '替換：角度與樣式留著');
      /* 去背：手機用系統真的辨識；電腦上沒有，用一張已知主體位置的假結果走完同一條流程 */
      const real = !!(await nativePlugin<any>('NativeImage').catch(() => null))?.cutout, box: [number, number, number, number] = [.25, .1, .5, .6];
      if (!real) g.__abaiQACutout = async () => { const c = document.createElement('canvas'); c.width = 300; c.height = 360; const x = c.getContext('2d')!; x.fillStyle = '#e33'; x.beginPath(); x.ellipse(150, 180, 150, 180, 0, 0, 7); x.fill(); const bl = await new Promise<Blob>(ok => c.toBlob(v => ok(v!), 'image/png')); return { url: URL.createObjectURL(bl), width: 300, height: 360, box }; };
      try {
        const c = document.createElement('canvas'); c.width = 1200; c.height = 900; const x = c.getContext('2d')!; const sky = x.createLinearGradient(0, 0, 0, 900); sky.addColorStop(0, '#9fc3e8'); sky.addColorStop(1, '#dfe8ee'); x.fillStyle = sky; x.fillRect(0, 0, 1200, 900);
        /* 一顆有明暗、有影子的紅球：系統認得出是主體 */
        x.fillStyle = 'rgba(40,50,60,.35)'; x.beginPath(); x.ellipse(720, 742, 230, 34, 0, 0, 7); x.fill(); const ball = x.createRadialGradient(620, 390, 20, 700, 480, 260); ball.addColorStop(0, '#ffb3a0'); ball.addColorStop(.35, '#e2331f'); ball.addColorStop(1, '#6d0c06'); x.fillStyle = ball; x.beginPath(); x.arc(700, 480, 250, 0, 7); x.fill();
        const file = new File([await new Promise<Blob>(ok => c.toBlob(v => ok(v!), 'image/jpeg', .95))], 'ball.jpg', { type: 'image/jpeg' });
        await pick(a); const d2 = new DataTransfer(); d2.items.add(file); const s0 = api().photo(a).src; input.files = d2.files; input.dispatchEvent(new Event('change', { bubbles: true })); await wait(() => api().photo(a).src !== s0, 8000); await k.sleep(300);
        const p = api().photo(a), say = window.alert; let told = ''; window.alert = (t: any) => { told = String(t); };
        const t0 = performance.now(); try { tool('cutout').click(); await wait(() => api().photo(a).src !== p.src || !!told, 25000); } finally { window.alert = say; }
        const q = api().photo(a), ms = performance.now() - t0; if (q.src === p.src) r.say(false, `去背沒有結果：${told || '等太久'}`); else {
          const want = real ? [.375, .2556, .4167, .5556] : box, rad = 20 * Math.PI / 180, ox = (want[0] + want[2] / 2 - .5) * p.width * (p.scale || 1), oy = (want[1] + want[3] / 2 - .5) * p.height * (p.scale || 1);
          const ex = p.x + p.width / 2 + ox * Math.cos(rad) - oy * Math.sin(rad) - (q.x + q.width / 2), ey = p.y + p.height / 2 + ox * Math.sin(rad) + oy * Math.cos(rad) - (q.y + q.height / 2);
          r.say(Math.hypot(ex, ey) < (real ? 5 : .05), `去背（${real ? '系統辨識' : '電腦用假結果'}，${ms.toFixed(0)} 毫秒）：主體留在原地（差 ${Math.hypot(ex, ey).toFixed(2)} 點，轉了 20 度也一樣）`);
          r.say(q.rotation === 20 && q.imgShadow === 40 && Math.abs(q.width - p.width * want[2]) < (real ? 6 : .05), '去背：框縮到主體大小，樣式留著');
          const im = new Image(); im.src = q.src; await im.decode(); const t = document.createElement('canvas'); t.width = im.naturalWidth; t.height = im.naturalHeight; const y = t.getContext('2d', { willReadFrequently: true })!; y.drawImage(im, 0, 0); const at = (u: number, v: number) => y.getImageData(Math.round(u * (t.width - 1)), Math.round(v * (t.height - 1)), 1, 1).data;
          r.say(at(.02, .02)[3] < 10 && at(.98, .02)[3] < 10 && at(.5, .5)[3] > 250, `去背：角落透明 ${at(.02, .02)[3]}、中間不透明 ${at(.5, .5)[3]}（${t.width}×${t.height}）`);
          /* 毛邊：半透明的邊不能帶著原本的天空藍 */
          const d = y.getImageData(0, 0, t.width, t.height).data; let edge = 0, blue = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 40 && d[i + 3] < 200) { edge++; if (d[i + 2] > d[i] + 10) blue++; } r.say(!edge || blue / edge < .1, `去背邊緣：${edge} 個半透明像素，帶到背景藍色的 ${blue} 個`); t.width = t.height = 1;
        }
      } finally { delete g.__abaiQACutout; }
      api().deselect(); await k.sleep(300); r.say(ids().length === 0 && !!one('[data-cross-ui="dock-main"] [data-cross-ui="ratio"]'), '取消選取：回到原本的工具列');
      return r.out(); } },
    { id: 'crossPhotoStyle', limitSec: 420, name: '跨頁拼圖照片樣式：陰影、透明度、混合（15 種）的預覽跟存檔一樣，轉角度、放大、圓角、描邊、發光、波浪都算進去', run: async () => {
      const r = report(); await start(2); await k.sleep(600);
      const qa = await nativePlugin<any>('ABAIQA').catch(() => null); if (!qa?.screenGrab) return { ok: false, detail: '這台沒有截圖接口' };
      const W = api().previewW as number, H = api().previewH as number;
      const base = [{ i: 0, x: W * .08, y: H * .12, width: W * .6, height: W * .4 }, { i: 1, x: W * .3, y: H * .38, width: W * .5, height: W * .5 }];
      const clean = { opacity: 100, rotation: 0, scale: 1, imgBlend: undefined, imgShadow: 0, imgShadowBlur: undefined, imgShadowDist: undefined, imgShadowAngle: undefined, imgShadowColor: undefined, imgRadius: 0, feather: 0, imgShape: undefined, imgStrokeWidth: 0, imgStrokeGap: 0, imgStrokeDash: undefined, imgGlow: 0 };
      const N = 300, small = (src: CanvasImageSource, sw: number, sh: number) => { const c = document.createElement('canvas'); c.width = N; c.height = Math.round(N * H / W); const x = c.getContext('2d', { willReadFrequently: true })!; x.imageSmoothingQuality = 'high';
        /* 先一半一半縮，兩邊用同一種縮法才比得準 */
        let cur = src, w = sw, h = sh; while (w > N * 2) { const t = document.createElement('canvas'); t.width = Math.round(w / 2); t.height = Math.round(h / 2); t.getContext('2d')!.drawImage(cur, 0, 0, t.width, t.height); cur = t; w = t.width; h = t.height; }
        x.drawImage(cur, 0, 0, c.width, c.height); return x.getImageData(0, 0, c.width, c.height).data; };
      let shotNo = 0; const screen = async () => { const q = one('[data-page-id]')!.getBoundingClientRect(), g = await qa.screenGrab({ key: `style-${shotNo++}`, x: q.left, y: q.top, w: q.width, h: q.height, hd: true, pixels: true, real: true }), a = Uint8ClampedArray.from(atob(g.px), c => c.charCodeAt(0)), c = document.createElement('canvas'); c.width = g.w; c.height = g.h; c.getContext('2d')!.putImageData(new ImageData(a, g.w, g.h), 0, 0); return small(c, g.w, g.h); };
      const saved = async () => { const e = await api().exportStill(); if (!e?.urls?.length) throw new Error('靜音匯出沒有拿到頁面'); const im = new Image(); im.src = e.urls[0]; await im.decode(); const d = small(im, im.naturalWidth, im.naturalHeight); im.src = ''; e.urls.forEach((u: string) => URL.revokeObjectURL(u)); return d; };
      const apart = (a: Uint8ClampedArray, b: Uint8ClampedArray) => { let s = 0, bad = 0, n = 0; for (let y = 3; y < a.length / 4 / N - 3; y++) for (let x = 3; x < N - 3; x++) { const i = (y * N + x) * 4, d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])); s += d; n++; if (d > 24) bad++; } return { mean: s / n, bad: bad / n * 100 }; };
      const look = async (label: string, patch: any, under: any = {}) => { api().styleFloat(0, { ...clean, ...under }); api().styleFloat(1, { ...clean, ...patch }); await k.sleep(700); const p = await screen(), e = await saved(); return { p, e, d: apart(p, e), label }; };
      api().placeFloats(base); api().deselect(); await k.sleep(500);
      const plain = await look('沒有樣式', {}); r.say(true, `沒有樣式時預覽跟存檔本來就差 平均 ${plain.d.mean.toFixed(2)}、明顯不同 ${plain.d.bad.toFixed(2)}%`);
      const mb0 = await k.memMB();
      const check = async (label: string, patch: any, under: any = {}) => { const v = await look(label, patch, under), ch = apart(v.p, plain.p), pass = v.d.mean < plain.d.mean + 1.6 && v.d.bad < plain.d.bad + .9 && ch.mean > .25; r.say(pass, `${label}：預覽跟存檔差 ${v.d.mean.toFixed(2)}／${v.d.bad.toFixed(2)}%（有套上：變了 ${ch.mean.toFixed(1)}）`); return v; };
      await check('陰影', { imgShadow: 60 }); await check('陰影遠又清楚、彩色', { imgShadow: 80, imgShadowBlur: 0, imgShadowDist: 60, imgShadowAngle: 35, imgShadowColor: '#c2185b' });
      await check('陰影最糊', { imgShadow: 100, imgShadowBlur: 100, imgShadowDist: 0 });
      await check('轉 30 度＋放大 1.3', { imgShadow: 70, imgShadowDist: 40, imgShadowAngle: 0, rotation: 30, scale: 1.3 });
      await check('圓角＋描邊＋間隙＋陰影＋縮小', { imgShadow: 70, imgRadius: 40, imgStrokeWidth: 6, imgStrokeGap: 4, scale: .8 });
      for (const [name, o] of [['同上但不縮小', { scale: 1 }], ['同上但沒有間隙', { imgStrokeGap: 0 }], ['同上但沒有陰影', { imgShadow: 0 }]] as [string, any][]) { const v = await look(name, { imgShadow: 70, imgRadius: 40, imgStrokeWidth: 6, imgStrokeGap: 4, scale: .8, ...o }); r.note(`（找原因用）${name}：${v.d.mean.toFixed(2)}／${v.d.bad.toFixed(2)}%`); }
      await check('形狀＋放大描邊', { imgShape: 'circle', imgStrokeWidth: 6, imgShadow: 60, scale: 1.4 });
      await check('羽化＋陰影', { feather: 40, imgShadow: 80, imgShadowDist: 40 }); await check('半透明＋陰影＋發光', { opacity: 45, imgShadow: 80, imgShadowDist: 40, imgGlow: 60 });
      await check('下面那張也有陰影', { imgShadow: 50, opacity: 70 }, { imgShadow: 80, rotation: -12 });
      const modes = ['darken', 'multiply', 'color-burn', 'lighten', 'screen', 'color-dodge', 'overlay', 'soft-light', 'hard-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity'];
      for (const m of modes) await check(`混合 ${m}`, { imgBlend: m }, {});
      await check('混合＋半透明＋圓角＋陰影＋轉角', { imgBlend: 'multiply', opacity: 60, imgRadius: 30, imgShadow: 60, rotation: 15 });
      await check('混合＋特效', { imgBlend: 'screen', imgRadius: 20, opacity: 80 });
      /* 手機螢幕的混合到底在哪個色域算：同一種混合用兩種算法各存一張，跟真螢幕比，現在用的那種要比較接近 */
      for (const m of ['hard-light', 'difference']) { const now = await look(m, { imgBlend: m }); (window as any).__abaiQABlendWide = true; let other = 0; try { other = apart(now.p, await saved()).mean; } finally { delete (window as any).__abaiQABlendWide; } r.say(now.d.mean <= other + .1, `${m}：一般色域算差 ${now.d.mean.toFixed(2)}、廣色域算差 ${other.toFixed(2)}（用的是前者）`); }
      const back = await look('全部還原', {}); r.say(back.d.mean < plain.d.mean + 1.6 && back.d.bad < plain.d.bad + .9 && apart(back.e, plain.e).mean < .15, `全部還原：預覽跟存檔差 ${back.d.mean.toFixed(2)}／${back.d.bad.toFixed(2)}%（一開始 ${plain.d.mean.toFixed(2)}／${plain.d.bad.toFixed(2)}%）、存檔跟一開始差 ${apart(back.e, plain.e).mean.toFixed(3)}`);
      /* 拖拉樣式滑桿：每一格都要跟手 */
      api().styleFloat(1, { imgShadow: 50, imgRadius: 20 }); await k.sleep(400); const t: number[] = []; let prev = await frame(); for (let i = 0; i < 60; i++) { api().styleFloat(1, { imgShadowDist: i, imgShadowAngle: i * 4 }); const now = await frame(); t.push(now - prev); prev = now; } t.sort((a, b) => a - b);
      r.say(t[54] < 40, `改陰影方向、距離：九成的格在 ${t[54].toFixed(0)} 毫秒內`);
      /* 波浪動畫：照片在晃的時候影子也要在，而且跟著一起晃 */
      const wave = async (n: number) => { api().styleFloat(0, clean); api().styleFloat(1, { ...clean, imgShadow: n, imgShadowDist: 100, imgShadowBlur: 20, mo: { ...(api().photo(1).mo ?? {}), in: 'none', idle: 'grid-wave', amp: 50 } }); await k.sleep(300);
        const q = one('[data-page-id]')!.getBoundingClientRect(), s = q.width / W, out: number[] = []; for (let i = 0; i < 4; i++) { await k.sleep(220); const g = await qa.screenGrab({ key: `wave-${n}-${i}`, x: q.left + W * .4 * s, y: q.top + (H * .38 + W * .5 + W * .018) * s, w: W * .3 * s, h: W * .024 * s, hd: true, pixels: true, real: true }), a = Uint8Array.from(atob(g.px), c => c.charCodeAt(0)); let v = 0; for (let j = 0; j < a.length; j += 4) v += a[j + 1]; out.push(v / (a.length / 4)); } return out.reduce((x, y) => x + y) / out.length; };
      await open('motion'); await k.sleep(500); const w0 = await wave(0), w1 = await wave(90); r.say(w0 - w1 > 25, `波浪動畫：照片下緣外面亮度 沒影子 ${w0.toFixed(0)}、有影子 ${w1.toFixed(0)}（影子要在）`); await close();
      api().styleFloat(1, { ...clean, mo: undefined });
      /* 影片也有陰影：外框的影子，預覽跟存檔一樣 */
      const vc = document.createElement('canvas'); vc.width = vc.height = 480; const vx = vc.getContext('2d')!, mime = ['video/mp4', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t))!, mr = new MediaRecorder(vc.captureStream(30), { mimeType: mime }), parts: Blob[] = []; mr.ondataavailable = e => parts.push(e.data);
      const ended = new Promise(ok => { mr.onstop = ok; }); mr.start(); for (let i = 0; i < 60; i++) { vx.fillStyle = '#2a6fd6'; vx.fillRect(0, 0, 480, 480); await frame(); } mr.stop(); await ended;
      const had = api().floats().length;
      /* 手機上用 App 自己做的正常影片（現場錄的那種是一段一段的，系統有時播不出來）；電腦上才用現場錄的 */
      const made = await qa.hdrClip?.({ seconds: 6 }).catch(() => null); let clip: File; if (made?.path) { const { nativeVideoFile } = await import('./nativeBridge') as any; clip = nativeVideoFile({ path: made.path, name: 'qa.mp4', type: 'video/mp4' }); } else clip = new File(parts, `qa.${mime.slice(6)}`, { type: mime });
      await api().importMedia([clip]); await wait(() => api().floats().length > had, 10000); await k.sleep(1200); const vi = api().floats().length - 1;
      if (vi < had) r.say(false, '影片加不進來'); else { api().deselect(); api().styleFloat(0, { ...clean, opacity: 0 }); api().styleFloat(1, { ...clean, opacity: 0 }); const place = { ...clean, x: W * .25, y: H * .3, width: W * .5, height: W * .5 }; api().styleFloat(vi, place);
        const vid = () => one<HTMLVideoElement>(`[data-floating-id="${api().photo(vi).id}"] video`), state = () => { const v = vid(); return v ? `準備 ${v.readyState}、時間 ${v.currentTime.toFixed(2)}／${Number(v.duration).toFixed(1)}、${v.videoWidth}×${v.videoHeight}${v.error ? `、錯誤 ${v.error.code}` : ''}` : '沒有播放器'; };
        const shown = await wait(() => { const v = vid(); return !!v && v.readyState >= 3 && v.currentTime > .1; }, 15000); r.say(shown, `影片有播出來（${state()}）`); await k.sleep(500);
        /* 停在同一格再比：預覽在播、存檔取的是固定那一格，畫面本來就不同，所以只比影片外面和影子 */
        const v0 = await screen(); api().styleFloat(vi, { ...place, imgShadow: 80, imgShadowDist: 40, imgRadius: 30, opacity: 80 }); await k.sleep(900); const p = await screen(), ex = await saved();
        const hide = (q: Uint8ClampedArray) => { const o = q.slice(), x0 = Math.floor(N * .25) - 1, x1 = Math.ceil(N * .75) + 1, y0 = Math.floor(N * H / W * .3) - 1, y1 = Math.ceil(N * (H / W * .3 + .5)) + 1; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * N + x) * 4; o[i] = o[i + 1] = o[i + 2] = 0; } return o; };
        const d = apart(hide(p), hide(ex)), ch = apart(hide(p), hide(v0));
        const spot = (q: Uint8ClampedArray) => { const i = (Math.floor(N * H / W * .45) * N + N / 2) * 4; return Math.max(Math.abs(q[i] - q[i + 1]), Math.abs(q[i] - 92)) > 6; }; r.say(spot(p) && spot(ex), `影片畫面蓋在影子上面，預覽 ${spot(p) ? '有' : '沒有'}、存檔 ${spot(ex) ? '有' : '沒有'}`);
        r.say(d.mean < 1.6 && d.bad < .9 && ch.mean > .3, `影片陰影＋圓角＋半透明：預覽跟存檔差 ${d.mean.toFixed(2)}／${d.bad.toFixed(2)}%（有套上：變了 ${ch.mean.toFixed(1)}）`); }
      const mb1 = await k.memMB(); if (typeof mb0 === 'number' && typeof mb1 === 'number') r.say(mb1 - mb0 < 160, `記憶體 ${mb0.toFixed(0)}→${mb1.toFixed(0)}MB`);
      return r.out(); } },
    { id: 'crossReal', limitSec: 200, name: '跨頁新介面（真螢幕）：頁面下方兩顆按鈕真正畫出來的位置對齊、刪頁途中照片看得到、關欄位時底部不閃', run: async () => {
      /* 之前的測試只量網頁裡看不見的替身位置，所以沒抓到「⋯」被系統往下推。這裡量螢幕上真正畫出來的圖示 */
      const r = report(); await start(2);
      const qa = await nativePlugin<any>('ABAIQA').catch(() => null); if (!qa?.screenGrab) return { ok: false, detail: '這台沒有截圖接口' };
      const rec = await k.recBegin(qa); let real = 0, grabs = 0;
      const shoot = async (key: string, x: number, y: number, w: number, h: number, hd = true) => { const g = await qa.screenGrab({ key, x, y, w, h, hd, pixels: true, real: true }); grabs++; if (g.real) real++; return { w: g.w as number, h: g.h as number, a: Uint8Array.from(atob(g.px), c => c.charCodeAt(0)) }; };
      const icon = async (el: HTMLElement | null) => { if (!el) return null; const q = el.getBoundingClientRect(); if (q.left < 0 || q.right > innerWidth) return null;
        const pad = 44, top = Math.max(0, q.top - pad), dockTop = one('.cross-idle-dock')?.getBoundingClientRect().top ?? 0, floor = dockTop > q.bottom ? Math.min(innerHeight, dockTop - 1) : innerHeight, hgt = Math.min(floor - top, q.height + pad * 2), g = await shoot('btn', q.left, top, q.width, hgt), s = g.h / hgt; let n = 0, sx = 0, sy = 0;
        for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) { const i = (y * g.w + x) * 4; if (Math.min(g.a[i], g.a[i + 1], g.a[i + 2]) > 190 && Math.abs(top + y / s - (q.top + q.height / 2)) < 60 && top + y / s > (one('#grid-preview-container')?.getBoundingClientRect().bottom ?? 0) + 2) { n++; sx += x; sy += y; } }
        return { n, dx: n ? q.left + sx / n / s - (q.left + q.width / 2) : NaN, dy: n ? top + sy / n / s - (q.top + q.height / 2) : NaN }; };
      try {
        await k.sleep(800);
        const check = async (label: string) => { await k.sleep(700); let any = 0, worst = 0, text = '';
          for (const e of all('[data-cross-native-page]').filter(e => e.dataset.crossNativePage !== 'plus')) { const q = await icon(e); if (!q) continue; any++; const off = q.n < 6 ? 99 : Math.max(Math.abs(q.dx), Math.abs(q.dy)); if (off >= worst) { worst = off; text = `${e.dataset.crossNativePage!.startsWith('drag:') ? '＝' : '⋯'} 差 ${q.dx.toFixed(1)}／${q.dy.toFixed(1)} 點（${q.n} 像素）`; } }
          r.say(any > 0 && worst < 1.5, `${label}：${any} 顆，最偏的 ${text || '找不到'}`); };
        const view = one('[data-grid-preview-viewport]')!;
        await check('剛進來一頁'); api().pageAction(0, 'right'); await wait(() => api().pages() === 2); view.scrollLeft = 0; await check('變成兩頁');
        view.scrollLeft = view.scrollWidth; await check('捲到最後'); view.scrollLeft = 0; await check('捲回最前面');
        await open('materials'); await close(); await check('開關欄位後');
        for (const id of ['ratio:9:16', 'orientation:landscape', 'ratio:1:1']) { await open('ratio'); await k.sleep(300); one(`[data-cross-segment-id="${id}"]`)?.click(); await k.sleep(700); await close(); await check(id); }
        /* 欄位右上角的關閉鈕也要在標題列原本的位置 */
        await open('layout'); await k.sleep(500); const cl = one('.cross-sheet-close'); if (cl) { const q = await icon(cl); r.say(!!q && q.n > 6 && Math.abs(q.dx) < 1.5 && Math.abs(q.dy) < 1.5, `關閉鈕差 ${q?.dx.toFixed(1)}／${q?.dy.toFixed(1)} 點`); }
        /* 欄位浮著：兩側和底部外面那一圈是工作區底色 */
        const f = one('footer.cross-expanded')!.getBoundingClientRect(), mid = f.top + 60, side = await shoot('side', 0, mid, 12, 4), low = await shoot('low', innerWidth / 2 - 6, innerHeight - 6, 12, 6);
        const lum = (g: { w: number; a: Uint8Array }, x: number, y: number) => { const i = (y * g.w + x) * 4; return (g.a[i] + g.a[i + 1] + g.a[i + 2]) / 3; };
        /* 下面不收角：最底一排從玻璃的左邊緣就是玻璃，跟中間一樣亮 */
        const foot = await shoot('foot', 0, innerHeight - 5, 24, 4), rise = await shoot('rise', 0, innerHeight - 70, 24, 4), fs = foot.w / 24, lx = Math.round(12 * fs);
        r.say(lum(side, 0, 2) < 14 && Math.abs(lum(foot, lx, 2) - lum(rise, lx, 2)) < 8 && lum(low, 4, low.h - 1) > 0, `玻璃外面的留白：左邊 ${lum(side, 0, 2).toFixed(0)}（要是工作區的黑）、最底一排靠左 ${lum(foot, lx, 2).toFixed(0)}、往上 65 點同一直線 ${lum(rise, lx, 2).toFixed(0)}（下面不往內收，要一樣）`);
        /* 關欄位：螢幕最底左角那一小塊，從欄位的灰一路到工作區底色，中途不能掉到更黑再回來、停好後也不能再變 */
        await k.sleep(300); cl?.click(); const t0 = performance.now(), seen: number[] = []; while (performance.now() - t0 < 1100) { const g = await shoot('strip', 1, innerHeight - 6, 6, 4); seen.push(lum(g, 2, 2)); }
        const end = seen[seen.length - 1], work = await shoot('work', 1, workRect(view).top + 4, 6, 4), base = lum(work, 2, 2), dip = end - Math.min(...seen), tail = seen.slice(-4);
        r.say(dip < 2 && Math.max(...tail) - Math.min(...tail) < 1 && Math.abs(end - base) < 2, `關欄位底部亮度 ${[...new Set(seen.map(v => v.toFixed(0)))].join('→')}，工作區 ${base.toFixed(0)}（中途更暗 ${dip.toFixed(1)}）`);
        /* 刪頁：在空白的第二頁把它刪掉，第一頁帶著照片滑進來，途中照片就要看得到，不能先是一張白紙 */
        await k.sleep(500); while (api().pages() < 2) { api().pageAction(0, 'right'); await k.sleep(600); }
        view.scrollLeft = view.scrollWidth; await k.sleep(1200); api().pageAction(1, 'delete'); const t1 = performance.now(); let looked = 0, blank = 0, note = '';
        while (performance.now() - t1 < 900) { const im = () => one<any>('svg[data-classic-photo] > g > g > image')?.getBoundingClientRect() as DOMRect | undefined, a = im(); if (!a) { await frame(); continue; }
          const g = await shoot('slide', 0, a.top + a.height / 2 - 2, innerWidth, 4), b = im() ?? a; const vis = (q: DOMRect) => Math.max(0, Math.min(innerWidth, q.right) - Math.max(0, q.left)), want = Math.min(vis(a), vis(b)); if (want < 60) { await frame(); continue; }
          let col = 0; for (let x = 0; x < g.w; x++) { const i = (Math.floor(g.h / 2) * g.w + x) * 4; if (!(g.a[i] > 245 && g.a[i + 1] > 245 && g.a[i + 2] > 245) && g.a[i] + g.a[i + 1] + g.a[i + 2] > 60) col++; }
          const got = col / g.w * innerWidth; looked++; if (got < want * .3) { blank++; note = `（該有 ${want.toFixed(0)} 點，只看到 ${got.toFixed(0)}）`; } }
        r.say(looked > 3 && blank <= 1, `刪頁滑動途中看了 ${looked} 格，照片沒出現 ${blank} 格${note}`);
        r.say(rec && real === grabs, `真螢幕畫面 ${real}／${grabs} 張`);
      } finally { if (rec) await k.recEnd(qa, 'crossreal'); }
      return r.out();
    } },
  ];
}
