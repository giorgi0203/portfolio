import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStack, stepStack, drop, topY, plateX } from './engine.mjs';
function land(s, offset) {
  s.falling = { x: plateX(s.time + 1 / 60) + offset, y: topY(s), vy: 1 };
  stepStack(s, 1 / 60);
}
test('first centered landing scores, perfect lands count, next target moves up', () => {
  const s = createStack();
  land(s, 0);
  assert.equal(s.score, 1);
  assert.equal(s.perfect, 1);
  assert.equal(topY(s), 401);
  land(s, 7);
  assert.equal(s.score, 2);
  assert.equal(s.phase, 'playing');
});
test('missing the stack ends the game without scoring', () => {
  const s = createStack();
  land(s, 80);
  assert.equal(s.phase, 'over');
  assert.equal(s.score, 0);
  const time = s.time;
  stepStack(s, 1);
  assert.equal(s.time, time);
  assert.equal(drop(s), false);
});
test('a tower can topple even when each dumpling overlaps', () => {
  const s = createStack();
  land(s, 40);
  land(s, 80);
  assert.equal(s.phase, 'over');
  assert.match(s.reason, /lean/);
  assert.equal(s.score, 1);
});
test('only one drop can be in flight and it obeys gravity', () => {
  const s = createStack();
  assert.equal(drop(s), true);
  const y = s.falling.y;
  assert.equal(drop(s), false);
  stepStack(s, 1 / 60);
  assert.ok(s.falling.y > y);
  assert.ok(s.falling.vy > 0);
});
test('simulation caps background time jumps and ignores negative time', () => {
  const s = createStack();
  stepStack(s, 100);
  assert.ok(s.time <= 1 / 30);
  const time = s.time;
  stepStack(s, -1);
  assert.equal(s.time, time);
});
