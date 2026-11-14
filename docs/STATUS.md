# WhyScope — rolling state

Updated: 2026-11-14 (Asia/Shanghai)
Batch: T05 → T06 → T07 → T08 only; T09 not authorized
Current task: T05 — verified locally; commit/push checkpoint pending
Branch: feat/interactive-diagnostics
Accepted base: 69616f554eb84d9754eff60976e74161cceda23c (merged PR #2)
Approved remote: https://github.com/Lance-Gan/whyscope.git — PRIVATE, reverified

## Actual results

- T01–T04 integrated; baseline check passed 133/133. PRE00 and T00 preserved.
- T05 adds loopback faulty app, actual redacted browser/API capture catalog, shared intake, minimal TypeError plan, raw case inspector and pinned Playwright 1.65.1. No MCP reinstall or new Skill.
- `npm run capture:demos`: captured three actual controlled faults in isolated Chromium 159.0.8154.6. All entities Simulated; only actually emitted server events; event time unknown stays null. See DEMO_FIXTURES.md.
- `npm run check`: 180/180 tests PASS, typecheck/lint/build PASS, including parameterized JS/HTTP file-store restart and continued-check regression.
- `npm run test:e2e`: 4/4 PASS, with each real faulty-app scenario repeated three times and all raw case captures inspected.
- Chrome DevTools MCP built-preview smoke and screenshot review PASS: example switching, HTTP500 raw evidence and 2 emitted logs; no personal browser/account access.
- Independent comparison: 72 old connection/HTTP case/replay outputs identical to accepted main.
- Missing-browser collector cleanup PASS: exit 1 without hanging; initial preview CLI typo produced 404, corrected to documented `npm run preview` and verified working.
- GitHub authenticated personal Lance-Gan; approved owner/PRIVATE visibility checked. Workflow changes document the bounded batch. No deployment or merge.

## Limits / next action

- T05 inspector is not the T06 homepage. UI/API same-origin integration remains T06 work; strict Host/Origin checks preserved. Local-only storage, single-plan and best-effort redaction limits remain.
- Next: finish the T05 checkpoint commit and verified push, then begin T06 design and triage.
