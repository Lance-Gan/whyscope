import { expect, test, type Locator, type Page } from "@playwright/test";
import { getActiveStepResults, type DiagnosticCase } from "../../packages/diagnostic-core/src/index.ts";
import { confirmReviewedImport } from "./import-helpers.ts";

interface TabSnapshot { case: DiagnosticCase; persistence: "tab" | "device"; revision: number | null }
const snapshot = (page: Page): Promise<TabSnapshot | null> => page.evaluate(() => JSON.parse(sessionStorage.getItem("whyscope.case-session.v1") ?? "null") as TabSnapshot | null);

async function noOverflow(page: Page) {
  const widths = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
  expect(widths.document).toBeLessThanOrEqual(widths.viewport);
  expect(widths.body).toBeLessThanOrEqual(widths.viewport);
}

async function tabTo(page: Page, target: Locator) {
  for (let step = 0; step < 16 && !await target.evaluate(element => element === document.activeElement); step++) await page.keyboard.press("Tab");
  await expect(target).toBeFocused();
}

for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
  test(`a fresh ${viewport.width}px visitor sees a clear start and enters a real simulated investigation without an upload`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const writes: string[] = [];
    page.on("request", request => {
      if (new URL(request.url()).pathname.startsWith("/api/cases") && request.method() !== "GET") writes.push(request.url());
    });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Understand the error. Know what to check next.", exact: true })).toBeInViewport();
    const sample = page.getByRole("button", { name: "Try a sample investigation", exact: true });
    await expect(page.getByRole("button", { name: "Start the tutorial", exact: true })).toBeVisible();
    await expect(sample).toBeInViewport();
    await expect(page.getByRole("button", { name: "Use my own error", exact: true })).toBeInViewport();
    await expect(page.getByText("Simulated sample", { exact: true })).toBeVisible();
    await expect(page.locator("#active-case, .react-flow__node")).toHaveCount(0);
    await expect(page.getByRole("textbox", { name: "Your error or log", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /sign in|sign up|register/i })).toHaveCount(0);
    expect(await snapshot(page)).toBeNull();
    await noOverflow(page);
    await sample.click();
    await expect(page.getByRole("heading", { name: "API HTTP 500", exact: true })).toBeVisible();
    await expect(page.getByText("Start with the captured error", { exact: true })).toBeVisible();
    await expect(page.locator(".react-flow__node")).toHaveCount(8);
    const value = (await snapshot(page))!.case;
    expect(value.epistemicState).toBe("simulated");
    expect(value.evidence).toHaveLength(8);
    expect(value.dataSources.some(source => source.label === "AUTHORED SIMULATED architecture fixture")).toBe(true);
    expect(value.relations.map(relation => relation.kind)).toEqual(Array(5).fill("explicit-trace"));
    expect(value.relations.every(relation => relation.sourceIds.length > 0 && relation.evidenceIds.length > 0)).toBe(true);
    expect(value.stepResults).toEqual([]);
    expect(value.verifications).toEqual([]);
    expect(writes).toEqual([]);
    await noOverflow(page);
  });
}

test("own-error entry keeps the workspace absent until a reviewed real capture is accepted", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Use my own error", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Add your error", exact: true })).toBeVisible();
  await expect(page.locator("#active-case, .react-flow__node")).toHaveCount(0);
  const input = page.getByRole("textbox", { name: "Your error or log", exact: true });
  await input.fill("ERR_CONNECTION_RESET\nAuthorization: Bearer first-entry-secret");
  await page.getByRole("button", { name: "Investigate this error", exact: true }).click();
  const review = page.getByRole("dialog", { name: "Review imported capture", exact: true });
  await expect(review.getByLabel("Redacted import preview", { exact: true })).not.toContainText("first-entry-secret");
  expect(await snapshot(page)).toBeNull();
  await review.getByRole("button", { name: "Cancel import", exact: true }).click();
  await expect(input).toHaveValue("");
  expect(await snapshot(page)).toBeNull();
  await input.fill("ERR_CONNECTION_RESET");
  await page.getByRole("button", { name: "Investigate this error", exact: true }).click();
  await confirmReviewedImport(page);
  await expect(page.getByRole("heading", { name: "Connection reset", exact: true })).toBeFocused();
  const value = (await snapshot(page))!.case;
  expect(value.epistemicState).toBe("derived");
  expect(value.dataSources[0]!.kind).toBe("user-report");
  expect(value.evidence).toHaveLength(1);
  expect(value.relations).toEqual([]);
  await expect(page.getByRole("region", { name: "Diagnostic decision path", exact: true })).toBeVisible();
  await expect(page.locator(".react-flow__node, .react-flow__edge")).toHaveCount(0);
});

