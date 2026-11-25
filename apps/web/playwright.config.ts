import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 45_000,
  fullyParallel: false,
  use: {
    baseURL: process.env.E2E_WEB_URL ?? "http://localhost:3000",
    headless: true,
    trace: "retain-on-failure",
  },
});
