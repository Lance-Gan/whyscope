import assert from "node:assert/strict";
import { test } from "node:test";
import { REPAIR_COMMAND, appendRepairCapture, answerDiagnosticStep, buildDiagnosticReport, buildRepairView, createCaseFromRepairCapture, createCaseFromText,
  getCasePlanObservationId, getDiagnosticState, parseDiagnosticCase, previewRepairCapture, repairCheckEvidenceText, validateCaseUpdate,
  type RepairCapture } from "../../packages/diagnostic-core/src/index.ts";

// Authored protocol/TAP specimens exercise the pure trust boundary. Actual
// child-process regression commands are covered by verification-lab/API tests.
const stamp = (milliseconds: number) => new Date(Date.parse("2026-11-16T16:00:00.000Z") + milliseconds).toISOString();
const context = { caseId: "repair-core-test", ownerId: "test-owner", recordedAt: stamp(3000), retention: "session" as const };
function capture(change: "fix" | "none" = "fix", runId = "run-1", offset = 0): RepairCapture {
  function phase(after: boolean): RepairCapture["before"] {
    const start = offset + (after ? 1000 : 0), fixed = after && change === "fix";
    const artifactSha256 = (fixed ? "b" : "a").repeat(64), activatedAt = stamp(start + 100);
    const events: RepairCapture["before"]["events"] = [
      { checkId: "failure-response", occurredAt: stamp(start + 200), method: "GET", path: "/failure", statusCode: fixed ? 200 : 500 },
      { checkId: "health-response", occurredAt: stamp(start + 300), method: "GET", path: "/health", statusCode: 200 },
      { checkId: "permission-denied", occurredAt: stamp(start + 400), method: "GET", path: "/failure", statusCode: 403 },
    ];
    const stdout = ["TAP version 13", `# WHYSCOPE_VERIFICATION ${JSON.stringify({ kind: "activated", occurredAt: activatedAt, artifactSha256 })}`,
      ...events.map(event => `# WHYSCOPE_VERIFICATION ${JSON.stringify({ kind: "http", ...event })}`),
      `${fixed ? "ok" : "not ok"} 1 - failure-response: GET /failure returns HTTP 200`, "ok 2 - health-response: GET /health stays available", "ok 3 - permission-denied: unauthorized request remains blocked",
      `# WHYSCOPE_VERIFICATION ${JSON.stringify({ kind: "closed", occurredAt: stamp(start + 500) })}`,
      "1..3", "# tests 3", `# pass ${fixed ? 3 : 2}`, `# fail ${fixed ? 0 : 1}`, "# cancelled 0", "# skipped 0", "# todo 0"].join("\n");
    return { branch: after ? "controlled/repair-verification" : "controlled/baseline", commitSha: (after ? "2" : "1").repeat(40), artifactSha256,
      activatedAt, startedAt: stamp(start), finishedAt: stamp(start + 600), command: REPAIR_COMMAND, exitCode: fixed ? 0 : 1, stdout, stderr: "", events };
  }
  return { version: 1, runId, collectedAt: stamp(offset + 2100), environment: "controlled-local-node", nodeVersion: "v26.8.1", change,
    before: phase(false), after: phase(true), cleanup: { repositoryRemoved: true, serversClosed: true, completedAt: stamp(offset + 2000) } };
}

test("repair results retain actual build/request/check/cleanup references and a separate manual scope", () => {
  const input = capture(), before = structuredClone(input), value = createCaseFromRepairCapture(input, context);
  assert.deepEqual(input, before); assert.deepEqual(parseDiagnosticCase(value), value);
  assert.equal(buildRepairView(value).outcome, "verified"); assert.equal(value.status, "open"); assert.deepEqual(value.verifications, []);
  assert.equal(value.evidence.length, 11); assert.equal(value.relations.length, 3);
  assert.ok(value.relations.every(item => item.kind === "computed" && item.epistemicState === "derived"));
  assert.ok(value.evidence.every(item => item.epistemicState === "observed" && item.origin === "connector" && item.repairRun));
  const record = value.repairVerifications![0]!;
  assert.equal(record.epistemicState, "derived"); assert.equal(record.before.checks.find(item => item.checkId === "failure-response")!.actualStatus, 500);
  assert.equal(record.after.checks.find(item => item.checkId === "failure-response")!.actualStatus, 200);
  assert.equal(getDiagnosticState(value, getCasePlanObservationId(value)!).scopedOutcome, "in-progress");
  assert.ok(buildRepairView(value).testIdeas.every(idea => idea.status === "not-run"));
  const report = buildDiagnosticReport(value);
  assert.equal(report.scope.repairTested, true); assert.equal(report.scope.rootCause, "unknown");
  assert.equal(report.repair.outcome, "verified"); assert.equal(JSON.stringify(report.repair).includes("WHYSCOPE_VERIFICATION"), false);
});

test("unchanged and failed cleanup runs remain unresolved; later failures reopen without changing earlier history or manual answers", () => {
  const unchanged = createCaseFromRepairCapture(capture("none"), context);
  assert.equal(buildRepairView(unchanged).outcome, "unresolved");
  const unclean = capture(); unclean.cleanup.repositoryRemoved = false;
  assert.equal(buildRepairView(createCaseFromRepairCapture(unclean, context)).outcome, "unresolved");
  const first = createCaseFromRepairCapture(capture(), context), observationId = getCasePlanObservationId(first)!;
  const answered = answerDiagnosticStep(first, { observationId, stepId: getDiagnosticState(first, observationId).nextStep!.id, answer: "unknown", note: "Local tests do not establish an external root cause.",
    sourceId: first.dataSources.find(source => source.kind === "user-report")!.id, recordedAt: stamp(4000), resultId: "manual-result", verificationId: "manual-check" });
  const reopened = appendRepairCapture(answered, capture("none", "run-2", 10_000), { recordedAt: stamp(13_000) });
  assert.equal(buildRepairView(reopened).outcome, "reopened");
  assert.deepEqual(reopened.repairVerifications![0], first.repairVerifications![0]);
  assert.deepEqual(reopened.stepResults, answered.stepResults); assert.deepEqual(reopened.verifications, answered.verifications);
  assert.equal(reopened.status, answered.status); assert.equal(getDiagnosticState(reopened, observationId).scopedOutcome, "unresolved");
  assert.throws(() => appendRepairCapture(reopened, capture("none", "run-2", 20_000), { recordedAt: stamp(23_000) }));
  const changedOld = structuredClone(reopened); changedOld.repairVerifications![0]!.limitations.push("An added historical limitation.");
  assert.throws(() => validateCaseUpdate(reopened, changedOld));
});

