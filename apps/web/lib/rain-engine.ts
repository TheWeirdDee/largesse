import { type Denomination, denominations, noteArt } from "./notes";

export interface Drop {
  denomination: Denomination;
  /** Written under the note. Empty for decoration. */
  name: string;
}

/** The part of the canvas notes may use, as fractions of its size. */
export interface RainArea {
  left: number;
  right: number;
  floor: number;
}

interface Falling extends Drop {
  x: number;
  y: number;
  age: number;
  speed: number;
  phase: number;
  sway: number;
  spin: number;
  size: number;
}

interface Resting {
  denomination: Denomination;
  /** Fractions of the area, so the pile survives a resize. */
  along: number;
  height: number;
  angle: number;
}

const MAX_FALLING = 60;
/** Beyond this many waiting notes only the picture is shortened. Totals never come from here. */
const MAX_WAITING = 90;
const MAX_RESTING = 140;
const REST_SECONDS = 2.6;

/** Rains notes on a canvas. It draws what it is told and keeps no money totals of its own. */
export class RainEngine {
  private readonly context: CanvasRenderingContext2D;
  private readonly pile = document.createElement("canvas");
  private readonly sprites = new Map<Denomination, HTMLCanvasElement>();
  private readonly labels = new Map<string, HTMLCanvasElement>();
  private readonly images = new Map<Denomination, HTMLImageElement>();
  private falling: Falling[] = [];
  private waiting: Drop[] = [];
  private resting: Resting[] = [];
  private laneTimes: number[] = [];
  private area: RainArea = { left: 0, right: 1, floor: 1 };
  private width = 0;
  private height = 0;
  private ratio = 1;
  private noteWidth = 120;
  private frame = 0;
  private previous = 0;
  private clock = 0;
  private untilNext = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private calm: boolean,
  ) {
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser has no 2D canvas");
    this.context = context;
  }

  async load(): Promise<void> {
    await Promise.all([
      document.fonts.load("600 20px 'Figtree Variable'"),
      ...denominations.map(async (denomination) => {
        const image = new Image();
        image.src = noteArt[denomination].src;
        await image.decode();
        this.images.set(denomination, image);
      }),
    ]);
    this.redrawSprites();
    this.wake();
  }

  setCalm(calm: boolean): void {
    this.calm = calm;
  }

  resize(width: number, height: number, ratio: number, area: RainArea): void {
    this.width = width;
    this.height = height;
    this.ratio = Math.min(ratio, 2);
    this.area = area;
    const space = width * (area.right - area.left);
    this.noteWidth = Math.max(64, Math.min(210, space * 0.155, height * 0.28));
    for (const layer of [this.canvas, this.pile]) {
      layer.width = Math.round(width * this.ratio);
      layer.height = Math.round(height * this.ratio);
    }
    this.redrawSprites();
    this.wake();
  }

  drop(drop: Drop): void {
    this.waiting.push(drop);
    if (this.waiting.length > MAX_WAITING) this.waiting.shift();
    this.wake();
  }

  clear(): void {
    this.falling = [];
    this.waiting = [];
    this.resting = [];
    this.redrawPile();
    this.wake();
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  private wake(): void {
    if (this.frame !== 0 || this.images.size === 0 || this.width === 0) return;
    this.previous = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }

  private readonly tick = (now: number): void => {
    const seconds = Math.min((now - this.previous) / 1000, 0.05);
    this.previous = now;
    this.clock += seconds;
    this.release(seconds);
    this.move(seconds);
    this.draw();
    const idle = this.falling.length === 0 && this.waiting.length === 0;
    this.frame = idle ? 0 : requestAnimationFrame(this.tick);
  };

  /** Lets waiting notes in, faster when the queue is long. */
  private release(seconds: number): void {
    this.untilNext -= seconds;
    const limit = this.calm ? 10 : MAX_FALLING;
    while (this.untilNext <= 0 && this.waiting.length > 0 && this.falling.length < limit) {
      const next = this.waiting.shift();
      if (next) this.falling.push(this.launch(next));
      this.untilNext += this.waiting.length > 24 ? 0.03 : this.waiting.length > 6 ? 0.07 : 0.13;
    }
    if (this.untilNext < 0) this.untilNext = 0;
  }

  private launch(drop: Drop): Falling {
    const size = drop.denomination === 1 ? 0.62 : drop.denomination === 100 ? 1.12 : 1;
    const start = this.width * this.area.left + this.noteWidth * 0.8;
    const end = this.width * this.area.right - this.noteWidth * 0.8;
    const count = Math.max(1, Math.floor((end - start) / (this.noteWidth * 1.08)) + 1);
    if (this.laneTimes.length !== count) this.laneTimes = Array.from({ length: count }, () => -1);
    const oldest = Math.min(...this.laneTimes);
    const free = this.laneTimes.flatMap((time, lane) => (time <= oldest + 0.4 ? [lane] : []));
    const lane = free[Math.floor(Math.random() * free.length)] ?? 0;
    this.laneTimes[lane] = this.clock;
    const step = count > 1 ? (end - start) / (count - 1) : 0;
    return {
      ...drop,
      x: Math.min(end, Math.max(start, start + (lane + (Math.random() - 0.5) * 0.8) * step)),
      y: this.calm
        ? this.height * (0.2 + Math.random() * (this.area.floor - 0.45))
        : -this.noteWidth * 0.5,
      age: 0,
      speed: this.height * (0.27 + Math.random() * 0.08),
      phase: Math.random() * Math.PI * 2,
      sway: this.noteWidth * (0.12 + Math.random() * 0.14),
      spin: 1.6 + Math.random() * 1.2,
      size,
    };
  }

  private move(seconds: number): void {
    const hurry = this.waiting.length > 24 ? 1.7 : this.waiting.length > 6 ? 1.3 : 1;
    const floor = this.height * this.area.floor - this.noteWidth * 0.2;
    const kept: Falling[] = [];
    for (const note of this.falling) {
      note.age += seconds;
      if (this.calm) {
        if (note.age < REST_SECONDS) kept.push(note);
        else this.rest(note);
        continue;
      }
      note.y += note.speed * hurry * seconds;
      if (note.y < floor) kept.push(note);
      else this.rest(note);
    }
    this.falling = kept;
  }

  /** Leaves a landed note on the floor of the hall. */
  private rest(note: Falling): void {
    const span = this.width * (this.area.right - this.area.left);
    const fill = Math.min(1, this.resting.length / MAX_RESTING);
    const landed: Resting = {
      denomination: note.denomination,
      along: Math.min(
        0.94,
        Math.max(
          0.06,
          (note.x - this.width * this.area.left) / span + (Math.random() - 0.5) * 0.09,
        ),
      ),
      height: Math.random() * (0.25 + fill * 0.75),
      angle: (Math.random() - 0.5) * 0.7,
    };
    this.resting.push(landed);
    if (this.resting.length > MAX_RESTING) {
      this.resting.splice(0, 20);
      this.redrawPile();
    } else {
      this.stamp(landed);
    }
  }

  private stamp(note: Resting): void {
    const context = this.pile.getContext("2d");
    const sprite = this.sprites.get(note.denomination);
    if (!context || !sprite) return;
    const span = this.width * (this.area.right - this.area.left);
    const x = this.width * this.area.left + span * note.along;
    const y = this.height * this.area.floor - this.noteWidth * (0.08 + 0.34 * note.height);
    const scale = note.denomination === 1 ? 0.5 : 0.8;
    context.setTransform(this.ratio, 0, 0, this.ratio, x * this.ratio, y * this.ratio);
    context.rotate(note.angle);
    context.scale(scale, scale * 0.62);
    const width = sprite.width / this.ratio;
    const height = sprite.height / this.ratio;
    context.drawImage(sprite, -width / 2, -height / 2, width, height);
    context.setTransform(1, 0, 0, 1, 0, 0);
  }

  private redrawPile(): void {
    this.pile.getContext("2d")?.clearRect(0, 0, this.pile.width, this.pile.height);
    for (const note of this.resting) this.stamp(note);
  }

  private redrawSprites(): void {
    this.labels.clear();
    for (const [denomination, image] of this.images) {
      const art = noteArt[denomination];
      const width = this.noteWidth * (denomination === 1 ? 0.62 : 1) * this.ratio;
      const sprite = document.createElement("canvas");
      sprite.width = Math.ceil(width);
      sprite.height = Math.ceil((width * art.height) / art.width);
      sprite.getContext("2d")?.drawImage(image, 0, 0, sprite.width, sprite.height);
      this.sprites.set(denomination, sprite);
    }
    this.redrawPile();
  }

  private label(name: string): HTMLCanvasElement {
    const known = this.labels.get(name);
    if (known) return known;
    if (this.labels.size > 200) this.labels.clear();
    const size = Math.max(13, this.noteWidth * 0.155) * this.ratio;
    const made = document.createElement("canvas");
    const context = made.getContext("2d");
    if (context) {
      const font = `600 ${size}px "Figtree Variable", sans-serif`;
      context.font = font;
      made.width = Math.ceil(context.measureText(name).width + size * 0.8);
      made.height = Math.ceil(size * 1.6);
      context.font = font;
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.lineJoin = "round";
      context.lineWidth = size * 0.34;
      context.strokeStyle = "#07231a";
      context.strokeText(name, made.width / 2, made.height / 2);
      context.fillStyle = "#fbf6e6";
      context.fillText(name, made.width / 2, made.height / 2);
    }
    this.labels.set(name, made);
    return made;
  }

  private draw(): void {
    const { context, ratio } = this;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    context.drawImage(this.pile, 0, 0);
    for (const note of this.falling) {
      const sprite = this.sprites.get(note.denomination);
      if (!sprite) continue;
      const beat = note.age * note.spin + note.phase;
      const x = note.x + (this.calm ? 0 : Math.sin(beat) * note.sway);
      const turn = this.calm ? 0 : Math.cos(beat) * 0.3;
      const flat = this.calm ? 1 : 0.42 + 0.58 * Math.abs(Math.cos(beat * 0.9 + note.phase));
      const fade = this.calm ? Math.min(1, note.age / 0.35, (REST_SECONDS - note.age) / 0.35) : 1;
      context.globalAlpha = Math.max(0, fade);
      context.setTransform(1, 0, 0, 1, x * ratio, note.y * ratio);
      context.rotate(turn);
      const width = sprite.width * (note.denomination === 1 ? 1 : note.size);
      const height = sprite.height * (note.denomination === 1 ? 1 : note.size) * flat;
      context.drawImage(sprite, -width / 2, -height / 2, width, height);
      if (note.name) {
        const label = this.label(note.name);
        const below = (sprite.height * note.size) / 2 + label.height * 0.62;
        context.setTransform(1, 0, 0, 1, x * ratio, note.y * ratio + below);
        context.drawImage(label, -label.width / 2, -label.height / 2);
      }
    }
    context.globalAlpha = 1;
    context.setTransform(1, 0, 0, 1, 0, 0);
  }
}
