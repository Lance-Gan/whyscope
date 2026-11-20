import { defineConfig } from "@playwright/test";
import { fileURLToPath } from "node:url";

// Isolated opt-in evaluation. The ordinary suite and production build never
// enable the experimental layout. Do not run beside a suite using demo 5174.
export default defineConfig({
  testDir: "./tests/evaluation",
  testMatch: "t16*.spec.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 45_000,
  expect: { timeout: 5_000 },
  forbidOnly: Boolean(process.env["CI"]),
  reporter: [["list"]],
  outputDir: "test-results/t16",
  use: {
    browserName: "chromium",
    headless: true,
    baseURL: "http://127.0.0.1:4192",
    viewport: { width: 1440, height: 1000 },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: [
    { command: "npm run demo", url: "http://127.0.0.1:5174/health", reuseExistingServer: false, gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 }, timeout: 20_000 },
    {
      command: "npm run dev --workspace @whyscope/web -- --port 4192",
      env: { VITE_WHY_SCOPE_T16: "1", WHYSCOPE_DATA_DIR: fileURLToPath(new URL(`./.cache/t16-data-${process.pid}/`, import.meta.url)) },
      url: "http://127.0.0.1:4192", reuseExistingServer: false,
      gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 }, timeout: 20_000,
    },
  ],
});
