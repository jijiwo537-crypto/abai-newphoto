import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

/* 評分視窗的開口時機（12/7）：不在剛裝好就問、不頻繁問 */
const bundle = await build({ entryPoints: ['utils/reviewPolicy.ts'], bundle: true, format: 'esm', write: false });
const { shouldAskReview } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const DAY = 86_400_000;

test('第一次：存檔成功 3 次就問（不限天數）', () => {
  const st = { days: ['2026-01-01'], lastAsk: 0, savesAtAsk: 0 };
  assert.equal(shouldAskReview(1, st, 0), false);
  assert.equal(shouldAskReview(2, st, 0), false);
  assert.equal(shouldAskReview(3, st, 0), true);
});

test('之後：距離上次至少 5 天、而且又存好 10 次', () => {
  const st = { days: ['a'], lastAsk: 1000 * DAY, savesAtAsk: 3 };
  assert.equal(shouldAskReview(20, st, 1004 * DAY), false);
  assert.equal(shouldAskReview(12, st, 1010 * DAY), false);
  assert.equal(shouldAskReview(13, st, 1005 * DAY), true);
});
