import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests/browser",
  workers: 2,
  timeout: 60_000,
  expect: { timeout: 15_000 }, // a deployed app may be far away
  use: { baseURL: process.env.TWIGGY_URL ?? "http://localhost:3000" },
  projects: [
    { name: "mobile", use: { ...devices["Pixel 7"] } },
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
  ],
});
