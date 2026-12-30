/* 畫面上「照片是幾乘幾」只有這一個算法。大照片在編輯器裡先用小的工作圖頂著，直接拿它的寬高會把 1200 萬像素當成小照片：
   資訊頁顯示錯，更糟的是「大照片不預先掛人像／仿色」那道門會打開，多吃約 190MB（12/26 手機 editOpticNative2 抓到，
   照片資訊比圖晚讀完時才會發生，所以時有時無）。 */
export type Dims = { w: number; h: number };
export const STUDIO_WARM_PIXELS = 8e6;
/** im＝編輯器手上的圖；proxy＝它是不是工作圖；full＝原圖真正的尺寸（還不知道就 null）。回 null＝還不知道 */
export function photoDims(im: { naturalWidth: number; naturalHeight: number }, proxy: boolean, full: Dims | null | undefined): Dims | null {
  if (proxy) return full ? { w: full.w, h: full.h } : null;
  return { w: im.naturalWidth, h: im.naturalHeight };
}
export const dimsText = (d: Dims) => `${d.w}×${d.h}`;
/** 可不可以在背景先掛人像／仿色：尺寸不知道、或超過 800 萬像素都不行 */
export function studioWarmOk(text: string | null | undefined): boolean {
  const m = /^(\d+)×(\d+)$/.exec(text || '');
  return !!m && Number(m[1]) * Number(m[2]) <= STUDIO_WARM_PIXELS;
}
