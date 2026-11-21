import { openWorkspace } from "./workspace-helpers.ts";
import { confirmReviewedImport } from "./import-helpers.ts";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { createDemoCase, getActiveStepResults, getCasePlanObservationId, getDiagnosticState, parseDiagnosticCase, type DiagnosticCase } from "../../packages/diagnostic-core/src/index.ts";

async function openRawCapture(page: Page) {
  const collection = page.locator("details.original-capture");
  if (await collection.count() && !await collection.evaluate(element => (element as HTMLDetailsElement).open)) {
    await collection.locator(":scope > summary").click();
  }
  await page.getByText("Open raw capture", { exact: true }).click();
}

async function currentCase(page: Page): Promise<DiagnosticCase> {
  return page.evaluate(() => (JSON.parse(sessionStorage.getItem("whyscope.case-session.v1") ?? "null") as { case: DiagnosticCase }).case);
}

async function expectNoOverflow(page: Page) {
  const width = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
  expect(width.document).toBeLessThanOrEqual(width.viewport);
  expect(width.body).toBeLessThanOrEqual(width.viewport);
}

test("a simple error offers its actual diagnostic path without a synthetic graph", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWorkspace(page);
  await page.getByRole("button", { name: "Connection reset", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Investigation workspace", exact: true })).toBeInViewport();
  await expect(page.getByRole("heading", { name: "Connection reset", exact: true })).toBeInViewport();
  await expect(page.getByRole("region", { name: "Current diagnostic check", exact: true })).toBeInViewport();
  await expect(page.locator(".decision-steps")).toBeInViewport();
  await expect(page.getByRole("button", { name: "Continue in Guided", exact: true })).toBeInViewport();
  await expect(page.getByRole("button", { name: "Open Advanced", exact: true })).toBeInViewport();
  await expect(page.getByRole("button", { name: "API HTTP 500", exact: true })).toBeInViewport();
  const before = await currentCase(page);
  expect(before.relations).toHaveLength(0);
  expect(before.evidence).toHaveLength(1);
  await expect(page.locator(".react-flow__node, .react-flow__edge")).toHaveCount(0);
  await openRawCapture(page);
  await expect(page.getByLabel("Raw evidence 1", { exact: true })).toHaveText(before.evidence[0]!.content);
  expect(await currentCase(page)).toEqual(before);
  await expectNoOverflow(page);
});

test("the controlled HTTP demonstration connects its actual graph, timeline and source inspector immediately", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const uploads: string[] = [];
  page.on("request", request => {
    if (new URL(request.url()).pathname.startsWith("/api/cases") && request.method() !== "GET") uploads.push(request.url());
  });
  await openWorkspace(page);
  await expect(page.getByRole("heading", { name: "API HTTP 500", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add an error", exact: true })).toBeInViewport();
  await expect(page.getByRole("textbox", { name: "Your error or log" })).toBeHidden();
  const workspace = page.getByRole("region", { name: "Evidence workspace", exact: true });
  const timeline = page.getByRole("region", { name: "Incident timeline", exact: true });
  const inspector = page.getByRole("region", { name: "Evidence detail", exact: true });
  await expect(workspace).toBeVisible();
  await expect(page.locator(".evidence-graph")).toBeInViewport();
  await expect(timeline).toBeInViewport();
  await expect(inspector).toBeInViewport();
  // Choosing a specific controlled fixture does not replay first-use guidance.
  await expect(page.getByRole("button", { name: "Hide guide", exact: true })).toHaveCount(0);
  await expect(timeline.getByRole("button", { name: /^Select event:/ }).first()).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("heading", { name: "Capture summary", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue in Guided", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Guided Diagnosis", exact: true })).toHaveCount(0);
  const before = await currentCase(page);
  expect(before.epistemicState).toBe("simulated");
  expect(before.observations).toHaveLength(3);
  expect(before.evidence).toHaveLength(3);
  expect(before.relations.map(relation => relation.kind)).toEqual(["computed", "computed"]);
  expect(before.stepResults).toHaveLength(0);
  expect(before.verifications).toHaveLength(0);
  expect(before.relations).toHaveLength(2);
  await expect(page.locator(".react-flow__node")).toHaveCount(3);
  await expect(page.locator(".react-flow__edge")).toHaveCount(2);
  await expect(inspector).toHaveAttribute("data-selection-key", `observation:${before.observations[0]!.id}`);
  const event = before.observations.find(observation => observation.occurredAt !== null)!;
  await timeline.getByRole("button", { name: `Select event: ${event.summary}`, exact: true }).click();
  await expect(inspector).toHaveAttribute("data-selection-key", `observation:${event.id}`);
  await expect(page.locator(`.react-flow__node[data-id="observation:${event.id}"]`)).toHaveClass(/selected/);
  const evidence = before.evidence.find(record => event.evidenceIds.includes(record.id))!;
  const source = inspector.locator(`.raw-source[data-evidence-id="${evidence.id}"]`);
  if (!await source.evaluate(element => (element as HTMLDetailsElement).open)) {
    await source.locator(":scope > summary").click();
  }
  await expect(inspector.getByLabel(`Raw evidence ${evidence.id}`, { exact: true })).toHaveText(evidence.content);
  expect(await currentCase(page)).toEqual(before);
  expect(uploads).toEqual([]);
  await expectNoOverflow(page);
});

test("mobile intake expands with the keyboard without losing a draft or changing the active case", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openWorkspace(page);
  const toggle = page.locator('button[aria-controls="intake-content"]');
  await expect(toggle).toHaveAccessibleName("Add an error");
  const input = page.locator("#error-input");
  await expect(toggle).toBeInViewport();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(input).toBeHidden();
  await expect(page.getByRole("heading", { name: "API HTTP 500", exact: true })).toBeInViewport();
  const before = await currentCase(page);
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(toggle).toHaveAccessibleName("Close input");
  await page.keyboard.press("Tab");
  await expect(input).toBeFocused();
  const draft = "ERR_CONNECTION_RESET\nA controlled input typed for layout verification.";
  await page.keyboard.insertText(draft);
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(input).toBeHidden();
  expect(await currentCase(page)).toEqual(before);
  await page.keyboard.press("Enter");
  await expect(input).toHaveValue(draft);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Investigate this error", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await confirmReviewedImport(page);
  await expect(page.getByRole("heading", { name: "Connection reset", exact: true })).toBeFocused();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(input).toBeHidden();
  const after = await currentCase(page);
  expect(after.id).not.toBe(before.id);
  expect(after.evidence[0]!.content).toBe(draft);
  expect(after.relations).toHaveLength(0);
  await expect(page.locator(".react-flow__node, .react-flow__edge")).toHaveCount(0);
  await openRawCapture(page);
  await expect(page.getByLabel("Raw evidence 1", { exact: true })).toHaveText(draft);
  await expectNoOverflow(page);
});

for (const width of [768, 390]) {
  test(`the ${width}px Advanced entry keeps its canvas in reach without navigation overflow`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await page.getByRole("button", { name: "Try a sample investigation", exact: true }).click();
    await page.getByRole("button", { name: "Open Advanced", exact: true }).click();
    const graph = page.getByRole("group", { name: "Evidence graph", exact: true });
    await expect(graph).toHaveAttribute("data-graph-nodes", "8");
    await page.evaluate(() => window.scrollTo(0, 0));
    await expectNoOverflow(page);
    const bounds = (await graph.boundingBox())!;
    expect(bounds.y).toBeLessThanOrEqual(704);
    const before = await currentCase(page);
    if (width === 390) {
      const examples = page.getByRole("button", { name: "Choose an example", exact: true });
      await expect(examples).toHaveAttribute("aria-expanded", "false");
      await expect(page.getByRole("navigation", { name: "Choose a simulated example", exact: true })).toBeHidden();
      await examples.focus(); await page.keyboard.press("Enter");
      await expect(page.getByRole("button", { name: "Cross-layer sample", exact: true })).toBeVisible();
      await page.keyboard.press("Enter");
      await expect(examples).toHaveAttribute("aria-expanded", "false");
      expect(await currentCase(page)).toEqual(before);
    }
    await page.getByRole("button", { name: "2.5D layers", exact: true }).click();
    await expect(page.getByRole("group", { name: "Layered evidence graph", exact: true })).toBeVisible();
    await expectNoOverflow(page);
    expect(await currentCase(page)).toEqual(before);
  });
}

