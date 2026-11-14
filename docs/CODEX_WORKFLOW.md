# Codex task/prompt and context policy (2026-11-14 audit)

## What current guidance changes
OpenAI's Sep 2026 guidance favors short scoped skill descriptions, lean `AGENTS.md`, reading only relevant files, fewer repeated test injunctions, and clear task completion boundaries. Current Codex is more capable than older models; don't duplicate agent capabilities with "act as senior engineer" instructions or long algorithmic micromanagement.

## Repository as durable memory
- Stable rules: `AGENTS.md` (small and always applicable).
- Approved truth: `docs/PRODUCT_BASELINE.md` and architecture/security/quality documents, **only when relevant**.
- Single task: `TASKS/Txx.md` (objective, scope, non-goals, acceptance, checks).
- Live handoff: `docs/STATUS.md` (short, current, truthful) + Git HEAD, tests and selected ADR.
- Historic source: `legacy/*`; avoid reading unless investigating a requirement conflict.

## Recommended prompts
- First task: use `PROMPTS/START_FIRST_TASK.md`.
- Next task: use `PROMPTS/NEXT_TASK.md` and substitute ID.
- Context reset/rate limit/new Codex chat: use `PROMPTS/RESUME.md`.
- Independent audit: use `PROMPTS/REVIEW.md`.
- Tool ROI: use `PROMPTS/TOOL_EVAL.md`.
These prompts do not restate the entire product spec. They point Codex to the correct source files.

## One task per session, not one mega prompt
1. Read the task and current status; inspect only relevant code and referenced docs.
2. Verify prerequisites; implement the smallest coherent vertical increment.
3. Use deterministic tests and real browser verification when interface changes.
4. Repair failures introduced by selected task. If blocked, preserve state without guessing.
5. Update STATUS with changed files, test commands/results, exact next step and Git HEAD.
6. Stop at task boundary; do not silently start subsequent cards.

## Recover after long context / rate limit / restart
- Prefer a fresh thread after a completed bounded task; re-read task, STATUS and `git status --short` rather than dumping all old conversations.
- If interrupted mid-task, write partial implementation and a **specific** resume checkpoint: files touched, tests failing, command to run, missing permission. No unverified "done" claim.
- Codex compaction may preserve context, but cannot replace durable repo state; check current product features before relying on a compacted summary.
- Do not assume rate-limit resets themselves restart work or grant unlimited usage; re-run only when platform permits.
- Avoid large log dumps: targeted filters, final lines and saved artifacts. Avoid reading full repo and long plan every round.
- When task exceeds comfortable scope, split into Txx-a/b with explicit criteria and update roadmap **without** changing approved product scope.

## Good concise Codex task prompt
"Implement only `TASKS/T07.md`. Read `docs/STATUS.md`, the task file and relevant code; follow root AGENTS.md. Preserve case/evidence across mode switches. Implement, test, repair, update STATUS and stop after T07. Report checks actually run and blockers."

## Bad prompt pattern
"You are the best engineer; think of everything; remember 50 prior requirements; build frontend+backend+extension+AI+monitoring; install all useful MCP; make it perfect; do not stop." This inflates context and has no testable stopping point.

## When an extra Skill/MCP is justified
Define an actual repeated failure or missing tool feature, use one candidate for a targeted A/B trial with same repo snapshot/task, measure quality and time/tool calls/context use, check permission risk, keep only if net improvement. Delete obsolete skills.

## Config/harness notes
OpenAI Codex supports native plan workflows and compaction in certain surfaces; exact commands/options depend on version and surface. Do not prescribe raw Responses API compaction parameters to CLI users. `AGENTS.md` is recognized; these docs/TASKS/status conventions are **project choices**, not built-in automatic Codex features.
