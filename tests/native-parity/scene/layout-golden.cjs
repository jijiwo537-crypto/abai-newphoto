/* R32 簡易拼圖標準答案（網頁端）：掛上真正的 GridLayoutTool（layout-tiled-qa.html：兩頁 9:16、多格照片含無縫、文字、星形發光、波浪線、紋理底），
   用存檔那條路（__abaiLayoutExportProbe，只出靜態圖）匯出每一頁，解碼後的像素指紋要跟 golden.json 一模一樣。
   ?float 另加一張浮動照片。拆檔／重構前後必須一模一樣；刻意改畫面才 UPDATE_GOLDEN=1。
   用法：開發伺服器 4321 開著，CHANNEL=chrome node tests/native-parity/scene/layout-golden.cjs */
const pw = require('playwright'), fs = require('fs'), path = require('path');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4321/';
const GOLDEN = path.join(__dirname, 'golden.json');
const golden = fs.existsSync(GOLDEN) ? JSON.parse(fs.readFileSync(GOLDEN, 'utf8')) : {};
const update = !!process.env.UPDATE_GOLDEN, engine = `chromium${process.env.CHANNEL ? '/' + process.env.CHANNEL : ''}`;
const VARIANTS = { 'layout-two-pages': '', 'layout-floating-photo': '?float' };
(async () => {
  const b = await pw.chromium.launch({ ...(process.env.CHANNEL ? { channel: process.env.CHANNEL } : {}), args: ['--disable-accelerated-2d-canvas', '--disable-gpu'] });
  let failed = 0;
  for (const [name, q] of Object.entries(VARIANTS)) {
    const p = await b.newPage({ viewport: { width: 430, height: 900 } }); const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.goto(`${BASE}layout-tiled-qa.html${q}`);
    await p.waitForFunction(() => window.__abaiLayoutExportProbe, null, { timeout: 60000 }).catch(() => {});
    await p.waitForTimeout(4000);
    const shoot = () => p.evaluate(async () => {
      const A = await window.__abaiLayoutExportProbe({ silent: true, stillOnly: true });
      if (!A) return { error: '匯出沒有回傳' };
      const pages = [];
      for (const url of A.urls) {
        const im = new Image(); im.src = url; await im.decode();
        const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
        const g = c.getContext('2d'); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data;
        let nonFlat = 0; for (let i = 4; i < d.length; i += 4) if (d[i] !== d[0] || d[i + 1] !== d[1] || d[i + 2] !== d[2]) nonFlat++;
        const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', d))).map(x => x.toString(16).padStart(2, '0')).join('');
        pages.push({ w: c.width, h: c.height, hash, nonFlat });
      }
      return { pages };
    }).catch(e => ({ error: String(e) }));
    let r = await shoot();
    /* 偶爾第一次匯出時某頁還沒畫完（時序）：不一致就同一頁再匯出一次，兩次都不同才算失敗；重試一律印出來 */
    const same = rr => !rr.error && rr.pages.every((pg, i) => golden[`${engine}:${name}#${i + 1}`] === `${pg.w}x${pg.h}:${pg.hash}`);
    if (!update && !same(r)) { /* 剛啟動的開發伺服器第一次載入時字型／模組還在準備：整頁重新載入再匯出 */ await p.reload(); await p.waitForFunction(() => window.__abaiLayoutExportProbe, null, { timeout: 60000 }).catch(() => {}); await p.waitForTimeout(5000); const r2 = await shoot(); console.log(`  ⚠ ${name} 第一次跟標準答案不同，整頁重新載入再匯出：${same(r2) ? '第二次相同（時序，不算失敗）' : '第二次仍不同'}`); r = r2; }
    if (r.error) { failed++; console.log(`✗ ${name}：${r.error}`); await p.close(); continue; }
    r.pages.forEach((pg, i) => {
      const key = `${engine}:${name}#${i + 1}`, val = `${pg.w}x${pg.h}:${pg.hash}`, want = golden[key];
      if (update) golden[key] = val;
      const ok = pg.nonFlat > 0 && (update || want === val);
      if (!ok) failed++;
      console.log(`${ok ? '✓' : '✗'} ${name} 第 ${i + 1} 頁：${pg.w}x${pg.h}，有畫東西 ${pg.nonFlat}${update ? '，已寫入標準答案' : !want ? '，✗ 還沒有標準答案' : want === val ? '，跟標準答案相同' : '，✗ 跟標準答案不同 ' + pg.hash.slice(0, 10)}`);
    });
    if (errs.length) console.log('  頁面錯誤：' + errs.slice(0, 2).join(' / '));
    await p.close();
  }
  if (update) fs.writeFileSync(GOLDEN, JSON.stringify(golden, null, 1) + '\n');
  console.log(failed ? `✗ 簡易拼圖標準答案：${failed} 頁不一致` : '簡易拼圖標準答案：全部相同');
  await b.close(); process.exit(failed ? 1 : 0);
})();
