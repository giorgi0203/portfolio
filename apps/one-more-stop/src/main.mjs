import '../../arcade-shared/arcade.css';
import { shell, bindLifecycle } from '../../arcade-shared/shell.mjs';
import {
  readBest,
  saveBest,
  soundKit,
  setupCanvas,
  rounded,
} from '../../arcade-shared/platform.mjs';
import { createBus, stepBus, STOP_WINDOW } from './engine.mjs';
const el = shell({
  number: '02',
  title: 'One More<br> <em>Stop.</em>',
  description:
    'A yellow minibus. A city full of people. And absolutely no time for a leisurely drive.',
  tags: ['HOLD & RELEASE', '8 STOPS', 'TBILISI TRAFFIC ENERGY'],
  instructions: [
    '<b>Hold to accelerate.</b><br>Give your little marshrutka a little gas.',
    '<b>Release to brake.</b><br>Slow down before the stop. Momentum is a thing.',
    '<b>Wait for the passengers.</b><br>Stop in the marked zone to pick them up. Miss three and your shift is over.',
  ],
  note: 'Next stop? Probably just a little further.',
  other: 'Khinkali Stack',
  otherURL: 'https://stack.giorgi.app/',
  action: 'Hold to accelerate →',
  label: 'One More Stop',
  bestLabel: 'Your best',
});
const key = 'giorgi.minibus.best.v1',
  audio = soundKit();
let state = createBus(),
  mode = 'ready',
  best = readBest(key),
  last = 0,
  toast = 0;
