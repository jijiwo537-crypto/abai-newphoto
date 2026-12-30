import { isNative } from './native';
import { nativePlugin, fileSrc } from './nativeBridge';
import { nativeImage } from './nativeImage';
import type { LutSource } from './customLuts';

type PickedItem = { path: string; name: string };
type PickResult = { items?: PickedItem[]; cancelled?: boolean };
type NativePhotosWithFiles = { pickLutFiles(): Promise<PickResult> };
export type LutFileSelection = { count: number; read(index: number): Promise<LutSource>; done?(index: number): void };

/** undefined = no native picker (web fallback); null = user cancelled. */
export async function pickCustomLutFiles(): Promise<LutFileSelection | null | undefined> {
  if (!isNative()) return undefined;
  const plugin = await nativePlugin<NativePhotosWithFiles>('NativePhotos');
  if (!plugin) return undefined;
  const picked = await plugin.pickLutFiles();
  if (picked.cancelled || !picked.items?.length) return null;
  return {
    count: picked.items.length,
    async read(index) { const item = picked.items![index]; return { name: item.name || 'filter.cube', url: fileSrc(item.path) }; },
    // 原生暫存拷貝用完（或失敗）就清掉，不讓批量選檔累積磁碟占用
    done(index) { void nativeImage().then(p => p?.remove({ path: picked.items![index].path })).catch(() => {}); },
  };
}
