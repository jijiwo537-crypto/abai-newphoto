import assert from 'node:assert/strict';
import { webkit } from '@playwright/test';
const root = new URL(process.env.ABAI_TEST_URL || 'http://127.0.0.1:46809/');
const browser = await webkit.launch();
try {
  for (const kind of ['editable', 'layout']) {
    const p = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    p.on('dialog', async d => { console.log(kind, 'dialog:', d.message()); await d.dismiss(); });
    p.on('pageerror', e => console.log(kind, e.message));
    await p.route('**/*', route => {
      const requestUrl = new URL(route.request().url());
      if (requestUrl.origin !== root.origin) return route.abort();
      if (requestUrl.pathname === '/project-cover-fixture') return route.fulfill({contentType:'text/html', body:'<title>Project cover fixture</title>'});
      return route.continue();
    });
    await p.goto(new URL('/project-cover-fixture', root).href);
    console.log(kind, 'seeding');
    p.on('console', m => { if (m.text().startsWith('seed:')) console.log(m.text()); });
    await p.evaluate(async kind => {
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 300;
      const ctx = canvas.getContext('2d'); ctx.fillStyle = '#e8b64c'; ctx.fillRect(0, 0, 300, 300);
      ctx.fillStyle = '#218983'; ctx.fillRect(20, 30, 180, 190);
      console.log('seed: canvas');
      const data = canvas.toDataURL('image/png');
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      const photo = {bytes: await blob.arrayBuffer(), type: 'image/png'};
      console.log('seed: photo');
      const layout = kind === 'layout';
      const name = layout ? 'abai-collage' : 'abai-tools';
      const stored = layout ? 'meta' : 'draft';
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open(name);
        req.onupgradeneeded = () => {
          req.result.createObjectStore(stored);
          if (layout) req.result.createObjectStore('blobs');
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = reject;
      });
      console.log('seed: db');
      await new Promise((resolve, reject) => {
        const t = db.transaction(stored, 'readwrite'), s = t.objectStore(stored), at = Date.now() - 30000;
        t.oncomplete = resolve; t.onabort = () => reject(t.error);
        setTimeout(() => reject(Error('seed: transaction timed out')), 3000);
        if (layout) {
          const id = 'source-layout';
          s.put([{ id, at, status: 'saved' }], 'projects:index');
          s.put({ projectId: id, pages: [{ images: [{ src: data }] }], floatingImages: [], selectedRatio: '1:1', isLandscape: false, savedAt: at }, 'project:'+id);
        } else {
          const header = { id: 'editor:source', tool: 'editor', at, status: 'saved' };
          s.put([{ ...header, assets: [], files: [] }], 'projects:v1');
          s.put({ ...header, meta: { tool: 'editor', savedAt: at, state: { __histKey: 'source' } }, photo }, 'project:v1:'+header.id);
        }
      });
      db.close();
    }, kind);
    console.log(kind, 'fixture written');
    await p.goto(root.href, {waitUntil:'domcontentloaded'});
    await p.getByRole('navigation', {name:'主導覽'}).getByRole('button', {name:'專案', exact:true}).click();
    const grid = p.locator('[data-project-grid]');
    const cards = grid.locator('[data-project-card]');
    await cards.first().locator('img').waitFor();
    await cards.first().locator('img').evaluate(img => img.decode());
    console.log(kind, 'source loaded');
    const originalUrl = await cards.first().locator('img').getAttribute('src');
    await p.evaluate(() => {
      const grid = document.querySelector('[data-project-grid]');
      const original = grid.firstElementChild;
      window.firstCopyPaint = new Promise(resolve => {
        const obs = new MutationObserver(() => {
          if (grid.children.length !== 2) return;
          obs.disconnect();
          const copy = grid.firstElementChild;
          const atCommit = copy.querySelector('img')?.getAttribute('src') ?? null;
          requestAnimationFrame(() => {
            const img = copy.querySelector('img');
            resolve({ atCommit, beforePaint: img?.getAttribute('src') ?? null, decoded: Boolean(img?.complete && img.naturalWidth > 0), originalStable: grid.lastElementChild === original });
          });
        });
        obs.observe(grid, {childList:true});
      });
    });
    await cards.first().locator('[data-project-more]').click();
    await p.getByRole('menuitem', {name:'複製', exact:true}).click();
    const observed = await p.evaluate(() => Promise.race([window.firstCopyPaint, new Promise((_, reject) => setTimeout(() => reject(Error('No copy mounted, cards: '+document.querySelectorAll('[data-project-card]').length)), 4500))]));
    assert.deepEqual(observed, {atCommit:originalUrl, beforePaint:originalUrl, decoded:true, originalStable:true}, `${kind}: first paint after duplicate`);
    assert.equal(await cards.count(), 2);
    await cards.last().locator('[data-project-more]').click();
    await p.getByRole('menuitem', {name:'刪除', exact:true}).click();
    await p.waitForFunction(() => document.querySelectorAll('[data-project-card]').length === 1);
    await cards.first().locator('img').evaluate(async img => {
      await img.decode();
      const r = await fetch(img.src);
      if (!r.ok || !(await r.blob()).size) throw new Error('Removing original revoked the copy cover');
    });
    console.log('PASS', kind, 'first-frame cover, original stable, copy remains after source deleted');
    await p.close();
  }
} finally { await browser.close(); }
