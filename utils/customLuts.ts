import { deleteCachedLut, loadCachedLut, saveCachedLut } from './lutStore';

export type CustomLut = { id: string; name: string; url: string };
const KEY = 'abai.editor.customLuts.v1';
/** 只管圖片格式的濾鏡（要整張解開）；.cube 邊讀邊算，沒有檔案大小限制 */
const MAX_IMAGE_BYTES = 32 * 1024 * 1024;
/** 要匯入的檔案：網頁選的是 File；手機選的是原生暫存檔的網址 */
export type LutSource = File | { name: string; url: string };

export const loadCustomLuts = (): CustomLut[] => {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter((v): v is CustomLut =>
      !!v && typeof v.id === 'string' && v.id.startsWith('user-lut-') &&
      typeof v.name === 'string' && v.url === `userlut:${v.id}`) : [];
  } catch { return []; }
};

const nextName = (list: CustomLut[]) => {
  const used = new Set(list.map(x => x.name));
  let n = 1;
  while (used.has(`自訂${n}`)) n++;
  return `自訂${n}`;
};

/** 換到背景執行緒讀，畫面不會卡 */
const cubeInBackground = (from: Blob | string) => new Promise<{ data: Uint8ClampedArray; size: number }>((resolve, reject) => {
  const worker = new Worker(new URL('./cubeReader.worker.ts', import.meta.url), { type: 'module' });
  const done = (then: () => void) => { worker.terminate(); then(); };
  worker.onmessage = e => done(() => e.data.error ? reject(new Error(e.data.error)) : resolve(e.data));
  worker.onerror = () => done(() => reject(new Error('無法讀取濾鏡檔')));
  worker.postMessage({ from });
});

const parseAtlas = async (file: Blob): Promise<{ data: Uint8ClampedArray; size: number }> => {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => { img.onload = () => resolve(); img.onerror = () => reject(new Error('無法讀取濾鏡圖片')); img.src = url; });
    const size = img.naturalWidth / 8;
    if (img.naturalWidth !== img.naturalHeight || !Number.isInteger(size) || size < 2 || size > 64)
      throw new Error('濾鏡圖片需要是 8×8 方塊排列的正方形 LUT');
    const canvas = document.createElement('canvas'); canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!; ctx.drawImage(img, 0, 0);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const data = new Uint8ClampedArray(size ** 3 * 3);
    for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) {
      const x = (b % 8) * size + r, y = Math.floor(b / 8) * size + g;
      const source = (y * canvas.width + x) * 4, target = ((b * size + g) * size + r) * 3;
      data[target] = pixels[source]; data[target + 1] = pixels[source + 1]; data[target + 2] = pixels[source + 2];
    }
    canvas.width = canvas.height = 0;
    return { data, size };
  } finally { URL.revokeObjectURL(url); }
};

const imageFile = async (source: LutSource): Promise<Blob> => {
  const blob = 'url' in source ? await fetch(source.url).then(r => { if (!r.ok) throw new Error('無法讀取濾鏡檔'); return r.blob(); }) : source;
  if (blob.size > MAX_IMAGE_BYTES) throw new Error('濾鏡檔超過 32 MB');
  return blob;
};

export const importCustomLut = async (source: LutSource, existing: CustomLut[]) => {
  const ext = source.name.split('.').pop()?.toLowerCase();
  const lut = ext === 'cube' ? await cubeInBackground('url' in source ? source.url : source)
    : ext === 'png' || ext === 'webp' ? await parseAtlas(await imageFile(source))
    : (() => { throw new Error('請選擇 .cube、PNG 或 WebP LUT 檔案'); })();
  const id = `user-lut-${crypto.randomUUID()}`;
  const entry = { id, name: nextName(existing), url: `userlut:${id}` };
  await saveCachedLut(id, entry.url, lut.data, lut.size);
  const check = await loadCachedLut(id, entry.url);
  if (!check) throw new Error('無法儲存濾鏡，請檢查手機可用空間');
  try { localStorage.setItem(KEY, JSON.stringify([...existing, entry])); }
  catch { throw new Error('無法保存濾鏡清單，請檢查手機可用空間'); }
  return { entry, ...lut };
};

export const removeCustomLut = async (id: string, existing: CustomLut[]): Promise<CustomLut[]> => {
  const next = existing.filter(lut => lut.id !== id);
  localStorage.setItem(KEY, JSON.stringify(next));
  await deleteCachedLut(id);
  return next;
};
