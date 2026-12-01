const { chromium, webkit } = require('playwright');
const fs = require('node:fs');

async function main() {
  const browser = process.env.BROWSER === 'webkit'
    ? await webkit.launch()
    : await chromium.launch({ executablePath: process.env.CHROME_PATH });
  try {
    const page = await browser.newPage();
    await page.goto(new URL('/@vite/client', process.env.BASE_URL || 'http://127.0.0.1:4321/').href);
    const fixtures = await page.evaluate(async () => {
      const { stretchContrast, overlayLines, ditherAt, toBraille, erodedLuma, thresholdEroded, trimAt } = await import('/utils/dotArtCore.ts');
      const pixels = [[4, 4], [24, 12], [18, 32]].map(([width, height]) => {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        const img = ctx.createImageData(width, height);
        for (let i = 0; i < img.data.length; i++) img.data[i] = i % 4 === 3 ? 255 : (i * 23 + Math.floor(i / 17)) % 256;
        ctx.putImageData(img, 0, 0);
        const array = c => Array.from(c.getContext('2d').getImageData(0, 0, width, height).data);
        const base = stretchContrast(canvas);
        const lineArt = document.createElement('canvas');
        lineArt.width = width;
        lineArt.height = height;
        const lineCtx = lineArt.getContext('2d');
        const lineImg = lineCtx.createImageData(width, height);
        const lineGray = Array.from({ length: width * height }, (_, i) => (i * 61) % 256);
        for (const [i, value] of lineGray.entries()) lineImg.data.set([value, value, value, 255], i * 4);
        lineCtx.putImageData(lineImg, 0, 0);
        const overlays = [0, 1, 9, 20].map(lines => ({ lines, pixels: array(overlayLines(base, lineArt, lines)) }));
        return { rgba: Array.from(img.data), width, height, contrast: array(base), lineGray, overlays,
          dither: array(ditherAt(canvas, width / 2, 1)),
          braille: Array.from(toBraille(canvas, 150, width / 2).join(''), c => c.charCodeAt(0) - 0x2800) };
      });
      // 1000px 寬、4 的倍數高，這組專測運算，避開平台各自的縮放插值。
      const width = 1000, height = 16, chars = width / 2;
      const source = document.createElement('canvas');
      source.width = width;
      source.height = height;
      const ctx = source.getContext('2d', { willReadFrequently: true });
      const image = ctx.createImageData(width, height);
      const lineGray = [];
      for (let i = 0; i < width * height; i++) {
        const x = i % width, y = Math.floor(i / width);
        const base = Math.max(0, 250 - x % 173 * 2);
        image.data.set([base, (base + 5 * y) % 256, base, 255], i * 4);
        lineGray.push(x % 19 === 0 ? 125 : 254);
      }
      ctx.putImageData(image, 0, 0);
      const lineArt = document.createElement('canvas');
      lineArt.width = width;
      lineArt.height = height;
      const lc = lineArt.getContext('2d');
      const mask = lc.createImageData(width, height);
      lineGray.forEach((gray, i) => mask.data.set([gray, gray, gray, 255], i * 4));
      lc.putImageData(mask, 0, 0);
      const contrast = stretchContrast(source);
      const modes = [
        { kind: 'line', lines: 0, radius: 0, level: 230 },
        { kind: 'line', lines: 9, radius: 2, level: 51 },
        { kind: 'line', lines: 20, radius: 6, level: 128 },
        { kind: 'shade', lines: 0, radius: 0, level: 128 },
        { kind: 'shade', lines: 9, radius: 0, level: 128 },
        { kind: 'shade', lines: 20, radius: 0, level: 128 }
      ].map(settings => {
        const pre = overlayLines(contrast, lineArt, settings.lines);
        const rendered = settings.kind === 'line'
          ? thresholdEroded(erodedLuma(pre, settings.radius), settings.level)
          : ditherAt(pre, chars, 1);
        return { ...settings, frame: trimAt(toBraille(rendered, 128, chars)) };
      });
      return { pixels, modes: { rgba: Array.from(image.data), lineGray, width, height, cases: modes } };
    });
    fs.writeFileSync(process.env.OUT || '/tmp/abai-dot-art-golden.json', JSON.stringify(fixtures));
  } finally { await browser.close(); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
