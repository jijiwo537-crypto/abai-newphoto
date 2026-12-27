/* 12/28 跨頁拼圖新介面（V18）專用實機測試：複製頁的上下順序、25 頁捲動、面板捲動與開關、從「檔案」逐張匯入、換比例與欄位升降的動畫。
   只用測試照片，不碰相簿、不存檔。手指的觸控與原生分段按鈕要另外用手確認（網頁送不出真的手指）。 */
type Out = { ok: boolean; detail: string };
type Kit = {
  sleep(ms: number): Promise<unknown>; settle(): Promise<unknown>; memMB(): Promise<number | string>;
  photos(n: number, opt?: { w?: number; h?: number }): Promise<File[]>; enterLayout(): void;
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
      // 文字放最後：關掉後文字還選著，底部換成文字工具列，前面那幾個入口就按不到了
      /* 欄位升降：全程不能露出網頁版的替身按鈕（一露出就是材質忽然切換），工具列收起時也不能換手 */
      const native = !!one('.cross-idle-dock.cross-native-hidden');
      const seen = (q: string) => all(q).some(e => e.getClientRects().length > 0 && getComputedStyle(e).visibility === 'visible' && Number(getComputedStyle(e).opacity) > 0);
      for (const ui of ['ratio', 'materials', 'text']) {
        let swap = 0, n = 0; const edge = () => one('footer.cross-expanded')?.getBoundingClientRect().top ?? innerHeight; let at = edge(); const t0 = performance.now(); one(`[data-cross-ui="${ui}"]`)?.click(); let ready = 0, still = innerHeight;
        while (performance.now() - t0 < 900) { await frame(); n++; if (native && seen('footer .cross-native-segment')) swap++; still = edge(); if (Math.abs(still - at) > .5) { ready = performance.now() - t0; at = still; } }
        const t1 = performance.now(); one('.cross-sheet-close')?.click(); let gone = 0, dock = 0; at = edge();
        while (performance.now() - t1 < 900) { await frame(); n++; if (native && seen('footer .cross-native-segment')) swap++; if (native && seen('.cross-idle-dock')) dock++; still = edge(); if (at < innerHeight - .5 && Math.abs(still - at) > .5) { gone = performance.now() - t1; at = still; } }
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
  ];
}
