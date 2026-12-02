import { writeFile } from "node:fs/promises";
import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";
import { buildEvidenceView, createArchitectureDemoCase, filterEvidenceView, getEvidenceSelection, type DiagnosticCase, type TelemetryCapture } from "../../packages/diagnostic-core/src/index.ts";
import { benchmarkT16, T16_LAYOUTS } from "../../scripts/t16-benchmark.ts";
import { createEvidenceGraphFixture } from "../fixtures/evidence-graph.ts";
import { openWorkspace } from "../e2e/workspace-helpers.ts";

const snapshot = (page: Page): Promise<{ case: DiagnosticCase; persistence: string }> => page.evaluate(() => JSON.parse(sessionStorage.getItem("whyscope.case-session.v1") ?? "null") as { case: DiagnosticCase; persistence: string });
const inspector = (page: Page) => page.getByRole("region", { name: "Evidence detail", exact: true });
const graph = (page: Page, layered: boolean) => page.getByRole("group", { name: layered ? "Layered evidence graph" : "Evidence graph", exact: true });
async function attachJson(testInfo: TestInfo, name: string, value: unknown) {
  const path = testInfo.outputPath(name);
  await writeFile(path, JSON.stringify(value, null, 2));
  await testInfo.attach(name, { path, contentType: "application/json" });
}
async function openDetails(details: Locator) {
  if (!await details.evaluate(element => (element as HTMLDetailsElement).open)) await details.locator(":scope > summary").click();
}
async function labelSizes(canvas: Locator) {
  return canvas.locator(".react-flow__node").evaluateAll(nodes => nodes.map(node => {
    const label = node.querySelector(".graph-node-label")!;
    return Number.parseFloat(getComputedStyle(label).fontSize) * node.getBoundingClientRect().width / (node as HTMLElement).offsetWidth;
  }));
}
async function readableZoom(canvas: Locator) {
  let actionCount = 0;
  while (Math.min(...await labelSizes(canvas)) < 12 && actionCount < 8) {
    await canvas.getByRole("button", { name: "Zoom in", exact: true }).click();
    await expect.poll(() => labelSizes(canvas).then(sizes => Math.min(...sizes))).toBeGreaterThan(0);
    await canvas.page().evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    actionCount++;
  }
  const minRenderedLabelPx = Math.min(...await labelSizes(canvas));
  expect(minRenderedLabelPx).toBeGreaterThanOrEqual(12);
  return { automatedZoomInActionCount: actionCount, minRenderedLabelPx };
}
async function previewCapture(page: Page, sampling: "on" | "off") {
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await page.getByRole("button", { name: "Use my own error", exact: true }).click();
  await page.getByText("Local Node telemetry", { exact: true }).click();
  await page.getByLabel("Trace recording", { exact: true }).selectOption(sampling);
  const response = page.waitForResponse(response => response.url().endsWith("/api/telemetry/demo"));
  await page.getByRole("button", { name: "Run local telemetry capture", exact: true }).click();
  const result = await response;
  expect(result.status()).toBe(200);
  const capture = await result.json() as TelemetryCapture;
  await expect(page.getByRole("heading", { name: "Review local telemetry", exact: true })).toBeVisible();
  expect(capture.spans).toHaveLength(sampling === "on" ? 3 : 0);
  expect(capture.logs).toHaveLength(2);
  return capture;
}
async function actualCase(page: Page, sampling: "on" | "off") {
  await openWorkspace(page);
  const before = await snapshot(page);
  await previewCapture(page, sampling);
  expect(await snapshot(page)).toEqual(before);
  await page.getByRole("checkbox", { name: "I reviewed these local records and want to start a new case.", exact: true }).check();
  await page.getByRole("button", { name: "Investigate reviewed telemetry", exact: true }).click();
  await expect(page.locator(".case-context")).toContainText("Local telemetry");
  if (sampling === "off") {
    await page.getByRole("button", { name: "Open Advanced", exact: true }).click();
    await page.getByRole("tab", { name: "Evidence", exact: true }).click();
  }
  const value = (await snapshot(page)).case;
  expect(value.relations).toHaveLength(sampling === "on" ? 4 : 0);
  expect(value.verifications).toEqual([]);
  await expect(page.getByRole("region", { name: "Evidence workspace", exact: true })).toBeVisible();
  return value;
}
async function assertProjection(page: Page, view: ReturnType<typeof buildEvidenceView>, layered: boolean) {
  const canvas = graph(page, layered);
  const nodeKeys = view.nodes.map(node => node.key).sort();
  await expect(canvas).toHaveAttribute("data-graph-nodes", String(nodeKeys.length));
  await expect(canvas).toHaveAttribute("data-graph-edges", String(view.edges.length));
  await expect.poll(() => canvas.locator(".react-flow__node").evaluateAll(nodes => nodes.map(node => node.getAttribute("data-id")).sort())).toEqual(nodeKeys);
  await expect.poll(() => canvas.locator(".react-flow__edge").evaluateAll(edges => edges.map(edge => edge.getAttribute("data-id")).sort())).toEqual(view.edges.map(edge => edge.key).sort());
  const timelineKeys = await page.locator(".incident-timeline button[data-record-key]").evaluateAll(nodes => nodes.map(node => node.getAttribute("data-record-key")).sort());
  expect(timelineKeys).toEqual(view.nodes.map(node => node.key).sort());
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
}
async function assertProof(page: Page, view: ReturnType<typeof buildEvidenceView>, key: string) {
  const expected = getEvidenceSelection(view, key)!;
  const reader = inspector(page);
  await expect(reader).toHaveAttribute("data-selection-key", key);
  await expect(reader).toContainText(expected.epistemicState);
  await openDetails(reader.locator(".inspector-metadata"));
  await expect(reader).toContainText(`${expected.ref.kind}: ${expected.ref.id}`);
  if (expected.relation) {
    await expect(reader).toContainText(expected.relation.rationale);
    await expect(reader).toContainText(expected.relation.traceId ?? "None supplied; no trace inferred");
    await expect(reader).toContainText("do not establish causality");
  }
  expect(await reader.locator(".raw-source").evaluateAll(nodes => nodes.map(node => node.getAttribute("data-evidence-id")).sort())).toEqual(expected.evidence.map(record => record.id).sort());
  for (const record of expected.evidence) {
    await openDetails(reader.locator(`.raw-source[data-evidence-id="${record.id}"]`));
    await expect(reader.getByLabel(`Raw evidence ${record.id}`, { exact: true })).toHaveText(record.content);
  }
  for (const source of expected.sources) await expect(reader.locator(".evidence-source-list")).toContainText(source.label);
}

