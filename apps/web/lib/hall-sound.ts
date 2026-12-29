/**
 * Where the music may go round. The file has a little more of the same on both sides, because
 * browsers disagree about the silence an MP3 starts with.
 */
const LOOP = { start: 0.2, end: 37.123 };
/**
 * Where in the loop the music is at this moment, for everybody. Guests in different cities hear the
 * same bar, as closely as the clocks of their devices agree.
 */
export const placeInLoop = (now: number): number =>
  LOOP.start + ((now / 1000) % (LOOP.end - LOOP.start));
/** Where the volume starts. Loud enough for a hall, with room left to go up. */
export const FIRST_VOLUME = 0.8;
const FADE_SECONDS = 0.4;
/** Short enough to feel immediate, long enough not to click. */
const TURN_SECONDS = 0.03;
/** One note, next to the music. */
const RUSTLE = 0.25;

/** An iPhone treats a page's sound as an effect, and its silent switch mutes those. */
function playLikeMusic() {
  if (!("audioSession" in navigator)) return;
  const session: unknown = navigator.audioSession;
  if (typeof session === "object" && session !== null) Reflect.set(session, "type", "playback");
}

/** The hall's sound: a love song on a loop, and a soft paper rustle for every note. */
export class HallSound {
  #context: AudioContext | null = null;
  #noise: AudioBuffer | null = null;
  #music: Promise<AudioBuffer> | null = null;
  /** A song from somebody's own device. It never leaves the page. */
  #own: AudioBuffer | null = null;
  #playing: AudioBufferSourceNode | null = null;
  /** Everything goes through here, so one control turns all of it down. */
  #output: GainNode | null = null;
  #volume = FIRST_VOLUME;
  #wanted = false;
  #last = 0;

  /** `onChange` hears when the device itself stops the sound, or gives it back, as a call does. */
  constructor(
    private readonly file: string,
    private readonly onChange: (isPlaying: boolean) => void,
  ) {}

  /**
   * Browsers only allow sound after a tap, so this runs from the button. It's done when the music
   * is playing, and fails when it isn't.
   */
  async enable(): Promise<void> {
    playLikeMusic();
    this.#context ??= this.#open();
    const context = this.#context;
    // Asked for before anything is loaded, while the browser still knows about the tap.
    const resumed = context.resume();
    this.#noise ??= noiseFor(context);
    const music = this.#own ?? (await this.#ours(context));
    await resumed;
    if (context.state !== "running") throw new Error(`The sound is ${context.state}`);
    this.#play(context, music);
    this.#wanted = true;
  }

  /** Plays somebody's own song from its beginning, or ours again. Fails when it isn't a song. */
  async choose(song: Blob | null): Promise<void> {
    const context = this.#context;
    if (!context) throw new Error("The sound hasn't been turned on");
    const own = song && (await context.decodeAudioData(await song.arrayBuffer()));
    const music = own ?? (await this.#ours(context));
    if (this.#context !== context) return;
    this.#own = own;
    this.#play(context, music);
  }

  async disable(): Promise<void> {
    this.#wanted = false;
    await this.#context?.suspend();
  }

  /** From 0 to 1, for the music and the notes together. */
  setVolume(volume: number): void {
    this.#volume = volume;
    const context = this.#context;
    if (context) this.#output?.gain.setTargetAtTime(volume, context.currentTime, TURN_SECONDS);
  }

  #open(): AudioContext {
    const context = new AudioContext();
    context.addEventListener("statechange", () => {
      if (this.#wanted) this.onChange(context.state === "running");
    });
    this.#output = context.createGain();
    this.#output.gain.value = this.#volume;
    this.#output.connect(context.destination);
    return context;
  }

  /** For when the page goes away. */
  async close(): Promise<void> {
    const context = this.#context;
    this.#wanted = false;
    this.#context = null;
    this.#output = null;
    this.#noise = null;
    this.#music = null;
    this.#own = null;
    this.#playing = null;
    await context?.close();
  }

  /** The song that comes with the page. A failed download is tried again the next time. */
  async #ours(context: AudioContext): Promise<AudioBuffer> {
    this.#music ??= this.#load(context);
    try {
      return await this.#music;
    } catch (error) {
      this.#music = null;
      throw error;
    }
  }

  async #load(context: AudioContext): Promise<AudioBuffer> {
    const reply = await fetch(this.file);
    if (!reply.ok) throw new Error(`The music answered ${reply.status}`);
    return context.decodeAudioData(await reply.arrayBuffer());
  }

  /** Every start joins our song where it is now, because it stood still while it was off. */
  #play(context: AudioContext, music: AudioBuffer) {
    this.#playing?.stop();
    const source = context.createBufferSource();
    source.buffer = music;
    source.loop = true;
    const isOwn = music === this.#own;
    if (!isOwn) {
      source.loopStart = LOOP.start;
      source.loopEnd = LOOP.end;
    }
    const fade = context.createGain();
    fade.gain.setValueAtTime(0, context.currentTime);
    fade.gain.linearRampToValueAtTime(1, context.currentTime + FADE_SECONDS);
    source.connect(fade).connect(this.#output ?? context.destination);
    source.start(0, isOwn ? 0 : placeInLoop(Date.now()));
    this.#playing = source;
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
    volume.gain.linearRampToValueAtTime(RUSTLE, start + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.26);
    source
      .connect(filter)
      .connect(volume)
      .connect(this.#output ?? context.destination);
    source.start();
  }
}

function noiseFor(context: AudioContext): AudioBuffer {
  const noise = context.createBuffer(1, context.sampleRate * 0.3, context.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  return noise;
}
