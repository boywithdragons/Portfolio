// Swarm engine: owns the Shadow-DOM overlay, the shared RAF loop, the task scheduler
// and the three phases (snapshot → blank & build → hand off).

import { CURSOR_CSS, PHYS_DT, SpringCursor, flock } from './agent';
import { SwarmAudio } from './audio';
import { Clock, easeInOut, isAborted } from './clock';
import { agentDefsFor, initialAgentCount, MIN_AGENTS } from './config';
import { HUD_CSS, Hud } from './hud';
import { RULER_SIZE, Rulers } from './ruler';
import { discoverSections, findLogo, snapshotSection } from './snapshot';
import { BUILD_CSS, runTask, type BuildCtx } from './tasks';
import { HIDE_STYLE_ID, type AgentDef, type Layer, type SectionInfo, type Task } from './types';

export const BUILDING_ATTR = 'data-swarm-building';
const RAISE_ATTR = 'data-swarm-raise';
const TASK_TIMEOUT_MS = 4000;
/** Leave the rest of the frame for rendering: assign tasks for at most this long. */
const TASK_BUDGET_MS = 6;
/** Degrade the swarm when the rolling average frame time exceeds this. */
const FRAME_BUDGET_MS = 24;

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Lift the toggle above the overlay. Done with inline styles on its outermost
 * stacking-context ancestor: a full-page `visibility` stylesheet swap costs
 * >100ms on this page, and the overlay's opaque backdrop already hides it.
 */
const RAISED = new Map<HTMLElement, { pos: string; z: string; moved: boolean }>();

function raiseToggle(): void {
  const toggle = document.querySelector('[data-swarm-ignore]');
  if (!toggle) return;
  let target = toggle as HTMLElement;
  for (let n: Element | null = toggle; n && n !== document.body; n = n.parentElement) {
    if (createsStackingContext(getComputedStyle(n))) target = n as HTMLElement;
  }
  if (RAISED.has(target)) return;
  const cs = getComputedStyle(target);
  const moved = cs.position === 'static';
  RAISED.set(target, { pos: target.style.position, z: target.style.zIndex, moved });
  if (moved) target.style.position = 'relative';
  target.style.zIndex = '2147483001';
  target.setAttribute(RAISE_ATTR, '');
}

function createsStackingContext(cs: CSSStyleDeclaration): boolean {
  return (
    cs.position === 'fixed' ||
    cs.position === 'sticky' ||
    (cs.position !== 'static' && cs.zIndex !== 'auto') ||
    parseFloat(cs.opacity) < 1 ||
    cs.transform !== 'none' ||
    cs.filter !== 'none' ||
    (cs.getPropertyValue('backdrop-filter') || 'none') !== 'none' ||
    cs.isolation === 'isolate' ||
    /transform|opacity/.test(cs.willChange)
  );
}

/** Restore the toggle's original stacking and drop the building marker. */
export function clearSwarmHide(): void {
  if (typeof document === 'undefined') return;
  document.documentElement.removeAttribute(BUILDING_ATTR);
  for (const [el, prev] of RAISED) {
    if (prev.moved) el.style.position = prev.pos;
    el.style.zIndex = prev.z;
    el.removeAttribute(RAISE_ATTR);
  }
  RAISED.clear();
  // Remove a stale stylesheet from older builds / hot reloads.
  document.getElementById(HIDE_STYLE_ID)?.remove();
}

interface Scroller {
  /** Element whose scrollTop drives the page layer (null = window/document). */
  el: HTMLElement | null;
  y: () => number;
  height: () => number;
  toTop: () => void;
}

