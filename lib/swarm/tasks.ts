// PHASE 2 primitives — B1 RECT, B2 TEXT, B3 LINE, B4 GUIDE, B5 DUPLICATE (+ ASSET,
// which is a RECT placeholder that then receives the real image/SVG).

import type { SpringCursor } from './agent';
import type { SwarmAudio } from './audio';
import { clamp, easeInOut, easeOutBack, easeOutQuad, rand, rectEase, type Clock } from './clock';
import type { Rulers } from './ruler';
import {
  FIGMA_BLUE,
  GUIDE_RED,
  type AssetTask,
  type Box,
  type DuplicateTask,
  type GuideTask,
  type Layer,
  type LineTask,
  type Point,
  type RectTask,
  type StructNode,
  type Task,
  type TextTask,
  type VisualStyle,
} from './types';

export interface LockedGuide {
  orientation: 'h' | 'v';
  pos: number;
  layer: Layer;
  section: number;
  el: HTMLElement;
}

export interface BuildCtx {
  clock: Clock;
  audio: SwarmAudio;
  rulers: Rulers;
  layers: Record<Layer, { build: HTMLElement; guide: HTMLElement; fx: HTMLElement }>;
  registry: Map<number, HTMLElement>;
  guides: LockedGuide[];
  scrollY: () => number;
  docHeight: () => number;
  vw: () => number;
  vh: () => number;
}

// ───────────────────────── helpers ─────────────────────────

function div(cls: string, parent: HTMLElement): HTMLDivElement {
  const d = document.createElement('div');
  d.className = cls;
  parent.appendChild(d);
  return d;
}

function setBox(el: HTMLElement, b: Box): void {
  el.style.left = `${b.x}px`;
  el.style.top = `${b.y}px`;
  el.style.width = `${Math.max(0, b.w)}px`;
  el.style.height = `${Math.max(0, b.h)}px`;
}

export function applyVisual(el: HTMLElement, s: VisualStyle): void {
  const st = el.style;
  st.backgroundColor = s.backgroundColor;
  if (s.backgroundImage && s.backgroundImage !== 'none') {
    st.backgroundImage = s.backgroundImage;
    st.backgroundSize = s.backgroundSize;
    st.backgroundPosition = s.backgroundPosition;
  }
  st.borderTop = s.borderTop;
  st.borderRight = s.borderRight;
  st.borderBottom = s.borderBottom;
  st.borderLeft = s.borderLeft;
  st.borderRadius = s.borderRadius;
  st.boxShadow = s.boxShadow;
  if (s.backdropFilter && s.backdropFilter !== 'none') {
    st.setProperty('backdrop-filter', s.backdropFilter);
    st.setProperty('-webkit-backdrop-filter', s.backdropFilter);
  }
}

/** Keep the visible cursor on screen even when the drag handle leaves the viewport. */
function placeClamped(agent: SpringCursor, ctx: BuildCtx, x: number, y: number, layer: Layer): void {
  const vy = layer === 'page' ? y - ctx.scrollY() : y;
  agent.placeViewport(clamp(x, 4, ctx.vw() - 6), clamp(vy, 4, ctx.vh() - 6));
}

function fadeOutRemove(ctx: BuildCtx, el: HTMLElement, afterMs: number, durMs = 220): void {
  ctx.clock.later(afterMs, () => {
    el.style.transition = `opacity ${durMs}ms ease`;
    el.style.opacity = '0';
    ctx.clock.later(durMs + 30, () => el.remove());
  });
}

function edgeGuides(ctx: BuildCtx, b: Box, layer: Layer): void {
  const fx = ctx.layers[layer].fx;
  const top = layer === 'page' ? ctx.scrollY() : 0;
  const h = ctx.vh();
  const make = (x: number, y: number, w: number, hh: number): void => {
    const l = div('edge', fx);
    setBox(l, { x, y, w, h: hh });
    fadeOutRemove(ctx, l, 800, 260);
  };
  make(b.x, top, 1, h);
  make(b.x + b.w - 1, top, 1, h);
  make(0, b.y, ctx.vw(), 1);
  make(0, b.y + b.h - 1, ctx.vw(), 1);
}

