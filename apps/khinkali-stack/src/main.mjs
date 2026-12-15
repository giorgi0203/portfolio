import '../../arcade-shared/arcade.css';
import { shell, bindLifecycle } from '../../arcade-shared/shell.mjs';
import {
  readBest,
  saveBest,
  soundKit,
  setupCanvas,
  rounded,
} from '../../arcade-shared/platform.mjs';
import {
  createStack,
  stepStack,
  drop,
  plateX,
  aimX,
  topY,
  targetX,
} from './engine.mjs';
const el = shell({
  number: '01',
  title: 'Khinkali<br> <em>Stack.</em>',
  description:
    'A plate of dumplings. A questionable sense of balance. How high can you go?',
  tags: ['ONE TAP', 'ENDLESS APPETITE', 'A GEORGIAN CLASSIC'],
  instructions: [
    '<b>Wait for your moment.</b><br>The dumpling moves. So does the plate.',
    '<b>Tap to drop.</b><br>Land on the last khinkali. A little overlap goes a long way.',
    '<b>Keep your balance.</b><br>Build a taller tower. Try not to lose your lunch.',
  ],
  note: '“Just one more” — said everyone at a Georgian table.',
  other: 'One More Stop',
  otherURL: 'https://minibus.giorgi.app/',
  action: 'Tap to drop a khinkali ↓',
  label: 'Khinkali Stack',
  bestLabel: 'Your best',
});
const key = 'giorgi.khinkali.best.v1',
  audio = soundKit();
let state = createStack(),
  mode = 'ready',
  best = readBest(key),
  last = 0,
  toastUntil = 0,
  camera = 0;
