import { expect, test, type Locator, type Page } from "@playwright/test";
import { buildEvidenceView, createArchitectureDemoCase, filterEvidenceView, getEvidenceSelection, type DiagnosticCase, type TelemetryCapture } from "../../packages/diagnostic-core/src/index.ts";
import { openWorkspace } from "./workspace-helpers.ts";

type View = ReturnType<typeof buildEvidenceView>;
const layouts = ["Graph and timeline", "2.5D layers"] as const;
const currentCase = (page: Page): Promise<DiagnosticCase> => page.evaluate(() => (JSON.parse(sessionStorage.getItem("whyscope.case-session.v1") ?? "null") as { case: DiagnosticCase }).case);
const inspector = (page: Page) => page.getByRole("region", { name: "Evidence detail", exact: true });
const canvas = (page: Page, layered = true) => page.getByRole("group", { name: layered ? "Layered evidence graph" : "Evidence graph", exact: true });

async function openDetails(details: Locator) {
  if (!await details.evaluate(element => (element as HTMLDetailsElement).open)) await details.locator(":scope > summary").click();
}
async function loadArchitecture(page: Page) {
  const value = createArchitectureDemoCase({ caseId: "layered-authored-case", ownerId: "layered-authored-owner", retention: "session", recordedAt: "2026-11-21T02:00:00.000Z" });
  value.displayMode = "advanced";
  await page.addInitScript(fixture => sessionStorage.setItem("whyscope.case-session.v1", JSON.stringify({ version: 1, case: fixture, persistence: "tab", revision: null, dirty: true, pendingSave: null })), value);
  await page.goto("/#view=advanced");
  await page.getByRole("tab", { name: "Evidence", exact: true }).click();
  await expect(page.getByRole("region", { name: "Evidence workspace", exact: true })).toBeVisible();
  return value;
}
function layerOf(view: View, node: View["nodes"][number]) {
  const declarations = node.evidenceIds.map(id => view.index.evidence.get(id)?.component?.layer);
  const known = new Set(declarations.filter(layer => layer !== undefined));
  return known.size === 0 ? "unassigned" : known.size === 1 && declarations.every(Boolean) ? [...known][0]! : "mixed";
}
function inLayer(view: View, layer: string): View {
  const nodes = view.nodes.filter(node => layerOf(view, node) === layer);
  const keys = new Set(nodes.map(node => node.key));
  const edges = view.edges.filter(edge => keys.has(edge.from) && keys.has(edge.to));
  return { ...view, nodes, edges, graphSupported: edges.length > 0, timeline: { known: view.timeline.known.filter(node => keys.has(node.key)), unknown: view.timeline.unknown.filter(node => keys.has(node.key)) } };
}
async function assertProjection(page: Page, view: View, layered: boolean, renderGraph = view.graphSupported) {
  await expect(page.locator(".evidence-counts")).toHaveAttribute("data-visible-nodes", String(view.nodes.length));
  await expect(page.locator(".evidence-counts")).toHaveAttribute("data-visible-edges", String(view.edges.length));
  const timelineKeys = await page.locator(".incident-timeline button[data-record-key]").evaluateAll(nodes => nodes.map(node => node.getAttribute("data-record-key")).sort());
  expect(timelineKeys).toEqual(view.nodes.map(node => node.key).sort());
  if (!renderGraph) {
    await expect(page.locator(".react-flow__node, .react-flow__edge")).toHaveCount(0);
    await expect(page.locator(".evidence-list button[data-record-key]")).toHaveCount(view.nodes.length);
    return;
  }
  const graph = canvas(page, layered);
  await expect(graph).toHaveAttribute("data-graph-nodes", String(view.nodes.length));
  await expect(graph).toHaveAttribute("data-graph-edges", String(view.edges.length));
  await expect.poll(() => graph.locator(".react-flow__node").evaluateAll(nodes => nodes.map(node => node.getAttribute("data-id")).sort())).toEqual(view.nodes.map(node => node.key).sort());
  await expect.poll(() => graph.locator(".react-flow__edge").evaluateAll(edges => edges.map(edge => edge.getAttribute("data-id")).sort())).toEqual(view.edges.map(edge => edge.key).sort());
}
async function assertProof(page: Page, view: View, key: string) {
  const expected = getEvidenceSelection(view, key)!;
  const reader = inspector(page);
  await expect(reader).toHaveAttribute("data-selection-key", key);
  await expect(reader).toContainText(expected.epistemicState);
  if (expected.relation) {
    await expect(reader).toContainText(expected.relation.rationale);
    await expect(reader).toContainText("do not establish causality");
  }
  expect(await reader.locator(".raw-source").evaluateAll(nodes => nodes.map(node => node.getAttribute("data-evidence-id")).sort())).toEqual(expected.evidence.map(record => record.id).sort());
  for (const record of expected.evidence) {
    await openDetails(reader.locator(`.raw-source[data-evidence-id="${record.id}"]`));
    await expect(reader.getByLabel(`Raw evidence ${record.id}`, { exact: true })).toHaveText(record.content);
    if (record.component) {
      const metadata = reader.locator(`.raw-source[data-evidence-id="${record.id}"] .raw-metadata`);
      await openDetails(metadata);
      await expect(metadata).toContainText(record.component.name);
      await expect(metadata).toContainText(record.component.kind);
    }
  }
  for (const source of expected.sources) await expect(reader.locator(".evidence-source-list")).toContainText(source.label);
}
async function actualTelemetry(page: Page, sampling: "on" | "off") {
  await openWorkspace(page);
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await page.getByRole("button", { name: "Use my own error", exact: true }).click();
  await page.getByText("Local Node telemetry", { exact: true }).click();
  await page.getByLabel("Trace recording", { exact: true }).selectOption(sampling);
  const response = page.waitForResponse(response => response.url().endsWith("/api/telemetry/demo"));
  await page.getByRole("button", { name: "Run local telemetry capture", exact: true }).click();
  const result = await response;
  expect(result.status()).toBe(200);
  const capture = await result.json() as TelemetryCapture;
  expect(capture.spans).toHaveLength(sampling === "on" ? 3 : 0);
  expect(capture.logs).toHaveLength(2);
  await page.getByRole("checkbox", { name: "I reviewed these local records and want to start a new case.", exact: true }).check();
  await page.getByRole("button", { name: "Investigate reviewed telemetry", exact: true }).click();
  await expect(page.locator(".case-context")).toContainText("Local telemetry");
  await page.getByRole("button", { name: "Open Advanced", exact: true }).click();
  await page.getByRole("tab", { name: "Evidence", exact: true }).click();
  return currentCase(page);
}

