import type { EvidenceLayer } from "./evidence-presentation.ts";

/** Presentation state only. It never enters a DiagnosticCase or diagnostic report. */
export interface EvidencePresentationState {
  display: "graph" | "layered" | "list";
  selectionKey?: string | null;
  from: string;
  to: string;
  includeUnknown: boolean;
  timeFilter: { from?: string; to?: string; includeUnknown: boolean };
  filterError: string;
  layer: "all" | EvidenceLayer;
  ownerKey?: string;
  source: string;
  collapsedLayers: EvidenceLayer[];
  exploration: "none" | "path" | "related";
  focusExploration: boolean;
}
export function initialEvidencePresentation(): EvidencePresentationState {
  return { display: "graph", from: "", to: "", includeUnknown: true, timeFilter: { includeUnknown: true },
    filterError: "", layer: "all", source: "all", collapsedLayers: [], exploration: "none", focusExploration: false };
}