el.best.textContent = best;
function overlay(title, copy, button) {
  el.overlay.hidden = false;
  el.overlayTitle.textContent = title;
  el.overlayCopy.textContent = copy;
  el.start.textContent = button;
}
overlay(
  'Dinner is looking up.',
  'Tap to drop each khinkali onto the wobbling plate. Stack them high. Keep them balanced.',
  'Let’s stack →',
);
function start() {
  if (mode !== 'paused') {
    state = createStack();
    camera = 0;
    el.score.textContent = '0';
  }
  mode = 'playing';
  el.overlay.hidden = true;
  el.action.disabled = false;
  el.pause.disabled = false;
  el.message.textContent = 'Watch the sway. Tap when it lines up.';
  el.pause.textContent = 'Pause';
  el.game.focus({ preventScroll: true });
}
function pause(force = false) {
  if (mode === 'paused' && !force) return start();
  if (mode !== 'playing') return;
  mode = 'paused';
  el.action.disabled = true;
  el.pause.textContent = 'Resume';
  overlay(
    'Let it simmer.',
    'Your tower is right where you left it.',
    'Keep stacking →',
  );
}
function action() {
  if (mode === 'playing' && drop(state)) {
    audio.play(340, 0.06);
    el.message.textContent = 'Coming in hot…';
  }
}
el.action.addEventListener('click', action);
el.game.addEventListener('pointerdown', (event) => {
  event.preventDefault();
  action();
});
bindLifecycle({
  el,
  active: () => mode === 'playing' || mode === 'paused',
  pause,
  release: () => {},
  action,
  start,
  sound: audio,
});
function dumpling(ctx, x, y, angle = 0, perfect = false) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = '#cabca0';
  ctx.beginPath();
  ctx.ellipse(1, 10, 34, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-34, 4);
  ctx.bezierCurveTo(-38, -11, -15, -15, -8, -30);
  ctx.quadraticCurveTo(-8, -38, 0, -36);
  ctx.quadraticCurveTo(9, -39, 10, -29);
  ctx.bezierCurveTo(17, -13, 39, -8, 34, 6);
  ctx.bezierCurveTo(27, 23, -26, 22, -34, 4);
  ctx.fillStyle = perfect ? '#ffedb2' : '#f9e8c9';
  ctx.fill();
  ctx.strokeStyle = '#9b7957';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.strokeStyle = '#cead83';
  ctx.lineWidth = 1.1;
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 2, -25);
    ctx.quadraticCurveTo(i * 11, 0, i * 13, 11);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.ellipse(1, -31, 7, 4, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#ecd1a8';
  ctx.fill();
  ctx.stroke();
  for (const [px, py] of [
    [-13, 3],
    [18, 7],
    [-3, 9],
  ]) {
    ctx.fillStyle = '#6d7140';
    ctx.fillRect(px, py, 2, 2);
  }
  ctx.restore();
}
let getContext;
function draw() {
  if (!getContext) return;
  const ctx = getContext();
  ctx.clearRect(0, 0, 400, 520);
  ctx.fillStyle = '#f7edda';
  ctx.fillRect(0, 0, 400, 520);
  // Quiet tiled kitchen wall and hand-lettered kitchen note.
  ctx.strokeStyle = '#e7dbc5';
  ctx.lineWidth = 1;
  for (let y = 80; y < 440; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(400, y);
    ctx.stroke();
    for (let x = ((y / 64) % 2) * 64; x < 400; x += 128) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 64);
      ctx.stroke();
    }
  }
  ctx.fillStyle = '#e8dbc5';
  ctx.fillRect(0, 462, 400, 58);
  ctx.strokeStyle = '#c9b697';
  ctx.beginPath();
  ctx.moveTo(0, 462);
  ctx.lineTo(400, 462);
  ctx.stroke();
  ctx.save();
  ctx.translate(334, 152);
  ctx.rotate(0.08);
  rounded(ctx, -28, -25, 56, 50, 1, '#f9f1dd', '#d3c3a8');
  ctx.fillStyle = '#b59a73';
  ctx.textAlign = 'center';
  ctx.font = 'italic 11px Georgia';
  ctx.fillText('supra', 0, -4);
  ctx.font = '8px monospace';
  ctx.fillText('TABLE 01', 0, 11);
  ctx.restore();
  const cam = camera,
    px = plateX(state.time),
    tilt = Math.sin(state.time * 1.3) * 0.045;
  ctx.save();
  ctx.translate(px, 451 + cam);
  ctx.rotate(tilt);
  ctx.fillStyle = '#9a9e80';
  ctx.beginPath();
  ctx.ellipse(0, 5, 83, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e5e4cd';
  ctx.beginPath();
  ctx.ellipse(0, 0, 85, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#7f876c';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, -1, 65, 9, 0, 0, Math.PI * 2);
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
  state.stack.forEach((item, i) =>
    dumpling(
      ctx,
      px + item.offset,
      432 - i * 31 + cam,
      tilt * (i + 1) * 0.4,
      item.perfect,
    ),
  );
  const top = topY(state) + cam;
  if (mode === 'playing' && !state.falling) {
    ctx.save();
    ctx.setLineDash([3, 6]);
    ctx.strokeStyle = '#ad6e4866';
    ctx.beginPath();
    ctx.moveTo(targetX(state), top - 145);
    ctx.lineTo(targetX(state), top - 33);
    ctx.stroke();
    ctx.restore();
  }
  if (state.falling)
    dumpling(
      ctx,
      state.falling.x,
      state.falling.y + cam,
      state.phase === 'over' ? 0.35 : 0,
    );
  else
    dumpling(
      ctx,
      aimX(state.time, state.score),
      top - 190,
      Math.sin(state.time * 2) * 0.035,
    );
  if (state.score > 0) {
    ctx.fillStyle = '#aa9576';
    ctx.font = '9px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`${state.score} HIGH / STILL HUNGRY`, 18, 493);
  }
}
getContext = setupCanvas(el.game, draw);
draw();
function frame(now) {
  const dt = last ? Math.min((now - last) / 1000, 1 / 30) : 0;
  last = now;
  if (mode === 'playing') {
    stepStack(state, dt);
    camera += (Math.max(0, 310 - topY(state)) - camera) * Math.min(1, dt * 7);
    if (state.event === 'perfect' || state.event === 'land') {
      el.score.textContent = state.score;
      best = saveBest(key, state.score);
      el.best.textContent = best;
      el.message.textContent =
        state.event === 'perfect'
          ? 'Perfect! The table approves.'
          : 'Nicely done. One more?';
      toastUntil = now + 1500;
      audio.play(state.event === 'perfect' ? 720 : 520);
      state.event = '';
    }
    if (state.phase === 'over') {
      mode = 'over';
      el.action.disabled = true;
      el.pause.disabled = true;
      audio.play(160, 0.22);
      el.message.textContent = state.reason;
      overlay(
        'Well, that’s lunch.',
        `${state.reason} You stacked ${state.score} khinkali${state.score === 1 ? '' : 's'} with ${state.perfect} perfect landing${state.perfect === 1 ? '' : 's'}. Best: ${best}.`,
        'One more plate →',
      );
    } else if (now > toastUntil && !state.falling && state.score > 0)
      el.message.textContent = 'Line up with the top. Tap to drop.';
  }
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
