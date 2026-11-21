import { expect, test, type Locator, type Page } from "@playwright/test";
import { createDemoCase, getDemoRawEvidence, type DiagnosticCase } from "../../packages/diagnostic-core/src/index.ts";
import { confirmReviewedImport } from "./import-helpers.ts";

interface TabSnapshot { case: DiagnosticCase; persistence: "tab" | "device"; revision: number | null; dirty: boolean }
const snapshot = (page: Page): Promise<TabSnapshot | null> => page.evaluate(() => JSON.parse(sessionStorage.getItem("whyscope.case-session.v1") ?? "null") as TabSnapshot | null);
const fixture = createDemoCase("http", { caseId: "tutorial-contract-case", ownerId: "tutorial-contract-owner", retention: "session" });
const captureText = getDemoRawEvidence(fixture);
const firstQuestion = "Does the existing capture show exactly HTTP 500?";
const nextQuestion = "Does this same existing capture clearly identify the intended request and environment?";

async function openTutorial(page: Page) {
  await page.getByRole("button", { name: "Start the tutorial", exact: true }).click();
  await expect(page.locator("#tutorial-heading")).toBeFocused();
}

async function openCheck(page: Page) {
  const next = page.getByRole("button", { name: "Continue to the check", exact: true });
  await expect(next).toBeDisabled();
  await page.getByRole("button", { name: "Open the sample capture", exact: true }).click();
  await expect(page.getByLabel("Tutorial raw capture", { exact: true })).toHaveText(captureText);
  await next.click();
  await expect(page.getByText(firstQuestion, { exact: true })).toBeVisible();
}

async function noOverflow(page: Page) {
  const widths = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
  expect(widths.document).toBeLessThanOrEqual(widths.viewport);
  expect(widths.body).toBeLessThanOrEqual(widths.viewport);
}

async function tabTo(page: Page, target: Locator) {
  for (let count = 0; count < 18 && !await target.evaluate(element => element === document.activeElement); count++) await page.keyboard.press("Tab");
  await expect(target).toBeFocused();
}

