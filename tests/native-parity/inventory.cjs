/* 第 0 階段：功能清單巡覽（網頁版＝標準答案）
   每個工具：進入 → 一層一層點下方面板的按鈕，記下每一下之後「新冒出來」的按鈕／滑桿／卡片，
   產出 tests/native-parity/inventory.json 與 inventory.md（給人看、勾選用）。
   用法：BASE_URL=http://localhost:5297/ node tests/native-parity/inventory.cjs [工具…] */
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path');
const BASE = process.env.BASE_URL || 'http://localhost:5297/';
const TOOLS = { edit: [/^\s*編輯\s*$|add_photo_alternate\s*編輯/, 1], collage: [/創意拼圖/, 4], layout: [/跨頁拼圖/, 4], match: [/仿色/, 1], beauty: [/美顏/, 1], art: [/藝術/, 1], dot: [/點陣/, 1] };
const pick = process.argv.slice(2).filter(t => TOOLS[t]); const list = pick.length ? pick : Object.keys(TOOLS);
const SKIP = /儲存|存檔|導出|匯出|返回|回主頁|首頁|刪除|清除|放棄|取消|重新開啟|分享|拼下一張|更換照片|新增照片|導入|匯入|相簿|關閉|完成/;
(async () => {
  const b = await chromium.launch(); const out = {};
  for (const tool of list) {
    const ctx = await b.newContext({ ...devices['iPhone 14'] });
    await ctx.addInitScript(() => { window.__native = true; window.__ABAI_ALLOW_SOFT_GL = true; });
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message.slice(0, 160)));
    await p.goto(BASE); await p.waitForTimeout(5000);
    const [re, n] = TOOLS[tool];
    const res = await p.evaluate(async ({ src, flags, n, skip }) => {
      const sl = ms => new Promise(r => setTimeout(r, ms));
      const mk = async i => { const c = document.createElement('canvas'); c.width = 1600; c.height = 1200; const g = c.getContext('2d'); for (let k = 0; k < 40; k++) { g.fillStyle = `hsl(${(i * 70 + k * 23) % 360} 60% ${30 + k % 40}%)`; g.fillRect((k * 197) % 1600, (k * 313) % 1200, 400, 300); } const bl = await new Promise(r => c.toBlob(r, 'image/jpeg', .9)); return new File([bl], `p${i}.jpg`, { type: 'image/jpeg' }); };
      const files = []; for (let i = 0; i < n; i++) files.push(await mk(i)); window.__abaiQAFiles = () => files;
      const vis = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight; };
      const lab = e => ((e.getAttribute('aria-label') || '') + ' ' + (e.textContent || '')).replace(/\s+/g, ' ').trim().slice(0, 30);
      const entry = [...document.querySelectorAll('button')].find(x => new RegExp(src, flags).test(lab(x)));
      if (!entry) return { error: '找不到入口' };
      entry.click(); await sl(9000);
      const SK = new RegExp(skip);
      const controls = () => {
        const c = new Map();
        for (const x of document.querySelectorAll('button,[role=button]')) if (vis(x) && x.getBoundingClientRect().top > innerHeight * 0.45) { const l = lab(x); if (l) c.set('按鈕:' + l, x); }
        for (const x of document.querySelectorAll('input[type=range]')) if (vis(x)) c.set('滑桿:' + (x.getAttribute('aria-label') || x.closest('[data-slider-name]')?.getAttribute('data-slider-name') || `${x.min}~${x.max}`), x);
        for (const x of document.querySelectorAll('[data-lut-card],[data-fx-card]')) if (vis(x)) c.set((x.hasAttribute('data-fx-card') ? '特效卡:' + x.getAttribute('data-fx-card') : '濾鏡卡:' + x.getAttribute('data-lut-card')), x);
        return c; };
      const top = controls(); const tree = []; const seen = new Set(top.keys());
      let budget = 260;
      const visit = async (key, el, depth, into) => {
        const node = { k: key, kids: [] }; into.push(node);
        if (!key.startsWith('按鈕:') || SK.test(key) || depth > 3 || budget-- <= 0) return;
        const before = new Set(controls().keys());
        try { el.click(); } catch { node.err = 'click'; return; }
        await sl(500);
        if (document.querySelector('[data-export-screen]')) { node.note = '進了成品頁'; return; }
        const now = controls();
        for (const [k, e] of now) if (!before.has(k) && !seen.has(k)) { seen.add(k); await visit(k, e, depth + 1, node.kids); }
      };
      for (const [k, e] of top) await visit(k, e, 0, tree);
      return { tree, count: seen.size };
    }, { src: re.source, flags: re.flags, n, skip: SKIP.source });
    out[tool] = { ...res, errors: errs.slice(0, 10) };
    console.log(tool, res.count ?? res.error, '錯誤', errs.length);
    await ctx.close();
  }
  await b.close();
  const dir = __dirname; fs.writeFileSync(path.join(dir, 'inventory.json'), JSON.stringify(out, null, 1));
  const md = ['# 功能清單（網頁版巡覽產生，草稿）', '', '每一項都要在原生版有對應、並通過比對測試。打 [x] 表示確認這項要保留。', ''];
  const walk = (nodes, d) => { for (const n of nodes) { md.push(`${'  '.repeat(d)}- [ ] ${n.k}${n.note ? `（${n.note}）` : ''}`); walk(n.kids || [], d + 1); } };
  for (const [t, r] of Object.entries(out)) { md.push(`## ${t}（${r.count ?? 0} 項）`, ''); if (r.error) md.push(`- ⚠️ ${r.error}`); walk(r.tree || [], 0); if (r.errors?.length) md.push('', '程式錯誤：', ...r.errors.map(e => `- ${e}`)); md.push(''); }
  fs.writeFileSync(path.join(dir, 'inventory.md'), md.join('\n'));
})();
