import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const load = async file => {
  const r = await build({ entryPoints: [new URL(file, import.meta.url).pathname], bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'silent' });
  return import(`data:text/javascript;base64,${Buffer.from(r.outputFiles[0].text).toString('base64')}`);
};
const { buildLocalBase, startLocalBase } = await load('../utils/localTone.ts');
const { maskSelSig, freshMask } = await load('../utils/masks.ts');

test('局部陰影亮部的底圖：分段算跟一次算完逐位元相同', () => {
  const w = 700, h = 523, a = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < a.length; i++) a[i] = (Math.imul(i, 2654435761) >>> 13) & 255;
  const once = buildLocalBase(a, w, h), job = startLocalBase(a, w, h);
  let turns = 0; while (!job.rows(77)) turns++;
  const steps = job.finish();
  assert.ok(turns > 3);
  assert.deepEqual([steps.w, steps.h], [once.w, once.h]);
  assert.ok(Buffer.from(once.data.buffer).equals(Buffer.from(steps.data.buffer)));
});

test('遮色片選取圖的指紋：調整值不影響，範圍的任何一項變了就一定不同', () => {
  const m = { ...freshMask('radial', 'a'), maskCreated: true }, k = maskSelSig(m);
  for (const adj of [{ maskExposure: 30 }, { maskTemp: -20 }, { maskHsl: [{ h: 1, s: 0, l: 0 }] }]) assert.equal(maskSelSig({ ...m, ...adj }), k);
  for (const geo of [{ maskCx: .4 }, { maskCy: .4 }, { maskAngle: 1 }, { maskRx: .3 }, { maskRy: .3 }, { maskFeather: 51 }, { maskInvert: true }, { maskType: 'linear' }, { maskD: .3 }, { maskId: 'b' }, { maskAutoV: 1 },
    { maskColorRange: 51 }, { maskColorSmooth: 51 }, { maskColors: [{ r: 1, g: 2, b: 3, x: 0, y: 0 }] }, { maskLumLo: 61 }, { maskLumHi: 99 }, { maskLumSmooth: 51 }]) assert.notEqual(maskSelSig({ ...m, ...geo }), k, JSON.stringify(geo));
  const b = { ...m, maskType: 'brush', maskStrokes: [{ x: 0, y: 0, r: 1 }] }, kb = maskSelSig(b);
  assert.equal(maskSelSig({ ...b, maskExposure: 5 }), kb);
  b.maskStrokes.push({ x: 1, y: 1, r: 1 });                                   // 同一筆直接往後接
  assert.notEqual(maskSelSig(b), kb);
  assert.notEqual(maskSelSig({ ...b, maskStrokes: [...b.maskStrokes] }), maskSelSig(b));
});
