import type { Page } from "@playwright/test";

/** Listens to what reaches the speakers. A label saying the sound is on proves nothing. */
export const listen = (page: Page) =>
  page.addInitScript(() => {
    const connect = AudioNode.prototype.connect as (this: AudioNode, to: AudioNode) => AudioNode;
    const ears = new WeakMap<BaseAudioContext, AnalyserNode>();
    AudioNode.prototype.connect = function (this: AudioNode, to: AudioNode) {
      if (to instanceof AudioDestinationNode) {
        const ear = ears.get(this.context) ?? this.context.createAnalyser();
        ears.set(this.context, ear);
        Reflect.set(window, "ear", ear);
        connect.call(this, ear);
      }
      return connect.call(this, to);
    } as typeof AudioNode.prototype.connect;
  });

/** How loud the page is right now, from 0 to 1. */
export const loudness = (page: Page) =>
  page.evaluate(() => {
    const ear: unknown = Reflect.get(window, "ear");
    if (!(ear instanceof AnalyserNode) || ear.context.state !== "running") return 0;
    const samples = new Float32Array(ear.fftSize);
    ear.getFloatTimeDomainData(samples);
    return Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length);
  });
