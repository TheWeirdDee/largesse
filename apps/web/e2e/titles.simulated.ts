import { randomBytes } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import { look } from "./look";

/** Names hosts really type, and the longest the form takes: 40 letters, and 30 for the celebrant. */
const PARTIES = [
  ["Largesse QA test", "Oluwadamilola Adebayo-Ogunlesi"],
  ["Mama turns 60", "Bisi Adeyemi"],
  ["Chukwuemeka weds Oluwadamilola", "Chukwuemeka and Oluwadamilola"],
  ["Temitope & Chidinma: the reception", "Temitope and Chidinma"],
  ["Oluwafunmilayomide Adekunle-Ogundipe 70th", "Iya Oluwafunmilayomide"],
  ["Ṣọlá àti Olúwaṣẹ́gun", "Ṣọlá Ọládiípọ̀"],
  ["Wahala".repeat(6), "Mazi"],
  ["60", "B"],
].map(([name = "", celebrant = ""]) => [name.slice(0, 40), celebrant] as const);

const SCREENS = [
  ["phone", 320, 640],
  ["large phone", 430, 932],
  ["phone on its side", 667, 375],
  ["large phone on its side", 932, 430],
  ["tablet", 768, 1024],
  ["tablet on its side", 1024, 768],
  ["laptop", 1366, 768],
  ["desktop", 1440, 900],
  ["wide desktop", 2560, 1080],
  ["projector", 1920, 1080],
  ["old projector", 1024, 768],
  ["screen on its end", 1080, 1920],
] as const;

async function party([name, celebrantName]: readonly [string, string]): Promise<string> {
  const celebrantAddress = await (await fetch("http://127.0.0.1:8788/")).text();
  const token = randomBytes(32).toString("hex");
  const details = { name, celebrantName, celebrantAddress, hostName: "Kemi", date: null, token };
  const response = await fetch("http://localhost:8787/parties", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(details),
  });
  if (!response.ok) throw new Error(await response.text());
  return (await response.json()).code;
}

/**
 * Looks inside the poster, because its box hides whatever sticks out and the page never gets wider.
 * Every line has to be inside the box, and the box has to keep clear of what is around it.
 */
async function checkPoster(page: Page, name: string, frame: string, around: string[]) {
  await page.evaluate(() => document.fonts.ready);
  return page.evaluate(
    ({ name, frame, around }) => {
      const problems: string[] = [];
      const outer = document.querySelector(frame)?.getBoundingClientRect();
      const title = document.querySelector(`${frame} h1.poster`);
      if (!outer || !title) return ["There is no title"];
      const spans = [...title.querySelectorAll("span")];
      const lines = spans.map((span) => span.textContent?.trim() ?? "");
      if (lines.join(" ") !== name) problems.push(`It reads ${lines.join(" / ")}`);
      const box = title.getBoundingClientRect();
      const inked = spans.map((span) => {
        const range = document.createRange();
        range.selectNodeContents(span);
        return range.getBoundingClientRect();
      });
      const right = Math.max(...inked.map((rect) => rect.right));
      const slack = 1.5;
      if (box.left < outer.left - slack || right > outer.right + slack) {
        problems.push(`It is ${Math.round(right - outer.right)}px too wide`);
      }
      if (box.top < outer.top - slack || box.bottom > outer.bottom + slack) {
        problems.push("It is cut off at the top or the bottom");
      }
      if (Number.parseFloat(getComputedStyle(title).fontSize) < 15)
        problems.push("It is too small");
      for (const selector of around) {
        const other = document.querySelector(selector);
        if (!other) {
          problems.push(`${selector} is missing`);
          continue;
        }
        const range = document.createRange();
        range.selectNodeContents(other);
        const near = range.getBoundingClientRect();
        if (near.right > outer.right + slack || near.left < outer.left - slack) {
          problems.push(`${selector} sticks out`);
        }
        const apart =
          near.bottom <= box.top + slack ||
          near.top >= box.bottom - slack ||
          near.right <= box.left ||
          near.left >= right;
        if (!apart) problems.push(`${selector} lies over the title`);
      }
      return problems;
    },
    { name: name.trim().split(/\s+/).join(" "), frame, around },
  );
}

for (const [name, celebrant] of PARTIES) {
  test(`"${name}" fits every hall and every invitation`, async ({ page }) => {
    const code = await party([name, celebrant]);
    const problems: string[] = [];
    const note = (where: string, found: string[]) =>
      problems.push(...found.map((problem) => `${where}: ${problem}`));

    for (const [screen, width, height] of SCREENS) {
      await page.setViewportSize({ width, height });
      await page.goto(`/hall/${code}`);
      await expect(page.getByText(`Celebrating ${celebrant}`)).toBeVisible();
      const hall = '[class*="stage"]';
      const [whom, band] = ['[class*="whom"]', '[class*="band"]'];
      note(`${screen} hall`, await checkPoster(page, name, hall, [whom, band]));

      await page.goto(`/p/${code}`);
      const join = page.getByRole("button", { name: "Join the party" });
      await expect(join).toBeInViewport({ ratio: 1 });
      note(
        `${screen} invitation`,
        await checkPoster(page, name, '[class*="invitation"][class*="ground"]', [
          '[class*="join"]',
        ]),
      );
      if (width >= 1024) {
        note(`${screen} split view`, await checkPoster(page, name, hall, [whom, band]));
      }
    }
    expect(problems).toEqual([]);

    const slug = name.replace(/\W+/g, "-").slice(0, 18);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/p/${code}`);
    await look(page, `title-split-${slug}`);
    await page.setViewportSize({ width: 390, height: 780 });
    await page.goto(`/p/${code}`);
    await look(page, `title-phone-${slug}`);
  });
}
