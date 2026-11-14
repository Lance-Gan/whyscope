# PRE00 — Environment and Chrome DevTools MCP setup

**Boundary:** Setup and verification only. Do not start T00 or implement product features. Explicit user approval for **one** relevant MCP exists.

## Tasks

1. Determine actual surface and OS: Codex CLI / IDE / managed cloud; check `node`, `npm`, `git`, optional `codex`, Chrome/Chromium; don't expose secrets.
2. Inspect `codex mcp list` if CLI exists. Reuse a suitable existing Chrome DevTools server, never duplicate.
3. Where possible, install/register official Chrome DevTools MCP only. Example (Codex CLI on compatible system):

   `codex mcp add chrome-devtools -- npx -y chrome-devtools-mcp@1.13.0 --headless --isolated --redact-network-headers`

   Check actual official docs and CLI `--help` first. Pin version, prefer a disposable browser profile. Do not silently override user-level MCP configuration; warn if change affects other repositories. If local project-only config is supported and can be trusted, consider that instead.
4. Check `codex mcp list` after setup; if possible, test an actual MCP browser action on a safe local/test page. **Never claim runtime verified from list output alone.** If restart is required, report it.
5. If no Codex CLI, network or Chrome, report precise limitation; don't install random substitute packages and don't bypass sandbox approval.
6. Do not install any Skills; Playwright Test remains a dev dependency for T06/T11. Do not install GitHub/Sentry/Context7 MCP, rrweb, large observability stacks or global package packs.
7. Write factual results to `docs/TOOL_SETUP_STATUS.md` and update `docs/STATUS.md` with one next action: T00.

## Constraints

- No private Chrome profile, personal credentials, production websites, unrestricted browser permissions, `sudo`, account connections, production deployment or public repo creation.
- Be explicit about approval requests, setup scope, version and reproducibility.
- Stop at PRE00 acceptance boundary even if tools were unavailable; failed setup is not a reason to fabricate success.
