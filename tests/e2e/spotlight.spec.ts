import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";
import type { DiagnosticCase } from "../../packages/diagnostic-core/src/index.ts";

const preferenceKey = "whyscope.spotlight.v1";
interface TabSnapshot { case: DiagnosticCase; persistence: "tab" | "device"; revision: number | null; dirty: boolean }
const snapshot = (page: Page): Promise<TabSnapshot | null> => page.evaluate(() => JSON.parse(sessionStorage.getItem("whyscope.case-session.v1") ?? "null") as TabSnapshot | null);
const preference = (page: Page): Promise<unknown> => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? "null"), preferenceKey);
const tour = (page: Page) => page.getByRole("dialog", { name: "Workspace tour", exact: true });
const anchor = (page: Page, name: string) => page.locator(`[data-tour="${name}"]:visible`).first();
const steps = [
  { title: "Open the investigation workspace", target: "mode-advanced", action: true },
  { title: "Bring the evidence into view", target: "panel-evidence", action: true },
  { title: "Follow one recorded event", target: "timeline-event", action: true },
  { title: "Open the selected source", target: "source-open", action: true },
  { title: "Read what was actually captured", target: "source-capture", action: false },
  { title: "Explore declared layers", target: "view-layered", action: true },
  { title: "Return to the 2D view", target: "view-graph", action: true },
  { title: "Return to one check at a time", target: "mode-guided", action: true },
  { title: "Choose the next check, not a guessed cause", target: "next-check", action: false },
] as const;

async function enterTour(page: Page, replay = false): Promise<void> {
  const entry = page.getByRole("button", { name: replay ? "Replay workspace tour" : "Start workspace tour", exact: true });
  if (!await entry.isVisible()) await page.getByRole("link", { name: "How this works", exact: true }).click();
  await entry.click();
  await expect(page.getByRole("heading", { name: "Take a quick workspace tour", exact: true })).toBeVisible();
}

async function startSteps(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Start tour", exact: true }).click();
  await expect(tour(page).getByRole("heading", { name: steps[0].title, exact: true })).toBeVisible();
}

async function finishStep(page: Page, index: number, keyboard = false): Promise<void> {
  const step = steps[index]!;
  const dialog = tour(page);
  await expect(dialog.getByRole("heading", { name: step.title, exact: true })).toBeVisible();
  const next = dialog.getByRole("button", { name: "Next", exact: true });
  if (step.action) {
    await expect(next).toBeDisabled();
    const target = anchor(page, step.target);
    await expect(target).toBeVisible();
    if (keyboard) {
      await dialog.getByRole("button", { name: "Focus highlighted control", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(target).toBeFocused();
      await page.keyboard.press("Enter");
    }
    else await target.click();
    await expect(next).toBeEnabled();
  }
  if (keyboard) { await next.focus(); await page.keyboard.press("Enter"); }
  else await next.click();
}

function evidenceContract(value: DiagnosticCase) {
  return { ...value, displayMode: "guided" };
}

async function screenshot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  const path = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path });
  await testInfo.attach(name, { path, contentType: "image/png" });
}

async function noOverflow(page: Page): Promise<void> {
  const size = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
  expect(size.document).toBeLessThanOrEqual(size.viewport);
  expect(size.body).toBeLessThanOrEqual(size.viewport);
}

async function targetIsOperable(page: Page, target: Locator): Promise<void> {
  await expect(target).toBeInViewport();
  await expect.poll(async () => target.evaluate(element => {
    const rect = element.getBoundingClientRect();
    const x = Math.max(0, Math.min(innerWidth - 1, rect.x + rect.width / 2));
    const y = Math.max(0, Math.min(innerHeight - 1, rect.y + rect.height / 2));
    const hit = document.elementFromPoint(x, y);
    return hit !== null && (element === hit || element.contains(hit));
  })).toBe(true);
  const targetBounds = await target.boundingBox(), dialogBounds = await tour(page).boundingBox();
  expect(targetBounds).not.toBeNull();
  expect(dialogBounds).not.toBeNull();
  const overlap = Math.max(0, Math.min(targetBounds!.x + targetBounds!.width, dialogBounds!.x + dialogBounds!.width) - Math.max(targetBounds!.x, dialogBounds!.x))
    * Math.max(0, Math.min(targetBounds!.y + targetBounds!.height, dialogBounds!.y + dialogBounds!.height) - Math.max(targetBounds!.y, dialogBounds!.y));
  expect(overlap, "The spotlight card must not cover its real target").toBe(0);
  await expect(page.locator('.spotlight-dimmer > rect[mask]')).toHaveAttribute("fill", "rgba(0,0,0,0.45)");
  const cutout = page.locator('[data-spotlight-cutout="true"]');
  await expect(cutout).toHaveCount(1);
  const hole = await cutout.evaluate(element => ({ x: Number(element.getAttribute("x")), y: Number(element.getAttribute("y")),
    width: Number(element.getAttribute("width")), height: Number(element.getAttribute("height")) }));
  expect(hole.x).toBeLessThanOrEqual(targetBounds!.x);
  expect(hole.x + hole.width).toBeGreaterThanOrEqual(targetBounds!.x + targetBounds!.width);
  expect(hole.y).toBeLessThanOrEqual(targetBounds!.y);
  expect(hole.y + hole.height).toBeGreaterThanOrEqual(targetBounds!.y + targetBounds!.height);
}

