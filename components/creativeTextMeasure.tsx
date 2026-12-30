/* 從 components/CollageTool.tsx 原封搬出的頂層純邏輯（R32 第三步，工具自動挑選：沒有畫面、沒有 React），原文一字不改 */
import { layoutText, inkExtent, textEffectPad } from '../utils/textDeco';
import { DEFAULT_FONT, fontStack, primeCanvasFont } from '../utils/fonts';
import { hasEmoji } from '../utils/stableText';
import { lutIds } from '../utils/creativeLogic';
export let lutIdNext = 1;
export const lutObjectId = (lut: unknown) => { if (!lut || typeof lut !== 'object') return 0; let n = lutIds.get(lut as object); if (!n) { n = lutIdNext++; lutIds.set(lut as object, n); } return n; };

/** 一般文字「剛好包住它」的框（未經四邊擠壓的自然尺寸）。跟繪製端同一套
    字型、粗細、字距與描邊；字型還沒載好時回傳 null（載好再量一次）。 */
export let plainTextMeasure: CanvasRenderingContext2D | null = null;
export const plainTextBox = (o: any, force = false): { w: number; h: number } | null => {
  if (typeof document === 'undefined') return null;
  const fam = o.fontFamily || DEFAULT_FONT, size = o.size || 40;
  const font = `${o.italic ? 'italic ' : ''}${o.bold ? 800 : 400} ${size}px ${fontStack(fam)}`;
  if (!force && (document as any).fonts?.check && !(document as any).fonts.check(font, o.text || ' ')) return null;   // 用這段字本身問（中文字體拆成很多小份）
  // 量字用的畫布重複使用（捏合時每一格都會量一次）
  const g = plainTextMeasure || (plainTextMeasure = document.createElement('canvas').getContext('2d'));
  if (!g) return null;
  g.setTransform(1, 0, 0, 1, 0, 0);
  const spacing = o.letterSpacing || 0;
  g.font = font; primeCanvasFont(g.font); (g as any).letterSpacing = `${spacing}px`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const m = g.measureText(o.text || ' ');
  const pad = Math.max(8, size * .12), stroke = (o.strokeWidth || 0) * size / 40;
  // 多行或直排：框照段落排版的大小（跟繪製同一支 layoutText）
  const ep = textEffectPad(o, size);
  if ((o.text || '').includes('\n') || o.vertical) {
    const L = layoutText(g, o, o.text || ' ', size, size * (o.lineHeight ?? 1.12), spacing);
    return { w: Math.max(12, L.w + (pad + stroke) * 2 + ep.w * 2), h: Math.max(12, (L.vertical ? L.h : L.h + size * .25) + (pad + stroke) * 2 + ep.h) };
  }
  // 表情符號 iPhone 量得偏小（見 utils/stableText 的 emojiSafeInk），框至少撐到它真正的高度
  // 實際像素量到的墨水（Safari 量字有些字體差很多）：框至少包住它；繪製時墨水會置中在框裡
  const ink = inkExtent(g, o.text || ' ');
  const half = Math.max(m.actualBoundingBoxAscent || size * .6, m.actualBoundingBoxDescent || size * .4, hasEmoji(o.text || '') ? size * .62 : 0,
    ink ? (ink[3] - ink[2]) / 2 : 0);
  return {
    w: Math.max(12, m.width - spacing + (pad + stroke) * 2 + ep.w * 2, ink ? ink[1] - ink[0] + (pad + stroke) * 2 + ep.w * 2 : 0),
    h: Math.max(12, half * 2 + (pad + stroke) * 2 + ep.h),
  };
};
