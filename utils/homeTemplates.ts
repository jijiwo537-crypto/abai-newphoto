import type { CanvasRatio } from './collageGeometry';
import { TEMPLATE_MAP } from './layoutTemplates';

export type CollageTemplate = {
  kind: 'collage';
  id: string;
  ratio: CanvasRatio;
  count: number;
  layout: number;
};

export type EditTemplate = { kind: 'edit'; id: string; ratio: CanvasRatio; count: 1; adjustments: { contrast?: number; temp?: number; sat?: number; vib?: number } };
export type MultiPageTemplate = { kind: 'pages'; id: string; ratio: '3:4' | '1:1'; count: number };
export type HomeTemplate = CollageTemplate | EditTemplate | MultiPageTemplate;

/** 編號是手機上收藏與預覽圖的鑰匙：版型換了就換新編號，不要拿舊編號改成別的樣子。
    規則（阿白 12/22）：不放 16:9／9:16；拼圖最多 3 張；多頁至少 5 頁。
    單數在左欄、雙數在右欄，兩欄封面的總高度相等（底部才會對齊，見 homeTemplates 測試）。 */
export const HOME_TEMPLATES: readonly HomeTemplate[] = [
  { kind: 'collage', id: 'slow-morning', ratio: '4:3', count: 2, layout: 1 },
  { kind: 'edit', id: 'edit-contrast', ratio: '3:4', count: 1, adjustments: { sat: -100, contrast: 17 } },
  { kind: 'pages', id: 'sequence-five', ratio: '1:1', count: 5 },
  { kind: 'collage', id: 'golden-hour', ratio: '4:3', count: 2, layout: 0 },
  { kind: 'collage', id: 'grid-03-01', ratio: '4:5', count: 3, layout: 1 },
  { kind: 'pages', id: 'sequence-six', ratio: '3:4', count: 6 },
  { kind: 'edit', id: 'edit-warm', ratio: '1:1', count: 1, adjustments: { temp: 24, contrast: -12, vib: -16 } },
  { kind: 'collage', id: 'quiet-light', ratio: '1:1', count: 2, layout: 2 },
  { kind: 'collage', id: 'blue-hour', ratio: '3:4', count: 3, layout: 3 },
  { kind: 'edit', id: 'edit-muted', ratio: '3:4', count: 1, adjustments: { temp: 7, contrast: -24, sat: -38 } },
  { kind: 'collage', id: 'grid-02-01', ratio: '1:1', count: 2, layout: 1 },
  { kind: 'collage', id: 'grid-03-02', ratio: '4:3', count: 3, layout: 2 },
  { kind: 'edit', id: 'edit-cool', ratio: '4:5', count: 1, adjustments: { temp: -26, contrast: 11, sat: -18 } },
  { kind: 'collage', id: 'on-the-road', ratio: '3:4', count: 3, layout: 0 },
  { kind: 'pages', id: 'sequence-eight', ratio: '3:4', count: 8 },
  { kind: 'pages', id: 'sequence-seven', ratio: '1:1', count: 7 },
  { kind: 'collage', id: 'grid-02-03', ratio: '4:5', count: 2, layout: 3 },
  { kind: 'edit', id: 'edit-vivid', ratio: '4:5', count: 1, adjustments: { temp: -6, contrast: 23, vib: 33 } },
  { kind: 'edit', id: 'edit-soft-mono', ratio: '4:3', count: 1, adjustments: { sat: -100, contrast: -24 } },
  { kind: 'collage', id: 'grid-03-04', ratio: '4:3', count: 3, layout: 4 },
  { kind: 'collage', id: 'grid-03-00', ratio: '1:1', count: 3, layout: 0 },
  { kind: 'collage', id: 'afterglow', ratio: '3:4', count: 3, layout: 5 },
  { kind: 'collage', id: 'grid-02-00', ratio: '4:5', count: 2, layout: 0 },
  { kind: 'collage', id: 'grid-03-05', ratio: '1:1', count: 3, layout: 5 },
];

export const homeTemplateRects = (template: CollageTemplate) => TEMPLATE_MAP[template.count][template.layout].rects;
