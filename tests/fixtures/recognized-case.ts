import { classify, parseDiagnosticCase, type DiagnosticCase } from "../../packages/diagnostic-core/src/index.ts";
import { createCaseFixture, createObservedCaseFixture, FIXTURE_TIME } from "./case.ts";

/** Authored schema test input only: observed labels exercise validation, not a live fault. */
export function createRecognizedCaseFixture(input: string, simulated = false): DiagnosticCase {
  const value = simulated ? createCaseFixture() : createObservedCaseFixture();
  value.observations = [];
  value.evidence = [];
  value.relations = [];
  value.hypotheses = [];
  value.steps = [];
  const source = value.dataSources[0];
  if (!source) throw new Error("Fixture requires its authored source");
  const recognized = classify(input, {
    source,
    caseId: value.id,
    ownerId: value.ownerId,
    observationId: "recognized-observation-1",
    evidenceId: "recognized-evidence-1",
    recordedAt: FIXTURE_TIME,
  });
  value.observations = recognized.observations;
  value.evidence = recognized.evidence;
  return parseDiagnosticCase(value);
}
