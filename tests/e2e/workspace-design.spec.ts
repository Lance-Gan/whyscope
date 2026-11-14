import { expect, test, type Locator, type Page } from "@playwright/test";
import { type DiagnosticCase } from "../../packages/diagnostic-core/src/index.ts";

async function currentCase(page: Page): Promise<DiagnosticCase> {
  return page.evaluate(() => (JSON.parse(sessionStorage.getItem("whyscope.case-session.v1") ?? "null") as { case: DiagnosticCase }).case);
}

async function expectNoOverflow(page: Page) {
  const width = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
  expect(width.document).toBeLessThanOrEqual(width.viewport);
  expect(width.body).toBeLessThanOrEqual(width.viewport);
}

test("the first desktop viewport offers a real next check without a synthetic graph", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Investigation workspace", exact: true })).toBeInViewport();
  await expect(page.getByRole("heading", { name: "Connection reset", exact: true })).toBeInViewport();
  await expect(page.getByRole("heading", { name: "Your next safe check", exact: true })).toBeInViewport();
  await expect(page.getByRole("button", { name: "Continue in Guided", exact: true })).toBeInViewport();
  await expect(page.getByRole("button", { name: "Open Advanced", exact: true })).toBeInViewport();
  await expect(page.getByRole("button", { name: "API HTTP 500", exact: true })).toBeInViewport();
  const before = await currentCase(page);
  expect(before.relations).toHaveLength(0);
  expect(before.evidence).toHaveLength(1);
  await expect(page.locator(".react-flow__node, .react-flow__edge")).toHaveCount(0);
  await page.getByText("Open raw capture", { exact: true }).click();
  await expect(page.getByLabel("Raw evidence 1", { exact: true })).toHaveText(before.evidence[0]!.content);
  expect(await currentCase(page)).toEqual(before);
  await expectNoOverflow(page);
});

test("one example selection connects its actual graph, timeline and source inspector on the first screen", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const uploads: string[] = [];
  page.on("request", request => {
    if (new URL(request.url()).pathname.startsWith("/api/cases") && request.method() !== "GET") uploads.push(request.url());
  });
  await page.goto("/");
  await page.getByRole("button", { name: "API HTTP 500", exact: true }).click();
  const workspace = page.getByRole("region", { name: "Evidence workspace", exact: true });
  const timeline = page.getByRole("region", { name: "Incident timeline", exact: true });
  const inspector = page.getByRole("region", { name: "Evidence detail", exact: true });
  await expect(workspace).toBeVisible();
  await expect(page.locator(".evidence-graph")).toBeInViewport();
  await expect(timeline).toBeInViewport();
  await expect(timeline.getByRole("button", { name: /^Select event:/ }).first()).toBeInViewport({ ratio: 1 });
  await expect(inspector).toBeInViewport();
  await expect(page.getByRole("heading", { name: "What the capture shows", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue in Guided", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Guided Diagnosis", exact: true })).toHaveCount(0);
  const before = await currentCase(page);
  expect(before.epistemicState).toBe("simulated");
  expect(before.observations).toHaveLength(3);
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
  await page.goto("/");
  const toggle = page.locator('button[aria-controls="intake-content"]');
  await expect(toggle).toHaveAccessibleName("Add an error");
  const input = page.locator("#error-input");
  await expect(toggle).toBeInViewport();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(input).toBeHidden();
  await expect(page.getByRole("heading", { name: "Connection reset", exact: true })).toBeInViewport();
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
  await expect(page.getByRole("heading", { name: "Connection reset", exact: true })).toBeFocused();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(input).toBeHidden();
  const after = await currentCase(page);
  expect(after.id).not.toBe(before.id);
  expect(after.evidence[0]!.content).toBe(draft);
  expect(after.relations).toHaveLength(0);
  await expect(page.locator(".react-flow__node, .react-flow__edge")).toHaveCount(0);
  await page.getByText("Open raw capture", { exact: true }).click();
  await expect(page.getByLabel("Raw evidence 1", { exact: true })).toHaveText(draft);
  await expectNoOverflow(page);
});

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
  await page.goto("/");
  for (const locator of [
    page.getByRole("heading", { name: "Connection reset", exact: true }),
    page.locator("#active-case > .case-header .badge"),
    page.locator("#input-hint"),
    page.locator(".triage-row.unknown li").first(),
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
