import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isSwipeToMini } from './swipeToMini';

test('only a deliberate downward drag minimizes playback', () => {
  assert.ok(isSwipeToMini(12, 76));
  assert.ok(isSwipeToMini(-22, 70));
  for (const [x, y] of [[4, 10], [3, -80], [-75, 60], [130, 14]]) {
    assert.equal(isSwipeToMini(x, y), false);
  }
});