async function expectReadableText(locator: Locator) {
  await expect(locator).toBeVisible();
  const contrast = await locator.evaluate(element => {
    const rgb = (value: string) => value.match(/[\d.]+/g)!.map(Number);
    const foreground = rgb(getComputedStyle(element).color);
    let ancestor: Element | null = element;
    let background: number[] | null = null;
    while (ancestor) {
      const candidate = rgb(getComputedStyle(ancestor).backgroundColor);
      if ((candidate[3] ?? 1) === 1) { background = candidate; break; }
      ancestor = ancestor.parentElement;
    }
    if (!background) return null;
    const luminance = (values: number[]) => values.slice(0, 3).map(value => {
      const s = value / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    }).reduce((total, value, index) => total + value * [0.2126, 0.7152, 0.0722][index]!, 0);
    const a = luminance(foreground);
    const b = luminance(background);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  });
  expect(contrast, `Text contrast for ${await locator.innerText()}`).not.toBeNull();
  expect(contrast!).toBeGreaterThanOrEqual(4.5);
}

test("warm surfaces retain readable actions, uncertainty, errors and scoped confirmation", async ({ page }) => {
  await openWorkspace(page);
  await page.getByRole("button", { name: "Add an error", exact: true }).click();
  await page.locator(".triage-limits > summary").click();
  for (const locator of [
    page.getByRole("heading", { name: "API HTTP 500", exact: true }),
    page.locator("#active-case > .case-header .badge"),
    page.locator("#input-hint"),
    page.locator(".triage-limits li").first(),
    page.getByRole("button", { name: "Investigate this error", exact: true }),
  ]) await expectReadableText(locator);
  await page.getByRole("button", { name: "Investigate this error", exact: true }).click();
  await expectReadableText(page.getByRole("alert"));
  await page.getByRole("button", { name: "Continue in Guided", exact: true }).click();
  const check = page.getByRole("region", { name: "Current diagnostic check", exact: true });
  await check.getByRole("button", { name: "Yes", exact: true }).click();
  await check.getByRole("button", { name: "Yes", exact: true }).click();
  await expectReadableText(page.getByRole("heading", { name: "Capture check confirmed", exact: true }));
  await expect(page.getByRole("region", { name: "Current capture outcome", exact: true })).toContainText("cause remains unknown");
  await expectNoOverflow(page);
});

