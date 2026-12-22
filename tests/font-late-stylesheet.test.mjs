/* 剛開 App 就用到文字：字體的樣式表還沒到之前，fonts.check 會回假的「可以」（真 WebKit 量過：check=true、清單裡沒有）。
   以前那時候量到的大小整段使用期間都不作廢 → 匯出的字跟之後差 2～4 像素（29,414 個像素不同）。
   驗證：沒登記的預設字體不能直接認領；樣式表一到就通知大家作廢、只通知一次；等字體時要用那段字本身去等。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';

const out = buildSync({
  stdin: { contents: `export * from './utils/fonts.ts'; export { onFontForgotten } from './utils/fontForget.ts';`, resolveDir: new URL('..', import.meta.url).pathname, loader: 'ts' },
  bundle: true, write: false, format: 'esm', platform: 'neutral', mainFields: ['module', 'main'],
  define: { 'import.meta.env.BASE_URL': '"/"', 'import.meta.env.DEV': 'false', 'import.meta.env.PROD': 'true' },
  loader: { '.json': 'json', '.png': 'empty', '.woff2': 'empty' }, logLevel: 'silent',
});
let n = 0;
const load = async ({ faces = [], loadedClass = true } = {}) => {
  const links = [], asked = [];
  const list = faces.map(family => ({ family }));
  const fonts = { check: () => true, load: async (css, text) => { asked.push([css, text]); return []; }, ready: Promise.resolve(), addEventListener() {}, add() {}, [Symbol.iterator]: () => list[Symbol.iterator]() };
  globalThis.window = globalThis; globalThis.addEventListener = () => {}; globalThis.dispatchEvent = () => true;
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.document = {
    fonts, documentElement: { lang: '', style: {}, setAttribute() {}, classList: { contains: c => loadedClass && c === 'fonts-loaded', add() {}, remove() {} } },
    createElement: () => ({ style: {}, setAttribute() {}, appendChild() {}, getContext: () => null, remove() {} }), getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
    head: { appendChild: l => { links.push(l); return l; } }, body: { appendChild() {} }, addEventListener() {},
  };
  const m = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text + `\n//${++n}`).toString('base64'));
  return { m, links, asked, list };
};

test('預設字體還沒登記：check 回「可以」也不能直接認領，要等樣式表', async () => {
  const { m, links } = await load();
  let done = false; const p = m.ensureFont(m.DEFAULT_FONT).then(() => { done = true; });
  await new Promise(r => setTimeout(r, 5));
  assert.equal(done, false); assert.equal(m.fontCssLoaded(m.DEFAULT_FONT), false);
  assert.equal(links.length, 1);
  links[0].onload(); await p;
  assert.equal(m.fontCssLoaded(m.DEFAULT_FONT), true);
});

test('預設字體已經在清單裡：直接認領，不再插一張樣式表', async () => {
  const { m, links } = await load({ faces: ['"Noto Sans TC"'] });
  await m.ensureFont(m.DEFAULT_FONT);
  assert.equal(links.length, 0); assert.equal(m.fontCssLoaded(m.DEFAULT_FONT), true);
});

test('樣式表一到就通知作廢：只有這個字體的、而且只通知一次', async () => {
  const { m, links } = await load();
  const calls = [];
  m.onFontForgotten(mine => calls.push([mine('400 128px "Noto Sans TC", sans-serif\u0002拼圖'), mine('400 128px "Huninn", sans-serif\u0002拼圖')]));
  const p = m.ensureFont(m.DEFAULT_FONT);
  assert.deepEqual(calls, []);
  links[0].onload(); await p;
  assert.deepEqual(calls, [[true, false]]);
  await m.ensureFont(m.DEFAULT_FONT); links[0].onload();
  assert.equal(calls.length, 1);
});

test('匯出前等字體：用那段字本身去等（中文字體拆成一百多份）', async () => {
  const { m, asked } = await load({ faces: ['Noto Sans TC'] });
  await m.waitForFont(m.DEFAULT_FONT, 700, false, '拼圖 ABAI');
  assert.ok(asked.some(([css, text]) => css === '700 64px "Noto Sans TC"' && text === '拼圖 ABAI'));
});
