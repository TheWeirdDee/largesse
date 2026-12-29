import { expect, test } from "@playwright/test";
import { listen, loudness } from "./ears";
import { openDemo, PHONE } from "./play";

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

/** Two seconds of one loud tone, as a WAV file. Nothing of ours is nearly as loud. */
function tone(): Buffer {
  const rate = 8000;
  const samples = 2 * rate;
  const file = Buffer.alloc(44 + samples * 2);
  file.write("RIFF", 0);
  file.writeUInt32LE(36 + samples * 2, 4);
  file.write("WAVEfmt ", 8);
  file.writeUInt32LE(16, 16);
  file.writeUInt16LE(1, 20);
  file.writeUInt16LE(1, 22);
  file.writeUInt32LE(rate, 24);
  file.writeUInt32LE(rate * 2, 28);
  file.writeUInt16LE(2, 32);
  file.writeUInt16LE(16, 34);
  file.write("data", 36);
  file.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) {
    file.writeInt16LE(Math.round(Math.sin((i * 2 * Math.PI * 440) / rate) * 30_000), 44 + i * 2);
  }
  return file;
}

test("the demo plays music from the first tap, until somebody stops it", async ({ page }) => {
  await listen(page);
  await page.goto("/app/demo");
  await page.getByRole("button", { name: "Open the demo party" }).click();
  await expect(page.getByRole("button", { name: "Sound on" })).toBeVisible();
  await expect(page.getByText("Spraying as")).toBeVisible();
  await expect.poll(() => loudness(page)).toBeGreaterThan(0.03);
  await page.getByRole("button", { name: "Sound on" }).click();
  await expect.poll(() => loudness(page)).toBe(0);
  // After a refresh nobody has tapped yet, so it's off and says so.
  await page.reload();
  await expect(page.getByRole("button", { name: "Sound off" })).toBeVisible();
  expect(await loudness(page)).toBe(0);
});

test("a host plays a song of their own in the hall, and it never leaves the device", async ({
  page,
}) => {
  const code = await openDemo(page);
  await listen(page);
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET") sent.push(request.url());
  });
  await page.goto(`/hall/${code}`);
  await expect(page.getByRole("button", { name: "Play your own song" })).toHaveCount(0);
  await page.getByRole("button", { name: "Sound off" }).click();
  await expect.poll(() => loudness(page)).toBeGreaterThan(0.03);
  const pick = async (name: string, buffer: Buffer) => {
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: /Play your own song|That file won't play/ }).click();
    await (await chooser).setFiles({ name, mimeType: "audio/wav", buffer });
  };
  await pick("letter.wav", Buffer.from("not a song"));
  await expect(
    page.getByRole("button", { name: "That file won't play. Try another" }),
  ).toBeVisible();
  await expect.poll(() => loudness(page)).toBeGreaterThan(0.03);

  await pick("ours.wav", tone());
  const back = page.getByRole("button", { name: "Back to our song" });
  await expect(back).toBeVisible();
  await expect.poll(() => loudness(page)).toBeGreaterThan(0.4);
  // It goes round, and it's still theirs after a pause.
  await page.waitForTimeout(2500);
  expect(await loudness(page)).toBeGreaterThan(0.4);
  await page.getByRole("button", { name: "Sound on" }).click();
  await page.getByRole("button", { name: "Sound off" }).click();
  await expect.poll(() => loudness(page)).toBeGreaterThan(0.4);

  await back.click();
  await expect(page.getByRole("button", { name: "Play your own song" })).toBeVisible();
  await expect.poll(() => loudness(page)).toBeLessThan(0.3);
  expect(sent).toEqual([]);
});
