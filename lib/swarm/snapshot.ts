// PHASE 1 — SNAPSHOT
// Finds the portfolio's sections, walks the real (hidden) DOM of one section and turns
// it into an ordered build-task queue: frame rect -> guide -> heading -> rects -> text
// -> duplicates. Repeated siblings (skill cards, project cards, timeline entries) are
// detected structurally: the first one is the MASTER, the rest become ⌥-drag DUPLICATES.

import type {
  AssetTask,
  Box,
  DuplicateTask,
  GuideTask,
  Layer,
  LineTask,
  Point,
  RectTask,
  SectionInfo,
  SectionKey,
  StructNode,
  Task,
  TextStyle,
  TextTask,
  VisualStyle,
} from './types';

export const IGNORE_SELECTOR = '[data-swarm-ignore]';
const SKIP_TAGS = new Set([
  'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'LINK', 'META', 'HEAD', 'TITLE', 'BR', 'WBR', 'SWARM-HOST', 'DIALOG',
]);
const ASSET_TAGS = new Set(['IMG', 'SVG', 'CANVAS', 'VIDEO', 'PICTURE', 'IFRAME', 'OBJECT']);
const FIELD_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);
const MAX_NODES_PER_SECTION = 700;
const SIGNATURE_RE = /PS\s+C:\\Users\\Aditya>\s*exit/i;

// ───────────────────────── section discovery ─────────────────────────

const SECTION_LABELS: Record<SectionKey, string> = {
  nav: 'Nav',
  hero: 'Hero',
  skills: 'Skills',
  projects: 'Projects',
  experience: 'Experience',
  contact: 'Contact + Footer',
};

function classify(el: Element): SectionKey | null {
  const ids = [el.id, ...Array.from(el.querySelectorAll('[id]'), (n) => n.id).slice(0, 3)]
    .join(' ')
    .toLowerCase();
  if (/skill/.test(ids)) return 'skills';
  if (/project|work/.test(ids)) return 'projects';
  if (/experience|timeline|career/.test(ids)) return 'experience';
  if (/contact/.test(ids)) return 'contact';
  if (/hero|home|top|intro/.test(ids)) return 'hero';
  return null;
}

function isRendered(el: Element): boolean {
  if (el.matches(IGNORE_SELECTOR)) return false;
  if (SKIP_TAGS.has(el.tagName)) return false;
  const cs = getComputedStyle(el);
  if (cs.display === 'none') return false;
  if (cs.position === 'fixed' && el.tagName !== 'HEADER') return false;
  return true;
}

export function discoverSections(): SectionInfo[] {
  const header =
    document.querySelector('body header') ?? document.querySelector('[role="banner"]') ?? document.querySelector('body nav');
  const footers = document.querySelectorAll('footer');
  const footer = footers.length ? footers[footers.length - 1] : null;
  let container: Element = document.querySelector('main') ?? document.body;
  let candidates = Array.from(container.children).filter(
    (c) => c !== header && c !== footer && !(header && c.contains(header)) && isRendered(c),
  );
  // Descend through single wrapper divs.
  let guard = 0;
  while (candidates.length === 1 && candidates[0].children.length > 1 && guard++ < 4) {
    container = candidates[0];
    candidates = Array.from(container.children).filter((c) => c !== header && c !== footer && isRendered(c));
  }

  const sections: SectionInfo[] = [];
  const push = (key: SectionKey, root: Element, layer: Layer): void => {
    sections.push({
      index: sections.length,
      key,
      label: SECTION_LABELS[key],
      roots: [root],
      layer,
      state: 'waiting',
      taskIds: [],
    });
  };

  if (header) {
    const pos = getComputedStyle(header).position;
    push('nav', header, pos === 'fixed' || pos === 'sticky' ? 'fixed' : 'page');
  }
  const seen = new Set<SectionKey>(['nav']);
  for (const c of candidates) {
    let key = classify(c);
    if (!key && !seen.has('hero')) key = 'hero';
    if (key && !seen.has(key)) {
      seen.add(key);
      push(key, c, 'page');
    } else if (sections.length) {
      // Unknown or repeated block: build it as part of the preceding section.
      const last = sections[sections.length - 1];
      if (last.layer === 'page') last.roots.push(c);
      else push('hero', c, 'page');
    } else {
      push('hero', c, 'page');
    }
  }
  if (footer && isRendered(footer)) {
    const contact = sections.find((s) => s.key === 'contact') ?? sections[sections.length - 1];
    if (contact && contact.layer === 'page') contact.roots.push(footer);
    else push('contact', footer, 'page');
  }
  sections.forEach((s, i) => (s.index = i));
  return sections;
}

