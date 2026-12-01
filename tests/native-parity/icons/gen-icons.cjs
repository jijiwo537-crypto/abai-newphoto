/* 原生拼圖面板用的圖示：用 WebKit（跟 App 同一套）把網頁的圖示元件直接畫成 PNG，原生直接用這些圖 ——
   保證跟網頁一模一樣（路徑圖示、借來的圖形、去背圖、文字字形都照網頁畫）。
   每個圖示畫兩張：選中（白）與沒選中（#555）；3 倍解析度、透明背景、44×44 的框（跟網頁按鈕的高度一樣）。
   輸出：OUT/pat-<id>-on.png、pat-<id>-off.png、icons.json（順序） */
const pw = require('playwright');
const fs = require('fs'), path = require('path');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4321/';
const OUT = process.env.OUT || path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const b = await pw[process.env.BROWSER || 'webkit'].launch(); const p = await b.newPage({ deviceScaleFactor: 3 });
  await p.goto(BASE); await p.waitForTimeout(3000);
  const ids = await p.evaluate(async () => {
    const { renderIcons } = await import('/tests/native-parity/icons/render.tsx');
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;background:transparent;display:flex;flex-wrap:wrap;width:2000px';
    document.body.appendChild(host);
    const ids = renderIcons(host);
    await new Promise(r => setTimeout(r, 3500));   // 去背圖片類的圖示要等圖片載入
    await document.fonts.ready;
    return ids;
  });
  // 讓 React 背景、頁面其他內容不要入鏡
  await p.addStyleTag({ content: 'body{background:transparent!important} #root{visibility:hidden}' });
  for (const id of ids) for (const st of ['on', 'off']) {
    const el = await p.$(`[data-icon="pat-${id}-${st}"]`);
    if (el) await el.screenshot({ path: path.join(OUT, `pat-${id}-${st}.png`), omitBackground: true });
  }
  fs.writeFileSync(path.join(OUT, 'icons.json'), JSON.stringify({ pattern: ids }));
  console.log(`圖示 ${ids.length * 2} 張 → ${OUT}`);
  await b.close();
})();
