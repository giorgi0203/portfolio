export function readBest(key) {
  try {
    const n = Number(localStorage.getItem(key));
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}
export function saveBest(key, score) {
  const best = Math.max(readBest(key), score);
  try {
    localStorage.setItem(key, String(best));
  } catch {
    /* Private browsing still plays. */
  }
  return best;
}
export function soundKit() {
  let enabled = false,
    context;
  return {
    toggle() {
      enabled = !enabled;
      return enabled;
    },
    play(frequency = 440, duration = 0.09) {
      if (!enabled) return;
      try {
        context ??= new (window.AudioContext || window.webkitAudioContext)();
        if (context.state === 'suspended') context.resume();
        const tone = context.createOscillator(),
          gain = context.createGain();
        tone.type = 'sine';
        tone.frequency.setValueAtTime(frequency, context.currentTime);
        tone.frequency.exponentialRampToValueAtTime(
          frequency * 0.7,
          context.currentTime + duration,
        );
        gain.gain.setValueAtTime(0.08, context.currentTime);
        gain.gain.exponentialRampToValueAtTime(
          0.001,
          context.currentTime + duration,
        );
        tone.connect(gain);
        gain.connect(context.destination);
        tone.start();
        tone.stop(context.currentTime + duration);
      } catch {
        /* Sound is optional. */
      }
    },
  };
}
export function setupCanvas(canvas, draw) {
  const ctx = canvas.getContext('2d');
  const observer = new ResizeObserver(() => {
    const rect = canvas.getBoundingClientRect(),
      ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(rect.width * ratio);
    canvas.height = Math.round(rect.height * ratio);
    draw();
  });
  observer.observe(canvas);
  return () => {
    ctx.setTransform(canvas.width / 400, 0, 0, canvas.height / 520, 0, 0);
    return ctx;
  };
}
export function rounded(ctx, x, y, w, h, r, fill, stroke) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}
