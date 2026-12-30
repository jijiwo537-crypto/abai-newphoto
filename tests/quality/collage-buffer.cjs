// Exercise the actual preview reset block in a browser, including transparent padding.
const {chromium} = require('playwright');
const {readFileSync} = require('node:fs');
const assert = require('node:assert/strict');
const source = readFileSync(require.resolve('../../utils/collageScene.ts'), 'utf8');
const start = source.indexOf('const resizeWidth = targetCanvas.width');
const end = source.indexOf('const frameContext=ctx', start);
assert.ok(start >= 0 && end > start);

(async () => {
  const browser = await chromium.launch({channel:'chrome'});
  try {
    const page = await browser.newPage();
    const results = await page.evaluate(block => {
      const reset = new Function('targetCanvas','ctx','backingW','backingH','bucketed',block);
      return [[80,60],[121,60],[80,89],[121,89],[30,12]].map(([w,h]) => {
        const c = document.createElement('canvas');
        c.width=80; c.height=60;
        const g=c.getContext('2d');
        g.fillStyle='#ff0000'; g.fillRect(0,0,80,60); g.translate(10,10);
        reset(c,g,w,h,true);
        const bytes=g.getImageData(0,0,w,h).data;
        return c.width===w && c.height===h && g.getTransform().isIdentity && bytes.every(v=>v===0);
      });
    }, source.slice(start,end));
    assert.deepEqual(results,[true,true,true,true,true]);
    console.log('5 canvas reset cases passed');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
