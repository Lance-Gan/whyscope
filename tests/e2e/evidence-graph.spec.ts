import { openWorkspace } from "./workspace-helpers.ts";
import { confirmReviewedImport } from "./import-helpers.ts";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { buildEvidenceView, createArchitectureDemoCase, createDemoCase, parseDiagnosticCase, type DiagnosticCase } from "../../packages/diagnostic-core/src/index.ts";
import { createEvidenceGraphFixture } from "../fixtures/evidence-graph.ts";

async function currentCase(page: Page): Promise<DiagnosticCase> {
  return page.evaluate(() => (JSON.parse(sessionStorage.getItem("whyscope.case-session.v1") ?? "null") as { case: DiagnosticCase }).case);
}

async function openAdvancedEvidence(page: Page) {
  await page.getByRole("button", { name: "Open Advanced", exact: true }).click();
  await page.getByRole("tab", { name: "Evidence", exact: true }).click();
  await expect(page.getByRole("region", { name: "Evidence workspace", exact: true })).toBeVisible();
}

async function loadFixture(page: Page, count: number) {
  const value = parseDiagnosticCase(createEvidenceGraphFixture(count));
  value.displayMode = "advanced";
  await page.addInitScript(fixture => {
    sessionStorage.setItem("whyscope.case-session.v1", JSON.stringify({ version: 1, case: fixture, persistence: "tab", revision: null, dirty: true, pendingSave: null }));
  }, value);
  await page.goto("/#view=advanced");
  await page.getByRole("tab", { name: "Evidence", exact: true }).click();
  await expect(page.getByRole("region", { name: "Evidence workspace", exact: true })).toBeVisible();
  return value;
}

async function loadArchitecture(page: Page) {
  const value = createArchitectureDemoCase({ caseId: "case-readable-architecture", ownerId: "authored-canvas-check", retention: "session" });
  value.displayMode = "advanced";
  await page.addInitScript(fixture => {
    sessionStorage.setItem("whyscope.case-session.v1", JSON.stringify({ version: 1, case: fixture, persistence: "tab", revision: null, dirty: true, pendingSave: null }));
  }, value);
  await page.goto("/#view=advanced");
  await expect(page.getByRole("group", { name: "Evidence graph", exact: true })).toBeVisible();
  return value;
}
async function minimumRenderedLabel(graph: Locator) {
  return graph.locator(".react-flow__node").evaluateAll(nodes => Math.min(...nodes.map(node => {
    const label = node.querySelector(".graph-node-label")!;
    const scale = node.getBoundingClientRect().width / (node as HTMLElement).offsetWidth;
    return Number.parseFloat(getComputedStyle(label).fontSize) * scale;
  })));
}
async function nodeInsideCanvas(node: Locator) {
  return node.evaluate(element => {
    const nodeBounds = element.getBoundingClientRect(), canvas = element.closest(".evidence-graph")!.getBoundingClientRect();
    return nodeBounds.left >= canvas.left && nodeBounds.top >= canvas.top
      && nodeBounds.right <= canvas.right && nodeBounds.bottom <= canvas.bottom;
  });
}

function graphNode(page: Page, observationId: string): Locator {
  return page.locator(`.react-flow__node[data-id="observation:${observationId}"]`);
}

function graphEdge(page: Page, relationId: string): Locator {
  return page.locator(`.react-flow__edge[data-id="relation:${relationId}"]`);
}

async function transform(locator: Locator) {
  return locator.evaluate(element => (element as HTMLElement).style.transform);
}

async function expectMeasurableGraph(graph: Locator) {
  await expect(graph).toBeVisible();
  await expect.poll(() => graph.evaluate(element => {
    const bounds = element.getBoundingClientRect();
    return bounds.width > 0 && bounds.height > 0;
  })).toBe(true);
}

async function panGraph(page: Page, graph: Locator) {
  const pane = graph.locator(".react-flow__pane");
  await pane.scrollIntoViewIfNeeded();
  const point = await pane.evaluate(element => {
    const bounds = element.getBoundingClientRect();
    for (const horizontal of [0.05, 0.95, 0.5, 0.2, 0.8]) {
      for (const vertical of [0.2, 0.4, 0.6, 0.8]) {
        const x = bounds.x + bounds.width * horizontal, y = bounds.y + bounds.height * vertical;
        if (document.elementFromPoint(x, y) === element) return { x, y, dx: horizontal > 0.5 ? -38 : 38 };
      }
    }
    return null;
  });
  if (!point) throw new Error("No visible blank canvas point is available for panning.");
  const viewport = graph.locator(".react-flow__viewport"), before = await transform(viewport);
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.mouse.move(point.x + point.dx, point.y + 26, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => transform(viewport)).not.toBe(before);
}