test("the optional tour uses real actions, preserves its simulated evidence and completes without diagnostic writes", async ({ page }, testInfo) => {
  await page.goto("/");
  await expect(tour(page)).toHaveCount(0);
  expect(await preference(page)).toBeNull();
  const caseWrites: string[] = [];
  page.on("request", request => {
    if (request.method() !== "GET" && new URL(request.url()).pathname.startsWith("/api/cases")) caseWrites.push(request.url());
  });
  await enterTour(page);
  const baseline = (await snapshot(page))!;
  expect(baseline.case.epistemicState).toBe("simulated");
  expect(baseline.case.origin).toBe("fixture");
  expect(baseline.case.dataSources.some(source => source.label === "AUTHORED SIMULATED architecture fixture")).toBe(true);
  await startSteps(page);
  await targetIsOperable(page, anchor(page, "mode-advanced"));
  await screenshot(page, testInfo, "spotlight-desktop-1440");
  await finishStep(page, 0);
  const afterExplicitMode = await snapshot(page);
  await tour(page).getByRole("button", { name: "Back", exact: true }).click();
  await expect(tour(page).getByRole("heading", { name: steps[0].title, exact: true })).toBeVisible();
  expect(await snapshot(page)).toEqual(afterExplicitMode);
  await expect(anchor(page, "mode-advanced")).toHaveAttribute("aria-pressed", "true");
  // Back may remember a completed action, but never performs its inverse.
  const backNext = tour(page).getByRole("button", { name: "Next", exact: true });
  if (!await backNext.isEnabled()) await anchor(page, "mode-advanced").click();
  await expect(backNext).toBeEnabled();
  await backNext.click();
  await finishStep(page, 1);
  await finishStep(page, 2);
  const inspector = page.getByRole("region", { name: "Evidence detail", exact: true });
  const selectedKey = await inspector.getAttribute("data-selection-key");
  expect(selectedKey).toBeTruthy();
  await finishStep(page, 3);
  await expect(anchor(page, "source-capture")).toBeVisible();
  await finishStep(page, 4);
  await finishStep(page, 5);
  await expect(page.getByRole("group", { name: "Layered evidence graph", exact: true })).toBeVisible();
  await expect(inspector).toHaveAttribute("data-selection-key", selectedKey!);
  await finishStep(page, 6);
  await expect(inspector).toHaveAttribute("data-selection-key", selectedKey!);
  await finishStep(page, 7);
  await finishStep(page, 8);
  await expect(tour(page).getByRole("heading", { name: "Workspace tour complete", exact: true })).toBeVisible();
  expect(evidenceContract((await snapshot(page))!.case)).toEqual(evidenceContract(baseline.case));
  expect(caseWrites).toEqual([]);
  await tour(page).getByRole("button", { name: "Done", exact: true }).click();
  expect(await preference(page)).toEqual({ version: 1, status: "completed" });
  await page.reload();
  await expect(tour(page)).toHaveCount(0);
  expect(evidenceContract((await snapshot(page))!.case)).toEqual(evidenceContract(baseline.case));
  await enterTour(page, true);
  await startSteps(page);
  await expect(tour(page).getByText("Step 1 of 9", { exact: true })).toBeVisible();
});

