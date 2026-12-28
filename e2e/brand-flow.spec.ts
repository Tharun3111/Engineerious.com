import { expect, test } from "@playwright/test";

import { openSearch } from "./helpers";

test("visitor-first public shell has a usable identity, primary navigation, and main heading", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Engineerious home" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Primary" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Understand AI before it changes your work");
  await expect(page.getByRole("link", { name: "Read the latest AI brief" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Personalise my feed" })).toBeVisible();

  await page.goto("/about");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tharun Chowdary Malepati");
});

test("shared pages carry the brand, not the author's name", async ({ request }) => {
  for (const path of ["/", "/news", "/calendar", "/calendar/feeds/engineer-daily.ics", "/daily", "/ai", "/blog", "/links", "/subscribe", "/projects", "/rss.xml"]) {
    const html = await (await request.get(path)).text();
    expect(html, path).not.toMatch(/tharun|chowdary|malepati/i);
  }
});

test("primary destinations are honest and linked", async ({ page, request }) => {
  for (const path of ["/daily", "/ai", "/projects", "/projects/engineerious"]) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
  }

  await page.goto("/daily");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  // An issue says who stands behind it. With no issue, the page stays out of search.
  if (await page.locator("[data-feed-state=empty], [data-feed-state=unavailable]").count()) {
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  } else {
    await expect(page.getByText(/^(Human approved|AI-generated)$|^Chosen automatically/).first()).toBeVisible();
  }

  await page.goto("/ai");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText("read by a person before it appears here")).toBeVisible();

  await page.goto("/projects/engineerious");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Engineerious");
  await expect(page.getByRole("heading", { name: "Engineering decisions" })).toBeVisible();
  await expect(page.getByText("In development").first()).toBeVisible();
});

test("no page scrolls sideways at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  for (const path of ["/", "/news", "/models", "/models/compare", "/models/cost", "/papers", "/open-source", "/calendar", "/daily", "/for/engineer", "/for/curious", "/you", "/blog", "/about"]) {
    await page.goto(path);
    const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(extra, path).toBeLessThanOrEqual(0);
  }
});

test("the header stays in reach, and switches between light and dark", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/about");
  await page.mouse.wheel(0, 1200);
  await expect(page.getByRole("link", { name: "Engineerious home" }).first()).toBeInViewport();
  await page.getByRole("button", { name: "Switch between light and dark" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("combobox", { name: "Appearance" })).toHaveValue("dark");
});

test("Writing is offered only when there is something to read", async ({ request }) => {
  const blog = await (await request.get("/blog")).text();
  const empty = /<meta[^>]+name="robots"[^>]+noindex/i.test(blog);
  expect((await (await request.get("/")).text()).includes('href="/blog"')).toBe(!empty);
  expect((await (await request.get("/sitemap.xml")).text()).includes("/blog<")).toBe(!empty);
});

test("the 320px shell uses an accessible menu without horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/");

  const overflow = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    page: document.documentElement.scrollWidth,
  }));
  expect(overflow.page).toBeLessThanOrEqual(overflow.viewport);

  const menuButton = page.getByRole("button", { name: "Open menu" });
  const searchButton = page.getByRole("button", { name: /Search/ });
  await expect(menuButton).toBeVisible();
  await expect(searchButton).toBeVisible();

  for (const control of [menuButton, searchButton]) {
    const box = await control.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
  }

  await menuButton.click();
  const mobileMenu = page.locator("#mobile-primary-menu");
  await expect(mobileMenu).toBeVisible();
  for (const label of ["News", "Daily brief", "Calendar", "Models", "Papers", "Open source", "For you", "Subscribe"]) {
    await expect(mobileMenu.getByRole("link", { name: label, exact: true })).toBeVisible();
  }

  await page.keyboard.press("Escape");
  await expect(mobileMenu).toBeHidden();
  await expect(page.getByRole("button", { name: "Open menu" })).toBeFocused();
});

test("unfinished research surfaces stay closed and non-indexable", async ({ request }) => {
  for (const path of ["/news/1", "/news/not-a-story", "/models/1", "/resources"]) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(404);
    expect(response.headers()["x-robots-tag"], path).toBe("noindex, nofollow");
  }

  const blog = await request.get("/blog");
  expect(blog.status()).toBe(200);
});