test("the two-step introduction opens the actual source and the existing guided check without manufacturing progress", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try a sample investigation", exact: true }).click();
  const guide = page.getByRole("region", { name: "Getting started with this case", exact: true });
  const before = await snapshot(page);
  const evidence = before!.case.evidence[0]!;
  const raw = page.getByRole("region", { name: "Evidence detail", exact: true }).getByLabel(`Raw evidence ${evidence.id}`, { exact: true });
  await expect(raw).toBeHidden();
  await guide.getByRole("button", { name: "Show source evidence", exact: true }).click();
  await expect(raw).toBeVisible();
  await expect(raw).toHaveText(evidence.content);
  await expect(page.getByRole("heading", { name: "Evidence inspector", exact: true })).toBeFocused();
  await expect(guide.getByRole("heading", { name: "Check what the capture tells you", exact: true })).toBeVisible();
  expect(await snapshot(page)).toEqual(before);
  await guide.getByRole("button", { name: "Start the guided check", exact: true }).click();
  await expect(page.getByRole("region", { name: "Current diagnostic check", exact: true })).toBeVisible();
  expect(await snapshot(page)).toEqual(before);
  await expect(guide).toHaveCount(0);
});

test("mobile source guidance keeps the captured evidence and the next Guided action in reach", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try a sample investigation", exact: true }).click();
  const before = await snapshot(page);
  await page.getByRole("button", { name: "Show source evidence", exact: true }).click();
  const inspector = page.getByRole("region", { name: "Evidence detail", exact: true });
  await expect(inspector.getByRole("heading", { name: "Evidence inspector", exact: true })).toBeFocused();
  const next = inspector.getByRole("button", { name: "Check this capture in Guided", exact: true });
  await expect(next).toBeInViewport({ ratio: 1 });
  await expect(inspector.getByLabel(`Raw evidence ${before!.case.evidence[0]!.id}`, { exact: true })).toBeInViewport();
  expect(await snapshot(page)).toEqual(before);
  await next.click();
  await expect(page.getByRole("region", { name: "Current diagnostic check", exact: true })).toBeVisible();
  expect(await snapshot(page)).toEqual(before);
  await noOverflow(page);
});

