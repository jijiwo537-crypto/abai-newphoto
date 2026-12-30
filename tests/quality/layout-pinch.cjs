// 使用 tests/quality/gallery.tsx 的隔離合成圖。先在 127.0.0.1:4589 啟動 Vite。
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true,
    });
    await page.route('**/layout-tiled-qa.html', async route => {
      const response = await route.fetch();
      const body = (await response.text()).replace('native-parity/scene/layout-tiled-qa.tsx', 'quality/gallery.tsx');
      await route.fulfill({ response, body });
    });
    await page.goto((process.env.BASE_URL || 'http://127.0.0.1:4589/') + 'layout-tiled-qa.html');
    await page.waitForFunction(() => window.templates);
    for (const pointer of [false, true]) for (const selected of [false, true]) {
      const result = await page.evaluate(async ({ pointer, selected }) => {
        const q = selector => document.querySelector(selector);
        const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
        const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
        window.show(1, '4:5');
        await wait(900);
        const state = () => ({
          page: q('[data-page-id]').getBoundingClientRect().width,
          layout: q('[data-layout-content-wrapper]').getBoundingClientRect().width,
          group: !!q('[data-layout-chrome-box]'), cell: !!q('[data-cell-selection-frame]'),
        });
        const tap = async () => {
          const cell = q('[data-cell-id]');
          cell.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true }));
          cell.click();
          await wait(160);
        };
        if (selected) await tap();
        async function pinch(from, to) {
          const box = q('[data-page-id]').getBoundingClientRect();
          const x = box.left + box.width / 2, y = box.top + box.height / 2;
          const target = document.elementFromPoint(x, y);
          const pair = d => [-d, d].map((offset, i) =>
            new Touch({ identifier: i + 1, target, clientX: x + offset, clientY: y }));
          const fire = (type, touches, changedTouches) => target.dispatchEvent(new TouchEvent(type, {
            bubbles: true, cancelable: true, touches, targetTouches: touches, changedTouches,
          }));
          const move = (type, d) => {
            if (pointer) target.dispatchEvent(new PointerEvent(type, {
              pointerType: 'touch', clientX: x - d, clientY: y, bubbles: true,
            }));
          };
          const first = pair(from);
          move('pointerdown', from);
          fire('touchstart', [first[0]], [first[0]]);
          fire('touchstart', first, [first[1]]);
          await frame();
          for (let i = 1; i <= 20; i++) {
            const distance = from + (to - from) * i / 20, points = pair(distance);
            move('pointermove', distance);
            fire('touchmove', points, points);
            await frame();
          }
          await frame();
          const last = pair(to);
          fire('touchend', [last[0]], [last[1]]);
          await frame();
          fire('touchend', [], [last[0]]);
          await wait(750);
        }
        const start = state();
        await pinch(40, 90);
        const peak = state();
        await pinch(90, 40);
        const end = state();
        await tap();
        return { start, peak, end, tapped: state() };
      }, { pointer, selected });
      console.log({ pointer, selected, ...result });
      const { start, peak, end, tapped } = result;
      for (const sample of [start, peak, end]) {
        assert.equal(sample.group, selected);
        assert.equal(sample.cell, false);
      }
      assert.ok(peak.layout > start.layout * 2 && end.layout < peak.layout * 0.6);
      if (selected) assert.equal(peak.page, start.page);
      else assert.ok(peak.page > start.page * 2 && end.page < peak.page * 0.6);
      assert.equal(tapped.cell, selected);
      assert.equal(tapped.group, !selected);
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
