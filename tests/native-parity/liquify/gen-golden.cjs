const { chromium } = require('playwright');
const fs = require('node:fs');

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
  try {
    const page = await browser.newPage();
    await page.goto(new URL('/@vite/client', process.env.BASE_URL || 'http://127.0.0.1:4321/').href);
    const fixtures = await page.evaluate(async () => {
      const { createLiquifyField, liquifyDab, warpRegion } = await import('/utils/beauty/engine.ts');
      const width = 37, height = 29;
      const rgba = Uint8ClampedArray.from({ length: width * height * 4 }, (_, i) => i % 4 === 3 ? 255 : (i * 11 + Math.floor(i / 23)) % 256);
      const source = new ImageData(rgba, width, height);
      return ['push', 'bloat', 'pucker', 'restore'].map(mode => {
        const field = createLiquifyField(width, height);
        if (mode === 'restore') liquifyDab(field, 12.4, 15, 6, -2, 16, .7, 'push');
        liquifyDab(field, 12.4, 15, 6, -2, 16, .7, mode);
        const rect = { x: 3, y: 5, w: 31, h: 19 };
        const dst = new ImageData(rect.w, rect.h);
        warpRegion(source, width, height, field, dst, rect);
        return { width, height, mode, rect, rgba: [...rgba], pixels: [...dst.data], field: [...field.data] };
      });
    });
    fs.writeFileSync(process.env.OUT || '/tmp/abai-liquify-golden.json', JSON.stringify(fixtures));
  } finally { await browser.close(); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