test("the production cross-layer sample is optional, simulated and preserves isolated records without invented joins", async ({ page }) => {
  await openWorkspace(page);
  await expect(page.getByRole("button", { name: "Graph and timeline", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "2.5D layers", exact: true })).toBeVisible();
  await expect(page.locator(".t16-study-panel")).toHaveCount(0);
  await page.getByRole("button", { name: "Cross-layer sample", exact: true }).click();
  const value = await currentCase(page);
  const view = buildEvidenceView(value);
  expect(value.epistemicState).toBe("simulated");
  expect(view.nodes).toHaveLength(8);
  expect(view.edges).toHaveLength(5);
  expect(new Set(view.nodes.map(node => layerOf(view, node)))).toEqual(new Set(["frontend", "api", "services", "infrastructure"]));
  const isolated = view.nodes.filter(node => !view.edges.some(edge => edge.from === node.key || edge.to === node.key));
  expect(isolated).toHaveLength(2);
  expect(isolated.map(node => layerOf(view, node)).sort()).toEqual(["frontend", "infrastructure"]);
  for (const layout of layouts) {
    await page.getByRole("button", { name: layout, exact: true }).click();
    await assertProjection(page, view, layout === "2.5D layers");
    for (const node of isolated) {
      await page.locator(`.incident-timeline button[data-record-key="${node.key}"]`).click();
      await assertProof(page, view, node.key);
    }
    await expect(page.locator(".graph-legend")).toContainText("Associations, not proven causes");
    expect(await currentCase(page)).toEqual(value);
  }
});

