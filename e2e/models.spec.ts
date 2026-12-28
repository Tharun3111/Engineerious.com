import { expect, test } from "@playwright/test";

import { expectAccessible, guard } from "./helpers";

/** Reads the models made by scripts/e2e-seed.ts. */
test.skip(Boolean(process.env.BASE_URL), "asserts on seeded models");

test("a reader narrows the list, compares two models and opens one", async ({ page }) => {
  const problems = guard(page);
  await page.goto("/models");
  const picks = page.getByRole("region", { name: "Good places to start" });
  await expect(picks.getByRole("listitem").first()).toContainText("GPT Fixture 9");
  await expect(picks).toContainText("Same league, lower price");

  await page.getByLabel("How will you run it?").selectOption({ label: "On my own machines (open models)" });
  await page.getByRole("button", { name: "Show models" }).click();
  // Choices nobody made are left out of the address.
  await expect(page).toHaveURL(/\/models\?open=1$/);
  await expect(page.getByLabel("How will you run it?")).toHaveValue("1");
  await expect(page.getByRole("form", { name: "Compare models" }).getByRole("heading")).toHaveText(["Gemma Fixture 3"]);

  await page.goto("/models");
  await page.getByLabel("Compare GPT Fixture 9").check();
  await page.getByLabel("Compare Gemma Fixture 3").check();
  await page.getByRole("button", { name: "Compare ticked models" }).click();
  await expect(page.getByRole("columnheader")).toHaveCount(2);
  await expect(page.getByRole("row", { name: /You can run it yourself/ })).toContainText("Yes, open");

  await page.getByRole("columnheader").first().getByRole("link").first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("GPT Fixture 9");
  await expect(page.getByRole("region", { name: "What changed" })).toContainText("Price cut");
  expect(problems).toEqual([]);
});

test("model pages fit the screen and pass axe in both themes", async ({ page }) => {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    for (const url of ["/models", "/models/gpt-fixture-9", "/models/compare?m=gpt-fixture-9&m=muse-fixture-2&m=gemma-fixture-3", "/models/compare"]) {
      await page.goto(url);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), url).toBeLessThanOrEqual(0);
      await expectAccessible(page);
    }
  }
});

test("the comparison can be scrolled from the keyboard", async ({ page }) => {
  await page.goto("/models/compare?m=gpt-fixture-9&m=muse-fixture-2&m=gemma-fixture-3");
  const region = page.getByRole("region", { name: "Comparison" });
  await region.focus();
  await expect(region).toBeFocused();
});
