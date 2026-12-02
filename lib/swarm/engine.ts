// Swarm engine: owns the Shadow-DOM overlay, the shared RAF loop, the task scheduler
// and the three phases (snapshot → blank & build → hand off).

import { CURSOR_CSS, PHYS_DT, SpringCursor, flock } from './agent';
import { SwarmAudio } from './audio';
import { Clock, easeInOut, isAborted } from './clock';
import { HUD_CSS, Hud } from './hud';
import { RULER_SIZE, Rulers } from './ruler';
import { discoverSections, findLogo, snapshotSection } from './snapshot';
import { BUILD_CSS, runTask, type BuildCtx } from './tasks';
import { AGENTS, HIDE_STYLE_ID, type Layer, type SectionInfo, type Task } from './types';

export const BUILDING_ATTR = 'data-swarm-building';
const RAISE_ATTR = 'data-swarm-raise';
const TASK_TIMEOUT_MS = 15000;

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Hide the real page (visibility only — layout, a11y tree for IO, SEO markup all stay).
 * Safe to call early (e.g. synchronously in the toggle click) so the canvas is blank at once.
 */
export function prepareSwarmHide(): void {
  if (typeof document === 'undefined') return;
  let st = document.getElementById(HIDE_STYLE_ID) as HTMLStyleElement | null;
  if (!st) {
    st = document.createElement('style');
    st.id = HIDE_STYLE_ID;
    document.head.appendChild(st);
  }
  {
    st.textContent = `
html[${BUILDING_ATTR}] body > *:not(swarm-host){visibility:hidden !important}
html[${BUILDING_ATTR}] [data-swarm-ignore],html[${BUILDING_ATTR}] [data-swarm-ignore] *{visibility:visible !important}
html[${BUILDING_ATTR}] [${RAISE_ATTR}]{z-index:2147483001 !important}
html[${BUILDING_ATTR}] [${RAISE_ATTR}="pos"]{position:relative !important}
html[${BUILDING_ATTR}]{background:#0e0e16 !important}
html[${BUILDING_ATTR}] body{background:#0e0e16 !important}`;
  }
  document.documentElement.setAttribute(BUILDING_ATTR, '');
}

export function clearSwarmHide(): void {
  if (typeof document === 'undefined') return;
  document.documentElement.removeAttribute(BUILDING_ATTR);
  document.querySelectorAll(`[${RAISE_ATTR}]`).forEach((n) => n.removeAttribute(RAISE_ATTR));
  document.getElementById(HIDE_STYLE_ID)?.remove();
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

/** Lift the toggle (via its outermost stacking-context ancestor) above the overlay so it stays clickable. */
function raiseToggle(): void {
  const toggle = document.querySelector('[data-swarm-ignore]');
  if (!toggle) return;
  let target: Element = toggle;
  for (let n: Element | null = toggle; n && n !== document.body; n = n.parentElement) {
    if (createsStackingContext(getComputedStyle(n))) target = n;
  }
  target.setAttribute(RAISE_ATTR, getComputedStyle(target).position === 'static' ? 'pos' : 'z');
}

interface Scroller {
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
    if (el) return { y: () => el.scrollTop, height: () => el.scrollHeight, toTop: () => el.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }) };
  }
  return {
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
}

type Phase = 'idle' | 'intro' | 'build' | 'handoff' | 'done';

export class SwarmEngine {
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

  constructor(opts: EngineOptions) {
    this.opts = opts;
    this.speed = opts.speed;
  }

  // ───────────── lifecycle ─────────────

  start(): void {
    if (typeof window === 'undefined' || this.phase !== 'idle') return;
    if (prefersReducedMotion()) {
      this.phase = 'done';
      clearSwarmHide();
      queueMicrotask(() => this.opts.onComplete());
      return;
    }
    prepareSwarmHide();
    raiseToggle();
    this.mount();
    this.scroller = findScroller();
    this.bindEvents();
    this.sections = discoverSections();
    this.observe();
    this.raf = requestAnimationFrame(this.loop);
    void this.intro(1500);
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
    this.sections = discoverSections();
    // Let scroll settle before observing so the top sections unlock first.
    requestAnimationFrame(() => this.observe());
    void this.intro(700);
  }

