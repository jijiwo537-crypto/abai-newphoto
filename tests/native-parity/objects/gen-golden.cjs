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
    const specs = [];
    const W = 360, H = 240;
    const text = (extra = {}) => ({ id: 'tx', type: 'text', text: '拼圖 ABAI', color: '#ffffff', size: 44, fontFamily: F.DEFAULT_FONT, bold: false, italic: false,
      letterSpacing: 0, strokeWidth: 0, strokeColor: '#000000', glow: 0, glowColor: '#ffffff', x: 40, y: 80, w: 280, h: 70, rot: 0, ...extra });
    const sym = (t, extra = {}) => ({ id: 'sy', type: 'text', text: t, sym: t, color: '#ffffff', size: 40, fontFamily: F.SYMBOL_FONT, bold: false, italic: false,
      letterSpacing: 0, strokeWidth: 0, strokeColor: '#000000', glow: 0, glowColor: '#ffffff', x: 30, y: 70, w: 300, h: 100, rot: 0, ...extra });
    const shape = (it, extra = {}) => {
      const w = 140, h = it.ratio ? Math.max(4, Math.round(w * it.ratio)) : w;
      return { id: 'sh', type: 'shape', kind: it.kind, hole: it.hole, filled: it.filled, shapeItemId: it.id, lineBase: Math.max(w, h), textureBaseW: w, textureBaseH: h,
        lineW: 6, dash: 0, color: '#ffd60a', glow: 0, glowColor: '#ffd60a', x: W / 2 - w / 2, y: H / 2 - h / 2, w, h, rot: it.rot || 0, ...extra };
    };
    const add = (id, objs, t, anim) => specs.push({ id, spec: { W, H, s: 1, objs, ...(t !== undefined ? { t } : {}), ...(anim ? { anim } : {}) } });
    // 文字：各種屬性
    const TV = { plain: {}, bold: { bold: true }, italic: { italic: true }, stroke: { strokeWidth: 2, strokeColor: '#ff2d55' }, glow: { glow: 12, glowColor: '#5ac8fa' },
      spacing: { letterSpacing: 8 }, rotate: { rot: 18 }, inter: { fontFamily: 'Inter' }, color: { color: '#34c759' },
      multiline: { text: '第一行\n第二行長一點', textAlign: 'left', h: 110, y: 60 }, right: { text: 'A\n右對齊', textAlign: 'right', h: 110, y: 60 },
      vertical: { text: '直排文字', vertical: true, x: 150, y: 20, w: 60, h: 200 }, underline: { underline: true }, shadow: { shadowAmt: 60 },
      bg: { bgOn: true, bgColor: '#ff9500', bgAlpha: 80 }, gradient: { color2: '#ff375f' }, depth: { depth: 40, depthColor: '#5856d6' },
      stroke2: { strokeWidth: 2, stroke2Width: 3, stroke2Color: '#ffcc00' }, deco: { deco: 'lines' } };
    for (const [k, v] of Object.entries(TV)) add(`text|${k}`, [text(v)]);
    // 符號：每一個
    SY.SYMBOLS.forEach((t, i) => add(`sym|${i}`, [sym(t)]));
    // 圖形：面板上每一個（實心、外框、邊框、星芒、線、網格、遮罩、拼圖、對話框、樂譜、花式）
    const items = [];
    for (const [label, list] of G.shapePickerSections()) for (const it of list) items.push([label, it]);
    items.forEach(([label, it], i) => add(`shape|${label}|${it.kind}|${i}`, [shape(it)]));
    // 動畫：文字、符號、各類圖形，每種進場／常駐取時間點
    const targets = [['text', text()], ['sym', sym(SY.SYMBOLS[1])], ...items.filter((x, i) => i % 6 === 0).map(([l, it]) => [`shape:${it.kind}`, shape(it)])];
    for (const [name, o] of targets) {
      const { kinds, idleKinds } = C.motionKindLists(C.motionTargetCtxOf(o));
      for (const k of kinds) { if (k.id === 'none') continue; const mo = C.startMotion(o, { in: k.id, idle: 'none' });
        for (const q of [0.15, 0.5, 1]) add(`in|${name}|${k.id}|${q}`, [{ ...o, mo }], mo.delay + q * (mo.dur || 1) * (/^fx-/.test(k.id) ? 2.8 : 1)); }
      for (const k of idleKinds) { if (k.id === 'none') continue; const mo = C.startMotion(o, { in: 'none', idle: k.id });
        for (const tt of [1.3, 2.7]) add(`idle|${name}|${k.id}|${tt}`, [{ ...o, mo }], tt); }
    }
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
