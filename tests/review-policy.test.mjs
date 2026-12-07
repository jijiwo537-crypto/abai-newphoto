import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

/* 評分視窗的開口時機（12/7）：不在剛裝好就問、不頻繁問 */
const bundle = await build({ entryPoints: ['utils/reviewPolicy.ts'], bundle: true, format: 'esm', write: false });
const { shouldAskReview } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const DAY = 86_400_000;

test('第一次：存好 5 次以上、而且用過 3 天以上才問', () => {
  const st = (days) => ({ days: Array.from({ length: days }, (_, i) => `2026-01-0${i + 1}`), lastAsk: 0, savesAtAsk: 0 });
  assert.equal(shouldAskReview(1, st(1), 0), false);
  assert.equal(shouldAskReview(4, st(3), 0), false);
  assert.equal(shouldAskReview(20, st(2), 0), false);
  assert.equal(shouldAskReview(5, st(3), 0), true);
});

test('之後：距離上次至少 120 天、而且又存好 10 次', () => {
  const st = { days: ['a', 'b', 'c'], lastAsk: 1000 * DAY, savesAtAsk: 5 };
  assert.equal(shouldAskReview(6, st, 1001 * DAY), false);
  assert.equal(shouldAskReview(30, st, 1100 * DAY), false);
  assert.equal(shouldAskReview(14, st, 1200 * DAY), false);
  assert.equal(shouldAskReview(15, st, 1120 * DAY), true);
});