test("failed TAP output cannot be promoted through changed status fields or a direct canonical save", () => {
  const wrongLogs = capture(); wrongLogs.after.stdout = wrongLogs.before.stdout;
  assert.throws(() => previewRepairCapture(wrongLogs));
  const skipped = capture(); skipped.after.stdout = skipped.after.stdout.replace("# skipped 0", "# skipped 1");
  assert.throws(() => previewRepairCapture(skipped));
  const wrongMarker = capture(); wrongMarker.after.stdout = wrongMarker.after.stdout.replace('"statusCode":200', '"statusCode":500');
  assert.throws(() => previewRepairCapture(wrongMarker));
  const value = createCaseFromRepairCapture(capture(), context);
  const modified = structuredClone(value), record = modified.repairVerifications![0]!;
  const beforeEvidence = modified.evidence.find(item => item.id === record.before.checkEvidenceId)!;
  const afterEvidence = modified.evidence.find(item => item.id === record.after.checkEvidenceId)!;
  afterEvidence.content = beforeEvidence.content; assert.throws(() => parseDiagnosticCase(modified));
  const coherentText = structuredClone(value), after = coherentText.evidence.find(item => item.id === record.after.checkEvidenceId)!;
  if (after.repairRun?.signal === "check") { after.repairRun.stdout = capture().before.stdout; after.content = repairCheckEvidenceText(after.repairRun); }
  assert.throws(() => parseDiagnosticCase(coherentText));
  const forged = createCaseFromRepairCapture(capture("none"), context); forged.repairVerifications![0]!.outcome = "verified";
  assert.throws(() => parseDiagnosticCase(forged));
});

test("reruns cannot change baseline artifact, original identity, event evidence or source provenance", () => {
  const value = createCaseFromRepairCapture(capture(), context);
  const different = capture("fix", "run-2", 10_000), old = different.before.artifactSha256;
  different.before.artifactSha256 = "c".repeat(64); different.before.stdout = different.before.stdout.replaceAll(old, different.before.artifactSha256);
  assert.throws(() => appendRepairCapture(value, different, { recordedAt: stamp(13_000) }));
  const reopened = appendRepairCapture(value, capture("none", "run-2", 10_000), { recordedAt: stamp(13_000) });
  const sources = structuredClone(reopened); sources.repairVerifications![1]!.sourceIds = sources.repairVerifications![0]!.sourceIds;
  assert.throws(() => parseDiagnosticCase(sources));
  const original = structuredClone(reopened); original.repairVerifications![1]!.originalEvidenceId = original.repairVerifications![1]!.before.checks[0]!.evidenceId;
  assert.throws(() => parseDiagnosticCase(original));
  const model = structuredClone(value); model.dataSources[0]!.origin = "model"; model.dataSources[0]!.epistemicState = "hypothesis";
  assert.throws(() => parseDiagnosticCase(model));
  const revoked = structuredClone(value); revoked.dataSources[0]!.revokedAt = stamp(5000);
  assert.throws(() => appendRepairCapture(revoked, capture("none", "run-3", 10_000), { recordedAt: stamp(13_000) }));
});

test("untrusted captures reject unsafe commands, unknown fields, invalid encoding, accessors and changed fixed checks", () => {
  const command = capture(); command.after.command = "curl external.invalid" as typeof REPAIR_COMMAND;
  assert.throws(() => previewRepairCapture(command));
  assert.throws(() => previewRepairCapture({ ...capture(), apiKey: "private-value" }));
  const invalidText = capture(); invalidText.after.stderr = "\ud800"; assert.throws(() => previewRepairCapture(invalidText));
  const duplicate = capture(); duplicate.after.events[1] = { ...duplicate.after.events[0]! }; assert.throws(() => previewRepairCapture(duplicate));
  const tooEarly = capture(); tooEarly.after.activatedAt = stamp(900); assert.throws(() => previewRepairCapture(tooEarly));
  let called = false; const getter = capture(); Object.defineProperty(getter.after, "stdout", { enumerable: true, get() { called = true; return "unsafe"; } });
  assert.throws(() => previewRepairCapture(getter)); assert.equal(called, false);
  const redacted = capture(); redacted.after.stderr = "token=private-log-secret";
  const result = previewRepairCapture(redacted); assert.equal(JSON.stringify(result).includes("private-log-secret"), false);
  assert.deepEqual(previewRepairCapture(result.capture).capture, result.capture);
});

test("ordinary cases never gain an automatic repair conclusion or accept controlled rerun history", () => {
  const value = createCaseFromText("HTTP 500", { ...context, occurredAt: null, environment: "User service", sourceLabel: "User supplied error", simulated: false });
  assert.equal(buildRepairView(value).outcome, "not-run"); assert.equal(buildDiagnosticReport(value).scope.repairTested, false);
  assert.throws(() => appendRepairCapture(value, capture(), { recordedAt: stamp(3000) }));
});