test("layer, source and event-time filters share selection and source proofs across layouts and Guided/Advanced", async ({ page }) => {
  const value = await loadArchitecture(page);
  const view = buildEvidenceView(value);
  const services = inLayer(view, "services");
  const target = services.nodes.find(node => node.evidenceIds.some(id => view.index.evidence.get(id)?.telemetry?.signal === "log"))!;
  const from = services.timeline.known.map(node => node.occurredAt!).sort()[0]!;
  const sourceId = target.sourceIds[0]!;
  await page.getByRole("button", { name: "2.5D layers", exact: true }).click();
  await page.locator(`.incident-timeline button[data-record-key="${target.key}"]`).click();
  await openDetails(page.locator(".evidence-exploration"));
  await page.getByLabel("Layer filter", { exact: true }).selectOption("services");
  await page.getByLabel("Source filter", { exact: true }).selectOption(sourceId);
  await openDetails(page.locator(".time-controls"));
  await page.getByLabel("From (UTC)", { exact: true }).fill(from.replace(/Z$/, ""));
  const displayedFrom = await page.getByLabel("From (UTC)", { exact: true }).inputValue();
  await page.getByRole("checkbox", { name: "Include unknown event times", exact: true }).uncheck();
  await page.getByRole("button", { name: "Apply time filter", exact: true }).click();
  const filtered = inLayer(filterEvidenceView(view, { from, sourceIds: [sourceId], includeUnknown: false }), "services");
  expect(filtered.nodes).toHaveLength(2);
  expect(filtered.edges).toHaveLength(1);
  // Guided keeps its source reader. Return to Advanced to verify the same
  // presentation, selection and filters alongside the unchanged case.
  await page.getByRole("button", { name: "Guided Diagnosis", exact: true }).click();
  expect({ ...await currentCase(page), displayMode: value.displayMode }).toEqual(value);
  await page.getByRole("button", { name: "Advanced Investigation", exact: true }).click();
  await page.getByRole("tab", { name: "Evidence", exact: true }).click();
  for (const layout of [...layouts, "Evidence list"] as const) {
      await page.getByRole("button", { name: layout, exact: true }).click();
      await expect(page.getByLabel("Layer filter", { exact: true })).toHaveValue("services");
      await expect(page.getByLabel("Source filter", { exact: true })).toHaveValue(sourceId);
      await expect(page.getByLabel("From (UTC)", { exact: true })).toHaveValue(displayedFrom);
      await assertProof(page, view, target.key);
      if (layout !== "Evidence list") await assertProjection(page, filtered, layout === "2.5D layers");
      else await expect(page.locator(`.evidence-list button[data-record-key="${target.key}"]`)).toHaveAttribute("aria-pressed", "true");
      const current = await currentCase(page);
      expect({ ...current, displayMode: value.displayMode }).toEqual(value);
  }
  await openDetails(page.locator(".evidence-exploration"));
  await page.getByLabel("Layer filter", { exact: true }).selectOption("frontend");
  await expect(inspector(page)).toHaveAttribute("data-selection-key", "");
  await page.getByLabel("Layer filter", { exact: true }).selectOption("all");
  await page.getByLabel("Source filter", { exact: true }).selectOption("all");
  await openDetails(page.locator(".time-controls"));
  await page.getByRole("button", { name: "Clear time filter", exact: true }).click();
  await page.getByRole("button", { name: "2.5D layers", exact: true }).click();
  await assertProjection(page, view, true);
});