function findScroller(): Scroller {
  const se = (document.scrollingElement ?? document.documentElement) as HTMLElement;
  const scrolls = (el: Element): boolean => {
    const cs = getComputedStyle(el);
    return /(auto|scroll|overlay)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1;
  };
  if (se.scrollHeight <= se.clientHeight + 1) {
    const cands = [document.body, ...Array.from(document.body.children), document.querySelector('main')].filter(
      (x): x is HTMLElement => !!x,
    );
    const el = cands.find(scrolls);
    if (el) {
      return {
        el,
        y: () => el.scrollTop,
        height: () => el.scrollHeight,
        toTop: () => el.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }),
      };
    }
  }
  return {
    el: null,
    y: () => window.scrollY || se.scrollTop || 0,
    height: () => Math.max(se.scrollHeight, document.body.scrollHeight),
    toTop: () => window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }),
  };
}

const SHADOW_CSS = `
:host{display:block}
*{box-sizing:border-box}
#backdrop{position:fixed;inset:0;background-color:#0e0e16;
  background-image:radial-gradient(rgba(255,255,255,.07) 1px,transparent 1px);background-size:20px 20px}
#build-layer,#guide-layer,#cursor-layer,#hud-layer{position:fixed;inset:0;overflow:hidden;pointer-events:none}
#ruler-layer{position:fixed;left:0;top:0;pointer-events:none}
#backdrop{z-index:0}#build-layer{z-index:1}#guide-layer{z-index:2}#ruler-layer{z-index:3}#cursor-layer{z-index:4}#hud-layer{z-index:5}
.fade{transition:opacity 600ms ease}
.gone{opacity:0}
${BUILD_CSS}
${CURSOR_CSS}
${HUD_CSS}
`;

export interface EngineOptions {
  speed: 1 | 2;
  onComplete: () => void;
  /** Fired once the overlay starts its 600ms fade, while the page is still covered. */
  onReveal?: () => void;
}

type Phase = 'idle' | 'intro' | 'build' | 'handoff' | 'done';

export class SwarmEngine {
  /** Only one engine may own the Shadow-DOM host at a time (React StrictMode mounts twice). */
  private static active: SwarmEngine | null = null;

  private opts: EngineOptions;
  private phase: Phase = 'idle';
  private gen = 0;
  private speed: 1 | 2;
  private clock = new Clock();
  private scene = new Clock();
  private host: HTMLElement | null = null;
  private els: Record<string, HTMLElement> = {};
  private layerEls: Record<Layer, { build: HTMLElement; guide: HTMLElement; fx: HTMLElement }> | null = null;
  private agents: SpringCursor[] = [];
  private sections: SectionInfo[] = [];
  private tasks = new Map<number, Task>();
  private pending: Task[] = [];
  private nextId = 1;
  private raf = 0;
  private last = 0;
  private acc = 0;
  private lastSy = Number.NaN;
  private mouse: { x: number; y: number } | null = null;
  private scroller: Scroller | null = null;
  /** Cached scroll offset: reading scrollTop inside the frame forces a full layout. */
  private scrollPos = 0;
  private io: IntersectionObserver | null = null;
  private cleanups: (() => void)[] = [];
  private audio = new SwarmAudio();
  private rulers: Rulers | null = null;
  private hud: Hud | null = null;
  private hudAt = 0;
  private ctx: BuildCtx | null = null;
  private orbit: { cx: number; cy: number; r: number; spin: number } | null = null;
  private completing = false;
  private tempo = 1;
  private agentCount = MIN_AGENTS;
  private frameTime = 0;
  private frameCount = 0;
  private lastDegrade = 0;

  constructor(opts: EngineOptions) {
    this.opts = opts;
    this.speed = opts.speed;
  }

  // ───────────── lifecycle ─────────────