test("Skip tour persists a minimal preference and never automatically replays", async ({ page }) => {
  await page.goto("/");
  await enterTour(page);
  const baseline = await snapshot(page);
  await page.getByRole("button", { name: "Skip tour", exact: true }).click();
  await expect(tour(page)).toHaveCount(0);
  expect(await preference(page)).toEqual({ version: 1, status: "skipped" });
  expect(await snapshot(page)).toEqual(baseline);
  await page.reload();
  await expect(tour(page)).toHaveCount(0);
  await enterTour(page, true);
  await startSteps(page);
  await tour(page).getByRole("button", { name: "Exit tour", exact: true }).click();
  expect(await preference(page)).toEqual({ version: 1, status: "skipped" });
  expect(await snapshot(page)).toEqual(baseline);
});

test("tour entry and Escape preserve dirty answers, permissions, selection, filters and unsubmitted drafts", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try a sample investigation", exact: true }).click();
  await page.getByRole("button", { name: "Continue in Guided", exact: true }).click();
  await page.getByRole("region", { name: "Current diagnostic check", exact: true }).getByRole("button", { name: "Yes", exact: true }).click();
  await page.getByRole("button", { name: "Advanced Investigation", exact: true }).click();
  await page.getByRole("tab", { name: "Checks", exact: true }).click();
  const note = "Unsubmitted note kept while exploring the actual workspace.";
  const draft = "HTTP/1.1 503\nUnsubmitted capture kept in this tab.";
  await page.getByRole("textbox", { name: "Check note (optional)", exact: true }).fill(note);
  await page.getByRole("button", { name: "Show technical details", exact: true }).click();
  await page.getByRole("button", { name: "Add an error", exact: true }).click();
  await page.getByRole("textbox", { name: "Your error or log", exact: true }).fill(draft);
  await page.getByRole("tab", { name: "Evidence", exact: true }).click();
  const baseline = (await snapshot(page))!;
  expect(baseline.dirty).toBe(true);
  const event = baseline.case.observations.find(item => item.occurredAt !== null)!;
  const time = event.occurredAt!.slice(0, -1);
  await page.locator(".time-controls > summary").click();
  await page.getByLabel("From (UTC)", { exact: true }).fill(time);
  await page.getByLabel("To (UTC)", { exact: true }).fill(time);
  const appliedTime = await page.getByLabel("From (UTC)", { exact: true }).inputValue();
  expect(new Date(`${appliedTime}Z`).toISOString()).toBe(event.occurredAt);
  await page.getByRole("checkbox", { name: "Include unknown event times", exact: true }).uncheck();
  await page.getByRole("button", { name: "Apply time filter", exact: true }).click();
  await page.getByRole("region", { name: "Incident timeline", exact: true }).getByRole("button", { name: /^Select event:/ }).click();
  const inspector = page.getByRole("region", { name: "Evidence detail", exact: true });
  const selected = await inspector.getAttribute("data-selection-key");
  await enterTour(page);
  expect(await snapshot(page)).toEqual(baseline);
  await startSteps(page);
  await finishStep(page, 0);
  await finishStep(page, 1);
  await page.keyboard.press("Escape");
  await expect(tour(page)).toHaveCount(0);
  expect(await preference(page)).toEqual({ version: 1, status: "skipped" });
  expect(await snapshot(page)).toEqual(baseline);
  await expect(inspector).toHaveAttribute("data-selection-key", selected!);
  await expect(page.getByLabel("From (UTC)", { exact: true })).toHaveValue(appliedTime);
  await expect(page.getByLabel("To (UTC)", { exact: true })).toHaveValue(appliedTime);
  await expect(page.getByRole("checkbox", { name: "Include unknown event times", exact: true })).not.toBeChecked();
  await expect(page.getByRole("textbox", { name: "Your error or log", exact: true })).toHaveValue(draft);
  await page.getByRole("tab", { name: "Checks", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Check note (optional)", exact: true })).toHaveValue(note);
  await expect(page.getByRole("button", { name: "Explain simply", exact: true })).toBeVisible();
  expect(await snapshot(page)).toEqual(baseline);
});

test("missing filtered targets offer honest recovery without clearing filters or claiming completion", async ({ page }) => {
  await page.goto("/#view=advanced");
  await page.getByRole("tab", { name: "Evidence", exact: true }).click();
  const baseline = (await snapshot(page))!;
  await page.locator(".time-controls > summary").click();
  await page.getByLabel("From (UTC)", { exact: true }).fill("2099-01-01T00:00:00");
  const appliedFrom = await page.getByLabel("From (UTC)", { exact: true }).inputValue();
  await page.getByRole("checkbox", { name: "Include unknown event times", exact: true }).uncheck();
  await page.getByRole("button", { name: "Apply time filter", exact: true }).click();
  await expect(page.locator(".evidence-counts")).toHaveAttribute("data-visible-nodes", "0");
  await enterTour(page);
  await startSteps(page);
  await finishStep(page, 0);
  await finishStep(page, 1);
  for (const index of [2, 3, 4]) {
    await expect(tour(page).getByRole("heading", { name: steps[index]!.title, exact: true })).toBeVisible();
    await expect(anchor(page, steps[index]!.target)).toHaveCount(0);
    await expect(tour(page).getByRole("button", { name: "Next", exact: true })).toBeDisabled();
    await expect(tour(page)).toContainText(/unavailable|not visible|not available|no .*record|no .*source/i);
    await tour(page).getByRole("button", { name: "Skip step", exact: true }).click();
  }
  for (const index of [5, 6, 7, 8]) await finishStep(page, index);
  await expect(tour(page).getByRole("heading", { name: "Workspace tour reviewed", exact: true })).toBeVisible();
  await tour(page).getByRole("button", { name: "Done", exact: true }).click();
  expect(await preference(page)).toEqual({ version: 1, status: "skipped" });
  expect(evidenceContract((await snapshot(page))!.case)).toEqual(evidenceContract(baseline.case));
  await page.getByRole("button", { name: "Advanced Investigation", exact: true }).click();
  await page.getByRole("tab", { name: "Evidence", exact: true }).click();
  await expect(page.getByLabel("From (UTC)", { exact: true })).toHaveValue(appliedFrom);
  await expect(page.locator(".evidence-counts")).toHaveAttribute("data-visible-nodes", "0");
});

test("390 px spotlight leaves its bright target clickable and supports keyboard with reduced motion", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const entry = page.getByRole("button", { name: "Start workspace tour", exact: true });
  await entry.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Start tour", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(tour(page).getByRole("heading", { name: steps[0].title, exact: true })).toBeVisible();
  await noOverflow(page);
  expect(await page.locator(".spotlight-tour").evaluate(element => [element, ...element.querySelectorAll("*")].every(item => {
    const style = getComputedStyle(item);
    return style.animationName === "none" && style.transitionDuration.split(",").every(value => Number.parseFloat(value) === 0);
  }))).toBe(true);
  const target = anchor(page, "mode-advanced");
  await targetIsOperable(page, target);
  await screenshot(page, testInfo, "spotlight-mobile-390");
  await finishStep(page, 0, true);
  await finishStep(page, 1, true);
  await targetIsOperable(page, anchor(page, "timeline-event"));
  await finishStep(page, 2, true);
  await finishStep(page, 3, true);
  await targetIsOperable(page, anchor(page, "source-capture"));
  await noOverflow(page);
  await screenshot(page, testInfo, "spotlight-source-mobile-390");
  await page.keyboard.press("Escape");
  await expect(tour(page)).toHaveCount(0);
  expect(await preference(page)).toEqual({ version: 1, status: "skipped" });
  expect(await page.evaluate(() => {
    const active = document.activeElement;
    return active instanceof HTMLElement && active !== document.body && active.isConnected && active.getBoundingClientRect().width > 0;
  })).toBe(true);
  await noOverflow(page);
});

