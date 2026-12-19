import { useLayoutEffect, type RefObject } from 'react';
import { isNative } from './native';
import { nativeGlass } from './nativeGlass';

const GROUP = 'home-clear-tiles';
let queue: Promise<unknown> = Promise.resolve();
const loadImage = async (url: string) => {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
};

async function mirror(tile: HTMLElement) {
  const rect = tile.getBoundingClientRect();
  const scale = Math.min(3, devicePixelRatio);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(rect.width * scale);
  canvas.height = Math.ceil(rect.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx || rect.width < 1 || rect.height < 1) throw new Error('Tile not ready');
  ctx.scale(scale, scale);
  const relative = (element: Element) => {
    const r = element.getBoundingClientRect();
    return { x: r.left - rect.left, y: r.top - rect.top, w: r.width, h: r.height };
  };
  const promo = tile.querySelector('img');
  if (promo?.complete && promo.naturalWidth) {
    const s = Math.max(rect.width / promo.naturalWidth, rect.height / promo.naturalHeight);
    const w = promo.naturalWidth * s, h = promo.naturalHeight * s;
    ctx.drawImage(promo, (rect.width - w) / 2, (rect.height - h) / 2, w, h);
    const shade = ctx.createLinearGradient(0, 0, rect.width, 0);
    [0.88, 0.855, 0.789, 0.69, 0.57, 0.44, 0.31, 0.19, 0.092, 0.025, 0].forEach((a, i) => shade.addColorStop(i * 0.08, `rgba(0,0,0,${a})`));
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, rect.width, rect.height);
  }
  const paintText = (element: Element, value: string, white = false, left?: number) => {
    if (!value) return;
    const css = getComputedStyle(element);
    const { x, y, w, h } = relative(element);
    const size = parseFloat(css.fontSize);
    const glyphWeight = css.fontVariationSettings.match(/['"]wght['"] (\d+)/)?.[1];
    ctx.font = `${glyphWeight ?? css.fontWeight} ${size}px ${css.fontFamily}`;
    ctx.fillStyle = white ? '#fff' : css.color;
    ctx.textBaseline = 'alphabetic';
    const metrics = ctx.measureText(value);
    const ascent = metrics.fontBoundingBoxAscent || size * 0.85;
    const descent = metrics.fontBoundingBoxDescent || size * 0.15;
    if ('letterSpacing' in ctx) ctx.letterSpacing = css.letterSpacing === 'normal' ? '0px' : css.letterSpacing;
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    if (css.textOverflow === 'ellipsis') {
      while (value.length > 1 && ctx.measureText(value).width > w) value = value.endsWith('…') ? value.slice(0, -2) + '…' : value.slice(0, -1) + '…';
    }
    ctx.fillText(value, left ?? x, y + (h + ascent - descent) / 2);
    ctx.restore();
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  };
  const edit = tile.dataset.homeTile === 'edit';
  for (const element of tile.querySelectorAll<HTMLElement>('[data-ht]')) {
    if (element.dataset.ht === 'icon') {
      const glyph = element.matches('.material-symbols-outlined') ? element : element.querySelector('.material-symbols-outlined');
      if (glyph) paintText(glyph, glyph.textContent?.trim() ?? '', edit);
      else {
        const shape = element.querySelector('span[aria-hidden]');
        if (!shape) continue;
        const css = getComputedStyle(shape);
        const url = (css.maskImage || css.webkitMaskImage).match(/^url\(["']?(.*?)["']?\)$/)?.[1];
        if (!url) continue;
        const r = relative(shape);
        const mask = await loadImage(url);
        const scratch = document.createElement('canvas');
        scratch.width = Math.ceil(r.w * scale); scratch.height = Math.ceil(r.h * scale);
        const ink = scratch.getContext('2d')!;
        ink.drawImage(mask, 0, 0, scratch.width, scratch.height);
        ink.globalCompositeOperation = 'source-in'; ink.fillStyle = css.color;
        ink.fillRect(0, 0, scratch.width, scratch.height);
        ctx.drawImage(scratch, r.x, r.y, r.w, r.h);
      }
    } else if (element.dataset.ht === 'pill') {
      const r = relative(element);
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, r.h / 2); ctx.fill();
      paintText(element, element.firstChild?.textContent?.trim() ?? '', false, r.x + parseFloat(getComputedStyle(element).paddingLeft));
      const glyphArrow = element.querySelector('.material-symbols-outlined');
      if (glyphArrow) paintText(glyphArrow, glyphArrow.textContent?.trim() ?? '');
      const arrow = element.querySelector('svg');
      if (arrow) {
        const clone = arrow.cloneNode(true) as SVGSVGElement;
        clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        clone.style.color = getComputedStyle(arrow).color;
        const image = await loadImage(`data:image/svg+xml,${encodeURIComponent(clone.outerHTML)}`);
        const ar = relative(arrow);
        ctx.drawImage(image, ar.x, ar.y, ar.w, ar.h);
      }
    } else paintText(element, element.textContent?.trim() ?? '', edit);
  }
  return { kind: 'home-clear-tile', x: rect.x, y: rect.y, w: rect.width, h: rect.height,
    radius: parseFloat(getComputedStyle(tile).borderTopLeftRadius), artwork: canvas.toDataURL('image/png').split(',')[1] };
}

// Web still owns layout, input, focus, and the original entrance. The native
// treatment only replaces the settled surfaces; scrolling uses the web view
// rather than putting UIKit gesture interceptors over the homepage.
export function useNativeHomeTiles(ref: RefObject<HTMLDivElement | null>, active: boolean, promo?: string) {
  useLayoutEffect(() => {
    const scroll = ref.current;
    if (!isNative() || !active || !scroll) return;
    let disposed = false;
    let generation = 0;
    let away = scroll.scrollTop > 1;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = (delay = 140) => {
      clearTimeout(timer);
      const id = ++generation;
      scroll.classList.remove('home-native-clear-tiles');
      queue = queue.catch(() => {}).then(async () => (await nativeGlass())?.hide({ group: GROUP, animate: false })).catch(() => {});
      if (scroll.scrollTop > 1 || document.hidden) return;
      timer = setTimeout(() => {
        queue = queue.catch(() => {}).then(async () => {
          if (disposed || generation !== id || scroll.scrollTop > 1 || document.documentElement.classList.contains('booting')) return;
          const bridge = await nativeGlass();
          if (!(await bridge?.available?.())?.liquid) return;
          await document.fonts.ready;
          const elements = Array.from(scroll.querySelectorAll<HTMLElement>('[data-home-tile]'));
          if (elements.length !== 8 || elements.some(el => getComputedStyle(el).transform !== 'none')) return;
          const items = await Promise.all(elements.map(mirror));
          if (disposed || generation !== id) return;
          await bridge.show({ group: GROUP, items, animate: false });
          if (disposed || generation !== id) { await bridge.hide({ group: GROUP, animate: false }); return; }
          scroll.classList.add('home-native-clear-tiles');
        }).catch(() => {});
      }, delay);
    };
    const changed = () => schedule();
    const scrolled = () => {
      const next = scroll.scrollTop > 1;
      if (next !== away) { away = next; schedule(); }
    };
    const boot = new MutationObserver(() => schedule(950));
    boot.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    scroll.addEventListener('scroll', scrolled, { passive: true });
    window.addEventListener('resize', changed);
    document.addEventListener('visibilitychange', changed);
    schedule(950);
    return () => {
      disposed = true;
      clearTimeout(timer);
      boot.disconnect();
      scroll.removeEventListener('scroll', scrolled);
      window.removeEventListener('resize', changed);
      document.removeEventListener('visibilitychange', changed);
      scroll.classList.remove('home-native-clear-tiles');
      queue = queue.catch(() => {}).then(async () => (await nativeGlass())?.hide({ group: GROUP, animate: false })).catch(() => {});
    };
  }, [ref, active, promo]);
}
