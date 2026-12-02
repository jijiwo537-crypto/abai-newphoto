const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

async function main() {
  const out = process.env.OUT || path.join(__dirname, 'out');
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    const page = await browser.newPage();
    await page.goto(new URL('/@vite/client', process.env.BASE_URL || 'http://127.0.0.1:4321/').href);
    const cases = await page.evaluate(async () => {
      const { names, render, clipPolygons } = await import('/tests/native-parity/masks/scenes.ts');
      // 裁切案例先跑：WebGL 中間貼圖會重用，裁切範圍外可能留著上一組的像素。
      return [8, ...names.keys()].filter((i, order) => i !== 8 || order === 0).map(i => {
        const name = names[i];
        const c = render(i);
        const pixels = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        // Final Canvas2D clip coverage can differ by one pixel across rasterizers.
        const clip = clipPolygons(i);
        return { i, name, clip, w: c.width, h: c.height, expected: btoa(Array.from(pixels, b => String.fromCharCode(b)).join('')) };
      }).sort((a, b) => a.i - b.i);
    });
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out,'cases.json'),JSON.stringify(cases));
    console.log('遮罩 WebGL 標準答案 ' + cases.length + ' 組');
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
