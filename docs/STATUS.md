# WhyScope — rolling state

Updated: 2026-11-14 (Asia/Shanghai)
Current batch: Phase A — authorized T01 → T02 → T03 → T04 only
Current checkpoint: T02 — acceptance PASS; commit/push checkpoint pending
Branch: codex/phase-A-diagnostic-core / origin/codex/phase-A-diagnostic-core
Approved remote: https://github.com/Lance-Gan/whyscope.git — PRIVATE
Authenticated personal account: Lance-Gan (existing gh keyring)
Verified T01 checkpoint: 0fe4fa6574f5ef0f9ca4788cfb44a13fcca72120, pushed; ls-remote matched
T03–T04: NOT STARTED; T05 not authorized; PRE00/T00 preserved

## T02 changes

- Pure deterministic recognition for seven representative Chrome connection signatures, TypeError plus V8 stack, and explicit HTTP 4xx/5xx status lines.
- Normalized derived/simulated observation plus redacted evidence; explicit owned source, supplied recording time, unknown event time, no invented trace/verification or root cause.
- Multiple conflicting signals, unsupported formats and truncated previews return explicit unknown. Knowledge entries preserve uncertainty about the resetting side and HTTP 500 cause; all actions are manual read-only checks of existing information.
- Bounded 8192-byte local text preview masks sensitive headers, common credentials, URL values/fragments, emails and personal home paths. Best-effort warning retained; no raw copy, model call, network request or execution.
- docs/ERROR_RECOGNITION.md documents the narrow API/signature scope and privacy limits. No T01 schema redesign or added dependency.

## Observed checks

- Final npm run check PASS: strict typecheck, lint, 80/80 tests, Vite build. Includes 28 recognition table inputs (unknown, malicious, mixed, status boundaries), provenance/security checks and all 31 prior tests.
- Independent T02 recognition/redaction run: 49/49 PASS; reviewer confirmed no remaining task blocker.
- Adversarial review fixed query-key redaction bypasses (bracket/Unicode/long/empty), dense multi-signal explanation overflow, and truncation concealing conflicting signals.
- Initial redaction lint failed for deliberate control matching and unnecessary escape; corrected with a scoped explanatory suppression and removed escape. Final lint PASS.
- T01 hosted CI run 43562047853 SUCCESS for 0fe4fa6. Previous main baseline CI 43560032247 SUCCESS.
- Production sample JS remains 1.35 kB; UI flow unchanged. git diff --check PASS; final staged review precedes this checkpoint commit.

## Limitations / transport

- Recognition describes supplied text, not a confirmed fault or repaired system. Formats outside the documented signatures remain unknown; no full diagnostic workflow or persistence yet.
- Redaction is best effort and does not authorize sharing. All test evidence is authored; no real private capture was used. E2E script remains a zero-test placeholder.
- Direct github.com:443 timed out in Git and curl. Existing system proxy 127.0.0.1:7890 returned HTTP 200; per-command http.proxy plus HTTP/1.1 completed and verified T01 push. No global Git/network settings changed.
- Existing PRE00/MCP historical limitations remain unchanged; no MCP, Skill, production operation or deployment added.

## Next action

- Commit/push and verify T02, then implement T03 within the bounded Phase A authorization.
