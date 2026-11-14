# WhyScope — rolling state

Updated: 2026-11-14 (Asia/Shanghai)
Current task: GitHub synchronization setup — IN PROGRESS; personal account verified, upload pending
Last completed task: PRE00 environment inspection and MCP smoke test (historical audit caveat retained below)
Branch / HEAD: main, initialized locally; initial commit and remote upload pending
Product implementation: NOT STARTED; T00 was not started or implemented

## Observed results

- Official Homebrew `gh` installed: version 2.103.3. Official HTTPS browser login succeeded; `gh auth status` confirms active `Lance-Gan` account with keyring storage. API reports account type `User`.
- Target: private `https://github.com/Lance-Gan/whyscope`; `gh repo view` and REST API found no repository (HTTP 404). Creation and initial push remain pending.
- Existing directory checked before `git init -b main`: no Git history or remotes. Existing planning/task/prompt files and PRE00 report preserved.
- `.gitignore` expanded for secrets, local history, browser state and diagnostic captures. Ignore checks and staged review passed: 51 text files, no credential candidates; `.DS_Store` and `.Rhistory` excluded and preserved locally.
- Existing `docs/GITHUB_SYNC.md` retained; concise durable synchronization rules added to `AGENTS.md`. No auto-merge, force push, public repository or deployment authorized.
- macOS 26.6.1 arm64; Node 26.8.1; npm 11.19.0; Git 2.50.1; Codex CLI 0.163.0-alpha.10.2; Chrome 157.0.8103.52.
- Official `chrome-devtools-mcp@1.13.0` downloaded and registered as the only added MCP in `~/.codex/config.toml`; no new Skills or product dependencies.
- `codex mcp list/get` confirms enabled stdio configuration: headless/isolated browser, header redaction, loopback allowlist, disabled file navigation/telemetry/CrUX/update checks.
- Independent stdio MCP test: version 1.13.0, 33 tools, 14/14 checks PASS at 2026-11-14 01:19:06 +08:00. Local page, script, snapshot, console, HTTP 200, four sensitive headers redacted, URL restrictions and temporary-profile cleanup verified.
- npm sandbox DNS `ENOTFOUND` and local listener `EPERM` resolved for testing through approved escalation; no approval bypass/rejection or personal/production browser access.

## Incomplete verification / limitations

- Registration succeeded, but wrapper's strict comparison of all prior config fields failed. Matching CLI source reserializes MCP entries; exact difference cannot be reconstructed without the original config copy. Existing MCP names/states remain consistent; complete original-setting preservation is unverified.
- PRE00 previously recorded chat-tool loading as unverified. No MCP reinstallation or PRE00 rerun was performed during GitHub setup.
- Two prior GitHub login attempts timed out at official device-code/token endpoints; a subsequent login succeeded after connectivity recovered. Remote creation/upload remain pending.
- Full staged whitespace check flags only pre-existing Markdown hard-break spaces in the unchanged legacy archive; preserve that source. No product test suite exists yet; this task verifies synchronization and file safety only.
- Full commands, source links, safety scope and evidence paths: `docs/TOOL_SETUP_STATUS.md`.

## Next action

- T00 in a separately authorized task, carrying the PRE00 audit/reload limitations above. Do not start it in this run.
