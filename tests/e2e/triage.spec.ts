import { openWorkspace } from "./workspace-helpers.ts";
import { confirmReviewedImport } from "./import-helpers.ts";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { createDemoCase, parseDiagnosticCase, type DiagnosticCase } from "../../packages/diagnostic-core/src/index.ts";

async function openRawCapture(page: Page) {
  const collection = page.locator("details.original-capture");
  if (await collection.count() && !await collection.evaluate(element => (element as HTMLDetailsElement).open)) {
    await collection.locator(":scope > summary").click();
  }
  await page.getByText("Open raw capture", { exact: true }).click();
}

interface TabSnapshot {
  case: DiagnosticCase;
  persistence: "tab" | "device";
  revision: number | null;
}

async function tabSnapshot(page: Page): Promise<TabSnapshot> {
  return page.evaluate(() => JSON.parse(sessionStorage.getItem("whyscope.case-session.v1") ?? "null") as TabSnapshot);
}

async function openIntake(page: Page) {
  if (!await page.getByRole("textbox", { name: "Your error or log" }).isVisible()) {
    await page.getByRole("button", { name: "Add an error", exact: true }).click();
  }
}

async function tabTo(page: Page, target: Locator) {
  for (let press = 0; press < 12 && !await target.evaluate(element => element === document.activeElement); press++) {
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}

async function investigate(page: Page, input: string) {
  await openIntake(page);
  await page.getByRole("textbox", { name: "Your error or log" }).fill(input);
  await page.getByRole("button", { name: "Investigate this error", exact: true }).click();
  await confirmReviewedImport(page);
}

test("the first case is interactive without registration and every example is clearly simulated", async ({ page }) => {
  const contentWrites: string[] = [];
  page.on("request", request => {
    if (new URL(request.url()).pathname.startsWith("/api/cases") && request.method() !== "GET") contentWrites.push(request.url());
  });
  await openWorkspace(page);
  await expect(page.getByRole("heading", { name: "Investigation workspace" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "API HTTP 500", exact: true })).toBeVisible();
  await openIntake(page);
  await expect(page.getByRole("textbox", { name: "Your error or log" })).toBeEnabled();
  await expect(page.getByRole("button", { name: /sign in|sign up|register/i })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Save a copy on this device", exact: true })).toBeDisabled();
  for (const title of ["Connection reset", "JavaScript TypeError", "API HTTP 500"]) {
    await page.getByRole("button", { name: title, exact: true }).click();
    await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
    await expect(page.locator("#active-case > .case-header .badge")).toHaveText("Simulated");
    await expect(page.getByRole("heading", { name: "Capture summary", exact: true })).toBeVisible();
    if (!await page.locator(".triage-limits").evaluate(element => (element as HTMLDetailsElement).open)) await page.locator(".triage-limits > summary").click();
    await expect(page.getByRole("heading", { name: "What remains unknown", exact: true })).toBeVisible();
    await expect(page.locator("#fixture-summary")).not.toBeEmpty();
    await expect(page.locator("#fixture-check")).not.toBeEmpty();
    await openRawCapture(page);
    await expect(page.getByRole("region", { name: "Case evidence" }).locator("pre").first()).toBeVisible();
    const snapshot = await tabSnapshot(page);
    expect(snapshot.case.epistemicState).toBe("simulated");
    expect(snapshot.case.verifications).toHaveLength(0);
  }
  expect(contentWrites).toEqual([]);
});

test("supplied text goes through the classifier and unrecognized input keeps its uncertainty", async ({ page }) => {
  await openWorkspace(page);
  await openIntake(page);
  await page.getByRole("button", { name: "Investigate this error", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Add an error message");
  await expect(page.getByRole("heading", { name: "API HTTP 500", exact: true })).toBeVisible();
  await investigate(page, "HTTP/1.1 500 Internal Server Error\nGET /api/report");
  await expect(page.getByRole("heading", { name: "API HTTP 500", exact: true })).toBeVisible();
  await expect(page.locator("#active-case > .case-header .badge")).toHaveText("User-supplied");
  await expect(page.locator("#fixture-summary")).toContainText("500");
  let snapshot = await tabSnapshot(page);
  expect(snapshot.case.observations[0]?.kind).toBe("http");
  expect(snapshot.case.epistemicState).not.toBe("simulated");
  expect(snapshot.case.status).not.toBe("verified");
  expect(snapshot.case.verifications).toHaveLength(0);
  const unrecognized = "The save button seems quiet after I click it.";
  await investigate(page, unrecognized);
  await expect(page.getByRole("heading", { name: "More context needed", exact: true })).toBeVisible();
  await expect(page.locator("#fixture-summary")).not.toBeEmpty();
  await expect(page.locator("#fixture-check")).not.toBeEmpty();
  await openRawCapture(page);
  await expect(page.getByLabel("Raw evidence 1", { exact: true })).toHaveText(unrecognized);
  snapshot = await tabSnapshot(page);
  expect(snapshot.case.observations[0]?.kind).toBe("unknown");
  expect(snapshot.case.status).not.toBe("verified");
  expect(snapshot.case.verifications).toHaveLength(0);
});

test("malicious capture markup is rejected without executing or caching its secrets", async ({ page }) => {
  const dialogs: string[] = [];
  const injectedRequests: string[] = [];
  page.on("dialog", dialog => { dialogs.push(dialog.message()); void dialog.dismiss(); });
  page.on("request", request => { if (request.url().includes("/injected-image")) injectedRequests.push(request.url()); });
  await openWorkspace(page);
  const before = await tabSnapshot(page);
  const markup = '<img src="/injected-image" onerror="document.body.dataset.injected=\'yes\'">';
  const input = ["HTTP/1.1 500 Internal Server Error", markup, "Authorization: Bearer e2e-secret-never-store", "Cookie: session=e2e-cookie-never-store"].join("\n");
  await openIntake(page);
  await page.getByRole("textbox", { name: "Your error or log" }).fill(input);
  await page.getByRole("button", { name: "Investigate this error", exact: true }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Review imported capture", exact: true })).toHaveCount(0);
  await expect(page.locator("#active-case img")).toHaveCount(0);
  await expect(page.locator("body")).not.toHaveAttribute("data-injected", "yes");
  expect(dialogs).toEqual([]);
  expect(injectedRequests).toEqual([]);
  expect(await tabSnapshot(page)).toEqual(before);
  for (const secret of ["e2e-secret-never-store", "e2e-cookie-never-store"]) {
    expect(JSON.stringify(await tabSnapshot(page))).not.toContain(secret);
    await expect(page.getByRole("alert")).not.toContainText(secret);
  }
});

test("keyboard users can reach the intake, submit it and open evidence", async ({ page }) => {
  await openWorkspace(page);
  // Entering the sample now focuses its heading; start the workspace tab-order check at its skip link.
  await page.getByRole("link", { name: "Skip to active case", exact: true }).focus();
  await expect(page.getByRole("link", { name: "Skip to active case", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "WhyScope home", exact: true })).toBeFocused();
  await tabTo(page, page.getByRole("link", { name: "How this works", exact: true }));
  await tabTo(page, page.getByRole("button", { name: "Add an error", exact: true }));
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("textbox", { name: "Your error or log" })).toBeFocused();
  await page.keyboard.insertText("HTTP/1.1 500 Internal Server Error");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Investigate this error", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  const review = page.getByRole("dialog", { name: "Review imported capture", exact: true });
  await expect(review).toBeVisible();
  await tabTo(page, review.getByRole("checkbox", { name: "I reviewed the redacted capture.", exact: true }));
  await page.keyboard.press("Space");
  await tabTo(page, review.getByRole("button", { name: "Use reviewed capture", exact: true }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "API HTTP 500", exact: true })).toBeFocused();
  await tabTo(page, page.locator("summary").filter({ hasText: "Open raw capture" }));
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Raw evidence 1", { exact: true })).toBeVisible();
});

for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
  test(`triage and expanded evidence fit a ${viewport.width}px viewport`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openWorkspace(page);
    await page.getByRole("button", { name: "API HTTP 500", exact: true }).click();
    await openRawCapture(page);
    await expect(page.getByLabel("Raw evidence 1", { exact: true })).toBeVisible();
    await openIntake(page);
    await expect(page.getByRole("textbox", { name: "Your error or log" })).toBeVisible();
    const width = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
    expect(width.document).toBeLessThanOrEqual(width.viewport);
    expect(width.body).toBeLessThanOrEqual(width.viewport);
    const intake = await page.getByRole("textbox", { name: "Your error or log" }).boundingBox();
    expect(intake).not.toBeNull();
    expect(intake!.x).toBeGreaterThanOrEqual(0);
    expect(intake!.x + intake!.width).toBeLessThanOrEqual(viewport.width);
  });
}

test("reloading the tab preserves the same unsaved case and evidence", async ({ page }) => {
  await openWorkspace(page);
  await investigate(page, "TypeError: Cannot read properties of undefined (reading 'title')\n    at renderExample (controlled-example.js:4:8)");
  await expect(page.getByRole("heading", { name: "JavaScript TypeError", exact: true })).toBeVisible();
  const before = await tabSnapshot(page);
  expect(before.persistence).toBe("tab");
  await page.reload();
  await expect(page.getByRole("heading", { name: "JavaScript TypeError", exact: true })).toBeVisible();
  const after = await tabSnapshot(page);
  expect(after.case).toEqual(before.case);
  expect(after.revision).toBeNull();
  await expect(page.getByText("Available in this tab", { exact: true })).toBeVisible();
  await openRawCapture(page);
  await expect(page.getByLabel("Raw evidence 1", { exact: true })).toHaveText(before.case.evidence[0]!.content);
});

for (const condition of ["empty", "revoked"] as const) {
  test(`a valid ${condition} cached case renders useful triage without a browser exception`, async ({ page }) => {
    // Authored boundary specimens: these edits do not describe a live revocation.
    const value = createDemoCase("connection", { caseId: `case-ui-${condition}`, ownerId: "ui-boundary-fixture", retention: "session", recordedAt: new Date().toISOString() });
    if (condition === "empty") {
      for (const key of ["dataSources", "observations", "evidence", "relations", "hypotheses", "steps", "stepResults", "verifications"] as const) value[key] = [];
    } else {
      for (const source of value.dataSources) source.revokedAt = value.updatedAt;
    }
    const checked = parseDiagnosticCase(value);
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.addInitScript(cachedCase => {
      sessionStorage.setItem("whyscope.case-session.v1", JSON.stringify({ version: 1, case: cachedCase, persistence: "tab", revision: null, dirty: true, pendingSave: null }));
    }, checked);
    await openWorkspace(page);
    await expect(page.getByRole("heading", { name: "Capture summary", exact: true })).toBeVisible();
    await expect(page.locator("#fixture-summary")).not.toBeEmpty();
    await expect(page.locator("#fixture-check")).not.toBeEmpty();
    if (condition === "empty") {
      await expect(page.getByRole("heading", { name: "More context needed", exact: true })).toBeVisible();
      await expect(page.locator("#fixture-summary")).toContainText("No diagnostic capture");
    } else {
      if (!await page.locator(".triage-limits").evaluate(element => (element as HTMLDetailsElement).open)) await page.locator(".triage-limits > summary").click();
      await expect(page.getByText("The source is revoked. Retained records do not establish the system’s current state.", { exact: true })).toBeVisible();
      for (const answer of ["Yes", "No", "Not sure"]) {
        await expect(page.getByRole("region", { name: "Current diagnostic check", exact: true }).getByRole("button", { name: answer, exact: true })).toBeDisabled();
      }
    }
    expect((await tabSnapshot(page)).case).toEqual(checked);
    expect(errors).toEqual([]);
  });
}

test("saving the active demo preserves an unsubmitted input draft", async ({ page }) => {
  await openWorkspace(page);
  const before = await tabSnapshot(page);
  const draft = "HTTP/1.1 503 Service Unavailable\nThis is a new draft, not the active case.";
  await openIntake(page);
  await page.getByRole("textbox", { name: "Your error or log" }).fill(draft);
  await page.getByRole("checkbox", { name: "Keep a private copy on this device until I delete it.", exact: true }).check();
  const savedResponse = page.waitForResponse(response => new URL(response.url()).pathname === "/api/cases" && response.request().method() === "POST");
  await page.getByRole("button", { name: "Save a copy on this device", exact: true }).click();
  const response = await savedResponse;
  expect(response.status()).toBe(201);
  expect(response.request().postData()).not.toContain("This is a new draft");
  await expect(page.getByText("Saved on this device", { exact: true })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Your error or log" })).toHaveValue(draft);
  await expect(page.getByRole("heading", { name: "API HTTP 500", exact: true })).toBeVisible();
  expect((await tabSnapshot(page)).case.evidence.map(record => record.content)).toEqual(before.case.evidence.map(record => record.content));
  await page.getByRole("button", { name: "Delete saved case", exact: true }).click();
  await expect(page.getByRole("button", { name: "Delete saved case", exact: true })).toHaveCount(0);
});

test("explicit consent saves a new same-origin copy that can be reopened from the server and deleted", async ({ page, context }) => {
  await openWorkspace(page);
  await investigate(page, "HTTP/1.1 500 Internal Server Error\nGET /api/controlled-example");
  const before = await tabSnapshot(page);
  const save = page.getByRole("button", { name: "Save a copy on this device", exact: true });
  await expect(save).toBeDisabled();
  await page.getByRole("checkbox", { name: "Keep a private copy on this device until I delete it.", exact: true }).check();
  const savedResponse = page.waitForResponse(response => new URL(response.url()).pathname === "/api/cases" && response.request().method() === "POST");
  await save.click();
  const response = await savedResponse;
  expect(response.status()).toBe(201);
  expect(new URL(response.url()).origin).toBe(new URL(page.url()).origin);
  expect((await response.request().allHeaders())["origin"]).toBe(new URL(page.url()).origin);
  await expect(page.getByText("Saved on this device", { exact: true })).toBeVisible();
  const saved = await tabSnapshot(page);
  expect(saved.persistence).toBe("device");
  expect(saved.case.id).not.toBe(before.case.id);
  expect(saved.case.evidence.map(record => record.content)).toEqual(before.case.evidence.map(record => record.content));
  expect(saved.case.dataSources.every(source => source.retention === "until-deleted")).toBe(true);
  expect(new URLSearchParams(new URL(page.url()).hash.slice(1)).get("case")).toBe(saved.case.id);

  // A new tab has no sessionStorage copy. This exercises the actual GET boundary.
  const reopened = await context.newPage();
  const loadedResponse = reopened.waitForResponse(item => new URL(item.url()).pathname === `/api/cases/${saved.case.id}` && item.request().method() === "GET");
  await reopened.goto(page.url());
  expect((await loadedResponse).status()).toBe(200);
  await expect(reopened.getByRole("heading", { name: "API HTTP 500", exact: true })).toBeVisible();
  await expect(reopened.getByText("Saved on this device", { exact: true })).toBeVisible();
  expect((await tabSnapshot(reopened)).case).toEqual(saved.case);
  const reloadedResponse = reopened.waitForResponse(item => new URL(item.url()).pathname === `/api/cases/${saved.case.id}` && item.request().method() === "GET");
  await reopened.getByRole("button", { name: "Reload saved copy", exact: true }).click();
  expect((await reloadedResponse).status()).toBe(200);
  expect((await tabSnapshot(reopened)).case).toEqual(saved.case);
  // Another tab advances the revision. A stale write must fail, and explicit
  // reload must retrieve that revision before this tab can delete the copy.
  const updatedResponse = page.waitForResponse(item => new URL(item.url()).pathname === `/api/cases/${saved.case.id}` && item.request().method() === "PUT");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  expect((await updatedResponse).status()).toBe(200);
  expect((await tabSnapshot(page)).revision).toBe(2);
  const conflictResponse = reopened.waitForResponse(item => new URL(item.url()).pathname === `/api/cases/${saved.case.id}` && item.request().method() === "PUT");
  await reopened.getByRole("button", { name: "Save changes", exact: true }).click();
  expect((await conflictResponse).status()).toBe(409);
  await expect(reopened.getByRole("alert")).toContainText("changed in another tab");
  expect((await tabSnapshot(reopened)).case).toEqual(saved.case);
  expect((await tabSnapshot(reopened)).revision).toBe(1);
  const recoveredResponse = reopened.waitForResponse(item => new URL(item.url()).pathname === `/api/cases/${saved.case.id}` && item.request().method() === "GET");
  await reopened.getByRole("button", { name: "Reload saved copy", exact: true }).click();
  expect((await recoveredResponse).status()).toBe(200);
  await expect(reopened.getByRole("alert")).toHaveCount(0);
  expect((await tabSnapshot(reopened)).revision).toBe(2);
  await reopened.reload();
  await expect(reopened.getByRole("heading", { name: "API HTTP 500", exact: true })).toBeVisible();
  expect((await tabSnapshot(reopened)).case).toEqual(saved.case);
  const deletedResponse = reopened.waitForResponse(item => new URL(item.url()).pathname === `/api/cases/${saved.case.id}` && item.request().method() === "DELETE");
  await reopened.getByRole("button", { name: "Delete saved case", exact: true }).click();
  expect((await deletedResponse).status()).toBe(204);
  await expect(reopened.getByRole("heading", { name: "API HTTP 500", exact: true })).toBeVisible();
  await expect(reopened.getByRole("button", { name: "Delete saved case", exact: true })).toHaveCount(0);
  expect(new URL(reopened.url()).hash).toBe("");
  expect((await tabSnapshot(reopened)).case.id).not.toBe(saved.case.id);
  const missingStatus = await reopened.evaluate(async id => (await fetch(`/api/cases/${id}`, { credentials: "same-origin" })).status, saved.case.id);
  expect(missingStatus).toBe(404);
});

test("a pending save exposes loading and a failed save preserves the working case without fake success", async ({ page }) => {
  await openWorkspace(page);
  await investigate(page, "HTTP/1.1 500 Internal Server Error\nGET /api/unsaved-example");
  const before = await tabSnapshot(page);
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let intercepted!: () => void;
  let pendingCaseId = "";
  const attempted = new Promise<void>(resolve => { intercepted = resolve; });
  await page.route("**/api/cases", async route => {
    if (route.request().method() !== "POST") { await route.continue(); return; }
    pendingCaseId = (route.request().postDataJSON() as DiagnosticCase).id;
    intercepted();
    await gate;
    await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "untrusted-backend-detail-do-not-display" }) });
  });
  await page.getByRole("checkbox", { name: "Keep a private copy on this device until I delete it.", exact: true }).check();
  await page.getByRole("button", { name: "Save a copy on this device", exact: true }).click();
  try {
    await attempted;
    await expect(page.getByRole("button", { name: "Working…", exact: true })).toBeDisabled();
    await expect(page.getByRole("status")).toContainText("Updating your local case…");
    await expect(page.getByRole("textbox", { name: "Your error or log" })).toBeDisabled();
    await expect(page.getByLabel("Choose a diagnostic file", { exact: true })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Clear this tab", exact: true })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Connection reset", exact: true })).toBeDisabled();
    expect((await tabSnapshot(page)).case).toEqual(before.case);
  } finally { release(); }
  await expect(page.getByRole("alert")).toContainText("local save service is unavailable");
  await expect(page.getByRole("alert")).not.toContainText("untrusted-backend-detail-do-not-display");
  await expect(page.getByText("Saved on this device", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Delete saved case", exact: true })).toHaveCount(0);
  await expect(page.getByText("Save not confirmed", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Retry save", exact: true })).toBeEnabled();
  await expect(page.getByRole("textbox", { name: "Your error or log" })).toBeDisabled();
  await expect(page.getByLabel("Choose a diagnostic file", { exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Clear this tab", exact: true })).toBeDisabled();
  const after = await tabSnapshot(page);
  expect(after.case).toEqual(before.case);
  expect(after.persistence).toBe("tab");
  expect(new URL(page.url()).hash).toBe("");
  const absentCandidate = page.waitForResponse(response => new URL(response.url()).pathname === `/api/cases/${pendingCaseId}` && response.request().method() === "GET");
  await page.getByRole("button", { name: "Discard pending save", exact: true }).click();
  expect((await absentCandidate).status()).toBe(404);
  await expect(page.getByRole("heading", { name: "API HTTP 500", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Retry save", exact: true })).toHaveCount(0);
  await openIntake(page);
  await expect(page.getByRole("textbox", { name: "Your error or log" })).toBeEnabled();
});

test("unavailable session service leaves local investigation usable and does not upload a case", async ({ page }) => {
  const writes: string[] = [];
  page.on("request", request => {
    if (new URL(request.url()).pathname.startsWith("/api/cases")) writes.push(request.url());
  });
  await page.route("**/api/session", route => route.abort("connectionfailed"));
  await openWorkspace(page);
  await expect(page.getByRole("status").filter({ hasText: "local save service is unavailable" })).toBeVisible();
  await page.getByRole("button", { name: "JavaScript TypeError", exact: true }).click();
  await expect(page.getByRole("heading", { name: "JavaScript TypeError", exact: true })).toBeVisible();
  await investigate(page, "HTTP/1.1 500 Internal Server Error");
  const before = await tabSnapshot(page);
  await page.getByRole("checkbox", { name: "Keep a private copy on this device until I delete it.", exact: true }).check();
  await page.getByRole("button", { name: "Save a copy on this device", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("current case remains in this tab");
  expect((await tabSnapshot(page)).case).toEqual(before.case);
  await expect(page.getByRole("heading", { name: "API HTTP 500", exact: true })).toBeVisible();
  await expect(page.getByText("Saved on this device", { exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: "API HTTP 500", exact: true })).toBeVisible();
  expect((await tabSnapshot(page)).case).toEqual(before.case);
  expect(writes).toEqual([]);
});
