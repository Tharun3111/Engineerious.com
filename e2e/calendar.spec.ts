import { expect, test } from "@playwright/test";

import { expectAccessible, guard } from "./helpers";

/** Reads the stories made by scripts/e2e-seed.ts, which cover the last two days. */
test.skip(Boolean(process.env.BASE_URL), "asserts on seeded stories");

const overflow = () => document.documentElement.scrollWidth - window.innerWidth;

test("a reader opens a day, shares it, and moves between days", async ({ page }) => {
  const problems = guard(page);
  await page.goto("/calendar");
  await expect(page.locator("[data-feed-state=ok]")).toBeVisible();
  const days = page.getByRole("list", { name: "Days" }).getByRole("button");
  expect(await days.count()).toBeGreaterThanOrEqual(2);
  await expect(days.last()).toHaveAttribute("aria-pressed", "true");
  await days.first().click();
  await expect(days.first()).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(/\/calendar#\d{4}-\d{2}-\d{2}$/);
  const shared = page.url();
  await page.getByRole("button", { name: "Day after" }).click();
  await expect(days.first()).toHaveAttribute("aria-pressed", "false");

  await page.goto("about:blank");
  await page.goto(shared);
  await expect(days.first()).toHaveAttribute("aria-pressed", "true");
  await page.locator(".sheet").getByRole("link").first().click();
  await expect(page).toHaveURL(/\/news\/[a-z0-9-]+-[0-9a-f]{8}$/);
  expect(problems).toEqual([]);
});

test("the home page opens on the newest day, for the reader's role", async ({ page }) => {
  const problems = guard(page);
  await page.goto("/");
  await expect(page.getByText("For engineers, the one to know").first()).toBeVisible();
  await page.getByRole("group", { name: "Show the calendar for" }).getByRole("button", { name: "Tech lead" }).click();
  await expect(page.getByText("For tech leads, the one to know").first()).toBeVisible();
  await page.goto("/calendar");
  await expect(page.getByText("For tech leads, the one to know").first()).toBeVisible();
  expect(problems).toEqual([]);
});

test("a day marked as read stays marked", async ({ page }) => {
  const problems = guard(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Mark day as read" }).click();
  await expect(page.getByRole("button", { name: "Day marked as read" })).toHaveAttribute("aria-pressed", "true");
  await page.goto("/calendar");
  await expect(page.getByRole("list", { name: "Days" }).getByRole("button", { name: /marked as read$/ })).toHaveCount(1);
  expect(problems).toEqual([]);
});

test("today is the reader's own date, not the server's", async ({ browser }) => {
  // Fourteen hours ahead and eleven behind: at any moment one of them is on another date than UTC.
  for (const timezoneId of ["Pacific/Kiritimati", "Pacific/Pago_Pago"]) {
    const context = await browser.newContext({ timezoneId });
    const page = await context.newPage();
    await page.goto("/calendar");
    const own = await page.evaluate(() => new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }));
    const today = page.locator("[data-today]");
    // The last week shown can end before a reader far ahead reaches Sunday.
    if (await today.count()) await expect.poll(async () => (await today.getAttribute("aria-label")) ?? (await today.textContent())).toContain(own);
    await context.close();
  }
});

test("each calendar app gets a working feed", async ({ page, request }) => {
  await page.goto("/calendar");
  await page.getByRole("button", { name: "Fridays only" }).click();
  await expect(page.getByRole("link", { name: "Apple Calendar" })).toHaveAttribute("href", /^webcal:\/\/.*\/calendar\/feeds\/engineer-weekly\.ics$/);
  for (const role of ["engineer", "tech-lead", "manager", "curious"]) {
    for (const rhythm of ["daily", "weekly"]) {
      const response = await request.get(`/calendar/feeds/${role}-${rhythm}.ics`);
      expect([response.status(), response.headers()["content-type"]], role).toEqual([200, "text/calendar; charset=utf-8"]);
      const text = await response.text();
      expect(text).toMatch(/^BEGIN:VCALENDAR\r\n[^]*END:VCALENDAR\r\n$/);
      if (rhythm === "daily") expect(text).toContain("BEGIN:VEVENT");
    }
  }
});

test("only months that have happened have a page", async ({ page, request }) => {
  await page.goto("/calendar");
  await page.getByRole("navigation", { name: "Months" }).getByRole("link").click();
  await expect(page).toHaveURL(/\/calendar\/\d{4}-\d{2}$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("AI news in");
  for (const path of ["/calendar/2026-11", "/calendar/2099-01", "/calendar/nope", "/calendar/feeds/boss-daily.ics"]) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
});

test("the calendar fits the screen, passes axe in both themes, and keeps still when asked", async ({ page }) => {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    for (const path of ["/", "/calendar"]) {
      await page.goto(path);
      await expect(page.locator(".sheet").first()).toBeVisible();
      expect(await page.evaluate(overflow), path).toBeLessThanOrEqual(0);
      await expectAccessible(page);
    }
  }
});
