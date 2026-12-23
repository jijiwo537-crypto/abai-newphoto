// 執行前以 ABAI_TEST_URL 指向本機 Vite。比較前後要有相同畫素，GPU 路徑也不能重配畫布。
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';

const url = new URL(process.env.ABAI_TEST_URL || 'http://127.0.0.1:4173/');
const browser = await chromium.launch({ channel: process.env.CHANNEL || 'chrome', args: ['--enable-unsafe-swiftshader'] });
try {
  for (const gpu of [true, false]) {
    const page = await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true});
    await page.route('**/*', r => new URL(r.request().url()).origin === url.origin ? r.continue() : r.abort());
    await page.addInitScript(enabled => {
      if (!enabled) {
        const get = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
          return kind.includes('webgl') ? null : get.call(this, kind, ...args);
        };
      }
      window.changes = [];
      for (const key of ['width','height']) {
        const prop = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype,key);
        Object.defineProperty(HTMLCanvasElement.prototype,key,{ ...prop, set(value) {
          if (this.closest('.art-surface')) window.changes.push([key,value]);
          prop.set.call(this,value);
        }});
      }
    },gpu);
    await page.goto(url.href);
    const file = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 640; c.height = 480;
      const g = c.getContext('2d');
      g.fillStyle = '#903035'; g.fillRect(0,0,640,480);
      g.fillStyle = '#fffcdd';
      for (let x=40;x<640;x+=80) g.fillRect(x,50,35,380);
      return c.toDataURL().split(',')[1];
    });
    const [picker] = await Promise.all([page.waitForEvent('filechooser'),page.locator('[data-home-tile="art"]').click()]);
    await picker.setFiles({name:'contrast.png',mimeType:'image/png',buffer:Buffer.from(file,'base64')});
    await page.waitForFunction(() => document.querySelector('.art-surface canvas')?.width === 640);
    await page.getByRole('button',{name:'視覺追蹤',exact:true}).click();
    const canvas = page.locator(gpu ? '.art-material-surface' : '[aria-label="視覺追蹤預覽"]');
    await canvas.waitFor({state:'visible'});
    const hold = page.locator('.art-compare');
    await hold.focus();
    const shot = async () => {
      const rect = await page.locator('.art-surface').boundingBox();
      const { x, y, width, height } = rect;
      return page.screenshot({clip:{ x:x+20, y:y+20, width:width-40, height:height-40 }});
    };
    await page.waitForFunction(() => document.querySelector('.art-vectors')?.childElementCount > 0);
    await page.evaluate(() => document.fonts.ready);
    let before = await shot();
    // 讓工具進場動畫和視窗置中完成，兩個連續畫面相同才取樣。
    for (let i = 0; i < 6; i++) {
      const next = await shot();
      if (next.equals(before)) break;
      before = next;
    }
    await page.evaluate(() => { window.changes = []; });
    await page.keyboard.down('Enter');
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.art-vectors')).visibility === 'hidden'
      || !document.querySelector('.art-vectors').childElementCount);
    const original = await shot();
    assert.ok(!original.equals(before), '對比沒有顯示原圖');
    await page.keyboard.up('Enter');
    await page.waitForFunction(() => {
      const v = document.querySelector('.art-vectors');
      return v.childElementCount > 0 && getComputedStyle(v).visibility === 'visible';
    });
    assert.ok((await shot()).equals(before), '對比放手的畫面改變');
    assert.deepEqual(await page.evaluate(() => window.changes), []);
    await page.close();
    console.log(gpu ? 'WebGL OK' : 'Canvas 2D OK');
  }
} finally { await browser.close(); }
