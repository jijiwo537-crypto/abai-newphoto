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
        pages.push({ w: c.width, h: c.height, hash, nonFlat, png: c.toDataURL('image/png') });
      }
      return { pages };
    }).catch(e => ({ error: String(e) }));
    /* 剛開啟就匯出，第一次就要對（使用者也是這樣用）。以前不同會重新載入再比一次，把「字型還沒到就量字」的問題蓋掉了 */
    const r = await shoot();
    if (r.error) { failed++; console.log(`✗ ${name}：${r.error}`); await p.close(); continue; }
    r.pages.forEach((pg, i) => {
      const key = `${engine}:${name}#${i + 1}`, val = `${pg.w}x${pg.h}:${pg.hash}`, want = golden[key];
      if (update) golden[key] = val;
      const ok = pg.nonFlat > 0 && (update || want === val);
      /* 不一樣時把那張圖留下來（12/26：曾經偶發一次，之後 67 次都一樣，當時沒有圖可以查） */
      if (!ok) { failed++; const dir = path.join(__dirname, '../../../.qa-tmp'); fs.mkdirSync(dir, { recursive: true }); const f = path.join(dir, `${name}-${i + 1}-${Date.now()}.png`); fs.writeFileSync(f, Buffer.from(pg.png.split(',')[1], 'base64')); console.log(`  不一樣的那張：${f}`); }
      console.log(`${ok ? '✓' : '✗'} ${name} 第 ${i + 1} 頁：${pg.w}x${pg.h}，有畫東西 ${pg.nonFlat}${update ? '，已寫入標準答案' : !want ? '，✗ 還沒有標準答案' : want === val ? '，跟標準答案相同' : '，✗ 跟標準答案不同 ' + pg.hash.slice(0, 10)}`);
    });
    if (errs.length) console.log('  頁面錯誤：' + errs.slice(0, 2).join(' / '));
    await p.close();
  }
  if (update) fs.writeFileSync(GOLDEN, JSON.stringify(golden, null, 1) + '\n');
  console.log(failed ? `✗ 簡易拼圖標準答案：${failed} 頁不一致` : '簡易拼圖標準答案：全部相同');
  await b.close(); process.exit(failed ? 1 : 0);
})();
