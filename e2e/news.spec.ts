import { expect, test } from "@playwright/test";

import { expectAccessible, guard } from "./helpers";

/** Local and CI runs read the seeded stories (scripts/e2e-seed.ts), so nothing skips there. */
const deployed = Boolean(process.env.BASE_URL);

test("a story groups its reports in order and opens every source", async ({ page }) => {
  test.skip(deployed, "asserts on seeded headlines");
  const problems = guard(page);
  await page.goto("/news");
  const lead = page.locator("[data-feed-state=ok] article").first();
  await expect(lead).toContainText("3 reports: Fixture Lab, Fixture Times and Fixture Wire");
  await lead.getByRole("link").click();

  await expect(page).toHaveURL(/\/news\/[a-z0-9-]+-[0-9a-f]{8}$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Quokka 7");
  const reports = page.getByRole("region", { name: "Who reported it, in order" }).getByRole("listitem");
  await expect(reports).toHaveCount(3);
  for (const [index, text] of ["Fixture Lab", "+2h", "+6h"].entries()) {
    await expect(reports.nth(index)).toContainText(text);
    await expect(reports.nth(index).getByRole("link").first()).toHaveAttribute("href", /^https:\/\/fixture-\w+\.example\//);
  }
  await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
  await expectAccessible(page);
  expect(problems).toEqual([]);
});

test("topic, sort, and page controls keep each other's choice", async ({ page }) => {
  test.skip(deployed, "asserts on seeded counts");
  await page.goto("/news");
  const cards = page.locator("[data-feed-state=ok] article");
  await expect(cards).toHaveCount(25);

  await page.getByRole("navigation", { name: "Sort" }).getByRole("link", { name: "Newest" }).click();
  await expect(page).toHaveURL("/news?sort=new");
  await expect(cards).toHaveCount(24);
  const first = await cards.getByRole("heading").allTextContents();
  await page.getByRole("link", { name: "More stories →" }).click();
  await expect(page).toHaveURL("/news?sort=new&page=2");
  await expect(cards).toHaveCount(5);
  const second = await cards.getByRole("heading").allTextContents();
  expect(new Set([...first, ...second]).size).toBe(29);

  await page.getByRole("navigation", { name: "Topics" }).getByRole("link", { name: "Models" }).click();
  await expect(page).toHaveURL("/news?topic=models&sort=new");
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText("Quokka 7");
});

test("odd addresses still give a usable page", async ({ page }) => {
  const problems = guard(page);
  for (const query of ["topic=nope", "page=0", "page=abc", "page=999", "sort=x", "topic=agents&topic=models"]) {
    const response = await page.goto(`/news?${query}`);
    expect(response?.status(), query).toBe(200);
    await expect(page.locator("[data-feed-state=ok], [data-feed-state=empty]").first(), query).toBeVisible();
  }
  expect(problems).toEqual([]);
});

test("news and story pages fit the screen and pass axe in dark mode", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/news");
  const story = page.locator("[data-feed-state=ok] article a").first();
  test.skip(deployed && (await story.count()) === 0, "no stories yet");
  for (const path of ["/", "/news", (await story.getAttribute("href"))!]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), path).toBeLessThanOrEqual(0);
    await expectAccessible(page);
  }
});
