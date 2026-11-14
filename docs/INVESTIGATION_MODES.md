# Shared investigation workflows (T07)

Initial triage stays available before choosing a workflow. **Continue in Guided**
opens one allowed check with a plain explanation, safe read-only action and
Yes/No/Not sure answers. **Open Advanced** opens the same case directly; its
Evidence, Checks, Hypotheses and History panels can be explored freely. A direct
`#view=advanced` entry is supported without completing a Guided step first.

Both views use the same `DiagnosticCase`, `CaseSession` and deterministic engine.
A mode switch calls `setCaseMode` only: no changed evidence, source permissions,
identity, timestamps, answers, hypotheses or verification. The optional initial
triage screen is presentation state, not a second case or another identity class.
Saved links retain their case identifier and workflow across reloads; internal
help/skip links do not erase those parameters. Restoring a saved link disables
writes until that owned case is available.

## Checks, explanations and permissions

- Guided displays one currently allowed check. Advanced uses the same check,
  with flexible access to evidence, hypotheses and the append-only audit history.
- Plain explanations are default; **Show technical details** reveals the engine
  rationale, basis records and preconditions. **Explain simply** returns to the
  plain explanation. These controls do not change diagnostic truth.
- Answers record a named manual report of an existing capture. Notes are redacted
  when recorded. No URL is fetched, command executed or production state changed.
- Two affirmative answers can establish only the captured symptom/context scope.
  The UI says **Capture check confirmed**, keeps root cause unknown, and explicitly
  says that no repair was tested. Simulated evidence and answers stay Simulated.
- Undo keeps original records and invalidates dependent active checks. Historical
  verification is labeled as a historical outcome, never used as current success.
- Source permissions are read-only. Revoked capture sources or missing eligible
  manual-report sources disable new answers while preserving readable history.
- Unknown input gets no invented plan, hypothesis, answer or verification.

Unsubmitted check notes are local drafts, not recorded evidence. They survive
Guided/Advanced switches and creating a durable copy, but are not promised to
survive reload; record an answer to retain a note in the case audit. Recorded
input, answers, evidence, verification and permissions survive tab reload and
explicit device-save recovery through the T06 persistence boundary.

## Verification

Real Playwright checks compare the complete case before/after multiple switches,
allowing only displayMode to differ. They cover answered and verified states,
reload, owned save/read/update/delete, no/unknown branches, undo, direct Advanced,
plain/technical explanations and mobile keyboard navigation. DevTools MCP reviews
the built desktop/narrow UI; true 390px checks and controlled screenshots use
isolated Playwright. Actual totals are in STATUS and FRONTEND_BATCH.

Advanced's Evidence panel now includes the [T08 evidence workspace](EVIDENCE_WORKSPACE.md).
Graph selection, filters and dragged positions are temporary presentation state;
the canonical case and investigation progress remain shared across workflows.
