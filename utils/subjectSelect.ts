import { nativeImage, blobToNativeFile } from './nativeImage';
import { fileSrc } from './nativeBridge';

/* 自動選取（主體、人物）的共用入口：編輯的遮色片、藝術效果 ASCII 的「主體」都走這裡。
   照片縮到長邊 1536 交給 iOS 內建的影像分析（照片 App「拷貝主體」同一套），拿回灰階圖（白＝選到）。
   不是 App 回 null；沒找到、系統太舊會丟錯誤（訊息見 ABAIMaskSelection.Failure） */
export async function selectNatively(sw: number, sh: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, kind: 'subject' | 'person'): Promise<ImageBitmap | null> {
  const api = await nativeImage() as any;
  if (!api?.subjectMask) return null;
  const k = Math.min(1, 1536 / Math.max(sw, sh));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(sw * k)); c.height = Math.max(1, Math.round(sh * k));
  const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; draw(g, c.width, c.height);
  const blob = await new Promise<Blob | null>(res => c.toBlob(res, 'image/png'));
  c.width = 0;
  if (!blob) return null;
  const inPath = await blobToNativeFile(blob, 'png');
  let outPath = '';
  try {
    const r = await api.subjectMask({ path: inPath, kind });
    outPath = r.path;
    return await createImageBitmap(await (await fetch(fileSrc(r.path))).blob());
  } finally {
    api.remove({ path: inPath }).catch(() => {});
    if (outPath) api.remove({ path: outPath }).catch(() => {});
  }
}

export const selectFailText = (e: unknown, kind: 'subject' | 'person' = 'subject') => kind === 'person' ? '這張照片裡沒有找到人物'
  : /17/.test(String((e as any)?.message ?? e)) ? '自動選取主體需要 iOS 17 以上' : '這張照片裡沒有找到明顯的主體';
