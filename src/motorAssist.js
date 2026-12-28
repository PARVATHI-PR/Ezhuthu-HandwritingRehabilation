/**
 * Stroke-friendly motor accessibility utilities:
 * 1. Magnetic proximity click sensing (expanded trigger area beyond visual button bounds)
 * 2. Jitter-tolerant click completion (hand tremor between pointerdown & pointerup)
 * 3. Erratic / non-periodic rapid tap suppression (tremor debounce & burst guard)
 * 4. One-Euro / adaptive low-pass smoothing for dragging and canvas strokes
 * 5. Tremor-damped smooth scrolling for shaky wheel/trackpad input
 */

const INTERACTIVE_SELECTOR = [
  'button:not(:disabled)',
  'a[href]',
  'label.upload-btn',
  'label.consent',
  '[role="button"]:not([aria-disabled="true"])',
].join(',');

const IGNORE_PROXIMITY_SELECTOR =
  'input, textarea, select, canvas, button, a[href], label.upload-btn, label.consent, [role="button"]';

export const DEFAULT_MOTOR_PREFS = {
  steadyMode: true,
  magneticRadius: 18,
  tapCooldownMs: 420,
  smoothScroll: true,
  strokeSmoothing: 'steady', // 'off' | 'gentle' | 'steady'
};

export function loadMotorPrefs() {
  try {
    const raw = localStorage.getItem('strokeMotorPrefs');
    if (!raw) return { ...DEFAULT_MOTOR_PREFS };
    return { ...DEFAULT_MOTOR_PREFS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_MOTOR_PREFS };
  }
}

export function saveMotorPrefs(prefs) {
  try {
    localStorage.setItem('strokeMotorPrefs', JSON.stringify(prefs));
  } catch {}
}

/**
 * Velocity-adaptive low-pass filter (One-Euro inspired) for tremor-free dragging
 * and smooth handwriting display without sluggish lag on intentional sweeps.
 */
export class TremorSmoother {
  constructor(mode = 'steady') {
    this.mode = mode;
    this.prev = null;
    this.velX = 0;
    this.velY = 0;
  }

  reset() {
    this.prev = null;
    this.velX = 0;
    this.velY = 0;
  }

  filter(pt) {
    if (this.mode === 'off' || !this.prev) {
      this.prev = { ...pt };
      return { ...pt };
    }

    const dt = Math.max(0.004, Math.min(0.1, (pt.t - this.prev.t) / 1000));
    const dx = pt.x - this.prev.x;
    const dy = pt.y - this.prev.y;
    const dist = Math.hypot(dx, dy);

    // Dead-zone for micro-tremor jitter while holding position
    const deadZone = this.mode === 'steady' ? 1.8 : 0.9;
    if (dist < deadZone) {
      return { ...this.prev, t: pt.t, pressure: pt.pressure };
    }

    const rawVx = dx / dt;
    const rawVy = dy / dt;
    this.velX = this.velX * 0.7 + rawVx * 0.3;
    this.velY = this.velY * 0.7 + rawVy * 0.3;
    const speed = Math.hypot(this.velX, this.velY);

    // Lower cutoff when moving slowly (suppresses 4–8Hz tremor), higher when sweeping fast
    const minCutoff = this.mode === 'steady' ? 1.4 : 2.6;
    const beta = this.mode === 'steady' ? 0.0045 : 0.008;
    const cutoff = minCutoff + beta * speed;
    const tau = 1 / (2 * Math.PI * cutoff);
    const alpha = Math.min(0.92, Math.max(0.14, 1 / (1 + tau / dt)));

    const next = {
      x: this.prev.x + alpha * dx,
      y: this.prev.y + alpha * dy,
      t: pt.t,
      pressure: pt.pressure,
    };
    this.prev = next;
    return next;
  }
}

/**
 * Draws a stroke using smooth midpoint quadratic curves to avoid jagged tremor vertices.
 */
