import { expect, test, type Page } from "@playwright/test";
import { buildEvidenceView, type DiagnosticCase } from "../../packages/diagnostic-core/src/index.ts";
import { measureRenderedTopology } from "../evaluation/topology-geometry.ts";
import { createTopologyFixture } from "../fixtures/topology.ts";

const graph = (page: Page) => page.getByRole("group", { name: "Layered evidence graph", exact: true });
const caseData = (page: Page): Promise<DiagnosticCase> => page.evaluate(() => JSON.parse(sessionStorage.getItem("whyscope.case-session.v1")!).case);
async function openMap(page: Page, fixture?: DiagnosticCase) {
  if (fixture) {
    await page.addInitScript(value => sessionStorage.setItem("whyscope.case-session.v1",
      JSON.stringify({ version: 1, case: value, persistence: "tab", revision: null, dirty: true, pendingSave: null })), fixture);
    await page.goto("/#view=advanced");
  } else {
    await page.goto("/");
    await page.getByRole("button",{name:"Try a sample investigation",exact:true}).click();
    await page.getByRole("button",{name:"Open Advanced",exact:true}).click();
  }
  await page.getByRole("tab",{name:"Evidence",exact:true}).click();
  await page.getByRole("button",{name:"2.5D layers",exact:true}).click();
  await expect(graph(page).locator(".react-flow__edge-path").first()).toBeAttached();
}

test("a sample opened during guest identity confirmation remains available for investigation", async ({ page }) => {
  let reads = 0;
  let release!: () => void;
  let confirming!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const confirmation = new Promise<void>(resolve => { confirming = resolve; });
  await page.route("**/api/auth", async route => {
    const response = await route.fetch();
    if (++reads === 2) { confirming(); await held; }
    await route.fulfill({ response });
  });
  try {
    await page.goto("/");
    await confirmation;
    await page.getByRole("button", { name: "Try a sample investigation", exact: true }).click();
    await expect(page.locator("#active-case")).toBeVisible();
    const current = await caseData(page);
    const status = page.waitForResponse(response => new URL(response.url()).pathname === "/api/auth");
    release();
    await (await status).finished();
    await page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    await page.getByRole("button", { name: "Open Advanced", exact: true }).click({ timeout: 5_000 });
    await expect(page.getByRole("tab", { name: "Evidence", exact: true })).toBeVisible();
    expect((await caseData(page)).id).toBe(current.id);
  } finally { release(); }
});

test("landmark and layer drill-down filter the same case, records, timeline and source reader", async ({page}) => {
  await openMap(page);
  const initial = await caseData(page), view = buildEvidenceView(initial);
  const api = view.nodes.filter(n => n.evidenceIds.some(id => view.index.evidence.get(id)?.component?.name === "Requests API"));
  await expect(graph(page).locator(".topology-landmark")).toHaveCount(5);
  await graph(page).getByRole("button",{name:/^Explore Requests API ·/}).click();
  const focus = page.getByRole("navigation",{name:"Architecture focus"});
  await expect(focus).toContainText("Requests API");
  await expect(graph(page).locator(".react-flow__node")).toHaveCount(2);
  const timeline = page.getByRole("region",{name:"Incident timeline"});
  expect((await timeline.locator("button[data-record-key]").evaluateAll(items=>items.map(i=>i.getAttribute("data-record-key")))).sort()).toEqual(api.map(n=>n.key).sort());
  const key = api[0]!.key;
  await timeline.locator('[data-record-key="'+key+'"]').click();
  const reader = page.getByRole("region",{name:"Evidence detail"});
  for (const mode of ["Graph and timeline","Evidence list","2.5D layers"]) {
    await page.getByRole("button",{name:mode,exact:true}).click();
    await expect(reader).toHaveAttribute("data-selection-key",key);
    await expect(reader.locator("pre").first()).toHaveText(view.index.evidence.get(api[0]!.evidenceIds[0]!)!.content);
    await expect(focus).toContainText("Requests API");
  }
  await focus.getByRole("button",{name:"All layers",exact:true}).click();
  await expect(graph(page).locator(".react-flow__node")).toHaveCount(8);
  const layer = graph(page).getByRole("button",{name:"Focus Infrastructure layer",exact:true});
  await layer.focus(); await page.keyboard.press("Enter");
  await expect(graph(page).locator(".react-flow__node")).toHaveCount(3);
  await focus.getByRole("button",{name:"All layers",exact:true}).click();
  expect(await caseData(page)).toEqual(initial);
});

