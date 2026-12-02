const { chromium } = require('playwright');
const fs = require('node:fs');

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
  try {
    const page = await browser.newPage();
    await page.goto(new URL('/@vite/client', process.env.BASE_URL || 'http://127.0.0.1:4321/').href);
    const cases = await page.evaluate(async () => {
      const { distillLut } = await import('/utils/aiColorMatch.ts');
      return [2, 9, 33].map(size => {
        const count = 67;
        const source = Uint8ClampedArray.from({ length: count * 4 }, (_, i) => i % 4 === 3 ? 255 : (23 * i + Math.floor(i / 7)) % 256);
        const matched = Float32Array.from({ length: count * 3 }, (_, i) => {
          const channel = Math.floor(i / count);
          const value = source[(i % count) * 4 + channel] / 255;
          return Math.max(0, Math.min(1, value * .91 + (channel - 1) * .12));
        });
        const skip = Array.from({ length: count }, (_, i) => i % 4 === 0);
        const lut = distillLut(source, matched, count, size, i => skip[i]);
        return { size, source: [...source], matched: [...matched], skip, lut: [...lut.data] };
      });
    });
    fs.writeFileSync(process.env.OUT || '/tmp/abai-color-match-golden.json', JSON.stringify(cases));
  } finally { await browser.close(); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