for (const response of ["Yes", "No", "Not sure"] as const) {
  test(`the simple decision path records ${response} through the existing engine and preserves its audit across modes`, async ({ page }) => {
    await openWorkspace(page);
    await page.getByRole("button", { name: "Connection reset", exact: true }).click();
    const original = await currentCase(page);
    const planId = getCasePlanObservationId(original)!;
    const initialPlan = getDiagnosticState(original, planId);
    await expect(page.locator(".decision-steps > li")).toHaveCount(original.steps.filter(step => step.code.startsWith("diagnostic.")).length);
    const check = page.getByRole("region", { name: "Current diagnostic check", exact: true });
    await expect(check.getByRole("heading", { name: initialPlan.nextStep!.question, exact: true })).toBeVisible();
    await check.getByRole("button", { name: response, exact: true }).click();
    const answered = await currentCase(page);
    expect(answered.id).toBe(original.id);
    expect(answered.evidence).toEqual(original.evidence);
    expect(answered.relations).toEqual([]);
    expect(answered.observations).toEqual(original.observations);
    expect(answered.dataSources).toEqual(original.dataSources);
    expect(getActiveStepResults(answered)).toHaveLength(1);
    expect(getActiveStepResults(answered)[0]!.answer).toBe(response === "Yes" ? "yes" : response === "No" ? "no" : "unknown");
    const activePlan = getDiagnosticState(answered, planId);
    expect(activePlan.rootCause).toBe("unknown");
    if (response === "Yes") {
      expect(activePlan.nextStep).not.toBeNull();
      await expect(check.getByRole("heading", { name: activePlan.nextStep!.question, exact: true })).toBeVisible();
    } else {
      expect(activePlan.scopedOutcome).toBe("unresolved");
      await expect(page.getByRole("heading", { name: "Capture remains unresolved", exact: true })).toBeVisible();
    }
    await expect(page.locator(".react-flow__node, .react-flow__edge")).toHaveCount(0);
    await page.getByRole("button", { name: "Continue in Guided", exact: true }).click();
    expect({ ...await currentCase(page), displayMode: original.displayMode }).toEqual({ ...answered, displayMode: original.displayMode });
    await page.getByRole("button", { name: "Advanced Investigation", exact: true }).click();
    await page.getByRole("tab", { name: "Checks", exact: true }).click();
    await page.getByRole("button", { name: "Undo answer 1", exact: true }).click();
    const undone = await currentCase(page);
    expect(getActiveStepResults(undone)).toHaveLength(0);
    expect(undone.stepResults.slice(0, answered.stepResults.length)).toEqual(answered.stepResults);
    expect(undone.stepResults.at(-1)!.action).toBe("undo");
    expect(undone.verifications).toEqual(answered.verifications);
    await page.getByRole("button", { name: "Back to initial triage", exact: true }).click();
    expect(await currentCase(page)).toEqual(undone);
    await expect(check.getByRole("heading", { name: initialPlan.nextStep!.question, exact: true })).toBeVisible();
  });
}

test("a retained tab case takes precedence over the richer fresh demonstration", async ({ page }) => {
  const value = createDemoCase("javascript", { caseId: "case-retained-before-redesign", ownerId: "retained-layout-fixture", retention: "session" });
  await page.addInitScript(cachedCase => {
    sessionStorage.setItem("whyscope.case-session.v1", JSON.stringify({ version: 1, case: cachedCase, persistence: "tab", revision: null, dirty: true, pendingSave: null }));
  }, value);
  await openWorkspace(page);
  await expect(page.getByRole("heading", { name: "JavaScript TypeError", exact: true })).toBeVisible();
  expect(await currentCase(page)).toEqual(value);
  await page.reload();
  expect(await currentCase(page)).toEqual(value);
  await expect(page.locator(".react-flow__node, .react-flow__edge")).toHaveCount(0);
});

