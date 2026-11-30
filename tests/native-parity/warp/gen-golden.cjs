const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

async function main() {
  const out = process.env.OUT || path.join(__dirname, 'out');
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  try {
    const page = await browser.newPage();
    await page.goto(new URL('/@vite/client', process.env.BASE_URL || 'http://127.0.0.1:4321/').href);
    const cases = await page.evaluate(async () => {
      const { paintSelectedWarp } = await import('/utils/selectedMotionWarp.ts');
      const { waveWarp, drawWaveBatch } = await import('/utils/waveWarp.ts');
      const proto = WebGLRenderingContext.prototype;
      const draw = proto.drawArrays;
      const upload = proto.texImage2D;
      const b64 = bytes => btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''));
      let input, reference, batchBounds;
      proto.texImage2D = function (...args) {
        upload.apply(this, args);
        if (args.length === 6 && args[5] instanceof HTMLCanvasElement) input = args[5];
      };
      proto.drawArrays = function (...args) {
        draw.apply(this, args);
        const [x, y, w, h] = batchBounds ? [0, this.drawingBufferHeight - batchBounds.h, batchBounds.w, batchBounds.h] : this.getParameter(this.VIEWPORT);
        const result = new Uint8Array(w * h * 4);
        this.readPixels(x, y, w, h, this.RGBA, this.UNSIGNED_BYTE, result);
        const topDown = new Uint8Array(result.length);
        for (let row = 0; row < h; row++) {
          topDown.set(result.subarray((h - 1 - row) * w * 4, (h - row) * w * 4), row * w * 4);
        }
        reference = { w, h, px: b64(topDown) };
      };

      const result = [];
      for (const [name, radius, amp, phase, fold, density] of [
        ['零位移', 14, 0, 0, false, 1],
        ['小數位移', 8.4, 10.5, 1.3, false, 1],
        ['摺疊＋放大', 17.2, 18, -2.6, true, 1.75],
        ['裁切＋反相位', 6, 25, Math.PI, true, 2],
      ]) {
        input = reference = undefined;
        const c = document.createElement('canvas');
        c.width = 92;
        c.height = 59;
        const g = c.getContext('2d');
        g.setTransform(density, 0, 0, density, 43, 26);
        paintSelectedWarp(g, 42, 28, radius, amp, phase, fold, surface => {
          for (let i = 0; i < 9; i++) {
            surface.fillStyle = 'rgba(' + (24 + i * 24) + ', ' + (220 - i * 20) + ', ' + (i * 28) + ', ' + (0.3 + i * 0.08) + ')';
            surface.fillRect(-46 + i * 10, -17 + (i % 4) * 7, 12, 34);
          }
        });
        if (!input || !reference) throw new Error(name + ' 沒有執行 WebGL');
        const top = Math.max(-28 / 2 - 42 * .8, -26 / density - 2 / density);
        const pixels = input.getContext('2d').getImageData(0, 0, input.width, input.height).data;
        result.push({ name, kind: 'selected', sw: input.width, sh: input.height, w: reference.w, h: reference.h,
          values: [radius, amp, phase, fold ? 1 : 0, top, density], input: b64(pixels), expected: reference.px });
      }
      const makeSource = (w, h, hue) => {
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext('2d');
        for (let y = 0; y < h; y += 3) {
          ctx.fillStyle = 'hsla(' + (hue + y * 2) + ', 55%, ' + (32 + y % 48) + '%, ' + (0.25 + (y % 15) / 20) + ')';
          ctx.fillRect(y % 7, y, w - 5, 3);
        }
        return canvas;
      };
      const pixels = canvas => b64(canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data);
      const src = makeSource(72, 41, 23);
      for (const [name, x, y, sw, sh, amp, freq, off, reveal] of [
        ['波浪完整圖', 0, 0, 72, 41, 8.5, .018, .32, 1e9],
        ['波浪局部與揭露', 7, 6, 43, 27, -4.5, .041, -.13, 21.8],
        ['波浪邊緣取樣', -3, -5, 29, 21, 3.8, .023, .17, 1e9],
      ]) {
        reference = undefined;
        const out = waveWarp(src, x, y, sw, sh, amp, freq, off, reveal);
        if (!out || !reference) throw new Error(name + ' 沒有執行 WebGL');
        result.push({ name, kind: 'wave', sw: src.width, sh: src.height, w: out.w, h: out.h,
          values: [x, y, sw, sh, out.padY, amp, freq, off, reveal, 1], input: pixels(src), expected: reference.px });
      }
      const other = makeSource(54, 39, 183);
      const jobs = [
        { src, key: 'a', dx: 5.3, dy: 9.7, amp: 4.2, freq: .027, off: -.08, alpha: .64 },
        { src: other, key: 'b', dx: 19.1, dy: 16.4, amp: -7, freq: .018, off: .32, alpha: .79 },
      ];
      const rects = jobs.map(j => {
        const pad = Math.ceil(Math.abs(j.amp)) + 2;
        return { x: Math.round(j.dx), y: Math.round(j.dy) - pad, pad };
      });
      const left = Math.min(...rects.map(r => r.x)), top = Math.min(...rects.map(r => r.y));
      batchBounds = { w: Math.max(...jobs.map((j, i) => rects[i].x + j.src.width)) - left,
        h: Math.max(...jobs.map((j, i) => rects[i].y + j.src.height + 2 * rects[i].pad)) - top };
      reference = undefined;
      drawWaveBatch(document.createElement('canvas').getContext('2d'), jobs);
      if (!reference) throw new Error('波浪合成沒有執行 WebGL');
      result.push({ name: '波浪半透明疊加', kind: 'batch', ...batchBounds, sw: src.width, sh: src.height, values: [],
        input: pixels(src), expected: reference.px, jobs: jobs.map((j, i) => ({
          sw: j.src.width, sh: j.src.height, input: pixels(j.src),
          values: [rects[i].x - left, rects[i].y - top, 0, 0, j.src.width, j.src.height,
            rects[i].pad, j.amp, j.freq, j.off, 1e9, j.alpha],
        })) });
      return result;
    });
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, 'cases.json'), JSON.stringify(cases));
    console.log('WebGL 標準答案 ' + cases.length + ' 組');
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
