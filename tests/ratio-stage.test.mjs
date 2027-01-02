/* 切換比例的動畫：位置、曲線、半路接著走（畫面逐像素比對在 tests/native-parity/scene/ratio.cjs） */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
const out = await build({ stdin: { contents: "export * from './utils/ratioStage'; export { layoutGeometry } from './utils/collageGeometry';", resolveDir: process.cwd(), loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'browser', logLevel: 'error', plugins: [{ name: '只測位置，不載入畫圖的那幾支', setup(b) {
  b.onResolve({ filter: /\/(collagePatternPaint|holeShapes)$/ }, a => ({ path: a.path, namespace: 'stub' }));
  b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: "export const drawTextShape=()=>{},fillShapePath=()=>{},isTextHole=()=>false,holeGlyph=()=>'',glyphInk=()=>({w:0,h:0}),glowAmount=v=>v/100,glowFromUi=v=>v*3,segDist=()=>1e9,nearestGlowSwatch=c=>c,linkEdges=l=>l.slice(1).map((b,i)=>[l[i],b]);" }));
} }] });
const { ratioEase, mixPose, ratioBlock, planRatio, RATIO_CURVE, layoutGeometry } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));

test('曲線：起步柔、到定位也柔、一直往前', () => {
  assert.equal(ratioEase(0), 0); assert.equal(ratioEase(1), 1); let last = 0;
  for (let i = 1; i <= 200; i++) { const v = ratioEase(i / 200); assert.ok(v >= last); last = v; const u = i / 200, old = (1 - (1 + 6.5 * u) * Math.exp(-6.5 * u)) / (1 - 7.5 * Math.exp(-6.5)); assert.ok(Math.abs(v - old) < .012); }
  assert.ok(ratioEase(.01) < .01); assert.ok(1 - ratioEase(.98) < .002); assert.equal(RATIO_CURVE.length, 4);
});
const scene = (layout, from, to, more = {}) => {
  const g = layoutGeometry(layout, 1000, 1250, 35, from), n = layoutGeometry(layout, 1000, 1250, 35, to), k = 300 / g.cw;
  const pose = { box: [20, 30, 300, g.ch * k], g, image: { x: 0, y: 0, w: Math.max(g.iw, g.ih * .8), h: Math.max(g.ih, g.iw * 1.25) }, holes: {}, objects: { o: [g.cw / 2, g.ch / 2] } };
  return { layout, region: null, baseW: 1000, baseH: 1250, gs: 1, now: pose, seen: pose, to: n, boxB: [10, 20, 320, n.ch * 320 / n.cw], origin: [0, 100], dpr: 3, maskColor: '#A8C3E6', patternType: 'none', dotColor: '#fff', dotGap: 20, dotSize: 40, dotSquash: 50, stripeN: 8, stripeDir: 'v', stripeA: '#fff', stripeB: '#000', holes: [], holeType: 'circle', customText: '', holeAngle: 0, sizeOf: () => 40, inside: () => true, objects: [], ...more };
};
const find = (nodes, id) => { for (const n of nodes) { if (n.id === id) return n; const k = find([...(n.kids ?? []), ...(n.mask ?? [])], id); if (k) return k; } return null; };
test('照片和色塊：每一刻都接得剛剛好，沒有縫也不超出整張', () => {
  for (const layout of ['mask-right', 'mask-left', 'mask-top', 'mask-bottom']) for (const [a, b] of [['4:5', '9:16'], ['1:1', '16:9'], ['9:16', '1:1']]) {
    const p = planRatio(scene(layout, a, b)); assert.notEqual(typeof p, 'string'); const page = p.nodes[0], pic = find(p.nodes, '照片區'), block = find(p.nodes, '色塊'), photo = find(p.nodes, '照0:0'), cell = find(p.nodes, '格0:0'); assert.ok(photo.plate.crop[2] > 0 && photo.plate.crop[3] > 0);
    for (let i = 0; i <= 40; i++) { const e = i / 40, at = n => n.a.map((v, j) => v + (n.b[j] - v) * e), P = at(page), A = at(pic), B = at(block), F0 = at(photo), c = photo.plate.crop, F = [F0[0] + c[0] * F0[2], F0[1] + c[1] * F0[3], c[2] * F0[2], c[3] * F0[3]], C = at(cell), eps = 1e-6;
      const side = layout === 'mask-right' || layout === 'mask-left' ? 0 : 1, [first, second] = A[side] < B[side] ? [A, B] : [B, A];
      assert.ok(first[side] + first[side + 2] >= second[side] - eps, `${layout} ${a}→${b} 第 ${i} 格有縫`);
      assert.ok(Math.min(A[0], B[0]) <= P[0] + .5 && Math.max(A[0] + A[2], B[0] + B[2]) >= P[0] + P[2] - .5);
      assert.ok(C[0] <= A[0] + .6 && C[1] <= A[1] + .6 && C[0] + C[2] >= A[0] + A[2] - .6 && C[1] + C[3] >= A[1] + A[3] - .6 && F[0] <= A[0] + .6 && F[1] <= A[1] + .6 && F[0] + F[2] >= Math.min(A[0] + A[2], P[0] + P[2]) - 1.4 && F[1] + F[3] >= Math.min(A[1] + A[3], P[1] + P[3]) - 1.4, `${layout} ${a}→${b} 第 ${i} 格照片沒蓋滿`); }
  }
});
test('半路改按別的比例：從現在的樣子接著走，不會跳', () => {
  const s = scene('mask-right', '4:5', '9:16'), first = planRatio(s), e = .37, mid = mixPose(first.start, first.end, e), g2 = layoutGeometry('mask-right', 1000, 1250, 35, '1:1');
  const next = planRatio({ ...s, now: { ...first.end }, seen: mid, to: g2, boxB: [10, 60, 340, 340] });
  for (const id of ['整張', '照片區', '色塊', '照0:0']) { const a = find(first.nodes, id), b = find(next.nodes, id); a.a.forEach((v, j) => assert.ok(Math.abs(v + (a.b[j] - v) * e - b.a[j]) < 1.1, `${id} 跳了 ${Math.abs(v + (a.b[j] - v) * e - b.a[j])}`)); }
  assert.deepEqual(mixPose(first.start, first.end, 0).box, first.start.box); const end = mixPose(first.start, first.end, 1); end.box.forEach((v, i) => assert.ok(Math.abs(v - first.end.box[i]) < 1e-9)); assert.ok(Math.abs(end.g.mw - first.end.g.mw) < 1e-6);
});
test('超出遮罩就整顆不畫的圖案：半路在同一刻出現', () => {
  const p = planRatio(scene('mask-right', '9:16', '16:9', { holes: [{ id: 'h', x: 30, y: 400, side: 'mask' }], inside: (h, w) => h.x + 60 < w && w > 420 })), n = find(p.nodes, '洞:h');
  assert.ok(!n || !n.on || n.on.length === 49);
});
test('圖案發光：光墊在圖案底下、跟著同一顆走，一樣的共用一張圖', () => {
  assert.equal(ratioBlock({ layout: 'mask-right', patternType: 'none', linkMode: 'none', glowMode: 'image', holes: [1], region: null, video: false }), '');
  const holes = [{ id: 'a', x: 200, y: 300, side: 'image' }, { id: 'b', x: 350, y: 700, side: 'both' }], s = scene('mask-right', '4:5', '9:16', { holes }), off = planRatio(s), on = planRatio({ ...s, glow: { amount: 50, color: '#ff0000' } });
  assert.equal(on.sprites.length, off.sprites.length + 1); const list = find(on.nodes, '照片上的圖案').kids, first = list.findIndex(n => !n.id.startsWith('光')); assert.ok(first >= 2 && list.slice(first).every(n => !n.id.startsWith('光')));
  for (const n of list.slice(0, first)) { const body = list.find(m => m.id === n.id.slice(1)); for (const e of [0, .3, 1]) { const mid = m => [0, 1].map(j => { const v = i => m.a[i] + (m.b[i] - m.a[i]) * e; return v(j) + v(j + 2) / 2; }), x = mid(n), y = mid(body); assert.ok(Math.hypot(x[0] - y[0], x[1] - y[1]) < 1, '光跟圖案分開了'); } }
});
test('圖案連線：兩端整路都黏著圖案、線在圖案底下；沒選顏色的在遮罩上挖穿，選了的畫上去', () => {
  const s0 = { layout: 'mask-right', patternType: 'none', linkMode: 'solid', glowMode: 'off', holes: [1], region: null, video: false }; assert.equal(ratioBlock(s0), ''); assert.equal(ratioBlock({ ...s0, patternType: 'dots', linkColor: '#ff0000' }), '');
  const holes = [{ id: 'a', x: 100, y: 300, side: 'both' }, { id: 'b', x: 150, y: 700, side: 'both' }], s = scene('mask-right', '4:5', '9:16', { holes }), p = planRatio({ ...s, link: { dash: false, color: null } }), c = planRatio({ ...s, link: { dash: true, color: '#ff0000' } });
  const kids = find(p.nodes, '照片上的圖案').kids, n = kids[0]; assert.equal(n.id, '線圖:a>b');
  for (const e of [0, .4, 1]) { const at = (a, b) => a + (b - a) * e; for (const [i, id] of [[0, 'a'], [2, 'b']]) { const q = find(p.nodes, `圖:${id}`), x = [0, 1].map(j => at(q.a[j], q.b[j]) + at(q.a[j + 2], q.b[j + 2]) / 2), y = [0, 1].map(j => at(n.lines.a[0][i + j], n.lines.b[0][i + j])); assert.ok(Math.hypot(x[0] - y[0], x[1] - y[1]) < 1, '線沒黏著圖案'); } }
  const lit = find(planRatio({ ...s, link: { dash: false, color: null }, glow: { amount: 50, color: '#00ff00' } }).nodes, '照片上的圖案').kids.map(k => k.id); assert.equal(lit.filter(i => i.startsWith('線光')).length, 3); assert.ok(lit.findLastIndex(i => i.startsWith('線光')) < lit.indexOf('線圖:a>b') && lit.indexOf('線圖:a>b') < lit.indexOf('圖:a'));
  assert.ok(find(p.nodes, '洞裡的照片').mask.some(m => m.id === '線洞:a>b')); assert.equal(find(p.nodes, '遮罩上的連線'), null); assert.equal(find(c.nodes, '遮罩上的連線').kids[0].lines.color, '#ff0000'); assert.ok(find(c.nodes, '遮罩上的連線').kids[0].lines.dash[1] > 0);
});
test('格紋：每一刻剛好一組橫條，直條橫條都蓋滿色塊；轉了角度也一樣', () => {
  for (const dir of ['g0', 'g50']) { const p = planRatio(scene('mask-right', '4:5', '9:16', { patternType: 'gingham', stripeN: 10, stripeDir: dir })), g = find(p.nodes, '格紋'), rows = g.kids.filter(n => n.id.startsWith('格紋橫'));
    assert.equal(g.turn, dir === 'g50' ? 45 : undefined); for (let i = 0; i < 49; i++) assert.equal(rows.filter(n => !n.on || n.on[i]).length, 1, `第 ${i} 步`);
    assert.ok(g.kids.filter(n => n.id.startsWith('格紋交')).every(n => n.mask.length === 1)); }
});
test('照片遮罩：圖案裡的花色跟著圖案的角度轉，磚蓋得滿', () => {
  const p = planRatio(scene('mask-right', '4:5', '9:16', { maskPhoto: { img: null, w: 900, h: 700, t: null }, holes: [{ id: 'a', x: 100, y: 300, side: 'image', angle: 30 }] })), n = find(p.nodes, '圖:a'), t = n.kids[0]; assert.equal(n.mask.length, 1); assert.equal(t.turn, 30); assert.ok(find(p.nodes, '遮罩照片'));
  for (const k of ['a', 'b']) { const x0 = Math.min(...t.kids.map(q => q[k][0])), y0 = Math.min(...t.kids.map(q => q[k][1])), x1 = Math.max(...t.kids.map(q => q[k][0] + q[k][2])), y1 = Math.max(...t.kids.map(q => q[k][1] + q[k][3])); assert.ok(x0 <= n[k][0] + .5 && y0 <= n[k][1] + .5 && x1 >= n[k][0] + n[k][2] - .5 && y1 >= n[k][1] + n[k][3] - .5); }
});
test('讀不到螢幕上的位置就不報，不拿終點充數', () => {
  for (const f of ['ABAICollageRatio', 'ABAICrossRide']) assert.doesNotMatch(readFileSync(new URL(`../ios/App/App/${f}.swift`, import.meta.url), 'utf8').split('\n').filter(l => /shownPage|"strip"/.test(l)).join('\n'), /presentation\(\) \?\? l/);
});
test('還拆不開的作品照舊由網頁畫，不勉強', () => {
  const s = { layout: 'mask-right', patternType: 'none', linkMode: 'none', glowMode: 'off', holes: [1], region: null, video: false };
  assert.equal(ratioBlock(s), ''); for (const more of [{ video: true }, { region: { multi: true, photos: [{ src: '' }, { src: 'a' }] } }, { region: { seamless: true, photos: [] } }]) assert.notEqual(ratioBlock({ ...s, ...more }), '');
});
test('原生：同一個開始時間、同一條曲線、最高 120 幀', () => {
  const s = readFileSync(new URL('../ios/App/App/ABAICollageRatio.swift', import.meta.url), 'utf8');
  assert.match(s, /q\.beginTime = begin/); assert.match(s, /maximum: 120, preferred: 120/); assert.match(s, /CAMediaTimingFunction\(controlPoints: plan\.curve/);
});