test("the original brand assets load at small sizes and preserve the accessible home control", async ({ page }) => {
  await openWorkspace(page);
  const home = page.getByRole("link", { name: "WhyScope home", exact: true });
  await expect(home).toBeVisible();
  await expect.poll(() => home.locator("img").evaluate(image => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0)).toBe(true);
  const icon = await page.locator('link[rel="icon"]').getAttribute("href");
  expect(icon).toBe("/brand/favicon.svg");
  for (const asset of ["whyscope-mark", "whyscope-mark-mono", "whyscope-wordmark", "favicon"]) {
    const response = await page.request.get(`/brand/${asset}.svg`);
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("image/svg+xml");
    const source = await response.text();
    expect(source).toContain("viewBox=");
    expect(source).not.toMatch(/<script|<foreignObject|<image|<text[ >]|@import|https?:\/\/(?!www\.w3\.org)/i);
  }
  const sizes = await page.evaluate(async () => {
    const host = document.createElement("div");
    host.style.cssText = "display:flex;gap:16px;align-items:center;background:#fbfaf8";
    document.body.append(host);
    try {
      return await Promise.all([16, 20, 24, 32].map(async size => {
        const image = new Image(size, size);
        image.alt = `WhyScope mark at ${size} pixels`;
        image.src = "/brand/whyscope-mark.svg";
        host.append(image);
        await image.decode();
        const bounds = image.getBoundingClientRect();
        return { size, width: bounds.width, height: bounds.height, loaded: image.naturalWidth > 0 };
      }));
    } finally { host.remove(); }
  });
  for (const result of sizes) expect(result).toEqual({ size: result.size, width: result.size, height: result.size, loaded: true });
});

test("a simple-path draft follows the same check into Guided and Advanced without recording an answer", async ({ page }) => {
  await openWorkspace(page);
  await page.getByRole("button", { name: "Connection reset", exact: true }).click();
  const original = await currentCase(page);
  const note = "Draft inspection only; I have not recorded an answer.";
  const input = page.getByRole("textbox", { name: "Check note (optional)", exact: true });
  await input.fill(note);
  await page.getByRole("button", { name: "Continue in Guided", exact: true }).click();
  await expect(input).toHaveValue(note);
  await page.getByRole("button", { name: "Advanced Investigation", exact: true }).click();
  await page.getByRole("tab", { name: "Checks", exact: true }).click();
  await expect(input).toHaveValue(note);
  await page.getByRole("button", { name: "Back to initial triage", exact: true }).click();
  await expect(input).toHaveValue(note);
  expect({ ...await currentCase(page), displayMode: original.displayMode }).toEqual(original);
  await page.getByRole("button", { name: "JavaScript TypeError", exact: true }).click();
  await expect(input).toHaveValue("");
  expect((await currentCase(page)).id).not.toBe(original.id);
});

test("the diagnostic path follows valid check dependencies even when stored steps arrive in reverse order", async ({ page }) => {
  const source = createDemoCase("connection", { caseId: "case-reversed-step-order", ownerId: "ordered-path-fixture", retention: "session" });
  source.steps.reverse();
  const value = parseDiagnosticCase(source);
  const planId = getCasePlanObservationId(value)!;
  const first = getDiagnosticState(value, planId).nextStep!;
  expect(value.steps[0]!.id).not.toBe(first.id);
  await page.addInitScript(cachedCase => {
    sessionStorage.setItem("whyscope.case-session.v1", JSON.stringify({ version: 1, case: cachedCase, persistence: "tab", revision: null, dirty: true, pendingSave: null }));
  }, value);
  await openWorkspace(page);
  const path = page.getByRole("region", { name: "Diagnostic decision path", exact: true });
  await expect(path.locator("li").first()).toHaveAttribute("aria-current", "step");
  await expect(path.locator("li").first()).toHaveAttribute("data-step-id", first.id);
  await expect(path.locator("li").first()).toHaveAccessibleName(first.question);
  expect(await currentCase(page)).toEqual(value);
  await page.getByRole("region", { name: "Current diagnostic check", exact: true }).getByRole("button", { name: "Yes", exact: true }).click();
  const after = await currentCase(page);
  const second = getDiagnosticState(after, planId).nextStep!;
  await expect(path.locator("li").nth(1)).toHaveAttribute("aria-current", "step");
  await expect(path.locator("li").nth(1)).toHaveAttribute("data-step-id", second.id);
  await expect(path.locator("li").nth(1)).toHaveAccessibleName(second.question);
  expect(after.steps).toEqual(value.steps);
  expect(after.evidence).toEqual(value.evidence);
  expect(after.relations).toEqual(value.relations);
});
