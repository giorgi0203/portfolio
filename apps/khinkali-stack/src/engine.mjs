export const plateX = (t) => 200 + Math.sin(t * 1.3) * 24;
export const aimX = (t, score) =>
  200 + Math.sin(t * (1.65 + Math.min(score, 30) * 0.045)) * 142;
export const topY = (s) => 432 - s.stack.length * 31;
export const targetX = (s) => plateX(s.time) + (s.stack.at(-1)?.offset || 0);
export function createStack() {
  return {
    time: 0,
    score: 0,
    stack: [],
    falling: null,
    phase: 'playing',
    event: '',
    perfect: 0,
    reason: '',
  };
}
export function drop(s) {
  if (s.phase !== 'playing' || s.falling) return false;
  s.falling = { x: aimX(s.time, s.score), y: topY(s) - 190, vy: 0 };
  s.event = '';
  return true;
}
export function stepStack(s, dt) {
  if (s.phase !== 'playing') return;
  dt = Math.min(Math.max(dt, 0), 1 / 30);
  s.time += dt;
  if (!s.falling) return;
  const f = s.falling;
  f.vy += 850 * dt;
  f.y += f.vy * dt;
  if (f.y < topY(s)) return;
  const offset = f.x - plateX(s.time),
    error = f.x - targetX(s);
  const balance =
    (s.stack.reduce((sum, item) => sum + item.offset, 0) + offset) /
    (s.stack.length + 1);
  if (Math.abs(error) > 43 || Math.abs(balance) > 55) {
    s.phase = 'over';
    s.reason =
      Math.abs(error) > 43
        ? 'That one slipped away.'
        : 'A little too much lean.';
    s.event = 'miss';
    return;
  }
  s.stack.push({ offset, perfect: Math.abs(error) < 9 });
  s.score++;
  s.falling = null;
  s.event = Math.abs(error) < 9 ? 'perfect' : 'land';
  if (s.event === 'perfect') s.perfect++;
}
