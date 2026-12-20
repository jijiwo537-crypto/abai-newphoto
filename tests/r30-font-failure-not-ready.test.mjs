/* R30：載入失敗不能記成「已就緒」。拿 utils/fonts.ts 真正的程式（打包、換成假的 document／navigator），
   驗證：字體 CSS 離線失敗 → 不算載入、下次會再抓；斜體在離線失敗 → 不記答案、下次再問；
   斜體在連線時失敗（Google 回 400＝這個家族沒斜體）→ 才記成「沒有斜體」。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';

const out = buildSync({
  entryPoints: [new URL('../utils/fonts.ts', import.meta.url).pathname],
  bundle: true, write: false, format: 'esm', platform: 'neutral', target: 'es2020',
  define: { 'import.meta.env.BASE_URL': '"/"', 'import.meta.env.DEV': 'false', 'import.meta.env.PROD': 'true' },
  loader: { '.json': 'json', '.png': 'empty', '.woff2': 'empty' },
  logLevel: 'silent',
});
const code = out.outputFiles[0].text;

const links = [];
const fakeLink = () => { const l = { rel: '', href: '', onload: null, onerror: null, removed: false, remove() { this.removed = true; } }; return l; };
const nav = { onLine: true }; Object.defineProperty(globalThis, 'navigator', { value: nav, configurable: true, writable: true });
globalThis.window = globalThis; globalThis.addEventListener = () => {}; globalThis.dispatchEvent = () => true;
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.document = {
  createElement: (t) => (t === 'link' ? fakeLink() : { getContext: () => null, style: {}, setAttribute() {}, appendChild() {}, sheet: null, textContent: '' }),
  head: { appendChild: (l) => { links.push(l); return l; } },
  body: { appendChild: () => {} },
  querySelector: () => null, querySelectorAll: () => [], getElementById: () => null,
  fonts: { add: () => {}, load: async () => [], check: () => true, ready: Promise.resolve() },
  addEventListener: () => {},
  documentElement: { lang: '', style: {}, setAttribute() {}, classList: { add() {}, remove() {} } },
};
const F = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
const tick = () => new Promise(r => setTimeout(r, 0));
const googleLinks = (fam) => links.filter(l => l.href.includes('family=' + encodeURIComponent(fam).replace(/%20/g, '+')) && !l.href.includes('ital'));
const italicLinks = (fam) => links.filter(l => l.href.includes('family=' + encodeURIComponent(fam).replace(/%20/g, '+')) && l.href.includes('ital'));
const pickGoogle = () => F.FONTS.map(f => f.name ?? f).find(n => typeof n === 'string' && /^[A-Za-z ]+$/.test(n) && n !== F.DEFAULT_FONT && n !== F.SYMBOL_FONT);

test('字體 CSS 離線抓不到：不算已載入，下次用到會再抓', async () => {
  const fam = pickGoogle(); assert.ok(fam, '找不到可用的 Google 字體名稱');
  const p1 = F.ensureFont(fam); await tick();
  const l1 = googleLinks(fam); assert.equal(l1.length, 1, '第一次應插一張 CSS');
  l1[0].onerror(); await p1;
  assert.equal(F.fontCssLoaded(fam), false, '失敗後不能記成已載入');
  assert.equal(l1[0].removed, true, '失敗的那張要拿掉');
  const p2 = F.ensureFont(fam); await tick();
  const l2 = googleLinks(fam); assert.equal(l2.length, 2, '第二次應重新抓');
  l2[1].onload(); await p2;
  assert.equal(F.fontCssLoaded(fam), true, '網路回來、載到了才算已載入');
});

test('斜體離線失敗：不記答案，下次再問', async () => {
  const fam = F.FONTS.map(f => f.name ?? f).filter(n => typeof n === 'string' && /^[A-Za-z ]+$/.test(n))[3];
  nav.onLine = false;
  const p1 = F.ensureItalic(fam); await tick();
  const l1 = italicLinks(fam); assert.equal(l1.length, 1);
  l1[0].onerror(); assert.equal(await p1, false);
  assert.equal(F.knownItalic(fam), undefined, '離線失敗不是答案');
  nav.onLine = true;
  const p2 = F.ensureItalic(fam); await tick();
  const l2 = italicLinks(fam); assert.equal(l2.length, 2, '連線後再問一次');
  l2[1].onload(); assert.equal(await p2, true);
  assert.equal(F.knownItalic(fam), true);
});

test('斜體在連線時失敗（家族沒有斜體）：記成沒有，不再重問', async () => {
  nav.onLine = true;
  let fam, p1;
  for (const c of F.FONTS.map(f => f.name ?? f).filter(n => typeof n === 'string' && /^[A-Za-z ]+$/.test(n)).slice(5)) {
    if (F.knownItalic(c) !== undefined) continue;
    const p = F.ensureItalic(c); await tick(); if (italicLinks(c).length) { fam = c; p1 = p; break; }
  }
  assert.ok(fam, '找不到會去 Google 問斜體的字體');
  italicLinks(fam)[0].onerror(); assert.equal(await p1, false);
  assert.equal(F.knownItalic(fam), false);
  assert.equal(await F.ensureItalic(fam), false); await tick();
  assert.equal(italicLinks(fam).length, 1, '已知沒有斜體就不再抓');
});
