/* 複製範本：把一份跨頁拼圖變成「沒有照片、影片」的小檔案給別人。
   別人打開後，文字、圖形、符號、底色、比例、動畫都在；原本放照片、影片的地方是一樣大的空格子。
   全程不上傳：檔案只有版面資料（幾 KB），用系統分享傳出去。 */
import type { FloatingImage } from './layoutLogic';
import type { CollageDraft } from './collageDraft';

export const TEMPLATE_EXT = 'abaitemplate';
const KIND = 'abai-layout-template', VERSION = 1, MAX_TEXT = 4 * 1024 * 1024, MAX_ITEMS = 2000, MAX_PAGES = 60;
type Layout = Omit<CollageDraft, 'savedAt' | 'projectId'>;
type Slot = FloatingImage & { slot?: boolean; slotFx?: unknown };

/** 任何會指到素材的字：網址、App 檔案、存檔參考、內嵌資料 */
const MEDIA = /^\s*(blob|data|file|https?|capacitor|ionic|idb|layout-file|ph|content|javascript):|_capacitor_file_|abai-layout-projects\//i;
const DROP = new Set(['src', 'url', 'origSrc', 'poster', 'imageSrc', 'sourceUrl', 'file', 'img', 'projectId', 'savedAt', '__proto__', 'constructor', 'prototype']);
/** 使用者自己打的字原樣留著（就算打的是網址） */
const WORDS = new Set(['text', 'sym']);

/** 一層一層抄過去：素材欄位、素材網址、不是資料的東西一律不抄 */
const clean = (v: unknown, key = '', depth = 0): unknown => {
  if (depth > 40) throw new Error('template-depth');
  if (typeof v === 'string') return !WORDS.has(key) && MEDIA.test(v) ? undefined : v;
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (typeof v === 'boolean' || v === null) return v;
  if (Array.isArray(v)) return v.map(x => clean(x, '', depth + 1)).filter(x => x !== undefined);
  if (typeof v !== 'object' || (Object.getPrototypeOf(v) !== Object.prototype && Object.getPrototypeOf(v) !== null)) return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v as object)) { if (DROP.has(k)) continue; const y = clean(x, k, depth + 1); if (y !== undefined) out[k] = y; }
  return out;
};

const isMedia = (f: any) => f.text === undefined && !f.shape;
/** 照片、影片 → 同一個位置、大小、角度、圓角、外框、層次、動畫的空格子。濾鏡先收著，放進照片時再套回去 */
const toSlot = (f: any) => {
  const { fx, slotFx, geo, isVideo, imgShapeX, imgShapeY, imgShapeZoom, ...rest } = clean(f) as any;
  return { ...rest, slot: true, ...(fx || slotFx ? { slotFx: fx ?? slotFx } : {}) };
};
const emptyCell = (c: any) => {
  const { naturalWidth, naturalHeight, ...rest } = clean(c) as any;
  return { ...rest, url: '', zoom: 1, offsetX: 0, offsetY: 0, rotation: 0 };
};
const strip = (d: any): Layout => ({
  ...(clean({ coordinateVersion: d.coordinateVersion, pageWidth: d.pageWidth, selectedRatio: d.selectedRatio, isLandscape: !!d.isLandscape, brushStrokes: d.brushStrokes ?? [] }) as any),
  pages: d.pages.map((p: any) => ({ ...(clean({ ...p, layouts: [] }) as any), layouts: (p.layouts ?? []).map((l: any) => ({ ...(clean({ ...l, images: [] }) as any), images: (l.images ?? []).map(emptyCell) })) })),
  floatingImages: d.floatingImages.map((f: any) => isMedia(f) ? toSlot(f) : { ...(clean(f) as any), src: '' }),
});

/** 做成可以傳出去的內容 */
export const packTemplate = (draft: Layout): string => {
  const layout = strip(draft), text = JSON.stringify({ kind: KIND, version: VERSION, layout });
  /* 送出去之前再從頭檢查一次：只要還有一個指到素材的字，就不給分享 */
  const left = (v: unknown, key = ''): boolean => typeof v === 'string' ? !WORDS.has(key) && MEDIA.test(v) : !!v && typeof v === 'object' && Object.entries(v).some(([k, x]) => left(x, k));
  if (left(layout)) throw new Error('template-media-left');
  if (text.length > MAX_TEXT) throw new Error('template-too-big');
  return text;
};
export const templateFile = (draft: Layout) => new File([packTemplate(draft)], `ABAI範本-${draft.selectedRatio.replace(/[^\d.]+/g, '比')}-${draft.pages.length}頁.${TEMPLATE_EXT}`, { type: 'application/octet-stream' });

