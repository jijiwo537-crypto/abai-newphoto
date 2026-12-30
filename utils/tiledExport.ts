import { readCanvasPixels } from './canvasPixels';
/* 分塊存檔：成品一塊一塊畫（網頁單張畫布有 4096 邊長、約 1600 萬像素的上限），每塊交給原生拼成一整張再編碼。
   照片原本多大就能存多大；網頁不必開一張成品大小的畫布（記憶體大幅降低）。
   每一塊四邊多畫 margin 再裁掉：會取樣「周圍畫面」的圖層（背景遮罩的模糊、折射）在接縫處才跟整張畫的一樣。
   任何一步不行就回 null（呼叫端照原本整張的方式存），絕不存出缺一塊的圖 */
import { nativeImage, pixelsToNativeFile, nativeDownsample } from './nativeImage';
import { fileSrc } from './nativeBridge';
import { beginExportCells, endExportCells, exportCube, type ExportCell } from './nativeCollageLayer';
import type { PhotoFx } from './photoFx';

export type TileWindow = { x: number; y: number; w: number; h: number };
export type InspectTiledOriginal = (path: string, blob: Blob, size: { width: number; height: number }) => Promise<void>;
/** 網頁單張畫布的安全上限（跟 CollageTool 的 MAX_FINAL_DIM、MOBILE_MAX_PIXELS 一樣） */
export const TILE_MAX_SIDE = 4096, TILE_MAX_PIXELS = 16_000_000;

type AssembleApi = { assembleTiles(o: { width: number; height: number; p3: boolean; format: string; quality: number; tiles: { path: string; x: number; y: number }[];
  cells?: ExportCell[]; cubes?: { key: string; size: number; data: string }[]; spatial?: NativeExportSpatial; globalFx?: Record<string, number> }): Promise<{ path: string }>; remove(o: { path: string }): Promise<unknown> };
/** 整體柔光／光暈（12/7 B 階段）：整張拼圖（長邊 800、已套整體顏色）的 RGBA8 base64＋特效參數；原生算光暈層疊在照片上（跟原生照片層預覽同一套） */
export type NativeExportSpatial = { fx: Record<string, number>; w: number; h: number; data: string };
/** 照片交給原生合成（P5）時，每一塊收到的照片格子（成品像素座標）。null＝這次不交給原生 */
type PhotoCells = { cells: ExportCell[]; seen: Set<string>; seamIds: Map<string, number>; global: PhotoFx | null } | null;

/** 整張 W×H 切成哪幾塊（每塊含四邊 margin 都在上限內） */
export function tileGrid(W: number, H: number, margin: number, maxSide = TILE_MAX_SIDE) {
  const core = Math.max(256, Math.min(maxSide - margin * 2, Math.floor(Math.sqrt(TILE_MAX_PIXELS)) - margin * 2));
  const tiles: { x: number; y: number; w: number; h: number }[] = [];
  for (let y = 0; y < H; y += core) for (let x = 0; x < W; x += core) tiles.push({ x, y, w: Math.min(core, W - x), h: Math.min(core, H - y) });
  return tiles;
}

/** 畫的過程中盯著每一張畫布：有任何一張超過手機的單張上限（iOS 超過會變成空白、不報錯），
    或拿不到繪圖環境（記憶體不夠），就記下來 —— 這一塊不算數，整個改用原本的存法，絕不存出缺東西的圖 */
async function guarded<T>(fn: () => T | Promise<T>): Promise<{ v: T | null; bad: string }> {
  const cp = HTMLCanvasElement.prototype as any;
  const saved: [string, PropertyDescriptor][] = [];
  let bad = '';
  // iPhone 單張畫布的上限就是 4096×4096（16,777,216 像素）：超過不會報錯，只會畫不出東西
  const check = (c: HTMLCanvasElement) => { if (!bad && c.width * c.height > 16_777_216) bad = `暫存畫布 ${c.width}×${c.height} 超過上限`; };
  const origCtx = cp.getContext;
  try {
    for (const k of ['width', 'height']) {
      const d = Object.getOwnPropertyDescriptor(cp, k);
      if (!d?.set || !d.get) continue;
      saved.push([k, d]);
      Object.defineProperty(cp, k, { configurable: true, enumerable: d.enumerable, get: d.get, set(this: HTMLCanvasElement, v: number) { d.set!.call(this, v); check(this); } });
    }
    cp.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      const ctx = origCtx.call(this, type, ...rest);
      if (!ctx && !bad && this.width > 0 && this.height > 0) bad = `${this.width}×${this.height} 拿不到繪圖環境`;
      check(this);
      return ctx;
    };
    const v = await fn();
    return { v: bad ? null : v, bad };
  } catch (e: any) {
    return { v: null, bad: bad || `畫的時候出錯：${String(e?.message ?? e).slice(0, 80)}` };
  } finally {
    cp.getContext = origCtx;
    for (const [k, d] of saved) Object.defineProperty(cp, k, d);
  }
}

/** 最近一次分塊存檔沒成功的原因（專業測試看） */
export let lastTiledFailure = '';

