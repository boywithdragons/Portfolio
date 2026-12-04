// The cursor agents: SVG cursor + name pill, spring physics for directed moves,
// boids flocking while idle. A spatial grid keeps flocking cheap as the swarm grows.

import { SwarmAborted, rand } from './clock';
import type { AgentDef, Layer } from './types';

export type Tool = 'arrow' | 'crosshair' | 'ibeam' | 'pen';

// Spring constants from the spec.
const K = 180;
const C = 22;
const M = 1;
export const PHYS_DT = 0.016;

// Boids radii.
const SEPARATION = 80;
const ALIGNMENT = 120;
const COHESION = 150;
const MOUSE_RADIUS = 100;
const EDGE_MARGIN = 40;
const IDLE_MIN = 0.8;
const IDLE_MAX = 1.4;
/** Spatial hash cell size — a little larger than the largest neighbour radius. */
const CELL = 160;

const ICONS: Record<Tool, { svg: (c: string) => string; ox: number; oy: number }> = {
  arrow: {
    ox: -2,
    oy: -2,
    svg: (c) =>
      `<svg width="20" height="22" viewBox="0 0 20 22"><path d="M2 2 L2 18.5 L6.6 14.2 L9.7 20.8 L12.6 19.5 L9.5 13 L15.6 12.8 Z" fill="${c}" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg>`,
  },
  crosshair: {
    ox: -11,
    oy: -11,
    svg: (c) =>
      `<svg width="22" height="22" viewBox="0 0 22 22"><g stroke="#fff" stroke-width="3.2" stroke-linecap="round"><path d="M11 1.5v7M11 13.5v7M1.5 11h7M13.5 11h7"/></g><g stroke="${c}" stroke-width="1.6" stroke-linecap="round"><path d="M11 1.5v7M11 13.5v7M1.5 11h7M13.5 11h7"/></g></svg>`,
  },
  ibeam: {
    ox: -6,
    oy: -11,
    svg: (c) =>
      `<svg width="12" height="22" viewBox="0 0 12 22"><g fill="none" stroke-linecap="round"><path d="M2 1.5c2 0 4 .6 4 2.5v14c0 1.9 2 2.5 4 2.5M10 1.5c-2 0-4 .6-4 2.5v14c0 1.9-2 2.5-4 2.5M3.5 11h5" stroke="#fff" stroke-width="3.2"/><path d="M2 1.5c2 0 4 .6 4 2.5v14c0 1.9 2 2.5 4 2.5M10 1.5c-2 0-4 .6-4 2.5v14c0 1.9-2 2.5-4 2.5M3.5 11h5" stroke="${c}" stroke-width="1.5"/></g></svg>`,
  },
  pen: {
    ox: -2,
    oy: -20,
    svg: (c) =>
      `<svg width="22" height="22" viewBox="0 0 22 22"><path d="M2 20 L5 12 L14.5 2.5 L19.5 7.5 L10 17 Z" fill="${c}" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/><circle cx="8.6" cy="13.4" r="1.6" fill="#fff"/><path d="M2 20 L8.2 13.8" stroke="#fff" stroke-width="1.2"/></svg>`,
  },
};

interface LayerPoint {
  x: number;
  y: number;
  layer: Layer;
}

export interface CursorEnv {
  scrollY: () => number;
  now: () => number;
}

export class SpringCursor {
  readonly def: AgentDef;
  readonly index: number;
  x: number;
  y: number;
  /** Velocity in px/s. */
  vx = 0;
  vy = 0;
  mode: 'idle' | 'spring' | 'kinematic' = 'idle';
  busy = false;
  status = 'idle';
  tool: Tool = 'arrow';
  readonly el: HTMLDivElement;
  private statusEl: HTMLSpanElement;
  private pillEl: HTMLDivElement;
  private icons = new Map<Tool, HTMLDivElement>();
  private target: LayerPoint | null = null;
  private waypoint: LayerPoint | null = null;
  private arrival: { resolve: () => void; reject: (e: unknown) => void; deadline: number } | null = null;
  private env: CursorEnv;

  constructor(index: number, def: AgentDef, parent: HTMLElement, x: number, y: number, env: CursorEnv) {
    this.index = index;
    this.def = def;
    this.x = x;
    this.y = y;
    this.env = env;
    const el = document.createElement('div');
    el.className = 'cursor';
    el.style.setProperty('--c', def.color);
    const pill = document.createElement('div');
    pill.className = 'pill';
    pill.innerHTML = `<i></i><b>${def.name}</b>`;
    this.statusEl = document.createElement('span');
    this.statusEl.textContent = ' · idle';
    pill.appendChild(this.statusEl);
    el.appendChild(pill);
    parent.appendChild(el);
    this.el = el;
    this.pillEl = pill;
    // Only the tool in use is materialised; the other three are created on
    // first use. Parsing 4 SVGs per agent on mount costs a long first frame.
    this.icons.set('arrow', this.makeIcon('arrow', true));
    this.render();
  }

