/** 看一張照片有沒有透明的地方：同一張問很多次也只解開一次，看完馬上放掉。
 *  以前每問一次就重新解開整張原圖，結果出來之前同一張會同時佔好幾份（1200 萬像素一份 47MB），還要等系統回收才放。
 *  還不知道時先回 false（當一般照片），知道了記在 known */
export function alphaOnce(known: Map<string, boolean>, read: (im: HTMLImageElement) => boolean) {
  const busy = new Set<string>();
  return (src: string): boolean => {
    const v = known.get(src); if (v !== undefined) return v; if (busy.has(src)) return false; busy.add(src);
    const im = new Image(), done = (look: boolean) => { if (!busy.has(src)) return; try { if (look) known.set(src, read(im)); } catch { /* 讀不到：下次再試 */ } busy.delete(src); im.onload = im.onerror = null; im.removeAttribute('src'); };
    im.onerror = () => done(false);
    /* 等真的解碼完才看：大圖（RAW 沖出來的）剛 onload 時畫出來可能是一片透明 */
    im.onload = () => { void (im.decode ? im.decode() : Promise.resolve()).catch(() => {}).then(() => done(true)); };
    im.src = src; if (im.complete && im.naturalWidth) done(true);
    return known.get(src) ?? false;
  };
}
