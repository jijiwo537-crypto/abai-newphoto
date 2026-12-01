/* 用原生畫面打開一份創意拼圖草稿（過渡期：草稿還存在網頁的資料庫裡，由網頁讀出來交給原生）。
   照片只傳檔案路徑，原生自己讀（照 EXIF 轉正、限制解析度）；轉換規則在共用核心 draftToSceneJSON，跟網頁讀草稿同一份。
   原生畫面還在 QA 階段：只有 QA 外掛存在時才有作用，失敗回傳 false（照舊用網頁畫面），不會閃退。 */
import { nativePlugin, nativePathOf } from './nativeBridge';
import { draftImageNeeds, BASE_IMG } from './collageDraftScene';

/** 網頁看得到的照片網址 → 原生檔案路徑（讀不到就 undefined） */
export const nativeFilePath = (src: string): string | undefined => {
  const known = nativePathOf(src);
  if (known) return known;
  const i = src.indexOf('/_capacitor_file_');
  if (i >= 0) { try { return decodeURIComponent(src.slice(i + '/_capacitor_file_'.length)); } catch { return undefined; } }
  if (src.startsWith('file://')) return src;
  return undefined;
};

type QAOpen = { openNativeCollage(o: { draft: string; baseKey: string; images: { key: string; path: string }[]; regionSrc: Record<string, string> }): Promise<{ opened: boolean }> };

export async function openDraftInNative(draft: any, baseSrc: string): Promise<boolean> {
  try {
    const plugin = await nativePlugin<QAOpen>('ABAIQA');
    if (!plugin) return false;
    const json = JSON.stringify(draft ?? {});
    const needs: Record<string, string> = JSON.parse(draftImageNeeds(json, baseSrc));
    const images: { key: string; path: string }[] = [], regionSrc: Record<string, string> = {};
    for (const [key, src] of Object.entries(needs)) {
      const path = nativeFilePath(src);
      if (!path) { if (key === BASE_IMG) return false; continue; }
      images.push({ key, path });
      if (key.startsWith('region:')) regionSrc[src] = key;
    }
    return !!(await plugin.openNativeCollage({ draft: json, baseKey: BASE_IMG, images, regionSrc }))?.opened;
  } catch { return false; }
}
