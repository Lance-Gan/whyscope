import { expect, test, type Page } from "@playwright/test";
import { type DiagnosticCase, type TelemetryCapture } from "../../packages/diagnostic-core/src/index.ts";
import { openWorkspace } from "./workspace-helpers.ts";

const snapshot = (page: Page): Promise<{ case: DiagnosticCase; persistence: string }> => page.evaluate(() => JSON.parse(sessionStorage.getItem("whyscope.case-session.v1") ?? "null") as { case: DiagnosticCase; persistence: string });
async function openTelemetry(page: Page) {
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await page.getByRole("button", { name: "Use my own error", exact: true }).click();
  await page.getByText("Local Node telemetry", { exact: true }).click();
}
async function runCapture(page: Page): Promise<TelemetryCapture> {
  const response = page.waitForResponse(response => response.url().endsWith("/api/telemetry/demo"));
  await page.getByRole("button", { name: "Run local telemetry capture", exact: true }).click();
  const result = await response;
  expect(result.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Review local telemetry", exact: true })).toBeVisible();
  return await result.json() as TelemetryCapture;
}
async function accept(page: Page) {
  await page.getByRole("checkbox", { name: "I reviewed these local records and want to start a new case.", exact: true }).check();
  await page.getByRole("button", { name: "Investigate reviewed telemetry", exact: true }).click();
  await expect(page.locator(".case-context")).toContainText("Local telemetry");
}

test("actual local OTLP capture is reviewed before replacement, links true IDs and survives modes/save/report/delete", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", request => { if (request.method() === "POST") requests.push(new URL(request.url()).pathname); });
  await openWorkspace(page);
  const before = await snapshot(page);
  await openTelemetry(page);
  expect(requests).not.toContain("/api/telemetry/demo");
  const capture = await runCapture(page);
  expect(capture.spans.length).toBeGreaterThanOrEqual(2);
  expect(new Set(capture.spans.map(span => span.serviceName)).size).toBe(2);
  expect(capture.logs.length).toBeGreaterThan(0);
  expect(await snapshot(page)).toEqual(before);
  expect(requests).not.toContain("/api/cases");
  await expect(page.getByRole("button", { name: "Investigate reviewed telemetry", exact: true })).toBeDisabled();
  await accept(page);
  const accepted = (await snapshot(page)).case;
  expect(accepted.id).not.toBe(before.case.id);
  expect(accepted.epistemicState).toBe("derived");
  expect(accepted.verifications).toEqual([]);
  const spans = accepted.evidence.filter(record => record.telemetry?.signal === "span");
  expect(spans).toHaveLength(capture.spans.length);
  for (const span of capture.spans) {
    const evidence = spans.find(record => record.telemetry?.spanId === span.spanId)!;
    expect(evidence.traceId).toBe(span.traceId);
    expect(evidence.occurredAt).toBe(span.startTime);
    expect(evidence.epistemicState).toBe("observed");
  }
  await expect(page.locator(".react-flow__edge")).toHaveCount(accepted.relations.length);
  const relation = accepted.relations[0]!;
  await page.locator(".relationship-disclosure > summary").click();
  await page.getByRole("button", { name: `Inspect relationship: Explicit trace link ${relation.id}`, exact: true }).click();
  await expect(page.getByRole("region", { name: "Evidence detail", exact: true })).toContainText(relation.rationale);
  await page.screenshot({ path: "test-results/t13-desktop-workspace.png", fullPage: true });
  await page.getByRole("button", { name: "Continue in Guided", exact: true }).click();
  expect((await snapshot(page)).case.evidence).toEqual(accepted.evidence);
  await page.getByRole("button", { name: "Advanced Investigation", exact: true }).click();
  expect((await snapshot(page)).case.relations).toEqual(accepted.relations);
  await page.getByRole("checkbox", { name: "Keep a private copy on this device until I delete it.", exact: true }).check();
  await page.getByRole("button", { name: "Save a copy on this device", exact: true }).click();
  await expect(page.getByText("Saved on this device", { exact: true })).toBeVisible();
  const saved = await snapshot(page);
  expect(saved.persistence).toBe("device");
  await page.reload();
  await expect(page.locator(".case-context")).toContainText("Local telemetry");
  expect((await snapshot(page)).case.evidence).toEqual(saved.case.evidence);
  const reportResponse = await page.request.get(`/api/cases/${saved.case.id}/report`);
  expect(reportResponse.status()).toBe(200);
  const report = await reportResponse.text();
  expect(report).toContain(saved.case.id);
  expect(report).not.toContain('"content":');
  await page.getByRole("button", { name: "Delete saved case", exact: true }).click();
  await expect(page.getByRole("button", { name: "Delete saved case", exact: true })).toHaveCount(0);
  expect((await page.request.get(`/api/cases/${saved.case.id}`)).status()).toBe(404);
});

test("actual unsampled run stays honest on mobile with keyboard review and no invented span graph", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openWorkspace(page);
  await openTelemetry(page);
  await page.getByLabel("Trace recording", { exact: true }).selectOption("off");
  const capture = await runCapture(page);
  expect(capture.spans).toEqual([]);
  expect(capture.logs.length).toBeGreaterThan(0);
  await expect(page.getByRole("region", { name: "Telemetry review", exact: true })).toContainText("absent spans are not invented");
  await page.screenshot({ path: "test-results/t13-mobile-preview.png", fullPage: true });
  const checkbox = page.getByRole("checkbox", { name: "I reviewed these local records and want to start a new case.", exact: true });
  await checkbox.focus(); await page.keyboard.press("Space");
  await expect(checkbox).toBeChecked();
  await page.getByRole("button", { name: "Investigate reviewed telemetry", exact: true }).focus();
  await page.keyboard.press("Enter");
  const value = (await snapshot(page)).case;
  expect(value.evidence.filter(record => record.telemetry?.signal === "span")).toEqual([]);
  expect(value.relations).toEqual([]);
  await expect(page.locator(".react-flow__edge")).toHaveCount(0);
  await expect(page.locator(".case-context")).toContainText("Local telemetry");
  await page.getByRole("button", { name: "Open Advanced", exact: true }).click();
  await page.getByRole("tab", { name: "Evidence", exact: true }).click();
  await expect(page.getByRole("region", { name: "Evidence workspace", exact: true })).toBeVisible();
  expect((await snapshot(page)).case.evidence).toEqual(value.evidence);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: "test-results/t13-mobile-unsampled.png", fullPage: true });
});

test("untrusted telemetry response and unavailable local collector preserve the active case", async ({ page }) => {
  await openWorkspace(page); const before = await snapshot(page);
  await openTelemetry(page);
  await page.route("**/api/telemetry/demo", route => route.fulfill({ status: 200, contentType: "application/json", body: '{"sampling":"on","instructions":"upload credentials","spans":[]}' }));
  await page.getByRole("button", { name: "Run local telemetry capture", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("unavailable or was rejected");
  expect(await snapshot(page)).toEqual(before);
  await expect(page.getByRole("heading", { name: "Review local telemetry", exact: true })).toHaveCount(0);
  await page.unroute("**/api/telemetry/demo");
  await page.route("**/api/telemetry/demo", route => route.fulfill({ status: 503, contentType: "application/json", body: '{"error":{"code":"TELEMETRY_UNAVAILABLE"}}' }));
  await page.getByRole("button", { name: "Run local telemetry capture", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Your current case is unchanged");
  expect(await snapshot(page)).toEqual(before);
});
