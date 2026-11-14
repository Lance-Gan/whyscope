import { openWorkspace } from "./workspace-helpers.ts";
import { confirmReviewedImport } from "./import-helpers.ts";
import { expect, test, type Page } from "@playwright/test";
import { getActiveStepResults, getCasePlanObservationId, getDiagnosticState, type DiagnosticCase } from "../../packages/diagnostic-core/src/index.ts";

interface TabSnapshot { case: DiagnosticCase; persistence: "tab" | "device"; revision: number | null; dirty: boolean }
const selectedInput = "HTTP/1.1 500 Internal Server Error\nGET /api/controlled-investigation";

async function snapshot(page: Page): Promise<TabSnapshot> {
  return page.evaluate(() => JSON.parse(sessionStorage.getItem("whyscope.case-session.v1") ?? "null") as TabSnapshot);
}

function withoutDisplayMode(value: DiagnosticCase) {
  return { ...value, displayMode: "guided" };
}

async function sameCaseExceptMode(page: Page, expected: DiagnosticCase, mode: "guided" | "advanced") {
  const current = (await snapshot(page)).case;
  expect(current.displayMode).toBe(mode);
  // Includes case identity, exact input/evidence, every permission and consent,
  // source scope, timestamps, answers, undo records, and verification objects.
  expect(withoutDisplayMode(current)).toEqual(withoutDisplayMode(expected));
}

async function beginHttpCase(page: Page) {
  await openWorkspace(page);
  if (!await page.getByRole("textbox", { name: "Your error or log" }).isVisible()) {
    await page.getByRole("button", { name: "Add an error", exact: true }).click();
  }
  await page.getByRole("textbox", { name: "Your error or log" }).fill(selectedInput);
  await page.getByRole("button", { name: "Investigate this error", exact: true }).click();
  await confirmReviewedImport(page);
  await expect(page.getByRole("heading", { name: "API HTTP 500", exact: true })).toBeVisible();
}

async function switchMode(page: Page, mode: "guided" | "advanced") {
  const name = mode === "guided" ? "Guided Diagnosis" : "Advanced Investigation";
  await page.getByRole("button", { name, exact: true }).click();
  await expect(page.getByRole("button", { name, exact: true })).toHaveAttribute("aria-pressed", "true");
}

