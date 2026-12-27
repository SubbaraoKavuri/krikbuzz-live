import { test } from 'node:test';
import assert from 'node:assert';
import { applyBall, nextOver, score, type Ball } from '../src/game.ts';

test('extras add runs but no legal ball', () => {
  const a = applyBall(null, { runs: 4 });
  const b = applyBall(a, { runs: 0, extra: 'wide' });
  assert.deepEqual([b.runs, b.overs, b.runRate, b.seq], [5, '0.1', 30, 2]);
});
test('over completes, scores and unlocks the following one', () => {
  let b: Ball | null = null;
  for (let i = 0; i < 6; i++) b = applyBall(b, { runs: 1 });
  assert.deepEqual([b!.overs, b!.overOver, b!.overRuns, nextOver(b).over], ['1.0', true, 6, 2]);
  assert.equal(applyBall(b, { runs: 2 }).overRuns, 2);
});
test('10 / 3 / 0', () => assert.deepEqual(['6-10', '0-5', '11+'].map((p) => score(p, 8)), [10, 3, 3]));
test('far bucket scores 0', () => assert.equal(score('0-5', 14), 0));
