/** 一次排版匯出擁有自己的解碼工作。預覽關閉時不得清除正在存檔的圖片。 */
export function createLayoutExportImages() {
  const entries = new Map<string, {
    ready: Promise<HTMLImageElement>;
    release: () => void;
  }>();
  let next: string | undefined;
  let closed = false;

  function load(url: string): Promise<HTMLImageElement> {
    if (!url || closed) return Promise.reject(new Error('Missing layout photo'));
    const prior = entries.get(url);
    if (prior) return prior.ready;
    const img = new Image();
    let release!: () => void;
    const ready = new Promise<HTMLImageElement>((resolve, reject) => {
      const timer = setTimeout(fail, 30000);
      function finish() {
        clearTimeout(timer);
        img.onload = img.onerror = null;
      }
      function fail() {
        finish();
        entries.delete(url);
        img.removeAttribute('src');
        reject(new Error('Cannot decode layout photo'));
      }
      release = () => {
        if (img.onload) return fail();
        entries.delete(url);
        img.removeAttribute('src');
      };
      img.onload = () => {
        if (!img.naturalWidth || !img.naturalHeight) return fail();
        finish();
        resolve(img);
      };
      img.onerror = fail;
    });
    entries.set(url, { ready, release });
    img.src = url;
    return ready;
  }

  function prefetch(url?: string) {
    next = url;
    // 讀取失敗時移除項目，真正要畫時可以重試。
    if (url) void load(url).catch(() => {});
  }

  function drop(url: string) {
    if (url !== next) entries.get(url)?.release();
  }

  function dispose() {
    closed = true;
    for (const item of entries.values()) item.release();
  }

  return { load, prefetch, drop, dispose };
}
