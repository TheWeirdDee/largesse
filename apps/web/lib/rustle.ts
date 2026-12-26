/** A soft paper rustle made from filtered noise, so there is no sound file to load. */
export class Rustle {
  private context: AudioContext | null = null;
  private noise: AudioBuffer | null = null;
  private last = 0;

  /** Browsers only allow sound after a tap, so this runs from the toggle. */
  async enable(): Promise<void> {
    if (!this.context) {
      const context = new AudioContext();
      const noise = context.createBuffer(1, context.sampleRate * 0.3, context.sampleRate);
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
      this.context = context;
      this.noise = noise;
    }
    await this.context.resume();
  }

  async disable(): Promise<void> {
    await this.context?.suspend();
  }

  play(): void {
    const { context, noise } = this;
    if (!context || !noise || context.state !== "running") return;
    if (context.currentTime - this.last < 0.05) return;
    this.last = context.currentTime;
    const source = context.createBufferSource();
    source.buffer = noise;
    source.playbackRate.value = 0.7 + Math.random() * 0.5;
    const filter = context.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 3200 + Math.random() * 1800;
    const volume = context.createGain();
    const start = context.currentTime;
    volume.gain.setValueAtTime(0, start);
    volume.gain.linearRampToValueAtTime(0.09, start + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.26);
    source.connect(filter).connect(volume).connect(context.destination);
    source.start();
  }
}
