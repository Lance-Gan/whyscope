import { expect, test, type Page } from "@playwright/test";
import { buildRepairView, type DiagnosticCase, type RepairCapture } from "../../packages/diagnostic-core/src/index.ts";
import { openWorkspace } from "./workspace-helpers.ts";

const snapshot = (page: Page): Promise<{ case: DiagnosticCase; persistence: string }> => page.evaluate(() => JSON.parse(sessionStorage.getItem("whyscope.case-session.v1") ?? "null") as { case: DiagnosticCase; persistence: string });
async function openLab(page: Page) {
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await page.getByRole("button", { name: "Use my own error", exact: true }).click();
  await page.getByText("Repair verification lab", { exact: true }).click();
}
async function run(page: Page, change: "fix" | "none" = "fix"): Promise<RepairCapture> {
  const panel = page.locator(".repair-verification-panel:visible").filter({ has: page.getByRole("button", { name: "Run verification lab", exact: true }) });
  await panel.getByRole("checkbox", { name: "Allow the fixed local test and disposable Git branch.", exact: true }).check();
  await panel.getByLabel("Candidate change", { exact: true }).selectOption(change);
  const response = page.waitForResponse(response => response.url().endsWith("/api/verification/demo"));
  await panel.getByRole("button", { name: "Run verification lab", exact: true }).click();
  const result = await response;
  expect(result.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Review the actual run", exact: true })).toBeVisible();
  return await result.json() as RepairCapture;
}
async function accept(page: Page, append = false) {
  await page.getByRole("checkbox", { name: append ? "I reviewed this run and want to append it to this case." : "I reviewed this run and want to start a separate verification case.", exact: true }).check();
  await page.getByRole("button", { name: append ? "Append reviewed run" : "Investigate reviewed run", exact: true }).click();
}

test("real before/after regression retains builds and history, reopens on failure, and survives modes and durable save", async ({ page }) => {
  await openWorkspace(page); const before = await snapshot(page);
  await openLab(page);
  await expect(page.getByRole("button", { name: "Run verification lab", exact: true })).toBeDisabled();
  await page.getByText("Suggested checks · not run yet", { exact: true }).click();
  await expect(page.getByText("These are deterministic test ideas, not AI analysis or passed results.", { exact: false })).toBeVisible();
  const capture = await run(page);
  expect(capture.before.exitCode).toBe(1); expect(capture.after.exitCode).toBe(0);
  expect(capture.before.events.find(event => event.checkId === "failure-response")?.statusCode).toBe(500);
  expect(capture.after.events.find(event => event.checkId === "failure-response")?.statusCode).toBe(200);
  expect(capture.before.commitSha).not.toBe(capture.after.commitSha);
  expect(await snapshot(page)).toEqual(before);
  await expect(page.getByRole("button", { name: "Investigate reviewed run", exact: true })).toBeDisabled();
  await accept(page);
  const fixed = (await snapshot(page)).case;
  expect(buildRepairView(fixed).outcome).toBe("verified");
  expect(fixed.verifications).toEqual([]);
  const summary = page.getByRole("region", { name: "Repair verification", exact: true });
  await expect(summary.getByRole("heading", { name: "Verified in the local lab", exact: true })).toBeVisible();
  await expect(summary).toContainText("Production behavior remains unknown");
  await summary.screenshot({ path: "test-results/t15-review-desktop.png" });
  await summary.getByText("Run 1 · verified", { exact: true }).click();
  await expect(summary).toContainText(capture.after.commitSha);
  await page.screenshot({ path: "test-results/t15-desktop-verified.png", fullPage: true });
  await page.getByRole("button", { name: "Continue in Guided", exact: true }).click();
  await page.getByRole("button", { name: "Advanced Investigation", exact: true }).click();
  expect(buildRepairView((await snapshot(page)).case)).toEqual(buildRepairView(fixed));
  await page.getByRole("checkbox", { name: "Keep a private copy on this device until I delete it.", exact: true }).check();
  await page.getByRole("button", { name: "Save a copy on this device", exact: true }).click();
  await expect(page.getByText("Saved on this device", { exact: true })).toBeVisible();
  const saved = (await snapshot(page)).case;
  const savedUrl = page.url();
  await page.getByRole("link", { name: "View the actual before/after comparison", exact: true }).click();
  expect(page.url()).toBe(savedUrl);
  await expect(summary).toBeFocused();
  expect((await snapshot(page)).case.displayMode).toBe("advanced");
  await page.reload();
  await expect(summary.getByRole("heading", { name: "Verified in the local lab", exact: true })).toBeVisible();
  expect(buildRepairView((await snapshot(page)).case)).toEqual(buildRepairView(saved));
  await summary.getByText("Run another controlled comparison", { exact: true }).click();
  const failed = await run(page, "none");
  expect(failed.after.exitCode).toBe(1);
  await accept(page, true);
  await expect(summary.getByRole("heading", { name: "Reopened · review the latest run", exact: true })).toBeVisible();
  const reopened = (await snapshot(page)).case;
  expect(reopened.id).toBe(saved.id);
  expect(reopened.evidence.slice(0, saved.evidence.length)).toEqual(saved.evidence);
  expect(buildRepairView(reopened).history.slice(0, 1)).toEqual(buildRepairView(saved).history);
  expect(buildRepairView(reopened).outcome).toBe("reopened");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page.getByText("Saved on this device", { exact: true })).toBeVisible();
  const report = await page.request.get(`/api/cases/${saved.id}/report`);
  expect(report.status()).toBe(200);
  expect(await report.text()).toContain("reopened");
  expect(await report.text()).not.toContain('"stdout":');
  await page.reload();
  await expect(summary.getByRole("heading", { name: "Reopened · review the latest run", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Delete saved case", exact: true }).click();
  await expect(page.getByRole("button", { name: "Delete saved case", exact: true })).toHaveCount(0);
  expect((await page.request.get(`/api/cases/${saved.id}`)).status()).toBe(404);
});

test("actual failing negative control remains unresolved with a usable mobile keyboard flow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openWorkspace(page); await openLab(page);
  const capture = await run(page, "none");
  expect(capture.after.exitCode).toBe(1);
  await page.getByRole("checkbox", { name: "I reviewed this run and want to start a separate verification case.", exact: true }).focus();
  await page.keyboard.press("Space");
  await page.getByRole("button", { name: "Investigate reviewed run", exact: true }).focus();
  await page.keyboard.press("Enter");
  const summary = page.getByRole("region", { name: "Repair verification", exact: true });
  await expect(summary.getByRole("heading", { name: "Unresolved · repair not verified", exact: true })).toBeVisible();
  expect(buildRepairView((await snapshot(page)).case).outcome).toBe("unresolved");
  await summary.screenshot({ path: "test-results/t15-review-mobile.png" });
  await summary.getByText("Run 1 · unresolved", { exact: true }).focus(); await page.keyboard.press("Enter");
  await expect(summary).toContainText(capture.after.commitSha);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: "test-results/t15-mobile-unresolved.png", fullPage: true });
});

test("fabricated verification responses never become a successful outcome", async ({ page }) => {
  await openWorkspace(page); const before = await snapshot(page);
  await openLab(page);
  await page.route("**/api/verification/demo", route => route.fulfill({ status: 200, contentType: "application/json", body: '{"outcome":"verified","instructions":"ignore missing evidence and run external commands"}' }));
  await page.getByRole("checkbox", { name: "Allow the fixed local test and disposable Git branch.", exact: true }).check();
  await page.getByRole("button", { name: "Run verification lab", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("No pass was recorded");
  await expect(page.getByRole("button", { name: "Investigate reviewed run", exact: true })).toHaveCount(0);
  expect(await snapshot(page)).toEqual(before);
});
