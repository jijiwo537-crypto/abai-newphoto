// Vite 預覽服務啟動後，以 ABAI_TEST_URL 指向待測版本。只在測試頁停用 WebGL。
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';

const url = new URL(process.env.ABAI_TEST_URL || 'http://127.0.0.1:4173/');
const browser = await chromium.launch({ channel: process.env.CHANNEL || 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await page.route('**/*', route => new URL(route.request().url()).origin === url.origin ? route.continue() : route.abort());
  await page.addInitScript(() => {
    const context = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      return kind.includes('webgl') ? null : context.call(this, kind, ...args);
    };
  });
  await page.goto(url.href);
  const image = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 480;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#283046';
    ctx.fillRect(0, 0, 640, 480);
    ctx.fillStyle = '#fffbe1';
    for (let x = 50; x < 640; x += 120) ctx.fillRect(x, 48, 48, 384);
    return canvas.toDataURL().split(',')[1];
  });
  const [picker] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.locator('[data-home-tile="edit"]').click(),
  ]);
  await picker.setFiles({ name: 'lights.png', mimeType: 'image/png', buffer: Buffer.from(image, 'base64') });
  await page.waitForFunction(() => window.__abaiQaPreview?.()?.width === 640 && window.__abaiEditQA);
  const changes = await page.evaluate(async () => {
    const pixels = c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const frame = () => new Promise(done => requestAnimationFrame(done));
    let last;
    const results = [];
    for (const params of [
      { brightness: -23, softThreshold: 38 }, { soft: 25 }, { soft: 92 },
      { soft: 0, fringeIntensity: 95 }, { fringeIntensity: 0 },
    ]) {
      for (const [key, value] of Object.entries(params)) window.__abaiQaSetParam(key, value);
      // 等參數生效並跨過兩次繪製，另外比對現算結果，避免兩張一起停在舊畫面也通過。
      for (let i = 0; i < 60; i++) {
        await frame();
        if (Object.entries(params).every(([k, v]) => window.__abaiEditQA.params()[k] === v)) break;
      }
      await frame();
      await frame();
      const shown = pixels(window.__abaiQaPreview());
      const ref = window.__abaiQaCpuPreview();
      const fresh = pixels(ref);
      ref.width = ref.height = 0;
      results.push({
        same: shown.length === fresh.length && shown.every((x, i) => x === fresh[i]),
        changed: !last || shown.some((x, i) => x !== last[i]),
      });
      last = shown;
    }
    return results;
  });
  for (const [i, frame] of changes.entries()) {
    assert.ok(frame.same, '預覽與即時計算的結果不同，步驟 ' + i);
    assert.ok(frame.changed, '調整後仍是前一張，步驟 ' + i);
  }
  console.log('CPU 預覽在調色、柔光強度、光暈切換、關閉時逐像素相符');
} finally {
  await browser.close();
}
