import { createHash } from "node:crypto";
import { cpus, platform, release } from "node:os";
import type { Page } from "@playwright/test";
import { buildEvidenceView, type DiagnosticCase } from "../packages/diagnostic-core/src/index.ts";

export const T16_LAYOUTS = ["Graph and timeline", "2.5D layers"] as const;
type Layout = typeof T16_LAYOUTS[number];
type Sample = { layout: Layout; trial: number; warmup: boolean; renderMs: number; selectionMs: number };

function summarize(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  return { n: sorted.length, medianMs: (sorted[9]! + sorted[10]!) / 2, p95Ms: sorted[Math.ceil(sorted.length * 0.95) - 1]! };
}

/** Controlled browser timings only. Never called from the participant timer. */
export async function benchmarkT16(page: Page, value: DiagnosticCase, material: "actual-sampling-on" | "actual-sampling-off" | "synthetic-128" | "authored-four-layer") {
  const view = buildEvidenceView(value);
  // Production T16 draws every canonical record when sourced relationships
  // exist, including isolated records without inventing an edge for them.
  const graphKeys = view.graphSupported ? view.nodes.map(node => node.key) : [];
  const choices = graphKeys.length > 1 ? graphKeys : view.nodes.map(node => node.key);
  if (choices.length < 2) throw new Error("The preregistered benchmark needs two distinct selectable records.");
  const baseline = choices[0]!;
  const target = choices[Math.floor(choices.length / 2)]!;
  const samples: Sample[] = [];
  // Alternate condition order each paired block. Both mounts start in the list
  // with the same selected record and the exact same canonical snapshot.
  for (let trial = 0; trial < 23; trial++) {
    const layouts = trial % 2 === 0 ? T16_LAYOUTS : [...T16_LAYOUTS].reverse();
    for (const layout of layouts) {
      await page.getByRole("button", { name: "Evidence list", exact: true }).click({ timeout: 10_000 });
      await page.locator(`.evidence-list button[data-record-key="${baseline}"]`).click({ timeout: 10_000 });
      const timing = await page.evaluate(async ({ layout, baseline, target, graphNodes, graphEdges }) => {
        const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        const graphLabel = layout === "Graph and timeline" ? "Evidence graph" : "Layered evidence graph";
        const selected = () => document.querySelector(".evidence-detail")?.getAttribute("data-selection-key");
        const ready = () => {
          if (graphEdges === 0) return Boolean(document.querySelector(".graph-empty")) && document.querySelectorAll(".evidence-list button[data-record-key]").length === graphNodes;
          const graph = document.querySelector(`[aria-label="${graphLabel}"]`);
          const nodes = graph?.querySelectorAll<HTMLElement>(".react-flow__node");
          return graph?.getAttribute("data-graph-nodes") === String(graphNodes)
            && graph.getAttribute("data-graph-edges") === String(graphEdges)
            && nodes?.length === graphNodes
            && graph.querySelectorAll(".react-flow__edge").length === graphEdges
            && [...nodes].every(node => node.getBoundingClientRect().width > 0 && getComputedStyle(node).visibility !== "hidden");
        };
        const settle = async (check: () => boolean) => {
          const deadline = performance.now() + 10_000;
          while (!check()) {
            if (performance.now() > deadline) throw new Error("Benchmark visible-update boundary timed out; retain this failure.");
            await frame();
          }
          // Two animation frames let the observed DOM update pass a render
          // opportunity. This is a paint proxy, not browser field INP.
          await frame(); await frame();
          if (!check()) throw new Error("Benchmark presentation changed before the measured render opportunity.");
        };
        const button = [...document.querySelectorAll<HTMLButtonElement>(".evidence-view-switch button")].find(button => button.textContent === layout);
        if (!button || selected() !== baseline) throw new Error("Benchmark starting condition is not identical.");
        const renderStart = performance.now(); button.click();
        await settle(ready);
        const renderMs = performance.now() - renderStart;
        const event = document.querySelector<HTMLButtonElement>(`.incident-timeline button[data-record-key="${target}"]`);
        if (!event) throw new Error("Benchmark target is missing from the shared timeline.");
        const selectionStart = performance.now(); event.click();
        await settle(() => selected() === target && event.getAttribute("aria-pressed") === "true"
          && (graphEdges === 0 || Boolean(document.querySelector(`[aria-label="${graphLabel}"] .react-flow__node[data-id="${target}"].selected`))));
        return { renderMs, selectionMs: performance.now() - selectionStart };
      }, { layout, baseline, target, graphNodes: view.graphSupported ? graphKeys.length : view.nodes.length, graphEdges: view.edges.length }).catch((error: unknown) => {
        // Preserve preceding and failed-trial context even when a measurement
        // cannot reach its boundary. Never summarize an incomplete run as n=20.
        console.error(`T16 incomplete automated measurements: ${JSON.stringify({ material, failedLayout: layout, failedTrial: trial + 1, warmup: trial < 3, samples, error: error instanceof Error ? error.message : String(error) })}`);
        throw error;
      });
      samples.push({ layout, trial: trial < 3 ? trial + 1 : trial - 2, warmup: trial < 3, ...timing });
    }
  }
  const conditions = T16_LAYOUTS.map(layout => {
    const measured = samples.filter(sample => sample.layout === layout && !sample.warmup);
    return { layout, initialRender: summarize(measured.map(sample => sample.renderMs)), selection: summarize(measured.map(sample => sample.selectionMs)) };
  });
  const baselineP95 = conditions[0]!.selection.p95Ms;
  const limitMs = Math.max(baselineP95 * 1.2, baselineP95 + 50);
  return {
    material,
    comparisonVersion: "Production optional T16; all canonical records in graph-supported cases. Separate from the historical development-only layout.",
    caseSnapshotSha256: createHash("sha256").update(JSON.stringify(value)).digest("hex"),
    canonicalRecords: view.nodes.length,
    renderedGraphNodes: graphKeys.length,
    renderedGraphEdges: view.edges.length,
    fallbackOnly: !view.graphSupported,
    provenance: material.startsWith("actual-") ? "Actual controlled local telemetry; same immutable snapshot in both layouts." : "Authored simulated fixture; not an actual service topology or human sample.",
    environment: { browser: page.context().browser()?.version(), node: process.version, os: `${platform()} ${release()}`, cpu: cpus()[0]?.model, viewport: page.viewportSize(), rendering: "Headless Chromium, deviceScaleFactor 1, default motion, no throttling, one evaluation worker" },
    measurement: "Browser performance.now: programmatic display-button click to matching graph/fallback DOM and two animation frames; timeline-button click to matching inspector, timeline and selected graph node plus two frames. Initial render means warm layout mount from list, not page load. Same state and timing boundary in both conditions. Not human task time, field INP, or actual screen-paint instrumentation.",
    order: "3 warm-up paired blocks then 20 measured paired blocks; alternating 2D/layered block order; all successful samples retained, timeout fails test",
    participantTrials: 0,
    conditions,
    samples,
    performanceGuard: { limitMs, layeredSelectionP95Ms: conditions[1]!.selection.p95Ms, passed: conditions[1]!.selection.p95Ms <= limitMs, interpretation: view.graphSupported ? "Local engineering guard only; no human-benefit claim." : "Unknown-data fallback control; not a visualization-performance gain." },
  };
}
