// Figma-style canvas rulers: 20px strip on top and left, #0a0a14 background,
// #555 ticks, #888 monospace numbers every 100px, #012456 corner square.

const SIZE = 20;

export class Rulers {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private dpr = 1;
  private w = 0;
  private h = 0;
  /** 0 = hidden (slid out), 1 = fully in. */
  private slide = 0;
  private lastKey = '';
  private marks: { orientation: 'h' | 'v'; pos: number; page: boolean }[] = [];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      ctx = null;
    }
    this.ctx = ctx;
  }

  setSlide(v: number): void {
    this.slide = v;
  }

  addMark(orientation: 'h' | 'v', pos: number, page: boolean): void {
    this.marks.push({ orientation, pos, page });
    this.lastKey = '';
  }

  clearMarks(): void {
    this.marks = [];
    this.lastKey = '';
  }

  /** Redraws only when viewport size, scroll or slide changed. */
  draw(scrollY: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const key = `${w}|${h}|${dpr}|${Math.round(scrollY)}|${this.slide.toFixed(3)}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    if (w !== this.w || h !== this.h || dpr !== this.dpr) {
      this.w = w;
      this.h = h;
      this.dpr = dpr;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      this.canvas.style.width = `${w}px`;
      this.canvas.style.height = `${h}px`;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (this.slide <= 0) return;
    const off = (1 - this.slide) * SIZE; // slide in from the edges

    // Top strip
    ctx.save();
    ctx.translate(0, -off);
    ctx.fillStyle = '#0a0a14';
    ctx.fillRect(0, 0, w, SIZE);
    ctx.strokeStyle = '#555';
    ctx.fillStyle = '#888';
    ctx.font = '9px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textBaseline = 'top';
    ctx.beginPath();
    for (let x = 0; x <= w; x += 10) {
      const len = x % 100 === 0 ? SIZE : x % 50 === 0 ? 8 : 4;
      ctx.moveTo(x + 0.5, SIZE);
      ctx.lineTo(x + 0.5, SIZE - len);
      if (x % 100 === 0 && x > 0) ctx.fillText(String(x), x + 3, 3);
    }
    ctx.stroke();
    ctx.restore();

    // Left strip (page coordinates follow scroll)
    ctx.save();
    ctx.translate(-off, 0);
    ctx.fillStyle = '#0a0a14';
    ctx.fillRect(0, 0, SIZE, h);
    ctx.strokeStyle = '#555';
    ctx.fillStyle = '#888';
    ctx.font = '9px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.beginPath();
    const start = Math.floor(scrollY / 10) * 10;
    for (let py = start; py <= scrollY + h; py += 10) {
      const y = py - scrollY;
      const len = py % 100 === 0 ? SIZE : py % 50 === 0 ? 8 : 4;
      ctx.moveTo(SIZE, y + 0.5);
      ctx.lineTo(SIZE - len, y + 0.5);
      if (py % 100 === 0 && py > 0) {
        ctx.save();
        ctx.translate(3, y + 3);
        ctx.rotate(Math.PI / 2);
        ctx.textBaseline = 'bottom';
        ctx.fillText(String(py), 0, 0);
        ctx.restore();
      }
    }
    ctx.stroke();
    ctx.restore();

    // Guide markers on the rulers
    ctx.fillStyle = '#F24822';
    for (const m of this.marks) {
      if (m.orientation === 'h') {
        const y = m.page ? m.pos - scrollY : m.pos;
        if (y >= 0 && y <= h) ctx.fillRect(SIZE - 6 - off, y - 1, 6, 2);
      } else if (m.pos >= 0 && m.pos <= w) {
        ctx.fillRect(m.pos - 1, SIZE - 6 - off, 2, 6);
      }
    }

    // Corner square — PowerShell theme color.
    ctx.fillStyle = '#012456';
    ctx.globalAlpha = this.slide;
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.globalAlpha = 1;
  }
}

export const RULER_SIZE = SIZE;
