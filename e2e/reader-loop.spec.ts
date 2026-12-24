import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/**
 * F01–F04 from replica/recon.md: land, find a post in the archive, read it,
 * share or subscribe. Every screen fails on uncaught page errors, browser-side
 * console errors, 5xx responses, and WCAG A/AA violations.
 *
 * Local and CI runs use seeded fixtures (scripts/e2e-seed.ts), so nothing skips.
 * Against a deployed BASE_URL, steps that need articles skip when none are public.
 */
const deployed = Boolean(process.env.BASE_URL);

function guard(page: Page) {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
  page.on("console", (msg) => {
    // `next dev` forwards server logs (e.g. "database unreachable" on a machine
    // without Postgres) into the browser console tagged "Server". Those are the
    // feed-state contract's job, not a client bug.
    if (msg.type() === "error" && !/\bServer\b/.test(msg.text())) problems.push(`console: ${msg.text()}`);
  });
  page.on("response", (response) => {
    if (response.status() >= 500) problems.push(`${response.status()} ${response.url()}`);
  });
  return problems;
}

async function expectAccessible(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.length} node(s)`)).toEqual([]);
}

test("public reading pages have a main heading, load clean, and pass axe", async ({ page }) => {
  const problems = guard(page);
  for (const path of ["/", "/blog", "/daily", "/daily/2026-08-25", "/about", "/links", "/subscribe"].filter(
    (path) => !deployed || path !== "/daily/2026-08-25",
  )) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectAccessible(page);
  }
  expect(problems).toEqual([]);
});

test("archive search narrows the list and clears back", async ({ page }) => {
  await page.goto("/blog");
  const search = page.getByRole("searchbox", { name: "Search writing" });
  test.skip(deployed && (await search.count()) === 0, "no published writing yet");

  const status = page.getByRole("search", { name: "Search writing" }).locator("xpath=following-sibling::div[1]").getByRole("status");
  const total = (await status.textContent())!.match(/of (\d+)/)![1];

  await search.fill("zz-no-entry-matches-this-zz");
  await expect(status).toHaveText(`0 of ${total} ${total === "1" ? "entry" : "entries"}`);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(status).toContainText(`${total} of ${total}`);
});

test("a post has a working table of contents, onward links and share targets", async ({ page }) => {
  const problems = guard(page);
  await page.goto("/blog");
  const first = page.locator(".entry-table tbody a").first();
  test.skip(deployed && (await first.count()) === 0, "no published writing yet");

  await first.click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "← Writing" })).toHaveAttribute("href", "/blog");
  await expect(page.locator("article header").getByRole("link", { name: /Tharun/ })).toHaveAttribute("href", "/about");

  for (const name of [/Share on X/, /Share on LinkedIn/, /Share on Hacker News/, /Share on Reddit/]) {
    await expect(page.getByRole("link", { name })).toBeVisible();
  }

  const toc = page.getByRole("navigation", { name: "In this entry" });
  if (await toc.count()) {
    for (const href of await toc.getByRole("link").evaluateAll((as) => as.map((a) => a.getAttribute("href")!))) {
      await expect(page.locator(href)).toHaveCount(1);
    }
  }

  await expectAccessible(page);
  expect(problems).toEqual([]);
});

test("appearance switches to dark, survives reload, passes axe, and returns to system", async ({ page }) => {
  const problems = guard(page);
  await page.goto("/");
  const select = page.getByRole("combobox", { name: "Appearance" });
  await expect(select).toHaveValue("system");

  await select.selectOption("dark");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("combobox", { name: "Appearance" })).toHaveValue("dark");
  await expectAccessible(page);

  await page.goto("/blog");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expectAccessible(page);

  await page.getByRole("combobox", { name: "Appearance" }).selectOption("system");
  await expect(page.locator("html")).not.toHaveAttribute("data-theme");
  expect(problems).toEqual([]);
});

test("archive pages through long lists", async ({ page }) => {
  await page.goto("/blog");
  const pager = page.getByRole("navigation", { name: "Archive pages" });
  test.skip(deployed && (await pager.count()) === 0, "fewer than 21 published entries");

  await expect(pager).toContainText("Page 1 of");
  await pager.getByRole("button", { name: "Older →" }).click();
  await expect(pager).toContainText("Page 2 of");
  await expect(pager.getByRole("button", { name: "← Newer" })).toBeEnabled();
});
