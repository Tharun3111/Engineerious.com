import { defineConfig, devices } from "@playwright/test";

const testDatabase = process.env.TEST_DATABASE_URL;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  retries: process.env.CI ? 2 : 0,
  reporter: "list",
  use: {
    baseURL: process.env.BASE_URL ?? "http://127.0.0.1:3000",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["iPhone 13"], browserName: "chromium" } },
  ],
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command:
          process.env.PLAYWRIGHT_PRODUCTION === "true"
            ? "npm run start -- --hostname 127.0.0.1"
            : "npm run dev -- --hostname 127.0.0.1",
        url: "http://127.0.0.1:3000",
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
        // Seed it first: npm run test:e2e:seed
        env: testDatabase ? { DATABASE_URL: testDatabase } : {},
      },
});
