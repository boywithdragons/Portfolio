// HUD panel (vanilla DOM inside the Shadow root): agent rows | section progress | controls.

import type { AgentDef } from './types';

export interface HudHandlers {
  onSpeed: () => void;
  onReplay: () => void;
  onGoLive: () => void;
  onAudio: () => void;
}

export interface HudSection {
  label: string;
  progress: number; // 0..1
}

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);

export class Hud {
  readonly el: HTMLDivElement;
  private rows: { row: HTMLDivElement; status: HTMLSpanElement }[] = [];
  private segs: HTMLDivElement;
  private caption: HTMLDivElement;
  private hint: HTMLDivElement;
  private speedBtn: HTMLButtonElement;
  private audioBtn: HTMLButtonElement;
  private segKey = '';

  constructor(parent: HTMLElement, agents: AgentDef[], h: HudHandlers) {
    const el = document.createElement('div');
    el.className = 'hud';
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', 'Swarm build controls');
    el.dataset.count = String(agents.length);
    el.dataset.cols = agents.length > 5 ? '2' : '1';
    el.innerHTML = `
      <div class="agents">${agents
        .map(
          (a) =>
            `<div class="row" data-active="false" style="--c:${a.color}"><i></i><b>${esc(a.name)}</b><span>· idle</span></div>`,
        )
        .join('')}</div>
      <div class="div"></div>
      <div class="prog"><div class="segs"></div><div class="cap">Warming up…</div><div class="hint"></div></div>
      <div class="div"></div>
      <div class="ctl">
        <button type="button" data-k="speed" aria-pressed="false" title="Toggle 2× speed">⏩ 2×</button>
        <button type="button" data-k="replay" title="Re-snapshot and restart">↺ Replay</button>
        <button type="button" data-k="live" class="live" title="Show the real page now (Esc)">◼ Go Live</button>
        <button type="button" data-k="audio" aria-pressed="false" title="Sound (off by default)">🔇</button>
      </div>`;
    parent.appendChild(el);
    this.el = el;
    el.querySelectorAll<HTMLDivElement>('.row').forEach((row) =>
      this.rows.push({ row, status: row.querySelector('span') as HTMLSpanElement }),
    );
    this.segs = el.querySelector('.segs') as HTMLDivElement;
    this.caption = el.querySelector('.cap') as HTMLDivElement;
    this.hint = el.querySelector('.hint') as HTMLDivElement;
    this.speedBtn = el.querySelector('[data-k="speed"]') as HTMLButtonElement;
    this.audioBtn = el.querySelector('[data-k="audio"]') as HTMLButtonElement;
    el.querySelector('[data-k="speed"]')!.addEventListener('click', h.onSpeed);
    el.querySelector('[data-k="replay"]')!.addEventListener('click', h.onReplay);
    el.querySelector('[data-k="live"]')!.addEventListener('click', h.onGoLive);
    el.querySelector('[data-k="audio"]')!.addEventListener('click', h.onAudio);
  }

  setAgent(i: number, active: boolean, status: string): void {
    const r = this.rows[i];
    if (!r) return;
    const a = String(active);
    if (r.row.dataset.active !== a) r.row.dataset.active = a;
    const s = `· ${status}`;
    if (r.status.textContent !== s) r.status.textContent = s;
  }

  /** Adaptive scaling: drop rows when the engine reduces the swarm. */
  trim(count: number): void {
    if (count >= this.rows.length) return;
    this.rows.splice(count).forEach((r) => r.row.remove());
    this.el.dataset.count = String(count);
    this.el.dataset.cols = count > 5 ? '2' : '1';
  }

  setSections(list: HudSection[], current: number): void {
    const key = list.map((s) => s.label).join('|');
    if (key !== this.segKey) {
      this.segKey = key;
      this.segs.innerHTML = list.map((s) => `<div class="seg" title="${esc(s.label)}"><div class="fill"></div></div>`).join('');
    }
    const fills = this.segs.querySelectorAll<HTMLDivElement>('.fill');
    list.forEach((s, i) => {
      const f = fills[i];
      if (f) f.style.transform = `scaleX(${Math.max(0, Math.min(1, s.progress))})`;
    });
    const cur = list[current];
    const cap = cur ? `Section ${current + 1} of ${list.length} — ${cur.label}` : 'Build complete';
    if (this.caption.textContent !== cap) this.caption.textContent = cap;
  }

