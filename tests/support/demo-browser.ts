import assert from "node:assert/strict";
import type { Page } from "@playwright/test";
import { parseCapturedDemo, type CapturedDemo } from "../../packages/diagnostic-core/src/demo-catalog.ts";

export async function captureControlledScenario(page: Page, origin: string, scenario: CapturedDemo["scenario"]): Promise<CapturedDemo> {
  await page.goto(origin);
  if (scenario === "connection") {
    const failure = page.waitForEvent("requestfailed", (request) => request.url() === `${origin}/api/reset`);
    await page.getByRole("button", { name: "Run connection reset", exact: true }).click();
    const request = await failure;
    const recordedAt = new Date().toISOString();
    const errorText = request.failure()?.errorText;
    assert.equal(errorText, "net::ERR_CONNECTION_RESET", "The browser must actually emit the expected reset code.");
    return parseCapturedDemo({
      scenario, provenance: "simulated", recordedAt, eventTime: null,
      source: "Chromium requestfailed event from the controlled loopback TCP reset",
      rawText: `SIMULATED — controlled browser network failure\n${errorText}\nGET /api/reset\nCollector received this browser event at: ${recordedAt}\nThe resetting side is known only in this controlled lab; this code alone does not identify it in real inputs.`,
    });
  }
  if (scenario === "javascript") {
    const failure = page.waitForEvent("pageerror");
    await page.getByRole("button", { name: "Run JavaScript TypeError", exact: true }).click();
    const error = await failure;
    assert.equal(error.name, "TypeError");
    assert.match(error.stack ?? "", /triggerControlledTypeError/);
  } else {
    const responsePromise = page.waitForResponse(`${origin}/api/failure`);
    await page.getByRole("button", { name: "Run HTTP 500", exact: true }).click();
    const response = await responsePromise;
    assert.equal(response.status(), 500);
    const body = await response.json() as { events: unknown[]; error: { stack: string } };
    assert.equal(body.events.length, 2);
    assert.match(body.error.stack, /failControlledRequest/);
  }
  await page.waitForFunction((selected) => {
    const captures = (window as Window & { __WHY_SCOPE_DEMO_CAPTURES__?: { scenario: string }[] }).__WHY_SCOPE_DEMO_CAPTURES__;
    return captures?.some((capture) => capture.scenario === selected);
  }, scenario);
  const captured = await page.evaluate((selected) => {
    const captures = (window as Window & { __WHY_SCOPE_DEMO_CAPTURES__?: { scenario: string }[] }).__WHY_SCOPE_DEMO_CAPTURES__;
    return captures?.find((capture) => capture.scenario === selected);
  }, scenario);
  const value = parseCapturedDemo(captured);
  assert.equal(value.scenario, scenario);
  assert.equal(value.eventTime, null);
  return value;
}
