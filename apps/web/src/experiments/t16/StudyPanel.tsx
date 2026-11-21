import { useEffect, useId, useRef, useState } from "react";
import { redactDiagnosticText, TelemetryEvidenceSchema, type DiagnosticCase } from "@whyscope/diagnostic-core";
import "./StudyPanel.css";

type Condition = "graph" | "layered";
type Display = Condition | "list";
type Filter = { from?: string; to?: string; includeUnknown: boolean };
export interface StudyPanelProps {
  value: DiagnosticCase;
  selectedKey: string | null;
  display: Display;
  filter: Filter;
  onPrepare: (display: Condition) => void;
}
const STORAGE_KEY = "whyscope.t16.study.p01.v1";
const LIMIT_MS = 120_000;
const MAX_EVENTS = 256;
const TASKS = [
  "Find the worker error. Which captured service emitted it? Open its supporting record and identify its source.",
  "Follow the recorded parent-span path from the gateway to the worker. Show the relationships that support your answer. What do those links establish?",
  "Which services have errors in this capture? Can it establish the full affected system or prove the browser response came from this trace?",
  "Select the worker error through the timeline and note the inspector record. Switch to the other layout and back. Is the same record selected, with the same source and filter? Open the evidence list to check it.",
] as const;
type Snapshot = { selectedKey: string | null; display: Display; filter: Filter; openEvidenceIds: string[] };
type History = { elapsedMs: number; event: string; snapshot: Snapshot };
interface Material {
  frozenAt: string; caseId: string; caseSha256: string;
  evidence: { id: string; sourceIds: string[]; traceId: string | null; telemetry: NonNullable<DiagnosticCase["evidence"][number]["telemetry"]> }[];
  relations: { id: string; kind: string; from: { kind: string; id: string }; to: { kind: string; id: string }; evidenceIds: string[]; sourceIds: string[] }[];
}
interface Trial {
  task: number; condition: Condition; caseId: string; startedAt: string; endedAt: string | null;
  status: "running" | "submitted" | "timeout" | "interrupted";
  durationMs: number | null; observedElapsedMs: number; answer: string; assisted: boolean;
  interruptions: string[]; start: Snapshot; end: Snapshot | null; history: History[]; historyTruncated: boolean;
}
interface Study {
  version: 1; participantId: "P01"; caseId: string; createdAt: string;
  familiarity: string; inputMethod: string; explored: { graph: boolean; layered: boolean }; familiarized: boolean;
  clarity: { graph: number | null; layered: number | null }; comments: { graph: string; layered: string };
  preference: string; finalComment: string; material: Material | null; trials: Trial[]; active: Trial | null;
}
const clean = (value: string, limit = 2000) => redactDiagnosticText(value.slice(0, limit)).text;
const conditionName = (condition: Condition) => condition === "graph" ? "2D" : "Layered 2.5D";
const object = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const only = (value: Record<string, unknown>, allowed: string[]) => Object.keys(value).every(key => allowed.includes(key));
const text = (value: unknown, limit = 2000): value is string => typeof value === "string" && value.length <= limit;
const duration = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
function isSnapshot(value: unknown): value is Snapshot {
  return object(value) && only(value, ["selectedKey", "display", "filter", "openEvidenceIds"]) && (value.selectedKey === null || text(value.selectedKey, 300)) && ["graph", "layered", "list"].includes(value.display as string)
    && object(value.filter) && only(value.filter, ["from", "to", "includeUnknown"]) && typeof value.filter.includeUnknown === "boolean" && (value.filter.from === undefined || text(value.filter.from, 80))
    && (value.filter.to === undefined || text(value.filter.to, 80)) && Array.isArray(value.openEvidenceIds) && value.openEvidenceIds.length <= 64
    && value.openEvidenceIds.every(id => text(id, 300));
}
function isTrial(value: unknown): value is Trial {
  return object(value) && only(value, ["task", "condition", "caseId", "startedAt", "endedAt", "status", "durationMs", "observedElapsedMs", "answer", "assisted", "interruptions", "start", "end", "history", "historyTruncated"]) && Number.isInteger(value.task) && Number(value.task) >= 1 && Number(value.task) <= 4
    && ["graph", "layered"].includes(value.condition as string) && text(value.caseId, 300) && text(value.startedAt, 80)
    && (value.endedAt === null || text(value.endedAt, 80)) && ["running", "submitted", "timeout", "interrupted"].includes(value.status as string)
    && (value.durationMs === null || duration(value.durationMs)) && duration(value.observedElapsedMs) && text(value.answer, 3000)
    && typeof value.assisted === "boolean" && Array.isArray(value.interruptions) && value.interruptions.length <= 16 && value.interruptions.every(item => text(item, 100))
    && isSnapshot(value.start) && (value.end === null || isSnapshot(value.end)) && typeof value.historyTruncated === "boolean"
    && Array.isArray(value.history) && value.history.length <= MAX_EVENTS && value.history.every(item => object(item) && only(item, ["elapsedMs", "event", "snapshot"]) && duration(item.elapsedMs) && text(item.event, 400) && isSnapshot(item.snapshot));
}
function isMaterial(value: unknown): value is Material {
  const ids = (input: unknown) => Array.isArray(input) && input.length <= 20 && input.every(id => text(id, 300));
  const ref = (input: unknown) => object(input) && only(input, ["kind", "id"]) && text(input.kind, 40) && text(input.id, 300);
  return object(value) && only(value, ["frozenAt", "caseId", "caseSha256", "evidence", "relations"]) && text(value.frozenAt, 80) && text(value.caseId, 300)
    && typeof value.caseSha256 === "string" && /^[a-f0-9]{64}$/.test(value.caseSha256)
    && Array.isArray(value.evidence) && value.evidence.length === 5 && value.evidence.every(item => object(item) && only(item, ["id", "sourceIds", "traceId", "telemetry"])
      && text(item.id, 300) && ids(item.sourceIds) && (item.traceId === null || text(item.traceId, 128)) && TelemetryEvidenceSchema.safeParse(item.telemetry).success)
    && Array.isArray(value.relations) && value.relations.length === 4 && value.relations.every(item => object(item) && only(item, ["id", "kind", "from", "to", "evidenceIds", "sourceIds"])
      && text(item.id, 300) && text(item.kind, 40) && ref(item.from) && ref(item.to) && ids(item.evidenceIds) && ids(item.sourceIds));
}
function blank(caseId: string): Study {
  return { version: 1, participantId: "P01", caseId, createdAt: new Date().toISOString(), familiarity: "", inputMethod: "",
    explored: { graph: false, layered: false }, familiarized: false, clarity: { graph: null, layered: null }, comments: { graph: "", layered: "" }, preference: "", finalComment: "", material: null, trials: [], active: null };
}
function load(caseId: string): Study {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw || raw.length > 250_000) return blank(caseId);
    const value: unknown = JSON.parse(raw);
    if (!object(value) || !only(value, ["version", "participantId", "caseId", "createdAt", "familiarity", "inputMethod", "explored", "familiarized", "clarity", "comments", "preference", "finalComment", "material", "trials", "active"])
      || value.version !== 1 || value.participantId !== "P01" || !text(value.caseId, 300) || !text(value.createdAt, 80)
      || !text(value.familiarity, 100) || !text(value.inputMethod, 100) || typeof value.familiarized !== "boolean"
      || !object(value.explored) || !only(value.explored, ["graph", "layered"]) || typeof value.explored.graph !== "boolean" || typeof value.explored.layered !== "boolean"
      || !object(value.clarity) || !only(value.clarity, ["graph", "layered"]) || ![value.clarity.graph, value.clarity.layered].every(score => score === null || (Number.isInteger(score) && Number(score) >= 1 && Number(score) <= 5))
      || !object(value.comments) || !only(value.comments, ["graph", "layered"]) || !text(value.comments.graph) || !text(value.comments.layered)
      || !text(value.preference, 100) || !text(value.finalComment) || !(value.material === null || isMaterial(value.material))
      || !Array.isArray(value.trials) || value.trials.length > 8 || !value.trials.every(isTrial) || !(value.active === null || isTrial(value.active))) return blank(caseId);
    // Tab storage is still untrusted. Reapply redaction to recovered text before
    // any rendering, persistence or user-requested export.
    const result = JSON.parse(JSON.stringify(value, (_key, item: unknown) => typeof item === "string" ? clean(item, 3000) : item)) as Study;
    if (result.trials.some((trial, index) => trial.task !== index % 4 + 1 || trial.condition !== (index < 4 ? "graph" : "layered") || trial.status === "running" || trial.caseId !== result.caseId)) return blank(caseId);
    if (result.active) {
      if (result.trials.length >= 8 || result.active.caseId !== result.caseId || result.active.task !== result.trials.length % 4 + 1
        || result.active.condition !== (result.trials.length < 4 ? "graph" : "layered") || result.active.status !== "running") return blank(caseId);
      result.trials.push({ ...result.active, status: "interrupted", durationMs: null, endedAt: null, end: null,
        interruptions: [...new Set([...result.active.interruptions, "reload-or-remount"])].slice(0, 16) });
      result.active = null;
    }
    return result;
  } catch { return blank(caseId); }
}

