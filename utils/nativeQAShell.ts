import { recoveryMessage } from './shellRecovery';

// 只在明確指定時量首頁。可用記憶體不能當作 App footprint。
export function shellSteps(only: string[], available: () => Promise<number | string>) {
  if (!only.includes('shellHome')) return [];
  return [{ id: 'shellHome', name: '首頁工具與錯誤復原', run: async () => {
    const tiles = Array.from(document.querySelectorAll<HTMLElement>('[data-home-tile]'));
    const visible = tiles.filter(el => el.offsetWidth && el.offsetHeight).map(el => el.dataset.homeTile);
    const recovery = ['ENOSPC', 'iCloud', 'denied'].map(code => recoveryMessage({ code }, 'gallery'));
    const detail = JSON.stringify({ visible, recovery, freeMB: await available(),
      paint: performance.getEntriesByType('paint').map(({ name, startTime }) => [name, startTime]) });
    return { ok: new Set(visible).size === 8 && new Set(recovery).size === 3, detail };
  }}];
}

// 只由隔離的實機測試入口呼叫。截圖與計時分開，畫質和位置使用同一塊原尺寸畫面。
export async function createToolProbe() {
  const { nativePlugin, rememberNativeFile } = await import('./nativeBridge');
  interface Measure {
    screenGrab(o: {key: string; x: number; y: number; w: number; h: number; hd: boolean}): Promise<unknown>;
    screenSharp(o: {a: string; b: string}): Promise<{ratio: number; tiles: number}>;
    screenDiff(o: {a: string; b: string; name: string}): Promise<{
      mean: number; blockMax: number; shiftDx: number; shiftDy: number; shiftGain: number;
    }>;
    whitePause(o: {on: boolean}): Promise<void>;
  }
  const api = await nativePlugin<Measure>('ABAIQA');
  if (!api) throw Error('缺少 ABAIQA');
  const { blobToNativeFile } = await import('./nativeImage');
  const boxes = new Map<string, { x: number; y: number; w: number; h: number }>();
  return {
    async fixture(file: File) {
      const path = await blobToNativeFile(file, 'jpg');
      rememberNativeFile(file, path);
    },
    pause: (on: boolean) => api.whitePause({ on }),
    async capture(name: string, first: boolean, photo: DOMRect) {
      if (first) {
        const w = Math.floor(Math.min(312, photo.width - 8));
        const h = Math.floor(Math.min(196, photo.height - 8));
        if (w < 60 || h < 60) throw Error('照片尚未顯示');
        boxes.set(name, {
          x: Math.round((innerWidth - w) / 2),
          y: Math.round(photo.top + (photo.height - h) / 2), w, h,
        });
      }
      const rect = boxes.get(name);
      if (!rect) throw Error('缺少基準畫格');
      const key = name + (first ? '-held' : '-settled');
      // 這版 screenSharp 會釋放兩張畫格，位移則在 screenDiff 回傳。
      await api.screenGrab({ ...rect, key: key + '~hd', hd: true });
      await api.screenGrab({ ...rect, key, hd: true });
      if (first) return;
      boxes.delete(name);
      const a = name + '-held', b = name + '-settled';
      const sharp = await api.screenSharp({a: a + '~hd', b: b + '~hd'});
      const diff = await api.screenDiff({a, b, name});
      return { ...sharp, ...diff, rect };
    },
  };
}

// 使用與觸控共用的原圖對比狀態。等待實際圖層變化，不能只量按鈕亮起。
// 第一個可觀察到的動畫幀包含 JS 與排程時間，螢幕合成仍要看實際畫格。
export async function measureArtCompare(pressed: boolean) {
  const button = document.querySelector<HTMLButtonElement>('.art-compare');
  const overlay = document.querySelector<SVGSVGElement>('.art-vectors');
  if (!button || !overlay || (!pressed && button.getAttribute('aria-pressed') !== 'true')) {
    throw Error('找不到對比按鈕或未按住原圖');
  }
  const frame = () => new Promise<void>(done => requestAnimationFrame(() => done()));
  const visible = () => overlay.childElementCount > 0 && getComputedStyle(overlay).visibility !== 'hidden';
  if (visible() !== pressed) throw Error('對比前的向量層不符');
  await frame();
  const start = performance.now();
  button.dispatchEvent(new KeyboardEvent(pressed ? 'keydown' : 'keyup', { key: 'Enter', bubbles: true }));
  do {
    await frame();
    if (performance.now() - start > 3000) throw Error('對比畫面未跟上');
  } while (button.getAttribute('aria-pressed') !== String(pressed) || visible() === pressed);
  const firstMs = performance.now() - start;
  await frame();
  const raster = Array.from(document.querySelectorAll<HTMLCanvasElement>('.art-surface canvas'))
    .filter(c => c.offsetWidth && c.width && c.height && getComputedStyle(c).visibility === 'visible');
  if (raster.length !== 1) throw Error('對比期間沒有唯一可見照片');
  const [c] = raster;
  return { firstMs, width: c.width, height: c.height, gpu: c.classList.contains('art-material-surface') };
}
