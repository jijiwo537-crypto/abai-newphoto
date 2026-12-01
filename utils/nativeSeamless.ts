import { paintPhotoRegion, regionRects, seamlessPhotoBase, type PhotoRegion } from './creativePhotoLayout';
import { seamGeometry, seamImageTransform } from './seamlessLayout';

type NativeCanvas = HTMLCanvasElement & { _id?: number };
type SeamBridge = (target: number, photos: number[][], view: number[]) => boolean;
const MAX_SOURCE_PIXELS = 16_000_000;

/** Native canvas adapter for the CreativeSeamless drawing contract. */
export class NativeSeamless {
  private tile?: NativeCanvas;
  private sources = new Map<HTMLImageElement, NativeCanvas>();

  beginFrame() {}
  flush() {}
  hide() {}
  get shown() { return false; }

  present(ctx: CanvasRenderingContext2D, region: PhotoRegion, decoded: Map<string, HTMLImageElement>,
    x: number, y: number, w: number, h: number, _page: number[], _viewport?: number[], _live?: boolean) {
    return this.paint(ctx, region, decoded, x, y, w, h);
  }

  paint(ctx: CanvasRenderingContext2D, region: PhotoRegion, decoded: Map<string, HTMLImageElement>,
    x: number, y: number, w: number, h: number, dim = -1, _preview = false) {
    const seam = (globalThis as { __ncSeam?: SeamBridge }).__ncSeam;
    const base = region.seamless && seamlessPhotoBase(region);
    if (!seam || !base || base.photos.length < 2 || base.photos.length > 9 || !(w > 0 && h > 0)) return false;
    const m = ctx.getTransform();
    if (m.b || m.c || !(m.a > 0 && m.d > 0)) return false;
    const left = Math.max(0, Math.floor(x * m.a + m.e)), top = Math.max(0, Math.floor(y * m.d + m.f));
    const right = Math.min(ctx.canvas.width, Math.ceil((x + w) * m.a + m.e));
    const bottom = Math.min(ctx.canvas.height, Math.ceil((y + h) * m.d + m.f));
    if (right <= left || bottom <= top) return true;

    const images = base.photos.map(photo => decoded.get(photo.src));
    if (images.some(img => !img?.naturalWidth || !img.naturalHeight)) return false;
    const unique = new Set(images as HTMLImageElement[]);
    let pixels = 0;
    for (const img of unique) pixels += img.naturalWidth * img.naturalHeight;
    if (pixels > MAX_SOURCE_PIXELS || (right - left) * (bottom - top) > 4_194_304) return false;
    for (const [img, canvas] of this.sources) {
      if (!unique.has(img)) { canvas.width = canvas.height = 1; this.sources.delete(img); }
    }
    const rects = regionRects(base, w, h);
    const rows: number[][] = [];
    for (const [i, img] of (images as HTMLImageElement[]).entries()) {
      let canvas = this.sources.get(img);
      if (!canvas) {
        canvas = document.createElement('canvas') as NativeCanvas;
        if (!canvas._id) return false;
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const sourceContext = canvas.getContext('2d');
        if (!sourceContext) return false;
        sourceContext.drawImage(img, 0, 0);
        this.sources.set(img, canvas);
      }
      const photo = base.photos[i];
      const g = seamGeometry(rects, i, w, h, base.seamlessAmount || 0);
      const crop = seamImageTransform({ url: photo.src, zoom: photo.zoom || 1, offsetX: photo.offsetX || 0,
        offsetY: photo.offsetY || 0, rotation: 0 }, photo.width, photo.height, g);
      rows.push([canvas._id!, g.ex, g.ey, g.ew, g.eh, g.left, g.top, g.right, g.bottom,
        crop.cx + crop.tx, crop.cy + crop.ty, crop.scale * photo.width, crop.scale * photo.height]);
    }
    const tile = this.tile ||= document.createElement('canvas') as NativeCanvas;
    if (!tile._id) return false;
    if (tile.width !== right - left) tile.width = right - left;
    if (tile.height !== bottom - top) tile.height = bottom - top;
    const view = [(left - m.e) / m.a - x, (top - m.f) / m.d - y, 1 / m.a, 1 / m.d, w, h];
    if (!seam(tile._id, rows, view)) return false;

    if (ctx.globalCompositeOperation === 'copy') {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.restore();
    }
    ctx.save();
    try {
      ctx.globalCompositeOperation = 'source-over';
      ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
      ctx.drawImage(tile, (left - m.e) / m.a, (top - m.f) / m.d, tile.width / m.a, tile.height / m.d);
      const selected = rects[dim];
      if (selected) {
        ctx.fillStyle = 'rgba(0,0,0,.65)';
        ctx.fillRect(x + selected.x * w, y + selected.y * h, selected.w * w, selected.h * h);
      }
      if (base !== region) paintPhotoRegion(ctx, region, decoded, x, y, w, h, dim, region.photos.slice(2).map((_, i) => i + 2));
      return true;
    } finally { ctx.restore(); }
  }

  dispose() {
    for (const canvas of this.sources.values()) canvas.width = canvas.height = 1;
    this.sources.clear();
    if (this.tile) this.tile.width = this.tile.height = 1;
    this.tile = undefined;
  }
}

export { NativeSeamless as CreativeSeamless };