el.best.textContent = best;
function overlay(title, copy, button) {
  el.overlay.hidden = false;
  el.overlayTitle.textContent = title;
  el.overlayCopy.textContent = copy;
  el.start.textContent = button;
}
overlay(
  'The city is waiting.',
  'Hold to go. Release early to brake. Stop in the green zone and wait for everyone to board. 8 stops, 75 seconds, 3 misses max.',
  'Start your shift →',
);
function release() {
  state.holding = false;
  el.action.classList.remove('pressed');
}
function start() {
  if (mode !== 'paused') {
    state = createBus();
    el.score.textContent = '0';
  }
  mode = 'playing';
  release();
  el.overlay.hidden = true;
  el.action.disabled = false;
  el.pause.disabled = false;
  el.pause.textContent = 'Pause';
  el.message.textContent = 'Hold to go. Release early to brake.';
  el.game.focus({ preventScroll: true });
}
function pause(force = false) {
  release();
  if (mode === 'paused' && !force) return start();
  if (mode !== 'playing') return;
  mode = 'paused';
  el.action.disabled = true;
  el.pause.textContent = 'Resume';
  overlay(
    'A quick pit stop.',
    'The city can wait. Your shift is paused.',
    'Back on the road →',
  );
}
function action() {
  if (mode === 'playing') {
    state.holding = true;
    el.action.classList.add('pressed');
  }
}
for (const target of [el.action, el.game]) {
  target.addEventListener('pointerdown', (e) => {
    if (mode !== 'playing') return;
    e.preventDefault();
    target.setPointerCapture(e.pointerId);
    action();
  });
  target.addEventListener('pointerup', release);
  target.addEventListener('pointercancel', release);
  target.addEventListener('lostpointercapture', release);
}
el.action.addEventListener('keydown', (e) => {
  if (['Space', 'Enter'].includes(e.code)) {
    e.preventDefault();
    if (!e.repeat) action();
  }
});
el.action.addEventListener('keyup', (e) => {
  if (['Space', 'Enter'].includes(e.code)) {
    e.preventDefault();
    release();
  }
});
bindLifecycle({
  el,
  active: () => mode === 'playing' || mode === 'paused',
  pause,
  release,
  action,
  start,
  sound: audio,
});
function person(ctx, x, y, color = '#686c52') {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y - 20, 4, 0, Math.PI * 2);
  ctx.fill();
  rounded(ctx, x - 4, y - 14, 8, 13, 3, color);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x - 2, y - 2);
  ctx.lineTo(x - 3, y + 6);
  ctx.moveTo(x + 2, y - 2);
  ctx.lineTo(x + 3, y + 6);
  ctx.stroke();
}
let getContext;
function draw() {
  if (!getContext) return;
  const ctx = getContext();
  ctx.clearRect(0, 0, 400, 520);
  ctx.fillStyle = '#e4e7d9';
  ctx.fillRect(0, 0, 400, 520);
  // Layered old-city hills and houses, generated locally and painted as vectors.
  ctx.fillStyle = '#c4ceb5';
  ctx.beginPath();
  ctx.moveTo(0, 200);
  ctx.quadraticCurveTo(100, 105, 240, 177);
  ctx.quadraticCurveTo(330, 125, 400, 152);
  ctx.lineTo(400, 350);
  ctx.lineTo(0, 350);
  ctx.fill();
  const parallax = (state.x * 0.17) % 600;
  for (let i = -1; i < 7; i++) {
    const x = i * 98 - (parallax % 98),
      y = 220 + (i % 3) * 14;
    ctx.fillStyle = ['#d3bd9e', '#b8bd9b', '#d6c8b1'][Math.abs(i) % 3];
    ctx.fillRect(x, y, 81, 120);
    ctx.fillStyle = '#9a9d7e';
    ctx.beginPath();
    ctx.moveTo(x - 4, y);
    ctx.lineTo(x + 40, y - 24);
    ctx.lineTo(x + 85, y);
    ctx.fill();
    for (let row = 0; row < 3; row++)
      for (let col = 0; col < 3; col++)
        rounded(
          ctx,
          x + 12 + col * 23,
          y + 14 + row * 30,
          10,
          16,
          2,
          '#858e76',
        );
    ctx.strokeStyle = '#8a8d74';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 3, y + 45, 75, 8);
  }
  ctx.fillStyle = '#bdc2a6';
  ctx.fillRect(0, 332, 400, 30);
  ctx.fillStyle = '#929980';
  ctx.fillRect(0, 360, 400, 5);
  ctx.fillStyle = '#696e62';
  ctx.fillRect(0, 365, 400, 108);
  ctx.fillStyle = '#c3bea6';
  ctx.fillRect(0, 473, 400, 47);
  ctx.strokeStyle = '#c4c5b2';
  ctx.lineWidth = 3;
  ctx.setLineDash([32, 28]);
  ctx.lineDashOffset = state.x % 60;
  ctx.beginPath();
  ctx.moveTo(0, 424);
  ctx.lineTo(400, 424);
  ctx.stroke();
  ctx.setLineDash([]);
  const stop = state.stops[state.index],
    distance = stop ? Math.round(stop.x - state.x) : 0;
  for (
    let i = Math.max(0, state.index - 1);
    i < Math.min(state.stops.length, state.index + 2);
    i++
  ) {
    const st = state.stops[i],
      x = 130 + st.x - state.x;
    if (x < -150 || x > 650) continue;
    ctx.fillStyle = '#d6dfb355';
    ctx.fillRect(x - STOP_WINDOW - 30, 367, STOP_WINDOW * 2 + 60, 49);
    ctx.strokeStyle = '#d3dfa9';
    ctx.lineWidth = 2;
    ctx.strokeRect(x - STOP_WINDOW - 30, 367, STOP_WINDOW * 2 + 60, 49);
    ctx.fillStyle = '#647056';
    ctx.fillRect(x + 14, 278, 3, 78);
    rounded(ctx, x - 6, 271, 44, 29, 4, '#edf0da', '#647056');
    ctx.fillStyle = '#526047';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('STOP', x + 16, 290);
    if (i >= state.index) {
      for (let n = 0; n < st.people; n++)
        person(ctx, x - 33 + n * 12, 346, n % 2 ? '#8c7055' : '#5c6953');
    }
  }
  const bounce =
    state.speed > 0 && mode === 'playing' ? Math.sin(state.x * 0.09) * 1.3 : 0;
  ctx.save();
  ctx.translate(130, 378 + bounce);
  ctx.fillStyle = '#3d443a55';
  ctx.beginPath();
  ctx.ellipse(0, 23, 67, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  rounded(ctx, -57, -31, 116, 56, 10, '#eac357', '#655d37');
  rounded(ctx, -53, -33, 94, 5, 2, '#f7da7c');
  for (let i = 0; i < 3; i++)
    rounded(ctx, -46 + i * 25, -23, 20, 21, 3, '#627f7a', '#665f3f');
  rounded(ctx, 32, -23, 18, 21, 3, '#a8bfab', '#665f3f');
  ctx.fillStyle = '#f8e9ad';
  ctx.fillRect(52, 4, 7, 8);
  ctx.fillStyle = '#ba583c';
  ctx.fillRect(-58, 6, 5, 7);
  ctx.strokeStyle = '#a88939';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-54, 8);
  ctx.lineTo(55, 8);
  ctx.stroke();
  rounded(ctx, -20, -14, 27, 10, 1, '#f2e4b6');
  ctx.fillStyle = '#554f32';
  ctx.font = 'bold 7px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('ქალაქი', -6, -6);
  for (const x of [-35, 35]) {
    ctx.fillStyle = '#3f443c';
    ctx.beginPath();
    ctx.arc(x, 23, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#a9aa91';
    ctx.beginPath();
    ctx.arc(x, 23, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = '#5a634f';
  ctx.textAlign = 'left';
  ctx.font = '10px monospace';
  ctx.fillText(`SHIFT ${Math.ceil(state.time)}s`, 19, 95);
  ctx.textAlign = 'right';
  ctx.fillText(`MISSED ${state.missed}/3`, 381, 95);
  rounded(ctx, 20, 117, 360, 40, 7, '#f1f1e4', '#b7bea3');
  ctx.fillStyle = '#526047';
  ctx.font = '11px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(
    stop
      ? `STOP ${state.index + 1}/8 · ${Math.max(0, distance)} m ahead`
      : 'END OF THE LINE',
    33,
    142,
  );
  ctx.font = '10px monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`${Math.round(state.speed / 4)} km/h`, 367, 142);
  if (mode === 'playing' && stop) {
    const brakeDistance = (state.speed * state.speed) / (2 * 155);
    ctx.fillStyle = '#59634b';
    ctx.font = 'italic 15px Georgia';
    ctx.textAlign = 'center';
    ctx.fillText(
      state.boarding > 0
        ? 'All aboard…'
        : distance < STOP_WINDOW && state.speed <= 12
          ? 'Wait for boarding'
          : distance <= brakeDistance + 45 && state.speed > 12
            ? 'Brake. Brake. Brake!'
            : 'Next stop: just a little further.',
      200,
      198,
    );
    if (state.boarding > 0)
      rounded(
        ctx,
        150,
        212,
        100 * Math.min(1, state.boarding / 0.65),
        5,
        2,
        '#66734f',
      );
  }
  ctx.fillStyle = '#756f59';
  ctx.font = '9px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('TBILISI CITY TRANSIT / ROUTE 02', 200, 492);
}
getContext = setupCanvas(el.game, draw);
draw();
function frame(now) {
  const dt = last ? Math.min((now - last) / 1000, 1 / 30) : 0;
  last = now;
  if (mode === 'playing') {
    stepBus(state, dt);
    if (state.event) {
      el.score.textContent = state.passengers;
      best = saveBest(key, state.passengers);
      el.best.textContent = best;
      el.message.textContent =
        state.event === 'pickup'
          ? `All aboard! ${state.passengers} passengers picked up.`
          : `Missed that one. ${3 - state.missed} chances left.`;
      audio.play(state.event === 'pickup' ? 620 : 160, 0.12);
      toast = now + 1700;
      state.event = '';
    }
    if (state.phase === 'over') {
      mode = 'over';
      release();
      el.action.disabled = true;
      el.pause.disabled = true;
      overlay(
        state.served === 8 ? 'Local legend.' : 'End of the shift.',
        `${state.reason} ${state.passengers} passengers, ${state.served}/8 stops served. Best: ${best}.`,
        'One more shift →',
      );
    } else if (now > toast)
      el.message.textContent = state.holding
        ? 'Release early. Your minibus needs room to stop.'
        : state.speed > 12
          ? 'Braking… aim for the green zone.'
          : 'Hold to go. Stop in the green zone to board.';
  }
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
