/* 跨頁拼圖「編輯內容」時的照片層（第六十輪底圖、清晰層改成背後分條畫）：每改一次，接下來每一格都要是新的內容（不能露出舊的、不能空白、不能閃），
   停好之後的畫面存成截圖，拿來跟舊版逐點比。
   用法：BASE_URL=http://127.0.0.1:4322/ CHANNEL=chrome SHOTS=<資料夾> node tests/native-parity/scene/layout-edit.cjs */
const pw = require('playwright'), fs = require('fs'), path = require('path'); const BASE = process.env.BASE_URL || 'http://127.0.0.1:4321/', SHOTS = process.env.SHOTS;
/* [名稱, 每一格做什麼（k＝0…1）, 格數] */
const STEPS = [
  ['剛打開', `0`, 1], ['改間距', `E.go({gap:16*k})`, 10], ['改圓角', `E.go({radius:24*k})`, 10],
  ['間距圓角歸零', `E.go({gap:0,radius:0})`, 1], ['在格子裡拖照片', `E.cell(0,{offsetX:.3*k,zoom:1+.5*k})`, 12],
  ['放大到底圖不夠清楚', `E.move({s:1+1.4*k,x:45-200*k,y:120-250*k})`, 16], ['放大著改間距', `E.go({gap:12*k})`, 10], ['放大著拖照片', `E.cell(1,{offsetY:.2*k,zoom:1.4})`, 10],
  ['放大著變暗', `E.go({dims:[1,.5,1]})`, 1], ['變暗還原', `E.go({dims:undefined})`, 1], ['放大著換照片', `E.cell(1,{url:E.urls[3]})`, 1],
  ['拖曝光', `(E.editing('e0'),E.fx('e0',{exposure:30*k}))`, 10], ['曝光放開', `(E.cell(0,{fx:{exposure:30}}),E.editing(null))`, 1],
  ['改完馬上又放大', `k<.5?E.go({gap:12-8*k}):E.move({s:2.4+k-.5})`, 14], ['縮回來', `E.move({s:2.9-1.9*k,x:-155+200*k,y:-130+250*k})`, 14],
  ['融合', `E.go({fusion:60,gap:0})`, 1], ['關掉融合', `E.go({fusion:undefined})`, 1], ['轉 12 度', `E.move({r:12,x:110})`, 1], ['轉著放大', `E.move({s:1+k})`, 12], ['轉著改間距', `E.go({gap:10*k})`, 8]];
(async () => {
  let bad = 0; const say = (ok, t) => { if (!ok) bad++; console.log(`${ok ? '✓' : '✗'} ${t}`); };
  const b = await pw[process.env.ENGINE || 'chromium'].launch(process.env.CHANNEL ? { channel: process.env.CHANNEL } : {});
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: +(process.env.DPR || 4) })).newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(`${BASE}layout-tiled-qa.html`); await p.waitForTimeout(1500); await p.evaluate(() => import('/tests/native-parity/scene/layout-edit-qa.tsx')); await p.waitForTimeout(3000);
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  const grab = () => p.screenshot({ animations: 'allow' });
  /* 縮成每塊 20 點見方的平均色：只看內容對不對、有沒有空一塊，不管線條軟硬 */
  const blocks = png => p.evaluate(async u => { const i = new Image(); i.src = 'data:image/png;base64,' + u; await i.decode(); const c = document.createElement('canvas'); c.width = 20; c.height = 42; let s = document.createElement('canvas'); s.width = i.width; s.height = i.height; s.getContext('2d').drawImage(i, 0, 0); while (s.width > 80) { const n = document.createElement('canvas'); n.width = Math.ceil(s.width / 2); n.height = Math.ceil(s.height / 2); n.getContext('2d').drawImage(s, 0, 0, n.width, n.height); s = n; } const g = c.getContext('2d'); g.drawImage(s, 0, 0, 20, 42); return Array.from(g.getImageData(0, 0, 20, 42).data); }, png.toString('base64'));
  const worst = (a, c) => a.reduce((m, v, i) => Math.max(m, Math.abs(v - c[i])), 0);
  let at = 0;
  for (const [label, code, n] of STEPS) {
    at++; await p.evaluate(() => { window.__abaiFilmLog = []; });
    for (let i = 1; i <= n; i++) await p.evaluate(async ([code, k]) => { new Function('E', 'k', code)(window.__edit, k); await new Promise(f => requestAnimationFrame(f)); }, [code, i / n]);
    /* 最後一格之後連拍：從這一刻起內容就是對的，之後只會變清楚 */
    const film = []; for (let i = 0; i < 9; i++) { film.push(await blocks(await grab())); await p.waitForTimeout(30); }
    await p.waitForTimeout(1600); const png = await grab(), end = await blocks(png); if (SHOTS) fs.writeFileSync(path.join(SHOTS, `${at}.png`), png);
    /* 換照片：新照片還在解碼的那幾格是深色底（一直都這樣），從載入後開始算 */
    const far = film.slice(label.includes('換照片') ? 3 : 0).map(f => worst(f, end)), r = await p.evaluate(() => { const ev = window.__abaiFilmLog, cs = [...document.querySelectorAll('[data-layout-photo-clip] canvas')], on = c => c.style.display !== 'none' && c.style.visibility !== 'hidden' && c.width > 1;
      return { lay: ev.filter(e => e.ev === 'lay').length, big: ev.filter(e => e.ev === 'base' && e.px > 1e6).length, strip: ev.filter(e => e.ev === 'strip').length, swap: ev.filter(e => e.ev === 'swap' || e.ev === 'baseSwap').length, on: cs.filter(on).length, mp: cs.reduce((s, c) => s + (c.width > 1 ? c.width * c.height : 0), 0) / 1e6 }; });
    console.log(`  ${at} ${label}：清晰層重畫 ${r.lay} 次、底圖一口氣畫 ${r.big} 次、分條 ${r.strip} 條、換上 ${r.swap} 次；停好後顯示 ${r.on} 張、畫布共 ${r.mp.toFixed(1)}M 像素`);
    say(Math.max(...far) <= +(process.env.LIMIT || 8), `${label}：改完之後每一格都是新的內容（跟停好後最多差 ${Math.max(...far)} 階；逐格 ${far.join('、')}）`); say(r.on >= 1, `${label}：停好後有畫面`);
  }
  if (errs.length) { bad++; console.log(errs[0]); }
  await b.close(); console.log(bad ? `跨頁編輯：${bad} 項沒過` : '跨頁編輯：都過'); process.exit(bad ? 1 : 0);
})();