test("actual sampled evidence preserves exact IDs, source proofs, selection and filters across layouts and modes", async ({ page }) => {
  const value = await actualCase(page, "on");
  const view = buildEvidenceView(value);
  expect(new Set(value.evidence.flatMap(record => record.telemetry?.serviceName ? [record.telemetry.serviceName] : []))).toEqual(new Set(["whyscope-demo-gateway", "whyscope-demo-worker"]));
  expect(view.edges).toHaveLength(4);
  const worker = view.nodes.find(node => node.evidenceIds.some(id => value.evidence.some(record => record.id === id && record.telemetry?.signal === "log" && record.telemetry.serviceName === "whyscope-demo-worker")))!;
  expect(worker).toBeDefined();
  for (const layout of T16_LAYOUTS) {
    await page.getByRole("button", { name: layout, exact: true }).click();
    await assertProjection(page, view, layout === "2.5D layers");
    for (const node of view.nodes) {
      await page.locator(`.incident-timeline button[data-record-key="${node.key}"]`).click();
      await assertProof(page, view, node.key);
    }
    await openDetails(page.locator(".relationship-disclosure"));
    for (const edge of view.edges) {
      await page.locator(`.evidence-relations button[data-relation-key="${edge.key}"]`).click();
      await assertProof(page, view, edge.key);
      await expect(graph(page, layout === "2.5D layers").locator(`.react-flow__edge[data-id="${edge.key}"]`)).toHaveClass(/selected/);
    }
  }
  await page.locator(`.incident-timeline button[data-record-key="${worker.key}"]`).click();
  await openDetails(page.locator(".time-controls"));
  const latest = view.timeline.known.map(node => node.occurredAt!).sort().at(-1)!;
  const workerStart = value.evidence.find(record => record.telemetry?.signal === "span" && record.telemetry.serviceName === "whyscope-demo-worker")!.occurredAt!;
  // A boundary strictly after the capture must remove every timestamped record.
  const afterCapture = new Date(Date.parse(latest) + 1).toISOString();
  await page.getByLabel("From (UTC)", { exact: true }).fill(afterCapture.replace(/Z$/, ""));
  await page.getByRole("checkbox", { name: "Include unknown event times", exact: true }).uncheck();
  await page.getByRole("button", { name: "Apply time filter", exact: true }).click();
  await expect(page.locator(".evidence-counts")).toHaveAttribute("data-visible-nodes", "0");
  await expect(page.locator(".evidence-counts")).toHaveAttribute("data-visible-edges", "0");
  await page.getByLabel("From (UTC)", { exact: true }).fill(workerStart.replace(/Z$/, ""));
  await page.getByLabel("To (UTC)", { exact: true }).fill(latest.replace(/Z$/, ""));
  await page.getByRole("button", { name: "Apply time filter", exact: true }).click();
  const interval = { from: workerStart, to: latest, includeUnknown: false };
  const timed = filterEvidenceView(view, interval);
  await assertProjection(page, timed, true);
  // Fast loopback spans can share one recorded millisecond. Equal event times
  // must survive an inclusive interval. The worker source gives a strict
  // relationship subset even when all three spans have the same start time.
  const workerSource = worker.sourceIds[0]!;
  await openDetails(page.locator(".evidence-exploration"));
  await page.getByLabel("Source filter", { exact: true }).selectOption(workerSource);
  const filtered = filterEvidenceView(view, { ...interval, sourceIds: [workerSource] });
  expect(filtered.nodes.length).toBeLessThan(view.nodes.length);
  expect(filtered.edges.length).toBeGreaterThan(0);
  expect(filtered.edges.length).toBeLessThan(view.edges.length);
  await page.locator(`.incident-timeline button[data-record-key="${worker.key}"]`).click();
  for (const layout of ["Graph and timeline", "2.5D layers", "Evidence list", "2.5D layers"] as const) {
    await page.getByRole("button", { name: layout, exact: true }).click();
    await expect(page.locator(".filter-active")).toHaveText("Time filter active");
    await expect(page.getByRole("checkbox", { name: "Include unknown event times", exact: true })).not.toBeChecked();
    await assertProof(page, filtered, worker.key);
    if (layout !== "Evidence list") await assertProjection(page, filtered, layout === "2.5D layers");
    else await expect(page.locator(`.evidence-list button[data-record-key="${worker.key}"]`)).toHaveAttribute("aria-pressed", "true");
    expect((await snapshot(page)).case).toEqual(value);
  }
  // Guided retains its existing source reader; switching modes does not grant
  // access or change evidence. Layout controls live in the evidence workspace.
  await page.getByRole("button", { name: "Continue in Guided", exact: true }).click();
  const guided = (await snapshot(page)).case;
  expect(guided.evidence).toEqual(value.evidence);
  expect(guided.relations).toEqual(value.relations);
  expect(guided.dataSources).toEqual(value.dataSources);
  await page.getByRole("button", { name: "Advanced Investigation", exact: true }).click();
  await page.getByRole("tab", { name: "Evidence", exact: true }).click();
  for (const layout of T16_LAYOUTS) {
    await page.getByRole("button", { name: layout, exact: true }).click();
    await assertProjection(page, filtered, layout === "2.5D layers");
    await assertProof(page, filtered, worker.key);
  }
  const advanced = (await snapshot(page)).case;
  expect(advanced.evidence).toEqual(value.evidence);
  expect(advanced.relations).toEqual(value.relations);
  expect(advanced.dataSources).toEqual(value.dataSources);
  await page.getByRole("checkbox", { name: "Keep a private copy on this device until I delete it.", exact: true }).check();
  await page.getByRole("button", { name: "Save a copy on this device", exact: true }).click();
  await expect(page.getByText("Saved on this device", { exact: true })).toBeVisible();
  const saved = await snapshot(page);
  await page.reload();
  await expect(page.locator(".case-context")).toContainText("Local telemetry");
  expect((await snapshot(page)).case).toEqual(saved.case);
  const report = await page.request.get(`/api/cases/${saved.case.id}/report`);
  expect(report.status()).toBe(200);
  expect(await report.text()).toContain(saved.case.id);
  await page.getByRole("button", { name: "Delete saved case", exact: true }).click();
  await expect(page.getByRole("button", { name: "Delete saved case", exact: true })).toHaveCount(0);
  expect((await page.request.get(`/api/cases/${saved.case.id}`)).status()).toBe(404);
});

