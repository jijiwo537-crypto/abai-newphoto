/* 文字／符號的比對場景：同一份程式在兩邊跑 ——
   網頁：Playwright WebKit（跟 iOS App 一樣的 WebKit＋CoreText）直接執行；
   原生：打包後在共用核心（JavaScriptCore）執行，畫布指令經 canvas-shim 到原生 ABAICanvas2D（CoreGraphics＋CoreText）。
   場景直接呼叫 App 本身的文字／符號模組（stableText、symbolGeometry、textDeco），不另寫一份。 */
import { SYMBOLS } from '../../../utils/symbols';
import { rasterizeSymbolSticker, measureSymbolStickerInk, symbolStickerFontPx } from '../../../utils/symbolGeometry';
import { drawStableText, drawGlowText } from '../../../utils/stableText';
import { layoutText, drawTextRuns } from '../../../utils/textDeco';
import { fontStack, SYMBOL_FONT } from '../../../utils/fonts';

export type Scene = { id: string; W: number; H: number };
const T = ['ABAI 拼圖 Ag', '你好，世界！', 'Hello world', '安安 ♡ 123', 'Ég ýá Ñ ß 😀'];
const FAM = ['Inter', 'Anton', 'Playfair Display', 'PingFang TC', 'sans-serif'];

export const scenes = (): Scene[] => {
  const out: Scene[] = [];
  FAM.forEach((f, i) => [400, 800].forEach(w => [false, true].forEach(it => out.push({ id: `text|${i}|${w}|${it ? 1 : 0}`, W: 420, H: 120 }))));
  ['left', 'center', 'right'].forEach(a => ['top', 'middle', 'alphabetic', 'bottom'].forEach(b => out.push({ id: `align|${a}|${b}`, W: 300, H: 100 })));
  [0, 4, 12].forEach(sp => out.push({ id: `spacing|${sp}`, W: 460, H: 100 }));
  out.push({ id: 'stroke', W: 420, H: 120 }, { id: 'shadow', W: 420, H: 140 }, { id: 'gradient', W: 420, H: 120 }, { id: 'stable', W: 420, H: 120 },
    { id: 'glow', W: 420, H: 140 }, { id: 'rotate', W: 300, H: 300 }, { id: 'layout', W: 420, H: 260 });
  SYMBOLS.forEach((_, i) => out.push({ id: `sym|${i}`, W: 420, H: 160 }));
  return out;
};

