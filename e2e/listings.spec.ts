import { expect, test } from "@playwright/test";

import { expectAccessible, guard } from "./helpers";

/** Reads the papers and projects made by scripts/e2e-seed.ts. */
test.skip(Boolean(process.env.BASE_URL), "asserts on seeded papers and projects");

test("a reader opens a paper from the list and reaches the news about it", async ({ page }) => {
  const problems = guard(page);
  await page.goto("/papers");
  const list = page.getByRole("region", { name: "Most voted" });
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await page.getByRole("link", { name: "With code" }).click();
  await expect(page).toHaveURL(/code=1/);
  await expect(list.getByRole("listitem")).toHaveCount(1);

  await list.getByRole("link", { name: "Fixture paper one: robots that fold cloth", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Fixture paper one: robots that fold cloth");
  await expect(page.getByRole("region", { name: "In plain words" })).toContainText("AI-generated");
  const abstract = page.locator("blockquote");
  await expect(abstract).toBeHidden();
  await page.getByText("The authors’ abstract").click();
  await expect(abstract).toContainText("FoldNet, a policy trained");
  await expect(abstract).toBeVisible();

  await page.getByRole("region", { name: "In the news" }).getByRole("link", { name: /robots that fold cloth/ }).first().click();
  await expect(page).toHaveURL(/\/news\//);
  await page.getByRole("link", { name: "Read the paper in plain words" }).click();
  await expect(page).toHaveURL(/\/papers\/2612\.00001$/);
  expect(problems).toEqual([]);
});

test("projects show growth and can be filtered by use", async ({ page }) => {
  const problems = guard(page);
  await page.goto("/open-source");
  await expect(page.getByText("+640 in 7 days")).toBeVisible();
  await page.getByRole("link", { name: "Search your data" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Search your data (1)" })).toBeVisible();
  await expect(page.getByRole("link", { name: /fixture-search/ })).toHaveAttribute("href", "https://github.com/acme/fixture-search");
  await expect(page.getByRole("link", { name: /fixture-agents/ })).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("paper and project pages fit the screen and pass axe in both themes", async ({ page }) => {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    for (const url of ["/papers", "/papers/2612.00001", "/papers/2612.00002", "/open-source"]) {
      await page.goto(url);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), url).toBeLessThanOrEqual(0);
      await expectAccessible(page);
    }
  }
});

test("addresses that cannot be a paper get a real 404", async ({ request }) => {
  for (const path of ["/papers/1", "/papers/not-a-paper", "/papers/2612.00001/x"]) expect((await request.get(path)).status(), path).toBe(404);
});

test("this week and this month list different papers", async ({ page }) => {
  await page.goto("/papers");
  const older = page.getByRole("link", { name: "Fixture paper three: listed earlier this month" });
  await expect(older).toHaveCount(0);
  await page.getByRole("link", { name: "This month", exact: true }).click();
  await expect(older).toBeVisible();
  await expect(page).toHaveTitle(/^Popular AI papers this month, explained/);
  await page.getByRole("link", { name: "With code", exact: true }).click();
  await expect(older).toHaveCount(0);
  await expect(page).toHaveTitle(/^Popular AI papers this month with code/);
});

test("a very long project name stays on a 320px screen", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/open-source");
  await page.locator("main h3 a").first().evaluate((link) => (link.textContent = "a".repeat(140)));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});