  setHint(text: string): void {
    if (this.hint.textContent !== text) this.hint.textContent = text;
  }

  setSpeed(s: 1 | 2): void {
    this.speedBtn.setAttribute('aria-pressed', String(s === 2));
  }

  setAudio(on: boolean): void {
    this.audioBtn.setAttribute('aria-pressed', String(on));
    this.audioBtn.textContent = on ? '🔊' : '🔇';
  }

  setBottom(px: number): void {
    this.el.style.bottom = `${px}px`;
  }
}

export const HUD_CSS = `
.hud{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);pointer-events:auto;display:flex;align-items:stretch;gap:14px;
  padding:12px 16px;border-radius:16px;background:rgba(14,14,26,.72);backdrop-filter:blur(14px) saturate(140%);
  -webkit-backdrop-filter:blur(14px) saturate(140%);border:1px solid rgba(255,255,255,.12);box-shadow:0 12px 40px rgba(0,0,0,.45);
  color:#e8e8f0;font:12px/1.35 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;max-width:calc(100vw - 32px);
  transition:opacity .45s ease, transform .45s ease}
.hud[data-hidden="true"]{opacity:0;transform:translate(-50%,12px)}
.hud .agents{display:grid;grid-template-columns:1fr;gap:3px;min-width:180px;max-height:min(44vh,300px);overflow:auto;
  scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.24) transparent}
.hud[data-cols="2"] .agents{grid-template-columns:1fr 1fr;min-width:300px;column-gap:14px}
.hud .row{display:flex;align-items:center;gap:6px;white-space:nowrap;opacity:.35;transition:opacity .2s;max-width:240px;overflow:hidden}
.hud .row[data-active="true"]{opacity:1}
.hud .row i{width:8px;height:8px;border-radius:50%;background:var(--c);flex:none}
.hud .row[data-active="true"] i{animation:swarm-pulse 1s ease-in-out infinite}
.hud .row b{color:var(--c);font-weight:700}
.hud .row span{overflow:hidden;text-overflow:ellipsis;color:#b9b9c9}
.hud .div{width:1px;background:rgba(255,255,255,.12)}
.hud .prog{display:flex;flex-direction:column;justify-content:center;gap:6px;min-width:200px}
.hud .segs{display:flex;gap:4px}
.hud .seg{flex:1;height:6px;border-radius:3px;background:rgba(255,255,255,.12);overflow:hidden}
.hud .fill{height:100%;background:linear-gradient(90deg,#0078D4,#00B4A0);transform-origin:left;transform:scaleX(0);transition:transform .3s ease}
.hud .cap{color:#e8e8f0}
.hud .hint{color:#8a8aa0;min-height:1em}
.hud .ctl{display:flex;align-items:center;gap:6px}
.hud button{font:inherit;color:#e8e8f0;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.16);border-radius:10px;
  padding:6px 10px;cursor:pointer;white-space:nowrap}
.hud button:hover{background:rgba(255,255,255,.16)}
.hud button:focus-visible{outline:2px solid #0D99FF;outline-offset:2px}
.hud button[aria-pressed="true"]{background:#0078D4;border-color:#0078D4}
.hud button.live{background:#012456;border-color:#0078D4}
@keyframes swarm-pulse{0%,100%{transform:scale(1);box-shadow:0 0 0 0 var(--c)}50%{transform:scale(1.25);box-shadow:0 0 0 4px transparent}}
@media (max-width:760px){.hud .agents,.hud .div:first-of-type{display:none}.hud{gap:10px;padding:10px 12px}.hud .prog{min-width:140px}}
@media (max-width:480px){.hud .ctl button[data-k="replay"]{display:none}}
`;
