import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { build } from 'esbuild';
// 只要 layoutBox 那一段（整個 layoutLogic 會連帶把編輯器都打包進來）
const box = { name: 'box', setup(b) {
  b.onResolve({ filter: /layoutLogic$/ }, () => ({ path: 'box', namespace: 'box' }));
  b.onLoad({ filter: /.*/, namespace: 'box' }, () => { const src = fs.readFileSync(new URL('../utils/layoutLogic.ts', import.meta.url), 'utf8'), i = src.indexOf('export const layoutBox'); return { contents: src.slice(i, src.indexOf('\n};', i) + 3), loader: 'ts' }; });
} };
const load = async f => { const r = await build({ entryPoints: [new URL('../utils/' + f, import.meta.url).pathname], bundle: true, write: false, format: 'esm', platform: 'node', plugins: [box] });
  return import(`data:text/javascript;base64,${Buffer.from(r.outputFiles[0].text).toString('base64')}`); };
const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const { chooseSnap, snapCandidate, SNAP_RELEASE } = await load('dragSnap.ts');
const M = await load('crosspagePageMorph.ts');
const S = await load('crosspageSheetMotion.ts');
const num = n => Number(new RegExp(`${n}\\s*=\\s*(\\d+)`).exec(read('utils/crosspageNativeControls.ts'))[1]);
const PAGE_BUTTON = num('PAGE_BUTTON'), PLUS_BUTTON = num('PLUS_BUTTON');

