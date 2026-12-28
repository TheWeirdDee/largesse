import { expect, type Page, test } from "@playwright/test";
import { openDemo, PHONE } from "./play";

/** Listens to what reaches the speakers. A label saying the sound is on proves nothing. */
const listen = (page: Page) =>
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
const loudness = (page: Page) =>
  page.evaluate(() => {
    const ear: unknown = Reflect.get(window, "ear");
    if (!(ear instanceof AnalyserNode) || ear.context.state !== "running") return 0;
    const samples = new Float32Array(ear.fftSize);
    ear.getFloatTimeDomainData(samples);
    return Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length);
  });

for (const [screen, options] of [
  ["a projector", { viewport: { width: 1920, height: 1080 } }],
  ["a phone", PHONE],
] as const) {
  test(`the hall plays music on ${screen} once somebody asks for it`, async ({ browser }) => {
    const context = await browser.newContext(options);
    const page = await context.newPage();
    const code = await openDemo(page);
    await listen(page);
    await page.goto(`/hall/${code}`);
    expect(await loudness(page)).toBe(0);
    await page.getByRole("button", { name: "Sound off" }).click();
    const button = page.getByRole("button", { name: "Sound on" });
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => loudness(page)).toBeGreaterThan(0.03);
    // Still there after a while, so it's music and not one short noise.
    await page.waitForTimeout(3000);
    await expect.poll(() => loudness(page)).toBeGreaterThan(0.03);

    await button.click();
    await expect(page.getByRole("button", { name: "Sound off" })).toBeVisible();
    await expect.poll(() => loudness(page)).toBe(0);
    await page.getByRole("button", { name: "Sound off" }).click();
    await expect.poll(() => loudness(page)).toBeGreaterThan(0.03);
    await context.close();
  });
}

test("the hall never says the sound is on when the music didn't load", async ({ page }) => {
  const code = await openDemo(page);
  await listen(page);
  await page.route("**/sound/*.mp3", (route) => route.abort());
  await page.goto(`/hall/${code}`);
  await page.getByRole("button", { name: "Sound off" }).click();
  const again = page.getByRole("button", { name: "No sound. Tap to try again" });
  await expect(again).toHaveAttribute("aria-pressed", "false");
  expect(await loudness(page)).toBe(0);
  await page.unroute("**/sound/*.mp3");
  await again.click();
  await expect(page.getByRole("button", { name: "Sound on" })).toBeVisible();
  await expect.poll(() => loudness(page)).toBeGreaterThan(0.03);
});

test("the volume can be turned down, and silence isn't called sound", async ({ page }) => {
  const code = await openDemo(page);
  await listen(page);
  // A phone call or another app can take the sound away. The test does it by hand.
  await page.addInitScript(() => {
    const Original = window.AudioContext;
    window.AudioContext = class extends Original {
      constructor(options?: AudioContextOptions) {
        super(options);
        Reflect.set(window, "speaker", this);
      }
    };
  });
  await page.goto(`/hall/${code}`);
  const volume = page.getByRole("slider", { name: "Volume" });
  await expect(volume).toHaveCount(0);
  await page.getByRole("button", { name: "Sound off" }).click();
  await expect.poll(() => loudness(page)).toBeGreaterThan(0.03);
  await volume.fill("0");
  await expect.poll(() => loudness(page)).toBeLessThan(0.001);
  await volume.press("End");
  await expect.poll(() => loudness(page)).toBeGreaterThan(0.03);

  await page.evaluate(() => (Reflect.get(window, "speaker") as AudioContext).suspend());
  const again = page.getByRole("button", { name: "No sound. Tap to try again" });
  await expect(again).toBeVisible();
  await expect(volume).toHaveCount(0);
  await again.click();
  await expect(page.getByRole("button", { name: "Sound on" })).toBeVisible();
  await expect.poll(() => loudness(page)).toBeGreaterThan(0.03);
});

test("full screen is offered only where a page can have it", async ({ browser }) => {
  const laptop = await browser.newPage();
  const code = await openDemo(laptop);
  await laptop.goto(`/hall/${code}`);
  await laptop.getByRole("button", { name: "Full screen" }).click();
  await laptop.getByRole("button", { name: "Leave full screen" }).click();
  await expect(laptop.getByRole("button", { name: "Full screen", exact: true })).toBeVisible();
  await laptop.close();

  const phone = await browser.newPage(PHONE);
  await phone.addInitScript(() =>
    Object.defineProperty(Document.prototype, "fullscreenEnabled", { get: () => undefined }),
  );
  await phone.goto(`/hall/${code}`);
  await expect(phone.getByRole("button", { name: "Sound off" })).toBeVisible();
  await expect(phone.getByRole("button", { name: "Full screen" })).toHaveCount(0);
  await phone.close();
});