/** 讀別人給的檔案。檔案可能被改過：數量、形狀不對就拒絕，素材網址再清一次 */
export const readTemplate = (text: string): Layout => {
  if (text.length > MAX_TEXT) throw new Error('template-too-big');
  const raw = JSON.parse(text), d = raw?.layout;
  if (raw?.kind !== KIND || !Number.isInteger(raw.version) || raw.version < 1) throw new Error('template-invalid');
  if (raw.version > VERSION) throw new Error('template-newer');
  const obj = (v: any) => !!v && typeof v === 'object' && !Array.isArray(v), num = (...v: any[]) => v.every(Number.isFinite);
  if (!obj(d) || !Array.isArray(d.pages) || !d.pages.length || d.pages.length > MAX_PAGES || !Array.isArray(d.floatingImages) || typeof d.selectedRatio !== 'string'
    || !/^\d+(\.\d+)?:\d+(\.\d+)?$/.test(d.selectedRatio) || (d.brushStrokes !== undefined && !Array.isArray(d.brushStrokes))) throw new Error('template-invalid');
  if (!d.pages.every((p: any) => obj(p) && typeof p.id === 'string' && Array.isArray(p.layouts) && p.layouts.every((l: any) => obj(l) && typeof l.id === 'string' && obj(l.t) && num(l.t.x, l.t.y, l.t.scale) && Array.isArray(l.images) && l.images.every((c: any) => obj(c) && typeof c.id === 'string')))
    || !d.floatingImages.every((f: any) => obj(f) && typeof f.id === 'string' && num(f.x, f.y, f.width, f.height, f.scale, f.rotation) && f.width > 0 && f.height > 0 && f.scale > 0)) throw new Error('template-invalid');
  if (d.floatingImages.length + (d.brushStrokes?.length ?? 0) + d.pages.reduce((n: number, p: any) => n + p.layouts.reduce((m: number, l: any) => m + l.images.length, 0), 0) > MAX_ITEMS) throw new Error('template-too-big');
  return strip(d);
};

/** 空的佈局格的底色（LayoutPhotoSurface 真正畫在畫面上的那個顏色） */
export const EMPTY_CELL = '#121212';
/** 空格子的樣子：跟空的佈局格一樣（深灰底、正中間一個加號） */
export const slotPicture = async (f: Pick<Slot, 'width' | 'height' | 'scale'>): Promise<string> => {
  const w = f.width * f.scale, h = f.height * f.scale, k = Math.min(3, 1200 / Math.max(w, h)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  const g = c.getContext('2d')!; g.fillStyle = EMPTY_CELL; g.fillRect(0, 0, c.width, c.height);
  const { emptyPromptFit } = await import('./layoutLogic'), s = emptyPromptFit(w, h) * k; g.translate(c.width / 2, c.height / 2); g.scale(s, s); g.fillStyle = 'rgba(255,255,255,.2)';
  g.fill(new Path2D('M-1.1-12H1.1V-1.1H12V1.1H1.1V12H-1.1V1.1H-12V-1.1H-1.1Z'));
  const blob = await new Promise<Blob | null>(ok => c.toBlob(ok, 'image/png')); c.width = c.height = 1;
  if (!blob) throw new Error('template-slot');
  return URL.createObjectURL(blob);
};
/** 打開範本：每個空格子配上底圖，變成一份新的拼圖 */
export const openTemplate = async (text: string): Promise<Layout> => {
  const d = readTemplate(text), same = new Map<string, string>();
  for (const f of d.floatingImages as Slot[]) if (f.slot) {
    const key = [f.width * f.scale, f.height * f.scale].map(v => Math.round(v)).join('x'); let url = same.get(key); if (!url) same.set(key, url = await slotPicture(f)); f.src = url;
  }
  return d;
};
