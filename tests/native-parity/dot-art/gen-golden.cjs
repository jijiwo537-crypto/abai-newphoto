const { chromium } = require('playwright');
const fs = require('node:fs');

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
  try {
    const page = await browser.newPage();
    await page.goto(new URL('/@vite/client', process.env.BASE_URL || 'http://127.0.0.1:4321/').href);
    const fixtures = await page.evaluate(async () => {
      const { stretchContrast, ditherAt, toBraille } = await import('/utils/dotArtCore.ts');
      return [[4, 4], [24, 12], [18, 32]].map(([width, height]) => {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        const img = ctx.createImageData(width, height);
        for (let i = 0; i < img.data.length; i++) img.data[i] = i % 4 === 3 ? 255 : (i * 23 + Math.floor(i / 17)) % 256;
        ctx.putImageData(img, 0, 0);
        const array = c => Array.from(c.getContext('2d').getImageData(0, 0, width, height).data);
        return { rgba: Array.from(img.data), width, height, contrast: array(stretchContrast(canvas)),
          dither: array(ditherAt(canvas, width / 2, 1)),
          braille: Array.from(toBraille(canvas, 150, width / 2).join(''), c => c.charCodeAt(0) - 0x2800) };
      });
    });
    fs.writeFileSync(process.env.OUT || '/tmp/abai-dot-art-golden.json', JSON.stringify(fixtures));
  } finally { await browser.close(); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
