# MCP / Skill / open-source audit (verified 2026-11-14)

## Decision
**Default extra MCP = 0. Default extra Skills = 0.** Tools are opt-in, per selected task. Avoid two persistent browser toolchains and duplicate "do testing" skills. Do not automatically install packages from unknown GitHub repos.

| Candidate | Kind | When uniquely valuable | Decision | Main drawback |
|---|---|---|---|---|
| Codex built-in shell/git/editor | Built in | Code reading, edits, unit tests, CI scripts | USE by default | Must rely on repository checks for correctness |
| Playwright Test | Dev dependency | Deterministic E2E test suite in CI | ADD in UI phase T06/T11 | Browser binaries/CI setup |
| Playwright CLI | Optional CLI | Agent explores UI and produces reproducible interactions | Enable if needed, NO Skill initially | Duplicates simpler test flows; state overhead |
| Chrome DevTools CLI | Optional CLI | Actual Console, Network and Chrome-specific debugging; current package also offers CLI | Enable at Chrome debugging T08/T12 | Browser access sensitive; experimental CLI aspects |
| Chrome DevTools MCP | MCP | When structured tools, extension worker or special tracing capability exceeds CLI shell | CONDITIONAL; not permanently on | Tool schemas/context; permissions |
| Playwright MCP | MCP | Only if exploration needs MCP-specific loop unavailable via CLI | NOT default | Overlaps Playwright CLI/DevTools |
| Chrome DevTools `chrome-devtools` Skill | Skill | Only if actual tool parameter errors recur and workflow needs reference | NOT default | Redundant with `--help` and official docs |
| Playwright CLI Skill | Skill | Only if CLI usage repeatedly fails with complex workflow | NOT default | Can use CLI with `--help` skill-less |
| a11y debugging Skill | Skill | Repeated specialized accessibility audits | LATER conditional | Generic accessibility guidance already known; use audit scripts first |
| GitHub MCP | MCP | Requires multi-repo Issue/PR/CI data unavailable via `gh` | LATER conditional | Auth scope; shell/gh usually enough |
| Sentry MCP | MCP | Real Sentry project/account data needs investigation | LATER conditional | Not necessary for self-contained fixtures |
| Context7 | MCP | Frequent stale framework docs not resolved by official docs | LATER conditional | Retrieved docs can be stale/inaccurate too |
| OpenAI Docs MCP | MCP | Rapidly changing OpenAI API details when using that provider | LATER conditional | Not relevant before AI API integration |
| Generic frontend/full-stack prompt packs | Skills | No unique tool/procedure | REJECT | Excess tokens, conflicts, overdesign |

## Open-source *product dependencies and fixtures*, not MCP/Skills
| Repo | Potential WhyScope use | Timing & adoption rule |
|---|---|---|
| `microsoft/playwright` | Real E2E tests with assertions and CI | Use Playwright Test on UI tasks; CLI for ad hoc if needed |
| `xyflow/xyflow` | Accessible-ish 2D pan/zoom interactive node UI | Evaluate @xyflow/react for T08; add a semantic list alternative |
| `open-telemetry/opentelemetry-demo` | Reference multi-service system/known traces and fault examples | T13 only, use as controlled integration fixture, not a new product dependency |
| `open-telemetry/opentelemetry-js` + Collector | Standardized telemetry plumbing | T13: explicitly scoped Node instrumentation and OTLP intake |
| `rrweb-io/rrweb` | Session replay if demand established | P2 ONLY; privacy masking and storage risk first |
| `getsentry/*` | Comparative workflows/known error data | Research/optional integration, do not clone Sentry architecture |

## Official references
- 2026-09 Codex skills guidance: https://developers.openai.com/blog/rethinking-skills-and-prompts-for-gpt-6-astra
- 2026-10 Codex maintenance examples: https://developers.openai.com/blog/maintaining-software-with-the-gpt-6-family
- Codex workflow cookbook: https://developers.openai.com/cookbook/examples/codex/iterating-development-workflows-with-codex
- Codex long tasks: https://developers.openai.com/blog/run-long-horizon-tasks-with-codex
- OpenAI Codex CLI: https://github.com/openai/codex
- Playwright Test: https://github.com/microsoft/playwright
- Playwright CLI (including skills-less): https://github.com/microsoft/playwright.dev/blob/main/agent-cli/skills.mdx
- Chrome DevTools CLI/MCP: https://github.com/ChromeDevTools/chrome-devtools-mcp
- Chrome DevTools releases: https://github.com/ChromeDevTools/chrome-devtools-mcp/releases
- React Flow: https://github.com/xyflow/xyflow
- OTel Demo: https://github.com/open-telemetry/opentelemetry-demo
- rrweb: https://github.com/rrweb-io/rrweb

## Before any install
1. Name exact feature/testing gap, expected test improvement and permission needed.
2. Check official repo, maintenance activity, license, transitive permissions and version. Pin version/commit or lockfile where possible.
3. Try existing Codex + shell tools first; use CLI or MCP once when necessary, not always both.
4. Inspect AGENTS/skills for contradictory directives; test an actual small task with/without added tool.
5. Keep only if it demonstrably improves correctness, debugging observability, or repeated workflow reliability.

**Important:** Node libraries (React Flow/OpenTelemetry/Playwright Test) are runtime/development dependencies and do not count as Codex Skills or MCPs.

## V2.1 user-authorized setup exception
PRE00 explicitly allows exactly one official Chrome DevTools MCP if supported by the real Codex environment. It does not authorize unnecessary Skills. Separate configuration from actual browser smoke test. Reference release `chrome-devtools-mcp@1.13.0` (2026-11-11).