for (const answer of ["No", "Not sure"] as const) {
  test(`tutorial ${answer} keeps uncertainty explicit without creating or uploading a case`, async ({ page }) => {
    await page.goto("/");
    const caseRequests: string[] = [];
    const externalRequests: string[] = [];
    page.on("request", request => {
      const url = new URL(request.url());
      if (url.pathname.startsWith("/api/cases")) caseRequests.push(request.url());
      if (url.protocol.startsWith("http") && url.origin !== new URL(page.url()).origin) externalRequests.push(request.url());
    });
    await openTutorial(page);
    expect(await snapshot(page)).toBeNull();
    await openCheck(page);
    expect(await snapshot(page)).toBeNull();
    await page.getByRole("button", { name: answer, exact: true }).click();
    await expect(page.getByText("The capture remains unresolved", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Try the next check", exact: true })).toHaveCount(0);
    await expect(page.locator("#tutorial-heading")).toBeFocused();
    await expect(page.getByText("Root cause: unknown. A matching error is a clue, not proof of its cause.", { exact: true })).toBeVisible();
    expect(await snapshot(page)).toBeNull();
    expect(caseRequests).toEqual([]);
    expect(externalRequests).toEqual([]);
    await page.getByRole("button", { name: "Back to home", exact: true }).click();
    expect(await snapshot(page)).toBeNull();
    await page.reload();
    await expect(page.getByRole("button", { name: "Start the tutorial", exact: true })).toBeVisible();
    expect(await snapshot(page)).toBeNull();
  });
}

test("tutorial Yes exposes the real context check and confirms only the capture after a second explicit answer", async ({ page }) => {
  await page.goto("/");
  await openTutorial(page);
  await openCheck(page);
  await page.getByRole("button", { name: "Yes", exact: true }).click();
  await expect(page.getByText(nextQuestion, { exact: true })).toBeVisible();
  await expect(page.getByText("The capture check is confirmed", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Try the next check", exact: true }).click();
  await expect(page.getByText(nextQuestion, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Yes", exact: true }).click();
  await expect(page.getByText("The capture check is confirmed", { exact: true })).toBeVisible();
  await expect(page.getByText("Root cause: unknown. A matching error is a clue, not proof of its cause.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Try the next check", exact: true })).toHaveCount(0);
  expect(await snapshot(page)).toBeNull();
  await page.getByRole("button", { name: "Restart tutorial", exact: true }).click();
  await expect(page.getByRole("button", { name: "Continue to the check", exact: true })).toBeDisabled();
  await expect(page.getByText("The capture check is confirmed", { exact: true })).toHaveCount(0);
  await openCheck(page);
  await page.getByRole("button", { name: "Not sure", exact: true }).click();
  await expect(page.getByText("The capture remains unresolved", { exact: true })).toBeVisible();
  expect(await snapshot(page)).toBeNull();
});

test("tutorial practice cannot replace a saved case, its mode, graph filter or unsubmitted drafts", async ({ page }) => {
  await page.goto("/#view=advanced");
  await expect(page.getByRole("button", { name: "Advanced Investigation", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("checkbox", { name: "Keep a private copy on this device until I delete it.", exact: true }).check();
  await page.getByRole("button", { name: "Save a copy on this device", exact: true }).click();
  await expect(page.getByText("Saved on this device", { exact: true })).toBeVisible();
  const checkDraft = "A local note that is not yet an answer.";
  const inputDraft = "HTTP/1.1 503\nAn unsubmitted new capture.";
  await page.getByRole("tab", { name: "Checks", exact: true }).click();
  await page.getByRole("textbox", { name: "Check note (optional)", exact: true }).fill(checkDraft);
  await page.getByRole("button", { name: "Show technical details", exact: true }).click();
  await page.getByRole("button", { name: "Add an error", exact: true }).click();
  await page.getByRole("textbox", { name: "Your error or log", exact: true }).fill(inputDraft);
  await page.getByRole("tab", { name: "Evidence", exact: true }).click();
  const baseline = (await snapshot(page))!;
  expect(baseline.persistence).toBe("device");
  const event = baseline.case.observations.find(record => record.occurredAt !== null)!;
  const time = event.occurredAt!.slice(0, -1);
  await page.locator(".time-controls > summary").click();
  await page.getByLabel("From (UTC)", { exact: true }).fill(time);
  await page.getByLabel("To (UTC)", { exact: true }).fill(time);
  await page.getByRole("checkbox", { name: "Include unknown event times", exact: true }).uncheck();
  await page.getByRole("button", { name: "Apply time filter", exact: true }).click();
  await page.getByRole("region", { name: "Incident timeline", exact: true }).getByRole("button", { name: `Select event: ${event.summary}`, exact: true }).click();
  const beforeUrl = page.url();
  const writes: string[] = [];
  page.on("request", request => { if (request.method() !== "GET" && new URL(request.url()).pathname.startsWith("/api/cases")) writes.push(request.url()); });
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await openTutorial(page);
  await expect(page.getByRole("button", { name: "Explore a fresh sample", exact: true })).toHaveCount(0);
  await openCheck(page);
  await page.getByRole("button", { name: "No", exact: true }).click();
  await expect(page.getByText("The capture remains unresolved", { exact: true })).toBeVisible();
  expect(await snapshot(page)).toEqual(baseline);
  expect(page.url()).toBe(beforeUrl);
  await page.getByRole("button", { name: "Return to current case", exact: true }).click();
  await expect(page.getByRole("button", { name: "Advanced Investigation", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("tab", { name: "Evidence", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByLabel("From (UTC)", { exact: true })).toHaveValue(time);
  await expect(page.locator(".evidence-counts")).toHaveAttribute("data-visible-nodes", "1");
  await expect(page.getByRole("region", { name: "Evidence detail", exact: true })).toHaveAttribute("data-selection-key", `observation:${event.id}`);
  await expect(page.getByRole("textbox", { name: "Your error or log", exact: true })).toHaveValue(inputDraft);
  await page.getByRole("tab", { name: "Checks", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Check note (optional)", exact: true })).toHaveValue(checkDraft);
  await expect(page.getByRole("button", { name: "Explain simply", exact: true })).toBeVisible();
  expect(await snapshot(page)).toEqual(baseline);
  expect(writes).toEqual([]);
  await page.getByRole("button", { name: "Delete saved case", exact: true }).click();
  await expect(page.getByRole("button", { name: "Delete saved case", exact: true })).toHaveCount(0);
});

test("a fresh workspace opened after practice contains no tutorial answers or outcomes", async ({ page }) => {
  await page.goto("/");
  await openTutorial(page);
  await openCheck(page);
  await page.getByRole("button", { name: "Yes", exact: true }).click();
  await page.getByRole("button", { name: "Explore a fresh sample", exact: true }).click();
  await expect(page.getByRole("heading", { name: "API HTTP 500", exact: true })).toBeVisible();
  const value = (await snapshot(page))!.case;
  expect(value.epistemicState).toBe("simulated");
  expect(value.evidence).toHaveLength(8);
  expect(value.evidence[0]!.content).toContain("AUTHORED SIMULATED architecture example");
  expect(value.relations).toHaveLength(5);
  expect(value.stepResults).toEqual([]);
  expect(value.verifications).toEqual([]);
});

test("tutorial handoff to a real error still requires redaction review and creates no practice evidence", async ({ page }) => {
  await page.goto("/");
  await openTutorial(page);
  await openCheck(page);
  await page.getByRole("button", { name: "Not sure", exact: true }).click();
  await page.getByRole("button", { name: "Use my own error", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Your error or log", exact: true })).toBeFocused();
  expect(await snapshot(page)).toBeNull();
  await page.getByRole("textbox", { name: "Your error or log", exact: true }).fill("ERR_CONNECTION_RESET\nAuthorization: Bearer tutorial-handoff-secret");
  await page.getByRole("button", { name: "Investigate this error", exact: true }).click();
  await expect(page.getByLabel("Redacted import preview", { exact: true })).not.toContainText("tutorial-handoff-secret");
  expect(await snapshot(page)).toBeNull();
  await confirmReviewedImport(page);
  await expect(page.getByRole("heading", { name: "Connection reset", exact: true })).toBeVisible();
  const value = (await snapshot(page))!.case;
  expect(value.epistemicState).toBe("derived");
  expect(value.evidence).toHaveLength(1);
  expect(value.relations).toEqual([]);
  expect(value.stepResults).toEqual([]);
});

test("a 390px keyboard user can inspect, answer and leave the tutorial without overflow or a focus trap", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const start = page.getByRole("button", { name: "Start the tutorial", exact: true });
  await expect(start).toBeVisible();
  await tabTo(page, start);
  await expect(start).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(page.locator("#tutorial-heading")).toBeFocused();
  await noOverflow(page);
  await tabTo(page, page.getByRole("button", { name: "Open the sample capture", exact: true }));
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Tutorial raw capture", { exact: true })).toHaveText(captureText);
  await expect(page.getByLabel("Tutorial raw capture", { exact: true })).toBeFocused();
  await noOverflow(page);
  await tabTo(page, page.getByRole("button", { name: "Continue to the check", exact: true }));
  await page.keyboard.press("Enter");
  await expect(page.locator("#tutorial-heading")).toBeFocused();
  await expect(page.getByRole("button", { name: "Not sure", exact: true })).toBeInViewport({ ratio: 1 });
  await tabTo(page, page.getByRole("button", { name: "Not sure", exact: true }));
  await page.keyboard.press("Enter");
  await expect(page.getByText("The capture remains unresolved", { exact: true })).toBeVisible();
  await noOverflow(page);
  await tabTo(page, page.getByRole("button", { name: "Back to home", exact: true }));
  await page.keyboard.press("Enter");
  await expect(page.locator("#start-heading")).toBeFocused();
  expect(await snapshot(page)).toBeNull();
});

test("an unconfirmed save keeps homepage and tutorial entry blocked without losing the working case", async ({ page }) => {
  await page.goto("/#view=advanced");
  await expect(page.getByRole("button", { name: "Advanced Investigation", exact: true })).toHaveAttribute("aria-pressed", "true");
  const before = (await snapshot(page))!;
  await page.route("**/api/cases", async route => {
    if (route.request().method() !== "POST") { await route.continue(); return; }
    await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Controlled unconfirmed save" }) });
  });
  await page.getByRole("checkbox", { name: "Keep a private copy on this device until I delete it.", exact: true }).check();
  await page.getByRole("button", { name: "Save a copy on this device", exact: true }).click();
  await expect(page.getByText("Save not confirmed", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Start", exact: true })).toBeDisabled();
  await page.getByRole("link", { name: "WhyScope home", exact: true }).click();
  await expect(page.getByRole("button", { name: "Start the tutorial", exact: true })).toHaveCount(0);
  await expect(page.locator("#tutorial-heading")).toHaveCount(0);
  expect((await snapshot(page))!.case).toEqual(before.case);
});
