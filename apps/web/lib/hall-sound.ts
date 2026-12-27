/**
 * Where the music may go round. The file has a little more of the same on both sides, because
 * browsers disagree about the silence an MP3 starts with.
 */
const LOOP = { start: 0.2, end: 34.28 };
/** Loud enough for a hall, with room left for the notes. */
const MUSIC = 0.8;
const FADE_SECONDS = 0.4;

/** An iPhone treats a page's sound as an effect, and its silent switch mutes those. */
function playLikeMusic() {
  if (!("audioSession" in navigator)) return;
  const session: unknown = navigator.audioSession;
  if (typeof session === "object" && session !== null) Reflect.set(session, "type", "playback");
}

/** The hall's sound: a wedding band on a loop, and a soft paper rustle for every note. */
export class HallSound {
  #context: AudioContext | null = null;
  #noise: AudioBuffer | null = null;
  #music: Promise<void> | null = null;
  #last = 0;

  constructor(private readonly file: string) {}

  /**
   * Browsers only allow sound after a tap, so this runs from the button. It's done when the music
   * is playing, and fails when it isn't.
   */
  async enable(): Promise<void> {
    playLikeMusic();
    this.#context ??= new AudioContext();
    const context = this.#context;
    // Asked for before anything is loaded, while the browser still knows about the tap.
    const resumed = context.resume();
    this.#noise ??= noiseFor(context);
    this.#music ??= this.#startMusic(context);
    try {
      await this.#music;
    } catch (error) {
      this.#music = null;
      throw error;
    }
    await resumed;
    if (context.state !== "running") throw new Error(`The sound is ${context.state}`);
  }

  async disable(): Promise<void> {
    await this.#context?.suspend();
  }

  /** For when the page goes away. */
  async close(): Promise<void> {
    const context = this.#context;
    this.#context = null;
    this.#noise = null;
    this.#music = null;
    await context?.close();
  }

  async #startMusic(context: AudioContext): Promise<void> {
    const reply = await fetch(this.file);
    if (!reply.ok) throw new Error(`The music answered ${reply.status}`);
    const source = context.createBufferSource();
    source.buffer = await context.decodeAudioData(await reply.arrayBuffer());
    source.loop = true;
    source.loopStart = LOOP.start;
    source.loopEnd = LOOP.end;
    const volume = context.createGain();
    volume.gain.setValueAtTime(0, context.currentTime);
    volume.gain.linearRampToValueAtTime(MUSIC, context.currentTime + FADE_SECONDS);
    source.connect(volume).connect(context.destination);
    source.start(0, LOOP.start);
  }

  /** The rustle of one note. It's filtered noise, so there is no file to load. */
  note(): void {
    const context = this.#context;
    if (!context || !this.#noise || context.state !== "running") return;
    if (context.currentTime - this.#last < 0.05) return;
    this.#last = context.currentTime;
    const source = context.createBufferSource();
    source.buffer = this.#noise;
    source.playbackRate.value = 0.7 + Math.random() * 0.5;
    const filter = context.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 3200 + Math.random() * 1800;
    const volume = context.createGain();
    const start = context.currentTime;
    volume.gain.setValueAtTime(0, start);
    volume.gain.linearRampToValueAtTime(0.2, start + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.26);
    source.connect(filter).connect(volume).connect(context.destination);
    source.start();
  }
}

function noiseFor(context: AudioContext): AudioBuffer {
  const noise = context.createBuffer(1, context.sampleRate * 0.3, context.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  return noise;
}