export const paintScene = (id: string, W: number, H: number, cv: HTMLCanvasElement) => {
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#20242a'; g.fillRect(0, 0, W, H);
  const p = id.split('|');
  g.fillStyle = '#ffffff'; g.textBaseline = 'middle'; g.textAlign = 'center';
  switch (p[0]) {
    case 'text': {
      const f = FAM[+p[1]];
      g.font = `${p[3] === '1' ? 'italic ' : ''}${p[2]} 44px ${fontStack(f)}`;
      g.fillText(T[+p[1] % T.length], W / 2, H / 2); break;
    }
    case 'align': {
      g.textAlign = p[1] as CanvasTextAlign; g.textBaseline = p[2] as CanvasTextBaseline;
      g.font = `400 36px ${fontStack('Inter')}`; g.fillText('Ag 中', W / 2, H / 2);
      g.fillStyle = '#ff3b30'; g.fillRect(W / 2 - 1, 0, 2, H); g.fillRect(0, H / 2 - 1, W, 2); break;
    }
    case 'spacing': (g as any).letterSpacing = `${p[1]}px`; g.font = `800 40px ${fontStack('Inter')}`; g.fillText('SPACING 字距', W / 2, H / 2); break;
    case 'stroke':
      g.font = `800 56px ${fontStack('Inter')}`; g.lineJoin = 'round'; g.lineWidth = 8; g.strokeStyle = '#ff2d55';
      g.strokeText('Stroke 描邊', W / 2, H / 2); g.fillText('Stroke 描邊', W / 2, H / 2); break;
    case 'shadow':
      g.font = `800 56px ${fontStack('Inter')}`; g.shadowColor = 'rgba(255,200,0,.9)'; g.shadowBlur = 18; g.shadowOffsetX = 6; g.shadowOffsetY = 8;
      g.fillText('Shadow 陰影', W / 2, H / 2); break;
    case 'gradient': {
      const gr = g.createLinearGradient(0, H / 2 - 30, 0, H / 2 + 30); gr.addColorStop(0, '#ffd60a'); gr.addColorStop(1, '#ff375f');
      g.fillStyle = gr; g.font = `800 60px ${fontStack('Anton')}`; g.fillText('GRADIENT 漸層', W / 2, H / 2); break;
    }
    case 'stable': g.font = `400 48px ${fontStack('Playfair Display')}`; if (!drawStableText(g, 'fill', 'Stable 文字', W / 2, H / 2)) g.fillText('Stable 文字', W / 2, H / 2); break;
    case 'glow': g.font = `800 52px ${fontStack('Inter')}`; drawGlowText(g, 'Glow 發光', W / 2, H / 2, [4, 12, 24], '#5ac8fa', true); g.fillText('Glow 發光', W / 2, H / 2); break;
    case 'rotate':
      g.translate(W / 2, H / 2); g.rotate(0.6); g.scale(1.3, 0.8); g.font = `800 40px ${fontStack('Inter')}`; g.fillText('Rotate 旋轉', 0, 0); break;
    case 'layout': {
      const o: any = { textAlign: 'left', vertical: false, underline: true };
      g.font = `400 34px ${fontStack('Inter')}`;
      const L = layoutText(g, o, '第一行 First line\n第二行比較長 second\n三', 34, 40, 0);
      g.translate(W / 2, H / 2); drawTextRuns(g, L, false); break;
    }
    case 'sym': {
      const text = SYMBOLS[+p[1]], size = 40;
      const ink = measureSymbolStickerInk(text, SYMBOL_FONT), px = symbolStickerFontPx(text), k = size / px;
      const st = rasterizeSymbolSticker(text, SYMBOL_FONT, 'fill', '#ffffff', 0);
      if (st) {
        g.translate(W / 2 - ink.cx * size, H / 2 - ink.cy * size);
        g.drawImage(st.canvas, st.x * k, st.y * k, st.w * k, st.h * k);
      }
      break;
    }
  }
  return cv;
};

