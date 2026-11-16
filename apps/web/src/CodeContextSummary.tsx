import { buildCodeContextView, type DiagnosticCase } from "@whyscope/diagnostic-core";
import "./CodeContextSummary.css";

export function CodeContextSummary({ value }: { value: DiagnosticCase }) {
  if (!value.evidence.some(evidence => evidence.codeContext !== undefined)) return null;
  const context = buildCodeContextView(value);
  if (!context.repository && context.groups.length === 0) return null;
  return <section className="code-context-summary" aria-label="Code and release associations">
    <header><h3>Code &amp; release context</h3><p>{context.groups.reduce((total, group) => total + group.count, 0)} recorded errors · {context.groups.length} distinct groups</p></header>
    <p className="field-hint">Groups collect matching signatures; every occurrence keeps its own evidence. A source location or nearby release does not establish the failure's cause.</p>
    {context.repository && <details><summary>Read-only revision · <code>{context.repository.commitSha.slice(0, 12)}</code></summary><dl className="technical-facts">
      <dt>Repository</dt><dd>{context.repository.label}</dd><dt>Commit</dt><dd><code>{context.repository.commitSha}</code></dd>
      <dt>Commit recorded</dt><dd>{context.repository.committedAt}</dd><dt>Subject</dt><dd>{context.repository.subject}</dd>
      {context.release && <><dt>Local build</dt><dd>{context.release.label}</dd><dt>Activated locally</dt><dd>{context.release.activatedAt}</dd><dt>Artifact SHA256</dt><dd><code>{context.release.artifactSha256}</code></dd><dt>Source map SHA256</dt><dd><code>{context.release.sourceMapSha256 ?? "Unavailable"}</code></dd></>}
    </dl><p className="field-hint">Hashes identify the retained artifacts; they are not signatures proving their trustworthiness. No remote was contacted or changed.</p></details>}
    <div className="error-groups">{context.groups.map(group => <details key={group.id}>
      <summary><span>{group.label}</span>{" "}<strong>{group.count} {group.count === 1 ? "occurrence" : "occurrences"}</strong></summary>
      <p className="field-hint">First: {group.firstOccurredAt ?? "Unknown"} · Last: {group.lastOccurredAt ?? "Unknown"} (UTC)</p>
      {group.occurrences.map(occurrence => <section key={occurrence.evidenceId} className="code-occurrence" aria-label={`Occurrence ${occurrence.errorId}`}>
        <p><strong>{occurrence.message}</strong></p><p className="field-hint">{occurrence.occurredAt ?? "Event time unknown"} · Evidence {occurrence.evidenceId}</p>
        <p><code>{occurrence.generated.file}:{occurrence.generated.line}:{occurrence.generated.column}</code></p>
        <p className={`mapping-state ${occurrence.mapping.status}`}>{occurrence.mapping.status === "mapped" ? "Mapped source · Derived" : "Source location unknown"}</p>
        <p className="field-hint">{occurrence.mapping.reason}</p>
        {occurrence.mapping.status === "mapped" && <><p><code>{occurrence.mapping.sourcePath}:{occurrence.mapping.line}:{occurrence.mapping.column}</code></p><pre tabIndex={0} aria-label={`Source excerpt ${occurrence.errorId}`}>{occurrence.mapping.excerpt}</pre></>}
        <details><summary>Recorded stack</summary><pre tabIndex={0}>{occurrence.stack}</pre></details>
      </section>)}
    </details>)}</div>
    <details><summary>Correlation and limits</summary><ul>{context.temporalAssociations.map(relation => <li key={relation.relationId}>{relation.description}</li>)}{context.limitations.map(limit => <li key={limit}>{limit}</li>)}</ul></details>
  </section>;
}