/** 畫一塊、讀出像素、存成原生原始像素檔。render：把「畫面座標的這個範圍」畫進給的畫布（畫布大小由 render 決定成 win.w×win.h） */
async function tileFile(t: { x: number; y: number; w: number; h: number }, margin: number, W: number, H: number, render: (c: HTMLCanvasElement, win: TileWindow) => void | Promise<void>,
  photos: PhotoCells = null): Promise<{ path: string; p3: boolean } | null> {
  const c = document.createElement('canvas');
  try {
    /* 多畫的邊只加在「跟別塊相鄰」的那幾邊：畫布外緣不能多畫 —— 會取樣周圍的效果（遮罩的馬賽克、玻璃磚）碰到外緣時，
       整張畫是貼著畫布邊取樣，多畫的話會取到畫布外面的空白，邊緣就不一樣了 */
    const x0 = Math.max(0, t.x - margin), y0 = Math.max(0, t.y - margin);
    const x1 = Math.min(W, t.x + t.w + margin), y1 = Math.min(H, t.y + t.h + margin);
    const win = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    if (photos) beginExportCells(c, photos.global);
    let got: ReturnType<typeof endExportCells> | null = null;
    const g = await guarded(async () => { try { await render(c, win); } finally { if (photos) got = endExportCells(); } });
    if (g.bad) { lastTiledFailure = g.bad; return null; }
    if (photos) {
      const r = got as ReturnType<typeof endExportCells> | null;
      if (!r || r.refused.length) { lastTiledFailure = `原生合成照片：網頁自己畫了（${r?.refused.join('、') || '沒收到'}）`; return null; }
      /* 這一塊畫布的像素座標 → 成品座標。同一格照片跨好幾塊時只留一份（原生每格都照格子範圍裁） */
      for (const cell of r.cells) {
        const g2 = { ...cell, l: cell.l + win.x, r: cell.r + win.x, t: cell.t + win.y, b: cell.b + win.y, ix: cell.ix + win.x, iy: cell.iy + win.y };
        /* 無縫（P4）：同一組在每一塊編號不同，換成成品座標後用「整塊照片區的範圍」當組別；融合範圍也換到成品座標 */
        if (cell.seam) {
          const gk = [g2.l, g2.t, g2.r, g2.b].map(v => v.toFixed(3)).join(',');
          let gid = photos.seamIds.get(gk); if (gid === undefined) { gid = photos.seamIds.size + 1; photos.seamIds.set(gk, gid); }
          g2.seam = { ...cell.seam, g: gid, ex: cell.seam.ex + win.x, ey: cell.seam.ey + win.y };
        }
        const k = [g2.path, g2.l, g2.t, g2.r, g2.b, g2.ix, g2.iy, g2.iw, g2.ih, g2.cube, g2.gcube, g2.optics ? JSON.stringify(g2.optics) : '', g2.seam ? `${g2.seam.g}:${g2.seam.ex.toFixed(3)},${g2.seam.ey.toFixed(3)}` : ''].map(v => typeof v === 'number' ? v.toFixed(3) : v).join('|');
        if (!photos.seen.has(k)) { photos.seen.add(k); photos.cells.push(g2); }
      }
    }
    if (c.width !== win.w || c.height !== win.h) { lastTiledFailure = `這一塊畫成 ${c.width}×${c.height}`; return null; }
    const ctx = c.getContext('2d') as CanvasRenderingContext2D | null;
    if (!ctx) return null;
    const { p3, data: px } = readCanvasPixels(ctx, t.x - x0, t.y - y0, t.w, t.h);
    // Pixel data is independent of the drawing surface. Free the surface before the native transfer.
    c.width = c.height = 0;
    /* 照片交給原生時，照片格子是挖空的（透明）：原生先畫照片、再把這一塊疊上去 */
    const path = await pixelsToNativeFile(px, t.w, t.h, p3, !!photos);   // 有透明的像素會回 null（呼叫端改走原本的路）
    if (!path) lastTiledFailure = '這一塊有透明像素或寫不出檔案';
    return path ? { path, p3 } : null;
  } finally { c.width = c.height = 0; }
}

/** 分塊存檔。回傳成品的網址（blob:）；不行就 null */
/** 測試用（只在開發模式的比對頁設）：不叫原生，在網頁裡把每一塊拼起來回傳 PNG，用來跟整張畫逐像素比對 */
const emulation = () => (globalThis as any).__abaiTiledEmulate as { core?: number } | undefined;
export const tiledEmulated = () => !!emulation();