/** 字型數據：兩邊各量一次、直接對照（基準線、上下緣差多少一看就知道） */
export const metrics = () => {
  const cv = document.createElement('canvas'); cv.width = 8; cv.height = 8;
  const g = cv.getContext('2d')!;
  const out: any[] = [];
  for (const f of FAM) for (const w of [400, 800]) {
    g.font = `${w} 44px ${fontStack(f)}`;
    const r: any = { font: `${f} ${w}` };
    for (const b of ['top', 'middle', 'alphabetic', 'bottom', 'hanging', 'ideographic']) {
      g.textBaseline = b as CanvasTextBaseline;
      const m = g.measureText('Ag中');
      r[b] = [m.actualBoundingBoxAscent, m.actualBoundingBoxDescent, (m as any).fontBoundingBoxAscent, (m as any).fontBoundingBoxDescent].map(v => Math.round(v * 100) / 100);
    }
    g.textBaseline = 'alphabetic';
    r.width = Math.round(g.measureText('Ag中').width * 100) / 100;
    out.push(r);
  }
  // 中文字當備用字型時的上下緣（主字型不同、同一個字）：看 WebKit 怎麼擺備用字型的字
  for (const f of ['Inter', 'Anton', 'Playfair Display', 'Noto Sans TC', 'PingFang TC']) for (const w of [400, 800]) {
    g.font = `${w} 44px ${fontStack(f)}`; g.textBaseline = 'alphabetic';
    const m1 = g.measureText('你'), m2 = g.measureText('Ag你');
    out.push({ font: `備用 ${f} ${w}`, width: Math.round(m2.width * 100) / 100, alphabetic: [m1.actualBoundingBoxAscent, m1.actualBoundingBoxDescent, m1.width, m2.actualBoundingBoxAscent].map(v => Math.round(v * 100) / 100) });
  }
  // 陰影模糊的換算：透明底上畫一個帶陰影的方塊，從方塊右邊往外每 3px 讀一次透明度（各種 shadowBlur）
  for (const blur of [4, 10, 18, 30]) {
    const c2 = document.createElement('canvas'); c2.width = 200; c2.height = 100;
    const g2 = c2.getContext('2d')!; g2.shadowColor = 'rgba(0,0,0,1)'; g2.shadowBlur = blur; g2.fillStyle = '#000'; g2.fillRect(20, 20, 60, 60);
    const row = g2.getImageData(80, 50, 60, 1).data, prof: number[] = [];
    for (let x = 0; x < 60; x += 3) prof.push(row[x * 4 + 3]);
    out.push({ font: `陰影 blur ${blur}`, width: 0, alphabetic: prof });
  }
  // 字的覆蓋量（透明底、白字、小數位置）：比對 CoreGraphics 畫字選項用
  for (const [f, t] of [['Inter', 'Ag你★彡'], ['PingFang TC', '˚₊‧꒰ა ☆ ໒꒱ ‧₊˚'], ['Playfair Display', 'Hello']]) {
    const c3 = document.createElement('canvas'); c3.width = 300; c3.height = 80;
    const g3 = c3.getContext('2d')!; g3.font = `400 40px ${fontStack(f)}`; g3.fillStyle = '#fff'; g3.fillText(t, 10.3, 55.4);
    const d = g3.getImageData(0, 0, 300, 80).data; let sum = 0, edge = 0;
    for (let i = 3; i < d.length; i += 4) { sum += d[i]; if (d[i] > 0 && d[i] < 255) edge++; }
    out.push({ font: `覆蓋 ${f}`, width: 0, alphabetic: [sum, edge] });
  }
  // 每組文字的字寬（含斜體）：找出整行字差在哪（字距調整、空白寬、連字）
  for (const [fi, f] of FAM.entries()) for (const w of [400, 800]) for (const it of ['', 'italic ']) {
    g.font = `${it}${w} 44px ${fontStack(f)}`; g.textBaseline = 'alphabetic';
    const t = T[fi % T.length], words = t.split(' ');
    out.push({ font: `字寬 ${f} ${w}${it ? ' 斜' : ''}`, width: Math.round(g.measureText(t).width * 100) / 100, alphabetic: [...words.map(x => g.measureText(x).width), g.measureText(' ').width].map(v => Math.round(v * 100) / 100) });
  }
  // 符號逐字寬度：每個符號拆成一個一個字（含疊加記號），兩邊各量 —— 寬度不同的字＝兩邊用了不同的備用字型
  {
    g.font = `400 40px ${SYMBOL_FONT}`; g.textBaseline = 'alphabetic';
    const Seg = (Intl as any).Segmenter;
    const split = (t: string): string[] => Seg ? Array.from(new Seg(undefined, { granularity: 'grapheme' }).segment(t), (x: any) => x.segment) : Array.from(t);
    SYMBOLS.forEach((t, i) => {
      const parts = split(t);
      out.push({ font: `符號字寬 ${i}`, width: Math.round(g.measureText(t).width * 100) / 100, chars: parts, alphabetic: parts.map(c => Math.round(g.measureText(c).width * 100) / 100) });
    });
  }
  // 泛用字體名稱跟候選字體：兩邊都量，找出 WebKit 的 sans-serif／serif 實際用哪個字型
  for (const f of ['sans-serif', 'serif', 'system-ui', '-apple-system', 'Helvetica', 'Helvetica Neue', 'Arial', 'Times', 'Hiragino Sans', 'Hiragino Kaku Gothic ProN', 'PingFang TC', 'PingFang SC', 'Apple SD Gothic Neo', 'Lucida Grande', 'Geneva', 'Verdana', 'Noto Sans TC']) {
    g.font = `400 44px ${/^[a-z-]+$/.test(f) ? f : `"${f}"`}`;
    const m = g.measureText('Hamburgefonstiv 123');
    out.push({ font: `探測 ${f}`, width: Math.round(m.width * 100) / 100, alphabetic: [(m as any).fontBoundingBoxAscent, (m as any).fontBoundingBoxDescent] });
  }
  return JSON.stringify(out);
};