  /** React unmount: tear everything down without calling onComplete. */
  destroy(): void {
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
    this.hud = new Hud(this.els.hudLayer, AGENTS, {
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

    const logo = this.logoCenter();
    this.agents = AGENTS.map(
      (def, i) =>
        new SpringCursor(i, def, this.els.cursor, logo.x + Math.cos(i * 1.57) * 30, logo.y + Math.sin(i * 1.57) * 30, {
          scrollY: () => this.scrollY(),
          now: () => this.clock.now,
        }),
    );

    const self = this;
    const layers = this.layerEls;
    this.ctx = {
      get clock() {
        return self.clock;
      },
      audio: this.audio,
      rulers: this.rulers,
      layers,
      registry: new Map(),
      guides: [],
      scrollY: () => this.scrollY(),
      docHeight: () => this.scroller?.height() ?? document.documentElement.scrollHeight,
      vw: () => window.innerWidth,
      vh: () => window.innerHeight,
    };
    this.placeHud();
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

  private async unlock(s: SectionInfo): Promise<void> {
    if (s.state !== 'waiting') return;
    s.state = 'snapshotting';
    const gen = this.gen;
    // Let entrance animations (Framer whileInView) settle and fonts load before measuring.
    try {
      await this.scene.wait(450);
      await (document.fonts?.ready ?? Promise.resolve());
    } catch {
      return;
    }
    if (gen !== this.gen || this.phase === 'handoff' || this.phase === 'done') return;
    const sy = this.scrollY();
    const allRoots = this.sections.filter((x) => x.layer === 'page').flatMap((x) => x.roots);
    const tops = new Map(allRoots.map((r) => [r, r.getBoundingClientRect().top + sy] as const));
    let tasks: Task[] = [];
    try {
      tasks = snapshotSection({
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
    s.taskIds = tasks.map((t) => t.id);
    for (const t of tasks) {
      this.tasks.set(t.id, t);
      this.pending.push(t);
    }
    s.state = tasks.length ? 'ready' : 'done';
  }

  // ───────────── frame loop ─────────────

  private scrollY(): number {
    return this.scroller ? this.scroller.y() : 0;
  }

  private loop = (ts: number): void => {
    this.raf = requestAnimationFrame(this.loop);
    const dt = this.last ? ts - this.last : 16;
    this.last = ts;
    try {
      this.frame(dt);
    } catch (e) {
      console.warn('[swarm] frame error', e);
    }
  };

  private frame(dt: number): void {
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
      this.agents.forEach((a, i) => {
        const ang = o.spin + (i * Math.PI) / 2;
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
    this.agents.forEach((a, i) => {
      a.follow(logo.x + (i - 1.5) * 160 + 120, logo.y + 140 + (i % 2) * 60);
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
      clearSwarmHide(); // real DOM visible underneath while the overlay fades
      for (const k of ['backdrop', 'build', 'guide'] as const) this.els[k]?.classList.add('gone');
      await this.scene.tween(600, (p) => this.rulers?.setSlide(1 - p));
    };
    try {
      let fading: Promise<void> | null = null;
      if (immediate) fading = fadeLayers();
      const logo = this.logoCenter();
      // 1. converge on the AK monogram
      this.agents.forEach((a, i) => a.follow(logo.x + Math.cos(i * 1.57) * 30, logo.y + Math.sin(i * 1.57) * 24));
      await this.scene.wait(immediate ? 320 : 520);
      this.audio.finale();
      // 2. orbit for 400ms
      this.orbit = { cx: logo.x, cy: logo.y, r: 30, spin: 0 };
      await this.scene.wait(400);
      this.orbit = null;
      // 3. fan out and leave through the top edge
      this.agents.forEach((a, i) => a.follow(logo.x + (i - 1.5) * 220 + 160, -140));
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