test("collapse changes presentation only and timeline selection restores a hidden layer", async ({ page }) => {
  const value = await loadArchitecture(page);
  const view = buildEvidenceView(value);
  await page.getByRole("button", { name: "2.5D layers", exact: true }).click();
  const selected = inLayer(view, "services").nodes[0]!;
  await page.locator(`.incident-timeline button[data-record-key="${selected.key}"]`).click();
  await openDetails(page.locator(".evidence-exploration"));
  await page.getByRole("button", { name: "Collapse API layer", exact: true }).click();
  await expect(page.getByRole("button", { name: "Expand API layer", exact: true })).toBeVisible();
  await expect(canvas(page).locator(".react-flow__node")).toHaveCount(6);
  await expect(canvas(page).locator(".react-flow__edge")).toHaveCount(3);
  await expect(page.getByText("2 records and 2 links hidden from the canvas. No replacement links are inferred.", { exact: true })).toBeVisible();
  await expect(page.locator(".incident-timeline button[data-record-key]")).toHaveCount(8);
  await assertProof(page, view, selected.key);
  await page.getByRole("button", { name: "Evidence list", exact: true }).click();
  await expect(page.locator(".evidence-list button[data-record-key]")).toHaveCount(8);
  await page.getByRole("button", { name: "2.5D layers", exact: true }).click();
  const hidden = inLayer(view, "api").nodes[0]!;
  await page.locator(`.incident-timeline button[data-record-key="${hidden.key}"]`).click();
  await expect(page.getByRole("button", { name: "Collapse API layer", exact: true })).toBeVisible();
  await assertProjection(page, view, true);
  await assertProof(page, view, hidden.key);
  await page.getByRole("button", { name: "Collapse Infrastructure layer", exact: true }).click();
  await page.getByRole("button", { name: "Expand all layers", exact: true }).click();
  await assertProjection(page, view, true);
  expect(await currentCase(page)).toEqual(value);
});

test("an isolated layer and zero-link exploration remain inspectable in both graph layouts", async ({ page }) => {
  const value = await loadArchitecture(page);
  const view = buildEvidenceView(value);
  const frontend = inLayer(view, "frontend");
  const infrastructure = inLayer(view, "infrastructure");
  const queue = infrastructure.nodes.find(node => node.evidenceIds.some(id => view.index.evidence.get(id)?.component?.kind === "queue"))!;
  expect(frontend.nodes).toHaveLength(1);
  expect(frontend.edges).toHaveLength(0);
  expect(infrastructure.nodes).toHaveLength(3);
  expect(infrastructure.edges).toHaveLength(1);
  await openDetails(page.locator(".evidence-exploration"));
  for (const layout of layouts) {
    const layered = layout === "2.5D layers";
    await page.getByRole("button", { name: layout, exact: true }).click();
    await page.getByLabel("Layer filter", { exact: true }).selectOption("frontend");
    await assertProjection(page, frontend, layered, true);
    await expect(canvas(page, layered)).toContainText("No visible link in this view");
    await page.locator(`.incident-timeline button[data-record-key="${frontend.nodes[0]!.key}"]`).click();
    await assertProof(page, view, frontend.nodes[0]!.key);

    await page.getByLabel("Layer filter", { exact: true }).selectOption("infrastructure");
    await assertProjection(page, infrastructure, layered);
    await page.locator(`.incident-timeline button[data-record-key="${queue.key}"]`).click();
    await page.getByRole("button", { name: "Explore related scope", exact: true }).click();
    await expect(page.locator(".exploration-result")).toContainText(/1 highlighted records? · 0 recorded links?/);
    await page.getByRole("checkbox", { name: "Show only highlighted records in canvas", exact: true }).check();
    const graph = canvas(page, layered);
    await expect(graph).toHaveAttribute("data-graph-nodes", "1");
    await expect(graph).toHaveAttribute("data-graph-edges", "0");
    await expect(graph.locator(".react-flow__node")).toHaveCount(1);
    await expect(graph.locator(".react-flow__node")).toHaveAttribute("data-id", queue.key);
    await expect(graph.locator(".react-flow__edge")).toHaveCount(0);
    await expect(graph).toContainText("No visible link in this view");
    await expect(page.locator(".incident-timeline button[data-record-key]")).toHaveCount(3);
    await assertProof(page, view, queue.key);
    expect(await currentCase(page)).toEqual(value);
    await page.getByRole("button", { name: "Clear exploration", exact: true }).click();
    await page.getByLabel("Layer filter", { exact: true }).selectOption("all");
    await assertProjection(page, view, layered);
  }
});

