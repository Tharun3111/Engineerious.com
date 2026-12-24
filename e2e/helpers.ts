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
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.length} node(s)`)).toEqual([]);
}
