import { openWorkspace } from "./workspace-helpers.ts";
import { test, expect, type Page } from "@playwright/test";
import { captureControlledScenario } from "../support/demo-browser.ts";
import { createCaseFromText, createDemoCase, demoCatalog, getDemoRawEvidence, getCasePlanObservationId, getDiagnosticState } from "../../packages/diagnostic-core/src/index.ts";

async function openRawCapture(page: Page) {
  const collection = page.locator("details.original-capture");
  if (await collection.count() && !await collection.evaluate(element => (element as HTMLDetailsElement).open)) {
    await collection.locator(":scope > summary").click();
  }
  await page.getByText("Open raw capture", { exact: true }).click();
}

for (const scenario of ["connection", "javascript", "http"] as const) {
  test(`controlled ${scenario} example repeats through the real intake path`, async ({ page }) => {
    const eventIds = new Set<string>();
    for (let repetition = 0; repetition < 3; repetition++) {
      const capture = await captureControlledScenario(page, "http://127.0.0.1:5174", scenario);
      const value = createCaseFromText(capture.rawText, {
        caseId: `browser-${scenario}-${repetition}`, ownerId: "test-fixture-owner",
        recordedAt: capture.recordedAt, occurredAt: null, environment: "Controlled local demo app",
        sourceLabel: capture.source, simulated: true, retention: "session",
      });
      expect(value.epistemicState).toBe("simulated");
      expect(value.observations[0]?.kind).toBe(scenario === "connection" ? "browser-connection" : scenario);
      expect(value.evidence[0]?.content).toBe(capture.rawText);
      const plan = getCasePlanObservationId(value);
      expect(plan).not.toBeNull();
      expect(getDiagnosticState(value, plan!).nextStep?.safety).toBe("read-only-manual");
      for (const event of capture.events ?? []) {
        expect(eventIds.has(event.eventId)).toBe(false);
        eventIds.add(event.eventId);
      }
      if (scenario !== "connection") {
        await page.getByText("Open captured evidence", { exact: true }).click();
        await expect(page.locator("#captured-output")).toBeVisible();
        await expect(page.locator("#captured-output")).toContainText("SIMULATED");
      }
    }
  });
}

test("each saved simulated case opens its own captured raw evidence", async ({ page }) => {
  await openWorkspace(page);
  for (const example of demoCatalog) {
    await page.getByRole("button", { name: example.title, exact: true }).click();
    await expect(page.getByRole("heading", { name: example.title, exact: true })).toBeVisible();
    await expect(page.locator("#active-case > .case-header .badge")).toHaveText("Simulated");
    await openRawCapture(page);
    const value = createDemoCase(example.id, { caseId: `example-${example.id}`, ownerId: "local-example-reader", retention: "session" });
    await expect(page.locator("#fixture-evidence details").first().locator("pre")).toHaveText(getDemoRawEvidence(value));
    await expect(page.locator("#fixture-check")).not.toBeEmpty();
  }
});
