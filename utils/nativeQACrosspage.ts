/* 12/28 跨頁拼圖新介面（V18）專用實機測試：複製頁的上下順序、25 頁捲動、面板捲動與開關、從「檔案」逐張匯入。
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
