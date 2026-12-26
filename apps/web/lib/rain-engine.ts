import { type Denomination, denominations, noteArt, relativeWidth } from "./notes";

export interface Drop {
  denomination: Denomination;
  /** Written under the note. Empty for decoration. */
  name: string;
}

/** A note let go by a hand: where, how fast in pixels a second, and how it was turned. */
export interface Toss extends Drop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  /** Width the note had in the hand, in pixels. */
  width: number;
}

/** The part of the canvas notes land in, as fractions of its size. */
export interface RainArea {
  left: number;
  right: number;
  floor: number;
}

interface Flying extends Drop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  turn: number;
  /** Width now and the width it settles to. */
  width: number;
  target: number;
  age: number;
  phase: number;
  sway: number;
  beat: number;
  /** Rising from a hand, or already fluttering down. */
  thrown: boolean;
}

interface Resting {
  denomination: Denomination;
  /** Fractions of the area, so the pile survives a resize. */
  along: number;
  height: number;
  angle: number;
}

const styleOf = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name);

const MAX_FLYING = 60;
/** Beyond this many waiting notes only the picture is shortened. Totals never come from here. */
const MAX_WAITING = 90;
const MAX_RESTING = 150;
/** With more notes than this in the air they are drawn flat, which costs a sixth as much. */
const MAX_BENT = 16;
const STRIPS = 7;
const REST_SECONDS = 2.6;
const GRAVITY = 1500;

export interface RainOptions {
  calm: boolean;
  /** Widest a falling note gets, in pixels. */
  maxNote?: number;
}

