import { DEFAULT_PARAMS } from './editorParams';
import { generateCurveLut } from './curveLut';
import { processPixels } from './photoPixelCore';
import { processImageFile } from './imageLoader';
import type { HomeTemplate } from './homeTemplates';

export type TemplatePreview = { original: string; result?: string };
const STORE = 'previews';
let database: Promise<IDBDatabase> | undefined;
function openPreviews() {
  return database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('abai-home-template-previews', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); database = undefined; };
      resolve(db);
    };
  }).catch(error => { database = undefined; throw error; });
}
export async function readTemplatePreviews(): Promise<Record<string, TemplatePreview>> {
  const db = await openPreviews();
  return new Promise((resolve, reject) => {
    const output: Record<string, TemplatePreview> = {};
    const req = db.transaction(STORE).objectStore(STORE).openCursor();
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) return resolve(output);
      if (typeof cursor.key === 'string') output[cursor.key] = cursor.value;
      cursor.continue();
    };
  });
}
export async function saveTemplatePreview(key: string, value: TemplatePreview) {
  const db = await openPreviews();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    tx.objectStore(STORE).put(value, key);
  });
}

export async function createTemplatePreview(file: File, template: HomeTemplate): Promise<TemplatePreview> {
  const source = await processImageFile(file);
  const canvas = document.createElement('canvas');
  try {
    const image = new Image();
    image.src = source;
    await image.decode();
    const k = Math.min(1, 700 / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * k));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * k));
    const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: template.kind === 'edit' });
    if (!ctx) throw new Error('Preview canvas unavailable');
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const original = canvas.toDataURL('image/jpeg', .88);
    if (template.kind !== 'edit') return { original };

    // Same adjustment pipeline as the editor, applied to a preview-size copy only.
    const params = { ...DEFAULT_PARAMS, ...template.adjustments };
    const { rgb, r, g, b } = params.curves;
    const input = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const output = ctx.createImageData(canvas.width, canvas.height);
    processPixels(input.data, output.data, canvas.width, canvas.height, params, null, 0, new Uint8Array(0), null, false,
      { rgb: generateCurveLut(rgb), r: generateCurveLut(r), g: generateCurveLut(g), b: generateCurveLut(b) });
    ctx.putImageData(output, 0, 0);
    return { original, result: canvas.toDataURL('image/jpeg', .88) };
  } finally {
    if (source.startsWith('blob:')) URL.revokeObjectURL(source);
    canvas.width = canvas.height = 0;
  }
}
