/** How a note left the hand, in viewport pixels and pixels a second. */
export interface Release {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  width: number;
}

interface Sample {
  x: number;
  y: number;
  at: number;
}

const TAP_DISTANCE = 10;
const TAP_TIME = 400;
/** Speed a note needs to fly, in pixels a second. A slow drag can still be carried far enough. */
const FLICK_SPEED = 420;
const FLICK_DISTANCE = 22;
const CARRY_DISTANCE = 120;
const SAMPLE_WINDOW = 90;
const TOP_SPEED = 3400;
/** A tap or a key press has no speed of its own, so it gets a gentle throw. */
const TAP_SPEED = 1250;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

export interface FlickHandlers {
  canFlick: () => boolean;
  /** False when this tap shouldn't send the note. A throw always does. */
  canTap?: () => boolean;
  onFlick: (release: Release) => void;
}

const middle = (element: HTMLElement) => {
  const box = element.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
};

/** Speed over the last moments of the drag, so a pause before letting go counts as a stop. */
function speed(samples: Sample[], now: number): { vx: number; vy: number } {
  const recent = samples.filter((sample) => now - sample.at <= SAMPLE_WINDOW);
  const [first, last] = [recent[0], recent.at(-1)];
  if (!first || !last || last.at - first.at < 8) return { vx: 0, vy: 0 };
  const seconds = (last.at - first.at) / 1000;
  return {
    vx: clamp((last.x - first.x) / seconds, -TOP_SPEED, TOP_SPEED),
    vy: clamp((last.y - first.y) / seconds, -TOP_SPEED, TOP_SPEED),
  };
}

/** A throw for people who tap or use the keyboard. */
export function gentleThrow(note: HTMLElement): Release {
  const drift = (Math.random() - 0.5) * 260;
  return {
    ...middle(note),
    vx: drift,
    vy: -TAP_SPEED - Math.random() * 220,
    angle: 0,
    width: note.offsetWidth,
  };
}

/**
 * Lets a hand pick the note up, bend it, and throw it upwards. Anything short of a throw puts the
 * note back. One release is one flick, however long the drag was.
 */
export function attachFlick(
  target: HTMLElement,
  note: HTMLElement,
  handlers: FlickHandlers,
): () => void {
  let held: { id: number; start: Sample; grip: number; samples: Sample[] } | null = null;
  let angle = 0;

  const place = (dx: number, dy: number, vx: number, vy: number) => {
    const grip = held?.grip ?? 0;
    angle = clamp(grip * dy * -0.09 + vx * 0.006, -28, 28);
    const bend = clamp(vy * -0.012, -26, 26);
    note.style.transform = `perspective(700px) translate3d(${dx}px, ${dy}px, 40px) rotate(${angle}deg) rotateX(${bend}deg)`;
  };

  const settle = () => {
    const from = note.style.transform;
    note.style.transform = "";
    if (!from) return;
    note.animate(
      [
        { transform: from },
        { transform: "translate3d(0, 7px, 0) rotate(-1.2deg)", offset: 0.62 },
        { transform: "none" },
      ],
      { duration: 340, easing: "cubic-bezier(.2,.8,.3,1)" },
    );
  };

  const down = (event: PointerEvent) => {
    if (event.button !== 0 || held || !handlers.canFlick()) return;
    target.setPointerCapture(event.pointerId);
    const start = { x: event.clientX, y: event.clientY, at: event.timeStamp };
    const grip = (event.clientX - middle(note).x) / Math.max(1, note.offsetWidth);
    held = { id: event.pointerId, start, grip, samples: [start] };
    target.dataset.held = "true";
  };

  const move = (event: PointerEvent) => {
    if (!held || event.pointerId !== held.id) return;
    const sample = { x: event.clientX, y: event.clientY, at: event.timeStamp };
    held.samples.push(sample);
    if (held.samples.length > 24) held.samples.shift();
    const { vx, vy } = speed(held.samples, sample.at);
    place(sample.x - held.start.x, sample.y - held.start.y, vx, vy);
  };

  const finish = (event: PointerEvent, cancelled: boolean) => {
    if (!held || event.pointerId !== held.id) return;
    const { start, samples } = held;
    held = null;
    delete target.dataset.held;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    const { vx, vy } = speed(samples, event.timeStamp);
    const tap = Math.hypot(dx, dy) < TAP_DISTANCE && event.timeStamp - start.at < TAP_TIME;
    const thrown = (vy < -FLICK_SPEED && dy < -FLICK_DISTANCE) || dy < -CARRY_DISTANCE;
    const meant = thrown || (tap && (handlers.canTap?.() ?? true));
    if (cancelled || !handlers.canFlick() || !meant) {
      settle();
      return;
    }
    const release = tap
      ? gentleThrow(note)
      : { ...middle(note), vx, vy: Math.min(vy, -700), angle, width: note.offsetWidth };
    note.style.transform = "";
    handlers.onFlick({ ...release, angle: (release.angle * Math.PI) / 180 });
  };

  const up = (event: PointerEvent) => finish(event, false);
  const cancel = (event: PointerEvent) => finish(event, true);
  const noMenu = (event: Event) => event.preventDefault();

  target.addEventListener("pointerdown", down);
  target.addEventListener("pointermove", move);
  target.addEventListener("pointerup", up);
  target.addEventListener("pointercancel", cancel);
  target.addEventListener("contextmenu", noMenu);
  return () => {
    target.removeEventListener("pointerdown", down);
    target.removeEventListener("pointermove", move);
    target.removeEventListener("pointerup", up);
    target.removeEventListener("pointercancel", cancel);
    target.removeEventListener("contextmenu", noMenu);
  };
}

/** Flies a copy of the note off the top of the screen, for places without a hall to land in. */
export function flyAway(note: HTMLElement, release: Release): void {
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const copy = note.cloneNode(true) as HTMLElement;
  const box = note.getBoundingClientRect();
  Object.assign(copy.style, {
    position: "fixed",
    left: `${release.x - box.width / 2}px`,
    top: `${release.y - box.height / 2}px`,
    width: `${box.width}px`,
    margin: "0",
    zIndex: "60",
    pointerEvents: "none",
    transform: "none",
  });
  copy.removeAttribute("id");
  copy.setAttribute("aria-hidden", "true");
  document.body.append(copy);
  const climb = release.y + box.height;
  const seconds = clamp(climb / Math.abs(release.vy), 0.2, 0.6);
  const drift = clamp(release.vx * seconds, -260, 260);
  const start = (release.angle * 180) / Math.PI;
  const flight = copy.animate(
    calm
      ? [{ opacity: 1 }, { opacity: 0 }]
      : [
          { transform: `rotate(${start}deg)` },
          {
            transform: `translate3d(${drift}px, ${-climb}px, 0) rotate(${start + drift * 0.09}deg) scale(.84)`,
          },
        ],
    { duration: calm ? 180 : seconds * 1000, easing: "cubic-bezier(.25,.55,.5,1)" },
  );
  flight.onfinish = () => copy.remove();
  flight.oncancel = () => copy.remove();
}
