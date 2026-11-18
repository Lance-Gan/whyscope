import { buildRepairView, type DiagnosticCase, type RepairCapture } from "@whyscope/diagnostic-core";
import { RepairVerificationPanel } from "./RepairVerificationPanel.tsx";
import "./RepairVerificationSummary.css";

interface Props { value: DiagnosticCase; disabled: boolean; onAccept: (capture: RepairCapture) => void }
const checkLabels: Record<string, string> = { "failure-response": "Example API", "health-response": "Health endpoint", "permission-denied": "Unauthorized request" };

export function RepairVerificationSummary({ value, disabled, onAccept }: Props) {
  if (!value.repairVerifications?.length) return null;
  const view = buildRepairView(value);
  const latest = view.latest;
  if (!latest) return null;
  const title = view.outcome === "verified" ? "Verified in the local lab" : view.outcome === "reopened" ? "Reopened · review the latest run" : "Unresolved · repair not verified";
  return <section id="repair-verification" tabIndex={-1} className={`repair-summary ${view.outcome}`} aria-label="Repair verification">
    <header><div><span className="badge">Actual regression · controlled environment</span><h3>{title}</h3></div><span className="repair-run-count">{view.history.length} retained {view.history.length === 1 ? "run" : "runs"}</span></header>
    <p>{view.scope}</p>
    <p className="field-hint">Production behavior remains unknown. This result belongs only to the recorded build and checks below. The original HTTP 500 and manual capture checks remain unchanged.</p>
    <div className="repair-comparison" role="group" aria-label="Latest before and after comparison">
      {(["before", "after"] as const).map(phase => <div key={phase}><h4>{phase === "before" ? "Before" : "After candidate change"}</h4><strong>HTTP {latest[phase].checks.find(check => check.checkId === "failure-response")?.actualStatus ?? "unknown"}</strong><p>Regression exit {latest[phase].exitCode}</p><code>{latest[phase].commitSha.slice(0, 12)}</code></div>)}
    </div>
    <details className="repair-limits"><summary>Scope and remaining uncertainty</summary><ul>{view.limitations.map(limit => <li key={limit}>{limit}</li>)}</ul></details>
    <div className="repair-history">{view.history.map((record, index) => <details key={record.id}>
      <summary>Run {index + 1} · {record.outcome}</summary>
      <p className="field-hint">{record.createdAt} · {record.environment} · Node {record.nodeVersion}</p>
      <p className="field-hint">Original issue evidence: <code>{record.originalEvidenceId}</code>. This is a historical result; the latest run determines the current repair scope.</p>
      {(["before", "after"] as const).map(phase => <section className="repair-phase" key={phase} aria-label={`Run ${index + 1} ${phase}`}>
        <h4>{phase === "before" ? "Before the change" : "After the candidate change"}</h4>
        <dl className="technical-facts"><dt>Command actually run</dt><dd><code>{record[phase].command}</code></dd><dt>Exit code</dt><dd>{record[phase].exitCode}</dd><dt>Git branch</dt><dd><code>{record[phase].branch}</code></dd><dt>Commit / build</dt><dd><code>{record[phase].commitSha}</code></dd><dt>Artifact SHA256</dt><dd><code>{record[phase].artifactSha256}</code></dd><dt>Activated locally</dt><dd>{record[phase].activatedAt}</dd><dt>Check window (UTC)</dt><dd>{record[phase].startedAt} → {record[phase].finishedAt}</dd></dl>
        <table><caption>Actual HTTP checks</caption><thead><tr><th scope="col">Check</th><th scope="col">Expected</th><th scope="col">Observed</th></tr></thead><tbody>{record[phase].checks.map(check => <tr key={check.checkId}><th scope="row">{checkLabels[check.checkId] ?? check.checkId}</th><td>{check.expectedStatus}</td><td>{check.actualStatus} · {check.actualStatus === check.expectedStatus ? "Pass" : "Fail"}</td></tr>)}</tbody></table>
        <details><summary>Recorded command output and source</summary><p className="field-hint">Evidence {record[phase].checkEvidenceId}</p><pre tabIndex={0} aria-label={`Run ${index + 1} ${phase} command output`}>{value.evidence.find(evidence => evidence.id === record[phase].checkEvidenceId)?.content ?? "Record unavailable"}</pre></details>
      </section>)}
      <p className="field-hint">Cleanup recorded at {record.cleanup.completedAt}: temporary repository {record.cleanup.repositoryRemoved ? "removed" : "removal not confirmed"}; local test servers {record.cleanup.serversClosed ? "closed" : "closure not confirmed"}. No production deployment was performed.</p>
    </details>)}</div>
    <RepairVerificationPanel key={value.id} disabled={disabled} resetKey={value.id} append onAccept={onAccept} />
  </section>;
}
