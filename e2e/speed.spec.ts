import { expect, test } from "@playwright/test";

/** Only a production build is minified and split the way readers get it. */
test.skip(process.env.PLAYWRIGHT_PRODUCTION !== "true", "measures the production build");

const KB = 1024;
const BUDGET = { script: 200 * KB, style: 20 * KB, font: 70 * KB, document: 60 * KB };

test("main pages stay within the download budget", async ({ page }) => {
  const client = await page.context().newCDPSession(page);
  await client.send("Network.enable");
  await client.send("Network.setCacheDisabled", { cacheDisabled: true });
  const types = new Map<string, string>();
  let sizes: Record<string, number> = {};
  client.on("Network.responseReceived", ({ requestId, type }) => void types.set(requestId, type.toLowerCase()));
  client.on("Network.loadingFinished", ({ requestId, encodedDataLength }) => {
    const type = types.get(requestId);
    if (type) sizes[type === "stylesheet" ? "style" : type] = (sizes[type === "stylesheet" ? "style" : type] ?? 0) + encodedDataLength;
  });
  for (const path of ["/", "/news", "/calendar", "/models", "/models/cost", "/papers", "/open-source", "/for/engineer", "/you"]) {
    sizes = {};
    await page.goto(path, { waitUntil: "networkidle" });
    for (const [type, limit] of Object.entries(BUDGET)) expect(sizes[type] ?? 0, `${path} ${type}`).toBeLessThanOrEqual(limit);
    expect(sizes.script, `${path} was measured`).toBeGreaterThan(0);
  }
});
