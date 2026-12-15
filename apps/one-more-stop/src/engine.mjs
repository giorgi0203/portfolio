export const STOP_WINDOW = 38,
  BOARD_SPEED = 12;
export function createBus() {
  return {
    phase: 'playing',
    time: 75,
    x: 0,
    speed: 0,
    holding: false,
    passengers: 0,
    served: 0,
    missed: 0,
    index: 0,
    boarding: 0,
    event: '',
    stops: Array.from({ length: 8 }, (_, i) => ({
      x: 540 + i * 570 + (i % 3) * 50,
      people: 2 + (i % 4),
    })),
    reason: '',
  };
}
export function stepBus(s, dt) {
  if (s.phase !== 'playing') return;
  dt = Math.min(Math.max(dt, 0), 1 / 30);
  s.time = Math.max(0, s.time - dt);
  s.speed = Math.max(0, Math.min(260, s.speed + (s.holding ? 100 : -155) * dt));
  s.x += s.speed * dt;
  const stop = s.stops[s.index];
  if (stop) {
    if (Math.abs(s.x - stop.x) <= STOP_WINDOW && s.speed <= BOARD_SPEED) {
      s.boarding += dt;
      if (s.boarding >= 0.65) {
        s.passengers += stop.people;
        s.served++;
        s.index++;
        s.boarding = 0;
        s.event = 'pickup';
      }
    } else s.boarding = 0;
    if (
      s.x > stop.x + STOP_WINDOW &&
      s.index < s.stops.length &&
      s.stops[s.index] === stop
    ) {
      s.missed++;
      s.index++;
      s.event = 'miss';
    }
  }
  if (s.missed >= 3 || s.time <= 0 || s.index >= s.stops.length) {
    s.phase = 'over';
    s.holding = false;
    s.reason =
      s.missed >= 3
        ? 'Three stops left waiting.'
        : s.time <= 0
          ? 'Your shift is over.'
          : 'End of the line. Nice driving!';
  }
}