  private makeIcon(tool: Tool, on: boolean): HTMLDivElement {
    const ic = document.createElement('div');
    ic.className = 'ico';
    ic.innerHTML = ICONS[tool].svg(this.def.color);
    ic.style.left = `${ICONS[tool].ox}px`;
    ic.style.top = `${ICONS[tool].oy}px`;
    ic.dataset.on = String(on);
    this.el.insertBefore(ic, this.pillEl);
    return ic;
  }

  private iconFor(tool: Tool): HTMLDivElement {
    let ic = this.icons.get(tool);
    if (!ic) {
      ic = this.makeIcon(tool, false);
      this.icons.set(tool, ic);
    }
    return ic;
  }

  setTool(t: Tool): void {
    if (t === this.tool) return;
    this.iconFor(this.tool).dataset.on = 'false';
    this.iconFor(t).dataset.on = 'true';
    this.tool = t;
  }

  setStatus(s: string): void {
    if (s === this.status) return;
    this.status = s;
    this.statusEl.textContent = ` · ${s}`;
  }

  toViewport(p: LayerPoint): { x: number; y: number } {
    return { x: p.x, y: p.layer === 'page' ? p.y - this.env.scrollY() : p.y };
  }

  /** Spring towards (x,y) along a curved path. Resolves on arrival. */
  moveTo(x: number, y: number, layer: Layer, timeoutMs = 2200): Promise<void> {
    this.settle(new SwarmAborted());
    this.mode = 'spring';
    this.target = { x, y, layer };
    const tv = this.toViewport(this.target);
    const dx = tv.x - this.x;
    const dy = tv.y - this.y;
    const d = Math.hypot(dx, dy);
    if (d > 60) {
      const off = rand(60, 120) * (Math.random() < 0.5 ? -1 : 1);
      const mx = this.x + dx / 2 - (dy / d) * off;
      const my = this.y + dy / 2 + (dx / d) * off;
      this.waypoint = { x: mx, y: layer === 'page' ? my + this.env.scrollY() : my, layer };
    } else {
      this.waypoint = null;
    }
    return new Promise((resolve, reject) => {
      this.arrival = { resolve, reject, deadline: this.env.now() + timeoutMs };
    });
  }

  /** Kinematic placement (cursor glued to a drag handle / caret). Viewport coords. */
  placeViewport(x: number, y: number): void {
    this.mode = 'kinematic';
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
  }

  place(x: number, y: number, layer: Layer): void {
    const v = this.toViewport({ x, y, layer });
    this.placeViewport(v.x, v.y);
  }

  /** Spring-follow a target without waiting (used for orbit/convergence choreography). */
  follow(x: number, y: number): void {
    this.mode = 'spring';
    this.waypoint = null;
    this.target = { x, y, layer: 'fixed' };
  }

  release(): void {
    this.mode = 'idle';
    this.target = null;
    this.waypoint = null;
    // Hand residual spring velocity to the flock at a sane speed.
    const sp = Math.hypot(this.vx, this.vy) * PHYS_DT;
    if (sp > IDLE_MAX) {
      this.vx *= IDLE_MAX / sp;
      this.vy *= IDLE_MAX / sp;
    }
  }

  /** Reject any pending arrival (teardown / reassignment). */
  cancel(): void {
    this.settle(new SwarmAborted());
  }

  private settle(err?: unknown): void {
    const a = this.arrival;
    this.arrival = null;
    if (!a) return;
    if (err) a.reject(err);
    else a.resolve();
  }

  stepSpring(dt: number): void {
    if (this.mode !== 'spring' || !this.target) return;
    const goal = this.toViewport(this.waypoint ?? this.target);
    const ax = (-K * (this.x - goal.x) - C * this.vx) / M;
    const ay = (-K * (this.y - goal.y) - C * this.vy) / M;
    this.vx += ax * dt;
    this.vy += ay * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    const dist = Math.hypot(this.x - goal.x, this.y - goal.y);
    if (this.waypoint && dist < 40) this.waypoint = null;
    if (!this.waypoint && this.arrival) {
      const speed = Math.hypot(this.vx, this.vy);
      if ((dist < 4 && speed < 90) || this.env.now() > this.arrival.deadline) {
        if (dist >= 4) {
          this.x = goal.x;
          this.y = goal.y;
        }
        this.settle();
      }
    }
  }

  render(): void {
    this.el.style.transform = `translate3d(${this.x.toFixed(1)}px, ${this.y.toFixed(1)}px, 0)`;
  }

  destroy(): void {
    this.cancel();
    this.el.remove();
  }
}

/**
 * One boids step for every idle agent. Velocities are px/s; the spec's 0.8–1.4 px/frame is enforced.
 * A 160px spatial hash limits neighbour checks to the surrounding cells, so the cost stays
 * roughly linear as the agent count grows instead of O(n²).
 */
