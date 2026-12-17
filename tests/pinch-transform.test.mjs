import test from 'node:test';
import assert from 'node:assert/strict';
import { pinchRotation, pinchScale } from '../utils/pinchTransform.ts';

test('reversing a pinch preserves each starting angle, including near a snap line', () => {
  for (const base of [-17, 0, 4, 13, 89, 180, 359]) {
    for (const sign of [1, -1]) {
      const path = [0, 3, 8, 16, 46, 16, 8, 3, 0].map(d => pinchRotation(base, sign * d));
      assert.deepEqual(path, [...path].reverse());
      assert.equal(path[4].rotation, (base + sign * 46 + 360) % 360);
      for (const i of [0, 1, 2, 6, 7, 8]) assert.deepEqual(path[i], {rotation:base, straight:false});
    }
  }
});

test('wrap-around does not activate rotation and right angles still snap', () => {
  assert.equal(pinchRotation(13, -358).rotation, 13);
  assert.deepEqual(pinchRotation(13, 75), {rotation:90, straight:true});
  assert.deepEqual(pinchRotation(45, -44), {rotation:0, straight:true});
  assert.equal(pinchRotation(13, -179).rotation, pinchRotation(13, 181).rotation);
});

test('scaling tracks the current sample and returns exactly despite jitter filtering', () => {
  let previous = 1;
  for (const raw of [1.1, 2, 1.5, 1.0002, 1]) {
    previous = pinchScale(raw, previous, 1);
    assert.equal(previous, raw);
  }
  assert.equal(pinchScale(1.0001, 1, 1), 1);
});
