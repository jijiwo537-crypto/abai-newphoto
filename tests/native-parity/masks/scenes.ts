import { backdropMaskDiagnostics, drawBackdropMask, drawBackdropMaskBatch, maskGeometry, type BackdropMaskLayer } from '../../../utils/backdropMasks';

export const names = ['馬賽克格子平均', '玻璃磚折射', '半透明羽化毛玻璃', '星形負片', '黑白遮罩', '熱感遮罩',
  '四層遮罩依序合成', '照片裁切與兩層遮罩', '限制有效畫布', '黑白負片'];

function canvas(w: number, h: number, opaque = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  const pixels = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    pixels.data[i] = 120 + 65 * Math.sin(x / 8 + y / 17);
    pixels.data[i + 1] = 126 + 63 * Math.cos(y / 10);
    pixels.data[i + 2] = 55 + 130 * x / w;
    pixels.data[i + 3] = opaque ? 255 : 100 + Math.round(155 * y / h);
  }
  g.putImageData(pixels, 0, 0);
  return c;
}

function testLayers() {
  const layer = (kind: string, x = 64, y = 48, w = 75, h = 57, opacity = 1): BackdropMaskLayer => ({
    kind, w, h, opacity, matrix: new DOMMatrix([.99, .12, -.12, .99, x, y]), settings: {},
  });
  const mosaic = layer('mask-mosaic'); mosaic.settings = { maskCells: 11 };
  const bricks = layer('mask-bricks'); bricks.settings = { maskCells: 8, maskRefract: 80 };
  const frost = layer('mask-frost-feather', 64, 48, 108, 88);
  frost.settings = { maskAmount: 87, maskFeather: 42, maskShape: 'circle' };
  const star = layer('mask-negative'); star.settings = { maskShape: 'star' };
  const mono = layer('mask-monochrome'); mono.settings = { maskAmount: 55 };
  const thermal = layer('mask-thermal'); thermal.settings = { maskAmount: 73 };
  const negMono = layer('mask-negative-mono');
  const layered = [
    { ...mosaic, opacity: .82 }, { ...frost, opacity: .78 }, { ...star, opacity: .64 },
    { ...bricks, matrix: new DOMMatrix([-.96,.23,.23,.96,85,55]), opacity: .9 },
  ];
  return { mosaic, bricks, frost, star, mono, thermal, negMono, layered };
}

export function clipPolygons(index: number): number[][][] | undefined {
  if (index !== 3 && index !== 6 && index !== 7 && index !== 8) return undefined;
  const { star, mosaic, mono, frost, layered } = testLayers();
  const layers = index === 3 ? [star] : index === 6 ? layered : index === 7 ? [mosaic, mono] : [frost, mosaic];
  return layers.map(layer => {
    const { kind, settings, matrix: m, w, h } = layer;
    const shape = maskGeometry(kind, settings);
    const perimeter = (count: number, radius: (n: number) => number) => Array.from({ length: count }, (_, n) => {
      const angle = -Math.PI / 2 + n * 2 * Math.PI / count;
      return [Math.cos(angle) * w / 2 * radius(n), Math.sin(angle) * h / 2 * radius(n)];
    });
    const points = shape === 'circle' ? perimeter(128, () => 1) :
      shape === 'star' ? perimeter(10, n => n % 2 ? .45 : 1) :
      [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
    return points.map(([x, y]) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f]);
  });
}

export function render(index: number) {
  const c = canvas(128, 96, index !== 2 && index !== 6 && index !== 7);
  const ctx = c.getContext('2d')!;
  const { mosaic, bricks, frost, star, mono, thermal, negMono, layered } = testLayers();
  const before = backdropMaskDiagnostics.gpuFrames;
  if (index < 6 || index === 9) {
    const l = index === 9 ? negMono : [mosaic, bricks, frost, star, mono, thermal][index];
    const m = l.matrix;
    ctx.setTransform(m.a,m.b,m.c,m.d,m.e,m.f);
    drawBackdropMask(ctx,l.kind,l.w,l.h,l.settings);
  } else if (index === 6) {
    drawBackdropMaskBatch(ctx, layered);
  } else if (index === 7) {
    const photo = canvas(128, 96, false);
    // 初始化 2D 目的畫布，對應網頁批次呼叫前已經畫好的底圖。
    drawBackdropMaskBatch(ctx,[mosaic,mono], [
      { source: photo, key: 'photo', rect:[0,0,c.width,c.height],uv:[0,0,1,1],clip:[4,5,119,82] },
    ]);
  } else {
    ctx.clearRect(105,0,23,96); ctx.clearRect(0,72,128,24);
    drawBackdropMaskBatch(ctx,[frost,mosaic],undefined,{w:105,h:72});
  }
  if (backdropMaskDiagnostics.gpuFrames === before) throw Error(names[index] + ' 未走 GPU ' + backdropMaskDiagnostics.lastError);
  return c;
}
