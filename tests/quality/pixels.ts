import { writeOpaqueCanvas } from '../../utils/canvasPixels';
import { drawCoveredPhoto } from '../../utils/coveredPhoto';

// 12 MP，含廣色域、非整數分段。逐個位元組對照整張讀出的結果。
async function check() {
  const canvas = document.createElement('canvas');
  canvas.width = 4032;
  canvas.height = 3024;
  const ctx = canvas.getContext('2d', { colorSpace: 'display-p3' })!;
  const frame = ctx.createImageData(canvas.width, canvas.height, { colorSpace: 'display-p3' });
  for (let i = 0; i < frame.data.length; i += 4) {
    frame.data[i] = (i / 4) % 241;
    frame.data[i+1] = Math.floor(i / 104) % 256;
    frame.data[i+2] = 165;
    frame.data[i+3] = 255;
  }
  ctx.putImageData(frame, 0, 0);
  const ref = ctx.getImageData(0, 0, canvas.width, canvas.height, {colorSpace:'display-p3'}).data;
  let total = 0, largest = 0, chunks = 0, differences = 0;
  const space = await writeOpaqueCanvas(ctx, {
    async append(data) {
      largest = Math.max(largest, data.length);
      chunks++;
      for (let i = 0; i < data.length; i++) if (data[i] !== ref[total++]) differences++;
      return true;
    },
    async finish(w, h, p3) { return w === canvas.width && h === canvas.height && p3 ? 'P3' : null; },
    abort() { throw Error('分段寫入失敗'); },
  });
  // 兩格共用非整數邊界，任一像素露底就失敗。
  const out = document.createElement('canvas');
  out.width = 363;
  out.height = 172;
  const g = out.getContext('2d')!;
  let holes = 0;
  for (let i = 0; i < 16; i++) {
    const x = 181 + i / 16;
    g.clearRect(0, 0, out.width, out.height);
    drawCoveredPhoto(g, canvas, 0, 0, 4032, 3024, 0, 0, x, out.height);
    drawCoveredPhoto(g, canvas, 0, 0, 4032, 3024, x, 0, out.width-x, out.height);
    const data = g.getImageData(0, 0, out.width, out.height).data;
    for (let j = 3; j < data.length; j += 4) if (data[j] !== 255) holes++;
  }
  return { space, total, largest, chunks, differences, holes };
}

if (location.protocol === 'file:' && (window as any).webkit?.messageHandlers?.report) {
  check().then(v => (window as any).report(v));
}
