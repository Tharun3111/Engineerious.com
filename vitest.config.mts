import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  // Tests assert markup, not styles. Next's PostCSS config is not Vite-compatible.
  css: { postcss: { plugins: [] } },
  test: {
    environment: "node",
    include: ["tests/**/*.test.{ts,tsx}"],
    coverage: {
      provider: "v8",
      // The whole codebase. Only tool settings (*.config.*) are left out.
      include: ["{app,components,db,lib,scripts}/**/*.{ts,tsx,mjs}", "proxy.ts"],
      reporter: ["text", "json-summary"],
      thresholds: {
        statements: 100,
        branches: 100,
        functions: 100,
        lines: 100,
      },
    },
  },
});
