// A frame-driven, speed-scaled clock. All build animations await this clock, so
// 2x speed, pausing in background tabs and aborting on teardown are handled in one place.

export class SwarmAborted extends Error {
  constructor() {
    super('swarm-aborted');
    this.name = 'SwarmAborted';
  }
}

export const isAborted = (e: unknown): boolean => e instanceof SwarmAborted;

interface Waiter {
  at: number;
  resolve: () => void;
  reject: (e: unknown) => void;
}

interface Tween {
  start: number;
  dur: number;
  fn: (t: number) => void;
  resolve: () => void;
  reject: (e: unknown) => void;
}

export class Clock {
  now = 0;
  speed = 1;
  private waiters = new Set<Waiter>();
  private tweens = new Set<Tween>();
  private dead = false;

  get alive(): boolean {
    return !this.dead;
  }

  /** Advance by a real-time delta (ms). Large gaps (tab switch) are clamped. */
  tick(realDtMs: number): void {
    if (this.dead) return;
    this.now += Math.min(Math.max(realDtMs, 0), 64) * this.speed;
    for (const tw of this.tweens) {
      const t = tw.dur <= 0 ? 1 : Math.min((this.now - tw.start) / tw.dur, 1);
      try {
        tw.fn(t);
      } catch (e) {
        this.tweens.delete(tw);
        tw.reject(e);
        continue;
      }
      if (t >= 1) {
        this.tweens.delete(tw);
        tw.resolve();
      }
    }
    for (const w of this.waiters) {
      if (w.at <= this.now) {
        this.waiters.delete(w);
        w.resolve();
      }
    }
  }

  wait(ms: number): Promise<void> {
    if (this.dead) return Promise.reject(new SwarmAborted());
    if (ms <= 0) return Promise.resolve();
    return new Promise((resolve, reject) => {
      this.waiters.add({ at: this.now + ms, resolve, reject });
    });
  }

  /** Runs fn(t) with t in [0,1] every frame for `ms` clock-milliseconds. */
  tween(ms: number, fn: (t: number) => void): Promise<void> {
    if (this.dead) return Promise.reject(new SwarmAborted());
    try {
      fn(0);
    } catch (e) {
      return Promise.reject(e);
    }
    return new Promise((resolve, reject) => {
      this.tweens.add({ start: this.now, dur: ms, fn, resolve, reject });
    });
  }

  /** Fire-and-forget helper that swallows aborts (used for decorative effects). */
  later(ms: number, fn: () => void): void {
    this.wait(ms).then(fn, () => undefined);
  }

  kill(): void {
    if (this.dead) return;
    this.dead = true;
    const err = new SwarmAborted();
    for (const w of this.waiters) w.reject(err);
    for (const t of this.tweens) t.reject(err);
    this.waiters.clear();
    this.tweens.clear();
  }
}

export const easeOutQuad = (t: number): number => 1 - (1 - t) * (1 - t);
export const easeInOut = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
export const easeOutBack = (t: number): number => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

/** cubic-bezier(0.25, 0.46, 0.45, 0.94) — the spec's rect-drag curve. */
export function rectEase(t: number): number {
  return cubicBezier(0.25, 0.46, 0.45, 0.94, t);
}

function cubicBezier(p1x: number, p1y: number, p2x: number, p2y: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const cx = 3 * p1x;
  const bx = 3 * (p2x - p1x) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * p1y;
  const by = 3 * (p2y - p1y) - cy;
  const ay = 1 - cy - by;
  let t = x;
  for (let i = 0; i < 8; i++) {
    const xt = ((ax * t + bx) * t + cx) * t - x;
    const d = (3 * ax * t + 2 * bx) * t + cx;
    if (Math.abs(xt) < 1e-5 || d === 0) break;
    t -= xt / d;
  }
  t = Math.min(Math.max(t, 0), 1);
  return ((ay * t + by) * t + cy) * t;
}

export const rand = (a: number, b: number): number => a + Math.random() * (b - a);
export const clamp = (v: number, a: number, b: number): number => Math.min(Math.max(v, a), b);
