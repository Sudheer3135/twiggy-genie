import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      { test: { name: "unit", include: ["tests/unit/**/*.test.ts"] } },
      // Talks to a running app over HTTP. TWIGGY_URL chooses local or deployed.
      { test: { name: "http", include: ["tests/http/**/*.test.ts"], testTimeout: 30_000 } },
      // Changes rows directly to create rare situations. Refuses to run on anything but localhost.
      { test: { name: "db", include: ["tests/db/**/*.test.ts"], testTimeout: 30_000, fileParallelism: false } },
    ],
  },
});
