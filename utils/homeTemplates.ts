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

/** IDs are stable on-device bookmark keys. The cover and editor share the layout catalog. */
export const HOME_TEMPLATES: readonly HomeTemplate[] = [
  { kind: 'collage', id: 'slow-morning', ratio: '4:3', count: 2, layout: 1 },
  { kind: 'edit', id: 'edit-contrast', ratio: '3:4', count: 1, adjustments: { sat: -100, contrast: 17 } },
  { kind: 'pages', id: 'sequence-two', ratio: '3:4', count: 2 },
  { kind: 'collage', id: 'blue-hour', ratio: '3:4', count: 3, layout: 3 },
  { kind: 'collage', id: 'afterglow', ratio: '9:16', count: 3, layout: 5 },
  { kind: 'collage', id: 'weekend', ratio: '1:1', count: 4, layout: 0 },
  { kind: 'collage', id: 'quiet-light', ratio: '1:1', count: 2, layout: 2 },
  { kind: 'edit', id: 'edit-warm', ratio: '1:1', count: 1, adjustments: { temp: 24, contrast: -12, vib: -16 } },
  { kind: 'pages', id: 'sequence-three', ratio: '1:1', count: 3 },
  { kind: 'collage', id: 'city-fragments', ratio: '4:5', count: 4, layout: 1 },
  { kind: 'collage', id: 'golden-hour', ratio: '4:3', count: 2, layout: 0 },
  { kind: 'collage', id: 'on-the-road', ratio: '3:4', count: 3, layout: 0 },

  { kind: 'collage', id: 'grid-02-03', ratio: '4:5', count: 2, layout: 3 },
  { kind: 'edit', id: 'edit-cool', ratio: '4:5', count: 1, adjustments: { temp: -26, contrast: 11, sat: -18 } },
  { kind: 'collage', id: 'grid-03-01', ratio: '4:5', count: 3, layout: 1 },
  { kind: 'collage', id: 'grid-03-02', ratio: '4:3', count: 3, layout: 2 },
  { kind: 'collage', id: 'grid-03-04', ratio: '16:9', count: 3, layout: 4 },
  { kind: 'pages', id: 'sequence-four', ratio: '3:4', count: 4 },
  { kind: 'collage', id: 'grid-04-02', ratio: '3:4', count: 4, layout: 2 },
  { kind: 'edit', id: 'edit-muted', ratio: '3:4', count: 1, adjustments: { temp: 7, contrast: -24, sat: -38 } },
  { kind: 'collage', id: 'grid-04-03', ratio: '4:5', count: 4, layout: 3 },
  { kind: 'collage', id: 'grid-04-04', ratio: '1:1', count: 4, layout: 4 },
  { kind: 'edit', id: 'edit-vivid', ratio: '9:16', count: 1, adjustments: { temp: -6, contrast: 23, vib: 33 } },
  { kind: 'collage', id: 'grid-05-00', ratio: '4:5', count: 5, layout: 0 },
  { kind: 'pages', id: 'sequence-five', ratio: '1:1', count: 5 },
  { kind: 'collage', id: 'grid-05-02', ratio: '3:4', count: 5, layout: 2 },
  { kind: 'collage', id: 'grid-05-04', ratio: '9:16', count: 5, layout: 4 },
  { kind: 'collage', id: 'grid-06-00', ratio: '4:3', count: 6, layout: 0 },
  { kind: 'edit', id: 'edit-soft-mono', ratio: '4:3', count: 1, adjustments: { sat: -100, contrast: -24 } },
  { kind: 'collage', id: 'grid-06-01', ratio: '3:4', count: 6, layout: 1 },
];

export const homeTemplateRects = (template: CollageTemplate) => TEMPLATE_MAP[template.count][template.layout].rects;