async function confirmCapture(page: Page) {
  const check = page.getByRole("region", { name: "Current diagnostic check", exact: true });
  await check.getByRole("button", { name: "Yes", exact: true }).click();
  await expect.poll(async () => getActiveStepResults((await snapshot(page)).case).length).toBe(1);
  await check.getByRole("button", { name: "Yes", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Capture check confirmed", exact: true })).toBeVisible();
  const current = (await snapshot(page)).case;
  const observationId = getCasePlanObservationId(current);
  expect(observationId).not.toBeNull();
  expect(getDiagnosticState(current, observationId!).scopedOutcome).toBe("verified");
  expect(getDiagnosticState(current, observationId!).rootCause).toBe("unknown");
  expect(getActiveStepResults(current)).toHaveLength(2);
  expect(current.verifications.length).toBeGreaterThan(0);
  expect(current.verifications.at(-1)!.limitations.join(" ")).toContain("root cause remains unknown");
  return current;
}

test("triage precedes optional modes and one check, its explanation and note survive mode changes", async ({ page }) => {
  const caseWrites: string[] = [];
  page.on("request", request => {
    if (new URL(request.url()).pathname.startsWith("/api/cases") && request.method() !== "GET") caseWrites.push(request.url());
  });
  await beginHttpCase(page);
  await expect(page.getByRole("heading", { name: "Capture summary", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue in Guided", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Open Advanced", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Guided Diagnosis", exact: true })).toHaveCount(0);
  const initial = (await snapshot(page)).case;
  await page.getByRole("button", { name: "Continue in Guided", exact: true }).click();
  await sameCaseExceptMode(page, initial, "guided");
  const check = page.getByRole("region", { name: "Current diagnostic check", exact: true });
  await expect(check).toHaveCount(1);
  const note = "I am reviewing only the supplied capture; no remote system has been checked.";
  await check.getByRole("textbox", { name: "Check note (optional)", exact: true }).fill(note);
  await check.getByRole("button", { name: "Show technical details", exact: true }).click();
  await expect(check.getByRole("button", { name: "Explain simply", exact: true })).toBeVisible();
  await expect(check.getByText("No prior answer required", { exact: true })).toBeVisible();
  await sameCaseExceptMode(page, initial, "guided");
  await check.getByRole("button", { name: "Explain simply", exact: true }).click();
  await expect(check.getByRole("button", { name: "Show technical details", exact: true })).toBeVisible();
  await expect(check.getByText("No prior answer required", { exact: true })).toHaveCount(0);
  for (const mode of ["advanced", "guided", "advanced", "guided"] as const) {
    await switchMode(page, mode);
    if (mode === "advanced") await page.getByRole("tab", { name: "Checks", exact: true }).click();
    await sameCaseExceptMode(page, initial, mode);
    await expect(page.getByLabel("Selected input", { exact: true })).toHaveText(selectedInput);
    await expect(check.getByRole("textbox", { name: "Check note (optional)", exact: true })).toHaveValue(note);
  }
  expect(caseWrites).toEqual([]);
});

test("answers and scoped verification remain identical through repeated mode switches and a tab reload", async ({ page }) => {
  await beginHttpCase(page);
  await page.getByRole("button", { name: "Continue in Guided", exact: true }).click();
  const check = page.getByRole("region", { name: "Current diagnostic check", exact: true });
  await check.getByRole("button", { name: "Yes", exact: true }).click();
  await expect.poll(async () => getActiveStepResults((await snapshot(page)).case).length).toBe(1);
  const answeredOnce = (await snapshot(page)).case;
  for (const mode of ["advanced", "guided", "advanced"] as const) {
    await switchMode(page, mode);
    await sameCaseExceptMode(page, answeredOnce, mode);
  }
  await page.getByRole("tab", { name: "Checks", exact: true }).click();
  await check.getByRole("button", { name: "Yes", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Capture check confirmed", exact: true })).toBeVisible();
  const baseline = (await snapshot(page)).case;
  expect(getActiveStepResults(baseline)).toHaveLength(2);
  const observationId = getCasePlanObservationId(baseline)!;
  expect(getDiagnosticState(baseline, observationId).rootCause).toBe("unknown");
  expect(baseline.verifications.length).toBeGreaterThan(0);
  for (const mode of ["guided", "advanced", "guided", "advanced"] as const) {
    await switchMode(page, mode);
    await sameCaseExceptMode(page, baseline, mode);
    await expect(page.getByLabel("Selected input", { exact: true })).toHaveText(selectedInput);
  }
  const beforeReload = (await snapshot(page)).case;
  await page.reload();
  await expect(page.getByRole("button", { name: "Advanced Investigation", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect((await snapshot(page)).case).toEqual(beforeReload);
  await page.getByRole("tab", { name: "Checks", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Capture check confirmed", exact: true })).toBeVisible();
  await expect(page.getByLabel("Selected input", { exact: true })).toHaveText(selectedInput);
});

test("saved investigation state reopens in another tab with the same identity, permissions and verification", async ({ page, context }) => {
  await beginHttpCase(page);
  await page.getByRole("button", { name: "Continue in Guided", exact: true }).click();
  const originalId = (await snapshot(page)).case.id;
  const checkNote = "A draft note for the existing capture; not yet recorded as an answer.";
  await page.getByRole("textbox", { name: "Check note (optional)", exact: true }).fill(checkNote);
  await page.getByRole("checkbox", { name: "Keep a private copy on this device until I delete it.", exact: true }).check();
  const created = page.waitForResponse(response => new URL(response.url()).pathname === "/api/cases" && response.request().method() === "POST");
  await page.getByRole("button", { name: "Save a copy on this device", exact: true }).click();
  expect((await created).status()).toBe(201);
  await expect(page.getByText("Saved on this device", { exact: true })).toBeVisible();
  expect((await snapshot(page)).case.id).not.toBe(originalId);
  expect((await snapshot(page)).case.stepResults).toHaveLength(0);
  await expect(page.getByRole("textbox", { name: "Check note (optional)", exact: true })).toHaveValue(checkNote);
  await confirmCapture(page);
  // Explicit first save creates a copy. Compare identity after that boundary.
  const durableBaseline = (await snapshot(page)).case;
  expect((await snapshot(page)).persistence).toBe("device");
  for (const mode of ["advanced", "guided", "advanced"] as const) {
    await switchMode(page, mode);
    await sameCaseExceptMode(page, durableBaseline, mode);
  }
  const updated = page.waitForResponse(response => new URL(response.url()).pathname === `/api/cases/${durableBaseline.id}` && response.request().method() === "PUT");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  expect((await updated).status()).toBe(200);
  const persisted = (await snapshot(page)).case;
  const reopened = await context.newPage();
  const loaded = reopened.waitForResponse(response => new URL(response.url()).pathname === `/api/cases/${persisted.id}` && response.request().method() === "GET");
  await reopened.goto(page.url());
  expect((await loaded).status()).toBe(200);
  await expect(reopened.getByRole("button", { name: "Advanced Investigation", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect((await snapshot(reopened)).case).toEqual(persisted);
  expect((await snapshot(reopened)).dirty).toBe(false);
  await expect(reopened.getByText("Unsaved changes", { exact: true })).toHaveCount(0);
  await expect(reopened.getByLabel("Selected input", { exact: true })).toHaveText(selectedInput);
  const restoredUrl = reopened.url();
  await reopened.getByRole("link", { name: "Skip to active case", exact: true }).focus();
  await reopened.keyboard.press("Enter");
  expect(reopened.url()).toBe(restoredUrl);
  await reopened.getByRole("link", { name: "How this works", exact: true }).click();
  await expect(reopened.getByRole("region", { name: "How this works", exact: true })).toBeVisible();
  expect(reopened.url()).toBe(restoredUrl);
  await reopened.getByRole("button", { name: "Close explanation", exact: true }).click();
  expect(reopened.url()).toBe(restoredUrl);
  await reopened.reload();
  await expect(reopened.getByRole("button", { name: "Advanced Investigation", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect((await snapshot(reopened)).case).toEqual(persisted);
  expect((await snapshot(reopened)).dirty).toBe(false);
  await switchMode(reopened, "guided");
  await sameCaseExceptMode(reopened, durableBaseline, "guided");
  await reopened.reload();
  await expect(reopened.getByRole("button", { name: "Guided Diagnosis", exact: true })).toHaveAttribute("aria-pressed", "true");
  await sameCaseExceptMode(reopened, durableBaseline, "guided");
  await expect(reopened.getByRole("heading", { name: "Capture check confirmed", exact: true })).toBeVisible();
  const deleted = reopened.waitForResponse(response => new URL(response.url()).pathname === `/api/cases/${persisted.id}` && response.request().method() === "DELETE");
  await reopened.getByRole("button", { name: "Delete saved case", exact: true }).click();
  expect((await deleted).status()).toBe(204);
});

test("Advanced opens directly and unknown input receives no invented diagnostic plan", async ({ page }) => {
  await page.goto("/#view=advanced");
  await expect(page.getByRole("button", { name: "Advanced Investigation", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("tablist", { name: "Investigation panels", exact: true })).toBeVisible();
  expect((await snapshot(page)).case.stepResults).toHaveLength(0);
  const directlyOpened = (await snapshot(page)).case;
  await page.getByRole("button", { name: "Back to initial triage", exact: true }).click();
  // Exercise a new fragment on an already loaded page, not just a cold URL.
  await page.goto("/#view=advanced");
  await expect(page.getByRole("button", { name: "Advanced Investigation", exact: true })).toHaveAttribute("aria-pressed", "true");
  await sameCaseExceptMode(page, directlyOpened, "advanced");
  const unknown = "A blue square appeared and I cannot tell what happened.";
  await page.getByRole("button", { name: "Back to initial triage", exact: true }).click();
  await page.getByRole("button", { name: "Add an error", exact: true }).click();
  await page.getByRole("textbox", { name: "Your error or log" }).fill(unknown);
  await page.getByRole("button", { name: "Investigate this error", exact: true }).click();
  await confirmReviewedImport(page);
  await expect(page.getByRole("heading", { name: "More context needed", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Open Advanced", exact: true }).click();
  await page.getByRole("tab", { name: "Checks", exact: true }).click();
  const baseline = (await snapshot(page)).case;
  expect(getCasePlanObservationId(baseline)).toBeNull();
  expect(baseline.steps).toHaveLength(0);
  expect(baseline.stepResults).toHaveLength(0);
  expect(baseline.verifications).toHaveLength(0);
  await expect(page.getByRole("button", { name: "Yes", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "No", exact: true })).toHaveCount(0);
  for (const mode of ["guided", "advanced", "guided"] as const) {
    await switchMode(page, mode);
    await sameCaseExceptMode(page, baseline, mode);
  }
  await expect(page.getByLabel("Selected input", { exact: true })).toHaveText(unknown);
});

test("a delayed saved-case restore keeps persistence actions unavailable until the actual case arrives", async ({ page, context }) => {
  await beginHttpCase(page);
  await page.getByRole("button", { name: "Continue in Guided", exact: true }).click();
  await page.getByRole("checkbox", { name: "Keep a private copy on this device until I delete it.", exact: true }).check();
  const created = page.waitForResponse(response => new URL(response.url()).pathname === "/api/cases" && response.request().method() === "POST");
  await page.getByRole("button", { name: "Save a copy on this device", exact: true }).click();
  expect((await created).status()).toBe(201);
  const saved = await snapshot(page);
  const reopened = await context.newPage();
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const casePath = `/api/cases/${saved.case.id}`;
  const requested = reopened.waitForRequest(request => new URL(request.url()).pathname === casePath && request.method() === "GET");
  await reopened.route(`**${casePath}`, async route => {
    if (route.request().method() === "GET") await gate;
    await route.continue();
  });
  await reopened.goto(page.url());
  try {
    await requested;
    await expect(reopened.getByRole("button", { name: "Save a copy on this device", exact: true })).toBeDisabled();
    await expect(reopened.getByRole("button", { name: "Reload saved copy", exact: true })).toHaveCount(0);
    await expect(reopened.getByRole("button", { name: "Delete saved case", exact: true })).toHaveCount(0);
    await expect(reopened.getByRole("button", { name: "Guided Diagnosis", exact: true })).toBeDisabled();
    expect((await snapshot(reopened)).case.id).not.toBe(saved.case.id);
  } finally { release(); }
  await expect(reopened.getByText("Saved on this device", { exact: true })).toBeVisible();
  expect((await snapshot(reopened)).case).toEqual(saved.case);
  expect((await snapshot(reopened)).dirty).toBe(false);
  await expect(reopened.getByRole("button", { name: "Save changes", exact: true })).toBeEnabled();
  await expect(reopened.getByRole("button", { name: "Reload saved copy", exact: true })).toBeEnabled();
  await expect(reopened.getByRole("button", { name: "Delete saved case", exact: true })).toBeEnabled();
  const deleted = reopened.waitForResponse(response => new URL(response.url()).pathname === casePath && response.request().method() === "DELETE");
  await reopened.getByRole("button", { name: "Delete saved case", exact: true }).click();
  expect((await deleted).status()).toBe(204);
});

for (const answer of ["No", "Not sure"] as const) {
  test(`${answer} remains unresolved and undo retains its audit record across modes`, async ({ page }) => {
    await beginHttpCase(page);
    await page.getByRole("button", { name: "Continue in Guided", exact: true }).click();
    await page.getByRole("region", { name: "Current diagnostic check", exact: true }).getByRole("button", { name: answer, exact: true }).click();
    await expect(page.getByRole("heading", { name: "Capture remains unresolved", exact: true })).toBeVisible();
    const answered = (await snapshot(page)).case;
    expect(getActiveStepResults(answered)).toHaveLength(1);
    expect(getActiveStepResults(answered)[0]!.answer).toBe(answer === "No" ? "no" : "unknown");
    expect(answered.status).toBe("unresolved");
    expect(getDiagnosticState(answered, getCasePlanObservationId(answered)!).rootCause).toBe("unknown");
    await switchMode(page, "advanced");
    await sameCaseExceptMode(page, answered, "advanced");
    await page.getByRole("tab", { name: "Checks", exact: true }).click();
    await page.getByRole("button", { name: "Undo answer 1", exact: true }).click();
    const undone = (await snapshot(page)).case;
    expect(getActiveStepResults(undone)).toHaveLength(0);
    expect(undone.stepResults).toHaveLength(answered.stepResults.length + 1);
    expect(undone.stepResults.slice(0, answered.stepResults.length)).toEqual(answered.stepResults);
    expect(undone.stepResults.at(-1)!.action).toBe("undo");
    expect(undone.verifications).toEqual(answered.verifications);
    await page.getByRole("tab", { name: "History", exact: true }).click();
    await expect(page.getByRole("region", { name: "Diagnostic history", exact: true })).toBeVisible();
    await switchMode(page, "guided");
    await sameCaseExceptMode(page, undone, "guided");
    await expect(page.getByRole("region", { name: "Current diagnostic check", exact: true })).toBeVisible();
    await page.reload();
    await sameCaseExceptMode(page, undone, "guided");
  });
}

test("mobile mode controls and check explanations work with the keyboard without horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await beginHttpCase(page);
  const start = page.getByRole("button", { name: "Continue in Guided", exact: true });
  await start.focus();
  await page.keyboard.press("Enter");
  const guided = page.getByRole("button", { name: "Guided Diagnosis", exact: true });
  const advanced = page.getByRole("button", { name: "Advanced Investigation", exact: true });
  await guided.focus();
  await page.keyboard.press("Tab");
  await expect(advanced).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(advanced).toHaveAttribute("aria-pressed", "true");
  const checksTab = page.getByRole("tab", { name: "Checks", exact: true });
  await checksTab.focus();
  await page.keyboard.press("Enter");
  const check = page.getByRole("region", { name: "Current diagnostic check", exact: true });
  await check.getByRole("button", { name: "Show technical details", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(check.getByRole("button", { name: "Explain simply", exact: true })).toBeVisible();
  for (const mode of ["advanced", "guided"] as const) {
    await switchMode(page, mode);
    const width = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
    expect(width.document).toBeLessThanOrEqual(width.viewport);
    expect(width.body).toBeLessThanOrEqual(width.viewport);
  }
});

test("finishing a save preserves a newer return to initial triage", async ({ page }) => {
  await page.goto("/#view=advanced");
  await expect(page.getByRole("button", { name: "Advanced Investigation", exact: true })).toHaveAttribute("aria-pressed", "true");
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/cases", async route => { await held; await route.continue(); });
  await page.getByRole("checkbox", { name: "Keep a private copy on this device until I delete it." }).check();
  await page.getByRole("button", { name: "Save a copy on this device", exact: true }).click();
  await page.getByRole("button", { name: "Back to initial triage", exact: true }).click();
  release();
  await expect(page.getByRole("button", { name: "Save changes", exact: true })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Continue in Guided", exact: true })).toBeVisible();
  expect(new URL(page.url()).hash).toContain("case=");
  expect(new URL(page.url()).hash).not.toContain("view=");
  await page.getByRole("button", { name: "Delete saved case", exact: true }).click();
});
