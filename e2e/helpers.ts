import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

/** Collects uncaught errors, console errors, and 5xx responses for the test to assert on. */
export function guard(page: Page) {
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

export async function expectAccessible(page: Page) {
  // A button measured halfway through a colour fade has a contrast no reader ever sees at rest.
  await page.evaluate(() => {
    for (const animation of document.getAnimations()) if (animation.effect?.getComputedTiming().endTime !== Infinity) animation.finish();
  });
  // After a click, the new page can show before its title is set.
  await expect(page).toHaveTitle(/\S/);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.length} node(s)`)).toEqual([]);
}

/** Opens search from the keyboard. A key pressed before the page has hydrated is lost, so press until it opens. */
export async function openSearch(page: Page) {
  const input = page.getByRole("combobox", { name: "Search Engineerious" });
  await expect(async () => {
    if (!(await input.isVisible())) await page.keyboard.press("Control+K");
    await expect(input).toBeVisible({ timeout: 500 });
  }).toPass();
  return input;
}
