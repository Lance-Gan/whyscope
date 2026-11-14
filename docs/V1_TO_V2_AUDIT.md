# V1 → V2 audit: changed recommendations and why

Audited against original `legacy/WHYSCOPE_MASTER_PLAN_V1.md`, `AGENTS.md` from previous pack, and official 2026 Codex guidance.

| Former advice or risk | V2 correction | Verification criterion |
|---|---|---|
| Default Chrome DevTools MCP | Default **zero MCP**; try Codex shell / DevTools CLI first; MCP only for proven missing browser introspection | Demonstrate specific unmet requirement and compare on same task |
| Default Playwright CLI + Skill | Playwright **Test** as deterministic project E2E tests; optional Playwright CLI without installed Skill; Skill only if CLI instructions repeatedly cause failures | CI executes assertions; CLI helpers don't masquerade as tests |
| Read entire master plan before every task | AGENTS short; per-task file + status + task-relevant documents; full old master archived | Short context at start; no unnecessary whole-repo scans |
| Long phase instructions | T00–T16 bounded cards with independent acceptance and non-goals | One card per run; status and Git checkpoint saved |
| Multiple prompt layers that repeat themselves | One short prompt points to selected task; source-of-truth file ownership explicit | No duplicate requirements, task-specific docs on demand |
| "AI can explain error" potentially treated as sufficient product | Separate deterministic classifier/step state machine, sourced evidence, structured checks, verification; AI optional | AI-off path still solves bounded demo path |
| Browser extension assumed able to read every error | Explicit MV3 scope, optional permission, current-visibility limits and redaction | Denied permissions / past errors produce truthful unavailable state |
| 3D space as visual differentiator | 2D default; 2.5D conditional research | Controlled tasks show advantage or feature is omitted |
| Generic backend "professional" platform from day 1 | Real Web problem first; Node OTel only P1; no ClickHouse/queues by default | P0 release gate tests working user flows |
| "Add Skills to ensure quality" | Prefer existing model abilities, repository tests and narrow temporary CLI tools | An added Skill must show repeatable value over baseline |
| Frequent unverified success claims | Record actual commands/results, blockers and exact next step in STATUS | A resumed session can reproduce state from Git and files |
| Can Codex auto-resume when usage quota resets? | **No assumption**. Saving state helps manual/platform-supported resumption only | No automation claim without configured approved scheduler |

## Remaining risks, not solved by a prompt
1. Unknown local environment/tool permissions until T00 runs.
2. Real browser and backend telemetry data may be unavailable; don't fabricate.
3. Redaction cannot guarantee 100% removal of sensitive information; enforce layered privacy.
4. Strong competition from existing error-tracking/observability products. Genuine investigation speed improvement must be empirically measured.
5. 2D graph accessibility and cognitive load remain user-testing questions.
6. Larger tasks can still exceed a session even with good context discipline. Split and checkpoint when necessary.

## Not automatic Codex features
`TASKS/*`, `docs/STATUS.md`, `docs/DECISIONS.md` and these prompt templates are repository conventions that Codex must be explicitly asked to follow. Codex does recognize `AGENTS.md`, but it does not inherently execute the roadmap or start the next task when rate limits refresh.