export function drawSmoothStroke(ctx, points) {
  if (!points || !points.length) return;
  ctx.beginPath();
  if (points.length === 1) {
    ctx.arc(points[0].x, points[0].y, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fillStyle = ctx.strokeStyle;
    ctx.fill();
    return;
  }
  ctx.moveTo(points[0].x, points[0].y);
  if (points.length === 2) {
    ctx.lineTo(points[1].x, points[1].y);
    ctx.stroke();
    return;
  }
  for (let i = 1; i < points.length - 1; i++) {
    const midX = (points[i].x + points[i + 1].x) / 2;
    const midY = (points[i].y + points[i + 1].y) / 2;
    ctx.quadraticCurveTo(points[i].x, points[i].y, midX, midY);
  }
  const last = points[points.length - 1];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
}

/**
 * Smoothly scrolls window by deltaY using critically-damped easing.
 */
export function smoothScrollBy(deltaY) {
  window.scrollBy({ top: deltaY, behavior: 'smooth' });
}

function distanceToRect(x, y, rect) {
  const dx = Math.max(rect.left - x, 0, x - rect.right);
  const dy = Math.max(rect.top - y, 0, y - rect.bottom);
  return Math.hypot(dx, dy);
}

function isVisibleElement(el) {
  if (!el || !el.isConnected) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.pointerEvents === 'none') {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function findNearestInteractive(x, y, maxRadius) {
  const candidates = document.querySelectorAll(INTERACTIVE_SELECTOR);
  let best = null;
  let bestDist = maxRadius + 0.01;
  for (const el of candidates) {
    if (!isVisibleElement(el)) continue;
    const rect = el.getBoundingClientRect();
    const d = distanceToRect(x, y, rect);
    if (d > 0 && d < bestDist) {
      bestDist = d;
      best = el;
    }
  }
  return best;
}

function showAssistRipple(x, y, target) {
  const ripple = document.createElement('span');
  ripple.className = 'motor-assist-ripple';
  ripple.style.left = `${x}px`;
  ripple.style.top = `${y}px`;
  document.body.appendChild(ripple);
  target?.classList.add('motor-sensed');
  setTimeout(() => {
    ripple.remove();
    target?.classList.remove('motor-sensed');
  }, 460);
}

/**
 * Installs global stroke-friendly motor assistance:
 * - Expanded magnetic trigger radius around buttons
 * - Jitter-tolerant click completion if finger shakes slightly off target during press
 * - Erratic / rapid tremor tap suppression
 * - Tremor-damped smooth wheel scrolling
 */
export function installMotorAssist(getPrefs) {
  const lastClickByEl = new WeakMap();
  const recentTaps = [];
  let pendingPress = null;
  let bypassGuard = false;

  // Tremor-damped wheel scroll state
  let scrollTarget = window.scrollY;
  let scrollRaf = 0;
  let lastWheelTime = 0;
  let lastWheelDir = 0;
  let reversalCount = 0;

  const isReducedMotion = () =>
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const stepScroll = () => {
    const current = window.scrollY;
    const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    scrollTarget = Math.max(0, Math.min(maxScroll, scrollTarget));
    const diff = scrollTarget - current;
    if (Math.abs(diff) < 0.75) {
      window.scrollTo(0, scrollTarget);
      scrollRaf = 0;
      return;
    }
    window.scrollTo(0, current + diff * 0.16);
    scrollRaf = window.requestAnimationFrame(stepScroll);
  };

  const onWheel = (e) => {
    const prefs = getPrefs();
    if (!prefs.steadyMode || !prefs.smoothScroll || isReducedMotion()) return;
    if (e.ctrlKey || e.metaKey) return;
    // Let scrollable textareas/modals scroll naturally if hovered directly
    const scrollableParent = e.target?.closest?.('textarea, select, .detail-modal');
    if (scrollableParent && scrollableParent.scrollHeight > scrollableParent.clientHeight) return;

    const now = performance.now();
    const rawDelta = e.deltaMode === 1 ? e.deltaY * 28 : e.deltaMode === 2 ? e.deltaY * window.innerHeight * 0.8 : e.deltaY;

    // Ignore micro-jitter noise (< 3px)
    if (Math.abs(rawDelta) < 3) {
      e.preventDefault();
      return;
    }

    const dir = Math.sign(rawDelta);
    // Detect rapid tremor reversal (back-and-forth jitter within 140ms) and dampen it safely
    if (lastWheelDir && dir !== lastWheelDir && now - lastWheelTime < 140) {
      reversalCount += 1;
      if (reversalCount >= 1 && Math.abs(rawDelta) < 60) {
        e.preventDefault();
        lastWheelTime = now;
        return;
      }
    } else if (now - lastWheelTime > 220) {
      reversalCount = 0;
    }

    lastWheelDir = dir;
    lastWheelTime = now;
    e.preventDefault();

    // Clamp sudden involuntary wheel spikes so page never jumps wildly
    const dampedDelta = Math.max(-160, Math.min(160, rawDelta * 0.85));
    if (!scrollRaf) {
      scrollTarget = window.scrollY + dampedDelta;
      scrollRaf = window.requestAnimationFrame(stepScroll);
    } else {
      scrollTarget += dampedDelta;
    }
  };

  const onPointerDown = (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const prefs = getPrefs();
    if (!prefs.steadyMode) return;
    if (e.target?.closest?.('canvas')) return;

    const directBtn = e.target?.closest?.(INTERACTIVE_SELECTOR);
    if (directBtn) {
      pendingPress = {
        el: directBtn,
        x: e.clientX,
        y: e.clientY,
        t: performance.now(),
        wasMagnetic: false,
      };
      return;
    }

    // Check if user tapped just outside a button (magnetic expanded trigger area)
    if (e.target?.closest?.(IGNORE_PROXIMITY_SELECTOR)) {
      pendingPress = null;
      return;
    }

    const near = findNearestInteractive(e.clientX, e.clientY, prefs.magneticRadius || 18);
    if (near) {
      pendingPress = {
        el: near,
        x: e.clientX,
        y: e.clientY,
        t: performance.now(),
        wasMagnetic: true,
      };
    } else {
      pendingPress = null;
    }
  };

  const onPointerUp = (e) => {
    const press = pendingPress;
    pendingPress = null;
    if (!press) return;

    const prefs = getPrefs();
    if (!prefs.steadyMode) return;

    const now = performance.now();
    const moveDist = Math.hypot(e.clientX - press.x, e.clientY - press.y);
    // If user moved far, treat as scroll/drag rather than a tap
    if (moveDist > 30) return;

    const directUp = e.target?.closest?.(INTERACTIVE_SELECTOR);

    // Case A: User tapped just outside a button (magnetic zone)
    // Case B: User pressed a button but their hand shook slightly off the edge before releasing
    const needsAssistedClick =
      press.wasMagnetic || (directUp !== press.el && distanceToRect(e.clientX, e.clientY, press.el.getBoundingClientRect()) <= 28);

    if (!needsAssistedClick) return;

    // Suppress erratic rapid taps
    const lastHit = lastClickByEl.get(press.el) || 0;
    if (now - lastHit < (prefs.tapCooldownMs || 420)) return;

    lastClickByEl.set(press.el, now);
    showAssistRipple(e.clientX, e.clientY, press.el);
    bypassGuard = true;
    try {
      press.el.click();
    } finally {
      bypassGuard = false;
    }
  };

  const onClickCapture = (e) => {
    if (bypassGuard) return;
    const prefs = getPrefs();
    if (!prefs.steadyMode) return;

    const target = e.target?.closest?.(INTERACTIVE_SELECTOR);
    if (!target) return;
    // Allow label->input synthetic click forwarding cleanly
    if (e.target.tagName === 'INPUT' && target.tagName === 'LABEL') return;

    const now = performance.now();
    const cooldown = prefs.tapCooldownMs || 420;

    // 1. Per-button tremor debounce (prevents accidental double/triple activation)
    const prevElTime = lastClickByEl.get(target) || 0;
    if (now - prevElTime < cooldown) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }

    // 2. Erratic non-periodic multi-tap burst guard across adjacent controls
    while (recentTaps.length && now - recentTaps[0].t > 700) {
      recentTaps.shift();
    }
    const lastTap = recentTaps[recentTaps.length - 1];
    if (lastTap && lastTap.el !== target && now - lastTap.t < 210) {
      // Very rapid switch between two different buttons (<210ms) indicates finger tremor slip
      e.preventDefault();
      e.stopPropagation();
      return;
    }

    lastClickByEl.set(target, now);
    recentTaps.push({ el: target, t: now });
  };

  window.addEventListener('wheel', onWheel, { passive: false });
  document.addEventListener('pointerdown', onPointerDown, true);
  document.addEventListener('pointerup', onPointerUp, true);
  document.addEventListener('click', onClickCapture, true);

  return () => {
    if (scrollRaf) window.cancelAnimationFrame(scrollRaf);
    window.removeEventListener('wheel', onWheel);
    document.removeEventListener('pointerdown', onPointerDown, true);
    document.removeEventListener('pointerup', onPointerUp, true);
    document.removeEventListener('click', onClickCapture, true);
  };
}
