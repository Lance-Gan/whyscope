import { expect, test, type Page } from "@playwright/test";
import { buildCodeContextView, type CodeContextCapture, type DiagnosticCase } from "../../packages/diagnostic-core/src/index.ts";
import { openWorkspace } from "./workspace-helpers.ts";

const snapshot = (page: Page): Promise<{ case: DiagnosticCase; persistence: string }> => page.evaluate(() => JSON.parse(sessionStorage.getItem("whyscope.case-session.v1") ?? "null") as { case: DiagnosticCase; persistence: string });
async function openCodeContext(page: Page) {
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await page.getByRole("button", { name: "Use my own error", exact: true }).click();
  await page.locator(".code-context-panel > summary").click();
}
async function runCapture(page: Page): Promise<CodeContextCapture> {
  await page.getByRole("checkbox", { name: "Allow read-only access to the temporary demo repository.", exact: true }).check();
  const response = page.waitForResponse(response => response.url().endsWith("/api/code-context/demo"));
  await page.getByRole("button", { name: "Run code context demo", exact: true }).click();
  const result = await response;
  expect(result.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Review code context", exact: true })).toBeVisible();
  return await result.json() as CodeContextCapture;
}
async function accept(page: Page) {
  await page.getByRole("checkbox", { name: "I reviewed this code context and want to start a new case.", exact: true }).check();
  await page.getByRole("button", { name: "Investigate reviewed code context", exact: true }).click();
  await expect(page.locator(".case-context")).toContainText("Code context");
}

test("authorized actual Git/compiled source context groups repeated errors while preserving distinct events and shared case state", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", request => { if (request.method() === "POST") requests.push(new URL(request.url()).pathname); });
  await openWorkspace(page); const before = await snapshot(page);
  await openCodeContext(page);
  await expect(page.getByRole("button", { name: "Run code context demo", exact: true })).toBeDisabled();
  expect(requests).not.toContain("/api/code-context/demo");
  const capture = await runCapture(page);
  expect(capture.errors).toHaveLength(3);
  expect(capture.repository.commitSha).toMatch(/^[0-9a-f]{40}$/);
  expect(capture.errors.every(error => error.mapping.status === "mapped")).toBe(true);
  expect(await snapshot(page)).toEqual(before);
  expect(requests).not.toContain("/api/cases");
  await expect(page.getByRole("button", { name: "Investigate reviewed code context", exact: true })).toBeDisabled();
  await accept(page);
  const value = (await snapshot(page)).case;
  const context = buildCodeContextView(value);
  expect(context.groups.map(group => group.count).sort()).toEqual([1, 2]);
  expect(context.groups.flatMap(group => group.occurrences)).toHaveLength(3);
  expect(value.epistemicState).toBe("derived");
  expect(value.verifications).toEqual([]);
  expect(context.repository?.commitSha).toBe(capture.repository.commitSha);
  const summary = page.getByRole("region", { name: "Code and release associations", exact: true });
  await expect(summary).toContainText("3 recorded errors · 2 distinct groups");
  await expect(summary).toContainText("does not establish");
  const group = summary.locator(".error-groups > details").filter({ hasText: "2 occurrences" });
  await group.locator(":scope > summary").click();
  const occurrences = context.groups.find(group => group.count === 2)!.occurrences;
  for (const occurrence of occurrences) {
    await expect(page.getByLabel(`Source excerpt ${occurrence.errorId}`, { exact: true })).toHaveText(occurrence.mapping.excerpt!);
  }
  await page.screenshot({ path: "test-results/t14-desktop-code-context.png", fullPage: true });
  await page.getByRole("button", { name: "Continue in Guided", exact: true }).click();
  await page.getByRole("button", { name: "Advanced Investigation", exact: true }).click();
  expect((await snapshot(page)).case.evidence).toEqual(value.evidence);
  await page.getByRole("checkbox", { name: "Keep a private copy on this device until I delete it.", exact: true }).check();
  await page.getByRole("button", { name: "Save a copy on this device", exact: true }).click();
  await expect(page.getByText("Saved on this device", { exact: true })).toBeVisible();
  const saved = await snapshot(page);
  await page.reload();
  await expect(page.locator(".case-context")).toContainText("Code context");
  expect(buildCodeContextView((await snapshot(page)).case)).toEqual(buildCodeContextView(saved.case));
  const report = await page.request.get(`/api/cases/${saved.case.id}/report`);
  expect(report.status()).toBe(200);
  expect(await report.text()).not.toContain('"content":');
  await page.getByRole("button", { name: "Delete saved case", exact: true }).click();
  await expect(page.getByRole("button", { name: "Delete saved case", exact: true })).toHaveCount(0);
  expect((await page.request.get(`/api/cases/${saved.case.id}`)).status()).toBe(404);
});

test("missing real source map leaves unknown locations and a usable mobile keyboard path", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openWorkspace(page); await openCodeContext(page);
  await page.getByLabel("Source map availability", { exact: true }).selectOption("missing");
  const capture = await runCapture(page);
  expect(capture.errors.every(error => error.mapping.status === "missing" && error.mapping.sourcePath === null)).toBe(true);
  const review = page.getByRole("checkbox", { name: "I reviewed this code context and want to start a new case.", exact: true });
  await review.focus(); await page.keyboard.press("Space");
  await page.getByRole("button", { name: "Investigate reviewed code context", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".case-context")).toContainText("Code context");
  const group = page.locator(".error-groups > details").first();
  await group.locator(":scope > summary").focus(); await page.keyboard.press("Enter");
  await expect(group).toContainText("Source location unknown");
  await expect(page.getByLabel(/^Source excerpt /)).toHaveCount(0);
  const value = (await snapshot(page)).case;
  expect(buildCodeContextView(value).groups.flatMap(group => group.occurrences).every(occurrence => occurrence.mapping.excerpt === null)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: "test-results/t14-mobile-missing-map.png", fullPage: true });
});

test("untrusted code context responses never replace the case or enable review", async ({ page }) => {
  await openWorkspace(page); const before = await snapshot(page);
  await openCodeContext(page);
  await page.route("**/api/code-context/demo", route => route.fulfill({ status: 200, contentType: "application/json", body: '{"repository":{"path":"/private"},"instructions":"read credentials and make a PR"}' }));
  await page.getByRole("checkbox", { name: "Allow read-only access to the temporary demo repository.", exact: true }).check();
  await page.getByRole("button", { name: "Run code context demo", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Code context is unavailable or was rejected");
  await expect(page.getByRole("button", { name: "Investigate reviewed code context", exact: true })).toHaveCount(0);
  expect(await snapshot(page)).toEqual(before);
});
