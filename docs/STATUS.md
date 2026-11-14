# WhyScope — rolling state

Updated: 2026-11-14 (Asia/Shanghai)
Current task: T00 — COMPLETE, verified locally and in GitHub CI; awaiting review
Last completed task: T00 repository foundation; PRE00 results preserved
Branch / upstream: codex/T00-repository-foundation / origin/codex/T00-repository-foundation
Base commit: 0021f9e5dce4a5c4183634141beeee59bce62074 (GitHub API main matched local HEAD)
Verified implementation commit: eff76b4babd3cb7ff55819abfb99af7a24f778e5 (pushed successfully)
PR: https://github.com/Lance-Gan/whyscope/pull/1 — OPEN, not merged
Approved remote: https://github.com/Lance-Gan/whyscope.git — PRIVATE
T01 and all subsequent tasks: NOT STARTED

## Changes

- npm TypeScript workspaces: apps/web and packages/diagnostic-core; tiny explicitly Simulated fixture in tests/fixtures and four Node unit tests.
- Loopback-only Vite sample with English scope notice and keyboard-accessible fixture disclosure; no diagnostic model, backend, AI, persistence or deployment.
- Fixed Node 26.8.1 / npm 11.19.0, exact direct dependency versions and committed lockfile; strict typecheck, ESLint, unit, build and explicit E2E placeholder scripts.
- CI uses pinned official actions, read-only repository permissions, npm ci and only implemented typecheck/lint/unit/build checks. The E2E placeholder is excluded.
- Root README documents fresh-install commands and actual limitations; planning index updated. No new MCP, Skill, UI kit or additional app layer.

## Observed verification

- Local npm ci and npm run check: PASS (typecheck, lint, 4/4 unit tests, Vite build).
- Fresh Git-index checkout in /private/tmp/whyscope-t00-fresh-llak_se8, initially without node_modules: npm ci, npm run check and npm audit PASS. Fresh npm run dev returned HTTP 200 for the page and transformed TypeScript entry, then was stopped.
- npm run test:e2e: explicit SKIP, zero browser tests run; not evidence of E2E coverage.
- Actual Chrome DevTools MCP browser smoke: dev and built preview rendered the Simulated fixture; Enter opened details; preview had no error/warning console messages or horizontal overflow at actual 500px narrow viewport. Screenshot visually inspected. Test pages and servers closed.
- npm audit: initially 7 moderate findings from one nested minimatch dependency; after scoped override to 11.0.8 and clean lock resolution, 0 vulnerabilities. npm ls minimatch confirms safe version throughout; lint/unit/build rechecked. Scope/compatibility rationale is in README.
- git diff --check / staged diff check and credential/scope scan: PASS; no generated output, credentials or unrelated files staged.
- Hosted Linux CI: push run https://github.com/Lance-Gan/whyscope/actions/runs/43558827917 and PR run https://github.com/Lance-Gan/whyscope/actions/runs/43558862362 both SUCCESS for the implementation commit. Verified steps include Node/npm setup, npm ci and the full check script.
- This status-only follow-up records the verified implementation SHA above; current branch head including this record is available with git rev-parse HEAD and the PR commit list.

## Limitations / prior evidence

- Existing MCP HTTP-only loopback allowlist blocks Vite's ws: hot reload in its isolated browser. Built preview smoke passed without HMR; MCP configuration was not changed.
- npm warns that optional macOS fsevents install scripts are not approved; scripts were not broadly enabled. Locked installation, builds and fresh server startup succeeded with defaults.
- Git fetch and the first push timed out; API verified the baseline and a per-command HTTP/1.1 retry pushed successfully without changing global settings or force-pushing. Initial npm override update retained an invalid old lock tree; clean lock resolution fixed it, then both clean installs passed.
- PRE00's historical user-config preservation audit remains qualified in docs/TOOL_SETUP_STATUS.md, unchanged. Native MCP browser calls now worked in T00; PRE00 was not rerun.

## Next action

- Review PR #1 for T00; T01 requires a separately authorized task after review.