test("a case without recorded relationships has seven honest steps and no invented 2.5D action", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try a sample investigation", exact: true }).click();
  await page.getByRole("button", { name: "Connection reset", exact: true }).click();
  const baseline = (await snapshot(page))!;
  await enterTour(page);
  await startSteps(page);
  await expect(tour(page).getByText("Step 1 of 7", { exact: true })).toBeVisible();
  for (const index of [0, 1, 2, 3]) await finishStep(page, index);
  await expect(tour(page)).toContainText("too little relationship evidence for a graph");
  await expect(page.getByRole("group", { name: "Evidence graph", exact: true })).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Layered evidence graph", exact: true })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Evidence list", exact: true })).toBeVisible();
  await finishStep(page, 4);
  await expect(tour(page).getByRole("heading", { name: steps[7].title, exact: true })).toBeVisible();
  await expect(tour(page).getByText("Step 6 of 7", { exact: true })).toBeVisible();
  for (const index of [7, 8]) await finishStep(page, index);
  await expect(tour(page).getByRole("heading", { name: "Workspace tour complete", exact: true })).toBeVisible();
  expect(evidenceContract((await snapshot(page))!.case)).toEqual(evidenceContract(baseline.case));
});

test("an unconfirmed save blocks tour entry without replacing the pending case", async ({ page }) => {
  await page.goto("/#view=advanced");
  await expect(page.locator("#active-case")).toBeVisible();
  await page.route("**/api/cases", async route => {
    if (route.request().method() !== "POST") { await route.continue(); return; }
    await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "UNAVAILABLE", message: "Authored unconfirmed save" } }) });
  });
  await page.getByRole("checkbox", { name: "Keep a private copy on this device until I delete it.", exact: true }).check();
  await page.getByRole("button", { name: "Save a copy on this device", exact: true }).click();
  await expect(page.getByText("Save not confirmed", { exact: true })).toBeVisible();
  const baseline = await snapshot(page);
  await page.getByRole("link", { name: "How this works", exact: true }).click();
  await expect(page.getByRole("button", { name: "Start workspace tour", exact: true })).toBeDisabled();
  await expect(tour(page)).toHaveCount(0);
  expect(await snapshot(page)).toEqual(baseline);
  expect(await preference(page)).toBeNull();
});

