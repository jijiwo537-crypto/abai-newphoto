/* 12/28 跨頁拼圖新介面（V18）專用實機測試：複製頁的上下順序、25 頁捲動、面板捲動與開關、從「檔案」逐張匯入、換比例與欄位升降的動畫。
   只用測試照片，不碰相簿、不存檔。手指的觸控與原生分段按鈕要另外用手確認（網頁送不出真的手指）。 */
import { nativePlugin } from './nativeBridge';

type Out = { ok: boolean; detail: string };
type Kit = {
  sleep(ms: number): Promise<unknown>; settle(): Promise<unknown>; memMB(): Promise<number | string>;
  photos(n: number, opt?: { w?: number; h?: number }): Promise<File[]>; enterLayout(): void;
  tapAt(x: number, y: number): Promise<unknown>;
  recBegin(q: any): Promise<boolean>; recEnd(q: any, label: string): Promise<any>;
};
const all = <T extends HTMLElement>(q: string) => Array.from(document.querySelectorAll<T>(q));
const one = <T extends HTMLElement>(q: string) => document.querySelector<T>(q);
const frame = () => new Promise<number>(r => requestAnimationFrame(r));

export function crosspageSteps(k: Kit): { id: string; name: string; run(): Promise<Out>; limitSec: number }[] {
  const api = () => (window as any).__abaiLayoutQA;
  const start = async (n: number) => {
    const files = await k.photos(n); (window as any).__abaiQAFiles = () => files;
    k.enterLayout(); await k.settle(); await k.sleep(1500);
    if (!api()) throw new Error('沒有進到跨頁拼圖');
  };
  const wait = async (ok: () => boolean, ms = 6000) => { const end = Date.now() + ms; while (!ok()) { if (Date.now() > end) return false; await k.sleep(80); } return true; };
  const open = async (ui: string) => { one(`[data-cross-ui="${ui}"]`)?.click(); return wait(() => !!one('footer[data-cross-sheet-settled="true"]')); };
  const close = async () => { one('.cross-sheet-close')?.click(); const ok = await wait(() => !one('footer.cross-expanded')); await k.sleep(500); return ok; };
  const report = () => { const lines: string[] = []; let ok = true; return { say: (pass: boolean, text: string) => { if (!pass) ok = false; lines.push(`${pass ? '✓' : '✗'} ${text}`); }, note: (t: string) => lines.push(t), out: (): Out => ({ ok, detail: lines.join('；') }) }; };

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
      const run = async () => { const gaps: number[] = []; let last = await frame(); const max = view.scrollWidth - view.clientWidth, n = 240;
        for (let i = 1; i <= n; i++) { view.scrollLeft = max * (1 - Math.cos(i / n * Math.PI * 2)) / 2; const t = await frame(); gaps.push(t - last); last = t; }
        gaps.sort((a, b) => a - b); return { p95: gaps[Math.floor(n * .95)], max: gaps[n - 1], fps: 1000 / (gaps.reduce((a, b) => a + b, 0) / n) }; };
      while (api().pages() < 25) { const c = api().pages(); api().pageAction(c - 1, 'right'); if (!await wait(() => api().pages() === c + 1, 3000)) break; await k.sleep(380); }
      r.say(api().pages() === 25, `頁數 ${api().pages()}（要 25）`);
      api().pageAction(24, 'right'); await k.sleep(500); r.say(api().pages() === 25, '到 25 頁就不能再加');
      await k.sleep(1000); await run(); const a = await run();
      r.say(a.p95 <= 26 && a.max <= 60, `捲動 ${a.fps.toFixed(0)} 格／秒，九成五 ${a.p95.toFixed(1)}ms、最慢 ${a.max.toFixed(1)}ms（要 ≤26、≤60）`);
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
      const seg = (id: string) => () => one(`[data-cross-segment-id="${id}"]`)?.click();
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
    { id: 'crossTidy', limitSec: 90, name: '跨頁新介面：刪頁馬上反應且滑動連續、選中物件不多一列工具、欄位貼滿底部、關閉時底色不跳', run: async () => {
      const r = report(); await start(2);
      const pagesNow = () => all('[data-page-id]').filter(e => !e.closest('[data-cross-page-control-layer]') && !e.dataset.crossNativePage);
      const view = one('[data-grid-preview-viewport]')!;
      const go = async (i: number) => { const q = pagesNow()[i].getBoundingClientRect(); view.scrollLeft += q.left - (innerWidth - q.width) / 2; await k.sleep(400); };
      { const q = pagesNow()[0].getBoundingClientRect(), off = q.left + q.width / 2 - innerWidth / 2; r.say(Math.abs(off) < 1.5, `剛進來第一頁離正中間 ${off.toFixed(1)} 點`); }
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
      /* 選中物件：底部還是同一條工具列，不會再多一列；白色膠囊有編輯與刪除 */
      const dock = () => one('.cross-idle-dock')?.getBoundingClientRect(), d0 = dock();
      api().addText(); await k.sleep(900); if (one('footer.cross-expanded')) await close();
      const d1 = dock(), pill = one('[data-cross-context-pill]');
      r.say(!!d0 && !!d1 && Math.abs(d0.top - d1.top) < 1 && Math.abs(d0.width - d1.width) < 1 && !one('.cross-selected-dock') && !!pill?.querySelector('[title="編輯文字"]'), `選中文字：底部工具列位置差 ${d0 && d1 ? Math.abs(d0.top - d1.top).toFixed(1) : '—'} 點、白色膠囊${pill ? '在' : '不在'}`);
      /* 欄位：左右和底部貼滿、沒有線；比例兩排拉開；工具列後面那一條開關前後同色 */
      const strip = () => getComputedStyle(one('.cross-footer-slot')!).backgroundColor, s0 = strip(), work = getComputedStyle(view).backgroundColor;
      for (const ui of ['media', 'layout', 'materials', 'background', 'motion', 'ratio']) {
        await open(ui); const f = one('footer.cross-expanded'), q = f?.getBoundingClientRect(), c = f && getComputedStyle(f);
        const flush = !!q && q.left < .6 && q.right > innerWidth - .6 && q.bottom > innerHeight - .6, line = !!c && ['Left', 'Right', 'Bottom'].some(x => parseFloat((c as any)[`border${x}Width`]) > 0);
        const s1 = strip(); let row = '';
        if (ui === 'ratio') { const [a, b] = all('.cross-ratio-segment').map(e => e.getBoundingClientRect()), gap = a && b ? b.top - a.bottom : 0; if (gap < 16) { r.say(false, `比例兩排只隔 ${gap.toFixed(0)} 點`); } row = `、兩排隔 ${gap.toFixed(0)} 點`; }
        const cl = one('.cross-sheet-close'), native = !!one('.cross-native-sheet-ready');
        await close(); r.say(flush && !line && s1 === s0 && strip() === s0 && s0 === work, `${ui}：${flush ? '貼滿兩側與底部' : '沒有貼滿'}${line ? '、還有框線' : ''}${row}、底色 ${s0 === s1 && s0 === work ? '不變' : `${work}／${s0}／${s1}`}${cl && native ? '、關閉鈕是原生的' : ''}`);
      }
      /* 最高的比例：頁面下方兩顆按鈕要整顆在底部工具列上面 */
      await open('ratio'); one('[data-cross-segment-id="ratio:9:16"]')?.click(); await k.sleep(700); await close(); await k.sleep(400);
      const more = all('[data-cross-native-page]').filter(e => e.dataset.crossNativePage !== 'plus').map(e => e.getBoundingClientRect().bottom), dk = dock();
      r.say(more.length > 0 && !!dk && Math.max(...more) <= dk.top, `9:16：按鈕底 ${Math.max(...more).toFixed(0)}、工具列頂 ${dk?.top.toFixed(0)}`);
      return r.out();
    } },
    { id: 'crossMenu', limitSec: 120, name: '跨頁「⋯」選單：四段有分隔線、刪除在最下面、角落貼齊按鈕展開、放不下就換邊', run: async () => {
      const r = report(); await start(2);
      const qa = await nativePlugin<any>('ABAIQA').catch(() => null), view = one('[data-grid-preview-viewport]')!;
      const ids = () => Array.from(new Set(all('[data-page-id]').map(e => e.dataset.pageId!)));
      const more = (id: string) => one(`[data-cross-native-page="${id}"]`)!;
      const look = async (label: string, id: string, pick?: string) => {
        const m = await qa.pageMenu({ id, pick }).catch((e: any) => ({ error: String(e?.message ?? e) }));
        if (m.error || !m.opened) { r.say(false, `${label}：選單沒有打開 ${m.error ?? ''}`); return; }
        const [bl, , br, bb] = m.button as number[], [ml, mt, mr, mb] = m.menu as number[], w = mr - ml, W = innerWidth;
        const fitR = bl + w + 8 <= W, fitL = br - w - 8 >= 0, where = `按鈕 ${bl.toFixed(0)}～${br.toFixed(0)}（底 ${bb.toFixed(0)}）、選單 ${ml.toFixed(0)}～${mr.toFixed(0)}（${mt.toFixed(0)}～${mb.toFixed(0)}）`;
        if (fitR || fitL) { const gap = fitR ? ml - bl : mr - br; r.say(Math.abs(gap) <= 6, `${label}：${fitR ? '往右開、左緣' : '往左開、右緣'}差 ${gap.toFixed(1)} 點，${where}`); }
        else r.say(ml >= 0 && mr <= W && ml < bl && mr > br, `${label}：兩邊都放不下，留在畫面內蓋住按鈕，${where}`);
        r.say(mt >= 0 && mb <= innerHeight && Math.min(Math.abs(mb - bb), Math.abs(mt - bb), Math.abs(mb - (m.button as number[])[1])) <= 14, `${label}：從按鈕的位置展開`);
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
      const off = () => { const v = view.getBoundingClientRect(), s = one('footer.cross-expanded')?.getBoundingClientRect(), p = page(), floor = Math.min(v.bottom, s?.top ?? v.bottom); return p.top + p.height / 2 - (v.top + floor) / 2; };
      const pinch = async (to: number[]) => { const v = view.getBoundingClientRect(), cx = v.left + v.width / 2, cy = v.top + v.height / 2, target = document.elementFromPoint(cx, cy) as HTMLElement, out: number[] = [];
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
    { id: 'pickHaptic', limitSec: 120, name: '跨頁拼圖選中物件：手指點選輕震一下，新增、取消、重複點都不亂震', run: async () => {
      const r = report(), g = window as any; await start(1);
      const kinds = () => ((g.__abaiHapticLog || []) as { kind: string }[]).map(x => x.kind), clear = () => { g.__abaiHapticLog = []; };
      const pic = () => { for (const e of all('[data-floating-id]')) { const q = e.getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + q.height / 2; if (e === document.elementFromPoint(x, y)?.closest('[data-floating-id]')) return { x, y }; } return null; };
      const pill = () => !!one('[data-cross-context-pill]'), view = one('[data-grid-preview-viewport]')!.getBoundingClientRect();
      const p = pic(); if (!p) return { ok: false, detail: '畫布上沒有照片可以點' };
      for (const round of ['第一次點照片', '取消後再點一次']) {
        clear(); await k.tapAt(p.x, p.y); await k.sleep(500); r.say(pill() && kinds().filter(v => v === 'select').length === 1 && kinds().length === 1, `${round}：${kinds().join('、') || '沒震'}（要剛好一下）`);
        clear(); await k.tapAt(p.x, p.y); await k.sleep(400); r.say(!kinds().includes('select'), `已經選中再點：${kinds().join('、') || '沒震'}`);
        clear(); await k.tapAt(view.left + 6, view.top + 6); await k.sleep(500); r.say(!pill() && !kinds().includes('select'), `點空白取消：${kinds().join('、') || '沒震'}`);
      }
      clear(); api().pageAction(0, 'duplicate'); await k.sleep(900); r.say(!kinds().includes('select'), `複製頁面不算選中：${kinds().join('、') || '沒震'}`);
      return r.out();
    } },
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
        /* 欄位兩側與底部：最外面一排像素要跟裡面同色（沒有框線） */
        const f = one('footer.cross-expanded')!.getBoundingClientRect(), mid = f.top + 60, side = await shoot('side', 0, mid, 12, 4), low = await shoot('low', innerWidth / 2 - 6, innerHeight - 6, 12, 6);
        const lum = (g: { w: number; a: Uint8Array }, x: number, y: number) => { const i = (y * g.w + x) * 4; return (g.a[i] + g.a[i + 1] + g.a[i + 2]) / 3; };
        r.say(Math.abs(lum(side, 0, 2) - lum(side, side.w - 1, 2)) < 6, `左邊最外側 ${lum(side, 0, 2).toFixed(0)}、裡面 ${lum(side, side.w - 1, 2).toFixed(0)}；最底一排 ${lum(low, 4, low.h - 1).toFixed(0)}`);
        /* 關欄位：螢幕最底左角那一小塊，從欄位的灰一路到工作區底色，中途不能掉到更黑再回來、停好後也不能再變 */
        await k.sleep(300); cl?.click(); const t0 = performance.now(), seen: number[] = []; while (performance.now() - t0 < 1100) { const g = await shoot('strip', 1, innerHeight - 6, 6, 4); seen.push(lum(g, 2, 2)); }
        const end = seen[seen.length - 1], work = await shoot('work', 1, view.getBoundingClientRect().top + 4, 6, 4), base = lum(work, 2, 2), dip = end - Math.min(...seen), tail = seen.slice(-4);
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
