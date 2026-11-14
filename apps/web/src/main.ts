import { createDemoCase, demoCatalog, getCasePlanObservationId, getDiagnosticState } from "@whyscope/diagnostic-core";
import "./style.css";

function element<T extends HTMLElement>(selector: string): T {
  const value = document.querySelector<T>(selector);
  if (!value) throw new Error(`Missing fixture inspector element: ${selector}`);
  return value;
}

const picker = element<HTMLElement>("#demo-picker");
function openExample(id: (typeof demoCatalog)[number]["id"]) {
  const example = demoCatalog.find((candidate) => candidate.id === id)!;
  const value = createDemoCase(id, { caseId: `example-${id}`, ownerId: "local-example-reader", retention: "session" });
  element("#fixture-heading").textContent = example.title;
  element("#fixture-summary").textContent = value.observations[0]?.details ?? "No recognizable signal.";
  element("#fixture-source").textContent = `Simulated · ${value.dataSources[0]?.label} · Captured ${value.evidence[0]?.collectedAt}`;
  const planId = getCasePlanObservationId(value);
  const step = planId ? getDiagnosticState(value, planId).nextStep : null;
  element("#fixture-check").textContent = step?.question ?? "Keep the unknowns visible; inspect the available evidence.";
  element("#fixture-rationale").textContent = step?.rationale ?? "No safe supported check has been inferred.";
  const evidenceList = element("#fixture-evidence");
  evidenceList.replaceChildren();
  for (const [index, evidence] of value.evidence.entries()) {
    const disclosure = document.createElement("details");
    const label = document.createElement("summary");
    label.textContent = index === 0 ? "Open raw capture" : `Open emitted log ${index}`;
    const source = document.createElement("p");
    source.textContent = `Source ${evidence.sourceIds.join(", ")} · ${evidence.epistemicState} · Event time: ${evidence.occurredAt ?? "unknown"}`;
    const raw = document.createElement("pre");
    raw.textContent = evidence.content;
    disclosure.append(label, source, raw);
    evidenceList.append(disclosure);
  }
  for (const button of picker.querySelectorAll<HTMLButtonElement>("button")) button.setAttribute("aria-pressed", String(button.dataset["demo"] === id));
}
for (const example of demoCatalog) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = example.title;
  button.dataset["demo"] = example.id;
  button.addEventListener("click", () => openExample(example.id));
  picker.append(button);
}
openExample("connection");
