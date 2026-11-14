# WhyScope — rolling state

Updated: 2026-11-14 (Asia/Shanghai)
Current task: T00 — local acceptance verified; branch publication and hosted CI pending
Last completed task: GitHub synchronization setup; PRE00 results preserved
Branch: codex/T00-repository-foundation
Base commit: 0021f9e5dce4a5c4183634141beeee59bce62074 (GitHub API main matched local HEAD)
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
- git diff --check / staged diff check: PASS. Publication scan and GitHub CI results will be recorded after upload; no remote CI pass is claimed yet.

## Limitations / prior evidence

- Existing MCP HTTP-only loopback allowlist blocks Vite's ws: hot reload in its isolated browser. Built preview smoke passed without HMR; MCP configuration was not changed.
- npm warns that optional macOS fsevents install scripts are not approved; scripts were not broadly enabled. Locked installation, builds and fresh server startup succeeded with defaults.
- Git fetch timed out twice; official GitHub API verified the unchanged main SHA before branching. Initial npm override update retained an invalid old lock tree; rebuilding the lock from fixed manifests resolved it, then both clean installs passed.
- PRE00's historical user-config preservation audit remains qualified in docs/TOOL_SETUP_STATUS.md, unchanged. Native MCP browser calls now worked in T00; PRE00 was not rerun.

## Next action

- Review the T00 pull request once published; do not start T01 in this run.