test("overview, detailed event times, direct edge hits and directional drill-down share original evidence", async ({page}) => {
  await openMap(page);
  const value = await caseData(page), view = buildEvidenceView(value);
  const canvas = graph(page);
  for (let i=0; i<3; i++) await canvas.getByRole("button",{name:"Zoom out",exact:true}).click();
  await expect(canvas).toHaveAttribute("data-detail","overview");
  await expect(canvas.locator(".topology-landmark-count").first()).toBeVisible();
  await expect(canvas.locator(".topology-record-copy").first()).toBeHidden();
  await canvas.getByRole("combobox", { name: "Explore a component" }).selectOption({ label: "Requests API (2)" });
  await expect(canvas.locator(".react-flow__node")).toHaveCount(2);
  await page.getByRole("navigation", { name: "Architecture focus" }).getByRole("button", { name: "All layers" }).click();
  await canvas.getByRole("button",{name:"Readable view",exact:true}).click();
  for (let i=0; i<2; i++) await canvas.getByRole("button",{name:"Zoom in",exact:true}).click();
  await expect(canvas).toHaveAttribute("data-detail","detail");
  await expect(canvas.locator(".topology-record-copy small").first()).toBeVisible();
  await canvas.getByRole("button",{name:"Readable view",exact:true}).click();
  await canvas.scrollIntoViewIfNeeded();
  const link = canvas.locator(".react-flow__edge").first();
  const edgeKey = (await link.getAttribute("data-id"))!;
  const edge = view.edges.find(e=>e.key===edgeKey)!;
  const hit = await link.evaluate(g=>{
    const path=g.querySelector<SVGPathElement>(".react-flow__edge-path")!, m=path.getScreenCTM()!;
    for (let length=8; length<path.getTotalLength()-5; length+=2) {
      const p=path.getPointAtLength(length).matrixTransform(m);
      if(document.elementFromPoint(p.x,p.y)?.closest(".react-flow__edge")===g) return {x:p.x,y:p.y};
    }
    return null;
  });
  expect(hit).not.toBeNull();
  await page.mouse.click(hit!.x,hit!.y);
  const reader = page.getByRole("region",{name:"Evidence detail"});
  await expect(reader).toHaveAttribute("data-selection-key",edge.key);
  await expect(reader).toContainText(edge.rationale);
  await page.locator('.incident-timeline [data-record-key="'+edge.from+'"]').click();
  await reader.locator(".record-neighbors > summary").click();
  await expect(reader.locator(".record-neighbors")).toContainText("From this record");
  const target = view.nodes.find(n=>n.key===edge.to)!;
  await reader.locator(".record-neighbors").getByRole("button",{name:target.label,exact:true}).click();
  await expect(reader).toHaveAttribute("data-selection-key",edge.to);
  await canvas.getByLabel("Highlight relationships").selectOption("related");
  await expect(canvas.locator(".topology-status")).toContainText("Wider impact is unknown");
  expect(await caseData(page)).toEqual(value);
});

test("dense mixed-provenance routes meet their ports and avoid occupied boxes at both viewport sizes", async ({page}, testInfo) => {
  const value = createTopologyFixture(), view = buildEvidenceView(value);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openMap(page, value);
  const canvas = graph(page);
  const endpoints = view.edges.map(({ key, from, to }) => ({ key, from, to }));
  for (const viewport of [
    { width: 1440, height: 1000, previousCrossingPairs: 598 },
    { width: 390, height: 844, previousCrossingPairs: 1447 },
  ]) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await expect(canvas.locator(".react-flow__edge-path")).toHaveCount(endpoints.length);
    await expect.poll(() => canvas.locator(".react-flow__node").first().evaluate(node =>
      node.getBoundingClientRect().height / new DOMMatrix(getComputedStyle(node.closest(".react-flow__viewport")!).transform).a
    )).toBeCloseTo(viewport.width === 390 ? 46 : 30, 0);
    const metrics = await canvas.evaluate(measureRenderedTopology, endpoints);
    await testInfo.attach("rendered-topology-" + viewport.width + ".json", {
      body: JSON.stringify(metrics), contentType: "application/json",
    });
    expect(metrics.obstacleHits).toBe(0);
    expect(metrics.labelHits).toBe(0);
    expect(metrics.worstPortGap).toBeLessThan(1.5);
    expect(metrics.crossedPairs).toBeLessThan(viewport.previousCrossingPairs);
  }
  expect(await canvas.locator(".relation-suggested .react-flow__edge-path").first().evaluate(p=>getComputedStyle(p).strokeDasharray)).toMatch(/7/);
  expect(await canvas.locator(".relation-explicit-trace .react-flow__edge-path").first().evaluate(p=>getComputedStyle(p).strokeDasharray)).toBe("none");
  await expect(canvas.locator(".topology-landmark").filter({hasText:"Public gateway"})).toHaveCount(2);
  const names = ["queue · browser", "queue · server", "service · browser", "service · server"].map(s => "Dispatch · " + s);
  for (const name of names) await expect(canvas.getByRole("button", { name: new RegExp("^Explore " + name + " ·") })).toHaveCount(1);
  const filters = page.locator("details.evidence-exploration");
  if (!await filters.evaluate(element => (element as HTMLDetailsElement).open)) await filters.locator(":scope > summary").click();
  const group = filters.getByRole("combobox", { name: "Component group", exact: true });
  await expect(group).toBeVisible();
  expect((await group.locator("option").allTextContents()).filter(text => text.startsWith("Dispatch")).sort()).toEqual(names);
  await canvas.getByRole("button", { name: "Overview", exact: true }).click();
  const jump = canvas.getByRole("combobox", { name: "Explore a component" });
  expect((await jump.locator("option").allTextContents()).filter(text => text.startsWith("Dispatch")).sort()).toEqual(names.map(s => s + " (3)"));
  await jump.selectOption({ label: "Dispatch · queue · server (3)" });
  const expected = view.nodes.filter(node => node.evidenceIds.some(id => {
    const record = view.index.evidence.get(id);
    return record?.component?.name === "Dispatch" && record.component.kind === "queue" && record.sourceIds.includes("graph-source-server");
  })).map(node => node.key).sort();
  expect(await page.locator(".incident-timeline [data-record-key]").evaluateAll(items => items.map(item => item.getAttribute("data-record-key")).sort())).toEqual(expected);
  expect(await caseData(page)).toEqual(value);
});