async function exportTiledEmulated(W: number, H: number, margin: number, render: (c: HTMLCanvasElement, win: TileWindow) => void | Promise<void>, core: number): Promise<{ url: string; preview: string | null } | null> {
  const out = document.createElement('canvas'); out.width = W; out.height = H;
  const og = out.getContext('2d')!;
  for (let y = 0; y < H; y += core) for (let x = 0; x < W; x += core) {
    const t = { x, y, w: Math.min(core, W - x), h: Math.min(core, H - y) };
    const x0 = Math.max(0, t.x - margin), y0 = Math.max(0, t.y - margin), x1 = Math.min(W, t.x + t.w + margin), y1 = Math.min(H, t.y + t.h + margin);
    const c = document.createElement('canvas');
    const g = await guarded(() => render(c, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }));
    if (g.bad) { lastTiledFailure = g.bad; return null; }
    og.putImageData(c.getContext('2d')!.getImageData(t.x - x0, t.y - y0, t.w, t.h), t.x, t.y);
  }
  const blob = await new Promise<Blob | null>(r => out.toBlob(r, 'image/png'));
  return blob ? { url: URL.createObjectURL(blob), preview: null } : null;
}

export async function exportTiled(W: number, H: number, margin: number, render: (c: HTMLCanvasElement, win: TileWindow) => void | Promise<void>,
  format: 'heic' | 'jpeg' | 'png', quality = 0.97, maxTileSide = TILE_MAX_SIDE,
  inspectOriginal?: InspectTiledOriginal, nativePhotos = false, nativeGlobal: PhotoFx | null = null, nativeSpatial: NativeExportSpatial | null = null, nativeSeries: Record<string, number> | null = null): Promise<{ url: string; preview: string | null } | null> {
  const api = await nativeImage() as unknown as AssembleApi | null;
  lastTiledFailure = '';
  const emu = emulation();
  if (emu) return exportTiledEmulated(W, H, margin, render, emu.core || 300);
  if (!api || typeof (api as any).assembleTiles !== 'function' || W < 1 || H < 1) { lastTiledFailure = '沒有原生拼接'; return null; }
  const photos: PhotoCells = nativePhotos ? { cells: [], seen: new Set(), seamIds: new Map(), global: nativeGlobal } : null;
  const done: { path: string; x: number; y: number }[] = [];
  let p3: boolean | null = null;
  try {
    for (const t of tileGrid(W, H, margin, maxTileSide)) {
      const f = await tileFile(t, margin, W, H, render, photos);
      if (!f) return null;
      done.push({ path: f.path, x: t.x, y: t.y });
      if (p3 === null) p3 = f.p3; else if (p3 !== f.p3) return null;   // 每一塊的色彩空間一定要一樣
      await new Promise(r => setTimeout(r, 0));   // 每塊之間讓畫面喘口氣（「儲存中」的轉圈不會卡住）
    }
    const cubeKeys = photos ? [...new Set(photos.cells.flatMap(c => [c.cube, c.gcube]).filter((k): k is string => !!k))] : [];
    const extra: { cells?: ExportCell[]; cubes?: { key: string; size: number; data: string }[]; spatial?: NativeExportSpatial; globalFx?: Record<string, number> } = photos ? {
      cells: photos.cells,
      cubes: cubeKeys.map(exportCube).filter((c): c is NonNullable<typeof c> => !!c),
      ...(nativeSpatial ? { spatial: nativeSpatial } : {}),
      ...(nativeSeries ? { globalFx: nativeSeries } : {}),   // 12/9 ④：整體一般特效，原生套在拼好的整張上
    } : {};
    if (photos && extra.cubes!.length !== cubeKeys.length) { lastTiledFailure = '原生合成照片：色表不見了'; return null; }
    const r = await api.assembleTiles({ width: W, height: H, p3: !!p3, format, quality, tiles: done, ...extra });
    (window as any).__abaiFxPath = (r as any)?.fxPath || '';   // 12/9 診斷：整體特效走整張／分條／退回 4096
    done.length = 0;   // 原生拼好後自己刪掉每一塊
    done.push({ path: r.path, x: 0, y: 0 });   // 成品檔讀進來之後也刪（跟其他存檔一樣交出 blob 網址）
    const blob = await (await fetch(fileSrc(r.path))).blob();
    if (!blob.size) return null;
    await inspectOriginal?.(r.path, blob, { width: W, height: H });
    const type = format === 'heic' ? 'image/heic' : format === 'png' ? 'image/png' : 'image/jpeg';
    const url = URL.createObjectURL(blob.type === type ? blob : new Blob([blob], { type }));
    /* 存好的那一頁只是「看成品」：成品可能到 4000 萬像素，網頁整張解開要 160MB，跟還在記憶體裡的照片加起來可能被系統關掉。
       另外請原生縮一張長邊 2048 的給畫面看（存到相簿的還是原尺寸那張）。縮不出來就直接顯示原檔 */
    let preview: string | null = null;
    try {
      const d = await nativeDownsample(r.path, 2048);
      if (d) {
        done.push({ path: d.path, x: 0, y: 0 });
        const pb = await (await fetch(d.url)).blob();
        if (pb.size) preview = URL.createObjectURL(pb);
      }
    } catch { preview = null; }
    return { url, preview };
  } catch (e: any) { lastTiledFailure = `原生拼接失敗：${String(e?.message ?? e).slice(0, 80)}`; return null; }
  finally { for (const d of done) api.remove({ path: d.path }).catch(() => {}); }
}