function handles(ctx: BuildCtx, b: Box, layer: Layer, ms = 520): void {
  const fx = ctx.layers[layer].fx;
  const pts: Point[] = [
    { x: b.x, y: b.y }, { x: b.x + b.w / 2, y: b.y }, { x: b.x + b.w, y: b.y },
    { x: b.x, y: b.y + b.h / 2 }, { x: b.x + b.w, y: b.y + b.h / 2 },
    { x: b.x, y: b.y + b.h }, { x: b.x + b.w / 2, y: b.y + b.h }, { x: b.x + b.w, y: b.y + b.h },
  ];
  const sel = div('sel', fx);
  setBox(sel, b);
  fadeOutRemove(ctx, sel, ms, 180);
  for (const p of pts) {
    const hd = div('handle', fx);
    hd.style.left = `${p.x - 3}px`;
    hd.style.top = `${p.y - 3}px`;
    fadeOutRemove(ctx, hd, ms, 180);
  }
}

/** Draw a rectangle with the crosshair: drag 0→W×H with live dimension badge. */
async function dragRect(
  agent: SpringCursor,
  ctx: BuildCtx,
  box: Box,
  layer: Layer,
  z: number,
): Promise<{ frame: HTMLDivElement; fill: HTMLDivElement }> {
  agent.setTool('crosshair');
  await agent.moveTo(box.x, box.y, layer);
  ctx.audio.rectClick();
  const frame = div('node drawing', ctx.layers[layer].build);
  frame.style.zIndex = String(z + 10);
  setBox(frame, box);
  frame.style.transformOrigin = '0 0';
  frame.style.transform = 'scale(0,0)';
  const fill = div('fill', frame);
  const badge = div('dims', ctx.layers[layer].fx);
  const dur = clamp(300 + Math.sqrt(Math.max(box.w * box.h, 1)) / 3, 300, 600);
  await ctx.clock.tween(dur, (t) => {
    const e = rectEase(t);
    const w = box.w * e;
    const h = box.h * e;
    // Transform-only: no layout invalidation while dragging.
    frame.style.transform = `scale(${e},${e})`;
    placeClamped(agent, ctx, box.x + w, box.y + h, layer);
    const by = Math.min(box.y + h + 6, (layer === 'page' ? ctx.scrollY() : 0) + ctx.vh() - 26);
    badge.style.left = `${Math.min(box.x + w + 6, ctx.vw() - 90)}px`;
    badge.style.top = `${by}px`;
    badge.textContent = `${Math.round(w)} × ${Math.round(h)}`;
  });
  frame.style.transform = '';
  ctx.audio.rectDone();
  edgeGuides(ctx, box, layer);
  handles(ctx, box, layer);
  fadeOutRemove(ctx, badge, 380, 200);
  frame.classList.remove('drawing');
  return { frame, fill };
}

// ───────────────────────── B1 RECT ─────────────────────────

export async function runRect(t: RectTask, agent: SpringCursor, ctx: BuildCtx): Promise<void> {
  agent.setStatus(t.label);
  const { frame, fill } = await dragRect(agent, ctx, t.box, t.layer, t.z);
  ctx.registry.set(t.id, frame);
  applyVisual(fill, t.style);
  fill.style.opacity = '0';
  await ctx.clock.tween(200, (p) => (fill.style.opacity = String(p)));
}

// ───────────────────────── ASSET (rect placeholder → real image/SVG) ─────────────────────────

function cloneAsset(src: Element, color: string, box: Box): HTMLElement | SVGElement | null {
  const tag = src.tagName.toUpperCase();
  try {
    if (tag === 'IMG' || tag === 'PICTURE') {
      const img = (tag === 'IMG' ? src : src.querySelector('img')) as HTMLImageElement | null;
      if (!img) return null;
      const out = document.createElement('img');
      out.src = img.currentSrc || img.src;
      out.alt = '';
      out.draggable = false;
      out.style.objectFit = getComputedStyle(img).objectFit || 'fill';
      return out;
    }
    if (tag === 'SVG') {
      const clone = src.cloneNode(true) as SVGElement;
      clone.setAttribute('width', String(box.w));
      clone.setAttribute('height', String(box.h));
      clone.removeAttribute('class');
      clone.style.color = color;
      const a = Array.from(src.querySelectorAll('*')).slice(0, 400);
      const b = Array.from(clone.querySelectorAll('*')).slice(0, 400);
      a.forEach((n, i) => {
        const cs = getComputedStyle(n);
        const c = b[i] as SVGElement | undefined;
        if (!c || !c.style) return;
        c.style.fill = cs.fill;
        c.style.stroke = cs.stroke;
        c.style.strokeWidth = cs.strokeWidth;
        c.style.opacity = cs.opacity;
      });
      return clone;
    }
    if (tag === 'CANVAS') {
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(box.w));
      c.height = Math.max(1, Math.round(box.h));
      const g = c.getContext('2d');
      if (!g) return null;
      try {
        g.drawImage(src as HTMLCanvasElement, 0, 0, c.width, c.height);
      } catch {
        return null;
      }
      return c;
    }
    if (tag === 'VIDEO') {
      const poster = (src as HTMLVideoElement).poster;
      if (!poster) return null;
      const out = document.createElement('img');
      out.src = poster;
      out.alt = '';
      out.style.objectFit = 'cover';
      return out;
    }
  } catch {
    return null;
  }
  return null;
}