export function flock(
  agents: SpringCursor[],
  mouse: { x: number; y: number } | null,
  vw: number,
  vh: number,
): void {
  if (!agents.length) return;

  const grid = new Map<string, SpringCursor[]>();
  for (const a of agents) {
    if (a.mode !== 'idle') continue;
    const key = `${Math.floor(a.x / CELL)},${Math.floor(a.y / CELL)}`;
    const cell = grid.get(key);
    if (cell) cell.push(a);
    else grid.set(key, [a]);
  }

  for (const a of agents) {
    if (a.mode !== 'idle') continue;
    let sx = 0, sy = 0, ax = 0, ay = 0, an = 0, cx = 0, cy = 0, cn = 0;
    const gx = Math.floor(a.x / CELL);
    const gy = Math.floor(a.y / CELL);
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        const cell = grid.get(`${gx + ox},${gy + oy}`);
        if (!cell) continue;
        for (const b of cell) {
          if (a === b) continue;
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const d = Math.hypot(dx, dy) || 0.001;
          if (d < SEPARATION) {
            sx += (dx / d) * (SEPARATION - d) / SEPARATION;
            sy += (dy / d) * (SEPARATION - d) / SEPARATION;
          }
          if (d < ALIGNMENT) {
            ax += b.vx * PHYS_DT;
            ay += b.vy * PHYS_DT;
            an++;
          }
          if (d < COHESION) {
            cx += b.x;
            cy += b.y;
            cn++;
          }
        }
      }
    }
    let vx = a.vx * PHYS_DT;
    let vy = a.vy * PHYS_DT;
    let steerX = sx * 0.9;
    let steerY = sy * 0.9;
    if (an) {
      steerX += (ax / an - vx) * 0.05;
      steerY += (ay / an - vy) * 0.05;
    }
    if (cn) {
      steerX += (cx / cn - a.x) * 0.002;
      steerY += (cy / cn - a.y) * 0.002;
    }
    let fleeing = false;
    if (mouse) {
      const dx = a.x - mouse.x;
      const dy = a.y - mouse.y;
      const d = Math.hypot(dx, dy) || 0.001;
      if (d < MOUSE_RADIUS) {
        fleeing = true;
        steerX += (dx / d) * (MOUSE_RADIUS - d) / MOUSE_RADIUS * 1.6;
        steerY += (dy / d) * (MOUSE_RADIUS - d) / MOUSE_RADIUS * 1.6;
      }
    }
    const left = EDGE_MARGIN + 20;
    const top = EDGE_MARGIN + 20;
    if (a.x < left) steerX += (left - a.x) / EDGE_MARGIN * 0.25;
    if (a.x > vw - EDGE_MARGIN) steerX -= (a.x - (vw - EDGE_MARGIN)) / EDGE_MARGIN * 0.25;
    if (a.y < top) steerY += (top - a.y) / EDGE_MARGIN * 0.25;
    if (a.y > vh - EDGE_MARGIN) steerY -= (a.y - (vh - EDGE_MARGIN)) / EDGE_MARGIN * 0.25;
    steerX += (Math.random() - 0.5) * 0.06;
    steerY += (Math.random() - 0.5) * 0.06;

    vx += steerX * 0.12;
    vy += steerY * 0.12;
    const sp = Math.hypot(vx, vy) || 0.001;
    const max = fleeing ? IDLE_MAX * 2.2 : IDLE_MAX;
    const s = Math.min(Math.max(sp, IDLE_MIN), max);
    vx = (vx / sp) * s;
    vy = (vy / sp) * s;
    a.x += vx;
    a.y += vy;
    a.vx = vx / PHYS_DT;
    a.vy = vy / PHYS_DT;
  }
}

export const CURSOR_CSS = `
.cursor{position:absolute;left:0;top:0;will-change:transform;transition:opacity .3s}
.cursor .ico{position:absolute;transition:opacity 150ms ease,transform 150ms ease;transform-origin:center}
.cursor .ico[data-on="false"]{opacity:0;transform:scale(.55) rotate(-20deg)}
.cursor .ico[data-on="true"]{opacity:1;transform:none}
.cursor .ico svg{display:block;filter:drop-shadow(0 1px 1.5px rgba(0,0,0,.45))}
.cursor .pill{position:absolute;left:14px;top:20px;white-space:nowrap;display:flex;align-items:center;gap:5px;
  font:600 11px/1 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:#fff;background:var(--c);
  padding:4px 8px 4px 6px;border-radius:999px;box-shadow:0 2px 8px rgba(0,0,0,.35);max-width:260px;overflow:hidden;text-overflow:ellipsis}
.cursor .pill i{width:6px;height:6px;border-radius:50%;background:#fff;opacity:.9;flex:none}
.cursor .pill span{font-weight:400;opacity:.9;overflow:hidden;text-overflow:ellipsis}
`;
