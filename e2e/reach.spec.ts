import { expect, test } from "@playwright/test";

import { expectAccessible, guard, openSearch } from "./helpers";

/** Reads the rows made by scripts/e2e-seed.ts. */
test.skip(Boolean(process.env.BASE_URL), "asserts on seeded content");

test("search finds news, models, papers and projects, and opens them", async ({ page }) => {
  const problems = guard(page);
  await page.goto("/");
  const input = await openSearch(page);
  const option = (text: string) => page.getByRole("option").filter({ hasText: text });
  for (const [query, title] of [
    ["quokka robots", "Quokka 7"], ["muse", "Muse Fixture 2"], ["cloth fold", "Fixture paper one"], ["acme retrieval", "acme/fixture-search"],
  ]) {
    await input.fill(query);
    await expect(option(title).first(), query).toBeVisible();
  }
  await input.fill("no such thing anywhere");
  await expect(page.getByText(/Nothing matches/)).toBeVisible();
  await input.fill("acme retrieval");
  await expectAccessible(page);
  await input.fill("fixture");
  await expectAccessible(page);
  const title = page.getByRole("option").filter({ hasText: "Writing" }).first().locator(".t");
  expect((await title.boundingBox())!.width, "title has room beside its label").toBeGreaterThan(80);
  for (let i = 0; i < 20; i += 1) await input.press("ArrowDown");
  await expect(page.getByRole("listbox", { name: "Search results" }).getByRole("option", { selected: true })).toBeInViewport({ ratio: 0.9 });
  await input.fill("acme retrieval");
  await option("acme/fixture-search").click();
  await expect(page).toHaveURL(/\/open-source\?all=1#project-\d+$/);
  await expect(page.locator("li:target")).toContainText("fixture-search");
  await expect(page.locator("li:target")).toBeInViewport();
  expect(problems).toEqual([]);
});

test("addresses of things that do not exist answer with a real 404", async ({ request }) => {
  for (const path of ["/news/nope-01234567", "/models/not-a-model", "/papers/2612.99999", "/rss/nope.xml", "/for/boss/opengraph-image"]) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
});

test("a missing page still tells the reader where to go", async ({ page }) => {
  await page.goto("/models/not-a-model");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation").first()).toBeVisible();
  await expectAccessible(page);
});

test("every kind of page names its own share image, and the image loads", async ({ page, request }) => {
  await page.goto("/news");
  const story = await page.getByRole("link", { name: /Quokka 7/ }).first().getAttribute("href");
  const seen = new Set<string>();
  for (const path of [story!, "/models/gpt-fixture-9", "/papers/2612.00001", "/papers/2612.00002", "/for/engineer"]) {
    await page.goto(path);
    const image = await page.locator('meta[property="og:image"]').getAttribute("content");
    const { pathname, search } = new URL(image!);
    expect(pathname, path).toContain(path);
    seen.add(pathname);
    const response = await request.get(pathname + search);
    expect([response.status(), response.headers()["content-type"]], path).toEqual([200, "image/png"]);
  }
  expect(seen.size).toBe(5);
});

test("pages point feed readers to a feed that works", async ({ page, request }) => {
  for (const [path, feed] of [["/news", "news"], ["/news?topic=agents", "agents"], ["/papers", "papers"], ["/for/manager", "manager"]]) {
    await page.goto(path);
    const hrefs = await page.locator('link[type="application/rss+xml"]').evaluateAll((links) => links.map((link) => new URL((link as HTMLLinkElement).href).pathname));
    expect(hrefs, path).toContain(`/rss/${feed}.xml`);
    const response = await request.get(`/rss/${feed}.xml`);
    expect(response.status(), feed).toBe(200);
    expect(await response.text()).toContain("<rss");
  }
});

test("odd searches neither break the dialog nor spill out of it", async ({ page }) => {
  const problems = guard(page);
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/");
  const field = await openSearch(page);
  const dialog = page.getByRole("dialog");
  for (const text of ["\u0c15\u0c43\u0c24\u0c4d\u0c30\u0c3f\u0c2e", "\u{1F916}\u{1F680}", "a".repeat(500), "([.*+?^$"]) {
    await field.fill(text);
    await expect(dialog).toContainText("Nothing matches");
    expect(await dialog.evaluate((element) => element.scrollWidth - element.clientWidth), text.slice(0, 9)).toBeLessThanOrEqual(0);
  }
  await field.fill("   ");
  await expect(dialog.getByRole("option").first()).toBeVisible();
  expect(problems).toEqual([]);
});