test("recorded paths and related scope exclude disconnected browser and queue records and preserve exact link proofs", async ({ page }) => {
  const value = await loadArchitecture(page);
  const view = buildEvidenceView(value);
  const target = view.nodes.find(node => node.evidenceIds.some(id => view.index.evidence.get(id)?.component?.layer === "services" && view.index.evidence.get(id)?.telemetry?.signal === "log"))!;
  const traceKeys = view.nodes.filter(node => node.evidenceIds.some(id => view.index.evidence.get(id)?.telemetry !== undefined)).map(node => node.key).sort();
  await openDetails(page.locator(".evidence-exploration"));
  for (const layout of layouts) {
    await page.getByRole("button", { name: layout, exact: true }).click();
    await page.locator(`.incident-timeline button[data-record-key="${target.key}"]`).click();
    for (const action of ["Follow recorded error path", "Explore related scope"]) {
      await page.getByRole("button", { name: action, exact: true }).click();
      const graph = canvas(page, layout === "2.5D layers");
      // The log's recorded ancestry is API span -> service span -> service log.
      // The database branch is related scope, not this selected error's path.
      const expectedNodes = action === "Follow recorded error path" ? view.nodes.filter(node => node.key === target.key || node.evidenceIds.some(id => id.endsWith("-api-span") || id.endsWith("-service-span"))).map(node => node.key).sort() : traceKeys;
      const expectedEdges = view.edges.filter(edge => expectedNodes.includes(edge.from) && expectedNodes.includes(edge.to)).map(edge => edge.key).sort();
      expect(expectedNodes).toHaveLength(action === "Follow recorded error path" ? 3 : 6);
      expect(expectedEdges).toHaveLength(action === "Follow recorded error path" ? 2 : 5);
      await expect.poll(() => graph.locator(".react-flow__node.evidence-highlighted").evaluateAll(nodes => nodes.map(node => node.getAttribute("data-id")).sort())).toEqual(expectedNodes);
      await expect.poll(() => graph.locator(".react-flow__edge.evidence-highlighted").evaluateAll(edges => edges.map(edge => edge.getAttribute("data-id")).sort())).toEqual(expectedEdges);
      await expect(page.locator(".exploration-result")).toContainText(action === "Follow recorded error path" ? "not proven failure causes or propagation" : "not a verified blast radius or a complete affected system");
      await assertProjection(page, view, layout === "2.5D layers");
      await page.getByRole("checkbox", { name: "Show only highlighted records in canvas", exact: true }).check();
      await expect(graph.locator(".react-flow__node")).toHaveCount(expectedNodes.length);
      await expect(graph.locator(".react-flow__edge")).toHaveCount(expectedEdges.length);
      await expect(page.locator(".incident-timeline button[data-record-key]")).toHaveCount(8);
      await page.getByRole("checkbox", { name: "Show only highlighted records in canvas", exact: true }).uncheck();
      await assertProjection(page, view, layout === "2.5D layers");
      await openDetails(page.locator(".relationship-disclosure"));
      for (const edge of view.edges) {
        await page.locator(`.evidence-relations button[data-relation-key="${edge.key}"]`).click();
        await assertProof(page, view, edge.key);
      }
      await page.getByRole("button", { name: "Clear exploration", exact: true }).click();
      await expect(graph.locator(".evidence-highlighted")).toHaveCount(0);
      await page.locator(`.incident-timeline button[data-record-key="${target.key}"]`).click();
    }
    expect(await currentCase(page)).toEqual(value);
  }
});

