import type { SeamSpan } from '../utils/photoSeams';
const NS = 'http://www.w3.org/2000/svg';
let nextId = 0;
const edgeSources = new WeakMap<HTMLImageElement, { src: string; urls: string[] }>();
function originalEdgeSources(source: HTMLImageElement) {
  const old = edgeSources.get(source); if (old?.src === source.src) return old.urls;
  const sw = source.naturalWidth, sh = source.naturalHeight;
  const urls = [[0,0,1,sh],[sw-1,0,1,sh],[0,0,sw,1],[0,sh-1,sw,1]].map(([x,y,w,h]) => {
    try {
      const canvas = document.createElement('canvas'); canvas.width=w;canvas.height=h;
      canvas.getContext('2d')!.drawImage(source,x,y,w,h,0,0,w,h);
      const url=canvas.toDataURL('image/png');canvas.width=canvas.height=1;return url;
    } catch { return ''; }
  });
  edgeSources.set(source,{src:source.src,urls});return urls;
}
export type PhotoClip = { x: number; y: number; width: number; height: number } | null;
export type PhotoPaint = { source: HTMLImageElement; width: number; height: number;
  /** 跟上面那張照片貼在一起的幾段，各自往外補 pad（本地座標） */
  seams?: (SeamSpan & { pad: number })[];
  radius: number; pad: number; edgePads?: number[]; edges: boolean[]; clip: PhotoClip; dim: number };

/**
 * 照片一直用原本解碼的貼圖。SVG 座標不像層層的 HTML 版面，原生縮放時小數點也保得住；
 * 不讀回、不換縮圖、也不會每格產生照片大小的點陣
 */