  start(): void {
    if (typeof window === 'undefined' || this.phase !== 'idle') return;
    if (SwarmEngine.active && SwarmEngine.active !== this) return;
    SwarmEngine.active = this;
    // Remove a stale host left behind by a crashed hot reload before mounting a new one.
    document.querySelector('swarm-host')?.remove();
    this.agentCount = initialAgentCount();
    if (prefersReducedMotion()) {
      this.phase = 'done';
      clearSwarmHide();
      queueMicrotask(() => this.opts.onComplete());
      return;
    }
    document.documentElement.setAttribute(BUILDING_ATTR, '');
    raiseToggle();
    this.mount();
    this.scroller = findScroller();
    this.scrollPos = this.readScroll();
    this.bindEvents();
    this.raf = requestAnimationFrame(this.loop);
    // Measuring every section forces layout; let the overlay paint one frame
    // first so the click itself stays off the long-task critical path.
    requestAnimationFrame(() => {
      if (this.phase === 'done' || this.phase === 'handoff') return;
      this.sections = discoverSections();
      this.observe();
    });
    void this.introWhenReady(1500);
  }

  setSpeed(s: 1 | 2): void {
    this.speed = s;
    this.clock.speed = s;
    this.hud?.setSpeed(s);
  }

  /** Esc / Go Live / toggle click: reveal the real page now and hand off. */
  goLive(): void {
    void this.handoff(true);
  }

  replay(keepScroll = false): void {
    if (this.phase === 'handoff' || this.phase === 'done' || this.phase === 'idle') return;
    this.gen++;
    this.completing = false;
    this.clock.kill();
    this.clock = new Clock();
    this.clock.speed = this.speed;
    for (const a of this.agents) {
      a.cancel();
      a.busy = false;
      a.release();
      a.setTool('arrow');
      a.setStatus('idle');
    }
    if (this.layerEls) {
      for (const l of Object.values(this.layerEls)) {
        l.build.innerHTML = '';
        l.guide.innerHTML = '';
        l.fx.innerHTML = '';
      }
    }
    this.ctx?.registry.clear();
    if (this.ctx) this.ctx.guides.length = 0;
    this.rulers?.clearMarks();
    this.tasks.clear();
    this.pending = [];
    this.io?.disconnect();
    if (!keepScroll) this.scroller?.toTop();
    this.scroller = findScroller();
    this.scrollPos = this.readScroll();
    this.sections = discoverSections();
    // Let scroll settle before observing so the top sections unlock first.
    requestAnimationFrame(() => this.observe());
    void this.intro(700);
  }

  /** React unmount: tear everything down without calling onComplete. */
  destroy(): void {
    if (SwarmEngine.active === this) SwarmEngine.active = null;
    if (this.phase === 'done' && !this.host) return;
    this.phase = 'done';
    this.teardown();
  }

  // ───────────── DOM ─────────────

