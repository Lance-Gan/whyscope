import { defineConfig } from "@playwright/test";
import { fileURLToPath } from "node:url";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 2,
  retries: 0,
  timeout: 30_000,
  expect: { timeout: 5_000 },
  forbidOnly: Boolean(process.env["CI"]),
  reporter: [["list"]],
  use: {
    browserName: "chromium",
    headless: true,
    baseURL: "http://127.0.0.1:5173",
    viewport: { width: 1440, height: 1000 },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: [
    { command: "npm run demo", url: "http://127.0.0.1:5174/health", reuseExistingServer: false, gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 }, timeout: 20_000 },
    { command: "npm run dev", env: { WHYSCOPE_DATA_DIR: fileURLToPath(new URL(`./.cache/e2e-data-${process.pid}/`, import.meta.url)) }, url: "http://127.0.0.1:5173", reuseExistingServer: false, gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 }, timeout: 20_000 },
  ],
});
