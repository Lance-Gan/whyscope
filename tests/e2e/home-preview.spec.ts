import { expect, test, type Page } from "@playwright/test";
import { buildEvidenceView, createArchitectureDemoCase, getEvidenceSelection, type DiagnosticCase } from "../../packages/diagnostic-core/src/index.ts";

const caseKey = "whyscope.case-session.v1";
const snapshot = (page: Page): Promise<{ case: DiagnosticCase; dirty: boolean } | null> => page.evaluate(key => JSON.parse(sessionStorage.getItem(key) ?? "null"), caseKey);
const sourceCase = createArchitectureDemoCase({ caseId: "home-architecture-preview", ownerId: "preview-local", retention: "session" });
const sourceView = buildEvidenceView(sourceCase);

for (const width of [1440, 390]) {
  test(`the ${width}px home preview selects original sample evidence without creating or saving a case`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const diagnosticRequests: string[] = [];
    page.on("request", request => {
      if (/^\/api\/(cases|history)(\/|$)/.test(new URL(request.url()).pathname)) diagnosticRequests.push(request.url());
    });
    await page.goto("/");
    const preview = page.getByRole("region", { name: "Sample evidence preview", exact: true });
    const reader = preview.getByRole("region", { name: "Selected sample source", exact: true });
    await expect(preview).toBeVisible();
    await expect(preview).toContainText("8 records · 5 authored links");
    await expect(preview).toContainText("Previewing 4 of 8 records");
    for (const name of ["Requests API", "Order service", "Orders database", "Web client"]) {
      const button = preview.getByRole("button", { name: `Preview ${name}`, exact: true });
      if (width === 390) { await button.focus(); await page.keyboard.press("Enter"); }
      else await button.click();
      await expect(button).toHaveAttribute("aria-pressed", "true");
      await expect(preview.locator('button[aria-pressed="true"]')).toHaveCount(1);
      const node = sourceView.nodes.find(item => item.evidenceIds.some(id => sourceView.index.evidence.get(id)?.component?.name === name))!;
      const selected = getEvidenceSelection(sourceView, node.key)!;
      await expect(reader).toHaveAttribute("data-selection-key", node.key);
      await expect(reader.getByLabel("Sample source text", { exact: true })).toHaveText(selected.evidence.map(evidence => evidence.content).join("\n\n"));
      if (width === 390) {
        await expect(reader.getByLabel("Sample source text", { exact: true })).toBeInViewport({ ratio: 1 });
        await expect(button).toBeFocused();
      }
      await expect(reader.locator("time")).toHaveAttribute("datetime", selected.occurredAt!);
      for (const source of selected.sources) await expect(reader).toContainText(source.label);
      const bounds = (await button.boundingBox())!;
      expect(bounds.height).toBeGreaterThanOrEqual(44);
      expect(await snapshot(page)).toBeNull();
    }
    await expect(reader).toContainText("No authored trace link connects this record");
    await expect(page.locator("#active-case, .react-flow__node")).toHaveCount(0);
    expect(diagnosticRequests).toEqual([]);
    const size = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
    expect(size.document).toBeLessThanOrEqual(size.viewport);
    expect(size.body).toBeLessThanOrEqual(size.viewport);
    await page.evaluate(() => window.scrollTo(0, 0));
    const path = testInfo.outputPath(`home-after-${width}.png`);
    await page.screenshot({ path, fullPage: true });
    await testInfo.attach(`home-after-${width}`, { path, contentType: "image/png" });
  });
}

test("an unreviewed error draft blocks sample replacement and survives preview interactions", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Use my own error", exact: true }).click();
  const draft = "ERR_CONNECTION_RESET — authored unreviewed draft";
  const input = page.getByRole("textbox", { name: "Your error or log", exact: true });
  await input.fill(draft);
  await page.getByRole("button", { name: "Back to start", exact: true }).click();
  const sample = page.getByRole("button", { name: "Try a sample investigation", exact: true });
  await expect(sample).toBeDisabled();
  await expect(page.getByText("Your error draft is kept. Use my own error to review or clear it before starting a sample.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Preview Orders database", exact: true }).click();
  expect(await snapshot(page)).toBeNull();
  await page.getByRole("button", { name: "Use my own error", exact: true }).click();
  await expect(input).toHaveValue(draft);
  await input.fill("");
  await page.getByRole("button", { name: "Back to start", exact: true }).click();
  await expect(sample).toBeEnabled();
  await sample.click();
  await expect.poll(async () => (await snapshot(page))?.case.evidence.length).toBe(8);
});

for (const saved of [false, true]) {
  test(`home preview and sample confirmation preserve a ${saved ? "saved" : "dirty"} case and unsubmitted check note`, async ({ page }) => {
    await page.goto("/#view=advanced");
    if (saved) {
      await page.getByRole("checkbox", { name: "Keep a private copy on this device until I delete it.", exact: true }).check();
      await page.getByRole("button", { name: "Save a copy on this device", exact: true }).click();
      await expect(page.getByText("Saved on this device", { exact: true })).toBeVisible();
    }
    await page.getByRole("tab", { name: "Checks", exact: true }).click();
    const check = page.getByRole("region", { name: "Current diagnostic check", exact: true });
    const note = `Authored unsubmitted ${saved ? "saved" : "dirty"} case note`;
    await check.getByRole("textbox", { name: "Check note (optional)", exact: true }).fill(note);
    const before = (await snapshot(page))!;
    expect(before.dirty).toBe(!saved);
    await page.getByRole("button", { name: "Start", exact: true }).click();
    const resume = page.getByRole("button", { name: "Return to current case", exact: true });
    await expect(resume).toHaveClass(/primary/);
    await page.getByRole("button", { name: "Preview Requests API", exact: true }).click();
    expect(await snapshot(page)).toEqual(before);
    const sample = page.getByRole("button", { name: "Try a sample investigation", exact: true });
    await sample.click();
    const confirmation = page.getByRole("dialog", { name: "Keep your current work?", exact: true });
    await expect(confirmation).toBeVisible();
    expect(await snapshot(page)).toEqual(before);
    await confirmation.getByRole("button", { name: "Keep working", exact: true }).click();
    await resume.click();
    await expect(page.getByRole("tab", { name: "Checks", exact: true })).toHaveAttribute("aria-selected", "true");
    await expect(check.getByRole("textbox", { name: "Check note (optional)", exact: true })).toHaveValue(note);
    expect(await snapshot(page)).toEqual(before);
    await page.getByRole("button", { name: "Start", exact: true }).click();
    await sample.click();
    await confirmation.getByRole("button", { name: "Discard tab changes and continue", exact: true }).click();
    await expect.poll(async () => (await snapshot(page))?.case.evidence.length).toBe(8);
    const after = (await snapshot(page))!.case;
    expect(after.id).not.toBe(before.case.id);
    expect(after.stepResults).toEqual([]);
    expect(after.epistemicState).toBe("simulated");
  });
}