export class ClassicPhotoLayer {
  readonly root = document.createElementNS(NS, 'svg');
  private clipRect = document.createElementNS(NS, 'rect');
  private roundRect = document.createElementNS(NS, 'rect');
  private clipped = document.createElementNS(NS, 'g');
  private content = document.createElementNS(NS, 'g');
  private image: SVGImageElement = document.createElementNS(NS, 'image');
  private shade = document.createElementNS(NS, 'rect');
  /* 看不見的擦除範圍。WebKit 算「哪裡要重畫」時把範圍取整到最近的螢幕像素，照片邊緣只佔不到半個像素的那一條就被漏掉，
     移動、擠壓時沿路留下一根根細線。這個框比照片大一圈、不畫任何東西、也不受頁面裁切，
     它動的時候舊位置和新位置整塊都會重畫 */
  private guard = document.createElementNS(NS, 'rect');
  private strips: SVGSVGElement[] = [];
  private images: SVGImageElement[] = [];
  private seamStrips: { side: number; svg: SVGSVGElement; image: SVGImageElement }[] = [];
  private src = '';
  private clipId = `classic-photo-clip-${++nextId}`;
  private roundId = `classic-photo-round-${nextId}`;
  constructor(host: HTMLElement) {
    this.root.dataset.classicPhoto = '1';
    this.root.style.cssText = 'position:absolute;left:0;top:0;overflow:visible;pointer-events:none;max-width:none;';
    const defs = document.createElementNS(NS, 'defs');
    for (const [id, rect] of [[this.clipId, this.clipRect], [this.roundId, this.roundRect]] as const) {
      const clip = document.createElementNS(NS, 'clipPath');
      clip.id = id; clip.setAttribute('clipPathUnits', 'userSpaceOnUse'); clip.append(rect); defs.append(clip);
    }
    this.root.append(defs, this.clipped); this.clipped.append(this.content);
    for (let i = 0; i < 4; i++) {
      const strip = document.createElementNS(NS, 'svg'), image = document.createElementNS(NS, 'image');
      /* 邊緣那一排像素拉滿整條：viewBox 固定 0 0 1 1，跟來源是哪一份（小副本／原圖）的像素數無關，
         換解析度時幾何一點都不變 */
      strip.setAttribute('preserveAspectRatio', 'none'); strip.setAttribute('overflow', 'hidden'); strip.setAttribute('viewBox', '0 0 1 1');
      image.setAttribute('preserveAspectRatio', 'none'); image.setAttribute('width', '1'); image.setAttribute('height', '1');
      strip.append(image); this.strips.push(strip); this.images.push(image); this.content.append(strip);
    }
    this.image.setAttribute('preserveAspectRatio', 'none');
    this.shade.setAttribute('fill', 'black');
    this.guard.setAttribute('fill', 'none'); this.guard.dataset.photoGuard = '1';
    this.content.append(this.image, this.shade); this.root.append(this.guard); host.append(this.root);
  }
  /* 換成另一份解析度（放大縮小時小副本↔原圖）：直接改 href 的話，新的那張載入、解碼好之前
     這張照片是空的 —— 就是放大縮小時「閃一下」。所以新的那份先在旁邊載好（看不見），
     好了才一次換過去，舊的那份一直顯示到那一刻。 */
  private pending: { src: string; images: SVGImageElement[]; timer: number } | null = null;
  private swapTo(src: string, urls: string[]) {
    if (this.pending?.src === src) return;
    this.dropPending();
    const main = document.createElementNS(NS, 'image');
    main.setAttribute('preserveAspectRatio', 'none');
    for (const name of ['x', 'y', 'width', 'height']) { const v = this.image.getAttribute(name); if (v !== null) main.setAttribute(name, v); }
    main.setAttribute('opacity', '0');
    const strips = this.images.map((old, i) => {
      const im = document.createElementNS(NS, 'image');
      im.setAttribute('preserveAspectRatio', 'none'); im.setAttribute('width', '1'); im.setAttribute('height', '1');
      im.setAttribute('opacity', '0'); im.setAttribute('href', urls[i] || ''); old.after(im); return im;
    });
    this.image.after(main);
    const all = [main, ...strips];
    let left = all.length;
    const done = () => {
      if (this.pending?.src !== src) return;
      clearTimeout(this.pending.timer);
      this.pending = null;
      // 新的那份頂上去、舊的拿掉（同一格裡做完，中間不會有空的一格）
      main.removeAttribute('opacity'); strips.forEach(im => im.removeAttribute('opacity'));
      this.image.remove(); this.images.forEach(im => im.remove());
      this.image = main; this.images = strips; this.src = src;
    };
    const one = () => { if (--left <= 0) requestAnimationFrame(done); };
    all.forEach(im => { im.addEventListener('load', one, { once: true }); im.addEventListener('error', one, { once: true }); });
    main.setAttribute('href', src);
    this.pending = { src, images: all, timer: window.setTimeout(done, 4000) };
  }
  private dropPending() {
    if (!this.pending) return;
    clearTimeout(this.pending.timer); this.pending.images.forEach(im => im.remove()); this.pending = null;
  }
  update(matrix: DOMMatrix, photo: PhotoPaint) {
    const { source, width: w, height: h, radius, pad, edges, clip, dim } = photo;
    const attr = (el: Element, values: Record<string, string | number>) => {
      for (const [name, value] of Object.entries(values)) {
        const text = String(value); if (el.getAttribute(name) !== text) el.setAttribute(name, text);
      }
    };
    // 不重設 viewBox：跟線條、頁面位置完全同一套邏輯單位。viewport 的範圍不能跟著某一張照片
    const column = this.root.parentElement?.parentElement;
    attr(this.root, { width: parseFloat(column?.style.width || '1'), height: parseFloat(column?.style.height || '1') });
    /* 多留的一圈用螢幕點算：預覽縮到最小 0.06 倍也還有一個點以上 */
    const spread = 20, bw = Math.abs(matrix.a) * w + Math.abs(matrix.c) * h, bh = Math.abs(matrix.b) * w + Math.abs(matrix.d) * h;
    attr(this.guard, { x: matrix.e - bw / 2 - spread, y: matrix.f - bh / 2 - spread, width: bw + 2 * spread, height: bh + 2 * spread });
    attr(this.content, { transform: `matrix(${matrix.a} ${matrix.b} ${matrix.c} ${matrix.d} ${matrix.e} ${matrix.f})` });
    if (clip) { attr(this.clipRect, clip); attr(this.clipped, { 'clip-path': `url(#${this.clipId})` }); }
    else if (this.clipped.getAttribute('clip-path') !== null) this.clipped.removeAttribute('clip-path');
    attr(this.roundRect, { x: -w / 2, y: -h / 2, width: w, height: h, rx: radius });
    if (radius) attr(this.content, { 'clip-path': `url(#${this.roundId})` });
    else if (this.content.getAttribute('clip-path') !== null) this.content.removeAttribute('clip-path');
    attr(this.image, { x: -w / 2, y: -h / 2, width: w, height: h });
    if (this.pending) attr(this.pending.images[0], { x: -w / 2, y: -h / 2, width: w, height: h });
    attr(this.shade, { x: -w / 2, y: -h / 2, width: w, height: h, opacity: dim });
    if (this.src !== source.src) {
      const urls = originalEdgeSources(source);
      if (!this.src) {
        // 第一次：沒有舊的可以頂著，直接放
        this.src = source.src;
        attr(this.image, { href: this.src });
        this.images.forEach((image,i)=>attr(image,{href:urls[i]}));
      } else this.swapTo(source.src, urls);
    } else this.dropPending();
    this.updateSeams(photo, photo.seams?.length ? originalEdgeSources(source) : []);
    const leftPad=photo.edgePads?.[0] ?? pad, rightPad=photo.edgePads?.[1] ?? pad;
    const boxes = [
      [-w / 2 - leftPad, -h / 2, leftPad * 2, h],
      [w / 2 - rightPad, -h / 2, rightPad * 2, h],
      [-w / 2 - leftPad, -h / 2 - pad, w + leftPad + rightPad, pad * 2],
      [-w / 2 - leftPad, h / 2 - pad, w + leftPad + rightPad, pad * 2],
    ];
    this.strips.forEach((strip, i) => {
      const display = edges[i] && !radius ? '' : 'none';
      if (strip.style.display !== display) strip.style.display = display;
      const [x,y,width,height] = boxes[i]; attr(strip, { x,y,width,height });
    });
  }
  /* 貼著上面那張照片的幾段：把那一段最外面一排像素往外補，藏在上面那張底下。
     兩張照片的邊各自取整到螢幕像素，縮放時會差一格，沒有補就會閃出一條白縫 */
  private updateSeams(photo: PhotoPaint, urls: string[]) {
    const { width: w, height: h } = photo, list = photo.radius ? [] : photo.seams ?? [];
    while (this.seamStrips.length > list.length) this.seamStrips.pop()!.svg.remove();
    list.forEach((s, i) => {
      let strip = this.seamStrips[i];
      if (!strip) {
        const svg = document.createElementNS(NS, 'svg'), image = document.createElementNS(NS, 'image');
        svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('overflow', 'hidden'); svg.dataset.seam = '1';
        image.setAttribute('preserveAspectRatio', 'none'); image.setAttribute('width', '1'); image.setAttribute('height', '1');
        svg.append(image); this.content.prepend(svg); this.seamStrips[i] = strip = { side: -1, svg, image };
      }
      const upright = s.side < 2, d = s.to - s.from;
      const box = upright
        ? { x: (s.side ? w / 2 : -w / 2) - s.pad, y: -h / 2 + s.from * h, width: s.pad * 2, height: d * h, viewBox: `0 ${s.from} 1 ${d}` }
        : { x: -w / 2 + s.from * w, y: (s.side === 3 ? h / 2 : -h / 2) - s.pad, width: d * w, height: s.pad * 2, viewBox: `${s.from} 0 ${d} 1` };
      for (const [name, value] of Object.entries(box)) if (strip.svg.getAttribute(name) !== String(value)) strip.svg.setAttribute(name, String(value));
      const href = urls[s.side] || ''; strip.side = s.side;
      const old = strip.image; if (old.getAttribute('href') === href) return;
      if (!old.getAttribute('href')) { old.setAttribute('href', href); return; }
      /* 換解析度時：新的那條載好才拿掉舊的，中間不會空一格 */
      const next = old.cloneNode() as SVGImageElement; next.setAttribute('href', href);
      next.addEventListener('load', () => old.remove(), { once: true }); next.addEventListener('error', () => old.remove(), { once: true });
      strip.svg.append(next); strip.image = next;
    });
  }
  remove() { this.dropPending(); this.root.remove(); }
}
