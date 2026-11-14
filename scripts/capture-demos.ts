import { writeFile } from "node:fs/promises";
import { chromium, type Browser } from "@playwright/test";
import { startDemoApp } from "../apps/demo-app/src/server.ts";
import { captureControlledScenario } from "../tests/support/demo-browser.ts";

const app = await startDemoApp({ port: 0 });
let browser: Browser | undefined;
try {
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ serviceWorkers: "block" });
  await context.route("**/*", async (route) => {
    if (new URL(route.request().url()).origin === app.origin) await route.continue();
    else await route.abort("blockedbyclient");
  });
  const page = await context.newPage();
  const captures = [];
  for (const scenario of ["connection", "javascript", "http"] as const) {
    captures.push(await captureControlledScenario(page, app.origin, scenario));
  }
  const output = `// Captured by npm run capture:demos from the intentionally faulty local application.\n// Chromium ${browser.version()}; all evidence is SIMULATED, redacted, and not customer telemetry.\n// Re-run the controlled app/headless capture to reproduce; timestamps/IDs are actual emitted values.\nexport const capturedDemos: unknown = ${JSON.stringify(captures, null, 2)};\n`;
  await writeFile(new URL("../packages/diagnostic-core/src/demo-captures.ts", import.meta.url), output, "utf8");
  console.log(`Recorded ${captures.length} controlled browser/app captures using Chromium ${browser.version()}.`);
} finally {
  try { await browser?.close(); } finally { await app.close(); }
}