for (const sampling of ["on", "off"] as const) test(`actual sampling-${sampling} keeps undeclared roles unassigned and missing trace links absent`, async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const value = await actualTelemetry(page, sampling);
  const view = buildEvidenceView(value);
  expect(value.evidence.every(record => record.component === undefined)).toBe(true);
  expect(view.edges).toHaveLength(sampling === "on" ? 4 : 0);
  await page.getByRole("button", { name: "2.5D layers", exact: true }).focus();
  await page.keyboard.press("Enter");
  await assertProjection(page, view, true);
  if (sampling === "on") {
    const graph = canvas(page);
    const roleValues = await graph.locator(".react-flow__node [data-layer]").evaluateAll(nodes => nodes.map(node => node.getAttribute("data-layer")));
    expect(roleValues).toHaveLength(6);
    expect(new Set(roleValues)).toEqual(new Set(["unassigned"]));
    const visibleLabels = () => graph.evaluate(element => {
      const bounds = element.getBoundingClientRect();
      return [...element.querySelectorAll<HTMLElement>(".react-flow__node")].filter(node => {
        const box = node.getBoundingClientRect();
        return box.right > bounds.left && box.left < bounds.right && box.bottom > bounds.top && box.top < bounds.bottom;
      }).map(node => Number.parseFloat(getComputedStyle(node.querySelector(".graph-node-label")!).fontSize) * node.getBoundingClientRect().width / node.offsetWidth);
    });
    await expect.poll(async () => { const sizes = await visibleLabels(); return sizes.length > 0 && Math.min(...sizes) >= 12; }).toBe(true);
    const target = graph.locator(".react-flow__node").last();
    const key = (await target.getAttribute("data-id"))!;
    await target.focus(); await page.keyboard.press("Enter");
    await expect(target).toBeFocused();
    await assertProof(page, view, key);
    await expect(graph.locator(`.react-flow__node[data-id="${key}"]`)).toHaveClass(/selected/);
    expect(await graph.evaluate(element => element.getAnimations({ subtree: true }).filter(animation => animation.playState === "running").length)).toBe(0);
  } else {
    await expect(page.locator(".graph-empty")).toContainText("without inventing a graph");
    await page.locator(".evidence-list button[data-record-key]").last().focus(); await page.keyboard.press("Enter");
    await assertProof(page, view, view.nodes.at(-1)!.key);
  }
  await page.getByRole("button", { name: "Evidence list", exact: true }).focus(); await page.keyboard.press("Enter");
  await expect(page.locator(".evidence-list button[data-record-key]")).toHaveCount(view.nodes.length);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(await currentCase(page)).toEqual(value);
  await page.screenshot({ path: testInfo.outputPath(`actual-${sampling}-390px.png`), fullPage: true });
});

test("declared metadata and provenance survive save/reload/report while layered module failure keeps 2D/list recovery", async ({ page }) => {
  await page.route("**/src/LayeredCanvas.tsx*", route => route.abort("connectionfailed"));
  await openWorkspace(page);
  await page.getByRole("button", { name: "Cross-layer sample", exact: true }).click();
  const value = await currentCase(page);
  const view = buildEvidenceView(value);
  await page.getByRole("button", { name: "2.5D layers", exact: true }).click();
  await expect(page.getByText("The graph could not be displayed. All records remain available in the list.", { exact: true })).toBeVisible();
  await page.locator(".evidence-list button[data-record-key]").last().click();
  await assertProof(page, view, view.nodes.at(-1)!.key);
  await page.getByRole("button", { name: "Graph and timeline", exact: true }).click();
  await assertProjection(page, view, false);
  await page.getByRole("checkbox", { name: "Keep a private copy on this device until I delete it.", exact: true }).check();
  await page.getByRole("button", { name: "Save a copy on this device", exact: true }).click();
  await expect(page.getByText("Saved on this device", { exact: true })).toBeVisible();
  const saved = await currentCase(page);
  expect(saved.evidence.map(record => record.component)).toEqual(value.evidence.map(record => record.component));
  expect(saved.evidence.map(record => [record.content, record.epistemicState, record.origin, record.occurredAt])).toEqual(value.evidence.map(record => [record.content, record.epistemicState, record.origin, record.occurredAt]));
  expect(saved.relations.map(record => [record.kind, record.rationale, record.traceId])).toEqual(value.relations.map(record => [record.kind, record.rationale, record.traceId]));
  await page.reload();
  await expect(page.getByText("Saved on this device", { exact: true })).toBeVisible();
  expect(await currentCase(page)).toEqual(saved);
  const response = await page.request.get(`/api/cases/${saved.id}/report`);
  expect(response.status()).toBe(200);
  const report = await response.text();
  expect(report).toContain(saved.id);
  expect(report).toContain("simulated");
  expect(JSON.parse(report).evidence.map((record: { component?: unknown }) => record.component)).toEqual(saved.evidence.map(record => record.component));
  expect(report).not.toContain('"content":');
  await page.getByRole("button", { name: "Delete saved case", exact: true }).click();
  await expect(page.getByRole("button", { name: "Delete saved case", exact: true })).toHaveCount(0);
  expect((await page.request.get(`/api/cases/${saved.id}`)).status()).toBe(404);
});
