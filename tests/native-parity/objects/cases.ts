/* 創意拼圖物件比對的案例清單（Mac 參考圖 gen-golden.cjs 與手機實機比對 nativeObjectParityQA 共用同一份）。
   清單全部從 App 本身拿：符號、面板上每個圖形、每個物件的進場／常駐動畫與預設值。
   模組由呼叫端傳入（網頁頁面裡動態載入的 fonts／symbols／GridLayoutTool／CollageTool）。 */
export function objectSpecs(F: any, SY: any, G: any, C: any) {
  const specs: { id: string; spec: any }[] = [];
  const W = 360, H = 240;
  const text = (extra: any = {}) => ({ id: 'tx', type: 'text', text: '拼圖 ABAI', color: '#ffffff', size: 44, fontFamily: F.DEFAULT_FONT, bold: false, italic: false,
    letterSpacing: 0, strokeWidth: 0, strokeColor: '#000000', glow: 0, glowColor: '#ffffff', x: 40, y: 80, w: 280, h: 70, rot: 0, ...extra });
  const sym = (t: string, extra: any = {}) => ({ id: 'sy', type: 'text', text: t, sym: t, color: '#ffffff', size: 40, fontFamily: F.SYMBOL_FONT, bold: false, italic: false,
    letterSpacing: 0, strokeWidth: 0, strokeColor: '#000000', glow: 0, glowColor: '#ffffff', x: 30, y: 70, w: 300, h: 100, rot: 0, ...extra });
  const shape = (it: any, extra: any = {}) => {
    const w = 140, h = it.ratio ? Math.max(4, Math.round(w * it.ratio)) : w;
    return { id: 'sh', type: 'shape', kind: it.kind, hole: it.hole, filled: it.filled, shapeItemId: it.id, lineBase: Math.max(w, h), textureBaseW: w, textureBaseH: h,
      lineW: 6, dash: 0, color: '#ffd60a', glow: 0, glowColor: '#ffd60a', x: W / 2 - w / 2, y: H / 2 - h / 2, w, h, rot: it.rot || 0, ...extra };
  };
  const add = (id: string, objs: any[], t?: number, anim?: any) => specs.push({ id, spec: { W, H, s: 1, objs, ...(t !== undefined ? { t } : {}), ...(anim ? { anim } : {}) } });
  // 文字：各種屬性
  const TV = { plain: {}, bold: { bold: true }, italic: { italic: true }, stroke: { strokeWidth: 2, strokeColor: '#ff2d55' }, glow: { glow: 12, glowColor: '#5ac8fa' },
    spacing: { letterSpacing: 8 }, rotate: { rot: 18 }, inter: { fontFamily: 'Inter' }, color: { color: '#34c759' },
    multiline: { text: '第一行\n第二行長一點', textAlign: 'left', h: 110, y: 60 }, right: { text: 'A\n右對齊', textAlign: 'right', h: 110, y: 60 },
    vertical: { text: '直排文字', vertical: true, x: 150, y: 20, w: 60, h: 200 }, underline: { underline: true }, shadow: { shadowAmt: 60 },
    bg: { bgOn: true, bgColor: '#ff9500', bgAlpha: 80 }, gradient: { color2: '#ff375f' }, depth: { depth: 40, depthColor: '#5856d6' },
    stroke2: { strokeWidth: 2, stroke2Width: 3, stroke2Color: '#ffcc00' }, deco: { deco: 'lines' } };
  for (const [k, v] of Object.entries(TV)) add(`text|${k}`, [text(v)]);
  // 符號：每一個
  SY.SYMBOLS.forEach((t: string, i: number) => add(`sym|${i}`, [sym(t)]));
  // 圖形：面板上每一個（實心、外框、邊框、星芒、線、網格、遮罩、拼圖、對話框、樂譜、花式）
  const items: [string, any][] = [];
  for (const [label, list] of G.shapePickerSections()) for (const it of list) items.push([label, it]);
  items.forEach(([label, it], i) => add(`shape|${label}|${it.kind}|${i}`, [shape(it)]));
  // 動畫：文字、符號、各類圖形，每種進場／常駐取時間點
  const targets: [string, any][] = [['text', text()], ['sym', sym(SY.SYMBOLS[1])], ...items.filter((_x, i) => i % 6 === 0).map(([_l, it]): [string, any] => [`shape:${it.kind}`, shape(it)])];
  for (const [name, o] of targets) {
    const { kinds, idleKinds } = C.motionKindLists(C.motionTargetCtxOf(o));
    for (const k of kinds) { if (k.id === 'none') continue; const mo = C.startMotion(o, { in: k.id, idle: 'none' });
      for (const q of [0.15, 0.5, 1]) add(`in|${name}|${k.id}|${q}`, [{ ...o, mo }], mo.delay + q * (mo.dur || 1) * (/^fx-/.test(k.id) ? 2.8 : 1)); }
    for (const k of idleKinds) { if (k.id === 'none') continue; const mo = C.startMotion(o, { in: 'none', idle: k.id });
      for (const tt of [1.3, 2.7]) add(`idle|${name}|${k.id}|${tt}`, [{ ...o, mo }], tt); }
  }
  return specs;
}
