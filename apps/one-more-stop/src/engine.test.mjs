import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBus, stepBus } from './engine.mjs';
function advance(s, seconds) {
  for (let i = 0; i < Math.ceil(seconds * 120); i++) stepBus(s, 1 / 120);
}
test('hold accelerates, release brakes without reversing', () => {
  const s = createBus();
  s.holding = true;
  advance(s, 1);
  assert.ok(s.speed > 99 && s.speed < 101);
  assert.ok(s.x > 49);
  s.holding = false;
  advance(s, 1);
  assert.equal(s.speed, 0);
  const x = s.x;
  advance(s, 1);
  assert.equal(s.x, x);
});
test('must stop and wait in the zone to pick up actual passengers', () => {
  const s = createBus();
  s.x = s.stops[0].x;
  advance(s, 0.3);
  assert.equal(s.passengers, 0);
  advance(s, 0.4);
  assert.equal(s.passengers, 2);
  assert.equal(s.served, 1);
  assert.equal(s.index, 1);
  advance(s, 1);
  assert.equal(s.passengers, 2);
});
test('passing at speed misses the stop; three misses end the shift', () => {
  const s = createBus();
  for (let i = 0; i < 3; i++) {
    s.x = s.stops[i].x + 40;
    s.speed = 200;
    stepBus(s, 1 / 60);
  }
  assert.equal(s.missed, 3);
  assert.equal(s.passengers, 0);
  assert.equal(s.phase, 'over');
});
test('boarding progress resets if the minibus leaves the stop zone', () => {
  const s = createBus();
  s.x = s.stops[0].x;
  advance(s, 0.4);
  assert.ok(s.boarding > 0);
  s.holding = true;
  advance(s, 0.2);
  assert.equal(s.boarding, 0);
  assert.equal(s.passengers, 0);
});
test('all eight stops can be served, with the correct passenger total', () => {
  const s = createBus();
  for (const stop of s.stops) {
    s.x = stop.x;
    s.speed = 0;
    advance(s, 0.7);
  }
  assert.equal(s.phase, 'over');
  assert.equal(s.served, 8);
  assert.equal(s.passengers, 28);
  assert.match(s.reason, /Nice driving/);
});
test('shift expires, cannot score after finish, and restart is clean', () => {
  const s = createBus();
  s.time = 0.01;
  stepBus(s, 1 / 60);
  assert.equal(s.phase, 'over');
  const x = s.x;
  s.holding = true;
  advance(s, 1);
  assert.equal(s.x, x);
  assert.equal(createBus().time, 75);
});