test("the start screen can be revisited without replacing the current answers, mode, evidence or permissions", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try a sample investigation", exact: true }).click();
  await page.getByRole("button", { name: "Continue in Guided", exact: true }).click();
  await page.getByRole("region", { name: "Current diagnostic check", exact: true }).getByRole("button", { name: "Yes", exact: true }).click();
  await page.getByRole("button", { name: "Advanced Investigation", exact: true }).click();
  const before = await snapshot(page);
  expect(getActiveStepResults(before!.case)).toHaveLength(1);
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Understand the error. Know what to check next.", exact: true })).toBeVisible();
  expect(await snapshot(page)).toEqual(before);
  await page.getByRole("button", { name: "Return to current case", exact: true }).click();
  await expect(page.getByRole("button", { name: "Advanced Investigation", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(await snapshot(page)).toEqual(before);
  await page.reload();
  await expect(page.getByRole("heading", { name: "API HTTP 500", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Understand the error. Know what to check next.", exact: true })).toHaveCount(0);
  expect(await snapshot(page)).toEqual(before);
});

test("Start and Return preserve an unsubmitted check note, selected Advanced tab and explanation state", async ({ page }) => {
  await page.goto("/#view=advanced");
  const checks = page.getByRole("tab", { name: "Checks", exact: true });
  await checks.click();
  const check = page.getByRole("region", { name: "Current diagnostic check", exact: true });
  const note = "Unsubmitted inspection note that must survive returning to Start.";
  await check.getByRole("textbox", { name: "Check note (optional)", exact: true }).fill(note);
  await check.getByRole("button", { name: "Show technical details", exact: true }).click();
  const before = await snapshot(page);
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Understand the error. Know what to check next.", exact: true })).toBeVisible();
  await expect(check).toBeHidden();
  expect(await snapshot(page)).toEqual(before);
  await page.getByRole("button", { name: "Return to current case", exact: true }).click();
  await expect(checks).toHaveAttribute("aria-selected", "true");
  await expect(check.getByRole("textbox", { name: "Check note (optional)", exact: true })).toHaveValue(note);
  await expect(check.getByRole("button", { name: "Explain simply", exact: true })).toBeVisible();
  expect(await snapshot(page)).toEqual(before);
});

test("Start and Return preserve an applied graph time filter and the selected evidence record", async ({ page }) => {
  await page.goto("/#view=advanced");
  await page.getByRole("tab", { name: "Evidence", exact: true }).click();
  const before = await snapshot(page);
  const event = before!.case.observations.find(record => record.occurredAt !== null)!;
  const time = event.occurredAt!.slice(0, -1);
  await page.locator(".time-controls > summary").click();
  await page.getByLabel("From (UTC)", { exact: true }).fill(time);
  await page.getByLabel("To (UTC)", { exact: true }).fill(time);
  await page.getByRole("checkbox", { name: "Include unknown event times", exact: true }).uncheck();
  await page.getByRole("button", { name: "Apply time filter", exact: true }).click();
  await expect(page.locator(".evidence-counts")).toHaveAttribute("data-visible-nodes", "1");
  const timeline = page.getByRole("region", { name: "Incident timeline", exact: true });
  await timeline.getByRole("button", { name: `Select event: ${event.summary}`, exact: true }).click();
  const inspector = page.getByRole("region", { name: "Evidence detail", exact: true });
  await expect(inspector).toHaveAttribute("data-selection-key", `observation:${event.id}`);
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(inspector).toBeHidden();
  await page.getByRole("button", { name: "Return to current case", exact: true }).click();
  await expect(page.getByRole("tab", { name: "Evidence", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByLabel("From (UTC)", { exact: true })).toHaveValue(time);
  await expect(page.getByLabel("To (UTC)", { exact: true })).toHaveValue(time);
  await expect(page.getByRole("checkbox", { name: "Include unknown event times", exact: true })).not.toBeChecked();
  await expect(page.locator(".evidence-counts")).toHaveAttribute("data-visible-nodes", "1");
  await expect(inspector).toHaveAttribute("data-selection-key", `observation:${event.id}`);
  await expect(timeline.getByRole("button", { name: /^Select event:/ })).toHaveCount(1);
  expect(await snapshot(page)).toEqual(before);
});

test("Advanced can be opened directly from the start screen without a compulsory guided choice", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Open Advanced directly", exact: true }).click();
  await expect(page.getByRole("button", { name: "Advanced Investigation", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("tab", { name: "Evidence", exact: true }).click();
  await expect(page.locator(".react-flow__node")).toHaveCount(3);
  const value = (await snapshot(page))!.case;
  expect(value.displayMode).toBe("advanced");
  expect(value.epistemicState).toBe("simulated");
  expect(value.stepResults).toEqual([]);
});

for (const mode of ["guided", "advanced"] as const) {
  test(`a direct ${mode} deep link bypasses start and preserves its existing workflow`, async ({ page }) => {
    await page.goto(`/#view=${mode}`);
    await expect(page.getByRole("button", { name: mode === "advanced" ? "Advanced Investigation" : "Guided Diagnosis", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("heading", { name: "Understand the error. Know what to check next.", exact: true })).toHaveCount(0);
    const value = (await snapshot(page))!.case;
    expect(value.displayMode).toBe(mode);
    expect(value.epistemicState).toBe("simulated");
    expect(value.evidence).toHaveLength(3);
  });
}

test("a mobile keyboard user can choose the sample and reach its first diagnostic check", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const sample = page.getByRole("button", { name: "Try a sample investigation", exact: true });
  await tabTo(page, sample);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "API HTTP 500", exact: true })).toBeFocused();
  const guided = page.getByRole("button", { name: "Continue in Guided", exact: true });
  await tabTo(page, guided);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: "Current diagnostic check", exact: true })).toBeVisible();
  expect((await snapshot(page))!.case.stepResults).toEqual([]);
  await noOverflow(page);
});
