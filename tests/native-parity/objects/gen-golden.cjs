/* 創意拼圖物件的標準答案：Playwright WebKit（跟 iOS App 同一套 WebKit＋CoreText）跑 scene.ts。
   清單全部從 App 本身拿：符號（SYMBOLS）、圖形（shapePickerSections，面板上的每一個）、
   每個物件在動畫面板上的進場／常駐種類（motionKindLists＋motionTargetCtxOf）與預設值（startMotion）。
   每種動畫取幾個時間點：進場開頭／中段／結尾，常駐兩個時刻。輸出 OUT：cases.json（含完整場景規格）、o-<n>.bin */
const pw = require('playwright'), webkit = pw[process.env.BROWSER || 'webkit'];
const fs = require('fs'), path = require('path');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4321/';
const OUT = process.env.OUT || path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const b = await webkit.launch(); const p = await b.newPage({ deviceScaleFactor: 1 }); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(BASE); await p.waitForTimeout(3000);
  const res = await p.evaluate(async () => {
    const S = await import('/tests/native-parity/objects/scene.ts');
    const F = await import('/utils/fonts.ts'), SY = await import('/utils/symbols.ts');
    const G = await import('/components/GridLayoutTool.tsx'), C = await import('/components/CollageTool.tsx');
    await F.ensureFont(F.DEFAULT_FONT);
    for (const f of [`400 40px "${F.DEFAULT_FONT}"`, `800 40px "${F.DEFAULT_FONT}"`, `italic 400 40px "${F.DEFAULT_FONT}"`, '400 40px "Inter"', '800 40px "Inter"'])
      await document.fonts.load(f, '中文 Ag');
    // 每個字所在的字型分包都先下載（同文字比對的說明）
    const all = ['拼圖 ABAI', '第一行', '第二行長一點', 'A', '右對齊', '直排文字', ...SY.SYMBOLS].join('');
    for (const fam of [F.DEFAULT_FONT, 'Inter', F.SYMBOL_FONT]) for (const w of [400, 800]) for (const it of ['', 'italic ']) await document.fonts.load(`${it}${w} 44px "${fam}"`, all).catch(() => {});
    await document.fonts.ready;
    const Cs = await import('/tests/native-parity/objects/cases.ts');
    const specs = Cs.objectSpecs(F, SY, G, C);
    window.__specs = specs;
    return { n: specs.length, nav: { userAgent: navigator.userAgent, platform: navigator.platform, maxTouchPoints: navigator.maxTouchPoints }, defaultFont: F.DEFAULT_FONT, defaultSrc: F.fontSource(F.DEFAULT_FONT) };
  });
  // 像素分批拿（一次全部回傳會超過 Playwright 的訊息上限）
  const cases = [];
  for (let k = 0; k < res.n; k += 20) {
    const part = await p.evaluate(async ([k]) => {
      const S = await import('/tests/native-parity/objects/scene.ts');
      const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768)); return btoa(s); };
      return window.__specs.slice(k, k + 20).map(c => {
        try { const cv = S.paintObjectScene(c.spec, document.createElement('canvas')); return { ...c, px: b64(new Uint8Array(cv.getContext('2d').getImageData(0, 0, c.spec.W, c.spec.H).data.buffer)) }; }
        catch (e) { return { ...c, px: null, err: String(e && e.message || e) }; }
      });
    }, [k]);
    cases.push(...part);
  }
  res.cases = cases;
  let n = 0;
  res.cases.forEach((c, i) => { if (c.px) { fs.writeFileSync(path.join(OUT, `o-${i}.bin`), Buffer.from(c.px, 'base64')); n++; } });
  fs.writeFileSync(path.join(OUT, 'cases.json'), JSON.stringify({ nav: res.nav, fonts: { [res.defaultFont]: res.defaultSrc },
    cases: res.cases.map((c, i) => ({ i, id: c.id, spec: c.spec, err: c.err })) }));
  const bad = res.cases.filter(c => c.err);
  console.log(`創意拼圖物件標準答案 ${n}/${res.cases.length} 組 → ${OUT}`);
  if (bad.length) console.log('網頁本身畫失敗：', bad.slice(0, 10).map(c => `${c.id}: ${c.err}`).join('\n'));
  if (errs.length) console.log('頁面錯誤：', errs.slice(0, 3).join(' | '));
  await b.close();
})();