test('吸附：貼最近的線、貼住後拖遠才放、兩條差不多近不來回跳', () => {
  const at = (x, held) => chooseSnap([snapCandidate('l', 100, x), snapCandidate('l', 104, x)], 6, held);
  assert.equal(at(99).line, 100); assert.equal(at(105).line, 104); assert.equal(chooseSnap([snapCandidate('l', 100, 107)], 6), null);
  const key = at(99).key;
  assert.equal(at(102.4, key).line, 100, '另一條只近一點點：留在原本那條');
  assert.equal(at(103.9, key).line, 104, '明顯更近才換');
  const one = x => chooseSnap([snapCandidate('l', 100, x)], 6, key);
  assert.equal(one(100 + 6 * SNAP_RELEASE - .1).line, 100); assert.equal(one(100 + 6 * SNAP_RELEASE + .1), null);
});
test('吸附來回抖動 1 點：貼住的線不會一直換', () => {
  let held = null, changes = 0;
  for (let i = 0; i < 200; i++) { const c = chooseSnap([snapCandidate('l', 100, 105.6 + Math.sin(i) * .9)], 6, held), k = c?.key ?? null; if (k !== held) changes++; held = k; }
  assert.ok(changes <= 1, `換了 ${changes} 次`);
});
test('換比例：第一刻就是切換前的樣子，最後一刻就是新的樣子，中間單調', () => {
  const a = { w: 327.4, h: 582 }, b = { w: 382, h: 382 }, l = { id: 'l', ratio: '9:16', t: { x: 12, y: -20, scale: .8 } }, k0 = 1.1, k1 = .9;
  const from = M.layoutLook(l, a, k0), to = M.layoutLook(l, b, k1), m = { from: { w: a.w * k0, h: a.h * k0 }, k0, looks: new Map() };
  let last = -1;
  for (let i = 0; i <= 20; i++) {
    const q = i / 20, k = k0 + (k1 - k0) * q, size = M.morphPageSize(m, b, k1, k, q), r = M.layoutMorph(from, l, b, size, k1, k, q), own = M.layoutLook(l, b, 1);
    const w = own.w * r.f * k, x = (own.x + r.x - (size.w - b.w) / 2) * k, y = (own.y + r.y - (size.h - b.h) / 2) * k;
    for (const [v, s, e] of [[w, from.w, to.w], [x, from.x, to.x], [y, from.y, to.y], [size.w * k, m.from.w, b.w * k1], [size.h * k, m.from.h, b.h * k1]]) assert.ok(Math.abs(v - (s + (e - s) * q)) < 1e-6);
    assert.ok(q > last); last = q;
  }
  for (const [p, q] of [[a, b], [a, { w: 368, h: 207 }], [b, a]]) assert.ok(Math.abs(M.pageObjectScale(p, q) * M.pageObjectScale(q, p) - 1) < 1e-9, '切過去再切回來大小還原');
});
test('欄位升降：網頁、預覽、原生同一條曲線同一個時間，比以前（420 毫秒）快', () => {
  assert.ok(S.CROSS_SHEET_MS >= 250 && S.CROSS_SHEET_MS <= 350);
  let p = 0; for (let i = 1; i <= 100; i++) { const v = S.crossEase(i / 100); assert.ok(v > p - 1e-9 && v <= 1 + 1e-9); p = v; } assert.equal(S.crossEase(0), 0); assert.equal(S.crossEase(1), 1);
  assert.ok(S.crossEase(.5) > .75, '先快後慢');
  assert.ok(S.CROSS_DOCK_ENTER.delay + S.CROSS_DOCK_ENTER.duration <= S.CROSS_SHEET_MS, '欄位降完時工具列已經就位');
  assert.doesNotMatch(read('components/CrosspageChrome.css'), /420ms/);
  assert.match(read('utils/crosspageNativeSheet.ts'), /CROSS_SHEET_CURVE/);
});
test('頁面下面兩顆按鈕比右邊加號小，摸得到的範圍仍有 44 點', () => {
  assert.ok(PAGE_BUTTON <= PLUS_BUTTON * .75);
  const css = read('components/CrosspageChrome.css'), n = Number(/\.cross-page-menu,\s*\.cross-page-grip\s*\{[^}]*?width:\s*(\d+)px/.exec(css)[1]); assert.equal(n, PAGE_BUTTON);
  assert.match(read('ios/App/App/NativeGlassPlugin.swift'), /minimumHitSize/);
});
test('預覽清晰度：照片少給 2 倍、照片多照舊，記憶體有上限', async () => {
  const src = read('utils/previewCopies.ts'), body = /export function sharpNeed\(need: number, photos: number\): number \{([\s\S]*?)\n\}/.exec(src)[1];
  const sharpNeed = new Function('PREVIEW_HIGH', 'PREVIEW_MID', 'need', 'photos', body).bind(null, 3072, 2048);
  assert.equal(sharpNeed(1920, 3), 3072 * .97); assert.equal(sharpNeed(1920, 10), 2048 * .97); assert.equal(sharpNeed(400, 10), 800);
  assert.equal(sharpNeed(1920, 20), 1920); assert.equal(sharpNeed(5000, 1), 5000); assert.equal(sharpNeed(0, 1), 0);
  const mb = (long) => long * long * .75 * 4 / 2 ** 20; let worst = 0;
  for (let n = 1; n <= 16; n++) worst = Math.max(worst, n <= 4 ? n * mb(3072) : 4 * mb(3072) + (n - 4) * mb(2048));
  assert.ok(worst <= 262, `最多 ${worst.toFixed(0)}MB`);
});

test('連線發光的條帶只有光、不含線本體（分塊存檔接縫、斜線硬邊）', async () => {
  const strokes = [], ctx = { m: { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }, shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0, stack: [],
    getTransform() { return { ...this.m }; }, setTransform(a, b, c, d, e, f) { this.m = { a, b, c, d, e, f }; },
    save() { this.stack.push([this.m, this.shadowOffsetX]); }, restore() { [this.m, this.shadowOffsetX] = this.stack.pop(); },
    beginPath() {}, moveTo(x) { this.x = x; }, lineTo() {}, setLineDash() {}, translate() {}, rotate() {}, drawImage() {},
    stroke() { strokes.push({ x: this.x + this.m.e, shadow: this.x + this.m.e + this.shadowOffsetX, blur: this.shadowBlur }); } };
  const had = globalThis.document; globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
  try {
    const { LinkGlowTiles } = await load('linkGlowTiles.ts');
    new LinkGlowTiles().draw(ctx, 10, 10, 110, 60, 3, '#fff', false);
    assert.equal(strokes.length, 3);
    for (const s of strokes) { assert.ok(s.x < -1000, '線本體要在畫布外'); assert.ok(s.shadow > 0 && s.shadow < 200, '光要落在條帶裡'); assert.ok(s.blur > 0); }
  } finally { globalThis.document = had; }
});