test("actual sampling-off capture and discarded preview never invent links or replace an unapproved case", async ({ page }) => {
  await openWorkspace(page);
  const before = await snapshot(page);
  await previewCapture(page, "on");
  await expect(page.getByRole("button", { name: "Investigate reviewed telemetry", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Discard preview", exact: true }).click();
  expect(await snapshot(page)).toEqual(before);
  await page.goto("/");
  const value = await actualCase(page, "off");
  const view = buildEvidenceView(value);
  expect(value.evidence.filter(record => record.telemetry?.signal === "span")).toEqual([]);
  expect(view.graphSupported).toBe(false);
  for (const layout of T16_LAYOUTS) {
    await page.getByRole("button", { name: layout, exact: true }).click();
    await expect(page.locator(".graph-empty")).toContainText("without inventing a graph");
    await expect(page.locator(".react-flow__node, .react-flow__edge")).toHaveCount(0);
    await expect(page.locator(".evidence-list button[data-record-key]")).toHaveCount(view.nodes.length);
    await page.locator(".evidence-list button[data-record-key]").last().click();
    await assertProof(page, view, view.nodes.at(-1)!.key);
    expect((await snapshot(page)).case).toEqual(value);
  }
});

test("390px reduced-motion evidence supports reachable reading zoom, keyboard selection and 2D/list fallback", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const value = await actualCase(page, "on");
  const view = buildEvidenceView(value);
  const button = page.getByRole("button", { name: "2.5D layers", exact: true });
  await assertProjection(page, view, false);
  const baselineLabels = await labelSizes(graph(page, false));
  await graph(page, false).screenshot({ path: testInfo.outputPath("actual-on-mobile-2d.png") });
  const baselineReading = await readableZoom(graph(page, false));
  await button.focus(); await page.keyboard.press("Enter");
  await expect(button).toHaveAttribute("aria-pressed", "true");
  await assertProjection(page, view, true);
  const node = graph(page, true).locator(".react-flow__node").last();
  const key = (await node.getAttribute("data-id"))!;
  await node.focus(); await expect(node).toBeFocused();
  const focus = await node.evaluate(element => { const style = getComputedStyle(element); return { outline: style.outlineStyle, outlineWidth: style.outlineWidth, shadow: style.boxShadow }; });
  expect((focus.outline !== "none" && Number.parseFloat(focus.outlineWidth) > 0) || focus.shadow !== "none").toBe(true);
  await page.keyboard.press("Enter");
  await assertProof(page, view, key);
  const renderedLabels = await labelSizes(graph(page, true));
  await graph(page, true).screenshot({ path: testInfo.outputPath("actual-on-mobile-layered.png") });
  await attachJson(testInfo, "overview-label-sizes.json", { viewport: 390, baseline2D: baselineLabels, layered: renderedLabels });
  console.log(`T16 actual mobile label sizes: ${JSON.stringify({ baseline2D: baselineLabels, layered: renderedLabels })}`);
  // Record actual initial framing separately from explicit fit-all overview.
  // Readable framing and reachable zoom are engineering checks, not a
  // participant accessibility or comprehension result.
  const layeredReading = await readableZoom(graph(page, true));
  const pane = graph(page, true).locator(".react-flow__pane");
  await pane.scrollIntoViewIfNeeded();
  // Find an actual blank pane hit target. The production renderer has a
  // bottom-left reading toolbar where the old fixed drag coordinate landed.
  const panPoint = await pane.evaluate(element => {
    const bounds = element.getBoundingClientRect();
    for (const horizontal of [0.03, 0.97, 0.5]) {
      for (const vertical of [0.2, 0.4, 0.6]) {
        const x = bounds.left + bounds.width * horizontal;
        const y = bounds.top + bounds.height * vertical;
        if (document.elementFromPoint(x, y) === element) return { x, y };
      }
    }
    return null;
  });
  if (!panPoint) throw new Error("No visible blank canvas point is available for the pointer-pan check.");
  const viewport = graph(page, true).locator(".react-flow__viewport");
  const beforePan = await viewport.getAttribute("style");
  await page.mouse.move(panPoint.x, panPoint.y);
  await page.mouse.down();
  await page.mouse.move(panPoint.x + 38, panPoint.y + 30, { steps: 8 });
  await page.mouse.up();
  await expect(viewport).not.toHaveAttribute("style", beforePan!);
  const inspectorTextPx = await inspector(page).locator(":scope > p").first().evaluate(element => Number.parseFloat(getComputedStyle(element).fontSize));
  const rawSourceTextPx = await inspector(page).locator(".raw-source pre").first().evaluate(element => Number.parseFloat(getComputedStyle(element).fontSize));
  expect(inspectorTextPx).toBeGreaterThanOrEqual(12);
  // The final visual system raises raw capture text to at least 12px.
  expect(rawSourceTextPx).toBeGreaterThanOrEqual(12);
  expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(true);
  const motion = await graph(page, true).evaluate(element => element.getAnimations({ subtree: true }).filter(animation => animation.playState === "running").length);
  expect(motion).toBe(0);
  for (const layout of ["Evidence list", "Graph and timeline", "2.5D layers"]) {
    await page.getByRole("button", { name: layout, exact: true }).focus(); await page.keyboard.press("Enter");
    await expect(inspector(page)).toHaveAttribute("data-selection-key", key);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  }
  await page.getByRole("button", { name: "Open selected source", exact: true }).focus(); await page.keyboard.press("Enter");
  await expect(inspector(page).getByRole("heading", { name: "Evidence inspector", exact: true })).toBeFocused();
  expect((await snapshot(page)).case).toEqual(value);
  await page.screenshot({ path: testInfo.outputPath("actual-on-mobile-reduced-motion.png"), fullPage: true });
  await attachJson(testInfo, "accessibility-boundary.json", { viewport: 390, reducedMotion: true, initialOverview: { baseline2DMinPx: Math.min(...baselineLabels), layeredMinPx: Math.min(...renderedLabels), allInitialLabelsAtLeast12Px: Math.min(...baselineLabels, ...renderedLabels) >= 12 }, reachableReadingZoom: { baseline2D: baselineReading, layered: layeredReading }, inspectorTextPx, rawSourceTextPx, screenReaderUserStudy: "not performed", participantTrials: 0, measurement: "Automated user-control action counts; not human task time or ease. Initial overview limitation remains explicit." });
});

test("a failed optional layered renderer keeps the shared record list and source inspector", async ({ page }) => {
  await page.route("**/src/LayeredCanvas.tsx*", route => route.abort("connectionfailed"));
  const value = await actualCase(page, "on");
  await page.getByRole("button", { name: "2.5D layers", exact: true }).click();
  await expect(page.getByText("The graph could not be displayed. All records remain available in the list.", { exact: true })).toBeVisible();
  await page.locator(".evidence-list button[data-record-key]").last().click();
  await assertProof(page, buildEvidenceView(value), buildEvidenceView(value).nodes.at(-1)!.key);
  await page.getByRole("button", { name: "Graph and timeline", exact: true }).click();
  await assertProjection(page, buildEvidenceView(value), false);
  expect((await snapshot(page)).case).toEqual(value);
});

test("automated performance: actual captures and authored fixtures share 3 warm-up and 20 measured trials", async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  const reports = [];
  for (const sampling of ["on", "off"] as const) {
    const value = await actualCase(page, sampling);
    const report = await benchmarkT16(page, value, sampling === "on" ? "actual-sampling-on" : "actual-sampling-off");
    reports.push(report);
    expect((await snapshot(page)).case).toEqual(value);
    await attachJson(testInfo, `${report.material}.json`, report);
    expect.soft(report.performanceGuard.passed, `${report.material}: layered selection p95 engineering guard`).toBe(true);
  }
  const architecture = createArchitectureDemoCase({ caseId: "architecture-performance", ownerId: "architecture-performance-owner", retention: "session" });
  architecture.displayMode = "advanced";
  for (const { fixture, material } of [{ fixture: createEvidenceGraphFixture(128), material: "synthetic-128" }, { fixture: architecture, material: "authored-four-layer" }] as const) {
    await page.evaluate(value => sessionStorage.setItem("whyscope.case-session.v1", JSON.stringify({ version: 1, case: value, persistence: "tab", revision: null, dirty: true, pendingSave: null })), fixture);
    // Explicit reload avoids a fragment-only navigation retaining the old case.
    await page.reload();
    await page.getByRole("tab", { name: "Evidence", exact: true }).click();
    await assertProjection(page, buildEvidenceView(fixture), false);
    const report = await benchmarkT16(page, fixture, material);
    reports.push(report);
    expect((await snapshot(page)).case).toEqual(fixture);
    await attachJson(testInfo, `${report.material}.json`, report);
    expect.soft(report.performanceGuard.passed, `${material}: layered selection p95 engineering guard`).toBe(true);
  }
  console.log(`T16 controlled automated timings (not human task time): ${JSON.stringify(reports.map(({ material, renderedGraphNodes, renderedGraphEdges, conditions, performanceGuard }) => ({ material, renderedGraphNodes, renderedGraphEdges, conditions, performanceGuard })))}`);
});