export async function runAsset(t: AssetTask, agent: SpringCursor, ctx: BuildCtx): Promise<void> {
  agent.setStatus(t.label);
  const { frame, fill } = await dragRect(agent, ctx, t.box, t.layer, t.z);
  ctx.registry.set(t.id, frame);
  const radius = t.style?.borderRadius ?? getComputedStyle(t.source).borderRadius ?? '0px';
  fill.style.borderRadius = radius;
  fill.classList.add('placeholder');
  const content = cloneAsset(t.source, t.color, t.box);
  if (!content) {
    if (t.style) applyVisual(fill, t.style);
    return;
  }
  const holder = div('asset', frame);
  holder.style.borderRadius = radius;
  holder.appendChild(content);
  holder.style.opacity = '0';
  agent.setStatus('placing asset');
  await ctx.clock.wait(90);
  await ctx.clock.tween(260, (p) => {
    holder.style.opacity = String(p);
    fill.style.opacity = String(1 - p);
  });
  fill.classList.remove('placeholder');
  fill.style.opacity = '1';
  if (t.style) applyVisual(fill, t.style);
}

// ───────────────────────── B2 TEXT ─────────────────────────

function charDelay(ch: string, next: string | undefined): number {
  if (ch === ' ') return rand(60, 90);
  if (/[.!?]/.test(ch) && (next === undefined || next === ' ')) return rand(200, 280);
  if (/[,;:\-—–()/'"“”]/.test(ch)) return rand(80, 120);
  return rand(18, 40);
}

export async function runText(t: TextTask, agent: SpringCursor, ctx: BuildCtx): Promise<void> {
  agent.setTool('ibeam');
  agent.setStatus(t.label);
  const s = t.style;
  const lh = parseFloat(s.lineHeight) || s.fontSize * 1.25;
  const ox = s.textAlign === 'center' ? t.box.x + t.box.w / 2 : s.textAlign === 'right' || s.textAlign === 'end' ? t.box.x + t.box.w : t.box.x;
  await agent.moveTo(ox, t.box.y + Math.min(t.box.h, lh) / 2, t.layer);

  const el = div('text', ctx.layers[t.layer].build);
  el.style.zIndex = String(t.z + 10);
  el.style.left = `${t.box.x}px`;
  el.style.top = `${t.box.y}px`;
  el.style.width = `${Math.ceil(t.box.w) + 2}px`;
  el.style.minHeight = `${t.box.h}px`;
  el.style.fontFamily = s.fontFamily;
  el.style.fontSize = `${t.heading ? 18 : s.fontSize}px`;
  el.style.fontWeight = s.fontWeight;
  el.style.fontStyle = s.fontStyle;
  el.style.lineHeight = s.lineHeight;
  el.style.letterSpacing = s.letterSpacing;
  el.style.color = s.color;
  el.style.textTransform = s.textTransform;
  el.style.textAlign = s.textAlign;
  el.style.whiteSpace = s.whiteSpace;
  el.style.textShadow = s.textShadow;
  el.style.setProperty('--caret', agent.def.color);
  if (s.gradient) {
    el.style.backgroundImage = s.gradient;
    el.style.setProperty('-webkit-background-clip', 'text');
    el.style.setProperty('background-clip', 'text');
    el.style.setProperty('-webkit-text-fill-color', 'transparent');
    el.style.color = 'transparent';
  }
  if (t.placeholder) el.style.opacity = '0.6';
  const span = document.createElement('span');
  const caret = document.createElement('span');
  caret.className = 'caret';
  el.append(span, caret);
  ctx.registry.set(t.id, el);
  // One layout read up front; the typewriter must not force layout every chunk.
  const anchorRect = el.getBoundingClientRect();
  const caretStep = Math.max(1, Math.round((t.text.length || 1) / 36));

  const chars = Array.from(t.text);
  const n = chars.length;
  let stepped = !t.heading;
  if (t.signature) {
    // Signature line: dramatic pause, then a deliberate 60ms/char.
    agent.setStatus('…');
    await ctx.clock.wait(1200);
    agent.setStatus(t.label);
  }
  const delays = chars.map((c, i) => (t.signature ? 60 : charDelay(c, chars[i + 1])));
  const total = delays.reduce((a, b) => a + b, 0);
  const cap = t.signature ? Infinity : t.heading ? 2200 : 1700;
  const k = Math.max(1, Math.ceil(total / cap)); // long copy types in small bursts, still char-paced
  let typed = '';
  for (let i = 0; i < n; i += k) {
    const chunk = chars.slice(i, i + k);
    typed += chunk.join('');
    span.textContent = typed;
    const last = chunk[chunk.length - 1];
    if (last === ' ') ctx.audio.keySpace();
    else if (/[.!?]/.test(last) && (i + k >= n || chars[i + k] === ' ')) ctx.audio.keyChord();
    else ctx.audio.keyTick();
    if (!stepped && (i + k) / n >= 0.6) {
      stepped = true;
      el.style.transition = 'font-size 120ms ease';
      el.style.fontSize = `${s.fontSize}px`;
    }
    if (typed.length % caretStep === 0 || i + k >= n) {
      const progress = Math.min(1, typed.length / Math.max(1, n));
      const ch = parseFloat(s.lineHeight) || s.fontSize * 1.25;
      agent.placeViewport(
        anchorRect.left + Math.max(1, t.box.w || anchorRect.width) * progress,
        anchorRect.top + Math.min(anchorRect.height || ch, ch) * 0.55,
      );
    }
    let wait = 0;
    for (let j = i; j < Math.min(i + k, n); j++) wait += delays[j];
    await ctx.clock.wait(wait / k);
  }
  if (!stepped) el.style.fontSize = `${s.fontSize}px`;
  ctx.clock.later(320, () => caret.remove());

  if (t.magnet) {
    const g = ctx.guides.find((x) => x.section === t.section);
    if (g) {
      g.el.classList.add('pull');
      ctx.clock.later(260, () => g.el.classList.remove('pull'));
      const prop = g.orientation === 'h' ? 'translateY' : 'translateX';
      await ctx.clock.tween(240, (p) => {
        el.style.transform = `${prop}(${(1 - easeOutBack(p)) * -5}px)`;
      });
      el.style.transform = '';
    }
  }
}

// ───────────────────────── B3 LINE ─────────────────────────

function drawLine(parent: HTMLElement, from: Point, to: Point, color: string, width: number, z: number): HTMLDivElement {
  const el = div('line', parent);
  const len = Math.hypot(to.x - from.x, to.y - from.y);
  const ang = Math.atan2(to.y - from.y, to.x - from.x);
  el.style.left = `${from.x}px`;
  el.style.top = `${from.y - width / 2}px`;
  el.style.height = `${Math.max(1, width)}px`;
  el.style.width = `${len}px`;
  el.style.background = color;
  el.style.transform = `rotate(${ang}rad)`;
  el.style.zIndex = String(z + 10);
  return el;
}

export async function runLine(t: LineTask, agent: SpringCursor, ctx: BuildCtx): Promise<void> {
  agent.setTool('pen');
  agent.setStatus(t.label);
  await agent.moveTo(t.from.x, t.from.y, t.layer);
  ctx.audio.penTap();
  const fx = ctx.layers[t.layer].fx;
  const anchor = div('anchor', fx);
  anchor.style.left = `${t.from.x - 4}px`;
  anchor.style.top = `${t.from.y - 4}px`;
  const el = drawLine(ctx.layers[t.layer].build, t.from, t.to, t.color, t.width, t.z);
  ctx.registry.set(t.id, el);
  const len = Math.hypot(t.to.x - t.from.x, t.to.y - t.from.y);
  const ang = Math.atan2(t.to.y - t.from.y, t.to.x - t.from.x);
  el.style.transform = `rotate(${ang}rad) scaleX(0)`;
  const dur = clamp(300 + len / 6, 300, 450);
  await ctx.clock.tween(dur, (p) => {
    const e = easeOutQuad(p);
    // Transform-only: width stays at the final length.
    el.style.transform = `rotate(${ang}rad) scaleX(${e})`;
    placeClamped(agent, ctx, t.from.x + Math.cos(ang) * len * e, t.from.y + Math.sin(ang) * len * e, t.layer);
  });
  ctx.audio.penTap();
  const end = div('anchor', fx);
  end.style.left = `${t.to.x - 4}px`;
  end.style.top = `${t.to.y - 4}px`;
  // Snap with a spring bounce.
  await ctx.clock.tween(260, (p) => {
    const b = 1 + (1 - easeOutBack(p)) * -1.8;
    el.style.transform = `rotate(${ang}rad) scaleX(1) scaleY(${Math.max(0.4, b)})`;
  });
  el.style.transform = `rotate(${ang}rad)`;
  fadeOutRemove(ctx, anchor, 200, 200);
  fadeOutRemove(ctx, end, 200, 200);
}

// ───────────────────────── B4 GUIDE ─────────────────────────

export async function runGuide(t: GuideTask, agent: SpringCursor, ctx: BuildCtx): Promise<void> {
  agent.setTool('arrow');
  agent.setStatus(t.label);
  const page = t.layer === 'page';
  const sy = page ? ctx.scrollY() : 0;
  const layer = ctx.layers[t.layer];
  const g = div(`guide ${t.orientation}`, layer.guide);
  const label = div('glabel', g);
  let startX: number;
  let startY: number;
  if (t.orientation === 'h') {
    startX = clamp(agent.x, 80, ctx.vw() - 80);
    startY = sy + 20; // pulled out of the top ruler
    g.style.left = '0px';
    g.style.width = `${ctx.vw()}px`;
  } else {
    startX = 20; // pulled out of the left ruler
    startY = sy + clamp(agent.y, 80, ctx.vh() - 80);
    g.style.top = `${page ? 0 : 0}px`;
    g.style.height = `${page ? ctx.docHeight() : ctx.vh()}px`;
  }
  await agent.moveTo(startX, startY, t.layer);
  const from = t.orientation === 'h' ? startY : startX;
  const dur = clamp(260 + Math.abs(t.pos - from) / 4, 280, 520);
  await ctx.clock.tween(dur, (p) => {
    const v = from + (t.pos - from) * easeInOut(p);
    if (t.orientation === 'h') {
      g.style.top = `${v}px`;
      placeClamped(agent, ctx, startX, v, t.layer);
    } else {
      g.style.left = `${v}px`;
      placeClamped(agent, ctx, v, startY, t.layer);
    }
    label.textContent = `${t.orientation === 'h' ? 'Y' : 'X'} ${Math.round(v)}`;
  });
  g.classList.add('locked');
  ctx.audio.guideSnap();
  ctx.rulers.addMark(t.orientation, t.pos, page);
  ctx.guides.push({ orientation: t.orientation, pos: t.pos, layer: t.layer, section: t.section, el: g });
  ctx.registry.set(t.id, g);
  await ctx.clock.wait(120);
}

// ───────────────────────── B5 DUPLICATE ─────────────────────────

function renderStruct(n: StructNode, origin: Point, parent: HTMLElement): void {
  if (n.kind === 'line') {
    drawLine(parent, { x: n.from.x - origin.x, y: n.from.y - origin.y }, { x: n.to.x - origin.x, y: n.to.y - origin.y }, n.color, n.width, n.z);
    return;
  }
  const el = div('node', parent);
  el.style.zIndex = String(n.z + 10);
  setBox(el, { x: n.box.x - origin.x, y: n.box.y - origin.y, w: n.box.w, h: n.box.h });
  const fill = div('fill', el);
  if (n.kind === 'rect') {
    applyVisual(fill, n.style);
    return;
  }
  if (n.style) applyVisual(fill, n.style);
  const content = cloneAsset(n.source, n.color, n.box);
  if (content) {
    const holder = div('asset', el);
    holder.appendChild(content);
  } else if (!n.style) {
    fill.classList.add('placeholder');
  }
}

export async function runDuplicate(t: DuplicateTask, agent: SpringCursor, ctx: BuildCtx): Promise<void> {
  agent.setTool('arrow');
  agent.setStatus(t.label);
  const L = ctx.layers[t.layer];
  const from = t.fromBox;
  const grab: Point = { x: Math.min(from.w * 0.5, 60), y: Math.min(from.h * 0.5, 28) };
  await agent.moveTo(from.x + grab.x, from.y + grab.y, t.layer);

  // Blue selection + ⌥ badge on the source.
  const sel = div('sel', L.fx);
  setBox(sel, from);
  const alt = div('alt', L.fx);
  alt.textContent = '⌥';

  // Ghost = clone of the master's built nodes.
  const m = t.masterBox;
  const ghost = div('ghost', L.fx);
  setBox(ghost, { x: m.x, y: m.y, w: m.w, h: m.h });
  for (const id of t.masterIds) {
    const src = ctx.registry.get(id);
    if (!src) continue;
    const c = src.cloneNode(true) as HTMLElement;
    c.querySelectorAll('.caret').forEach((x) => x.remove());
    c.style.left = `${(parseFloat(src.style.left) || 0) - m.x}px`;
    c.style.top = `${(parseFloat(src.style.top) || 0) - m.y}px`;
    ghost.appendChild(c);
  }
  const gap = div('gap', L.fx);
  const gapLabel = div('gaplabel', L.fx);
  ctx.audio.copyWhoosh();

  const dx0 = from.x - m.x;
  const dy0 = from.y - m.y;
  const dx1 = t.box.x - m.x;
  const dy1 = t.box.y - m.y;
  const horizontal = Math.abs(t.box.x - from.x) >= Math.abs(t.box.y - from.y);
  const dur = clamp(520 - t.groupSize * 8, 240, 520);
  await ctx.clock.tween(dur, (p) => {
    const e = easeInOut(p);
    const dx = dx0 + (dx1 - dx0) * e;
    const dy = dy0 + (dy1 - dy0) * e;
    ghost.style.transform = `translate(${dx}px, ${dy}px)`;
    const gx = m.x + dx;
    const gy = m.y + dy;
    alt.style.left = `${gx + grab.x + 14}px`;
    alt.style.top = `${gy + grab.y - 18}px`;
    placeClamped(agent, ctx, gx + grab.x, gy + grab.y, t.layer);
    // Red spacing measurement between source and ghost.
    let g: number;
    if (horizontal) {
      const a = t.box.x >= from.x ? from.x + from.w : gx + m.w;
      const b = t.box.x >= from.x ? gx : from.x;
      g = b - a;
      const y = from.y + Math.min(from.h, m.h) / 2;
      setBox(gap, { x: Math.min(a, b), y, w: Math.abs(g), h: 1 });
      gapLabel.style.left = `${Math.min(a, b) + Math.abs(g) / 2 - 14}px`;
      gapLabel.style.top = `${y + 5}px`;
    } else {
      const a = t.box.y >= from.y ? from.y + from.h : gy + m.h;
      const b = t.box.y >= from.y ? gy : from.y;
      g = b - a;
      const x = from.x + Math.min(from.w, m.w) / 2;
      setBox(gap, { x, y: Math.min(a, b), w: 1, h: Math.abs(g) });
      gapLabel.style.left = `${x + 6}px`;
      gapLabel.style.top = `${Math.min(a, b) + Math.abs(g) / 2 - 8}px`;
    }
    gapLabel.textContent = `${Math.round(g)}`;
  });

  // Snap → flash → solid.
  ghost.classList.add('flash');
  ctx.audio.rectDone();
  await ctx.clock.wait(110);
  const holder = div('dup', L.build);
  holder.style.left = '0px';
  holder.style.top = '0px';
  const origin = { x: 0, y: 0 };
  for (const n of t.structure) renderStruct(n, origin, holder);
  ctx.registry.set(t.id, holder);
  holder.style.opacity = '0';
  await ctx.clock.tween(120, (p) => {
    holder.style.opacity = String(p);
    ghost.style.opacity = String(0.5 * (1 - p));
  });
  holder.style.opacity = '';
  ghost.remove();
  alt.remove();
  sel.remove();
  fadeOutRemove(ctx, gap, 160, 160);
  fadeOutRemove(ctx, gapLabel, 160, 160);
  handles(ctx, t.box, t.layer, 360);
}

// ───────────────────────── dispatcher ─────────────────────────

export function runTask(t: Task, agent: SpringCursor, ctx: BuildCtx): Promise<void> {
  switch (t.kind) {
    case 'rect':
      return runRect(t, agent, ctx);
    case 'text':
      return runText(t, agent, ctx);
    case 'line':
      return runLine(t, agent, ctx);
    case 'guide':
      return runGuide(t, agent, ctx);
    case 'asset':
      return runAsset(t, agent, ctx);
    case 'duplicate':
      return runDuplicate(t, agent, ctx);
  }
}

export const BUILD_CSS = `
.layer{position:absolute;left:0;top:0;width:0;height:0;will-change:transform}
.node{position:absolute;box-sizing:border-box}
.node.drawing{outline:1px solid ${FIGMA_BLUE};background:rgba(13,153,255,.06)}
.node .fill{position:absolute;inset:0;box-sizing:border-box}
.node .fill.placeholder{background:repeating-linear-gradient(45deg,rgba(150,150,170,.28) 0 8px,rgba(150,150,170,.18) 8px 16px)}
.node .asset{position:absolute;inset:0;overflow:hidden}
.node .asset > img,.node .asset > canvas{width:100%;height:100%;display:block}
.node .asset > svg{display:block}
.text{position:absolute;box-sizing:border-box;margin:0;overflow-wrap:break-word}
.text .caret{display:inline-block;width:2px;height:1.05em;margin-left:1px;vertical-align:-0.15em;background:var(--caret);
  animation:swarm-blink 1s steps(1) infinite;-webkit-text-fill-color:initial}
@keyframes swarm-blink{50%{opacity:0}}
.line{position:absolute;transform-origin:0 50%}
.dup{position:absolute}
.edge{position:absolute;background:${FIGMA_BLUE};opacity:.55;pointer-events:none}
.sel{position:absolute;box-sizing:border-box;outline:1.5px solid ${FIGMA_BLUE};pointer-events:none}
.handle{position:absolute;width:6px;height:6px;box-sizing:border-box;background:#fff;border:1.5px solid ${FIGMA_BLUE};z-index:2}
.dims{position:absolute;padding:2px 6px;border-radius:4px;background:${FIGMA_BLUE};color:#fff;white-space:nowrap;
  font:600 10px/1.3 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;z-index:3}
.anchor{position:absolute;width:8px;height:8px;box-sizing:border-box;border-radius:50%;background:#fff;border:1.5px solid ${FIGMA_BLUE}}
.guide{position:absolute;pointer-events:none;transition:opacity .2s}
.guide.h{height:0;border-top:1px dashed ${GUIDE_RED}}
.guide.v{width:0;border-left:1px dashed ${GUIDE_RED}}
.guide.locked.h{animation:swarm-lock-h .25s ease-out}
.guide.locked.v{animation:swarm-lock-v .25s ease-out}
.guide.pull{filter:drop-shadow(0 0 3px ${GUIDE_RED})}
@keyframes swarm-lock-h{0%{border-top-style:solid;border-top-width:2px}100%{border-top-width:1px}}
@keyframes swarm-lock-v{0%{border-left-style:solid;border-left-width:2px}100%{border-left-width:1px}}
.glabel{position:absolute;left:24px;top:-18px;padding:1px 5px;border-radius:3px;background:${GUIDE_RED};color:#fff;
  font:600 10px/1.4 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;white-space:nowrap}
.guide.v .glabel{left:4px;top:24px}
.guide.locked .glabel{opacity:0;transition:opacity .6s .4s}
.ghost{position:absolute;opacity:.5;z-index:100000;outline:1px solid ${FIGMA_BLUE}}
.ghost.flash{outline:2px solid #fff;box-shadow:0 0 0 4px rgba(13,153,255,.55);opacity:1 !important}
.alt{position:absolute;z-index:100001;padding:1px 6px;border-radius:4px;background:#1e1e2e;color:#fff;border:1px solid ${FIGMA_BLUE};
  font:700 12px/1.4 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.gap{position:absolute;background:${GUIDE_RED};z-index:100001}
.gaplabel{position:absolute;z-index:100001;padding:0 4px;border-radius:3px;background:${GUIDE_RED};color:#fff;
  font:600 10px/1.5 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
`;
