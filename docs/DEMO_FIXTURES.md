# Controlled failure examples (T05)

These are reproducible faults in an intentionally faulty loopback application,
not customer telemetry. Every case, input source, event and derived relation stays
**Simulated**. No login, external system or production write is involved.

## Reproduce

```sh
npm ci
npx playwright install chromium
npm run demo
# Separately: http://127.0.0.1:5174 — run the three labeled controls.
npm run capture:demos
npm run check
npm run test:e2e
```

The capture command starts its own temporary loopback server and isolated,
headless Chromium context, blocks other origins, and closes both on success or
failure. It rewrites only the checked-in redacted `demo-captures.ts` artifact;
recording times, ephemeral port numbers and event IDs will legitimately change.
Review the resulting diff. The web inspector opens case evidence with textContent.

| Scenario | Actual controlled behavior | What the record establishes |
| --- | --- | --- |
| Connection reset | Server resets its TCP socket; Chromium emits `net::ERR_CONNECTION_RESET` | A browser-reported reset, not which intermediary caused a real-world reset |
| JavaScript TypeError | Browser executes `triggerControlledTypeError` and throws on an undefined property | Actual error and stack; no unobserved runtime values or verified repair |
| HTTP 500 | Node throws/catches `failControlledRequest`, emits two JSON events and returns 500 | Actual response and carried application logs; correlation IDs are not trace IDs or causality |

`createDemoCase` uses the same redacted `createCaseFromText` intake and deterministic
recognizer as manual input. The TypeError plan adds the minimal two manual checks
needed for this scenario; existing connection/HTTP plan templates remain stable.
The HTTP catalog validates its events against the captured response body and adds
only their sourced content/correlation associations. There are no invented spans,
services or server traces. Raw evidence is read from the case, not a display copy.

Browser receipt time does not establish occurrence time: primary `occurredAt`
stays null. Server event timestamps are actual emitted times, retained only on
those event records. Stack user directories are redacted; this is still best-effort
redaction, not a guarantee suitable for uploading real diagnostics unchecked.

## Observed verification (2026-11-14)

- Headless Chromium 159.0.8154.6 actually captured all three faults. The capture
  artifact records actual output and capture times, with explicit simulated labels.
- Playwright: each live scenario repeated three times through the shared intake;
  all three catalog cases opened stored raw evidence and a real engine check.
- Chrome DevTools MCP: built inspector loaded, example switching and HTTP raw
  evidence worked; screenshot inspected. The deliberately minimal T05 inspector
  precedes T06 product design, not a claim of finished homepage quality.
- Missing-browser failure was exercised with an empty browser path: exit 1 in
  0.2 seconds, no hanging demo server. No artifact was overwritten.
- Unit tests cover provenance/redaction, malformed captures, source relations,
  TypeError branching/replay and file-store restart. An independent comparison of
  72 old connection/HTTP case/replay outputs against accepted main was identical.

Detailed totals and the next checkpoint are in STATUS and FRONTEND_BATCH.
