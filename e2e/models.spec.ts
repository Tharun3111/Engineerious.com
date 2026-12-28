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
    for (const url of ["/models", "/models/gpt-fixture-9", "/models/compare?m=gpt-fixture-9&m=muse-fixture-2&m=gemma-fixture-3", "/models/compare", "/models/cost"]) {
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

test("a reader works out a bill, and nothing they type is sent", async ({ page }) => {
  const problems = guard(page);
  await page.goto("/models/gpt-fixture-9");
  await page.getByRole("link", { name: "Work out your monthly cost" }).click();
  await expect(page).toHaveURL(/\/models\/cost#gpt-fixture-9$/);
  await expect(page.getByLabel("Model", { exact: true })).toHaveValue("gpt-fixture-9");

  const sent: string[] = [];
  page.on("request", (request) => sent.push(`${request.url()} ${request.postData() ?? ""}`));
  // 777 requests of 1,000 tokens in, half of them cached, and 100 out: $2, $0.20 and $10 per million.
  for (const [label, value] of [["Requests a day", "777"], ["Input tokens in each request", "1,000"], ["Output tokens in each answer", "100"], ["Input already cached (%)", "50"], ["Days of use a month", "30"]]) {
    await page.getByLabel(label).fill(value);
  }
  const bill = page.getByRole("region", { name: "Your cost" });
  await expect(bill.getByRole("status")).toContainText("$48.95");
  await expect(bill).toContainText("Caching takes $20.98 a month off this bill.");

  const cheaper = page.getByRole("region", { name: "Cheaper models for the same work" });
  await cheaper.getByRole("button", { name: /Muse Fixture 2/ }).click();
  await expect(bill.getByRole("status")).toContainText("a month on Muse Fixture 2");
  await page.getByLabel("Requests a day").fill("lots");
  await expect(bill).toContainText("Correct the marked number");
  expect(sent.filter((request) => request.includes("777"))).toEqual([]);
  expect(problems).toEqual([]);
});

test("a comparison leads with what the reader chose, and Back returns to that list", async ({ page }) => {
  await page.goto("/models?task=coding");
  await page.getByLabel("Compare GPT Fixture 9").check();
  await page.getByLabel("Compare Muse Fixture 2").check();
  await page.getByRole("button", { name: "Compare ticked models" }).click();
  await expect(page).toHaveURL(/\/models\/compare\?task=coding&/);
  await expect(page.getByRole("row").nth(1)).toContainText("Rating: codingWhat you chose");
  await page.goBack();
  await expect(page).toHaveURL(/\/models\?task=coding$/);
});
