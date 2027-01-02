import { expect, test } from "@playwright/test";

import { expectAccessible, guard } from "./helpers";

/** Reads the edition and explanation made by scripts/e2e-seed.ts. */
test.skip(Boolean(process.env.BASE_URL), "asserts on seeded text");

test("the daily edition opens each reader's notes and leads to the full story", async ({ page }) => {
  const problems = guard(page);
  await page.goto("/daily");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^AI news for /);
  await expect(page.getByText("AI-generated").first()).toBeVisible();
  const lead = page.locator("[data-feed-state=ok] li article").first();
  await expect(lead).toContainText("Why it matters: ");
  const leaders = lead.getByText("Placeholder note for leaders");
  await expect(leaders).toBeHidden();
  await lead.locator("summary").click();
  await expect(leaders).toBeVisible();
  await expectAccessible(page);

  await expect(page.getByRole("region", { name: "Earlier editions" }).getByRole("link").first()).toHaveAttribute("href", "/daily/2026-08-25");
  await lead.getByRole("link", { name: /See all 3 reports/ }).click();
  await expect(page).toHaveURL(/\/news\/[a-z0-9-]+-[0-9a-f]{8}$/);
  expect(problems).toEqual([]);
});

test("a brief AI wrote says so, and only a reviewed one is called approved", async ({ page }) => {
  await page.goto("/daily/2026-08-24");
  await expect(page.getByText("AI-generated", { exact: true })).toBeVisible();
  await expect(page.getByText("No person checked it first.")).toBeVisible();
  await expect(page.getByText(/Human approved|Editor’s take/)).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await expectAccessible(page);
  await page.goto("/daily/2026-08-25");
  await expect(page.getByText("Human approved")).toBeVisible();
  await expect(page.getByText("AI-generated", { exact: true })).toHaveCount(0);
});

test("a story explains itself with a label, sources, and a way to object", async ({ page }) => {
  const problems = guard(page);
  await page.goto("/news");
  await page.locator("[data-feed-state=ok] article").first().getByRole("link").click();
  const explained = page.getByRole("region", { name: "What it means" });
  await expect(explained).toContainText("AI-generated");
  await expect(explained.getByRole("list", { name: "Based on" }).getByRole("link")).toHaveCount(3);

  let sent: unknown;
  await page.route("/api/report", async (route) => {
    sent = route.request().postDataJSON();
    await route.fulfill({ json: { ok: true } });
  });
  await page.getByText("Report a problem").click();
  const submit = page.getByRole("button", { name: "Send report" });
  await submit.click();
  expect(sent, "the browser asks for a reason first").toBeUndefined();
  await page.getByLabel("Something here is wrong").check();
  await page.getByRole("textbox", { name: /Details/ }).fill("The year is wrong.");
  await expectAccessible(page);
  await submit.click();
  await expect(page.getByText("Report sent.")).toBeVisible();
  expect(sent).toMatchObject({ reason: "wrong", note: "The year is wrong.", company: "" });
  expect(problems).toEqual([]);
});

test("edition pages fit the screen, pass axe in dark mode, and have a share image", async ({ page, request }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/daily");
  const image = await page.locator('meta[property="og:image"]').getAttribute("content");
  const path = new URL(image!).pathname;
  const response = await request.get(path);
  expect([response.status(), response.headers()["content-type"]]).toEqual([200, "image/png"]);
  for (const url of ["/daily", path.replace("/opengraph-image", ""), "/editorial-standards", "/corrections"]) {
    await page.goto(url);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), url).toBeLessThanOrEqual(0);
    await expectAccessible(page);
  }
});
