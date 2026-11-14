# PRE00 — Environment and MCP status

Recorded: 2026-11-14 (Asia/Shanghai). Scope: `TASKS/PRE00_ENVIRONMENT.md` only.

| Verification layer | Observed result |
| --- | --- |
| Package available locally | PASS — official `chrome-devtools-mcp@1.13.0` downloaded to npm's npx cache |
| Codex registration | PASS — `codex mcp list/get` report one enabled `chrome-devtools` stdio server |
| Server initialization | PASS — actual MCP handshake reports version `1.13.0`; 33 tools |
| Browser functionality | PASS — independent stdio MCP client, local HTTP fixture, 14 checks passed |
| Existing configuration preservation | INCONCLUSIVE — strict before/after structure equality failed; details below |
| Current chat tool availability | NOT VERIFIED — no Chrome DevTools tools appeared in this chat's tool inventory |

## Actual environment

- Local Codex desktop session, with its bundled CLI inside `/Applications/ChatGPT.app`; not a cloud container.
- macOS 26.6.1 (25G76), Darwin 25.6.0, arm64.
- Node `v26.8.1`, npm/npx `11.19.0`, under `/opt/homebrew/bin`.
- Git `2.50.1 (Apple Git-155)`, `/usr/bin/git`.
- Codex CLI `0.163.0-alpha.10.2`, `/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex`.
- Chrome `157.0.8103.52`, `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`.
- WhyScope is not a Git repository: `git status --short` returned exit 128, `fatal: not a git repository`. No Git initialization, branch or commit was created.
- Initial `codex mcp list`: `cua_repl` and `node_repl` enabled; `code-review`, `codex_app`, `computer-use` disabled. No Chrome DevTools MCP existed to reuse.

## Source, version and scope