/** The "AK" monogram in the nav — convergence target for intro and hand-off. */
export function findLogo(): Element | null {
  const header = document.querySelector('body header') ?? document.querySelector('[role="banner"]');
  const scope: ParentNode = header ?? document;
  const all = Array.from(scope.querySelectorAll('a, span, div, strong, b, p'));
  const exact = all.find((n) => (n.textContent ?? '').trim() === 'AK');
  if (exact) return exact;
  return scope.querySelector('a[href="#"], a[href="/"], a[href$="#top"], a') ?? header;
}

// ───────────────────────── style reading ─────────────────────────

export function alphaOf(color: string): number {
  if (!color || color === 'transparent') return 0;
  const m = color.match(/rgba?\(([^)]+)\)/);
  if (m) {
    const parts = m[1].split(/[\s,/]+/).filter(Boolean);
    if (parts.length >= 4) {
      const a = parts[3];
      return a.endsWith('%') ? parseFloat(a) / 100 : parseFloat(a);
    }
    return 1;
  }
  const m2 = color.match(/\/\s*([\d.]+%?)\s*\)/); // color(srgb r g b / a), oklch(... / a)
  if (m2) return m2[1].endsWith('%') ? parseFloat(m2[1]) / 100 : parseFloat(m2[1]);
  return 1;
}

type Side = 'Top' | 'Right' | 'Bottom' | 'Left';
const SIDES: Side[] = ['Top', 'Right', 'Bottom', 'Left'];

function sideVisible(cs: CSSStyleDeclaration, s: Side): boolean {
  const w = parseFloat(cs.getPropertyValue(`border-${s.toLowerCase()}-width`)) || 0;
  const st = cs.getPropertyValue(`border-${s.toLowerCase()}-style`);
  const col = cs.getPropertyValue(`border-${s.toLowerCase()}-color`);
  return w > 0 && st !== 'none' && st !== 'hidden' && alphaOf(col) > 0.02;
}

function borderShorthand(cs: CSSStyleDeclaration, s: Side): string {
  if (!sideVisible(cs, s)) return 'none';
  const k = s.toLowerCase();
  return `${cs.getPropertyValue(`border-${k}-width`)} ${cs.getPropertyValue(`border-${k}-style`)} ${cs.getPropertyValue(
    `border-${k}-color`,
  )}`;
}

function hasFill(cs: CSSStyleDeclaration): boolean {
  const backdrop = cs.getPropertyValue('backdrop-filter') || cs.getPropertyValue('-webkit-backdrop-filter');
  const clipText = /text/.test(cs.getPropertyValue('background-clip') + cs.getPropertyValue('-webkit-background-clip'));
  return (
    (!clipText && (alphaOf(cs.backgroundColor) > 0.02 || hasImage(cs.backgroundImage))) ||
    (!!cs.boxShadow && cs.boxShadow !== 'none') ||
    (!!backdrop && backdrop !== 'none')
  );
}

export function readVisual(cs: CSSStyleDeclaration): VisualStyle {
  const clipText = /text/.test(cs.getPropertyValue('background-clip') + cs.getPropertyValue('-webkit-background-clip'));
  return {
    backgroundColor: clipText ? 'transparent' : cs.backgroundColor,
    backgroundImage: !clipText && hasImage(cs.backgroundImage) ? cs.backgroundImage : 'none',
    backgroundSize: cs.backgroundSize || 'auto',
    backgroundPosition: cs.backgroundPosition || '0% 0%',
    borderTop: borderShorthand(cs, 'Top'),
    borderRight: borderShorthand(cs, 'Right'),
    borderBottom: borderShorthand(cs, 'Bottom'),
    borderLeft: borderShorthand(cs, 'Left'),
    borderRadius: cs.borderRadius || '0px',
    boxShadow: cs.boxShadow || 'none',
    backdropFilter: cs.getPropertyValue('backdrop-filter') || cs.getPropertyValue('-webkit-backdrop-filter') || 'none',
  };
}