async function openDetails(details: Locator) {
  if (!await details.evaluate(element => (element as HTMLDetailsElement).open)) {
    await details.locator(":scope > summary").click();
  }
}

async function openSourceEvidence(page: Page, id: string) {
  await openDetails(page.getByRole("region", { name: "Evidence detail", exact: true }).locator(`.raw-source[data-evidence-id="${id}"]`));
}

test("a simple captured error stays a single evidence record without invented graph structure", async ({ page }) => {
  await openWorkspace(page);
  await page.getByRole("button", { name: "Add an error", exact: true }).click();
  await page.getByRole("textbox", { name: "Your error or log" }).fill("ERR_CONNECTION_RESET");
  await page.getByRole("button", { name: "Investigate this error", exact: true }).click();
  await confirmReviewedImport(page);
  await openAdvancedEvidence(page);
  const value = await currentCase(page);
  expect(value.evidence).toHaveLength(1);
  expect(value.observations).toHaveLength(1);
  expect(value.relations).toHaveLength(0);
  await expect(page.locator(".react-flow__node")).toHaveCount(0);
  await expect(page.locator(".react-flow__edge")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Evidence workspace", exact: true }).getByRole("button", { name: /^Select evidence:/ })).toHaveCount(1);
  expect(await currentCase(page)).toEqual(value);
});

test("the controlled HTTP capture exposes only its three recorded nodes and two sourced computed associations", async ({ page }) => {
  await openWorkspace(page);
  await page.getByRole("button", { name: "API HTTP 500", exact: true }).click();
  await openAdvancedEvidence(page);
  const value = await currentCase(page);
  expect(value.epistemicState).toBe("simulated");
  expect(value.evidence).toHaveLength(3);
  expect(value.relations.map(relation => relation.kind)).toEqual(["computed", "computed"]);
  expect(value.evidence.every(evidence => evidence.traceId === null)).toBe(true);
  await expect(page.locator(".react-flow__node")).toHaveCount(3);
  await expect(page.locator(".react-flow__edge")).toHaveCount(2);
  const response = value.observations[0]!;
  await graphNode(page, response.id).click();
  await expect(page.getByRole("region", { name: "Evidence detail", exact: true })).toHaveAttribute("data-selection-key", `observation:${response.id}`);
  await expect(page.getByRole("button", { name: `Select event: ${response.summary}`, exact: true })).toHaveAttribute("aria-pressed", "true");
  const event = value.observations.find(observation => observation.occurredAt !== null)!;
  const evidence = value.evidence.find(item => event.evidenceIds.includes(item.id))!;
  const timeline = page.getByRole("region", { name: "Incident timeline", exact: true });
  await timeline.getByRole("button", { name: `Select event: ${event.summary}`, exact: true }).click();
  await expect(graphNode(page, event.id)).toHaveClass(/selected/);
  await openSourceEvidence(page, evidence.id);
  await expect(page.getByLabel(`Raw evidence ${evidence.id}`, { exact: true })).toHaveText(evidence.content);
  await expect(timeline.getByRole("button", { name: `Select event: ${event.summary}`, exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Evidence list", exact: true }).click();
  await expect(page.getByRole("button", { name: `Select evidence: ${event.summary}`, exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: `Select evidence: ${response.summary}`, exact: true }).click();
  await openSourceEvidence(page, value.evidence[0]!.id);
  await expect(page.getByLabel(`Raw evidence ${value.evidence[0]!.id}`, { exact: true })).toHaveText(value.evidence[0]!.content);
  await page.getByRole("button", { name: "Graph and timeline", exact: true }).click();
  await expect(graphNode(page, response.id)).toHaveClass(/selected/);
  const relation = value.relations[0]!;
  await openDetails(page.locator(".relationship-disclosure"));
  await page.getByRole("button", { name: `Inspect relationship: Computed association ${relation.id}`, exact: true }).click();
  await expect(graphEdge(page, relation.id)).toHaveClass(/selected/);
  const reader = page.getByRole("region", { name: "Evidence detail", exact: true });
  await expect(reader).toHaveAttribute("data-selection-key", `relation:${relation.id}`);
  await expect(reader).toContainText(relation.rationale);
  await openDetails(reader.locator(".inspector-metadata"));
  await expect(reader).toContainText("None supplied; no trace inferred");
  for (const id of relation.evidenceIds) {
    await openSourceEvidence(page, id);
    await expect(reader.getByLabel(`Raw evidence ${id}`, { exact: true })).toHaveText(value.evidence.find(record => record.id === id)!.content);
  }
  expect(await currentCase(page)).toEqual(value);
});

test("suggestions are visibly dashed and distinct from explicit sourced trace membership", async ({ page }) => {
  const fixture = await loadFixture(page, 8);
  await expect(page.locator(".react-flow__node")).toHaveCount(8);
  await expect(page.locator(".react-flow__edge")).toHaveCount(7);
  const explicit = fixture.relations.find(relation => relation.kind === "explicit-trace")!;
  const suggested = fixture.relations.find(relation => relation.kind === "suggested")!;
  const explicitPath = graphEdge(page, explicit.id).locator(".react-flow__edge-path");
  const suggestedPath = graphEdge(page, suggested.id).locator(".react-flow__edge-path");
  await expect(explicitPath).toBeAttached();
  await expect(suggestedPath).toBeAttached();
  const explicitDash = await explicitPath.evaluate(element => getComputedStyle(element).strokeDasharray);
  const suggestedDash = await suggestedPath.evaluate(element => getComputedStyle(element).strokeDasharray);
  expect(explicitDash).toBe("none");
  expect(suggestedDash).not.toBe("none");
  expect(suggestedDash).not.toBe(explicitDash);
  await expect(graphEdge(page, suggested.id)).toHaveClass(/relation-suggested/);
  await expect(page.locator(".graph-legend .legend-suggested")).toHaveText("Suggested relationship");
  await expect(page.locator(".graph-legend")).toContainText("Associations, not proven causes");
  await openDetails(page.locator(".relationship-disclosure"));
  await page.getByRole("button", { name: `Inspect relationship: Explicit trace link ${explicit.id}`, exact: true }).click();
  const reader = page.getByRole("region", { name: "Evidence detail", exact: true });
  await expect(reader).toHaveAttribute("data-selection-key", `relation:${explicit.id}`);
  await openDetails(reader.locator(".inspector-metadata"));
  await expect(reader).toContainText(explicit.traceId!);
  await expect(reader).toContainText("simulated");
  for (const id of explicit.evidenceIds) {
    await openSourceEvidence(page, id);
    await expect(reader.getByLabel(`Raw evidence ${id}`, { exact: true })).toHaveText(fixture.evidence.find(evidence => evidence.id === id)!.content);
  }
  await openDetails(page.locator(".relationship-disclosure"));
  await page.getByRole("button", { name: `Inspect relationship: Suggested relationship ${suggested.id}`, exact: true }).click();
  await expect(reader).toContainText("unproven hypothesis");
  await openDetails(reader.locator(".inspector-metadata"));
  await expect(reader).toContainText("None supplied; no trace inferred");
  expect(await currentCase(page)).toEqual(fixture);
});

test("event-time filters include boundaries and never substitute collection time for unknown events", async ({ page }) => {
  const fixture = await loadFixture(page, 16);
  const counts = page.locator(".evidence-counts");
  const timeline = page.getByRole("region", { name: "Incident timeline", exact: true });
  await expect(counts).toHaveAttribute("data-visible-nodes", "16");
  await timeline.getByRole("button", { name: "Select event: Authored event 000", exact: true }).click();
  await openDetails(page.locator(".time-controls"));
  await page.getByLabel("From (UTC)", { exact: true }).fill("2026-11-14T01:00:04");
  await page.getByLabel("To (UTC)", { exact: true }).fill("2026-11-14T01:00:08");
  await page.getByRole("checkbox", { name: "Include unknown event times", exact: true }).uncheck();
  await page.getByRole("button", { name: "Apply time filter", exact: true }).click();
  const expected = fixture.observations.filter(observation => observation.occurredAt !== null && observation.occurredAt >= "2026-11-14T01:00:04.000Z" && observation.occurredAt <= "2026-11-14T01:00:08.000Z");
  expect(expected).toHaveLength(4);
  const visibleIds = new Set(expected.map(observation => observation.id));
  const edgeCount = fixture.relations.filter(relation => visibleIds.has(relation.from.id) && visibleIds.has(relation.to.id)).length;
  await expect(counts).toHaveAttribute("data-visible-nodes", "4");
  await expect(counts).toHaveAttribute("data-visible-edges", String(edgeCount));
  await expect(timeline.getByRole("button", { name: /^Select event:/ })).toHaveCount(4);
  for (const observation of expected) await expect(timeline.getByRole("button", { name: `Select event: ${observation.summary}`, exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Evidence detail", exact: true })).toHaveAttribute("data-selection-key", "");
  await page.getByRole("checkbox", { name: "Include unknown event times", exact: true }).check();
  await page.getByRole("button", { name: "Apply time filter", exact: true }).click();
  await expect(counts).toHaveAttribute("data-visible-nodes", "8");
  await expect(timeline.locator(".timeline-unknown button")).toHaveCount(4);

  // Every collection timestamp is 02:00, while every supplied event time is
  // before 01:01. An exact 02:00 interval must therefore have no timed records.
  await page.getByLabel("From (UTC)", { exact: true }).fill("2026-11-14T02:00:00");
  await page.getByLabel("To (UTC)", { exact: true }).fill("2026-11-14T02:00:00");
  await page.getByRole("checkbox", { name: "Include unknown event times", exact: true }).uncheck();
  await page.getByRole("button", { name: "Apply time filter", exact: true }).click();
  await expect(counts).toHaveAttribute("data-visible-nodes", "0");
  await expect(page.locator(".react-flow__node")).toHaveCount(0);
  await page.getByRole("checkbox", { name: "Include unknown event times", exact: true }).check();
  await page.getByRole("button", { name: "Apply time filter", exact: true }).click();
  await expect(counts).toHaveAttribute("data-visible-nodes", "4");
  await expect(timeline.locator(".timeline-known button")).toHaveCount(0);
  await expect(timeline.locator(".timeline-unknown button")).toHaveCount(4);
  await timeline.getByRole("button", { name: "Select event: Authored event 003", exact: true }).click();
  const reader = page.getByRole("region", { name: "Evidence detail", exact: true });
  await expect(reader).toContainText("Unknown — not supplied");
  await openSourceEvidence(page, "graph-evidence-003");
  await openDetails(reader.locator('.raw-source[data-evidence-id="graph-evidence-003"] .raw-metadata'));
  await expect(reader).toContainText("2026-11-14T02:00:00.000Z");
  await page.getByRole("button", { name: "Clear time filter", exact: true }).click();
  await expect(counts).toHaveAttribute("data-visible-nodes", "16");
  await page.getByLabel("From (UTC)", { exact: true }).fill("2026-11-15T01:00:00");
  await page.getByLabel("To (UTC)", { exact: true }).fill("2026-11-14T01:00:00");
  await page.getByRole("button", { name: "Apply time filter", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("start must be before or equal to the end");
  await expect(counts).toHaveAttribute("data-visible-nodes", "16");
  expect(await currentCase(page)).toEqual(fixture);
});

test("graph zoom, pan and node dragging change the view without mutating the diagnostic case", async ({ page }) => {
  const browserErrors: string[] = [];
  page.on("pageerror", error => browserErrors.push(error.message));
  page.on("console", message => {
    if (["warning", "error"].includes(message.type()) && message.text().includes("[React Flow]")) browserErrors.push(message.text());
  });
  await openWorkspace(page);
  await page.getByRole("button", { name: "API HTTP 500", exact: true }).click();
  await openAdvancedEvidence(page);
  const before = await currentCase(page);
  await expect(page.locator(".react-flow__node")).toHaveCount(3);
  const viewport = page.locator(".react-flow__viewport");
  const initialViewport = await transform(viewport);
  await page.getByRole("button", { name: /zoom in/i }).click();
  await expect.poll(() => transform(viewport)).not.toBe(initialViewport);
  const pane = page.locator(".react-flow__pane");
  await pane.scrollIntoViewIfNeeded();
  const bounds = (await pane.boundingBox())!;
  const beforePan = await transform(viewport);
  await page.mouse.move(bounds.x + bounds.width * 0.8, bounds.y + bounds.height * 0.85);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 0.8 - 60, bounds.y + bounds.height * 0.85 - 40, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => transform(viewport)).not.toBe(beforePan);
  await page.getByRole("button", { name: /fit view/i }).click();
  const node = graphNode(page, before.observations[0]!.id);
  await node.scrollIntoViewIfNeeded();
  const nodeBounds = (await node.boundingBox())!;
  const beforeDrag = await transform(node);
  await page.mouse.move(nodeBounds.x + nodeBounds.width / 2, nodeBounds.y + nodeBounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(nodeBounds.x + nodeBounds.width / 2 + 45, nodeBounds.y + nodeBounds.height / 2 + 25, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => transform(node)).not.toBe(beforeDrag);
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  expect(await currentCase(page)).toEqual(before);
  expect(browserErrors).toEqual([]);
});

for (const display of ["Graph and timeline", "2.5D layers"] as const) {
  test(`${display} retains its canvas, filter and selection across Advanced tabs`, async ({ page }) => {
    await openWorkspace(page);
    await page.getByRole("button", { name: "API HTTP 500", exact: true }).click();
    await openAdvancedEvidence(page);
    const original = await currentCase(page);
    let expectedCase = original;
    const selected = original.observations.find(record => record.occurredAt !== null)!;
    await openDetails(page.locator(".time-controls"));
    const from = selected.occurredAt!.replace(/Z$/, "");
    await page.getByLabel("From (UTC)", { exact: true }).fill(from);
    await page.getByRole("button", { name: "Apply time filter", exact: true }).click();
    const appliedFrom = await page.getByLabel("From (UTC)", { exact: true }).inputValue();
    await page.getByRole("button", { name: display, exact: true }).click();
    const graph = page.getByRole("group", { name: display === "2.5D layers" ? "Layered evidence graph" : "Evidence graph", exact: true });
    await expectMeasurableGraph(graph);
    await page.getByRole("button", { name: `Select event: ${selected.summary}`, exact: true }).click();
    const node = graphNode(page, selected.id);
    await expect(node).toHaveClass(/selected/);
    await openSourceEvidence(page, selected.evidenceIds[0]!);
    if (display === "Graph and timeline") {
      await node.scrollIntoViewIfNeeded();
      const bounds = (await node.boundingBox())!, beforeDrag = await transform(node);
      await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
      await page.mouse.down();
      await page.mouse.move(bounds.x + bounds.width / 2 + 42, bounds.y + bounds.height / 2 + 24, { steps: 8 });
      await page.mouse.up();
      await expect.poll(() => transform(node)).not.toBe(beforeDrag);
    }
    await panGraph(page, graph);
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    const viewport = graph.locator(".react-flow__viewport");
    const retainedViewport = await transform(viewport), retainedPosition = await transform(node);
    const retainedNode = (await node.elementHandle())!;
    const evidencePanel = page.locator('.investigation-panel[id$="-panel-Evidence"]');
    for (const other of ["Checks", "Hypotheses", "History"] as const) {
      await page.getByRole("tab", { name: other, exact: true }).click();
      await expect(evidencePanel).toBeHidden();
      await expect(evidencePanel).toHaveAttribute("inert", "");
      await expect(evidencePanel).toHaveAttribute("tabindex", "-1");
      await expect(page.getByRole("region", { name: "Evidence workspace", exact: true })).toHaveCount(0);
      await expect(page.getByRole("tabpanel")).toHaveCount(1);
      await page.keyboard.press("Tab");
      await expect(page.getByRole("tabpanel", { name: other, exact: true })).toBeFocused();
      expect(await retainedNode.evaluate(element => element.isConnected)).toBe(true);
      if (other === "Checks") {
        // This changes canonical check state while the retained canvas is hidden.
        await page.getByRole("button", { name: "Not sure", exact: true }).click();
        expectedCase = await currentCase(page);
        expect(expectedCase.stepResults).toHaveLength(1);
        expect(expectedCase.evidence).toEqual(original.evidence);
        expect(expectedCase.relations).toEqual(original.relations);
        expect(expectedCase.dataSources).toEqual(original.dataSources);
      }
      await page.getByRole("tab", { name: "Evidence", exact: true }).click();
      await expectMeasurableGraph(graph);
      expect(await retainedNode.evaluate(element => element.isConnected)).toBe(true);
      await expect.poll(() => transform(viewport)).toBe(retainedViewport);
      await expect.poll(() => transform(node)).toBe(retainedPosition);
      await expect(node).toHaveClass(/selected/);
      await expect(page.getByLabel("From (UTC)", { exact: true })).toHaveValue(appliedFrom);
      const inspector = page.getByRole("region", { name: "Evidence detail", exact: true });
      await expect(inspector).toHaveAttribute("data-selection-key", `observation:${selected.id}`);
      await expect(inspector.getByLabel(`Raw evidence ${selected.evidenceIds[0]}`, { exact: true })).toBeVisible();
      expect(await currentCase(page)).toEqual(expectedCase);
    }
    await page.getByRole("button", { name: "Guided Diagnosis", exact: true }).click();
    await expect(page.locator(".react-flow__node")).toHaveCount(0);
    expect(await retainedNode.evaluate(element => element.isConnected)).toBe(false);
    expect(await currentCase(page)).toEqual({ ...expectedCase, displayMode: "guided" });
  });
}

test("the mobile evidence list offers keyboard selection and source access synchronized with the graph", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fixture = await loadFixture(page, 8);
  const listMode = page.getByRole("button", { name: "Evidence list", exact: true });
  await listMode.focus();
  await page.keyboard.press("Enter");
  const list = page.getByRole("region", { name: "Evidence list", exact: true });
  const first = list.getByRole("button", { name: "Select evidence: Authored event 000", exact: true });
  await first.focus();
  await page.keyboard.press("Enter");
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Tab");
  const second = list.getByRole("button", { name: "Select evidence: Authored event 001", exact: true });
  await expect(second).toBeFocused();
  await page.keyboard.press("Enter");
  const reader = page.getByRole("region", { name: "Evidence detail", exact: true });
  await expect(reader).toHaveAttribute("data-selection-key", "observation:graph-observation-001");
  await expect(page.getByRole("button", { name: "Select event: Authored event 001", exact: true })).toHaveAttribute("aria-pressed", "true");
  const sourceDetails = reader.locator('.raw-source[data-evidence-id="graph-evidence-001"]');
  await sourceDetails.locator(":scope > summary").focus();
  if (await sourceDetails.evaluate(element => (element as HTMLDetailsElement).open)) {
    await page.keyboard.press("Enter");
    await expect(reader.getByLabel("Raw evidence graph-evidence-001", { exact: true })).toBeHidden();
  }
  await page.keyboard.press("Enter");
  await expect(reader.getByLabel("Raw evidence graph-evidence-001", { exact: true })).toBeVisible();
  await expect(reader.getByLabel("Raw evidence graph-evidence-001", { exact: true })).toHaveText(fixture.evidence[1]!.content);
  for (const mode of ["Graph and timeline", "Evidence list"]) {
    await page.getByRole("button", { name: mode, exact: true }).focus();
    await page.keyboard.press("Enter");
    if (mode === "Graph and timeline") await expect(graphNode(page, "graph-observation-001")).toHaveClass(/selected/);
    const widths = await page.evaluate(() => ({ viewport: innerWidth, root: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
    expect(widths.root).toBeLessThanOrEqual(widths.viewport);
    expect(widths.body).toBeLessThanOrEqual(widths.viewport);
  }
  expect(await currentCase(page)).toEqual(fixture);
});

test("rich 2D evidence starts readable and retains an explicit full overview with reading recovery", async ({ page }) => {
  const original = await loadArchitecture(page);
  const graph = page.getByRole("group", { name: "Evidence graph", exact: true });
  for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await expect(graph.locator(".react-flow__node")).toHaveCount(8);
    await expect(graph.locator(".react-flow__edge")).toHaveCount(5);
    const apiSpan = original.evidence.find(record => record.component?.name === "Requests API" && record.telemetry?.signal === "span")!;
    const apiKey = buildEvidenceView(original).nodes.find(node => node.evidenceIds.includes(apiSpan.id))!.key;
    const apiNode = graph.locator(`.react-flow__node[data-id="${apiKey}"]`);
    await expect(apiNode.locator(".graph-node-label")).toHaveText("Requests API · span");
    await expect(apiNode).toHaveAttribute("aria-label", /Requests API · Requests API · authored error example/);
    await expect.poll(() => minimumRenderedLabel(graph)).toBeGreaterThanOrEqual(12);
    await graph.getByRole("button", { name: "Fit view", exact: true }).click();
    await expect.poll(() => graph.locator(".react-flow__node").evaluateAll(nodes => nodes.every(node => {
      const bounds = node.getBoundingClientRect(), canvas = node.closest(".evidence-graph")!.getBoundingClientRect();
      return bounds.left >= canvas.left && bounds.top >= canvas.top && bounds.right <= canvas.right && bounds.bottom <= canvas.bottom;
    }))).toBe(true);
    // Overview deliberately trades type size for the complete spatial extent.
    await expect.poll(() => minimumRenderedLabel(graph)).toBeLessThan(12);
    await graph.getByRole("button", { name: "Readable view", exact: true }).click();
    await expect.poll(() => minimumRenderedLabel(graph)).toBeGreaterThanOrEqual(12);
    expect(await currentCase(page)).toEqual(original);
  }
});

for (const display of ["Graph and timeline", "2.5D layers"] as const) {
  test(`${display} reframes a retained hidden canvas after a breakpoint change without losing source state`, async ({ page }) => {
    const original = await loadArchitecture(page);
    await page.getByRole("button", { name: display, exact: true }).click();
    const graph = page.getByRole("group", { name: display === "2.5D layers" ? "Layered evidence graph" : "Evidence graph", exact: true });
    const queue = original.evidence.find(record => record.component?.kind === "queue")!;
    await page.getByRole("button", { name: "Select event: text evidence", exact: true }).click();
    const node = graph.locator(`.react-flow__node[data-id="evidence:${queue.id}"]`);
    await openSourceEvidence(page, queue.id);
    const selectedNode = (await node.elementHandle())!;
    for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 1000 }]) {
      await page.getByRole("tab", { name: "Checks", exact: true }).click();
      await expect(graph).toBeHidden();
      await page.setViewportSize(viewport);
      await page.getByRole("tab", { name: "Evidence", exact: true }).click();
      await expectMeasurableGraph(graph);
      expect(await selectedNode.evaluate(element => element.isConnected)).toBe(true);
      await expect.poll(() => nodeInsideCanvas(node)).toBe(true);
      await expect.poll(() => minimumRenderedLabel(graph)).toBeGreaterThanOrEqual(12);
      await expect(graph.locator(".react-flow__node")).toHaveCount(8);
      await expect(graph.locator(".react-flow__edge")).toHaveCount(5);
      const inspector = page.getByRole("region", { name: "Evidence detail", exact: true });
      await expect(inspector).toHaveAttribute("data-selection-key", `evidence:${queue.id}`);
      await expect(inspector.getByLabel(`Raw evidence ${queue.id}`, { exact: true })).toHaveText(queue.content);
      await expect(inspector.getByLabel(`Raw evidence ${queue.id}`, { exact: true })).toBeVisible();
      expect(await currentCase(page)).toEqual(original);
    }
  });
}

test("128 authored nodes render and warm selection and filtering finish within two seconds", async ({ page }, testInfo) => {
  const coldStart = performance.now();
  const fixture = await loadFixture(page, 128);
  await expect(page.locator(".react-flow__node")).toHaveCount(128);
  await expect(page.locator(".react-flow__edge")).toHaveCount(127);
  const coldLoadMs = performance.now() - coldStart;
  await expect(page.locator("#active-case > .case-header .badge").first()).toHaveText("Simulated");
  await page.getByRole("tab", { name: "Checks", exact: true }).click();
  const warmStart = performance.now();
  await page.getByRole("tab", { name: "Evidence", exact: true }).click();
  await expect(page.getByRole("tabpanel", { name: "Evidence", exact: true })).toBeVisible();
  await expectMeasurableGraph(page.getByRole("group", { name: "Evidence graph", exact: true }));
  await expect(page.locator(".react-flow__node")).toHaveCount(128);
  await expect(page.locator(".react-flow__edge")).toHaveCount(127);
  const warmMountMs = performance.now() - warmStart;
  const selectionStart = performance.now();
  await page.getByRole("button", { name: "Select event: Authored event 064", exact: true }).click();
  await expect(page.getByRole("region", { name: "Evidence detail", exact: true })).toHaveAttribute("data-selection-key", "observation:graph-observation-064");
  await expect(graphNode(page, "graph-observation-064")).toHaveClass(/selected/);
  const selectionMs = performance.now() - selectionStart;
  await openDetails(page.locator(".time-controls"));
  await page.getByLabel("From (UTC)", { exact: true }).fill("2026-11-14T01:00:30");
  await page.getByLabel("To (UTC)", { exact: true }).fill("2026-11-14T01:01:00");
  await page.getByRole("checkbox", { name: "Include unknown event times", exact: true }).uncheck();
  const expected = fixture.observations.filter(observation => observation.occurredAt !== null && observation.occurredAt >= "2026-11-14T01:00:30.000Z" && observation.occurredAt <= "2026-11-14T01:01:00.000Z");
  const filterStart = performance.now();
  await page.getByRole("button", { name: "Apply time filter", exact: true }).click();
  await expect(page.locator(".evidence-counts")).toHaveAttribute("data-visible-nodes", String(expected.length));
  await expect(page.getByRole("region", { name: "Incident timeline", exact: true }).getByRole("button", { name: /^Select event:/ })).toHaveCount(expected.length);
  const filterMs = performance.now() - filterStart;
  const timings = { fixtureNodes: 128, fixtureEdges: 127, coldLoadMs, warmMountMs, selectionMs, filterMs, measurement: "Headless Chromium end-to-end wall time including Playwright waits; not FPS or production latency." };
  console.log(`T08 graph responsiveness: ${JSON.stringify(timings)}`);
  await testInfo.attach("graph-responsiveness.json", { body: Buffer.from(JSON.stringify(timings, null, 2)), contentType: "application/json" });
  expect(warmMountMs).toBeLessThan(2_000);
  expect(selectionMs).toBeLessThan(2_000);
  expect(filterMs).toBeLessThan(2_000);
  expect(await currentCase(page)).toEqual(fixture);
});

test("the lazy evidence workspace shows loading while keeping the same case", async ({ page }) => {
  const simple = createDemoCase("connection", { caseId: "case-lazy-simple", ownerId: "lazy-boundary-fixture", retention: "session" });
  await page.addInitScript(value => {
    sessionStorage.setItem("whyscope.case-session.v1", JSON.stringify({ version: 1, case: value, persistence: "tab", revision: null, dirty: true, pendingSave: null }));
  }, simple);
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let intercepted!: () => void;
  const requested = new Promise<void>(resolve => { intercepted = resolve; });
  await page.route("**/src/EvidenceWorkspace.tsx*", async route => { intercepted(); await gate; await route.continue(); });
  await openWorkspace(page);
  await page.getByRole("button", { name: "Open Advanced", exact: true }).click();
  const before = await currentCase(page);
  await page.getByRole("tab", { name: "Evidence", exact: true }).click();
  try {
    await requested;
    await expect(page.getByText("Opening the evidence workspace…", { exact: true })).toBeVisible();
    expect(await currentCase(page)).toEqual(before);
  } finally { release(); }
  await expect(page.getByRole("region", { name: "Evidence workspace", exact: true })).toBeVisible();
  expect(await currentCase(page)).toEqual(before);
});

test("a failed lazy evidence module retains a readable source capture and reports no false success", async ({ page }) => {
  await page.route("**/src/EvidenceWorkspace.tsx*", route => route.abort("connectionfailed"));
  await openWorkspace(page);
  await page.getByRole("button", { name: "API HTTP 500", exact: true }).click();
  await page.getByRole("button", { name: "Open Advanced", exact: true }).click();
  const before = await currentCase(page);
  await page.getByRole("tab", { name: "Evidence", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("The interactive evidence view could not load. Your source captures remain available below.");
  await expect(page.locator(".react-flow__node")).toHaveCount(0);
  await page.getByText("Open raw capture", { exact: true }).click();
  await expect(page.getByLabel("Raw evidence 1", { exact: true })).toHaveText(before.evidence[0]!.content);
  expect(await currentCase(page)).toEqual(before);
});

test("the mobile demonstration keeps graph labels readable and preserves evidence through responsive layout changes", async ({ page }, testInfo) => {
  const browserErrors: string[] = [];
  page.on("pageerror", error => browserErrors.push(error.message));
  page.on("console", message => {
    if (["warning", "error"].includes(message.type()) && message.text().includes("[React Flow]")) browserErrors.push(message.text());
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await openWorkspace(page);
  await expect(page.locator(".react-flow__node")).toHaveCount(3);
  const before = await currentCase(page);
  const measurements: { viewport: number; minRenderedLabelPx: number }[] = [];
  for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await expect.poll(() => page.locator(".react-flow__node").first().evaluate(element => (element as HTMLElement).style.width)).toBe(viewport.width === 390 ? "150px" : "232px");
    const renderedLabelSize = () => page.locator(".react-flow__node").evaluateAll(nodes => Math.min(...nodes.map(node => {
      const label = node.querySelector(".graph-node-label")!;
      const scale = node.getBoundingClientRect().width / (node as HTMLElement).offsetWidth;
      return Number.parseFloat(getComputedStyle(label).fontSize) * scale;
    })));
    // A nominal 15px CSS font is not enough if fit-to-view scales it down.
    await expect.poll(renderedLabelSize).toBeGreaterThanOrEqual(12);
    measurements.push({ viewport: viewport.width, minRenderedLabelPx: await renderedLabelSize() });
    const widths = await page.evaluate(() => ({ viewport: innerWidth, root: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
    expect(widths.root).toBeLessThanOrEqual(widths.viewport);
    expect(widths.body).toBeLessThanOrEqual(widths.viewport);
    expect(await currentCase(page)).toEqual(before);
  }
  const event = before.observations.find(observation => observation.occurredAt !== null)!;
  await graphNode(page, event.id).click();
  const reader = page.getByRole("region", { name: "Evidence detail", exact: true });
  await expect(reader).toHaveAttribute("data-selection-key", `observation:${event.id}`);
  const evidence = before.evidence.find(record => event.evidenceIds.includes(record.id))!;
  await openSourceEvidence(page, evidence.id);
  await expect(reader.getByLabel(`Raw evidence ${evidence.id}`, { exact: true })).toHaveText(evidence.content);
  await expect(page.getByRole("button", { name: `Select event: ${event.summary}`, exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(await currentCase(page)).toEqual(before);
  expect(browserErrors).toEqual([]);
  await testInfo.attach("responsive-label-size.json", { body: Buffer.from(JSON.stringify(measurements, null, 2)), contentType: "application/json" });
});