/** Explicit, tab-local human observations only; never a diagnostic transition. */
function DevStudyPanel({ value, selectedKey, display, filter, onPrepare }: StudyPanelProps) {
  const id = useId();
  const panel = useRef<HTMLDetailsElement>(null);
  const output = useRef<HTMLTextAreaElement>(null);
  const [study, setStudy] = useState(() => load(value.id));
  const latest = useRef(study);
  const live = useRef({ value, selectedKey, display, filter });
  const clock = useRef<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [prepared, setPrepared] = useState<{ index: number; canonical: string } | null>(null);
  const [ready, setReady] = useState(false);
  const [storageWarning, setStorageWarning] = useState("");
  const [copyNotice, setCopyNotice] = useState("");
  const [showResults, setShowResults] = useState(false);
  const [draftClarity, setDraftClarity] = useState("");
  const [prepareNotice, setPrepareNotice] = useState("");
  const condition: Condition = study.trials.length < 4 ? "graph" : "layered";
  const taskIndex = study.trials.length % 4;
  const canonical = JSON.stringify(value);
  const sameCase = study.caseId === value.id;
  const spans = value.evidence.filter(item => item.telemetry?.signal === "span");
  const logs = value.evidence.filter(item => item.telemetry?.signal === "log");
  const services = new Set([...spans, ...logs].map(item => item.telemetry?.serviceName));
  const eligible = spans.length === 3 && logs.length === 2 && services.size === 2
    && services.has("whyscope-demo-gateway") && services.has("whyscope-demo-worker")
    && [...spans, ...logs].every(item => item.epistemicState === "observed");
  const needsClarity: Condition | null = study.trials.length === 4 && study.clarity.graph === null ? "graph"
    : study.trials.length === 8 && study.clarity.layered === null ? "layered" : null;

  function update(change: (current: Study) => Study) {
    const next = change(latest.current);
    latest.current = next;
    setStudy(next);
    try {
      const serialized = JSON.stringify(next);
      if (serialized.length > 250_000) throw new Error("Study record limit");
      sessionStorage.setItem(STORAGE_KEY, serialized);
      setStorageWarning("");
    } catch { setStorageWarning("Tab storage is unavailable or full. Copy the current results before closing this page."); }
  }
  useEffect(() => { live.current = { value, selectedKey, display, filter }; }, [value, selectedKey, display, filter]);
  useEffect(() => {
    // Persist reload recovery without inventing an end time or elapsed interval.
    try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(latest.current)); }
    catch { setStorageWarning("Tab storage is unavailable. Keep this page open and copy the results."); }
  }, []);
  function snapshot(): Snapshot {
    const current = live.current;
    const scope = panel.current?.closest(".evidence-workspace") ?? document;
    return { selectedKey: current.selectedKey, display: current.display, filter: { ...current.filter },
      openEvidenceIds: [...scope.querySelectorAll<HTMLDetailsElement>("details.raw-source[open][data-evidence-id]")]
        .map(element => clean(element.dataset.evidenceId ?? "", 300)).filter(Boolean).sort().slice(0, 64) };
  }
  function measured(): number { return clock.current === null ? 0 : Math.max(0, Math.round(performance.now() - clock.current)); }
  function event(eventName: string, force = false) {
    if (!latest.current.active || clock.current === null) return;
    const next = snapshot();
    const active = latest.current.active;
    if (!force && JSON.stringify(active.history.at(-1)?.snapshot) === JSON.stringify(next)) return;
    const elapsedMs = measured();
    update(current => ({ ...current, active: current.active && { ...current.active, observedElapsedMs: elapsedMs,
      history: current.active.history.length < MAX_EVENTS ? [...current.active.history, { elapsedMs, event: eventName, snapshot: next }] : current.active.history,
      historyTruncated: current.active.historyTruncated || current.active.history.length >= MAX_EVENTS } }));
  }
  function finish(status: "submitted" | "timeout" | "interrupted", reason?: string) {
    const active = latest.current.active;
    if (!active || clock.current === null) return;
    const durationMs = measured(), end = snapshot();
    const finalStatus = status === "submitted" && durationMs >= LIMIT_MS ? "timeout" : status;
    const finalReason = finalStatus === "timeout" ? "120-second-limit" : reason;
    const interruption = finalReason ? [...new Set([...active.interruptions, finalReason])].slice(0, 16) : active.interruptions;
    const completed: Trial = { ...active, status: finalStatus, endedAt: new Date().toISOString(), durationMs, observedElapsedMs: durationMs, end, interruptions: interruption,
      history: active.history.length < MAX_EVENTS ? [...active.history, { elapsedMs: durationMs, event: finalReason ?? finalStatus, snapshot: end }] : active.history,
      historyTruncated: active.historyTruncated || active.history.length >= MAX_EVENTS };
    clock.current = null;
    setElapsed(durationMs); setPrepared(null);
    update(current => ({ ...current, active: null, trials: [...current.trials, completed] }));
  }
  useEffect(() => {
    if (!study.active) return;
    const tick = setInterval(() => {
      const elapsedMs = measured(); setElapsed(elapsedMs);
      if (elapsedMs >= LIMIT_MS) finish("timeout", "120-second-limit");
      else if (latest.current.active && Math.floor(elapsedMs / 1000) > Math.floor(latest.current.active.observedElapsedMs / 1000)) update(current => ({ ...current, active: current.active && { ...current.active, observedElapsedMs: elapsedMs } }));
    }, 250);
    const hidden = () => { if (document.visibilityState === "hidden") finish("interrupted", "page-hidden"); };
    const blurred = () => finish("interrupted", "window-blurred");
    const leaving = () => finish("interrupted", "page-unloaded");
    const activation = (input: MouseEvent) => {
      if (!(input.target instanceof Element) || input.target.closest(".t16-study-panel")) return;
      const workspace = panel.current?.closest(".evidence-workspace");
      if (!workspace?.contains(input.target)) return;
      const timeline = input.target.closest<HTMLElement>(".incident-timeline [data-record-key]");
      const node = input.target.closest<HTMLElement>(".react-flow__node[data-id]");
      const edge = input.target.closest<HTMLElement>(".react-flow__edge[data-id]");
      const list = input.target.closest<HTMLElement>(".evidence-list [data-record-key]");
      if (timeline) event(`timeline-activation:${clean(timeline.dataset.recordKey ?? "", 300)}`, true);
      else if (node) event(`graph-node-activation:${clean(node.dataset.id ?? "", 300)}`, true);
      else if (edge) event(`graph-edge-activation:${clean(edge.dataset.id ?? "", 300)}`, true);
      else if (list) event(`list-activation:${clean(list.dataset.recordKey ?? "", 300)}`, true);
    };
    const observer = new MutationObserver(() => event("source-details-change"));
    observer.observe(panel.current?.closest(".evidence-workspace") ?? document.body, { subtree: true, attributes: true, attributeFilter: ["open"], childList: true });
    // Advanced tabs retain their canvas; leaving Evidence must still end a
    // timed trial, just as leaving the browser tab does.
    const workspaceHidden = () => { if (panel.current?.closest("[hidden], [inert]")) finish("interrupted", "evidence-workspace-hidden"); };
    const visibilityObserver = new MutationObserver(workspaceHidden);
    for (let ancestor = panel.current?.parentElement; ancestor; ancestor = ancestor.parentElement) {
      visibilityObserver.observe(ancestor, { attributes: true, attributeFilter: ["hidden", "inert"] });
    }
    workspaceHidden();
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", leaving);
    window.addEventListener("blur", blurred);
    document.addEventListener("click", activation, true);
    return () => { clearInterval(tick); observer.disconnect(); visibilityObserver.disconnect(); document.removeEventListener("visibilitychange", hidden); window.removeEventListener("pagehide", leaving); window.removeEventListener("blur", blurred); document.removeEventListener("click", activation, true); };
    // A running trial owns one clock/listener set. Handlers read the latest refs.
  }, [study.active?.startedAt]);
  useEffect(() => { event("selection-layout-filter"); }, [selectedKey, display, filter.from, filter.to, filter.includeUnknown]);
  useEffect(() => {
    const active = latest.current.active;
    if (active && active.task < 4 && display !== "list" && display !== active.condition && !active.interruptions.includes("other-layout-used")) {
      event("other-layout-used", true);
      update(current => ({ ...current, active: current.active && { ...current.active, interruptions: [...current.active.interruptions, "other-layout-used"] } }));
    }
  }, [display, study.active?.startedAt]);
  useEffect(() => {
    if (study.active && prepared && prepared.canonical !== canonical) finish("interrupted", "canonical-case-changed");
  }, [canonical, prepared, study.active?.startedAt]);
  useEffect(() => {
    if (!prepared || study.active) { setReady(false); return; }
    const check = () => {
      const scope = panel.current?.closest(".evidence-workspace") ?? document;
      const canvas = scope.querySelector(`[aria-label="${condition === "graph" ? "Evidence graph" : "Layered evidence graph"}"][data-graph-nodes="6"][data-graph-edges="4"]`);
      setReady(Boolean(canvas && canvas.querySelectorAll(".react-flow__node").length === 6 && canvas.querySelectorAll(".react-flow__edge").length === 4));
    };
    check(); const timer = setInterval(check, 150);
    return () => clearInterval(timer);
  }, [prepared, condition, study.active?.startedAt]);

  async function prepare() {
    if (!sameCase || !eligible || study.active || !study.familiarized || needsClarity || study.trials.length >= 8) return;
    setPrepareNotice(""); setPrepared(null);
    try {
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
      const caseSha256 = [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
      if (JSON.stringify(live.current.value) !== canonical) throw new Error("Case changed");
      if (latest.current.material && latest.current.material.caseSha256 !== caseSha256) throw new Error("Different snapshot");
      if (!latest.current.material) {
        const material: Material = { frozenAt: new Date().toISOString(), caseId: value.id, caseSha256,
          evidence: [...spans, ...logs].map(item => ({ id: item.id, sourceIds: [...item.sourceIds], traceId: item.traceId, telemetry: { ...item.telemetry! } })),
          relations: value.relations.map(item => ({ id: item.id, kind: item.kind, from: { ...item.from }, to: { ...item.to }, evidenceIds: [...item.evidenceIds], sourceIds: [...item.sourceIds] })) };
        if (!isMaterial(material)) throw new Error("Unexpected study material");
        update(current => ({ ...current, material }));
      }
      onPrepare(condition); setPrepared({ index: study.trials.length, canonical }); setReady(false);
    } catch { setPrepareNotice("The fixed study snapshot could not be confirmed. Keep the original case; copy existing results before clearing or restarting."); }
  }
  function start() {
    if (!ready || !prepared || prepared.index !== study.trials.length || prepared.canonical !== canonical || !eligible
      || !sameCase || display !== condition || !study.familiarized || study.active || needsClarity || document.hidden) return;
    clock.current = performance.now(); setElapsed(0);
    const initial = snapshot();
    update(current => ({ ...current, active: { task: taskIndex + 1, condition, caseId: value.id, startedAt: new Date().toISOString(), endedAt: null,
      status: "running", durationMs: null, observedElapsedMs: 0, answer: "", assisted: false, interruptions: [], start: initial, end: null,
      history: [{ elapsedMs: 0, event: "start", snapshot: initial }], historyTruncated: false } }));
  }
  const results = JSON.stringify({ protocol: "docs/T16_EVALUATION_PROTOCOL.md", timingMethod: "performance.now; wall timestamps are study metadata only",
    assignedParticipantSlots: 1, collectionOnly: true, correctness: "unscored; actual answers and participant provenance require review", conditionOrder: ["graph", "layered"],
    preparation: "untimed reset before each task; equal familiarization is participant-attested", ...study });
  async function copy() {
    setShowResults(true);
    try { await navigator.clipboard.writeText(results); setCopyNotice("Study results copied. Review them before sharing."); }
    catch { setCopyNotice("Clipboard unavailable. Select and copy the results below."); requestAnimationFrame(() => { output.current?.focus(); output.current?.select(); }); }
  }
  function explore(next: Condition) {
    if (study.active || study.trials.length) return;
    onPrepare(next); update(current => ({ ...current, explored: { ...current.explored, [next]: true } }));
  }
  return <details ref={panel} className="t16-study-panel">
    <summary>T16 participant study · P01</summary>
    <p>Optional local study: 2D first, then layered 2.5D. Answers may be in English or Chinese. Only use this controlled example; do not paste private logs or credentials. Answers are redacted before storage and export.</p>
    <p className="field-hint">The timer starts only when you understand the prompt and press Start. Backgrounding or reloading interrupts the trial. Results stay in this tab until you explicitly copy them. No answer is automatically scored.</p>
    {storageWarning && <p role="alert">{storageWarning}</p>}
    {!sameCase && <p role="alert">These study records belong to another case. Return to that same case or copy and clear the records before starting again.</p>}
    {!eligible && <p role="status">Use the reviewed sampling-on capture with three spans and two logs from the two controlled services. This case is not eligible for the timed comparison.</p>}
    {!study.familiarized && <fieldset disabled={!sameCase || !eligible || Boolean(study.active) || study.trials.length > 0}>
      <legend>Untimed familiarization</legend>
      <label htmlFor={`${id}-familiarity`}>Your familiarity with diagnostics</label>
      <select id={`${id}-familiarity`} value={study.familiarity} onChange={event => update(current => ({ ...current, familiarity: event.target.value }))}>
        <option value="">Choose your own description</option><option value="new">New to diagnostic tools</option><option value="some">Some experience</option><option value="regular">Regular user</option>
      </select>
      <label htmlFor={`${id}-input`}>Input method for both conditions</label>
      <select id={`${id}-input`} value={study.inputMethod} onChange={event => update(current => ({ ...current, inputMethod: event.target.value }))}>
        <option value="">Choose input method</option><option value="pointer-and-keyboard">Pointer and keyboard</option><option value="keyboard-only">Keyboard only</option><option value="touch">Touch</option>
      </select>
      <div className="t16-study-actions"><button type="button" onClick={() => explore("graph")}>Explore 2D · untimed</button><button type="button" onClick={() => explore("layered")}>Explore layered · untimed</button></div>
      <label className="consent"><input type="checkbox" checked={study.familiarized} disabled={!study.familiarity || !study.inputMethod || !study.explored.graph || !study.explored.layered}
        onChange={event => update(current => ({ ...current, familiarized: event.target.checked }))} />I gave both layouts equal untimed familiarization and understand how to select records and open sources.</label>
    </fieldset>}
    {study.familiarized && study.trials.length < 8 && !needsClarity && <section className="t16-study-task" aria-label="Current study task">
      <h4>{conditionName(condition)} · task {taskIndex + 1} of 4</h4><p>{TASKS[taskIndex]}</p>
      {!study.active ? <><div className="t16-study-actions"><button type="button" disabled={!sameCase || !eligible} onClick={() => void prepare()}>Prepare task · untimed</button>
        <button type="button" disabled={!ready || !prepared || prepared.canonical !== canonical || display !== condition || !sameCase || !eligible} onClick={start}>Start timed task</button></div>
        {prepared && <p className="field-hint">{ready ? "The canvas is ready. Start only after you understand the prompt." : "Waiting for the matching graph and all five records and four links to render."}</p>}</>
        : <><p className="t16-study-clock"><strong>{(elapsed / 1000).toFixed(1)} s</strong> · limit 120 s</p>
          {study.active.interruptions.includes("other-layout-used") && <p role="status">The other layout was used during this task. Its answer is retained, but this timing is excluded from the condition comparison.</p>}
          <label htmlFor={`${id}-answer`}>Your answer and evidence references (English or 中文)</label>
          <textarea id={`${id}-answer`} rows={4} maxLength={2000} value={study.active.answer} onChange={event => { const answer = clean(event.target.value); update(current => ({ ...current, active: current.active && { ...current.active, answer } })); }} />
          <label className="consent"><input type="checkbox" checked={study.active.assisted} onChange={event => { const assisted = event.target.checked; update(current => ({ ...current, active: current.active && { ...current.active, assisted } })); }} />I received help during this task.</label>
          <div className="t16-study-actions"><button type="button" disabled={!study.active.answer.trim()} onClick={() => finish("submitted")}>Submit answer and stop timer</button><button type="button" onClick={() => finish("interrupted", "participant-stopped")}>Stop task · incomplete</button></div>
        </>}
    </section>}
    {prepareNotice && <p role="alert">{prepareNotice}</p>}
    {needsClarity && <fieldset><legend>{conditionName(needsClarity)} feedback</legend>
      <label htmlFor={`${id}-clarity`}>How clear was the connection between evidence, service grouping and the next action?</label>
      <select id={`${id}-clarity`} value={draftClarity} onChange={event => setDraftClarity(event.target.value)}>
        <option value="">Choose a rating</option>{[1, 2, 3, 4, 5].map(score => <option key={score} value={score}>{score}{score === 1 ? " · Very unclear" : score === 3 ? " · Mixed" : score === 5 ? " · Very clear" : ""}</option>)}
      </select>
      <label htmlFor={`${id}-comment`}>Optional explanation</label><textarea id={`${id}-comment`} rows={2} maxLength={1500} value={study.comments[needsClarity]} onChange={event => { const comment = clean(event.target.value, 1500); update(current => ({ ...current, comments: { ...current.comments, [needsClarity]: comment } })); }} />
      <button type="button" disabled={!draftClarity} onClick={() => { const score = Number(draftClarity); if (score >= 1 && score <= 5) { update(current => ({ ...current, clarity: { ...current.clarity, [needsClarity]: score } })); setDraftClarity(""); } }}>Submit condition feedback</button>
    </fieldset>}
    {study.trials.length > 0 && <p role="status">{study.trials.length} of 8 trials recorded; {study.trials.filter(trial => trial.status !== "submitted" || trial.interruptions.length).length} incomplete or interrupted. Actual answers still need independent review.</p>}
    {study.trials.length === 8 && !needsClarity && <section><p>Collection complete. This is one participant's formative comparison, not evidence of a general benefit.</p>
      <label htmlFor={`${id}-preference`}>Which layout helped you, if either?</label><select id={`${id}-preference`} value={study.preference} onChange={event => update(current => ({ ...current, preference: event.target.value }))}>
        <option value="">Not answered</option><option value="2d">2D</option><option value="layered">Layered 2.5D</option><option value="no-preference">No preference</option><option value="neither">Neither</option></select>
      <label htmlFor={`${id}-final-comment`}>What helped or confused you? (optional)</label><textarea id={`${id}-final-comment`} rows={2} value={study.finalComment} maxLength={1500} onChange={event => { const comment = clean(event.target.value, 1500); update(current => ({ ...current, finalComment: comment })); }} />
      <p>Copy the results for independent review.</p></section>}
    <div className="t16-study-actions"><button type="button" onClick={() => void copy()} disabled={Boolean(study.active)}>Copy study results</button>
      <button type="button" disabled={Boolean(study.active)} onClick={() => { if (window.confirm("Clear this tab's study answers and timing records? Copy results first if you need them.")) { update(() => blank(value.id)); setPrepared(null); setShowResults(false); setCopyNotice(""); } }}>Clear local study records</button></div>
    {copyNotice && <p role="status">{copyNotice}</p>}
    {showResults && <><label htmlFor={`${id}-results`}>Local study JSON · no raw captures</label><textarea id={`${id}-results`} ref={output} readOnly rows={5} value={results} onFocus={event => event.currentTarget.select()} /></>}
  </details>;
}

export function StudyPanel(props: StudyPanelProps) { return import.meta.env.DEV ? <DevStudyPanel {...props} /> : null; }
export default StudyPanel;
