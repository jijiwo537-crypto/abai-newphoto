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
    await page.goto(new URL('utils/selectedMotionWarp.ts', process.env.BASE_URL || 'http://127.0.0.1:4321/').origin + '/@vite/client');
    const cases = await page.evaluate(async () => {
      const { paintSelectedWarp } = await import('/utils/selectedMotionWarp.ts');
      const proto = WebGLRenderingContext.prototype;
      const draw = proto.drawArrays;
      const upload = proto.texImage2D;
      const b64 = bytes => btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''));
      let input, reference;
      proto.texImage2D = function (...args) {
        upload.apply(this, args);
        if (args.length === 6 && args[5] instanceof HTMLCanvasElement) input = args[5];
      };
      proto.drawArrays = function (...args) {
        draw.apply(this, args);
        const [x, y, w, h] = this.getParameter(this.VIEWPORT);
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
