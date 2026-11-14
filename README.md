# WhyScope

A minimal TypeScript monorepo with a versioned, validated DiagnosticCase core and deterministic error recognition,
a deterministic manual-check engine, a local sample page, and explicitly
**Simulated** fixtures. Product diagnostic UI, user-facing evidence import, AI
service, persistence, and deployment are not implemented.

## Local setup

Use Node **26.8.1** (`.node-version`) and npm **11.19.0** (`packageManager`).
If needed, install the pinned npm with `npm install --global npm@11.19.0`.
From the repository root, including in a fresh clone:

```sh
npm ci
npm run check
npm run dev
```

Open http://127.0.0.1:5173. The server binds to loopback and fails if that port is
occupied. Stop it with Ctrl+C. No credentials or `.env` file are required.

| Command | Actual behavior |
| --- | --- |
| `npm run typecheck` | Strict TypeScript check of app, core, fixtures, and unit tests |
| `npm run lint` | ESLint recommended JavaScript/TypeScript rules; warnings fail |
| `npm test` / `npm run test:unit` | Compile tests and run real Node unit tests; delete stale compiled tests first |
| `npm run build` | Build the sample into `apps/web/dist` |
| `npm run preview` | Serve the built sample at http://127.0.0.1:4173 |
| `npm run check` | Typecheck, lint, unit tests, then build; stop at the first failure |
| `npm run test:e2e` | Print **SKIP**, exit 0; no E2E tests run, and CI does not invoke this placeholder |

The simulated HTTP 503 is fixture data; the app does not issue a failing request.
`View fixture data` exposes the fixture to help verify workspace wiring.

## Layout and tooling

- `apps/web`: Vite + plain TypeScript sample; no UI framework or backend needed for T00.
- `packages/diagnostic-core`: strict versioned case schemas, provenance and update
  invariants, bounded JSON round trips, redacted error recognition, scoped manual
  diagnostic checks with replay, and the original fixture summary helper.
  See [the model contract](docs/DIAGNOSTIC_MODEL.md) and
  [recognition contract](docs/ERROR_RECOGNITION.md), and
  [check/replay contract](docs/DIAGNOSTIC_ENGINE.md); Zod validates unknown inputs.
- `tests/fixtures`, `tests/unit`: shared synthetic data and the Node test harness.
- `scripts`: test-output cleanup and the explicit E2E placeholder.
- `.github/workflows/ci.yml`: locked install and only the implemented checks, on
  pushes to main/task branches and PRs into main. No deployment or automatic merge.

Direct development dependencies and the npm lockfile are pinned. TypeScript 5.9.3
is used because the selected typescript-eslint release supports it; its current
peer range excludes TypeScript 7. Node supplies the test runner, avoiding another
test dependency. Additional apps/packages are deferred until their task needs them.

The scoped minimatch 11.0.8 override removes
[GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249)
from typescript-estree's development dependency. Its named `minimatch` API is
retained; lint and unit checks must remain green when updating this override.

The existing development MCP allows HTTP loopback only, so its browser blocks
Vite's `ws:` hot-reload connection. This does not prevent the sample from loading.
Use `npm run build` then `npm run preview` for a browser smoke test without HMR;
no MCP permissions need to change. Ordinary local browsers can use `npm run dev`.

See [README_START_HERE.md](README_START_HERE.md) for the planning-document index,
[docs/STATUS.md](docs/STATUS.md) for observed results, and
[docs/GITHUB_SYNC.md](docs/GITHUB_SYNC.md) for the approved private branch/PR workflow.
The authorized Phase A checkpoint ledger is [docs/PHASE_A.md](docs/PHASE_A.md).
The sample UI remains the T00 wiring page; core capabilities do not imply a complete product.
