import { nativeImage, blobToNativeFile } from './nativeImage';
import { fileSrc, nativePathOf } from './nativeBridge';

/** 去背後的照片；box＝主體佔原圖的哪一塊（0～1，左上起算），畫面上才能留在原來的位置 */
export type Cutout = { url: string; width: number; height: number; box: [number, number, number, number] };

/** 一鍵去背：iOS 內建的主體辨識（照片 App 長按主體那一套），用照片原本的解析度算（最長 3072）。
 *  電腦上沒有這個能力，回 null；沒找到主體、系統太舊會丟錯誤 */
export async function cutoutPhoto(src: string): Promise<Cutout | null> {
  /* 僅供專業測試：電腦上沒有系統的主體辨識，用測試給的假結果走完後面整條流程 */
  const fake = (window as any).__abaiQACutout as ((s: string) => Promise<Cutout>) | undefined;
  if (fake && typeof (window as any).__abaiQAFiles === 'function') return fake(src);
  const api = await nativeImage() as any;
  if (!api?.cutout) return null;
  const known = nativePathOf(src), temp: string[] = [];
  try {
    let path = known;
    if (!path) { const blob = await (await fetch(src)).blob(); path = await blobToNativeFile(blob, /png/.test(blob.type) ? 'png' : 'jpg'); temp.push(path); }
    const r = await api.cutout({ path });
    temp.push(r.path);
    const png = await (await fetch(fileSrc(r.path))).blob();
    return { url: URL.createObjectURL(png.type ? png : png.slice(0, png.size, 'image/png')), width: r.width, height: r.height, box: r.box };
  } finally { for (const path of temp) api.remove({ path }).catch(() => {}); }
}