/** Throws and rains notes on a canvas. It draws what it is told and keeps no money totals. */
export class RainEngine {
  private readonly context: CanvasRenderingContext2D;
  private readonly pile = document.createElement("canvas");
  private readonly sprites = new Map<Denomination, HTMLCanvasElement>();
  private readonly labels = new Map<string, HTMLCanvasElement>();
  private readonly images = new Map<Denomination, HTMLImageElement>();
  private flying: Flying[] = [];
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
  private calm: boolean;
  private readonly maxNote: number;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    options: RainOptions,
  ) {
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser has no 2D canvas");
    this.context = context;
    this.calm = options.calm;
    this.maxNote = options.maxNote ?? 260;
  }

  async load(): Promise<void> {
    await Promise.all([
      document.fonts.load(`700 20px ${styleOf("--font-archivo")}`),
      ...denominations.map(async (denomination) => {
        const image = new Image();
        image.src = noteArt[denomination].small;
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
    this.noteWidth = Math.max(72, Math.min(this.maxNote, space * 0.24, height * 0.36));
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

  /** Carries a note on from the hand that let it go. */
  toss(toss: Toss): void {
    if (this.calm || this.flying.length >= MAX_FLYING) {
      this.drop({ denomination: toss.denomination, name: toss.name });
      return;
    }
    this.flying.push({
      ...toss,
      turn: toss.vx * 0.0022,
      target: this.widthOf(toss.denomination),
      age: 0,
      phase: Math.random() * Math.PI * 2,
      sway: 0,
      beat: 1.7 + Math.random() * 0.9,
      thrown: true,
    });
    this.wake();
  }

  clear(): void {
    this.flying = [];
    this.waiting = [];
    this.resting = [];
    this.redrawPile();
    this.wake();
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  private widthOf(denomination: Denomination): number {
    return this.noteWidth * relativeWidth(denomination) * (denomination === 100 ? 1.12 : 1);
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
    const idle = this.flying.length === 0 && this.waiting.length === 0;
    this.frame = idle ? 0 : requestAnimationFrame(this.tick);
  };

  /** Lets waiting notes in, faster when the queue is long. */
  private release(seconds: number): void {
    this.untilNext -= seconds;
    const limit = this.calm ? 10 : MAX_FLYING;
    while (this.untilNext <= 0 && this.waiting.length > 0 && this.flying.length < limit) {
      const next = this.waiting.shift();
      if (next) this.flying.push(this.launch(next));
      this.untilNext += this.waiting.length > 24 ? 0.03 : this.waiting.length > 6 ? 0.07 : 0.12;
    }
    if (this.untilNext < 0) this.untilNext = 0;
  }

  private launch(drop: Drop): Flying {
    const start = this.width * this.area.left + this.noteWidth * 0.7;
    const end = this.width * this.area.right - this.noteWidth * 0.7;
    const count = Math.max(1, Math.floor((end - start) / (this.noteWidth * 1.08)) + 1);
    if (this.laneTimes.length !== count) this.laneTimes = Array.from({ length: count }, () => -1);
    const oldest = Math.min(...this.laneTimes);
    const free = this.laneTimes.flatMap((time, lane) => (time <= oldest + 0.4 ? [lane] : []));
    const lane = free[Math.floor(Math.random() * free.length)] ?? 0;
    this.laneTimes[lane] = this.clock;
    const step = count > 1 ? (end - start) / (count - 1) : 0;
    const width = this.widthOf(drop.denomination);
    return {
      ...drop,
      x: Math.min(end, Math.max(start, start + (lane + (Math.random() - 0.5) * 0.8) * step)),
      y: this.calm
        ? this.height * (0.2 + Math.random() * (this.area.floor - 0.45))
        : -this.noteWidth * 0.4,
      vx: 0,
      vy: this.height * (0.26 + Math.random() * 0.08),
      angle: 0,
      turn: 0,
      width,
      target: width,
      age: 0,
      phase: Math.random() * Math.PI * 2,
      sway: this.noteWidth * (0.12 + Math.random() * 0.14),
      beat: 1.6 + Math.random() * 1.1,
      thrown: false,
    };
  }

  private move(seconds: number): void {
    const hurry = this.waiting.length > 24 ? 1.7 : this.waiting.length > 6 ? 1.3 : 1;
    const floor = this.height * this.area.floor - this.noteWidth * 0.16;
    const left = this.width * this.area.left + this.noteWidth * 0.5;
    const right = this.width * this.area.right - this.noteWidth * 0.5;
    const kept: Flying[] = [];
    for (const note of this.flying) {
      note.age += seconds;
      if (this.calm) {
        if (note.age < REST_SECONDS) kept.push(note);
        else this.rest(note);
        continue;
      }
      note.width += (note.target - note.width) * Math.min(1, seconds * 3.2);
      if (note.thrown) {
        this.rise(note, seconds, left, right);
        kept.push(note);
        continue;
      }
      note.y += note.vy * hurry * seconds;
      note.x += note.vx * seconds;
      note.vx *= 1 - Math.min(1, seconds * 1.4);
      note.angle *= 1 - Math.min(1, seconds * 1.8);
      note.sway += (this.noteWidth * 0.2 - note.sway) * Math.min(1, seconds * 1.5);
      if (note.y < floor) kept.push(note);
      else this.rest(note);
    }
    this.flying = kept;
  }

  /** Air drag and gravity slow a thrown note until it turns over and starts to flutter. */
  private rise(note: Flying, seconds: number, left: number, right: number): void {
    note.vy += GRAVITY * seconds;
    note.vx *= 1 - Math.min(1, seconds * 1.1);
    if (note.x < left) note.vx += (left - note.x) * 3.4 * seconds;
    if (note.x > right) note.vx -= (note.x - right) * 3.4 * seconds;
    note.x += note.vx * seconds;
    note.y = Math.max(-this.noteWidth, note.y + note.vy * seconds);
    note.angle += note.turn * seconds;
    const fall = this.height * 0.3;
    if (note.vy > fall * 0.5) {
      note.thrown = false;
      note.vy = fall;
      const inside = Math.min(right, Math.max(left, note.x));
      note.vx += (inside - note.x) * 1.4;
      note.angle = Math.atan2(Math.sin(note.angle), Math.cos(note.angle));
    }
  }

  /** Leaves a landed note on the floor of the hall. */
  private rest(note: Flying): void {
    const span = this.width * (this.area.right - this.area.left);
    const fill = Math.min(1, this.resting.length / MAX_RESTING);
    const along = (note.x - this.width * this.area.left) / span + (Math.random() - 0.5) * 0.09;
    const landed: Resting = {
      denomination: note.denomination,
      along: Math.min(0.94, Math.max(0.06, along)),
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
    const y = this.height * this.area.floor - this.noteWidth * (0.06 + 0.3 * note.height);
    context.setTransform(this.ratio, 0, 0, this.ratio, x * this.ratio, y * this.ratio);
    context.rotate(note.angle);
    context.scale(0.84, 0.84 * 0.62);
    const width = sprite.width / this.ratio;
    const height = sprite.height / this.ratio;
    context.shadowColor = "rgb(12 15 8 / 0.5)";
    context.shadowBlur = 9 * this.ratio;
    context.shadowOffsetY = 4 * this.ratio;
    context.drawImage(sprite, -width / 2, -height / 2, width, height);
    context.shadowColor = "transparent";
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
      const width = this.widthOf(denomination) * this.ratio;
      const sprite = document.createElement("canvas");
      sprite.width = Math.ceil(width);
      sprite.height = Math.ceil((width * art.height) / art.width);
      const context = sprite.getContext("2d");
      if (context) {
        context.imageSmoothingQuality = "high";
        context.drawImage(image, 0, 0, sprite.width, sprite.height);
      }
      this.sprites.set(denomination, sprite);
    }
    this.redrawPile();
  }

  /** Letters with dots and accents come from a second file, fetched the first time a name needs it. */
  private relabel(font: string, name: string) {
    document.fonts.load(font, name).then(
      () => this.labels.delete(name),
      () => console.warn("A name is shown in the browser's own font"),
    );
  }

  /** The guest's name on a strip of paper, so it reads over anything behind it. */
  private label(name: string): HTMLCanvasElement {
    const known = this.labels.get(name);
    if (known) return known;
    if (this.labels.size > 200) this.labels.clear();
    const size = Math.max(14, this.noteWidth * 0.13) * this.ratio;
    const made = document.createElement("canvas");
    const context = made.getContext("2d");
    if (context) {
      const font = `700 ${size}px ${styleOf("--font-archivo")}, ${styleOf("--font-archivo-accents")}, sans-serif`;
      if (!document.fonts.check(font, name)) this.relabel(font, name);
      context.font = font;
      made.width = Math.ceil(context.measureText(name).width + size * 0.9);
      made.height = Math.ceil(size * 1.5);
      context.fillStyle = "#1c2217";
      context.fillRect(0, 0, made.width, made.height);
      context.font = font;
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillStyle = "#f3efe3";
      context.fillText(name, made.width / 2, made.height * 0.54);
    }
    this.labels.set(name, made);
    return made;
  }

  private draw(): void {
    const { context, ratio } = this;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    context.drawImage(this.pile, 0, 0);
    const bend = !this.calm && this.flying.length <= MAX_BENT;
    for (const note of this.flying) {
      const sprite = this.sprites.get(note.denomination);
      if (!sprite) continue;
      const beat = note.age * note.beat + note.phase;
      const loose = this.calm || note.thrown ? 0 : 1;
      const x = (note.x + Math.sin(beat) * note.sway * loose) * ratio;
      const y = note.y * ratio;
      const flat = this.calm
        ? 1
        : note.thrown
          ? 0.78 + 0.22 * Math.cos(note.age * 9)
          : 0.44 + 0.56 * Math.abs(Math.cos(beat * 0.9 + note.phase));
      const fade = this.calm ? Math.min(1, note.age / 0.35, (REST_SECONDS - note.age) / 0.35) : 1;
      const width = note.width * ratio;
      const height = (width * sprite.height) / sprite.width;
      context.globalAlpha = Math.max(0, fade);
      context.setTransform(1, 0, 0, 1, x, y);
      context.rotate(note.angle + Math.cos(beat) * 0.26 * loose);
      if (bend && note.denomination !== 1) {
        this.drawBent(sprite, width, height * flat, beat * 1.6);
      } else {
        context.drawImage(sprite, -width / 2, (-height * flat) / 2, width, height * flat);
      }
      if (note.name && !note.thrown) {
        const label = this.label(note.name);
        context.setTransform(1, 0, 0, 1, x, y + height / 2 + label.height * 0.66);
        context.drawImage(label, -label.width / 2, -label.height / 2);
      }
    }
    context.globalAlpha = 1;
    context.setTransform(1, 0, 0, 1, 0, 0);
  }

  /** Draws the note in upright strips along a wave, so it bends like paper. */
  private drawBent(sprite: HTMLCanvasElement, width: number, height: number, beat: number): void {
    const from = sprite.width / STRIPS;
    const to = width / STRIPS;
    for (let i = 0; i < STRIPS; i++) {
      const lift = Math.sin(beat + i * 0.75) * width * 0.026;
      const slope = Math.cos(beat + i * 0.75) * 0.13;
      this.context.save();
      this.context.transform(1, slope, 0, 1, -width / 2 + i * to, lift - (slope * to) / 2);
      this.context.drawImage(
        sprite,
        i * from,
        0,
        from,
        sprite.height,
        -0.5,
        -height / 2,
        to + 1,
        height,
      );
      this.context.restore();
    }
  }
}