  private mount(): void {
    if (!customElements.get('swarm-host')) {
      customElements.define('swarm-host', class extends HTMLElement {});
    }
    const host = document.createElement('swarm-host');
    host.setAttribute('aria-hidden', 'true');
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483000;pointer-events:none;display:block;';
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${SHADOW_CSS}</style>
      <div id="backdrop" class="fade"></div>
      <canvas id="ruler-layer"></canvas>
      <div id="build-layer" class="fade"><div class="layer" data-l="page"></div><div class="layer" data-l="fixed"></div></div>
      <div id="guide-layer" class="fade">
        <div class="layer g" data-l="page"></div><div class="layer g" data-l="fixed"></div>
        <div class="layer fx" data-l="page"></div><div class="layer fx" data-l="fixed"></div>
      </div>
      <div id="cursor-layer"></div>
      <div id="hud-layer"></div>`;
    document.body.appendChild(host);
    this.host = host;
    const q = (s: string): HTMLElement => root.querySelector(s) as HTMLElement;
    this.els = {
      backdrop: q('#backdrop'),
      build: q('#build-layer'),
      guide: q('#guide-layer'),
      cursor: q('#cursor-layer'),
      hudLayer: q('#hud-layer'),
    };
    this.layerEls = {
      page: { build: q('#build-layer [data-l="page"]'), guide: q('#guide-layer .g[data-l="page"]'), fx: q('#guide-layer .fx[data-l="page"]') },
      fixed: { build: q('#build-layer [data-l="fixed"]'), guide: q('#guide-layer .g[data-l="fixed"]'), fx: q('#guide-layer .fx[data-l="fixed"]') },
    };
    this.rulers = new Rulers(q('#ruler-layer') as HTMLCanvasElement);
    const defs = agentDefsFor(this.agentCount);
    this.hud = new Hud(this.els.hudLayer, defs, {
      onSpeed: () => this.setSpeed(this.speed === 1 ? 2 : 1),
      onReplay: () => this.replay(false),
      onGoLive: () => this.goLive(),
      onAudio: () => {
        this.audio.setMuted(!this.audio.muted);
        this.hud?.setAudio(!this.audio.muted);
      },
    });
    this.hud.setSpeed(this.speed);
    this.clock.speed = this.speed;

    const layers = this.layerEls;
    if (!layers) throw new Error('Swarm layers not ready');
    const ctx = {
      audio: this.audio,
      rulers: this.rulers as Rulers,
      layers,
      registry: new Map<number, HTMLElement>(),
      guides: [] as BuildCtx['guides'],
      scrollY: this.scrollY.bind(this),
      docHeight: () => this.scroller?.height() ?? document.documentElement.scrollHeight,
      vw: () => window.innerWidth,
      vh: () => window.innerHeight,
    } as BuildCtx;
    // Replay replaces the clock instance, so expose it through a live getter.
    Object.defineProperty(ctx, 'clock', { get: () => this.clock, enumerable: true });
    this.ctx = ctx;
    this.placeHud();
  }

  /** Materialise cursors in small batches so the first click stays under 100ms. */
  private addAgents(defs: AgentDef[], from: number, total: number): void {
    const logo = this.logoCenter();
    const cursorLayer = this.els.cursor;
    if (!cursorLayer) return;
    this.agents.push(
      ...defs.map(
        (def, j) =>
          new SpringCursor(
            from + j,
            def,
            cursorLayer,
            logo.x + Math.cos(((from + j) / total) * Math.PI * 2) * 30,
            logo.y + Math.sin(((from + j) / total) * Math.PI * 2) * 30,
            {
              scrollY: () => this.scrollY(),
              now: () => this.clock.now,
            },
          ),
      ),
    );
  }

  private placeHud(): void {
    const header = document.querySelector('body header');
    let bottom = 24;
    if (header) {
      const r = header.getBoundingClientRect();
      if (r.height > 0 && r.top > window.innerHeight / 2) bottom = window.innerHeight - r.top + 8;
    }
    this.hud?.setBottom(bottom);
  }

  private bindEvents(): void {
    const on = <K extends keyof WindowEventMap>(type: K, fn: (e: WindowEventMap[K]) => void, opt?: AddEventListenerOptions): void => {
      window.addEventListener(type, fn, opt);
      this.cleanups.push(() => window.removeEventListener(type, fn, opt));
    };
    on('pointermove', (e) => (this.mouse = { x: e.clientX, y: e.clientY }), { passive: true });
    on('blur', () => (this.mouse = null));
    on('keydown', (e) => {
      if (e.key === 'Escape') this.goLive();
    });
    // Do not advance the build clock while the tab is hidden; reset on return.
    const onVisibility = () => {
      if (!document.hidden) {
        this.last = 0;
        this.acc = 0;
        this.scrollPos = this.readScroll();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    this.cleanups.push(() => document.removeEventListener('visibilitychange', onVisibility));
    // Keep the cached offset fresh without forcing layout from inside the RAF loop.
    const onScroll = (): void => {
      this.scrollPos = this.readScroll();
    };
    on('scroll', onScroll, { passive: true });
    const scrollEl = this.scroller?.el;
    if (scrollEl) {
      scrollEl.addEventListener('scroll', onScroll, { passive: true });
      this.cleanups.push(() => scrollEl.removeEventListener('scroll', onScroll));
    }
    let t = 0;
    let lastW = window.innerWidth;
    on('resize', () => {
      window.clearTimeout(t);
      t = window.setTimeout(() => {
        this.placeHud();
        if (Math.abs(window.innerWidth - lastW) > 2) {
          lastW = window.innerWidth;
          this.replay(true);
        }
      }, 450);
    });
    this.cleanups.push(() => window.clearTimeout(t));
  }

  private observe(): void {
    if (typeof IntersectionObserver === 'undefined') {
      this.sections.forEach((s) => void this.unlock(s));
      return;
    }
    const gen = this.gen;
    this.io?.disconnect();
    this.io = new IntersectionObserver(
      (entries) => {
        if (gen !== this.gen) return;
        for (const en of entries) {
          if (!en.isIntersecting) continue;
          const enough = en.intersectionRatio >= 0.15 || en.intersectionRect.height >= window.innerHeight * 0.15;
          if (!enough) continue;
          const s = this.sections.find((x) => x.roots.includes(en.target));
          if (s) void this.unlock(s);
        }
      },
      { threshold: [0, 0.15, 0.3, 0.6] },
    );
    for (const s of this.sections) for (const r of s.roots) this.io.observe(r);
  }

  /** A snapshot must not publish tasks after a replay/hand-off or a newer generation. */
  private stopped(gen: number): boolean {
    return gen !== this.gen || this.phase === 'handoff' || this.phase === 'done';
  }

  private async unlock(s: SectionInfo): Promise<void> {    if (s.state !== 'waiting') return;
    s.state = 'snapshotting';
    const gen = this.gen;
    // Let entrance animations (Framer whileInView) settle and fonts load before measuring.
    try {
      await this.scene.wait(450);
      await (document.fonts?.ready ?? Promise.resolve());
    } catch {
      return;
    }
    if (this.stopped(gen)) return;
    const sy = this.scrollY();
    const allRoots = this.sections.filter((x) => x.layer === 'page').flatMap((x) => x.roots);
    const tops = new Map(allRoots.map((r) => [r, r.getBoundingClientRect().top + sy] as const));
    let tasks: Task[] = [];
    try {
      tasks = await snapshotSection({
        section: s,
        scrollY: sy,
        nextId: () => this.nextId++,
        nextTopOf: (root) => {
          const top = tops.get(root) ?? 0;
          let best: number | null = null;
          for (const v of tops.values()) if (v > top + 1 && (best === null || v < best)) best = v;
          return best;
        },
      });
    } catch (e) {
      console.warn('[swarm] snapshot failed', e);
    }
    if (this.stopped(gen)) return;
    s.taskIds = tasks.map((t) => t.id);
    for (const t of tasks) {
      this.tasks.set(t.id, t);
      this.pending.push(t);
    }
    s.state = tasks.length ? 'ready' : 'done';
  }

  // ───────────── frame loop ─────────────

  private scrollY(): number {
    return this.scrollPos;
  }

  /** Force one read; only call from event handlers / lifecycle, never per frame. */
  private readScroll(): number {
    return this.scroller ? this.scroller.y() : 0;
  }

  private loop = (ts: number): void => {
    this.raf = requestAnimationFrame(this.loop);
    if (document.hidden) {
      this.last = ts;
      return;
    }
    const dt = this.last ? ts - this.last : 16;
    this.last = ts;
    try {
      this.frame(dt);
    } catch (e) {
      console.warn('[swarm] frame error', e);
    }
  };

  /** Rolling ~1s frame-time window → drop two agents when the swarm is too heavy. */
  private sampleFrame(dt: number): void {
    // Count heavy frames (the point of this sampler); ignore only implausible
    // gaps such as a restored background tab.
    if (dt <= 0 || dt > 1000) return;
    this.frameTime += dt;
    this.frameCount++;
    if (this.frameTime < 1000) return;
    const avg = this.frameTime / this.frameCount;
    this.frameTime = 0;
    this.frameCount = 0;
    if (avg <= FRAME_BUDGET_MS) return;
    if (performance.now() - this.lastDegrade < 1200) return;
    this.degrade();
  }

  private degrade(): void {
    const next = Math.max(MIN_AGENTS, this.agents.length - 2);
    if (next >= this.agents.length) return;
    for (const a of this.agents.slice(next)) a.destroy();
    this.agents = this.agents.slice(0, next);
    this.hud?.trim(next);
    this.lastDegrade = performance.now();
  }

  private frame(dt: number): void {
    if (this.phase === 'intro' || this.phase === 'build') this.sampleFrame(dt);
    // Auto-tempo: a big backlog (e.g. 43 skill cards) plays faster so no section drags.
    if (this.phase === 'build') {
      const backlog = this.pending.length + this.agents.filter((a) => a.busy).length;
      const target = Math.min(2.5, Math.max(1, 1 + (backlog - 24) / 40));
      this.tempo += (target - this.tempo) * 0.02;
      this.clock.speed = this.speed * this.tempo;
    }
    this.clock.tick(dt);
    this.scene.tick(dt);
    const sy = this.scrollY();
    if (sy !== this.lastSy && this.layerEls) {
      this.lastSy = sy;
      const tf = `translate3d(0, ${-sy}px, 0)`;
      this.layerEls.page.build.style.transform = tf;
      this.layerEls.page.guide.style.transform = tf;
      this.layerEls.page.fx.style.transform = tf;
    }
    this.rulers?.draw(sy);

    if (this.orbit) {
      const o = this.orbit;
      o.spin += (dt / 1000) * 4.2;
      const count = Math.max(1, this.agents.length);
      this.agents.forEach((a, i) => {
        const ang = o.spin + (i / count) * Math.PI * 2;
        a.follow(o.cx + Math.cos(ang) * o.r, o.cy + Math.sin(ang) * o.r * 0.8);
      });
    }

    this.acc += Math.min(dt, 64) * (this.phase === 'build' ? this.clock.speed : 1);
    let steps = 0;
    while (this.acc >= 16 && steps++ < 8) {
      this.acc -= 16;
      for (const a of this.agents) a.stepSpring(PHYS_DT);
      flock(this.agents, this.mouse, window.innerWidth, window.innerHeight);
    }
    if (steps >= 8) this.acc = 0;
    for (const a of this.agents) a.render();

    if (this.phase === 'build') this.schedule();
    if (this.hud && this.scene.now - this.hudAt > 120) {
      this.hudAt = this.scene.now;
      this.updateHud();
    }
  }

  // ───────────── scheduler ─────────────

  private resolved(id: number): boolean {
    const t = this.tasks.get(id);
    return !t || t.status === 'done' || t.status === 'failed';
  }

  private schedule(): void {
    const budgetStart = performance.now();
    const idle = this.agents.filter((a) => !a.busy);
    if (!idle.length || !this.pending.length) {
      this.checkComplete();
      return;
    }
    const ready = this.pending.filter((t) => t.status === 'pending' && t.deps.every((d) => this.resolved(d)));
    if (!ready.length) {
      this.checkComplete();
      return;
    }
    const sy = this.scrollY();
    const vh = window.innerHeight;
    const minSection = Math.min(...ready.map((t) => t.section));
    for (const a of idle) {
      let best: Task | null = null;
      let bestScore = Infinity;
      for (const t of ready) {
        if (t.status !== 'pending') continue;
        const ty = t.layer === 'page' ? t.box.y - sy : t.box.y;
        let score = Math.hypot(t.box.x - a.x, ty - a.y);
        if (!a.def.prefers.includes(t.kind)) score += 350;
        score += (t.section - minSection) * 2500;
        if (ty + Math.max(t.box.h, 1) < 0 || ty > vh) score += 900;
        if (score < bestScore) {
          bestScore = score;
          best = t;
        }
      }
      if (best) this.assign(a, best);
      if (performance.now() - budgetStart > TASK_BUDGET_MS) break;
    }
    this.pending = this.pending.filter((t) => t.status === 'pending');
  }

  private assign(agent: SpringCursor, task: Task): void {
    if (!this.ctx) return;
    agent.busy = true;
    task.status = 'active';
    const gen = this.gen;
    const clock = this.clock;
    const run = runTask(task, agent, this.ctx);
    const watchdog = clock.wait(TASK_TIMEOUT_MS).then(() => {
      throw new Error(`task ${task.id} (${task.kind}) timed out`);
    });
    Promise.race([run, watchdog])
      .then(
        () => {
          task.status = 'done';
        },
        (err: unknown) => {
          if (isAborted(err)) return;
          task.status = 'failed'; // one broken task never stalls the queue
          console.warn('[swarm] task failed', task.kind, err);
          agent.cancel();
        },
      )
      .finally(() => {
        if (gen !== this.gen || this.phase === 'handoff' || this.phase === 'done') return;
        agent.busy = false;
        agent.release();
        agent.setTool('arrow');
        agent.setStatus('idle');
        this.refreshSection(task.section);
      });
    run.catch(() => undefined);
  }

  private refreshSection(idx: number): void {
    const s = this.sections[idx];
    if (!s || s.state !== 'ready') return;
    if (s.taskIds.every((id) => this.resolved(id))) s.state = 'done';
  }

  private checkComplete(): void {
    if (this.phase !== 'build' || this.completing) return;
    if (this.sections.length && this.sections.every((s) => s.state === 'done') && this.agents.every((a) => !a.busy)) {
      const gen = this.gen;
      this.completing = true;
      this.scene.wait(700).then(
        () => {
          this.completing = false;
          if (gen === this.gen && this.phase === 'build') void this.handoff(false);
        },
        () => undefined,
      );
    }
  }

  private updateHud(): void {
    const hud = this.hud;
    if (!hud) return;
    this.agents.forEach((a) => hud.setAgent(a.index, a.busy, a.status));
    const list = this.sections.map((s) => {
      const total = s.taskIds.length;
      const done = s.taskIds.filter((id) => this.resolved(id)).length;
      return { label: s.label, progress: s.state === 'done' ? 1 : total ? done / total : 0 };
    });
    let cur = this.sections.findIndex((s) => s.state !== 'done');
    if (cur < 0) cur = this.sections.length;
    hud.setSections(list, cur);
    const busy = this.sections.some((s) => s.state === 'ready' || s.state === 'snapshotting');
    const waiting = this.sections.some((s) => s.state === 'waiting');
    hud.setHint(
      this.phase === 'intro'
        ? 'Agents assembling…'
        : this.phase === 'handoff'
          ? 'Going live…'
          : !busy && waiting
            ? 'Scroll ↓ to keep building · Esc to go live'
            : 'Esc to go live',
    );
  }

  // ───────────── choreography ─────────────

  private logoCenter(): { x: number; y: number } {
    const el = findLogo();
    const r = el?.getBoundingClientRect();
    if (!r || (r.width === 0 && r.height === 0)) return { x: 48, y: 40 };
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  /** Add the cursors two per frame, then run the regular assembling intro. */
  private async introWhenReady(ms: number): Promise<void> {
    const defs = agentDefsFor(this.agentCount);
    const total = defs.length || 1;
    for (let i = 0; i < defs.length; i += 2) {
      if (this.phase === 'done' || this.phase === 'handoff') return;
      this.addAgents(defs.slice(i, i + 2), i, total);
      if (i + 2 < defs.length) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      }
    }
    if (this.phase === 'done' || this.phase === 'handoff') return;
    await this.intro(ms);
  }

  private async intro(ms: number): Promise<void> {
    const gen = this.gen;
    this.phase = 'intro';
    const logo = this.logoCenter();
    this.orbit = { cx: logo.x, cy: logo.y, r: 34, spin: 0 };
    this.agents.forEach((a) => a.setStatus('assembling'));
    try {
      await this.scene.tween(380, (p) => this.rulers?.setSlide(easeInOut(p)));
      await this.scene.wait(Math.max(0, ms - 380));
    } catch {
      return;
    }
    if (gen !== this.gen || this.phase !== 'intro') return;
    // Fan out and start building.
    this.orbit = null;
    const count = Math.max(1, this.agents.length);
    this.agents.forEach((a, i) => {
      const spread = count > 6 ? 84 : 140;
      a.follow(logo.x + (i - (count - 1) / 2) * spread + 120, logo.y + 120 + (i % 2) * 54);
      a.setStatus('idle');
    });
    try {
      await this.scene.wait(260);
    } catch {
      return;
    }
    if (gen !== this.gen || this.phase !== 'intro') return;
    this.agents.forEach((a) => a.release());
    this.phase = 'build';
  }

  private async handoff(immediate: boolean): Promise<void> {
    if (this.phase === 'handoff' || this.phase === 'done' || this.phase === 'idle') return;
    this.phase = 'handoff';
    this.gen++;
    this.io?.disconnect();
    this.clock.kill();
    for (const a of this.agents) {
      a.cancel();
      a.busy = false;
      a.setTool('arrow');
      a.setStatus('going live');
    }
    this.updateHud();
    const fadeLayers = async (): Promise<void> => {
      this.opts.onReveal?.(); // swap the theme before the page becomes visible
      clearSwarmHide(); // drop the building marker and restore the toggle
      for (const k of ['backdrop', 'build', 'guide'] as const) this.els[k]?.classList.add('gone');
      await this.scene.tween(600, (p) => this.rulers?.setSlide(1 - p));
    };
    try {
      let fading: Promise<void> | null = null;
      if (immediate) fading = fadeLayers();
      const logo = this.logoCenter();
      const count = Math.max(1, this.agents.length);
      // 1. converge on the AK monogram
      this.agents.forEach((a, i) =>
        a.follow(
          logo.x + Math.cos((i / count) * Math.PI * 2) * 30,
          logo.y + Math.sin((i / count) * Math.PI * 2) * 24,
        ),
      );
      await this.scene.wait(immediate ? 320 : 520);
      this.audio.finale();
      // 2. orbit for 400ms
      this.orbit = { cx: logo.x, cy: logo.y, r: 30, spin: 0 };
      await this.scene.wait(400);
      this.orbit = null;
      // 3. fan out and leave through the top edge
      this.agents.forEach((a, i) =>
        a.follow(logo.x + (i - (count - 1) / 2) * 132, -140),
      );
      this.hud?.el.setAttribute('data-hidden', 'true');
      await this.scene.wait(immediate ? 380 : 480);
      // 4–5. fade build/cursor/guide/ruler layers, reveal the real DOM
      if (!immediate) await fadeLayers();
      if (fading) await fading;
    } catch {
      /* scene killed by unmount */
    }
    if (this.phase !== 'handoff') return;
    this.phase = 'done';
    // 6. detach the Shadow DOM host
    this.teardown();
    // 7. notify the parent
    this.opts.onComplete();
  }

  private teardown(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.io?.disconnect();
    this.io = null;
    this.cleanups.forEach((f) => f());
    this.cleanups = [];
    this.clock.kill();
    this.scene.kill();
    this.orbit = null;
    this.agents.forEach((a) => a.destroy());
    this.agents = [];
    this.audio.destroy();
    this.tasks.clear();
    this.pending = [];
    this.ctx?.registry.clear();
    this.host?.remove();
    this.host = null;
    this.layerEls = null;
    this.els = {};
    clearSwarmHide();
  }
}

export { RULER_SIZE };