test("deferred research routes move together behind PUBLIC_RESEARCH_ENABLED", async ({
  page,
  request,
}) => {
  const endpoints = [
    ["/submit", "Suggest a link for review"],
    ["/pillars/eval-first", null],
  ] as const;

  const gateProbe = await request.get("/submit");
  const expectedStatus = gateProbe.status();
  expect([200, 404]).toContain(expectedStatus);

  for (const [path, heading] of endpoints) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(expectedStatus);

    if (expectedStatus === 404) {
      expect(response.headers()["x-robots-tag"], path).toBe("noindex, nofollow");
    } else {
      expect(response.headers()["x-robots-tag"], path).toBeUndefined();
      await page.goto(path);
      const pageHeading = page.getByRole("heading", { level: 1 });
      if (heading) await expect(pageHeading).toHaveText(heading);
      else await expect(pageHeading).toBeVisible();
    }
  }
});

test("sitemap never advertises closed or utility routes and follows Daily visibility", async ({ request }) => {
  const response = await request.get("/sitemap.xml");
  expect(response.status()).toBe(200);
  // Whole paths, not substrings: a headline may put "models" in a story address.
  const paths = [...(await response.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => new URL(url).pathname);

  for (const path of ["/news/1", "/models/compare", "/resources", "/submit"]) expect(paths, path).not.toContain(path);

  const daily = await request.get("/daily");
  const dailyHtml = await daily.text();
  const dailyIsNoindex = /<meta[^>]+name="robots"[^>]+noindex/i.test(dailyHtml);
  expect(paths.includes("/daily")).toBe(!dailyIsNoindex);

  const ai = await request.get("/ai");
  const aiHtml = await ai.text();
  const aiIsNoindex = /<meta[^>]+name="robots"[^>]+noindex/i.test(aiHtml);
  expect(paths.includes("/ai")).toBe(!aiIsNoindex);
  expect(paths).toContain("/projects/engineerious");
});

test("public search navigates across content kinds and restores keyboard focus", async ({ page }) => {
  await page.goto("/");
  const trigger = page.getByRole("button", { name: "Search Engineerious" });

  const input = await openSearch(page);
  await expect(input).toBeFocused();
  await input.fill("Engineerious");
  await expect(page.getByRole("option").filter({ hasText: "Project" })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/projects\/engineerious$/);

  await page.goto("/");
  await expect(await openSearch(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  expect(await page.evaluate(() => getComputedStyle(document.body).overflowY)).toBe("visible");
});

test("unknown topic slugs receive a literal non-indexable 404", async ({ request }) => {
  const response = await request.get("/topics/not-a-topic");
  expect(response.status()).toBe(404);
  expect(response.headers()["x-robots-tag"]).toBe("noindex, nofollow");
});

test("private or invalid Daily snapshots never resolve as public dates", async ({ request }) => {
  for (const path of ["/daily/not-a-date", "/daily/2026-02-30"]) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(404);
  }
});

test("privacy disclosure is public and linked from the site footer", async ({ page, request }) => {
  const response = await request.get("/privacy");
  expect(response.status()).toBe(200);

  await page.goto("/privacy");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Privacy, in plain language.");
  await expect(page.getByRole("heading", { name: "Page analytics" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
});

test("newsletter error is truthful and recoverable", async ({ page }) => {
  await page.route("**/api/subscribe", async (route) => {
    await route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ ok: false, error: "Newsletter is not connected yet." }),
    });
  });
  await page.goto("/subscribe");
  await page.getByLabel("Email address").fill("reader@example.com");
  await page.getByRole("button", { name: "Subscribe for updates" }).click();
  await expect(page.getByRole("status")).toHaveText("Newsletter is not connected yet.");
  await expect(page.getByRole("status")).toHaveAttribute("data-subscribe-status", "error");
});

test("newsletter prevents duplicate submits while the provider is slow", async ({ page }) => {
  let requests = 0;
  let markRequestStarted!: () => void;
  let releaseResponse!: () => void;
  const requestStarted = new Promise<void>((resolve) => {
    markRequestStarted = resolve;
  });
  const responseGate = new Promise<void>((resolve) => {
    releaseResponse = resolve;
  });

  await page.route("**/api/subscribe", async (route) => {
    requests += 1;
    markRequestStarted();
    await responseGate;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true }),
    });
  });

  await page.goto("/subscribe");
  await page.getByLabel("Email address").fill("reader@example.com");
  const submit = page.getByRole("button", { name: "Subscribe for updates" });
  await submit.click();
  await requestStarted;
  await expect(page.getByRole("button", { name: "Subscribing…" })).toBeDisabled();
  releaseResponse();
  await expect(page.getByRole("status")).toHaveText(
    "Thanks. Your signup request has been received.",
  );
  await expect(page.getByLabel("Email address")).toHaveValue("");
  expect(requests).toBe(1);
});
