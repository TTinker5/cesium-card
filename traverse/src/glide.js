// Zoom for the + and - buttons that moves like a pinch. A tap eases in a little; holding keeps going, gathering speed, until you let go.
// `move(d, dt)` shifts the view by d zoom levels (positive is closer) and returns false once it can't go further.
export function glider(move, onStart) {
  const TAP = 0.75, HOLD_AFTER = 0.26, SLOW = 0.9, FAST = 2.1, EASE = matchMedia("(prefers-reduced-motion:reduce)").matches ? 0.05 : 0.17;
  let raf = 0, last = 0, left = 0, speed = 0, dir = 0, held = 0;
  const halt = () => { cancelAnimationFrame(raf); raf = 0; left = speed = dir = held = 0; };
  function step(now) {
    // Slow frames are capped, so a busy phone zooms a bit slower instead of lurching.
    const dt = Math.min(0.045, Math.max(0.001, (now - last) / 1000)); last = now;
    if (dir) { held += dt; if (held > HOLD_AFTER) left += dir * dt * (SLOW + (FAST - SLOW) * Math.min(1, (held - HOLD_AFTER) / 1.4)); }
    // Critically damped: starts and stops softly and never overshoots.
    const w = 2 / EASE, x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x), pull = (speed - w * left) * dt, d = left + (pull - left) * e;
    speed = (speed - w * pull) * e; left -= d;
    if (move(d, dt) === false) return halt();
    if (!dir && Math.abs(left) < 0.002 && Math.abs(speed) < 0.01) return halt();
    raf = requestAnimationFrame(step);
  }
  const press = (d) => { if (left * d < 0) left = 0; left += d * TAP; dir = d; held = 0; if (!raf) { onStart?.(); last = performance.now(); raf = requestAnimationFrame(step); } }, release = () => { dir = 0; };
  return { press, release, tap: (d) => { press(d); release(); }, halt, get on() { return !!raf; } };
}
