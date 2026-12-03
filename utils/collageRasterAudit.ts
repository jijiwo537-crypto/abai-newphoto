import { drawCoveredPhoto } from './coveredPhoto';

type Bounds = { x: number; y: number; w: number; h: number };

/** Use the current photo's actual crop and scale to measure WebKit's sampling
 * on an opaque canvas. Alternating channels distinguish the two axes and
 * detect when their weights cannot reproduce the two-dimensional sample. */
export function measureCollageRasterWeights(
  width: number, height: number, rect: number[], uv: number[], bounds: Bounds,
) {
  const source = document.createElement('canvas');
  const sample = document.createElement('canvas');
  try {
    source.width = width;
    source.height = height;
    const input = source.getContext('2d')!;
    const signal = input.createImageData(width, height);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * 4;
      signal.data[offset] = (x & 1) * 255;
      signal.data[offset + 1] = (y & 1) * 255;
      signal.data[offset + 2] = ((x & y) & 1) * 255;
      signal.data[offset + 3] = 255;
    }
    input.putImageData(signal, 0, 0);
    sample.width = Math.min(118, bounds.w);
    sample.height = Math.min(90, bounds.h);
    const x = bounds.x + Math.floor((bounds.w - sample.width) / 2);
    const y = bounds.y + Math.floor((bounds.h - sample.height) / 2);
    const target = sample.getContext('2d')!;
    drawCoveredPhoto(target, source, uv[0] * width, uv[1] * height, uv[2] * width, uv[3] * height,
      rect[0] - x, rect[1] - y, rect[2], rect[3]);
    const pixels = target.getImageData(0, 0, sample.width, sample.height).data;
    const sums = [0, 0, 0], peaks = [0, 0, 0], bias = [0, 0];
    let n = 0;
    for (let row = 0; row < sample.height; row += 2) for (let col = 0; col < sample.width; col += 2) {
      const u = (uv[0] + (x + col + .5 - rect[0]) / rect[2] * uv[2]) * width - .5;
      const v = (uv[1] + (y + row + .5 - rect[1]) / rect[3] * uv[3]) * height - .5;
      const ix = Math.floor(u), iy = Math.floor(v);
      if (ix < 0 || iy < 0 || ix >= width - 1 || iy >= height - 1) continue;
      const fx = u - ix, fy = v - iy;
      const red = ix & 1 ? 1 - fx : fx;
      const green = iy & 1 ? 1 - fy : fy;
      const offset = (row * sample.width + col) * 4;
      const actual = [pixels[offset], pixels[offset + 1], pixels[offset + 2]];
      const expected = [red * 255, green * 255, actual[0] * actual[1] / 255];
      bias[0] += (actual[0] - expected[0]) * (ix & 1 ? -1 : 1);
      bias[1] += (actual[1] - expected[1]) * (iy & 1 ? -1 : 1);
      for (let channel = 0; channel < actual.length; channel++) {
        const error = Math.abs(actual[channel] - expected[channel]);
        sums[channel] += error;
        peaks[channel] = Math.max(peaks[channel], error);
      }
      n++;
    }
    return { n, size: [width, height], rect, uv, quality: target.imageSmoothingQuality,
      mean: sums.map(value => +(value / Math.max(1, n)).toFixed(3)),
      max: peaks.map(value => +value.toFixed(3)),
      sourceOffset: bias.map(value => +(value / (255 * Math.max(1, n))).toFixed(4)) };
  } finally {
    source.width = source.height = sample.width = sample.height = 1;
  }
}