export function pageBackground(): VisualStyle {
  const pick = (el: Element): { color: string; image: string } => {
    const cs = getComputedStyle(el);
    return { color: cs.backgroundColor, image: cs.backgroundImage };
  };
  let { color, image } = pick(document.body);
  if (alphaOf(color) < 0.02 && (!hasImage(image) || /url\(/.test(image))) {
    ({ color, image } = pick(document.documentElement));
  }
  if (alphaOf(color) < 0.02 && !hasImage(image)) color = '#ffffff';
  return {
    backgroundColor: color,
    backgroundImage: hasImage(image) && !/url\(/.test(image) ? image : 'none',
    backgroundSize: 'auto',
    backgroundPosition: '0% 0%',
    borderTop: 'none',
    borderRight: 'none',
    borderBottom: 'none',
    borderLeft: 'none',
    borderRadius: '0px',
    boxShadow: 'none',
    backdropFilter: 'none',
  };
}

function readText(cs: CSSStyleDeclaration, single: boolean): TextStyle {
  const clipText = /text/.test(cs.getPropertyValue('background-clip') + cs.getPropertyValue('-webkit-background-clip'));
  return {
    fontFamily: cs.fontFamily,
    fontSize: parseFloat(cs.fontSize) || 16,
    fontWeight: cs.fontWeight,
    fontStyle: cs.fontStyle,
    lineHeight: cs.lineHeight,
    letterSpacing: cs.letterSpacing,
    color: cs.getPropertyValue('-webkit-text-fill-color') && clipText ? 'transparent' : cs.color,
    textTransform: cs.textTransform,
    textAlign: cs.textAlign,
    whiteSpace: single ? 'nowrap' : /pre/.test(cs.whiteSpace) ? cs.whiteSpace : 'normal',
    textShadow: cs.textShadow || 'none',
    gradient: clipText && hasImage(cs.backgroundImage) ? cs.backgroundImage : '',
  };
}

const hasImage = (v: string | null | undefined): boolean => !!v && /(gradient|url|image-set|image)\(/.test(v);

const collapse = (s: string): string => s.replace(/\s+/g, ' ').trim();

// ───────────────────────── DOM → descriptor tree ─────────────────────────

interface DNode {
  el: Element | null;
  kind: 'group' | 'rect' | 'line' | 'asset' | 'text';
  box: Box;
  order: number;
  style?: VisualStyle;
  lines: { from: Point; to: Point; color: string; width: number }[];
  text?: string;
  textStyle?: TextStyle;
  placeholder?: boolean;
  source?: Element;
  color?: string;
  children: DNode[];
  sig: string;
}

interface Walk {
  layer: Layer;
  scrollY: number;
  order: number;
  count: number;
  allowFixed: boolean;
  /** Elements already captured by another root — prevents duplicate ghost tasks. */
  seen: WeakSet<Element>;
  /** Asset boxes already captured; an img/canvas pair is one visual unit. */
  assets: Set<string>;
}

interface VRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function toBox(r: DOMRect | VRect, w: Walk): Box {
  const dy = w.layer === 'page' ? w.scrollY : 0;
  return { x: r.left, y: r.top + dy, w: r.right - r.left, h: r.bottom - r.top };
}

function intersects(a: VRect, b: VRect): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

function overlapRatio(a: Box, b: Box): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  const smaller = Math.min(a.w * a.h, b.w * b.h) || 1;
  return (w * h) / smaller;
}

function contentRect(el: Element, cs: CSSStyleDeclaration): VRect {
  const r = el.getBoundingClientRect();
  const n = (p: string): number => parseFloat(cs.getPropertyValue(p)) || 0;
  return {
    left: r.left + n('padding-left') + n('border-left-width'),
    top: r.top + n('padding-top') + n('border-top-width'),
    right: r.right - n('padding-right') - n('border-right-width'),
    bottom: r.bottom - n('padding-bottom') - n('border-bottom-width'),
  };
}

function lineHeightPx(ts: TextStyle): number {
  const lh = parseFloat(ts.lineHeight);
  return Number.isFinite(lh) && lh > 0 ? lh : ts.fontSize * 1.25;
}

function textDNode(el: Element, r: VRect, text: string, ts: TextStyle, w: Walk, placeholder = false): DNode {
  return {
    el,
    kind: 'text',
    box: toBox(r, w),
    order: w.order++,
    lines: [],
    text,
    textStyle: ts,
    placeholder,
    children: [],
    sig: 'text',
  };
}

function sigOf(el: Element, kind: string): string {
  const kids = Array.from(el.children)
    .slice(0, 6)
    .map((c) => c.tagName)
    .join(',');
  return `${el.tagName}|${kind}|${kids}`;
}

function* buildTree(el: Element, w: Walk, clip: VRect | null, parentOpacity: number, depth: number): Generator<number, DNode | null, void> {
  yield 1; // cooperative checkpoint: the caller time-slices the walk across frames
  if (depth > 40 || w.count > MAX_NODES_PER_SECTION) return null;
  if (SKIP_TAGS.has(el.tagName) || el.matches(IGNORE_SELECTOR)) return null;
  if (w.seen.has(el)) return null;
  w.seen.add(el);
  const cs = getComputedStyle(el);
  if (cs.display === 'none') return null;
  const opacity = parentOpacity * (parseFloat(cs.opacity) || (cs.opacity === '0' ? 0 : 1));
  if (opacity < 0.05) return null;
  if ((cs.position === 'fixed' || cs.position === 'sticky') && !w.allowFixed) return null;
  w.count++;

  const r = el.getBoundingClientRect();
  const hasSize = r.width >= 1 && r.height >= 1;
  if (clip && hasSize && !intersects(r, clip)) return null;
  let childClip = clip;
  if (hasSize && (cs.overflowX !== 'visible' || cs.overflowY !== 'visible')) {
    childClip = clip
      ? {
          left: Math.max(clip.left, r.left),
          top: Math.max(clip.top, r.top),
          right: Math.min(clip.right, r.right),
          bottom: Math.min(clip.bottom, r.bottom),
        }
      : { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  }
  const box = toBox(r, w);
  const tag = el.tagName.toUpperCase();

  // Images, inline SVG icons, canvases → asset (drawn as placeholder, then filled).
  if (ASSET_TAGS.has(tag)) {
    if (r.width < 2 || r.height < 2) return null;
    // `<img>` + `<canvas>` pairs (ripple cards) share a box. Keep the first,
    // which is the raster image underneath the effect: one unit, one ghost.
    const assetKey = `${Math.round(box.x)}|${Math.round(box.y)}|${Math.round(box.w)}|${Math.round(box.h)}`;
    if (w.assets.has(assetKey)) return null;
    w.assets.add(assetKey);
    return {
      el,
      kind: 'asset',
      box,
      order: w.order++,
      style: hasFill(cs) || SIDES.some((s) => sideVisible(cs, s)) ? readVisual(cs) : undefined,
      lines: [],
      source: el,
      color: cs.color,
      children: [],
      sig: `${tag}|asset`,
    };
  }

  // Form fields → rect + placeholder/value text.
  if (FIELD_TAGS.has(tag)) {
    if ((el as HTMLInputElement).type === 'hidden' || !hasSize) return null;
    const style = readVisual(cs);
    if (!hasFill(cs) && !SIDES.some((s) => sideVisible(cs, s))) {
      style.borderTop = style.borderRight = style.borderBottom = style.borderLeft = '1px solid rgba(127,127,127,.45)';
    }
    const node: DNode = { el, kind: 'rect', box, order: w.order++, style, lines: [], children: [], sig: `${tag}|rect` };
    const field = el as HTMLInputElement;
    const value = collapse(field.value ?? '');
    const ph = collapse(field.getAttribute('placeholder') ?? '');
    const txt = value || ph;
    if (txt) {
      const ts = readText(cs, tag !== 'TEXTAREA');
      ts.textAlign = cs.textAlign;
      node.children.push(textDNode(el, contentRect(el, cs), txt, ts, w, !value));
    }
    return node;
  }

  let kind: DNode['kind'] = 'group';
  let style: VisualStyle | undefined;
  const lines: DNode['lines'] = [];
  const sides = SIDES.filter((s) => sideVisible(cs, s));
  const filled = hasFill(cs);
  if (hasSize && (filled || sides.length)) {
    const thin = (r.width <= 4 && r.height >= 24) || (r.height <= 4 && r.width >= 24);
    if (!filled && sides.length === 1) {
      kind = 'line';
      const s = sides[0];
      const bw = parseFloat(cs.getPropertyValue(`border-${s.toLowerCase()}-width`)) || 1;
      const col = cs.getPropertyValue(`border-${s.toLowerCase()}-color`);
      const dy = w.layer === 'page' ? w.scrollY : 0;
      const L = r.left, R = r.right, T = r.top + dy, B = r.bottom + dy;
      const seg: Record<Side, [Point, Point]> = {
        Top: [{ x: L, y: T + bw / 2 }, { x: R, y: T + bw / 2 }],
        Bottom: [{ x: L, y: B - bw / 2 }, { x: R, y: B - bw / 2 }],
        Left: [{ x: L + bw / 2, y: T }, { x: L + bw / 2, y: B }],
        Right: [{ x: R - bw / 2, y: T }, { x: R - bw / 2, y: B }],
      };
      lines.push({ from: seg[s][0], to: seg[s][1], color: col, width: bw });
    } else if (thin && filled && !hasImage(cs.backgroundImage) && el.children.length === 0) {
      kind = 'line';
      const dy = w.layer === 'page' ? w.scrollY : 0;
      if (r.width <= 4) {
        const x = r.left + r.width / 2;
        lines.push({ from: { x, y: r.top + dy }, to: { x, y: r.bottom + dy }, color: cs.backgroundColor, width: r.width });
      } else {
        const y = r.top + dy + r.height / 2;
        lines.push({ from: { x: r.left, y }, to: { x: r.right, y }, color: cs.backgroundColor, width: r.height });
      }
    } else {
      kind = 'rect';
      style = readVisual(cs);
    }
  }

  const node: DNode = { el, kind, box, order: w.order++, style, lines, children: [], sig: sigOf(el, kind) };

  for (const child of Array.from(el.childNodes)) {
    if (child.nodeType === 3) {
      yield 1;
      const text = collapse(child.textContent ?? '');
      if (!text) continue;
      const range = document.createRange();
      range.selectNodeContents(child);
      const br = range.getBoundingClientRect?.();
      const rects = range.getClientRects?.();
      range.detach?.();
      if (!br || br.width < 1 || br.height < 1) continue;
      if (childClip && !intersects(br, childClip)) continue;
      const single = !rects || rects.length <= 1;
      node.children.push(
        textDNode(el, { left: br.left, top: br.top, right: br.right + 1, bottom: br.bottom }, text, readText(cs, single), w),
      );
    } else if (child.nodeType === 1) {
      const sub = yield* buildTree(child as Element, w, childClip, opacity, depth + 1);
      if (sub) node.children.push(sub);
    }
  }

  if (node.kind === 'group') {
    if (!node.children.length) return null;
    if (node.children.length === 1 && node.children[0].kind !== 'text') return node.children[0];
  }
  return node;
}

// ───────────────────────── descriptor tree → tasks ─────────────────────────

function hasPaint(n: DNode): boolean {
  return n.kind === 'rect' || n.kind === 'asset' || n.children.some(hasPaint);
}

function hasText(n: DNode): boolean {
  return n.kind === 'text' || n.children.some(hasText);
}

function groupRuns(children: DNode[]): DNode[][] {
  const runs: DNode[][] = [];
  let lastDupable = false;
  for (const c of children) {
    const last = runs[runs.length - 1];
    const dupable = c.kind !== 'text' && hasPaint(c) && hasText(c);
    if (last && dupable && lastDupable && last[0].sig === c.sig) {
      if (process.env.NODE_ENV !== 'production') {
        const prev = last[last.length - 1];
        if (overlapRatio(prev.box, c.box) > 0.6) {
          console.warn('[swarm] overlapping duplicate siblings', prev.sig, prev.box, c.box);
        }
      }
      last.push(c);
    } else runs.push([c]);
    if (!last || runs[runs.length - 1].length === 1) lastDupable = dupable;
  }
  return runs;
}

function walkDNodes(n: DNode, fn: (n: DNode) => void): void {
  fn(n);
  n.children.forEach((c) => walkDNodes(c, fn));
}

function snippet(s: string, n = 18): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

interface Emit {
  tasks: Task[];
  section: number;
  layer: Layer;
  nextId: () => number;
  frameId: number;
  guideId: number | null;
  headingNode: DNode | null;
  headingId: number | null;
  sectionLabel: string;
}

function depList(...ids: (number | null | undefined)[]): number[] {
  return Array.from(new Set(ids.filter((v): v is number => typeof v === 'number')));
}

function makeText(n: DNode, e: Emit, id: number, deps: number[]): TextTask {
  const text = n.text ?? '';
  return {
    id,
    kind: 'text',
    section: e.section,
    layer: e.layer,
    deps,
    status: 'pending',
    label: `typing “${snippet(text)}”`,
    z: n.order,
    box: n.box,
    text,
    style: n.textStyle as TextStyle,
    heading: (n.textStyle?.fontSize ?? 0) > 32,
    signature: SIGNATURE_RE.test(text),
    placeholder: !!n.placeholder,
    magnet: false,
  };
}

function emitNode(n: DNode, parentDep: number, e: Emit, out: number[]): void {
  let dep = parentDep;
  if (n.kind === 'rect' && n.style) {
    const t: RectTask = {
      id: e.nextId(),
      kind: 'rect',
      section: e.section,
      layer: e.layer,
      deps: depList(parentDep, e.guideId),
      status: 'pending',
      label: `drawing ${n.el ? n.el.tagName.toLowerCase() : 'box'}`,
      z: n.order,
      box: n.box,
      style: n.style,
    };
    e.tasks.push(t);
    out.push(t.id);
    dep = t.id;
  }
  for (const ln of n.lines) {
    const t: LineTask = {
      id: e.nextId(),
      kind: 'line',
      section: e.section,
      layer: e.layer,
      deps: depList(parentDep, e.guideId),
      status: 'pending',
      label: 'pen line',
      z: n.order,
      box: { x: ln.from.x, y: ln.from.y, w: ln.to.x - ln.from.x, h: ln.to.y - ln.from.y },
      from: ln.from,
      to: ln.to,
      color: ln.color,
      width: ln.width,
    };
    e.tasks.push(t);
    out.push(t.id);
  }
  if (n.kind === 'asset' && n.source) {
    const t: AssetTask = {
      id: e.nextId(),
      kind: 'asset',
      section: e.section,
      layer: e.layer,
      deps: depList(parentDep),
      status: 'pending',
      label: `placing ${n.source.tagName.toLowerCase()}`,
      z: n.order,
      box: n.box,
      source: n.source,
      style: n.style ?? null,
      color: n.color ?? 'currentColor',
    };
    e.tasks.push(t);
    out.push(t.id);
    return;
  }
  if (n.kind === 'text') {
    if (n === e.headingNode && e.headingId !== null) {
      e.tasks.push(makeText(n, e, e.headingId, depList(e.frameId, e.guideId, parentDep)));
      out.push(e.headingId);
    } else {
      const t = makeText(n, e, e.nextId(), depList(parentDep, e.headingId));
      e.tasks.push(t);
      out.push(t.id);
    }
    return;
  }

  for (const run of groupRuns(n.children)) {
    if (run.length === 1) {
      emitNode(run[0], dep, e, out);
      continue;
    }
    const [master, ...dups] = run;
    const masterIds: number[] = [];
    emitNode(master, dep, e, masterIds);
    out.push(...masterIds);
    let fromBox = master.box;
    let prevDup: number | null = null;
    for (const d of dups) {
      const structure: StructNode[] = [];
      const texts: DNode[] = [];
      walkDNodes(d, (x) => {
        if (x.kind === 'rect' && x.style) structure.push({ kind: 'rect', box: x.box, style: x.style, z: x.order });
        else if (x.kind === 'asset' && x.source)
          structure.push({
            kind: 'asset',
            box: x.box,
            source: x.source,
            style: x.style ?? null,
            color: x.color ?? 'currentColor',
            z: x.order,
          });
        else if (x.kind === 'text') texts.push(x);
        for (const ln of x.lines) structure.push({ kind: 'line', ...ln, z: x.order });
      });
      const dupTask: DuplicateTask = {
        id: e.nextId(),
        kind: 'duplicate',
        section: e.section,
        layer: e.layer,
        deps: depList(dep, prevDup, ...masterIds),
        status: 'pending',
        label: '⌥-drag duplicate',
        z: d.order,
        box: d.box,
        masterIds,
        masterBox: master.box,
        fromBox,
        structure,
        groupSize: run.length,
      };
      e.tasks.push(dupTask);
      out.push(dupTask.id);
      for (const tn of texts) {
        if (tn === e.headingNode) continue;
        const t = makeText(tn, e, e.nextId(), [dupTask.id]);
        e.tasks.push(t);
        out.push(t.id);
      }
      fromBox = d.box;
      prevDup = dupTask.id;
    }
  }
}

function findHeading(root: DNode): DNode | null {
  let best: DNode | null = null;
  let biggest: DNode | null = null;
  walkDNodes(root, (n) => {
    if (n.kind !== 'text' || best) return;
    if (n.el && n.el.closest('h1, h2, h3')) best = n;
    if (!biggest || (n.textStyle?.fontSize ?? 0) > (biggest.textStyle?.fontSize ?? 0)) biggest = n;
  });
  return best ?? biggest;
}

export interface SnapshotInput {
  section: SectionInfo;
  scrollY: number;
  nextId: () => number;
  /** Top (layer coords) of the next section root below each root, used to close gaps between frames. */
  nextTopOf: (root: Element) => number | null;
}

/** Drive the tree walk for at most ~4ms, then yield a frame so it never blocks input. */
async function runTree(gen: Generator<number, DNode | null, void>): Promise<DNode | null> {
  let step = gen.next();
  while (!step.done) {
    const start = performance.now();
    do {
      step = gen.next();
    } while (!step.done && performance.now() - start < 4);
    if (!step.done) await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  }
  return step.value;
}

/** Snapshot one section → tasks (already dependency-linked). Never throws. */
export async function snapshotSection(input: SnapshotInput): Promise<Task[]> {
  const { section, scrollY, nextId } = input;
  const tasks: Task[] = [];
  const bg = pageBackground();
  const seen = new WeakSet<Element>();
  for (let rootIdx = 0; rootIdx < section.roots.length; rootIdx++) {
    const root = section.roots[rootIdx];
    try {
      const w: Walk = {
        layer: section.layer,
        scrollY,
        order: 0,
        count: 0,
        allowFixed: section.layer === 'fixed',
        seen,
        assets: new Set<string>(),
      };
      const tree = await runTree(buildTree(root, w, null, 1, 0));
      const rr = root.getBoundingClientRect();
      if (rr.width < 1 || rr.height < 1) continue;
      const frameBox = toBox(rr, w);
      if (section.layer === 'page') {
        const nextTop = input.nextTopOf(root);
        if (nextTop !== null && nextTop > frameBox.y + frameBox.h && nextTop - (frameBox.y + frameBox.h) < 400) {
          frameBox.h = nextTop - frameBox.y;
        }
      }
      // The frame: root's own style if it paints, otherwise the page background.
      // A collapsed wrapper whose box equals the section is absorbed into the
      // frame so it does not draw a second full-size rect.
      const rootNode = tree && tree.el === root ? tree : null;
      let frameStyle = rootNode?.kind === 'rect' && rootNode.style ? rootNode.style : bg;
      if (rootNode && rootNode.kind === 'rect') rootNode.kind = 'group';
      if (
        !rootNode &&
        tree &&
        tree.kind === 'rect' &&
        tree.style &&
        Math.abs(tree.box.x - frameBox.x) < 1 &&
        Math.abs(tree.box.y - frameBox.y) < 1 &&
        Math.abs(tree.box.w - frameBox.w) < 1 &&
        Math.abs(tree.box.h - frameBox.h) < 1
      ) {
        frameStyle = tree.style;
        tree.kind = 'group';
      }
      const frame: RectTask = {
        id: nextId(),
        kind: 'rect',
        section: section.index,
        layer: section.layer,
        deps: [],
        status: 'pending',
        label: `framing ${section.label.toLowerCase()}`,
        z: -1,
        box: frameBox,
        style: frameStyle,
      };
      tasks.push(frame);
      if (!tree) continue;

      const headingNode = findHeading(tree);
      const e: Emit = {
        tasks,
        section: section.index,
        layer: section.layer,
        nextId,
        frameId: frame.id,
        guideId: null,
        headingNode,
        headingId: headingNode ? nextId() : null,
        sectionLabel: section.label,
      };

      // One ruler guide per section (on its first root).
      if (rootIdx === 0) {
        const g = guideFor(section.key, tree, headingNode, frameBox);
        const guide: GuideTask = {
          id: nextId(),
          kind: 'guide',
          section: section.index,
          layer: section.layer,
          deps: [frame.id],
          status: 'pending',
          label: 'dropping guide',
          z: 0,
          box: g.orientation === 'h' ? { x: frameBox.x, y: g.pos, w: frameBox.w, h: 1 } : { x: g.pos, y: frameBox.y, w: 1, h: frameBox.h },
          orientation: g.orientation,
          pos: g.pos,
        };
        tasks.push(guide);
        e.guideId = guide.id;
      }
      emitNode(tree, frame.id, e, []);
    } catch (err) {
      // A broken root must not stall the build: skip it.
      console.warn('[swarm] snapshot skipped a block', err);
    }
  }

  // Magnetic snap: text whose baseline / left edge sits on the section guide.
  const guide = tasks.find((t): t is GuideTask => t.kind === 'guide');
  if (guide) {
    for (const t of tasks) {
      if (t.kind !== 'text') continue;
      const d = guide.orientation === 'h' ? Math.abs(t.box.y + t.box.h - guide.pos) : Math.abs(t.box.x - guide.pos);
      t.magnet = d <= 6;
    }
  }
  if (process.env.NODE_ENV !== 'production') devAssertNoOverlappingTasks(tasks, section.label);
  return tasks;
}

/** Dev-only assertion: the same box must not be emitted twice (catches duplicate ghosts). */
function devAssertNoOverlappingTasks(tasks: Task[], label: string): void {
  const seen = new Map<string, Task>();
  for (const t of tasks) {
    if (t.kind === 'guide') continue;
    // The section frame is expected to share its box with full-bleed overlays
    // (hero gradient/noise); it is the canvas those overlays paint on, not a ghost.
    if (t.kind === 'rect' && t.z === -1) continue;
    const key = `${t.kind}|${Math.round(t.box.x)}|${Math.round(t.box.y)}|${Math.round(t.box.w)}|${Math.round(t.box.h)}`;
    const prev = seen.get(key);
    if (prev) {
      console.warn('[swarm] duplicate task box', label, t.kind, t.box, prev.label, t.label);
    } else {
      seen.set(key, t);
    }
  }
}

function guideFor(key: SectionKey, tree: DNode, heading: DNode | null, frame: Box): { orientation: 'h' | 'v'; pos: number } {
  const headingBaseline = heading
    ? heading.box.y + Math.min(heading.box.h, lineHeightPx(heading.textStyle as TextStyle)) - (heading.textStyle?.fontSize ?? 16) * 0.22
    : frame.y + 48;
  const firstGroupMaster = (): DNode | null => {
    let found: DNode | null = null;
    walkDNodes(tree, (n) => {
      if (found) return;
      const runs = groupRuns(n.children);
      const run = runs.find((r) => r.length > 1);
      if (run) found = run[0];
    });
    return found;
  };
  switch (key) {
    case 'nav':
      return { orientation: 'h', pos: frame.y + frame.h };
    case 'hero':
      return heading ? { orientation: 'v', pos: heading.box.x } : { orientation: 'h', pos: headingBaseline };
    case 'projects': {
      const m = firstGroupMaster();
      return m ? { orientation: 'v', pos: m.box.x } : { orientation: 'h', pos: headingBaseline };
    }
    case 'experience': {
      const m = firstGroupMaster();
      return m ? { orientation: 'h', pos: m.box.y } : { orientation: 'h', pos: headingBaseline };
    }
    default:
      return { orientation: 'h', pos: headingBaseline };
  }
}
