import type { SpotlightStep } from "./SpotlightTour.tsx";

const pressed = (target: HTMLElement) => target.getAttribute("aria-pressed") === "true";
const unavailable = "This control is not visible in the current workspace. Keep your case and filters as they are, skip this step, or exit and return from Help.";

/** Presentation instructions only: no case, permission or answer mutation. */
export function workspaceTourSteps(hasGraph: boolean): SpotlightStep[] {
  return [
    { id: "advanced", title: "Open the investigation workspace", target: '[data-tour="mode-advanced"]', unavailable,
      body: "Choose Advanced to follow records and their sources. Guided and Advanced use the same case; your evidence and answers stay with you.",
      action: { event: "click", complete: () => Boolean(document.querySelector('[data-tour="mode-advanced"][aria-pressed="true"]')) } },
    { id: "evidence", title: "Bring the evidence into view", target: '[data-tour="panel-evidence"]', unavailable,
      body: "Open Evidence. This panel connects the canvas, event timeline and inspector. It does not add relationships that were never supplied.",
      action: { event: "click", complete: target => target.getAttribute("aria-selected") === "true" } },
    { id: "timeline", title: "Follow one recorded event", target: '[data-tour="timeline-event"]', unavailable,
      body: "Select this event. The same record is selected in the canvas and inspector. Unknown event times remain unknown; ordering alone does not prove cause.",
      action: { event: "click", complete: target => pressed(target) && document.querySelector('.evidence-detail')?.getAttribute('data-selection-key') === target.getAttribute('data-record-key') } },
    { id: "source", title: "Open the selected source", target: '[data-tour="source-open"]', unavailable,
      body: "Open the selected source to inspect the capture behind the record. A label or highlighted path is not a substitute for this evidence.",
      action: { event: "click", complete: () => Boolean(document.activeElement?.closest('.evidence-detail')) } },
    { id: "provenance", title: "Read what was actually captured", target: '[data-tour="source-capture"]', unavailable,
      body: hasGraph ? "Review the raw capture and its metadata. Simulated samples are labeled. Layer names and links must come from supplied declarations and records, never guesses."
        : "This case has too little relationship evidence for a graph. The record list, original capture and diagnostic checks remain useful without inventing service links." },
    ...(hasGraph ? [
      { id: "layered", title: "Explore declared layers", target: '[data-tour="view-layered"]', unavailable,
        body: "Switch to 2.5D to separate declared layers. Records without a supplied role remain Unassigned. Depth is a reading aid, not proof of cause or impact.",
        action: { event: "click" as const, complete: pressed } },
      { id: "graph", title: "Return to the 2D view", target: '[data-tour="view-graph"]', unavailable,
        body: "Return to the default 2D view. Your selection, time filter and source context are shared. Every investigation function remains available here.",
        action: { event: "click" as const, complete: pressed } },
    ] : []),
    { id: "guided", title: "Return to one check at a time", target: '[data-tour="mode-guided"]', unavailable,
      body: "Choose Guided for a focused question and the evidence needed to answer it. This changes presentation, not your diagnostic progress.",
      action: { event: "click", complete: pressed } },
    { id: "check", title: "Choose the next check, not a guessed cause", target: '[data-tour="next-check"]', unavailable,
      body: "Read the question and its source before answering. Choose Not sure when evidence is missing. This tour never answers, verifies a repair or grants access for you." },
  ];
}
