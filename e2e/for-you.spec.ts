import { expect, test } from "@playwright/test";

import { expectAccessible, guard } from "./helpers";

/** Reads the stories made by scripts/e2e-seed.ts. */
test.skip(Boolean(process.env.BASE_URL), "asserts on seeded stories");

test("a reader sets a role and a topic, and the home page follows without telling the server", async ({ page }) => {
  const problems = guard(page);
  const requests: string[] = [];
  page.on("request", (request) => requests.push(`${request.url()} ${request.postData() ?? ""}`));

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 2, name: "More top stories", exact: true })).toBeVisible();
  expect(requests.filter((request) => request.includes("/api/reader-feed"))).toEqual([]);

  await page.getByRole("button", { name: "Manager" }).click();
  const mine = page.getByRole("region", { name: "More stories for you" });
  await expect(mine.getByRole("status")).toHaveText("Ordered for managers.");
  expect(await mine.getByRole("article").count()).toBeGreaterThan(0);
  // Whoever is reading, a story is on the page once.
  const stories = await page.locator("main a[href^='/news/']").evaluateAll((links) => links.map((link) => link.getAttribute("href")));
  expect(new Set(stories).size).toBe(stories.length);

  await page.getByRole("link", { name: "Choose topics" }).click();
  await expect(page).toHaveURL("/you");
  await expect(page.getByRole("button", { name: "Manager" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Research" }).click();
  await page.goto("/");
  await expect(mine.getByRole("status")).toHaveText("Ordered for managers, with more on Research.");

  const sent = requests.filter((request) => !/_next|\.(?:js|css|woff2)/.test(request) && /manager|research/i.test(request.replace(/\/for\/[a-z-]+/g, "")));
  expect(sent.filter((request) => request.includes("/api/"))).toEqual([]);
  expect(problems).toEqual([]);
});

test("a saved story is kept on For you, and can be cleared", async ({ page }) => {
  const problems = guard(page);
  await page.goto("/news");
  await page.locator("[data-feed-state=ok] article a").first().click();
  await expect(page).toHaveURL(/\/news\/.+/);
  const title = await page.getByRole("heading", { level: 1 }).innerText();
  await page.getByRole("button", { name: "Save story" }).click();
  await expect(page.getByRole("button", { name: "Remove from saved" })).toBeVisible();

  await page.goto("/you");
  await page.reload();
  await page.getByRole("region", { name: "Saved stories" }).getByRole("link", { name: title }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
  await page.goto("/you");
  await page.getByRole("button", { name: "Delete saved stories" }).click();
  await page.getByRole("button", { name: "Yes, delete" }).click();
  await expect(page.getByText("Nothing saved yet")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("engineerious-reader"))).toBeNull();
  expect(problems).toEqual([]);
});

test("a reader's own notes come first on a story", async ({ page }) => {
  await page.goto("/for/engineer");
  await page.getByRole("button", { name: "Order my home page for engineers" }).click();
  await page.locator("article", { hasText: "Placeholder note for engineers" }).getByRole("link").first().click();
  await expect(page.getByRole("region", { name: "What it means" }).getByRole("term").first()).toHaveText("For engineers");
});

test("choices still work when the browser blocks storage", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", { get: () => { throw new DOMException("blocked", "SecurityError"); } });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Engineer", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "blocks storage" })).toBeVisible();
  await expect(page.getByRole("region", { name: "More stories for you" })).toBeVisible();
});

test("role and For you pages fit the screen and pass axe in both themes", async ({ page }) => {
  await page.goto("/you");
  await page.getByRole("button", { name: "Tech lead" }).click();
  await page.getByRole("button", { name: "Agents" }).click();
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    for (const url of ["/", "/you", "/for/tech-lead", "/for/curious"]) {
      await page.goto(url);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      if (url === "/") await expect(page.getByRole("region", { name: "More stories for you" })).toBeVisible();
      if (url === "/you") await expect(page.getByRole("button", { name: "Tech lead" })).toHaveAttribute("aria-pressed", "true");
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), url).toBeLessThanOrEqual(0);
      await expectAccessible(page);
    }
  }
});

test("only the four roles have a page", async ({ request }) => {
  for (const role of ["engineer", "tech-lead", "manager", "curious"]) expect((await request.get(`/for/${role}`)).status(), role).toBe(200);
  for (const path of ["/for/boss", "/for/engineer/x"]) expect((await request.get(path)).status(), path).toBe(404);
});