test("an unreviewed browser handoff blocks the tour without rewriting its URL or current case", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try a sample investigation", exact: true }).click();
  const baseline = (await snapshot(page))!.case;
  await page.goto(`/#extension=${"a".repeat(32)}&capture=12345678-1234-1234-1234-123456789abc`);
  await expect(page.getByRole("heading", { name: "Review your browser capture", exact: true })).toBeVisible();
  const handoffUrl = page.url();
  await page.getByRole("link", { name: "How this works", exact: true }).click();
  await expect(page.getByRole("button", { name: "Start workspace tour", exact: true })).toBeDisabled();
  await expect(page.getByText("Review or leave the current input before starting a workspace tour.", { exact: true })).toBeVisible();
  await expect(tour(page)).toHaveCount(0);
  expect(page.url()).toBe(handoffUrl);
  expect((await snapshot(page))!.case).toEqual(baseline);
  expect(await preference(page)).toBeNull();
});

test("an unavailable lazy tour leaves the real workspace and input draft recoverable", async ({ page }) => {
  await page.route("**/SpotlightTour.tsx*", route => route.abort("failed"));
  await page.goto("/#view=advanced");
  await page.getByRole("button", { name: "Add an error", exact: true }).click();
  const draft = "HTTP/1.1 503\nA draft that must survive a tour module failure.";
  await page.getByRole("textbox", { name: "Your error or log", exact: true }).fill(draft);
  const baseline = await snapshot(page);
  await page.getByRole("link", { name: "How this works", exact: true }).click();
  await page.getByRole("button", { name: "Start workspace tour", exact: true }).click();
  const fallback = page.getByRole("region", { name: "Workspace tour unavailable", exact: true });
  await expect(fallback).toContainText("Your investigation remains available");
  await expect(tour(page)).toHaveCount(0);
  await expect(page.locator("#active-case")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Your error or log", exact: true })).toHaveValue(draft);
  expect(await snapshot(page)).toEqual(baseline);
  await fallback.getByRole("button", { name: "Close tour", exact: true }).click();
  await expect(fallback).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Advanced Investigation", exact: true })).toBeEnabled();
  expect(await preference(page)).toEqual({ version: 1, status: "skipped" });
  expect(await snapshot(page)).toEqual(baseline);
});

for (const destination of ["Account", "Investigation history"] as const) {
  test(`opening ${destination} exits the tour while preserving the current case`, async ({ page }) => {
    await page.goto("/");
    await enterTour(page);
    await startSteps(page);
    const baseline = await snapshot(page);
    await page.getByRole("button", { name: destination, exact: true }).click();
    await expect(tour(page)).toHaveCount(0);
    expect(await preference(page)).toEqual({ version: 1, status: "skipped" });
    expect(await snapshot(page)).toEqual(baseline);
    if (destination === "Account") await expect(page.getByRole("dialog", { name: "Account and local history", exact: true })).toBeVisible();
    else await expect(page.getByRole("main", { name: "Investigation history", exact: true })).toBeVisible();
  });
}