- Official [ChromeDevTools/chrome-devtools-mcp release 1.13.0](https://github.com/ChromeDevTools/chrome-devtools-mcp/releases/tag/chrome-devtools-mcp-v1.13.0), also returned by official npm registry as `latest` during this run; Apache-2.0.
- Published Node requirement: `^20.19.0 || ^22.12.0 || >=23`; installed Node satisfies it. Published tarball integrity: `sha512-Yf4qhS0+2oo7c+gOySMDHQt4ZL/yKXG2Mxxzjk0gcArINtcQ3tLiQVzAW6g2nsyQzAGhkcLwWWBAtlx3Bg+Spg==`.
- Actual downloaded package metadata and `--help` checked before registration. Exactly one MCP added; no Skills, global npm package installation or product dependencies added.
- [Codex project configuration requires project trust](https://learn.chatgpt.com/docs/config-file/config-advanced). WhyScope had no trust entry or project config. Used official `codex mcp add` after warning that its user-level configuration makes this server visible in other repositories. No project trust was changed.
- Configuration: `/Users/lance/.codex/config.toml`. All escalations used normal approval mechanisms; no approval rejection occurred.

## Registered configuration

The following new entry matches the saved values:

```toml
[mcp_servers.chrome-devtools]
command = "/opt/homebrew/bin/npx"
args = [
  "--yes", "--ignore-scripts", "chrome-devtools-mcp@1.13.0",
  "--headless", "--isolated", "--redact-network-headers",
  "--no-usage-statistics", "--no-performance-crux", "--no-file-navigations",
  "--allowed-url-pattern=http://127.0.0.1:*/*",
  "--allowed-url-pattern=http://localhost:*/*",
]

[mcp_servers.chrome-devtools.env]
CHROME_DEVTOOLS_MCP_NO_UPDATE_CHECKS = "1"
PATH = "/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"
npm_config_update_notifier = "false"
```

- [Fixed-version options](https://github.com/ChromeDevTools/chrome-devtools-mcp/blob/chrome-devtools-mcp-v1.13.0/docs/configuration.md) and actual `--help` confirm the flags; URL allowlisting requires Chrome 149+, satisfied by installed Chrome 157.
- Newly launched headless Chrome, disposable profile, debugging pipe. No personal-profile attachment, `--auto-connect`, shared credentials, `--no-sandbox` or unrestricted filesystem option.
- Navigation limited to HTTP loopback addresses; file navigation disabled. Usage statistics, CrUX submission and MCP update checks disabled. This is not a claim that browser/OS background traffic was packet-audited.
- Header redaction was verified for four names. This option does not sanitize URLs, request/response bodies or console logs.

## Commands and checks actually run

1. Read root `AGENTS.md`, PRE00, `README_START_HERE.md` and original status files; inspected relevant configuration without printing credentials.
2. `uname -srm`, `sw_vers`, command availability checks, Node/npm/Git/Codex/Chrome version commands: results above.
3. `codex mcp --help`, `codex mcp add --help`, `codex mcp list --help`, initial `codex mcp list`: CLI exists; no Chrome server to reuse.
4. `npm view chrome-devtools-mcp ... --json --fetch-retries=0 --fetch-timeout=15000 --cache=/private/tmp/whyscope-pre00-npm-cache`: sandbox attempt failed with `getaddrinfo ENOTFOUND registry.npmjs.org`; approved retry succeeded. Separate fixed-version query checked metadata, scripts, engine, repository and integrity.
5. `npx --yes --ignore-scripts chrome-devtools-mcp@1.13.0 --help`: approved download/execution, exit 0. No npm upgrade performed.
6. Temporary built-in Node client `/private/tmp/whyscope-pre00-smoke.mjs`: sandbox listener failed with `listen EPERM ... 127.0.0.1`. Approved discovery completed MCP initialization and `tools/list`. First browser run exposed a test-parser mismatch with page titles preceding URLs; corrected the parser and repeated the full run.
7. Final `node /private/tmp/whyscope-pre00-smoke.mjs`: exit 0, **14/14 checks PASS**, finished **2026-11-14 01:19:06 +08:00**. Fixture: `http://127.0.0.1:52276/`, exclusively synthetic values. Actual checks:
   - Initialize/version and 33-tool discovery; `new_page`; headless process, temporary profile, pipe and absence of `--no-sandbox`.
   - `evaluate_script` title/user-agent and `take_snapshot` accessibility text; local fetch received synthetic headers and returned HTTP 200; `list_console_messages` retrieved the fixture marker.
   - `list_network_requests` / `get_network_request`: Authorization, Cookie, Set-Cookie and X-API-Key returned `<redacted>`; Content-Type preserved; four synthetic secret values absent from the network output.
   - `https://example.invalid/` rejected by allowlist policy; `file:` URL rejected by file-navigation policy; page closed and temporary profile observed removed after shutdown.
8. Registration: `codex mcp add chrome-devtools` with the command/args above and three `--env` values. CLI printed `Added global MCP server 'chrome-devtools'.` Wrapper verified the new command, args and env, then failed its separate preservation assertion; registration had already succeeded.
9. Subsequent `codex mcp list --json` and `codex mcp get chrome-devtools`: exit 0, enabled registration and expected parameters. Existing server names and enabled states matched the initial list. Current chat inventory still lacked Chrome DevTools tools.

The functional test used actual JSON-RPC MCP calls and the same launch command, args and safety settings as the saved entry. It was not inferred from list output and does not prove this running chat reloaded the server. Temporary evidence: `/private/tmp/whyscope-pre00-smoke-results.json` and `/private/tmp/whyscope-pre00-redacted-network.txt`; the OS may clear temporary files.

## Remaining limitations and audit exception

- **Configuration preservation unresolved:** removing the new server from parsed post-registration configuration did not reproduce parsed pre-registration configuration. Wrapper exited 1 with `AssertionError: Unexpected changes outside the new MCP entry`.
- The [matching CLI version's writer](https://github.com/openai/codex/blob/rust-v0.163.0-alpha.10.2/codex-rs/core/src/config/edit/document_helpers.rs) reserializes existing MCP definitions and can omit default/empty fields. This is a possible explanation, not proof of this run's exact difference. No original config copy was retained, so complete preservation cannot be established. Existing server visibility/status is verified; every original individual setting is not. No speculative restoration attempted.
- **Chat reload pending:** reopen the chat or restart the app, then confirm Chrome DevTools tool availability before native use. Reload was not performed in PRE00.
- No remaining download, missing-CLI or browser-launch blocker under approved execution. Restricted shell still requires approval for registry access and local browser testing. Sandboxed list/get also emitted a non-fatal PATH-alias `Operation not permitted` warning while succeeding.
- No personal account/profile or production page accessed. No product implementation, deployment, account connection or T00 work started.

## Next action

T00 in a separately authorized task, carrying the audit/reload limitations above. Stop here for PRE00.
